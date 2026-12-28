// ---- MESSAGERIE TEMPS RÉEL ----

// Motif POSIX (pour `imatch`) qui trouve une saisie quelles que soient ses
// accentuations : « lea » → « l[eéèêë]a ». Rend "" si la saisie, une fois
// pliée et réduite au jeu sûr (lettres, chiffres, espace, ' et -), est vide.
// Aucun métacaractère de regex ni de syntaxe PostgREST ne peut y entrer.
var _VARIANTES_ACCENTS = { a: "aàâäáãå", e: "eéèêë", i: "iîïíì", o: "oôöóòõ", u: "uùûüú", c: "cç", y: "yÿ", n: "nñ" };
function _motifSansAccents(q) {
  var plie = (typeof plierRecherche === "function") ? plierRecherche(q) : String(q || "").toLowerCase();
  plie = plie.replace(/[^a-z0-9 '\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!plie) return "";
  return plie.split("").map(function (ch) {
    if (_VARIANTES_ACCENTS[ch]) return "[" + _VARIANTES_ACCENTS[ch] + "]";
    if (ch === "-") return "[-]";
    return ch;
  }).join("");
}

// PURE : la saisie, pliée et réduite aux lettres et chiffres, a-t-elle au moins
// RECHERCHE_PERSONNES_MIN caractères ? (verrou : tests/unit/abus-capacite.test.mjs)
var RECHERCHE_PERSONNES_MIN = 3;
function recherchePersonnesAssezLongue(q) {
  var plie = (typeof plierRecherche === "function") ? plierRecherche(q) : String(q || "").toLowerCase();
  return String(plie || "").replace(/[^a-z0-9]/g, "").length >= RECHERCHE_PERSONNES_MIN;
}

async function supaSearchUsers(query) {
  try {
    const cleanQuery = (query || "").trim();

    if (!cleanQuery || cleanQuery.length === 0) {
      return [];
    }

    // ⚠️ Neutraliser les métacaractères du filtre PostgREST `.or()` : une virgule
    // sépare les conditions, les parenthèses groupent, et `%`/`_` sont des
    // jokers `ilike`. Sans ça, chercher « a,b » ou « (x) » cassait la requête
    // (0 résultat) — voire injectait une condition. On retire , ( ) et on
    // échappe les jokers ; on borne aussi la longueur.
    const avecArobase = cleanQuery.startsWith("@");
    const prefixe = (avecArobase ? cleanQuery.slice(1) : cleanQuery).toLowerCase();
    const parHandle = /^[a-z0-9._]{1,30}$/.test(prefixe) && (avecArobase || prefixe.length >= 3);
    const safe = cleanQuery.slice(0, 60).replace(/[,()*]/g, " ").replace(/[%_]/g, "").trim();
    const parNom = !avecArobase && recherchePersonnesAssezLongue(safe);
    if (!parHandle && !parNom) return [];

    const colonnes = "id, username, handle, emoji, color, passion_id, passions, bio, avatar_url";
    const motif = _motifSansAccents(safe);
    const vide = { data: [] };
    // ASCII en collation C : le préfixe exact précède ses prolongements.
    // Les points et les tirets bas sont littéraux. L'index borne les résultats avant le transfert.
    const [identifiants, noms] = await Promise.all([
      parHandle ? supa.from("profiles").select(colonnes).gte("handle", prefixe)
        .lt("handle", prefixe + "{").order("handle").limit(30) : vide,
      parNom ? supa.from("profiles").select(colonnes).or(motif
        ? `username.imatch.${motif},bio.imatch.${motif}`
        : `username.ilike.%${safe}%,bio.ilike.%${safe}%`).limit(30) : vide
    ]);
    const error = identifiants.error || noms.error;
    const parId = new Map();
    for (const ligne of [...(identifiants.data || []), ...(noms.data || [])]) parId.set(ligne.id, ligne);
    const data = [...parId.values()];

    // LOT-28 (audit UX/UI du 2026-11-10, MSG-C23) : une panne n'est pas une
    // absence. Le tableau vide porte `echec` : l'appelant dit « Pas de connexion »
    // au lieu de « Aucun utilisateur trouvé ».
    if (error) return _rechercheEchouee();
    if (!data) return [];

    const results = data.map(profile => {
      // Passions : colonne jsonb d'abord, fallback sur passion_id si vide
      let passions = [];
      // `passionsPubliques` retire les passions ARCHIVÉES : elles sont publiées
      // (pour ne jamais être perdues) mais ne doivent pas s'afficher chez autrui.
      const _pubs = (typeof passionsPubliques === "function") ? passionsPubliques(profile.passions) : (profile.passions || []);
      if (_pubs.length > 0) {
        passions = _pubs; // [{id, emoji, label}]
      } else if (profile.passion_id) {
        passions = [{ id: profile.passion_id, emoji: profile.emoji || "✨", label: "" }];
      }
      try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: profile.id, username: profile.username, handle: profile.handle, emoji: profile.emoji, color: profile.color, avatar_url: profile.avatar_url, passion_id: profile.passion_id, bio: profile.bio }); } catch(e) {}
      return {
        id: profile.id,
        username: profile.username || "Passionné",
        handle: profile.handle || "",
        emoji: profile.emoji || "✨",
        color: profile.color || "#8b5cf6",
        photoUrl: profile.avatar_url || null,
        bio: profile.bio || "",
        passions
      };
    });
    // LOT-11 (REC-C16) : « tom » rendait Victor Aubry (bio « … automobile … »).
    // Le pseudo compte partout ; la bio, en DÉBUT DE MOT sous 4 lettres. Les
    // pseudos qui correspondent passent devant.
    const _q = (typeof plierRecherche === "function") ? plierRecherche(cleanQuery) : cleanQuery.toLowerCase();
    const _pli = (x) => (typeof plierRecherche === "function") ? plierRecherche(x || "") : String(x || "").toLowerCase();
    const _parPseudo = (r) => _pli(r.username).includes(_q);
    const _parBio = (r) => _q.length >= 4 ? _pli(r.bio).includes(_q) : _pli(r.bio).split(/[^a-z0-9]+/).some((mot) => mot.startsWith(_q));
    const rang = (r) => {
      if (parHandle && r.handle === prefixe) return 4;
      if (parHandle && r.handle.startsWith(prefixe)) return 3;
      if (parNom && _parPseudo(r)) return 2;
      if (parNom && _parBio(r)) return 1;
      return 0;
    };
    return results.filter((r) => rang(r) > 0)
      .sort((a, b) => rang(b) - rang(a))
      .slice(0, 8);
  } catch(e) {
    console.error("[SEARCH] Error:", e);
    return _rechercheEchouee();
  }
}

function _rechercheEchouee() {
  const vide = [];
  vide.echec = true;
  return vide;
}

// LOT-43 (audit UX/UI du 2026-11-10, MSG-C22) : `idImpose` (facultatif) crée la
// conversation sous l'identifiant d'un BROUILLON local — celui que le fil affiche
// déjà —, au premier message. Rejouable : un conflit de clé (23505, la ligne
// existe déjà d'un essai précédent dont la réponse s'est perdue) n'est pas un
// échec, ni pour la conversation ni pour un membre.
async function supaCreateConversation(withUserId, _passion, idImpose) {
  try {
    await supaEnsureProfileExists();
    const convId = idImpose || ("conv_" + uid());
    const _dejaLa = (r) => r && r.error && /23505|duplicate|already exists/i.test(String(r.error.code || "") + " " + String(r.error.message || ""));
    const rConv = await supa.from("conversations").insert({
      id: convId, is_group: false,
      passion_id: null, created_by: MY_UID,
    });
    if (rConv.error && !(idImpose && _dejaLa(rConv))) {
      if (idImpose) supaCreateConversation.dernierRefus = (Number(rConv.status) === 403 || String(rConv.error.code || "") === "42501") ? "42501" : null;
      console.warn("Conv error (conversations):", rConv.error.message); return null;
    }
    // Inserts séparés : un échec sur l'autre membre ne doit pas annuler le nôtre.
    // ⚠️ L'ajout de l'AUTRE membre exige la policy de migration_fix_conv_members_insert.sql
    // (sans elle, RLS v2 refuse → la conv serait invisible pour le destinataire).
    let rMe = await supa.from("conv_members").insert({ conv_id: convId, user_id: MY_UID });
    let rHim = await supa.from("conv_members").insert({ conv_id: convId, user_id: withUserId });
    if (idImpose) {
      if (_dejaLa(rMe)) rMe = { error: null };
      if (_dejaLa(rHim)) rHim = { error: null };
      // ⚠️ JAMAIS DE NETTOYAGE SOUS UN ID IMPOSÉ (relecture audit-passio, LOT-43) :
      // la conversation peut EXISTER déjà (créée par l'autre) — le DELETE ci-dessous
      // m'en retirait, et « Suppression admin » retirait les DEUX membres. On
      // rend le verdict : `supaCreateConversation.dernierRefus` porte le code
      // d'un refus de règle (42501 : pas créateur, blocage), sinon null.
      supaCreateConversation.dernierRefus = null;
      const _refus = (r) => r && r.error && (Number(r.status) === 403 || String(r.error.code || "") === "42501");
      if (rMe.error || rHim.error) {
        supaCreateConversation.dernierRefus = (_refus(rMe) || _refus(rHim)) ? "42501" : null;
        console.warn("Conv error (conv_members, id imposé):", (rMe.error || rHim.error).message);
        return null;
      }
      return convId;
    }
    if (rMe.error || rHim.error) {
      console.warn("Conv error (conv_members):", (rMe.error || rHim.error).message);
      // Conversation inutilisable côté serveur → nettoyer et laisser le fallback local
      try { await supa.from("conv_members").delete().eq("conv_id", convId); } catch(e) {}
      try { await supa.from("conversations").delete().eq("id", convId); } catch(e) {}
      return null;
    }
    return convId;
  } catch(e) { console.warn("Conv error:", e); return null; }
}

