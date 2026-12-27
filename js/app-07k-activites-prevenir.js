// ═══════════════════════════════════════════════════════════════════════════
// INVITER JUSTE APRÈS AVOIR ORGANISÉ (2026-10-04)
//
// Mesuré en production le jour même (canal ① d'ADR-012) : AUCUN lien partagé en
// sept jours — pas un seul événement `link` dans `telemetry_events` — pour six
// activités créées en trente. Partager existait (le bouton de la fiche), mais
// personne ne revient sur la fiche de sa propre activité pour l'envoyer. Le
// moment où l'on a le plus envie d'inviter est celui où l'on vient d'organiser :
// c'est là que la proposition se pose, une fois, avec un seul geste.
//
// ⚠️ LE PARTAGE PART DU CLIC, JAMAIS DE LA FIN DE LA PUBLICATION : la
// publication est asynchrone, et `navigator.share` exige un geste de
// l'utilisateur — appelé depuis un `await`, il est refusé. D'où une fenêtre et
// un bouton, pas une feuille de partage ouverte d'office.
// ⚠️ SEULEMENT SI L'ACTIVITÉ EXISTE POUR LES AUTRES (`ok && backend`) : en
// local, hors ligne ou sur un refus, le lien mènerait à « introuvable ».
// ⚠️ ON NE REMPLACE JAMAIS UNE FENÊTRE OUVERTE PENDANT LA PUBLICATION (envoi
// de la couverture, géocodage) : `openModal` n'empile pas, la proposition
// effacerait ce que la personne est en train de faire.
// ⚠️ Le lien est celui de `lienPartageDe` (app-06, SEULE source) : court en
// production, donc avec l'aperçu de l'activité dans la conversation.
// Coupures : `localStorage.passio_invite_apres_creation_v1 = "0"` ou
// `window.PASSIO_INVITE_APRES_CREATION = false`.
// ═══════════════════════════════════════════════════════════════════════════
function _inviteApresCreationActive() {
  try {
    if (window.PASSIO_INVITE_APRES_CREATION === false) return false;
    if (localStorage.getItem("passio_invite_apres_creation_v1") === "0") return false;
  } catch (e) {}
  return true;
}

function proposerInvitationActivite(ev, studio, contacts, discussion) {
  if (!ev || !ev.id || !_inviteApresCreationActive()) return false;
  const fond = document.getElementById("modalBackdrop");
  if (!fond || fond.classList.contains("active")) return false;
  const d = fmtEventDate(ev.date);
  const quand = [d.day, d.month].filter(Boolean).join(" ") + (d.time ? ", " + d.time : "");
  const titreLie = "Ta sortie est reliée à ton message";
  const refus = "Le lien avec ton message a été refusé.";
  const liee = studio?.lien === "liee";
  const attente = studio?.lien === "attente";
  const actionStudio = liee || attente;
  const titre = studio ? (liee ? titreLie : "Ta sortie est créée") : "Ton activité est en ligne 🎉";
  // Contacts du téléphone (2026-12-17) : hors Studio seulement ; `contacts` = la
  // personne l'avait demandé dans le formulaire, le bouton passe alors en premier.
  const avecContacts = !studio && typeof _inviteContactsActif === "function" && _inviteContactsActif();
  const precision = studio ? (attente ? "Il reste à la relier à ton message." : refus)
    : "Une activité se remplit d'abord avec les gens que tu connais. Envoie-la à ton groupe ou à tes amis : le lien les amène directement dessus.";
  openModal(`
    <div aria-live="polite" aria-atomic="true">
      <div class="modal-title" ${studio ? 'style="margin-inline-end:36px;"' : ""}>${titre}</div>
      <div class="modal-subtitle" ${liee ? "hidden" : ""}>${liee ? "" : precision}</div>
    </div>
    <div id="_inviteEvApercu" style="background:var(--bg-soft);border-radius:14px;padding:12px 14px;margin:14px 0 16px;font-size:13px;color:var(--text-dim);line-height:1.5;">
      <strong style="color:var(--text);">${escapeHtml(ev.title || "Activité")}</strong><br>${escapeHtml(quand)}${ev.city ? " · " + escapeHtml(ev.city) : ""}
    </div>
    ${actionStudio ? `<button type="button" class="btn primary block" id="actionLienStudio" style="margin-bottom:10px;">${liee ? "Voir mon message" : "Réessayer le lien"}</button>` : ""}
    ${avecContacts && contacts ? `<button type="button" class="btn primary block" id="_inviteEvContacts" style="margin-bottom:10px;">📱 Inviter mes contacts (SMS, WhatsApp)</button>` : ""}
    <button type="button" class="btn ${actionStudio || (avecContacts && contacts) ? "ghost" : "primary"} block" id="_inviteEvBtn" style="margin-bottom:10px;">${shareIconSvg(16)} Inviter mes amis</button>
    ${avecContacts && !contacts ? `<button type="button" class="btn ghost block" id="_inviteEvContacts" style="margin-bottom:10px;">📱 Inviter mes contacts (SMS, WhatsApp)</button>` : ""}
    ${studio ? "" : '<button type="button" class="btn ghost block" id="_inviteEvPlusTard">Plus tard</button>'}
  `);
  try { if (window.tel && tel.action) tel.action("activite_invite_proposee", { v: 1 }); } catch (e) {}
  // Écouteurs posés en code : aucun texte d'autrui dans un onclick inline.
  const inviter = document.getElementById("_inviteEvBtn");
  // Accès explicite au brouillon de l’auteur, sans envoi ni inscription.
  // Une activité privée ne se diffuse jamais dans une discussion publique.
  if (discussion && discussion.auteur === MY_UID && !activiteEstPrivee(ev)
      && LIEN_COURT_ID_RE.test(ev.id) && !postSupprime(discussion.id)
      && findPostAnywhere(discussion.id)?.authorId === MY_UID) {
    const partager = document.createElement("button");
    partager.type = "button";
    partager.className = "btn " + (actionStudio ? "ghost" : "primary") + " block";
    partager.style.marginBottom = "10px";
    partager.id = "partagerSortieDiscussion";
    partager.textContent = "Préparer un commentaire avec la sortie";
    if (!actionStudio) inviter.classList.replace("primary", "ghost");
    inviter.before(partager);
    partager.onclick = () => {
      if (!partager.isConnected || MY_UID !== discussion.auteur || activiteEstPrivee(ev)
          || postSupprime(discussion.id) || findPostAnywhere(discussion.id)?.authorId !== MY_UID) return;
      openComments(discussion.id);
      const champ = document.getElementById("newComment");
      if (!champ || champ.value || document.getElementById("commentsBox")?.dataset.thread !== discussion.id) return;
      champ.value = "Je propose une sortie ! " + lienSortieDiscussion(ev.id);
      champ.dispatchEvent(new Event("input", { bubbles: true }));
      champ.focus();
      try { window.tel?.action("discussion_sortie_preparee", { v: 1 }); } catch (e) {}
    };
  }
  inviter.onclick = () => { if (!studio || MY_UID === studio.auteur) inviterActivite(ev, quand); };
  const parContacts = document.getElementById("_inviteEvContacts");
  // Dans le MÊME geste : la fenêtre « Inviter des personnes », puis le carnet
  // de contacts (le sélecteur exige l'activation utilisateur).
  if (parContacts) parContacts.onclick = () => { openEventInvite(ev.id); inviterContactsTelephone(ev.id); };
  const tard = document.getElementById("_inviteEvPlusTard");
  if (tard) tard.onclick = () => {
    try { if (window.tel && tel.action) tel.action("activite_invite_plus_tard", { v: 1 }); } catch (e) {}
    closeModal();
  };
  const action = document.getElementById("actionLienStudio");
  if (action) {
    const fenetreActive = () => MY_UID === studio.auteur && action.isConnected && fond.classList.contains("active");
    action.onclick = async () => {
      if (!fenetreActive() || action.disabled) return;
      if (studio.lien === "liee") {
        closeModal();
        await openPost(studio.postId);
        const page = document.getElementById("postDetailPage");
        if (MY_UID === studio.auteur && !fond.classList.contains("active") && page?.style.display === "flex"
            && page.querySelector("#postDetailComments")?.dataset.thread === studio.postId) {
          page.querySelector("button")?.focus({ preventScroll: true });
        }
        return;
      }
      action.disabled = true;
      action.textContent = "Vérification…";
      const verdict = await relierSortieStudio(studio.postId, ev.id);
      if (!fenetreActive()) return;
      studio.lien = verdict;
      const sousTitre = fond.querySelector(".modal-subtitle");
      sousTitre.hidden = verdict === "liee";
      action.disabled = false;
      if (verdict === "liee") {
        fond.querySelector(".modal-title").textContent = titreLie;
        action.textContent = "Voir mon message";
      } else if (verdict === "attente") {
        sousTitre.textContent = "Le lien reste en attente. Réessaie quand tu as du réseau.";
        action.textContent = "Réessayer le lien";
      } else {
        sousTitre.textContent = refus;
        action.remove();
        inviter.classList.replace("ghost", "primary");
        inviter.focus();
      }
    };
  }
  return true;
}

// Appelé DEPUIS le clic (geste utilisateur) : `partagerOuCopier` peut ouvrir la
// feuille de partage du système, ou copier le lien quand elle n'existe pas.
function inviterActivite(ev, quand) {
  const rawUrl = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  const canal = navigator.share ? "native" : "clipboard";
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "event", ev.id, canal) : rawUrl;
  const texte = "Je t'invite ! " + (ev.title || "Une activité")
    + (quand ? ", " + quand : "") + (ev.city ? " à " + ev.city : "") + ". Tu viens ? 👇";
  try { if (window.tel && tel.action) tel.action("activite_invite_partagee", { v: 1, canal: canal }); } catch (e) {}
  partagerOuCopier({ title: ev.title || "PASSIO", text: texte, url: url }, "Lien d'invitation copié — colle-le dans ta conversation");
  closeModal();
}

