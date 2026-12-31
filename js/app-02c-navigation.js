// ======== NAVIGATION ========
// Historique de navigation pour le bouton back du téléphone
let navigationHistory = ["feed"];
let isNavigatingBack = false;

// ═══════════════════════════════════════════════════════════════════════════
// HISTORIQUE : écriture SÛRE et BORNÉE (correctif iPhone, 2026-09-02)
// ---------------------------------------------------------------------------
// Deux défauts distincts, tous deux invisibles sur Android, tous deux vécus par
// le testeur iPhone (« les écrans se figent », « les retours ne marchent pas ») :
//
// ① WebKit PLAFONNE les écritures d'historique — environ 100 `pushState` /
//    `replaceState` par tranche de 30 s — et, au-delà, il LÈVE une
//    `SecurityError`. Chrome, lui, se contente d'ignorer. Or `goTo()` écrivait
//    l'historique en TÊTE de fonction, sans `try` : passé le plafond, l'appel
//    levait et TOUT le reste de `goTo` était sauté — bascule d'écran, classes
//    `.nav-item`, remise à zéro du défilement, rendu. L'écran restait donc
//    figé sur son contenu précédent, et chaque tap suivant levait à son tour.
//    C'est exactement le symptôme « l'écran se fige » — et il n'existe QUE sur
//    iPhone. On enveloppe donc toute écriture, et on s'arrête AVANT le plafond
//    (l'entrée d'historique est un confort ; `navigationHistory` reste, lui, la
//    vraie mémoire de navigation de l'application).
//
// ② Chaque overlay (modale, bobines, story, panneau d'outils) POUSSAIT une
//    entrée à l'ouverture, mais AUCUN ne la retirait à la fermeture au doigt
//    (× , fond, Échap). Ouvrir puis fermer cinq modales laissait cinq entrées
//    mortes : il fallait cinq retours pour que quoi que ce soit bouge. Sur
//    iPhone le geste de retour depuis le bord est le chemin principal, d'où
//    « les retours de page ne fonctionnent pas ». `releaseOverlayHistory()`
//    consomme l'entrée quand l'overlay est fermé autrement que par un retour.
//
// ③ `history.back()` est ASYNCHRONE, et une écriture faite avant qu'il atterrisse
//    ne l'arrête pas (2026-11-07). Le moteur atterrit quand même sur l'entrée
//    d'écran, sous une modale rouverte entre-temps, avec un compte qui dit 1 : le
//    remplacement suivant réécrivait alors l'entrée d'ÉCRAN, et la fermeture d'après
//    sortait de l'application. Fenêtre : ~2 ms sur Chromium, 30 à 90 ms sur WebKit,
//    donc à portée d'un `closeModal();setTimeout(…,200)` sur un iPhone occupé.
//    RÈGLE : UN SEUL GESTE D'HISTORIQUE À LA FOIS. Pendant le vol, tout geste
//    attend l'atterrissage (`_navReporterSiEnVol`) ; seul l'AFFICHAGE n'attend pas.
//    Récit : docs/journal/comptes-inscription-legal.md.
// ═══════════════════════════════════════════════════════════════════════════

// Horodatages des écritures d'historique récentes (fenêtre glissante de 30 s).
let _histWrites = [];
const _HIST_MAX = 90;              // marge sous le plafond WebKit (~100 / 30 s)

function _histQuotaOk() {
  const now = Date.now();
  // Purge tout ce qui est sorti de la fenêtre de 30 s.
  while (_histWrites.length && now - _histWrites[0] > 30000) _histWrites.shift();
  return _histWrites.length < _HIST_MAX;
}

// Écrit une entrée d'historique. Renvoie true si elle a VRAIMENT été posée —
// l'appelant peut ainsi tenir une comptabilité juste des entrées à reprendre.
// Ne lève JAMAIS : une écriture d'historique refusée ne doit pas pouvoir
// interrompre la fonction qui l'appelle (c'est tout le défaut ① ci-dessus).
function pushHistorySafe(stateObj, hash) {
  if (!_histQuotaOk()) return false;
  try {
    window.history.pushState(stateObj, "", hash);
    _histWrites.push(Date.now());
    return true;
  } catch (e) {
    // Plafond atteint malgré la marge, ou navigation en cours : on note l'essai
    // pour se calmer, et on continue sans historique plutôt que de tout casser.
    _histWrites.push(Date.now());
    try { console.warn("[nav] pushState refusé:", e && e.message); } catch (e2) {}
    return false;
  }
}

// Même précaution pour `replaceState`, soumis au MÊME plafond WebKit que
// `pushState` (les deux partagent le compteur de WebKit) et qui lève donc dans
// les mêmes conditions.
function replaceHistorySafe(stateObj, hash) {
  if (!_histQuotaOk()) return false;
  try {
    window.history.replaceState(stateObj, "", hash);
    _histWrites.push(Date.now());
    return true;
  } catch (e) {
    _histWrites.push(Date.now());
    return false;
  }
}

// ─── Entrées d'historique posées par les overlays ──────────────────────────
let _navOverlayDepth = 0;       // combien d'entrées d'overlay sont à nous
let _navClosingFromPop = false; // vrai pendant le traitement d'un popstate
let _navExpectingBack = 0;      // retour lancé par NOUS, pas encore atterri (0 ou 1)
let _navFiletRetour = null;     // le filet de CE retour-là, jamais d'un autre
let _navApresRetour = [];       // gestes reportés à l'atterrissage, dans l'ordre
let _releasePending = false;    // une reprise d'entrée est programmée
let _releaseTimer = null;
// Un retour dont le `popstate` n'arrive jamais (navigateur qui étouffe la navigation) ne
// doit pas retenir l'historique pour de bon. Large exprès : un filet parti trop tôt rouvre
// la course, et fait prendre l'atterrissage tardif pour un geste de la personne, alors
// qu'attendre ne retarde rien d'affiché.
const _NAV_FILET_RETOUR_MS = 1500;

// Pendant un vol, reporte le geste et renvoie true : à l'atterrissage, il est rejoué tel
// quel, donc décidé sur l'état RÉEL de la pile et sur un compte que rien n'anticipe.
// `estOuverture` : une fermeture pendant le même vol l'annule (releaseOverlayHistory).
function _navReporterSiEnVol(geste, estOuverture) {
  if (_navExpectingBack <= 0) return false;
  geste.ouverture = !!estOuverture;
  _navApresRetour.push(geste);
  return true;
}

// Le retour a atterri (ou le filet y renonce) : il n'y a plus rien en vol.
function _navRetourAtterri() {
  clearTimeout(_navFiletRetour);
  _navFiletRetour = null;
  _navExpectingBack = 0;
  const gestes = _navApresRetour;
  _navApresRetour = [];
  gestes.forEach(function (geste) {
    try { geste(); } catch (e) {
      try { console.warn("[nav] geste d'historique reporté:", e); } catch (e2) {}
    }
  });
}

// L'entrée courante est-elle à nous ? Le compte ne suffit jamais pour réécrire ou
// reculer : c'est sur lui seul que l'entrée d'écran avait été réécrite.
function _sommetEstOverlay() {
  try {
    const st = window.history.state;
    return !!(st && st.passioOverlay);
  } catch (e) { return false; }
}