// `rapport` (facultatif, LOT-5 / MSG-C04) : reçoit `refuses`, les membres dont
// l'ajout a été refusé par la base — l'appelant le dit au lieu d'annoncer un
// groupe complet. La valeur rendue (l'identifiant ou null) ne change pas.
async function supaCreateGroup(groupName, memberIds, passionId, rapport) {
  if (rapport) rapport.refuses = [];
  // ⚠️ SDK NON CHARGÉ (revue du lot C-02, 06/11) : le client de repli rend
  // `{ error: null }` à tout, donc un groupe « créé » ici aurait reçu un `grp_…`
  // sans exister en base — et `removeGroupMember`, qui ne reconnaît une ébauche
  // locale qu'à son préfixe `conv_grp_`, n'aurait plus jamais pu en retirer un
  // membre. Sans SDK, rien n'est créé : l'appelant garde l'ébauche `conv_grp_…`.
  if (!window._supaReal) return null;
  try {
    await supaEnsureProfileExists();
    const convId = "grp_" + uid();
    const rConv = await supa.from("conversations").insert({
      id: convId, is_group: true,
      // Politique FACULTATIVE (ADR-010) : une conversation existe pour ses
      // membres, pas pour son classement.
      group_name: groupName, passion_id: optionalCanonicalPassion(passionId),
      created_by: MY_UID,
    });
    if (rConv.error) { console.warn("Group error (conversations):", rConv.error.message); return null; }
    const members = [...new Set([MY_UID, ...memberIds])].map(u => ({ conv_id: convId, user_id: u }));
    // Inserts séparés (cf. supaCreateConversation) : au moins les membres permis passent.
    let anyMemberError = null;
    for (const m of members) {
      const r = await supa.from("conv_members").insert(m);
      if (r.error && m.user_id !== MY_UID) { anyMemberError = r.error; if (rapport) rapport.refuses.push(m.user_id); }
    }
    if (anyMemberError) console.warn("Group error (conv_members):", anyMemberError.message);
    // « X t'a ajouté·e à un groupe » (2026-12-28) : le message de bienvenue ne prévenait personne.
    // Le serveur ne garde que ceux que la base a vraiment acceptés.
    try { _signalerEvenement("groupe", convId, members.map(m => m.user_id)); } catch (e) {}
    return convId;
  } catch(e) { return null; }
}

// ⚠️ `supaSendMessage` A ÉTÉ RETIRÉE ICI LE 2026-09-10, ET C'EST ELLE QUI A
// RENDU LE DÉFAUT INVISIBLE. C'était une écriture MORTE — aucun appelant dans
// tout le dépôt — mais elle portait le seul appel à `_notifierMessage`. Le
// correctif du 2026-09-09 a donc été écrit, testé par 12 cas et documenté dans
// CLAUDE.md… sur un chemin que personne n'emprunte. Les deux voies réelles sont
// `_sendTextToSupa` (app-04, texte) et `sendMessageToSupabase` (app-09, média),
// qui appellent désormais `_notifierMessage` dans leur branche de succès.
//
// Une fonction morte qui double une fonction vivante est pire qu'un trou : elle
// donne au correctif un endroit plausible où se poser, et aux tests un endroit
// plausible où être verts. Ne pas la réintroduire.

// ══════════════════════════════════════════════════════════════════════════
// NOTIFIER UN MESSAGE PRIVÉ  (2026-09-09)
// ══════════════════════════════════════════════════════════════════════════
// Un message envoyé ne créait AUCUNE ligne `notifications` : la cloche du
// destinataire ne s'allumait que si son application était OUVERTE à l'instant
// exact de l'envoi (`pushNotification` local, dans `_handleIncomingConvMessage`).
// Application fermée = message découvert par hasard en ouvrant Messages, sans
// cloche et sans push — c'est le défaut rapporté le 2026-09-09 (« elle a bien
// reçu le message mais pas la notification »). Mesuré en production : la table
// `notifications` ne portait AUCUNE ligne `kind = 'message'`, alors que
// `_notifEmoji` (✉️) et `openNotifTarget` (→ `openConversation`) la connaissent
// depuis toujours. Le tuyau existait, personne n'y versait rien.
//
// ⚠️ L'IDENTIFIANT EST DÉTERMINISTE — `n_<msgId>_<8 premiers car. du destinataire>` —
// et c'est LUI qui empêche la notification en DOUBLE : le destinataire en ligne
// fabrique exactement le même pour sa notification locale, et la dédup par id
// (`pushNotification`, `mergeSupaNotifs`) écarte celle qui arrive en second.
// Un identifiant par DESTINATAIRE, jamais un seul par message : la clé primaire
// refuserait la deuxième ligne d'un groupe, en silence.
//
// ⚠️ CHAQUE MESSAGE PRÉVIENT (2026-12-21, Benjamin : « les notifications pour tous
// les messages, même ceux des groupes et des événements »). Jusque-là, une seule
// notification partait par conversation et par fenêtre de 5 minutes : mesuré le
// 21/12 dans la discussion d'une activité, trois messages en une minute, UNE
// notification — les deux suivants sont restés muets. La fenêtre est retirée ici
// ET en base (`migration_notifier_chaque_message_2026-12-21.sql`). Ce qui retient
// encore une rafale : 20 diffusions par minute et par compte et le budget du jour
// (base) ; 30 invocations par minute et 600 par heure, 60 pushes par heure d'une
// même personne et 180 par destinataire (`notify-call`, seau et budget propres aux
// messages). Sur le téléphone les pushes de message partagent
// UNE étiquette (`passio-notif-message`, sw.js) : la suivante REMPLACE la
// précédente et sonne, elles ne s'empilent pas ; dans la cloche, les messages
// d'une même conversation tiennent sur UNE ligne (`_regrouperNotifs`).
// ⚠️ LES PLAFONDS DU SERVEUR, PAS UNE BOUCLE SANS FIN (2026-11-27, sujet 154). Une
// ligne par membre et une push par ligne, en moins d'une seconde : la base refuse
// au-delà de 60 lignes par minute et par émetteur (`notifications_limiter_debit`,
// P0001), `notify-call` au-delà de 20 invocations (et le refus vaut aussi pour les
// autres pushes de l'expéditeur dans la minute — j'aime, commentaire, appel). Dans
// un groupe de 100, 39 requêtes partaient pour rien, 40 pushes en 429. Correctif
// CLIENT minimal, en attendant la diffusion par la base (fonction
// `notifier_message_conversation` sur le modèle de `prevenir_inscrits_activite`,
// une seule invocation de push « conversation » côté service_role) :
//   · lecture ORDONNÉE des membres (`user_id`) — un ordre stable, pas celui du tas ;
//   · au plus MSG_NOTIF_LIGNES_MAX lignes (marge sous 60 pour les autres
//     notifications de la minute) et MSG_NOTIF_PUSH_MAX pushes ;
//   · arrêt au premier refus de DÉBIT : les suivantes seraient refusées aussi.
var MSG_NOTIF_LIGNES_MAX = 50;
var MSG_NOTIF_PUSH_MAX = 15;