// Notifie tous les inscrits (hors moi) d'un changement sur l'événement.
// ⚠️ UNE ANNULATION PRÉVIENT LES TROIS LISTES (IRL-13, 2026-09-14) : inscrits,
// « peut-être » ET liste d'attente — celle-ci ne bouclait que sur `attendees`,
// donc quelqu'un en « peut-être » ou en attente apprenait l'annulation en
// arrivant sur place. `_destinatairesActivite` est la SEULE liste des
// personnes à prévenir (chacune une fois, jamais soi-même), partagée avec la
// suppression (IRL-06). `kind` par défaut `event_update`.
function _destinatairesActivite(ev) {
  const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  const vus = {}; const out = [];
  [].concat(ev.attendees || [], ev.maybes || [], ev.waitlist || []).forEach(function (uidTo) {
    if (!uidTo || uidTo === meId || uidTo === "me" || vus[uidTo]) return;
    vus[uidTo] = true; out.push(uidTo);
  });
  return out;
}
// ⚠️ PRÉVENIR LES INSCRITS, C'EST LA BASE QUI L'ÉCRIT (village à 100, 2026-11-22, A3).
// Le navigateur de l'organisatrice écrivait une notification par personne, en
// parallèle, sans réessai — et `trg_rate_limit` (60/min par émetteur) refusait tout
// au-delà de 60 : 60 prévenus sur 99, et l'écran disait « inscrits prévenus ».
// `supaPrevenirInscrits` (app-08) demande à la base d'écrire TOUTES les lignes
// (`prevenir_inscrits_activite`), au nom de l'appelant, texte dérivé, et rend un
// COMPTE. Rend toujours `{ total, prevenues }` : ce que l'écran doit dire.
// Repli : fonction absente (migration pas encore appliquée, PGRST202) → l'ancien
// chemin, une écriture par personne, COMPTÉE elle aussi. Un refus ou une panne n'y
// retombe PAS : il rendrait 60 sur 99 en se croyant utile — on dit « 0 sur N ».
// `genre` : "event_cancelled" (l'activité doit être annulée EN BASE) ou
// "event_update" (modification ; `message` = le message groupé de l'organisation).
function _cleGeste() {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const n = new Uint8Array(24);
  try { crypto.getRandomValues(n); } catch (e) { for (let i = 0; i < n.length; i++) n[i] = Math.floor(Math.random() * 256); }
  let s = "";
  for (let i = 0; i < n.length; i++) s += abc[n[i] % abc.length];
  return s;
}
// `motif` accompagne un refus de la base (`message_trop_long`, `debit_activite`,
// `activite_terminee`…) pour que l'écran dise POURQUOI personne n'a été prévenu —
// au message groupé COMME à la modification d'une activité.
// Sans libellé connu, un refus se dit quand même (2026-11-27) : réseau, exception,
// `refus_<code>`, `non_autorise`… ne figuraient pas ci-dessous, et l'écran se
// taisait — « Activité mise à jour », personne de prévenu.
function _pourquoiPrevenir(motif, defaut) {
  return _POURQUOI_PREVENIR[motif] || defaut || "⚠️ Les inscrits n'ont pas pu être prévenus — réessaie";
}
// Motifs que réessayer ne changera pas : aucun geste de reprise n'est proposé.
const _PREVENIR_SANS_REPRISE = { activite_terminee: 1, activite_trop_ancienne: 1, activite_sans_date: 1, message_trop_long: 1 };
const _POURQUOI_PREVENIR = {
  message_trop_long: "⚠️ Message trop long une fois mis en forme (guillemets, chevrons…) — raccourcis-le",
  debit_activite: "⚠️ Déjà 3 envois aux inscrits de cette activité dans l'heure — ils n'ont pas été prévenus, réessaie plus tard",
  activite_terminee: "⚠️ Activité terminée depuis plus de 2 jours : les inscrits ne sont plus prévenus",
  activite_trop_ancienne: "⚠️ Activité créée il y a plus de 18 mois : les inscrits ne sont plus prévenus",
  activite_sans_date: "⚠️ Donne une date à l'activité pour pouvoir prévenir les inscrits",
  debit: "⚠️ Trop d'envois aux inscrits pour l'instant — ils n'ont pas été prévenus, réessaie plus tard",
};
// `cle` : la clé du geste, quand l'appelant la garde d'une tentative à l'autre
// (message groupé) ; sinon une clé neuve par appel.
async function _prevenirInscrits(ev, genre, message, cle) {
  if (!ev) return { total: 0, prevenues: 0 };
  // ⚠️ LA COPIE PARTAGÉE, PAS LA COPIE DE CRÉATION (2026-11-27) : sur l'appareil où
  // l'activité a été créée, `state.userEvents` ne connaît que l'organisateur — la
  // liste était vide, et tout ce qui se décide sur elle (repli, compte d'un refus,
  // push) concluait « personne à prévenir ».
  const partagee = _sortiePourParticipation(ev) || ev;
  const cibles = _destinatairesActivite(partagee);
  if (window._supaReal && typeof supaPrevenirInscrits === "function") {
    // La base est appelée MÊME si la liste locale est vide : un appareil pas encore
    // synchronisé ne connaît pas les inscrits, la base si (relecture red team du 22/11).
    const v = await supaPrevenirInscrits(ev.id, genre, cle || _cleGeste(), message || null);
    if (v && v.ok) {
      // La push, pour les deux genres (`event_cancelled` a son gabarit depuis le
      // 22/11 : l'annulation réveille aussi les inscrits app fermée). `notify-call`
      // sert 20 pushes par minute à un compte — les venants d'abord ; il relit la
      // ligne écrite par la base et tranche (origine serveur, organisation,
      // annulée, inscrit) : une ligne client `event_cancelled` ne pousse jamais.
      // Sujet 140 (2026-11-27) : la base a prévenu TOUS les inscrits, mais la push
      // partait des 20 premiers de la liste LOCALE — rien du tout depuis un appareil
      // qui ne les connaît pas encore, et les dates suivantes d'une série tombaient
      // en 429. Liste locale vide → on relit les inscrits ; au-delà du plafond, la
      // file reprend à la minute suivante (`_pousserPushInscrits`).
      // 2026-11-28 : `notify-call` sert d'abord la DIFFUSION (une invocation, une unité
      // de plafond, destinataires relus par le serveur). La file client ne reste que
      // pour une fonction pas encore redéployée (« ancienne ») ou un plafond atteint.
      const servie = typeof supaPousserDiffusion === "function"
        ? await supaPousserDiffusion(genre, ev.id).catch(function () { return "ancienne"; }) : "ancienne";
      if (servie !== "servie") {
        let aPousser = cibles;
        if (!aPousser.length && v.destinataires > 0) aPousser = await _lireInscritsAPrevenir(ev.id);
        _pousserPushInscrits(aPousser, genre);
      }
      return { total: v.destinataires, prevenues: v.prevenues };
    }
    if (!v || !v.absente) {
      const compte = !!v && typeof v.destinataires === "number";
      const total = compte ? v.destinataires : cibles.length;
      // `personne` : la base n'a pas compté, mais sa dernière lecture ne montre
      // AUCUN autre inscrit — l'échec n'a alors privé personne d'un avis, et
      // l'écran n'a pas à s'en alarmer. Sans lecture du serveur, on ne sait pas : on le dit.
      const personne = !compte && !cibles.length && partagee.fromSupabase === true
        && _nbInscrits(partagee, "going") <= 1 && !_nbInscrits(partagee, "maybe") && !_nbInscrits(partagee, "waitlist");
      return { total: total, prevenues: 0, motif: (v && v.motif) || "inconnu", personne: personne };
    }
  }
  if (!cibles.length) return { total: 0, prevenues: 0 };
  if (typeof supaInsertNotif !== "function") return { total: cibles.length, prevenues: 0 };
  const texte = genre === "event_cancelled" ? "a annulé un événement auquel tu participais"
    : (message ? escapeHtml(String(message).slice(0, 200)) : "a modifié un événement auquel tu participes");
  const verdicts = await Promise.all(cibles.map(function (uidTo) {
    try { return Promise.resolve(supaInsertNotif(uidTo, genre, ev.id, texte)).catch(function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }));
  return { total: cibles.length, prevenues: verdicts.filter(function (x) { return x === true; }).length };
}
// Les inscrits à réveiller, relus de la base quand l'appareil ne les connaît pas
// (l'organisation lit toutes les lignes de son activité). Venants d'abord : l'ordre
// alphabétique de `rsvp` est going < maybe < waitlist. Sans lecture : personne.
async function _lireInscritsAPrevenir(eventId) {
  try {
    if (typeof supa === "undefined" || !supa || !eventId) return [];
    const meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
    const r = await supa.from("event_attendees").select("user_id,rsvp").eq("event_id", eventId)
      .in("rsvp", ["going", "maybe", "waitlist"]).order("rsvp", { ascending: true }).limit(500);
    if (!r || r.error) { try { diagLog("prévenir : relecture des inscrits — " + ((r && r.error && r.error.message) || "?")); } catch (e) {} return []; }
    const vus = {};
    return (r.data || []).map(function (x) { return x && x.user_id; })
      .filter(function (u) { if (!u || u === meId || vus[u]) return false; vus[u] = true; return true; });
  } catch (e) { try { diagLog("prévenir : relecture des inscrits — " + (e && e.message)); } catch (_) {} return []; }
}
// La push des inscrits, par lots sous le plafond de `notify-call` (20 invocations
// par minute ET par appelant, toutes pushes confondues) : PUSH_INSCRITS_PAR_MINUTE
// tout de suite, le reste à la minute suivante, tant que la page vit. La base a
// déjà écrit chaque ligne de cloche : la push ne fait que réveiller. Une même
// personne n'est pas réveillée deux fois pour le même genre dans la file.
// ⚠️ PALLIATIF : la bonne réponse est UNE invocation « diffusion d'activité » que
// la fonction sert elle-même depuis les lignes d'origine serveur (à préparer).
var PUSH_INSCRITS_PAR_MINUTE = 20;
var _filePushInscrits = [];
function _pousserPushInscrits(uids, genre) {
  (uids || []).forEach(function (u) {
    if (!u || _filePushInscrits.some(function (x) { return x.uid === u && x.genre === genre; })) return;
    _filePushInscrits.push({ uid: u, genre: genre });
  });
  _viderFilePushInscrits();
}
function _viderFilePushInscrits() {
  if (window._filePushInscritsT || !_filePushInscrits.length || typeof _pousserPushNotif !== "function") return;
  _filePushInscrits.splice(0, PUSH_INSCRITS_PAR_MINUTE).forEach(function (x) { _pousserPushNotif(x.uid, x.genre, ""); });
  window._filePushInscritsT = setTimeout(function () { window._filePushInscritsT = null; _viderFilePushInscrits(); }, 61000);
}
// Nom historique, gardé pour les appelants : le texte est désormais DÉRIVÉ par la base.
function _notifyEventAttendees(ev, text, kind) {
  return _prevenirInscrits(ev, kind || "event_update");
}

// Géocode une adresse libre → { lat, lng } ou null. Passe par la couche
// gratuite BAN/Photon (cache + throttle inclus).
async function _geocodeAddress(query) {
  const r = await passioGeocode(query);
  return r ? { lat: r.lat, lng: r.lng } : null;
}

// Coordonnées d'un événement : coords stockées (géocodage) sinon dictionnaire ville.
function eventLatLng(ev) {
  if (ev && typeof ev.lat === "number" && typeof ev.lng === "number") return [ev.lat, ev.lng];
  return cityToLatLng(ev && ev.city) || cityToLatLng(ev && ev.location);
}


// `testIrlDistance` retirée (2026-11-27) : une globale de PRODUCTION qui
// écrivait 5 fausses activités « à moi » dans l'état du compte, persistées et
// synchronisées. Aucune porte d'interface, aucun appelant.

// ======== WALLET — SUPPRIMÉ (ADR-009) ========
// `renderWallet`, le Score Passion, le prochain rang, le guide de gains, le
// journal de transactions et le leaderboard public ont été retirés du cœur
// produit. Les signaux de confiance restent CONTEXTUELS (profil complété,
// participations réelles, relations mutuelles) et ne doivent jamais redevenir
// un score public générique.

/* ============================================================================
   IRL — PREUVE SOCIALE & INVITATIONS DIRECTES (2026-07-21)
   ----------------------------------------------------------------------------
   Les deux mecaniques qui font le taux de reponse de Partiful et de Luma, et qui
   manquaient a PASSIO :

   1. PREUVE SOCIALE — « Marie et Tom y vont ». Le nombre brut d'inscrits ne dit
      rien ; savoir qu'on connait quelqu'un sur place est LE declencheur du RSVP
      (et le frein n°1 leve : « je ne connaitrai personne »). On n'invente rien :
      on croise `ev.attendees` avec `state.user.following`, deja charge.

   2. INVITATION DIRECTE — inviter nommement ses abonnements. Un evenement pousse
      passivement dans un fil n'atteint personne ; Partiful a bati son produit sur
      l'invitation nominative. Reutilise supaInsertNotif (kind "event_invite",
      route vers openEventDetails) — aucune table, aucune migration.
   ========================================================================== */

// ⚠️ LA PREUVE SOCIALE ÉTAIT ÉTEINTE (2026-11-28, sujet 198). Elle croisait
// `ev.attendees` avec mes abonnements ; or, depuis le 16/11, la base ne rend les
// lignes d'autrui qu'aux participants VALIDÉS et à l'organisation : un membre non
// inscrit — celui que le bandeau devait aider à décider — ne voyait jamais ses
// amis. La base répond désormais elle-même (`amis_qui_y_vont`, migration du
// 2026-11-28) : au plus trois personnes en SUIVI MUTUEL, à la participation
// validée, et leur nombre — jamais la liste fermée. Lecture PARESSEUSE (à
// l'affichage), en cache deux minutes, deux à la fois ; RPC absente (base pas
// migrée : PGRST202 / 42883) → le calcul local d'avant, et plus aucun appel de
// la session.
const _amisYVontCache = new Map();   // id d'activité → { uid, t, total, ids, noms, echec }
const _amisYVontEnVol = new Set();
let _amisYVontFile = [];
let _amisYVontActifs = 0;
let _amisYVontAbsente = false;
const AMIS_Y_VONT_TTL_MS = 120000;

function _amisYVontInterrogeable(ev) {
  try {
    if (!ev || !ev.id || _amisYVontAbsente) return false;
    if (!window._supaReal || typeof supa === "undefined" || !supa || typeof supa.rpc !== "function") return false;
    if (typeof _compteAuthReel !== "function" || !_compteAuthReel()) return false;
    // Une activité de la base (lue, ou la mienne) — jamais un exemple local.
    if (!(ev.fromSupabase === true || (state.userEvents || []).some(function (e) { return e && e.id === ev.id; }))) return false;
    if (typeof _eventIsCancelled === "function" && _eventIsCancelled(ev)) return false;
    // Un suivi MUTUEL commence par un suivi de ma part : sans abonnement, rien à demander.
    return ((state.user && state.user.following) || []).length > 0;
  } catch (e) { return false; }
}

function _amisYVontLu(ev) {
  var e = ev && ev.id ? _amisYVontCache.get(ev.id) : null;
  if (!e || e.uid !== MY_UID) return null;
  return e;
}

function _amisYVontDemander(ev, prioritaire) {
  if (!_amisYVontInterrogeable(ev)) return;
  var id = ev.id;
  var e = _amisYVontCache.get(id);
  if (e && e.uid === MY_UID && Date.now() - e.t < AMIS_Y_VONT_TTL_MS) return;
  if (_amisYVontEnVol.has(id)) return;
  var i = _amisYVontFile.indexOf(id);
  if (i > -1) {
    if (!prioritaire) return;
    _amisYVontFile.splice(i, 1);
  }
  if (prioritaire) _amisYVontFile.unshift(id); else _amisYVontFile.push(id);
  // Une longue liste ne lance pas des dizaines de lectures : le reste sera demandé
  // au prochain affichage.
  if (_amisYVontFile.length > 40) _amisYVontFile.length = 40;
  setTimeout(_amisYVontPomper, 0);
}

function _amisYVontPomper() {
  while (_amisYVontActifs < 2 && _amisYVontFile.length && !_amisYVontAbsente) {
    var id = _amisYVontFile.shift();
    _amisYVontActifs++;
    _amisYVontLire(id).then(function () {}, function () {}).then(function () {
      _amisYVontActifs--;
      _amisYVontPomper();
    });
  }
}

async function _amisYVontLire(id) {
  const uid = MY_UID;
  _amisYVontEnVol.add(id);
  try {
    const { data, error } = await supa.rpc("amis_qui_y_vont", { p_event_id: id });
    if (MY_UID !== uid) return;
    if (error) {
      const code = String(error.code || "");
      if (code === "PGRST202" || code === "42883") { _amisYVontAbsente = true; _amisYVontFile = []; return; }
      // Un autre refus : pas de martèlement — nouvel essai après la durée de vie,
      // et le calcul local d'ici là.
      _amisYVontCache.set(id, { uid, t: Date.now(), total: 0, ids: [], noms: [], echec: true });
      return;
    }
    const amis = (data && Array.isArray(data.amis)) ? data.amis.filter(function (a) { return a && typeof a.id === "string" && a.id; }) : [];
    amis.forEach(function (a) { try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile(a); } catch (e) {} });
    const ids = amis.map(function (a) { return a.id; });
    const total = Math.max(ids.length, Math.floor(Number(data && data.total) || 0));
    const avant = _amisYVontCache.get(id);
    _amisYVontCache.set(id, { uid, t: Date.now(), total, ids, noms: amis.map(function (a) { return String(a.username || ""); }), echec: false });
    if (!avant || avant.echec || avant.uid !== uid || avant.total !== total || avant.ids.join("|") !== ids.join("|")) _amisYVontPeindre(id);
  } catch (e) {
    /* Hors ligne : garder le dernier état connu. */
  } finally {
    _amisYVontEnVol.delete(id);
  }
}

// La réponse arrive APRÈS le rendu : on repeint le bandeau en place sur les cartes
// (avant le pied, là où le gabarit le pose), et la fiche ouverte.
function _amisYVontPeindre(id) {
  try {
    const ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(id)) || allEvents().find(function (e) { return e.id === id; });
    if (!ev) return;
    const html = _amisYVontHtml(ev);
    const sel = '.event-card[data-evid="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]';
    document.querySelectorAll(sel).forEach(function (card) {
      const enfants = Array.prototype.slice.call(card.children);
      const ancien = enfants.find(function (c) { return c.classList && c.classList.contains("event-social-proof"); });
      if (ancien) { if (html) ancien.outerHTML = html; else ancien.remove(); return; }
      if (!html) return;
      const pied = enfants.find(function (c) { return c.classList && c.classList.contains("event-footer"); });
      if (pied) pied.insertAdjacentHTML("beforebegin", html);
    });
    const page = document.getElementById("eventDetailPage");
    if (window._openEventDetailId === id && page && page.style.display !== "none") {
      const dans = document.querySelector("#eventDetailContent .event-social-proof");
      if (dans && html) dans.outerHTML = html;
      else if (dans || html) _refreshEventDetailIfOpen(id);
    }
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("amis qui y vont : peinture — " + (e && e.message)); } catch (_) {}
  }
}