// Ouverture d'un overlay : une entrée, marquée comme nôtre.
function pushOverlayHistory(kind, hash) {
  if (_navReporterSiEnVol(function () { pushOverlayHistory(kind, hash); }, true)) return;
  const url = hash || ("#" + kind);
  // ⚠️ Cas « une modale en remplace une autre » (openModal n'empile pas, cf.
  // CLAUDE.md) : le code fait `closeModal(); openModal(...)`. La reprise de
  // l'entrée précédente est encore PROGRAMMÉE — on l'annule et on RÉUTILISE
  // l'entrée courante au lieu d'en empiler une seconde. Sans cela, remplacer
  // une modale laissait une entrée orpheline, donc un appui « retour » mort.
  // ⚠️ `_navOverlayDepth > 0` est indispensable : sans lui, une reprise armée
  // puis rendue caduque par une navigation ferait RÉÉCRIRE l'entrée d'écran.
  // ⚠️ `_sommetEstOverlay()` aussi : on ne réécrit QUE ce qui est à nous. Un compte faux
  // ne doit jamais pouvoir coûter l'entrée d'écran, donc la sortie de l'application.
  if (_releasePending && _navOverlayDepth > 0) {
    cancelOverlayRelease();
    if (_sommetEstOverlay()) {
      if (replaceHistorySafe({ overlay: kind, passioOverlay: true }, url)) return;
    } else {
      _navOverlayDepth = 0;
    }
  }
  cancelOverlayRelease();
  if (pushHistorySafe({ overlay: kind, passioOverlay: true }, url)) _navOverlayDepth++;
}

// Fermeture d'un overlay AUTREMENT que par un retour : on consomme l'entrée
// qu'il avait posée, sinon elle reste morte sur la pile et avale un retour.
// Différée d'un tour de boucle pour laisser le cas « remplacement » ci-dessus
// s'exprimer — l'utilisateur ne peut pas appuyer sur retour entre-temps.
// Abandonne une reprise programmée SANS reculer : appelée quand les entrées
// d'overlay ne sont de toute façon plus au sommet de la pile (une navigation
// vient de pousser par-dessus). Reculer alors ferait quitter l'écran.
function cancelOverlayRelease() {
  _releasePending = false;
  clearTimeout(_releaseTimer);
  _releaseTimer = null;
}

function releaseOverlayHistory() {
  // Fermeture DÉCLENCHÉE par un popstate : l'entrée vient déjà d'être retirée
  // par le navigateur, la reprendre ferait reculer d'un cran de trop.
  if (_navClosingFromPop) return;
  // Ouvert puis refermé pendant le même vol : rien n'a été écrit, rien à reprendre. Rejouer
  // les deux coûterait une écriture et un retour de plus pour revenir au même point.
  const dernierGeste = _navApresRetour[_navApresRetour.length - 1];
  if (dernierGeste && dernierGeste.ouverture) { _navApresRetour.pop(); return; }
  if (_navReporterSiEnVol(releaseOverlayHistory)) return;
  if (_navOverlayDepth <= 0) return;
  _releasePending = true;
  clearTimeout(_releaseTimer);
  _releaseTimer = setTimeout(_flushOverlayRelease, 0);
}

function _flushOverlayRelease() {
  _releaseTimer = null;
  if (!_releasePending) return;
  _releasePending = false;
  if (_navOverlayDepth <= 0) return;
  // L'entrée n'est à reprendre que si elle est encore AU SOMMET. Si autre chose
  // a poussé par-dessus entre-temps (une navigation, un autre overlay), reculer
  // ferait quitter l'écran courant : on abandonne la comptabilité, sans risque.
  if (!_sommetEstOverlay()) { _navOverlayDepth = 0; return; }
  _navOverlayDepth--;
  _navExpectingBack = 1;
  // Annulé à l'atterrissage : un filet resté armé désarmait le retour SUIVANT, dont le
  // `popstate` passait alors pour un geste de la personne et refermait ce qui était ouvert.
  _navFiletRetour = setTimeout(_navRetourAtterri, _NAV_FILET_RETOUR_MS);
  try {
    window.history.back();
  } catch (e) { _navRetourAtterri(); }
}

// ═══════════════════════════════════════════════════════════════════════════
// VERROU DE DÉFILEMENT — COMPTÉ PAR PROPRIÉTAIRE (correctif iPhone 2026-09-02)
// ---------------------------------------------------------------------------
// `document.body.style.overflow` est une ressource UNIQUE que plusieurs
// overlays se disputaient : chacun posait `"hidden"` à l'ouverture et écrivait
// `""` à la fermeture. Deux conséquences, toutes deux vécues comme « l'écran
// est figé » :
//   · l'overlay du DESSUS, en se fermant, DÉVERROUILLAIT le défilement alors
//     que celui du dessous était encore affiché ;
//   · à l'inverse, une exception avant la ligne de libération (ou un chemin de
//     fermeture qui l'oubliait) laissait le verrou posé POUR TOUJOURS — plus
//     rien ne défilait, et aucune erreur n'apparaissait à l'écran.
// On compte donc les propriétaires : le défilement ne revient qu'au dernier
// parti. Un même propriétaire ne peut pas verrouiller deux fois (idempotent),
// sinon un double appel d'ouverture rendrait la libération impossible.
const _scrollLockOwners = new Set();