async function _notifierMessage(convId, msgId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !convId || !msgId) return;

    // ⚠️ LA BASE DIFFUSE (2026-11-28, sujet 154) : `notifier_message_conversation`
    // écrit TOUTES les lignes (membre et auteur vérifiés, hors sourdine, blocage et
    // compte en suppression, origine serveur hors du plafond par ligne), puis UNE
    // invocation de `notify-call` pousse tous les destinataires. La boucle
    // ci-dessous n'est plus que le REPLI d'une base pas encore migrée (fonction
    // ABSENTE). Un refus (débit, base d'avant le 21/12 dont la fenêtre de 5 min
    // est encore ouverte) ou une panne n'y retombe PAS : elle tronquerait à 50 en
    // se croyant utile.
    var diffusion = await supaNotifierMessageConversation(convId, msgId);
    if (diffusion.ok) {
      if (diffusion.prevenus > 0) _pousserDiffusionMessage(convId, msgId);
      return;
    }
    if (!diffusion.absente) return;

    // Destinataires = les AUTRES membres. On les demande à la base plutôt qu'à
    // l'état local : une conversation reçue à l'instant peut n'avoir aucun
    // `userIds` en mémoire, et on notifierait alors personne.
    var { data: membres } = await supa.from("conv_members").select("user_id").eq("conv_id", convId).order("user_id", { ascending: true });
    var cibles = (membres || []).map(function (m) { return m.user_id; })
      .filter(function (u) { return u && u !== MY_UID; });
    if (!cibles.length) return;

    var conv = null;
    try { conv = (getConversations() || []).find(function (c) { return c && c.id === convId; }); } catch (e) {}
    var prof = (typeof currentProfile === "function") ? currentProfile() : null;
    var nom = (prof && prof.name) || "Quelqu'un";
    var safeNom = (typeof escapeHtml === "function") ? escapeHtml(nom) : nom;
    // Le CONTENU du message ne voyage jamais dans la notification : elle est
    // lisible par le seul destinataire, mais elle transite aussi par le push —
    // annoncer l'expéditeur suffit, et le message reste dans la conversation.
    var texte = (conv && conv.isGroup)
      ? safeNom + " a écrit dans " + ((typeof escapeHtml === "function") ? escapeHtml(conv.groupName || "un groupe") : (conv.groupName || "un groupe"))
      : safeNom + " t'a envoyé un message";

    var pushes = 0;
    // Deux membres dont l'identifiant partage ses 8 premiers caractères avaient le
    // MÊME identifiant de notification : le second tombait en 23505, jamais prévenu.
    // Comme la base : le deuxième prend `_2`, le troisième `_3` (2026-11-28).
    var vusPrefixe = {};
    for (var i = 0; i < cibles.length && i < MSG_NOTIF_LIGNES_MAX; i++) {
      var cible = cibles[i];
      var prefixe = String(cible).slice(0, 8);
      vusPrefixe[prefixe] = (vusPrefixe[prefixe] || 0) + 1;
      var res = await supa.from("notifications").insert({
        id: _idNotifMessage(msgId, cible) + (vusPrefixe[prefixe] > 1 ? "_" + vusPrefixe[prefixe] : ""), user_id: cible,
        kind: "message", from_id: MY_UID, ref_id: convId,
        content: texte, seen: false, created_at: new Date().toISOString(),
      });
      // Clé dupliquée : la notification existe déjà (renvoi d'un message en
      // file d'attente) — l'état voulu est atteint, on ne repousse pas.
      var dup = res && res.error && String(res.error.code) === "23505";
      if (res && res.error && !dup) {
        console.warn("notif message :", res.error.message);
        if (String(res.error.code) === "P0001" && /rate limit/i.test(String(res.error.message || ""))) break;
        continue;
      }
      if (dup) continue;
      if (pushes >= MSG_NOTIF_PUSH_MAX) continue;
      pushes++;
      try {
        supa.functions.invoke("notify-call", {
          body: { toUserId: cible, type: "notif", kind: "message", text: texte, emoji: "✉️" }
        }).catch(function () {});
      } catch (e) {}
    }
  } catch (e) { console.warn("notif message :", e && e.message); }
}

// Identifiant partagé par les DEUX faces de la notification de message (celle
// que l'expéditeur écrit en base, celle que le destinataire fabrique en local).
// Changer cette formule d'un seul côté ferait réapparaître le doublon.
function _idNotifMessage(msgId, destinataireId) {
  return "n_" + String(msgId) + "_" + String(destinataireId || "").slice(0, 8);
}
window._idNotifMessage = _idNotifMessage;

// ── LA BASE DIFFUSE LA NOTIFICATION D'UN MESSAGE (2026-11-28, sujet 154) ──────
// `notifier_message_conversation` (migration_rencontrer_diffusion_2026-11-28.sql).
// Rend `{ ok: true, prevenus }`, `{ ok: false, absente: true }` — fonction pas encore
// en base : PGRST202, ou 42883 qui la NOMME (un 42883 venu de l'intérieur du corps
// serait un refus) — ou `{ ok: false, motif }`. Un seul réessai, sur une panne de
// RÉSEAU prouvée (`estEchecReseau`) : la base dérive les identifiants du message, un
// rejeu ne double rien.
async function supaNotifierMessageConversation(convId, msgId) {
  if (typeof supa === "undefined" || !supa || typeof supa.rpc !== "function") return { ok: false, motif: "sans_backend" };
  var reseau = function (e) { return typeof estEchecReseau === "function" && estEchecReseau(e); };
  for (var essai = 0; essai < 2; essai++) {
    try {
      var res = await supa.rpc("notifier_message_conversation", { p_conv_id: convId, p_msg_id: msgId });
      if (res && res.error) {
        var code = String(res.error.code || "");
        if (code === "PGRST202" || (code === "42883" && /notifier_message_conversation/.test(String(res.error.message || "")))) {
          return { ok: false, absente: true };
        }
        if (essai === 0 && reseau(res.error)) continue;
        try { if (typeof diagLog === "function") diagLog("notifier_message refus " + code + " " + String(res.error.message || "").slice(0, 80)); } catch (e) {}
        return { ok: false, motif: "refus_" + code };
      }
      var d = res && res.data;
      if (d && d.ok === true) return { ok: true, prevenus: Number(d.prevenus) || 0 };
      return { ok: false, motif: String((d && d.motif) || "reponse_vide") };
    } catch (e) {
      if (essai === 0 && reseau(e)) continue;
      return { ok: false, motif: "exception" };
    }
  }
  return { ok: false, motif: "reseau" };
}

// UNE invocation de `notify-call` pour TOUTE une diffusion écrite par la base
// (sujets 140 et 154) : la fonction relit elle-même les lignes d'origine serveur de
// l'appelant pour cette référence, et une invocation ne compte qu'UNE fois dans son
// plafond (20 par minute) — la salve d'une push par destinataire le vidait, et les
// pushes suivantes de l'appelant (j'aime, commentaire) tombaient en 429. Rend
// « servie », « plafond » (429 : rien de plus ne passerait cette minute) ou
// « ancienne » : un déploiement d'AVANT lit ce corps comme un appel sans destinataire
// (400 « toUserId requis ») — l'appelant retombe alors sur une push par personne.
// `reste` : plus d'une page de lignes, la fonction est rappelée (5 pages au plus).
// `genre` : "message" (avec `msgId`), "event_update" ou "event_cancelled" (activité).
async function supaPousserDiffusion(genre, refId, msgId) {
  if (typeof supa === "undefined" || !supa || !supa.functions || typeof supa.functions.invoke !== "function") return "ancienne";
  for (var page = 0; page < 5; page++) {
    var r = null;
    try {
      r = await supa.functions.invoke("notify-call", {
        body: { type: "diffusion", genre: genre, refId: refId, msgId: msgId || undefined, emoji: (typeof _notifEmoji === "function") ? _notifEmoji(genre) : undefined },
      });
    } catch (e) { return page === 0 ? "ancienne" : "servie"; }
    var statut = r && r.error && r.error.context && r.error.context.status;
    if (statut === 429) return "plafond";
    var d = r && r.data;
    if (!d || d.diffusion !== true) return page === 0 ? "ancienne" : "servie";
    if (d.reste !== true) return "servie";
  }
  return "servie";
}

// La push d'un message diffusé par la base. Fonction d'avant (déploiement en retard) :
// une push par membre, bornée comme la boucle (MSG_NOTIF_PUSH_MAX) — chacune relit
// SA ligne en base (`autoriserPushNotif`), la sourdine et le blocage y sont tranchés.
async function _pousserDiffusionMessage(convId, msgId) {
  try {
    var v = await supaPousserDiffusion("message", convId, msgId);
    if (v !== "ancienne") return;
    var { data: membres } = await supa.from("conv_members").select("user_id").eq("conv_id", convId)
      .order("user_id", { ascending: true }).limit(MSG_NOTIF_PUSH_MAX + 1);
    (membres || []).map(function (m) { return m && m.user_id; })
      .filter(function (u) { return u && u !== MY_UID; })
      .slice(0, MSG_NOTIF_PUSH_MAX)
      .forEach(function (u) {
        try {
          supa.functions.invoke("notify-call", { body: { toUserId: u, type: "notif", kind: "message", text: "", emoji: "✉️" } }).catch(function () {});
        } catch (e) {}
      });
  } catch (e) { try { if (typeof diagLog === "function") diagLog("diffusion message : " + (e && e.message)); } catch (_) {} }
}