// Les personnes que JE connais et qui participent (ou hesitent). Renvoie des uids.
// `maybes` est inclus a part : « 2 y vont, 1 hesite » est une info differente.
// La réponse de la base fait foi dès qu'elle existe ; tant qu'elle est attendue,
// rien (le calcul local nommerait des suivis à sens unique que la base écarte).
function _eventFriendsGoing(ev) {
  if (!ev) return { going: [], maybe: [], total: 0 };
  var srv = _amisYVontLu(ev);
  if (srv && !srv.echec) return { going: srv.ids.slice(), maybe: [], total: srv.total, serveur: srv };
  if (!srv && _amisYVontInterrogeable(ev)) return { going: [], maybe: [], total: 0 };
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var follows = (state.user && state.user.following) || [];
  if (!follows.length) return { going: [], maybe: [], total: 0 };
  var pick = function (list) {
    return (list || []).filter(function (id) {
      return id && id !== me && id !== "me" && follows.indexOf(id) > -1;
    });
  };
  var going = pick(ev.attendees);
  return { going: going, maybe: pick(ev.maybes), total: going.length };
}

// Bandeau « X et Y y vont » — avatars empiles + phrase. Rien si je ne connais
// personne (ne JAMAIS afficher une phrase vide ou « 0 de tes abonnements »).
// `prioritaire` : la fiche passe devant les cartes de la liste.
function _eventSocialProofHtml(ev, prioritaire) {
  _amisYVontDemander(ev, !!prioritaire);
  return _amisYVontHtml(ev);
}