function lockBodyScroll(owner) {
  _scrollLockOwners.add(owner || "anon");
  try { document.body.style.overflow = "hidden"; } catch (e) {}
}
function unlockBodyScroll(owner) {
  _scrollLockOwners.delete(owner || "anon");
  if (_scrollLockOwners.size === 0) {
    try { document.body.style.overflow = ""; } catch (e) {}
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PARTAGE — UN ÉCHEC NE DOIT PAS ÊTRE SILENCIEUX (correctif iPhone 2026-09-02)
// ---------------------------------------------------------------------------
// Les six points de partage appelaient `navigator.share(...).catch(() => {})`
// — et l'un d'eux (partage du profil, app-06) n'avait AUCUN `catch`. Deux
// défauts, tous deux bien plus fréquents sur iPhone que sur Android :
//   · `navigator.share` EXISTE sur iOS mais peut refuser — activation
//     utilisateur consommée, feuille de partage déjà ouverte, contexte non
//     sécurisé. Le `catch` vide transformait ce refus en « je tape sur Partager
//     et il ne se passe rien », sans repli et sans message ;
//   · sans `catch` du tout, une simple ANNULATION par l'utilisateur (geste très
//     courant) produisait une promesse rejetée non gérée, remontée dans la
//     table `client_errors` par le moniteur de platform.js — du bruit qui
//     enterre les vraies erreurs.
// Ici : l'annulation est silencieuse (c'est un choix de l'utilisateur, pas une
// panne), tout autre échec retombe sur la copie du lien, et l'absence des DEUX
// mécanismes se dit à l'écran plutôt que de ne rien faire.
//
// ⚠️ À appeler SYNCHRONEMENT depuis le gestionnaire de clic : sur iOS, un
// `await` avant `navigator.share` consomme l'activation utilisateur et l'appel
// est alors refusé.
// ═══════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════
// LOT-12 (audit UX/UI du 2026-11-10, PAR-C07) — UNE FEUILLE DE PARTAGE.
// Quatre contenus, quatre façons de partager : publication et activité avaient
// deux boutons, la bobine huit (réseaux nommés, sans feuille du téléphone), le
// profil aucun écran. Une seule feuille désormais :
//   aperçu (vignette, auteur ou titre, extrait) ; ce que verra la personne ;
//   « Envoyer à quelqu'un » (feuille du téléphone, sinon copie du message) ;
//   « Copier le lien » ; « Republier dans mon fil » ; pour une activité,
//   « Inviter mes abonnements ».
// PAR-C09 : un seul vocabulaire (« fil », « publication », « activité »).
// PAR-C11 : un lien qui porte mon nom le DIT (l'invité me suivra en s'inscrivant).
// PAR-C19 : une règle de fermeture — la feuille se ferme après l'action.
// Les identifiants de boutons historiques (_shareOutBtn, _shareInFeedBtn,
// _shareEvOutBtn, _shareEvInFeedBtn) sont gardés : le code de republication les
// désactive pendant l'écriture, et des suites les visent.
//   o = { quoi: "publication"|"bobine"|"activité"|"profil"|"passion", titre, auteur, extrait,
//         vignette, url, message, voit, idEnvoyer, idRepublier, republier, inviter, story }
// ═══════════════════════════════════════════════════════════════════════════
function ouvrirFeuillePartage(o) {
  o = o || {};
  var quoi = o.quoi || "publication";
  var titres = { publication: "Partager cette publication", bobine: "Partager cette bobine", "activité": "Partager cette activité", profil: "Partager ce profil", story: "Partager cette story", passion: "Partager cette passion" };
  var signe = /[?&]inv=/.test(String(o.url || ""));
  // Le lien partagé est la forme COMPACTE (`?s=`) — `signe` est lu avant.
  o.url = compacterLienPartage(o.url);
  var vignette = o.vignette && !/^data:/.test(String(o.vignette)) ? ((typeof passioThumb === "function") ? passioThumb(o.vignette, 192) : o.vignette) : "";
  var html = '<div class="modal-handle"></div>'
    + '<div class="modal-title">' + shareIconSvg(20) + " " + escapeHtml(titres[quoi] || "Partager") + '</div>'
    + '<div class="partage-apercu">'
    +   (vignette ? '<img class="partage-apercu-media" ' + passioMediaProteges.attributImage(vignette) + '="' + safeUrlAttr(vignette) + '" alt="">' : "")
    +   '<div class="partage-apercu-texte">'
    +     (o.titre ? '<div class="partage-apercu-titre">' + escapeHtml(o.titre) + '</div>' : "")
    +     (o.auteur ? '<div class="partage-apercu-auteur">' + escapeHtml(o.auteur) + '</div>' : "")
    +     (o.extrait ? '<div class="partage-apercu-extrait">' + escapeHtml(o.extrait) + '</div>' : "")
    +   '</div>'
    + '</div>'
    + '<p class="partage-qui-voit">' + escapeHtml(o.voit || "La personne qui reçoit le lien l'ouvre dans PASSIO, même sans compte.") + '</p>'
    + (signe ? '<p class="partage-signe">Le lien porte ton nom : si la personne s\'inscrit, elle te suivra.</p>' : "")
    + '<button type="button" class="btn primary block partage-btn" id="' + escapeHtml(o.idEnvoyer || "_partageEnvoyer") + '">' + shareIconSvg(16) + " Envoyer à quelqu'un</button>"
    + (typeof o.maStory === "function" ? '<button type="button" class="btn secondary block partage-btn" id="_partageMaStory" data-tel="partage_ma_story">Ajouter à ma story</button>' : "")
    + (typeof o.story === "function" ? '<button type="button" class="btn secondary block partage-btn partage-btn-story" id="_partageStory" data-tel="partage_story">📸 Partager en story (image)</button>' : "")
    + '<button type="button" class="btn secondary block partage-btn" id="_partageCopier">Copier le lien</button>'
    + (typeof o.republier === "function" ? '<button type="button" class="btn secondary block partage-btn" id="' + escapeHtml(o.idRepublier || "_partageRepublier") + '">Republier dans mon fil</button>' : "")
    + (typeof o.inviter === "function" ? '<button type="button" class="btn secondary block partage-btn" id="_partageInviter">Inviter mes abonnements</button>' : "");
  openModal(html);
  var image = document.querySelector("#modalContent .partage-apercu > img.partage-apercu-media");
  if (image) {
    image.addEventListener("error", function () { image.remove(); }, { once: true });
    if (image.hasAttribute("src") && image.complete && !image.naturalWidth) image.remove();
  }
  var brancher = function (id, fn) { var b = document.getElementById(id); if (b) b.addEventListener("click", fn); };
  brancher(o.idEnvoyer || "_partageEnvoyer", function () {
    partagerOuCopier({ title: o.titre || "PASSIO", text: o.message || "", url: o.url }, "Message et lien copiés");
    setTimeout(function () { try { closeModal(); } catch (e) {} }, 400);
  });
  brancher("_partageCopier", function () {
    var fini = function () { toast("Lien copié"); try { closeModal(); } catch (e) {} };
    var repli = function () { try { closeModal(); } catch (e) {} montrerLienACopier(o.url); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(o.url)).then(fini, repli);
      else repli();
    } catch (e) { repli(); }
  });
  if (typeof o.republier === "function") brancher(o.idRepublier || "_partageRepublier", function () {
    // PAR-C15 : un double appui ne traverse plus la feuille — le bouton se fige.
    this.disabled = true; this.textContent = "Partage en cours…";
    o.republier();
  });
  if (typeof o.inviter === "function") brancher("_partageInviter", function () { o.inviter(); });
  if (typeof o.maStory === "function") brancher("_partageMaStory", function () { this.disabled = true; o.maStory(); });
  if (typeof o.story === "function") brancher("_partageStory", function () { o.story(); });
}

// ═══════════════════════════════════════════════════════════════════════════
// LIEN DE PARTAGE COMPACT (2026-11-14, demande de Benjamin : « supprime toutes
// ces lettres dans le texte sous la photo »). Le lien court `/e/<id>` portait
// `?inv=<uuid 36>&plk=lk_<25>` — 90 caractères illisibles sous l'aperçu
// WhatsApp. Il porte désormais `?s=<jeton>` : l'invitant en base64url (22) et
// le suivi sans son `lk_` (10). L'Edge Function (`lireJetonPartage`,
// netlify/lib/apercu-coeur.js) et le service worker le redéploient en
// `?plk=…&inv=…` vers le lien profond : l'application ne voit RIEN changer.
// Seule la forme courte `/[pue]/<id>` (et `/passion/<id>`, 2026-12-12) est
// compactée (en local, le lien profond
// en hash garde ses paramètres longs, que l'app lit directement) ; un
// paramètre hors forme laisse le lien INTACT plutôt que de perdre une donnée.
// ═══════════════════════════════════════════════════════════════════════════
function compacterLienPartage(url) {
  var s = String(url == null ? "" : url);
  try {
    var m = /^(https?:\/\/[^\/?#]+\/(?:[pue]|passion)\/[A-Za-z0-9_-]{1,100})\?([^#]*)$/.exec(s);
    if (!m) return s;
    var inv = null, plk = null, autre = false;
    new URLSearchParams(m[2]).forEach(function (v, k) {
      if (k === "inv") inv = v; else if (k === "plk") plk = v; else autre = true;
    });
    if (autre) return s;
    var jeton = "";
    if (inv) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inv)) return s;
      var hex = inv.replace(/-/g, "").toLowerCase(), bin = "";
      for (var i = 0; i < 32; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      jeton += btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    if (plk) {
      var lk = /^lk_([a-z0-9]{10})$/.exec(plk);
      if (!lk) return s;
      jeton += lk[1];
    }
    return jeton ? m[1] + "?s=" + jeton : s;
  } catch (e) { return s; }
}

function partagerOuCopier(data, msgCopie) {
  if (data && data.url) data = Object.assign({}, data, { url: compacterLienPartage(data.url) });
  const url = (data && data.url) || "";
  const texteCopie = data && data.text ? (data.text + "\n" + url) : url;
  const copier = function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texteCopie).then(
        function () { toast(msgCopie || "Lien copié"); },
        function () { montrerLienACopier(url); }
      );
    } else {
      montrerLienACopier(url);
    }
  };
  if (!navigator.share) { copier(); return; }
  try {
    const p = navigator.share(data);
    if (p && typeof p.catch === "function") {
      p.catch(function (e) {
        // Annulation volontaire : rien à dire, rien à remonter.
        if (e && (e.name === "AbortError" || e.name === "NotAllowedError" && /abort/i.test(e.message || ""))) return;
        copier();
      });
    }
  } catch (e) {
    copier();   // `share` a levé de façon synchrone (contexte non sécurisé…)
  }
}

