// Icône de partage UNIFIÉE (« share » à nœuds reliés) — utilisée partout :
// posts, bobines, lives, profils, événements. Remplace l'ancien mélange
// 📤 / 🔁 / 🔗 / boîte+flèche. Hérite de la couleur via currentColor.
function shareIconSvg(size) {
  var s = size || 18;
  return '<svg class="share-ico" viewBox="0 0 24 24" width="' + escapeHtml(s) + '" height="' + escapeHtml(s) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>'
    + '<line x1="8.6" y1="10.7" x2="15.4" y2="6.3"/><line x1="8.6" y1="13.3" x2="15.4" y2="17.7"/></svg>';
}

// Les cartes ouvrent une discussion. Son volume reste une donnée de pagination.
function _icoAction(chemin, plein) {
  return '<svg class="pa-ico" viewBox="0 0 24 24" width="19" height="19" fill="' + (plein ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + chemin + '</svg>';
}
var _CHEMIN_BULLE = '<path d="M20.5 11.6c0 4.1-3.8 7.4-8.5 7.4-1.2 0-2.3-.2-3.3-.6L4 19.8l1.4-3.6C4.2 15 3.5 13.4 3.5 11.6 3.5 7.5 7.3 4.2 12 4.2s8.5 3.3 8.5 7.4z"/>';
function contenuCommentairesPost() {
  return _icoAction(_CHEMIN_BULLE, false) + '<span>Répondre</span>';
}
function attrsCommentairesPost() {
  return ' aria-label="Répondre"';
}
function peindreCommentairesPost(el) {
  // Les anciennes cartes gardées en mémoire peuvent encore avoir un compteur.
  if (!el || el.getAttribute("aria-label") === "Répondre") return;
  el.innerHTML = contenuCommentairesPost();
  el.setAttribute("aria-label", "Répondre");
  el.removeAttribute("data-n");
}

function defaultState() {
  const seed = buildSeed();

  // ✅ Enrichir les posts SEED avec le vrai nom de l'auteur
  const userMap = {};
  seed.users.forEach(u => { userMap[u.id] = u.name; });
  seed.posts.forEach(p => {
    if (!p.authorName && userMap[p.authorId]) {
      p.authorName = userMap[p.authorId];
    }
  });

  // Ajouter les bobines avec commentaires d'exemple
  const seedReels = getSeedReelPostsWithComments(seed.users);
  seed.posts = [...seed.posts, ...seedReels];

  return {
    onboarded: false,
    landingSeen: false,
    tourSeen: false,
    user: {
      name: "",
      birthYear: null,
      isMinor: false,
      currentProfileId: null,
      profiles: [],
      drafts: [],
      likedPosts: [],
      joinedEvents: [],
      seenStories: [],
      customPassions: [],
      following: [],
      savedCarnets: [],
      blocked: [],             // ids des utilisateurs bloqués (modération)
      seenNotifIds: [],        // mémoire locale des notifs déjà vues (anti-réapparition)
      // Lot UI-5 (§7) : « Ça m'intrigue » sur une bobine. Map passion → horodatage.
      // ⚠️ Le signal porte sur la PASSION, jamais sur la seule bobine : c'est la
      // seule granularité que les moteurs existants savent déjà consommer
      // (feedPostScore par _myPassionSet, irlPassionFilters par renderIRL,
      // openPassionExplorer). Un signal par publication ne servirait qu'une fois.
      // ⚠️ Borné à PASSION_SIGNALS_MAX : le blob `user_state` part EN ENTIER à
      // chaque synchronisation, un journal non borné dégraderait tout le compte.
      // 100 % LOCAL : aucune table, aucune policy, aucune écriture réseau — ce
      // que la direction autorise explicitement (« simple, locale et explicable »).
      passionSignals: {},
      general: {},
    },
    seed,                    // fake accounts / posts / events / stories / notifs (SEED DE DÉMO SEULEMENT)
    supabasePosts: [],       // ✅ POSTS VRAIS UTILISATEURS chargés depuis Supabase
    userPosts: [],           // posts published by the user
    userEvents: [],          // events created by the user
    notifications: [],       // user-specific notifications (seed copied at init)
    // Publications supprimées par l'utilisateur (ids). Persistée ET synchronisée
    // (elle voyage dans le blob `user_state`) : sans elle, une page serveur, un
    // événement temps réel ou un blob périmé faisaient RÉAPPARAÎTRE le contenu
    // supprimé. Voir le bloc « SUPPRESSIONS DURABLES ». Bornée à
    // POSTS_SUPPRIMES_MAX, fusionnée en UNION, jamais remplacée.
    deletedPostIds: [],
    currentMood: "all",
    // ── SÉLECTIONS DU FIL (refonte multi-passion) ──────────────────────────
    // DEUX familles de SOURCES, additives entre elles (OU inclusif) : « Suivis »
    // et les passions. Les envies du moment, elles, ne sont PAS une source —
    // elles FILTRENT ce que ces deux-là ont apporté (amendement d'ADR-011 §1,
    // 2026-09-09). Voir le bloc « SÉLECTION DU FIL » de `renderFeed`.
    feedFollowingOn: true,    // « Suivis » est-il coché ? (remplace state.feedView)
    feedView: "accueil",      // LEGACY, lu une fois pour migrer vers feedFollowingOn
    selectedFeedPassions: [], // passion IDs actifs dans le fil
    feedIntents: [],          // envies du moment cochées (discover|learn|create|meet)
    feedMoodsTouched: false,  // l'utilisateur a-t-il déjà réglé le filtre mood lui-même ?
    feedInterestsMigrated: false, // le compte vit-il dans le modèle selectedFeedPassions ?
    hintsVus: {},             // aides contextuelles déjà montrées (spec §8)
  };
}

// ════════════════════════════════════════════════════════════════════════
// ADR-009 — ÉCONOMIE INTERNE RETIRÉE : normaliseur d'état legacy
// ════════════════════════════════════════════════════════════════════════
// Un état écrit par un client d'avant le retrait (localStorage OU blob
// `user_state` synchronisé depuis un autre appareil) contient encore
// `user.score`, `user.passia`, `user.likesReceived`, `user.activePass`,
// `transactions` et `quests`. Rien ne doit lever à la lecture, et rien ne doit
// réapparaître à l'écran.
//
// ⚠️ Ce normaliseur est appelé aux TROIS frontières, pas seulement au
// chargement local : sans la frontière d'hydratation, un ancien appareil encore
// en service repousserait les clés à chaque synchronisation et le nouveau client
// les réécrirait en boucle dans son propre blob (« last write wins » joue dans
// les deux sens). Sans la frontière d'envoi, ce client propagerait à son tour
// les clés qu'il vient de lire.
const LEGACY_ECONOMY_USER_KEYS = ["score", "passia", "likesReceived", "activePass", "badgesSeen"];
const LEGACY_ECONOMY_ROOT_KEYS = ["transactions", "quests"];

// ⚠️ Les NOTIFICATIONS déjà stockées promettaient encore des points. Le contenu
// de démonstration est COPIÉ dans l'état à la première ouverture
// (`parsed.notifications = def.seed.notifications.map(…)`) puis persisté : ADR-009
// a bien réécrit la graine, mais un compte ouvert AVANT le retrait garde sa copie
// pour toujours. Deux textes concernés, mesurés dans la graine d'avant :
//   n5  « Nouvelle quête du jour : publie ton premier post 🎨 +15 pts »  (kind "quest")
//   n6  « Bienvenue sur PASSIO 🎉 Tu as gagné 10 💎 Passia de bienvenue. »
// Ils voyagent aussi par le blob `user_state` (`_leanState` recopie
// `notifications`), d'où le passage par `stripLegacyEconomy`, appelé aux TROIS
// frontières — sans quoi un ancien appareil les repousserait à chaque sync.
// ⚠️ DEUX bornes, parce qu'un filtre par texte se trompe vite.
// ① Il ne s'applique qu'aux notifications ÉCRITES PAR L'APP (`fromId` absent ou
//    "me"). Une notification qui rapporte le contenu d'un AUTRE compte le CITE :
//    le post d'actualité du contenu de démonstration contient « +4 pts » (une
//    hausse de participation électorale) et un commentaire peut contenir « 💎 ».
// ② Le motif ne retient que des tournures que l'app seule produisait. Le « 💎 »
//    nu en est EXCLU délibérément : `pushNotification` interpole des titres
//    d'activité et des destinations de carnet, où l'emoji est parfaitement
//    légitime — « 🤝 Tu rejoins <b>Atelier 💎</b> » aurait disparu.
const LEGACY_ECONOMY_NOTIF_RE = /\+\s*\d+\s*pts\b|\bPassia\b|^\s*🎉 Nouveau rang\b/i;
const LEGACY_ECONOMY_NOTIF_KINDS = ["quest", "reward", "rank"];

function _estNotifEconomieLegacy(n) {
  if (!n || typeof n !== "object") return false;
  if (LEGACY_ECONOMY_NOTIF_KINDS.indexOf(n.kind) > -1) return true;
  var ecriteParLApp = !n.fromId || n.fromId === "me";
  return ecriteParLApp && LEGACY_ECONOMY_NOTIF_RE.test(String(n.text || ""));
}

// ⚠️ NOTIFICATIONS FABRIQUÉES À PARTIR DE LA DÉMO (2026-11-09) — mêmes trois
// frontières que l'économie, même raison : copiées dans l'état, donc dans le
// blob `user_state`, elles y restaient pour toujours.
//  ① Les copies SOCIALES du seed (n1 « Léa Moreau a aimé… », n2 « Clara Jensen
//     suit maintenant tes publications » — profil à 0 abonné —, n3, n4, n7) :
//     `loadState` les recopiait dans toute liste vide, trois NON LUES, comptées
//     par la cloche, le titre « (3) PASSIO » et `setAppBadge`. Reconnues à leur
//     identifiant court `n<chiffres>` (le serveur écrit des uuid ou `n_…`,
//     `pushNotification` des `x…`) ET à un émetteur de démo `u_…`. Les messages
//     SYSTÈME (n5, n6 « Bienvenue sur PASSIO ») disent vrai : ils restent.
//  ② Les résumés IRL « N événements cette semaine » d'avant ce jour :
//     `_irlWeeklyDigest` comptait les activités d'exemple (44 résumés chez 12
//     comptes réels, aucune activité réelle à venir). Leur NOMBRE est faux par
//     construction : les marquer lus laisserait le mensonge dans la liste. Le
//     résumé corrigé porte `NOTIF_DIGEST_IRL_PREFIXE` et n'est jamais retiré.
// Retirées plutôt que marquées lues : ni l'une ni l'autre n'est une donnée du
// compte — une copie de démo, un message dérivé et périmé que l'app a écrit
// elle-même (précédent : les notifications d'économie ci-dessus).
const NOTIF_DIGEST_IRL_PREFIXE = "irl_digest_";
// Les versions plus anciennes de `_irlWeeklyDigest` préfixaient le texte de
// « 📍 » (18 des 44 résumés stockés en production, mesuré le 09/11) ; l'actuel
// ne le fait plus : les deux formes sont des résumés d'avant ce jour.
const NOTIF_DIGEST_IRL_RE = /^(?:📍\s*)?<b>\d+ événements?<\/b> cette semaine/;

function _estNotifFabriqueeDepuisDemo(n) {
  if (!n || typeof n !== "object") return false;
  var id = String(n.id || "");
  if (/^n\d+$/.test(id) && n.kind !== "system" && /^u_/.test(String(n.fromId || ""))) return true;
  var ecriteParLApp = !n.fromId || n.fromId === "me";
  return ecriteParLApp && id.indexOf(NOTIF_DIGEST_IRL_PREFIXE) !== 0
    && NOTIF_DIGEST_IRL_RE.test(String(n.text || ""));
}

// ⚠️ BADGES D'ASSIDUITÉ RETIRÉS (2026-12-26) : leurs annonces « Badge débloqué :
// <b>…</b> » restent dans les états stockés et dans le blob `user_state`. Mêmes
// deux bornes que l'économie : écrites par l'app seule, et la tournure EXACTE en
// tête de texte (un titre d'activité peut citer ces mots).
const NOTIF_BADGE_RE = /^Badge débloqué : <b>/;
function _estNotifBadgeRetire(n) {
  if (!n || typeof n !== "object") return false;
  return (!n.fromId || n.fromId === "me") && NOTIF_BADGE_RE.test(String(n.text || ""));
}

function stripLegacyEconomy(obj) {
  if (!obj || typeof obj !== "object") return obj;
  LEGACY_ECONOMY_ROOT_KEYS.forEach(function (k) { delete obj[k]; });
  if (Array.isArray(obj.notifications)) {
    // Réaffectation (et non splice) : sur la copie d'ENVOI, `notifications` est
    // encore le tableau vivant de l'application — le filtrer en place ferait de
    // cette fonction de lecture un effet de bord sur l'état affiché.
    var gardees = obj.notifications.filter(function (n) {
      return !_estNotifEconomieLegacy(n) && !_estNotifFabriqueeDepuisDemo(n) && !_estNotifBadgeRetire(n);
    });
    if (gardees.length !== obj.notifications.length) obj.notifications = gardees;
  }
  if (obj.user && typeof obj.user === "object") {
    LEGACY_ECONOMY_USER_KEYS.forEach(function (k) { delete obj.user[k]; });
    if (Array.isArray(obj.user.profiles)) {
      // `paid` marquait un profil débloqué contre 150 💎 : la notion n'existe plus.
      obj.user.profiles.forEach(function (p) { if (p && typeof p === "object") delete p.paid; });
    }
  }
  return obj;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return defaultState();
    const parsed = stripLegacyEconomy(JSON.parse(raw));
    // Always refresh seed (in case we update it between versions)
    const def = defaultState();
    parsed.seed = def.seed;
    // Migrate for upgraded schema
    if (!parsed.user.seenStories) parsed.user.seenStories = [];
    if (!Array.isArray(parsed.notifications) || !parsed.notifications.length) {
      // Seuls les messages SYSTÈME de la graine (bienvenue) : jamais une fausse
      // notification sociale, non lue, pour un compte neuf (2026-11-09). La
      // première visite d'un visiteur ne s'appuie sur aucune d'elles.
      parsed.notifications = def.seed.notifications
        .filter(n => !_estNotifFabriqueeDepuisDemo(n)).map(n => ({ ...n }));
    }
    if (typeof parsed.landingSeen === "undefined") parsed.landingSeen = false;
    if (!Array.isArray(parsed.user.customPassions)) parsed.user.customPassions = [];
    if (!Array.isArray(parsed.user.following)) parsed.user.following = [];
    if (!Array.isArray(parsed.user.seenNotifIds)) parsed.user.seenNotifIds = [];
    if (!parsed.user.passionSignals || typeof parsed.user.passionSignals !== "object"
        || Array.isArray(parsed.user.passionSignals)) parsed.user.passionSignals = {};
    // Journal des changements de passion (quota, 2026-09-02). Normalisé ICI en
    // plus de `journalPassions()` (app-06) : un état antérieur au lot, un blob
    // `user_state` tronqué ou un tableau là où on attend un objet sont des
    // entrées NORMALES. Un objet vide vaut « aucun changement consommé » — un
    // compte existant ne se voit donc pas facturer un quota rétroactif.
    if (!parsed.user.passionChanges || typeof parsed.user.passionChanges !== "object"
        || Array.isArray(parsed.user.passionChanges)) parsed.user.passionChanges = { entries: [] };
    if (!Array.isArray(parsed.user.passionChanges.entries)) parsed.user.passionChanges.entries = [];
    if (!Array.isArray(parsed.selectedFeedPassions)) parsed.selectedFeedPassions = [];
    // Vue du Fil (ADR-010). Toute valeur inconnue — et tout état antérieur, qui
    // n'a pas cette clé — retombe sur « accueil » : c'est la vue par défaut, et
    // celle qui montre le plus de contenu. Elle remplace l'ancienne bascule
    // `_showFollowingFeed`, qui n'était persistée nulle part et repartait donc à
    // `false` à chaque ouverture : suivre quelqu'un n'avait aucun effet durable.
    if (parsed.feedView !== "accueil" && parsed.feedView !== "suivis") parsed.feedView = "accueil";
    // ⚠️ MIGRATION de la vue exclusive vers la sélection additive.
    // Les deux anciennes vues incluaient les comptes suivis — « Accueil » comme
    // union, « Suivis » comme seule source. Les deux se migrent donc en
    // « Suivis coché », et c'est ce qui préserve l'acquis d'ADR-010 : suivre
    // quelqu'un garde un effet observable et durable, sans bascule à réarmer.
    // Ce qui change : les passions ne sont plus éteintes par « Suivis ».
    if (typeof parsed.feedFollowingOn !== "boolean") parsed.feedFollowingOn = true;
    if (!Array.isArray(parsed.feedIntents)) parsed.feedIntents = [];
    parsed.feedIntents = parsed.feedIntents.filter(function (i) {
      return FEED_INTENT_SOURCES.indexOf(i) > -1;
    });
    if (typeof parsed.feedMoodsTouched !== "boolean") parsed.feedMoodsTouched = false;
    if (typeof parsed.feedInterestsMigrated !== "boolean") parsed.feedInterestsMigrated = false;
    if (!parsed.hintsVus || typeof parsed.hintsVus !== "object") parsed.hintsVus = {};
    // ✅ SÉCURITÉ: Initialiser supabasePosts s'il n'existe pas
    if (!Array.isArray(parsed.supabasePosts)) parsed.supabasePosts = [];
    // Même garde pour userPosts, qui manquait à cette liste : renderMainProfile
    // lit `state.userPosts.length` SANS garde, et l'écran Profil entier explose
    // sur un état qui aurait perdu cette clé. Rencontré le 2026-08-23 sur un état
    // de test partiel ; un état réel la porte toujours, mais rien ne le garantit.
    if (!Array.isArray(parsed.userPosts)) parsed.userPosts = [];
    // Suppressions déjà faites : même garde. Un état ancien n'a pas la clé, et
    // `postsSupprimes()` la recrée — mais la poser ici évite qu'un chemin de
    // lecture pure (rendu) ait à muter l'état pour exister.
    if (!Array.isArray(parsed.deletedPostIds)) parsed.deletedPostIds = [];
    // Dédup inconditionnelle des profils-passion par passion (clé métier).
    // Nettoie tout état corrompu accumulé avant le fix, quel que soit le chemin
    // de sync (merge ou non). Un utilisateur ne peut avoir qu'un profil par passion.
    if (Array.isArray(parsed.user && parsed.user.profiles)) {
      const seenP = new Set();
      parsed.user.profiles = parsed.user.profiles.filter(function(p) {
        if (!p || !p.passion || seenP.has(p.passion)) return false;
        seenP.add(p.passion);
        // Répare les photoUrl corrompues par l'ancien bug supaUploadMedia
        // (la chaîne "photo" au lieu d'une URL) : seul http(s) est valide.
        if (p.photoUrl && String(p.photoUrl).indexOf("http") !== 0) p.photoUrl = null;
        return true;
      });
    }
    return parsed;
  } catch (e) {
    return defaultState();
  }
}

// Construit une copie « allégée » de l'état : sans le seed (reconstruit au load)
// ni le base64 média (les médias vivent dans Supabase Storage, on ne garde que
// les URLs). Partagé par la sauvegarde locale ET la sync cross-appareil.
function _leanState() {
  const lean = { ...state };
  lean.seed = null; // rebuilt at load
  const stripData = (v) => (typeof v === "string" && v.indexOf("data:") === 0) ? null : v;
  if (Array.isArray(lean.userPosts)) {
    lean.userPosts = lean.userPosts.map((p) => {
      const c = { ...p, image: stripData(p.image), video: stripData(p.video), audio: stripData(p.audio), cover: stripData(p.cover) };
      // La pagination d'une discussion est un état de SESSION (curseur serveur,
      // page chargée) : persistée, elle réinjectait au démarrage suivant une
      // liste périmée par-dessus les aperçus frais du fil (contre-revue).
      delete c._commentsSuite;
      delete c._commentsPagine;
      if (Array.isArray(p.steps)) {
        c.steps = p.steps.map((s) => ({ ...s, photo: stripData(s.photo), video: stripData(s.video), audio: stripData(s.audio) }));
      }
      return c;
    });
  }
  return lean;
}

let _saveStateTimer = null;
function _writeStateNow() {
  _saveStateTimer = null;
  try {
    // ⚠️ Ne JAMAIS persister de base64 média dans localStorage (quota ~5 Mo).
    localStorage.setItem(STATE_KEY, JSON.stringify(_leanState()));
  } catch (e) {
    console.warn("Save failed:", e);
  }
}

// Débouncé (250 ms) : saveState() est appelé en rafale (~80 sites — like, réaction,
// navigation…) et chaque appel refaisait un JSON.stringify SYNCHRONE de tout l'état
// → jank sur mobile. Le flush est garanti par pagehide/beforeunload (saveStateNow),
// qui couvrent aussi tous les location.reload().
// Verrou de déconnexion. Entre la purge et le location.reload() il s'écoule 1,2 s
// pendant lesquelles l'application TOURNE ENCORE avec l'état du compte sortant en
// mémoire : n'importe quel saveState(), n'importe quel flush pagehide, réécrivait
// ce que la purge venait d'effacer. discardPendingStateSave() ne désamorçait que le
// timer déjà armé — il ne pouvait rien contre une NOUVELLE écriture, ni contre le
// beacon d'état ajouté depuis. Une fois ce verrou posé, plus rien ne s'écrit.
let _accountPurged = false;
// Ce verrou est propre à l'onglet (audit du 2026-11-06, A-07). Une déconnexion dans l'onglet 1 laissait
// l'onglet 2 réécrire l'état et les conversations du compte quitté, y compris sous le compte suivant, puis
// les pousser dans SON `user_state`. `storage` ne se déclenche que dans les AUTRES onglets. Le verrou
// d'abord, le rechargement ensuite : un onglet gelé peut écrire à son réveil.
function _surveillerAutresOnglets() {
  if (window._autresOngletsSurveilles) return;
  window._autresOngletsSurveilles = true;
  function couper() {
    _accountPurged = true;
    try { passioMediaProteges.invalider(); } catch (_) {}
    try { discardPendingStateSave(); } catch (err) {}
    // Le lien de récupération est à usage unique et son fragment est consommé : recharger ici perdrait le
    // formulaire. Le verrou reste posé, et ce parcours recharge lui-même après le changement.
    if (window._recuperationMotDePasse === true) return;
    try { annoncerRechargement(); } catch (err) {}
    setTimeout(function () { location.reload(); }, 0);
  }
  window.addEventListener("storage", function (e) {
    try { if (e.storageArea && e.storageArea !== localStorage) return; } catch (err) { return; }
    var sortie = e.key === null || (e.key === STATE_KEY && e.newValue === null);
    var autre = e.key === "passio_uid" && !!e.newValue && !!MY_UID && e.newValue !== MY_UID;
    if (sortie || autre) couper();
  });
  // Un onglet restauré du cache de navigation a manqué l'événement `storage`.
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    try {
      var u = localStorage.getItem("passio_uid");
      if (MY_UID && u && u !== MY_UID) couper();
    } catch (err) {}
  });
}

// ⚠️ « LA PAGE VA ÊTRE RECHARGÉE » SE DIT AVANT LE MOINDRE APPEL RÉSEAU (2026-09-18).
// Mesuré en production : bouton « Se reconnecter » du bandeau « Session expirée »
// → `doLogout("signin")` → `location.reload()` 1,2 s plus tard. Sur iOS, un
// rechargement DÉCIDÉ PAR L'APPLICATION coupe les requêtes en vol AVANT
// `pagehide` : à l'instant de l'échec la page se dit encore visible et en ligne,
// et un GET /posts de rafraîchissement du fil atterrissait en `severity: "error"`
// au centre de pilotage — même famille que « newestWorker is null » et que la
// preuve `unloading` du 2026-09-16, qui, elle, n'arrive qu'à `pagehide`.
// Une seule autorité, lue par telemetry.js (classement transitoire, jamais un
// silence : le fait reste écrit en `status: "error"`) et par les
// rafraîchissements du fil (app-08), qui s'abstiennent : la page part, une
// requête lancée maintenant serait perdue. Posé, jamais levé : la seule sortie
// est le rechargement lui-même, et un contexte JS neuf repart à `false`.
function annoncerRechargement() {
  try { window._rechargementImminent = true; } catch (e) {}
}
function rechargementImminent() {
  try { return window._rechargementImminent === true; } catch (e) { return false; }
}
window.rechargementImminent = rechargementImminent;

// Ce qu'une mise à jour silencieuse doit attendre, lu par js/pwa-detect.js : un envoi
// dont le média n'existe qu'en mémoire, et le temps de lire un média qu'on vient de
// produire. Fiche : docs/journal/social-messagerie.md (2026-11-04).
// Rend la fin de l'envoi, appelable plusieurs fois sans fausser le compte.
function _envoiCommence() {
  window._envoisEnCours = (window._envoisEnCours || 0) + 1;
  window._envoiLanceA = performance.now();
  var fini = false;
  return function () {
    if (fini) return;
    fini = true;
    window._envoisEnCours--;
  };
}
function _mediaEnPreparation() { window._mediaPrepareA = performance.now(); }

function saveState() {
  if (_accountPurged) return;
  clearTimeout(_saveStateTimer);
  _saveStateTimer = setTimeout(_writeStateNow, 250);
  // Réplique l'état personnel vers Supabase (debounced) → retrouvable sur tout
  // appareil. Ignoré pendant l'hydratation (évite la boucle) et hors session.
  try { if (!window._hydratingState) _scheduleStateSync(); } catch (e) {}
  // Ordinateur en colonnes (2026-12-30) : les cartes des colonnes lisent `state`
  // (abonnements, demandes, blocages, publications, réponses aux sorties) et
  // rien ne les repeignait quand il changeait sans que le fil bouge — un
  // abonnement ne repeint que ses boutons, et la personne qu'on venait de suivre
  // restait proposée « à découvrir ». Tout changement d'état finit par un
  // enregistrement (geste, verdict du serveur, retour arrière, lecture en base) :
  // c'est d'ici qu'elles suivent, plutôt que d'un crochet par chemin d'écriture.
  // Inerte sous 1024 px et sous coupure : `rafraichir` y sort à la première ligne.
  try { if (window.PassioOrdinateur) window.PassioOrdinateur.rafraichir(); } catch (e) {}
}

// Sauvegarde immédiate (fermeture/rechargement de page, actions critiques).
function saveStateNow() {
  if (_accountPurged) return;
  clearTimeout(_saveStateTimer);
  _writeStateNow();
  try { if (!window._hydratingState) _scheduleStateSync(); } catch (e) {}
  try { if (window.PassioOrdinateur) window.PassioOrdinateur.rafraichir(); } catch (e) {}   // voir `saveState`
}
window.addEventListener("pagehide", function () { if (!_accountPurged && _saveStateTimer) _writeStateNow(); });
window.addEventListener("beforeunload", function () { if (!_accountPurged && _saveStateTimer) _writeStateNow(); });

// ⚠️ À appeler AVANT tout removeItem(STATE_KEY) volontaire (logout, reset,
// suppression de compte) : sinon le flush pagehide/beforeunload ressusciterait
// l'état qu'on vient d'effacer au moment du location.reload().
function discardPendingStateSave() {
  clearTimeout(_saveStateTimer);
  _saveStateTimer = null;
}

// ════════════════════════════════════════════════════════════════════════
// SYNCHRONISATION CROSS-APPAREIL — état personnel du compte (table user_state)
// Personas, carnets, passions custom, réglages, brouillons, listes (suivis,
// likés, bloqués, events rejoints…) : tout ce qui n'est PAS déjà dans une table
// partagée (posts/stories/events/messages/notifs). Un blob JSON par compte,
// RLS owner-only. « Last write wins » via updated_at.
// ════════════════════════════════════════════════════════════════════════

