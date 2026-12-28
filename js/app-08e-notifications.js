// ======== NOTIFICATIONS ========
// Les anciens clients peuvent encore remonter ces lignes. Filtrer leur genre,
// jamais le texte d'un commentaire ni celui d'une conversation privée.
function _notifReactionRetiree(kind) {
  return kind === "like" || kind === "reaction";
}

// Les messages d'une conversation ne font qu'UNE ligne dans la cloche
// (`_regrouperNotifs`) : ils ne comptent qu'une fois à sa pastille (2026-12-21).
function unreadCount() {
  var convs = {};
  return (state.notifications || []).filter(function (n) {
    if (!n || !n.unread || _notifReactionRetiree(n.kind)) return false;
    if (n.kind !== "message" || !n.refId) return true;
    if (convs[n.refId]) return false;
    convs[n.refId] = 1;
    return true;
  }).length;
}

// LOT-24 (MSG-C15) : un message reçu comptait DEUX FOIS au titre et à l'icône
// de l'application — son non-lu de messagerie ET sa notification de cloche.
// Le total ne prend, côté cloche, que ce qui n'est pas un message.
function _notifsNonLuesHorsMessages() {
  return (state.notifications || []).filter(function (n) { return n && n.unread && n.kind !== "message" && !_notifReactionRetiree(n.kind); }).length;
}