function _amisYVontHtml(ev) {
  var f = _eventFriendsGoing(ev);
  var all = f.going.concat(f.maybe);
  if (!all.length) return "";

  var names = f.going.slice(0, 2).map(function (id, i) {
    var nomSrv = f.serveur && f.serveur.noms ? f.serveur.noms[i] : "";
    return nomSrv || ((typeof userById === "function" && userById(id)) || {}).name || "Quelqu'un";
  });
  var phrase;
  var n = Math.max(f.total || 0, f.going.length);
  if (f.serveur) {
    // « Léa y va » · « Léa et Tom y vont » · « Léa et 2 ami·es y vont »
    if (n === 1) phrase = names[0] + " y va";
    else if (n === 2 && names.length === 2) phrase = names[0] + " et " + names[1] + " y vont";
    else phrase = names[0] + " et " + (n - 1) + (n - 1 > 1 ? " ami·es" : " ami·e") + " y vont";
  } else if (f.going.length === 0) {
    phrase = f.maybe.length + " personne" + (f.maybe.length > 1 ? "s" : "") + " que tu suis hésite" + (f.maybe.length > 1 ? "nt" : "");
  } else if (f.going.length <= 2) {
    phrase = names.join(" et ") + (f.going.length > 1 ? " y vont" : " y va");
  } else {
    phrase = names.join(", ") + " et " + (f.going.length - 2) + " autre" + (f.going.length - 2 > 1 ? "s" : "") + " y vont";
  }
  if (f.going.length && f.maybe.length) phrase += " · " + f.maybe.length + " hésite" + (f.maybe.length > 1 ? "nt" : "");

  var avatars = all.slice(0, 3).map(function (id) {
    var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?" };
    return '<div class="avatar sm" style="background:' + avatarBg(u) + ';margin-left:-6px;border:2px solid var(--bg-card);">' + avatarInner(u) + '</div>';
  }).join("");

  return '<div class="event-social-proof">'
    + '<div style="display:flex;padding-left:6px;">' + avatars + '</div>'
    + '<span>' + escapeHtml(phrase) + '</span>'
    + '</div>';
}

// ⚠️ LE PONT « IRL ↔ CDV » A ÉTÉ RETIRÉ avec le Carnet de voyage (§6).
// Il posait un bandeau « Sorties près d'ici » DANS le viewer d'un carnet ou
// d'un live de voyage : sans viewer, il n'a plus de surface où s'afficher.
// Sont parties avec lui : `_tripNearbyEvents`, `_tripEventWhenLabel`,
// `_tripNearbyEventsBandHtml`, `closeAnyTripViewer` et `openNearbyEventFromTrip`.
//
// ⚠️ Le sens du pont, lui, n'est pas perdu : il existe DANS l'autre sens, et
// il est vivant — la passerelle du Fil vers l'IRL (`js/ui-v3-passerelle.js`)
// et l'écran « Rencontrer » restent les chemins vers une sortie réelle.

/* ---------------------------------------------------------------------------
   INVITATIONS DIRECTES
   ------------------------------------------------------------------------- */

// Qui puis-je inviter : mes abonnements, moins ceux qui ont deja repondu (quel
// que soit le RSVP — relancer quelqu'un qui a decline est un anti-pattern) et
// moins ceux que j'ai deja invites sur CET evenement.
function _eventInvitables(ev) {
  var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var already = []
    .concat(ev.attendees || [], ev.maybes || [], ev.declined || [], ev.waitlist || [])
    .concat(_eventInvitesSent(ev.id));
  return ((state.user && state.user.following) || []).filter(function (id) {
    return id && id !== me && already.indexOf(id) === -1 && !(typeof isBlocked === "function" && isBlocked(id));
  });
}

// Memoire LOCALE des invitations envoyees (pas de table : une invitation est une
// notification, et on veut seulement eviter le double envoi depuis cet appareil).
function _eventInvitesSent(eventId) {
  var m = (state.user && state.user.eventInvitesSent) || {};
  return m[eventId] || [];
}
function _rememberEventInvite(eventId, userId) {
  if (!state.user) return;
  state.user.eventInvitesSent = state.user.eventInvitesSent || {};
  var l = state.user.eventInvitesSent[eventId] || [];
  if (l.indexOf(userId) === -1) l.push(userId);
  state.user.eventInvitesSent[eventId] = l;
  saveState();
}

// LOT-12 (audit UX/UI du 2026-11-10, PAR-C13) — « INVITER MES ABONNEMENTS ».
// Deux « × » superposés (celui d'`openModal` + celui du gabarit), un bouton de
// 29 px, des noms coupés, et l'invitation partait au premier appui ; la personne
// disparaissait ensuite de la liste (« Tu as invité tout le monde »), sans trace.
// Désormais : un seul ×, des boutons de 44 px, les noms sur deux lignes, une
// section « Déjà invités », 5 s pour annuler, et toujours une sortie « Envoyer le
// lien à quelqu'un d'autre ».
var EVENT_INVITE_ANNULER_MS = 5000;
window._invitesEnAttente = window._invitesEnAttente || {};
function openEventInvite(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) { toast("Activité introuvable"); return; }
  // On n'invite personne à une activité qui n'aura pas lieu (sujet 204).
  if (_eventIsCancelled(ev)) { toast("Cette activité a été annulée", "warning"); return; }
  window._inviteEventId = eventId;
  openModal('<div class="modal-title">Inviter des personnes</div>'
    + '<div style="font-size:12px;color:var(--muted);margin-bottom:12px;">'
    + escapeHtml(ev.title || "") + '</div>'
    + _blocInviterContacts(eventId)
    + '<div class="ev-invite-contacts-titre">Mes abonnements sur PASSIO</div>'
    + '<input type="search" class="input" id="eventInviteSearch" aria-label="Chercher parmi tes abonnements" placeholder="Chercher parmi tes abonnements…" '
    + 'style="margin-bottom:10px;"/>'
    + '<div id="eventInviteList"></div>'
    + (_gererInvitesPrives(ev)
      ? '<div class="event-invite-section">Invités</div><div id="eventInvitesPrivee" class="ev-invites-privee">Chargement…</div>'
        + '<button type="button" class="btn secondary block event-invite-lien" data-invite-lien="prive">🔒 Copier le lien d\'invitation privé</button>'
        + '<button type="button" class="btn ghost block ev-lien-renouveler" data-invite-lien="renouveler">Renouveler le lien (l\'ancien ne marchera plus)</button>'
      : '<button type="button" class="btn secondary block event-invite-lien" data-invite-lien="public">Envoyer le lien à quelqu\'un d\'autre</button>'));
  _relierFenetreInvite(eventId);
  _renderEventInviteList();
  if (_gererInvitesPrives(ev)) _renderInvitesPrives(eventId);
}
// Action 09 de l'audit de sécurité (2026-12-27) : plus aucun script dans le
// balisage de la fenêtre. Chaque commande est reliée ici, UNE fois, sur les
// nœuds que `openModal` vient de poser ; l'identifiant de l'activité vient de
// la fermeture, jamais d'un attribut. Les appels passent par le nom global au
// moment du geste, comme le faisait l'attribut.
function _relierFenetreInvite(eventId) {
  var contenu = document.getElementById("modalContent");
  if (!contenu) return;
  var champ = contenu.querySelector("#eventInviteSearch");
  if (champ) champ.addEventListener("input", function () { _renderEventInviteList(); });
  contenu.querySelectorAll("[data-invite-lien]").forEach(function (b) {
    var quoi = b.getAttribute("data-invite-lien");
    b.addEventListener("click", function () {
      if (quoi === "prive") _inviterParLienPrive(eventId, false);
      else if (quoi === "renouveler") _inviterParLienPrive(eventId, true);
      else if (quoi === "public") _inviterParLien(eventId);
    });
  });
  var contacts = contenu.querySelector(".ev-invite-contacts-btn");
  if (contacts) contacts.addEventListener("click", function () { inviterContactsTelephone(eventId); });
}