// Tranche d'état à répliquer : l'état allégé SAUF ce qui est rechargé du serveur
// (le seed local et les posts réseau supabasePosts).
function _syncableState() {
  const s = _leanState();
  delete s.seed;
  delete s.supabasePosts;
  // ADR-009 : ne jamais REPROPAGER une clé d'économie interne lue d'un ancien
  // état — sinon ce client remettrait en circulation ce qu'il vient de retirer.
  // ⚠️ `_leanState()` est une copie SUPERFICIELLE : `s.user` est le MÊME objet
  // que `state.user`. On le dédouble avant de filtrer, sinon cette fonction
  // d'ENVOI muterait l'état vivant de l'application — un effet de bord qu'un
  // lecteur de `_syncableState` n'a aucune raison d'attendre.
  if (s.user && typeof s.user === "object") s.user = Object.assign({}, s.user);
  if (Array.isArray(s.user && s.user.profiles)) s.user.profiles = s.user.profiles.map(function (p) {
    return (p && typeof p === "object") ? Object.assign({}, p) : p;
  });
  stripLegacyEconomy(s);
  // Le « focus » d'un rail de passions ou des envies (appui long, app-06) est une mémoire de
  // CET appareil : synchronisée, elle survivrait sur un autre appareil à une
  // sélection qu'il n'a jamais vue (l'hydratation n'efface pas une clé absente).
  delete s.feedFocus;
  delete s.feedIntentFocus;
  if (s.user && typeof s.user === "object") delete s.user.profilePassionFocus;
  // Strip base64 photos from passion profiles : les images base64 peuvent dépasser
  // la limite de payload Supabase (~1 Mo) et bloquer TOUS les appels supaSaveUserState.
  // La photo reste dans localStorage (s.user n'est pas modifié en mémoire) ; seule
  // la copie envoyée au serveur est expurgée. L'URL Storage (prof.photoUrl) elle,
  // est conservée pour la synchronisation cross-appareil.
  const _isB64 = function (v) { return v && typeof v === "string" && v.indexOf("data:") === 0; };

  // ⚠️ Le même traitement pour les photos du COMPTE (s.user.general), qui étaient
  // passées au travers : l'expurgation ci-dessous ne couvrait que les profils
  // passion. Mesuré en prod le 2026-08-16 — un compte portait 4 705 kB de base64
  // dans son état (avatarPhoto 2 352 kB + coverPhoto 2 352 kB), soit 99,7 % du
  // blob, renvoyé à CHAQUE synchronisation. Conséquence sur `user_state`, le
  // 2ᵉ endpoint le plus appelé : p95 = 2 844 ms et un maximum à 43 secondes.
  //
  // La photo reste intacte en mémoire et dans localStorage : seule la copie
  // envoyée au serveur est expurgée. L'URL Storage, elle, part normalement —
  // c'est elle qui porte la synchronisation cross-appareil (profiles.avatar_url).
  if (s.user && s.user.general && (_isB64(s.user.general.avatarPhoto) || _isB64(s.user.general.coverPhoto))) {
    const g = Object.assign({}, s.user.general);
    if (_isB64(g.avatarPhoto)) g.avatarPhoto = null;
    if (_isB64(g.coverPhoto)) g.coverPhoto = null;
    s.user = Object.assign({}, s.user, { general: g });
  }

  if (s.user && Array.isArray(s.user.profiles)) {
    s.user = {
      ...s.user,
      profiles: s.user.profiles.map(function(p) {
        // Idem pour la photo de FOND du profil passion (p.coverPhoto) : seule
        // l'URL Storage (p.coverUrl) part au serveur.
        if (_isB64(p.photo) || _isB64(p.coverPhoto)) {
          const c = Object.assign({}, p);
          if (_isB64(c.photo)) c.photo = null;
          if (_isB64(c.coverPhoto)) c.coverPhoto = null;
          return c;
        }
        return p;
      })
    };
  }
  return s;
}

// ══════════════════════════════════════════════════════════════════════════
// UNE ÉCRITURE DÉJÀ FAITE N'EST PAS UN ÉCHEC (2026-11-06, consigne §16 ②)
// ──────────────────────────────────────────────────────────────────────────
// Un envoi part, la ligne est écrite, la RÉPONSE se perd (réseau coupé, page
// en veille). La file renvoie le même identifiant : le serveur répond 23505.
// Jusqu'ici le message (ou le commentaire) restait « ⚠️ non envoyé » et
// repartait en file à chaque démarrage, POUR TOUJOURS — alors qu'il était en
// base et lu par le destinataire. La règle : on ne conclut « déjà écrit » que
// sur une PREUVE, en deux temps :
//   ① le conflit porte sur la CLÉ PRIMAIRE de la table (le message PostgreSQL
//      nomme `<table>_pkey`, ou son détail « Key (id)=… ») — jamais un
//      « duplicate » vague, qu'une autre contrainte d'unicité produirait ;
//   ② la ligne relue par son identifiant porte bien l'AUTEUR qui l'envoie.
// Une relecture impossible ne prouve rien : l'appelant garde son échec.
function _conflitClePrimaire(e, table) {
  if (!e || String(e.code) !== "23505" || !table) return false;
  var msg = String(e.message || ""), det = String(e.details || "");
  var pk = new RegExp("\\b" + String(table).replace(/[^a-z0-9_]/gi, "") + "_pkey\\b", "i");
  return pk.test(msg) || pk.test(det) || /Key\s*\(\s*id\s*\)/i.test(det);
}
async function _ligneDejaEnBase(table, id, colonneAuteur, auteur) {
  if (typeof supa === "undefined" || !supa || !table || !id || !colonneAuteur || !auteur) return false;
  try {
    var r = await supa.from(table).select(colonneAuteur).eq("id", id).maybeSingle();
    return !!(r && !r.error && r.data && String(r.data[colonneAuteur]) === String(auteur));
  } catch (e) {
    // Sûr (l'appelant garde son échec) mais jamais muet : une ReferenceError ou un
    // changement du SDK éteindrait le rapprochement sans laisser de trace.
    try { if (typeof diagLog === "function") diagLog("preuve_ecriture_illisible " + String((e && e.message) || e).slice(0, 80)); } catch (_) {}
    return false;
  }
}

// Le CODE FERMÉ d'un échec d'écriture, pour le flux d'action (contrats-actions.js) :
//  · « reseau » : l'appareil n'a pas joint le serveur (estEchecReseau) — compté à
//    part au pilotage, jamais comme un défaut du serveur ;
//  · « limite » : le limiteur anti-abus du serveur (`rate_limit_insert`, P0001,
//    sur presque toutes les tables d'écriture) — un refus LÉGITIME ;
//  · null : garder le code de la base (42501, 23514…), qui nomme la cause.
function _codeEchecEcriture(e) {
  try {
    if (!e) return null;
    if (typeof estEchecReseau === "function" && estEchecReseau(e)) return "reseau";
    if (String(e.code) === "P0001" && /rate limit/i.test(String(e.message || ""))) return "limite";
  } catch (_) {}
  return null;
}


// ---- VERDICT D'UNE ÉCRITURE SUPABASE ----
// Deux pièges se cumulent et se ressemblent à l'œil nu :
//  ① le SDK ne LÈVE PAS sur un refus RLS — il renvoie { error }. Un `await` dont
//    personne ne lit le retour rend l'échec invisible ;
//  ② un UPDATE/DELETE que la policy filtre renvoie { data: [], error: null }.
//    « Aucune erreur » n'est donc PAS « c'est fait » : la ligne peut exister et
//    être restée intacte. Il faut demander `.select()` et COMPTER les lignes.
// `expectRows` : mettre à true quand zéro ligne touchée signifie l'échec (on
// modifie une ligne censée exister). `dupOk` : un 23505 signifie que l'état voulu
// est déjà atteint — succès, sauf si l'intention portait sur le CONTENU de la ligne.
function _writeVerdict(res, opts) {
  opts = opts || {};
  const label = opts.label || "écriture";
  const err = res && res.error;
  if (err) {
    if (opts.dupOk && String(err.code) === "23505") return { ok: true, error: null, rows: 0 };
    const msg = err.message || String(err);
    console.warn(label + " : " + msg);
    try { if (typeof diagLog === "function") diagLog(label + " KO: " + msg); } catch (_e) {}
    return { ok: false, error: err, rows: 0 };
  }
  const rows = (res && Array.isArray(res.data)) ? res.data.length : null;
  if (opts.expectRows && rows === 0) {
    const m = label + " : 0 ligne touchée (policy RLS, ou ligne déjà absente)";
    console.warn(m);
    try { if (typeof diagLog === "function") diagLog(m); } catch (_e) {}
    return { ok: false, error: { message: "0 ligne touchée" }, rows: 0 };
  }
  return { ok: true, error: null, rows: rows };
}