function renderBell() {
  const dot = $("#bellDot");
  if (dot) {
    const n = unreadCount();
    dot.textContent = n > 0 ? (n > 9 ? "9+" : String(n)) : "";
  }
  // Badge titre de l'onglet navigateur (notifs + messages non-lus)
  try {
    let _total = 0;
    try { _total += _notifsNonLuesHorsMessages(); } catch(e) {}
    try { _total += (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch(e) {}
    document.title = _total > 0 ? `(${_total > 99 ? "99+" : _total}) PASSIO` : "PASSIO";
  } catch(e) {}
  updateAppBadge();
}

// 🔴 Pastille sur l'ICÔNE de l'app (écran d'accueil) — visible sans ouvrir l'app.
// Badging API (PWA installée : Android/desktop Chrome, iOS 16.4+ installée).
// Total = notifications non-lues + messages non-lus.
function updateAppBadge() {
  try {
    if (!("setAppBadge" in navigator)) return;
    let n = 0;
    try { n += _notifsNonLuesHorsMessages(); } catch (e) {}
    try { n += (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch (e) {}
    if (n > 0) navigator.setAppBadge(n).catch(() => {});
    else navigator.clearAppBadge().catch(() => {});
  } catch (e) {}
}

// Efface le badge dès que l'utilisateur ouvre/revient sur l'app.
// Les nouvelles notifs qui arrivent ensuite remettront le badge via updateAppBadge().
document.addEventListener("visibilitychange", function() {
  if (document.visibilityState !== "visible") return;
  if ("clearAppBadge" in navigator) {
    navigator.clearAppBadge().catch(() => {});
  }
  // Rattrapage après l'arrière-plan : les pollings (fil 60 s, live CDV 5 s,
  // outbox 15 s) sont suspendus quand l'onglet est caché → au retour, un refresh
  // immédiat du fil si l'écran feed est actif (le realtime couvre le reste).
  try {
    // Déconnexion ou rechargement en cours (`annoncerRechargement`, app-02) : la
    // page part, une requête lancée maintenant serait coupée en vol (2026-09-18).
    if (window._rechargementImminent === true) return;
    const feedEl = document.getElementById("screen-feed");
    if (feedEl && feedEl.classList.contains("active") && window._supaReal && typeof supaLoadPosts === "function") {
      feedFiletReveiller(true);
    }
    // Même rattrapage pour « Rencontrer » : une sortie publiée pendant que
    // l'app était en arrière-plan doit y apparaître au retour.
    const irlEl = document.getElementById("screen-irl");
    if (irlEl && irlEl.classList.contains("active") && typeof rafraichirEvenements === "function") {
      rafraichirEvenements();
    }
  } catch (e) {}
});

// Badge des messages non-lus sur l'icône Messages du topbar (déplacée depuis la
// barre du bas). Somme des `unread` de toutes les conversations.
function renderMsgBadge() {
  // Non-lus RÉELS seulement : la démonstration ne fait pas clignoter l'onglet (UXO-03).
  let n = 0;
  try { n = (typeof _convNonLus === "function") ? _convNonLus() : 0; } catch(e) {}
  const libelle = n > 0 ? (n > 9 ? "9+" : String(n)) : "";

  // Pastille historique du bandeau supérieur. Depuis le lot UI-7 §4 elle est
  // MASQUÉE (l'icône Messages a quitté la tête de l'application) : on continue de
  // l'écrire — plusieurs chemins l'allument et le kill switch d'UI-7 la rend —
  // mais elle ne peut plus être la seule surface.
  const dot = document.getElementById("msgDot");
  if (dot) dot.textContent = libelle;

  // ⚠️ LE DÉFAUT QUE CECI RÉPARE : après UI-7, plus AUCUNE surface n'indiquait
  // un message non lu. La tête n'a plus d'icône Messages, et la barre du bas
  // (historique comme V2) n'a jamais porté de compteur — `renderMsgBadge`
  // calculait donc un nombre juste pour l'écrire dans un élément masqué.
  // La pastille est posée sur l'entrée « Messages » des DEUX barres : la V2
  // (`[data-v2-key="messages"]`) et l'historique (`[data-screen="messages"]`),
  // pour que couper UI-1 ne reprenne pas l'indicateur au passage.
  document.querySelectorAll('#appNavV2 [data-v2-key="messages"], #appNav [data-screen="messages"]')
    .forEach(function (item) {
      let b = item.querySelector(".nav-msg-badge");
      if (!libelle) { if (b) b.remove(); return; }
      if (!b) {
        b = document.createElement("span");
        b.className = "nav-msg-badge";
        b.setAttribute("aria-hidden", "true");   // le compte est déjà dans aria-label
        item.appendChild(b);
      }
      b.textContent = libelle;
      item.setAttribute("aria-label", n > 1 ? ("Messages, " + n + " non lus") : "Messages, 1 non lu");
    });
  if (!libelle) {
    document.querySelectorAll('#appNavV2 [data-v2-key="messages"], #appNav [data-screen="messages"]')
      .forEach(function (item) { item.setAttribute("aria-label", "Messages"); });
  }

  updateAppBadge();
}

// HTML de la liste de notifications (extrait pour pouvoir re-rendre le panneau
// en place lors d'un rafraîchissement Supabase / temps réel).
// Le texte d'une notification : ÉCHAPPÉ par défaut, HTML seulement si la
// notification vient d'un producteur de confiance.
//
// ⚠️ XSS STOCKÉE mesurée le 2026-08-29 : `_notifListHtml` insérait `n.text`
// brut. Or une notification venue de Supabase porte `notifications.content`,
// texte libre insérable par TOUT compte authentifié — même famille que
// `comment_interactions` et `event_reactions`. Une charge
// `<img src=x onerror=…>` s'exécutait dans le panneau de la victime ; vérifié
// par un test qui arme un marqueur global.
//
// ⚠️ Pourquoi PAS un `escapeHtml` global : les notifications LOCALES portent du
// HTML VOULU — `pushNotification` compose « Tu rejoins <b>…</b> » en ayant déjà
// échappé la partie variable, et le contenu de démonstration fait de même.
// Les échapper toutes afficherait « &lt;b&gt; » à l'écran.
//
// Le blob synchronisé et le cache local peuvent porter html:true ou kind:local.
// Ces indicateurs ne donnent aucun droit d'exécuter du HTML. Seul le gras sans
// attribut, utilisé par les notifications locales, est rétabli après neutralisation.
// Les entités restent intactes pour éviter le double échappement des pseudos.
// La promotion réserve une place. Seule la validation de l'organisateur
// confirme la participation. La cloche et le toast lisent aussi les anciennes notifications.
function _texteNotifListeAttente(n) {
  const texte = String(n.text || "");
  if (n.kind !== "event_update") return texte;
  const validation = "L’organisateur doit valider ta participation pour confirmer ton inscription.";
  const id = String(n.id || "");
  if (id.startsWith("n_pa_")) {
    return texte.replace(/ » : tu es inscrit·e !$/, " ». " + validation);
  }
  // Anciens clients, avant les notifications de promotion écrites par le serveur.
  if (!/^n_x[a-z0-9]+$/.test(id)) return texte;
  if (texte.endsWith(" t'a inscrit·e depuis la liste d'attente !") ||
      texte.endsWith(" une place s'est libérée, tu es inscrit·e !")) {
    return "Une place s’est libérée. " + validation;
  }
  const promotion = texte.match(/ a libéré une place : tu es inscrit·e à (« [\s\S]* ») !$/);
  return promotion ? "Une place s’est libérée pour " + promotion[1] + ". " + validation : texte;
}

function _notifTexteHtml(n) {
  if (!n) return "";
  var texte = _neutraliserBalisesNotif(_texteNotifListeAttente(n));
  // ⚠️ LE GRAS NU EST RÉTABLI POUR TOUTES (2026-11-27, sujet 144). La base compose
  // elle-même « t'invite à <b>titre</b> » et « a noté <b>titre</b> n/5 »
  // (`notifications_texte_serveur`) : la cloche affichait les balises en clair.
  // Sûr : tout chevron est neutralisé juste au-dessus, seul `<b>` / `</b>` SANS
  // attribut redevient une balise — `<b onclick=…>` et `<img …>` restent du texte.
  return texte.replace(/&lt;(\/?b)&gt;/g, "<$1>");
}

// 2026-11-13 (Benjamin) : les passions de l'émetteur ne s'affichent plus sous
// le texte d'une notification (« trop chargé »). _notifIdentiteHtml est retirée.

// Un commentaire peut viser une activité même si son genre est « comment ». De même une
// mention dans sa discussion, et un commentaire épinglé (2026-12-28).
function _notifViseActivite(n) {
  if (!n || !n.refId || (n.kind !== "comment" && n.kind !== "mention" && n.kind !== "comment_pin")) return false;
  try {
    if (typeof findPostAnywhere === "function" && findPostAnywhere(n.refId)) return false;
    if (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(n.refId)) return true;
    return /ton (événement|activité)|dans la discussion de/.test(String(n.text || ""));
  } catch (e) { return false; }
}
// Les MESSAGES d'une même conversation tiennent sur UNE ligne (2026-12-21) :
// chaque message prévient désormais, et dix messages d'une discussion d'activité
// auraient fait dix lignes. Privé : « Léa t'a envoyé 3 messages » ; groupe ou
// activité : « 3 nouveaux messages dans <nom> ». Le genre de la conversation se
// lit dans la messagerie ; inconnue ici, dans le gabarit du serveur (« … a écrit
// dans un groupe »).
function _texteMessagesGroupes(x, noms) {
  // Des non lus : on ne compte QU'EUX (dix messages lus puis un neuf ne font pas
  // « 11 nouveaux messages »). Tous lus : le nombre gardé.
  var nonLus = x.membres.filter(function (m) { return m.unread; });
  var n = nonLus.length || x.membres.length, conv = null;
  if (n < 2) return _notifTexteAfficheHtml(nonLus[0] || x.tete);
  try { conv = (getConversations() || []).find(function (c) { return c && c.id === x.tete.refId; }) || null; } catch (e) {}
  var groupe = conv ? !!conv.isGroup : / dans /.test(String(x.tete.text || "").replace(/<[^>]*>/g, ""));
  if (!groupe) {
    // L'expéditeur pas encore en mémoire : le nom de la conversation, sinon le
    // texte du serveur (qui le nomme) suivi du nombre.
    var qui = (noms[0] && noms[0] !== "Quelqu'un") ? noms[0] : ((conv && conv.userName) || "");
    if (!qui) return _notifTexteAfficheHtml(x.tete) + " · " + n + " messages";
    return "<b>" + escapeHtml(qui) + "</b> t'a envoyé " + n + " messages";
  }
  return "<b>" + n + " nouveaux messages</b> dans "
    + (conv && conv.groupName ? "<b>" + escapeHtml(conv.groupName) + "</b>" : "un groupe");
}
function _regrouperNotifs(notifs) {
  var groupes = {}, sortie = [];
  (notifs || []).forEach(function (n) {
    if (!n || _notifReactionRetiree(n.kind)) return;
    if (n.kind !== "message" || !n.refId) { sortie.push(n); return; }
    var cle = n.kind + "|" + n.refId;
    if (!groupes[cle]) { groupes[cle] = { tete: n, membres: [n] }; sortie.push(groupes[cle]); }
    else groupes[cle].membres.push(n);
  });
  return sortie.map(function (x) {
    if (!x || !x.membres) return x;
    if (x.membres.length === 1) return x.tete;
    var vus = [], noms = [];
    x.membres.forEach(function (m) {
      var id = m.fromId || "";
      if (vus.indexOf(id) > -1) return;
      vus.push(id);
      var u = (typeof userById === "function" && id) ? userById(id) : null;
      noms.push((u && u.name) || "Quelqu'un");
    });
    return Object.assign({}, x.tete, {
      unread: x.membres.some(function (m) { return m.unread; }),
      _texteGroupe: _texteMessagesGroupes(x, noms),
      _ids: x.membres.map(function (m) { return m.id; }),
    });
  });
}

function _notifListHtml(notifs) {
  notifs = _regrouperNotifs(notifs || []);
  if (!notifs.length) return `
    <div class="empty">
      <div class="empty-icon">🔕</div>
      <div class="empty-title">Tout est calme</div>
      <div class="empty-text">Tu es à jour, profite.</div>
    </div>`;
  // Action 09 : plus d'`onclick` ; la ligne porte son identifiant en donnée
  // inerte et `_clicNotifLigne` (délégué sur la liste) l'ouvre. Le
  // clavier reste celui que DEV-02 posait sur l'ancien `onclick` : tabulable,
  // `role="button"`, ou `data-clavier` si la ligne contient des boutons.
  return notifs.map(n => { const demandes = _notifDemandeAbonnementHtml(n) + _notifDemandeParticipationHtml(n); return `
    <div class="notif-row ${n.unread ? "unread" : ""}" ${n.kind === "event_update" && n.refId ? 'data-sortie-modifiee="' + escapeHtml(n.refId) + '" data-compte="' + escapeHtml(MY_UID || "") + '"' : ""} data-notif-id="${escapeHtml(n.id == null ? "" : n.id)}" tabindex="0" data-tabulable="1" ${demandes.indexOf("<button") >= 0 ? 'data-clavier="1"' : 'role="button"'}>
      ${_notifVisuelHtml(n)}
      <div class="notif-body">
        <div class="notif-text">${n._texteGroupe ? n._texteGroupe : _notifTexteAfficheHtml(n)}</div>
        ${demandes}
        <div class="notif-meta">${escapeHtml(fmtNotifHeure(n.createdAt))}</div>
      </div>
      ${n.unread ? '<div class="notif-dot"></div>' : ""}
    </div>`; }).join("");
}

// On relie uniquement la liste créée par openNotifications. Le conteneur
// persiste quand son contenu est actualisé après résolution des noms.
// Un bouton de demande agit SEUL : la ligne n'est pas ouverte, et le clic ne
// remonte pas plus haut (l'ancien `event.stopPropagation()`). Les arguments
// viennent d'attributs de données inertes ; l'action est choisie ici.
var _NOTIF_DEMANDES = {
  accepter: function (d) { return accepterDemandeAbonnement(d.de, d.notif); },
  refuser: function (d) { return refuserDemandeAbonnement(d.de, d.notif); },
  valider: function (d) { return repondreDemandeParticipation(d.ev, d.de, d.notif, true); },
  decliner: function (d) { return repondreDemandeParticipation(d.ev, d.de, d.notif, false); },
};
function _clicNotifLigne(e) {
  const cible = e.target && e.target.closest ? e.target : null;
  if (!cible) return;
  const ligne = cible.closest(".notif-row[data-notif-id]");
  if (!ligne || ligne.parentElement !== e.currentTarget) return;
  const bouton = cible.closest(".notif-demande-actions > button[data-notif-demande]");
  if (bouton) {
    e.stopPropagation();
    const agir = Object.prototype.hasOwnProperty.call(_NOTIF_DEMANDES, bouton.dataset.notifDemande) ? _NOTIF_DEMANDES[bouton.dataset.notifDemande] : null;
    if (agir) agir(bouton.dataset);
    return;
  }
  clickNotif(ligne.dataset.notifId, ligne.dataset);
}

// PHOTO DE L'ÉMETTEUR (2026-12-16, demande de Benjamin) : une notification qui
// vient d'une PERSONNE (commentaire, abonnement, message, activité…)
// montre sa photo de profil, l'emoji du type passant en pastille dans le coin.
// Une notification sans personne (rappel, suggestion d'activités — `fromId`
// absent, « me », « system » ou mon propre compte) garde sa tuile emoji.
// Émetteur pas encore en mémoire : tuile emoji, puis `_notifResoudreNoms`
// résout le profil et repeint la liste.
function _notifEmetteurPersonne(n) {
  var id = n && n.fromId;
  if (!id || id === "me" || id === "system") return "";
  if (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID) return "";
  return id;
}
// Notifications qui parlent d'une ACTIVITÉ elle-même (rappel, participation
// confirmée, modification, annulation, retour) : la photo de l'activité passe
// AVANT celle de la personne. Le résumé hebdomadaire (local, sans personne)
// porte `eventId`, l'activité qu'il met en avant.
var _NOTIF_KINDS_ACTIVITE = { event_reminder: 1, event_accepted: 1, event_update: 1, event_cancelled: 1, event_feedback: 1, event_new: 1 };
function _notifPhotoActivite(evId) {
  try {
    if (!evId) return "";
    var ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(evId))
      || (typeof allEvents === "function" && (allEvents() || []).find(function (e) { return e && e.id === evId; })) || null;
    var photo = ev && typeof ev.coverUrl === "string" ? ev.coverUrl : "";
    if (!photo) return "";
    if (typeof urlMediaDirecte === "function") photo = urlMediaDirecte(photo);
    return passioThumb(photo, 192) || "";
  } catch (e) { return ""; }
}
// Un résumé hebdomadaire posé AVANT `eventId` (déc. 2026) : l'activité mise en
// avant se retrouve par son titre, le dernier <b>…</b> du texte (déjà échappé).
function _notifActiviteDuResume(n) {
  try {
    if (!n || typeof NOTIF_DIGEST_IRL_PREFIXE === "undefined" || String(n.id || "").indexOf(NOTIF_DIGEST_IRL_PREFIXE) !== 0) return "";
    var m = String(n.text || "").match(/<b>([^<]*)<\/b>\s*$/);
    if (!m || typeof allEvents !== "function") return "";
    var ev = (allEvents() || []).find(function (e) { return e && e.title && escapeHtml(e.title) === m[1]; });
    return ev ? ev.id : "";
  } catch (e) { return ""; }
}
function _notifVisuelHtml(n) {
  var ico = escapeHtml((n && n.emoji) || "✨");
  var pastille = '<span class="notif-avatar-badge" aria-hidden="true">' + ico + '</span>';
  var activite = n && (n.eventId || (_NOTIF_KINDS_ACTIVITE[n.kind] ? n.refId : "") || _notifActiviteDuResume(n));
  var photoAct = activite ? _cssUrl(_notifPhotoActivite(activite)) : null;
  if (photoAct) {
    return '<div class="notif-avatar notif-avatar-activite">'
      + '<div class="notif-activite-photo" style="background:url(\'' + _cssUrl(photoAct) + '\') center/cover, #ede9fe;"></div>'
      + pastille + '</div>';
  }
  var id = _notifEmetteurPersonne(n);
  var u = id && typeof userById === "function" ? userById(id) : null;
  if (!u) return '<div class="notif-icon">' + ico + '</div>';
  return '<div class="notif-avatar">'
    + '<div class="avatar" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>'
    + pastille + '</div>';
}

// LOT-21 (audit UX/UI du 2026-11-10, TRA-C13) : au-delà d'une heure, l'heure
// seule (« 19:25 », « 00:30 ») ne disait pas de quel jour. Jours CALENDAIRES.
function fmtNotifHeure(ts) {
  if (!ts) return "";
  var t = typeof ts === "string" ? supaTs(ts) : Number(ts);
  if (!isFinite(t)) return "";
  if (Date.now() - t < 3600e3) return fmtTime(t);
  var d = new Date(t);
  var hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  var j = -joursCalendairesAvant(t);
  if (j <= 0) return "Aujourd'hui, " + hm;
  if (j === 1) return "Hier, " + hm;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + ", " + hm;
}

// Une demande d'abonnement (compte privé) se tranche DEPUIS la notification :
// deux boutons, puis le verdict en toutes lettres. `stopPropagation` : la ligne
// entière ouvre le profil de l'émetteur, le bouton ne doit pas aussi le faire.
// Le verdict mémorisé ne vaut que pour la demande qu'il a tranchée : l'identifiant
// de notification est DÉTERMINISTE par couple (`follows_notifier`), donc une
// NOUVELLE demande du même compte RAFRAÎCHIT la même ligne (`created_at = now()`).
// Un verdict plus ancien que la notification est périmé — sinon « Demande refusée »
// s'afficherait pour toujours, sans bouton (relecture audit-passio, 2026-09-11).
function _verdictDemandeAbonnement(n) {
  var traitees = (state.user && state.user.demandesAbonnementTraitees) || {};
  var memo = traitees[n.id];
  if (!memo) return null;
  if (typeof memo === "string") return memo;
  if (n.createdAt && memo.at && n.createdAt > memo.at) return null;
  return memo.verdict || null;
}
function _notifDemandeAbonnementHtml(n) {
  if (!n || n.kind !== "follow_request" || !n.fromId) return "";
  var verdict = _verdictDemandeAbonnement(n);
  if (verdict) return '<div class="notif-demande-verdict" style="font-size:12px;color:var(--muted);margin-top:4px;">Demande ' + escapeHtml(verdict) + '</div>';
  return '<div class="notif-demande-actions" style="display:flex;gap:8px;margin-top:8px;">'
    + '<button class="btn small primary" data-notif-demande="accepter" data-de="' + escapeHtml(n.fromId) + '" data-notif="' + escapeHtml(n.id == null ? "" : n.id) + '">Accepter</button>'
    + '<button class="btn small ghost" data-notif-demande="refuser" data-de="' + escapeHtml(n.fromId) + '" data-notif="' + escapeHtml(n.id == null ? "" : n.id) + '">Refuser</button>'
    + '</div>';
}

// DEMANDE DE PARTICIPATION (`event_join`, 2026-11-23, retour de Benjamin).
// Le serveur (`rencontres_prive.inscription_tracee`) écrit un texte SANS nom :
// « demande à participer à ton activité » — l'organisation ne savait pas QUI.
// Le nom (et le titre de l'activité) se recomposent ici, à partir de `fromId`
// et `refId` : jamais du `content`, que tout compte authentifié peut écrire.
function _notifEvenement(n) {
  try {
    if (!n || !n.refId) return null;
    return (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(n.refId))
      || (typeof allEvents === "function" && allEvents().find(function (e) { return e && e.id === n.refId; })) || null;
  } catch (e) { return null; }
}
function _notifNomEmetteur(n) {
  var u = (n && n.fromId && typeof userById === "function") ? userById(n.fromId) : null;
  return (u && u.name) || "";
}
function _notifTexteAfficheHtml(n) {
  if (n && n.kind === "event_join" && n.fromId) {
    var nom = _notifNomEmetteur(n) || "Quelqu'un";
    var ev = _notifEvenement(n);
    return "<b>" + escapeHtml(nom) + "</b> demande à participer à "
      + (ev && ev.title ? "<b>" + escapeHtml(ev.title) + "</b>" : "ton activité");
  }
  return _notifTexteHtml(n);
}
window._notifTexteAfficheHtml = _notifTexteAfficheHtml;

// Les émetteurs inconnus ici (profil jamais croisé) : un seul aller-retour
// `profiles`, puis la liste ouverte est repeinte avec les noms.
function _notifResoudreNoms(ns) {
  try {
    if (!window._supaReal || typeof _resolveProfilesByIds !== "function") return Promise.resolve();
    // Tout émetteur PERSONNE encore inconnu (photo de la notification), pas
    // seulement celui d'une demande de participation (son nom).
    var ids = (ns || []).filter(function (n) { return _notifEmetteurPersonne(n) && !_notifNomEmetteur(n); })
      .map(function (n) { return n.fromId; });
    if (!ids.length) return Promise.resolve();
    return _resolveProfilesByIds(ids).then(function () {
      var list = document.querySelector(".notif-list");
      if (list) list.innerHTML = _notifListHtml(state.notifications);
    }).catch(function (e) { try { diagLog("notifs : noms — " + (e && e.message)); } catch (_) {} });
  } catch (e) { return Promise.resolve(); }
}

// Valider / Refuser DEPUIS la notification, comme une demande d'abonnement.
// Seule l'organisation de l'activité voit les boutons (le serveur refuse de
// toute façon : `valider_participant` exige `organise_activite`).
function _notifDemandeParticipationHtml(n) {
  if (!n || n.kind !== "event_join" || !n.fromId || !n.refId || !n.fromSupabase) return "";
  var verdict = _verdictDemandeAbonnement(n);
  if (verdict) return '<div class="notif-demande-verdict" style="font-size:12px;color:var(--muted);margin-top:4px;">Participation ' + escapeHtml(verdict) + '</div>';
  var ev = _notifEvenement(n);
  if (ev && typeof _canManageEvent === "function" && !_canManageEvent(ev)) return "";
  return '<div class="notif-demande-actions" style="display:flex;gap:8px;margin-top:8px;">'
    + '<button class="btn small primary" data-notif-demande="valider" data-ev="' + escapeHtml(n.refId) + '" data-de="' + escapeHtml(n.fromId) + '" data-notif="' + escapeHtml(n.id == null ? "" : n.id) + '">Valider</button>'
    + '<button class="btn small ghost" data-notif-demande="decliner" data-ev="' + escapeHtml(n.refId) + '" data-de="' + escapeHtml(n.fromId) + '" data-notif="' + escapeHtml(n.id == null ? "" : n.id) + '">Refuser</button>'
    + '</div>';
}
async function repondreDemandeParticipation(eventId, uid, notifId, accepter) {
  if (!window._supaReal || typeof supa === "undefined" || !supa) { toast("Connexion requise"); return false; }
  try {
    var r = await supa.rpc("valider_participant", { p_event_id: eventId, p_user_id: uid, p_accepter: !!accepter });
    if (r && r.error) {
      try { diagLog("notifs : valider_participant — " + (r.error.code || "") + " " + r.error.message); } catch (_) {}
      toast("Modification non confirmée — réessaie");
      return false;
    }
    // `false` : la demande n'existe plus (annulée entre-temps, activité close).
    if (!r || r.data !== true) {
      _demandeAbonnementTraitee(notifId, "déjà traitée");
      toast("Cette demande n'est plus en attente");
      return false;
    }
    _demandeAbonnementTraitee(notifId, accepter ? "validée" : "refusée");
    // Un refus aussi se dit (2026-12-28) : la base a écrit l'avis, il reste à le faire sonner.
    if (accepter) _pousserPushNotif(uid, "event_accepted", "", eventId); else { try { _signalerEvenement("avis", eventId); } catch (e) {} }
    toast(accepter ? "Participation validée" : "Demande refusée");
    return true;
  } catch (e) {
    try { diagLog("notifs : valider_participant — " + (e && e.message)); } catch (_) {}
    toast("Modification non confirmée — réessaie");
    return false;
  }
}
window.repondreDemandeParticipation = repondreDemandeParticipation;

// Fusionne des notifications Supabase dans l'état local (priorité Supabase,
// dédup par id, tri par date), met à jour le badge cloche et rafraîchit le
// panneau s'il est ouvert. Utilisé au boot, à l'ouverture du panneau et en
// temps réel. Remplace la fusion qui dormait dans le code mort de supaInit.
// Le texte d'une notification DISTANTE est écrit par un autre compte : la ligne
// `notifications.content` est insérable par n'importe quel compte authentifié
// (cf. NOTIF-FORGE-009). Or `_notifListHtml` rend ce texte en HTML — c'est un
// choix délibéré pour les notifications LOCALES, qui posent un `<b>` autour d'un
// contenu déjà échappé à la construction. Une notification distante n'a, elle,
// aucune raison légitime de porter du balisage : `supaInsertNotif` compose
// `escapeHtml(nom) + " " + libellé`.
//
// ⚠️ On NEUTRALISE les chevrons plutôt que d'appliquer `escapeHtml` : le nom de
// l'émetteur est DÉJÀ échappé côté émetteur, donc un second échappement
// afficherait « Ben&#39;j » à l'écran au lieu de « Ben'j ». Ici les entités
// existantes ne sont pas touchées, et `<img onerror=…>` devient du texte inerte.
function _neutraliserBalisesNotif(t) {
  return String(t == null ? "" : t).replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// LOT-7 (audit UX/UI du 2026-11-10, MSG-C02) — LA SOURDINE D'UNE CONVERSATION.
// « Couper les notifications » posait `_muted` et rien ne le lisait : son, cloche,
// badge et titre continuaient. Une conversation en sourdine : ni son, ni entrée
// de cloche, ni unité aux badges ; sa ligne garde son point non lu.
function convEnSourdine(convId) {
  if (!convId) return false;
  try {
    var c = (getConversations() || []).find(function (x) { return x && x.id === convId; });
    return !!(c && (c._muted || c.muted));
  } catch (e) { return false; }
}

function mergeSupaNotifs(ns) {
  if (!ns || !ns.length) return;
  ns = ns.filter(n => n && !_notifReactionRetiree(n.kind));
  if (!ns.length) return;
  // Point de passage UNIQUE des notifications distantes : la lecture REST
  // (supaLoadNotifications) et le temps réel arrivent tous deux ici. Sanitiser
  // au point d'entrée plutôt qu'au rendu couvre aussi les chemins futurs.
  ns.forEach(function (n) {
    if (n && n.fromSupabase) n.text = _neutraliserBalisesNotif(n.text);
  });
  // « a accepté ta demande d'abonnement » : la demande devient un abonnement,
  // sans attendre le prochain démarrage (où supaLoadFollowing le ferait aussi).
  try {
    var attente = (state.user && state.user.followingPending) || [];
    if (attente.length) {
      var promus = 0;
      ns.forEach(function (n) {
        if (!n || n.kind !== "follow" || !n.fromId || !/accept/i.test(String(n.text || ""))) return;
        if (attente.indexOf(n.fromId) < 0) return;
        state.user.followingPending = attente.filter(function (id) { return id !== n.fromId; });
        state.user.following = state.user.following || [];
        if (state.user.following.indexOf(n.fromId) < 0) state.user.following.push(n.fromId);
        attente = state.user.followingPending;
        promus++;
      });
      // Les boutons À L'ÉCRAN suivent (2026-11-27) : « Demande envoyée » restait
      // affiché sur une bobine ou une suggestion jusqu'au prochain rendu.
      if (promus && typeof repeindreBoutonsSuiviVisibles === "function") { try { repeindreBoutonsSuiviVisibles(); } catch (e) {} }
    }
    // Une demande d'abonnement RAFRAÎCHIE (même id, date plus récente que le
    // verdict mémorisé) est une nouvelle demande : le verdict d'avant est périmé.
    var traitees = (state.user && state.user.demandesAbonnementTraitees) || null;
    if (traitees) {
      ns.forEach(function (n) {
        if (!n || n.kind !== "follow_request" || !traitees[n.id]) return;
        var memo = traitees[n.id];
        if (memo && typeof memo === "object" && memo.at && n.createdAt && n.createdAt > memo.at) delete traitees[n.id];
      });
    }
  } catch (e) { try { diagLog("notifs : fusion des demandes acceptées — " + (e && e.message)); } catch (_) {} }
  // Ignorer les notifs émises par un utilisateur bloqué (modération)
  if (typeof isBlocked === "function") ns = ns.filter(n => !isBlocked(n.fromId));
  // LOT-7 (MSG-C02) : un message d'une conversation EN SOURDINE n'entre pas dans
  // la cloche — l'expéditeur l'écrit en base sans connaître ce réglage local.
  ns = ns.filter(n => !(n && n.kind === "message" && convEnSourdine(n.refId)));
  if (!ns.length) return;
  // Un message de la conversation OUVERTE à l'écran est lu en direct (2026-12-21) :
  // sa notification, que l'expéditeur écrit en base APRÈS le message, n'allume pas
  // la cloche et passe « lue » en base. Décidé ICI, sur l'écran de CET appareil —
  // jamais sur la charge d'un message diffusé, qu'un membre peut forger.
  try {
    const _ouverte = window._openedConvId || "";
    const _lusEnDirect = [];
    if (_ouverte) ns.forEach(n => {
      if (!n || n.kind !== "message" || !n.unread || n.refId !== _ouverte) return;
      n.unread = false;
      _rememberSeenNotif(n.id, n.createdAt);
      if (n.fromSupabase) _lusEnDirect.push(n.id);
    });
    if (_lusEnDirect.length && typeof supaMarkNotifsSeen === "function") supaMarkNotifsSeen(_lusEnDirect);
  } catch (e) { try { diagLog("notifs : message lu en direct — " + (e && e.message)); } catch (_) {} }
  // Mémoire locale des notifs déjà vues : même si le `seen` Supabase n'a pas
  // été persisté (ou pas encore propagé), une notif vue ici ne doit JAMAIS
  // revenir en non-lue → on force `unread=false`. (Bug « les mêmes notifs
  // réapparaissent à chaque ouverture ».)
  // ⚠️ SAUF UNE LIGNE RAFRAÎCHIE (2026-11-27, sujet 142) : la base réécrit le MÊME
  // identifiant pour une seconde annulation (`n_pi_…`, après réactivation) ou une
  // seconde promotion (`n_pa_…`), avec `seen = false` et une date neuve. La mémoire
  // la forçait « lue » : ni pastille, ni surlignage — on venait à une activité
  // réannulée. La date VUE est mémorisée avec l'identifiant (`seenNotifAt`) : une
  // ligne non lue PLUS RÉCENTE que ce qu'on a vu est une nouvelle. Un identifiant
  // de l'ancienne mémoire (sans date) reste lu, comme avant.
  const _seenSet = new Set((state.user && state.user.seenNotifIds) || []);
  const _seenAt = (state.user && state.user.seenNotifAt) || {};
  ns.forEach(n => {
    if (!n || !_seenSet.has(n.id)) return;
    const vuA = _seenAt[n.id];
    if (n.unread && typeof vuA === "number" && typeof n.createdAt === "number" && n.createdAt > vuA) { _oublierNotifVue(n.id); return; }
    n.unread = false;
  });
  const localOnly = (state.notifications || []).filter(n => !n.fromSupabase);
  const byId = new Map();
  [...ns, ...localOnly].forEach(n => { if (n && n.id && !byId.has(n.id)) byId.set(n.id, n); });
  state.notifications = _bornerNotifs([...byId.values()]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
  try { saveState(); } catch(e) {}
  try { renderBell(); } catch(e) {}
  const list = document.querySelector(".notif-list");
  if (list) list.innerHTML = _notifListHtml(state.notifications);
  _notifResoudreNoms(state.notifications);
}

// La cloche garde 50 LIGNES. Les messages d'une même conversation n'en font
// qu'une (`_regrouperNotifs`) et ne comptent donc qu'une fois : sans cela, une
// discussion d'activité bavarde chassait abonnements et rappels de la
// liste (2026-12-21, chaque message prévient). Au plus NOTIF_MESSAGES_PAR_CONV
// messages gardés par conversation ; `triees` : du plus récent au plus ancien.
var NOTIF_LIGNES_MAX = 50;
var NOTIF_MESSAGES_PAR_CONV = 20;
function _bornerNotifs(triees) {
  var parConv = {}, lignes = 0;
  return (triees || []).filter(function (n) {
    if (!n || _notifReactionRetiree(n.kind)) return false;
    if (n.kind === "message" && n.refId) {
      var deja = parConv[n.refId];
      if (deja === -1) return false;                       // sa ligne n'a pas tenu dans les 50
      if (deja) { parConv[n.refId] = deja + 1; return deja < NOTIF_MESSAGES_PAR_CONV; }
      if (lignes >= NOTIF_LIGNES_MAX) { parConv[n.refId] = -1; return false; }
      parConv[n.refId] = 1; lignes++;
      return true;
    }
    return ++lignes <= NOTIF_LIGNES_MAX;
  });
}

// Ouvrir une conversation, c'est avoir lu ses messages : leurs notifications
// passent « lues », ici et en base, en UN appel (2026-12-21). Rend leur nombre.
function marquerNotifsMessageLues(convId) {
  if (!convId || !state || !Array.isArray(state.notifications)) return 0;
  var supaIds = [], n = 0;
  state.notifications.forEach(function (x) {
    if (!x || x.kind !== "message" || x.refId !== convId || !x.unread) return;
    x.unread = false; n++;
    _rememberSeenNotif(x.id, x.createdAt);
    if (x.fromSupabase) supaIds.push(x.id);
  });
  if (!n) return 0;
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  try { saveState(); } catch (e) {}
  try { renderBell(); } catch (e) {}
  return n;
}
window.marquerNotifsMessageLues = marquerNotifsMessageLues;

// LOT-21 (TRA-C28) : après un refus, aucun endroit ne disait si le téléphone
// autorise les notifications. Une ligne d'état, lue sur `Notification.permission`
// (aucune demande système n'est faite ici).
function _etatPermissionNotifHtml() {
  try {
    if (typeof Notification === "undefined" || !Notification.permission) return "";
    var p = Notification.permission;
    if (p === "granted") return '<div class="notif-permission" data-permission="granted">Notifications du téléphone : autorisées.</div>';
    if (p === "denied") return '<div class="notif-permission" data-permission="denied">Notifications du téléphone : bloquées. Pour les réactiver, ouvre les réglages de ton navigateur (ou de ton téléphone) pour PASSIO, puis « Notifications ».</div>';
    return '<div class="notif-permission" data-permission="default">Notifications du téléphone : pas encore activées.'
      + (window.PassioAlertes ? ' <button type="button" class="btn primary small" data-notif-activer="1" style="min-height:44px;">Activer</button>' : '') + '</div>';
  } catch (e) { return ""; }
}

// 2026-12-28 : la ligne d'état porte son geste (« Activer », js/app-08o-alertes-auto.js) au lieu
// d'annoncer un « bon moment ». Repeinte au verdict, et reliée de nouveau s'il en reste un.
function _lierActivationNotif() {
  _lierCommandeModale('#modalContent > .notif-permission > [data-notif-activer="1"]', function () {
    Promise.resolve(PassioAlertes.activer()).then(function () {
      const ligne = document.querySelector("#modalContent > .notif-permission");
      if (!ligne) return;
      ligne.outerHTML = _etatPermissionNotifHtml();
      _lierActivationNotif();
    });
  });
}

function openNotifications() {
  const notifs = state.notifications || [];
  const html = `
    <div class="modal-handle"></div>
    <div class="modal-title">Notifications</div>
    <div class="modal-subtitle">Ce qui s'est passé pendant que tu vivais ta vraie vie.</div>
    <div class="notif-list">
      ${_notifListHtml(notifs)}
    </div>
    ${_etatPermissionNotifHtml()}
    <div class="notif-pied" style="display:flex;gap:8px;margin-top:14px;">
      <button class="btn primary block" data-notif-fermer="1">Fermer</button>
    </div>
  `;
  // LOT-21 (TRA-C13) : « Tout marquer lu » n'avait plus rien à faire — ouvrir le
  // panneau marque déjà tout lu (`_resetNotifBadge`). Un seul bouton : « Fermer ».
  openModal(html);
  const liste = document.querySelector("#modalContent > .notif-list");
  if (liste) liste.addEventListener("click", _clicNotifLigne);
  // Action 09 : écouteur fixe (`_lierCommandeModale`, app-02e), sans `onclick`.
  _lierCommandeModale('#modalContent > .notif-pied > [data-notif-fermer="1"]', function () { closeModal(); });
  _lierActivationNotif();
  // Rafraîchir depuis Supabase à l'ouverture : garantit l'affichage des notifs
  // reçues même si le realtime ne les a pas livrées. La liste se met à jour en
  // place via mergeSupaNotifs (pas de réouverture de modal). Puis on remet le
  // badge à zéro (les lignes affichées gardent leur surlignage pour CETTE vue).
  if (typeof supa !== "undefined" && supa && typeof MY_UID !== "undefined" && MY_UID
      && typeof supaLoadNotifications === "function") {
    supaLoadNotifications()
      .then(ns => { if (ns && ns.length) mergeSupaNotifs(ns); _resetNotifBadge(); })
      .catch(() => { _resetNotifBadge(); });
  } else {
    _resetNotifBadge();
  }
}

// Remet le compteur (badge cloche) à zéro : marque toutes les notifs comme lues
// et synchronise le « seen » côté Supabase, sans re-rendre la liste affichée
// (le surlignage des nouvelles reste visible le temps de cette ouverture).
function _resetNotifBadge() {
  let changed = false;
  const supaIds = [];
  (state.notifications || []).forEach(n => {
    if (n.unread && !_notifReactionRetiree(n.kind)) {
      n.unread = false; changed = true;
      _rememberSeenNotif(n.id, n.createdAt);
      if (n.fromSupabase) supaIds.push(n.id);
    }
  });
  // Sync « seen » côté Supabase en UN seul appel (cross-appareil).
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  if (changed) { try { saveState(); } catch (e) {} try { renderBell(); } catch (e) {} }
}

// Mémorise localement qu'une notif a été vue (anti-réapparition). Borné à 300
// ids pour ne pas gonfler indéfiniment le localStorage.
// `vueA` : la date de la notification VUE (sujet 142) — une réécriture plus récente
// du même identifiant redevient une nouvelle.
function _rememberSeenNotif(id, vueA) {
  if (!id || !state.user) return;
  if (!Array.isArray(state.user.seenNotifIds)) state.user.seenNotifIds = [];
  if (state.user.seenNotifIds.indexOf(id) === -1) {
    state.user.seenNotifIds.push(id);
    if (state.user.seenNotifIds.length > 300) state.user.seenNotifIds = state.user.seenNotifIds.slice(-300);
  }
  if (typeof vueA === "number") {
    if (!state.user.seenNotifAt || typeof state.user.seenNotifAt !== "object") state.user.seenNotifAt = {};
    if (!(state.user.seenNotifAt[id] >= vueA)) state.user.seenNotifAt[id] = vueA;
    // Bornée comme la liste : rien ne survit à son identifiant.
    var garder = new Set(state.user.seenNotifIds);
    Object.keys(state.user.seenNotifAt).forEach(function (k) { if (!garder.has(k)) delete state.user.seenNotifAt[k]; });
  }
}
// Une ligne rafraîchie par la base n'est plus « vue » : elle sort des deux mémoires.
function _oublierNotifVue(id) {
  if (!id || !state.user) return;
  if (Array.isArray(state.user.seenNotifIds)) state.user.seenNotifIds = state.user.seenNotifIds.filter(function (x) { return x !== id; });
  if (state.user.seenNotifAt && typeof state.user.seenNotifAt === "object") delete state.user.seenNotifAt[id];
}

function markNotifRead(id) {
  const n = state.notifications.find(x => x.id === id);
  if (n) {
    n.unread = false;
    _rememberSeenNotif(id, n.createdAt);
    saveState();
    renderBell();
    // Re-render en place (pas de réouverture → évite un re-fetch Supabase).
    const list = document.querySelector(".notif-list");
    if (list) list.innerHTML = _notifListHtml(state.notifications);
    // Sync Supabase si c'est une notif Supabase
    if (n.fromSupabase && typeof supaMarkNotifSeen === "function") {
      supaMarkNotifSeen(id);
    }
  }
}

// Clic sur une notif (panneau OU toast) : marque lu + emmène vers le contenu.
function clickNotif(id, ligne) {
  // Au démarrage, la synchronisation du compte peut renouveler la liste entre
  // son affichage et l'appui. La ligne garde la référence à relire en base.
  if (ligne && ligne.sortieModifiee && ligne.compte !== (MY_UID || "")) return;
  const n = (state.notifications || []).find(x => x.id === id)
    || (ligne && ligne.sortieModifiee && { kind: "event_update", refId: ligne.sortieModifiee });
  // La ligne d'une conversation porte TOUS ses messages (`_regrouperNotifs`).
  if (n && n.kind === "message" && n.refId) marquerNotifsMessageLues(n.refId);
  markNotifRead(id);
  openNotifTarget(n);
}

// Navigue vers l'action d'une notification selon son type.
//  comment/mention → le post concerné (ref_id)
//  follow                        → le profil de l'émetteur
//  event_join                    → la fiche événement
//  message                       → la conversation
function openNotifTarget(n) {
  if (!n || _notifReactionRetiree(n.kind)) return;
  // Un remboursement attend un geste de l'organisateur : ses paiements, même si l'activité n'existe plus.
  if (/^n_pi_pay[ao]_/.test(String(n.id || "")) && window.PassioPaiements) { PassioPaiements.ouvrirRecettes(n.refId); return; }
  // Un commentaire sur une ACTIVITÉ ouvre sa fiche (sujet 133).
  if (_notifViseActivite(n)) {
    if (!_ouvrirLienActivite(n.refId, null, { relire: !!window._supaReal, fermerModale: true })) {
      // Identifiant hors du format des liens (activité locale) : la fiche directement.
      try { closeModal(); } catch (e) {}
      if (typeof openEventDetails === "function") openEventDetails(n.refId);
    }
    return;
  }
  // Une MENTION vise un groupe ou une publication — parfois celle d'un compte
  // dont le fil n'a pas chargé la page : elle est cherchée en base avant d'être
  // ouverte (js/mentions-publications.js, 2026-12-12). En mémoire, supprimée ou
  // hors serveur : le chemin ci-dessous, inchangé.
  if (n.kind === "mention") {
    try { if (window.PassioMentions && PassioMentions.ouvrirNotification(n)) return; } catch (e) {}
  }
  // Publications et stories qu'on m'annonce (2026-12-28) : le fil n'en charge qu'une page, la
  // story peut avoir expiré. On cherche la cible en base AVANT de fermer la cloche.
  if (_NOTIF_VERS_PUBLICATION[n.kind] && n.refId && _ouvrirPublicationNotifiee(n)) return;
  if ((n.kind === "new_story" || n.kind === "story_comment") && n.refId) { _ouvrirStoryNotifiee(n); return; }
  if ((n.kind === "event_new" || n.kind === "event_share" || n.kind === "event_leave") && n.refId) {
    _ouvrirLienActivite(n.refId, null, { relire: !!window._supaReal, fermerModale: true });
    return;
  }
  // LOT-21 (audit UX/UI du 2026-11-10, TRA-C12) : toucher une notification
  // dont la cible a disparu fermait le panneau et laissait sur le fil, sans un
  // mot (`openPost` et consorts sortent en silence). On vérifie AVANT de fermer ;
  // une cible absente le dit, et le panneau reste ouvert.
  const manque = _cibleNotifAbsente(n);
  if (manque) { toast(manque); return; }
  // « Annulée » et « participation confirmée » disent, comme « modifiée », que
  // l'activité N'EST PLUS celle qu'on a en mémoire (2026-11-27) : la fiche
  // s'ouvrait sur l'ancienne copie — ni mention « annulée », ni adresse pourtant
  // accordée. Sous le serveur, les trois se relisent avant de s'ouvrir ; hors
  // serveur, « modifiée » garde son chemin et les deux autres le leur (plus bas).
  if (n.kind === "event_update" || ((n.kind === "event_cancelled" || n.kind === "event_accepted")
      && window._supaReal && n.refId && LIEN_COURT_ID_RE.test(n.refId))) {
    // La fiche remplace la cloche dans l'historique une fois sa lecture finie.
    // Fermer plus tôt déclencherait un retour qui annule cette lecture.
    _ouvrirLienActivite(n.refId, null, { relire: !!window._supaReal, fermerModale: true });
    return;
  }
  try { closeModal(); } catch (e) {}
  const ref = n.refId, from = n.fromId;
  switch (n.kind) {
    case "comment":
    case "mention":
    case "comment_pin": case "repost": case "repost_story": case "new_post": case "new_reel": case "poll_vote":
      if (ref && typeof openPost === "function") openPost(ref);
      break;
    case "follow":
    case "follow_request":
      if ((from || ref) && typeof openUserProfile === "function") openUserProfile(from || ref);
      break;
    // Une demande de participation ouvre la fiche ET, pour l'organisation, la
    // liste de validation par-dessus (avant : la fiche seule, sans rien à faire).
    case "event_join":
      if (ref && typeof openEventDetails === "function") openEventDetails(ref);
      try {
        const evj = _notifEvenement(n);
        if (ref && evj && typeof _canManageEvent === "function" && _canManageEvent(evj)
            && typeof openEventParticipantValidation === "function") openEventParticipantValidation(ref, from);
      } catch (e) { try { diagLog("notifs : validation — " + (e && e.message)); } catch (_) {} }
      break;
    case "event_accepted":
      _ouvrirLienActivite(ref);
      break;
    case "event_comment":
    case "event_cancelled":
    case "event_reminder":
    // Invitation directe reçue d'un abonnement (mécanique Partiful) : on ouvre la
    // fiche, où le sélecteur de RSVP attend déjà.
    case "event_invite":
    // Note reçue sur MON événement → la fiche, qui porte la moyenne.
    case "event_feedback":
      if (ref && typeof openEventDetails === "function") openEventDetails(ref);
      break;
    case "message": case "message_reaction": case "group_add":
      if (ref && typeof openConversation === "function") openConversation(ref);
      break;
    case "live_video":
      if (ref && typeof joinVideoLive === "function") joinVideoLive(ref);
      break;
    // ⚠️ « Nouvelle étape d'un carnet en direct » n'ouvre plus rien : le viewer
    // a été retiré (§6). Les notifications déjà reçues restent affichées — les
    // effacer serait détruire l'historique de quelqu'un — mais les toucher
    // ramène simplement au fil, via la redirection de `goTo("cdv")`.
    case "cdv_live_step":
      if (typeof goTo === "function") goTo("feed");
      break;
    default:
      // Notif locale / type inconnu : pas de cible précise, on n'ouvre rien.
      break;
  }
}

// ── Les cibles des notifications du 2026-12-28 ──────────────────────────────
// « comment » en fait partie : « a répondu à ton commentaire » vise presque toujours la
// publication d'un AUTRE, que le fil n'a pas forcément chargée — elle sonne désormais au
// téléphone, et disait « Publication introuvable ici » au toucher.
var _NOTIF_VERS_PUBLICATION = { comment: 1, comment_pin: 1, repost: 1, repost_story: 1, new_post: 1, new_reel: 1, poll_vote: 1 };
// Rend vrai si elle a pris la main. En mémoire ou supprimée : le chemin historique
// (`_cibleNotifAbsente` puis `openPost`). Sinon la publication est lue en base, sous mes droits.
// Un vote peut viser une bobine OU une story ; une réponse, une publication OU la discussion
// d'une activité (même référence) : on regarde l'autre avant de dire « introuvable ».
function _ouvrirPublicationNotifiee(n) {
  try {
    if (postSupprime(n.refId) || findPostAnywhere(n.refId)) return false;
    if (n.kind === "poll_vote" && (state.seed.stories || []).some(function (s) { return s && s.id === n.refId; })) { _ouvrirStoryNotifiee(n); return true; }
    if (!window._supaReal || typeof _lienPartageChercherPost !== "function") return false;
    Promise.resolve(_lienPartageChercherPost(n.refId)).then(async function () {
      if (findPostAnywhere(n.refId)) { try { closeModal(); } catch (e) {} openPost(n.refId); return; }
      if (n.kind === "poll_vote") { _ouvrirStoryNotifiee(n); return; }
      if (n.kind === "comment" || n.kind === "comment_pin") {
        const r = await supa.from("events").select("id").eq("id", n.refId).maybeSingle();
        if (r && r.data && _ouvrirLienActivite(n.refId, null, { relire: true, fermerModale: true })) return;
      }
      toast("Publication introuvable — elle a peut-être été supprimée, ou n'est pas visible pour toi");
    }).catch(function (e) { try { diagLog("notifs : publication — " + (e && e.message)); } catch (_) {} });
    return true;
  } catch (e) { return false; }
}
// Une story : la sienne (commentée, votée) ou celle de la personne qui l'annonce. Elle ne vit
// que 24 h : relue une fois si elle n'est pas en mémoire, sinon on le dit — jamais la story d'un autre.
async function _ouvrirStoryNotifiee(n) {
  var enMemoire = function () { return (state.seed.stories || []).find(function (s) { return s && s.id === n.refId; }); };
  try {
    if (!enMemoire() && window._supaReal && typeof rafraichirBandeauStories === "function") await rafraichirBandeauStories();
  } catch (e) { try { diagLog("notifs : story — " + (e && e.message)); } catch (_) {} }
  var s = enMemoire();
  if (!s) { toast("Cette story n'est plus disponible : une story disparaît au bout de 24 h"); return; }
  try { closeModal(); } catch (e) {}
  openStoryGroup(s.authorId);
}

// Rend le message à dire quand la cible d'une notification n'existe plus ici,
// sinon "". Seules les cibles qui se cherchent EN MÉMOIRE sont jugées (une
// cible inconnue de ce type n'est pas déclarée absente).
function _cibleNotifAbsente(n) {
  try {
    const ref = n && n.refId;
    switch (n && n.kind) {
      case "comment": case "mention":
      case "comment_pin": case "repost": case "repost_story": case "new_post": case "new_reel": case "poll_vote":
        if (!ref) return "";
        // Une pierre tombale le PROUVE ; une publication simplement absente de
        // la mémoire peut exister en base (la mention sur la publication d'un
        // autre) : on le dit sans l'affirmer.
        if (typeof postSupprime === "function" && postSupprime(ref)) return "Cette publication n'existe plus";
        return (typeof findPostAnywhere === "function" && !findPostAnywhere(ref)) ? "Publication introuvable ici — elle a peut-être été supprimée" : "";
      case "event_update":
        if (window._supaReal && LIEN_COURT_ID_RE.test(ref || "")) return "";
        // Hors connexion serveur, seule une sortie locale peut être ouverte.
      case "event_cancelled": case "event_accepted":
        // Relues avant d'être ouvertes, comme « modifiée » (`openNotifTarget`) :
        // la mémoire seule ne dit pas qu'elles n'existent plus.
        if ((n.kind === "event_cancelled" || n.kind === "event_accepted") && window._supaReal && LIEN_COURT_ID_RE.test(ref || "")) return "";
      case "event_join": case "event_comment":
      case "event_reminder": case "event_invite": case "event_feedback": {
        if (!ref) return "";
        const ev = (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(ref))
          || (typeof allEvents === "function" && allEvents().find(function (e) { return e && e.id === ref; }));
        return ev ? "" : "Cette activité n'existe plus";
      }
      // `message` n'est pas jugé : une conversation NEUVE arrive souvent avant
      // la relecture de la liste, et `openConversation` sait l'aller chercher.
      case "moderation":
        return "Décision de modération : la publication concernée a été retirée. Pour la contester, écris à l'équipe depuis « Aide et retour ».";
      default:
        return "";
    }
  } catch (e) { return ""; }
}

function markAllNotifsRead() {
  const supaIds = [];
  state.notifications.forEach(n => {
    if (!n || _notifReactionRetiree(n.kind)) return;
    n.unread = false;
    _rememberSeenNotif(n.id, n.createdAt);
    if (n.fromSupabase) supaIds.push(n.id);
  });
  // ⚠️ Bug historique : « Tout marquer lu » ne synchronisait PAS le `seen` côté
  // Supabase → au rechargement les notifs revenaient en non-lues. On persiste
  // désormais en base (et localement via seenNotifIds).
  if (supaIds.length && typeof supaMarkNotifsSeen === "function") { try { supaMarkNotifsSeen(supaIds); } catch (e) {} }
  saveState();
  renderBell();
  closeModal();
  toast("Notifications marquées comme lues", "info");
}

// ⚠️ `opts.id` REND LA NOTIFICATION LOCALE DÉDUPLICABLE (2026-09-09). Une
// notification de message existe désormais des DEUX côtés : locale ici (appli
// ouverte, réception temps réel) et en base côté expéditeur (`_notifierMessage`,
// pour l'appli FERMÉE). Les deux portent le MÊME identifiant déterministe, donc
// celle qui arrive en second est ignorée — sans lui la cloche affichait deux
// fois le même message. `opts.kind`/`opts.refId` donnent sa CIBLE à la
// notification locale (`openNotifTarget` sait ouvrir une conversation) ; sans
// eux le kind reste `local`, sans cible, comme avant.
function pushNotification(text, emoji = "✨", fromId = "me", opts) {
  if (opts && _notifReactionRetiree(opts.kind)) return;
  state.notifications = state.notifications || [];
  var _id = (opts && opts.id) ? String(opts.id) : uid();
  if (state.notifications.some(function (n) { return n && n.id === _id; })) return;
  state.notifications.unshift({
    id: _id, kind: (opts && opts.kind) || "local", refId: (opts && opts.refId) || null,
    fromId, text, createdAt: Date.now(), unread: true, emoji,
    // Ce texte est composé ICI, ses parties variables déjà échappées par
    // l'appelant ; seul le gras sans attribut survit au rendu `_notifTexteHtml`.
    html: true,
  });
  saveState();
  renderBell();
}

// ======== QUESTS ========
// ADR-009 : les quêtes/défis ont été retirés du cœur produit avec le Wallet, les
// points et les Passia. Aucune récompense n'est plus attribuée. Les clés `quests`
// d'un ancien état local restent tolérées par loadState mais ne sont plus lues.

// ======== ACTIVATION CLAVIER GÉNÉRIQUE des [role="button"] non natifs ========
// Topbar, barre IRL, éléments générés… : tout div role="button" tabindex="0"
// s'active à Entrée/Espace via ce délégué unique (les .nav-item ont déjà leur
// listener dédié — ci-dessous pour `#appNav`, dans ui-v2-shell.js pour
// `#appNavV2` → exclus pour ne pas activer deux fois).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
  const cible = e.target;
  // ⚠️ ASTRA-13 (2026-09-15) : UNE TOUCHE DANS UN CHAMP N'ACTIVE JAMAIS UN
  // ANCÊTRE. Le fond de modale (`#modalBackdrop`, `onclick`) était rendu
  // `role="button"` au démarrage — vide, donc « feuille » — puis rempli : Espace
  // dans son textarea remontait ici, `closest()` trouvait le fond, `click()`
  // FERMAIT la modale et la frappe était avalée. Un champ éditable garde ses
  // touches, et une activation ne vaut que pour l'élément FOCALISÉ lui-même.
  if (!cible || !cible.closest) return;
  const tagCible = cible.tagName;
  if (tagCible === "INPUT" || tagCible === "TEXTAREA" || tagCible === "SELECT" || cible.isContentEditable) return;
  const el = cible.closest('[role="button"],[data-clavier]');
  if (!el || el === document.body) return;
  // Un élément tabulable (DEV-02) ne s'active que s'il EST l'élément focalisé :
  // Entrée sur un bouton qu'il contient reste l'affaire de ce bouton.
  if (el !== cible) return;
  const tag = el.tagName;
  if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "TEXTAREA") return; // natifs : déjà gérés
  if (el.classList.contains("nav-item")) return; // listener dédié (plus bas, ou ui-v2-shell.js)
  e.preventDefault(); // Espace ne doit pas défiler la page
  el.click();
});

// ======== DEV-02 : TOUT CE QUI SE CLIQUE SE TABULE (2026-09-15) ========
// ⚠️ ~95 gabarits `<div onclick>` (cartes du fil, rencontres, conversations,
// stories, réglages) n'avaient ni `tabindex` ni `role` : inaccessibles au
// clavier et invisibles pour un lecteur d'écran, alors que le délégué
// ci-dessus sait déjà les activer dès qu'ils portent `role="button"`. Plutôt
// que 95 retouches de gabarit (dont chaque nouveau gabarit oublierait la
// sienne), UNE règle mécanique : tout élément non natif qui porte un
// `onclick` reçoit `role="button"` et `tabindex="0"` — au démarrage, puis à
// chaque nœud ajouté (les écrans sont peints par `innerHTML`).
// Ce qui est EXCLU, et pourquoi : les natifs (bouton, lien, champ — déjà
// tabulables) ; les `.nav-item` (écouteur dédié) ; un `onclick` qui ne fait
// QUE `event.stopPropagation()` (une enveloppe, pas une commande) ; un
// élément qui porte déjà un rôle ou un tabindex (choix explicite du gabarit).
// ⚠️ Pas de `requestAnimationFrame` (une page qui ne compose pas de frames ne
// le déclenche pas) : les mutations sont regroupées par microtâche.
(function () {
  var NON_NATIFS = { DIV: 1, SPAN: 1, LI: 1, IMG: 1, SECTION: 1, ARTICLE: 1, TD: 1, TR: 1, P: 1, LABEL: 0 };
  function rendreTabulable(el) {
    if (!el || !NON_NATIFS[el.tagName]) return;
    if (el.hasAttribute("role") || el.hasAttribute("tabindex") || el.classList.contains("nav-item")) return;
    var h = el.getAttribute("onclick") || "";
    if (/^\s*event\.stopPropagation\(\)\s*;?\s*$/.test(h)) return;
    // ⚠️ ASTRA-13 : le FOND d'une modale ou d'une feuille (`onclick` = fermer au
    // clic dehors) n'est pas une commande, c'est une enveloppe de dialogue —
    // vide au démarrage, remplie ensuite. Jamais tabulable, jamais un bouton.
    if (el.classList.contains("modal-backdrop") || el.querySelector('[role="dialog"],[aria-modal="true"]')) return;
    el.setAttribute("tabindex", "0");
    el.setAttribute("data-tabulable", "1"); // posé par cette règle, pas par le gabarit
    // ⚠️ UN CONTENEUR QUI PORTE DES COMMANDES N'EST PAS UN BOUTON (ARIA : un
    // bouton ne contient pas d'élément interactif). Une section repliable des
    // Paramètres, une carte du fil avec ses boutons « J'aime » et « Commenter »
    // deviennent TABULABLES (Entrée/Espace les activent, `data-clavier`) mais ne
    // prennent pas `role="button"` — sinon leur nom accessible avale tout leur
    // texte et un `getByRole("button", { name })` désigne deux éléments (mesuré :
    // « Support › Feedback & aide » contre « Conditions générales »).
    if (el.querySelector('button,a[href],input,select,textarea,[onclick],[role="button"]')) { el.setAttribute("data-clavier", "1"); return; }
    el.setAttribute("role", "button");
  }
  function balayer(racine) {
    try {
      if (racine.nodeType !== 1) return;
      if (racine.hasAttribute("onclick")) rendreTabulable(racine);
      var l = racine.querySelectorAll("[onclick]");
      for (var i = 0; i < l.length; i++) rendreTabulable(l[i]);
      // ⚠️ ASTRA-13 : UN BOUTON QUI SE REMPLIT DE COMMANDES REDEVIENT UN CONTENEUR.
      // Un élément promu `role="button"` quand il était vide (un panneau peint en
      // deux temps) reçoit ensuite des champs et des boutons : son rôle doit
      // suivre, sinon Entrée/Espace dans un de ses champs l'« activent ». Seuls
      // les rôles posés par CETTE règle sont repris (`data-tabulable`).
      var parent = racine.parentElement ? racine.parentElement.closest('[role="button"][data-tabulable]') : null;
      if (parent && parent.querySelector('button,a[href],input,select,textarea,[onclick],[role="button"]')) {
        parent.removeAttribute("role"); parent.setAttribute("data-clavier", "1");
      }
    } catch (e) {}
  }
  window._rendreCliquablesAccessibles = balayer;
  var enAttente = [], planifie = false;
  function traiter() { planifie = false; var l = enAttente; enAttente = []; for (var i = 0; i < l.length; i++) balayer(l[i]); }
  function demarrer() {
    balayer(document.body);
    if (typeof MutationObserver !== "function") return;
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) enAttente.push(ms[i].addedNodes[j]);
      if (!planifie && enAttente.length) { planifie = true; Promise.resolve().then(traiter); }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) demarrer(); else document.addEventListener("DOMContentLoaded", demarrer);
})();

// ======== NAV CLICKS + CLAVIER ========
// Les nav-item sont des role="button" tabindex="0" (accessibilité) : on active
// donc aussi au clavier (Entrée / Espace), pas seulement au clic souris/tactile.
// ⚠️ LA SEULE BARRE HISTORIQUE (`#appNav`), JAMAIS `.nav-item` SEUL (2026-11-12).
// Les boutons de la barre v2 (`#appNavV2`, js/ui-v2-shell.js) portent LEUR
// écouteur. En développement ce fichier tourne avant eux et ne les voyait pas ;
// en PRODUCTION, le bloc app sort en 9 scripts injectés qui tournent d'ordinaire
// APRÈS les modules de fin de page — la barre v2 est déjà construite ici, et
// `$$(".nav-item")` la branchait une seconde fois. Mesuré en production
// (b918d9a9 puis 0677abc2), Chromium et WebKit, à chaque ouverture : un toucher
// = deux `goTo`, deux entrées d'historique — le premier retour (bouton Android,
// glissement Safari) ne faisait rien, et le plafond d'historique de WebKit
// s'épuisait deux fois plus vite — et deux `screen_view` de télémétrie (22
// touchers publics sur 22 en trois jours) ; et le `preventDefault` du `keydown`
// ci-dessous tuait l'activation au clavier du bouton natif « Créer ».
// Verrou : tests/e2e/app-scripts-par-fichier.spec.js ⑪ ⑫ (artefact, deux moteurs).
$$("#appNav .nav-item").forEach(n => {
  const activate = () => {
    const s = n.getAttribute("data-screen");
    if (s === "bobines") { openReels(); return; }
    if (s) goTo(s);
  };
  n.addEventListener("click", activate);
  n.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault(); // Espace ne doit pas défiler la page
      activate();
    }
  });
});

// ======== PITCH (re-open from dev panel) ========
function showPitchLanding() {
  $("#devPanel").classList.remove("active");
  showLanding();
}