// Ajouter un overlay/modal à l'historique de navigation
function pushOverlayToHistory(overlayType, overlayId = "") {
  if (_navReporterSiEnVol(function () { pushOverlayToHistory(overlayType, overlayId); }, true)) return;
  const state = { overlay: overlayType, id: overlayId, passioOverlay: true };
  const hash = overlayId ? `#${overlayType}-${overlayId}` : `#${overlayType}`;
  if (pushHistorySafe(state, hash)) _navOverlayDepth++;
}

let positionFilQuitte = null;
let annulerRetourFil = null;

function comptePositionFil() {
  return typeof MY_UID === "string" ? MY_UID : null;
}

function restaurerFilReconstruit(main, y) {
  // Le premier lot n'a que 12 cartes. Leur hauteur évolue avec les images,
  // puis le complément arrive au repos. Éviter la double correction native
  // et n'avancer que tant que le navigateur borne la position demandée.
  const ancrage = main.style.overflowAnchor;
  const liste = document.getElementById("feedList");
  const jeton = window._feedRenderToken;
  const compte = comptePositionFil();
  main.style.overflowAnchor = "none";
  main.scrollTop = y;
  let position = main.scrollTop;
  let observer = null;
  // Le complément est programmé au repos sous 300 ms. La borne libère
  // aussi la veille si le nouveau fil est plus court que l'ancien.
  const fin = setTimeout(arreter, 500);
  function arreter() {
    clearTimeout(fin);
    observer?.disconnect();
    main.style.overflowAnchor = ancrage;
    _FEED_GESTES.forEach(ev => window.removeEventListener(ev, arreter, true));
    annulerRetourFil = null;
  }
  annulerRetourFil = arreter;
  _FEED_GESTES.forEach(ev => window.addEventListener(ev, arreter, { capture: true, passive: true }));
  if (liste && position < y - 1 && typeof ResizeObserver === "function") {
    observer = new ResizeObserver(() => {
      if (annulerRetourFil !== arreter) return;
      if (window._feedRenderToken !== jeton || main.scrollTop !== position || compte !== comptePositionFil()) return arreter();
      main.scrollTop = y;
      position = main.scrollTop;
      if (position >= y - 1) observer.disconnect();
    });
    observer.observe(liste);
  }
}