// ══════════════════════════════════════════════════════════════════════════
// UN APPAREIL VIDÉ N'ÉCRASE JAMAIS LE COMPTE QU'IL VIENT D'ADOPTER
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ DÉFAUT CRÉÉ PAR LA PURGE ELLE-MÊME (2026-09-02, revue adversariale, second
// constat bloquant). La séquence, entièrement plausible :
//   ① `adopterCompteConnecte` purge l'état local et recharge ;
//   ② au démarrage, `supaLoadUserState` tente de lire `user_state`… et échoue
//      (réseau coupé, 5xx, jeton pas encore rafraîchi). Elle `console.warn` et
//      rend `false` — l'état du compte n'est PAS restauré ;
//   ③ `boot()` continue, pose `state.onboarded = true` ;
//   ④ la première `saveState()` venue arme la synchronisation, qui POSTe l'état
//      VIDE dans `user_state` — et le compte est effacé, sur tous ses appareils.
// Avant la purge, ce chemin n'existait pas : l'état local n'était jamais vide.
// C'est donc à la purge d'apporter sa propre garde.
//
// Deux conditions, chacune suffisante pour interdire toute écriture d'état :
//
//  ① LA RESTAURATION N'EST PAS CONFIRMÉE. Le drapeau est posé par l'adoption,
//     PERSISTÉ (il doit survivre au rechargement qu'elle déclenche), et levé par
//     `supaLoadUserState` au premier verdict RÉUSSI — y compris « ce compte n'a
//     pas encore de ligne », qui est une réponse, pas un échec.
//
//  ② L'ÉTAT LOCAL N'APPARTIENT PAS AU COMPTE CONNECTÉ. `_uidProprietaireEtat`
//     est l'identité que l'état portait à l'ouverture de la page ; tant qu'elle
//     diffère de `MY_UID`, pousser reviendrait à donner au compte l'état de
//     quelqu'un d'autre. C'est ce qui protège le parcours « mot de passe
//     oublié », où l'adoption est volontairement différée jusqu'au changement
//     effectif du mot de passe (`_showPasswordRecoveryUI`).
//
// ⚠️ ELLE NE BLOQUE QUE L'ÉCRITURE D'ÉTAT. Les lectures, le rendu et toutes les
// autres tables continuent normalement — refuser de pousser n'est pas se figer.
const CLE_RESTAURATION_REQUISE = "passio_restauration_requise";

function _exigerRestaurationAvantEcriture(uidCompte) {
  try { localStorage.setItem(CLE_RESTAURATION_REQUISE, uidCompte); } catch (e) {}
}

function _restaurationConfirmee(compteLu) {
  if (!compteLu || MY_UID !== compteLu || _accountPurged) return;
  let attendu = null;
  try { attendu = localStorage.getItem(CLE_RESTAURATION_REQUISE); } catch (e) {}
  if (attendu !== compteLu) return;
  try { localStorage.removeItem(CLE_RESTAURATION_REQUISE); } catch (e) {}
  // La reprise des choix d'invité est indépendante des aides à la navigation.
  try {
    if (window.PassioFirstRun && PassioFirstRun.apresRestauration)
      PassioFirstRun.apresRestauration(compteLu);
  } catch (e) {}
}

function _peutPousserEtat() {
  // ⓪ session expirée (UXO-02) : le compte est joignable en LECTURE seulement
  if (sessionExpiree()) return false;
  // ⓪ bis suppression du compte en cours (SUP-10, 2026-09-15) : la purge
  // serveur RELIT après avoir effacé — un état repoussé pendant qu'elle tourne
  // devient un « reste », et le compte n'est pas supprimé (mesuré en CI sur le
  // staging : `user_state:user_id=1`, une fois sur deux).
  if (window._suppressionEnCours === true) return false;
  // ① restauration en attente pour CE compte
  try {
    const attendu = localStorage.getItem(CLE_RESTAURATION_REQUISE);
    if (attendu && typeof MY_UID !== "undefined" && attendu === MY_UID) return false;
  } catch (e) {}
  // ② l'état local appartient à quelqu'un d'autre
  try {
    if (typeof MY_UID !== "undefined" && MY_UID && RE_UID_COMPTE.test(MY_UID)
        && _uidProprietaireEtat && _uidProprietaireEtat !== MY_UID) return false;
  } catch (e) {}
  return true;
}
window._peutPousserEtat = _peutPousserEtat;
window._exigerRestaurationAvantEcriture = _exigerRestaurationAvantEcriture;

// ──────────────────────────────────────────────────────────────────────────
// UN IDENTIFIANT FABRIQUÉ N'A AUCUNE LIGNE `user_state`, ET N'EN AURA JAMAIS
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — `getMyUserId()` (app-08)
// fabrique un `u_<aléatoire>` pour tout visiteur, et l'écrit dans
// `localStorage.passio_uid`. Les gardes des trois chemins d'écriture d'état
// (`supaSaveUserState`, le beacon de `pagehide`, le rejeu de la file) ne
// testaient que `!MY_UID` : elles laissaient donc passer ce placeholder, et le
// client POSTait l'état d'un visiteur dans une table dont les quatre policies
// exigent `auth.uid()` — une porte fermée exprès, à laquelle on frappait à
// chaque `saveState()` sans compte.
//
// Mesuré en production sur 14 jours (2026-09-13, `telemetry_events`) :
// 261 × `POST /rest/v1/user_state` → 401 sur 101 sessions, **0 uuid d'auth**
// dans ces sessions (`telemetry.js` ne transmet un `user_id` que pour un uuid
// d'auth — ce zéro est la preuve, pas un détail). La table porte 86 lignes,
// toutes en uuid.
// ⚠️ 401 ET NON 403 : PostgREST rend 403 sur un 42501 quand un compte est
// authentifié, 401 quand le rôle est ANONYME. Le code d'abord : la policy est
// juste, c'est l'appel client qui ne devait pas partir (même famille que le
// 401 sur `events`/`event_attendees` du 2026-09-12, `_compteAuthReel`, app-08).
// ⚠️ ET LE DÉFAUT S'AMPLIFIAIT TOUT SEUL : le 401 mettait le blob en file
// (`passio_pending_user_state_u_xxx`), que `_flushPendingUserState` rejouait à
// CHAQUE démarrage — PATCH 200 (zéro ligne), SELECT, INSERT 401 — d'où 87 des
// 101 sessions avec ce rejeu. Aucune conséquence à l'écran (un visiteur n'a
// pas d'état de compte à synchroniser) : du bruit pur dans le tableau de bord
// qui sert à voir les vrais défauts.
//
// ⚠️ UN SEUL POINT DE DÉCISION pour les QUATRE chemins (armement du debounce,
// envoi, beacon, rejeu) : poser la garde à chaque appelant, c'est laisser le
// prochain l'oublier. Seul un uuid Supabase prouve un compte ; `null` (entre
// `onbSkipAuth` et son retour) échoue au même test, la sémantique d'avant est
// conservée. Portée ICI plutôt que déléguée à `_compteAuthReel` (app-08) :
// le beacon tire dans `pagehide`, et ce fichier ne doit dépendre de rien qui
// se charge après lui.
function _uidEstUnCompte() {
  try { return typeof MY_UID === "string" && RE_UID_COMPTE.test(MY_UID); }
  catch (e) { return false; }
}
window._uidEstUnCompte = _uidEstUnCompte;

// ═══════════════════════════════════════════════════════════════════════════
// CAPACITÉ — UN VISITEUR NE TIENT PAS DE CONNEXION TEMPS RÉEL (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// MESURÉ sur la page Usage du forfait Pro : `Realtime Concurrent Peak
// Connections` = 84 / 500. C'est le quota le plus PROCHE, et il ne compte ni
// des canaux ni des messages : **il compte des CLIENTS**. supabase-js
// multiplexe tous les canaux d'un client sur UN SEUL WebSocket, donc
// « 500 connexions » veut dire « 500 personnes dont l'onglet est ouvert ».
//
// ⚠️ ET 97,9 % DE CES PERSONNES N'ONT PAS DE COMPTE. Mesuré en production sur
// 7 jours (`telemetry_events`, sessions distinctes) : 2 546 sessions sans
// compte sur 2 600. Chacune ouvrait pourtant sa connexion, parce que
// `supaSubscribe` créait `realtime:db` SANS CONDITION et que la policy de ce
// canal est ouverte à `anon`.
//
// ⚠️ CE QUE LE VISITEUR PERD EST RÉEL, ET IL FAUT LE DIRE : la première
// rédaction écrivait « rien qu'il puisse recevoir », **c'est faux**, et un
// verrou n'aurait jamais pu le démentir. Comptées une par une dans
// `_creerCanalDb`, les treize liaisons de `realtime:db` se partagent en
// **QUATRE qui ne le concernent pas** — `conv_members` et `notifications`
// filtrées sur son identifiant, qui n'existe pas côté serveur, plus
// `conv_messages` et `conv_reads` que la RLS ne lui livrera jamais — et **NEUF
// qui portent du contenu PUBLIC qu'il reçoit très bien** : `posts` INSERT,
// `post_likes` (INSERT et DELETE), `post_comments`, `event_comments`,
// `comment_interactions` (INSERT et DELETE), `video_lives`, `profiles` UPDATE.
// ⚠️ Ces deux nombres ont d'abord été écrits « sept et six », de mémoire : un
// inventaire qu'on n'a pas compté est une affirmation, pas une mesure.
// Ce qu'il perd, c'est donc le RAFRAÎCHISSEMENT VIF du public : une publication
// qui apparaît seule, un compteur de j'aime qui monte, une bulle « 🔴 LIVE ».
//
// ⚠️ CE QUI LE COMPENSE EST NOMMÉ, ET C'EST LE COUPLAGE DU LOT : les deux
// filets (le fil dans app-08, les lives dans app-05) restent à 60 s pour lui au
// lieu de reculer jusqu'à 5 min, parce qu'ils sont devenus **son seul chemin**
// (`seulChemin`). Le marché est donc « 60 s de latence sur du contenu public
// contre 97,9 % d'un quota de 500 » — exactement la latence qu'un compte subit
// déjà quand son canal décroche. Sans ce couplage, le lot aurait « réussi » en
// figeant le fil cinq minutes chez presque tout le monde.
// ⚠️ DEPUIS LE 2026-11-09, CE MARCHÉ VAUT POUR TOUT LE MONDE : `posts`,
// `profiles` et `video_lives` ne sont plus poussés à personne, comptes compris
// (`postgres_changes` hors du contenu public, app-08 « 📴 ») — le filet est le
// seul chemin du fil pour chacun, d'où `filetEstLeSeulChemin` ci-dessous.
//
// ⚠️ CE N'EST PAS UN PROBLÈME DE NOMBRE DE CANAUX, et s'en prendre aux canaux
// n'aurait rien donné : les canaux d'un client partagent la MÊME connexion. Le
// seul levier est le nombre de CLIENTS connectés, pas le nombre d'abonnements
// par client. (Au repos un visiteur en ouvrait DEUX, pas trois : `ring:<uid>`
// est déjà gardé par `admissionCompteReel` depuis la sonde du 2026-09-11.)
//
// ⚠️ LA FORME DE L'IDENTIFIANT SUFFIT, et c'est voulu : `getMyUserId()`
// fabrique un `u_<aléatoire>` pour tout visiteur. On ne lit pas le jeton du
// SDK ici — app-02 ne doit dépendre de rien de chargé après lui (même raison
// que `_uidEstUnCompte` contre `_compteAuthReel`, fiche du 2026-09-13). Un
// compte dont la session a expiré garde donc sa connexion : c'est le bon sens
// de l'échec, il RECEVRA ses messages dès que le jeton se rafraîchit, et il
// n'est pas la masse qu'on cherche à écarter.
//
// ⚠️ SEULE AUTORITÉ de « dois-je ouvrir la connexion ? » (`supaSubscribe`, les
// portes de canal, `_filsRtPossible`). Le filet du fil la lisait aussi (« suis-je
// le seul chemin ? ») jusqu'au 2026-11-09 : sans contenu public en temps réel,
// il est le seul chemin de tout le monde (`filetEstLeSeulChemin`).
//
// ⚠️ ELLE ÉCHOUE **OUVERT**, comme ses deux appelants. Ils la lisent par
// `typeof … === "function" && !connexionTempsReelAutorisee()` : autorité
// absente, la connexion s'ouvre. Un `catch` qui refuserait irait donc dans le
// sens INVERSE du câblage, et couperait le temps réel d'un vrai compte pour une
// cause que personne ne pourrait nommer. `_uidEstUnCompte` porte déjà son
// propre `catch` et ne peut pas lever ; ce chemin est une impossibilité, et on
// la TRACE plutôt que de la trancher en silence (même jurisprudence que
// `requireAdmission`, qui double une frontière et échoue ouvert).
function connexionTempsReelAutorisee() {
  try { return _uidEstUnCompte(); }
  catch (e) {
    try { diagLog("rt_autorite_illisible " + (e && e.message)); } catch (_e) {}
    return true;
  }
}
window.connexionTempsReelAutorisee = connexionTempsReelAutorisee;

// ⚠️ ET LE COUPLAGE A UN COÛT QUE LA PREMIÈRE RÉDACTION NE COMPTAIT PAS.
// Elle écrivait le marché à UN SEUL terme — « 60 s de latence contre 97,9 %
// d'un quota de 500 » — en taisant ce qu'on paie en face. Mesuré : un tour du
// filet du fil, c'est **QUATRE** requêtes (`posts`, puis les lots
// `post_likes`, `post_comments`, `comment_interactions`), et le filet tourne
// pour TOUT LE MONDE. `seulChemin` vrai en permanence, c'est donc 4 req/min
// par onglet visiteur au lieu de 4 req/5 min : **×5, en régime permanent, chez
// les 98 % de sessions que le lot prétend soulager** — et c'est très
// exactement `supaLoadPosts()` à 60 s que la fiche « amplification » de la
// veille désigne comme le poste dominant de la base (un balayage de `profiles`
// par ligne évaluée, via la policy SELECT de `posts`). Le lot aurait restauré
// pour 98 % des onglets ce que la veille venait de réduire.
// ⚠️ ET L'EGRESS EST LE SECOND MUR (×6,8, quasi à égalité avec les 500
// connexions) : on aurait poussé sur le mur voisin pour soulager le premier.
//
// ⚠️ D'OÙ LA BORNE, ET ELLE EST PRÉCISE : le filet n'est « le seul chemin »
// que **pendant qu'on REGARDE le fil**. Ailleurs (Messages, Profil, Explorer,
// Rencontrer) sa fraîcheur n'est visible nulle part, et il recule normalement ;
// `goTo("feed")` le réveille au retour, donc on ne sert jamais du périmé.
// L'onglet masqué est déjà couvert par `filetProchainPas` lui-même.
// ⚠️ UNE SEULE AUTORITÉ POUR LES DEUX FILETS : le fil (app-08) et les lives
// (app-05) — dont les bulles « 🔴 LIVE » vivent dans la barre de stories DU
// FIL, donc la même condition. Deux copies d'une même politique finissent
// toujours par diverger sur celle qu'on oublie.
// ⚠️ DEPUIS LE 2026-11-09, PLUS AUCUN TERME DE TEMPS RÉEL : les publications et
// les lives ne sont plus poussés à personne (app-08 « 📴 »), un compte comme un
// visiteur. Les deux termes d'avant — « pas de compte » et « socket au repos »
// (2026-09-21) — disaient « pas de temps réel POUR LUI » ; il n'y en a plus pour
// personne, donc le filet est le seul chemin de quiconque REGARDE le fil, et
// seulement de lui. La borne « fil à l'écran » reste le cœur du marché.
function filetEstLeSeulChemin() {
  try {
    const feed = document.getElementById("screen-feed");
    return !!(feed && feed.classList.contains("active"));
  } catch (e) { return false; }
}
window.filetEstLeSeulChemin = filetEstLeSeulChemin;

// LA CADENCE DE RELECTURE D'UNE DISCUSSION À L'ÉCRAN (2026-11-09) — PURE, même
// forme que `filetProchainPas`. Une discussion ouverte écoute son sujet privé
// `fil:<id>` (app-08) ; quand ce sujet est EN PANNE (délai dépassé, canal
// fermé), elle se relit : 5 s tant qu'elle bouge — « un commentaire d'autrui
// apparaît en quelques secondes » —, ×1,5 à chaque tour sans changement,
// plafond 30 s. `vivant` (un changement, une erreur) rend la cadence vive.
// Bornée à la discussion affichée et à une page visible (app-08) : le coût
// suit ceux qui regardent une discussion, jamais le nombre de connectés.
const DISCUSSION_RELECTURE_MIN_MS = 5000;
const DISCUSSION_RELECTURE_MAX_MS = 30000;
function discussionRelectureProchainPas(pasActuel, vivant) {
  var pas = Number(pasActuel);
  if (!isFinite(pas) || pas < DISCUSSION_RELECTURE_MIN_MS) pas = DISCUSSION_RELECTURE_MIN_MS;
  if (vivant) return DISCUSSION_RELECTURE_MIN_MS;
  return Math.min(DISCUSSION_RELECTURE_MAX_MS, Math.round(pas * 1.5));
}
window.discussionRelectureProchainPas = discussionRelectureProchainPas;

// ═══════════════════════════════════════════════════════════════════════════
// UXO-02 — MODE « SESSION EXPIRÉE » : le compte est là, la session ne l'est pas
// (contre-revue Astra, 2026-09-15)
// ──────────────────────────────────────────────────────────────────────────
// Un appareil qui PORTE un compte (état local complet, jeton SDK persisté)
// mais dont la session n'est pas retrouvée au démarrage (jeton expiré et
// impossible à rafraîchir : hors ligne, réseau coupé, session révoquée)
// sortait de `boot()` par `showLanding()` — la landing par-dessus un fil
// pourtant complet, et une application INACCESSIBLE hors ligne pour quelqu'un
// qui l'utilise depuis des semaines. Entrer dans le fil « comme si de rien »
// n'était pas possible non plus : `MY_UID` porte l'uuid du compte SANS jeton,
// et chaque écriture d'état repartirait en 401 (la famille refermée le 13/09).
//
// D'où un MODE, posé par `entrerEnSessionExpiree()` (app-08) et lu ICI par
// une seule autorité, `sessionExpiree()` : fil local en lecture, bandeau
// « Se reconnecter », et TOUTE écriture serveur coupée tant que la session
// n'est pas revenue — état (`_peutPousserEtat`, donc `supaSaveUserState` ET
// le beacon), rejeu de la file d'état, files hors-ligne des messages,
// commentaires et suppressions (app-04), portes engageantes
// (`requireAuthentication`, first-run). ⚠️ LES FILES NE SONT PAS VIDÉES : un
// message écrit avant l'expiration partira à la reconnexion, sous le même
// compte — le rejeu en mode expiré l'aurait marqué « échec » (AUTH-06 :
// `_fileProprietaire()` rend `null` sans compte joignable).
// ⚠️ Rien n'est purgé, rien n'est rechargé : la sortie du mode est le retour
// d'une session (`reconnecterSession`, ou `onAuthStateChange` quand le SDK
// rafraîchit seul le jeton au retour du réseau), qui RECHARGE — `boot()`
// reprend alors le chemin normal, hydratation `user_state` comprise.
function sessionExpiree() {
  try { return window._sessionExpiree === true; } catch (e) { return false; }
}
window.sessionExpiree = sessionExpiree;

// Pose le mode « session expirée » EN COURS DE ROUTE, sur la preuve d'un refus
// 401 d'une écriture ENGAGEANTE de la personne (publication), quand `boot()`
// n'a pas pu le poser : `entrerEnSessionExpiree` (app-08) exige un jeton SDK
// PERSISTÉ, et l'appareil mesuré en production le 2026-09-21 (ce poste, compte
// connu dans `passio_uid`, jeton vidé) n'en avait plus. Sans ce mode, le gate
// laissait passer, l'insert partait en 401, la publication passait « offline »
// et le rejeu la renvoyait toutes les 45–90 s : UN clic = CINQ « Action en
// échec » au pilotage. Le gate (`requireAuthentication`), `_peutPousserEtat` et
// le rejeu des publications lisent le drapeau ; le bandeau rouge de la sonde
// reste. ⚠️ Volontairement PAS branché sur la sonde `_sondeServeurReponse` :
// les bancs locaux écrivent en production sous un uuid de banc et reçoivent
// des 401 réels au démarrage — un mode posé là les bloquerait tous.
function poserSessionExpiree(via) {
  if (window._sessionExpiree === true) return false;
  window._sessionExpiree = true;
  _marquerSessionExpiree();
  try { document.documentElement.classList.add("passio-session-expiree"); } catch (e) {}
  try { if (window.tel && tel.action) tel.action("session_expiree_mode", { via: String(via || "refus") }); } catch (e) {}
  try { if (typeof diagLog === "function") diagLog("session expirée (" + via + ") : écritures suspendues jusqu'à la reconnexion"); } catch (e) {}
  return true;
}
window.poserSessionExpiree = poserSessionExpiree;

// ── LA MARQUE QUI SURVIT AU REDÉMARRAGE (audit de stabilisation, suite d'ETAT-02,
// 2026-11-13) ─────────────────────────────────────────────────────────────────
// Une session qui finit EN COURS DE ROUTE (déconnexion faite ailleurs, jeton
// révoqué : `SIGNED_OUT`, ou un 401 sur une publication) pose le mode ci-dessus —
// mais le SDK a déjà RETIRÉ son jeton persisté. Au démarrage suivant,
// `entrerEnSessionExpiree()` (app-08) ne trouvait plus de jeton et rendait `false` :
// `boot()` retombait sur `showLanding()`, l'ancien pitch, par-dessus un fil complet
// dont les files d'attente n'appartiennent qu'à ce compte. Cette marque est la
// preuve, posée au moment où le mode l'est, qu'une session a existé ICI pour ce
// compte-là : elle porte l'uuid, et ne vaut que tant que `passio_uid` est le même.
// ⚠️ Clé DE COMPTE (`ACCOUNT_SCOPED_KEYS`) : une déconnexion volontaire l'emporte
// avec le reste. Effacée dès qu'une session est retrouvée au démarrage (app-08).
// ⚠️ BORNÉE À 30 JOURS (relecture du 2026-11-13) : un compte supprimé ou révoqué
// depuis un AUTRE appareil émet ici `SIGNED_OUT` ; sans borne, cet appareil-ci
// rouvrirait à chaque lancement, en lecture, le contenu local d'un compte dont
// la reconnexion ne peut plus réussir. Passé le délai, la landing reprend.
// ⚠️ JAMAIS POUR UNE SESSION ANONYME (`signInAnonymously`, onboarding historique) :
// « Se reconnecter » ouvre un formulaire e-mail que ce compte n'a pas — il serait
// enfermé. `window._sessionAnonyme` est posé par `boot()` quand la session est lue.
const CLE_SESSION_EXPIREE = "passio_session_expiree_v1";
const DUREE_MARQUE_SESSION_MS = 30 * 24 * 3600 * 1000;
function _marquerSessionExpiree() {
  try {
    if (window._sessionAnonyme === true) return false;
    const uid = (typeof MY_UID === "string") ? MY_UID : "";
    if (!RE_UID_COMPTE.test(uid) || localStorage.getItem("passio_uid") !== uid) return false;
    localStorage.setItem(CLE_SESSION_EXPIREE, JSON.stringify({ uid: uid, t: Date.now() }));
    return true;
  } catch (e) { return false; }
}
function _marqueSessionExpiree() {
  try {
    const m = JSON.parse(localStorage.getItem(CLE_SESSION_EXPIREE) || "null");
    if (!m || typeof m.uid !== "string" || !RE_UID_COMPTE.test(m.uid)) return false;
    if (localStorage.getItem("passio_uid") !== m.uid) return false;
    const age = Date.now() - Number(m.t);
    return age >= 0 && age < DUREE_MARQUE_SESSION_MS;
  } catch (e) { return false; }
}
function _oublierMarqueSessionExpiree() {
  try { localStorage.removeItem(CLE_SESSION_EXPIREE); } catch (e) {}
}

// Reconnexion : d'abord un rafraîchissement du jeton (le réseau est peut-être
// simplement revenu), sinon le formulaire de connexion — SANS purger l'état
// local, qui appartient à ce compte. Rend `true` si une session est revenue.
const DELAI_RECONNEXION_MS = 4000;
async function reconnecterSession() {
  if (window._supaReal && typeof supa !== "undefined" && supa && supa.auth
      && typeof supa.auth.refreshSession === "function"
      && !(typeof navigator !== "undefined" && navigator.onLine === false)) {
    try {
      // ⚠️ BORNÉ : hors ligne, le SDK réessaie avec repli exponentiel pendant
      // ~30 s (même cause que `DELAI_SESSION_BOOT_MS`, app-08) — un bouton qui
      // répond une demi-minute plus tard est un bouton mort. Passé le délai,
      // on ouvre le formulaire ; si le jeton finit par revenir quand même, le
      // SDK émet TOKEN_REFRESHED et `onAuthStateChange` recharge.
      const r = await Promise.race([
        supa.auth.refreshSession(),
        new Promise(function (res) { setTimeout(function () { res(null); }, DELAI_RECONNEXION_MS); }),
      ]);
      if (r && r.data && r.data.session && r.data.session.user) {
        try { toast("Session rétablie ✓", "reward"); } catch (e) {}
        annoncerRechargement();
        setTimeout(function () { try { location.reload(); } catch (e) {} }, 300);
        return true;
      }
    } catch (e) {}
  }
  try { closeModal(); } catch (e) {}
  try { openAuthScreen("signin"); } catch (e) { if (typeof diagLog === "function") diagLog("reconnecterSession : " + e); }
  return false;
}
window.reconnecterSession = reconnecterSession;

// ═══════════════════════════════════════════════════════════════════════════
// ÉTAT DU SERVEUR — un 5xx/429 répété ou une session morte SE DISENT (ROB-03,
// 2026-09-14)
// ──────────────────────────────────────────────────────────────────────────
// Mesuré au chaos par la contre-revue : toutes les requêtes Supabase en 500,
// 401 ou 429 → fil servi depuis le cache, navigation possible, AUCUN toast,
// AUCUNE bannière, 28 rejeux en 30 s. Les écritures échouaient en silence ; une
// session expirée (401 persistant) laissait la personne « connectée » à
// l'écran sans qu'aucune écriture n'aboutisse.
//
// Une sonde LÉGÈRE sur `fetch`, bornée à l'hôte Supabase :
//   · 5xx ou 429 : ≥ 3 en 30 s → bandeau « Serveur indisponible » ; une
//     réponse 2xx suivante le retire (le serveur est revenu) ;
//   · 401 sur l'API REST/Storage/Functions ALORS QU'UN COMPTE RÉEL est chargé
//     → la session est morte (supabase-js rafraîchit lui-même un jeton expiré ;
//     un 401 qui persiste, c'est un refresh token révoqué ou un stockage vidé)
//     → bandeau « Session expirée » avec la sortie : se reconnecter.
// ⚠️ Un 401 chez un VISITEUR (placeholder `u_…`, rôle anon) est normal — voir
// les fiches « 401 sur events / user_state » : jamais de bandeau pour lui.
// ⚠️ Les échecs RÉSEAU (`http_status = 0`) ne sont PAS comptés ici : c'est le
// domaine du bandeau hors-ligne (app-09) et de la reprise des lectures.
// ⚠️ Un seul bandeau (`#serveurBanner`, créé à la demande), jamais de toast :
// une panne serveur produit des dizaines d'échecs, pas un.
var _sondeServeur = { echecs: [], visible: null, muetJusqua: 0 };
function _sondeServeurBandeau(type) {
  try {
    var b = document.getElementById("serveurBanner");
    if (!type) { if (b) b.style.display = "none"; _sondeServeur.visible = null; return; }
    if (_sondeServeur.visible === type) return;
    if (!b) {
      b = document.createElement("div");
      b.id = "serveurBanner";
      b.setAttribute("role", "status");
      b.style.cssText = "display:none;position:fixed;top:0;left:0;right:0;z-index:9998;background:#7f1d1d;color:#fff;text-align:center;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;font-size:13px;font-weight:600;letter-spacing:.01em;";
      document.body.appendChild(b);
    }
    b.setAttribute("data-serveur", type);
    b.innerHTML = type === "session"
      ? "Session expirée — <button type=\"button\" style=\"background:#fff;color:#7f1d1d;border:none;border-radius:8px;padding:4px 10px;font-weight:700;cursor:pointer;\">Se reconnecter</button>"
      : "Serveur indisponible — tes actions ne sont pas enregistrées pour le moment <button type=\"button\" style=\"background:none;border:none;color:#fecaca;font-size:16px;cursor:pointer;margin-left:8px;\">×</button>";
    b.querySelector("button").addEventListener("click", function () {
      if (type === "session") _sondeServeurReconnecter();
      else _sondeServeurBandeau(null);
    });
    b.style.display = "flex"; b.style.justifyContent = "center"; b.style.alignItems = "center"; b.style.gap = "8px";
    _sondeServeur.visible = type;
    try { if (typeof diagLog === "function") diagLog("serveur " + type); } catch (e) {}
  } catch (e) {}
}
// ⚠️ SE RECONNECTER NE PURGE RIEN (ETAT-06, audit de stabilisation du 2026-11-10).
// Ce bouton appelait `doLogout("signin")` : messages en file, publications à
// reprendre et état non synchronisé partaient avec la purge — exactement ce que le
// mode « session expirée » promet de garder. Même sortie que son bandeau orange :
// écritures suspendues, rafraîchissement tenté, puis l'écran de connexion. Si un
// AUTRE compte se connecte, l'adoption du démarrage purge, elle (`adopterCompteConnecte`).
function _sondeServeurReconnecter() {
  try { if (typeof poserSessionExpiree === "function") poserSessionExpiree("sonde_401"); } catch (e) {}
  try { _sondeServeurBandeau(null); } catch (e) {}
  try { if (typeof _poserBandeauSessionExpiree === "function") _poserBandeauSessionExpiree(); } catch (e) {}
  try { if (typeof reconnecterSession === "function") reconnecterSession(); } catch (e) {}
}
// Verdict d'une réponse de l'hôte Supabase. Exposé pour le banc.
function _sondeServeurReponse(status, url) {
  var maintenant = Date.now();
  if (status >= 200 && status < 300) {
    _sondeServeur.echecs = [];
    if (_sondeServeur.visible === "panne") _sondeServeurBandeau(null);
    return;
  }
  if (status === 401) {
    if (String(url || "").indexOf("/rest/v1/") < 0 && String(url || "").indexOf("/storage/v1/") < 0 && String(url || "").indexOf("/functions/v1/") < 0) return; // /auth/v1 gère ses propres 401
    if (!_uidEstUnCompte()) return; // visiteur : rôle anon, refus normal
    if (maintenant < _sondeServeur.muetJusqua) return;
    _sondeServeur.muetJusqua = maintenant + 60000;
    // Laisser au SDK une chance de rafraîchir : si une session vivante existe
    // encore, ce 401 est transitoire ; sinon, c'est fini.
    var decide = function (vivante) { if (!vivante) _sondeServeurBandeau("session"); };
    try {
      if (window.supa && supa.auth && typeof supa.auth.getSession === "function") {
        supa.auth.getSession().then(function (r) { decide(!!(r && r.data && r.data.session)); }, function () { decide(false); });
      } else decide(false);
    } catch (e) { decide(false); }
    return;
  }
  if (status >= 500 || status === 429) {
    _sondeServeur.echecs = _sondeServeur.echecs.filter(function (t) { return maintenant - t < 30000; });
    _sondeServeur.echecs.push(maintenant);
    if (_sondeServeur.echecs.length >= 3) _sondeServeurBandeau("panne");
  }
}
(function _sondeServeurInstaller() {
  try {
    if (!window.fetch || window.fetch.__sondeServeur) return;
    var orig = window.fetch;
    var hote = /supabase[.]co/i;
    var enveloppe = function (input, init) {
      var url = "";
      try { url = typeof input === "string" ? input : (input && input.url) || ""; } catch (e) {}
      var p = orig.apply(this, arguments);
      if (!hote.test(url)) return p;
      return p.then(function (res) { try { _sondeServeurReponse(res.status, url); } catch (e) {} return res; });
    };
    enveloppe.__sondeServeur = true;
    window.fetch = enveloppe;
  } catch (e) {}
})();

// ═══════════════════════════════════════════════════════════════════════════
// REPRISE DES LECTURES DE DÉMARRAGE APRÈS UNE COUPURE RÉSEAU (2026-09-10)
//
// Mesuré en production sur 14 jours (telemetry_events, type=api) : 448 appels
// morts avec `http_status = 0` et le message « Failed to fetch », sur
// 46 sessions. Ce ne sont PAS des refus du serveur — la requête n'a jamais
// atteint PostgREST : elle a été tuée dans le navigateur.
//
// ⚠️ CE QUE LA MESURE DIT, ET QUI CONTREDIT L'HYPOTHÈSE DE DÉPART. On soupçonnait
// iOS/Safari, qui coupe les requêtes d'une page mise en arrière-plan. La base ne
// porte AUCUNE ligne iOS de cette famille : 374 sur Android/Chrome, 57 sur
// Windows/Edge, 17 sur Windows/Chrome. Et le passage en arrière-plan n'explique
// qu'un tiers du total (126 des 374 lignes Android sont précédées d'un
// `lifecycle hidden` dans la minute ; ZÉRO des 74 lignes de bureau). La cause
// dominante est donc la PERTE DE CONNEXION — 3,2 échecs par seconde en moyenne,
// jusqu'à 23 d'un coup, c'est-à-dire toutes les requêtes en vol qui tombent
// ensemble, pas une requête malchanceuse.
//
// ⚠️ D'OÙ LA FORME DU CORRECTIF. « N'émettre que si la page est visible » aurait
// laissé passer les deux tiers des cas, retardé le premier rendu de tout
// démarrage en arrière-plan (préchargement, lancement PWA), et n'aurait rien
// réparé du tout : la requête coupée reste coupée. Ce qui manque n'est pas une
// garde à l'ALLER, c'est un REJEU au RETOUR.
//
// ⚠️ ET C'EST LE CHEMIN DE LECTURE QUI N'EN AVAIT PAS. Les ÉCRITURES sont déjà
// couvertes, chacune par sa file (`_flushPendingUserState`, `_delObFlush`,
// `_cmtObFlush`, `_flushOutbox`), toutes branchées sur `online`. Les LECTURES de
// démarrage n'avaient rien : une coupure d'une seconde au boot laissait l'état
// du compte non restauré et le référentiel des passions tronqué POUR TOUTE LA
// SESSION, sans un message, sans une seconde tentative. Mesuré : seuls 92 des
// 448 échecs sont suivis d'un appel réussi dans la même session.
//
// ⚠️ ON NE REJOUE QUE CE QUI EST IDEMPOTENT, ET SEULEMENT SUR UNE PANNE DE
// RÉSEAU. Un refus du serveur (401, 403 RLS, 409) revient dans `{ error }` avec
// un code : le rejouer, c'est marteler une porte fermée. `estEchecReseau` est la
// SEULE autorité qui distingue les deux, et elle refuse par défaut.
// ═══════════════════════════════════════════════════════════════════════════

// Les libellés réels des quatre moteurs, pas une supposition : Chrome/Edge
// « Failed to fetch », WebKit « Load failed », Firefox « NetworkError when
// attempting to fetch resource », iOS « The network connection was lost ».
// postgrest-js préfixe les siens par « FetchError: » — d'où la recherche EN
// SOUS-CHAÎNE, jamais une égalité.
const _RE_ECHEC_RESEAU = /failed to fetch|fetcherror|networkerror|network request failed|load failed|network connection was lost|connection appears to be offline|signal timed out|operation timed out|operation was aborted|signal is aborted|aborterror|timeouterror/i;

// Vrai UNIQUEMENT si la requête n'a jamais eu de réponse. Un refus du serveur en
// est exclu par deux chemins indépendants : le code PostgREST/PostgreSQL
// (`42501`, `PGRST116`…) et le statut HTTP. ⚠️ postgrest-js pose `code: ''` sur
// une panne de fetch — chaîne VIDE, donc falsy : tester la présence du code
// suffit, mais il faut le faire avant le message, sinon un futur libellé de
// refus contenant « fetch » passerait pour une panne réseau.
// ══════════════════════════════════════════════════════════════════════════
// LA CADENCE D'UN FILET — UNE SEULE AUTORITÉ POUR LES DEUX (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// PASSIO a deux minuteurs de rattrapage : le fil (`startFeedRefreshLoop`,
// app-08) et les lives (`_vliveFiletTour`, app-05). Tous deux doublent un
// abonnement temps réel qui, lui, est instantané — ils n'existent que pour ce
// que le temps réel a manqué. Et tous deux coûtaient une requête par minute et
// par onglet ouvert, quoi qu'il se passe.
//
// ⚠️ C'EST LE COÛT `O(connectés)` PERMANENT DU PRODUIT : il ne dépend pas de ce
// que les gens font, seulement du nombre d'onglets. Mesuré en production
// (canal ① d'ADR-012, 129 jours) : ~235 000 tours pour le fil — et un tour de
// fil, ce n'est pas une requête mais QUATRE (`posts`, `post_likes`,
// `post_comments`, `comment_interactions`) — plus 234 949 appels pour les
// lives. Aujourd'hui c'est peu, environ 3,4 % du CPU de la base, ET C'EST
// EXACTEMENT POURQUOI IL FAUT LE DIRE JUSTE : à 2 000 connectés, ces mêmes
// minuteurs font **133 requêtes par seconde d'activité NULLE**, contre ~400
// req/s mesurés au banc de charge du 14/09. Un tiers de la capacité mesurée,
// consommé avant que quiconque ait fait quoi que ce soit.
//
// ⚠️ UNE SEULE FONCTION POUR LES DEUX, et c'est la règle maison : deux copies
// d'une même politique finissent toujours par diverger sur celle qu'on oublie.
// Elle est PURE — aucun minuteur, aucun état — donc elle s'éprouve sans
// horloge simulée, là où piloter le temps d'une page applicative entière s'est
// révélé trop fragile pour mesurer quoi que ce soit.
//
// Les trois règles, et chacune a coûté une réflexion :
//   ① `vivant` (il s'est passé quelque chose) rend la cadence VIVE, toujours.
//      Un filet qui reculerait sans jamais revenir mettrait cinq minutes à
//      montrer ce que le temps réel a manqué — on aurait remplacé « trop de
//      requêtes » par « le fil est mort ».
//   ② une page MASQUÉE ne recule pas. Reculer pendant qu'on ne regarde pas,
//      puis servir lentement au retour, serait le pire des deux mondes.
//   ③ le recul est ×1,5, plafonné. Doubler atteindrait le plafond en quatre
//      tours et rendrait le filet inutile sur une accalmie passagère.
// ⚠️ ET UNE PANNE N'EST PAS UN CALME : c'est à l'APPELANT de passer
// `vivant: true` sur une erreur — une coupure réseau qui ferait reculer le
// filet lui ferait mettre cinq minutes à revenir au retour de la connexion.
const FILET_PAS_MIN = 60000;
const FILET_PAS_MAX = 300000;

function filetProchainPas(pasActuel, vivant, masquee) {
  var pas = Number(pasActuel);
  if (!isFinite(pas) || pas < FILET_PAS_MIN) pas = FILET_PAS_MIN;
  if (vivant) return FILET_PAS_MIN;
  if (masquee) return Math.min(FILET_PAS_MAX, pas);
  return Math.min(FILET_PAS_MAX, Math.round(pas * 1.5));
}

// LOT 4 DU 2026-11-15 (capacité) — DEUX RÈGLES PURES DE PLUS, à côté de
// `filetProchainPas`, qui reste la seule autorité du recul « rien ne bouge ».
//
// ① LE SEUL CHEMIN N'EST PLUS ÉPINGLÉ À 60 S. Depuis le 2026-11-09, le filet du
//    fil est la seule source des publications d'autrui, et il restait à 60 s tant
//    que le fil était à l'écran — pour tout le monde, visiteurs compris, avec à
//    chaque tour l'appel groupé des compteurs. Il recule désormais comme les
//    autres (×1,5 sans changement), mais NE DÉPASSE PAS 3 MIN quand il est le
//    seul chemin : une publication d'autrui arrive en 3 min au pire, tout de
//    suite au retour au premier plan, en revenant sur le fil (`goTo`) ou à la
//    réception d'un commentaire (`feedFiletReveiller`).
const FILET_SEUL_CHEMIN_MAX_MS = 180000;
function filetBorneSeulChemin(pas, seulChemin) {
  var p = Number(pas);
  if (!isFinite(p) || p < FILET_PAS_MIN) p = FILET_PAS_MIN;
  return seulChemin ? Math.min(p, FILET_SEUL_CHEMIN_MAX_MS) : p;
}
window.filetBorneSeulChemin = filetBorneSeulChemin;

// ② SOUS PANNE, ON RECULE AU LIEU D'ACCÉLÉRER. Une erreur gardait la cadence
//    VIVE (15 s pour les compteurs, 60 s pour le fil) : quand la base sature et
//    répond 503, chaque onglet la relançait au rythme le plus rapide, tous sur le
//    même calendrier, et la surcharge s'entretenait. Après `echecs` tours en
//    échec d'affilée, le délai est `base × 2^echecs`, plafonné à 10 min, puis
//    une gigue de ±20 % (le plafond aussi est étalé) (`alea` dans [0, 1], Math.random) pour que les onglets ne
//    reviennent pas ensemble. Un tour réussi remet le compte à zéro (à l'appelant).
const RECUL_ERREUR_MAX_MS = 600000;
function reculSurErreur(base, echecs, alea) {
  var b = Number(base);
  if (!isFinite(b) || b <= 0) b = 1000;
  var n = Math.floor(Number(echecs));
  if (!isFinite(n) || n < 1) n = 1;
  if (n > 16) n = 16;
  var a = Number(alea);
  if (!isFinite(a) || a < 0 || a > 1) a = 0.5;
  return Math.round(Math.min(RECUL_ERREUR_MAX_MS, b * Math.pow(2, n)) * (0.8 + 0.4 * a));
}
window.reculSurErreur = reculSurErreur;

// DÉLESTAGE (2026-10-11) — un délai de filet, de compteur ou de repos du temps
// réel, multiplié par le facteur posé À DISTANCE (js/reglages-distants.js :
// 1, 2 ou 4, depuis le pilotage ou la veille quand la charge monte). Appliqué
// au moment d'ARMER le minuteur, jamais dans `filetProchainPas` /
// `compteursProchainPas`, qui restent pures et gardent leurs bornes : un
// délestage posé ou levé prend effet au tour suivant, sans rien réinitialiser.
function delaiDeleste(ms) {
  var f = typeof delestageFacteur === "function" ? delestageFacteur() : 1;
  return (f === 2 || f === 4) ? ms * f : ms;
}
window.delaiDeleste = delaiDeleste;

// ═══════════════════════════════════════════════════════════════════════════
// SOCKET AU REPOS (2026-09-21) — un compte qui ne regarde pas ne tient pas de
// connexion temps réel.
// Le mur du forfait est « Realtime Concurrent Peak Connections : 500 », et il
// compte des CLIENTS connectés — un onglet de compte laissé ouvert derrière
// une autre application, ou un onglet de bureau oublié, y compte autant qu'une
// personne qui lit. Or ce qu'un onglet masqué recevrait, personne ne le voit :
// le fil ne se peint pas (filet arrêté), les compteurs ne se lisent pas, et un
// message privé est de toute façon NOTIFIÉ par le serveur (push, cloche).
// Politique PURE, même forme que `filetProchainPas` : elle se mesure sans
// horloge, et le câblage (app-08) est mesuré à part.
//   ① masqué depuis REPOS_TEMPS_REEL_MASQUE_MS → au repos ;
//   ② visible mais sans geste depuis REPOS_TEMPS_REEL_INACTIF_MS → au repos,
//      SAUF conversation ouverte (« messages privés toujours en temps réel »
//      quand on les regarde) ;
//   ③ un appel ou un live en cours ne s'endort JAMAIS : leurs canaux vivent
//      sur le même socket.
// Le réveil est immédiat au premier geste, au retour au premier plan et au
// retour du réseau, avec rattrapage (canaux rejoints, fil, conversations,
// notifications, lives) — voir `_rtReveiller` (app-08).
const REPOS_TEMPS_REEL_MASQUE_MS = 3 * 60 * 1000;
const REPOS_TEMPS_REEL_INACTIF_MS = 15 * 60 * 1000;
function socketTempsReelAuRepos(etat) {
  if (!etat || typeof etat !== "object") return false;
  if (etat.appelEnCours || etat.liveEnCours) return false;
  var masquee = Number(etat.masqueeDepuisMs), inactif = Number(etat.inactifDepuisMs);
  if (isFinite(masquee) && masquee >= REPOS_TEMPS_REEL_MASQUE_MS) return true;
  if (etat.visible && !etat.conversationOuverte && isFinite(inactif) && inactif >= REPOS_TEMPS_REEL_INACTIF_MS) return true;
  return false;
}
window.socketTempsReelAuRepos = socketTempsReelAuRepos;

// ═══════════════════════════════════════════════════════════════════════════
// ONGLET VISIBLE SANS GESTE : LES FILETS SE TAISENT (2026-11-23, ADR-013
// décision 5, audit 100K D15-01)
// ──────────────────────────────────────────────────────────────────────────
// Le trafic de fond d'un onglet VISIBLE ne s'arrêtait jamais : un fil laissé
// ouvert sur un bureau relisait publications, compteurs et lives, et battait la
// télémétrie, jusqu'à ce qu'on ferme l'onglet — 6 à 9 requêtes/min pour un
// visiteur sur le fil, autant à 3 h du matin qu'à midi. Mille onglets oubliés
// dépassaient à eux seuls le dernier débit mesuré sans erreur (56 req/s).
//
// UN SEUL DÉTECTEUR pour toute l'app (le socket au repos s'y branche aussi,
// app-08) : `pointerdown`, `keydown`, `touchstart`, `wheel`, `scroll`, le
// `focus` de la fenêtre, et le retour au premier plan (`visibilitychange`
// visible, `pageshow`). Rien d'autre n'est un geste : un minuteur, une réponse
// réseau, une mutation du DOM ne le sont pas.
//
// LE CONTRAT DES FILETS, ET IL N'Y EN A QU'UN :
//   ① à chaque tour, AVANT toute requête, le filet demande `filetsEnRepos()` ;
//      vrai → il ne lit rien ET NE SE RÉARME PAS (aucun minuteur ne reste) ;
//   ② il se relance sur l'événement `passio:activite-reprise` (window), émis au
//      premier geste qui suit, par un tour IMMÉDIAT : on relit ce qu'on a manqué
//      plutôt que d'attendre un pas reculé.
// Un événement de fenêtre et non un abonnement : la télémétrie, les réglages
// distants, la garde de version et le service worker se chargent AVANT ce
// fichier (dans <head>) ; ils lisent `filetsEnRepos` au moment du tour.
//
// ⚠️ LE REPOS EST COLLANT, ET C'EST VOULU : posé par le premier filet qui le
// constate, il ne tombe qu'au geste suivant. Sans ça, un filet suspendu par
// l'un et non relancé par l'autre (délestage changé entre-temps, seuil franchi
// dans un sens et pas dans l'autre) resterait muet pour toujours.
// ⚠️ JAMAIS pendant un appel (même sonnant) ou un live : on y regarde sans
// toucher, et la présence télémétrique de la personne doit tenir.
// ⚠️ UN ONGLET MASQUÉ N'EST PAS « AU REPOS » ici : chaque filet a déjà sa règle
// « masqué : rien », et le retour au premier plan est lui-même un geste.
// Sous délestage (×2, ×4, js/reglages-distants.js), le silence vient 2 ou 4 fois
// plus tôt — on ÉTIRE la durée écoulée, comme le socket au repos (`_rtReposEtat`).
// Ce qui ne s'arrête PAS : les files d'écritures en attente (messages,
// commentaires, suppressions — l'intention de la personne), le temps réel tant
// que sa propre politique le tient, les minuteurs purement locaux.
const FILETS_REPOS_INACTIF_MS = 15 * 60 * 1000;
// PURE : `etat` = { visible, inactifDepuisMs, appelEnCours, liveEnCours }.
function filetsAuRepos(etat) {
  if (!etat || typeof etat !== "object") return false;
  if (!etat.visible || etat.appelEnCours || etat.liveEnCours) return false;
  var inactif = Number(etat.inactifDepuisMs);
  return isFinite(inactif) && inactif >= FILETS_REPOS_INACTIF_MS;
}
window.filetsAuRepos = filetsAuRepos;

window._activiteOnglet = { dernierGeste: Date.now(), enRepos: false, reposDepuis: 0, mises: 0, reprises: 0 };
const _gesteOngletAbonnes = [];
// Pour qui doit voir CHAQUE geste (le socket au repos, app-08), pas seulement
// la reprise : sa propre politique dort parfois sans que les filets dorment.
function surGesteOnglet(fn) { if (typeof fn === "function") _gesteOngletAbonnes.push(fn); }
window.surGesteOnglet = surGesteOnglet;

function _activiteEtat() {
  const a = window._activiteOnglet;
  const f = typeof delestageFacteur === "function" ? delestageFacteur() : 1;
  return {
    visible: !document.hidden,
    inactifDepuisMs: (Date.now() - a.dernierGeste) * ((f === 2 || f === 4) ? f : 1),
    appelEnCours: !!(window._call || window._callIncoming),
    liveEnCours: !!(window._vliveHost || window._vliveView),
  };
}
// LA question que pose chaque filet avant de lire. Pose le repos (collant).
function filetsEnRepos() {
  try {
    const a = window._activiteOnglet;
    const etat = _activiteEtat();
    if (etat.appelEnCours || etat.liveEnCours) return false;
    if (a.enRepos) return true;
    if (!filetsAuRepos(etat)) return false;
    a.enRepos = true; a.reposDepuis = Date.now(); a.mises++;
    try { diagLog("filets_repos : onglet visible sans geste, filets suspendus"); } catch (e) {}
    return true;
  } catch (e) { return false; }
}
window.filetsEnRepos = filetsEnRepos;

function _activiteGeste(raison) {
  const a = window._activiteOnglet;
  a.dernierGeste = Date.now();
  for (let i = 0; i < _gesteOngletAbonnes.length; i++) {
    try { _gesteOngletAbonnes[i](raison); } catch (e) {}
  }
  if (!a.enRepos || document.hidden) return;
  const reposMs = a.reposDepuis ? Date.now() - a.reposDepuis : 0;
  a.enRepos = false; a.reposDepuis = 0; a.reprises++;
  try { diagLog("filets_reprise : " + raison + " après " + Math.round(reposMs / 1000) + " s de repos"); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent("passio:activite-reprise", { detail: { raison: raison, repos_ms: reposMs } })); } catch (e) {}
}
window._activiteGeste = _activiteGeste;
(function _activiteEcouter() {
  const o = { capture: true, passive: true };
  ["pointerdown", "keydown", "touchstart", "wheel", "scroll"].forEach(function (ev) {
    document.addEventListener(ev, function () { _activiteGeste("geste"); }, o);
  });
  window.addEventListener("focus", function () { _activiteGeste("focus"); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) _activiteGeste("retour"); });
  window.addEventListener("pageshow", function () { if (!document.hidden) _activiteGeste("pageshow"); });
})();