// Lecture d'une conversation : par pages de `MSG_PAGE_LECTURE` lignes, du plus
// récent au plus ancien, jusqu'à `MSG_LECTURE_MAX` lignes.
// ⚠️ PostgREST plafonne TOUTE réponse à `max-rows` (1 000) EN SILENCE : lue en
// ordre ascendant sans borne, une conversation de plus de 1 000 messages perdait
// ses messages LES PLUS RÉCENTS à l'écran (les 1 000 plus anciens étaient servis,
// sans erreur — audit 2026-11-02, F-03). On part donc de la FIN : au-delà de la
// borne, ce sont les plus anciens qui ne sont pas relus — et la fusion locale
// (`_fusionnerMessagesServeur`, app-04) GARDE ceux que l'appareil connaît déjà.
// Verrou : tests/e2e/audit-2026-11-messagerie-pagination.spec.js.
var MSG_PAGE_LECTURE = 1000;
var MSG_LECTURE_MAX = 3000;
// La base horodate un message à la MICROSECONDE (`now()`), `supaTs` rend la
// milliseconde : deux messages envoyés dans la même milliseconde seraient ex
// æquo et se rangeraient par identifiant (aléatoire), donc parfois à l'envers.
// La fraction au-delà de la milliseconde (0 ≤ f < 1) préserve l'ordre réel sans
// changer `supaTs` ni les autres horodatages de l'app.
function _fractionMicrosecondes(s) {
  var m = /\.\d{3}(\d{1,3})/.exec(String(s || ""));
  if (!m) return 0;
  var d = m[1];
  while (d.length < 3) d += "0";
  return Number(d) / 1000;
}
// ── UN MESSAGE DE CONTRÔLE N'AGIT QUE SUR CE QUI APPARTIENT À SON EXPÉDITEUR ──
// (revue du 2026-11-03). `{type:"del"}` et `{type:"react"}` sont des lignes de
// `conv_messages` comme les autres : TOUT membre de la conversation peut en
// insérer, avec la cible qu'il veut. Or « Supprimer pour tous » retirait la
// cible de la copie locale de chacun SANS regarder qui la demandait — n'importe
// quel membre d'un groupe effaçait chez tous les autres le message d'un autre
// membre (et la persistance locale rendait l'effacement durable). De même, une
// réaction n'était qu'un compteur : un « add » répété le gonflait sans fin, et
// un « remove » effaçait la réaction de quelqu'un d'autre.
// La règle, aux DEUX points d'application (rejeu de `supaLoadMessages` et temps
// réel de `_handleIncomingConvMessage`) :
//   · l'expéditeur est le `from_id` DE LA LIGNE — la RLS d'INSERT l'impose égal
//     à `auth.uid()` —, JAMAIS un champ du JSON (`from`, `user_id`… y sont
//     ignorés : la charge est écrite par l'expéditeur) ;
//   · une suppression ne s'applique que si l'auteur de la cible EST cet
//     expéditeur ; une cible pas (encore) connue localement est ignorée — rien
//     ne la mettait en attente, et rien ne la rejouerait à son arrivée ;
//   · une réaction est attribuée à cet expéditeur (`reactBy[emoji]` = liste des
//     identifiants) : une par personne et par emoji, retirée par elle seule.
// `_deleteMsgForAll` (app-04) n'est pas touché : il ne propose « Supprimer pour
// tous » que sur MES messages, et c'est mon `from_id` qui part avec le contrôle.
// Auteur comparable d'un message local : « me » (le mien) devient MY_UID.
function _ctrlAuteur(from) {
  if (from === "me") return (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : "me";
  return from == null ? "" : String(from);
}
// Vrai si `expediteur` (le `from_id` de la ligne de contrôle) a écrit `cible`.
// Un message sans auteur (message système) ne se supprime par aucun contrôle.
function _ctrlSuppressionAutorisee(cible, expediteur) {
  if (!cible) return false;
  var auteur = _ctrlAuteur(cible.from), qui = _ctrlAuteur(expediteur);
  return !!auteur && !!qui && auteur === qui;
}
// Enregistre la réaction de `expediteur` sur `tm` (clé déjà filtrée par
// `_reactionKeySure`). Rend vrai si l'état a changé — le total doit alors
// suivre ; faux pour un doublon, ou pour le retrait d'une réaction qui n'est pas
// la sienne.
// ⚠️ Transition : un message dont le total date d'avant ce correctif n'a pas de
// `reactBy` ; le retrait d'une réaction comptée alors est ignoré en temps réel,
// et la prochaine lecture de la conversation (rejeu complet) rétablit le total.
function _ctrlReactionAttribuee(tm, cle, op, expediteur) {
  if (!tm || !cle || cle === "__proto__") return false;
  var qui = _ctrlAuteur(expediteur);
  if (!qui) return false;
  if (!tm.reactBy || typeof tm.reactBy !== "object" || Array.isArray(tm.reactBy)) tm.reactBy = {};
  var par = tm.reactBy;
  var liste = (Object.prototype.hasOwnProperty.call(par, cle) && Array.isArray(par[cle])) ? par[cle] : [];
  var i = liste.indexOf(qui);
  if (op === "remove") {
    if (i < 0) return false;
    liste.splice(i, 1);
  } else {
    if (i >= 0) return false;
    liste.push(qui);
  }
  if (liste.length) par[cle] = liste; else delete par[cle];
  return true;
}

async function supaLoadMessages(convId) {
  // Charge les messages (GIFs, pièces jointes, localisations encodées en JSON dans content)
  try {
    _diag("supaLoadMessages: Chargement pour convId=" + convId);

    var data = [];
    var error = null;
    for (var depart = 0; depart < MSG_LECTURE_MAX; depart += MSG_PAGE_LECTURE) {
      var page = await supa
        .from("conv_messages")
        .select("id, conv_id, from_id, content, created_at, profiles(username,emoji,color)")
        .eq("conv_id", convId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(depart, depart + MSG_PAGE_LECTURE - 1);
      if (page.error) {
        // Première page en échec : même contrat qu'avant (rien, et on le dit).
        // Page suivante en échec : on garde ce qui est lu — les plus récents.
        if (!data.length) { error = page.error; break; }
        _diag("supaLoadMessages: page " + (depart / MSG_PAGE_LECTURE + 1) + " en échec - " + page.error.message + " (les " + data.length + " plus récents sont conservés)");
        break;
      }
      var lignes = page.data || [];
      data = data.concat(lignes);
      if (lignes.length < MSG_PAGE_LECTURE) break;
    }
    if (!error && data.length >= MSG_LECTURE_MAX) {
      _diag("supaLoadMessages: borne de " + MSG_LECTURE_MAX + " messages atteinte, les plus anciens ne sont pas relus");
    }
    // Remise dans l'ordre chronologique attendu par la suite du traitement.
    data.reverse();

    if (error) {
      _diag("supaLoadMessages: ERREUR Supabase - " + error.message);
      console.warn("supaLoadMessages error:", error.message);
      return [];
    }

    _diag("supaLoadMessages: " + (data ? data.length : 0) + " messages chargés");

    const messages = (data || []).map(function(r) {
      if (r.profiles && r.from_id && typeof _profileCache !== "undefined") {
        _profileCache.set(r.from_id, { username: r.profiles.username || "Passionné", emoji: r.profiles.emoji || "✨", color: r.profiles.color || "#8b5cf6" });
      }

      var contentData = _messageContentData(r.content);
      var contentText = contentData ? (typeof contentData.text === "string" ? contentData.text : (r.content || "")) : "[Message invalide]";

      var msg = {
        id: r.id,
        from: r.from_id === MY_UID ? "me" : r.from_id,
        fromName: (r.profiles && r.profiles.username) ? r.profiles.username : "Passionné",
        fromEmoji: (r.profiles && r.profiles.emoji) ? r.profiles.emoji : "✨",
        text: contentText,
        at: supaTs(r.created_at) + _fractionMicrosecondes(r.created_at),
      };

      // Messages de contrôle (réaction / suppression) : pas de bulle, on les marque.
      if (contentData && (contentData.type === "react" || contentData.type === "del")) {
        msg._ctrl = contentData;
      } else if (contentData) {
        // Traiter content JSON — décodage partagé avec renderConvFpThread (app-04)
        applyMsgContentData(msg, r.content);
        _diag("supaLoadMessages: contenu média appliqué - " + contentData.type);
      }

      return msg;
    });

    // S'assurer que les messages sont triés par timestamp
    messages.sort(function(a, b) { return (a.at || 0) - (b.at || 0); });

    // Rejoue les événements de contrôle (réactions / suppressions) dans l'ordre,
    // puis les exclut du fil (ils ne doivent pas s'afficher comme des bulles).
    var ctrls = messages.filter(function(m){ return m._ctrl; });
    var clean = messages.filter(function(m){ return !m._ctrl; });
    // ⚠️ UN RETRAIT « POUR TOUS » DOIT ATTEINDRE LA COPIE LOCALE (2026-11-03).
    // Rejouer le `del` sur la liste lue ici ne suffisait pas : la fusion à
    // l'ouverture (`_fusionnerMessagesServeur`, app-04) GARDE tout message
    // local que le serveur ne rend plus — et c'est le cas ordinaire, puisque
    // `_deleteMsgForAll` supprime aussi la LIGNE de la cible. Un retrait manqué
    // en temps réel (hors ligne, socket au repos, contrôle v2 laissé au rejeu)
    // ne quittait donc jamais l'appareil. On remet à la fusion chaque retrait
    // dont la cible n'est pas gardée ici, avec l'expéditeur DE LA LIGNE : elle
    // ne retire une copie locale que si son auteur est cet expéditeur
    // (`_ctrlSuppressionAutorisee`). Un retrait refusé sur une cible que le
    // serveur rend encore n'est pas remis : la version serveur fait foi.
    var retraitsPourTous = [];
    if (ctrls.length) {
      var byId = {}; clean.forEach(function(m){ byId[m.id] = m; });
      // ⚠️ `m.from` est l'EXPÉDITEUR DE LA LIGNE (`from_id`, que la RLS d'INSERT
      // impose égal à `auth.uid()`), jamais un champ du JSON : c'est lui seul
      // qui décide de ce que le contrôle a le droit de toucher (voir
      // `_ctrlSuppressionAutorisee`, `_ctrlReactionAttribuee`).
      ctrls.forEach(function(m){
        var ev = m._ctrl;
        if (ev.type === "del") {
          var i = clean.findIndex(function(x){ return x.id === ev.target; });
          // Une cible inconnue (jamais lue, ou au-delà de la borne de lecture)
          // n'est pas mise en attente : rien ne la rejouerait à son arrivée.
          if (i >= 0 && _ctrlSuppressionAutorisee(clean[i], m.from)) {
            delete byId[ev.target]; clean.splice(i,1);
            retraitsPourTous.push({ target: ev.target, from: m.from });
          } else if (i < 0 && ev.target) {
            // Cible absente de cette lecture (ligne supprimée, ou au-delà de la
            // borne) : la fusion jugera la copie locale, si l'appareil en a une.
            retraitsPourTous.push({ target: String(ev.target), from: m.from });
          }
        }
        else if (ev.type === "react" && ev.target) {
          // Second point d'écriture des réactions : le REJEU au chargement.
          // Il doit filtrer comme le temps réel, sinon la charge hostile entre
          // par cette porte-ci — et la persistance la garde.
          var _k = (typeof _reactionKeySure === "function") ? _reactionKeySure(ev.emoji) : ev.emoji;
          var tm = _k ? byId[ev.target] : null;
          // Le total est le nombre de PERSONNES qui ont cette réaction : un
          // « add » répété ne gonfle rien, un « remove » n'efface que la sienne.
          if (tm && _ctrlReactionAttribuee(tm, _k, ev.op, m.from)) {
            tm.reactions = tm.reactions || {};
            var _n = tm.reactBy[_k] ? tm.reactBy[_k].length : 0;
            if (_n > 0) tm.reactions[_k] = _n; else delete tm.reactions[_k];
          }
        }
      });
    }
    _diag("supaLoadMessages: ✅ " + clean.length + " messages traités");
    // Propriété NON énumérable : les autres lecteurs du tableau ne la voient pas.
    try { Object.defineProperty(clean, "_retraitsPourTous", { value: retraitsPourTous }); } catch (e) {}
    return clean;
  } catch(e) {
    _diag("supaLoadMessages: EXCEPTION - " + e.message);
    console.error("supaLoadMessages exception:", e);
    return [];
  }
}

// ───────── Accusés de lecture réels (table conv_reads) ─────────
// Marque la conversation comme lue par MOI (upsert de mon last_read_at).
//
// ⚠️ LE VERDICT DE L'UPSERT SE LIT, ET UN REFUS D'APPARTENANCE SE RÉPARE
// (revue indépendante 10b, risque résiduel R6 de l'audit du 2026-11-02).
// `migration_audit_2026-11-02_oracles_et_privileges.sql` ajoute
// `is_conv_member(conv_id, auth.uid())` aux policies INSERT et UPDATE de
// `conv_reads`. Or une conversation historique peut manquer de la ligne
// `conv_members` de l'un de ses participants (19 sur 20 le 2026-09-10) : son
// accusé ✓✓ serait refusé — et EN SILENCE, puisque le SDK ne lève pas sur un
// refus RLS et que l'ancien `await` ne lisait pas `{ error }` — jusqu'au
// premier message, dont l'envoi répare l'appartenance.
// Sur un refus (42501 ou HTTP 403, JAMAIS 401 : un jeton absent ou expiré ne
// se répare pas en ajoutant un membre), on passe par la MÊME réparation que
// l'envoi d'un message (`_reparerAppartenanceConv`, app-04 : une seule
// tentative par conversation et par session, mémo `_convReparationTentee`
// partagé avec l'envoi), puis on retente l'upsert UNE fois. Encore refusé :
// on le trace, et on s'arrête — ni boucle, ni rafale. Une panne réseau
// (`estEchecReseau`, seule autorité) n'a rien à réparer et ne consomme pas la
// tentative : l'accusé repartira à la prochaine ouverture.
//
// ⚠️ ON NE S'INSCRIT JAMAIS DANS UNE CONVERSATION OÙ L'ON N'EST PAS. La
// réparation n'est tentée que pour une conversation 1-à-1 de MA liste locale,
// avec un pair connu : ni un groupe (un groupe d'activité que j'ai QUITTÉ,
// `supaLeaveEventConversation`, garde sa trace locale — m'y réinscrire
// défairait le départ), ni un fil de démonstration, ni un identifiant que je
// ne connais pas.
function _accuseLectureReparable(convId, moi) {
  try {
    if (typeof _reparerAppartenanceConv !== "function" || typeof getConversations !== "function") return false;
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    if (!c || c.isGroup || String(c.id).indexOf("evgrp_") === 0) return false;
    if (!c.userId || c.userId === moi) return false;
    if (typeof SEED_CONVERSATIONS !== "undefined" && SEED_CONVERSATIONS.some(function (s) { return s && s.id === c.id; })) return false;
    return true;
  } catch (e) { return false; }
}

// conv_reads_budget_reprise_v1 : une dernière lecture par conversation, sans
// rejouer sous le compte suivant et sans dater la reprise comme une lecture neuve.
var CONV_READS_BUDGET_REPRISE = "conv_reads_budget_reprise_v1";
function _rtLectureBudgetTrace(message) {
  try { if (typeof diagLog === "function") diagLog(message); } catch (e) {}
}
function _rtLectureBudgetDelai(erreur) {
  if (!erreur || String(erreur.code || "") !== "P0001") return 0;
  try {
    var d = JSON.parse(erreur.details || "null");
    var ms = Number(d && d.reessai_ms);
    return d && d.budget === "realtime" && Number.isFinite(ms) && ms >= 1000 && ms <= 86400000
      ? Math.ceil(ms) : 0;
  } catch (e) { return 0; }
}
function _rtLectureBudgetFile() {
  if (!window._rtLecturesBudget) window._rtLecturesBudget = Object.create(null);
  var file = window._rtLecturesBudget;
  Object.keys(file).forEach(function (id) {
    if (file[id].compte !== MY_UID) {
      if (file[id].timer != null) clearTimeout(file[id].timer);
      delete file[id];
    }
  });
  return file;
}
function _rtLectureBudgetArmer(entree, delai) {
  if (entree.timer != null) clearTimeout(entree.timer);
  entree.timer = setTimeout(function () {
    var file = _rtLectureBudgetFile();
    if (file[entree.convId] !== entree || MY_UID !== entree.compte) return;
    entree.timer = null;
    if (!_compteAuthReel() || !window._supaReal || _identiteDivergeDeLaSession(entree.compte)) {
      delete file[entree.convId];
      return;
    }
    entree.essais++;
    supaMarkRead(entree.convId, entree);
  }, delai);
}
function _rtLectureBudgetReporter(convId, compte, instant, erreur) {
  var delai = _rtLectureBudgetDelai(erreur);
  if (!delai) return false;
  var file = _rtLectureBudgetFile();
  if (MY_UID !== compte) return true;
  var entree = file[convId];
  if (!entree) {
    if (Object.keys(file).length >= 64) { _rtLectureBudgetTrace("conv_reads budget : file pleine"); return true; }
    entree = file[convId] = { convId: convId, compte: compte, instant: instant, essais: 0, timer: null, prochain: 0 };
  }
  if (instant > entree.instant) entree.instant = instant;
  entree.prochain = Math.max(entree.prochain, Date.now() + delai);
  if (entree.essais >= 4) {
    entree.epuise = true;
    _rtLectureBudgetTrace("conv_reads budget : reprise epuisee");
    return true;
  }
  _rtLectureBudgetTrace("conv_reads budget : lecture differee");
  _rtLectureBudgetArmer(entree, Math.max(1000, entree.prochain - Date.now()));
  return true;
}
function _rtLectureBudgetFin(convId, compte, instant, succes) {
  var file = _rtLectureBudgetFile(), entree = file[convId];
  if (!entree || entree.compte !== compte) return;
  if (entree.instant > instant) {
    if (succes) { entree.essais = 0; entree.epuise = false; _rtLectureBudgetArmer(entree, 1000); }
    else if (entree.timer == null) {
      // Une panne de la requête en vol ne doit pas laisser une file sans
      // minuteur qui absorberait toutes les prochaines lectures.
      entree.epuise = true; entree.prochain = Date.now();
    }
    return;
  }
  if (entree.timer != null) clearTimeout(entree.timer);
  delete file[convId];
}
async function supaMarkRead(convId) {
  // Trace SANS donnée personnelle : ni identifiant de conversation, ni compte,
  // ni contenu — un code d'erreur et une étape.
  var tracer = function (m) { try { if (typeof diagLog === "function") diagLog(m); } catch (e) {} };
  try {
    // Même famille que `profiles` et `user_state` (#367) : `reads_insert_own`
    // exige `auth.uid()`, donc un accusé de lecture posé sous le placeholder
    // d'un visiteur est refusé (13 × 401, 0 compte). Un visiteur n'a de toute
    // façon aucune conversation à marquer comme lue.
    if (typeof supa === "undefined" || !supa || !_compteAuthReel() || !window._supaReal || !convId) return;
    // LOT-43 (MSG-C22) : un brouillon n'existe pas encore en base — rien à marquer.
    if (typeof _convBrouillon === "function" && _convBrouillon(convId)) return;
    // Identité prouvée divergente : la ligne serait refusée (`reads_upsert`
    // exige `user_id = auth.uid()`). On le TRACE au lieu de le taire — sans
    // trace, une divergence d'identité est indiscernable d'un calme plat.
    if (_identiteDivergeDeLaSession(MY_UID)) {
      tracer("conv_reads: identite locale != session");
      return;
    }
    // L'identité est CAPTURÉE : la reprise après réparation ne part que sous le
    // compte qui a ouvert la conversation (même règle qu'ASTRA-21 à l'envoi).
    var moi = MY_UID;
    var reprise = arguments[1], fileBudget = _rtLectureBudgetFile(), attenteBudget = fileBudget[convId];
    if (reprise && reprise !== attenteBudget) return;
    if (!reprise && attenteBudget) {
      attenteBudget.instant = new Date().toISOString();
      if (!attenteBudget.epuise || Date.now() < attenteBudget.prochain) return;
      attenteBudget.essais = 0; attenteBudget.epuise = false;
    }
    var instantLecture = attenteBudget ? attenteBudget.instant : new Date().toISOString();
    var poser = function () {
      return supa.from("conv_reads").upsert(
        { conv_id: convId, user_id: moi, last_read_at: instantLecture },
        { onConflict: "conv_id,user_id" }
      );
    };
    var r = await poser();
    if (!r || !r.error) { _rtLectureBudgetFin(convId, moi, instantLecture, true); return; }
    if (_rtLectureBudgetReporter(convId, moi, instantLecture, r.error)) return;
    _rtLectureBudgetFin(convId, moi, instantLecture, false);
    // Panne réseau : rien à réparer, rien à marquer.
    if (typeof estEchecReseau === "function" && estEchecReseau(r.error)) return;
    var code = String((r.error && r.error.code) || "");
    var st = Number(r.status || 0);
    if (st === 401 || !(st === 403 || code === "42501")) {
      tracer("conv_reads echec " + (code || st || "?"));
      return;
    }
    if (MY_UID !== moi) return; // compte changé pendant l'attente : rien sous l'ancien
    if (!_accuseLectureReparable(convId, moi)) {
      tracer("conv_reads refus " + (code || st) + " : conversation hors reparation");
      return;
    }
    if (window._convReparationTentee && window._convReparationTentee[convId]) {
      tracer("conv_reads refus " + (code || st) + " : reparation deja tentee");
      return;
    }
    var repare = await _reparerAppartenanceConv(convId);
    if (!repare) { tracer("conv_reads refus " + (code || st) + " : appartenance non reparee"); return; }
    if (MY_UID !== moi) return;
    var r2 = await poser();
    if (r2 && r2.error) {
      if (_rtLectureBudgetReporter(convId, moi, instantLecture, r2.error)) return;
      tracer("conv_reads refus apres reparation " + (String(r2.error.code || "") || r2.status || "?"));
    } else _rtLectureBudgetFin(convId, moi, instantLecture, true);
  } catch (e) {
    if (typeof moi !== "undefined" && typeof instantLecture !== "undefined") _rtLectureBudgetFin(convId, moi, instantLecture, false);
    // Une exception n'est pas un refus : soit le réseau (un fetch avorté peut
    // lever), soit un défaut de code — et celui-là se TRACE : un catch muet a
    // déjà caché une ReferenceError six jours (diagLog).
    if (!(typeof estEchecReseau === "function" && estEchecReseau(e))) tracer("conv_reads exception " + String((e && e.name) || "?"));
  }
}

// Charge l'instant de lecture des AUTRES membres → c._otherReadAt (le plus récent).
// Sert à afficher un ✓✓ fiable sur mes messages (lus si envoyés avant cet instant).
async function supaLoadOtherRead(convId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal || !convId) return;
    const { data } = await supa.from("conv_reads").select("user_id,last_read_at").eq("conv_id", convId).neq("user_id", MY_UID);
    if (!data || !data.length) return;
    var maxAt = 0;
    data.forEach(function(r){ var t = supaTs(r.last_read_at); if (t > maxAt) maxAt = t; });
    var c = getConversations().find(function(x){ return x.id === convId; });
    if (c && maxAt) {
      c._otherReadAt = maxAt; c._otherRead = true;
      if (window._openedConvId === convId) {
        try { var fp = document.getElementById("conv-fullpage"); _rerendreFilSansArracher(c, fp ? fp.getAttribute("data-display-name") : (c.userName||"")); } catch(e) {}
      }
    }
  } catch(e) {}
}