// ── Activité privée : gérer ses invités (2026-11-26) ────────────────────────
// Réservé à l'organisation d'une activité PRIVÉE. La liste vient de la BASE
// (`event_invites`) ; « Retirer » passe par `retirer_invite_activite`, qui
// retire aussi l'inscription et la place dans la discussion. Le lien
// d'invitation privé porte un code secret (`code_invitation_activite`) :
// `#ic-<id>.<code>`, rejoint par `rejoindre_par_code` (voir plus bas).
function _gererInvitesPrives(ev) {
  return !!(ev && activiteEstPrivee(ev) && _canManageEvent(ev) && window._supaReal);
}
function _renderInvitesPrives(eventId) {
  var box = document.getElementById("eventInvitesPrivee");
  if (!box || typeof supaLireInvitesActivite !== "function") return;
  supaLireInvitesActivite(eventId).then(function (ids) {
    box = document.getElementById("eventInvitesPrivee");
    if (!box || window._inviteEventId !== eventId) return;
    if (ids === null) { box.textContent = "Liste des invités indisponible pour le moment."; return; }
    box.textContent = "";
    if (!ids.length) { box.textContent = "Personne n'est encore invité."; return; }
    ids.forEach(function (id) {
      var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?", name: "Passionné" };
      var ligne = document.createElement("div");
      ligne.className = "event-invite-row";
      ligne.setAttribute("data-invite-prive", id);
      var av = document.createElement("div");
      av.className = "avatar sm";
      av.style.background = avatarBg(u);
      av.innerHTML = avatarInner(u);
      var nom = document.createElement("div");
      nom.className = "event-invite-nom";
      nom.textContent = u.name || "Passionné";
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn small ghost event-invite-btn";
      var differe = !!(window._retraitsInvitesEnAttente[eventId] || {})[id];
      b.textContent = differe ? "Annuler" : "Retirer";
      b.setAttribute("aria-label", differe ? "Annuler le retrait de " + (u.name || "cette personne") : "Retirer " + (u.name || "cette personne") + " de l'activité");
      if (differe) b.setAttribute("data-retrait-annuler", id);
      b.addEventListener("click", function () {
        if ((window._retraitsInvitesEnAttente[eventId] || {})[id]) annulerRetraitInvite(eventId, id);
        else retirerInviteDiffere(eventId, id);
      });
      ligne.appendChild(av); ligne.appendChild(nom); ligne.appendChild(b);
      box.appendChild(ligne);
    });
  });
}
// 2026-11-27 (ergonomie c) : « Retirer » un invité agissait au premier appui (et
// lui retire l'accès à l'activité ET la place) : 5 s pour annuler, comme pour
// inviter (`inviteToEvent`). L'écriture part au bout du délai, et elle seule.
window._retraitsInvitesEnAttente = window._retraitsInvitesEnAttente || {};
function retirerInviteDiffere(eventId, userId) {
  var en = window._retraitsInvitesEnAttente[eventId] = window._retraitsInvitesEnAttente[eventId] || {};
  if (en[userId]) return;
  var compte = MY_UID;
  en[userId] = setTimeout(function () {
    delete en[userId];
    _peindreRetraitInvite(eventId, userId);   // « Annuler » n'a plus d'objet : le bouton redevient « Retirer »
    if (MY_UID !== compte) return;
    var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
    retirerInviteActivite(eventId, userId, l ? l.querySelector("button") : null);
  }, EVENT_INVITE_ANNULER_MS);
  _peindreRetraitInvite(eventId, userId);
  toast("Retrait dans 5 s — touche « Annuler » pour le retenir");
}
function annulerRetraitInvite(eventId, userId) {
  var en = window._retraitsInvitesEnAttente[eventId] || {};
  if (en[userId]) { clearTimeout(en[userId]); delete en[userId]; }
  _peindreRetraitInvite(eventId, userId);
  toast("Retrait annulé");
}
function _peindreRetraitInvite(eventId, userId) {
  var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
  var b = l && l.querySelector("button");
  if (!b) return;
  var differe = !!(window._retraitsInvitesEnAttente[eventId] || {})[userId];
  var nom = (l.querySelector(".event-invite-nom") || {}).textContent || "cette personne";
  b.textContent = differe ? "Annuler" : "Retirer";
  b.setAttribute("aria-label", differe ? "Annuler le retrait de " + nom : "Retirer " + nom + " de l'activité");
  if (differe) b.setAttribute("data-retrait-annuler", userId); else b.removeAttribute("data-retrait-annuler");
}
function retirerInviteActivite(eventId, userId, btn) {
  if (typeof supaRetirerInviteActivite !== "function") return;
  if (btn) btn.disabled = true;
  supaRetirerInviteActivite(eventId, userId).then(function (ok) {
    if (!ok) {
      if (btn) btn.disabled = false;
      toast("Impossible de retirer cette personne — réessaie", "warning");
      return;
    }
    var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
    if (ev) ["attendees", "maybes", "waitlist"].forEach(function (k) {
      if (Array.isArray(ev[k])) ev[k] = ev[k].filter(function (x) { return x !== userId; });
    });
    if (state.user && state.user.eventInvitesSent && Array.isArray(state.user.eventInvitesSent[eventId])) {
      state.user.eventInvitesSent[eventId] = state.user.eventInvitesSent[eventId].filter(function (x) { return x !== userId; });
      saveState();
    }
    var l = document.querySelector('[data-invite-prive="' + (window.CSS && CSS.escape ? CSS.escape(userId) : userId) + '"]');
    if (l && l.parentNode) l.parentNode.removeChild(l);
    toast("Retiré·e de l'activité : elle ne lui est plus visible", "success");
    try { if (window.tel && tel.action) tel.action("activite_privee_invite_retire", { v: 1 }); } catch (e) {}
    try { _renderEventInviteList(); } catch (e) {}
  });
}
function _inviterParLienPrive(eventId, renouveler) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev || typeof supaCodeInvitationActivite !== "function") return;
  supaCodeInvitationActivite(eventId, renouveler).then(function (code) {
    if (!code) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
    var url = location.origin + location.pathname + "#ic-" + eventId + "." + code;
    var d = fmtEventDate(ev.date);
    var texte = "Je t'invite ! " + (ev.title || "Une activité") + ", " + d.day + " " + d.month + " à " + _eventTimeLabel(ev)
      + ". Invitation privée, rien que pour toi 👇";
    try { if (window.tel && tel.action) tel.action("activite_privee_lien", { v: 1, renouvele: !!renouveler }); } catch (e) {}
    partagerOuCopier({ title: ev.title || "PASSIO", text: texte, url: url },
      renouveler ? "Nouveau lien copié — l'ancien ne fonctionne plus" : "Lien d'invitation privé copié");
  });
}

// Ouvrir un lien d'invitation privée `#ic-<id>.<code>`. Sans compte, le lien
// est GARDÉ sur l'appareil et repris à la connexion (`reprendreInvitationActivite`,
// appelée au démarrage d'une session) ; il expire au bout de 7 jours.
var INVITATION_ACTIVITE_RE = /^#ic-([\w-]{1,100})\.([0-9a-f]{64})$/;
var INVITATION_ACTIVITE_CLE = "passio_invitation_activite_v1";
var INVITATION_ACTIVITE_TTL_MS = 7 * 864e5;
var _invitationActiviteEnCours = false;
var _invitationAttentesSession = 0;
function _lireInvitationActivite() {
  try {
    var o = JSON.parse(localStorage.getItem(INVITATION_ACTIVITE_CLE) || "null");
    if (!o || !/^[\w-]{1,100}$/.test(String(o.id || "")) || !/^[0-9a-f]{64}$/.test(String(o.code || ""))
        || !(o.at > 0) || Date.now() - o.at > INVITATION_ACTIVITE_TTL_MS) return null;
    return o;
  } catch (e) { return null; }
}
function _oublierInvitationActivite() { try { localStorage.removeItem(INVITATION_ACTIVITE_CLE); } catch (e) {} }
function _capterInvitationActivite() {
  var m = INVITATION_ACTIVITE_RE.exec(location.hash || "");
  if (!m) return false;
  try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify({ id: m[1], code: m[2], at: Date.now() })); } catch (e) {}
  // Le code ne reste pas dans l'adresse (historique, capture d'écran).
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  reprendreInvitationActivite();
  return true;
}
function reprendreInvitationActivite() {
  var o = _lireInvitationActivite();
  var compte = typeof _compteAuthReel === "function" && _compteAuthReel();
  // Connecté : la page d'un visiteur s'en va, même si le lien n'a pas pu être gardé.
  if (compte) _fermerApercuInvitation();
  if (!o || _invitationActiviteEnCours) return false;
  // Compte présent, client pas encore prêt : on attend `passio:app-ready`, en silence.
  if (compte && (typeof supaRejoindreParCode !== "function" || !window._supaReal)) return false;
  if (!compte) {
    // Une session existe mais n'a pas encore parlé (démarrage) : on lui laisse
    // ~8 s avant de montrer la page d'un visiteur (session expirée).
    if (_aucuneSessionIci() || ++_invitationAttentesSession > 8) _ouvrirApercuInvitation(o);
    return false;
  }
  _invitationActiviteEnCours = true;
  supaRejoindreParCode(o.id, o.code).then(function (ok) {
    _invitationActiviteEnCours = false;
    if (ok === null) return;   // réseau : on garde le lien pour la prochaine fois
    _oublierInvitationActivite();
    try { if (window.tel && tel.action) tel.action("activite_privee_lien_ouvert", { v: 1, ok: ok }); } catch (e) {}
    if (!ok) { toast("Ce lien d'invitation n'est plus valable — demande-en un nouveau", "warning"); return; }
    _ouvrirActiviteDepuisNotification(o.id);
  });
  return true;
}
window.addEventListener("hashchange", function () { _capterInvitationActivite(); });
window.addEventListener("passio:app-ready", function () { if (!_capterInvitationActivite()) reprendreInvitationActivite(); });
// 2026-12-17 : le lien peut avoir quitté l'adresse avant ce script (access-gate.js
// l'a gardé), et `passio:app-ready` peut être déjà passé : on retente, borné,
// jusqu'à ce que la reprise parte ou qu'il n'y ait plus rien en attente.
(function _invitationActiviteBoot() {
  var essais = 0;
  function tenter() {
    if (!INVITATION_ACTIVITE_RE.test(location.hash || "") && !_lireInvitationActivite()) return;
    if (_capterInvitationActivite() || reprendreInvitationActivite()) return;
    if (++essais < 30) setTimeout(tenter, 1000);
  }
  // Visiteur certain (aucune session sur l'appareil) : sa page tout de suite,
  // sans passer par le Fil. Avec une session, on attend le compte.
  if (_aucuneSessionIci()) {
    var m = INVITATION_ACTIVITE_RE.exec(location.hash || "");
    var o = m ? { id: m[1], code: m[2] } : _lireInvitationActivite();
    if (o) _ouvrirApercuInvitation(o);
  }
  setTimeout(tenter, 1200);
})();