function estEchecReseau(e) {
  try {
    if (!e) return false;
    // ⚠️ SEUL UN CODE **CHAÎNE** PROUVE UN REFUS SERVEUR. `DOMException` porte un
    // `code` NUMÉRIQUE hérité (AbortError 20, TimeoutError 23, NETWORK_ERR 19) :
    // tester la simple présence écartait donc de vraies pannes réseau, très
    // exactement l'inverse du but. Les codes PostgREST/PostgreSQL sont des
    // chaînes (`42501`, `PGRST116`, `23505`).
    if (typeof e.code === "string" && e.code) return false;
    if (typeof e.status === "number" && e.status >= 400) return false;
    const m = String((e && e.message) || e || "");
    return _RE_ECHEC_RESEAU.test(m);
  } catch (_e) { return false; }
}
window.estEchecReseau = estEchecReseau;

// Registre des lectures à rejouer : nom → fonction. Le COMPTEUR d'essais vit
// dans une seconde table, et c'est nécessaire : le pilote DÉSINSCRIT la lecture
// avant de la rejouer (elle se réinscrit elle-même si elle échoue encore), donc
// un compteur porté par l'entrée serait remis à zéro à chaque tour — la borne
// ne bornerait rien.
const _lecturesAReprendre = new Map();
const _repriseEssais = new Map();
const REPRISE_ESSAIS_MAX = 3;
const REPRISE_DELAIS = [2000, 8000, 30000];
// Au-delà, la lecture n'est plus « de démarrage » : on abandonne au lieu de
// réappliquer un état devenu obsolète (voir le rejeu ci-dessous).
const REPRISE_TTL_MS = 120000;
// Un `fetch` qui ne se règle jamais ne doit pas geler le pilote pour les autres.
const REPRISE_ATTENTE_MAX_MS = 20000;
let _repriseTimer = null;
let _repriseEnCours = false;

// Inscrit une lecture au registre. Rend `false` quand la borne est atteinte :
// l'appelant sait alors que plus personne ne réessaiera.
function noterLectureAReprendre(nom, rejouer) {
  try {
    if (!nom || typeof rejouer !== "function") return false;
    if ((_repriseEssais.get(nom) || 0) >= REPRISE_ESSAIS_MAX) return false;
    _lecturesAReprendre.set(nom, { fn: rejouer, pose: Date.now() });
    _armerReprise();
    return true;
  } catch (_e) { return false; }
}

// La lecture a abouti : on la retire ET on rend son crédit d'essais. Sans la
// remise à zéro, une coupure au démarrage puis une autre une heure plus tard
// trouveraient le compteur déjà épuisé.
function acquitterLecture(nom) {
  try {
    _lecturesAReprendre.delete(nom);
    _repriseEssais.delete(nom);
    _armerReprise();          // c'était peut-être la dernière : on désarme
  } catch (_e) {}
}

function _armerReprise() {
  try {
    // ⚠️ PLUS RIEN À REJOUER = PLUS DE MINUTERIE. Sans ce désarmement, la
    // minuterie posée à la première panne continuait de courir après que la
    // borne d'essais a vidé le registre : un réveil pour rien, et un état
    // « armé » que le diagnostic rapportait alors qu'aucune reprise n'était
    // possible. Même famille que le timer de debounce laissé courir par
    // `supaSaveUserStateBeacon` — on annule au lieu de laisser expirer.
    if (!_lecturesAReprendre.size) {
      if (_repriseTimer) { clearTimeout(_repriseTimer); _repriseTimer = null; }
      return;
    }
    if (_repriseTimer) return;
    let essais = REPRISE_ESSAIS_MAX;
    _lecturesAReprendre.forEach(function (_l, nom) {
      const n = _repriseEssais.get(nom) || 0;
      if (n < essais) essais = n;
    });
    const delai = REPRISE_DELAIS[Math.min(essais, REPRISE_DELAIS.length - 1)];
    _repriseTimer = setTimeout(function () {
      _repriseTimer = null;
      repriseLecturesBoot("minuterie");
    }, delai);
  } catch (_e) {}
}

// Rejoue les lectures en attente. Rend le NOMBRE de lectures relancées — c'est
// ce que mesure le banc, un `undefined` ne prouverait rien.
//
// ⚠️ On ne rejoue JAMAIS depuis une page masquée ni hors ligne : ce serait
// refabriquer l'échec, consommer un essai, et faire croire à la borne que trois
// vraies tentatives ont eu lieu. Le retour en visibilité et l'événement `online`
// rappellent le pilote de toute façon.
async function repriseLecturesBoot(raison) {
  if (_repriseEnCours || !_lecturesAReprendre.size) return 0;
  try {
    // ⚠️ RÉARMER AVANT DE RENONCER. Ces deux sorties précoces arrivent AVANT le
    // `try/finally` qui réarme : quand la minuterie expirait pendant que la page
    // était masquée, son callback avait déjà remis `_repriseTimer` à `null` et
    // plus AUCUNE minuterie ne courait — le registre restait plein, et
    // `_repriseEtat().arme` rendait `false` en mentant. Le rattrapage ne tenait
    // plus qu'aux événements `online`/`visibilitychange`.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") { _armerReprise(); return 0; }
    if (typeof navigator !== "undefined" && navigator.onLine === false) { _armerReprise(); return 0; }
  } catch (_e) {}
  _repriseEnCours = true;
  let relancees = 0;
  try {
    const entrees = Array.from(_lecturesAReprendre.entries());
    for (const paire of entrees) {
      const nom = paire[0], fn = paire[1].fn, pose = paire[1].pose;
      // ⚠️ UNE LECTURE DE DÉMARRAGE PÉRIME. Le retour en visibilité peut arriver
      // des heures plus tard : rejouer alors `user_state` ferait réappliquer un
      // blob serveur par-dessus une session VIVANTE (`_applyUserState` remplace
      // `state` clé par clé, et sa fusion défensive ne couvre pas `userPosts`).
      // Le rapport d'origine le disait déjà : « le retry rejoue une requête
      // potentiellement périmée — à encadrer par une TTL courte ».
      if (Date.now() - pose > REPRISE_TTL_MS) { _lecturesAReprendre.delete(nom); continue; }
      const essais = (_repriseEssais.get(nom) || 0) + 1;
      if (essais > REPRISE_ESSAIS_MAX) { _lecturesAReprendre.delete(nom); continue; }
      // Désinscription AVANT l'appel : la lecture se réinscrit elle-même si elle
      // échoue de nouveau, et le fait par `noterLectureAReprendre`, qui porte la
      // borne. C'est ce qui rend une boucle infinie impossible par construction.
      _lecturesAReprendre.delete(nom);
      _repriseEssais.set(nom, essais);
      relancees++;
      try {
        if (typeof diagLog === "function") diagLog("↻ reprise lecture « " + nom + " » (" + raison + ", essai " + essais + "/" + REPRISE_ESSAIS_MAX + ")");
      } catch (_e) {}
      // ⚠️ NI CATCH MUET, NI ATTENTE SANS FIN. Un `catch (_e) {}` nu avalait ici
      // un ReferenceError (renommage d'une lecture, `renderEverything` disparu)
      // ALORS QUE l'entrée venait d'être désinscrite et l'essai consommé : au
      // bout de trois tours muets le moteur s'éteignait et rendait un registre
      // vide, indiscernable de « tout va bien ». Et un `fetch` qui ne se règle
      // jamais gelait `_repriseEnCours`, donc TOUTES les autres lectures avec.
      try {
        await Promise.race([
          Promise.resolve(fn()),
          new Promise(function (r) { setTimeout(r, REPRISE_ATTENTE_MAX_MS); }),
        ]);
      } catch (e) {
        try {
          if (typeof diagLog === "function") diagLog("✗ reprise « " + nom + " » : " + (e && e.message));
        } catch (_e) {}
      }
    }
  } finally {
    _repriseEnCours = false;
    _armerReprise();
  }
  return relancees;
}

window.noterLectureAReprendre = noterLectureAReprendre;
window.acquitterLecture = acquitterLecture;
window.repriseLecturesBoot = repriseLecturesBoot;
// Diagnostic et bancs seulement — jamais un chemin de rendu.
window._repriseEtat = function () {
  const essais = {};
  _repriseEssais.forEach(function (n, nom) { essais[nom] = n; });
  return { enAttente: Array.from(_lecturesAReprendre.keys()), essais, arme: !!_repriseTimer };
};

try {
  window.addEventListener("online", function () { repriseLecturesBoot("online"); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") repriseLecturesBoot("visible");
  });
} catch (_e) {}

let _stateSyncTimer = null;
// Drapeau « l'état a changé depuis la dernière sauvegarde aboutie ». saveState() est
// l'entonnoir unique des mutations (il appelle _scheduleStateSync), donc c'est ici
// qu'on le lève. Sans lui, le beacon de passage en arrière-plan re-sérialise et
// re-poste TOUT l'état à chaque bascule d'application sur mobile — pour rien.
let _stateDirty = false;
function _scheduleStateSync() {
  if (_accountPurged) return;
  _stateDirty = true;
  // Sans compte, rien à armer : l'envoi serait refusé (cf. `_uidEstUnCompte`).
  if (!_uidEstUnCompte()) return;
  // Session expirée (UXO-02) : l'état reste marqué sale, il partira à la reconnexion.
  if (sessionExpiree()) return;
  if (_stateSyncTimer) clearTimeout(_stateSyncTimer);
  _stateSyncTimer = setTimeout(() => { _stateSyncTimer = null; supaSaveUserState(); }, 2500);
}

// File de secours : dernière sauvegarde d'état qui N'A PAS abouti (réseau coupé,
// onglet passé en arrière-plan pile pendant le POST → « Failed to fetch » / HTTP 0).
// On la persiste verbatim (avec son updated_at d'origine) pour la rejouer au prochain
// boot sans jamais écraser une version serveur plus récente (garde par timestamp).
//
// ⚠️ La clé est SUFFIXÉE PAR COMPTE. Avec une clé unique partagée, deux comptes de la
// même origine se marchaient dessus : à la connexion de B, le rejeu constatait
// `pending.user_id !== MY_UID` et SUPPRIMAIT la file de A — la sauvegarde de A était
// détruite par le simple fait qu'un autre compte se connecte.
const PENDING_USER_STATE_PREFIX = "passio_pending_user_state";
function _pendingUserStateKey(uid) {
  return PENDING_USER_STATE_PREFIX + (uid ? "_" + uid : "");
}

// Renvoie true SEULEMENT si la mise en file a réellement abouti. L'appelant en a
// besoin : baisser le drapeau « état sale » alors que le stockage a échoué (quota
// dépassé) fabrique un faux état propre, où plus personne ne retentera l'envoi.
function _queuePendingUserState(payload) {
  if (_accountPurged) return false;   // déconnexion en cours : ne rien remettre en file
  try {
    // ⚠️ LA BASE DU BLOB VOYAGE AVEC LUI (ETAT-01, audit du 2026-11-10). Le rejeu
    // n'écrit que si la ligne serveur n'a pas bougé depuis CETTE valeur — la
    // dernière ligne relue au moment où ce blob a été construit. Le rejeu comparait
    // au repère VIVANT `state._stateSyncedAt`, que la lecture du démarrage venait
    // d'avancer jusqu'à la ligne serveur elle-même : « updated_at <= updated_at »,
    // toujours vrai. Un instantané de 09:00 resté en file sur le téléphone écrasait
    // l'état de 10:00 écrit depuis l'ordinateur, sur le serveur puis sur les deux
    // appareils. Une base absente (aucune ligne jamais relue) vaut `null`.
    if (payload && typeof payload === "object" && !("base" in payload)) {
      payload = Object.assign({}, payload, { base: (typeof state !== "undefined" && state && state._stateSyncedAt) || null });
    }
    localStorage.setItem(_pendingUserStateKey(payload && payload.user_id), JSON.stringify(payload));
    return true;
  } catch (_e) { return false; }
}

// N'efface QUE le payload qu'on a soi-même acquitté. Sans cette comparaison, la
// réponse tardive d'un ancien envoi supprimait une sauvegarde PLUS RÉCENTE mise en
// file entre-temps (page revenue au premier plan, état modifié, re-beacon) : le
// serveur restait à l'ancien blob, la file était vide, et l'état se croyait propre.
function _clearPendingUserState(uid, onlyIfTs) {
  try {
    const key = _pendingUserStateKey(uid || (typeof MY_UID !== "undefined" ? MY_UID : null));
    if (onlyIfTs) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const cur = JSON.parse(raw);
        if (cur && cur.updated_at && cur.updated_at !== onlyIfTs) return;  // file plus récente : on n'y touche pas
      }
    }
    localStorage.removeItem(key);
  } catch (_e) {}
}

// Marque _stateSyncedAt (mémoire + snapshot localStorage) : évite la fenêtre où le
// serveur a updated_at=T_sync mais localStorage croit encore être à T_old, ce qui
// déclencherait une restauration serveur au prochain boot.
// ⚠️ Ne RECULE jamais le marqueur : l'acquittement tardif d'un envoi ancien ne doit
// pas rétrograder la synchro déjà constatée par un envoi plus récent.
function _markStateSynced(ts) {
  const prev = state._stateSyncedAt ? new Date(state._stateSyncedAt).getTime() : 0;
  if (ts && new Date(ts).getTime() < prev) return;
  state._stateSyncedAt = ts;
  _stateDirty = false;
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const snap = JSON.parse(raw);
      snap._stateSyncedAt = ts;
      localStorage.setItem(STATE_KEY, JSON.stringify(snap));
    }
  } catch (_e) {}
}

// Sérialisation des sauvegardes — incident SYNC-CLOCK-012.
// 17 points d'appel déclenchent `supaSaveUserState`, et la plupart sont des
// « flush immédiat » qui court-circuitent le debounce. Le garde `!_stateDirty`
// ne protège PAS de la concurrence : le drapeau ne retombe qu'APRÈS l'await, si
// bien que deux upserts aveugles peuvent voler en même temps. Rien ne garantit
// alors leur ordre de commit — le plus ANCIEN peut écraser le plus RÉCENT, sur
// un seul appareil, sans le moindre décalage d'horloge.
// On chaîne donc au lieu de paralléliser, et on rejoue une fois à la fin si
// l'état a encore bougé pendant l'envoi (sinon la dernière modification, celle
// qui a justement déclenché l'appel bloqué, ne partirait jamais).
let _savingUserState = null;
let _saveUserStateAgain = false;

async function supaSaveUserState() {
  if (_savingUserState) { _saveUserStateAgain = true; return _savingUserState; }
  _savingUserState = _supaSaveUserStateOnce();
  try { await _savingUserState; }
  finally {
    _savingUserState = null;
    if (_saveUserStateAgain) {
      _saveUserStateAgain = false;
      if (_stateDirty) await supaSaveUserState();
    }
  }
}

async function _supaSaveUserStateOnce() {
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal) return;
    // ⚠️ Un uuid d'auth, jamais le seul `!MY_UID` : le placeholder `u_xxx` d'un
    // visiteur passait cette garde et partait se faire refuser (401).
    if (!_uidEstUnCompte()) return;
    // ⚠️ Un appareil vidé par l'adoption, ou porteur de l'état d'un autre, ne
    // pousse RIEN tant qu'il n'a pas vu l'état du compte (cf. le bloc
    // `_peutPousserEtat` ci-dessus). Sans cette ligne, une seule lecture
    // `user_state` en échec suffisait à effacer le compte.
    if (!_peutPousserEtat()) return;
    // Le beacon de passage en arrière-plan a pu envoyer cette même génération d'état
    // juste avant que le timer de debounce n'arrive à échéance : sans cette garde, le
    // retour du bfcache déclenchait un SECOND upsert du MÊME état, mais horodaté
    // maintenant — capable d'écraser ce qu'un autre appareil a écrit entre-temps.
    if (!_stateDirty) return;
    // ⚠️ `updated_at` N'EST PLUS ENVOYÉ. C'est la base qui horodate
    // (trigger trg_user_state_horodatage). Le client n'a pas à être cru sur
    // l'heure : c'est cette valeur qui arbitre la fusion au démarrage, et un
    // appareil en avance gagnait donc définitivement contre tous les autres.
    // On relit la valeur serveur pour marquer la synchro sur elle.
    const payload = { user_id: MY_UID, data: _estampillerEcriture(_syncableState()) };
    const { data: ligne, error } = await supa.from("user_state")
      .upsert(payload, { onConflict: "user_id" })
      .select("updated_at")
      .maybeSingle();
    if (!error) {
      // Repli sur l'horloge locale UNIQUEMENT si la relecture n'a rien rendu
      // (ancienne base sans trigger, ou `return=minimal` imposé) : mieux vaut un
      // marqueur approximatif que pas de marqueur du tout, qui relancerait une
      // restauration serveur à chaque démarrage.
      const tsServeur = (ligne && ligne.updated_at) || new Date().toISOString();
      _markStateSynced(tsServeur);
      _clearPendingUserState(MY_UID);   // la sauvegarde a abouti : plus rien à rejouer
    } else {
      // Échec serveur (réseau/RLS) : on garde le blob pour un rejeu au prochain boot.
      // ⚠️ `updated_at` est REMIS ICI, et seulement ici : la file est un objet
      // LOCAL, dont l'horodatage ne sert qu'à l'ordonner et à l'acquitter
      // (`_clearPendingUserState`). Il ne fait plus autorité côté serveur — au
      // rejeu, le trigger l'écrase. C'est la distinction qui manquait : une heure
      // locale peut servir de repère local, jamais d'arbitre partagé.
      _queuePendingUserState(Object.assign({ updated_at: new Date().toISOString() }, payload));
    }
  } catch (e) {
    // « Failed to fetch » (requête avortée par le passage en arrière-plan) atterrit ici.
    try {
      if (typeof MY_UID !== "undefined" && MY_UID) {
        _queuePendingUserState({ user_id: MY_UID, data: _estampillerEcriture(_syncableState()), updated_at: new Date().toISOString() });
      }
    } catch (_e2) {}
    console.warn("supaSaveUserState:", e && e.message);
  }
}

// Jeton d'accès lu SANS le SDK (synchrone) — nécessaire dans un handler pagehide où
// l'on ne peut pas attendre une promesse. Même source que telemetry.js : la session
// persistée par le SDK dans localStorage (« sb-<ref>-auth-token »), formats v1/v2.
function _readStoredAccessToken() {
  try {
    const cfg = window.PASSIO_SUPABASE;
    if (!cfg || !cfg.url) return null;
    const ref = (String(cfg.url).match(/https?:\/\/([^.]+)\./) || [])[1];
    const raw = ref && localStorage.getItem("sb-" + ref + "-auth-token");
    if (!raw) return null;
    const j = JSON.parse(raw);
    const s = (j && j.currentSession) ? j.currentSession : j;   // v1 vs v2
    return (s && s.access_token) || null;
  } catch (_e) { return null; }
}

// Sauvegarde de DERNIÈRE CHANCE au passage en arrière-plan / fermeture d'onglet.
// POST REST direct avec keepalive:true → la requête SURVIT au déchargement de la page
// (contrairement au client SDK, dont la socket est tuée → « Failed to fetch » / HTTP 0).
// On persiste aussi le blob en file de secours : si le keepalive échoue (payload
// > ~64 Ko, réseau réellement coupé), le rejeu au boot le récupère.
function supaSaveUserStateBeacon() {
  // Le location.reload() de la déconnexion déclenche pagehide : sans ce garde, le
  // beacon repartait avec l'état du compte SORTANT et recréait sa file en
  // localStorage, juste après la purge.
  if (_accountPurged) return;
  try {
    const cfg = window.PASSIO_SUPABASE;
    if (!cfg || !cfg.url || !cfg.anon) return;
    // Même autorité que `supaSaveUserState` : un placeholder `u_xxx` n'a
    // aucune ligne à pousser, et le keepalive partirait sous le rôle anonyme.
    if (!_uidEstUnCompte()) return;
    if (typeof state === "undefined" || !state || !state.onboarded) return;
    // Même garde que `supaSaveUserState` : le beacon est un chemin d'écriture à
    // part entière, et c'est même LUI qui portait le défaut d'origine.
    if (!_peutPousserEtat()) return;
    // Rien n'a bougé depuis la dernière sauvegarde aboutie → rien à envoyer. Cette
    // garde sert aussi de dédoublonnage : pagehide ET visibilitychange(hidden) tirent
    // tous les deux à la fermeture, le second trouve le drapeau déjà retombé.
    if (!_stateDirty) return;
    // `updated_at` sert ICI de repère LOCAL (ordonnancement de la file,
    // acquittement ciblé) mais n'est PAS envoyé : la base horodate. Deux objets
    // distincts, donc, là où il n'y en avait qu'un — c'est toute la correction.
    const marqueurLocal = new Date().toISOString();
    const payload = { user_id: MY_UID, data: _estampillerEcriture(_syncableState()) };
    const queued = _queuePendingUserState(Object.assign({ updated_at: marqueurLocal }, payload));   // filet : rejoué au boot si le keepalive rate
    // Le timer de debounce déjà armé porte la MÊME génération d'état : le laisser
    // courir produirait un second upsert, ré-horodaté, au retour du bfcache.
    if (_stateSyncTimer) { clearTimeout(_stateSyncTimer); _stateSyncTimer = null; }
    // Retombée du drapeau : seulement si le filet a réellement pris. On ne peut pas
    // attendre la confirmation réseau (le .then ne s'exécute pas quand la page est
    // déchargée), mais baisser le drapeau alors que la mise en file a échoué (quota
    // dépassé) fabriquerait un faux état propre — plus personne ne retenterait.
    if (queued) _stateDirty = false;
    const token = _readStoredAccessToken() || cfg.anon;
    const body = JSON.stringify(payload);
    // Au-delà de la limite keepalive (~64 Ko), le navigateur rejetterait la requête :
    // on ne la tente pas (le blob reste en file, rejoué au boot).
    // ⚠️ La limite porte sur des OCTETS, pas sur des caractères : body.length compte
    // des unités UTF-16, et un état riche en emoji/accents dépasse 64 Ko d'octets bien
    // avant 60 000 caractères — la garde laissait alors passer une requête vouée au rejet.
    let bodyBytes;
    try { bodyBytes = new TextEncoder().encode(body).length; }
    catch (_e) { bodyBytes = body.length * 3; }   // majorant sûr si TextEncoder manque
    if (bodyBytes > 60000) return;
    fetch(cfg.url + "/rest/v1/user_state?on_conflict=user_id", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.anon,
        Authorization: "Bearer " + token,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: body,
      keepalive: true,
    }).then(function (res) {
      // Acquittement CIBLÉ : si l'utilisateur est revenu et a re-sauvegardé entre-temps,
      // la file contient déjà un blob plus récent — cette réponse tardive ne doit pas
      // l'effacer.
      // ⚠️ On efface la file — l'écriture a abouti — mais on NE marque PAS la
      // synchro : la réponse est `return=minimal`, on ne connaît donc pas la
      // valeur retenue par la base, et inscrire une heure locale à sa place
      // remettrait exactement l'autorité qu'on vient de lui retirer.
      // Conséquence assumée : au prochain démarrage, le serveur paraîtra plus
      // récent et son état sera restauré. C'est sans perte — il contient
      // précisément ce que ce beacon vient d'envoyer.
      if (res && res.ok) { _clearPendingUserState(payload.user_id, marqueurLocal); }
    }, function () {}).catch(function () {});
  } catch (e) { console.warn("supaSaveUserStateBeacon:", e && e.message); }
}

// Rejeu au boot d'une sauvegarde restée en file (session précédente coupée en plein
// vol). Garde anti-écrasement : on ne pousse QUE si le blob en attente est plus récent
// que la ligne serveur — sinon un autre appareil (ou le keepalive qui a fini par
// aboutir) a déjà écrit une version au moins aussi neuve, on jette la file.
let _flushingPendingState = false;
// ── QUI A ÉCRIT LA LIGNE EN DERNIER (ETAT-01, suite de la revue du 12/11) ──
// Certaines écritures de CET appareil arrivent en base sans que le repère
// `_stateSyncedAt` avance : le beacon (`return=minimal`, rien à relire) et la
// sauvegarde dont la réponse s'est perdue (« Failed to fetch » au passage en
// arrière-plan). Une file posée ensuite porte donc une base PLUS ANCIENNE que la
// ligne… que l'appareil a lui-même écrite. Comparer à la seule base la jetterait :
// perte hors-ligne sur un appareil SEUL. Chaque blob envoyé porte donc une
// estampille `_ecriture`, mémorisée sur l'appareil : si la ligne a bougé depuis la
// base mais que sa dernière écriture est l'une des nôtres, personne d'autre n'y a
// touché, et le rejeu passe — toujours en compare-et-remplace.
const MES_ECRITURES_PREFIX = "passio_mes_ecritures_";
const MES_ECRITURES_MAX = 30;
function _mesEcritures() {
  try {
    const l = JSON.parse(localStorage.getItem(MES_ECRITURES_PREFIX + MY_UID) || "[]");
    return Array.isArray(l) ? l : [];
  } catch (_e) { return []; }
}
function _estampillerEcriture(data) {
  if (!data || typeof data !== "object") return data;
  const jeton = "e_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  data._ecriture = jeton;
  try {
    const l = _mesEcritures();
    l.push(jeton);
    localStorage.setItem(MES_ECRITURES_PREFIX + MY_UID, JSON.stringify(l.slice(-MES_ECRITURES_MAX)));
  } catch (_e) {}
  return data;
}

// La base de comparaison d'une entrée de file : celle qu'elle porte, sinon le
// repère copié dans son blob, sinon l'époque (le blob n'a jamais vu de ligne).
const BASE_FILE_SANS_LIGNE = "1970-01-01T00:00:00Z";
function _baseDeLaFile(pending) {
  if (pending && typeof pending.base === "string" && pending.base) return pending.base;
  const d = pending && pending.data;
  if (d && typeof d._stateSyncedAt === "string" && d._stateSyncedAt) return d._stateSyncedAt;
  return BASE_FILE_SANS_LIGNE;
}

