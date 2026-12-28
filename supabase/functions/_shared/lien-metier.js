// Lien MÉTIER entre l'émetteur d'une push et son destinataire (MSG-04, 2026-09-14).
// En .js et non .ts, comme `plafond.js` : Deno l'importe tel quel dans
// `notify-call`, et `node --test tests/unit/lien-metier.test.mjs` charge le MÊME
// fichier — le verrou mesure ce qui est déployé, pas une copie.
//
// CE QUI MANQUAIT. `notify-call` authentifiait l'appelant (jeton), bornait sa
// cadence et refusait un blocage — mais n'exigeait AUCUN lien entre lui et le
// destinataire : tout compte connecté pouvait réveiller n'importe quel membre,
// avec un texte libre (`text`) et sous un nom libre (`fromName`). Le push est
// un canal qui perce tout (écran verrouillé, appli fermée) : il doit être
// l'ÉCHO d'un fait que la base a accepté, jamais une parole en l'air.
//
// LA RÈGLE, en trois points :
//   · APPEL : l'appelant et l'appelé partagent une conversation 1:1 — c'est la
//     seule surface d'où un appel peut partir (`startCall` refuse un groupe).
//   · NOTIFICATION : une ligne `notifications` de l'émetteur vers le
//     destinataire existe, écrite dans les deux dernières minutes — donc
//     acceptée par la RLS (`from_id = auth.uid()`, `not is_blocked_with`,
//     `trg_rate_limit`) ou par un trigger serveur (`follows_notifier`). Le
//     TEXTE poussé est celui de cette ligne, jamais celui du corps de requête.
//   · IDENTITÉ : le nom et l'emoji viennent de `profiles`, jamais du corps.
// Un lien absent rend exactement la réponse d'un blocage (« aucun appareil
// abonné ») : ni l'un ni l'autre ne doit apprendre pourquoi.

const FENETRE_NOTIF_MS = 2 * 60_000;