// ── La page d'une invitation privée, SANS compte (2026-12-18) ───────────────
// Benjamin : « il faut que ça ouvre direct la page de l'événement, même si la
// personne n'a pas l'app ». Les détails viennent de `apercu_invitation_activite`
// (le code du lien suffit ; ni adresse exacte, ni participants). Page enfant de
// <body>, z-index 950 : au-dessus du fil et du bandeau « Installer » (900), sous
// le formulaire de compte (10000). Contenu d'autrui : `textContent` seulement.
// ⚠️ iPhone : Apple n'ouvre jamais un lien dans l'app de l'écran d'accueil, et
// celle-ci ne partage pas sa session avec Safari. D'où « J'ai déjà l'app » : le
// lien est copié, et l'app le reprend par « Coller une invitation » (Rencontrer).
function _aucuneSessionIci() {
  if (typeof _compteAuthReel === "function" && _compteAuthReel()) return false;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) || "")) return false;
    }
    return true;
  } catch (e) { return false; }
}
function _iphoneOuIpad() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || "")
    || (/Macintosh/.test(navigator.userAgent || "") && navigator.maxTouchPoints > 1);
}
function _appInstalleeOuverte() {
  try { return navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; }
}
function _fermerApercuInvitation() {
  var p = document.getElementById("invitationApercu");
  if (p && p.parentNode) p.parentNode.removeChild(p);
}
function _hashInvitation(o) { return "#ic-" + o.id + "." + o.code; }
function _ouvrirApercuInvitation(o) {
  if (!document.body || o.ferme) return;
  var p = document.getElementById("invitationApercu");
  if (p && p.getAttribute("data-invitation") === o.id && p._code === o.code) return;
  _fermerApercuInvitation();
  var el = function (balise, classe, texte) {
    var n = document.createElement(balise);
    if (classe) n.className = classe;
    if (texte) n.textContent = texte;
    return n;
  };
  var bouton = function (classe, texte, action) {
    var b = el("button", classe, texte);
    b.type = "button";
    b.addEventListener("click", action);
    return b;
  };
  p = el("div", "inv-apercu");
  p.id = "invitationApercu";
  p.setAttribute("data-invitation", o.id);
  p._code = o.code;   // lien renouvelé : même activité, autre code
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-label", "Invitation à une activité");
  var x = bouton("inv-apercu-x", "×", function () {
    // Fermée : plus de page au prochain chargement, mais l'invitation reste
    // gardée et reprise si la personne crée son compte.
    var garde = _lireInvitationActivite();
    if (garde && garde.id === o.id) {
      garde.ferme = true;
      try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify(garde)); } catch (e) {}
    }
    _fermerApercuInvitation();
  });
  x.setAttribute("aria-label", "Fermer l'invitation");
  var photo = el("div", "inv-apercu-photo", "🎉");
  var corps = el("div", "inv-apercu-corps");
  var sur = el("div", "inv-apercu-sur", "🔒 Invitation privée");
  var titre = el("h1", "inv-apercu-titre", "Tu es invité·e à une activité");
  var infos = el("div", "inv-apercu-infos", "Chargement de l'invitation…");
  var texte = el("p", "inv-apercu-texte");
  var actions = el("div", "inv-apercu-actions");
  actions.appendChild(bouton("btn primary block", "Je participe", function () {
    if (window.PassioFirstRun && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription("rejoindre");
  }));
  actions.appendChild(bouton("btn secondary block", "J'ai déjà un compte", function () {
    if (window.PassioFirstRun && PassioFirstRun.allerConnexion) PassioFirstRun.allerConnexion("rejoindre");
  }));
  if (!_appInstalleeOuverte()) {
    if (_iphoneOuIpad()) {
      var aide = el("p", "inv-apercu-aide");
      aide.setAttribute("role", "status");
      actions.appendChild(bouton("btn ghost block", "J'ai déjà l'app sur mon iPhone", function () {
        _copierInvitation(o).then(function (ok) {
          aide.textContent = ok
            ? "Lien copié ✅ Ouvre PASSIO depuis ton écran d'accueil, va dans Rencontrer, puis touche « Coller une invitation »."
            : "Copie le lien reçu dans ton message, ouvre PASSIO depuis ton écran d'accueil, va dans Rencontrer, puis touche « Coller une invitation ».";
        });
      }));
      actions.appendChild(aide);
    }
    // `PassioInstaller` se charge APRÈS ce script : on le lit au toucher.
    actions.appendChild(bouton("btn ghost block", "📲 Installer l'app", function () {
      // Le lien repasse dans l'adresse : « Ouvrir dans Safari » l'emporte avec lui.
      try { history.replaceState(null, "", location.pathname + location.search + _hashInvitation(o)); } catch (e) {}
      if (window.PassioInstaller) PassioInstaller.installer();
    }));
  }
  [sur, titre, infos, texte, actions].forEach(function (n) { corps.appendChild(n); });
  [x, photo, corps].forEach(function (n) { p.appendChild(n); });
  document.body.appendChild(p);
  try { if (window.tel && tel.action) tel.action("activite_privee_apercu", { v: 1 }); } catch (e) {}

  var essais = 0;
  (function lire() {
    if (!p.parentNode) return;
    var encore = function () {
      if (++essais < 60) { setTimeout(lire, 500); return; }
      infos.textContent = "Connecte-toi ou crée ton compte (gratuit) pour voir la date et le lieu.";
    };
    if (!window._supaReal || typeof supaApercuInvitation !== "function") { encore(); return; }
    supaApercuInvitation(o.id, o.code).then(function (a) {
      if (!p.parentNode) return;
      if (a === undefined) { essais = Math.max(essais, 50); encore(); return; }
      if (a === null) {
        titre.textContent = "Ce lien d'invitation n'est plus valable";
        infos.textContent = "Demande un nouveau lien à la personne qui t'a invité·e.";
        var garde = _lireInvitationActivite();
        if (garde && garde.id === o.id && garde.code === o.code) _oublierInvitationActivite();
        actions.textContent = "";
        actions.appendChild(bouton("btn primary block", "Découvrir PASSIO", _fermerApercuInvitation));
        return;
      }
      titre.textContent = a.titre || "Une activité";
      if (a.organisateur) sur.textContent = "🔒 " + a.organisateur + " t'invite";
      infos.textContent = "";
      var debut = a.debut ? supaTs(a.debut) : 0;
      if (debut) {
        infos.appendChild(el("div", "", "📅 " + new Date(debut).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
          + " à " + fmtEventDate(debut).time));
      }
      var lieu = [a.lieu, a.ville].filter(Boolean).join(", ");
      if (lieu) infos.appendChild(el("div", "", "📍 " + lieu));
      infos.appendChild(el("div", "", "🎟️ " + fmtEventPrice(a.prix)));
      texte.textContent = a.description || "";
      photo.textContent = a.emoji || "🎉";
      if (/^https:\/\//.test(a.photo || "")) {
        var img = el("img");
        img.alt = "";
        img.onload = function () { photo.textContent = ""; photo.appendChild(img); };
        img.src = typeof cdnUrl === "function" ? cdnUrl(a.photo) : a.photo;
      }
    });
  })();
}
function _copierInvitation(o) {
  try {
    return navigator.clipboard.writeText(location.origin + location.pathname + _hashInvitation(o))
      .then(function () { return true; }, function () { return false; });
  } catch (e) { return Promise.resolve(false); }
}
// Le lien reçu, collé DANS l'app installée : privé (`#ic-`) ou public.
function ouvrirInvitationCollee(texte) {
  var s = String(texte || "");
  var prive = /#ic-([\w-]{1,100})\.([0-9a-f]{64})(?![0-9a-f])/.exec(s);
  if (prive) {
    try { localStorage.setItem(INVITATION_ACTIVITE_CLE, JSON.stringify({ id: prive[1], code: prive[2], at: Date.now() })); } catch (e) {}
    reprendreInvitationActivite();
    return true;
  }
  var pub = /#irl-event-([\w-]{1,100})/.exec(s) || /:\/\/[^\s\/]+\/e\/([\w-]{1,100})/.exec(s);
  if (pub) return _ouvrirActiviteDepuisNotification(pub[1]);
  return false;
}
function collerInvitation() {
  var manuel = function () {
    openModal('<div class="modal-handle"></div><div class="modal-title">Coller une invitation</div>'
      + '<div class="modal-subtitle">Colle ici le message ou le lien que tu as reçu.</div>'
      + '<input type="text" class="input" id="invitationCollee" aria-label="Lien d\'invitation" placeholder="Lien d\'invitation" autocomplete="off"/>'
      + '<button type="button" class="btn primary block" style="margin-top:12px;" id="invitationColleeOk">Ouvrir l\'activité</button>');
    var ok = document.getElementById("invitationColleeOk");
    if (ok) ok.addEventListener("click", function () { validerInvitationCollee(); });
  };
  // iOS n'autorise la lecture que DANS le geste, après son bouton « Coller ».
  var lu;
  try { lu = navigator.clipboard.readText(); } catch (e) { lu = null; }
  if (!lu) { manuel(); return; }
  lu.then(function (t) { if (!ouvrirInvitationCollee(t)) manuel(); }, manuel);
}
function validerInvitationCollee() {
  var champ = document.getElementById("invitationCollee");
  if (!champ) return;
  var v = champ.value;
  if (!/#ic-|#irl-event-|\/e\//.test(v)) { toast("Ce n'est pas un lien d'invitation PASSIO", "warning"); return; }
  closeModal();
  if (!ouvrirInvitationCollee(v)) toast("Ce lien est incomplet — recopie-le en entier", "warning");
}
// « Coller une invitation » n'a de sens que dans l'app installée d'un iPhone.
function _poserCollerInvitation() {
  var b = document.getElementById("irlCollerInvitation");
  if (b) b.hidden = !(_iphoneOuIpad() && _appInstalleeOuverte());
}
window.addEventListener("passio:app-ready", _poserCollerInvitation);
_poserCollerInvitation();
function _inviterParLien(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var d = fmtEventDate(ev.date);
  inviterActivite(ev, d.day + " " + d.month + " à " + _eventTimeLabel(ev));
}

// ── Inviter ses CONTACTS DU TÉLÉPHONE, qui n'ont pas encore PASSIO (2026-12-17) ──
// Demande de Benjamin : « inviter des gens à un événement qui n'ont pas l'app, et
// les pousser à la télécharger ». Le message part DU TÉLÉPHONE de la personne qui
// invite (SMS ou WhatsApp) : PASSIO ne lit pas le répertoire, ne stocke AUCUN
// numéro et n'envoie aucun SMS (RGPD : les contacts sont des tiers qui n'ont rien
// demandé ; et zéro coût). Le lien est celui du partage (`lienPartageDe`, signé
// `?inv=` : l'invité suit l'invitant à la création du compte) — ou le lien privé
// `#ic-` pour une activité privée. Le bandeau « Installer » fait le reste.
// - Android (Chrome) : sélecteur de contacts du système (`navigator.contacts`),
//   plusieurs à la fois, puis un bouton SMS et un bouton WhatsApp par contact.
// - iPhone / ordinateur : pas de sélecteur sur le Web → feuille de partage du
//   système (Messages, WhatsApp… y proposent les contacts).
// Coupure : `localStorage.passio_invite_contacts_v1 = "0"` ou
// `window.PASSIO_INVITE_CONTACTS = false`.
function _inviteContactsActif() {
  try {
    if (window.PASSIO_INVITE_CONTACTS === false) return false;
    if (localStorage.getItem("passio_invite_contacts_v1") === "0") return false;
  } catch (e) {}
  return true;
}
function _selecteurContactsDispo() {
  return !!(navigator.contacts && typeof navigator.contacts.select === "function");
}
function _blocInviterContacts(eventId) {
  if (!_inviteContactsActif()) return "";
  return '<div class="ev-invite-contacts">'
    + '<div class="ev-invite-contacts-titre">Pas encore sur PASSIO ?</div>'
    + '<div class="ev-invite-contacts-txt">Envoie-leur l\'invitation par SMS ou WhatsApp : le lien ouvre l\'activité et leur propose d\'installer l\'app.</div>'
    + '<button type="button" class="btn primary block ev-invite-contacts-btn">📱 Inviter mes contacts</button>'
    + '<div id="eventInviteContacts" class="ev-invite-contacts-liste"></div>'
    + '</div>';
}
// Numéro lisible par wa.me : chiffres seuls, indicatif international, sans « + ».
// Un 06/07… français à 10 chiffres prend +33. Vide si ce n'est pas un numéro.
function _numeroWhatsApp(tel) {
  var s = String(tel || "").replace(/[^\d+]/g, "");
  if (/^\+/.test(s)) s = s.slice(1);
  else if (/^00/.test(s)) s = s.slice(2);
  else if (/^0\d{9}$/.test(s)) s = "33" + s.slice(1);
  s = s.replace(/\D/g, "");
  return /^\d{8,15}$/.test(s) ? s : "";
}
function _numeroSms(tel) {
  var s = String(tel || "").replace(/[^\d+]/g, "");
  return /^\+?\d{6,15}$/.test(s) ? s : "";
}
// Le lien et le texte de l'invitation. Promesse de { url, texte } ou null.
function _messageInvitationContacts(ev) {
  var d = fmtEventDate(ev.date);
  var quand = d.day + " " + d.month + " à " + _eventTimeLabel(ev);
  var fabriquer = function (url) {
    return {
      url: url,
      texte: "Je t'invite ! " + (ev.title || "Une activité") + ", " + quand + (ev.city ? " à " + ev.city : "")
        + ". Dis-moi si tu viens 👉 " + url
        + "\nInstalle PASSIO (gratuit) pour voir qui vient et discuter avec le groupe 😉",
    };
  };
  if (_gererInvitesPrives(ev)) {
    if (typeof supaCodeInvitationActivite !== "function") return Promise.resolve(null);
    return supaCodeInvitationActivite(ev.id, false).then(function (code) {
      return code ? fabriquer(location.origin + location.pathname + "#ic-" + ev.id + "." + code) : null;
    }, function () { return null; });
  }
  var brut = (typeof lienPartageDe === "function")
    ? lienPartageDe("event", ev.id) : location.origin + location.pathname + "#irl-event-" + ev.id;
  var url = (window.tel && tel.shareLink) ? tel.shareLink(brut, "event", ev.id, "contacts") : brut;
  if (typeof compacterLienPartage === "function") url = compacterLienPartage(url);
  return Promise.resolve(fabriquer(url));
}
function inviterContactsTelephone(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) { toast("Activité introuvable"); return; }
  if (!_selecteurContactsDispo()) {
    // iPhone, ordinateur : la feuille de partage du système (dans le geste).
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts", { v: 1, voie: "partage" }); } catch (e) {}
    if (_gererInvitesPrives(ev)) { _inviterParLienPrive(eventId, false); return; }
    _inviterParLien(eventId);
    return;
  }
  // Le sélecteur s'ouvre DANS le geste (activation utilisateur exigée) ; le lien après.
  var choix;
  try { choix = navigator.contacts.select(["name", "tel"], { multiple: true }); }
  catch (e) { choix = Promise.reject(e); }
  Promise.resolve(choix).then(function (liste) {
    liste = Array.isArray(liste) ? liste : [];
    var gens = _contactsDepuisSelection(liste);
    if (!gens.length) {
      if (liste.length) toast("Aucun numéro de téléphone pour ces contacts", "warning");
      return;
    }
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts", { v: 1, voie: "selecteur", n: gens.length }); } catch (e) {}
    return _messageInvitationContacts(ev).then(function (m) {
      if (!m) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
      if (window._inviteEventId !== eventId) return;
      _peindreContactsChoisis(gens, m);
    });
  }).catch(function (e) {
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    try { diagLog("inviter contacts — " + (e && e.message)); } catch (_) {}
    toast("Tes contacts ne s'ouvrent pas ici — envoie le lien", "warning");
    if (_gererInvitesPrives(ev)) _inviterParLienPrive(eventId, false); else _inviterParLien(eventId);
  });
}
// Contacts du répertoire -> [{ nom, tel }] (numéro SMS valide seulement).
function _contactsDepuisSelection(liste) {
  var gens = [];
  (Array.isArray(liste) ? liste : []).forEach(function (c) {
    var nom = String((c && c.name && c.name[0]) || "").trim().slice(0, 60);
    var numero = ((c && c.tel) || []).map(_numeroSms).filter(Boolean)[0] || "";
    if (numero) gens.push({ nom: nom || numero, tel: numero });
  });
  return gens;
}
var INVITE_CONTACTS_MAX = 50;
// Formulaire de création : le répertoire s'ouvre AVANT la publication. Les
// contacts choisis restent en mémoire dans le formulaire (jamais stockés).
function _choisirContactsCreation(ctx) {
  var choix;
  try { choix = navigator.contacts.select(["name", "tel"], { multiple: true }); }
  catch (e) { choix = Promise.reject(e); }
  Promise.resolve(choix).then(function (liste) {
    var gens = _contactsDepuisSelection(liste);
    if (!gens.length) {
      if (Array.isArray(liste) && liste.length) toast("Aucun numéro de téléphone pour ces contacts", "warning");
      return;
    }
    var deja = {};
    (ctx.contactsChoisis || []).forEach(function (g) { deja[g.tel] = 1; });
    ctx.contactsChoisis = (ctx.contactsChoisis || []).concat(gens.filter(function (g) {
      if (deja[g.tel]) return false; deja[g.tel] = 1; return true;
    })).slice(0, INVITE_CONTACTS_MAX);
    ctx.contacts = ctx.contactsChoisis.length > 0;
    try { if (window.tel && tel.action) tel.action("activite_invite_contacts_creation", { v: 2, n: ctx.contactsChoisis.length }); } catch (e) {}
    _inviteRepeindre(ctx);
  }).catch(function (e) {
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    try { diagLog("contacts création — " + (e && e.message)); } catch (_) {}
    // Pas de répertoire ici : on garde l'invitation « après la publication ».
    ctx.contacts = true;
    toast("Tes contacts ne s'ouvrent pas ici — tu pourras envoyer le lien juste après la publication", "warning");
    _inviteRepeindre(ctx);
  });
}
// Après publication avec des contacts déjà choisis : la fenêtre « Inviter des
// personnes » s'ouvre avec, en tête, un SMS / WhatsApp prêt par contact.
function ouvrirContactsChoisis(ev, gens) {
  if (!ev || !ev.id || !gens || !gens.length) return false;
  var fond = document.getElementById("modalBackdrop");
  if (fond && fond.classList.contains("active")) return false;
  openEventInvite(ev.id);
  var titre = document.querySelector("#modalContent .ev-invite-contacts-titre");
  if (titre) titre.textContent = "Envoie l'invitation à tes contacts";
  var txt = document.querySelector("#modalContent .ev-invite-contacts-txt");
  if (txt) txt.textContent = "Un appui sur SMS ou WhatsApp par personne : le message est déjà écrit, avec le lien de l'activité et l'invitation à installer PASSIO.";
  var btn = document.querySelector("#modalContent .ev-invite-contacts-btn");
  if (btn) btn.textContent = "📱 Ajouter d'autres contacts";
  _messageInvitationContacts(ev).then(function (m) {
    if (!m) { toast("Lien d'invitation indisponible — réessaie", "warning"); return; }
    if (window._inviteEventId !== ev.id) return;
    _peindreContactsChoisis(gens, m);
  });
  return true;
}
// Rendu DOM (textContent) : un nom de contact n'est jamais du HTML.
function _peindreContactsChoisis(gens, m) {
  var box = document.getElementById("eventInviteContacts");
  if (!box) return;
  box.textContent = "";
  var corps = encodeURIComponent(m.texte);
  gens.forEach(function (g) {
    var ligne = document.createElement("div");
    ligne.className = "ev-invite-contact";
    var nom = document.createElement("div");
    nom.className = "ev-invite-contact-nom";
    nom.textContent = g.nom;
    ligne.appendChild(nom);
    var marquer = function (canal) {
      return function () {
        ligne.classList.add("envoye");
        nom.textContent = "✓ " + g.nom;
        try { if (window.tel && tel.action) tel.action("activite_invite_contact_envoye", { v: 1, canal: canal }); } catch (e) {}
      };
    };
    var sms = document.createElement("a");
    sms.className = "btn small primary ev-invite-contact-act";
    sms.href = "sms:" + g.tel + "?body=" + corps;
    sms.textContent = "SMS";
    sms.setAttribute("aria-label", "Inviter " + g.nom + " par SMS");
    sms.addEventListener("click", marquer("sms"));
    ligne.appendChild(sms);
    var wa = _numeroWhatsApp(g.tel);
    if (wa) {
      var w = document.createElement("a");
      w.className = "btn small ghost ev-invite-contact-act";
      w.href = "https://wa.me/" + wa + "?text=" + corps;
      w.target = "_blank";
      w.rel = "noopener";
      w.textContent = "WhatsApp";
      w.setAttribute("aria-label", "Inviter " + g.nom + " sur WhatsApp");
      w.addEventListener("click", marquer("whatsapp"));
      ligne.appendChild(w);
    }
    box.appendChild(ligne);
  });
}