async function _flushPendingUserState() {
  // Le rejeu est branché sur deux chemins (boot et supaInit/SIGNED_IN) qui peuvent se
  // chevaucher : sans ce verrou, deux SELECT puis deux upserts concurrents du même blob.
  if (_flushingPendingState) return;
  // Session expirée (UXO-02) : la file est GARDÉE, elle se rejouera au retour de la session.
  if (sessionExpiree()) return;
  try {
    if (!_uidEstUnCompte()) {
      // ⚠️ LA FILE D'UN PLACEHOLDER N'A ÉTÉ CRÉÉE QUE PAR LE DÉFAUT LUI-MÊME
      // (le 401 d'un visiteur la remplissait, et ce rejeu la rejouait à chaque
      // démarrage — PATCH, SELECT, INSERT 401). Elle ne se rejouera jamais : on
      // la retire, sinon elle survit sur l'appareil pour rien. Un compte réel
      // n'est pas concerné — sa clé est suffixée par SON uuid.
      if (typeof MY_UID === "string" && MY_UID) _clearPendingUserState(MY_UID);
      return;
    }
    // Clé suffixée par compte : on ne lit QUE sa propre file et on ne détruit jamais
    // celle d'un autre compte de la même origine.
    const raw = localStorage.getItem(_pendingUserStateKey(MY_UID));
    if (!raw) return;
    _flushingPendingState = true;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return;
    let pending;
    try { pending = JSON.parse(raw); } catch (_e) { _clearPendingUserState(MY_UID); return; }
    if (!pending || pending.user_id !== MY_UID || !pending.data) { _clearPendingUserState(MY_UID); return; }

    // ÉCRITURE CONDITIONNELLE (compare-et-remplace), pas un upsert aveugle. Un SELECT
    // suivi d'un upsert laisse la place à une écriture concurrente entre les deux : le
    // temps de l'aller-retour, un autre appareil peut poser un état plus récent, que
    // l'upsert écraserait ensuite sans le voir. Ici la comparaison est faite PAR LA
    // BASE, dans la requête d'écriture elle-même : la ligne n'est remplacée que si son
    // updated_at est encore antérieur au nôtre. Elle protège aussi du décalage
    // d'horloge dans le sens dangereux — un client en retard ne peut plus rien écraser.
    // ⚠️ La comparaison se fait entre DEUX VALEURS SERVEUR, jamais entre une heure
    // client et une heure serveur. `_stateSyncedAt` est désormais la dernière
    // valeur relue de la base : « la ligne n'a pas bougé depuis que je l'ai vue »
    // est un test vérifiable ; « ma montre est plus récente que la ligne » ne
    // l'est pas. Sans ça, l'horodatage serveur aurait FAIT PERDRE ses reprises
    // hors-ligne à tout appareil dont l'horloge retarde de quelques secondes.
    //
    // ⚠️⚠️ CE N'EST PAS UNE GARANTIE D'ORDRE, et il ne faut pas la lire comme
    // telle (correction apportée par la revue croisée du 2026-08-16, vérifiée
    // sur la base : `now()` renvoie l'heure de DÉBUT DE TRANSACTION, pas celle
    // du commit — mesuré identique de part et d'autre d'un pg_sleep(0.3) pendant
    // que clock_timestamp() avançait de 306 ms). Une transaction démarrée avant
    // mais committée après en portera donc un `updated_at` ANTÉRIEUR.
    // `updated_at` est une métadonnée temporelle autoritaire, pas une horloge
    // logique. Le seul ordre réellement fiable serait une révision monotone
    // portée par la ligne (compare-et-remplace) — voir le risque résiduel de
    // SYNC-CLOCK-012 dans passio_qa_registry.json.
    // ⚠️ LA BASE EST CELLE DU BLOB, JAMAIS LE REPÈRE VIVANT (ETAT-01) : voir
    // `_queuePendingUserState`. Une file écrite avant ce correctif n'a pas de
    // `base` : on prend le repère que le blob porte lui-même (`data._stateSyncedAt`).
    // Sans base du tout, le blob n'a jamais vu de ligne serveur : il ne peut que
    // CRÉER la ligne absente, jamais en remplacer une (époque → 0 ligne touchée).
    const baseServeur = _baseDeLaFile(pending);
    let { data: upd, error: upErr } = await supa.from("user_state")
      .update({ data: pending.data })       // le trigger horodate : rien à imposer
      .eq("user_id", MY_UID)
      .lte("updated_at", baseServeur)
      .select("updated_at");
    if (upErr) return;   // réseau/RLS encore KO : on garde la file pour un prochain essai

    if (!upd || upd.length === 0) {
      // Zéro ligne touchée : soit le serveur est déjà au moins aussi récent (rien à
      // rejouer), soit la ligne n'existe pas encore (premier appareil du compte).
      const { data: row, error: selErr } = await supa.from("user_state")
        .select("updated_at, ecriture:data->>_ecriture").eq("user_id", MY_UID).maybeSingle();
      if (selErr) return;
      // La ligne a bougé depuis la base, mais c'est CET appareil qui l'a écrite en
      // dernier (beacon, réponse perdue) : personne d'autre n'y a touché. Le rejeu
      // passe, conditionné à CETTE valeur — un autre appareil qui écrirait entre la
      // lecture et l'écriture ferait toucher 0 ligne, et la file serait gardée.
      if (row && row.ecriture && _mesEcritures().indexOf(row.ecriture) > -1 && row.updated_at) {
        const { data: upd2, error: upErr2 } = await supa.from("user_state")
          .update({ data: pending.data })
          .eq("user_id", MY_UID)
          .lte("updated_at", row.updated_at)
          .select("updated_at");
        if (upErr2 || !upd2 || upd2.length === 0) return;   // garde la file : prochain essai
        try { _applyUserState(pending.data); } catch (_e) {}
        _markStateSynced(upd2[0].updated_at);
        _clearPendingUserState(MY_UID, pending.updated_at);
        try { if (typeof renderEverything === "function") renderEverything(); } catch (_e) {}
        return;
      }
      if (row) {   // un AUTRE appareil a écrit depuis la base du blob : file obsolète, jetée — et dit
        try { if (typeof diagLog === "function") diagLog("rejeu_etat_jete base=" + String(baseServeur).slice(0, 32)); } catch (_e) {}
        _clearPendingUserState(MY_UID, pending.updated_at);
        return;
      }
      // Insertion sans `updated_at` : la base horodate. Envoyer la valeur de la
      // file reviendrait à réintroduire l'autorité client par la porte de secours.
      const { data: ins, error: insErr } = await supa.from("user_state").insert({ user_id: pending.user_id, data: pending.data }).select("updated_at");
      if (insErr) return;
      if (ins && ins[0] && ins[0].updated_at) upd = ins;   // repère = valeur SERVEUR (revue du 12/11), pas l'heure de la file
    }

    // ⚠️ Le rejeu vient de rendre le SERVEUR plus récent que l'état VIVANT : sans
    // réappliquer le blob ici, l'application continue avec l'état chargé au boot tout
    // en se croyant synchronisée — et la prochaine sauvegarde réécrase le rejeu (les
    // follows tout juste restaurés disparaissaient à la modification suivante).
    try { _applyUserState(pending.data); } catch (_e) {}
    // Marquer sur la valeur RENDUE PAR LA BASE quand on l'a : c'est elle qui sera
    // comparée au prochain démarrage. Repli sur l'heure de la file si le chemin
    // « insert » est passé (pas de RETURNING lu) — approximatif mais local.
    _markStateSynced((upd && upd[0] && upd[0].updated_at) || pending.updated_at);
    _clearPendingUserState(MY_UID, pending.updated_at);
    try { if (typeof renderEverything === "function") renderEverything(); } catch (_e) {}
  } catch (e) { console.warn("_flushPendingUserState:", e && e.message); }
  finally { _flushingPendingState = false; }
}

// Applique un blob serveur sur l'état local (sans toucher au seed ni aux posts
// réseau, qui sont rechargés séparément).
function _applyUserState(data) {
  if (!data || typeof data !== "object") return;
  // ADR-009 : un blob poussé par un ancien client porte encore score/passia/
  // transactions/quests. On les jette AVANT de les recopier dans `state`.
  stripLegacyEconomy(data);
  const keepSeed = state.seed, keepSupa = state.supabasePosts;
  window._hydratingState = true;
  try {
    // Les suppressions ne se remplacent pas, elles s'UNISSENT : le blob peut
    // avoir été écrit AVANT une suppression faite ici, et la recopie brute de
    // ses clés ressusciterait le contenu au rafraîchissement suivant.
    const suppressionsLocales = Array.isArray(state.deletedPostIds) ? state.deletedPostIds.slice() : [];
    // ⚠️ MES PUBLICATIONS NE SE REMPLACENT PAS NON PLUS, ELLES S'UNISSENT
    // (2026-11-14). La recopie brute ci-dessous remplaçait `userPosts` par celui
    // du blob serveur : un blob écrit AVANT la dernière publication (ou par un
    // rejeu de file périmé) rendait `[]`, et le post publié sur cet appareil
    // disparaissait du profil à la réouverture — alors qu'il était bien en base.
    // On garde donc les publications locales absentes du blob, mais SEULEMENT
    // celles du compte courant (`authorId === MY_UID`) : un état local laissé par
    // un autre compte ne doit jamais se greffer sur celui-ci.
    const postsLocauxAGarder = (function () {
      try {
        if (typeof MY_UID === "undefined" || !MY_UID || !RE_UID_COMPTE.test(MY_UID)) return [];
        return (Array.isArray(state.userPosts) ? state.userPosts : [])
          .filter(function (p) { return p && p.id && p.authorId === MY_UID; });
      } catch (_e) { return []; }
    })();
    Object.keys(data).forEach((k) => { if (k !== "seed" && k !== "supabasePosts") state[k] = data[k]; });
    state.seed = keepSeed;
    state.supabasePosts = keepSupa;
    if (!Array.isArray(state.userPosts)) state.userPosts = [];
    if (postsLocauxAGarder.length) {
      const parId = new Map(state.userPosts.filter(Boolean).map(p => [p.id, p]));
      const ajouts = postsLocauxAGarder.filter(p => !parId.has(p.id));
      // Un autre appareil peut avoir écrit son état juste avant le choix « Plus tard ».
      for (const local of postsLocauxAGarder) {
        const distant = parId.get(local.id);
        if (!local.sortieDifferee || !distant || distant.authorId !== MY_UID) continue;
        const repriseTerminee = (local.sortieDifferee === "publiee" && !local.sortieARelier)
          || (distant.sortieDifferee === "publiee" && !distant.sortieARelier);
        if (!distant.sortieDifferee || local.sortieDifferee === "publiee") distant.sortieDifferee = local.sortieDifferee;
        if (!distant.eventId && local.eventId) distant.eventId = local.eventId;
        if (distant.eventId || repriseTerminee) delete distant.sortieARelier;
        else if (!distant.sortieARelier && local.sortieARelier) distant.sortieARelier = local.sortieARelier;
      }
      if (ajouts.length) {
        state.userPosts = ajouts.concat(state.userPosts)
          .sort(function (a, b) { return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0); });
      }
    }
    if (!Array.isArray(state.deletedPostIds)) state.deletedPostIds = [];
    fusionnerPostsSupprimes(suppressionsLocales);
    // Le blob peut porter des `userPosts` antérieurs à une suppression (la
    // sienne ou celle d'un autre appareil) : on les évacue tout de suite,
    // avant que quoi que ce soit ne les rende.
    purgerPostsSupprimes();
    state.user = state.user || {};
    if (!Array.isArray(state.user.profiles)) state.user.profiles = [];
    // Dédup par passion dès l'application du blob serveur — nettoie l'état
    // corrompu quelle que soit l'origine (file://, localhost, production).
    (function() {
      const seen = new Set();
      state.user.profiles = state.user.profiles.filter(function(p) {
        if (!p || !p.passion || seen.has(p.passion)) return false;
        seen.add(p.passion);
        // Même réparation que loadState : photoUrl non-http (bug historique) → null.
        if (p.photoUrl && String(p.photoUrl).indexOf("http") !== 0) p.photoUrl = null;
        return true;
      });
    })();
  } finally { window._hydratingState = false; }
  // L'état vient d'être REMPLACÉ sans passer par `saveState` (rejeu d'une file
  // hors ligne, hydratation) : les cartes des colonnes le relisent — voir `saveState`.
  try { if (window.PassioOrdinateur) window.PassioOrdinateur.rafraichir(); } catch (e) {}
}

// Charge l'état du compte depuis Supabase au boot/connexion. Si le serveur a une
// version plus récente (ou si l'appareil est vierge), on l'applique → le profil
// et toutes les données suivent l'utilisateur. Sinon on pousse le local.
// Après une fusion serveur, la passion ACTIVE doit rester vivante.
//
// ⚠️ « Toujours dans la liste fusionnée » ne suffit pas : une passion ARCHIVÉE
// sur un autre appareil reste dans `profiles`, avec `archived:true`. Le test
// d'existence seul rendait donc active une passion rangée. Mesuré avant
// correctif : l'écran affichait « Passion active : 🍳 Cuisine » pendant que le
// Fil, qui ne rend que `passionsVivantes()`, ne la connaissait plus — et le
// Studio publiait dedans.
//
// C'est l'état que tout le lot UI-8 suppose impossible. `currentProfile()`
// (app-06) rend `null` pour une passion archivée, et son commentaire dit
// pourquoi il ne réécrit rien : le nettoyage appartient aux points d'ÉCRITURE.
// `archiverPassion` et `deleteProfile` le font déjà ; la synchronisation était
// le dernier à ne pas le faire.
//
// Fonction NOMMÉE et non bloc en ligne, pour qu'un test puisse exercer le code
// réel plutôt qu'une copie — une copie ne prouverait que sa propre cohérence.
// ══════════════════════════════════════════════════════════════════════════
// RÉINJECTION BORNÉE PAR LE PLAFOND  (2026-09-03)
// ──────────────────────────────────────────────────────────────────────────
// La fusion défensive de `supaLoadUserState` ré-injecte les profils locaux
// absents du serveur — ce qui est juste : ils ont pu être créés entre la
// dernière synchronisation et la fermeture. Mais elle ne consultait AUCUN
// plafond.
//
// Mesuré le 2026-09-03, sur le code livré la veille : deux appareils portant
// chacun TROIS passions DIFFÉRENTES convergeaient vers SIX vivantes. Le
// plafond annonçait « 0 place restante » pendant que le compte en possédait
// six. L'offre payante était contournée sans que personne n'ait rien fait de
// volontaire — il suffisait d'un second téléphone.
//
// ⚠️ ON N'ARCHIVE QUE LES RÉINJECTÉES, JAMAIS CE QUE LE SERVEUR AVAIT DÉJÀ.
// C'est ce qui rendait le correctif « évident » inacceptable, et pourquoi le
// défaut avait été livré tel quel avec sa dette écrite : archiver « le
// surplus » aurait rétrogradé les passions de comptes de production qui en
// portent légitimement plus de trois — le plafond date du 2026-09-01, les
// comptes le précèdent. Ici l'état SERVEUR fait foi et n'est jamais touché ;
// seules les entrées que cette fusion ajoute peuvent être rangées.
//
// ⚠️ RIEN N'EST SUPPRIMÉ, RIEN N'EST FACTURÉ. Les surnuméraires arrivent
// `archived: true` : elles sont donc dans la liste des archives, d'où
// l'utilisateur les reprend quand il veut (échange). Aucune entrée n'est
// inscrite au journal des changements — le compte n'a rien demandé.
//
// ⚠️ FONCTION NOMMÉE, et c'est délibéré : un test doit exercer le code RÉEL.
// Une copie de ces règles dans un spec ne prouverait que sa propre cohérence —
// le dépôt a déjà payé ce défaut (`audit-tests-creux.js` existe pour ça), et
// `restaurerPassionActiveApresFusion` juste en dessous a été extraite pour la
// même raison.
//
// ⚠️ AUCUNE HORLOGE ICI. `archivedAt` reste à 0 : la fusion n'est pas un geste
// d'utilisateur, et une date inventée mentirait dans la liste des archives.
function reinjecterProfilsLocauxBornes(profilsServeur, aReinjecter) {
  const serveur = Array.isArray(profilsServeur) ? profilsServeur : [];
  const ajouts = Array.isArray(aReinjecter) ? aReinjecter : [];
  if (!ajouts.length) return serveur;

  const vivantesServeur = serveur.filter(function (p) { return p && !p.archived; }).length;

  // Le plafond vit dans app-06 (`PASSIONS_OFFERTES`), chargé APRÈS ce fichier :
  // on le lit paresseusement. Son absence — comme un kill switch — vaut « pas
  // de plafond » : un drapeau coupé ne doit jamais ranger une passion.
  let places = Infinity;
  try {
    if (typeof plafondPassionsActif === "function" && plafondPassionsActif()
        && typeof PASSIONS_OFFERTES !== "undefined") {
      places = Math.max(0, PASSIONS_OFFERTES - vivantesServeur);
    }
  } catch (e) { places = Infinity; }

  let reprises = 0;
  const bornees = ajouts.map(function (p) {
    if (!p || p.archived) return p;              // déjà rangée : rien à décider
    if (reprises < places) { reprises++; return p; }
    const c = Object.assign({}, p);
    c.archived = true;
    if (!c.archivedAt) c.archivedAt = 0;
    return c;
  });
  return serveur.concat(bornees);
}

function restaurerPassionActiveApresFusion(localCurrentId) {
  if (!state || !state.user) return;
  var profils = Array.isArray(state.user.profiles) ? state.user.profiles : [];
  var archivee = function (id) {
    var pr = profils.find(function (p) { return p.id === id; });
    return !!(pr && pr.archived);
  };
  if (localCurrentId && profils.some(function (p) { return p.id === localCurrentId; })
      && !archivee(localCurrentId)) {
    state.user.currentProfileId = localCurrentId;
  }
  // Filet commun : quelle que soit la provenance de la valeur — locale
  // restaurée ci-dessus, ou reçue du serveur — on retombe sur la première
  // VIVANTE, jamais sur `profiles[0]` qui peut être archivée.
  if (archivee(state.user.currentProfileId)) {
    var vivantes = profils.filter(function (p) { return !p.archived; });
    if (vivantes.length) state.user.currentProfileId = vivantes[0].id;
  }
}

// ⚠️ « L'ÉTAT DU COMPTE EST-IL ARRIVÉ ? » — LE SEUL MOYEN DE LE SAVOIR.
// `passio:app-ready` part au CHARGEMENT du script d'application, donc AVANT que
// `boot()` ait fini d'attendre le réseau : tout module qui décide quelque chose
// sur le contenu du compte à ce moment-là décide sur un état VIDE. C'est ce qui
// laissait `migrerPreferences` (js/first-run.js) prendre un vrai compte pour un
// compte neuf. Le drapeau est posé à CHAQUE sortie de `supaLoadUserState`, y
// compris les sorties précoces (pas de session, pas de SDK) : « le verdict est
// rendu » n'est pas « le serveur a répondu ».
window._etatCompteCharge = false;

// Rejeu de la lecture d'état. ⚠️ IL NE SUFFIT PAS DE RELIRE : `supaLoadUserState`
// applique le blob serveur sur `state` mais ne REPEINT rien — appelée hors du
// boot, sa restauration resterait invisible jusqu'au prochain rendu spontané.
// Même raison que le `renderEverything()` du rejeu d'écriture (`supaInit`).
async function _repriseUserState() {
  const restaure = await supaLoadUserState();
  if (restaure) {
    // Le blob rejoué porte `selectedFeedPassions` et `user.profiles` : le Set
    // runtime doit les suivre (borné aux passions du compte), sinon le Fil
    // repeint sur la sélection d'avant le rejeu.
    try { restoreFeedPassions(); } catch (_e) {}
    try { if (typeof renderEverything === "function") renderEverything(); } catch (_e) {}
  }
}
function _noterRepriseUserState() {
  try { noterLectureAReprendre("user_state", _repriseUserState); } catch (_e) {}
}

// Au démarrage, saveState() marque aussi comme modifié un compte dont
// l’accueil était déjà terminé. Seule la ligne tout juste relue peut
// établir qu'il n'y a rien à envoyer. Une date seule ne suffit jamais.
function _etatDejaSynchronise(ouverture, compteLu, ligne) {
  try {
    if (!ouverture || !ouverture.reutilisable() || MY_UID !== compteLu ||
        _uidProprietaireEtat !== compteLu || !_stateDirty || _savingUserState ||
        _saveUserStateAgain || _flushingPendingState || window._hydratingState ||
        localStorage.getItem(_pendingUserStateKey(compteLu)) !== null) return false;
    if (!ligne || typeof ligne.updated_at !== "string" ||
        ligne.updated_at !== state._stateSyncedAt || !Number.isFinite(Date.parse(ligne.updated_at)) ||
        !ligne.data || typeof ligne.data !== "object" || Array.isArray(ligne.data)) return false;
    // Comparer la représentation JSON envoyée. JSONB peut réordonner les
    // clés des objets, mais chaque position d'une liste est significative.
    // Seules l'estampille du prochain envoi et la date de la précédente
    // synchronisation sont techniques et exclues à la racine.
    function identiques(a, b, profondeur) {
      if (a === b) return true;
      if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
          profondeur > 64 || Array.isArray(a) !== Array.isArray(b)) return false;
      const cles = x => profondeur ? Object.keys(x) :
        Object.keys(x).filter(k => k !== "_ecriture" && k !== "_stateSyncedAt");
      const liste = cles(a);
      return liste.length === cles(b).length && liste.every(k =>
        Object.prototype.hasOwnProperty.call(b, k) && identiques(a[k], b[k], profondeur + 1));
    }
    return identiques(JSON.parse(JSON.stringify(_syncableState())), ligne.data, 0);
  } catch (e) { return false; }
}

async function supaLoadUserState(ouverture) {
  // Les sorties sans lecture (visiteur, hors ligne) signalent toujours la fin.
  let lectureCourante = () => true;
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal) return false;
    if (typeof MY_UID === "undefined" || !MY_UID) return false;
    // ⚠️ UN VISITEUR N'A PAS D'ÉTAT DE COMPTE À LIRE (2026-10-11). `MY_UID` vaut
    // alors le `u_<aléatoire>` de `getMyUserId()` : la lecture ne peut rendre
    // qu'un 200 vide, et elle part en TÊTE de `supaInit`, AVANT le fil — un
    // aller-retour réseau payé par chaque visiteur avant de voir une publication.
    // Mesuré sur les journaux de production (24 h) : 3 906 lectures `user_state`
    // sous un identifiant de visiteur, aucune utile. Même autorité que les
    // écritures (`_uidEstUnCompte`, plus haut) ; la sortie passe par `finally`,
    // donc `_etatCompteCharge` est posé comme sur toute sortie précoce.
    if (!_uidEstUnCompte()) return false;
    const compteLu = MY_UID, etatLu = state;
    let uidInitial, attenteInitiale;
    try {
      uidInitial = localStorage.getItem("passio_uid");
      attenteInitiale = localStorage.getItem(CLE_RESTAURATION_REQUISE);
    } catch (e) {}
    lectureCourante = () => {
      if (_accountPurged || MY_UID !== compteLu || state !== etatLu) return false;
      // L'autre onglet peut avoir changé de compte avant l'événement storage.
      try {
        const uid = localStorage.getItem("passio_uid");
        const attente = localStorage.getItem(CLE_RESTAURATION_REQUISE);
        // Si un autre compte est déjà enregistré, même une lecture lancée
        // juste après la bascule appartient à l'ancien onglet.
        if (uid !== compteLu && (uid !== uidInitial || RE_UID_COMPTE.test(uid))) return false;
        if (attente && attente !== attenteInitiale && attente !== compteLu) return false;
      } catch (e) {}
      return true;
    };
    // Ce témoin appartient à UN appel de boot. Le booléen retourné décrit une
    // fusion, pas le succès de la lecture (un état local à jour renvoie false).
    // Ne jamais réutiliser une lecture échouée, interrompue ou d'un autre compte.
    function termine(fusion) {
      if (ouverture && lectureCourante() && ouverture.reutilisable()) ouverture.etatLu = true;
      return fusion;
    }
    const { data, error } = await supa.from("user_state").select("data,updated_at").eq("user_id", compteLu).maybeSingle();
    if (!lectureCourante()) return false;
    if (error) {
      // ⚠️ UNE COUPURE RÉSEAU N'EST PAS UN REFUS, ET LA CONFONDRE COÛTE LA
      // SESSION. Sans restauration confirmée, `_peutPousserEtat()` interdit
      // TOUTE écriture d'état jusqu'au prochain démarrage (garde volontaire :
      // une lecture ratée ne doit jamais effacer un compte). Une seconde de
      // réseau perdue au boot gelait donc l'état du compte pour toute la
      // session, en silence. On se réinscrit pour être rejoué au retour.
      if (estEchecReseau(error)) _noterRepriseUserState();
      console.warn("supaLoadUserState:", error.message);
      return false;
    }
    // La lecture a abouti : plus rien à rejouer, et le crédit d'essais est rendu.
    acquitterLecture("user_state");
    if (!data) {
      // Aucune sauvegarde serveur → on pousse l'état local (création de la ligne).
      // Aucune ligne = compte qui n'a encore RIEN à lui : le verdict est « non ».
      window._comptePassionsServeur = false;
      // ⚠️ « PAS DE LIGNE » EST UNE RÉPONSE, PAS UN ÉCHEC. La lecture a abouti :
      // il n'y a rien à restaurer, donc rien à protéger, et la création de la
      // ligne ci-dessous doit pouvoir passer. Ne pas lever ici laisserait un
      // compte neuf incapable d'écrire son état, pour toujours.
      _restaurationConfirmee(compteLu);
      await supaSaveUserState();
      return termine(false);
    }
    // ⚠️ VERDICT LU SUR LE BLOB SERVEUR, PAS SUR `state`. « Ce compte a-t-il ses
    // propres passions ? » ne peut pas se lire dans l'état local d'un appareil
    // qui vient d'explorer : il y trouverait les passions de l'EXPLORATION et
    // conclurait que le compte les possède. Seul ce que le serveur renvoie
    // appartient au compte. Consommé par `migrerPreferences` (js/first-run.js),
    // qui n'adopte les choix d'un visiteur que dans un compte qui n'en a aucun.
    try {
      const _blob = data.data || {};
      const _sel = Array.isArray(_blob.selectedFeedPassions) ? _blob.selectedFeedPassions : [];
      const _prof = (_blob.user && Array.isArray(_blob.user.profiles)) ? _blob.user.profiles : [];
      // ⚠️ `_parDefaut` EST EXCLU DES DEUX CÔTÉS, ET C'EST NÉCESSAIRE. C'est le
      // profil de remplissage fabriqué par `boot()` quand le serveur ne rend rien
      // (« Musique »), pas un choix. L'exclure des seuls PROFILS ne suffisait
      // pas : un client antérieur à ce correctif a pu recopier son identifiant
      // dans `selectedFeedPassions`, où le marqueur ne survit pas — seul
      // l'IDENTIFIANT voyage. Un compte NEUF dont le lien de confirmation a été
      // ouvert dans un autre navigateur (cas ordinaire sur mobile) passait alors
      // pour un compte qui a déjà ses passions, et le visiteur perdait les
      // siennes. On soustrait donc de `_sel` ce que seul le remplissage porte.
      const _remplissage = Object.create(null);
      _prof.forEach(function (pr) { if (pr && pr.passion && pr._parDefaut) _remplissage[pr.passion] = 1; });
      const _choisies = _prof.filter(function (pr) { return pr && pr.passion && !pr.archived && !pr._parDefaut; });
      _choisies.forEach(function (pr) { delete _remplissage[pr.passion]; });
      const _selReel = _sel.filter(function (id) { return id && !_remplissage[id]; });
      window._comptePassionsServeur = !!(_selReel.length || _choisies.length);
    } catch (_e) {}
    const serverTs = data.updated_at ? new Date(data.updated_at).getTime() : 0;
    const localTs = state._stateSyncedAt ? new Date(state._stateSyncedAt).getTime() : 0;
    // Appareil vierge (pas onboardé) OU serveur plus récent → on restaure.
    if (!state.onboarded || serverTs > localTs) {
      // ⚠️ Ne PAS écraser des profils locaux par un état serveur VIDE (compte
      // fraîchement créé / purgé, sync pas encore poussée) — sinon le profil par
      // défaut tout juste créé au boot disparaît. On pousse plutôt le bon état local.
      const incoming = data.data || {};
      const incomingProfiles = (incoming.user && Array.isArray(incoming.user.profiles)) ? incoming.user.profiles : [];
      const localProfiles = (state.user && Array.isArray(state.user.profiles)) ? state.user.profiles : [];
      if (incomingProfiles.length === 0 && localProfiles.length > 0) {
        state.onboarded = true; // session active = compte onboardé
        // La lecture a abouti : l'appareil a vu le compte, il peut écrire.
        _restaurationConfirmee(compteLu);
        await supaSaveUserState();
        return termine(false);
      }
      // Mémorise le currentProfileId local AVANT l'écrasement (pour le restaurer si valide).
      const localCurrentId = state.user && state.user.currentProfileId;
      // ⚠️ ET LE JOURNAL DES CHANGEMENTS DE PASSION. Il porte un QUOTA : la
      // règle de fusion « le serveur plus récent gagne » y serait une porte
      // dérobée — vider `localStorage`, ou arriver avec un blob serveur écrit
      // avant les derniers archivages, rendrait des changements déjà consommés.
      // On garde donc le journal QUI EN COMPTE LE PLUS, jamais le plus récent.
      const localJournal = (state.user && state.user.passionChanges
        && Array.isArray(state.user.passionChanges.entries))
        ? state.user.passionChanges.entries : [];
      _applyUserState(data.data);
      try {
        const _nbArchives = function (l) {
          // Même prédicat qu'`_estChangementFacturable` (app-06) : une entrée
          // faite en démo (`compte: false`) ne compte NULLE PART, fusion incluse.
          return (Array.isArray(l) ? l : [])
            .filter(function (e) { return e && e.type === "archive" && e.compte !== false; }).length;
        };
        const srvJournal = (state.user && state.user.passionChanges
          && Array.isArray(state.user.passionChanges.entries))
          ? state.user.passionChanges.entries : [];
        if (_nbArchives(localJournal) > _nbArchives(srvJournal)) {
          state.user.passionChanges = { entries: localJournal };
        } else {
          state.user.passionChanges = { entries: srvJournal };
        }
      } catch (e) { console.warn("passionChanges (fusion) :", e && e.message); }
      // Fusion défensive : ré-injecte les profils locaux ABSENTS du serveur (créés
      // entre la dernière sync et la fermeture) ET les versions locales des profils
      // MODIFIÉS (contenu plus récent — photo, bio, photoUrl…).
      // ⚠️ Comparaison par PASSION (pas par ID) : le fallback de reconstruction crée
      // des uid() neufs → les IDs locaux et serveur peuvent diverger pour la même
      // passion, causant des doublons si on compare par id.
      if (localProfiles.length > 0) {
        const serverPassions = new Set((state.user.profiles || []).map(p => p.passion).filter(Boolean));
        const missing = localProfiles.filter(p => p.passion && !serverPassions.has(p.passion));
        if (missing.length > 0) {
          state.user.profiles = reinjecterProfilsLocauxBornes(state.user.profiles || [], missing);
        }
        // Pour les profils présents des deux côtés : si la version locale porte une
        // photo (base64 ou URL Storage) absente côté serveur, on la réinjecte.
        // Matching par passion (pas par id) pour la même raison.
        state.user.profiles = state.user.profiles.map(function(sp) {
          const lp = localProfiles.find(function(p) { return p.passion && p.passion === sp.passion; });
          if (!lp) return sp;
          const merged = Object.assign({}, sp);
          if (!merged.photo && lp.photo) merged.photo = lp.photo;
          if (!merged.photoUrl && lp.photoUrl) merged.photoUrl = lp.photoUrl;
          if (!merged.bio && lp.bio) merged.bio = lp.bio;
          // Lot UI-8 : l'état « archivée » est une donnée locale récente que le
          // serveur peut ignorer (blob écrit avant l'archivage). On ne la
          // réinjecte QUE s'il n'en a aucune — sinon une restauration serveur
          // serait annulée par un vieil état local.
          if (merged.archived === undefined && lp.archived !== undefined) merged.archived = lp.archived;
          // ⚠️ MAIS UN GESTE DATÉ PLUS RÉCENT QUE CELUI DU SERVEUR GAGNE
          // (2026-11-14). Sans date, la règle ci-dessus donnait TOUJOURS raison
          // au serveur : une passion réactivée ici (restauration, ou choisie au
          // Studio pour y publier) dont l'envoi n'avait pas abouti était
          // RE-ARCHIVÉE à la réouverture par un blob du 1er septembre —
          // « ma passion Course à pied a disparu ». On ne compare que des gestes
          // DATÉS des deux côtés : une restauration locale (`restoredAt`) contre
          // l'archivage serveur, un archivage local contre une restauration
          // serveur datée. Un archivage sans date (`archivedAt: 0`, posé par une
          // fusion) ne gagne jamais.
          try {
            const _dLoc = Number(lp.restoredAt) || 0;
            if (lp.archived === false && sp.archived === true && _dLoc > (Number(sp.archivedAt) || 0)) {
              merged.archived = false;
              delete merged.archivedAt;
              merged.restoredAt = _dLoc;
            } else if (lp.archived === true && !sp.archived && Number(sp.restoredAt) > 0
                       && (Number(lp.archivedAt) || 0) > Number(sp.restoredAt)) {
              merged.archived = true;
              merged.archivedAt = Number(lp.archivedAt);
            }
          } catch (_e) {}
          return merged;
        });
        // Dédup final : s'il reste deux profils pour la même passion (ne devrait
        // plus arriver avec la correction ci-dessus, mais garde de sécurité),
        // on ne garde que le premier.
        const seenPassions = new Set();
        state.user.profiles = state.user.profiles.filter(function(p) {
          if (!p.passion || seenPassions.has(p.passion)) return false;
          seenPassions.add(p.passion);
          return true;
        });
        // Re-pousse immédiatement si des différences ont été fusionnées.
        setTimeout(function() { try { if (lectureCourante()) supaSaveUserState(); } catch(_e) {} }, 0);
      }
      // Restaure le profil actif local, et garantit qu'il est VIVANT.
      restaurerPassionActiveApresFusion(localCurrentId);
      // Une passion où j'ai publié APRÈS l'avoir archivée revient (app-06,
      // 2026-11-14). Différé : l'appareil doit d'abord être autorisé à écrire.
      setTimeout(function () {
        try { if (lectureCourante() && typeof reactiverPassionsPubliees === "function") reactiverPassionsPubliees(); }
        catch (_e) { if (typeof diagLog === "function") diagLog("reactiver_passions_fusion " + (_e && _e.message)); }
      }, 0);
      state._stateSyncedAt = data.updated_at;
      // ⚠️ L'état du compte est là : l'appareil peut de nouveau écrire.
      _restaurationConfirmee(compteLu);
      // supaLoadUserState n'est appelée qu'avec une session active → l'utilisateur
      // est connecté, donc onboardé (évite de retomber sur la landing).
      state.onboarded = true;
      window._hydratingState = true;
      try { saveState(); } finally { window._hydratingState = false; }
      return termine(true);
    }
    // État local au moins aussi récent. Conserver toute vraie modification
    // hors ligne, même si les deux appareils ont le même repère serveur.
    _restaurationConfirmee(compteLu);
    if (_etatDejaSynchronise(ouverture, compteLu, data)) _stateDirty = false;
    else await supaSaveUserState();
    return termine(false);
  } catch (e) {
    if (!lectureCourante()) return false;
    if (estEchecReseau(e)) _noterRepriseUserState();
    console.warn("supaLoadUserState:", e && e.message);
    return false;
  }
  finally { if (lectureCourante()) window._etatCompteCharge = true; }
}