function goTo(screen) {
  if (annulerRetourFil) annulerRetourFil();
  if (screen !== "feed") document.getElementById("studioSuiteSortie")?.remove();
  // LOT-12 (PAR-C16) : quitter le Studio efface le rattachement d'un souvenir à
  // l'album d'une activité — il ne doit pas s'appliquer à une autre publication.
  if (screen !== "studio" && window._pendingEventPost) {
    window._pendingEventPost = null;
    try { var _sv = document.getElementById("studioSouvenir"); if (_sv) _sv.remove(); } catch (e) {}
  }
  // ADR-009 : l'écran Wallet n'existe plus. Un ancien lien, un deep link `#wallet`
  // ou un raccourci mémorisé doit mener à une destination valide plutôt qu'à un
  // écran blanc (aucun `#screen-wallet` ne peut plus recevoir la classe active).
  if (screen === "wallet" || screen === "shop") screen = "profiles";
  // Refonte multi-passion §6 : l'écran « Carnets de voyage » n'existe plus. Même
  // raison, même remède qu'ADR-009 — un ancien deep link `#cdv`, un raccourci
  // mémorisé ou une notification de carnet ne doit jamais laisser l'application
  // sans écran actif. On renvoie au fil, la destination neutre.
  if (screen === "cdv") screen = "feed";
  // LOT-30 (MSG-C07) : quitter Messages vide sa recherche — au retour, la liste
  // est entière.
  if (screen !== "messages" && window._msgSearchQuery && typeof _effacerRechercheMessages === "function") {
    try { _effacerRechercheMessages(); } catch (e) {}
  }
  // Fermer le panneau d'outils contextuel s'il était ouvert (on change d'écran).
  if (window.ContextualTools && ContextualTools.isOpen()) ContextualTools.close();
  // Ajouter à l'historique seulement si ce n'est pas un retour en arrière
  if (!isNavigatingBack) {
    // Ne pas ajouter si c'est le même écran
    if (navigationHistory[navigationHistory.length - 1] !== screen) {
      navigationHistory.push(screen);
      // Limiter l'historique à 20 écrans
      if (navigationHistory.length > 20) {
        navigationHistory.shift();
      }
    }
    // Utiliser l'History API pour le bouton back.
    // ⚠️ JAMAIS d'appel nu ici : sur iPhone, passé le plafond WebKit, `pushState`
    // LÈVE — et tout ce qui suit (bascule d'écran, rendu) était sauté, laissant
    // l'écran figé. `pushHistorySafe` absorbe le refus et laisse `goTo` finir.
    const poserEntreeEcran = function () {
      pushHistorySafe({ screen }, "#" + screen);
      // On change d'écran : les entrées d'overlay encore comptées sont derrière
      // nous, plus au sommet. Les oublier évite qu'une fermeture ultérieure ne
      // fasse reculer hors de l'écran courant. ⚠️ Et il faut aussi DÉSARMER une
      // reprise déjà programmée : sans cela, une modale ouverte dans la foulée
      // (`goTo(...); openModal(...)`, cas des liens profonds) la prendrait pour
      // un remplacement et ÉCRASERAIT l'entrée d'écran qu'on vient de poser.
      _navOverlayDepth = 0;
      cancelOverlayRelease();
    };
    if (!_navReporterSiEnVol(poserEntreeEcran)) poserEntreeEcran();
  }

  $$(".nav-item").forEach(n => {
    const is = n.getAttribute("data-screen") === screen;
    n.classList.toggle("active", is);
    // aria-current expose l'onglet actif aux lecteurs d'écran (annonce « actuel »).
    if (is) n.setAttribute("aria-current", "page");
    else n.removeAttribute("aria-current");
  });
  // Une aide contextuelle est ancrée à un élément de l'écran qu'on quitte :
  // la laisser flotter sur l'écran suivant n'aurait aucun sens (spec §8).
  try { fermerHint(); } catch (e) {}
  // Fil fenêtré : mémoriser l'ancre AVANT de masquer l'écran — une carte dans un
  // écran inactif n'a plus de rectangle mesurable. Et démonter l'observateur en
  // quittant, pour qu'aucun ne survive à la navigation.
  var _quitteFil = document.getElementById("screen-feed");
  const entreeRencontrer = screen === "irl" && !document.querySelector("#screen-irl.active");
  var _retourAuFil = screen === "feed" && (!_quitteFil || !_quitteFil.classList.contains("active"));
  if (_quitteFil && _quitteFil.classList.contains("active") && screen !== "feed") {
    try { feedWindowRememberScroll(); feedWindowTeardown(); } catch (e) {}
    // Le fil peut être repeint pendant qu'on consulte un autre écran.
    // Garder ensemble la profondeur, son lecteur et le rendu qu'il quitte.
    const y = document.getElementById("appMain")?.scrollTop || 0;
    positionFilQuitte = y > 0 ? { y, compte: comptePositionFil(), jeton: window._feedRenderToken } : null;
  }

  // La page « Mes passions » est une page, pas un état persistant de l'écran :
  // on la referme en changeant d'écran, sinon l'onglet « Profil » de la barre du
  // bas ramenait sur elle au lieu du profil. ⚠️ AVANT la bascule d'écran, et
  // c'est sans danger pour `ouvrirGestionPassions`, qui fait `goTo` PUIS
  // `openPassionManager` — dans cet ordre.
  try { if (typeof closePassionManager === "function") closePassionManager(); } catch (e) {}
  // ⚠️ LA CARTE PLEIN ÉCRAN DE « RENCONTRER » AUSSI (2026-11-27). Une porte
  // extérieure (notification, lien) changeait d'écran carte agrandie : la classe
  // restait posée, et au retour sur Rencontrer la carte recouvrait tout sans
  // entrée d'historique — le geste de retour quittait l'écran au lieu de la
  // fermer. Pas de `history.back()` ici : l'entrée d'écran qu'on vient de poser
  // est au sommet, l'entrée « #carte » est derrière nous.
  if (screen !== "irl") {
    try {
      var _carteIrl = document.getElementById("irlMapWrap");
      if (_carteIrl && _carteIrl.classList.contains("fullscreen")) {
        _carteIrl.classList.remove("fullscreen");
        if (typeof majBoutonPleinEcranCarte === "function") majBoutonPleinEcranCarte();
      }
    } catch (e) {}
  }
  // ⚠️ LES DEUX PAGES DE DÉTAIL AUSSI, ET POUR LA MÊME RAISON (2026-09-18).
  // Vidéo d'une testeuse iPhone : la page détail d'une publication ouverte,
  // elle tape « Messages », « Rencontrer », « Découvrir » — l'onglet s'allume,
  // l'écran change DESSOUS, la page reste. Sur WebKit ces pages `position:
  // fixed` étaient rendues DANS le conteneur défilant (elles en ont été
  // sorties, index.html), donc la barre d'onglets restait tapable par-dessus.
  // Un onglet du bas est une NAVIGATION : il referme ce qui est ouvert, comme
  // pour « Mes passions » juste au-dessus — et ça vaut sur tout moteur, parce
  // que la seule autre sortie était un « ← » de 18 px hors de vue. Une page
  // qu'on ne peut pas quitter est une application bloquée.
  window._postRetourProfil = null; // une navigation ne rouvre pas le profil visité
  try { if (typeof closePost === "function") closePost(); } catch (e) {}
  try { if (typeof closeEventDetail === "function") closeEventDetail(); } catch (e) {}
  // La page des statistiques (2026-12-30) : même règle — une notification ou un lien profond
  // changeait l'écran DESSOUS, la page restait affichée.
  try { if (window.PassioStatistiques && typeof PassioStatistiques.fermerTout === "function") PassioStatistiques.fermerTout(); } catch (e) {}
  // ⚠️ ET LA CONVERSATION, SUR ORDINATEUR (2026-11-14, disposition pleine page).
  // À partir de 1024 px la conversation n'occupe plus que la zone de contenu :
  // le menu latéral reste visible et cliquable à côté d'elle. Sans ceci, un clic
  // sur « Découvrir » changeait l'écran DESSOUS et la conversation restait
  // affichée — le défaut des deux pages de détail ci-dessus, sur une troisième
  // surface. Sur téléphone la conversation recouvre la barre d'onglets : rien ne
  // change. `_convOrigine` est vidé AVANT : on va où le clic le demande, pas d'où
  // la conversation venait (sinon `closeConversation` relancerait un `goTo`).
  // ⚠️ « Sur ordinateur » ne se lit plus à la seule largeur (2026-12-30, soir) :
  // dans la fenêtre ÉTROITE d'un ordinateur, la navigation reste dans l'en-tête,
  // au-dessus de la conversation (classe racine `passio-pc-etroit`, posée par
  // js/ordinateur-colonnes.js). Même règle, donc.
  try {
    var _convOuverte = document.getElementById("conv-fullpage");
    if (_convOuverte && _convOuverte.classList.contains("active")
        && typeof closeConversation === "function"
        && ((window.matchMedia && window.matchMedia("(min-width: 1024px)").matches)
            || document.documentElement.classList.contains("passio-pc-etroit"))) {
      window._convOrigine = null;
      closeConversation();
    }
  } catch (e) {}

  // La position du fil est mémorisée. Revenir en haut avant de changer
  // l'écran actif évite de calculer la mise en page de la destination
  // une première fois avec son ancien contenu, juste avant le rendu.
  if (screen !== "feed") $("#appMain").scrollTop = 0;
  $$(".screen").forEach(s => s.classList.remove("active"));
  const el = document.getElementById("screen-" + screen);
  if (el) el.classList.add("active");
  arreterVideosPubliquesHorsEcran();
  // ENT-C10. Au retour, rendre la position après renderFeed dans le même tour.
  // Le délai de 60 ms montrait le haut du fil puis annulait le premier geste.
  // Le fil fenêtré garde son ancre, un second toucher sur Découvrir remonte.
  const retourFil = _retourAuFil && state && !feedWindowEnabled()
    && positionFilQuitte?.compte === comptePositionFil() ? positionFilQuitte : null;
  if (screen === "feed") {
    positionFilQuitte = null;
    if (!retourFil) $("#appMain").scrollTop = 0;
  }
  document.body.classList.toggle("screen-feed-active", screen === "feed");
  // ⚠️ REVENIR AU FIL RÉVEILLE LES DEUX FILETS. Ils ne sont « le seul chemin »
  // d'un visiteur que pendant qu'il regarde le fil (`filetEstLeSeulChemin`) :
  // sans ce réveil, il retrouverait au retour un filet reculé à cinq minutes,
  // et on aurait borné le coût en servant du périmé.
  if (screen === "feed") {
    try { if (typeof feedFiletReveiller === "function") feedFiletReveiller(_retourAuFil); } catch (e) {}
    try { if (typeof vliveFiletReveiller === "function") vliveFiletReveiller(_retourAuFil); } catch (e) {}
  }

  // Première visite : le module pose ses indications contextuelles au bon moment
  // (étape « Rencontrer » à la première ouverture de l'IRL) et arme
  // `_passioIrlSkipGeoOnce` pour qu'aucune position ne soit demandée
  // implicitement. Inerte quand le drapeau est coupé ou qu'un compte existe.
  //
  // ⚠️ APPELÉ AVANT le rendu, pas après. Le marqueur anti-géolocalisation est à
  // usage unique et c'est `renderIRL` qui le CONSOMME : posé après la ligne
  // ci-dessous, il arrivait trop tard pour le premier rendu — celui qui compte,
  // puisque c'est là que la position aurait été demandée. Le lot UI-4A0 masquait
  // ce défaut en armant le même marqueur dans son enveloppe de `renderIRL` ;
  // couper ce lot l'aurait rouvert, sans le moindre symptôme visible.
  try { if (window.PassioFirstRun) PassioFirstRun.surNavigation(screen); } catch(_) {}

  // Un toucher de navigation peut précéder la fin de `boot()` : `state` vaut
  // encore `null` (app-01) et tout rendu levait — « reading 'currentMood' »,
  // Android, production 2026-11-30. `boot()` repeint ensuite le fil, les
  // messages et Rencontrer (`renderEverything`) ; Profil, Explorer et Studio,
  // eux, se peignent au toucher suivant — avant, ils ne l'étaient pas non plus.
  if (!state) return;

  // Re-render dynamic screens on navigate
  if (screen === "feed") {
    try { renderFeed(); } catch (e) {
      if (retourFil) $("#appMain").scrollTop = 0;
      throw e;
    }
    if (retourFil && el?.classList.contains("active")) {
      if (retourFil.jeton === window._feedRenderToken) $("#appMain").scrollTop = retourFil.y;
      else restaurerFilReconstruit($("#appMain"), retourFil.y);
    }
    try { feedWindowRestoreScroll(); } catch (e) {}
  }
  if (screen === "profiles") {
    renderProfilesScreen();
    if (!document.getElementById("profileEvents")?.closest("[hidden]")) relirePriveesProfil();
  }
  if (screen === "studio")   renderStudio();
  // LOT-11 (REC-C19) : l'assistant IA a quitté l'écran le 2026-11-02 ; plus d'appel
  // à son historique, qui n'a plus de nœud où s'écrire.
  if (screen === "explore")  { renderExplorer(); }
  if (screen === "irl") {
    if (entreeRencontrer && typeof actualiserProchaineSortie === "function") actualiserProchaineSortie(true);
    renderIRL();
    if (typeof rafraichirEvenements === "function") rafraichirEvenements();
  }
  if (screen === "messages") renderMessages();

  // Analytics navigation (fire-and-forget, silencieux)
  try { if (typeof supaTrack === "function") supaTrack("screen_view", { screen: screen }); } catch(_) {}
}