// La liste des conversations depuis le serveur, fusionnée avec le local :
// au démarrage (`supaInit`) et au réveil du socket (`_rtReveiller`) — un
// message reçu pendant le repos remonte ainsi avec sa pastille non-lu.
// `opts.fusion` (réveil du socket) : l'entrée serveur ne porte que le dernier
// message et aucun champ local ; on la FUSIONNE dans l'entrée locale existante
// (messages unis par identifiant, brouillon, réaction, statuts d'envoi,
// accusés, page affichée conservés) au lieu de la remplacer. Au démarrage
// (sans `fusion`), le remplacement d'avant est conservé à l'identique.
async function _rafraichirConversationsServeur(opts) {
  const fusion = !!(opts && opts.fusion);
  // Ce que j'ai supprimé ici ne revient pas du serveur (MSG-06).
  const supaConvsBrutes = (typeof _filtrerConvsServeur === "function") ? _filtrerConvsServeur(await supaLoadMyConversations()) : await supaLoadMyConversations();
  const supaConvs = fusion ? _fusionnerConvsServeurDansLocal(supaConvsBrutes) : supaConvsBrutes;
  if (supaConvs && supaConvs.length) {
    const localConvs = getConversations();
    const supaConvIds = new Set(supaConvs.map(c => c.id));
    const localOnly = localConvs.filter(c => !supaConvIds.has(c.id) && !SEED_CONVERSATIONS.find(s => s.id === c.id));
    // ⚠️ UNE PIÈCE JOINTE EN ATTENTE N'EXISTE QUE DANS LA COPIE LOCALE (2026-11-07,
    // revue audit-passio). Sans `fusion`, une conversation connue du serveur est
    // REMPLACÉE par la sienne, dont `messages` ne porte que le dernier message
    // (`supaLoadMyConversations`) : la bulle « envoi… » ou « réessayer » d'un média
    // pas encore déposé disparaissait au démarrage avec sa copie, et la file des
    // dépôts (`passio_pj_outbox_v1`, qui ne porte que des identifiants) ne trouvait
    // plus rien à envoyer. Mesuré : 0 dépôt, 0 insertion, aucune trace — et un dépôt
    // en vol à ce moment voyait son objet RETIRÉ. On reporte donc sur l'objet serveur
    // MES bulles de pièce jointe pas encore envoyées (même objet, rien n'est copié).
    supaConvs.forEach(function (sc) {
      const lc = localConvs.find(function (x) { return x && x.id === sc.id; });
      // Une conversation NOUVELLE pas encore ouverte garde sa pastille : le
      // serveur la compte 0 tant qu'elle n'a aucun message (signalerNouvelleConversation).
      // Lue depuis un AUTRE appareil (accusé `conv_reads` postérieur à la marque,
      // une minute de marge d'horloge) : la marque tombe, le compte serveur fait foi.
      if (lc && lc._nouvelle && sc._convLuA && sc._convLuA >= (lc._nouvelleAt || 0) - 60000) {
        delete lc._nouvelle; delete lc._nouvelleAt; delete sc._nouvelle; delete sc._nouvelleAt;
      } else if (lc && lc._nouvelle && window._openedConvId !== sc.id) {
        sc._nouvelle = true; sc._nouvelleAt = lc._nouvelleAt; sc.unread = Math.max(1, sc.unread || 0);
      }
      if (!lc || !Array.isArray(lc.messages)) return;
      // ⚠️ ET MES BULLES TEXTE AUSSI, ET LE BROUILLON (ETAT-07, 2026-11-10). Le filtre
      // portait `m.pj` : une bulle texte « envoi… » ou « réessayer » (refus, session
      // morte, onze essais) disparaissait au démarrage, comme le brouillon tapé dans la
      // conversation — alors que l'écran avait promis « le message reste, marqué échec ».
      if (lc.draft && !sc.draft) sc.draft = lc.draft;
      // LOT-4 (audit UX/UI du 2026-11-10, MSG-C01) : épingle, archive, sourdine,
      // fond, description et photo de groupe n'existent QUE dans la copie locale —
      // l'entrée serveur ne les porte pas. Ils s'effaçaient à chaque démarrage (la
      // conversation archivée revenait dans la liste). On les reporte comme le
      // brouillon. Coupure le temps d'une version : localStorage.passio_conv_prefs_boot="0".
      if (_reporterReglagesConvActif()) {
        CHAMPS_LOCAUX_CONV.forEach(function (k) {
          if (lc[k] !== undefined && lc[k] !== null && (sc[k] === undefined || sc[k] === null)) sc[k] = lc[k];
        });
      }
      const enAttente = lc.messages.filter(function (m) { return m && m.from === "me" && (m.status === "sending" || m.status === "failed"); });
      if (!enAttente.length) return;
      const connus = new Set((sc.messages || []).map(function (m) { return m && m.id; }));
      sc.messages = (sc.messages || []).concat(enAttente.filter(function (m) { return !connus.has(m.id); }))
        .sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    });
    conversationsState = deduplicateConversations([...supaConvs, ...localOnly]);
  } else {
    conversationsState = deduplicateConversations(getConversations());
  }
  _primeProfileCache(conversationsState); // pré-remplir cache → 0 requête lors de la réception
  saveConversations();
  window._convNetLoaded = true; // fin du squelette de la liste de conversations
  window._convChargementLent = false; // LOT-20 (MSG-C32) : la lecture est revenue
  try { renderMessages(); } catch(e) {}
}