// Miniature CDN : transforme une URL Supabase Storage publique en version
// redimensionnée (transformation d'image Supabase) pour le fil — beaucoup plus
// légère. Laisse les autres URLs (base64, externes) intactes. Pleine résolution
// conservée pour le visualiseur plein écran.
// ── Version LÉGÈRE d'une image de publication (2026-09-21) ────────────────
// Depuis ce lot, une photo de PUBLICATION existe en DEUX objets Storage :
//   photos/<uid>/<id>.jpg              l'original réduit (≤ 2048 px, comme avant)
//   photos/<uid>/<id>.jpg.v720.webp    la version d'affichage (720 px de large)
// et `media_url` désigne la LÉGÈRE : c'est elle que toute surface montre —
// aucune surface de PASSIO n'est plus large que 540 px CSS (.app-shell), le
// fil demandait déjà 700 px à la transformation d'image. La grande se dérive
// (`imageGrande`) et reste l'original de référence ; elle n'est affichée
// nulle part aujourd'hui, et le dire vaut mieux que l'inventer un usage.
// Le marqueur est dans le NOM DU FICHIER : une URL se suffit, aucune colonne,
// aucune requête, aucun 404 d'essai — un média d'avant n'a pas de marqueur et
// suit exactement le chemin d'avant (transformation d'image à la demande).
// Le nom de la légère CONSERVE le nom complet de la grande (extension comprise)
// avant le marqueur : la grande s'en déduit sans deviner son format (la légère
// est encodée en WebP quand le navigateur sait le faire, la grande garde le
// format de la source — les deux extensions diffèrent presque toujours). La
// contre-revue du 21/09 a retrouvé la première forme, `<id>.v720.webp`, qui
// perdait cette extension : quelques photos du jour la portent encore, et pour
// elles la grande n'est PAS dérivable (`imageGrande` rend la légère,
// `cheminsImageStorage` tente les formats connus à la suppression).
const IMAGE_LEGERE_LARGEUR = 720;
const IMAGE_LEGERE_MARQUEUR = ".v" + IMAGE_LEGERE_LARGEUR;
const _RE_IMAGE_LEGERE = /\.v720\.(jpe?g|png|webp)(?=$|[?#])/i;
const _RE_EXT_IMAGE_GRANDE = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i;
const _EXTENSIONS_GRANDE_INCONNUE = [".jpg", ".jpeg", ".png", ".webp"];
function estImageLegere(url) {
  return typeof url === "string" && _RE_IMAGE_LEGERE.test(url.split("?")[0].split("#")[0]);
}
// L'original réduit, à côté de la légère. Une URL sans marqueur est rendue
// telle quelle ; une légère de première forme (extension de la grande perdue)
// est rendue telle quelle aussi — la meilleure image CERTAINE, jamais une
// URL devinée qui ferait un 404.
function imageGrande(url) {
  if (typeof passioMediaProteges !== "undefined" && passioMediaProteges) {
    var prive = passioMediaProteges.parser(url) || passioMediaProteges.local(url);
    if (prive) return passioMediaProteges.route(url).replace(/\/v720$/, "/original");
  }
  if (!estImageLegere(url)) return url;
  var sans = url.replace(/\.v720\.(jpe?g|png|webp)/i, "");
  return _RE_EXT_IMAGE_GRANDE.test(sans.split("?")[0].split("#")[0]) ? sans : url;
}
// Chemins Storage à retirer pour un chemin (ou une URL) de média : lui-même,
// et, pour une légère, la grande à côté. Première forme : on tente les
// formats connus (`remove` ignore les chemins absents). Une suppression qui
// n'emporte que la légère laisse la grande — l'objet le plus lourd — facturée
// pour toujours, sans erreur ni trace.
function cheminsImageStorage(chemin) {
  if (typeof chemin !== "string" || !chemin) return [];
  var propre = chemin.split("?")[0].split("#")[0];
  if (!estImageLegere(propre)) return [propre];
  var sans = propre.replace(/\.v720\.(jpe?g|png|webp)$/i, "");
  if (_RE_EXT_IMAGE_GRANDE.test(sans)) return [propre, sans];
  return [propre].concat(_EXTENSIONS_GRANDE_INCONNUE.map(function (ext) { return sans + ext; }));
}
window.estImageLegere = estImageLegere;
window.imageGrande = imageGrande;
window.cheminsImageStorage = cheminsImageStorage;

// PRIVATE MEDIA CLIENT v1 — aucune URL signée, aucun jeton conservé par ce module.
var passioMediaProteges = (function () {
  var UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  var RE = new RegExp("^/private-media/(posts|stories)/([A-Za-z0-9_-]{1,120})/(" + UUID + ")/(original|v720|poster)$");
  var MAX = 27262976, IMAGES = 33554432, epoch = 0, epochIdentite = 0, attendu, bloque = null;
  var controles = new Set(), controlesEcriture = new Set(), canaux=new Map(), images = new Map(), imageOctets = 0, media = null, mediaSeq = 0;
  var file = [], actifs = 0, imagesEnCours = new Map(), installe = false, invalidations=[],annulations=0,repriseTransport=null,registrationsVues=new WeakSet(),workersVus=new WeakSet(),observateurImages=null,enAttente=new Set(),tickAvance=null;
  // FLUIDITÉ (2026-12-11) — une photo protégée coûte 0,7 s (courtier chaud) à 2,5 s
  // (froid), mesuré en production, et rien n'en est gardé d'une ouverture à l'autre
  // (ADR-014 : `no-store`). La charger seulement une fois À L'ÉCRAN, deux à la fois,
  // laissait donc chaque carte du fil vide pendant qu'on la regardait. Elle part
  // désormais EN AVANCE (moins d'un écran avant d'entrer), quatre à la fois, et ce
  // qui est réellement sous les yeux passe devant ce qui est préchargé. Une image
  // LOINTAINE ne charge toujours rien : la marge est bornée, jamais « tout le fil ».
  // Quatre de front ne change PAS la borne mémoire d'avant (deux fichiers de 26 Mio en
  // vol) : elle se compte désormais en OCTETS reçus, le courtier ne déclarant pas
  // toujours `Content-Length` — le téléchargement qui la franchit est refusé.
  var IMAGES_DE_FRONT=4,ESSAIS_VISUEL=[1500,5000],volImages=0;
  var IMAGE_NEUTRE="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  var cacheGate=Promise.resolve();
  function erreur() { return new Error("media_protege_indisponible"); }
  var imageHorsEcran = erreur();
  function verifierCibles(element, imageAdmise) {
    if ((element && !proche(element)) || (imageAdmise && !imageAdmise())) throw imageHorsEcran;
  }
  function compte() { return typeof MY_UID === "string" && new RegExp("^" + UUID + "$", "i").test(MY_UID) ? MY_UID : null; }
  function parser(value) {
    if (typeof value !== "string" || value.indexOf("https://media.passio.invalid/private-media/") !== 0) return null;
    var u; try { u = new URL(value); } catch (_) { return null; }
    if (u.origin !== "https://media.passio.invalid" || u.username || u.password || u.search || u.hash) return null;
    var m = RE.exec(value.slice("https://media.passio.invalid".length)); return m ? { type: m[1], id: m[2], asset: m[3], variant: m[4] } : null;
  }
  function local(value) {
    if(typeof value!=="string")return null;
    var u; try { u = new URL(value, location.origin); } catch (_) { return null; }
    var brut=value.indexOf(location.origin+"/")===0?value.slice(location.origin.length):value.charAt(0)==="/"?value:null;
    if (u.origin !== location.origin || u.username || u.password || u.search || u.hash || brut!==u.pathname) return null;
    var m = RE.exec(u.pathname); return m ? { type: m[1], id: m[2], asset: m[3], variant: m[4] } : null;
  }
  function route(value, contexte) {
    var p = parser(value) || local(value);
    if (!p) return typeof value === "string" && /media\.passio\.invalid/i.test(value) ? "" : value;
    if (contexte) {
      if (!/^(posts|stories)$/.test(contexte.type) || !/^[A-Za-z0-9_-]{1,120}$/.test(contexte.id || "")) return "";
      p.type = contexte.type; p.id = contexte.id;
    }
    return location.origin + "/private-media/" + p.type + "/" + p.id + "/" + p.asset + "/" + p.variant;
  }
  function contextualiser(obj, contexte) {
    function copie(v, profondeur) {
      if (typeof v === "string") return route(v, contexte);
      if (!v || typeof v !== "object") return v;
      if (profondeur > 6) return null;
      // Un tableau de NOMBRES (les points d'un trait de dessin, 2026-11-26) ne porte
      // aucune adresse : borné à 1 200, pas à 128 — sinon un trait de plus de 64
      // points s'affichait coupé dans les deux lecteurs.
      if (Array.isArray(v) && v.length && v.every(function (x) { return typeof x === "number"; })) return v.slice(0, 1200);
      if (Array.isArray(v)) return v.slice(0, 128).map(function (x) { return copie(x, profondeur + 1); });
      var res = {}; Object.keys(v).slice(0, 128).forEach(function (k) {
        if (k !== "__proto__" && k !== "constructor" && k !== "prototype") res[k] = copie(v[k], profondeur + 1);
      }); return res;
    }
    var res = Object.assign({}, obj);
    ["image", "video", "audio", "poster", "media", "overlays", "sharedReelData"].forEach(function (k) { if (Object.prototype.hasOwnProperty.call(res, k)) res[k] = copie(res[k], 0); });
    return res;
  }
  function retirer(entry) {
    if (!entry) return;
    entry.cibles.forEach(function (c) {
      if (c.element.getAttribute(c.attribut) === entry.url) {
        if (c.element.pause) c.element.pause(); c.element.removeAttribute(c.attribut);
        if (c.element.load && c.attribut === "src") c.element.load();
      }
    }); URL.revokeObjectURL(entry.url);
  }
  function purgerCaches(){
    if(typeof caches==="undefined")return cacheGate;
    async function purger(){
      for(var nom of await caches.keys()){
        var cache=await caches.open(nom);
        for(var request of await cache.keys()){
          var url=new URL(request.url);
          if(url.origin===location.origin&&url.pathname.indexOf("/private-media/")===0)await cache.delete(request);
        }
      }
    }
    cacheGate=cacheGate.then(purger,purger);
    // Le rejet reste dans cacheGate et ferme session(). Cet observateur evite seulement
    // un rejet global non gere pour les invalidations synchrones du callback Auth.
    cacheGate.catch(function(){});return cacheGate;
  }
  function invalider(nouveau, transportSeulement) {
    var ancien = compte();
    var lectureSeule=transportSeulement===true && nouveau===ancien && (attendu===undefined||attendu===nouveau) && !bloque;
    epoch++;
    if(!lectureSeule){epochIdentite++;controlesEcriture.forEach(function(c){c.abort();});controlesEcriture.clear();}
    attendu = nouveau; bloque = nouveau === undefined ? ancien : null;
    repriseTransport=null;
    purgerCaches();
    canaux.forEach(function(c,port){c.annule=true;clearTimeout(c.timer);port.postMessage({type:"PASSIO_PRIVATE_MEDIA_CANCEL",nonce:c.nonce,epoch:epoch});c.timer=setTimeout(function(){canaux.delete(port);c.terminer();port.close();},1000);});
    controles.forEach(function (c) { c.abort(); }); controles.clear();
    file.splice(0).forEach(function (t) { t.rejeter(erreur()); });
    imagesEnCours.clear();
    images.forEach(retirer); images.clear(); imageOctets = 0;
    if (media) { media.abort.abort(); retirer(media.entry); media = null; } mediaSeq++;
    if(!lectureSeule)invalidations.forEach(function(f){f();});
    if (typeof document !== "undefined") document.querySelectorAll("[data-pmp-epoch]").forEach(function (el) {
      if (el.pause) el.pause(); el.removeAttribute("src"); el.removeAttribute("poster"); el.removeAttribute("data-pmp-epoch");
      el.removeAttribute("data-video-public-src");
      el.removeAttribute("data-pmp-src");el.removeAttribute("data-pmp-poster");delete el._pmpChargements;delete el._pmpObservation;delete el._pmpEssais;delete el._pmpEvince;enAttente.delete(el);
      if(observateurImages)observateurImages.unobserve(el);
      if (el.load) el.load();
      delete el._pmpReferences;
    });
    if (typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: "PASSIO_PRIVATE_MEDIA_INVALIDATE", epoch: epoch });
  }
  function retenirDom(){return typeof document==="undefined"?[]:Array.from(document.querySelectorAll("[data-pmp-epoch]")).map(function(el){return {element:el,refs:Object.assign({},el._pmpReferences||{})};});}
  // DÉSABONNEMENT CONFIRMÉ (2026-12-26). Le retrait d'un abonnement refusait bien la
  // lecture SUIVANTE, mais l'image déjà décodée restait affichée au même compte faute
  // d'invalidation. Même cycle que la relève du relais : époque de LECTURE seulement
  // (écritures en cours, identité, préférences intactes), lectures en vol annulées,
  // Blobs révoqués, caches purgés, puis chaque visuel repart par une lecture NEUVE —
  // droits relus par le courtier. N'agit que pour le compte capturé AVANT l'écriture
  // (`capture()`), toujours courant, hors de toute transition d'identité : une réponse
  // tardive ne touche jamais un autre compte.
  function relireAutorisations(c) {
    var auteur = compte();
    if (!c || !auteur || c.uid !== auteur || c.epoch !== epochIdentite || bloque || (attendu !== undefined && attendu !== auteur)) return false;
    var enAttenteRelais = !!(repriseTransport && repriseTransport.uid === auteur);
    var reprise = enAttenteRelais ? repriseTransport.noeuds : retenirDom(), copies = [];
    images.forEach(function (e) { copies.push(e.url); }); if (media && media.entry) copies.push(media.entry.url);
    invalider(auteur, true);
    if (typeof document !== "undefined") {
      // Une copie hors `cibles` (visionneuse plein écran) : décodée, elle survit à la révocation.
      document.querySelectorAll("img, a, video, source").forEach(function (el) {
        ["src", "href", "poster"].forEach(function (a) {
          if (copies.indexOf(el.getAttribute(a)) === -1) return;
          var visionneuse = el.closest && el.closest("#fullImgViewer"); if (visionneuse) visionneuse.remove(); else el.removeAttribute(a);
        });
      });
    }
    reprise.forEach(function (r) { var el = r.element; if (!el.isConnected) return;
      if (el.tagName === "IMG" && local(r.refs.src || "")) el.setAttribute("data-pmp-src", r.refs.src);
      else if ((el.tagName === "VIDEO" || el.tagName === "AUDIO") && local(r.refs.video || r.refs.src || "")) el.setAttribute("data-video-public-src", r.refs.video || r.refs.src);
      if (local(r.refs.poster || "")) el.setAttribute("data-pmp-poster", r.refs.poster);
    });
    // Une relève du relais encore attendue garde ses nœuds pour `controllerchange`.
    if (enAttenteRelais) repriseTransport = { uid: auteur, noeuds: reprise };
    if (installe && typeof document !== "undefined") monter(document);
    return true;
  }
  // Un renouvellement ou une reconnexion au même compte rend caduc un ancien refus.
  // Le SDK embarqué (2.116.0) peut encore rendre le même jeton pendant ses
  // 90 s de renouvellement anticipé. Cette lecture ne dément pas un refus.
  var ordreSession = 0, validationSession = 0;
  function sessionFraiche(s) { return s && Number.isFinite(s.expires_at) && s.expires_at * 1000 > Date.now() + 90000; }
  function authChanged(session, event) {
    var nouveau = session && session.user && session.user.id || null;
    if (nouveau && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED"
        || (event === "INITIAL_SESSION" && sessionFraiche(session)))) validationSession = ++ordreSession;
    if (event === "SIGNED_OUT") invalider(null);
    else if (event === "SIGNED_IN") {
      if (nouveau !== compte() || (attendu !== undefined && nouveau !== attendu)) invalider(nouveau);
    } else if (nouveau !== compte()) invalider(null);
  }
  function delai(p) {
    var timer; return Promise.race([p, new Promise(function (_, reject) { timer = setTimeout(function () { reject(erreur()); }, 10000); })]).finally(function () { clearTimeout(timer); });
  }
  async function session(ecriture) {
    var identite=ecriture===true,capture=identite?epochIdentite:epoch,auteur=compte();
    function actuelle(){return capture===(identite?epochIdentite:epoch)&&auteur===compte()&&attendu===auteur;}
    if (attendu === undefined) { if (bloque && auteur === bloque) throw erreur(); attendu = auteur; }
    if (attendu !== auteur) throw erreur();
    await cacheGate;
    if(!actuelle())throw erreur();
    if (!auteur) return { mode: "anon", epoch: capture };
    if (typeof supa === "undefined" || !window._supaReal || !supa.auth || !supa.auth.getSession) throw erreur();
    var revision = ++ordreSession;
    function verifier(r) {
      if (!actuelle() || !r) throw erreur();
      var e = r.error;
      // getSession peut lui-même renouveler le jeton. Une absence explicite
      // ou un refus de session définitif suffit, pas une panne ou un 401 nu.
      var absente = e ? e.name === "AuthSessionMissingError"
        || (e.name === "AuthApiError" && (e.code === "session_expired" || e.code === "session_not_found"))
        : r.data && r.data.session === null;
      if (absente && revision > validationSession) invalider(auteur, true);
      if (e || absente) throw erreur();
      return r.data && r.data.session;
    }
    var s = verifier(await delai(supa.auth.getSession()));
    if (s && s.user && s.user.id === auteur && s.expires_at && s.expires_at * 1000 < Date.now() + 30000) {
      s = verifier(await delai(supa.auth.refreshSession()));
    }
    if (!s || !s.user || s.user.id !== auteur || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s.access_token || "")) throw erreur();
    await cacheGate;
    if(!actuelle())throw erreur();
    // Une session revenue dans le stockage partagé peut précéder le signal
    // de l'autre onglet. Seul l'ordre de départ est mémorisé, jamais le jeton.
    if (sessionFraiche(s)) validationSession = Math.max(validationSession, revision);
    return { mode: "user", token: s.access_token, epoch: capture };
  }
  function cible(entry, element, attribut) {
    if (!element) return;
    entry.cibles = entry.cibles.filter(function (c) { return c.element.isConnected && c.element !== element; }).slice(-63);
    entry.cibles.push({ element: element, attribut: attribut || "src" });
    element._pmpReferences=element._pmpReferences||{};element._pmpReferences[attribut||"src"]=entry.path;
    element.setAttribute("data-pmp-epoch", String(epoch));
  }
  function visible(element){
    if(!element||!element.isConnected||document.hidden)return false;
    if(typeof element.getBoundingClientRect!=="function")return true;
    var r=element.getBoundingClientRect();
    return r.right>0&&r.bottom>=0&&r.left<(window.innerWidth||document.documentElement.clientWidth)&&r.top<(window.innerHeight||document.documentElement.clientHeight)&&(r.width>0||r.height>0);
  }
  function margeAvance(){
    var h=window.innerHeight||document.documentElement.clientHeight||0;
    return Math.max(0,Math.min(900,Math.round(h*0.75)));
  }
  // Sous les yeux, OU à moins de trois quarts d'écran au-dessus/au-dessous.
  function proche(element){
    if(!element||!element.isConnected||document.hidden)return false;
    if(typeof element.getBoundingClientRect!=="function")return true;
    var r=element.getBoundingClientRect(),m=margeAvance();
    return r.right>0&&r.bottom>=-m&&r.left<(window.innerWidth||document.documentElement.clientWidth)&&r.top<(window.innerHeight||document.documentElement.clientHeight)+m&&(r.width>0||r.height>0);
  }
  async function avecSession(operation) {
    var capture=epochIdentite,auteur=compte(),abort=new AbortController();controlesEcriture.add(abort);
    var timer=setTimeout(function(){abort.abort();},180000);
    try{
      var auth=await session(true);
      if(auth.mode!=="user"||capture!==epochIdentite||auteur!==compte()||abort.signal.aborted)throw erreur();
      var resultat=await operation({headers:{Authorization:"Bearer "+auth.token},signal:abort.signal});
      if(capture!==epochIdentite||auteur!==compte()||abort.signal.aborted)throw erreur();return resultat;
    }finally{clearTimeout(timer);controlesEcriture.delete(abort);}
  }
  async function capacites() {
    return avecSession(async function(contexte){
      var r=await fetch(location.origin+"/private-media/capabilities",{method:"POST",headers:Object.assign({"X-Passio-Media-Read":"1"},contexte.headers),signal:contexte.signal,cache:"no-store",credentials:"omit",redirect:"error"});
      if(!r.ok||!/no-store/i.test(r.headers.get("Cache-Control")||""))throw erreur();
      var c=await r.json();
      if(!c||c.protocol!==1||c.min_client!==1||c.max_bytes!==MAX||c.uploads_enabled!==true||c.reads_enabled!==true)throw erreur();return c;
    });
  }
  // Une image rejoint le LRU en mémoire (24 images / 32 Mio), qu'elle vienne du réseau ou du cache.
  function ranger(path, entry) {
    while (images.size && (images.size >= 24 || imageOctets + entry.bytes > IMAGES)) {
      // On évince d'abord une image que personne ne regarde. Et une cible vidée par
      // éviction ne repart PAS par le passage d'avance (`_pmpEvince`) : au-delà de 24
      // images proches (grille du profil), chaque rechargement en évinçait une autre,
      // rechargée 150 ms plus tard — une boucle sans fin, trouvée en contre-revue.
      var key = null;
      images.forEach(function (e, k) { if (key === null && !e.cibles.some(function (c) { return visible(c.element); })) key = k; });
      if (key === null) key = images.keys().next().value;
      var ancien = images.get(key); images.delete(key); imageOctets -= ancien.bytes;
      ancien.cibles.forEach(function (c) { if (c.element.getAttribute(c.attribut) === ancien.url) c.element._pmpEvince = true; });
      retirer(ancien);
    }
    var precedent = images.get(path); if (precedent) { imageOctets -= precedent.bytes; retirer(precedent); images.delete(path); }
    images.set(path, entry); imageOctets += entry.bytes;
  }
  // ─── CACHE DES PHOTOS PUBLIQUES (2026-12-12 — demande de Benjamin, amendement de l'ADR-014) ───
  // Une photo protégée était retéléchargée à chaque ouverture de l'app (~0,4 s à chaud, par
  // photo). Les photos PUBLIQUES — celles qu'un visiteur sans compte peut lire — sont
  // désormais gardées sur l'appareil (IndexedDB) et peintes aussitôt. Quatre règles :
  //  ① N'entre que ce que le serveur a PROUVÉ public : une lecture SANS jeton du même chemin
  //     a répondu. Jamais sur la foi d'une donnée locale, jamais une photo d'un compte privé.
  //  ② Le cache n'accorde RIEN : la photo peinte est provisoire, et la lecture ordinaire du
  //     compte (jeton, blocages, suppression, passage en privé) la confirme sur un octet —
  //     refus, panne ou silence la RETIRE et laisse le chemin normal décider.
  //  ③ Borné : variantes d'affichage seulement (jamais `original`), 2 Mio par photo, 80
  //     photos, 24 Mio, trois jours ; rien hors ligne ; une publication supprimée part avec.
  //  ④ Ne sait qu'ENLEVER : passio_ui_cache_photos="0" (posable à distance) ou
  //     window.PASSIO_CACHE_PHOTOS=false — et la base est effacée au chargement suivant.
  var CP_DB = "passio_photos_publiques_v1", CP_MAX_N = 80, CP_MAX_OCTETS = 25165824, CP_MAX_UNE = 2097152, CP_DUREE = 3 * 86400000;
  var cpDb = null, cpSans = new Set(), cpNonPubliques = new Set(), cpPreuves = [], cpPreuveArmee = false, cpPanne = false, cpGen = 0, cpLentes = 0;
  var cpStats = { peintes: 0, confirmees: 0, retirees: 0, posees: 0, preuves: 0, erreurs: 0 };
  function cpVoulu() { try { return typeof indexedDB !== "undefined" && localStorage.getItem("passio_ui_cache_photos") !== "0" && window.PASSIO_CACHE_PHOTOS !== false; } catch (_) { return false; } }
  function cpActif() { return !cpPanne && cpVoulu() && navigator.onLine !== false; }
  // Publications seulement : une story vit 24 h, et rien ne l'effacerait d'ici avant trois jours.
  function cpAdmissible(path) { var l = local(path); return !!l && l.type === "posts" && l.variant !== "original"; }
  function cpOuvrir() {
    if (cpDb) return cpDb;
    cpDb = new Promise(function (ok) {
      try {
        var r = indexedDB.open(CP_DB, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("images", { keyPath: "path" }); r.result.createObjectStore("meta", { keyPath: "path" }); };
        r.onsuccess = function () { r.result.onversionchange = function () { try { r.result.close(); } catch (_) {} cpDb = null; }; r.result.onclose = function () { cpDb = null; }; ok(r.result); };
        r.onerror = r.onblocked = function () { ok(null); };
      } catch (_) { ok(null); }
    });
    return cpDb;
  }
  // Une transaction sur les deux magasins ; `f` y pose ses requêtes et rend ce que `fin` lira.
  function cpTx(mode, f, fin) {
    return cpOuvrir().then(function (db) {
      if (!db) return null;
      return new Promise(function (ok) {
        try {
          var tx = db.transaction(["images", "meta"], mode), etat = f(tx.objectStore("images"), tx.objectStore("meta"));
          tx.oncomplete = function () { try { ok(fin ? fin(etat) : true); } catch (_) { ok(null); } };
          tx.onerror = tx.onabort = function () { ok(null); };
        } catch (_) { cpStats.erreurs++; cpDb = null; ok(null); }
      });
    });
  }
  function cpOublier(path) { return cpTx("readwrite", function (im, me) { im.delete(path); me.delete(path); }); }
  function cpVider() { cpGen++; cpPreuves.length = 0; if (!cpVoulu()) return Promise.resolve(null); return cpTx("readwrite", function (im, me) { im.clear(); me.clear(); }); }
  function cpOublierPublication(id) {
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return Promise.resolve(null);
    var vise = function (k) { var l = local(String(k)); return !!l && l.type === "posts" && l.id === id; };
    cpGen++; cpPreuves = cpPreuves.filter(function (t) { return !vise(t.path); });
    if (!cpVoulu()) return Promise.resolve(null);
    return cpTx("readwrite", function (im, me) {
      var q = me.getAllKeys();
      q.onsuccess = function () { (q.result || []).forEach(function (k) { if (vise(k)) { im.delete(k); me.delete(k); } }); };
    });
  }
  // La base ne répond pas (WebKit, base bloquée) : l'affichage n'attend JAMAIS le cache plus de
  // 400 ms, et au deuxième dépassement le cache est éteint pour la session — sans quoi quatre images pendues
  // suffisaient à ne plus rien afficher de protégé (contre-revue du 2026-12-12).
  function cpLire(path) {
    if (!cpActif() || !cpAdmissible(path) || cpSans.has(path)) return Promise.resolve(null);
    return new Promise(function (ok) {
      var fini = false, garde = setTimeout(function () { if (fini) return; fini = true; if (++cpLentes >= 2) cpPanne = true; cpStats.erreurs++; ok(null); }, 400);
      cpLireBase(path).then(function (b) { if (fini) return; fini = true; clearTimeout(garde); ok(b); }, function () { if (fini) return; fini = true; clearTimeout(garde); cpStats.erreurs++; ok(null); });
    });
  }
  async function cpLireBase(path) {
    var e = await cpTx("readonly", function (im, me) { return { a: im.get(path), b: me.get(path) }; }, function (r) { return r.a.result && r.b.result ? { octets: r.a.result.octets, type: r.a.result.type, pose: r.b.result.pose } : null; });
    if (!e) return null;
    var maintenant = Date.now();
    if (!(e.octets instanceof ArrayBuffer) || !/^image\/(jpeg|png|webp|gif)$/.test(e.type || "") || e.octets.byteLength < 1 || e.octets.byteLength > CP_MAX_UNE
      || typeof e.pose !== "number" || maintenant - e.pose > CP_DUREE || e.pose > maintenant + 60000) { cpOublier(path); return null; }
    return new Blob([e.octets], { type: e.type });
  }
  // Un refus de preuve est retenu trois jours pour ne pas repayer une invocation du courtier à
  // chaque visite d'un profil privé. Ce qui est écrit n'est JAMAIS le chemin (ce serait la trace,
  // lisible par un autre utilisateur de l'appareil, de ce qu'un compte a regardé chez un compte
  // privé) : un condensé du compte et du chemin, sans octets.
  async function cpCleRefus(path) {
    var c = compte(); if (!c || !window.crypto || !crypto.subtle) return null;
    var h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c + "|" + path)));
    return "non:" + Array.prototype.map.call(h, function (o) { return (o < 16 ? "0" : "") + o.toString(16); }).join("");
  }
  async function cpNoterRefus(path) { var k = await cpCleRefus(path); if (!k) return null; return cpTx("readwrite", function (im, me) { me.put({ path: k, pose: Date.now(), vu: 0, octets: 0, non: true }); }); }
  async function cpRefusConnu(path) { var k = await cpCleRefus(path); if (!k) return false; return !!(await cpTx("readonly", function (im, me) { return me.get(k); }, function (q) { var m = q.result; return !!(m && m.non && Date.now() - m.pose <= CP_DUREE && m.pose <= Date.now() + 60000); })); }
  // Au chargement : ce qui a dépassé trois jours part, même si personne ne repasse devant, et
  // les refus retenus sont bornés à 200.
  function cpBalayer() {
    if (!cpVoulu()) return Promise.resolve(null);
    return cpTx("readwrite", function (im, me) {
      var q = me.getAll();
      q.onsuccess = function () {
        var maintenant = Date.now(), refus = [];
        (q.result || []).forEach(function (m) {
          if (!(maintenant - m.pose <= CP_DUREE) || m.pose > maintenant + 60000) { im.delete(m.path); me.delete(m.path); }
          else if (m.non) refus.push(m);
        });
        refus.sort(function (x, y) { return y.pose - x.pose; }).slice(200).forEach(function (m) { me.delete(m.path); });
      };
    });
  }
  function cpPoser(path, octets, type) {
    return cpTx("readwrite", function (im, me) {
      var q = me.getAll();
      q.onsuccess = function () {
        var maintenant = Date.now(), liste = (q.result || []).filter(function (m) { return m.path !== path; }).sort(function (x, y) { return (x.vu || 0) - (y.vu || 0); });
        liste.filter(function (m) { return !(maintenant - m.pose <= CP_DUREE); }).forEach(function (m) { im.delete(m.path); me.delete(m.path); });
        liste = liste.filter(function (m) { return maintenant - m.pose <= CP_DUREE; });
        var total = liste.reduce(function (t, m) { return t + (m.octets || 0); }, 0);
        while (liste.length && (liste.length >= CP_MAX_N || total + octets.byteLength > CP_MAX_OCTETS)) { var m = liste.shift(); total -= m.octets || 0; im.delete(m.path); me.delete(m.path); }
        im.put({ path: path, octets: octets, type: type }); me.put({ path: path, pose: maintenant, vu: maintenant, octets: octets.byteLength });
      };
    }, function () { cpStats.posees++; return true; });
  }
  // ② La photo peinte depuis le cache est PROVISOIRE : la lecture du compte la confirme, ou elle part.
  // Une photo provisoire non confirmée quitte l'écran — PARTOUT : ses cibles, mais aussi toute
  // copie de son adresse blob (la visionneuse plein écran la recopie hors de `cibles`, et une
  // image déjà décodée survit à la révocation de l'adresse — contre-revue du 2026-12-12).
  function cpRetirerProvisoire(path, entry, efface) {
    if (entry.regle) return; entry.regle = true; clearTimeout(entry.echeance);
    cpSans.add(path); cpStats.retirees++; if (efface) cpOublier(path);
    var cibles = [];
    if (images.get(path) === entry) { images.delete(path); imageOctets -= entry.bytes; cibles = entry.cibles.slice(); retirer(entry); }
    try {
      document.querySelectorAll("img, a, video, source").forEach(function (el) {
        ["src", "href", "poster"].forEach(function (a) {
          if (el.getAttribute(a) !== entry.url) return;
          var visionneuse = el.closest("#fullImgViewer"); if (visionneuse) visionneuse.remove(); else el.removeAttribute(a);
        });
      });
    } catch (_) { cpStats.erreurs++; }
    // Le chemin ordinaire reprend la main : il affichera la photo si le compte y a droit.
    cibles.forEach(function (c) { var el = c.element; if (!el || !el.isConnected) return; if (el._pmpChargements) delete el._pmpChargements[c.attribut]; chargerVisuel(el, c.attribut); });
  }
  // Deux pannes de suite : le réseau ne répond pas (portail captif, cellule saturée) alors que
  // `navigator.onLine` dit vrai — on ne peint plus rien depuis l'appareil pour la session.
  function cpPanneReseau() { if (++cpPannesReseau >= 2) cpPanne = true; }
  // Quatre confirmations de front, pas davantage : une grille de profil en demandait vingt d'un coup.
  // L'échéance d'une photo (5 s depuis sa peinture, posée dans `telecharger`) court file comprise.
  var cpEnVol = 0, cpFile = [], cpPannesReseau = 0;
  // La lecture d'UN octet du compte courant : celle de la confirmation et celle du recontrôle au retour.
  function lireUnOctet(path, auth, signal) {
    return fetch(path, { method: "POST", headers: Object.assign({ "X-Passio-Media-Read": "1", Range: "bytes=0-0" }, auth.mode === "user" ? { Authorization: "Bearer " + auth.token } : {}), credentials: "omit", cache: "no-store", redirect: "error", signal: signal });
  }
  // ─── RECONTRÔLE AU RETOUR (Action 07, 2026-12-27) ───
  // Un droit retiré depuis un AUTRE appareil (désabonnement, blocage, passage en privé)
  // refusait bien la lecture suivante, mais la photo déjà décodée restait affichée tant
  // que rien ne la relisait. Au retour au premier plan (`visibilitychange`) et à la
  // reconnexion (`online`), chaque photo ou affiche Blob À L'ÉCRAN (visionneuse comprise)
  // est reconfirmée par la lecture d'un octet de `cpConfirmer`, session courante, `no-store`.
  // Seul un 403/404 du courtier retire CETTE entrée (Blob révoqué, copies effacées, cache
  // de l'appareil oublié) ; un 401, une panne ou un silence ne prouvent rien. Bornes : une
  // passe à la fois, 10 s au moins entre deux, 24 entrées, 2 de front, 5 s par lecture,
  // 20 s par passe. Les retours rapprochés réservent une seule prochaine passe.
  // Une photo refusée ne repart pas au remontage qui suit le retrait. Une nouvelle
  // demande après la temporisation pourra à nouveau consulter le courtier.
  var RC_MAX = 24, RC_DE_FRONT = 2, RC_DELAI = 5000, RC_DUREE = 20000, RC_ESPACE = 10000, RC_ATTENTE = 800;
  var rcPasse = false, rcMinuterie = null, rcEncore = false, rcDernier = -Infinity;
  var rcRefus = { epoch: -1, chemins: new Map() };
  function rcRefuse(path) {
    if (rcRefus.epoch !== epoch || !rcRefus.chemins.has(path)) return false;
    if (performance.now() - rcRefus.chemins.get(path) < RC_ESPACE) return true;
    rcRefus.chemins.delete(path);
    return false;
  }
  function effacerCopies(url) {
    try {
      document.querySelectorAll("img, a, video, source").forEach(function (el) {
        ["src", "href", "poster"].forEach(function (a) {
          if (el.getAttribute(a) !== url) return;
          var visionneuse = el.closest("#fullImgViewer"); if (visionneuse) visionneuse.remove(); else el.removeAttribute(a);
        });
      });
    } catch (_) {}
  }
  // Fin des 24 h dans le lecteur ordinaire. Ne pas retenir un refus du
  // serveur : la même story peut rester autorisée dans un groupe à la une.
  function oublierImagesStory(id, miniature) {
    // Une couverture à la une peut employer le même fichier que le rail.
    function utilisee(c) {
      return c.element && c.element.isConnected && (miniature || c.element.closest(".une-bulle"));
    }
    function concerne(chemin) {
      var ref = local(chemin);
      return ref && ref.type === "stories" && ref.id === String(id);
    }
    if (!miniature && media && concerne(media.path)) {
      media.abort.abort();
      retirer(media.entry);
      media = null;
      mediaSeq++;
    }
    imagesEnCours.forEach(function (travail, path) {
      if (!concerne(path) || travail.cibles.some(utilisee)) return;
      imagesEnCours.delete(path);
      if (travail.abort) travail.abort.abort();
    });
    images.forEach(function (entry, path) {
      if (!concerne(path) || entry.cibles.some(utilisee)) return;
      images.delete(path);
      imageOctets -= entry.bytes;
      retirer(entry);
      effacerCopies(entry.url);
    });
  }
  function rcRetirer(path, entry) {
    if (rcRefus.epoch !== epoch) rcRefus = { epoch: epoch, chemins: new Map() };
    if (rcRefus.chemins.size >= 64) rcRefus.chemins.delete(rcRefus.chemins.keys().next().value);
    rcRefus.chemins.set(path, performance.now()); // avant l'effacement : le remontage qu'il déclenche ne relit pas
    images.delete(path); imageOctets -= entry.bytes;
    cpSans.add(path); if (cpVoulu() && cpAdmissible(path)) cpOublier(path);
    effacerCopies(entry.url); URL.revokeObjectURL(entry.url);
  }
  function rcSonder(path, auth) {
    var abort = new AbortController(), timer = setTimeout(function () { abort.abort(); }, RC_DELAI);
    controles.add(abort);
    return lireUnOctet(path, auth, abort.signal)
      .then(function (r) { if (r.body) r.body.cancel().catch(function () {}); return r.status; }, function () { return 0; })
      .finally(function () { clearTimeout(timer); controles.delete(abort); });
  }
  async function rcPasser() {
    var capture = epoch, auteur = compte(), debut = Date.now(), copies = new Set(), lot = [];
    function actuel() { return capture === epoch && auteur === compte() && Date.now() - debut <= RC_DUREE; }
    document.querySelectorAll("#fullImgViewer img").forEach(function (el) { var s = el.getAttribute("src"); if (s) copies.add(s); });
    images.forEach(function (entry, path) {
      // Une provisoire est déjà sous la confirmation de `cpConfirmer` ; une confirmée ne l'est plus.
      if (lot.length >= RC_MAX || entry.provisoire) return;
      // L'état de l'observateur évite une mesure de mise en page par image au réveil.
      if (copies.has(entry.url) || entry.cibles.some(function (c) { var el = c.element;
        return el.isConnected && el.getAttribute(c.attribut) === entry.url && (observateurImages ? el._pmpDansVue === true : visible(el)); })) lot.push([path, entry]);
    });
    if (!lot.length) return;
    var auth = await session();
    if (!actuel()) return;
    async function bras() {
      for (;;) {
        var t = lot.shift(); if (!t || !actuel()) return;
        // Entrée remplacée ou retirée pendant l'attente : rien ne part pour elle.
        if (images.get(t[0]) !== t[1]) continue;
        var statut = await rcSonder(t[0], auth);
        if ((statut === 403 || statut === 404) && capture === epoch && auteur === compte() && images.get(t[0]) === t[1]) rcRetirer(t[0], t[1]);
      }
    }
    var tous = []; for (var i = 0; i < RC_DE_FRONT; i++) tous.push(bras());
    await Promise.all(tous); auth = null;
  }
  function rcDemander() {
    if (document.hidden || navigator.onLine === false || !images.size || rcMinuterie !== null) return;
    if (rcPasse) { rcEncore = true; return; }
    var delai = Math.max(RC_ATTENTE, RC_ESPACE - (performance.now() - rcDernier));
    rcMinuterie = setTimeout(function () {
      rcMinuterie = null;
      if (document.hidden || navigator.onLine === false || !images.size) return;
      rcPasse = true;
      rcDernier = performance.now();
      rcPasser().catch(function () {}).finally(function () {
        rcPasse = false;
        if (rcEncore) { rcEncore = false; rcDemander(); }
      });
    }, delai);
  }
  function cpConfirmer(path, entry, capture, auth) {
    if (capture !== epoch || entry.regle) return; // autre compte, déconnexion, échéance passée : rien ne part
    if (cpEnVol >= 4) { cpFile.push([path, entry, capture, auth]); return; }
    cpEnVol++;
    var abort = new AbortController(), timer = setTimeout(function () { abort.abort(); }, 5000);
    controles.add(abort);
    lireUnOctet(path, auth, abort.signal)
      .then(function (r) {
        var bon = r.status === 206 && /no-store/i.test(r.headers.get("Cache-Control") || "") && /^image\/(jpeg|png|webp|gif)$/.test((r.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase());
        // Les octets gardés doivent être ceux de l'objet servi : même taille totale.
        var total = /^bytes 0-0\/(\d{1,9})$/.exec(r.headers.get("Content-Range") || ""), autre = bon && (!total || Number(total[1]) !== entry.bytes);
        if (r.body) r.body.cancel().catch(function () {});
        // Un 401 est un jeton arrivé à terme dans la file : une panne, pas un refus de lecture.
        return { bon: bon && !autre, efface: autre || r.status === 403 || r.status === 404, reponse: true };
      }, function () { return { bon: false, efface: false, reponse: false }; })
      .then(function (v) {
        controles.delete(abort); clearTimeout(timer);
        cpEnVol--; while (cpFile.length && cpEnVol < 4) { var suite = cpFile.shift(); cpConfirmer(suite[0], suite[1], suite[2], suite[3]); }
        if (capture !== epoch || entry.regle) return; // une invalidation ou l'échéance a déjà tout retiré
        if (v.bon) { entry.regle = true; clearTimeout(entry.echeance); entry.provisoire = false; cpPannesReseau = 0; cpStats.confirmees++; cpTx("readwrite", function (im, me) { var q = me.get(path); q.onsuccess = function () { if (q.result) { q.result.vu = Date.now(); me.put(q.result); } }; }); return; }
        if (!v.reponse) cpPanneReseau();
        cpRetirerProvisoire(path, entry, v.efface);
      });
  }
  // ① N'entre que ce qu'une lecture SANS jeton prouve public. Un visiteur vient de le prouver en lisant.
  function cpProposer(path, morceaux, type, taille, mode) {
    try {
      if (!cpActif() || !cpAdmissible(path) || taille > CP_MAX_UNE || !/^image\/(jpeg|png|webp|gif)$/.test(type) || cpSans.has(path) || cpNonPubliques.has(path)) return;
      if (cpPreuves.length >= 12 || cpPreuves.some(function (t) { return t.path === path; })) return;
      cpPreuves.push({ path: path, blob: new Blob(morceaux, { type: type }), type: type, prouve: mode === "anon", gen: cpGen });
      if (!cpPreuveArmee) { cpPreuveArmee = true; setTimeout(cpPomperPreuves, 1200); }
    } catch (_) { cpStats.erreurs++; }
  }
  async function cpPomperPreuves() {
    try {
      for (;;) {
        var t = cpPreuves.shift(); if (!t) break;
        if (!cpActif() || cpSans.has(t.path)) continue;
        if (!t.prouve) {
          // Confort : aucune preuve ne part sous délestage ni page masquée (la photo sera reproposée).
          if (document.hidden || (typeof window.__delestageNiveau === "function" && window.__delestageNiveau())) continue;
          if (await cpRefusConnu(t.path)) { cpNonPubliques.add(t.path); continue; }
          var abort = new AbortController(), timer = setTimeout(function () { abort.abort(); }, 15000), r = null;
          try { r = await fetch(t.path, { method: "POST", headers: { "X-Passio-Media-Read": "1", Range: "bytes=0-0" }, credentials: "omit", cache: "no-store", redirect: "error", signal: abort.signal }); } catch (_) { r = null; }
          clearTimeout(timer);
          if (!r) continue;
          cpStats.preuves++;
          if (r.body) r.body.cancel().catch(function () {});
          if (r.status === 403 || r.status === 404) { cpNonPubliques.add(t.path); if (t.gen === cpGen) await cpNoterRefus(t.path); continue; }
          if (r.status !== 206 || !/no-store/i.test(r.headers.get("Cache-Control") || "") || (r.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== t.type) continue;
        }
        // Un effacement (publication supprimée, lectures fermées) survenu pendant la preuve l'emporte.
        if (!cpActif() || cpSans.has(t.path) || t.gen !== cpGen) continue;
        await cpPoser(t.path, await t.blob.arrayBuffer(), t.type);
        await new Promise(function (ok) { setTimeout(ok, 300); });
      }
    } catch (_) { cpStats.erreurs++; } finally { cpPreuveArmee = false; if (cpPreuves.length) { cpPreuveArmee = true; setTimeout(cpPomperPreuves, 1200); } }
  }
  async function telecharger(path, kind, element, attribut, imageAdmise, travail) {
    if (!local(path) || (travail && imagesEnCours.get(path) !== travail)) throw erreur();
    var capture = epoch, abort = new AbortController(), seq = mediaSeq, bytes = 0;
    if (travail) travail.abort = abort;
    controles.add(abort);
    if (kind !== "image") {
      if (media) { media.abort.abort(); retirer(media.entry); }
      seq = ++mediaSeq; media = { abort: abort, entry: null, path: path };
    }
    var timer = setTimeout(function () { abort.abort(); }, 120000);
    try {
      var auth = await session();
      if (capture !== epoch || abort.signal.aborted) throw erreur();
      if (kind === "image") {
        verifierCibles(element, imageAdmise);
        // Photo publique gardée : peinte tout de suite, PROVISOIRE jusqu'à la confirmation du compte.
        var garde = await cpLire(path);
        // Pendant la lecture IndexedDB, le fil a pu défiler. Revérifier toutes
        // les cibles du travail partagé avant de demander des octets au courtier.
        if (capture !== epoch || abort.signal.aborted) throw erreur();
        verifierCibles(element, imageAdmise);
        if (garde) {
          var provisoire = { url: URL.createObjectURL(garde), bytes: garde.size, path: path, cibles: [], provisoire: true };
          cible(provisoire, element, attribut); ranger(path, provisoire); cpStats.peintes++;
          provisoire.echeance = setTimeout(function () { if (capture !== epoch || provisoire.regle) return; cpPanneReseau(); cpRetirerProvisoire(path, provisoire, false); }, 5000);
          cpConfirmer(path, provisoire, capture, auth);
          return provisoire.url;
        }
      }
      var response = await fetch(path, {method:"POST", headers: Object.assign({"X-Passio-Media-Read":"1"},auth.mode === "user" ? { Authorization: "Bearer " + auth.token } : {}), credentials: "omit", cache: "no-store", redirect: "error", signal: abort.signal });
      var mime = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      var longueur = response.headers.get("Content-Length");
      if (!response.ok || !/no-store/i.test(response.headers.get("Cache-Control") || "") || !/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm)|audio\/(mp4|webm|ogg|mpeg))$/.test(mime)
        || (kind === "image" && mime.indexOf("image/") !== 0) || (longueur !== null && (!/^\d{1,9}$/.test(longueur) || Number(longueur) > MAX)) || !response.body) throw erreur();
      var reader = response.body.getReader(), chunks = [];
      for (;;) {
        var item = await reader.read();
        if (capture !== epoch || abort.signal.aborted || (kind !== "image" && seq !== mediaSeq)) throw erreur();
        if (item.done) break;
        if (bytes + item.value.byteLength > MAX) throw erreur();
        chunks.push(item.value); bytes += item.value.byteLength;
        if (kind === "image") { volImages += item.value.byteLength; if (volImages > 2 * MAX) throw erreur(); }
      }
      if (travail && imagesEnCours.get(path) !== travail) throw erreur();
      if (!bytes || (longueur !== null && bytes !== Number(longueur)) || (element && !element.isConnected)) throw erreur();
      var entry = { url: URL.createObjectURL(new Blob(chunks, { type: mime })), bytes: bytes, path:path, cibles: [] };
      cible(entry, element, attribut);
      if (kind === "image") { ranger(path, entry); cpProposer(path, chunks, mime, bytes, auth.mode);
      } else media.entry = entry;
      return entry.url;
    } catch (echec) {
      abort.abort();
      if(reader)reader.cancel().catch(function () {});else if(response&&response.body)response.body.cancel().catch(function () {});
      // Ne laisser sortir que le report interne ou une erreur neutralisée.
      throw echec === imageHorsEcran ? imageHorsEcran : erreur();
    }
    finally { controles.delete(abort); clearTimeout(timer); if (kind === "image") volImages -= bytes; }
  }
  function pompe() {
    while (actifs < IMAGES_DE_FRONT && file.length) {
      // Ce qui est à l'écran passe devant ce qui n'est que préchargé.
      var rang = 0;
      for (var i = 0; i < file.length; i++) { if (file[i].urgent && file[i].urgent()) { rang = i; break; } }
      var t = file.splice(rang, 1)[0]; actifs++;
      (function (travail) { telecharger.apply(null, travail.args).then(travail.resoudre, travail.rejeter).finally(function () { actifs--; pompe(); }); })(t);
    }
  }
  // Réutiliser uniquement une entrée de la session en cours. Enregistrer
  // aussi la nouvelle cible pour qu'une invalidation retire son image.
  function imageEnMemoire(path, element, attribut) {
    var present = images.get(path);
    if (!present || (attendu !== undefined && attendu !== compte())) return null;
    images.delete(path); images.set(path, present);
    cible(present, element, attribut);
    return present.url;
  }
  function charger(value, kind, element, attribut) {
    var path = route(value); if (!local(path)) return Promise.reject(erreur());
    if(attendu!==undefined&&attendu!==compte())return Promise.reject(erreur());
    if (kind !== "image") return telecharger(path, kind, element, attribut);
    var url = imageEnMemoire(path, element, attribut);
    if (url) return Promise.resolve(url);
    var travail = imagesEnCours.get(path);
    if (!travail) {
      if (file.length >= 64) return Promise.reject(erreur());
      travail = { epoch:epoch, compte:compte(), cibles:[], autonome:false };
      var resoudre, rejeter;
      travail.promise = new Promise(function (resolve, reject) { resoudre=resolve; rejeter=reject; });
      // Une seule entrée LRU et un seul Blob pour toutes les surfaces du même média.
      // La fin d'une ancienne époque ne doit pas effacer le travail de la nouvelle.
      var courant=travail;
      travail.promise = travail.promise.finally(function () { if (imagesEnCours.get(path)===courant) imagesEnCours.delete(path); });
      imagesEnCours.set(path, travail);
      travail.demarrer = function () {
        file.push({ args:[path,kind,null,null,function () { return courant.autonome || courant.cibles.some(function (c) { return proche(c.element); }); },courant], resoudre:resoudre, rejeter:rejeter,
          urgent:function () { return courant.autonome || courant.cibles.some(function (c) { return visible(c.element); }); } });
        pompe();
      };
    }
    if (travail.cibles.length >= 64) return Promise.reject(erreur());
    travail.cibles.push({element:element, attribut:attribut});
    if (!element) travail.autonome=true;
    var chargement=travail.promise.then(function (url) {
      if (travail.epoch!==epoch || travail.compte!==compte() || (element&&!element.isConnected)) throw erreur();
      var entree=images.get(path);
      if (!entree || entree.url!==url) throw erreur();
      cible(entree,element,attribut); return url;
    });
    if (travail.demarrer) { var demarrer=travail.demarrer; travail.demarrer=null; demarrer(); }
    return chargement;
  }
  // UNE lecture réseau par vidéo demandée (2026-12-22). Tant que le téléchargement
  // de CETTE vidéo est en vol, « ▶ Lire » reste affiché : sur un réseau mobile lent
  // on rappuie, et chaque appui (comme chaque relance de l'autoplay des bobines)
  // abandonnait la lecture en cours pour repartir de zéro — la même vidéo payée
  // deux, trois fois. Une demande identique (même élément, même chemin, même époque,
  // et toujours LE média courant) rejoint désormais la lecture en vol.
  // ⚠️ Rien n'est gardé : la jonction ne vit que le temps du téléchargement. Une
  // lecture terminée puis arrêtée repasse par le courtier, droits relus, comme avant.
  // Un appui explicite garde la priorité sur toute relance automatique.
  function jouer(element, value, volontaire) {
    var path = route(value), uid = compte(), lecture = media && media.lecture;
    if (lecture && lecture.epoch === epoch && !media.abort.signal.aborted && lecture.element === element
        && lecture.path === path && lecture.uid === uid && element.isConnected) {
      lecture.volontaire = lecture.volontaire || volontaire;
      return lecture.promesse;
    }
    lecture = { element: element, path: path, uid: uid, epoch: epoch, volontaire: volontaire };
    lecture.promesse = jouerUneFois(lecture);
    return lecture.promesse;
  }
  async function jouerUneFois(lecture) {
    var element = lecture.element, avant = media, transfert;
    try {
      // telecharger remplace media avant son premier await. Un refus immédiat
      // de charger (chemin ou session) laisse intact le transfert précédent.
      var chargement = charger(lecture.path, "media", element);
      if (media && media !== avant) {
        transfert = media;
        transfert.lecture = lecture;
      }
      var url = await chargement;
      if (!transfert || transfert !== media) throw erreur();
      if (lecture.epoch !== epoch || lecture.uid !== compte() || !element.isConnected
          || route(element.getAttribute("data-video-public-src")) !== lecture.path) {
        arreterLecture(element);
        return false;
      }
      delete transfert.lecture;
      element.src = url;
      return lancerVideoPublique(element, lecture.volontaire);
    } catch (_) {
      if ((!transfert || transfert === media) && typeof videoPubliqueBouton === "function") videoPubliqueBouton(element, true);
      return false;
    } finally {
      if (transfert) delete transfert.lecture;
    }
  }
  // Un changement de carte ou d'écran pendant le téléchargement l'arrête
  // aussi avant l'apparition de src. Aucun autre élément n'est interrompu.
  function arreterLecture(element) {
    if (!media || !media.lecture || media.lecture.element !== element) return;
    media.abort.abort();
    retirer(media.entry);
    media = null;
    mediaSeq++;
  }
  function pret(element) { return element && element.getAttribute("data-pmp-epoch") === String(epoch) && /^blob:/.test(element.getAttribute("src") || ""); }
  function chargerVisuel(el,attribut){
    var src=el._pmpReferences&&el._pmpReferences[attribut],capture=epoch;
    if(!src||rcRefuse(src))return; // refusé au recontrôle : pas de relecture immédiate
    // Au retour sur l'onglet, ne mesurer que les visuels encore à charger.
    if(el.getAttribute("data-pmp-epoch")===String(epoch)&&/^blob:/.test(el.getAttribute(attribut)||""))return;
    var cle=String(epoch)+":"+src;
    if(el._pmpChargements&&el._pmpChargements[attribut]===cle)return;
    if(!local(src)||!proche(el))return;
    el._pmpChargements=el._pmpChargements||{};el._pmpChargements[attribut]=cle;
    charger(src,"image",el,attribut).then(function(u){
      if(el.isConnected&&capture===epoch&&el._pmpReferences&&el._pmpReferences[attribut]===src){
        el.setAttribute(attribut,u);if(el._pmpEssais)delete el._pmpEssais[attribut];delete el._pmpEvince;enAttente.delete(el);
        if(el.getAttribute("aria-label")==="Média indisponible")el.removeAttribute("aria-label");
      }
    },function(echec){
      if(capture!==epoch||!el.isConnected||!el._pmpReferences||el._pmpReferences[attribut]!==src)return;
      // L'observateur reprendra le chargement au retour de la carte. Un
      // défilement ne consomme aucun des essais réservés aux pannes réseau.
      if(echec===imageHorsEcran){
        if(el._pmpEssais)delete el._pmpEssais[attribut];
        if(proche(el))setTimeout(function(){if(capture===epoch)chargerVisuel(el,attribut);},0);
        return;
      }
      el.setAttribute("aria-label","Média indisponible");
      // Un échec passager (courtier froid, réseau qui décroche) laissait la carte vide
      // jusqu'au prochain défilement. Deux reprises bornées, seulement si l'image est
      // toujours là, toujours attendue, et dans la même époque d'identité.
      el._pmpEssais=el._pmpEssais||{};var rang=el._pmpEssais[attribut]||0;
      if(rang>=ESSAIS_VISUEL.length||capture!==epoch)return;
      el._pmpEssais[attribut]=rang+1;
      setTimeout(function(){
        if(capture!==epoch||!el.isConnected||!el._pmpReferences||el._pmpReferences[attribut]!==src)return;
        // Plus attendu (on a défilé plus loin) : la reprise ne part pas, et le compteur
        // s'efface — sinon le passage d'avance ignorerait ce visuel pour de bon.
        if(!proche(el)){if(el._pmpEssais)delete el._pmpEssais[attribut];return;}
        chargerVisuel(el,attribut);
      },ESSAIS_VISUEL[rang]);
    })
      .finally(function(){if(el._pmpChargements&&el._pmpChargements[attribut]===cle)delete el._pmpChargements[attribut];});
  }
  // Le fil défile dans un conteneur : la marge d'un IntersectionObserver ne s'y
  // applique que là où `scrollMargin` existe. Ce passage, borné à un par 150 ms et
  // aux seuls visuels encore attendus, donne la même avance partout (WebKit compris).
  function avancer(){
    tickAvance=null;
    enAttente.forEach(function(el){
      if(!el.isConnected||!el._pmpReferences){enAttente.delete(el);return;}
      // Un visuel qui vient d'échouer ne repart QUE par ses reprises bornées : sans
      // cette garde, chaque passage (tous les 150 ms en défilant) redemandait au
      // courtier un média refusé.
      var e=el._pmpEssais||{};
      if(el._pmpEvince)return;
      if(el.tagName==="IMG"&&!e.src)chargerVisuel(el,"src");if(!e.poster)chargerVisuel(el,"poster");
    });
  }
  function observerVisuel(el){
    if(observateurImages){var cle=String(epoch)+":"+JSON.stringify(el._pmpReferences||{});if(el._pmpObservation!==cle){el._pmpObservation=cle;observateurImages.unobserve(el);observateurImages.observe(el);}enAttente.add(el);if(tickAvance===null)tickAvance=setTimeout(avancer,150);}
    else{if(el.tagName==="IMG")chargerVisuel(el,"src");chargerVisuel(el,"poster");}
  }
  function monter(root) {
    if (!root || !root.querySelectorAll) return;
    var noeuds = root.matches && root.matches("img,video,audio,source") ? [root] : [];
    noeuds = noeuds.concat(Array.from(root.querySelectorAll("img,video,audio,source")));
    noeuds.forEach(function (el) {
      var attente=el.getAttribute("data-pmp-src"),src=attente?route(attente):el.getAttribute("src"),path=local(src||""),differe=el.getAttribute("data-video-public-src");
      var capture = epoch;
      if (path || local(el.getAttribute("data-video-public-src") || "")) el.setAttribute("data-pmp-epoch",String(epoch));
      if(path){el._pmpReferences=el._pmpReferences||{};if(el._pmpReferences.src!==src){delete el._pmpEssais;delete el._pmpEvince;}el._pmpReferences.src=src;}
      if (path && el.tagName === "IMG") {
        // Le complément du fil recrée les images. Sans ce raccourci, une
        // photo déjà chargée redevient un carré transparent jusqu'au
        // prochain passage de l'observateur. Ne lancer aucune lecture ici.
        if (!pret(el)) {
          var url = attente && el.isConnected && el.closest("#feedList .post-media") &&
            imageEnMemoire(src, el, "src");
          if (url) { el.setAttribute("src", url); delete el._pmpEvince; }
          else if (el.getAttribute("src") !== IMAGE_NEUTRE) el.setAttribute("src", IMAGE_NEUTRE);
        }
        observerVisuel(el);
      } else if ((path||local(differe||"")) && (el.tagName === "VIDEO" || el.tagName === "AUDIO" || el.tagName === "SOURCE")) {
        var parent = el.tagName === "SOURCE" ? el.parentElement : el;parent.setAttribute("data-pmp-epoch",String(epoch)); if(path){el.removeAttribute("src");parent.dataset.videoPublicSrc=src;}else src=differe;
        parent._pmpReferences=parent._pmpReferences||{};parent._pmpReferences.video=src;
        if (parent.tagName === "AUDIO") {
          if(!parent._pmpEcouteAudio){parent._pmpEcouteAudio=true;
            var demanderAudio=function(event){
              if(event.type==="keydown"&&event.key!=="Enter"&&event.key!==" ")return;
              if(pret(parent))return;
              var epoque=epoch,source=parent.getAttribute("data-video-public-src"),cle=String(epoque)+":"+source;
              if(!local(source||"")||parent._pmpAudioEnCours===cle)return;parent._pmpAudioEnCours=cle;
              charger(source,"media",parent).then(function(u){if(epoque!==epoch||!parent.isConnected)return;parent.src=u;parent.play().catch(function(){});},function(){parent.setAttribute("aria-label","Média indisponible");})
                .finally(function(){if(parent._pmpAudioEnCours===cle)delete parent._pmpAudioEnCours;});
            };
            parent.addEventListener("pointerdown",demanderAudio);parent.addEventListener("click",demanderAudio);parent.addEventListener("keydown",demanderAudio);
          }
        } else if (parent.autoplay) jouer(parent,src,false);
      }
      var poster=route(el.getAttribute("data-pmp-poster")||el.getAttribute("poster")||"");
      if(poster&&local(poster)){el._pmpReferences=el._pmpReferences||{};el._pmpReferences.poster=poster;if(!/^blob:/.test(el.getAttribute("poster")||""))el.removeAttribute("poster");observerVisuel(el);}
    });
  }
  function installer() {
    if (installe) return; installe = true;
    purgerCaches();
    // FLUIDITÉ (2026-12-12) — RÉVEIL DU COURTIER. Peu de trafic : la fonction s'endort
    // entre deux visites, et la première photo payait son démarrage (+0,6 à 1,2 s
    // mesurés en production sur le premier appel d'un isolat ; 1,44 s contre 0,62 s
    // au banc). Une demande de capacités part donc dès le chargement de l'app, SANS
    // jeton (le relais n'en transmet jamais sur cette route) : le démarrage est payé
    // pendant que le fil se construit, pas sous les yeux. Une seule par page, réponse
    // ignorée, aucun effet sur les lectures. Coupure : passio_ui_reveil_medias="0" —
    // posable À DISTANCE (liste blanche de reglages-distants.js) — et rien ne part
    // sous délestage : c'est une requête de confort, pas le moment d'en ajouter une
    // par chargement de page quand la charge monte (contre-revue du 2026-12-12).
    try {
      var deleste = typeof window.__delestageNiveau === "function" ? window.__delestageNiveau() : 0;
      if (!deleste && navigator.onLine !== false && localStorage.getItem("passio_ui_reveil_medias") !== "0" && window.PASSIO_REVEIL_MEDIAS !== false)
        fetch(location.origin + "/private-media/capabilities", { method: "POST", headers: { "X-Passio-Media-Read": "1" }, credentials: "omit", cache: "no-store", redirect: "error" })
          .then(function (r) { if (r && r.body) r.body.cancel().catch(function () {}); }, function () {});
    } catch (_) {}
    if(typeof IntersectionObserver==="function")observateurImages=new IntersectionObserver(function(entries){entries.forEach(function(entry){entry.target._pmpDansVue=entry.isIntersecting;if(entry.isIntersecting){if(entry.target.tagName==="IMG")chargerVisuel(entry.target,"src");chargerVisuel(entry.target,"poster");}});},(function(){var m=margeAvance()+"px 0px";return {rootMargin:m,scrollMargin:m};})());
    if(observateurImages)window.addEventListener("scroll",function(){if(tickAvance===null)tickAvance=setTimeout(avancer,150);},{passive:true,capture:true});
    document.addEventListener("visibilitychange",function(){if(!document.hidden)document.querySelectorAll("[data-pmp-epoch]").forEach(function(el){if(el.tagName==="IMG")chargerVisuel(el,"src");chargerVisuel(el,"poster");});});
    // Recontrôle des visuels déjà affichés (Action 07) : retour au premier plan et reconnexion.
    document.addEventListener("visibilitychange",function(){if(!document.hidden)rcDemander();});
    window.addEventListener("online",rcDemander);
    if(!observateurImages){var raf=null;window.addEventListener("scroll",function(){if(raf!==null)return;raf=requestAnimationFrame(function(){raf=null;monter(document);});},{passive:true,capture:true});}
    window.addEventListener("passio:medias-proteges",function(event){if(event.detail&&event.detail.actif===false){invalider(compte());cpVider();}});
    // Cache des photos publiques coupé : rien ne reste sur l'appareil.
    try{if(!cpVoulu()){if(typeof indexedDB!=="undefined")indexedDB.deleteDatabase(CP_DB);}else{cpOuvrir();setTimeout(cpBalayer,5000);}}catch(_){}
    function observerRelais(){
      if(!navigator.serviceWorker)return;
      navigator.serviceWorker.getRegistration().then(function(reg){
        if(!reg||registrationsVues.has(reg))return;registrationsVues.add(reg);
        function observer(worker){if(!worker||workersVus.has(worker))return;workersVus.add(worker);
          // Couper des updatefound/reg.installing : attendre installed puis reveiller
          // l'ancien controller bloque la releve Chromium (reproduction minimale locale).
          if(navigator.serviceWorker.controller){
            var auteur=compte(),reprise=repriseTransport&&repriseTransport.uid===auteur?repriseTransport.noeuds:retenirDom();invalider(auteur,true);repriseTransport={uid:auteur,noeuds:reprise};
          }
        }
        reg.addEventListener("updatefound",function(){observer(reg.installing);});observer(reg.installing);
      }).catch(function(){/* Absence de registration : Blob explicite uniquement. */});
    }
    observerRelais();
    if(navigator.serviceWorker)navigator.serviceWorker.addEventListener("message",async function(event){
      if(!event.data||event.data.type!=="PASSIO_PRIVATE_MEDIA_PREPARE_UPDATE"||event.origin!==location.origin||!event.ports[0])return;
      var port=event.ports[0],nonce=event.data.nonce;
      try{
        if(typeof nonce!=="string"||!new RegExp("^"+UUID+"$","i").test(nonce))return;
        var auteur=compte(),demandeEpoch=epoch;
        var reg=await navigator.serviceWorker.getRegistration();
        if(compte()!==auteur||epoch!==demandeEpoch||!reg||!event.source||(event.source!==reg.installing&&event.source!==reg.waiting))return;
        var reprise=repriseTransport&&repriseTransport.uid===auteur?repriseTransport.noeuds:retenirDom(),fins=Array.from(canaux.values()).map(function(c){return c.fin;});
        invalider(auteur,true);repriseTransport={uid:auteur,noeuds:reprise};
        var annulationEpoch=epoch;
        var timer;await Promise.race([Promise.all(fins),new Promise(function(resolve){timer=setTimeout(resolve,350);})]);clearTimeout(timer);
        if(compte()!==auteur||epoch!==annulationEpoch)return;
        port.postMessage({type:"PASSIO_PRIVATE_MEDIA_UPDATE_READY",nonce:nonce});
      }finally{port.close();}
    });
    if(navigator.serviceWorker)navigator.serviceWorker.addEventListener("controllerchange",function(){
      var auteur=compte(),reprise=repriseTransport&&repriseTransport.uid===auteur?repriseTransport.noeuds:retenirDom();
      invalider(auteur,true);
      if(compte()!==auteur)return;
      reprise.forEach(function(r){var el=r.element;if(!el.isConnected)return;
        if(el.tagName==="IMG"&&local(r.refs.src||""))el.setAttribute("data-pmp-src",r.refs.src);
        else if((el.tagName==="VIDEO"||el.tagName==="AUDIO")&&local(r.refs.video||r.refs.src||""))el.setAttribute("data-video-public-src",r.refs.video||r.refs.src);
        if(local(r.refs.poster||""))el.setAttribute("data-pmp-poster",r.refs.poster);
      });monter(document);observerRelais();
    });
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", async function (event) {
      if (!event.data || event.data.type !== "PASSIO_PRIVATE_MEDIA_TOKEN" || event.origin !== location.origin || event.source !== navigator.serviceWorker.controller || !event.ports[0]) return;
      var port = event.ports[0], nonce = event.data.nonce;
      try {
        if(canaux.size>=128||typeof nonce!=="string"||!new RegExp("^"+UUID+"$","i").test(nonce))throw erreur();
        var s = await session();if(event.source!==navigator.serviceWorker.controller)throw erreur();
        var terminer;var fini=new Promise(function(resolve){terminer=resolve;});
        var fermer=function(){var c=canaux.get(port);if(c){clearTimeout(c.timer);c.terminer();}canaux.delete(port);port.close();};
        port.onmessage=function(e){if(!e.data||e.data.nonce!==nonce)return;if(e.data.type==="PASSIO_PRIVATE_MEDIA_CANCELLED"||e.data.type==="PASSIO_PRIVATE_MEDIA_DONE"){var c=canaux.get(port);if(c&&c.annule)annulations++;fermer();}};
        var timer=setTimeout(function(){port.postMessage({type:"PASSIO_PRIVATE_MEDIA_CANCEL",nonce:nonce,epoch:epoch});fermer();},180000);
        canaux.set(port,{nonce:nonce,timer:timer,fin:fini,terminer:terminer});
        port.postMessage(Object.assign({ type:"PASSIO_PRIVATE_MEDIA_TOKEN_RESULT",nonce:nonce },s));
        s.token=undefined;s=null; // Le canal ne garde que nonce/timer, jamais le bearer remis.
      } catch (_) { port.postMessage({ type:"PASSIO_PRIVATE_MEDIA_DENIED",nonce:nonce });port.close(); }
    });
    new MutationObserver(function (records) { records.forEach(function (r) { if(r.type==="attributes")monter(r.target);else{if(observateurImages)r.removedNodes.forEach(function(n){if(!n.querySelectorAll)return;if(n.matches&&n.matches("img,video")){observateurImages.unobserve(n);enAttente.delete(n);}n.querySelectorAll("img,video").forEach(function(el){observateurImages.unobserve(el);enAttente.delete(el);});});r.addedNodes.forEach(monter);} }); }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["src","poster","data-video-public-src","data-pmp-src","data-pmp-poster"]});
    monter(document);
  }
  return { parser:parser, local:local, route:route, contextualiser:contextualiser, invalider:invalider, relireAutorisations:relireAutorisations, authChanged:authChanged, session:session,
    charger:charger, jouer:jouer, arreterLecture:arreterLecture, pret:pret, installer:installer,avecSession:avecSession,capacites:capacites,
    capture:function(){return {uid:compte(),epoch:epochIdentite};},courant:function(c){return !!c&&c.uid===compte()&&c.epoch===epochIdentite;},
    surInvalidation:function(f){if(typeof f==="function")invalidations.push(f);},
    purgerCaches:purgerCaches, oublierImagesStory:oublierImagesStory,
    cachePhotos:{etat:function(){return Object.assign({ecartees:cpSans.size,enAttente:cpPreuves.length+(cpPreuveArmee?1:0),eteint:cpPanne},cpStats);},vider:cpVider,balayer:cpBalayer,oublierPublication:cpOublierPublication},
    attributImage:function(value){return parser(value)||local(value)||/media\.passio\.invalid/i.test(String(value||""))?"data-pmp-src":"src";},
    attributPoster:function(value){return parser(value)||local(value)||/media\.passio\.invalid/i.test(String(value||""))?"data-pmp-poster":"poster";},
    poserImage:function(element,value){if(!parser(value)&&!local(value)){if(!/media\.passio\.invalid/i.test(String(value||"")))return false;element.removeAttribute("src");return true;}element.removeAttribute("src");element.setAttribute("data-pmp-src",route(value));if(installe)monter(element);return true;},
    poserVideo:function(element,value){if(!parser(value)&&!local(value)){if(!/media\.passio\.invalid/i.test(String(value||"")))return false;element.removeAttribute("src");return true;}element.removeAttribute("src");element.setAttribute("data-video-public-src",route(value));if(installe&&element.isConnected)monter(element);return true;},
    etat:function () { return { epoch:epoch,images:images.size,imageBytes:imageOctets,imageBudget:IMAGES,mediaResident:!!(media&&media.entry),mediaBytes:media&&media.entry?media.entry.bytes:0,activeImages:actifs,canaux:canaux.size,annulations:annulations }; } };
})();
// END PRIVATE MEDIA CLIENT v1