// Fonction générique pour fermer les overlays
function closeCurrentOverlay() {
  // LOT-2 (audit UX/UI, ENT-C01) : le formulaire de compte ouvert par le mode
  // invité est au-dessus de tout le reste — le retour système le ferme et rend
  // ce que la personne regardait, au lieu de naviguer dessous ou de quitter.
  try {
    if (window.PassioFirstRun && typeof PassioFirstRun.fermerAuthParRetour === "function"
        && PassioFirstRun.fermerAuthParRetour()) return true;
  } catch (e) {}
  // LOT-24 (MSG-C73) : la visionneuse d'image est au-dessus de tout — le retour
  // la ferme, elle, et non la conversation derrière.
  try { if (typeof fermerVisionneuseImage === "function" && fermerVisionneuseImage(true)) return true; } catch (e) {}
  try { if (typeof fermerVisionneuseVideo === "function" && fermerVisionneuseVideo(true)) return true; } catch (e) {}
  // ENT-C07 / ENT-C06 (audit UX/UI du 2026-11-10) : la feuille « Créer » et le
  // panneau Paramètres se ferment au retour système, sans changer d'écran dessous.
  const feuilleCreer = document.getElementById("v2CreateSheet");
  if (feuilleCreer && !feuilleCreer.hidden && window.PassioUIV2 && typeof PassioUIV2.closeCreateSheet === "function") {
    PassioUIV2.closeCreateSheet();
    return true;
  }
  const parametres = document.getElementById("devPanel");
  if (parametres && parametres.classList.contains("active")) {
    toggleDevPanel();
    return true;
  }
  // Panneau d'outils contextuel (IRL/CDV…) : priorité haute pour que le bouton
  // retour et Escape le ferment avant tout le reste.
  if (window.ContextualTools && ContextualTools.isOpen()) {
    ContextualTools.close();
    return true;
  }
  // Vérifier et fermer les overlays dans cet ordre de priorité.
  // LOT-14 (audit UX/UI du 2026-11-10, BOB-C12) : ce qui est AU-DESSUS du lecteur
  // d'abord — le panneau de commentaires, puis une fenêtre ouverte depuis la
  // bobine (partage, « Plus ») — et le lecteur seulement ensuite. Le retour
  // depuis les commentaires quittait la bobine.
  const panneauCmtBobine = document.getElementById("reelCommentsPanel");
  if (reelsState && reelsState.open && panneauCmtBobine && panneauCmtBobine.classList.contains("open")) {
    closeReelComments();
    return true;
  }
  if (document.getElementById("modalBackdrop") && document.getElementById("modalBackdrop").classList.contains("active")) {
    closeModal();
    return true;
  }
  if (reelsState && reelsState.open) {
    closeReels();
    return true;
  }
  if (document.getElementById("storyViewer") && document.getElementById("storyViewer").classList.contains("active")) {
    closeStoryViewer();
    return true;
  }

  // ⚠️ LES QUATRE GRANDS PANNEAUX PLEIN ÉCRAN (corrigé le 2026-09-02).
  // Ce qu'il y avait ici interrogeait `eventDetail`, `postDetail`,
  // `profileDetail` et `commentsPanel` : AUCUN de ces identifiants n'existe
  // dans index.html. La branche était morte et n'a jamais rien fermé — le
  // bouton retour et le geste de retour depuis le bord tombaient donc dans le
  // `goTo(écran)` qui suit, et l'écran changeait SOUS un panneau
  // `position:fixed; inset:0` resté affiché. Vu de l'utilisateur : le panneau
  // est figé, et un second retour quitte l'application. Sur iPhone c'est le
  // chemin principal, et en PWA installée aucun bouton du navigateur ne
  // rattrape le coup.
  //
  // L'ordre suit le z-index DÉCROISSANT : on ferme toujours ce qui est
  // au-dessus. mediaEditor (4000) · conv-fullpage (1200) · eventDetailPage et
  // postDetailPage (200). Les couches supérieures (modale 10001, bobines 9999,
  // stories, panneau d'outils) sont déjà traitées plus haut.
  // ⚠️ L'APPEL EN COURS EST UN CAS À PART. Il recouvre tout (z-index 100000).
  // Sans entrée d'historique, un geste de retour QUITTAIT l'application en plein
  // appel. Mais raccrocher sur un balayage accidentel serait pire encore : on
  // CONSOMME donc le retour sans rien démonter, en reposant une entrée. C'est le
  // comportement des applications d'appel natives — on ne « revient pas en
  // arrière » depuis un appel, et on ne le coupe pas non plus par mégarde.
  // Raccrocher reste un geste explicite (le bouton 📵).
  const appel = document.getElementById("callOverlay");
  if (appel && appel.classList.contains("active")) {
    if (typeof pushHistorySafe === "function") pushHistorySafe({ overlay: "call", passioOverlay: true }, "#appel");
    return true;
  }

  // Carte plein écran de « Rencontrer » : `position: fixed; inset: 0` (z 9000).
  const carte = document.getElementById("irlMapWrap");
  if (carte && carte.classList.contains("fullscreen")) {
    if (typeof toggleIrlMapFullscreen === "function") toggleIrlMapFullscreen();
    else carte.classList.remove("fullscreen");
    return true;
  }

  // Panneau de filtres historique de « Rencontrer », plein écran lui aussi.
  const filtres = document.getElementById("irlFiltersPanel");
  if (filtres && filtres.style.display === "block") {
    if (typeof closeIrlFiltersPanel === "function") closeIrlFiltersPanel();
    else filtres.style.display = "none";
    return true;
  }

  // La vue Filtre d'UI-4A5 (2026-11-27) : elle pose « #filtres » à l'ouverture ;
  // le retour la referme et rend la vue d'où l'on venait, sans changer d'écran.
  // APRÈS la modale : le sélecteur de ville s'ouvre par-dessus et part d'abord.
  try {
    if (window.PassioUIV4A5 && typeof PassioUIV4A5.isOpen === "function" && PassioUIV4A5.isOpen()) {
      PassioUIV4A5.close("retour");
      return true;
    }
  } catch (e) {}

  const editeurMedia = document.getElementById("mediaEditor");
  // Story (2026-11-26) : le retour pendant l'écriture ou le dessin ferme CET
  // outil (texte gardé, comme Instagram) et repose l'entrée de l'éditeur — il
  // fermait tout l'éditeur, texte en cours perdu.
  if (editeurMedia && editeurMedia.classList.contains("open")
      && (editeurMedia.classList.contains("me-texte-ouvert") || editeurMedia.classList.contains("me-dessin") || editeurMedia.classList.contains("me-montage"))) {
    try {
      if (editeurMedia.classList.contains("me-texte-ouvert") && typeof meFermerEditeurTexte === "function") meFermerEditeurTexte(true);
      if (editeurMedia.classList.contains("me-dessin") && typeof meFermerDessin === "function") meFermerDessin();
      // ✂️ Montage (2026-11-26) : le retour ANNULE le montage, l'éditeur reste.
      if (editeurMedia.classList.contains("me-montage") && typeof meFermerMontage === "function") meFermerMontage(false);
    } catch (e) { try { console.warn("[nav] fermeture d'un outil de l'éditeur:", e); } catch (e2) {} }
    // L'outil est-il VRAIMENT fermé ? Sinon on retombe sur la fermeture de
    // l'éditeur entier plus bas, au lieu de reboucler sur cette branche à chaque retour.
    if (!editeurMedia.classList.contains("me-texte-ouvert") && !editeurMedia.classList.contains("me-dessin") && !editeurMedia.classList.contains("me-montage")) {
      if (pushHistorySafe({ overlay: "media", passioOverlay: true }, "#media")) _navOverlayDepth++;
      return true;
    }
  }
  if (editeurMedia && editeurMedia.classList.contains("open")) {
    // Édition avec du contenu (2026-11-27) : le retour ne jette plus la story ou
    // la bobine préparée — il referme un tiroir, ou demande « Abandonner ? »
    // (`meRetourGarde`, app-08). L'éditeur reste ouvert : on repose son entrée.
    let garde = false;
    try { garde = typeof meRetourGarde === "function" && meRetourGarde(); }
    catch (e) { try { console.warn("[nav] garde de l'éditeur média:", e); } catch (e2) {} }
    if (garde) {
      if (pushHistorySafe({ overlay: "media", passioOverlay: true }, "#media")) _navOverlayDepth++;
      return true;
    }
    // meClose() coupe aussi la caméra et l'enregistrement en cours : sortir de
    // ce panneau sans lui laisserait l'objectif actif en arrière-plan.
    if (typeof meClose === "function") meClose(); else editeurMedia.classList.remove("open");
    return true;
  }

  const convPleinePage = document.getElementById("conv-fullpage");
  if (convPleinePage && convPleinePage.classList.contains("active")) {
    if (typeof closeConversation === "function") closeConversation();
    else convPleinePage.classList.remove("active");
    return true;
  }

  // La page des statistiques (2026-12-30, js/app-03b-statistiques.js) : z-index 210, au-dessus
  // de la fiche d'activité et de la page d'une publication. Le retour recule d'UN
  // cran — de la publication au tableau de bord, puis la page se ferme.
  try {
    if (window.PassioStatistiques && typeof PassioStatistiques.pageOuverte === "function" && PassioStatistiques.pageOuverte()) {
      PassioStatistiques.retour();
      return true;
    }
  } catch (e) {}

  const ficheActivite = document.getElementById("eventDetailPage");
  if (ficheActivite && ficheActivite.style.display !== "none" && ficheActivite.style.display !== "") {
    if (typeof closeEventDetail === "function") closeEventDetail();
    else ficheActivite.style.display = "none";
    return true;
  }

  const pagePost = document.getElementById("postDetailPage");
  if (pagePost && pagePost.style.display !== "none" && pagePost.style.display !== "") {
    if (typeof closePost === "function") closePost(); else pagePost.style.display = "none";
    return true;
  }

  // La page « Mes passions » (2026-09-03). Elle n'est PAS `position: fixed` :
  // elle vit dans `#screen-profiles` et masque ses frères par une classe. Un
  // geste de retour doit malgré tout la refermer AVANT de changer d'écran —
  // sinon il quitte le profil depuis une page dont on n'est jamais « revenu »,
  // exactement la faute des quatre grands panneaux corrigée le 2026-09-02.
  // Elle est en DERNIER : c'est la couche la plus basse de la pile.
  const pagePassions = document.getElementById("passionManager");
  if (pagePassions && !pagePassions.hidden) {
    if (typeof closePassionManager === "function") closePassionManager();
    else pagePassions.hidden = true;
    return true;
  }

  return false;
}