function _ligneInvite(eventId, id, etat) {
  var u = (typeof userById === "function" && userById(id)) || { avatar: "#64748b", profileEmoji: "?", name: "Passionné" };
  var bouton = etat === "fait"
    ? '<span class="event-invite-fait" role="status">✓ Invité</span>'
    : etat === "attente"
      ? '<button type="button" class="btn small ghost event-invite-btn" data-invite="' + escapeHtml(id) + '" data-invite-event="' + escapeHtml(eventId) + '" data-invite-action="annuler">Annuler</button>'
      : '<button type="button" class="btn small primary event-invite-btn" data-invite="' + escapeHtml(id) + '" data-invite-event="' + escapeHtml(eventId) + '" data-invite-action="inviter" aria-label="Inviter ' + escapeHtml(u.name || "Passionné") + '">Inviter</button>';
  return '<div class="event-invite-row">'
    + '<div class="avatar sm" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>'
    + '<div class="event-invite-nom">' + escapeHtml(u.name || "Passionné") + '</div>'
    + bouton + '</div>';
}

function _renderEventInviteList() {
  var box = document.getElementById("eventInviteList");
  if (!box) return;
  var eventId = window._inviteEventId;
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;

  var q = plierRecherche(((document.getElementById("eventInviteSearch") || {}).value || "").trim());
  var filtre = function (id) {
    if (!q) return true;
    var u = (typeof userById === "function" && userById(id)) || {};
    return plierRecherche(u.name || "").indexOf(q) > -1;
  };
  var enAttente = window._invitesEnAttente[eventId] || {};
  var ids = _eventInvitables(ev).filter(filtre);
  var faits = _eventInvitesSent(eventId).filter(function (id) { return !enAttente[id] && filtre(id); });

  // Un seul écouteur délégué par liste (la liste est redessinée par innerHTML,
  // l'écouteur reste) : action fixe + identifiants en DONNÉE inerte.
  if (!box._inviteDelegue) {
    box._inviteDelegue = true;
    box.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-invite-action]") : null;
      if (!b || !box.contains(b)) return;
      var evId = b.getAttribute("data-invite-event"), uid = b.getAttribute("data-invite");
      if (!evId || !uid) return;
      var act = b.getAttribute("data-invite-action");
      if (act === "inviter") inviteToEvent(evId, uid, b);
      else if (act === "annuler") annulerInviteEvent(evId, uid);
    });
  }
  var html = "";
  if (!ids.length && !faits.length) {
    html = '<div style="text-align:center;padding:16px;color:var(--muted);font-size:13px;">'
      + (q ? "Aucun résultat pour « " + escapeHtml(q) + " »" : "Abonne-toi à des passionnés pour pouvoir les inviter ici — ou envoie-leur le lien.")
      + '</div>';
  }
  html += ids.slice(0, 50).map(function (id) { return _ligneInvite(eventId, id, enAttente[id] ? "attente" : "a-faire"); }).join("");
  if (faits.length) {
    html += '<div class="event-invite-section">Déjà invités</div>'
      + faits.slice(0, 50).map(function (id) { return _ligneInvite(eventId, id, "fait"); }).join("");
  }
  box.innerHTML = html;
}