/** Les cinq entités que `escapeHtml` (app-02) pose : le push affiche du texte brut. */
export function decoderEntites(s) {
  return String(s == null ? "" : s)
    .replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function borneTexte(v, max) {
  const s = String(v == null ? "" : v).trim();
  return s ? Array.from(s).slice(0, max).join("") : "";
}

/** Nom et emoji de l'émetteur, lus en base. Repli neutre si la ligne manque. */
export async function identiteAppelant(admin, fromUid) {
  const repli = { name: "Quelqu'un", emoji: "📞" };
  try {
    const { data, error } = await admin.from("profiles").select("username, emoji").eq("id", fromUid).maybeSingle();
    if (error || !data) return repli;
    return { name: borneTexte(data.username, 60) || repli.name, emoji: borneTexte(data.emoji, 8) || repli.emoji };
  } catch (_e) { return repli; }
}

/** Appel : les deux comptes partagent au moins une conversation 1:1. */
export async function lienAppel(admin, fromUid, toUserId) {
  try {
    const miennes = await admin.from("conv_members").select("conv_id").eq("user_id", fromUid);
    if (miennes.error) return { ok: false, raison: "lecture conv_members" };
    const ids = (miennes.data || []).map((r) => r.conv_id).filter(Boolean);
    if (!ids.length) return { ok: false, raison: "aucune conversation" };
    const siennes = await admin.from("conv_members").select("conv_id").eq("user_id", toUserId).in("conv_id", ids);
    if (siennes.error) return { ok: false, raison: "lecture conv_members" };
    const communes = (siennes.data || []).map((r) => r.conv_id).filter(Boolean);
    if (!communes.length) return { ok: false, raison: "aucune conversation commune" };
    const un_a_un = await admin.from("conversations").select("id").in("id", communes).eq("is_group", false).limit(1);
    if (un_a_un.error) return { ok: false, raison: "lecture conversations" };
    if (!(un_a_un.data || []).length) return { ok: false, raison: "aucune conversation 1:1 commune" };
    return { ok: true, raison: "" };
  } catch (_e) { return { ok: false, raison: "exception" }; }
}

/**
 * Notification : une ligne `notifications` récente de l'émetteur vers le
 * destinataire. Rend le texte et le genre de CETTE ligne — la base est la
 * source, le corps de requête n'est qu'un signal.
 *
 * ⚠️ `genre` CHOISIT LA LIGNE, IL NE PROUVE RIEN (2026-12-28). On ne lisait que la
 * ligne la PLUS RÉCENTE, quel que soit son genre : inviter quelqu'un écrit la ligne
 * `event_invite` puis, 0,2 s après, celle du message qui porte la carte — c'est elle
 * qui était jugée, déjà poussée, et l'invitation ne sonnait jamais (4 sur 6 en
 * production). La ligne du genre demandé passe donc d'abord, et parmi elles une ligne
 * PAS ENCORE POUSSÉE. Aucune du genre (« follow » demandé, « follow_request » écrit par
 * la base) : la plus récente, comme avant. Chaque ligne garde sa preuve à faire.
 */
const LIGNES_LUES = 20;
export async function lienNotification(admin, fromUid, toUserId, maintenantMs, fenetreMs, genre) {
  const maintenant = typeof maintenantMs === "number" ? maintenantMs : Date.now();
  const fenetre = typeof fenetreMs === "number" ? fenetreMs : FENETRE_NOTIF_MS;
  try {
    const depuis = new Date(maintenant - fenetre).toISOString();
    // `*` et non une liste : `origine` (ASTRA-24) n'existe qu'après la migration
    // du 15/09 — une colonne nommée absente ferait échouer TOUTES les pushes.
    // Absente, elle vaut 'client' : c'est le comportement de transition.
    const r = await admin.from("notifications").select("*")
      .eq("from_id", fromUid).eq("user_id", toUserId).gte("created_at", depuis)
      .order("created_at", { ascending: false }).limit(LIGNES_LUES);
    if (r.error) return { ok: false, raison: "lecture notifications" };
    const lues = r.data || [];
    const duGenre = genre ? lues.filter((l) => l.kind === genre) : [];
    const retenues = duGenre.length ? duGenre : lues.slice(0, 1);
    const ligne = retenues.find((l) => l.push_le == null) || retenues[0];
    if (!ligne) return { ok: false, raison: "aucune notification récente" };
    return ligneDeNotification(ligne);
  } catch (_e) { return { ok: false, raison: "exception" }; }
}

/** Une ligne `notifications` telle que la base la rend → ce que la décision lit. */
export function ligneDeNotification(ligne) {
  return { ok: true, raison: "", id: ligne.id, texte: borneTexte(decoderEntites(ligne.content), 200), kind: borneTexte(ligne.kind, 32), refId: ligne.ref_id == null ? "" : String(ligne.ref_id),
    origine: ligne.origine === "serveur" ? "serveur" : "client" };
}

// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ LE TEXTE POUSSÉ EST DÉRIVÉ PAR LE SERVEUR (ASTRA-24, cinquième contre-revue,
// 15/09/2026). Jusqu'ici la push répétait le `content` de la ligne
// `notifications` — ÉCRIT PAR L'ÉMETTEUR pour tous les genres que le client
// écrit encore. Le contrôle de l'événement bornait QUI pouvait pousser, pas CE
// QUI était poussé : « Bonjour @Lea » + une ligne à texte libre = une push à
// texte libre. Désormais un GABARIT par genre, le nom venant de `profiles` ;
// un genre sans gabarit ne pousse rien.
const GABARITS_PUSH = {
  message: "{nom} t'a envoyé un message",
  message_groupe: "{nom} a écrit dans un groupe",
  mention: "{nom} t'a mentionné",
  like: "{nom} a aimé ta publication",
  comment: "{nom} a commenté ta publication",
  comment_reponse: "{nom} a répondu à ton commentaire",
  follow: "{nom} a commencé à te suivre",
  follow_request: "{nom} souhaite s'abonner à ton compte privé",
  follow_accept: "{nom} a accepté ta demande d'abonnement",
  event_join: "{nom} demande à participer à ton activité",
  event_accepted: "Ta participation à la sortie est confirmée.",
  event_feedback: "{nom} a laissé un avis sur ton activité",
  event_comment: "{nom} a commenté ton activité",
  event_update: "{nom} a mis à jour une activité où tu es inscrit·e",
  // Village à 100 (A3, 2026-11-22) : l'annulation réveille aussi les inscrits app fermée.
  event_cancelled: "{nom} a annulé une activité où tu es inscrit·e",
  event_invite: "{nom} t'invite à une activité",
  live_video: "{nom} est en direct",
  // ── 2026-12-28 (Benjamin : « une notification pour tout ce qui se passe dans l'app »).
  // Les lignes de ces genres sont écrites par `notify-call` (_shared/evenements.js), jamais
  // par un client : `genres_reserves_au_serveur` les refuse. Un genre = UN gabarit.
  repost: "{nom} a republié ta publication",
  repost_story: "{nom} a partagé ta publication en story",
  event_share: "{nom} a partagé ton activité",
  story_comment: "{nom} a commenté ta story",
  event_leave: "{nom} s'est désinscrit·e de ton activité",
  group_add: "{nom} t'a ajouté·e à un groupe",
  message_reaction: "{nom} a réagi à ton message",
  comment_pin: "{nom} a épinglé ton commentaire",
  poll_vote: "Quelqu'un a voté à ton sondage",
  new_post: "{nom} vient de publier",
  new_reel: "{nom} a publié une bobine",
  new_story: "{nom} a publié une story",
  event_new: "{nom} propose une nouvelle activité",
  // Écrite par la base (`trg_reports_pretri`), jamais par un client.
  moderation: "Une de tes publications est masquée, le temps d'une vérification",
};

// ⚠️ UN AVIS DE LA BASE PORTE SA PREUVE (2026-12-28). La base écrit ces lignes elle-même
// (origine 'serveur' : `trg_notifications_origine` la pose, un client ne la forge pas ; ces
// préfixes lui sont refusés par `identifiant_reserve_au_serveur`). Elles étaient jugées
// comme une ligne client : « le destinataire n'est pas inscrit » — évidemment, il vient
// d'être refusé ou retiré, ou l'activité n'existe plus. Aucune ne sonnait. L'identifiant dit
// lequel, et le texte reste un GABARIT : ni titre d'activité, ni montant, ni contenu.
const AVIS_SERVEUR = [
  [/^n_pi_refus_/, "Ta demande de participation n'a pas été retenue"],
  [/^n_pi_retrait_/, "Tu ne fais plus partie d'une activité : l'organisation t'en a retiré·e"],
  [/^n_pa_/, "Une place s'est libérée dans une activité où tu attendais"],
  [/^n_sup_/, "{nom} a supprimé une activité où tu étais inscrit·e"],
  [/^n_pi_pay/, "Du nouveau pour le paiement d'une activité"],
];
export function texteAvisServeur(ligne, nom) {
  if (!ligne || ligne.origine !== "serveur") return null;
  const avis = AVIS_SERVEUR.find(([forme]) => forme.test(String(ligne.id || "")));
  return avis ? avis[1].replace("{nom}", borneTexte(nom, 40) || "Quelqu'un") : null;
}

// Une ligne écrite par `notify-call` pour un événement qu'il a vérifié (_shared/evenements.js).
// `n_pi_` est refusé aux clients par la policy d'insertion : l'identifiant est la preuve.
const ID_EVENEMENT = /^n_pi_ev_[0-9a-f]{24}$/;
export const estLigneEvenement = (id) => ID_EVENEMENT.test(String(id || ""));
/**
 * Les genres qu'une push « notif » peut porter : ceux qui ont un gabarit, et
 * AUCUN autre (autoriserPushNotif refuse le reste). Une LISTE FERMÉE : la note
 * d'envoi d'une push sociale mesurée (_shared/appels.js) n'enregistre son genre
 * que s'il en fait partie — jamais un texte venu d'une ligne qu'un client écrit.
 */
export const GENRES_PUSH = Object.freeze(Object.keys(GABARITS_PUSH));
export function textePush(kind, nom, options) {
  const g = GABARITS_PUSH[String(kind || "")];
  if (!g) return null;
  const n = borneTexte(nom, 40) || "Quelqu'un";
  return g.replace("{nom}", n);
}

/**
 * LA DÉCISION D'UNE PUSH « notif », en un seul endroit testable : la ligne
 * récente (lienNotification), l'événement métier (lienEvenement) — SAUF pour
 * 'mention', dont la ligne d'origine SERVEUR est la preuve (le serveur a
 * vérifié l'événement et autorisé le destinataire en l'écrivant ;
 * `notifier_mentions`, migration du 15/09) — et le texte DÉRIVÉ. Rend
 * { ok, raison, texte, kind } ; `ok:false` = même réponse qu'un blocage.
 */
export async function autoriserPushNotif(admin, fromUid, toUserId, maintenantMs, genreDemande) {
  const lien = await lienNotification(admin, fromUid, toUserId, maintenantMs, undefined, genreDemande);
  if (!lien.ok) return { ok: false, raison: lien.raison };
  return autoriserLigne(admin, lien, fromUid, toUserId, maintenantMs);
}

/**
 * La même décision pour UNE ligne déjà lue (`ligneDeNotification`) : c'est elle que rejoue
 * le rattrapage de la veille (_shared/envoi-lignes.js), avec sa fenêtre — la preuve d'un
 * commentaire écrit il y a une demi-heure n'est plus « récente » à dix minutes.
 */
export async function autoriserLigne(admin, lien, fromUid, toUserId, maintenantMs, fenetreMs) {
  const idn = await identiteAppelant(admin, fromUid);
  const avis = texteAvisServeur(lien, idn.name);
  if (avis) return { ok: true, raison: "", id: lien.id, texte: avis, kind: lien.kind, refId: lien.refId || null };
  if (lien.kind === "moderation") {
    if (lien.origine !== "serveur") return { ok: false, raison: "moderation d'origine client : refusée" };
  } else if (estLigneEvenement(lien.id)) {
    // L'événement a été vérifié AVANT que la ligne ne soit écrite ; reste la sourdine, plus bas.
  } else if (lien.kind === "mention") {
    // Transition : une ligne 'mention' d'origine client (ancien client, ou
    // migration non appliquée) ne pousse RIEN — c'est le canal qu'on ferme.
    if (lien.origine !== "serveur") return { ok: false, raison: "mention d'origine client : refusée (ASTRA-24)" };
  } else {
    // Village à 100 (A3, relecture red team du 2026-11-23) : une annulation ne pousse que
    // depuis la ligne que la BASE écrit (`prevenir_inscrits_activite`, origine serveur) —
    // une par activité et par inscrit, `push_le` faisant foi. Une ligne CLIENT
    // `event_cancelled` (que `trg_notifications_preuve` laisse écrire une fois par 24 h)
    // aurait fait d'une activité annulée, même ancienne, une liste de diffusion
    // permanente vers ses anciens inscrits. Sans colonne `origine` : client, refusée.
    if (lien.kind === "event_cancelled" && lien.origine !== "serveur") {
      return { ok: false, raison: "event_cancelled d'origine client : refusée" };
    }
    const evenement = await lienEvenement(admin, lien.kind, fromUid, toUserId, lien.refId, maintenantMs, fenetreMs);
    if (!evenement.ok) return { ok: false, raison: evenement.raison };
  }
  let genre = lien.kind;
  if (genre === "message" && lien.refId) {
    const conv = await unSeul(admin, "conversations", [["id", lien.refId]]);
    if (!conv.erreur && conv.ligne && conv.ligne.is_group === true) genre = "message_groupe";
  }
  // Une RÉPONSE se dit comme telle (2026-12-28) : elle vise souvent la publication d'un AUTRE, et
  // « a commenté ta publication » mentait. La phrase de la ligne (normalisée par la base,
  // `notifications_texte_serveur`) CHOISIT entre deux gabarits ; elle ne part jamais elle-même.
  if (genre === "comment" && / a répondu (?:à ton commentaire|avec un GIF)$/.test(String(lien.texte || ""))) genre = "comment_reponse";
  // MSG-C02, volet serveur (audit UX/UI du 2026-11-10) : un membre qui a COUPÉ
  // une conversation n'est pas réveillé par elle — ni message, ni mention.
  // Refus silencieux (même réponse qu'un blocage). Le message est livré.
  if ((lien.kind === "message" || lien.kind === "mention" || lien.kind === "message_reaction") && lien.refId
      && await membreEnSourdine(admin, lien.refId, toUserId)) {
    return { ok: false, raison: "conversation en sourdine" };
  }
  const texte = textePush(genre, idn.name);
  if (!texte) return { ok: false, raison: "genre sans gabarit : " + lien.kind };
  return { ok: true, raison: "", id: lien.id, texte, kind: lien.kind, refId: lien.refId || null };
}

// L'activité qu'une push ouvre au toucher (2026-11-28) : seulement pour un genre
// d'ACTIVITÉ et un identifiant de la forme des liens. Le service worker n'ouvre que
// `./#irl-event-<id>` ; tout le reste ouvre l'accueil, comme avant.
const GENRES_ACTIVITE = new Set(["event_update", "event_cancelled", "event_comment", "event_join",
  "event_invite", "event_accepted", "event_feedback", "event_reminder", "event_like", "event_reaction",
  "event_leave", "event_new", "event_share"]);
export function activiteDePush(kind, refId) {
  const r = String(refId == null ? "" : refId);
  return GENRES_ACTIVITE.has(String(kind || "")) && /^[\w-]{1,100}$/.test(r) ? r : null;
}

/**
 * Une push par notification, 30 par heure et par destinataire (audit 2026-11-06) — les messages à part, ci-dessous. La même ligne
 * se rejouait 40 fois dans sa fenêtre, et rien ne bornait ce qu'une personne reçoit : un blocage
 * ne ferme qu'un compte à la fois. La réservation est atomique (`push_le is null`).
 * Échec de lecture ou d'écriture = pas de push. Seule l'ABSENCE de la colonne (migration pas
 * encore appliquée) laisse passer, comme avant.
 */
// ⚠️ LES MESSAGES ONT LEUR BUDGET (2026-12-21, « chaque message prévient ») : comptés avec le reste,
// le 11e message d'une personne dans l'heure ne sonnait plus (10 par couple), et une organisatrice
// bavarde dans la discussion de son activité perdait la push de son ANNULATION. Les deux budgets
// sont disjoints : `genre === "message"` ne compte que les messages (180 par heure et par
// destinataire, 60 par couple) ; tout autre genre ne compte que les autres (30 et 10, inchangés).
export const PUSH_MESSAGES_PAR_HEURE = 180;
export async function reserverPush(admin, idNotification, toUserId, maxParHeure = 30, maintenantMs = Date.now(), fromId = null, { exigerReservation = false, genre = "" } = {}) {
  const absente = (e) => !!e && (e.code === "42703" || e.code === "PGRST204");
  if (!idNotification) return false;
  const message = genre === "message";
  if (message) maxParHeure = PUSH_MESSAGES_PAR_HEURE;
  const duGenre = (q) => message ? q.eq("kind", "message") : q.neq("kind", "message");
  const depuis = new Date(maintenantMs - 3600e3).toISOString();
  const { count, error } = await duGenre(admin.from("notifications").select("id", { count: "exact", head: true })
    .eq("user_id", toUserId)).gte("push_le", depuis).lte("push_le", new Date(maintenantMs).toISOString());
  if (absente(error)) return !exigerReservation;
  if (error || (count || 0) >= maxParHeure) return false;
  // Un seul compte ne consomme pas tout le budget d'une cible : sinon 30 notifications ordinaires la coupaient
  // de toutes ses push pendant une heure. `fromId` est lu sur la ligne, jamais sur la requête.
  if (fromId) {
    const couple = await duGenre(admin.from("notifications").select("id", { count: "exact", head: true })
      .eq("user_id", toUserId).eq("from_id", fromId)).gte("push_le", depuis).lte("push_le", new Date(maintenantMs).toISOString());
    if (couple.error || (couple.count || 0) >= Math.ceil(maxParHeure / 3)) return false;
  }
  const { data, error: e2 } = await admin.from("notifications")
    .update({ push_le: new Date(maintenantMs).toISOString() })
    .eq("id", idNotification).is("push_le", null).select("id");
  if (absente(e2)) return !exigerReservation;
  return !e2 && !!(data && data.length);
}

// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ L'ÉVÉNEMENT MÉTIER, PAS SEULEMENT LA NOTIFICATION (contre-revue Astra du
// 2026-09-15, MSG-04 PARTIEL). La ligne `notifications` exigée ci-dessus est
// écrite par L'APPELANT lui-même (la RLS l'y autorise : c'est ainsi que les
// j'aime et commentaires notifient) — « vérifier son existence ne prouve pas
// un événement métier légitime ». Une push doit donc être l'écho d'un FAIT que
// la base a accepté par ailleurs, et qui LIE l'appelant au destinataire :
//   · message  → un `conv_messages` récent de l'appelant dans la conversation
//                `ref_id`, dont le destinataire est MEMBRE ;
//   · like     → un `post_likes` de l'appelant sur la publication `ref_id`,
//                dont le destinataire est l'AUTEUR ;
//   · comment  → un `post_comments` récent de l'appelant sur `ref_id`, auteur
//                de la publication = destinataire ; ou (2026-12-28) une RÉPONSE
//                récente de l'appelant dans ce fil (`comment_interactions`), le
//                destinataire étant l'auteur du commentaire visé, ou du fil ;
//   · mention  → un message récent de l'appelant dans une conversation `ref_id`
//                dont le destinataire est membre, ou un commentaire récent de
//                l'appelant sur la publication `ref_id` (le mentionné n'en est
//                pas forcément l'auteur) ;
//   · event_join / event_feedback → `event_attendees` (appelant, `ref_id`),
//                organisateur de l'activité = destinataire ;
//   · event_comment → `event_comments` récent (appelant, `ref_id`),
//                organisateur = destinataire ;
//   · event_update → l'appelant ORGANISE `ref_id`, et le destinataire y est inscrit ;
//   · event_invite → l'activité n'est pas annulée, et la règle de la BASE
//                (`trg_notifications_preuve`) : l'appelant SUIT le destinataire
//                (abonnement accepté). Une activité PRIVÉE exige l'organisation ET la
//                ligne `event_invites`. À défaut, la règle d'avant : l'organisateur, vers
//                un inscrit ou quelqu'un avec qui il partage une conversation 1:1 ;
//   · event_cancelled → l'appelant ORGANISE `ref_id`, l'activité est ANNULÉE en
//                base (`status = 'cancelled'`), et le destinataire y est inscrit
//                (`going`, `maybe` ou `waitlist` : ceux que la base prévient) ;
//                et, en amont (`autoriserPushNotif`), la ligne est d'origine SERVEUR ;
//   · live_video → un `video_lives` de l'appelant démarré récemment, et le
//                destinataire le SUIT ;
//   · follow / follow_request / follow_accept → une ligne `follows` entre eux.
// Genre inconnu, `ref_id` absent là où il est requis, lecture en erreur : REFUS
// (fail-closed) — une push manquée vaut mieux qu'une push qui perce.
const FENETRE_EVENEMENT_MS = 10 * 60_000;

/**
 * La sourdine d'un membre pour une conversation (`conv_members.muted`,
 * migration du 2026-11-13). Vrai SEULEMENT si la ligne dit `muted === true` :
 * colonne absente (migration pas encore appliquée), ligne absente ou lecture
 * en erreur → faux. C'est une PRÉFÉRENCE, pas une barrière de sécurité : dans
 * le doute, la notification part, comme avant.
 */
export async function membreEnSourdine(admin, convId, userId) {
  if (!convId || !userId) return false;
  const r = await unSeul(admin, "conv_members", [["conv_id", String(convId)], ["user_id", String(userId)]]);
  return !r.erreur && !!r.ligne && r.ligne.muted === true;
}

// `ordre` : la colonne dont on veut la ligne la PLUS RÉCENTE. ⚠️ SANS ORDRE, LA
// PREUVE ÉTAIT LA PLUS ANCIENNE (2026-11-27, sujet 155) : `limit(1)` rend l'ordre
// du tas — en pratique le premier commentaire de la personne sur l'activité, jugé
// trop vieux par `recent`. Dès le deuxième commentaire (ou message), plus aucune
// push. Même défaut de forme que celui corrigé pour les mentions plus bas.
async function unSeul(admin, table, filtres, ordre) {
  let q = admin.from(table).select("*");
  for (const [col, v] of filtres) q = q.eq(col, v);
  if (ordre) q = q.order(ordre, { ascending: false });
  const r = await q.limit(1);
  if (!r || r.error) return { erreur: true };
  return { ligne: (r.data || [])[0] || null };
}
function recent(ligne, col, maintenant, fenetre) {
  if (!ligne) return false;
  if (!(col in ligne) || ligne[col] == null) return true;   // table sans horodatage : la ligne suffit
  const t = Date.parse(ligne[col]);
  return !Number.isNaN(t) && t >= maintenant - fenetre && t <= maintenant + 60_000;
}
async function organisateurDe(admin, eventId) {
  const r = await unSeul(admin, "events", [["id", eventId]]);
  if (r.erreur || !r.ligne) return null;
  return { author: r.ligne.author_id || null, organizer: r.ligne.organizer_id || null, co: Array.isArray(r.ligne.co_organizers) ? r.ligne.co_organizers : [],
    status: r.ligne.status == null ? "" : String(r.ligne.status), privee: r.ligne.visibilite === "privee" };
}
// Les inscrits qu'une annulation prévient (`prevenir_inscrits_activite`) : une ligne
// sans `rsvp` (colonne absente) reste une inscription, comme pour `event_update`.
const RSVP_PREVENUS = ["going", "maybe", "waitlist"];
const estOrganisateur = (o, uid) => !!o && (o.author === uid || o.organizer === uid || o.co.includes(uid));
// Une ligne sans `status` (colonne absente) vaut acceptée, comme la base (`coalesce`).
const abonnementAccepte = (l) => l.status == null || l.status === "accepted";

// ⚠️ ASTRA-24 — UNE MENTION SANS DESTINATAIRE N'EST PAS UNE MENTION.
// La branche « commentaire » n'exigeait QUE ceci : que l'appelant ait commenté
// récemment la publication `ref_id`. Elle ne regardait JAMAIS `toUserId`. Le
// commentaire de l'époque le disait lui-même — « le mentionné n'en est pas
// forcément l'auteur » — sans voir que cela ne laissait plus AUCUNE condition
// sur le destinataire : n'importe quel compte pouvait être « le mentionné ».
//
// ⚠️ ET ÇA REFERMAIT LE TROU QUE LE LIEN MÉTIER VENAIT D'OUVRIR, PAR LA PORTE
// D'À CÔTÉ. `lienNotification` prend le texte de la ligne `notifications` au
// lieu du corps de requête ; mais cette ligne, l'appelant l'écrit lui-même
// (`notifications_insert_own_author` : `from_id = auth.uid()`, non bloqué —
// mesuré en production le 2026-09-15). Commenter une publication publique,
// écrire une ligne « mention » vers n'importe qui avec le texte de son choix,
// invoquer `notify-call` : le texte libre ressortait sur l'écran verrouillé
// d'un inconnu. Le lien métier est la seule marche qui pouvait l'arrêter.
//
// CE QU'ON EXIGE MAINTENANT, et c'est ce que le client prétend faire : que le
// commentaire mentionne VRAIMENT cette personne. `_notifyCommentMentions`
// (app-04) cherche `@<nom>` dans le texte ; on cherche le même `@<nom>`, avec
// la même règle, dans le commentaire réellement écrit. Une mention devient
// alors un acte PUBLIC et vérifiable, pas une déclaration.
//
// ⚠️ LA RÈGLE DE COMPARAISON EST CELLE DU CLIENT, À LA LETTRE (`toLowerCase`,
// sous-chaîne, pas de normalisation d'accents). En durcir une seule moitié
// ferait REFUSER des mentions légitimes — une garde qui coupe le service
// qu'elle protège est un défaut, pas une précaution.
// ⚠️ `profiles.username` N'A PAS D'INDEX UNIQUE (écrit dans le dépôt) : deux
// comptes peuvent porter le même nom, et tous deux passeront cette garde. Ce
// n'est pas un contournement, c'est la sémantique du produit — la mention est
// ambiguë à l'écriture. Ce qui est fermé, c'est le destinataire ARBITRAIRE.
export function mentionne(texte, nom) {
  if (typeof texte !== "string" || typeof nom !== "string" || !nom) return false;
  return texte.toLowerCase().indexOf("@" + nom.toLowerCase()) > -1;
}

/**
 * Une RÉPONSE récente de l'appelant dans ce fil, qui concerne le destinataire (2026-12-28).
 * « a répondu à ton commentaire » s'affichait dans la cloche et ne sonnait JAMAIS (0 sur 7 en
 * 60 jours) : la preuve n'admettait qu'un commentaire de premier niveau, vers l'auteur de la
 * publication. Même règle que la base (`trg_notifications_preuve`) : le commentaire visé est
 * du destinataire — sous une publication, sous une activité, ou une autre réponse.
 * Rend true / false, ou null sur une lecture en erreur (le refus revient à l'appelant).
 */
async function reponseVersLui(admin, ref, fromUid, toUserId, auteurDuFil, maintenant, fenetre) {
  const r = await admin.from("comment_interactions").select("comment_id, created_at")
    .eq("post_id", ref).eq("user_id", fromUid).eq("kind", "reply")
    .order("created_at", { ascending: false }).limit(10);
  if (!r || r.error) return null;
  for (const rep of r.data || []) {
    if (!recent(rep, "created_at", maintenant, fenetre)) continue;
    if (auteurDuFil) return true;
    const auteur = await auteurDuCommentaire(admin, rep.comment_id, ref);
    if (auteur.erreur) return null;
    if (auteur.id === toUserId) return true;
    // Une réponse lue du serveur porte « srep_<date> », qu'aucune table ne porte (app-08) :
    // la base la résout dans le fil — une réponse du destinataire, ici.
    if (/^srep_/.test(String(rep.comment_id || ""))) {
      const s = await unSeul(admin, "comment_interactions", [["post_id", ref], ["user_id", toUserId], ["kind", "reply"]]);
      if (s.erreur) return null;
      if (s.ligne) return true;
    }
  }
  return false;
}

/** L'auteur d'un commentaire (publication, activité ou réponse) DANS ce fil : { id } ou { erreur }. */
export async function auteurDuCommentaire(admin, commentId, ref) {
  const id = String(commentId || "");
  for (const [table, colFil, colAuteur] of [["post_comments", "post_id", "author_id"], ["event_comments", "event_id", "author_id"], ["comment_interactions", "post_id", "user_id"]]) {
    const r = await unSeul(admin, table, [["id", id], [colFil, ref]]);
    if (r.erreur) return { erreur: true };
    if (r.ligne) return { id: r.ligne[colAuteur] || null };
  }
  return { id: null };
}

async function mentionDansUnCommentaire(admin, postId, fromUid, toUserId, maintenant, fenetre) {
  const prof = await unSeul(admin, "profiles", [["id", toUserId]]);
  if (prof.erreur) return { erreur: "lecture profiles" };
  const nom = prof.ligne && typeof prof.ligne.username === "string" ? prof.ligne.username.trim() : "";
  if (!nom) return { erreur: "destinataire sans nom : aucune mention ne peut le désigner" };
  // ⚠️ ON LIT PLUSIEURS COMMENTAIRES, ET DANS L'ORDRE. `unSeul` fait `.limit(1)`
  // SANS `order` : quelle ligne revient dépend du plan. Pour une simple
  // existence c'était sans effet ; ici il faut le commentaire QUI MENTIONNE,
  // et un appelant qui a commenté deux fois le même fil en aurait été privé au
  // hasard — une garde intermittente se lit comme une panne.
  const r = await admin.from("post_comments").select("content, created_at")
    .eq("post_id", postId).eq("author_id", fromUid)
    .order("created_at", { ascending: false }).limit(20);
  if (!r || r.error) return { erreur: "lecture post_comments" };
  for (const com of r.data || []) {
    if (!recent(com, "created_at", maintenant, fenetre)) continue;
    if (mentionne(com.content, nom)) return { ok: true };
  }
  return { ok: false };
}

/**
 * L'événement métier qui justifie une push de genre `kind`, de `fromUid` vers
 * `toUserId`, à propos de `refId`. Rend `{ ok, raison }`.
 */
export async function lienEvenement(admin, kind, fromUid, toUserId, refId, maintenantMs, fenetreMs) {
  const maintenant = typeof maintenantMs === "number" ? maintenantMs : Date.now();
  const fenetre = typeof fenetreMs === "number" ? fenetreMs : FENETRE_EVENEMENT_MS;
  const k = String(kind || "");
  const ref = refId == null ? "" : String(refId);
  try {
    if (k === "message" || k === "mention") {
      if (ref) {
        const msg = await unSeul(admin, "conv_messages", [["conv_id", ref], ["from_id", fromUid]], "created_at");
        if (msg.erreur) return { ok: false, raison: "lecture conv_messages" };
        const membre = await unSeul(admin, "conv_members", [["conv_id", ref], ["user_id", toUserId]]);
        if (membre.erreur) return { ok: false, raison: "lecture conv_members" };
        if (msg.ligne && membre.ligne && recent(msg.ligne, "created_at", maintenant, fenetre)) return { ok: true, raison: "" };
        if (k === "mention") {
          const v = await mentionDansUnCommentaire(admin, ref, fromUid, toUserId, maintenant, fenetre);
          if (v.erreur) return { ok: false, raison: v.erreur };
          if (v.ok) return { ok: true, raison: "" };
        }
      }
      return { ok: false, raison: "aucun message ni commentaire récent de l'appelant DÉSIGNANT le destinataire" };
    }
    if (k === "like" || k === "comment") {
      if (!ref) return { ok: false, raison: "ref_id absent" };
      const post = await unSeul(admin, "posts", [["id", ref]]);
      if (post.erreur) return { ok: false, raison: "lecture posts" };
      const auteurDuFil = !!post.ligne && post.ligne.author_id === toUserId;
      if (auteurDuFil) {
        const fait = k === "like"
          ? await unSeul(admin, "post_likes", [["post_id", ref], ["user_id", fromUid]])
          : await unSeul(admin, "post_comments", [["post_id", ref], ["author_id", fromUid]], "created_at");
        if (fait.erreur) return { ok: false, raison: "lecture " + (k === "like" ? "post_likes" : "post_comments") };
        if (fait.ligne && recent(fait.ligne, "created_at", maintenant, fenetre)) return { ok: true, raison: "" };
      }
      if (k === "comment") {
        const reponse = await reponseVersLui(admin, ref, fromUid, toUserId, auteurDuFil, maintenant, fenetre);
        if (reponse === null) return { ok: false, raison: "lecture des réponses" };
        if (reponse) return { ok: true, raison: "" };
      }
      return { ok: false, raison: auteurDuFil ? "aucun " + k + " récent de l'appelant sur cette publication" : "le destinataire n'est pas l'auteur de la publication" };
    }
    if (k === "event_join" || k === "event_feedback" || k === "event_comment") {
      if (!ref) return { ok: false, raison: "ref_id absent" };
      const org = await organisateurDe(admin, ref);
      if (!estOrganisateur(org, toUserId)) return { ok: false, raison: "le destinataire n'organise pas cette activité" };
      const fait = k === "event_comment"
        ? await unSeul(admin, "event_comments", [["event_id", ref], ["author_id", fromUid]], "created_at")
        : await unSeul(admin, "event_attendees", [["event_id", ref], ["user_id", fromUid]]);
      if (fait.erreur) return { ok: false, raison: "lecture " + (k === "event_comment" ? "event_comments" : "event_attendees") };
      if (fait.ligne && recent(fait.ligne, k === "event_feedback" ? "rated_at" : "created_at", maintenant, fenetre)) return { ok: true, raison: "" };
      return { ok: false, raison: "aucune participation ni commentaire récent de l'appelant" };
    }
    if (k === "event_update" || k === "event_invite") {
      if (!ref) return { ok: false, raison: "ref_id absent" };
      const org = await organisateurDe(admin, ref);
      if (k === "event_invite") {
        if (!org) return { ok: false, raison: "activité introuvable" };
        if (org.status === "cancelled") return { ok: false, raison: "l'activité est annulée" };
        if (org.privee) {
          if (!estOrganisateur(org, fromUid)) return { ok: false, raison: "activité privée : l'appelant ne l'organise pas" };
          const invite = await unSeul(admin, "event_invites", [["event_id", ref], ["user_id", toUserId]]);
          if (invite.erreur) return { ok: false, raison: "lecture event_invites" };
          return invite.ligne ? { ok: true, raison: "" } : { ok: false, raison: "activité privée : le destinataire n'est pas invité" };
        }
        const suivi = await unSeul(admin, "follows", [["follower_id", fromUid], ["following_id", toUserId]]);
        if (suivi.erreur) return { ok: false, raison: "lecture follows" };
        if (suivi.ligne && abonnementAccepte(suivi.ligne)) return { ok: true, raison: "" };
      }
      if (!estOrganisateur(org, fromUid)) return { ok: false, raison: "l'appelant n'organise pas cette activité" };
      const inscrit = await unSeul(admin, "event_attendees", [["event_id", ref], ["user_id", toUserId]]);
      if (inscrit.erreur) return { ok: false, raison: "lecture event_attendees" };
      if (inscrit.ligne) return { ok: true, raison: "" };
      if (k === "event_invite") return lienAppel(admin, fromUid, toUserId);
      return { ok: false, raison: "le destinataire n'est pas inscrit" };
    }
    if (k === "event_cancelled") {
      if (!ref) return { ok: false, raison: "ref_id absent" };
      const org = await organisateurDe(admin, ref);
      if (!estOrganisateur(org, fromUid)) return { ok: false, raison: "l'appelant n'organise pas cette activité" };
      // « Annulée » ne se pousse que d'une activité annulée EN BASE : une ligne
      // `event_cancelled` écrite sur une activité vivante ne réveille personne.
      if (org.status !== "cancelled") return { ok: false, raison: "l'activité n'est pas annulée" };
      const inscrit = await unSeul(admin, "event_attendees", [["event_id", ref], ["user_id", toUserId]]);
      if (inscrit.erreur) return { ok: false, raison: "lecture event_attendees" };
      if (!inscrit.ligne) return { ok: false, raison: "le destinataire n'est pas inscrit" };
      if ("rsvp" in inscrit.ligne && inscrit.ligne.rsvp != null && !RSVP_PREVENUS.includes(inscrit.ligne.rsvp)) {
        return { ok: false, raison: "le destinataire n'est pas inscrit" };
      }
      return { ok: true, raison: "" };
    }
    if (k === "live_video") {
      // La ligne la PLUS RÉCENTE (2026-12-28) : sans ordre, c'était le premier direct de la
      // personne, trop vieux dès le deuxième — 1 push sur 5 en production.
      const live = await unSeul(admin, "video_lives", [["author_id", fromUid]], "started_at");
      if (live.erreur) return { ok: false, raison: "lecture video_lives" };
      if (!live.ligne || !recent(live.ligne, "started_at", maintenant, fenetre)) return { ok: false, raison: "aucun live récent de l'appelant" };
      if (live.ligne.status != null && live.ligne.status !== "live") return { ok: false, raison: "le direct est terminé" };
      const suit = await unSeul(admin, "follows", [["follower_id", toUserId], ["following_id", fromUid]]);
      if (suit.erreur) return { ok: false, raison: "lecture follows" };
      return suit.ligne && abonnementAccepte(suit.ligne) ? { ok: true, raison: "" } : { ok: false, raison: "le destinataire ne suit pas l'appelant" };
    }
    if (k === "follow" || k === "follow_request" || k === "follow_accept") {
      const a = await unSeul(admin, "follows", [["follower_id", fromUid], ["following_id", toUserId]]);
      if (a.erreur) return { ok: false, raison: "lecture follows" };
      if (a.ligne) return { ok: true, raison: "" };
      const b = await unSeul(admin, "follows", [["follower_id", toUserId], ["following_id", fromUid]]);
      if (b.erreur) return { ok: false, raison: "lecture follows" };
      return b.ligne ? { ok: true, raison: "" } : { ok: false, raison: "aucun abonnement entre les deux comptes" };
    }
    return { ok: false, raison: "genre de notification inconnu : " + k };
  } catch (_e) { return { ok: false, raison: "exception" }; }
}

// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ UNE DIFFUSION SE POUSSE EN UNE INVOCATION (2026-11-28, sujets 140 et 154).
// La base écrit désormais elle-même les lignes d'une diffusion — tous les membres
// d'une conversation (`notifier_message_conversation`), tous les inscrits d'une
// activité (`prevenir_inscrits_activite`) —, mais la push partait du navigateur de
// l'émetteur, UNE invocation de `notify-call` par destinataire : 20 par minute au
// plus (plafond par appelant), donc 20 téléphones réveillés sur 99, aucun depuis un
// appareil qui ne connaissait pas la liste, et les autres pushes de l'émetteur
// refusées pendant la minute. `{ type: "diffusion", genre, refId, msgId? }` compte
// pour UNE unité de plafond : la fonction relit ELLE-MÊME les lignes que la base
// vient d'écrire, et rien d'autre :
//   · d'origine SERVEUR (un client ne les forge pas : `trg_notifications_origine`),
//     de l'appelant, de CE genre, pour CETTE référence, récentes (2 min), sans
//     push encore (`push_le` nul — `reserverPush` la réserve ensuite, une à une) ;
//   · un message : l'appelant est MEMBRE et AUTEUR d'un message récent de la
//     conversation, et la ligne porte l'identifiant de CE message (`n_<msgId>_…`) ;
//   · une activité : l'appelant l'ORGANISE ; « annulée » exige l'annulation EN BASE ;
//     la ligne est une diffusion (`n_pi_` + 20 hexadécimaux : ni un retrait, ni un refus).
// Blocages relus (dans les deux sens) et sourdine (message) : une ligne écrite avant
// un blocage ne pousse pas. Lecture en erreur = refus (fail-closed), comme le reste.
// Rend `{ ok, raison, lignes: [{ id, user_id }], reste, texte, kind }` ; `reste` :
// d'autres lignes attendent au-delà de MAX_LIGNES_DIFFUSION (le client rappelle).
export const MAX_LIGNES_DIFFUSION = 200;
const GENRES_DIFFUSION = Object.freeze(["message", "event_update", "event_cancelled"]);
const ID_DIFFUSION_ACTIVITE = /^n_pi_[0-9a-f]{20}$/;

export async function lignesDiffusion(admin, fromUid, demande, maintenantMs) {
  const maintenant = typeof maintenantMs === "number" ? maintenantMs : Date.now();
  const refus = (raison) => ({ ok: false, raison, lignes: [], reste: false });
  const d = demande && typeof demande === "object" ? demande : {};
  const genre = typeof d.genre === "string" ? d.genre : "";
  const ref = typeof d.refId === "string" ? d.refId : "";
  const msgId = typeof d.msgId === "string" ? d.msgId : "";
  if (!GENRES_DIFFUSION.includes(genre)) return refus("genre de diffusion inconnu");
  // Les caractères d'un identifiant, rien d'autre : la valeur entre dans des filtres.
  if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(ref)) return refus("référence invalide");
  try {
    let garderId;
    let groupe = false;
    if (genre === "message") {
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(msgId)) return refus("message invalide");
      const msg = await unSeul(admin, "conv_messages", [["id", msgId], ["conv_id", ref], ["from_id", fromUid]]);
      if (msg.erreur) return refus("lecture conv_messages");
      if (!msg.ligne || !recent(msg.ligne, "created_at", maintenant, FENETRE_EVENEMENT_MS)) return refus("aucun message récent de l'appelant");
      const moi = await unSeul(admin, "conv_members", [["conv_id", ref], ["user_id", fromUid]]);
      if (moi.erreur) return refus("lecture conv_members");
      if (!moi.ligne) return refus("l'appelant n'est pas membre");
      const conv = await unSeul(admin, "conversations", [["id", ref]]);
      groupe = !conv.erreur && !!conv.ligne && conv.ligne.is_group === true;
      const prefixe = "n_" + msgId + "_";
      garderId = (id) => id.startsWith(prefixe);
    } else {
      const org = await organisateurDe(admin, ref);
      if (!estOrganisateur(org, fromUid)) return refus("l'appelant n'organise pas cette activité");
      if (genre === "event_cancelled" && org.status !== "cancelled") return refus("l'activité n'est pas annulée");
      garderId = (id) => ID_DIFFUSION_ACTIVITE.test(id);
    }
    const depuis = new Date(maintenant - FENETRE_NOTIF_MS).toISOString();
    const r = await admin.from("notifications").select("id, user_id, created_at")
      .eq("from_id", fromUid).eq("kind", genre).eq("ref_id", ref).eq("origine", "serveur").is("push_le", null)
      .gte("created_at", depuis).order("created_at", { ascending: true }).limit(MAX_LIGNES_DIFFUSION * 2);
    if (!r || r.error) return refus("lecture notifications");
    const vues = new Set();
    let lignes = (r.data || []).filter((l) => l && typeof l.id === "string" && garderId(l.id)
      && typeof l.user_id === "string" && l.user_id && l.user_id !== fromUid && !vues.has(l.id) && vues.add(l.id));
    const reste = lignes.length > MAX_LIGNES_DIFFUSION;
    lignes = lignes.slice(0, MAX_LIGNES_DIFFUSION);
    if (lignes.length) {
      const ids = lignes.map((l) => l.user_id);
      const [b1, b2] = await Promise.all([
        admin.from("blocks").select("blocker_id, blocked_id").eq("blocker_id", fromUid).in("blocked_id", ids),
        admin.from("blocks").select("blocker_id, blocked_id").eq("blocked_id", fromUid).in("blocker_id", ids),
      ]);
      if (!b1 || b1.error || !b2 || b2.error) return refus("lecture blocks");
      const bloques = new Set([...(b1.data || []).map((x) => x.blocked_id), ...(b2.data || []).map((x) => x.blocker_id)]);
      let sourdine = new Set();
      if (genre === "message") {
        // Une PRÉFÉRENCE, comme `membreEnSourdine` : lecture en erreur → la push part.
        const s = await admin.from("conv_members").select("user_id, muted").eq("conv_id", ref).in("user_id", ids).eq("muted", true);
        if (s && !s.error) sourdine = new Set((s.data || []).map((x) => x.user_id));
      }
      lignes = lignes.filter((l) => !bloques.has(l.user_id) && !sourdine.has(l.user_id));
    }
    const idn = await identiteAppelant(admin, fromUid);
    const texte = textePush(genre === "message" && groupe ? "message_groupe" : genre, idn.name);
    return { ok: true, raison: "", lignes: lignes.map((l) => ({ id: l.id, user_id: l.user_id })), reste, texte, kind: genre };
  } catch (_e) { return refus("exception"); }
}