// Écrans réels vers lesquels un hash peut légitimement ramener.
const NAV_SCREENS = ["feed", "profiles", "studio", "explore", "irl", "messages"];

// Gérer le bouton back du téléphone (et le geste de retour depuis le bord, qui
// est LE chemin de retour sur iPhone).
window.addEventListener("popstate", (e) => {
  // ① Retour que NOUS avons déclenché en refermant un overlay au doigt : son
  //    entrée vient d'être consommée, il n'y a plus rien à faire. Sans ce
  //    garde, on enchaînerait sur un `goTo` inutile qui re-rendrait l'écran.
  //    Les gestes arrivés pendant le vol partent maintenant, et pas avant.
  if (_navExpectingBack > 0) { _navRetourAtterri(); return; }

  // ② D'abord, essayer de fermer un overlay ouvert.
  _navClosingFromPop = true;
  let ferme = false;
  try {
    ferme = closeCurrentOverlay();
  } catch (err) {
    // Un overlay qui lève en se fermant ne doit pas rendre le bouton retour
    // inerte pour le reste de la session.
    try { console.warn("[nav] fermeture d'overlay:", err); } catch (e2) {}
  } finally {
    _navClosingFromPop = false;
  }
  if (ferme) {
    if (_navOverlayDepth > 0) _navOverlayDepth--;
    return;
  }

  // ③ Sinon, naviguer vers l'écran précédent.
  if (e.state && e.state.screen) {
    isNavigatingBack = true;
    try { goTo(e.state.screen); } finally { isNavigatingBack = false; }
    return;
  }

  // ④ Repli : entrée SANS état — le chargement initial de la page, ou un lien
  //    profond partagé. Sans lui, ce retour ne faisait RIEN : le premier écran
  //    visité était un cul-de-sac, un appui mort de plus. On suit le hash quand
  //    il nomme un écran réel, sinon on ramène au Fil, qui est l'accueil.
  //    ⚠️ Aucune entrée n'est poussée (isNavigatingBack) : la position dans
  //    l'historique reste donc l'entrée initiale, et un retour de plus quitte
  //    bien l'application — c'est le comportement attendu.
  let h = "";
  try { h = (location.hash || "").replace(/^#/, ""); } catch (e2) {}
  const cible = NAV_SCREENS.indexOf(h) >= 0 ? h : "feed";
  isNavigatingBack = true;
  try { goTo(cible); } finally { isNavigatingBack = false; }
});

function toggleDevPanel() {
  var panel = $("#devPanel");
  if (!panel) return;
  panel.classList.toggle("active");
  // ENT-C06 (audit UX/UI du 2026-11-10) : le panneau se ferme comme une feuille —
  // fond assombri, croix, Échap, retour système (entrée d'historique).
  var ouvert = panel.classList.contains("active");
  var fond = document.getElementById("devPanelFond");
  if (fond) fond.classList.toggle("active", ouvert);
  var declencheur = document.getElementById("topbarParametres");
  if (declencheur) declencheur.setAttribute("aria-expanded", ouvert ? "true" : "false");
  if (ouvert) {
    document.addEventListener("keydown", _parametresEchap, true);
    try { if (typeof pushOverlayHistory === "function") pushOverlayHistory("parametres"); } catch (e) {}
  } else {
    document.removeEventListener("keydown", _parametresEchap, true);
    try { if (typeof releaseOverlayHistory === "function") releaseOverlayHistory(); } catch (e) {}
  }
  if (ouvert) {
    try { majSectionCompte(); } catch (e) {}
    // Même raison que `majSectionCompte` : ce bouton est du balisage STATIQUE,
    // et il annonce un ÉTAT (« ACTIVÉ ») et non un geste. Relu à chaque
    // ouverture, il ne peut pas mentir sur le drapeau posé entre-temps.
    try { if (typeof majBoutonPassionsIllimitees === "function") majBoutonPassionsIllimitees(); } catch (e) {}
    try { majSectionDemo(); } catch (e) {}
    // Même famille : « Revoir les repères » portait `.fr-only`, donc
    // `display:none` dès qu'un compte existe — un tour à UN SEUL COUP sans
    // aucune porte de rejeu. Une porte fermée doit dire par où passer (fiche 16).
    try { majBoutonReperes(); } catch (e) {}
    try { majBoutonInstaller(); } catch (e) {}
  }
}

// ENT-C12 (audit UX/UI du 2026-11-10) : liens d'évitement du clavier.
function allerA(cible) {
  var el = null;
  if (cible === "navigation") {
    var nav = null;
    ["appNavV2", "appNav"].forEach(function (id) {
      var n = document.getElementById(id);
      if (!nav && n && n.offsetParent) nav = n;
    });
    if (nav) el = nav.querySelector('.nav-item.active') || nav.querySelector('.nav-item');
  } else {
    var ecran = document.querySelector(".screen.active");
    el = ecran || document.getElementById("appMain");
    if (el && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  }
  if (el) { try { el.focus(); } catch (e) {} }
  return !!el;
}

// Les liens d’évitement sont utilisables dès le chargement de la navigation.
(function () {
  function lierLien(id, cible) {
    const bouton = document.getElementById(id);
    if (!bouton || bouton.dataset.commandeFixe === "1") return;
    bouton.dataset.commandeFixe = "1";
    bouton.addEventListener("click", () => allerA(cible));
  }
  lierLien("lienEvitementNavigation", "navigation");
  lierLien("lienEvitementContenu", "contenu");
})();

function fermerParametres() {
  var panel = document.getElementById("devPanel");
  if (panel && panel.classList.contains("active")) toggleDevPanel();
}
function _parametresEchap(e) {
  if (e.key !== "Escape" && e.key !== "Esc") return;
  // Une modale ouverte depuis le panneau passe avant lui.
  var bd = document.getElementById("modalBackdrop");
  if (bd && bd.classList.contains("active")) return;
  e.preventDefault();
  fermerParametres();
}
// ENT-C06 : la section « Démo » n'est visible qu'en mode démo (`passio_mode_demo`)
// ou quand elle porte une entrée réellement ouverte à ce compte.
function majSectionDemo() {
  var sec = document.getElementById("settingsDemo");
  if (!sec) return;
  var demo = false;
  try { demo = localStorage.getItem("passio_mode_demo") === "1"; } catch (e) {}
  var illimite = document.getElementById("settingsPassionsIllimitees");
  if (illimite && illimite.style.display !== "none") demo = true;
  sec.style.display = demo ? "" : "none";
}

function majBoutonInstaller() {
  // Porte permanente d'installation (2026-12-20) : le bandeau du fil se range
  // trois jours au ×, et rien d'autre ne permettait alors d'installer l'app.
  var b = document.getElementById("settingsInstaller");
  if (!b) return;
  var oui = false;
  try { oui = !!(window.PassioInstaller && PassioInstaller.proposable()); } catch (e) { oui = false; }
  b.style.display = oui ? "" : "none";
}

/* « Revoir les repères » — visible dès que le lot de première visite EXISTE,
   compte ou pas. Sa condition n'est ni « visiteur » ni « compte neuf » : c'est
   le KILL SWITCH du lot, et rien d'autre. Un compte qui a déjà vu les trois
   repères doit pouvoir les revoir — c'est très exactement ce que le libellé
   promet.

   ⚠️ EN JS ET NON EN CSS, DÉLIBÉRÉMENT. La règle existante
   (`html:not(.passio-first-run) .fr-only { display:none !important }`) ne peut
   pas exprimer « le module est chargé », et ajouter une règle obligerait à
   toucher `styles.css`, dont le bloc UI-4A5 doit rester le DERNIER. Le panneau
   Paramètres est du balisage STATIQUE relu à chaque ouverture : c'est déjà
   l'idiome de `majSectionCompte` et de `majBoutonPassionsIllimitees`.

   ⚠️ ON MASQUE QUAND LE LOT EST COUPÉ, au lieu de laisser un bouton qui ne
   produit RIEN : `relancerTour` sort alors sur la garde `actif()` de
   `planifierTour`, et un refus qui ne se prononce pas est indiscernable d'une
   panne (revirement du 2026-09-04). */
function majBoutonReperes() {
  var b = document.getElementById("frReperesBtn");
  if (!b) return;
  var dispo = false;
  try { dispo = !!(window.PassioFirstRun && PassioFirstRun.actif()); } catch (e) { dispo = false; }
  b.style.display = dispo ? "" : "none";
}

/* Le panneau Paramètres est du balisage STATIQUE : ses deux entrées de compte
   n'ont de sens qu'au regard de l'état de connexion, qui n'est connu qu'à
   l'ouverture. Sans cette mise à jour, un visiteur du parcours de première
   visite lisait « Se déconnecter » — sans effet utile pour lui, puisqu'il n'a
   pas de compte — et ne trouvait NULLE PART comment se connecter à un compte
   déjà créé. Défaut vécu le 2026-09-02 : « je n'arrive plus à me connecter
   avec le compte qui était déjà créé avant ». */
function majSectionCompte() {
  var visiteur = false;
  try { visiteur = !!(window.PassioFirstRun && PassioFirstRun.estVisiteur()); } catch (e) {}
  var bascule = document.getElementById("settingsAuthSwitch");
  if (bascule) {
    bascule.textContent = visiteur
      ? "J'ai déjà un compte — me connecter"
      : "Se connecter avec un autre compte";
  }
  // ⚠️ ET TOUT CE QUI SUPPOSE UN COMPTE PART AVEC, pas seulement l'entrée qui a
  // motivé ce correctif : « Se déconnecter » n'a rien à déconnecter, « Changer
  // mon mot de passe » appelle `supa.auth.updateUser` sans session, et
  // « Supprimer mon compte » propose d'effacer ce qui n'existe pas. Même classe
  // de défaut que celui qu'on vient de corriger, au même endroit.
  ["settingsLogout", "settingsChangePassword", "settingsDeleteAccount"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = visiteur ? "none" : "";
  });
  // Relier Apple : application iPhone, compte ouvert et pas déjà relié (2026-12-22).
  var lier = document.getElementById("settingsLierApple");
  if (lier) {
    var ok = false;
    try { ok = !visiteur && appleDisponible() && _compteReliableApple(); } catch (e) {}
    lier.style.display = ok ? "" : "none";
  }
}

function toggleSettingsSection(el) {
  var wasOpen = el.classList.contains("open");
  // Fermer toutes les sections
  document.querySelectorAll(".settings-section").forEach(function(s) { s.classList.remove("open"); });
  // Ouvrir celle-ci si elle était fermée
  if (!wasOpen) el.classList.add("open");
}