// L'invitation EST la notification (kind "event_invite" → openEventDetails),
// mémorisée localement contre le double envoi. Sans toast : l'appelant parle.
// ⚠️ supaInsertNotif échappe déjà le pseudo de l'émetteur (XSS notifications).
function _notifierInviteEvent(ev, userId, opts) {
  if (!ev || !ev.id || !userId) return;
  _rememberEventInvite(ev.id, userId);
  var notifier = function () {
    if (typeof supaInsertNotif === "function") {
      supaInsertNotif(userId, "event_invite", ev.id,
        "t'invite à <b>" + escapeHtml((ev.title || "un événement").slice(0, 60)) + "</b>");
    }
  };
  // Activité privée : l'invité doit pouvoir la LIRE avant d'être prévenu
  // (`event_invites`, sinon la notification ouvre une activité introuvable).
  // `droitDejaPose` : l'appelant vient de poser le droit de lecture de TOUS les
  // invités en un lot (`_envoyerInvitationDirecte`) — ne pas le reposer un par un.
  if (activiteEstPrivee(ev) && typeof supaInviterActivite === "function" && !(opts && opts.droitDejaPose)) {
    inviterSerieActivite(ev, [userId]).then(function (ok) {
      if (!ok) toast("L'invitation à ton activité privée n'a pas pu partir — réessaie", "warning");
      else notifier();
    });
    return;
  }
  notifier();
}

// `btn` présent = un geste à l'écran : 5 s pour annuler avant que la notification
// parte. Sans bouton (« inviter tout le monde »), l'envoi est immédiat, comme avant.
function inviteToEvent(eventId, userId, btn) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var envoyer = function () {
    if (window._invitesEnAttente[eventId]) delete window._invitesEnAttente[eventId][userId];
    _notifierInviteEvent(ev, userId);
    try { _renderEventInviteList(); } catch (e) {}
    if (_gererInvitesPrives(ev)) setTimeout(function () { _renderInvitesPrives(eventId); }, 900);
  };
  if (!btn) { envoyer(); toast("Invitation envoyée"); return; }
  window._invitesEnAttente[eventId] = window._invitesEnAttente[eventId] || {};
  window._invitesEnAttente[eventId][userId] = setTimeout(envoyer, EVENT_INVITE_ANNULER_MS);
  _renderEventInviteList();
  toast("Invitation envoyée dans 5 s — touche « Annuler » pour la retenir");
}
function annulerInviteEvent(eventId, userId) {
  var t = window._invitesEnAttente[eventId] && window._invitesEnAttente[eventId][userId];
  if (t) { clearTimeout(t); delete window._invitesEnAttente[eventId][userId]; }
  _renderEventInviteList();
  toast("Invitation annulée");
}

// Invite d'un coup tous ceux que je suis et qui ne se sont pas encore prononcés.
function inviteAllFollowingToEvent(eventId) {
  var ev = _findCanonicalEvent(eventId) || allEvents().find(function (e) { return e.id === eventId; });
  if (!ev) return;
  var ids = _eventInvitables(ev);
  if (!ids.length) { toast("Personne de nouveau à inviter"); return; }
  ids.slice(0, 30).forEach(function (id) { inviteToEvent(eventId, id, null); });
  toast(ids.length + " invitation" + (ids.length > 1 ? "s envoyées" : " envoyée"));
  _renderEventInviteList();
}