// Champs d'une conversation tenus par CET appareil seul (aucune colonne serveur).
var CHAMPS_LOCAUX_CONV = ["pinned", "archived", "_muted", "muted", "bg", "groupDesc", "groupPhoto", "groupPassions", "createdBy"];
function _reporterReglagesConvActif() {
  try { return localStorage.getItem("passio_conv_prefs_boot") !== "0"; } catch (e) { return true; }
}

// Pour chaque conversation serveur déjà connue localement : l'objet LOCAL est
// gardé (même référence : l'écran et `_rattraperConversationOuverte` la
// tiennent), enrichi des champs serveur (identité, membres, `lastAt`,
// `unread`) et de ses messages inconnus localement. La conversation OUVERTE
// garde `unread = 0` : ce qu'on regarde n'est pas « non lu ».
function _fusionnerConvsServeurDansLocal(supaConvs) {
  if (!Array.isArray(supaConvs)) return supaConvs;
  const locales = getConversations();
  return supaConvs.map(function (sc) {
    const lc = locales.find(function (x) { return x && x.id === sc.id; });
    if (!lc) return sc;
    const connus = new Set((lc.messages || []).map(function (m) { return m && m.id; }).filter(Boolean));
    (sc.messages || []).forEach(function (m) { if (m && m.id && !connus.has(m.id)) { lc.messages = lc.messages || []; lc.messages.push(m); } });
    if (lc.messages) lc.messages.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    Object.keys(sc).forEach(function (k) {
      if (k === "messages" || k === "draft" || k === "_otherReadAt" || k === "_otherRead" || k === "_convPage" || k === "_nouvelle" || k === "_nouvelleAt") return;
      lc[k] = sc[k];
    });
    if (window._openedConvId === lc.id) lc.unread = 0;
    return lc;
  });
}