// HERITAGE MEDIA READ v1 — autorité serveur, jamais de repli public.
function creerProjectionHeritage(deps) {
  var generation=0, controles=new Set(),enCours=new WeakMap(),statistiques={candidats:0,projetes:0,refuses:0};
  function invalider(){generation++;controles.forEach(function(c){c.abort();});controles.clear();}
  deps.api.surInvalidation(invalider);
  function candidat(v){
    if(typeof v!=="string")return false;
    var brut=v,chemin,canonique=true;v=v.trim(); // Classification seulement ; le SHA conserve les octets bruts.
    if(/^[.\/\\]/.test(v)&&/[\s\x00-\x1f\x7f\\%#]/.test(v)&&/(media|storage)/i.test(v))return true;
    if(/^\.{1,2}\//.test(v)&&/(media|storage).*content/.test(v))return true;
    if(v.charAt(0)==="/"&&v.charAt(1)!=="/"){if(!/\/(media|storage)\//.test(v)&&v.indexOf("%")===-1)return false;chemin=v.split("?")[0].split("#")[0];}
    else{
      var a=/^(?:(https?):)?\/\/([^/?#]*)([^?#]*)(?:\?[^#]*)?(?:#.*)?$/i.exec(v);if(!a)return false;
      var h=a[2].toLowerCase(),owned=/njkiyoklssvefstljemx\.supabase\.co|fcksxofaelcdmmifnwjo\.supabase\.co|passio-app\.netlify\.app/.test(h);
      if(owned&&/[\s\x00-\x1f\x7f\\%#]/.test(brut))return true;
      if(!owned||(!/\/(media|storage)\//.test(a[3])&&a[3].indexOf("%")===-1))return false;
      canonique=a[1]==="https"&&["njkiyoklssvefstljemx.supabase.co","fcksxofaelcdmmifnwjo.supabase.co","passio-app.netlify.app"].indexOf(a[2])!==-1;chemin=a[3];
    }
    var m=/^\/(?:media|storage\/v1\/(?:object\/public|render\/image\/public))\/content\/(.*)$/.exec(chemin);
    // Autorité/route/encodage ambigus appartenant à PASSIO : fermeture, pas repli.
    if(!m||!canonique||brut.length>8192||/[\s\x00-\x1f\x7f\\%#]/.test(brut))return true;
    var segments=m[1].split("/");if(segments.length<2||segments.some(function(x){return !x||x==="."||x===".."||!/^[A-Za-z0-9._-]+$/.test(x);}))return true;
    return ["avatars","covers","passion_photos","passion_covers","events"].indexOf(segments[0])===-1;
  }
  async function empreinte(s){var b=await deps.crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0");}).join("");}
  async function projeter(rows,champ,lignes){
    var gen=generation,uid=deps.compte(),candidats=[],uniques=new Map();
    rows.forEach(function(r){if(r&&candidat(r[champ])){var jeton={},m=enCours.get(r)||new Map();m.set(champ,jeton);enCours.set(r,m);candidats.push({r:r,id:r.id,ancienne:r[champ],jeton:jeton});r[champ]=null;}});
    // Effacement synchrone avant le premier await, même au refus/SDK absent.
    if(!candidats.length)return rows;
    statistiques.candidats+=candidats.length;
    if(candidats.some(function(c){return !/^[A-Za-z0-9_-]{1,120}$/.test(c.id||"");})||candidats.length>300){statistiques.refuses+=candidats.length;return rows;}
    var appliques=0;
    var abort=new AbortController();controles.add(abort);var timer=setTimeout(function(){abort.abort();},15000);
    function courant(){return gen===generation&&uid===deps.compte()&&!abort.signal.aborted;}
    try{
      for(var c of candidats){c.sha=await empreinte(c.ancienne);if(!courant())return rows;var deja=uniques.get(c.id);if(deja&&deja.reference_sha256!==c.sha)return rows;uniques.set(c.id,{id:c.id,reference_sha256:c.sha});}
      if(uniques.size>100)return rows;
      await deps.api.session();if(!courant())return rows;
      var rep=await deps.sdk().rpc("media_projeter_heritage",{p_references:Array.from(uniques.values())}).abortSignal(abort.signal);
      if(!courant()||rep.error||!Array.isArray(rep.data)||rep.data.length>uniques.size)return rows;
      var parId=new Map();
      for(var d of rep.data){var p=deps.api.parser(d&&d.reference);if(!d||Object.keys(d).sort().join("|")!=="post_id|reference"||!uniques.has(d.post_id)||parId.has(d.post_id)||!p||p.type!=="posts"||p.id!==d.post_id||p.variant!=="original")return rows;parId.set(d.post_id,d.reference);}
      if(!courant())return rows;
      for(var x of candidats){var ref=parId.get(x.id);if(!ref||x.r.id!==x.id||x.r[champ]!==null||enCours.get(x.r).get(champ)!==x.jeton)continue;
        if(lignes){var raw=x.r.shared_data;try{if(typeof raw==="string")raw=raw?JSON.parse(raw):null;}catch(_){continue;}if(raw!==null&&raw!==undefined&&(typeof raw!=="object"||Array.isArray(raw)))continue;
          // Présentation seulement en RAM ; aucune écriture de shared_data.
          x.r.shared_data=Object.assign(Object.create(null),raw||{},{passio_media:{protocol:1,type:"photo",poster:null}});
        }
        x.r[champ]=ref;
        appliques++;
      }
      return rows;
    }catch(_){return rows;}finally{clearTimeout(timer);controles.delete(abort);for(var c of candidats){var m=enCours.get(c.r);if(m&&m.get(champ)===c.jeton)m.delete(champ);}statistiques.projetes+=appliques;statistiques.refuses+=candidats.length-appliques;if(appliques<candidats.length&&typeof deps.signaler==="function")deps.signaler({categorie:"heritage_projection_refusee",candidats:candidats.length,projetes:appliques});}
  }
  return {candidat:candidat,invalider:invalider,etat:function(){return Object.assign({},statistiques);},projeterLignes:function(rows){return projeter(rows,"media_url",true);},projeterCartes:function(rows){return projeter(rows,"image",false);}};
}
var _passioProjectionHeritage;
function projectionHeritageLecture(){
  if(!_passioProjectionHeritage)_passioProjectionHeritage=creerProjectionHeritage({api:passioMediaProteges,crypto:window.crypto,compte:function(){return typeof MY_UID==="string"?MY_UID:null;},sdk:function(){return supa;},signaler:function(e){if(typeof diagLog==="function")diagLog("heritage_projection",e.categorie);}});
  return _passioProjectionHeritage;
}
passioMediaProteges.projeterHeritageLignes=function(rows){return projectionHeritageLecture().projeterLignes(rows);};
passioMediaProteges.projeterHeritageCartes=function(rows){return projectionHeritageLecture().projeterCartes(rows);};
passioMediaProteges.etatHeritage=function(){return _passioProjectionHeritage?_passioProjectionHeritage.etat():{candidats:0,projetes:0,refuses:0};};
// END HERITAGE MEDIA READ v1


// ── Médias servis en DIRECT par le CDN Supabase (2026-11-09) ────────────────
// Du 2026-09-11 au 2026-11-09, les médias passaient par le relais Netlify
// `/media/*` (netlify/edge-functions/media.js). Mesuré le 2026-11-09 : son cache
// ne servait RIEN (neuf requêtes identiques, neuf `fwd=miss`), chaque vue coûtait
// une invocation, la bande passante Netlify ET la sortie Supabase, et le
// navigateur ne gardait l'image qu'une heure. Supabase (Pro) sert le même objet
// avec un cache d'un an et son propre CDN (`x-smart-cdn: true`). Les URL déjà
// écrites en base gardent la forme du relais : on les lit ici à leur source, sans
// le détour. Seul le seau PUBLIC `content` : une pièce jointe (`attachments`,
// privé) se résout par URL signée (`urlPieceJointeSignee`), jamais ici.
// L'hôte est celui de la PRODUCTION, en dur, comme dans le relais lui-même : une
// URL du relais n'a jamais désigné un autre projet.
const MEDIA_RELAIS_HISTORIQUE = "https://passio-app.netlify.app/media/";
const MEDIA_SUPABASE_PUBLIC = "https://njkiyoklssvefstljemx.supabase.co/storage/v1/object/public/";
function urlMediaDirecte(url) {
  if (typeof passioMediaProteges !== "undefined" && passioMediaProteges) url = passioMediaProteges.route(url);
  if (typeof url !== "string" || url.indexOf(MEDIA_RELAIS_HISTORIQUE) !== 0) return url;
  var rel = url.slice(MEDIA_RELAIS_HISTORIQUE.length).split("#")[0].split("?")[0];
  if (rel.indexOf("content/") !== 0) return url;
  return MEDIA_SUPABASE_PUBLIC + rel;
}
window.urlMediaDirecte = urlMediaDirecte;

// ⚠️ PLUS AUCUNE TRANSFORMATION D'IMAGE (2026-11-09). Avant, une image sans
// version légère partait vers `render/image` (`?width=&quality=75`). Or ce service
// compte les images d'ORIGINE distinctes, 100 par mois en Pro, spend cap actif :
// un mur vers 50 profils avec photo — et, relevé par `passio-red-team`, un mur
// que N'IMPORTE QUI peut atteindre, l'URL `render/image` étant publique : quatre-
// vingts images déposées puis demandées en miniature suffisaient à éteindre les
// vignettes de tous, jusqu'au cycle suivant. Toute image envoyée a désormais sa
// version légère (`supaUploadMedia`, `{ legere: true }`) ; celles d'avant (deux
// publications, onze avatars et couvertures, mesuré le 09/11) sont servies telles
// quelles. Plus rien dans PASSIO ne dépend de ce quota : on peut éteindre la
// transformation d'image chez Supabase sans rien casser. `width` reste dans la
// signature (vingt appelants directs, et `avatarBg`), il ne décide plus rien.
function passioThumb(url, width) {
  if (!url || typeof url !== "string") return url;
  return urlMediaDirecte(url);
}