// ⚠️ LECTURES « DE MOI » RÉSERVÉES À UN COMPTE (2026-10-11) — conversations,
// notifications, blocages, stories vues, abonnements. Chacune filtre sur
// `MY_UID` ; pour un visiteur c'est le `u_<aléatoire>` de `getMyUserId()`, qui
// n'existe dans aucune table : la réponse est un 200 vide, à chaque démarrage.
// Mesuré sur les journaux de production (24 h) : 15 491 requêtes REST sur
// 21 294 venues des bancs (73 %) étaient ces lectures de visiteur, ~12 par
// visite. Même autorité que les écritures et le temps réel (`_compteAuthReel`,
// forme d'un uuid Supabase) ; chaque lecteur rend la valeur qu'il rendait déjà
// sur un résultat vide, donc aucun appelant ne voit la différence.
async function supaLoadMyConversations() {
  if (!_compteAuthReel()) return [];
  try {
    // ⚠️ B06-N1 (revérification du 2026-11-20) : UNE LIGNE INVALIDE NE VIDE PAS LA
    // LISTE. Ce `try` enveloppe toute la fonction : une seule ligne de forme
    // inattendue (nulle, sans `conv_id`, `content` non textuel, conversation sans
    // `id`) qui levait dans un `forEach` ou dans le `map` final rendait `[]` —
    // toutes les conversations disparaissaient d'un appareil neuf. Les lignes
    // sont donc filtrées à l'entrée (`_lignesConv`), et chaque conversation est
    // construite sous son propre `try` (dans le `map` ci-dessous) : une conversation
    // illisible est écartée et tracée, les autres restent.
    const { data: membershipsBrutes } = await supa.from("conv_members").select("conv_id").eq("user_id", MY_UID);
    const memberships = (Array.isArray(membershipsBrutes) ? membershipsBrutes : []).filter(_ligneConvValide);
    if (!memberships.length) return [];
    const convIds = [...new Set(memberships.map(m => m.conv_id))];
    const { data: convsBrutes } = await supa.from("conversations").select("*").in("id", convIds);
    if (!Array.isArray(convsBrutes)) return [];
    const convs = convsBrutes.filter(function (c) { return c && typeof c === "object" && c.id != null && c.id !== ""; });

    // 2 requêtes TOTAL (au lieu de 2 PAR conversation : 60 requêtes au boot pour
    // 30 convs). Les messages récents de toutes les convs partent en un seul
    // .in() puis sont regroupés par conv_id — l'ancien code indexait par POSITION
    // (lastMsgsAll[i] ↔ convs[i]) alors que PostgREST ne garantit pas l'ordre de
    // `.in()` → l'aperçu pouvait être rattaché à la MAUVAISE conversation.
    const [msgsRes, membersRes, readsRes] = await Promise.all([
      supa.from("conv_messages")
        .select("id,conv_id,from_id,content,created_at,profiles(username,emoji,color,avatar_url)")
        .in("conv_id", convIds).order("created_at", { ascending: false })
        .limit(Math.min(500, Math.max(150, convIds.length * 10))),
      supa.from("conv_members")
        .select("conv_id,user_id,profiles(username,emoji,color,avatar_url)").in("conv_id", convIds),
      // ⚠️ MES ACCUSÉS DE LECTURE (2026-09-09). Sans eux cette fonction rendait
      // `unread: 0` pour TOUTE conversation venue du serveur, et son résultat
      // REMPLACE l'entrée locale au boot (cf. supaInit) : un message reçu
      // application fermée n'avait donc ni cloche ni pastille au retour — il
      // fallait le trouver à l'œil dans la liste. Le compteur se recalcule ici
      // depuis `conv_reads`, la même source que le ✓✓ de `supaLoadOtherRead`.
      supa.from("conv_reads").select("conv_id,last_read_at").eq("user_id", MY_UID).in("conv_id", convIds),
    ]);
    // ⚠️ UNE SOUS-LECTURE EN ÉCHEC NE FABRIQUE PAS D'ENTRÉES (contre-revue du
    // 2026-11-20). Messages, membres ou accusés illisibles donnaient des
    // conversations sans aperçu, à 0 non-lu (ou tout non-lu), au partenaire mal
    // résolu — qui REMPLAÇAIENT la copie locale au démarrage et l'écrasaient au
    // réveil. La lecture serveur est alors abandonnée : `[]` = garder le local
    // (`_rafraichirConversationsServeur`), le prochain réveil retente.
    const sousLectureEnEchec = [msgsRes, membersRes, readsRes].some(function (res) {
      return !res || !!res.error;
    });
    if (sousLectureEnEchec) {
      try { if (typeof diagLog === "function") diagLog("conv_liste_sous_lecture_echec : liste locale conservee"); } catch (_e) {}
      return [];
    }
    const lignesMsgs = _lignesConv(msgsRes).filter(function (m) { return m.content == null || typeof m.content === "string"; });
    const lignesMembres = _lignesConv(membersRes);
    if (typeof _memoriserProfilsMembres === "function") _memoriserProfilsMembres(lignesMembres);
    const luJusquA = {};
    _lignesConv(readsRes).forEach(r => { luJusquA[r.conv_id] = supaTs(r.last_read_at) || 0; });
    // Messages d'AUTRES membres postérieurs à ma dernière lecture. Une
    // conversation jamais ouverte n'a aucune ligne `conv_reads` : tout ce qui
    // vient d'un autre y est non lu, ce qui est exactement le cas vécu.
    const nonLusParConv = {};
    lignesMsgs.forEach(m => {
      if (!m || m.from_id === MY_UID) return;
      if (typeof m.content === "string" && m.content.charAt(0) === "{") {
        // Les messages de CONTRÔLE (réaction, suppression) ne sont pas des
        // messages : les compter ferait clignoter une pastille sans bulle.
        try { var _t = JSON.parse(m.content).type; if (_t === "react" || _t === "del") return; } catch (e) {}
      }
      if (supaTs(m.created_at) > (luJusquA[m.conv_id] || 0)) {
        nonLusParConv[m.conv_id] = (nonLusParConv[m.conv_id] || 0) + 1;
      }
    });
    const msgsByConv = {};
    lignesMsgs.forEach(m => {
      const arr = msgsByConv[m.conv_id] || (msgsByConv[m.conv_id] = []);
      if (arr.length < 5) arr.push(m); // déjà trié récent→ancien par la requête
    });
    const membersByConv = {};
    lignesMembres.forEach(m => {
      (membersByConv[m.conv_id] || (membersByConv[m.conv_id] = [])).push(m);
    });

    const result = convs.map((c) => { try {
      // Premier message NON de contrôle (on saute les événements react/del qui ne
      // doivent pas servir d'aperçu de conversation).
      const _recent = msgsByConv[c.id] || [];
      const last = _recent.find(function(mm){
        if (!mm || typeof mm.content !== "string" || mm.content.charAt(0) !== "{") return true;
        try { var t = JSON.parse(mm.content).type; return t !== "react" && t !== "del"; } catch(e) { return true; }
      }) || _recent[0];
      const members = membersByConv[c.id] || [];
      // Identifier le partenaire de façon robuste. L'embed `profiles` peut être
      // null (pas de FK résolue) et la ligne conv_members de l'autre peut manquer
      // (insert refusé un temps par la RLS) → on retombe alors sur l'expéditeur du
      // dernier message puis sur le créateur de la conv. Sans ça, userId reste ""
      // → la conv n'est PAS dédupliquée (doublons « Passionné ») et la photo manque.
      let other = members.find(m => m.user_id !== MY_UID);
      let otherId = (other && other.user_id)
        || (last && last.from_id && last.from_id !== MY_UID ? last.from_id : null)
        || (c.created_by && c.created_by !== MY_UID ? c.created_by : null)
        || "";
      // Profil du partenaire : embed members, sinon embed du dernier message.
      const otherProf = (other && other.profiles)
        || (last && last.from_id === otherId ? last.profiles : null)
        || null;
      if (otherId && otherProf && typeof cacheRemoteProfile === "function") {
        try { cacheRemoteProfile({ id: otherId, username: otherProf.username, emoji: otherProf.emoji, color: otherProf.color, avatar_url: otherProf.avatar_url }); } catch(e) {}
      }
      let lastMsg = null;
      if (last) {
        lastMsg = { id: last.id, from: last.from_id === MY_UID ? "me" : last.from_id, fromName: last.profiles?.username || "Passionné", text: last.content, at: supaTs(last.created_at) };
        applyMsgContentData(lastMsg, last.content); // aperçu : "🎙 Message vocal" + sp (profil expéditeur)
      }
      // Le persona du dernier message reçu ne fournit qu'un DÉCOR (emoji, couleur,
      // déjà bornés par applyMsgContentData). Le NOM et la PHOTO sont ceux de la
      // ligne `profiles` de l'autre membre — jamais de la charge utile (PRO-02).
      const lastSp = (last && last.from_id !== MY_UID && lastMsg && lastMsg.senderProfile) ? lastMsg.senderProfile : null;
      return {
        id: c.id, isGroup: c.is_group, groupName: c.group_name,
        createdBy: c.created_by || null, // LOT-4 (MSG-C08) : le rôle se tire du créateur
        groupDesc: c.description || null, // la description vit en base (conversations.description)
        passion: null,
        userId: otherId,
        userEmoji: lastSp?.e || otherProf?.emoji || "✨",
        userColor: lastSp?.c || otherProf?.color || "#8b5cf6",
        userName: otherProf?.username || "Passionné",
        userPhoto: otherProf?.avatar_url || null,
        userIds: members.map(m => m.user_id),
        lastAt: last ? supaTs(last.created_at) : supaTs(c.created_at),
        unread: nonLusParConv[c.id] || 0,
        _convLuA: luJusquA[c.id] || 0, // ma dernière lecture (tous appareils) : éteint une marque « nouvelle »
        messages: lastMsg ? [lastMsg] : [],
        fromSupabase: true,
      };
    } catch (eConv) {
      // Une conversation illisible est écartée, jamais toute la liste (B06-N1).
      try { if (typeof diagLog === "function") diagLog("conv_ligne_ecartee " + String(eConv && eConv.name || "Error")); } catch (_e) {}
      return null;
    } }).filter(Boolean);

    // Dédupliquer par userId (garder la conv la plus récente par paire). Quand
    // userId a pu être résolu, deux conversations Supabase entre les deux mêmes
    // comptes fusionnent en une seule entrée → plus de doublon dans la liste.
    const seenUsers = {};
    const deduped = [];
    for (const c of result.sort((a,b) => b.lastAt - a.lastAt)) {
      if (c.isGroup) { deduped.push(c); continue; }
      const key = c.userId || c.id;
      if (!seenUsers[key]) { seenUsers[key] = true; deduped.push(c); }
    }
    return deduped;
  } catch(e) {
    try { if (typeof diagLog === "function") diagLog("conv_liste_echec " + String(e && e.name || "Error")); } catch (_e) {}
    return [];
  }
}

// Une ligne serveur rattachée à une conversation : un objet avec un `conv_id`
// non vide. Tout le reste est écarté AVANT les regroupements (B06-N1).
// Placées APRÈS `supaLoadMyConversations` : le banc tests/unit/messagerie-forme
// découpe la source de cette fonction jusqu'au commentaire suivant.
function _ligneConvValide(l) {
  return !!l && typeof l === "object" && !Array.isArray(l) && l.conv_id != null && l.conv_id !== "";
}
function _lignesConv(res) {
  var data = res && !res.error ? res.data : null;
  return Array.isArray(data) ? data.filter(_ligneConvValide) : [];
}

// supaSubscribeMessages() remplacée par _supaConvSpecificChannel() — voir plus haut

