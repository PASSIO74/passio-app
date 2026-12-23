// Icône de partage UNIFIÉE (« share » à nœuds reliés) — utilisée partout :
// posts, bobines, lives, profils, événements. Remplace l'ancien mélange
// 📤 / 🔁 / 🔗 / boîte+flèche. Hérite de la couleur via currentColor.
function shareIconSvg(size) {
  var s = size || 18;
  return '<svg class="share-ico" viewBox="0 0 24 24" width="' + escapeHtml(s) + '" height="' + escapeHtml(s) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>'
    + '<line x1="8.6" y1="10.7" x2="15.4" y2="6.3"/><line x1="8.6" y1="13.3" x2="15.4" y2="17.7"/></svg>';
}

// ── LOT-8 (audit UX/UI du 2026-11-10, FIL-C02) — LA BARRE D'ACTIONS D'UNE PUBLICATION ──
// Les actions les plus fréquentes du produit étaient des emojis pâles (« 🤍 5 »,
// « 💬 34 », « 😊 ») en 12,5 px, sans nom prononçable ni état « aimé » exposé.
// Les emojis restent au CONTENU (réactions choisies) ; les FONCTIONS ont des
// icônes SVG `currentColor`, comme le partage. UNE seule source pour les huit
// endroits qui peignent ces boutons : rendu initial ET repeints.
function _icoAction(chemin, plein) {
  return '<svg class="pa-ico" viewBox="0 0 24 24" width="19" height="19" fill="' + (plein ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + chemin + '</svg>';
}
var _CHEMIN_COEUR = '<path d="M12 20.5C6.5 16.3 3 13.2 3 9.2 3 6.6 5 4.5 7.6 4.5c1.7 0 3.3.9 4.4 2.4 1.1-1.5 2.7-2.4 4.4-2.4C19 4.5 21 6.6 21 9.2c0 4-3.5 7.1-9 11.3z"/>';
var _CHEMIN_BULLE = '<path d="M20.5 11.6c0 4.1-3.8 7.4-8.5 7.4-1.2 0-2.3-.2-3.3-.6L4 19.8l1.4-3.6C4.2 15 3.5 13.4 3.5 11.6 3.5 7.5 7.3 4.2 12 4.2s8.5 3.3 8.5 7.4z"/>';
var _CHEMIN_SOURIRE = '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 14.2a4 4 0 0 0 6.4 0"/><path d="M9.4 9.6h.01M14.6 9.6h.01"/>';
function libelleLikePost(liked, n) {
  n = Number(n) || 0;
  return (liked ? "Tu aimes" : "J'aime") + " — " + n + " j'aime";
}
// Contenu ET attributs, posés par les gabarits (`attrsLikePost`) et par les repeints
// (`peindreLikePost`). `data-n` porte le nombre, `aria-pressed` l'état.
// 2026-12-17 (demande de Benjamin : « les cœurs doivent être blancs si moi je
// n'ai pas liké et rouges quand moi j'ai liké, partout sur l'app ») : le cœur est
// ROUGE et plein SEULEMENT si J'aime, quel que soit le nombre ; sinon il reste
// vide (blanc), même quand d'autres comptes aiment. Remplace la règle du
// 2026-11-23 (« rouge dès un j'aime, le mien ou celui d'un autre »).
function contenuLikePost(liked, n) {
  var rouge = !!liked;
  var ico = _icoAction(_CHEMIN_COEUR, rouge);
  if (rouge) ico = ico.replace('class="pa-ico"', 'class="pa-ico pa-coeur-rouge"');
  return ico + '<span class="pa-n">' + escapeHtml(String(Number(n) || 0)) + '</span>';
}
// Même règle que `contenuLikePost` (2026-12-17) pour les commentaires, réponses
// et commentaires de bobine : ❤️ seulement si J'aime, 🤍 sinon — même si un
// autre compte aime. SEULE source de l'emoji du cœur d'un commentaire.
function coeurCommentaire(liked, n) {
  return liked ? "❤️" : "🤍";
}
function attrsLikePost(liked, n) {
  return ' role="button" tabindex="0" aria-pressed="' + (liked ? "true" : "false") + '" aria-label="' + escapeHtml(libelleLikePost(liked, n)) + '" data-n="' + escapeHtml(String(Number(n) || 0)) + '"';
}

// « AIMÉ PAR » (2026-12-03, demande de Benjamin : « voir qui a liké les posts,
// comme Instagram »). Une ligne sous la barre d'actions d'une publication RÉELLE,
// qui ouvre la liste de ceux qui l'aiment (`openPostLikers`, app-03). Le texte se
// déduit SANS requête : le nombre et MON état sont déjà connus.
// ⚠️ Jamais sur une publication d'exemple : son compteur est écrit dans le socle,
// personne ne l'a aimée en base — la liste serait vide sous « Aimé par 42 ».
// ⚠️ Le conteneur `[data-likers]` est TOUJOURS posé sur une publication réelle,
// même à zéro j'aime : c'est lui que `peindreAimePar` remplit au premier like.
function postAJaimeReels(p) {
  if (!p || !p.id || p._source === "seed") return false;
  var memeId = function (x) { return x && x.id === p.id; };
  if ((state.supabasePosts || []).some(memeId) || (state.userPosts || []).some(memeId)) return true;
  return !((state.seed && state.seed.posts) || []).some(memeId);
}
function texteAimePar(liked, n) {
  n = Math.max(0, Number(n) || 0);
  if (!n) return "";
  if (liked) {
    var autres = n - 1;
    return autres <= 0 ? "Aimé par toi" : "Aimé par toi et " + autres + " autre" + (autres > 1 ? "s" : "");
  }
  return "Aimé par " + n + " personne" + (n > 1 ? "s" : "");
}
function contenuAimePar(id, liked, n) {
  var t = texteAimePar(liked, n);
  if (!t) return "";
  return '<button type="button" class="post-aime-par" onclick="event.stopPropagation();openPostLikers(\'' + escapeJsArg(id) + '\')" aria-label="' + escapeHtml(t + " — voir qui") + '">' + escapeHtml(t) + '</button>';
}
function ligneAimeParHTML(p, liked) {
  if (!postAJaimeReels(p)) return "";
  return '<div class="post-aime-par-holder" data-likers="' + escapeHtml(p.id) + '">' + contenuAimePar(p.id, liked, p.likes || 0) + '</div>';
}
// Repeint TOUTES les lignes « Aimé par » d'une publication (fil, profil, page de
// la publication). Comparaison d'ATTRIBUT, jamais un sélecteur construit avec
// l'identifiant (E-08).
function peindreAimePar(id, liked, n) {
  var cible = String(id);
  document.querySelectorAll("[data-likers]").forEach(function (h) {
    if (h.getAttribute("data-likers") === cible) h.innerHTML = contenuAimePar(cible, liked, n);
  });
}
function peindreLikePost(el, liked, n) {
  if (!el) return;
  el.classList.toggle("liked", !!liked);
  el.innerHTML = contenuLikePost(liked, n);
  el.setAttribute("aria-pressed", liked ? "true" : "false");
  el.setAttribute("aria-label", libelleLikePost(liked, n));
  el.setAttribute("data-n", String(Number(n) || 0));
}
function contenuCommentairesPost(n) {
  return _icoAction(_CHEMIN_BULLE, false) + '<span class="pa-n">' + escapeHtml(String(Number(n) || 0)) + '</span>';
}
function libelleCommentairesPost(n) {
  n = Number(n) || 0;
  return "Commenter — " + n + " commentaire" + (n > 1 ? "s" : "");
}
function attrsCommentairesPost(n) {
  return ' role="button" tabindex="0" aria-label="' + escapeHtml(libelleCommentairesPost(n)) + '" data-n="' + escapeHtml(String(Number(n) || 0)) + '"';
}
function peindreCommentairesPost(el, n) {
  if (!el) return;
  el.innerHTML = contenuCommentairesPost(n);
  el.setAttribute("aria-label", libelleCommentairesPost(n));
  el.setAttribute("data-n", String(Number(n) || 0));
}
function contenuReagirPost() {
  return _icoAction(_CHEMIN_SOURIRE, false);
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
const LEGACY_ECONOMY_USER_KEYS = ["score", "passia", "likesReceived", "activePass"];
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

function stripLegacyEconomy(obj) {
  if (!obj || typeof obj !== "object") return obj;
  LEGACY_ECONOMY_ROOT_KEYS.forEach(function (k) { delete obj[k]; });
  if (Array.isArray(obj.notifications)) {
    // Réaffectation (et non splice) : sur la copie d'ENVOI, `notifications` est
    // encore le tableau vivant de l'application — le filtrer en place ferait de
    // cette fonction de lecture un effet de bord sur l'état affiché.
    var gardees = obj.notifications.filter(function (n) {
      return !_estNotifEconomieLegacy(n) && !_estNotifFabriqueeDepuisDemo(n);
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
}

// Sauvegarde immédiate (fermeture/rechargement de page, actions critiques).
function saveStateNow() {
  if (_accountPurged) return;
  clearTimeout(_saveStateTimer);
  _writeStateNow();
  try { if (!window._hydratingState) _scheduleStateSync(); } catch (e) {}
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
  // Le « focus » d'un rail de passions (appui long, app-06) est une mémoire de
  // CET appareil : synchronisée, elle survivrait sur un autre appareil à une
  // sélection qu'il n'a jamais vue (l'hydratation n'efface pas une clé absente).
  delete s.feedFocus;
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
      ? "Session expirée — <button type=\"button\" onclick=\"_sondeServeurReconnecter()\" style=\"background:#fff;color:#7f1d1d;border:none;border-radius:8px;padding:4px 10px;font-weight:700;cursor:pointer;\">Se reconnecter</button>"
      : "Serveur indisponible — tes actions ne sont pas enregistrées pour le moment <button type=\"button\" onclick=\"_sondeServeurBandeau(null)\" style=\"background:none;border:none;color:#fecaca;font-size:16px;cursor:pointer;margin-left:8px;\">×</button>";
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

async function supaLoadUserState() {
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
      return false;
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
        return false;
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
      return true;
    }
    // Local plus récent → on pousse vers le serveur. La lecture a abouti et son
    // contenu a été comparé : l'appareil a bien VU le compte.
    _restaurationConfirmee(compteLu);
    await supaSaveUserState();
    return false;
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
  function authChanged(session, event) {
    var nouveau = session && session.user && session.user.id || null;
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
    var r = await delai(supa.auth.getSession());
    if (!actuelle() || r.error) throw erreur();
    var s = r.data && r.data.session;
    if (s && s.expires_at && s.expires_at * 1000 < Date.now() + 30000) {
      r = await delai(supa.auth.refreshSession());
      if (!actuelle() || r.error) throw erreur(); s = r.data && r.data.session;
    }
    if (!s || !s.user || s.user.id !== auteur || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s.access_token || "")) throw erreur();
    await cacheGate;
    if(!actuelle())throw erreur();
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
  function cpConfirmer(path, entry, capture, auth) {
    if (capture !== epoch || entry.regle) return; // autre compte, déconnexion, échéance passée : rien ne part
    if (cpEnVol >= 4) { cpFile.push([path, entry, capture, auth]); return; }
    cpEnVol++;
    var abort = new AbortController(), timer = setTimeout(function () { abort.abort(); }, 5000);
    controles.add(abort);
    fetch(path, { method: "POST", headers: Object.assign({ "X-Passio-Media-Read": "1", Range: "bytes=0-0" }, auth.mode === "user" ? { Authorization: "Bearer " + auth.token } : {}), credentials: "omit", cache: "no-store", redirect: "error", signal: abort.signal })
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
  async function telecharger(path, kind, element, attribut, imageAdmise) {
    if (!local(path)) throw erreur();
    var capture = epoch, abort = new AbortController(), seq = mediaSeq, bytes = 0;
    controles.add(abort);
    if (kind !== "image") {
      if (media) { media.abort.abort(); retirer(media.entry); }
      seq = ++mediaSeq; media = { abort: abort, entry: null };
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
  function charger(value, kind, element, attribut) {
    var path = route(value); if (!local(path)) return Promise.reject(erreur());
    if(attendu!==undefined&&attendu!==compte())return Promise.reject(erreur());
    if (kind !== "image") return telecharger(path, kind, element, attribut);
    var present = images.get(path);
    if (present) { images.delete(path); images.set(path, present); cible(present, element, attribut); return Promise.resolve(present.url); }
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
        file.push({ args:[path,kind,null,null,function () { return courant.autonome || courant.cibles.some(function (c) { return proche(c.element); }); }], resoudre:resoudre, rejeter:rejeter,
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
    if(!src||!local(src)||!proche(el))return;
    if(el.getAttribute("data-pmp-epoch")===String(epoch)&&/^blob:/.test(el.getAttribute(attribut)||""))return;
    var cle=String(epoch)+":"+src;el._pmpChargements=el._pmpChargements||{};
    if(el._pmpChargements[attribut]===cle)return;el._pmpChargements[attribut]=cle;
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
        if(!pret(el)&&el.getAttribute("src")!==IMAGE_NEUTRE)el.setAttribute("src",IMAGE_NEUTRE);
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
    if(!observateurImages){var raf=null;window.addEventListener("scroll",function(){if(raf!==null)return;raf=requestAnimationFrame(function(){raf=null;monter(document);});},{passive:true,capture:true});}
    window.addEventListener("passio:medias-proteges",function(event){if(event.detail&&event.detail.actif===false){invalider(compte());cpVider();}});
    // Cache des photos publiques coupé : rien ne reste sur l'appareil.
    try{if(!cpVoulu()){if(typeof indexedDB!=="undefined")indexedDB.deleteDatabase(CP_DB);}else{cpOuvrir();setTimeout(cpBalayer,5000);}}catch(_){}
    function retenirDom(){return Array.from(document.querySelectorAll("[data-pmp-epoch]")).map(function(el){return {element:el,refs:Object.assign({},el._pmpReferences||{})};});}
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
  return { parser:parser, local:local, route:route, contextualiser:contextualiser, invalider:invalider, authChanged:authChanged, session:session,
    charger:charger, jouer:jouer, arreterLecture:arreterLecture, pret:pret, installer:installer,avecSession:avecSession,capacites:capacites,
    capture:function(){return {uid:compte(),epoch:epochIdentite};},courant:function(c){return !!c&&c.uid===compte()&&c.epoch===epochIdentite;},
    surInvalidation:function(f){if(typeof f==="function")invalidations.push(f);},
    purgerCaches:purgerCaches,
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

// ======== UTILS ========
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function uid() { return "x" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

// Parse un timestamp Supabase (REST ou realtime) en millisecondes.
// ⚠️ La prod mélange DEUX types de colonnes : timestamp SANS fuseau
// ("2026-06-26T12:15:10.389", stocké en UTC → il FAUT ajouter "Z") et
// timestamptz ("2026-06-25T16:21:51.387+00:00" → ajouter "Z" donne une
// Invalid Date/NaN : c'était le bug « Invalid Date » sur les réponses de
// commentaires, réactions, CDV…). On n'ajoute "Z" que si la chaîne n'a
// PAS déjà d'indication de fuseau.
function supaTs(s) {
  if (s == null || s === "") return Date.now();
  if (typeof s === "number") return s;
  var str = String(s).replace(" ", "T")
    .replace(/([+\-]\d{2})$/, "$1:00"); // offset court "+00" (realtime) → "+00:00"
  var hasTz = /(Z|[+\-]\d{2}(:?\d{2})?)$/.test(str);
  var t = Date.parse(hasTz ? str : str + "Z");
  if (isNaN(t)) t = Date.parse(str);
  return isNaN(t) ? Date.now() : t;
}

function fmtTime(ts) {
  if (!ts) return "";

  // Normalise (chaîne ISO avec ou sans fuseau, ou ms) en ms via supaTs.
  if (typeof ts === "string") ts = supaTs(ts);
  const d = new Date(ts);

  // ✅ JavaScript gère automatiquement le fuseau horaire!
  // getHours() retourne l'heure locale, pas UTC
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");

  const diff = (Date.now() - ts) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return Math.floor(diff / 60) + " min";
  if (diff < 86400) return `${h}:${m}`;
  if (diff < 2592000) return Math.floor(diff / 86400) + " j";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function fmtEventDate(ts) {
  const d = new Date(ts);
  var h = d.getHours();
  var m = d.getMinutes();
  return {
    day: d.getDate(),
    month: d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""),
    time: (h < 10 ? "0" : "") + h + "h" + (m > 0 ? (m < 10 ? "0" : "") + m : ""),
  };
}

// LOT-20 (MSG-C83) : la taille d'un fichier, en français — « moins de 1 Ko »,
// « 240 Ko », « 3,2 Mo » (l'ancien « 0 KB » pour tout petit fichier).
function tailleFichierLisible(octets) {
  var n = Number(octets);
  if (!isFinite(n) || n < 0) return "";
  if (n < 1024) return "moins de 1 Ko";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " Ko";
  return (n / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
}

// Nombre de jours de CALENDRIER entre aujourd'hui et `ts` : 0 = aujourd'hui,
// 1 = demain, négatif = passé. On compare des MINUITS locaux, jamais une durée.
// ⚠️ `Math.ceil((ts - Date.now()) / 86400000)` N'EST PAS CE NOMBRE (2026-11-10) :
// une activité de ce soir, lue le matin, y vaut 1 — la fiche disait « Demain »
// au-dessus de la date du jour, pendant que la carte de la liste (qui compte
// déjà des minuits, `ui-v4a2-cartes.js`) disait « Aujourd'hui » ; et une
// activité de demain soir y vaut 2. `Math.round` absorbe l'heure d'été (un
// jour de 23 ou 25 h). Rend 0 sur une date illisible : jamais NaN à l'écran.
function joursCalendairesAvant(ts, maintenant) {
  // Une CHAÎNE vient de Supabase : elle passe par `supaTs`, jamais par
  // `new Date(chaîne)`, qui lirait une colonne `timestamp` (sans fuseau) en heure
  // locale (règle de CLAUDE.md ; relevé par l'audit du lot 28, aucun appelant ne
  // passait encore de chaîne).
  if (typeof ts === "string") ts = supaTs(ts);
  if (typeof maintenant === "string") maintenant = supaTs(maintenant);
  var a = new Date(ts);
  var b = (maintenant === undefined || maintenant === null) ? new Date() : new Date(maintenant);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

// Échappe une valeur injectée dans une chaîne JS simple-quotée D'UN ATTRIBUT
// onclick. Contexte double : le parser HTML décode les entités AVANT le parse JS
// — escapeHtml seul transforme ' en &#39; que le HTML re-décode en ' → SyntaxError
// (bouton mort) dès qu'un pseudo contient une apostrophe (« L'ami »). On échappe
// donc l'apostrophe côté JS (\') et le reste côté HTML.
function escapeJsArg(s) {
  return String(s == null ? "" : s)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r|\n/g, " ");
}

// URL sûre pour un attribut src/href : n'accepte que http(s) et data:image
// (bloque javascript: & co), et échappe les quotes pour rester dans l'attribut.
function safeUrlAttr(u) {
  var s = String(u == null ? "" : u).trim();
  if (typeof passioMediaProteges !== "undefined" && passioMediaProteges) s = passioMediaProteges.route(s);
  if (!/^(https?:\/\/|data:image\/|data:audio\/|data:video\/|blob:)/i.test(s)) return "#";
  return escapeHtml(s);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]));
}

// ═══════════════════════════════════════════════════════════════════════════
// PIÈCES JOINTES DE MESSAGERIE — le seau `attachments` est PRIVÉ (2026-09-11)
// ═══════════════════════════════════════════════════════════════════════════
// Mesuré en production : `storage.buckets.attachments.public = true`, donc une
// photo, un fichier ou un vocal de conversation privée restait lisible À VIE par
// son URL exacte via `/object/public/…`, route qui contourne la RLS. La lecture
// passe désormais par une URL SIGNÉE, que seul un MEMBRE de la conversation peut
// obtenir (policy `passio_attachments_read_membre`, 2026-09-08).
//
// ⚠️ DÉPLOYABLE AVANT COMME APRÈS la migration qui ferme le seau : tant que le
// seau est public, l'URL publique ET l'URL signée fonctionnent ; une signature
// qui échoue (hors ligne, SDK absent, non-membre) REPLIE sur l'URL d'origine —
// qui ne rend alors plus rien qu'à un seau public. On ne casse jamais l'affichage
// pour un défaut de signature, on cesse seulement de lire ce qu'on n'a pas le
// droit de lire.
// ⚠️ DEUX FORMES D'URL vivent en base et en IndexedDB : la forme Supabase
// (`…/storage/v1/object/public/attachments/attachments/<conv>/<fichier>`) et la
// forme CDN du 2026-09-11 (`…/media/attachments/attachments/<conv>/<fichier>`).
// `pieceJointeChemin` reconnaît les deux — et `cdnUrl` (app-08) NE réécrit PLUS
// les pièces jointes : un objet privé n'a rien à faire dans un cache public.
// ⚠️ Le nom d'objet est `attachments/<conv>/<fichier>` DANS le seau `attachments`
// (le segment est doublé, depuis toujours) : c'est `(storage.foldername(name))[2]`
// que la policy compare à la conversation. Ne pas « nettoyer » ce doublon.
// ⚠️ UNE URL SIGNÉE EST UN PORTEUR : qui la détient lit l'objet jusqu'à son
// expiration, membre ou non. Une heure, pas sept jours (red team du 2026-09-11) :
// un membre retiré d'une conversation perd l'accès dans l'heure, et le cache de
// session re-signe au repeint suivant — une requête par objet, pas par bulle.
const PJ_SIGNATURE_TTL_S = 3600;
const PJ_SIGNATURE_MARGE_S = 600; // on re-signe 10 min avant l'expiration
const _pjSignees = new Map(); // nom d'objet → { url, exp } — mémoire de session

function pieceJointeChemin(url) {
  if (typeof url !== "string") return null;
  var m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/attachments\/([^?#]+)/)
       || url.match(/\/media\/attachments\/([^?#]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

function urlPieceJointeSignee(url) {
  var chemin = pieceJointeChemin(url);
  if (!chemin) return Promise.resolve(url);
  var c = _pjSignees.get(chemin);
  if (c && c.exp > Date.now()) return Promise.resolve(c.url);
  // Le MÊME objet peut être demandé plusieurs fois avant que la première
  // signature ne revienne (une image et son lien dans la même bulle, le fil et le
  // panneau Médias) : on partage la promesse en cours, une signature par objet.
  if (c && c.enCours) return c.enCours;
  var client = (typeof supa !== "undefined") ? supa : null;
  if (!client || !client.storage || typeof client.storage.from !== "function") return Promise.resolve(url);
  var p;
  try { p = client.storage.from("attachments").createSignedUrl(chemin, PJ_SIGNATURE_TTL_S); }
  catch (e) { return Promise.resolve(url); }
  // Un refus (non-membre, hors ligne) est mémorisé UNE minute : sans cela, chaque
  // repeint du fil — donc chaque message entrant — redemanderait une signature
  // que Storage refusera de nouveau.
  var refus = function () { _pjSignees.set(chemin, { url: url, exp: Date.now() + 60 * 1000 }); return url; };
  var enCours = Promise.resolve(p).then(function (r) {
    var u = r && r.data && r.data.signedUrl;
    if (!u || !/^https?:\/\//i.test(u)) return refus();
    _pjSignees.set(chemin, { url: u, exp: Date.now() + (PJ_SIGNATURE_TTL_S - PJ_SIGNATURE_MARGE_S) * 1000 });
    return u;
  }).catch(refus);
  _pjSignees.set(chemin, { enCours: enCours, exp: 0 });
  return enCours;
}

// Au rendu : une pièce jointe porte `data-pj` (et PAS de src, sinon le navigateur
// demanderait une URL qu'un seau privé refuse) ; tout autre média garde `src`.
// `attr` = "src" (img, video) ou "href" (a).
function attrMediaSrc(url, attr) {
  attr = attr || "src";
  if (pieceJointeChemin(url)) return 'data-pj="' + escapeHtml(url) + '"';
  if(attr==="src"&&passioMediaProteges.attributImage(url)==="data-pmp-src")return 'data-pmp-src="'+safeUrlAttr(url)+'"';
  return attr + '="' + safeUrlAttr(url) + '"';
}

// Après CHAQUE `innerHTML` qui peint des messages : pose l'URL signée sur les
// nœuds marqués. Idempotent (l'attribut est consommé).
function signerPiecesJointes(root) {
  var racine = root || document;
  if (!racine || typeof racine.querySelectorAll !== "function") return;
  Array.prototype.forEach.call(racine.querySelectorAll("[data-pj]"), function (el) {
    var brut = el.getAttribute("data-pj");
    el.removeAttribute("data-pj");
    if (!brut) return;
    urlPieceJointeSignee(brut).then(function (u) {
      if (!u || !/^https?:\/\//i.test(u) || !el.isConnected) return;
      if (el.tagName === "A") el.href = u; else el.src = u;
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// ABONNEMENT À UN COMPTE PRIVÉ — sur DEMANDE (2026-09-11)
// ═══════════════════════════════════════════════════════════════════════════
// `follows.status` est tranché par le SERVEUR (`trg_follows_statut`) : 'pending'
// vers un compte privé, 'accepted' sinon. Le client ne connaît que TROIS états
// pour un bouton « Suivre », et cette fonction est la SEULE qui les nomme.
//   · state.user.following        → abonnements ACCEPTÉS (la source « Suivis » du fil)
//   · state.user.followingPending → demandes envoyées, pas encore acceptées
function etatSuivi(uid) {
  var u = (typeof state !== "undefined" && state) ? state.user : null;
  if (!u || !uid) return "aucun";
  if ((u.following || []).indexOf(uid) >= 0) return "suivi";
  if ((u.followingPending || []).indexOf(uid) >= 0) return "attente";
  return "aucun";
}
function libelleBoutonSuivi(uid) {
  // LOT-5 (REC-C02) : un personnage d'exemple ne se suit pas — le bouton le dit.
  if (estPersonneExemple(uid)) return "Exemple";
  var e = etatSuivi(uid);
  return e === "suivi" ? "✓ Suivi" : e === "attente" ? "Demande envoyée" : "Suivre";
}

// ⚠️ UN BOUTON D'ÉTAT DOIT DIRE CE QU'UN TAP VA FAIRE (2026-09-22). Mesuré en
// production sur un compte PRIVÉ (télémétrie du 22/09, 14:01) : tap → POST
// /follows 201, puis DEUX SECONDES plus tard second tap → DELETE /follows 204.
// Les deux écritures partent, le mécanisme est intact — mais la personne, elle,
// venait de DÉTRUIRE sa demande d'abonnement en croyant « réessayer », parce que
// « Demande envoyée » ressemble à un retour à l'état initial et que rien
// n'annonçait qu'un second appui annule. Cette table est la SEULE source de
// l'infobulle et de l'étiquette d'accessibilité des boutons « Suivre », comme
// `libelleBoutonSuivi` l'est des mots : deux tables côte à côte finiraient par
// diverger sur celle qu'on oublie.
// ⚠️ CINQ SURFACES ÉMETTENT UN BOUTON « SUIVRE », et au PREMIER RENDU une demande
// déjà en vol y réapparaissait sans contour ni infobulle — le défaut que ce lot
// ferme, rouvert au rechargement de l'écran. `_peindreBoutonsSuivi` ne les
// rattrape qu'APRÈS un geste. Ceci rend les attributs communs pour les gabarits
// qui peuvent les recevoir tels quels : « Créateurs à suivre » (app-06),
// `#pexCreators` et les suggestions de Rencontrer (app-07).
// ⚠️ DEUX SURFACES NE PEUVENT PAS L'UTILISER, et ce n'est pas un oubli : le
// profil visité (app-04) porte déjà un attribut `style` de gabarit — un second
// serait un doublon d'attribut — et l'overlay d'un live (app-05) peint son état
// d'attente par un `box-shadow`, pas par un contour. Les DEUX lisent en revanche
// `aideBoutonSuivi` et `etatSuivi`, qui restent les autorités communes.
function attrsBoutonSuivi(uid) {
  if (estPersonneExemple(uid)) {
    var aideEx = aideBoutonSuivi(uid);
    return ' disabled aria-disabled="true" data-exemple="1" title="' + escapeHtml(aideEx) + '" aria-label="' + escapeHtml(aideEx) + '"'
         + ' style="color:var(--muted);border-style:dashed;cursor:default;"';
  }
  var e = etatSuivi(uid);
  var aide = aideBoutonSuivi(uid);
  var styleEtatSuivi = e === "suivi" ? "background:var(--accent);color:#fff;border-color:var(--accent);"
            : e === "attente" ? "color:var(--accent);border-color:var(--accent);" : "";
  return ' title="' + escapeHtml(aide) + '" aria-label="' + escapeHtml(aide) + '"'
       + (e === "attente" ? ' data-suivi-attente="1"' : '')
       + (styleEtatSuivi ? ' style="' + styleEtatSuivi + '"' : '');
}
function aideBoutonSuivi(uid) {
  if (estPersonneExemple(uid)) return "Exemple — profil de démonstration, on ne peut pas le suivre";
  var e = etatSuivi(uid);
  // ⚠️ WCAG 2.5.3 « Label in Name » : l'étiquette CONTIENT le libellé visible,
  // sinon la commande vocale (« clique Suivi ») ne trouve pas le bouton.
  if (e === "attente") return "Demande envoyée — appuie pour l'annuler";
  if (e === "suivi") return "Suivi — appuie pour ne plus suivre ce compte";
  return "Suivre ce compte";
}

// Normalise un texte MULTILIGNE saisi dans un <textarea> (biographie…) — il est
// rendu avec `white-space: pre-line`, donc chaque saut de ligne écrit est un saut
// de ligne affiché. On respecte STRICTEMENT ce que la personne a tapé, à trois
// détails près, invisibles à l'écriture :
//   • CRLF/CR (claviers Windows, collage) → LF, sinon un \r traîne dans la base ;
//   • les espaces en FIN de ligne (invisibles, hérités d'un collage) sont retirés ;
//   • trois sauts de ligne ou plus d'affilée sont ramenés à deux (une ligne vide
//     max) : sans cela, une bio de 200 retours à la ligne étirerait la carte
//     profil — la sienne comme celle qu'on visite — sur des dizaines d'écrans.
// Les lignes vides isolées, elles, sont CONSERVÉES : c'est de la mise en forme.
function normaliserTexteMultiligne(s) {
  return String(s == null ? "" : s)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
}
window.normaliserTexteMultiligne = normaliserTexteMultiligne;

// Biographie en PARAGRAPHES — le SEUL rendu des deux `.main-profile-bio` (mon
// profil, app-06, et le profil visité, app-04) depuis le 2026-11-14.
// Rapporté par Benjamin (capture de son profil) : « Benjamin ladame⏎⏎Annecy⏎⏎
// 37 ans » peignait deux lignes BLANCHES de 19,5 px chacune — 98 px pour trois
// lignes de texte, la moitié de l'écart vide. La ligne vide reste de la mise en
// forme (décision du 2026-09-03 : « je dois pouvoir éditer comme j'ai envie ») :
// elle n'est NI retirée de la donnée NI de l'affichage, elle devient un ÉCART
// de paragraphe (6 px, `.bio-sep + .bio-para`) au lieu d'une ligne entière.
// ⚠️ Un saut SIMPLE reste un « \n » dans le nœud texte, rendu par le `pre-line`
// hérité de `.main-profile-bio` : couper chaque ligne en bloc casserait le
// verrou `biographie-multiligne` (le `textContent` doit garder ses « \n »).
// ⚠️ Le séparateur « \n\n » RESTE dans le DOM (`<span hidden>`) : `textContent`
// rend la biographie NORMALISÉE à l'octet près (la sienne l'est déjà à
// l'enregistrement, `saveMainProfile`). Au copier-coller, ce sont les blocs qui
// produisent les sauts de ligne (un nœud `hidden` n'est pas copié).
// ⚠️ Normalisée AUSSI à l'affichage : la bio d'un AUTRE compte n'est jamais
// garantie normalisée (la base en accepte 1 000 caractères) — trois sauts ou
// plus n'étirent plus la carte ; son `textContent` peut donc différer de la base
// (CRLF, espaces de fin). Chaque morceau passe par `escapeHtml`.
function bioEnParagraphesHtml(texte) {
  var t = masquerInterdits(normaliserTexteMultiligne(texte));
  if (!t) return "";
  return t.split(/\n\n/).map(function (p, i) {
    return (i ? '<span class="bio-sep" hidden>\n\n</span>' : "")
      + '<span class="bio-para">' + escapeHtml(p) + '</span>';
  }).join("");
}

// Tronque une chaîne à `max` unités UTF-16 SANS couper une paire de substitution.
// slice(0,max) brut peut laisser un demi-surrogate (high sans low) quand la coupe
// tombe au milieu d'un emoji (😍 = 2 unités, 👨‍👩‍👧 = plusieurs) → caractère « ￿ ».
// On retire ce demi-caractère orphelin en fin de chaîne. Préserve l'intégrité des
// emojis stockés (payloads de commentaires/réactions bornés serveur).
function _truncU16Safe(str, max) {
  var s = String(str == null ? "" : str);
  if (s.length <= max) return s;
  var cut = s.slice(0, max);
  var last = cut.charCodeAt(cut.length - 1);
  // High surrogate seul en fin (0xD800–0xDBFF) → on le retire (sa moitié basse est hors coupe).
  if (last >= 0xD800 && last <= 0xDBFF) cut = cut.slice(0, -1);
  return cut;
}
window._truncU16Safe = _truncU16Safe;

// Compte unifié des commentaires d'un fil (fil / IRL / CDV) : commentaires de
// premier niveau + TOUTES les réponses, mais SANS les réactions emoji/GIF (qui
// ne sont pas des commentaires — elles s'affichent en pastille « 😍 N »). Utilisé
// par toutes les pastilles « 💬 N » pour une cohérence totale entre les surfaces.
function commentThreadCount(comments) {
  // Un post malformé (`comments` objet, chaîne…) ne doit pas faire sauter un
  // rendu entier : voir feed-malformed-post.spec.js.
  var arr = Array.isArray(comments) ? comments : [];
  var n = 0;
  arr.forEach(function(c){
    if (!c) return;
    n++; // le commentaire lui-même
    (c.replies || []).forEach(function(r){
      if (r && r.type !== "emoji_reaction") n++; // les réponses comptent, pas les réactions
    });
  });
  return n;
}
// Nombre de commentaires AFFICHÉ pour une publication — la seule autorité.
// Depuis le 2026-09-21, le fil ne charge que DEUX aperçus par publication et
// reçoit le compte exact (`commentsTotal`, commentaires de premier niveau que
// la RLS montre au lecteur). Le compte affiché est donc :
//   · le total serveur (ou, s'il est plus grand, ce qui est chargé du serveur —
//     un commentaire reçu en direct après le chargement compte aussi),
//   · plus mes commentaires EN ATTENTE d'envoi (`_pending`/`_failed`, posés
//     par la file ou le chemin direct à la création) — jamais une simple ligne
//     sans `fromSupabase` : la liste persistée par l'ancien client (mes
//     publications, discussions ouvertes avant le lot) n'en portait pas, et
//     la compter par-dessus le total serveur doublait le compte (contre-revue),
//   · plus les RÉPONSES des commentaires chargés (le serveur ne compte que le
//     premier niveau, comme avant : elles ne sont connues qu'une fois le fil
//     ouvert et hydraté).
// Sans `commentsTotal` (repli sans fonction SQL, contenu de démonstration,
// commentaire d'activité), on compte la liste, exactement comme avant.
function commentaireEnAttente(c) {
  return !!c && !c.fromSupabase && (c._pending === true || c._failed === true);
}
function nbCommentairesPost(p) {
  var liste = (p && Array.isArray(p.comments)) ? p.comments : [];
  var charges = commentThreadCount(liste);
  if (!p || !Number.isSafeInteger(p.commentsTotal) || p.commentsTotal < 0) return charges;
  var premierNiveau = 0, serveur = 0, locaux = 0;
  // ⚠️ LE DÉCOR D'UN EXEMPLE COMPTE AUSSI (2026-11-10, audit du lot 28). Sur une
  // publication d'exemple, une ligne sans drapeau est le décor (`buildSeed`),
  // jamais en base : le total serveur ne la connaît pas. Sans ceci, un exemple
  // dont la discussion pagine (31 vrais commentaires et plus) affichait
  // « Discussion (30) » au-dessus de 31 lignes. Sur une vraie publication, la
  // règle reste celle d'avant : une ligne sans drapeau ni attente est périmée.
  var exemple = !p.fromSupabase && typeof _ciEstExemple === "function" && _ciEstExemple(p);
  liste.forEach(function (c) {
    if (!c) return;
    premierNiveau++;
    if (c.fromSupabase) serveur++; else if (commentaireEnAttente(c) || exemple) locaux++;
  });
  var reponses = charges - premierNiveau;
  return Math.max(p.commentsTotal, serveur) + locaux + reponses;
}

function allPassions() {
  const custom = (state && state.user && state.user.customPassions) || [];
  return [...PASSIONS, ...custom];
}
function passionById(id) {
  var trouve = allPassions().find(p => p.id === id);
  if (trouve) return trouve;
  // ── Lot flat_passions_v1 : le référentiel plat sert de REPLI D'AFFICHAGE ──
  // ⚠️ SANS CE REPLI, TOUTE PASSION DU RÉFÉRENTIEL S'AFFICHE « ✨ Passion ».
  // `allPassions()` ne connaît que les 19 du socle embarqué plus les passions
  // personnelles : un identifiant venu de la recherche (« moto-enduro ») lui est
  // inconnu, et le générique prenait sa place — dans la bulle du Fil, dans le
  // rail du Profil, dans le Studio. Mesuré à l'écran par Benjamin sur la
  // preview du 2026-09-01.
  //
  // ⚠️ C'est un défaut DÉJÀ trouvé et corrigé par le lot TAXO-1, et que ce lot
  // avait laissé revenir en reprenant ses données sans son correctif. Pire que
  // l'affichage : `ajouterPassionAuCompte` RECOPIE `emoji` et `color` dans
  // l'entrée qu'elle crée, donc la valeur générique était PERSISTÉE.
  //
  // ⚠️ C'est un ajout d'AFFICHAGE, et rien d'autre. `estPassionCanonique` n'est
  // pas touchée : le serveur reste seul juge de ce qui est publiable, et aucune
  // passion ne devient publiable parce qu'elle sait s'afficher.
  try {
    if (window.PassioPassions && PassioPassions.actif()) {
      var pl = PassioPassions.parId(id);
      if (pl) return { id: pl.id, emoji: pl.emoji, label: pl.label, color: pl.color };
    }
  } catch (e) {}
  // Passions précises du contenu d'exemple (app-01, 2026-11-01) : nommées sans
  // le référentiel. Même règle que le repli ci-dessus — de l'affichage, rien
  // de plus. Après le référentiel : quand il est chargé, c'est lui qui parle.
  try {
    if (typeof PASSIONS_EXEMPLES !== "undefined" && Object.prototype.hasOwnProperty.call(PASSIONS_EXEMPLES, id)) {
      var px = PASSIONS_EXEMPLES[id];
      return { id: id, emoji: px.emoji, label: px.label, color: px.color };
    }
  } catch (e) {}
  return { emoji: "✨", label: "Passion", color: "#8b5cf6" };
}

// Filtre d'AFFICHAGE de la colonne jsonb `profiles.passions` (la liste des
// passions d'un compte, publiée par `supaUpsertProfile`).
//
// ⚠️ Cette colonne a DEUX rôles, et c'est ce qui a causé un défaut le 2026-08-30 :
// (a) la liste des passions montrée aux visiteurs, et (b) la sauvegarde serveur de
// MES propres passions, relue par la reconstruction du boot quand un appareil neuf
// n'a ni état local ni `user_state`. Le lot UI-8 retirait les passions archivées à
// la SOURCE pour servir (a) — ce qui vidait (b) et rendait une passion rangée
// définitivement irrécupérable après un changement de téléphone.
//
// La règle est donc : on publie TOUT (marqué `archived`), et on filtre ICI, à
// chaque endroit qui MONTRE les passions de quelqu'un. Une entrée sans marqueur
// vient d'un client antérieur au correctif : elle est considérée vivante.
// ══════════════════════════════════════════════════════════════════════════
// CLASSIFICATION DES PASSIONS (ADR-010)
// ──────────────────────────────────────────────────────────────────────────
// Une seule question — « cet identifiant existe-t-il dans le référentiel ? » —
// et des POLITIQUES distinctes par type d'objet. La clé étrangère est la même
// sur les cinq tables ; l'invariant PRODUIT, lui, ne l'est pas.
//
// AUTORITÉ. La table Supabase `passions` fait foi. Elle est en lecture publique
// (policy `passions_select_all`) et tient 19 lignes : on la charge UNE fois, en
// arrière-plan, et on la garde en cache. `PASSIONS` (app-01) sert de REPLI —
// jamais d'autorité — pour que le chargement puisse échouer sans bloquer les 19
// passions existantes.
//
// ⚠️ NI le drapeau `custom: true`, NI le préfixe `custom_` ne servent de
// discriminant. Le drapeau ne vit que dans `state.user.customPassions` et
// disparaît sur un appareil neuf (la reconstruction du boot rebâtit les profils
// depuis le jsonb `profiles.passions` sans le restaurer) : s'y fier échouerait
// précisément dans le cas qu'on cherche à traiter. Le préfixe est une liste
// NOIRE, qui ne couvre ni la sentinelle « autre », ni « test », ni la chaîne
// vide. La liste blanche rejette les quatre d'un coup.
let _referentielPassions = null;   // Set des ids réels, ou null tant qu'inconnu
// ⚠️ « CHARGÉ » ET « CHARGÉ ENTIÈREMENT » SONT DEUX ÉTATS, et les confondre a un
// coût mesurable. Les branches d'échec ci-dessous publient volontairement un Set
// PARTIEL (« garder ce qu'on a plutôt que rien »), mais le cache à un seul coup
// `if (_referentielPassions) return;` le figeait alors POUR LA SESSION : une
// coupure réseau à la 2ᵉ des 6 pages installait une liste blanche tronquée, et
// `estPassionCanonique` refusait ensuite à la publication des milliers de
// passions parfaitement légitimes — sans erreur, sans message, sans seconde
// tentative. Le drapeau ne passe à `true` qu'à la sortie PROPRE de la boucle.
let _referentielComplet = false;
let _referentielEnCours = false;
let _referentielEnCoursDepuis = 0;
const REFERENTIEL_VOL_MAX_MS = 60000;
// ── Liste blanche GARDÉE SUR L'APPAREIL (2026-11-09) ──────────────────────
// Chaque démarrage, visiteurs compris, relisait les 5 006 identifiants actifs :
// six requêtes, 36 Ko sur le fil (mesuré), 3 M d'appels cumulés — la troisième
// requête la plus coûteuse de la base, pour une liste qui gagne UNE passion par
// mois. La liste complète est gardée (IndexedDB, `idbReferentielLoad`, inactive
// hors artefact) et reprise telle quelle pendant 24 h ; seules les passions
// CRÉÉES depuis sont demandées au serveur (`_completerReferentielDepuis`).
const REFERENTIEL_CACHE_TTL_MS = 24 * 3600 * 1000;
// On remonte 36 h AVANT la date de la liste gardée : cette date est celle du
// téléphone, le filtre est celui du serveur — une horloge en retard ne doit pas
// faire manquer une passion créée entre-temps.
const REFERENTIEL_DELTA_MARGE_MS = 36 * 3600 * 1000;
// En deçà, une liste gardée n'est pas crue complète (le référentiel en compte 5 000).
const REFERENTIEL_CACHE_MIN = 1000;
// ⚠️ LA LECTURE D'INDEXEDDB EST BORNÉE, elle aussi (relevé par `audit-passio`) :
// `idb-store.js` borne l'OUVERTURE de la base, pas le `get`. Un `get` qui ne se
// règle jamais laissait la promesse du chargeur pendante et `_referentielEnCours`
// vrai jusqu'à la péremption « en vol » (60 s) — sans une page relue entre-temps.
const REFERENTIEL_CACHE_ATTENTE_MS = 3000;
let _referentielCacheConsulte = false;

// Chargement en arrière-plan. N'est JAMAIS attendu par le démarrage : tant qu'il
// n'a pas répondu, `estPassionCanonique` utilise le repli local.
// Diagnostic et bancs seulement — JAMAIS un chemin de rendu, même convention que
// `_repriseEtat` et que le couple `taille()` / `_etat()` de `passions-flat.js`.
// ⚠️ IL MANQUAIT, ET SON ABSENCE A COÛTÉ DEUX TOURS DE CI. « Chargé », « complet »
// et « en vol » sont trois états distincts, tous invisibles de l'extérieur : un
// banc ne pouvait donc NI attendre que le chargeur soit au repos, NI distinguer
// « la garde m'a fait ressortir » de « le scénario n'a rien produit ». Les deux
// rendent exactement le même symptôme — un registre vide.
window._referentielEtat = function () {
  return {
    taille: _referentielPassions ? _referentielPassions.size : 0,
    complet: _referentielComplet,
    enVol: _referentielEnCours,
  };
};

function _noterReprisePassions() {
  try { noterLectureAReprendre("passions", chargerReferentielPassions); } catch (_e) {}
}

// ⚠️ ELLE REND UNE PROMESSE, ET LE REJEU EN DÉPEND. Tant qu'elle rendait
// `undefined`, le pilote de reprise considérait le rejeu TERMINÉ à l'instant où
// il l'appelait : il consommait l'essai, trouvait le registre vide et désarmait
// la minuterie — alors que le vrai verdict tombait quelques secondes plus tard,
// avec personne pour le réinscrire. La promesse ne REJETTE jamais : elle se
// résout à chaque sortie, y compris les sorties précoces.
function chargerReferentielPassions() {
  var _fini = null;
  var _promesse = new Promise(function (r) { _fini = r; });
  function fini() { try { if (_fini) { _fini(); _fini = null; } } catch (_e) {} }
  try {
    if (_referentielPassions && _referentielComplet) { fini(); return _promesse; }  // déjà en cache, et COMPLET
    // ⚠️ « EN VOL » S'PÉRIME. Une promesse `fetch` qui ne se règle JAMAIS (réseau
    // mort sans rejet, cas courant sur mobile) laissait ce drapeau à `true` pour
    // toujours : la garde refusait alors TOUT chargement ultérieur, rejeux
    // compris, et le référentiel restait aux 19 identifiants du socle pour la
    // session — le verrou définitif que ce lot est censé empêcher.
    if (_referentielEnCours && (Date.now() - _referentielEnCoursDepuis) < REFERENTIEL_VOL_MAX_MS) {
      fini(); return _promesse;
    }
    if (typeof supa === "undefined" || !supa || !window._supaReal) { fini(); return _promesse; }
    // ⚠️ LA LISTE GARDÉE D'ABORD, UNE FOIS PAR SESSION (2026-11-09). Fraîche (moins
    // de 24 h) et entière, elle est publiée COMPLÈTE sans un seul aller-retour, et
    // les passions créées depuis arrivent en arrière-plan. Absente, périmée,
    // illisible ou trop courte : on relit tout, comme avant — et c'est cette
    // relecture-là, seulement si elle aboutit proprement, qui la remplace.
    if (!_referentielCacheConsulte && typeof window.idbReferentielLoad === "function") {
      _referentielCacheConsulte = true;
      _referentielEnCours = true;
      _referentielEnCoursDepuis = Date.now();
      var _relireTout = function () {
        _referentielEnCours = false;
        Promise.resolve(chargerReferentielPassions()).then(fini, fini);
      };
      Promise.race([
        Promise.resolve(window.idbReferentielLoad()),
        new Promise(function (r) { setTimeout(function () { r(null); }, REFERENTIEL_CACHE_ATTENTE_MS); }),
      ]).then(function (rec) {
        var frais = !!rec && Array.isArray(rec.ids) && rec.ids.length >= REFERENTIEL_CACHE_MIN
          && typeof rec.at === "number" && Math.abs(Date.now() - rec.at) < REFERENTIEL_CACHE_TTL_MS;
        if (!frais) { _relireTout(); return; }
        // Même règle que le rejeu : on AMORCE sur l'existant, on ne retranche rien.
        var garde = new Set(_referentielPassions || []);
        rec.ids.forEach(function (id) { if (typeof id === "string" && id) garde.add(id); });
        _referentielPassions = garde;
        _referentielComplet = true;
        _referentielEnCours = false;
        try { acquitterLecture("passions"); } catch (_e) {}
        fini();
        _completerReferentielDepuis(rec.at);
      }, _relireTout);
      return _promesse;
    }
    // ⚠️ `status = 'active'` N'EST PAS UN DÉTAIL : sans lui, ARCHIVER UNE PASSION
    // NE L'EMPÊCHE PAS D'ÊTRE PUBLIÉE. Le retrait de modération (2026-09-09) se
    // fait par `status = 'archived'` — la ligne reste, pour ne rien détruire et
    // pour que le nom ne soit pas recréé — mais elle doit alors sortir de ce
    // qui est PUBLIABLE, pas seulement de la recherche.
    // ⚠️ Ça ne rétracte rien : la liste locale `PASSIONS` reste le PLANCHER
    // (voir `estPassionCanonique`), donc les 19 historiques passent toujours,
    // même si cette requête échoue ou revient tronquée.
    // ⚠️ ET IL FAUT PAGINER. PostgREST plafonne une réponse à `max-rows`
    // (1 000 par défaut) : une requête simple ne ramenait donc que la MOITIÉ des
    // 1 912 passions actives, et les autres — parfaitement légitimes — étaient
    // refusées à la publication par `estPassionCanonique`, sans le moindre
    // message utile. Le commentaire d'`estPassionCanonique` redoutait déjà « une
    // réponse serveur partielle (plafond max-rows) » ; l'union avec la liste
    // locale ne sauve que les 19 du socle, pas les 900 autres.
    //
    // ⚠️ DÉFAUT RÉVÉLÉ PAR UN TEST, PAS PAR UN RAPPORT : sans `order by`, quelles
    // 1 000 lignes reviennent dépend du PLAN d'exécution. Ajouter le filtre
    // `status` a changé le plan, donc le sous-ensemble tiré, et `user-passions-miroir`
    // — qui tenait parce qu'un identifiant se trouvait hors des 1 000 premières —
    // est tombé. Un test qui tient par accident finit toujours par le dire.
    //
    // La boucle s'arrête dès qu'une page revient incomplète, et elle est BORNÉE :
    // un serveur qui rendrait toujours une page pleine ne la ferait pas tourner
    // sans fin. Le Set n'est publié qu'à la FIN — un chargement interrompu ne
    // doit jamais installer une liste partielle pour toute la session.
    // ⚠️ `PAGES_MAX × PAS` EST UN PLAFOND DUR, ET IL ÉTAIT MUET (2026-09-09).
    // Atteindre la borne publie un Set TRONQUÉ : `estPassionCanonique` refuse
    // alors des passions parfaitement légitimes, sans le moindre signal — le
    // défaut `max-rows` de ce matin, un cran plus haut et tout aussi silencieux.
    // La marge (40 000) n'est PAS la correction : la correction, c'est de le
    // DIRE. Le référentiel vise 5 000 entrées ; si cette trace paraît un jour,
    // c'est que la liste blanche complète a cessé d'être le bon mécanisme
    // (voir docs/PASSIONS_CAPACITE_ETUDE_2026-09-09.md §3.2).
    var PAS = 1000;
    var PAGES_MAX = 40;
    // ⚠️ ON AMORCE SUR CE QUI EST DÉJÀ CONNU, ET C'EST OBLIGATOIRE DEPUIS QUE
    // LE CHARGEMENT PEUT ÊTRE REJOUÉ. `vus` est recréé à chaque appel, et les
    // branches d'échec publient `vus` telle quelle : un rejeu qui repart de la
    // page 0 et casse à la page 1 REMPLAÇAIT donc 3 000 identifiants par 1 000.
    // `estPassionCanonique` refusait alors à la publication 2 000 passions
    // légitimes — pour un rejeu censé RÉPARER. C'est l'invariant écrit plus bas :
    // « LE RÉFÉRENTIEL SERVEUR AJOUTE, IL NE RETRANCHE PAS » (2026-08-31), que
    // le cache à un seul coup faisait tenir tout seul et que sa levée a exposé.
    var vus = new Set(_referentielPassions || []);
    var page = 0;
    _referentielEnCours = true;
    _referentielEnCoursDepuis = Date.now();
    function suite() {
      if (page >= PAGES_MAX) {
        // `diagLog` vit dans app-08, chargé APRÈS celui-ci : l'appel est
        // asynchrone donc la fonction existe, mais le `typeof` reste
        // obligatoire — un ReferenceError ici serait avalé par le `catch`
        // englobant et emporterait la publication du Set avec lui.
        try {
          if (typeof diagLog === "function") {
            diagLog("⚠️ referentiel passions TRONQUÉ à " + vus.size +
                    " ids (plafond " + (PAGES_MAX * PAS) + ") — des passions légitimes seront refusées à la publication");
          }
        } catch (e) {}
        if (vus.size) _referentielPassions = vus;
        // Le plafond n'est pas une panne : rejouer ne rendrait pas une ligne de
        // plus. On ne s'inscrit donc PAS à la reprise, mais on ne prétend pas
        // non plus être complet — la trace ci-dessus reste le seul signal.
        _referentielEnCours = false;
        fini();
        return;
      }
      var debut = page * PAS;
      supa.from("passions").select("id").eq("status", "active").range(debut, debut + PAS - 1)
        .then(function (r) {
          try {
            if (!r || r.error || !Array.isArray(r.data)) {
              // Échec en cours de route : on garde ce qu'on a plutôt que rien,
              // et le repli local reste le plancher.
              if (vus.size) _referentielPassions = vus;
              _referentielEnCours = false;
              // Une COUPURE se rejoue (la liste blanche tronquée refuserait des
              // publications légitimes) ; un REFUS du serveur, non.
              if (!r || estEchecReseau(r.error)) _noterReprisePassions();
              fini();
              return;
            }
            r.data.forEach(function (x) { if (x && x.id) vus.add(x.id); });
            if (r.data.length < PAS) {
              if (vus.size) _referentielPassions = vus;
              _referentielComplet = true;
              _referentielEnCours = false;
              acquitterLecture("passions");
              // La SEULE porte d'écriture de la liste gardée : la sortie propre de
              // la pagination. Jamais une coupure, un plafond ni un repli.
              try { if (typeof window.idbReferentielSave === "function") window.idbReferentielSave(Array.from(vus)); } catch (_e) {}
              fini();
              return;
            }
            page++;
            suite();
          } catch (e) {
            // ⚠️ CE `catch` NE RÉINSCRIVAIT NI NE JOURNALISAIT RIEN : une levée
            // ici (y compris dans `_noterReprisePassions` lui-même) éteignait la
            // reprise en silence, avec une liste blanche possiblement tronquée.
            if (vus.size) _referentielPassions = vus;
            _referentielEnCours = false;
            try { if (typeof diagLog === "function") diagLog("✗ referentiel passions : " + (e && e.message)); } catch (_e) {}
            fini();
          }
        })
        .catch(function (e) {
          if (vus.size) _referentielPassions = vus;
          _referentielEnCours = false;
          if (estEchecReseau(e)) _noterReprisePassions();
          fini();
        });
    }
    suite();
    return _promesse;
  } catch (e) {
    // ⚠️ LE DRAPEAU « EN VOL » DOIT RETOMBER MÊME ICI. Une levée synchrone
    // (un `supa.from` absent, un SDK à moitié construit) laisserait sinon
    // `_referentielEnCours` à `true` POUR TOUJOURS : la garde d'entrée
    // refuserait alors tout chargement ultérieur, et le référentiel resterait
    // aux 19 passions du socle pour toute la session — un verrou définitif posé
    // par un `catch` vide, la faute de famille que ce dépôt connaît déjà.
    _referentielEnCours = false;
    fini();
    return _promesse;
  }
}

// Le complément de la liste gardée (2026-11-09) : UNE requête, qui rend les
// passions CRÉÉES depuis (ajoutées) et toutes celles qui ne sont plus ACTIVES
// (retirées) — quelques lignes. ⚠️ Retirer ici n'est pas la faute du
// 2026-08-31 (« le référentiel serveur ajoute, il ne retranche pas ») : celle-là
// prenait une réponse PARTIELLE pour un retrait ; ici chaque ligne DIT son statut.
// Sans ce retrait (relevé par `passio-red-team`), archiver une passion ne
// l'aurait plus retirée des publications d'un client honnête avant l'expiration
// de la liste gardée — le serveur, lui, ne refuse pas une passion archivée (clé
// étrangère seule). Une réponse PLEINE ne prouve pas qu'on a tout : la liste
// gardée est alors effacée, la session suivante relit tout.
// ⚠️ UNE COUPURE SE REJOUE (relevé par `audit-passio`) : supabase-js ne REJETTE
// pas sur une panne réseau, il rend `{ error }` — un `return` muet laissait donc
// la session entière sans les passions du jour (la liste gardée est déjà publiée
// COMPLÈTE, rien ne la relit), et une story ou un groupe dans l'une d'elles
// partait avec `passion_id: null`. Même partage que la pagination : une coupure
// s'inscrit à la reprise, un refus du serveur non. Rend une promesse qui ne
// rejette jamais — le pilote de reprise l'attend.
const REFERENTIEL_DELTA_MAX = 1000;
const NOM_REPRISE_COMPLEMENT = "passions_complement";
function _completerReferentielDepuis(at) {
  var noter = function (quoi, e) {
    try { if (typeof diagLog === "function") diagLog("referentiel passions : complément " + quoi + " (" + (e && (e.message || e.code) || "?") + ")"); } catch (_e) {}
  };
  var rejouer = function () { return _completerReferentielDepuis(at); };
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal || typeof at !== "number") return Promise.resolve();
    var depuis = new Date(at - REFERENTIEL_DELTA_MARGE_MS).toISOString();
    // Valeur entre guillemets : `.` et `:` sont réservés dans un `or` PostgREST.
    return Promise.resolve(supa.from("passions").select("id,status")
      .or('created_at.gt."' + depuis + '",status.neq.active').limit(REFERENTIEL_DELTA_MAX))
      .then(function (r) {
        if (!r || r.error || !Array.isArray(r.data)) {
          noter(r && r.error ? "refusé" : "illisible", r && r.error);
          if (!r || estEchecReseau(r.error)) noterLectureAReprendre(NOM_REPRISE_COMPLEMENT, rejouer);
          return;
        }
        if (!_referentielPassions) _referentielPassions = new Set();
        r.data.forEach(function (x) {
          if (!x || typeof x.id !== "string" || !x.id) return;
          if (x.status === "active") _referentielPassions.add(x.id);
          else _referentielPassions.delete(x.id);
        });
        acquitterLecture(NOM_REPRISE_COMPLEMENT);
        if (r.data.length >= REFERENTIEL_DELTA_MAX) {
          try { if (typeof window.idbReferentielClear === "function") window.idbReferentielClear(); } catch (_e) {}
        }
      }, function (e) {
        noter("en échec", e);
        if (estEchecReseau(e)) noterLectureAReprendre(NOM_REPRISE_COMPLEMENT, rejouer);
      });
  } catch (e) {
    noter("interrompu", e);
    return Promise.resolve();
  }
}

// ── Passions CRÉÉES DEPUIS L'APPLICATION (lot creation_passion_v1) ────────
// ⚠️ UN SET À PART, ET SURTOUT PAS `_referentielPassions`. Celui-là est un
// cache à UN SEUL COUP (`_referentielPassions && _referentielComplet`) : y écrire avant
// que le serveur ait répondu INTERDIRAIT le chargement du vrai référentiel
// pour toute la session, et `estPassionCanonique` retomberait sur les 19 du
// socle — donc refuserait de publier dans une passion parfaitement légitime.
//
// La passion vient d'être créée par `creer_passion` (RPC) : le serveur l'a
// écrite, la clé étrangère de `posts.passion_id` l'accepte. Sans cette
// mémoire, elle ne serait publiable qu'au PROCHAIN démarrage — on l'aurait
// créée puis refusée dans la foulée.
let _passionsCreees = new Set();

function enregistrerPassionCanonique(id) {
  try { if (id && typeof id === "string") _passionsCreees.add(id); } catch (e) {}
}

// L'identifiant existe-t-il réellement dans le référentiel ?
// ⚠️ LE RÉFÉRENTIEL SERVEUR AJOUTE, IL NE RETRANCHE PAS. Corrigé le 2026-08-31.
//
// La première version rendait `_referentielPassions.has(id)` DÈS que le cache
// était rempli — le serveur pouvait donc RÉTRÉCIR la liste. Or `_referentielPassions`
// est un cache à UN SEUL COUP (`_referentielPassions && _referentielComplet` ci-dessus,
// et depuis le 2026-09-10 le rejeu réseau AMORCE `vus` sur l'existant, pour que
// rechargement ne puisse jamais dire RETRAIT) :
// une réponse serveur partielle — plafond `max-rows` de PostgREST, réponse
// tronquée, panne à mi-parcours — s'installait pour toute la session et
// interdisait DÉFINITIVEMENT de publier dans une passion parfaitement légitime.
// Un incident serveur passager devenait un blocage client permanent.
//
// La liste locale est donc un PLANCHER, pas un repli : la migration du
// 2026-08-15 a vérifié que ces identifiants existent réellement en production,
// et la clé étrangère empêche d'en supprimer un qui soit référencé. Le serveur
// ne peut qu'en AJOUTER — c'est le cas d'une liste locale en retard, que ce
// mécanisme sert précisément à couvrir.
//
// Et si l'un des 19 était malgré tout supprimé côté serveur (aucune ligne ne le
// référençant), l'union le laisserait passer : l'insert repartirait alors en
// 23503, que `supaPublishPostWithRetry` traite déjà comme une erreur définitive
// avec un message honnête. Un faux négatif bloque une publication vraie ; un
// faux positif ne coûte qu'un aller-retour et un message juste. L'asymétrie
// tranche.
function estPassionCanonique(id) {
  if (!id || typeof id !== "string") return false;
  try {
    if (_passionsCreees.has(id)) return true;   // créée à l'instant par ce compte
    if (_referentielPassions && _referentielPassions.has(id)) return true;
    if (typeof PASSIONS === "undefined" || !Array.isArray(PASSIONS)) return false;
    for (var i = 0; i < PASSIONS.length; i++) if (PASSIONS[i] && PASSIONS[i].id === id) return true;
  } catch (e) {}
  return false;
}

// Les trois états possibles, nommés une fois pour toutes.
function classerPassion(id) {
  if (id === null || id === undefined || id === "") return "null";
  return estPassionCanonique(id) ? "canonique" : "non_canonique";
}

// ── POLITIQUE : la passion est OBLIGATOIRE (posts, events) ────────────────
// `null` ET `non_canonique` sont refusés. Rend `{ ok, motif }` — l'appelant
// décide du message, car il seul sait quel geste l'utilisateur vient de faire.
function requiredCanonicalPassion(id) {
  var c = classerPassion(id);
  if (c === "canonique") return { ok: true, valeur: id };
  return { ok: false, motif: c };   // "null" | "non_canonique"
}

// ── POLITIQUE : la passion est FACULTATIVE (profiles, stories, conversations) ──
// `null` est accepté ; tout identifiant non nul DOIT être canonique, sinon il est
// normalisé en `null`. On ne bloque jamais l'écriture pour ça : l'objet a une
// raison d'exister indépendante de son classement.
function optionalCanonicalPassion(id) {
  return estPassionCanonique(id) ? id : null;
}

// ── CATALOGUE PUBLIABLE (sortie A du 2026-08-30) ──────────────────────────
// `docs/PASSION_PERSONNALISEE_FK_2026-08-30.md` : une passion absente du
// référentiel ne PEUT PAS être écrite dans `posts`/`events` — la clé étrangère
// est infranchissable côté client, la table `passions` n'exposant qu'une policy
// SELECT. On cesse donc de la PROPOSER là où elle ne peut pas aboutir.
//
// ⚠️ On ne supprime ni ne transforme AUCUNE passion personnalisée existante :
// elle reste dans `state.user.customPassions`, reste un centre d'intérêt du fil
// (le filtre de lecture est 100 % local, il fonctionne parfaitement) et reste
// affichée partout où elle est déjà posée. Seule la porte d'ÉCRITURE se ferme.
function passionsPubliables() {
  var l = (typeof allPassions === "function") ? allPassions() : [];
  return l.filter(function (p) { return p && estPassionCanonique(p.id); });
}

// La passion sous laquelle CE compte publie par défaut : l'active si elle est
// publiable, sinon la première passion vivante qui l'est. Rend `null` quand le
// compte n'en a AUCUNE — l'appelant renonce alors, il n'invente jamais.
function passionParDefautPourPublier() {
  try {
    var cp = (typeof currentProfile === "function") ? currentProfile() : null;
    if (cp && estPassionCanonique(cp.passion)) return cp.passion;
    var vivantes = (typeof passionsVivantes === "function")
      ? passionsVivantes()
      : ((state && state.user && state.user.profiles) || []);
    for (var i = 0; i < vivantes.length; i++) {
      if (vivantes[i] && estPassionCanonique(vivantes[i].passion)) return vivantes[i].passion;
    }
  } catch (e) {}
  return null;
}

// Classement d'une REPUBLICATION. Le partage est MA publication : il hérite du
// classement de la source quand celui-ci peut partir, et retombe sur le mien
// sinon (source locale rangée dans une passion personnelle, ou source sans
// passion). Il ne recopie jamais un classement qui ferait refuser l'insert.
function passionDeRepartage(source) {
  return estPassionCanonique(source) ? source : passionParDefautPourPublier();
}

// Un échec de publication n'est pas toujours un échec de RÉSEAU. Quand la cause
// est le classement, le dire — l'ancien message « connexion lente » invitait à
// retenter une opération qui ne pouvait pas aboutir (cf. le document ci-dessus).
// Rend `null` si le dernier échec n'était pas de cette nature.
// ⚠️ GARDE COMMUNE AUX PRODUCTEURS DE PUBLICATION (2026-08-31).
// À appeler AVANT toute mutation locale. Rend `true` quand la publication ne
// peut PAS aboutir, après avoir dit pourquoi et quoi faire.
//
// LE DÉFAUT QU'ELLE FERME. Les quatre producteurs — bobine, partage de bobine,
// partage de post, partage d'événement — créaient l'objet dans `state.userPosts`
// puis appelaient `supaPublishPostWithRetry`. Le garde central refusait ensuite
// la passion non canonique… mais le post était déjà là : visible chez son
// auteur, jamais arrivé au serveur, perdu au changement d'appareil. C'est
// exactement le motif de perte silencieuse que ce chantier ferme.
//
// L'invariant : si aucune passion canonique n'est disponible, AUCUNE publication
// locale optimiste n'est créée. Le refus précède la mutation, pas seulement la
// requête réseau.
function publicationRefuseeFautePassion(passion) {
  if (estPassionCanonique(passion)) return false;
  var mienne = passionParDefautPourPublier();
  toast(mienne
    ? "Choisis une passion pour publier."
    : "⚠️ Ajoute une passion du catalogue pour publier — tes passions personnelles rangent ton fil, mais on ne peut pas encore y publier.");
  return true;
}

function messageEchecPassion() {
  var c = window._passioEchecPublication;
  if (c === "passion_absente") return "Choisis une passion avant de publier.";
  if (c === "passion_inconnue") return "Cette passion n'existe que chez toi : elle range ton fil, mais on ne peut pas encore y publier. Choisis une passion du catalogue.";
  if (c === "identifiant_pris") return "Cette publication n'a pas pu être enregistrée (identifiant déjà utilisé). Publie-la à nouveau.";
  return null;
}

function passionsPubliques(list) {
  if (!Array.isArray(list)) return [];
  // ⚠️ `_parDefaut` RETIRÉ AUSSI (2026-09-22) : le profil de remplissage n'est
  // pas une passion. Publié tel quel, mon profil annonçait QUATRE passions aux
  // visiteurs quand le mien en comptait trois — « Musique » comprise, que
  // personne n'a choisie. Il reste dans le jsonb (c'est la sauvegarde du
  // compte), il ne se montre pas.
  return list.filter(function (p) { return p && p.id && !p.archived && !p._parDefaut; });
}

// ══════════════════════════════════════════════════════════════════════════
// L'IDENTITÉ AFFICHÉE — un pseudo, et les passions dessous
// ──────────────────────────────────────────────────────────────────────────
// Refonte multi-passion §2 : partout où quelqu'un apparaît, on montre SON
// profil principal, et ses passions sous son pseudo :
//
//     Benjamin
//     Moto · Podcast · Voyage
//
// Un seul rendu, ici, pour toutes les surfaces (cartes de publication,
// commentaires et réponses, messages, notifications, activités, aperçus de
// profil, résultats de recherche, réactions). Chaque surface avait sa propre
// façon d'écrire un nom : c'est exactement ce qui avait fait diverger les deux
// tables de libellés de mood et les deux écrans de profil.
//
// ⚠️ TROIS RÈGLES, chacune payée par un défaut réel de ce dépôt.
//
// ① `passionsPubliques()` et JAMAIS la liste brute. Le jsonb `profiles.passions`
//    contient AUSSI les passions archivées, marquées `archived: true` — c'est
//    délibéré, la colonne sert de sauvegarde relue au démarrage d'un appareil
//    neuf. Les afficher telles quelles ferait réapparaître chez tout le monde
//    ce qu'un utilisateur a rangé (porte dérobée ② du lot UI-8).
// ② Ces libellés sont DU CONTENU D'AUTRUI : toute session authentifiée écrit
//    librement sa propre ligne `profiles`. Ils passent par `escapeHtml`.
// ③ Le rendu est BORNÉ (3 passions + « +N ») et tient sur une ligne tronquée :
//    une identité qui déborde pousse l'action à côté d'elle hors de l'écran.
var IDENT_PASSIONS_MAX = 3;

// Les passions d'un compte, telles qu'un VISITEUR a le droit de les voir.
// Trois sources, dans l'ordre de fiabilité : la liste publiée (jsonb), la
// passion principale, et — pour moi seulement — mes passions vivantes locales.
function passionsAffichables(u) {
  if (!u) return [];
  var brut = null;
  try {
    var estMoi = (u.id === "me")
      || (typeof MY_UID !== "undefined" && MY_UID && u.id === MY_UID);
    if (estMoi && typeof passionsVivantes === "function") {
      brut = passionsVivantes().map(function (p) {
        var meta = {};
        try { meta = passionById(p.passion) || {}; } catch (e) {}
        return { id: p.passion, emoji: p.emoji || meta.emoji, label: meta.label || p.passion };
      });
    }
  } catch (e) {}
  if (!brut) {
    var liste = Array.isArray(u.passions) ? u.passions : null;
    if (liste) brut = passionsPubliques(liste);
    else if (u.passion) brut = [{ id: u.passion }];
    else brut = [];
  }
  return brut.map(function (p) {
    var meta = {};
    try { meta = passionById(p.id) || {}; } catch (e) {}
    // ⚠️ L'ORDRE compte : `passionById` ne rend jamais null et retombe sur
    // `{ label: "Passion" }`. Un libellé publié par l'auteur (passion hors
    // catalogue) serait sinon définitivement inatteignable.
    var duCatalogue = (meta.label && meta.label !== "Passion") ? meta.label : "";
    return {
      id: p.id,
      emoji: p.emoji || meta.emoji || "✨",
      label: duCatalogue || p.label || "Passion",
    };
  }).filter(function (p) { return !!p.id; });
}

// « Moto · Podcast · Voyage », borné. Rend "" quand il n'y a rien à dire —
// et l'appelant ne doit alors rien peindre du tout (une ligne vide sous un
// pseudo se lit comme un chargement qui n'arrive jamais).
function identitePassionsTexte(u, max) {
  var liste = passionsAffichables(u);
  if (!liste.length) return "";
  var n = max || IDENT_PASSIONS_MAX;
  var noms = liste.slice(0, n).map(function (p) { return _passionCourteIdent(p.label); });
  if (liste.length > n) noms.push("+" + (liste.length - n));
  return noms.join(" · ");
}

// « Yoga / Bien-être » → « Yoga ». Affichage seul ; la clé métier ne bouge pas.
// (Jumelle de `_passionCourte`, app-06, qui n'est pas encore chargée ici.)
function _passionCourteIdent(label) {
  var s = String(label || "");
  var i = s.search(/\s*[\/&·]\s*/);
  return (i > 0 ? s.slice(0, i) : s).trim() || s;
}

// La ligne à poser SOUS le pseudo, ou "" s'il n'y a rien à montrer.
// `cls` permet à une surface d'ajuster sa taille sans dupliquer le rendu.
function identitePassionsHTML(u, cls) {
  var t = identitePassionsTexte(u);
  if (!t) return "";
  return '<div class="ident-passions' + (cls ? " " + escapeHtml(cls) : "") + '" title="'
    + escapeHtml(t) + '">' + escapeHtml(t) + '</div>';
}

// ══════════════════════════════════════════════════════════════════════════
// L'IDENTITÉ CLIQUABLE A ÉTÉ RETIRÉE DES DEUX EN-TÊTES DE PROFIL (2026-09-02)
// ──────────────────────────────────────────────────────────────────────────
// `identitePassionsChipsHTML`, `identitePassionsLiensHTML`, `_identPassionOnclick`
// et `IDENT_PASSIONS_MAX_PROFIL` vivaient ici. Elles rendaient, sous le pseudo,
// une rangée de pastilles ouvrant chacune `openPassionExplorer` — demande de
// Benjamin du 2026-09-01.
//
// Le 2026-09-02, le rail de passions du profil est devenu lui aussi une rangée
// de pastilles de texte (« les onglets ronds violets, c'est trop gros trop
// visible ») : le profil nommait alors les mêmes passions DEUX fois, à 5 px
// d'écart. Arbitrage de Benjamin, même jour : « on va supprimer les titres de
// passion dans le profil sous le pseudo et garder seulement les bulles
// dessous. » Les quatre fonctions n'avaient plus d'appelant : elles sont
// parties avec leurs règles CSS (`.ident-passions-links`, `.ident-passion-*`),
// plutôt que de survivre à leur cible — le piège le plus fréquent de ce dépôt.
//
// ⚠️ CE QUI RESTE, ET QU'IL NE FAUT PAS CONFONDRE : `identitePassionsHTML` /
// `identitePassionsTexte` (ci-dessus) rendent la ligne de TEXTE INERTE des
// surfaces denses — cartes de commentaire, listes de personnes, recherche,
// inbox, notifications. Elles sont toujours vivantes, et ADR-011 §3 avec elles.
//
// ⚠️ `openPassionExplorer(pid, retourUserId)` (app-07) garde son second argument
// et son lien « ← Retour au profil ». Ce jour est venu le 2026-11-30 : la
// passion d'un post est cliquable, et dans le profil visité elle passe l'auteur
// en retour (`_ouvrirPassionDepuisPost`) — sans lui, la personne devenait
// introuvable (`openModal` n'empile pas).
// ══════════════════════════════════════════════════════════════════════════

function userById(id) {
  if (id === "me" || (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID)) {
    const p = currentProfile ? currentProfile() : null;
    const g = state.user.general || {};
    return { id, name: (g.username || p?.name || state.user.name || "Moi"), avatar: (p?.color || "#8b5cf6"), profileEmoji: (p?.emoji || "✨"), photoUrl: g.avatarPhoto || null };
  }
  return state.seed.users.find(u => u.id === id);
}

// ===== AVATARS (photo de profil partagée) =====
// Un profil peut désormais avoir une vraie photo (URL Storage, colonne
// profiles.avatar_url) en plus de l'emoji+couleur. Ces helpers centralisent le
// rendu pour que la photo se propage PARTOUT (fil, commentaires, messages,
// profils) dès qu'elle est connue. `u` = objet user/profil.
function _userPhoto(u) {
  if (!u) return null;
  return u.photoUrl || u.avatarPhoto || u.avatar_url || null;
}
// Style `background:` d'un avatar : la photo si dispo, sinon la couleur.
// URL destinée à `url('…')` DANS un attribut style. Le contenu vient de `profiles`
// d'un AUTRE utilisateur : une apostrophe suffisait à refermer l'url(), puis
// l'attribut style, puis à ouvrir un gestionnaire d'événement. Politique de schéma
// (comme safeUrlAttr) + neutralisation de tout ce qui peut refermer quoi que ce soit.
function _cssUrl(u) {
  const s = String(u || "").trim();
  if(passioMediaProteges.parser(s)||passioMediaProteges.local(s)||/media\.passio\.invalid/i.test(s))return null;
  // data:image en base64 : l'alphabet est clos, rien à neutraliser — mais on exige
  // la forme exacte, sinon on refuse (un « data:image/x;… » libre serait un vecteur).
  if (/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  if (!/^(https?:\/\/|blob:)/i.test(s)) return null;
  // ⚠️ `&#` aussi (audit 2026-11-06) : dans un attribut, le parseur HTML décode une
  // référence numérique SANS point-virgule (`&#39` donne `'`, `&#59` donne `;`) AVANT le
  // CSS, et la valeur ressortait de son `url(` pour poser d'autres déclarations.
  // L'esperluette d'une requête (`?width=…&quality=…`) n'est jamais suivie de `#`.
  return s.replace(/[()'"\\<>;\s]/g, function (c) {
    return "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
  }).replace(/&#/g, "%26%23");
}
// Couleur/dégradé posé dans un attribut style. Même origine, même exigence : on
// refuse tout ce qui permettrait de sortir de la déclaration ou d'aller chercher
// une ressource externe.
function _cssColor(c) {
  const s = String(c || "").trim();
  // `&` et `\\` (audit 2026-11-06) : une référence `&#59` redevient `;` au décodage de
  // l'attribut, un échappement CSS `\\3b` au parsage du style. Aucune couleur n'en a besoin.
  if (!s || /["'<>;{}&\\]|url\s*\(|expression\s*\(|@import/i.test(s)) return "#8b5cf6";
  return s;
}
// Style `background:` d'un avatar : la photo si dispo, sinon la couleur.
//
// ⚠️ LES AVATARS ÉTAIENT SERVIS EN PLEINE RÉSOLUTION (2026-09-12). `passioThumb`
// existe depuis le lot CDN et n'avait que TROIS appelants, tous sur des images de
// PUBLICATION : aucun avatar n'y passait.
// ⚠️ ET L'ORDRE DE GRANDEUR SE DIT JUSTE, SOUS PEINE DE NE PLUS ÊTRE CRU :
// `changeAvatarPhoto` recadre à 480×480 en JPEG 0,9, donc un avatar PRODUIT PAR
// L'APPLICATION pèse quelques dizaines de Ko. Le fichier de 2,59 Mo mesuré dans
// le seau est un RÉSIDU (import direct d'avant le recadrage), pas la norme. Le
// gain réel est 480 → 192 px, soit environ quatre fois moins de pixels à chaque
// rendu — vrai, utile, et beaucoup plus modeste que « 2,59 Mo pour 40 px ».
//
// ⚠️ CE POINT D'ENTRÉE COUVRE SES TRENTE-NEUF APPELANTS, ET RIEN DE PLUS.
// Il ne faut PAS lire « le correctif vit ici et nulle part ailleurs » : la
// première version de ce commentaire l'écrivait, et c'était faux. NEUF autres
// surfaces peignent une image d'utilisateur sans passer par ici — photos de
// groupe (liste Messages, en-tête de conversation, configurateur), photos et
// couvertures de passion, tuile de profil, et mon propre avatar/couverture.
// Elles ont été rattrapées une par une le même jour, et le verrou ④ les nomme.
// **Un point d'entrée unique pour SES appelants n'est pas un point d'entrée
// unique pour la fonctionnalité** — le vérifier au `grep`, pas au raisonnement.
//
// ⚠️ LA LARGEUR EST UN ARGUMENT, PAS UNE CONSTANTE. Les avatars vont de 22 px
// (`.avatar.xs`) à 116 px (`.main-profile-avatar`) : un nombre unique servirait
// soit du flou sur le grand, soit du gaspillage sur les petits. Le défaut de
// 192 px couvre tout jusqu'à `.avatar.xl` (92 px) sur un écran à 2×, et le seul
// consommateur plus grand demande sa propre taille.
//
// ⚠️ LA COULEUR RESTE SOUS LA PHOTO, et c'est une garde, pas une décoration.
// Un avatar est un `background`, donc il n'a AUCUN `onerror` : si l'image échoue,
// l'ancienne version ne laissait rien — ni couleur (elle n'était pas posée), ni
// emoji (`avatarInner` rend "" dès qu'une photo existe). Un rond vide, sans une
// erreur. La couleur est désormais la couche du dessous : elle ne se voit que si
// la photo manque, ce qui est exactement son rôle.
function avatarBg(u, largeur) {
  const ph = _userPhoto(u);
  // Vignette AVANT l'échappement CSS (`_cssUrl` ne neutralise que de quoi refermer
  // l'url()). Depuis le 2026-11-09, `passioThumb` ne demande plus de transformation :
  // un avatar envoyé a sa version légère de 352 px, un ancien est servi tel quel.
  const vignette = ph ? passioThumb(ph, largeur || 192) : null;
  const safe = vignette ? _cssUrl(vignette) : null;
  const couleur = _cssColor((u && (u.avatar || u.color)) || "#8b5cf6");
  if (safe) return "url('" + safe + "') center/cover, " + couleur;
  return couleur;
}
// Contenu interne d'un avatar : rien si photo (elle remplit le fond), sinon emoji.
// ⚠️ La valeur est insérée telle quelle en HTML par ses 38 appelants : c'est ICI
// qu'il faut échapper. `profiles.emoji` est un champ libre — un utilisateur pouvait
// y placer `<img src=x onerror=…>` et le faire exécuter chez quiconque le croisait.
function avatarInner(u) {
  if (_userPhoto(u)) return "";
  const raw = (u && (u.profileEmoji || u.emoji)) || ((u && u.name && u.name[0]) || "?");
  return escapeHtml(raw);
}

// Met en cache / rafraîchit un profil DISTANT dans state.seed.users à partir
// d'une ligne `profiles` Supabase (id, username, emoji, color, avatar_url…).
// → userById() renvoie alors les infos fraîches (photo comprise) et toute modif
// d'un autre utilisateur se propage à l'écran au prochain rendu.
function cacheRemoteProfile(p) {
  if (!p || !p.id) return;
  // La résolution groupée et la messagerie partagent la MÊME autorité mémoire.
  // Une ligne partielle (embed de post) actualise l'identité, mais ne rajeunit
  // pas les passions/bio qu'elle n'a pas relues. Le temps réel fournit une
  // ligne complète et renouvelle ainsi le cache sans requête supplémentaire.
  try {
    if (typeof _profileCache !== "undefined") {
      const precedent = _profileCache.get(p.id) || {};
      const copie = { ...precedent };
      ["username", "emoji", "color", "passion_id", "passions", "bio"].forEach(function (champ) {
        if (Object.prototype.hasOwnProperty.call(p, champ)) copie[champ] = p[champ];
      });
      if (Object.prototype.hasOwnProperty.call(p, "avatar_url")) copie.photoUrl = p.avatar_url;
      if (["username", "emoji", "color", "avatar_url", "passion_id", "passions", "bio"].every(function (champ) {
        return Object.prototype.hasOwnProperty.call(p, champ);
      })) {
        copie.resolvedAt = Date.now();
        copie.resolvedOwner = typeof MY_UID !== "undefined" ? MY_UID : null;
      }
      _profileCache.set(p.id, copie);
    }
  } catch (e) { try { diagLog("profil_cache: " + (e && e.message)); } catch (_) {} }
  if (typeof MY_UID !== "undefined" && p.id === MY_UID) return; // « moi » = currentProfile
  state.seed.users = state.seed.users || [];
  const entry = {
    id: p.id,
    name: p.username || "Passionné",
    handle: p.handle,
    avatar: p.color || "#8b5cf6",
    profileEmoji: p.emoji || "✨",
    photoUrl: p.avatar_url || null,
    passion: p.passion_id || undefined,
    // ⚠️ Sans cette ligne, l'identité partagée (§2) n'aurait de passions à
    // montrer que sur le profil visité — la seule surface qui les chargeait.
    // Elles sont filtrées ici, à l'entrée : `passionsPubliques` retire les
    // passions archivées, qui vivent dans ce jsonb comme sauvegarde.
    passions: Array.isArray(p.passions) ? passionsPubliques(p.passions) : undefined,
    bio: p.bio || "",
    // ⚠️ UN PROFIL RÉEL N'EST PAS UN PERSONNAGE DE DÉMONSTRATION (2026-09-15).
    // Ce cache vit dans `state.seed.users`, le MÊME tableau que les 29 comptes
    // fabriqués par `buildSeed`. `_estConvDemo` (app-04) y cherchait « un
    // interlocuteur du socle » : dès qu'un vrai membre y était mis en cache —
    // profil visité, fil chargé, story lue — écrire dans SA conversation rendait
    // « Conversation de démonstration » et n'envoyait rien. Mesuré sur le
    // staging (TCI-01, scénario « texte + vocal ») : le message n'existait ni en
    // local ni en base. `distant: true` est le discriminant ; il survit à la
    // fusion `{ ...ancien, ...entry }` ci-dessous, et une entrée de `buildSeed`
    // ne le porte jamais.
    distant: true,
  };
  const i = state.seed.users.findIndex(u => u.id === p.id);
  if (i >= 0) {
    const champs = { username: "name", handle: "handle", color: "avatar", emoji: "profileEmoji", avatar_url: "photoUrl", passion_id: "passion", passions: "passions", bio: "bio" };
    Object.keys(champs).forEach(function (champ) {
      if (!Object.prototype.hasOwnProperty.call(p, champ)) entry[champs[champ]] = state.seed.users[i][champs[champ]];
    });
  }
  if (i >= 0) state.seed.users[i] = { ...state.seed.users[i], ...entry };
  else state.seed.users.push(entry);
}

// ⚠️ LE PROFIL DE REMPLISSAGE N'EST PAS UNE PASSION D'ÉCRITURE (2026-09-22).
// `boot()` rebase déjà `currentProfileId` hors du remplissage, mais il ne le
// fait que sur SA branche (serveur sans profil) : un état relu depuis
// `localStorage` — le cas ordinaire — garde l'identifiant tel quel, et il
// désignait `profiles[0]`, c'est-à-dire le remplissage lui-même. Or
// `passionsVivantes()` (app-06) ne le peint plus : `#postPassion` n'en porte
// donc plus l'option, et publier se serait fait sous une passion absente du
// sélecteur, que le compte ne possède pas. La garde vit ici, à l'autorité que
// TOUS les appelants consultent, plutôt qu'à chaque point de lecture.
//
// ⚠️ Elle ne PERSISTE rien : c'est une lecture, et un point d'écriture
// (`switchToProfile`, `ajouterPassionAuCompte`, `archiverPassion`) reste le
// seul endroit qui déplace `currentProfileId`. Le repli est intact pour un
// compte qui n'a QUE son remplissage : sans vraie passion, on le rend.
function currentProfile() {
  const liste = (state.user && state.user.profiles) || [];
  const p = liste.find(x => x && x.id === state.user.currentProfileId);
  if (p && p._parDefaut) {
    const vraie = liste.find(x => x && !x.archived && !x._parDefaut);
    if (vraie) return vraie;
  }
  return p || liste[0];
}

// ===== IDENTITÉ D'EXPÉDITEUR PAR MESSAGE =====
// La table `profiles` n'a qu'UNE ligne par compte (id = MY_UID) : le destinataire
// dérive le nom de l'expéditeur de cette ligne. Or l'utilisateur peut écrire
// depuis plusieurs profils/personas locaux (ex. « ben123 » alors que le compte
// s'appelle « benjamin »). On attache donc l'identité du PROFIL ACTIF à chaque
// message sortant pour que le destinataire voie le bon profil, sans dépendre de
// la ligne `profiles` partagée. Champs courts pour limiter la taille en DB.
function _msgSenderMeta() {
  try {
    var prof = currentProfile() || {};
    var g = (state.user && state.user.general) || {};
    // Identité d'expéditeur CENTRALISÉE : on envoie le pseudo général (un seul
    // nom public pour toutes les passions), pas le nom du profil-passion actif.
    var _isDefaultName = function(n) { return !n || n === "Passionné" || n === "Profil"; };
    var _n = [g.username, (state.user && state.user.name), prof.name].find(function(x){ return !_isDefaultName(x); }) || "Profil";
    return {
      n: _n,
      e: prof.emoji || "✨",
      c: prof.color || "#8b5cf6",
      pid: (state.user && state.user.currentProfileId) || null,
      ph: (typeof g.avatarPhoto === "string" && /^https?:\/\//.test(g.avatarPhoto)) ? g.avatarPhoto : null,
    };
  } catch (e) { return null; }
}

// Injecte l'identité de l'expéditeur dans le `content` d'un message sortant.
// - content déjà JSON (média/gif/doc/location) → ajoute le champ `sp`
// - texte brut → enveloppe en {type:"text", text, sp}
// Décodé côté réception par applyMsgContentData() (champ `sp`).
function _withSenderMeta(content) {
  var sp = _msgSenderMeta();
  if (!sp) return content;
  if (typeof content === "string" && content.trim().charAt(0) === "{") {
    try { var d = JSON.parse(content); if (d && d.type) { d.sp = sp; return JSON.stringify(d); } } catch (e) {}
  }
  return JSON.stringify({ type: "text", text: (content == null ? "" : String(content)), sp: sp });
}

// Prix d'une activité, en euros. Seule fonction autorisée à écrire un prix à
// l'écran : elle tient le cas « gratuit » (0, vide, absent, non numérique) et
// évite les décimales inutiles — « 12 € », mais « 12,50 € » quand il y en a.
// ⚠️ ADR-009 : les prix étaient libellés en Passia (💎) tant que l'économie
// interne existait. Un prix est désormais une somme RÉELLE en euros ; ne jamais
// y remettre de jeton interne, et ne jamais concaténer « + " €" » à la main —
// c'est ce qui laissait passer « 12.5 € » et « NaN € ».
function fmtEventPrice(price) {
  const n = Number(price);
  if (price === null || price === undefined || price === "" || !isFinite(n) || n <= 0) return "Gratuit";
  const txt = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
  return txt + "\u00a0€";
}

// ======== TOAST ========
// LOT-17 (audit UX/UI du 2026-11-10, TRA-C02) : un ÉCHEC ne se peint plus du
// violet de la réussite — 74 des 85 libellés d'échec partaient sans type. Le
// composant reconnaît désormais un échec à ses mots et le passe en « warning »
// (couleur AA déjà vérifiée) ; un type explicite reste toujours souverain.
const TOAST_ECHEC_RE = /(impossible|non enregistr|r[ée]essaie|[ée]chou|refus|erreur|introuvable|indisponible|pas pu|n'a pas|⚠️|❌)/i;
function typeToast(msg, type) {
  if ((!type || type === "info") && TOAST_ECHEC_RE.test(String(msg || ""))) return "warning";
  return type || "info";
}
// TRA-C02 : la durée suit la longueur — 60 ms par caractère, entre 3 et 8 s.
function dureeToast(msg, cliquable) {
  const n = String(msg || "").length;
  return Math.min(8000, Math.max(cliquable ? 6000 : 3000, n * 60));
}
// LOT-44 (audit UX/UI du 2026-11-10, TRA-C24) : cinquante libellés de toast
// commençaient par un emoji de FONCTION (⚠️ ✅ ❌ 🔕 📌…), souvent seul porteur de
// leur nature. La nature passe par le TYPE (couleur, role=alert), l'emoji de
// tête est retiré à l'affichage ; ✅ / ⚠️ / ❌ donnent le type quand l'appelant
// n'en a pas donné. Les emojis de CONTENU (🎉, une passion) restent.
const TOAST_EMOJI_TETE = /^(?:⚠️|⚠|❌|✅|✔️|✔|✓|🔕|🔔|📩|📌|🎨|👁️|👁|🚫|💾|📦|🔗|📋|🗑️|🗑|🔍|🔄|⏳|🕓|ℹ️|📤|📥|✏️|🖼️)\s*/u;
function texteToast(msg) {
  const s = String(msg == null ? "" : msg);
  const sans = s.replace(TOAST_EMOJI_TETE, "");
  return sans.trim() ? sans : s;
}
function toast(msg, type = "info", onClick = null) {
  const stack = $("#toastStack");
  const t = document.createElement("div");
  type = typeToast(msg, type);
  if (type === "info") {
    const tete = String(msg || "");
    if (/^(?:✅|✔️|✔|✓)/u.test(tete)) type = "success";
    else if (/^(?:⚠️|⚠)/u.test(tete)) type = "warning";
    else if (/^❌/u.test(tete)) type = "error";
  }
  t.className = "toast " + (type || "");
  if (type === "warning" || type === "error") t.setAttribute("role", "alert");
  t.textContent = texteToast(msg);
  if (typeof onClick === "function") {
    t.classList.add("clickable");
    t.setAttribute("role", "button");
    t.addEventListener("click", () => { t.remove(); try { onClick(); } catch (e) {} });
  }
  stack.appendChild(t);
  // Les toasts cliquables restent un peu plus longtemps pour laisser le temps de cliquer.
  setTimeout(() => t.remove(), dureeToast(msg, !!onClick));
  // Rendu : l'appelant d'un toast « en cours » peut le retirer dès le verdict
  // (LOT-1, CRE-C04 : « Publication en cours… » restait affiché à côté du refus).
  return t;
}

// ======== RÉCOMPENSES — RETIRÉES (ADR-009) ========
// Le Wallet, les points, les rangs et les Passia sont sortis du cœur produit.
// `grantReward`, `awardLikeReceived`, `rewardToast`, `rankOf` et `checkRankUp`
// ont été supprimés avec l'intégralité de leurs sites d'appel : publier,
// commenter, aimer, rejoindre un événement ou créer un profil ne rapporte plus
// rien. Ne PAS réintroduire d'économie interne sans rouvrir l'ADR-009.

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
    +   (vignette ? '<img class="partage-apercu-media" ' + passioMediaProteges.attributImage(vignette) + '="' + safeUrlAttr(vignette) + '" alt="" onerror="this.remove()">' : "")
    +   '<div class="partage-apercu-texte">'
    +     (o.titre ? '<div class="partage-apercu-titre">' + escapeHtml(o.titre) + '</div>' : "")
    +     (o.auteur ? '<div class="partage-apercu-auteur">' + escapeHtml(o.auteur) + '</div>' : "")
    +     (o.extrait ? '<div class="partage-apercu-extrait">' + escapeHtml(o.extrait) + '</div>' : "")
    +   '</div>'
    + '</div>'
    + '<p class="partage-qui-voit">' + escapeHtml(o.voit || "La personne qui reçoit le lien l'ouvre dans PASSIO, même sans compte.") + '</p>'
    + (signe ? '<p class="partage-signe">Le lien porte ton nom : si la personne s\'inscrit, elle te suivra.</p>' : "")
    + '<button type="button" class="btn primary block partage-btn" id="' + escapeHtml(o.idEnvoyer || "_partageEnvoyer") + '">' + shareIconSvg(16) + " Envoyer à quelqu'un</button>"
    + (typeof o.story === "function" ? '<button type="button" class="btn secondary block partage-btn partage-btn-story" id="_partageStory" data-tel="partage_story">📸 Partager en story (image)</button>' : "")
    + '<button type="button" class="btn secondary block partage-btn" id="_partageCopier">Copier le lien</button>'
    + (typeof o.republier === "function" ? '<button type="button" class="btn secondary block partage-btn" id="' + escapeHtml(o.idRepublier || "_partageRepublier") + '">Republier dans mon fil</button>' : "")
    + (typeof o.inviter === "function" ? '<button type="button" class="btn secondary block partage-btn" id="_partageInviter">Inviter mes abonnements</button>' : "");
  openModal(html);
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
  // ⚠️ ET LA CONVERSATION, SUR ORDINATEUR (2026-11-14, disposition pleine page).
  // À partir de 1024 px la conversation n'occupe plus que la zone de contenu :
  // le menu latéral reste visible et cliquable à côté d'elle. Sans ceci, un clic
  // sur « Découvrir » changeait l'écran DESSOUS et la conversation restait
  // affichée — le défaut des deux pages de détail ci-dessus, sur une troisième
  // surface. Sur téléphone la conversation recouvre la barre d'onglets : rien ne
  // change. `_convOrigine` est vidé AVANT : on va où le clic le demande, pas d'où
  // la conversation venait (sinon `closeConversation` relancerait un `goTo`).
  try {
    var _convOuverte = document.getElementById("conv-fullpage");
    if (_convOuverte && _convOuverte.classList.contains("active")
        && typeof closeConversation === "function"
        && window.matchMedia && window.matchMedia("(min-width: 1024px)").matches) {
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

// ===== PARAMÈTRES COMPLETS =====
// ⚠️ CINQ INTERRUPTEURS RETIRÉS (LOT-7, audit UX/UI du 2026-11-10, TRA-C04).
// « Nouveaux posts », « Messages », « Likes & commentaires », « Événements IRL » et
// « Système » s'enregistraient dans `passio_config` et rien ne les lisait : ni
// l'émetteur (`supaInsertNotif`), ni `notify-call`. Décocher « Messages » ne
// changeait rien. Même règle que la confidentialité le 2026-11-06 : un réglage ne
// revient qu'avec son effet, branché côté émetteur ET côté `notify-call`.
// Restent : ce qui notifie, dit en une phrase ; l'état de la permission du
// téléphone. Le récap de la semaine et sa case ont été RETIRÉS le 2026-11-14
// (demande de Benjamin) : plus rien à enregistrer ici, donc plus de « Sauvegarder ».
function _etatPermissionNotif() {
  try {
    if (typeof Notification === "undefined") return "absent";
    return Notification.permission; // "granted" | "denied" | "default"
  } catch (e) { return "absent"; }
}
function _notifPermissionHTML() {
  var e = _etatPermissionNotif();
  // Le ton vient d'une classe (styles.css), jamais d'une valeur dans `style`.
  var ligne = function (txt) {
    return '<div class="notif-perm notif-perm-' + e + '" data-notif-perm="' + e + '">' + txt + '</div>';
  };
  if (e === "granted") return ligne("✓ Ce téléphone t'affiche les notifications de PASSIO, même application fermée.");
  if (e === "denied") return ligne("Ce téléphone bloque les notifications de PASSIO. Pour les recevoir, autorise-les dans les réglages du navigateur ou de l'application.");
  if (e === "absent") return ligne("Ce navigateur ne sait pas afficher de notifications : tu les retrouves dans la cloche 🔔.");
  return ligne("Ce téléphone ne t'affiche pas encore les notifications de PASSIO.")
    + '<button type="button" class="btn primary block" id="notifAutoriser" onclick="_notifAutoriser()" style="margin:-4px 0 12px;">Autoriser les notifications</button>';
}
async function _notifAutoriser() {
  try {
    window._callNotifAsked = false;   // geste explicite : on redemande
    if (typeof requestCallNotifications === "function") await requestCallNotifications();
  } catch (e) {}
  try { openNotifSettings(); } catch (e) {}
}
function openNotifSettings() {
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Notifications</div>\
    <p class="notif-ce-qui-notifie" style="font-size:13px;line-height:1.5;margin:4px 0 12px;">Tu es prévenu·e des messages qu\'on t\'envoie, des j\'aime et des commentaires sur ce que tu publies, des abonnements, et de ce qui se passe autour des activités que tu organises ou que tu as rejointes (dont un rappel la veille et deux heures avant).</p>\
    ' + _notifPermissionHTML() + '\
    <p style="font-size:12px;color:var(--muted);margin:6px 0 0;">Pour couper une conversation précise : ouvre-la, puis « Paramètres » › « Couper les notifications ».</p>\
    <button class="btn primary block" onclick="closeModal()" style="margin-top:14px;">Fermer</button>\
  ');
}

function openPrivacySettings() {
  var cfg = getCurrentConfig();
  // ⚠️ Quatre réglages retirés (audit 2026-11-06) : « Profil public », « Afficher en ligne »,
  // « Afficher mon activité », « Qui peut m'écrire ? » s'enregistraient et rien ne les lisait.
  // Une personne inquiète après une rencontre croyait avoir fermé sa messagerie.
  // Un réglage de confidentialité ne revient qu'avec sa garde serveur.
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Confidentialité</div>\
    <p style="font-size:13px;line-height:1.5;margin:4px 0 12px;">Pour limiter qui te voit et qui te contacte : passe en compte privé depuis ton profil, ou bloque un compte depuis son profil.</p>\
    <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--border);"><span style="font-size:13px;">Mesure d\'usage<br><span style="font-size:11.5px;color:var(--muted);">Écrans ouverts, erreurs, identifiant d\'appareil. Jamais le contenu de ce que tu écris.</span></span><input type="checkbox" id="privTelemetry" ' + (_mesureUsageActive() ? 'checked' : '') + ' style="width:20px;height:20px;flex:0 0 auto;accent-color:var(--accent);"></label>\
    <button class="btn primary block" onclick="savePrivacySettings()" style="margin-top:14px;">Sauvegarder</button>\
    <button type="button" class="btn ghost block" id="privExporter" onclick="exporterMesDonnees()" style="margin-top:8px;">Exporter mes données (JSON)</button>\
  ');
}

// ⚠️ PORTABILITÉ EN LIBRE-SERVICE (EXP-08, RGPD art. 20, 2026-09-14). La
// politique promettait « accès, portabilité » par e-mail et rien n'existait.
// L'Edge Function `export-account` (JWT de la personne, service_role côté
// serveur) rend un JSON de tout ce qui lui appartient — `_shared/export-compte.js`
// dit ce qui entre et ce qui reste dehors (les données d'autrui). Le fichier
// est proposé au téléchargement ; rien n'est écrit. Sans compte réel, rien à
// exporter que l'état local — on le dit.
async function exporterMesDonnees() {
  var btn = document.getElementById("privExporter");
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) || !window._supaReal || typeof supa === "undefined" || !supa) {
    toast("Sans compte, tes données ne vivent que sur cet appareil : rien à exporter du serveur.");
    return false;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Préparation de l'export…"; }
  var verdict = null;
  try { verdict = await supa.functions.invoke("export-account"); } catch (e) { verdict = { error: e }; }
  if (btn) { btn.disabled = false; btn.textContent = "Exporter mes données (JSON)"; }
  if (await _demandeReconnexion(verdict)) return false;
  if (!verdict || verdict.error || !verdict.data || verdict.data.format !== "passio-export/1") {
    var msg = (verdict && verdict.error && verdict.error.message) || "";
    toast(/429|Trop/.test(msg) ? "Export déjà demandé : réessaie dans une minute." : "⚠️ Export impossible pour le moment — réessaie, ou écris à " + PASSIO_EDITEUR.email, "warning");
    try { if (typeof diagLog === "function") diagLog("export_compte KO " + msg); } catch (e) {}
    return false;
  }
  _telechargerJson(verdict.data, "passio-export-" + String(MY_UID).slice(0, 8) + ".json");
  // ⚠️ ASTRA-14 (2026-09-15) : le BILAN de l'export est affiché — complet, ou
  // incomplet et pourquoi (tables tronquées au plafond, tables ou médias
  // illisibles). Un export incomplet présenté comme un succès est un faux
  // succès de plus ; le fichier porte le même bilan en tête (`bilan`).
  var b = verdict.data.bilan || {};
  var n = typeof b.tables_exportees === "number" ? b.tables_exportees : Object.keys(verdict.data.tables || {}).length;
  var nMedias = typeof b.medias === "number" ? b.medias : (verdict.data.medias || []).length;
  var manques = [];
  if ((b.tables_tronquees || verdict.data.tronquees || []).length) manques.push((b.tables_tronquees || verdict.data.tronquees).length + " table(s) tronquée(s) au plafond de " + (b.plafond_par_table || 5000) + " lignes");
  if ((b.erreurs || verdict.data.erreurs || []).length) manques.push((b.erreurs || verdict.data.erreurs).length + " table(s) ou dossier(s) illisible(s)");
  // ⚠️ ASTRA-44 (2026-09-15) : sans INSTANTANÉ serveur (`bilan.instantane`), les
  // tables ont été lues page par page à des instants différents — l'export
  // n'est pas cohérent et ne peut pas être dit complet. Le serveur le sait
  // (`complet:false`) ; ici on le nomme pour la personne.
  if (b.complet === false && !b.instantane) manques.push("lecture sans instantané cohérent (fonction serveur absente)");
  var complet = b.complet === true && !!b.instantane;
  toast((complet ? "Export complet : " : "⚠️ Export INCOMPLET : ") + n + " table" + (n > 1 ? "s" : "") + ", " + nMedias + " média(s) listé(s)" + (manques.length ? " — " + manques.join(", ") + " (détail dans le fichier, écris-nous)" : ""), complet ? "success" : "warning");
  try { if (!complet && typeof diagLog === "function") diagLog("export_compte incomplet " + manques.join(" | ")); } catch (e) {}
  return true;
}
// Le serveur exige une connexion récente pour les gestes sans retour (audit 2026-11-06). Sur une
// réponse non-2xx le SDK rend `error.context`, une Response dont on ne lit le corps qu'UNE fois :
// d'où un clone. Rien n'a été purgé ni exporté : la personne se reconnecte et recommence.
async function _demandeReconnexion(verdict) {
  var ctx = verdict && verdict.error && verdict.error.context;
  if (!ctx || ctx.status !== 403 || typeof ctx.clone !== "function") return false;
  var corps = null;
  try { corps = await ctx.clone().json(); } catch (e) { return false; }
  if (!corps || corps.code !== "reauth_requise") return false;
  toast("🔒 " + (corps.message || "Par sécurité, reconnecte-toi, puis recommence."), "warning");
  setTimeout(function () { try { doLogout("signin"); } catch (e) {} }, 1800);
  return true;
}
function _telechargerJson(objet, nom) {
  try {
    var blob = new Blob([JSON.stringify(objet, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = nom; document.body.appendChild(a); a.click();
    setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 2000);
  } catch (e) { toast("Téléchargement impossible sur ce navigateur"); }
}

// La mesure d'usage est-elle active ? Elle l'est PAR DÉFAUT ; seule la valeur
// "0" la coupe (même convention que tous les drapeaux du dépôt : un drapeau ne
// sait qu'enlever).
//
// ⚠️ SA COUPURE N'ÉTAIT ATTEIGNABLE QUE PAR `?telemetry=0` DANS L'URL — donc par
// personne. Une opposition qu'on ne peut pas exercer n'est pas une opposition,
// et la politique de confidentialité s'engage désormais à la rendre possible
// (point 3). Le choix vit dans `localStorage.passio_telemetry`, clé d'APPAREIL
// hors `ACCOUNT_SCOPED_KEYS` : il ne suit pas le compte, il reste sur le
// téléphone où il a été fait, et il survit à une déconnexion.
function _mesureUsageActive() {
  try { return localStorage.getItem("passio_telemetry") !== "0"; } catch (e) { return true; }
}

function savePrivacySettings() {
  var cfg = getCurrentConfig();
  // `cfg.privacy` : plus aucun champ à écrire (voir openPrivacySettings).
  // La mesure d'usage n'entre PAS dans `cfg.privacy` : ce blob part dans
  // `user_state` et suivrait le compte d'un appareil à l'autre, alors que le
  // refus est celui de CET appareil. `setEnabled` écrit la clé et coupe la
  // capture immédiatement — `track()` teste ce drapeau à chaque événement, donc
  // il n'y a rien à recharger.
  //
  // ⚠️ ON N'ÉCRIT QUE CE QUI CHANGE, ET RÉACTIVER EFFACE LA CLÉ AU LIEU D'ÉCRIRE
  // « 1 ». Pour `telemetry.js`, « 1 » ne veut pas dire « activée » mais
  // **capture complète FORCÉE** : elle court-circuite l'échantillonnage de
  // production ET la règle « localhost n'émet jamais par défaut », posée le
  // 2026-08-16 après avoir mesuré 40 625 événements de test dans la table de
  // production. Un simple « Sauvegarder » sans toucher à la case aurait donc
  // abonné tout le monde à la capture intégrale. Effacer la clé rend la main au
  // défaut ; seul le REFUS s'écrit en dur, parce que lui doit être durable.
  var tel = document.getElementById("privTelemetry");
  if (tel && tel.checked !== _mesureUsageActive()) {
    try {
      if (!tel.checked) {
        if (window.PassioTelemetry && typeof PassioTelemetry.setEnabled === "function") PassioTelemetry.setEnabled(false);
        else localStorage.setItem("passio_telemetry", "0");
      } else {
        // ⚠️ L'ORDRE COMPTE : `setEnabled(true)` écrit « 1 » lui aussi. On le
        // laisse rallumer la capture EN MÉMOIRE (sinon rien ne repart avant le
        // prochain chargement), PUIS on efface la clé qu'il vient de poser.
        if (window.PassioTelemetry && typeof PassioTelemetry.setEnabled === "function") PassioTelemetry.setEnabled(true);
        localStorage.removeItem("passio_telemetry");
      }
    } catch (e) {}
  }
  saveConfig(cfg); closeModal(); toast("Confidentialité mise à jour");
}

// Politique commune aux vidéos publiques. Le mode économe interdit toute lecture
// automatique ; un geste explicite reste toujours possible. Les references
// protegees passent d'abord par le Blob authentifie ; appels/live gardent leur transport.
function preferencesVideoPublique() {
  var cfg = (typeof getCurrentConfig === "function" ? getCurrentConfig() : {}) || {};
  var content = cfg.content || {};
  var reseau = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    autoplay: content.autoplay !== false,
    dataEco: typeof content.dataEco === "boolean" ? content.dataEco : !!(reseau && reseau.saveData)
  };
}

function videoPubliqueAutoplay() {
  var prefs = preferencesVideoPublique();
  // LOT-14 (audit UX/UI du 2026-11-10, BOB-C06) : « réduire les animations »
  // est une demande de l'appareil — aucune vidéo ne part seule ; le bouton
  // « ▶ Lire » reste la porte (WCAG 2.2.2).
  var reduit = false;
  try { reduit = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  return prefs.autoplay && !prefs.dataEco && !document.hidden && !reduit;
}

function boutonVideoPubliqueHTML() {
  return '<button type="button" data-video-public-play onclick="lireVideoPubliqueBouton(this,event)" aria-label="Lire la vidéo" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:4;min-width:48px;min-height:48px;border:1px solid #fff8;border-radius:999px;padding:12px 18px;background:#111c;color:#fff;cursor:pointer;">▶ Lire</button>';
}

function videoPubliqueBouton(video, visible) {
  var shell = video && video.closest('[data-video-public-shell],.reel-item,#storyCard');
  var bouton = shell && shell.querySelector('[data-video-public-play]');
  if (bouton) bouton.hidden = !visible;
}

function lancerVideoPublique(video, volontaire) {
  if (!video || (!volontaire && !videoPubliqueAutoplay())) return Promise.resolve(false);
  var brutProtege = video.getAttribute("data-video-public-src") || "";
  var protege = passioMediaProteges.route(brutProtege);
  if (!protege && /media\.passio\.invalid/i.test(brutProtege)) return Promise.resolve(false);
  if (passioMediaProteges.local(protege || "") && !passioMediaProteges.pret(video)) return passioMediaProteges.jouer(video, protege, volontaire);
  if (volontaire) video.dataset.videoPublicVolontaire = "1";
  var src = video.getAttribute("data-video-public-src");
  if (src && !video.getAttribute("src")) video.src = src;
  var lecture = String((Number(video.dataset.videoPublicLecture) || 0) + 1);
  video.dataset.videoPublicLecture = lecture;
  var tentative;
  try { tentative = video.play(); } catch (e) { videoPubliqueBouton(video, true); return Promise.resolve(false); }
  return Promise.resolve(tentative).then(function () {
    // play() peut se résoudre APRÈS changement d'écran/arrière-plan : ne pas
    // masquer la porte de reprise d'une vidéo qui vient d'être arrêtée.
    if (video.dataset.videoPublicLecture !== lecture || !video.hasAttribute("src")) return false;
    videoPubliqueBouton(video, false);
    // LOT-26 (FIL-C21) : les commandes natives n'apparaissent qu'une fois la
    // lecture lancée — avant, « ▶ Lire » et la barre native se superposaient.
    // ⚠️ Pas dans les lecteurs de bobines et de stories (2026-11-27) : ils ont LEURS
    // commandes (toucher = pause, bouton son, zones de la story). La barre native y
    // CAPTAIT les touchers — tracé : sur une bobine en lecture, aucun `click`
    // n'atteignait plus la page, donc ni la pause au toucher (BOB-C06) ni le
    // double toucher « j'aime » ne répondaient au centre de la vidéo.
    try { if (video.hasAttribute("data-video-public-src") && !video.closest(".reel-item, #storyCard")) video.controls = true; } catch (e) {}
    return true;
  }, function () {
    // Un navigateur peut refuser la lecture auto sonore. Garder une vraie porte
    // de lecture plutôt que contourner le choix de l'utilisateur en boucle.
    videoPubliqueBouton(video, true);
    return false;
  });
}

function lireVideoPubliqueBouton(bouton, evenement) {
  if (evenement) evenement.stopPropagation();
  var shell = bouton && bouton.closest('[data-video-public-shell],.reel-item,#storyCard');
  var video = shell && shell.querySelector('video[data-video-public-src]');
  return lancerVideoPublique(video, true);
}

function arreterVideoPublique(video) {
  if (!video) return;
  passioMediaProteges.arreterLecture(video);
  video.dataset.videoPublicLecture = String((Number(video.dataset.videoPublicLecture) || 0) + 1);
  try { video.pause(); } catch (e) {}
  delete video.dataset.videoPublicVolontaire;
  if (video.hasAttribute("src")) {
    video.removeAttribute("src");
    try { video.load(); } catch (e) {}
  }
  videoPubliqueBouton(video, true);
}

function arreterVideosPubliquesHorsEcran() {
  document.querySelectorAll('.screen:not(.active) video[data-video-public-src]').forEach(arreterVideoPublique);
}

function videoPubliqueHTML(src) {
  return '<div class="post-media" data-video-public-shell style="position:relative;min-height:220px;background:#000;">' +
    '<video data-video-public-src="' + safeUrlAttr(src) + '" playsinline preload="none" style="width:100%;min-height:220px;display:block;background:#000;max-height:560px;"></video>' +
    boutonVideoPubliqueHTML() + '</div>';
}

// LOT-14 (audit UX/UI du 2026-11-10, BOB-C05) : une bobine vidéo SANS poster
// montre une image de sa vidéo (`preload=metadata`, `#t=0.5` : la première
// image, jamais une lecture), au lieu d'un aplat violet identique pour toutes.
// En économie de données, on garde l'aplat : pas un octet de vidéo pour un aperçu.
function miniatureVideoPubliqueHTML(poster, video) {
  var eco = false;
  try { eco = preferencesVideoPublique().dataEco; } catch (e) {}
  var brut = (!poster && video && !eco) ? String(video).split("#")[0] : "";
  // Sans poster protege, garder l'aplat : aucun GET natif pour extraire une frame.
  if(passioMediaProteges.parser(brut)||passioMediaProteges.local(brut))brut="";
  if (brut && safeUrlAttr(brut) !== "#") {
    var apercuVideo = brut + "#t=0.5";
    return '<video class="miniature-video" src="' + safeUrlAttr(apercuVideo) + '" preload="metadata" muted playsinline tabindex="-1" aria-label="Aperçu de la bobine" style="width:100%;height:100%;object-fit:cover;pointer-events:none;background:#2e1065;"></video>';
  }
  return poster
    ? '<img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(poster) + '="' + safeUrlAttr(poster) + '" alt="Aperçu de la bobine" style="width:100%;height:100%;object-fit:cover;"/>'
    : '<div aria-label="Bobine vidéo" style="width:100%;height:100%;background:linear-gradient(135deg,#4c1d95,#7c3aed);display:flex;align-items:center;justify-content:center;color:#fff;font-size:28px;">▶</div>';
}

document.addEventListener("visibilitychange", function () {
  if (!document.hidden) return;
  document.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
});

function openContentSettings() {
  var cfg = getCurrentConfig();
  // LOT-17 (audit UX/UI du 2026-11-10, TRA-C07) : « Afficher contenu sensible »
  // et « Langue » étaient écrits et lus NULLE PART (l'interface n'existe qu'en
  // français) — retirés. Restent les deux réglages branchés (lus par
  // `preferencesVideoPublique`), sous un nom qui dit ce qu'ils règlent.
  var content = Object.assign({}, cfg.content || {}, preferencesVideoPublique());
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Vidéos et données</div>\
    <label style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--border);"><span style="font-size:13px;">Lecture auto des vidéos</span><input type="checkbox" id="contentAutoplay" ' + (content.autoplay ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:var(--accent);"></label>\
    <label style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--border);"><span style="font-size:13px;">Mode économie de données</span><input type="checkbox" id="contentDataEco" ' + (content.dataEco ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:var(--accent);"></label>\
    <button class="btn primary block" onclick="saveContentSettings()" style="margin-top:14px;">Sauvegarder</button>\
  ');
}
function saveContentSettings() {
  var cfg = getCurrentConfig();
  cfg.content = { autoplay: document.getElementById("contentAutoplay").checked, dataEco: document.getElementById("contentDataEco").checked };
  saveConfig(cfg);
  if (!videoPubliqueAutoplay()) document.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  closeModal(); toast("Préférences de contenu mises à jour");
}

// ⚠️ « BIEN-ÊTRE DIGITAL » RETIRÉ (LOT-7, audit UX/UI du 2026-11-10, TRA-C05).
// Temps d'écran, limite quotidienne, code parental et mode pause ne faisaient
// rien : `passio_usage_min` n'était écrit nulle part (compteur toujours à 0),
// `passio_limit_sec` n'était lu que par l'écran lui-même (aucune coupure), et
// « Mode pause » n'affichait qu'un toast. Une personne, ou un parent, croyait
// avoir limité l'usage. Ne revient qu'avec un effet RÉEL (ex. une pause qui
// suspend les notifications poussées), visible dans le panneau.

// LOT-17 (audit UX/UI du 2026-11-10, TRA-C25) : la version affichée est celle
// qui TOURNE (identifiant du build et commit, `window.PASSIO_RELEASE` posé par
// le build) — on peut enfin la citer en écrivant au support ; le logo de l'app
// remplace l'emoji.
function versionAffichee() {
  var r = window.PASSIO_RELEASE || null;
  if (!r || (!r.buildId && !r.commit)) return "Version de développement";
  return "Version " + String(r.buildId || "").slice(0, 12) + (r.commit ? " · " + String(r.commit).slice(0, 8) : "");
}
function openAbout() {
  openModal('\
    <div class="modal-handle"></div>\
    <div style="text-align:center;margin-bottom:16px;">\
      <img src="icon-192.png" alt="" width="56" height="56" style="border-radius:14px;margin-bottom:8px;"/>\
      <div class="modal-title" style="font-weight:900;font-size:22px;color:var(--text);">PASSIO</div>\
      <div class="a-propos-version" style="font-size:12px;color:var(--muted);margin-top:4px;">' + escapeHtml(versionAffichee()) + '</div>\
    </div>\
    <div style="font-size:13px;color:var(--text);line-height:1.6;margin-bottom:14px;">Le premier réseau social pensé pour tes passions. Crée, partage, rencontre — autour de ce qui t\'anime vraiment.</div>\
    <div style="font-size:11px;color:var(--muted);line-height:1.5;">\
      ' + (_editeurParticulier() ? '' : _champEditeur("raisonSociale") + '<br>') + '\
      ' + escapeHtml(PASSIO_EDITEUR.email) + '<br>\
      ' + escapeHtml(PASSIO_EDITEUR.site) + '<br><br>\
      Fondé avec ❤️ par des passionnés.\
    </div>\
    <div style="display:flex;gap:8px;margin-top:14px;">\
      <button class="btn block" onclick="openLegalNotice()" style="flex:1;">Mentions légales</button>\
      <button class="btn primary block" onclick="closeModal()" style="flex:1;">Fermer</button>\
    </div>\
  ');
}

function openLogoutConfirm() {
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Se déconnecter ?</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:16px;">Tu garderas ton compte et ton contenu. Tu pourras te reconnecter à tout moment.</p>\
    <div style="display:flex;gap:8px;">\
      <button class="btn ghost" onclick="closeModal()" style="flex:1;">Annuler</button>\
      <button class="btn primary" onclick="closeModal();doLogout(\'signin\');" style="flex:1;background:#ef4444;">Se déconnecter</button>\
    </div>\
  ');
}

/* ═══════════════════════════════════════════════════════════════════════════
   🔑 SE CONNECTER À UN COMPTE EXISTANT / CHANGER DE COMPTE  (2026-09-02)
   ───────────────────────────────────────────────────────────────────────────
   Le parcours de première visite (`js/first-run.js`, actif par défaut) fait
   entrer un appareil SANS compte directement dans le fil : plus de landing,
   donc plus de formulaire de connexion à l'écran. Le seul chemin vers ce
   formulaire était le gate d'action engageante (« J'ai déjà un compte »), qu'il
   faut déclencher par un like ou un commentaire — introuvable pour qui veut
   simplement retrouver SON compte.

   ⚠️ ET LA DÉCONNEXION NE SERT PAS DE SORTIE DE SECOURS, elle aggrave le
   piège : `purgeAccountScopedData` efface `STATE_KEY` et `passio_uid`, donc au
   rechargement `compteExistant()` rend `false` et l'appareil retombe dans le
   parcours invité — sans jamais montrer l'écran de connexion. D'où l'INTENTION
   ci-dessous, posée APRÈS la purge (elle survit donc au nettoyage) sur une clé
   d'APPAREIL délibérément absente d'`ACCOUNT_SCOPED_KEYS`, et consommée une
   seule fois par `boot()`.
   ═══════════════════════════════════════════════════════════════════════════ */
var AUTH_INTENT_KEY = "passio_auth_intent_v1";
// ⚠️ HORODATÉE, ET C'EST INDISPENSABLE. Entre `setItem` et le rechargement il
// s'écoule 1,2 s : une application fermée, un onglet tué ou un plantage dans
// cette fenêtre laisserait la clé sur l'appareil POUR TOUJOURS, et le prochain
// démarrage — le lendemain, ou pour quelqu'un d'autre sur un appareil partagé —
// s'ouvrirait sur un mur de connexion au lieu du fil de découverte. Ce serait
// exactement le contraire de « l'application est elle-même le pitch ».
var AUTH_INTENT_TTL_MS = 10 * 60 * 1000;

function poserIntentionAuth(mode) {
  try { localStorage.setItem(AUTH_INTENT_KEY, JSON.stringify({ mode: mode || "signin", t: Date.now() })); } catch (e) {}
}

// Lit l'intention, l'EFFACE toujours, et ne rend son mode que si elle est
// encore fraîche : une clé périmée doit disparaître, pas s'appliquer.
function consommerIntentionAuth() {
  var brut = null;
  try { brut = localStorage.getItem(AUTH_INTENT_KEY); } catch (e) {}
  if (!brut) return null;
  try { localStorage.removeItem(AUTH_INTENT_KEY); } catch (e) {}
  var o = null;
  try { o = JSON.parse(brut); } catch (e) { o = null; }
  if (!o || typeof o !== "object" || typeof o.t !== "number") return null;
  if (Date.now() - o.t > AUTH_INTENT_TTL_MS) return null;
  return o.mode === "signup" ? "signup" : "signin";
}
window.poserIntentionAuth = poserIntentionAuth;
window.consommerIntentionAuth = consommerIntentionAuth;

/* Ouvre le formulaire d'authentification, où qu'on se trouve dans l'app.
   Renvoie `false` si le balisage d'onboarding est absent — l'appelant garde
   alors la main plutôt que de laisser l'écran dans un état intermédiaire. */
// `ctx` (facultatif, 2026-11-20) : la porte qui ouvre l'écran, telle que la
// télémétrie et le retour (`prefs().retour.action`) la retiennent. Sans lui,
// une connexion vaut « J'ai déjà un compte » (`deja_compte`) : une ouverture
// AUTOMATIQUE (lien refusé) se compterait comme un clic sur cette porte.
function openAuthScreen(mode, ctx) {
  var onb = document.getElementById("onboarding");
  if (!onb) return false;
  try { closeModal(); } catch (e) {}
  var panel = document.getElementById("devPanel");
  if (panel) panel.classList.remove("active");
  var landing = document.getElementById("landing");
  if (landing) landing.classList.remove("active");

  // ⚠️ UN SEUL MOTEUR D'OUVERTURE. `ouvrirAuth` (first-run.js) connaît déjà
  // l'étape « splash », la remise à zéro d'`onbStepIdx` et la porte de sortie :
  // le jour où le formulaire déménage, il n'y a qu'UN endroit à corriger. Le
  // repli ci-dessous ne sert que si le module n'est pas chargé.
  try {
    if (window.PassioFirstRun) {
      if (mode === "signup" && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription(ctx || "");
      else if (PassioFirstRun.allerConnexion) PassioFirstRun.allerConnexion(ctx || "deja_compte");
      if (onb.classList.contains("active")) return true;
    }
  } catch (e) { if (typeof diagLog === "function") diagLog("openAuthScreen (module) : " + e); }

  onb.classList.add("active");
  // ⚠️ LE FORMULAIRE VIT SUR L'ÉTAPE « splash », PAS SUR « auth » : cette
  // dernière existe encore dans le balisage mais porte `display:none!important`
  // — l'ouvrir afficherait un écran VIDE, sans la moindre erreur. Et
  // `onbStepIdx` doit repartir de 0, sinon le `onbNext()` d'une inscription
  // réussie sauterait l'âge ou le prénom.
  onbStepIdx = 0;
  // ⚠️ CATCH QUI RAPPORTE, ET QUI RENONCE. Avaler l'erreur en rendant `true`
  // laisserait `#onboarding` actif SANS aucune `.onb-step.active` : un écran
  // vide, sans message en console, et l'application inatteignable. On rend
  // `false` pour que l'appelant (`boot()`) reprenne son chemin normal.
  try {
    showOnbStep("splash");
  } catch (e) {
    if (typeof diagLog === "function") diagLog("openAuthScreen : showOnbStep a échoué — " + e);
    onb.classList.remove("active");
    return false;
  }
  try { switchAuthTab(mode === "signup" ? "signup" : "signin"); }
  catch (e) { if (typeof diagLog === "function") diagLog("openAuthScreen : switchAuthTab — " + e); }
  // Porte de sortie : l'onboarding est un écran plein SANS retour. En mode
  // invité, first-run.js sait poser son « ← Continuer à explorer » ; sans elle,
  // quelqu'un qui change d'avis est enfermé dans le formulaire.
  try {
    if (window.PassioFirstRun && PassioFirstRun.actif() && PassioFirstRun.poserSortieExploration) {
      PassioFirstRun.poserSortieExploration();
    }
  } catch (e) {}
  return true;
}
window.openAuthScreen = openAuthScreen;

// ── UN LIEN REÇU PAR E-MAIL QUI N'OUVRE RIEN DIT POURQUOI (2026-11-20) ──────
//
// Parcours du nouvel inscrit. Un lien de confirmation (ou de nouveau mot de
// passe) périmé, DÉJÀ UTILISÉ — un antivirus de messagerie qui le
// « prévisite » suffit — ou refusé revient avec
// `#error=access_denied&error_code=otp_expired&error_description=…` (ou en
// paramètres de requête). Rien ne le lisait : la personne qui venait de créer
// son compte retombait sur le fil, en visiteur, sans un mot — exactement le
// refus sans sortie que la règle du 17/09 interdit. Mesuré en production le
// 20/11 : 2 inscriptions par e-mail sur 10 jamais confirmées, aucun renvoi
// demandé.
//
// ⚠️ AUCUNE DURÉE ÉCRITE : la validité d'un lien est un réglage serveur
// (`mailer_otp_exp`) qui peut changer sans que ce texte le sache.
// ⚠️ LE CODE NE VOYAGE QUE DANS UNE LISTE FERMÉE : il vient de l'adresse, donc de
// n'importe qui. Une simple forme (`[a-z0-9_]`) laissait passer
// `jean_dupont_0612345678` jusqu'au pilotage (contre-revue du lot) — une
// cardinalité libre, et une donnée personnelle injectable par un lien forgé.
const CODES_REFUS_LIEN_AUTH = ["otp_expired", "access_denied", "flow_state_expired", "flow_state_not_found",
  "bad_code_verifier", "bad_oauth_state", "bad_oauth_callback", "email_not_confirmed",
  "provider_email_needs_verification", "signup_disabled", "user_banned", "server_error", "unexpected_failure"];
function lireRefusLienAuth() {
  var sources = [];
  try { sources.push(String(window.location.hash || "").replace(/^#/, "")); } catch (e) {}
  try { sources.push(String(window.location.search || "").replace(/^\?/, "")); } catch (e) {}
  for (var i = 0; i < sources.length; i++) {
    var brut = sources[i];
    if (!brut || brut.indexOf("error") === -1) continue;
    var p;
    try { p = new URLSearchParams(brut); } catch (e) { continue; }
    var code = p.get("error_code") || "";
    var err = p.get("error") || "";
    // Une réponse d'Auth porte `error_code`, ou `error` ET sa description :
    // un fragment qui ne fait que contenir le mot « error » n'en est pas une.
    if (!code && !(err && p.get("error_description"))) continue;
    var c = String(code || err).toLowerCase();
    return { code: CODES_REFUS_LIEN_AUTH.indexOf(c) !== -1 ? c : "autre" };
  }
  return null;
}

// Retire la réponse d'Auth de l'adresse : un rechargement ne doit pas la
// rejouer, et un partage de l'adresse ne doit pas l'emporter.
function nettoyerRefusLienAuth() {
  try {
    var u = new URL(window.location.href);
    ["error", "error_code", "error_description"].forEach(function (k) { u.searchParams.delete(k); });
    if (/(^|[#&])(error|error_code|error_description)=/.test(u.hash || "")) u.hash = "";
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  } catch (e) {}
}

// Ouvre la connexion avec l'explication et les sorties sous les yeux.
//
// ⚠️ LE TEXTE NE PRÉSUME RIEN DE L'ÉTAT DU COMPTE (contre-revue du lot). La même
// adresse de retour sert à la confirmation, au nouveau mot de passe ET à
// Google : un lien refusé peut venir d'une confirmation périmée (le compte
// attend), d'une confirmation déjà consommée par un antivirus de messagerie (le
// compte est CONFIRMÉ), ou d'un lien de nouveau mot de passe (la connexion est
// impossible). Le message nomme donc les trois sorties, et le texte fixe de
// `#authResendTop` (« Ton compte attend… ») est tu (`sansAdresse`).
// ⚠️ GOOGLE A SON PROPRE MESSAGE : un retour annulé ou refusé n'est pas un lien
// d'e-mail, et le drapeau `passio_oauth_pending`, sinon jamais retiré sur ce
// chemin, est consommé ici.
function montrerRefusLienAuth(refus) {
  if (!refus) return false;
  let google = false;
  try { google = !!localStorage.getItem("passio_oauth_pending"); if (google) localStorage.removeItem("passio_oauth_pending"); } catch (e) {}
  try { window.tel && tel.action("auth_link_refused", { rc: refus.code, voie: google ? "google" : "lien" }); } catch (e) {}
  if (!openAuthScreen("signin", "lien_refuse")) return false;
  if (google) {
    _showAuthMsg("La connexion avec Google n'a pas abouti. Réessaie avec le bouton Google ci-dessous, ou utilise ton adresse e-mail.", "error");
    return true;
  }
  _showAuthMsg("Ce lien n'ouvre plus rien : un lien reçu par e-mail ne sert qu'une fois, et pas indéfiniment. Adresse déjà confirmée ? Connecte-toi ci-dessous. Lien de nouveau mot de passe ? Touche « Mot de passe oublié ? » sous le bouton de connexion. Adresse jamais confirmée ? Entre ton e-mail et renvoie-toi un lien.", "error");
  _showResendConfirmation("", true);
  return true;
}
window.lireRefusLienAuth = lireRefusLienAuth;
window.nettoyerRefusLienAuth = nettoyerRefusLienAuth;
window.montrerRefusLienAuth = montrerRefusLienAuth;

/* Entrée « Compte » du panneau Paramètres. Deux situations, un seul bouton :
   • visiteur sans compte  → rien à déconnecter, on ouvre la connexion ;
   • compte connecté       → confirmation, puis déconnexion AVEC intention de
                             reconnexion (l'écran de connexion s'ouvre après le
                             rechargement). */
function openAccountSwitch() {
  // ⚠️ Fermé ICI, pas seulement par le `onclick` du bouton : tout appel
  // programmatique laisserait sinon le panneau Paramètres par-dessus l'écran
  // d'authentification.
  var panneau = document.getElementById("devPanel");
  if (panneau) panneau.classList.remove("active");
  var visiteur = false;
  try { visiteur = !!(window.PassioFirstRun && PassioFirstRun.estVisiteur()); } catch (e) {}
  if (visiteur) {
    // Aucun compte sur cet appareil : rien à déconnecter, on ouvre le
    // formulaire EXISTANT (aucun second système d'auth).
    openAuthScreen("signin");
    return;
  }
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Se connecter avec un autre compte</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:16px;">Tu vas être déconnecté de ce compte, puis l\'écran de connexion s\'ouvrira. Ce compte et tout son contenu restent intacts — tu pourras y revenir quand tu veux.</p>\
    <div style="display:flex;gap:8px;">\
      <button class="btn ghost" onclick="closeModal()" style="flex:1;">Annuler</button>\
      <button class="btn primary" onclick="closeModal();doLogout(\'signin\');" style="flex:1;">Continuer</button>\
    </div>\
  ');
}
window.openAccountSwitch = openAccountSwitch;

// Caches persistants LIÉS AU COMPTE (jamais au device). Ils DOIVENT être purgés
// à la déconnexion, sinon le compte suivant connecté DANS LE MÊME NAVIGATEUR
// hérite des données du précédent : conversations privées (localStorage + IndexedDB),
// profil de config, historique IA, brouillon de vlog… (fuite d'isolation inter-comptes
// corrigée le 2026-08-12). On NE touche PAS aux clés device/consentement
// (passio_gate_v1 — session ET appareil depuis le 2026-09-10, passio_telemetry opt-out, passio_realtime_* flags
// de test, passio_parental_code) qui n'appartiennent pas à un compte.
var ACCOUNT_SCOPED_KEYS = [
  STATE_KEY,                 // profils, posts perso, notifications, likes…
  "passio_uid",              // id (anonyme) du compte courant
  "passio_conversations_v1", // messagerie (vocaux base64 inclus) — cache localStorage
  "passio_config",           // config de profil
  "passio_ai_history",       // historique de l'assistant IA
  "passio_vlog_draft_v1",    // brouillon de publication
  "passio_oauth_pending",    // jeton transitoire de retour OAuth
  // Sa jumelle : l'accord aux CGU donné AVANT le départ vers Google, en attente
  // d'être posé sur le compte au retour. Transitoire comme elle, et de compte —
  // un accord en attente ne doit pas survivre au changement de compte.
  "passio_oauth_cgu",        // consentement en attente de pose (retour OAuth)
  // Ajoutés le 2026-08-14 après inventaire exhaustif des clés réellement écrites
  // par l'application : ces quatre-là portent du CONTENU de compte et survivaient
  // à la déconnexion.
  "passio_cdv_lives",        // carnets de voyage (étapes, photos) — vrai contenu
  "passio_cdv_geo_v1",       // cache de géocodage des lieux visités — données de lieu
  "passio_passion_requests", // demandes de passion faites par la personne
  "passio_event_reminded",   // événements pour lesquels un rappel a été posé
  "passio_conv_deleted_v1",  // journal des suppressions de conversations/messages (ADR-008)
  // Ajoutées le 2026-09-14 (AUTH-06) : les files d'attente hors-ligne portent
  // du TEXTE de compte — un message privé, un commentaire — et survivaient à la
  // déconnexion, lisibles par le compte suivant. Elles portent désormais aussi
  // leur propriétaire (`owner` / `uid`) et le rejeu le vérifie : la purge est
  // la première ceinture, le filtre au rejeu la seconde.
  "passio_outbox_v1",        // file des messages en attente d'envoi
  "passio_cmt_outbox_v1",    // file des commentaires en attente d'envoi
  // Ajoutée le 2026-11-07 : les pièces jointes dont le DÉPÔT attend le réseau
  // (app-09, `_pjFileVider`). Elle ne porte que des identifiants et son `owner`,
  // mais elle désigne des messages du compte, dont la copie locale part avec lui.
  "passio_pj_outbox_v1",     // file des dépôts de pièces jointes en attente
  // Ajoutée le 2026-11-13 : la preuve qu'une session de CE compte a fini en cours
  // de route (`_marquerSessionExpiree`, plus haut). Elle part avec le compte.
  CLE_SESSION_EXPIREE,       // "passio_session_expiree_v1"
  // Récap de la semaine RETIRÉ le 2026-11-14 : la clé reste ici pour que la marque
  // laissée sur les appareils parte encore avec le compte.
  "passio_recap_semaine_v1",
  // Ajoutée le 2026-10-23 : les dernières villes choisies dans « Rencontrer »
  // (app-07, `irlVillesRecentes`). Une donnée de LIEU de la personne.
  "passio_irl_villes_recentes_v1",
  // Ajoutée le 2026-11-28 (sujet 123) : la ville de référence choisie à la main
  // (app-07, `_irlVilleEcrire`). Elle porte aussi son propriétaire.
  "passio_irl_ville_reference_v1",
  // Ajoutées le 2026-11-06 (audit) : encore des lieux cherchés et des choix de la
  // personne, restés lisibles sur l'appareil après la déconnexion.
  "passio_geo_cache_v1",        // adresses géocodées (app-07)
  "passio_passions_demandes",   // passions demandées (passions-flat)
  "passio_passions_recentes",   // passions récemment choisies (passions-flat)
  "passio_rappels_proposes_v1", // rappels déjà proposés (app-07)
  //   passio_post_delete_outbox_v1 — PAS ici, délibérément : elle ne porte que
  //     des identifiants (aucun texte), porte déjà le compte (`uid`, filtré au
  //     rejeu), et son rôle est de finir une suppression pour les AUTRES comptes
  //     au retour de son auteur — la purger perdrait ce rattrapage.
  // ⚠️ NE PAS ajouter ici, et c'est délibéré :
  //   passio_parental_code / passio_limit_sec — le contrôle parental est posé sur
  //     l'APPAREIL par un parent ; le purger à la déconnexion offrirait à l'enfant
  //     un contournement en un clic.
  //   passio_device_id, passio_telemetry, passio_pwa_*, passio_logo_variant,
  //     passio_debug — propres à l'appareil, sans lien avec un compte.
  //   passio_trafic — « appareil de l'équipe » (`?equipe=1`, telemetry.js) :
  //     c'est le TÉLÉPHONE qu'on sort des chiffres d'audience, quel que soit le
  //     compte qui s'y connecte ensuite.
  //   passio_auth_intent_v1 — l'intention de reconnexion, posée APRÈS cette
  //     purge par `doLogout` et consommée par `boot()`. L'ajouter ici
  //     refermerait le piège qu'elle ouvre : la déconnexion redeviendrait un
  //     aller simple vers le fil invité, sans écran de connexion.
];

// Efface TOUTE trace du compte courant côté device (localStorage + IndexedDB).
// best-effort : ne throw jamais. Renvoie une promesse résolue quand IndexedDB est vidé.
function purgeAccountScopedData() {
  passioMediaProteges.invalider();
  // ⚠️ EN PREMIER : le verrou. Tout ce qui suit serait vain si une écriture
  // survenait pendant les 1,2 s qui séparent la purge du rechargement.
  _accountPurged = true;
  _stateDirty = false;
  discardPendingStateSave();
  // ⚠️ ASTRA-21 : PÉRIMER CE QUI EST EN VOL, et pas seulement ce qui est écrit.
  // Purger la file ne suffisait pas — une réponse d'envoi partie avant la purge
  // revenait après elle et la REPEUPLAIT, avec le compte devenu courant pour
  // propriétaire. La génération rend ces continuations inopérantes.
  try { if (typeof _outboxInvaliderEnVol === "function") _outboxInvaliderEnVol(); } catch (e) {}
  // L'identité aussi : les fonctions d'écriture testent `!MY_UID` et s'abstiennent.
  try { MY_UID = null; window.MY_UID = null; } catch (e) {}
  try { passioParticipation(); } catch (_) {}
  try { if (typeof retirerAvisLectureSorties === "function") retirerAvisLectureSorties(); } catch (_) {}
  // Caches en mémoire : le rechargement les emporte, mais il peut échouer ou tarder.
  try { if (typeof _clearProfileCache === "function") _clearProfileCache(); } catch (e) {}
  // ⚠️ Le cache « ligne profiles assurée » est indexé par UID, donc un changement
  // d'utilisateur le manque naturellement. On le vide quand même à la purge :
  // laisser un UID marqué assuré après une déconnexion ferait sauter l'insert
  // du compte suivant si les identifiants venaient à se recouvrir.
  try { if (typeof _resetProfilAssure === "function") _resetProfilAssure(); } catch (e) {}
  try { ACCOUNT_SCOPED_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
  // ⚠️ Les files de sauvegarde en attente sont suffixées par compte : elles ne
  // peuvent donc pas figurer en dur dans la liste ci-dessus. Chacune contient le
  // blob d'état COMPLET (profils, notifications, likes…) — le laisser sur
  // l'appareil après une déconnexion, c'est le laisser lisible par le compte
  // suivant. doLogout pousse déjà l'état avant de partir : il n'y a rien à
  // sauver ici, seulement quelque chose à ne pas abandonner derrière soi.
  try {
    const aPurger = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(PENDING_USER_STATE_PREFIX) === 0) aPurger.push(k);
    }
    aPurger.forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  // Les conversations ont un second store DURABLE (IndexedDB, idb-store.js) que
  // localStorage.removeItem ne touche pas : sans ça, hydrateConvsFromIDB() au boot
  // ré-injecte les messages du compte précédent chez le suivant.
  // Idem pour les BROUILLONS de story / bobine (2026-11-27) : des photos et des
  // vidéos du compte, gardées en IndexedDB — elles ne doivent pas attendre le suivant.
  var _purgesDurables = [];
  try { if (typeof idbConvClear === "function") _purgesDurables.push(Promise.resolve(idbConvClear()).catch(function () {})); } catch (e) {}
  try { if (typeof idbBrouillonsClear === "function") _purgesDurables.push(Promise.resolve(idbBrouillonsClear()).catch(function () {})); } catch (e) {}
  return Promise.all(_purgesDurables).then(function () {});
}
window.purgeAccountScopedData = purgeAccountScopedData;

// ══════════════════════════════════════════════════════════════════════════
// L'ÉTAT LOCAL APPARTIENT À UN COMPTE, JAMAIS À L'APPAREIL  (2026-09-02)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin, après essai réel : « j'étais dans l'app sans compte
// pour découvrir, j'ai mis plein de passions pour voir, ensuite je me suis
// connecté à mon vrai compte et tu as mélangé les infos de la page de
// découverte avec mon compte… les infos enregistrées dans un compte doivent
// être enregistrées au compte. »
//
// ⚠️ CE N'ÉTAIT PAS UNE FUSION D'AFFICHAGE : L'EXPLORATION ÉCRASAIT LE SERVEUR.
// Le chemin, mesuré dans le code, tenait en quatre lignes de `onbDoAuth` :
//     MY_UID = data.session.user.id;      // ① l'identité devient celle du compte
//     state.onboarded = true;             // ② l'état ANONYME devient « onboardé »
//     saveState();                        // ③ _stateDirty = true
//     window.location.reload();           // ④ pagehide → supaSaveUserStateBeacon
// Le beacon voit une identité de compte, un état onboardé et un drapeau sale :
// ses trois gardes passent, et il POSTe `_syncableState()` — c'est-à-dire l'état
// de l'EXPLORATION ANONYME — dans `user_state` du vrai compte, en
// `resolution=merge-duplicates`, donc en REMPLAÇANT la ligne. Les passions
// cochées « pour voir » devenaient celles du compte, sur tous ses appareils, et
// le rechargement les restituait ensuite comme si elles en venaient.
//
// La règle est donc antérieure à tout affichage : un état local ne part JAMAIS
// sous une identité qui n'est pas la sienne. Quand l'appareil adopte un compte
// dont l'état local ne provient pas, cet état est purgé AVANT que quoi que ce
// soit puisse l'attribuer au compte — le serveur le restituera, lui seul fait foi.
//
// ⚠️ LE DISCRIMINANT EST `passio_uid`, ET IL DOIT ÊTRE LU AVANT D'ÊTRE RÉÉCRIT.
// Les deux points d'entrée (`onbDoAuth` et `boot`) écrivaient l'identifiant du
// compte dans `localStorage` AVANT tout le reste : lu après, il aurait toujours
// dit « c'est déjà le sien ». `getMyUserId` fabrique par ailleurs un placeholder
// local `u_xxxxxxxx` pour tout le monde — un appareil qui explore en porte donc
// un, et il ne prouve aucun compte (même piège que `MY_UID`, cf. first-run.js).
// Seul un uuid Supabase compte.
//
// ⚠️ ELLE NE TOURNE PAS EN BOUCLE. `purgeAccountScopedData` retire `passio_uid`
// de la liste des clés purgées : on le RÉÉCRIT donc aussitôt avec l'identifiant
// du compte adopté. Sans cette ligne, le rechargement retrouverait un appareil
// « sans compte connu », re-purgerait, rechargerait — indéfiniment.
//
// ⚠️ ELLE NE PURGE PAS UN RETOUR SUR SON PROPRE COMPTE : même identifiant ⇒
// rien à faire. Un utilisateur dont la session a expiré et qui se reconnecte
// garde ses écritures locales pas encore synchronisées.
//
// L'appelant RECHARGE la page : `_accountPurged` reste levé (il fige le beacon,
// la file et la synchronisation débouncée), donc plus aucune écriture ne peut
// partir sous la nouvelle identité avec l'ancien état.
const RE_UID_COMPTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ⚠️⚠️ LE DISCRIMINANT EST UN INSTANTANÉ PRIS AU CHARGEMENT, PAS UNE RELECTURE.
// C'est LA correction du 2026-09-02 (revue adversariale, constat bloquant), et
// sans elle tout ce qui précède ne sert à rien sur le chemin le plus courant.
//
// Trois points du code écrivent `localStorage.passio_uid` : `getMyUserId`
// (placeholder au chargement), `onbDoAuth`, et le handler `onAuthStateChange`
// (app-08). Or supabase-js NOTIFIE SES ABONNÉS PENDANT `signInWithPassword`,
// avant d'en résoudre la promesse — le dépôt le documente lui-même (« le client
// tient un verrou auth pendant l'émission de l'événement »). Donc, sur le
// parcours réel « j'explore sans compte → J'ai déjà un compte » :
//     ① le visiteur se connecte ;
//     ② `onAuthStateChange` reçoit SIGNED_IN et écrit `passio_uid = <uuid>` ;
//     ③ la promesse de `signInWithPassword` résout ENFIN ;
//     ④ `adopterCompteConnecte` relit `passio_uid`… et y trouve l'uuid.
// La garde concluait « l'état local est déjà le sien », ne purgeait RIEN, et le
// beacon de `pagehide` repartait avec l'état anonyme : le défaut d'origine,
// intact, sur le chemin exact qui l'avait fait remonter.
//
// L'instantané est pris à l'ÉVALUATION de ce fichier — avant `getMyUserId`
// (app-08, chargé après), donc avant tout événement d'auth, donc hors d'atteinte
// des trois écrivains. Il répond à la seule question qui compte : « à quelle
// identité appartenait l'état local quand cette page s'est ouverte ? »
let _uidProprietaireEtat = null;
try { _uidProprietaireEtat = localStorage.getItem("passio_uid"); } catch (e) {}

async function adopterCompteConnecte(uidCompte) {
  if (typeof uidCompte !== "string" || !RE_UID_COMPTE.test(uidCompte)) return false;
  if (_uidProprietaireEtat === uidCompte) return false;   // l'état local est DÉJÀ le sien
  // ⚠️ ON NE PURGE QUE SI L'ON PEUT MÉMORISER LE COMPTE ADOPTÉ. Sans
  // `localStorage` utilisable (navigation privée stricte, stockage refusé),
  // l'écriture finale échouerait en silence, `passio_uid` resterait vide, et le
  // démarrage suivant re-purgerait puis rechargerait — une boucle de
  // rechargement infinie, très au-dessus du défaut qu'on corrige.
  //
  // ⚠️ LA SONDE D'ÉCRITURE EST UNE CLÉ JETABLE, PAS `passio_uid` (constat majeur
  // de la même revue). Sonder avec la clé qu'on garde ouvrait une fenêtre —
  // entre la sonde et la purge — où l'appareil « connaissait » le compte tout en
  // portant encore l'état anonyme : l'exact contraire de l'invariant. Une
  // interruption là (onglet fermé, plantage) laissait la garde désarmée À VIE,
  // puisque le démarrage suivant lisait `passio_uid` = compte. La clé jetable
  // prouve la même chose sans jamais mentir sur la propriété de l'état.
  let memorise = false;
  try {
    const sonde = "passio_probe_ecriture";
    localStorage.setItem(sonde, "1");
    memorise = (localStorage.getItem(sonde) === "1");
    localStorage.removeItem(sonde);
  } catch (e) {}
  if (!memorise) return false;
  try { if (typeof diagLog === "function") diagLog("adoption_compte purge_etat_anonyme"); } catch (e) {}
  // ⚠️ ARMÉ AVANT LA PURGE, et volontairement : à partir de l'instant où l'état
  // local peut être vide, plus rien ne doit pouvoir le pousser dans `user_state`
  // tant que le compte n'a pas été RELU. `purgeAccountScopedData` ne touche pas
  // cette clé (elle n'est pas dans `ACCOUNT_SCOPED_KEYS`), et c'est nécessaire :
  // elle doit survivre au rechargement que l'appelant déclenche.
  _exigerRestaurationAvantEcriture(uidCompte);
  try { await purgeAccountScopedData(); } catch (e) {}
  // ⚠️ ÉCRIT UNE SEULE FOIS, ET APRÈS LA PURGE (qui retire `passio_uid`) : c'est
  // ce qui ferme la boucle purge → rechargement → purge, sans jamais laisser
  // l'appareil affirmer qu'il possède un état qu'il n'a pas encore purgé.
  _uidProprietaireEtat = uidCompte;   // l'instantané suit, sinon un second appel dans la même page re-purgerait
  try { localStorage.setItem("passio_uid", uidCompte); } catch (e) {}
  return true;
}
window.adopterCompteConnecte = adopterCompteConnecte;

// L'ÉTAT LOCAL DEVIENT DÉLIBÉRÉMENT CELUI DE CE COMPTE — sans rien purger.
//
// ⚠️ LA CONTREPARTIE INDISPENSABLE D'`adopterCompteConnecte`. Il existe des
// chemins où l'état local DOIT suivre l'identité qui vient d'être créée : une
// inscription qui rend une session, et `onbSkipAuth` (session anonyme). Là,
// l'état local porte l'onboarding qu'on vient de saisir — âge, prénom,
// passions — et il appartient bel et bien au compte qui naît. Le purger serait
// jeter le travail de la personne au milieu de son inscription.
//
// Sans cette fonction, le handler `onAuthStateChange` (app-08), qui adopte
// désormais toute session arrivant sur une page qui n'en avait pas, purgerait
// exactement ces deux chemins : `signInAnonymously` rend un VRAI uuid, donc
// différent de l'instantané, donc « un autre compte » pour la garde.
//
// Elle ne fait qu'une chose : déclarer le propriétaire. Aucune purge, aucun
// rechargement, aucune écriture serveur.
function attribuerEtatLocalAuCompte(uidCompte) {
  if (typeof uidCompte !== "string" || !RE_UID_COMPTE.test(uidCompte)) return false;
  _uidProprietaireEtat = uidCompte;
  try { localStorage.setItem("passio_uid", uidCompte); } catch (e) {}
  return true;
}
window.attribuerEtatLocalAuCompte = attribuerEtatLocalAuCompte;

/* Ferme la session CÔTÉ APPAREIL en retirant le jeton que le SDK relit au
   démarrage. À n'appeler qu'en DERNIER RECOURS, quand `supa.auth.signOut()` n'a
   pas abouti (hors ligne, jeton non révocable) : pour supabase-js, ce jeton EST
   la session, donc le laisser en place fait rouvrir le compte quitté au
   prochain démarrage — et `ACCOUNT_SCOPED_KEYS` ne le connaît pas, puisqu'il
   appartient au SDK et non à l'application.

   ⚠️ La clé est nommée d'après la RÉFÉRENCE du projet Supabase
   (`sb-<ref>-auth-token`) : on la retrouve par motif plutôt qu'en la recopiant
   en dur, pour qu'un changement de projet ne laisse pas ici une clé fantôme
   qui ne correspondrait plus à rien. Ne détruit rien côté serveur : le compte
   reste intact, seule sa session locale est fermée. */
function purgerJetonAuthLocal() {
  try {
    var aPurger = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && /^sb-.+-auth-token$/.test(k)) aPurger.push(k);
    }
    aPurger.forEach(function (k) { localStorage.removeItem(k); });
    return aPurger.length;
  } catch (e) { return 0; }
}
window.purgerJetonAuthLocal = purgerJetonAuthLocal;

// L'abonnement push de CET appareil quitte le compte avec la session (audit 2026-11-06).
// Sinon la ligne de `push_subscriptions` survit et les notifications du compte quitté
// (nom du correspondant, titre d'une activité) s'affichent sur l'écran verrouillé, y
// compris sous le compte suivant. Le navigateur se désabonne même si le serveur est
// injoignable : la ligne restante se nettoie alors au premier envoi (réponse 410).
// Borné : une déconnexion n'attend jamais le service worker ni le réseau.
async function _retirerAbonnementPush(opts) {
  opts = opts || {};
  var travail = (async function () {
    if (window.PassioPushIOS) {
      // Le retrait natif part TOUJOURS, et vite : la page se recharge juste après. L'adresse est celle
      // déjà connue ; sinon on la demande AVANT le retrait (après, l'app n'en a plus), 1,2 s au plus.
      var adresse = null;
      if (!opts.navigateurSeul) {
        adresse = window.PassioPushIOS.connue() || await Promise.race([
          window.PassioPushIOS.adresse(), new Promise(function (ok) { setTimeout(function () { ok(null); }, 1200); })]);
      }
      window.PassioPushIOS.retirer();
      if (adresse && window._supaReal && typeof supa !== "undefined" && supa && supa.from) {
        var ri = await supa.from("push_subscriptions").delete().eq("endpoint", adresse);
        if (ri && ri.error && typeof diagLog === "function") diagLog("push_retrait serveur " + ri.error.message);
      }
      return;
    }
    if (!("serviceWorker" in navigator)) return;
    var reg = await navigator.serviceWorker.getRegistration();
    var sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    // En parallèle : un DELETE qui traîne ne doit pas empêcher le désabonnement avant le rechargement. Le SDK
    // ne lève pas sur un refus RLS : on lit `{ error }`.
    var taches = [sub.unsubscribe()];
    if (!opts.navigateurSeul && window._supaReal && typeof supa !== "undefined" && supa && supa.from) {
      taches.push(Promise.resolve(supa.from("push_subscriptions").delete().eq("endpoint", sub.endpoint)).then(function (r) {
        if (r && r.error && typeof diagLog === "function") diagLog("push_retrait serveur " + r.error.message);
      }));
    }
    var bilan = await Promise.allSettled(taches);
    bilan.forEach(function (x) { if (x.status === "rejected" && typeof diagLog === "function") diagLog("push_retrait " + (x.reason && x.reason.message)); });
  })().catch(function (e) { if (typeof diagLog === "function") diagLog("push_retrait " + (e && e.message)); });
  return Promise.race([travail, new Promise(function (ok) { setTimeout(ok, 2500); })]);
}
window._retirerAbonnementPush = _retirerAbonnementPush;

async function doLogout(intention) {
  passioMediaProteges.invalider();
  // ⚠️ AVANT `supaSaveUserState` et `signOut` : ce sont des appels réseau, et le
  // rechargement qui suit coupe ce qui est encore en vol (voir `annoncerRechargement`).
  annoncerRechargement();
  // Le DELETE a besoin du jeton : avant `signOut`.
  await _retirerAbonnementPush();
  // Flush immédiat : pousse les changements en attente (debounce 2500ms non encore
  // déclenché) vers Supabase AVANT la déconnexion. Sans ça, toute modification faite
  // dans les 2,5 s précédant le logout est perdue à la reconnexion.
  try { if (typeof supaSaveUserState === "function") await supaSaveUserState(); } catch(e) {}
  // ⚠️ LE SDK NE LÈVE PAS SUR UN REFUS : sans lire `{ error }`, une déconnexion
  // qui ÉCHOUE (hors ligne, jeton non révocable) passait pour réussie — la
  // session survivait au rechargement et la personne se retrouvait dans le
  // compte qu'elle venait de quitter, alors que tout son cache local, lui,
  // avait bien été purgé. On ferme alors la session côté appareil.
  var echecSignOut = false;
  try {
    // ⚠️ PORTÉE LOCALE (ETAT-02, audit de stabilisation du 2026-11-10). Sans argument,
    // le SDK embarqué prend `scope: "global"` et révoque TOUTES les sessions du compte :
    // se déconnecter de l'ordinateur tuait la session du téléphone. Seule la
    // suppression de compte (`doDeleteAccount`) ferme tout, et c'est voulu.
    var so = await supa.auth.signOut({ scope: "local" });
    if (so && so.error) echecSignOut = true;
  } catch(e) { echecSignOut = true; }
  if (echecSignOut) { try { purgerJetonAuthLocal(); } catch (e) {} }
  discardPendingStateSave();
  // ⚠️ Isolation inter-comptes : purge complète des caches liés au compte, y compris
  // les conversations en IndexedDB (sinon fuite de messages privés vers le compte suivant).
  try { await purgeAccountScopedData(); } catch(e) {}
  // ⚠️ APRÈS la purge, JAMAIS avant : `purgeAccountScopedData` ne connaît que les
  // clés de compte, mais un `removeItem` posé avant celle-ci serait de toute façon
  // suivi d'une écriture perdue. L'intention est une clé d'APPAREIL (absente
  // d'`ACCOUNT_SCOPED_KEYS`), consommée une seule fois par `boot()`.
  //
  // ⚠️ L'INTENTION SUIT LE PARAMÈTRE, elle n'est pas posée d'office. Une
  // déconnexion VOLONTAIRE (les deux boutons des Paramètres) demande l'écran de
  // connexion : sans ça, le rechargement repart sur un appareil « sans compte »
  // et le parcours de première visite le renvoie dans le fil invité, sans le
  // moindre formulaire. Mais tout appelant FUTUR — une suppression de compte,
  // une expiration de session — hériterait de cet écran sans l'avoir demandé :
  // `doLogout()` sans argument reste donc l'ancien comportement, à l'octet près.
  if (intention === "signin") poserIntentionAuth("signin");
  toast(intention === "signin" ? "Déconnecté — connecte-toi avec ton autre compte" : "Déconnecté — à bientôt !");
  setTimeout(() => location.reload(), 1200);
}

/* Changement de mot de passe SANS email : pour un utilisateur déjà connecté,
   via la session active (supa.auth.updateUser). L'envoi d'e-mails EST
   opérationnel depuis le branchement du SMTP (2026-08-30, docs/SETUP_SMTP_AUTH.md) ;
   ce chemin reste le plus court pour qui est déjà connecté — il évite un
   aller-retour par la boîte mail — et la seule sortie si le mail n'arrive pas.

   ⚠️ DEUX GARDES SERVEUR, ALLUMÉES LE 2026-09-13 (Supabase → Authentication →
   Sign In / Providers → Email), et ce formulaire est leur contrepartie :
   · « Require current password when updating » → `current_password` part avec
     la demande. Sans lui, UNE SESSION VOLÉE SUFFISAIT à changer le mot de passe
     et à verrouiller le compte hors de son propriétaire. Un compte SANS mot de
     passe (Google seul) en est exempté par le serveur : le champ est masqué.
   · « Secure password change » → une session de plus de 24 h reçoit
     `reauthentication_needed` : on demande alors un code par e-mail
     (`supa.auth.reauthenticate()`) et on renvoie `nonce` avec la demande.
   La récupération par lien (`_ouvrirRecuperationMotDePasse`) n'est PAS
   concernée : une session de récupération est exemptée des deux gardes côté
   serveur (GoTrue ≥ 2.189 ; prod en 2.196). */
function openChangePassword() {
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title">Changer mon mot de passe</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:14px;">Choisis un nouveau mot de passe (' + MOT_DE_PASSE_MIN + ' caractères minimum). Tu resteras connecté.</p>\
    <label class="field" id="cpCurrentWrap"><span>Mot de passe actuel</span>\
      <input type="password" class="input" id="cpCurrent" autocomplete="current-password" placeholder="••••••••"/></label>\
    <label class="field" style="margin-top:8px;"><span>Nouveau mot de passe</span>\
      <input type="password" class="input" id="cpNew" autocomplete="new-password" minlength="' + MOT_DE_PASSE_MIN + '" placeholder="••••••••"/></label>\
    <label class="field" style="margin-top:8px;"><span>Confirme le mot de passe</span>\
      <input type="password" class="input" id="cpConfirm" autocomplete="new-password" minlength="' + MOT_DE_PASSE_MIN + '" placeholder="••••••••"/></label>\
    <label class="field" id="cpNonceWrap" style="display:none;margin-top:8px;"><span>Code reçu par e-mail</span>\
      <input type="text" class="input" id="cpNonce" inputmode="numeric" autocomplete="one-time-code" placeholder="Code reçu par e-mail"/></label>\
    <div id="cpMsg" style="font-size:12px;min-height:16px;margin:8px 0 2px;"></div>\
    <div style="display:flex;gap:8px;margin-top:10px;">\
      <button class="btn ghost" onclick="closeModal()" style="flex:1;">Annuler</button>\
      <button class="btn primary" id="cpBtn" onclick="doChangePassword()" style="flex:1;">Valider</button>\
    </div>\
  ');
  _cpMasquerMotDePasseActuelSiAbsent();
}

// Un compte créé par Google n'a pas de mot de passe : le serveur ne lui demande
// pas l'ancien (user.HasPassword() faux), et le lui demander à l'écran le
// bloquerait devant un champ qu'il ne peut pas remplir. La preuve est
// `app_metadata.providers` de la session : « email » = un mot de passe existe.
async function _cpMasquerMotDePasseActuelSiAbsent() {
  try {
    var gs = await supa.auth.getSession();
    var u = gs && gs.data && gs.data.session && gs.data.session.user;
    var providers = (u && u.app_metadata && u.app_metadata.providers) || [];
    if (Array.isArray(providers) && providers.length && providers.indexOf("email") === -1) {
      var w = document.getElementById("cpCurrentWrap");
      if (w) w.style.display = "none";
    }
  } catch (e) {}
}

async function doChangePassword() {
  var curEl = document.getElementById("cpCurrent");
  var curWrap = document.getElementById("cpCurrentWrap");
  var nEl = document.getElementById("cpNew");
  var cEl = document.getElementById("cpConfirm");
  var nonceWrap = document.getElementById("cpNonceWrap");
  var nonceEl = document.getElementById("cpNonce");
  var msg = document.getElementById("cpMsg");
  var btn = document.getElementById("cpBtn");
  var cur = curEl ? curEl.value : "";
  var n = nEl ? nEl.value : "";
  var c = cEl ? cEl.value : "";
  var nonce = nonceEl ? String(nonceEl.value || "").trim() : "";
  // ⚠️ `[hidden]` ne replie rien sur un `label.field` (display:block en CSS,
  // fiche 19) : la visibilité se pilote et se lit par `style.display`.
  var motDePasseActuelDemande = !!(curWrap && curWrap.style.display !== "none");
  function err(t) { if (msg) { msg.style.color = "#e11d48"; msg.textContent = t; } }
  function info(t) { if (msg) { msg.style.color = "var(--muted)"; msg.textContent = t; } }
  function rendreBouton() { if (btn) { btn.disabled = false; btn.textContent = "Valider"; } }
  if (motDePasseActuelDemande && !cur) { err("Saisis ton mot de passe actuel."); return; }
  if (n.length < MOT_DE_PASSE_MIN) { err("Au moins " + MOT_DE_PASSE_MIN + " caractères."); return; }
  if (n !== c) { err("Les mots de passe ne correspondent pas."); return; }
  if (nonceWrap && nonceWrap.style.display !== "none" && !nonce) { err("Saisis le code reçu par e-mail."); return; }
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  // S'assurer que la session est bien chargée en mémoire avant updateUser
  // (sinon supabase-js renvoie « Auth session missing »).
  try {
    var gs = await supa.auth.getSession();
    if (!gs || !gs.data || !gs.data.session) {
      err("Session expirée. Reconnecte-toi puis réessaie.");
      rendreBouton();
      return;
    }
  } catch (e) {}
  try {
    // `current_password` et `nonce` sont des champs du SERVEUR (PUT /auth/v1/user) :
    // supabase-js transmet l'objet tel quel, quelle que soit sa version.
    var attrs = { password: n };
    if (cur) attrs.current_password = cur;
    if (nonce) attrs.nonce = nonce;
    var r = await supa.auth.updateUser(attrs);
    if (r && r.error) {
      var code = r.error.code || "";
      var m = r.error.message || "";
      if (code === "reauthentication_needed" || /reauthentication/i.test(m)) {
        // Session de plus de 24 h : le serveur exige une preuve fraîche. On
        // demande le code (e-mail), on ouvre le champ, et on laisse la personne
        // valider à nouveau — le mot de passe saisi reste dans le formulaire.
        var ra = null;
        try { ra = await supa.auth.reauthenticate(); } catch (e2) { ra = { error: e2 }; }
        if (ra && ra.error) { err("Impossible d'envoyer le code de vérification. Réessaie dans un instant."); rendreBouton(); return; }
        if (nonceWrap) nonceWrap.style.display = "";
        // Aucun nombre de chiffres ici : la longueur du code est un réglage
        // serveur (`mailer_otp_length`, 8 en production le 2026-11-21) qui
        // peut changer sans que ce texte le sache — « 6 chiffres » était faux.
        info("Pour ta sécurité, un code de vérification vient de t'être envoyé par e-mail. Saisis-le puis valide à nouveau.");
        rendreBouton();
        try { if (nonceEl) nonceEl.focus(); } catch (e3) {}
        return;
      }
      if (code === "reauthentication_not_valid" || /nonce|not valid/i.test(m)) m = "Code incorrect ou expiré. Reprends celui du dernier e-mail reçu.";
      else if (code === "current_password_required" || /current password required/i.test(m)) m = "Saisis ton mot de passe actuel.";
      else if (code === "current_password_invalid" || /current password/i.test(m)) m = "Mot de passe actuel incorrect.";
      else if (/different from the old/i.test(m)) m = "Le nouveau mot de passe doit être différent de l'ancien.";
      else if (/session/i.test(m)) m = "Session expirée. Reconnecte-toi puis réessaie.";
      else if (traduireRefusMotDePasse(m) !== m) m = traduireRefusMotDePasse(m);
      else if (!m) m = "Impossible de changer le mot de passe.";
      err(m);
      rendreBouton();
      return;
    }
    closeModal();
    toast("Mot de passe mis à jour", "success");
  } catch (e) {
    err("Erreur réseau. Réessaie.");
    rendreBouton();
  }
}
window.openChangePassword = openChangePassword;
window.doChangePassword = doChangePassword;

/* ============================================================
   🛡 RGPD 2026-06-10 — Suppression de compte réelle + politique
   de confidentialité. Avant : "Supprimer mon compte" ne vidait
   que le localStorage, les données Supabase restaient en base.
   ============================================================ */

function openDeleteAccountConfirm() {
  openModal('\
    <div class="modal-handle"></div>\
    <div class="modal-title" style="color:#ef4444;">Supprimer mon compte</div>\
    <p style="font-size:13px;color:var(--muted);margin-bottom:10px;">Cette action est <strong>définitive</strong>. Seront supprimés :</p>\
    <ul style="font-size:13px;color:var(--muted);margin:0 0 12px 18px;line-height:1.7;">\
      <li>ton profil et tes passions ;</li>\
      <li>toutes tes publications, photos, vidéos et stories ;</li>\
      <li>tes messages, conversations et notifications ;</li>\
      <li>tes j\'aime, commentaires, abonnements et activités.</li>\
    </ul>\
    <p style="font-size:12px;color:var(--muted);margin-bottom:14px;">Ton compte et ton adresse e-mail sont retirés de nos serveurs immédiatement ; en cas d’incident technique, au plus tard sous 30 jours (art. 17 RGPD). Pour toute question : ' + escapeHtml(PASSIO_EDITEUR.email) + '</p>\
    <div class="suppression-export">\
      <p style="margin:0 0 8px;font-size:13px;line-height:1.45;"><b>Avant de partir</b>, garde une copie de tes publications, messages et réglages.</p>\
      <button type="button" class="btn ghost block" id="privExporter" onclick="exporterMesDonnees()">Télécharger mes données</button>\
    </div>\
    <label class="field"><span>Tape <strong>SUPPRIMER</strong> pour confirmer</span>\
      <input type="text" class="input" id="deleteConfirmInput" autocomplete="off" placeholder="SUPPRIMER"/></label>\
    <div style="display:flex;gap:8px;margin-top:12px;">\
      <button class="btn ghost" onclick="closeModal()" style="flex:1;">Annuler</button>\
      <button class="btn primary" onclick="doDeleteAccount()" style="flex:1;background:#ef4444;white-space:nowrap;">Supprimer</button>\
    </div>\
  ');
}

async function doDeleteAccount() {
  var input = document.getElementById("deleteConfirmInput");
  if (!input || input.value.trim().toUpperCase() !== "SUPPRIMER") {
    toast("Tape SUPPRIMER pour confirmer");
    return;
  }
  const _lienApple = await _codeAppleSuppression();
  if (_lienApple.annule) { toast("Suppression annulée : ton compte est toujours là"); return false; }
  closeModal();
  toast("Suppression en cours…");
  // ⚠️ PLUS AUCUNE SUPPRESSION CÔTÉ CLIENT AVANT LE VERDICT (ASTRA-12, 2026-09-15).
  // Ce bloc faisait onze `delete()` par RLS — messages compris — AVANT d'appeler
  // la fonction serveur. Deux défauts : la fonction relevait alors les pièces
  // jointes dans des messages déjà effacés (donc rien), et un 409 laissait un
  // compte à moitié vidé mais toujours ouvert. La purge est SERVEUR, vérifiée,
  // relançable, et fondée sur la propriété des objets — pas sur ce que le client
  // a laissé derrière lui. Ici : un appel, un verdict, rien d'autre.
  if (typeof supa !== "undefined" && supa && typeof MY_UID !== "undefined" && MY_UID) {
    // Suppression du compte auth côté serveur. L'Edge Function `delete-account`
    // EST déployée et active — vérifié de bout en bout le 2026-08-17 : elle
    // supprime le compte (reconnexion impossible ensuite) ET les MÉDIAS du
    // Storage, que ce code client ne touche jamais.
    //
    // Le commentaire précédent affirmait le contraire (« tant que l'Edge
    // Function n'est pas déployée… la purge manuelle sous 30 jours s'applique »).
    // Il était périmé et trompeur au pire endroit : il donnait à lire une
    // suppression incomplète là où elle est complète. Non-régression :
    // `tests/e2e/suppression-compte.spec.js` (opt-in PASSIO_E2E_MULTI) —
    // nécessaire parce qu'une Edge Function se redéploie sans que le dépôt bouge.
    // ⚠️ ON LIT LE VERDICT (AUTH-05 / SUP-10, 2026-09-14). L'appel était avalé
    // et « Compte supprimé » s'affichait quoi qu'il arrive — même sans réseau,
    // même quand la fonction rendait une erreur. La fonction purge désormais,
    // RELIT, et ne supprime le compte Auth que si rien ne reste (409 sinon) :
    // ici, sans `ok: true`, rien n'est annoncé, rien n'est purgé localement,
    // la session reste — la suppression est relançable.
    // ⚠️ AUCUNE ÉCRITURE D'ÉTAT PENDANT LA PURGE (SUP-10, 2026-09-15). `closeModal`
    // et le premier toast viennent de passer par `saveState()`, dont le debounce
    // de 2,5 s tirerait EN PLEIN MILIEU de la purge serveur : elle efface
    // `user_state`, relit, trouve la ligne que ce client vient de repousser, et
    // refuse (« Suppression incomplète ») — vécu en CI sur le staging. Le timer
    // armé est jeté et `_peutPousserEtat` refuse (debounce, envoi direct,
    // beacon de `pagehide`) jusqu'au verdict ; un refus rend la main.
    discardPendingStateSave();
    window._suppressionEnCours = true;
    // LOT E : la chaîne la plus sensible (RGPD) n'avait ni flow ni action —
    // seul `diagLog`. Le flow s'ouvre juste avant l'appel (le hook fetch tague
    // la requête `functions/v1/delete-account`) et se règle sur le VERDICT lu.
    var _delCid = null;
    try { if (window.tel && tel.flowStart) _delCid = tel.flowStart("delete_account"); } catch (e) {}
    var verdict = null;
    try { verdict = await supa.functions.invoke("delete-account", _lienApple.code ? { body: { appleCode: _lienApple.code } } : undefined); } catch (e) { verdict = { error: e }; }
    if (await _demandeReconnexion(verdict)) {
      try { if (_delCid && window.tel && tel.settle) tel.settle(_delCid, "saved", false, { message: "reauth_requise", code: "reauth_requise" }); } catch (e) {}
      window._suppressionEnCours = false;
      return false;
    }
    // ⚠️ ASTRA-42 (2026-09-15) : « Compte supprimé » N'EST ANNONCÉ QUE SUR UN SUCCÈS
    // DÉFINITIF — `ok: true` ET `garantie: "barriere"`. La fonction distingue
    // désormais ses arrêts par un `code` (infrastructure absente, suppression
    // déjà en cours, écritures en vol, restes, compte Auth non supprimé après
    // purge…) et chacun a son message : une suppression non garantie ne se
    // présente plus comme un succès, ni comme un simple « réessaie ».
    // ⚠️ Sur une réponse non-2xx, le SDK rend `{ data: null, error: FunctionsHttpError }`
    // et le CORPS est dans `error.context` (une Response) : l'ancien code lisait
    // `verdict.data.restes` sur un 409 — toujours vide. On lit le corps.
    var corps = (verdict && verdict.data) || null;
    if (!corps && verdict && verdict.error && verdict.error.context && typeof verdict.error.context.json === "function") {
      try { corps = await verdict.error.context.json(); } catch (e) { corps = null; }
    }
    var okServeur = !!(verdict && !verdict.error && corps && corps.ok === true && corps.garantie === "barriere");
    // ⚠️ ASTRA-56 (2026-09-16) : `finalisation_refusee` = le compte Auth EST
    // parti et les données ont été purgées, mais le marqueur n'a pas pu être
    // finalisé par cette tentative. Ce n'est PAS un succès garanti (pas de
    // `garantie`), et ce n'est pas non plus « réessaie » : il n'y a plus de
    // compte pour réessayer. On ferme la session et le local, et on le DIT
    // tel quel, avec le contact.
    var compteFermeSansGarantie = !!(corps && corps.code === "finalisation_refusee" && corps.auth_supprimee === true);
    // LOT E : le verdict au pilotage. Le `code` serveur devient `rc` (settle
    // renomme message→detail, code→rc) — jamais le message, qui cite l'adresse
    // de contact. Une fermeture SANS garantie n'est pas un succès : elle sonne
    // comme un échec avec son code, pour être relue par un humain.
    try {
      if (_delCid && window.tel && tel.settle) {
        var _delCode = (corps && corps.code) || (verdict && verdict.error ? "sans_verdict" : "sans_code");
        tel.settle(_delCid, "saved", okServeur, okServeur ? null : { message: _delCode, code: _delCode });
        // Le succès purge `localStorage` (backlog compris) puis recharge : on
        // écoule tout de suite, en keepalive.
        if (tel.flush) tel.flush({ keepalive: true });
      }
    } catch (e) {}
    if (!okServeur && !compteFermeSansGarantie) {
      var code = (corps && corps.code) || "";
      var restes = (corps && (corps.restes || corps.echecs)) || [];
      try { if (typeof diagLog === "function") diagLog("suppression_compte KO " + (code || "sans code") + " " + (restes.length ? restes.slice(0, 5).join(" ") : String((verdict && verdict.error && verdict.error.message) || "sans verdict"))); } catch (e) {}
      // Le serveur dit quand les données sont DÉJÀ parties (reprise) : on ne
      // dit plus « rien n'a été supprimé » dans ce cas.
      var dejaPurgees = !!(corps && corps.donnees_purgees === true);
      var message;
      if (code === "infrastructure_absente") message = "⚠️ Suppression indisponible pour le moment : rien n'a été supprimé. Réessaie plus tard, ou écris à " + PASSIO_EDITEUR.email;
      else if (code === "deja_en_cours" || code === "jeton_perdu") message = "⏳ Une suppression est déjà en cours pour ce compte. Réessaie dans quelques minutes.";
      else if (code === "deja_supprimee") message = "Ce compte est déjà supprimé.";
      else if (code === "en_vol") message = dejaPurgees ? "⚠️ Tes données ont déjà été supprimées ; la fermeture du compte n'a pas pu se terminer cette fois. Réessaie." : "⚠️ Des opérations étaient encore en cours : rien n'a été supprimé. Réessaie.";
      else if (code === "auth_non_supprime") message = "⚠️ Tes données ont été supprimées, mais la fermeture du compte a échoué. Réessaie pour terminer, ou écris à " + PASSIO_EDITEUR.email;
      else message = dejaPurgees ? "⚠️ Tes données ont déjà été supprimées ; la fermeture du compte n'a pas pu se terminer cette fois. Réessaie, ou écris à " + PASSIO_EDITEUR.email : "⚠️ Suppression incomplète : ton compte n'a PAS été supprimé. Réessaie, ou écris à " + PASSIO_EDITEUR.email;
      toast(message);
      window._suppressionEnCours = false;
      return false;
    }
    if (compteFermeSansGarantie) {
      try { if (typeof diagLog === "function") diagLog("suppression_compte finalisation_refusee marqueur=" + String(corps.marqueur || "?") + " protection=" + String(corps.protection)); } catch (e) {}
    }
    try { await supa.auth.signOut(); } catch (e) {}
  }
  // Purge locale complète
  // ⚠️ `purgeAccountScopedData` D'ABORD (audit 2026-11-06) : elle seule baisse le verrou
  // `_accountPurged`. Sans lui, le `beforeunload` du rechargement annoncé plus bas
  // réécrivait les conversations (localStorage ET IndexedDB) du compte supprimé, lisibles
  // ensuite depuis l'onglet Messages par quiconque utilise le navigateur.
  try { await purgeAccountScopedData(); } catch (e) {}
  // La ligne serveur est déjà partie avec la purge du compte : reste le navigateur.
  await _retirerAbonnementPush({ navigateurSeul: true });
  discardPendingStateSave();
  try {
    Object.keys(localStorage)
      // Le jeton du SDK se nomme d'après le projet VISÉ (`sb-<ref>-auth-token`) :
      // par motif, jamais en dur — sinon un client qui vise le staging (SUP-04)
      // laisserait ici la session du staging intacte.
      .filter(function (k) { return k.indexOf("passio") !== -1 || /^sb-.+-auth-token$/.test(k); })
      .forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  // Conversations durables en IndexedDB : non couvertes par le nettoyage localStorage.
  try { if (typeof idbConvClear === "function") await Promise.resolve(idbConvClear()).catch(function () {}); } catch (e) {}
  try { if (typeof idbBrouillonsClear === "function") await Promise.resolve(idbBrouillonsClear()).catch(function () {}); } catch (e) {}
  try { sessionStorage.clear(); } catch (e) {}
  if (compteFermeSansGarantie) {
    toast("Ton compte est fermé et tes données supprimées, mais la confirmation finale n'a pas pu être enregistrée. Écris à " + PASSIO_EDITEUR.email + " si tu constates quoi que ce soit.");
    setTimeout(function () { location.reload(); }, 4000);
    return true;
  }
  toast("Compte supprimé. Au revoir");
  setTimeout(function () { location.reload(); }, 1500);
  return true;
}

// ═══════════════════════════════════════════════════════════════════════════
// TEXTES LÉGAUX — CGU, MENTIONS LÉGALES, POLITIQUE DE CONFIDENTIALITÉ
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LES TEXTES ET L'IDENTITÉ DE L'ÉDITEUR NE VIVENT PLUS ICI (2026-09-11) :
// ils sont dans `js/legal-textes.js`, chargé en <head> AVANT l'application.
// Raison : en production, ce bloc (dist/app/, 9 scripts) n'est injecté qu'APRÈS le code
// d'accès, et la LCEN (art. 1-1) impose des mentions légales lisibles par le
// PUBLIC — donc aussi par un visiteur sans code. L'écran du gate et ces trois
// modales rendent le MÊME corps de texte (`passioTexteMentionsLegales`,
// `passioTexteCGU`, `passioTextePolitique`) ; ici on ne pose que la modale,
// son titre et ses boutons. `PASSIO_EDITEUR`, `PASSIO_CGU_VERSION` et
// `PASSIO_CONFIDENTIALITE_VERSION` restent des globales, définies là-bas.
// Verrou : tests/e2e/access-gate.spec.js « les textes du gate sont ceux de
// l'application, à l'octet près ».

// Le cadre commun des trois modales légales : titre, corps défilant, boutons.
function _legalModale(titre, corps, boutons) {
  openModal(
    '<div class="modal-handle"></div>' +
    '<div class="modal-title">' + escapeHtml(titre) + '</div>' +
    '<nav class="legal-sommaire" aria-label="Sommaire" hidden></nav>' +
    '<div class="legal-corps" style="font-size:12.5px;color:var(--muted);line-height:1.65;max-height:55vh;overflow-y:auto;padding-right:4px;">' + corps + '</div>' +
    boutons
  );
  _legalSommaire();
}
// LOT-44 (audit UX/UI du 2026-11-10, TRA-C26) : 6 000 à 7 500 caractères dans une
// feuille de 600 px, sans sommaire. Le sommaire se construit À L'AFFICHAGE à
// partir des points numérotés (« 1. », « 2 bis. »…) — le TEXTE légal
// (js/legal-textes.js, seule source) n'est pas touché — ni même annoté : le corps
// de la fenêtre reste, à l'octet près, celui du rideau d'accès (access-gate).
// Rendu DOM : textContent.
function _legalSommaire() {
  try {
    var nav = document.querySelector(".modal .legal-sommaire, #modalContent .legal-sommaire");
    var corps = document.querySelector(".modal .legal-corps, #modalContent .legal-corps");
    if (!nav || !corps) return;
    var points = [];
    corps.querySelectorAll("p").forEach(function (p, i) {
      var t = p.querySelector("strong");
      var txt = t ? String(t.textContent || "").trim() : "";
      if (!/^\d+( bis| ter)?\.\s/.test(txt)) return;
      points.push({ p: p, txt: txt.replace(/\.$/, "") });
    });
    if (points.length < 3) return;
    points.forEach(function (x) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "legal-sommaire-lien";
      b.textContent = x.txt;
      b.addEventListener("click", function () { corps.scrollTop = x.p.offsetTop - corps.offsetTop; });
      nav.appendChild(b);
    });
    nav.hidden = false;
  } catch (e) { try { diagLog("legal_sommaire " + (e && e.message)); } catch (_) {} }
}

function openPrivacyPolicy() {
  _legalModale("Politique de confidentialité", passioTextePolitique(),
    '<button class="btn primary block" onclick="closeModal()" style="margin-top:14px;">J\'ai compris</button>');
}

// ---------------------------------------------------------------------------
// Conditions générales d'utilisation
// ---------------------------------------------------------------------------
function openTermsOfService() {
  _legalModale("Conditions générales d'utilisation", passioTexteCGU(),
    '<div style="display:flex;gap:8px;margin-top:14px;">' +
      '<button class="btn block" onclick="openLegalNotice()" style="flex:1;">Mentions légales</button>' +
      '<button class="btn primary block" onclick="closeModal()" style="flex:1;">J\'ai compris</button>' +
    '</div>');
}

// ---------------------------------------------------------------------------
// Mentions légales
// ---------------------------------------------------------------------------
function openLegalNotice() {
  _legalModale("Mentions légales", passioTexteMentionsLegales(),
    '<div style="display:flex;gap:8px;margin-top:14px;">' +
      '<button class="btn block" onclick="openCreditsPhotosPassions()" style="flex:1;">Crédits photos</button>' +
      '<button class="btn primary block" onclick="closeModal()" style="flex:1;">Fermer</button>' +
    '</div>');
}

// ---------------------------------------------------------------------------
// Crédits des photos des passions (2026-12-02) — data/passions-photos-credits.json,
// produit par scripts/passions-photos/telecharger.py. Chargé À LA DEMANDE (jamais
// au démarrage). Auteur et licence viennent de Wikimedia : texte d'un tiers,
// toujours échappé ; le lien est RECONSTRUIT ici depuis le nom de fichier.
// ---------------------------------------------------------------------------
function openCreditsPhotosPassions() {
  openModal('<div class="modal-handle"></div><div class="modal-title">Crédits photos</div>' +
    '<div id="creditsPhotosPassions" style="font-size:12.5px;color:var(--muted);">Chargement…</div>' +
    '<button class="btn primary block" onclick="openLegalNotice()" style="margin-top:14px;">Retour</button>');
  fetch("data/passions-photos-credits.json", { cache: "force-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      var cible = document.getElementById("creditsPhotosPassions");
      if (!cible) return;
      var photos = (d && d.photos) || {};
      var lignes = Object.keys(photos).map(function (id) {
        var c = photos[id] || [];
        var nom = String(c[0] || ""), libelle = id;
        try { var m = passionById(id); if (m && m.label && m.label !== "Passion") libelle = m.label; } catch (e) {}
        return { libelle: libelle, nom: nom, auteur: String(c[1] || ""), licence: String(c[2] || "") };
      }).sort(function (a, b) { return a.libelle.localeCompare(b.libelle, "fr"); });
      cible.innerHTML = '<p style="margin:0 0 10px;">Photos de Wikimedia Commons, sous licences libres. Une passion sans photo propre reprend celle de la passion plus générale.</p>' +
        lignes.map(function (l) {
          var lien = "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(l.nom.replace(/ /g, "_"));
          return '<div style="padding:6px 0;border-bottom:1px solid var(--border);"><strong style="color:var(--text);">' + escapeHtml(l.libelle) + '</strong> — ' +
            (l.auteur || l.licence ? escapeHtml(l.auteur || "auteur non précisé") + (l.licence ? ' · ' + escapeHtml(l.licence) : '') : 'auteur et licence indiqués sur la page source') +
            ' · <a href="' + safeUrlAttr(lien) + '" target="_blank" rel="noopener noreferrer">source</a></div>';
        }).join("");
    })
    .catch(function () {
      var cible = document.getElementById("creditsPhotosPassions");
      if (cible) cible.textContent = "Les crédits n'ont pas pu être chargés. Réessaie plus tard.";
    });
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".hamburger") && !e.target.closest(".dev-panel")) {
    $("#devPanel").classList.remove("active");
  }
});

// ======== ONBOARDING ========
let onbStepIdx = 0;
const onbSteps = ["splash", "age", "name", "passions"];
let selectedPassions = [];

function showOnbStep(name) {
  $$(".onb-step").forEach(s => s.classList.toggle("active", s.getAttribute("data-onb-step") === name));
}

// ── L'ÉTAPE « Comment t'appelles-tu ? » NE SE POSE PAS DEUX FOIS (2026-09-10) ──
//
// Mesuré en production, pas supposé : le seul compte créé depuis l'activation de
// « Confirm email » a sa ligne `profiles` 26 secondes après son compte auth, AVEC
// son nom ET sa passion — donc `signUp` lui a rendu une session et l'onboarding
// a continué. Ce chemin est vivant, et depuis que le nom est demandé au
// formulaire de création (2026-09-09), il fait poser la MÊME question deux fois
// d'affilée. On saute donc l'étape quand la réponse est déjà connue.
//
// ⚠️ LE SAUT VAUT DANS LES DEUX SENS. Sauter à l'aller seulement, c'est laisser
// le « ← Retour » de l'écran des passions ré-afficher l'étape qu'on vient
// d'éviter — une porte fermée dans un seul sens (piège maison).
function _onbEtapeASauter(nom) {
  // L'année a déjà été donnée au formulaire de création : elle n'est demandée qu'une fois.
  if (nom === "age") {
    const an = Number(typeof state !== "undefined" && state && state.user && state.user.birthYear);
    return Number.isInteger(an) && an >= 1900 && new Date().getFullYear() - an >= 18;
  }
  // Une seule autorité sur ce qu'est un nom valide : `nomCompteValide`.
  return nom === "name" && !!nomCompteValide((typeof state !== "undefined" && state && state.user && state.user.name) || "");
}

// ⚠️ SAUTER UNE ÉTAPE, C'EST SAUTER CE QU'ELLE PRÉPARAIT. `onbValidateName`
// peignait la grille des passions et rejouait le pré-remplissage de la première
// visite APRÈS son `onbNext()` : sans ce report, l'écran suivant s'ouvrirait VIDE
// — un défaut muet, que ni le parseur ni les gates ne peuvent voir.
function _onbPreparerEtape(nom) {
  if (nom !== "passions") return;
  try { renderPassionGrid(); } catch (e) {}
  try { if (window.PassioFirstRun) PassioFirstRun.prefiller(); } catch (e) {}
}

function onbNext() {
  onbStepIdx++;
  while (onbStepIdx < onbSteps.length && _onbEtapeASauter(onbSteps[onbStepIdx])) onbStepIdx++;
  if (onbStepIdx >= onbSteps.length) return onbFinish();
  showOnbStep(onbSteps[onbStepIdx]);
  _onbPreparerEtape(onbSteps[onbStepIdx]);
}

function onbPrev() {
  if (onbStepIdx === 0) return;
  onbStepIdx--;
  while (onbStepIdx > 0 && _onbEtapeASauter(onbSteps[onbStepIdx])) onbStepIdx--;
  showOnbStep(onbSteps[onbStepIdx]);
  _onbPreparerEtape(onbSteps[onbStepIdx]);
}

function onbValidateAge() {
  const val = parseInt($("#birthYear").value, 10);
  if (!val || val < 1900 || val > 2025) {
    toast("Année invalide", "info");
    return;
  }
  const currentYear = new Date().getFullYear();
  const age = currentYear - val;
  if (age < 18) {
    toast("PASSIO est réservé aux personnes majeures (18 ans et plus).", "info");
    return;
  }
  state.user.birthYear = val;
  state.user.isMinor = age < 18;
  onbNext();
}

function onbValidateName() {
  const v = $("#userName").value.trim();
  if (v.length < 2) { toast("Indique ton prénom."); return; }
  // CLI-01 : ce nom peut devenir le pseudo en base (`_uname`) ; la base refuse
  // ces caractères, et le refus emporterait tout l'enregistrement du profil.
  if (nomCompteCaracteresInterdits(v)) { toast("Ton nom d'utilisateur ne peut contenir ni guillemet droit, ni chevron, ni accent grave, ni barre oblique inverse."); return; }
  state.user.name = v;
  // La préparation de l'écran des passions (grille + pré-remplissage de la
  // première visite) vit dans `_onbPreparerEtape`, appelée par `onbNext` : elle
  // doit se faire AUSSI quand cette étape-ci est sautée, le nom étant déjà connu.
  onbNext();
}

// -------- AUTH STEP --------
let _authMode = "signin";
// Adresse dont la confirmation est en attente (voir onbResendConfirmation).
// ⚠️ Déclarée ICI, avant switchAuthTab qui la remet à zéro : un `let` n'est pas
// hissé comme une déclaration de fonction — plus bas dans le fichier, tout appel
// fait pendant l'évaluation du script la trouverait en zone morte temporelle.
let _pendingConfirmEmail = "";

// ── CAPTCHA anti-robots (Cloudflare Turnstile) ──────────────────────────────
//
// SEC-06 du go/no-go du 2026-09-11 : sans captcha, un script vide le quota
// d'e-mails d'authentification (150/h Supabase, 300/j Brevo) et rend
// l'inscription indisponible jusqu'à 24 h. Le serveur (Supabase → Authentication
// → Attack Protection → « Enable Captcha protection », secret Turnstile) refuse
// alors TOUT appel d'auth sans jeton : signup, connexion par mot de passe,
// mot de passe oublié, renvoi de lien — `captcha_failed`, 400.
//
// ⚠️ ORDRE D'ALLUMAGE : ① widget créé chez Cloudflare (hostname
// passio-app.netlify.app), ② la sitekey PUBLIQUE posée dans
// `PASSIO_TURNSTILE_SITEKEY` (app-08) et DÉPLOYÉE, ③ seulement alors le
// secret collé dans Supabase et l'interrupteur allumé. Allumer avant ② casse
// 100 % des inscriptions. Sitekey vide = captcha inactif côté client : aucun
// script chargé, aucun jeton envoyé — le client fonctionne AVANT comme APRÈS.
//
// ⚠️ UN JETON NE SERT QU'UNE FOIS : après chaque appel d'auth, réussi ou non,
// `captchaReinitialiser()` en redemande un. ⚠️ Les comptes de test ne passent
// pas par ici : `tests/e2e/compte-e2e.js` ouvre sa session par
// generate_link + verifyOtp (`/verify` n'est pas gardé par le captcha).
function captchaSitekey() {
  try { if (typeof window.PASSIO_TURNSTILE_SITEKEY === "string") return window.PASSIO_TURNSTILE_SITEKEY; } catch (e) {}
  return (typeof PASSIO_TURNSTILE_SITEKEY === "string") ? PASSIO_TURNSTILE_SITEKEY : "";
}
// Hôte de la page ∈ hôtes déclarés (ou sous-domaine d'un hôte déclaré).
function _captchaHoteAutorise() {
  try {
    const h = String(location.hostname || "").toLowerCase();
    const hotes = Array.isArray(window.PASSIO_TURNSTILE_HOTES) ? window.PASSIO_TURNSTILE_HOTES
      : (typeof PASSIO_TURNSTILE_HOTES !== "undefined" && Array.isArray(PASSIO_TURNSTILE_HOTES)) ? PASSIO_TURNSTILE_HOTES : [];
    return hotes.some(function (x) { x = String(x || "").toLowerCase(); return !!x && (h === x || h.endsWith("." + x)); });
  } catch (e) { return false; }
}
// Actif = une sitekey ET un hôte que Cloudflare connaît (voir
// `PASSIO_TURNSTILE_HOTES`, app-08). Un banc qui pose
// `window.PASSIO_TURNSTILE_SITEKEY` décide seul : c'est son faux widget qui répond.
function captchaActif() {
  try { if (typeof window.PASSIO_TURNSTILE_SITEKEY === "string") return window.PASSIO_TURNSTILE_SITEKEY.length > 0; } catch (e) {}
  return captchaSitekey().length > 0 && _captchaHoteAutorise();
}

let _captchaWidget = null;
let _captchaJetonCourant = "";
let _captchaScript = null;
let _captchaAttentes = [];
const CAPTCHA_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const CAPTCHA_ATTENTE_MS = 20000;

function _captchaChargerScript() {
  if (window.turnstile) return Promise.resolve();
  if (_captchaScript) return _captchaScript;
  _captchaScript = new Promise(function (res, rej) {
    const s = document.createElement("script");
    s.src = CAPTCHA_SCRIPT_URL;
    s.async = true;
    s.defer = true;
    s.onload = function () { res(); };
    s.onerror = function () { _captchaScript = null; rej(new Error("captcha: script indisponible")); };
    document.head.appendChild(s);
  });
  return _captchaScript;
}

function _captchaResoudreAttentes(jeton) {
  const a = _captchaAttentes;
  _captchaAttentes = [];
  a.forEach(function (f) { try { f(jeton); } catch (e) {} });
}

// Peint (ou remet à zéro) le widget dans #authCaptcha. Rend true si un widget
// est en place. Sans sitekey : ne charge rien, ne montre rien.
async function captchaPreparer() {
  if (!captchaActif()) return false;
  const box = document.getElementById("authCaptcha");
  if (!box) return false;
  try { await _captchaChargerScript(); } catch (e) { return false; }
  if (!window.turnstile) return false;
  box.style.display = "";
  if (_captchaWidget !== null) {
    try { turnstile.reset(_captchaWidget); } catch (e) {}
    _captchaJetonCourant = "";
    return true;
  }
  try {
    _captchaWidget = turnstile.render(box, {
      sitekey: captchaSitekey(),
      language: (window.PassioLangue && PassioLangue.courante() !== "fr") ? "auto" : "fr", // 🌐 js/i18n.js
      callback: function (t) { _captchaJetonCourant = t; _captchaResoudreAttentes(t); },
      "expired-callback": function () { _captchaJetonCourant = ""; },
      "error-callback": function () { _captchaJetonCourant = ""; },
    });
  } catch (e) { _captchaWidget = null; return false; }
  return true;
}

// Le jeton à joindre à un appel d'auth : `undefined` si le captcha est
// inactif (l'appel part comme avant), sinon le jeton — en attendant jusqu'à
// 20 s qu'il arrive (mode « Managed » : la personne a parfois une case à
// cocher). Chaîne vide = pas de jeton dans les temps ; le serveur refusera
// et `traduireRefusCaptcha` le dira en français.
async function captchaJeton() {
  if (!captchaActif()) return undefined;
  if (_captchaJetonCourant) return _captchaJetonCourant;
  if (_captchaWidget === null) await captchaPreparer();
  if (_captchaJetonCourant) return _captchaJetonCourant;
  if (_captchaWidget === null) return "";
  return new Promise(function (res) {
    let fin = null;
    const minuteur = setTimeout(function () {
      _captchaAttentes = _captchaAttentes.filter(function (f) { return f !== fin; });
      res("");
    }, CAPTCHA_ATTENTE_MS);
    fin = function (jeton) { clearTimeout(minuteur); res(jeton); };
    _captchaAttentes.push(fin);
  });
}

function captchaReinitialiser() {
  _captchaJetonCourant = "";
  if (_captchaWidget !== null && window.turnstile) { try { turnstile.reset(_captchaWidget); } catch (e) {} }
}

function traduireRefusCaptcha(m) {
  m = String(m || "");
  if (/captcha/i.test(m)) return "La vérification anti-robots a échoué. Recharge la page puis réessaie.";
  // ENT-C18 (audit UX/UI du 2026-11-10) : une erreur RENDUE par le SDK (et non
  // levée) passait par cette chaîne, qui ne reconnaissait pas l'échec réseau :
  // « Failed to fetch » (Chromium), « Load failed » (WebKit), « NetworkError »
  // (Firefox) s'affichaient en anglais.
  // (2026-11-21) Par `messagePanneAuth`, qui LIT `navigator.onLine` : cette
  // ligne rendait « Pas de connexion internet » à tout échec réseau, appareil
  // en ligne compris. Ses trois appelants passent par `messagePanneAuth`
  // d'abord, mais rien n'y oblige le quatrième.
  if (/failed to fetch|load failed|networkerror|network request failed/i.test(m)) return messagePanneAuth("reseau");
  return m;
}

// ENT-C18 : hors ligne, on le dit AVANT l'envoi — jamais « mot de passe
// incorrect » ni un message anglais pour une absence de réseau.
const AUTH_HORS_LIGNE = "Pas de connexion internet — réessaie quand tu es en ligne.";
function authHorsLigne() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) { _showAuthMsg(AUTH_HORS_LIGNE, "error"); return true; }
  return false;
}

// PANNES D'AUTHENTIFICATION (2026-11-21) — une panne n'est pas un refus : la
// personne n'a rien fait de travers, et le message brut du serveur (anglais,
// « {} », parfois une adresse) ne lui dit ni quoi ni par où sortir. Les textes
// sont choisis par `messagePanneAuth` sur le code de `rcRefusAuth`, ou par
// `messageExceptionAuth` sur celui de `rcExceptionAuth`.
// ⚠️ « PAS DE CONNEXION INTERNET » NE SE DIT QU'À UN APPAREIL QUI SE DIT HORS
// LIGNE. `authHorsLigne()` sort AVANT tout appel quand `navigator.onLine` est
// faux : une requête « jamais arrivée » vient donc presque toujours d'un
// appareil qui se croyait EN LIGNE, et c'est la SEULE forme que prend une
// passerelle en panne (page d'erreur sans en-têtes CORS : le navigateur la rend
// illisible, le SDK rend statut 0). Affirmer « pas de connexion » envoyait la
// personne vérifier un Wi-Fi qui marche. Ce texte-ci est vrai dans les deux cas.
const AUTH_INJOIGNABLE = "Impossible de joindre PASSIO pour l'instant. Vérifie ta connexion, puis réessaie dans un instant.";
const AUTH_SERVICE_KO = "Le service de connexion ne répond pas pour l'instant. Réessaie dans quelques minutes — rien n'est perdu.";
// ⚠️ « PLUS BAS », JAMAIS « AU-DESSUS » : `#authGoogleBtn` est SOUS `#authMsg`
// dans les deux onglets (index.html ; le bloc de renvoi et la case de
// consentement peuvent s'intercaler, d'où « un peu »). Le 20/11, « ci-dessus »
// désignait déjà un bouton qui était ailleurs.
// ⚠️ AUCUNE DURÉE : un e-mail qui ne part pas, c'est le relais ou son quota du
// jour — des heures, pas des minutes — et le texte n'en sait rien. Google est
// la sortie parce que ce chemin n'envoie aucun e-mail.
const AUTH_ENVOI_KO = "L'e-mail n'a pas pu partir pour l'instant. Réessaie plus tard, ou passe par « Continuer avec Google », un peu plus bas : ce chemin n'a pas besoin d'e-mail.";
// ⚠️ SUR « MOT DE PASSE OUBLIÉ ? », GOOGLE N'EST UNE SORTIE QUE SOUS CONDITION.
// La personne a DÉJÀ un compte, à une adresse donnée. Google ouvre le compte
// qui porte l'adresse Google — et le CRÉE s'il n'existe pas (leçon AUTH-03,
// `onbGoogleAuth`) : dire « passe par Google » sans condition envoyait vers un
// second compte, vide, quiconque s'est inscrit avec une autre adresse (mesuré
// le 21/11 : 4 comptes e-mail sur 12 sont hors Gmail). À l'inscription, la
// forme sans condition reste juste : aucun compte n'existe encore.
const AUTH_ENVOI_KO_RECUP = "L'e-mail n'a pas pu partir pour l'instant. Réessaie plus tard. Si ton compte PASSIO porte ton adresse Google, « Continuer avec Google », un peu plus bas, y entre sans e-mail.";
// ⚠️ PAS POUR LE FORMULAIRE DE NOUVEAU MOT DE PASSE : recharger pendant qu'il
// est affiché condamne un lien à usage unique (`_showPasswordRecoveryUI`).
const AUTH_IMPREVU = "Ça n'a pas abouti de notre côté. Recharge la page, puis réessaie.";

// LOT E (2026-09-18) : la RAISON d'un refus d'authentification, en code fermé,
// pour le pilotage. Déduite du message/code GoTrue SANS jamais recopier le
// message (il peut citer l'adresse saisie). Ordre : du plus spécifique au plus
// général — « captcha » avant tout (il peut accompagner n'importe quel refus).
//   captcha · sdk · reseau · envoi · serveur · banni · non_confirme · deja_utilise · quota · mdp · autre
// (2026-11-21) LE STATUT SE LIT AVANT LE TEXTE, juste après « captcha ». Le SDK
// embarqué (js/vendor/supabase-js-2.116.0.js) REND dans `{ error }`, sans la
// lever, une `AuthRetryableFetchError` de statut 0 quand aucune réponse lisible
// n'est revenue (requête jamais arrivée, réponse bloquée par le navigateur, ou
// 2xx qui n'est pas du JSON), et du statut HTTP pour 500…504 et 520…530 — son
// message est alors celui du corps de la réponse. Sans cette lecture, une panne
// du service tombait en « autre », et un 5xx dont le texte cite « password » en
// « mdp ».
//   · sdk    : le SDK n'a PAS pu se charger (`window._supaReal` faux). `supa`
//     est alors le client de repli (app-08), qui répond « Supabase non
//     disponible » à toute porte SANS qu'aucune requête parte : le crochet
//     réseau ne voit rien, et ce code est la seule trace de l'impasse « plus
//     personne ne peut entrer ». `ensureSupabase` garde sa promesse rejetée :
//     seul un rechargement remet le SDK. Lu sur l'ÉTAT, pas sur le texte du
//     repli, qui peut changer sans prévenir ;
//   · reseau : statut 0, ou pas de statut et un message d'échec réseau. Ce
//     n'est PAS « l'appareil est hors ligne » (`authHorsLigne()` l'a déjà
//     écarté) : coupure locale OU service injoignable ;
//   · envoi  : 5xx ET « Error sending … » — GoTrue n'a pas pu remettre l'e-mail
//     au relais (« Error sending confirmation email », « … confirmation mail »
//     selon la version, « Error sending recovery email ») ;
//   · serveur : tout autre 5xx — et toute réponse ILLISIBLE hors de la liste
//     ci-dessus : le SDK rend alors une `AuthUnknownError` SANS statut (page
//     HTML d'un pare-feu en 403 ou 429, 5xx hors liste comme 540), dont le
//     message est l'erreur d'analyse, en anglais. Sur ces portes, le SDK ne
//     fabrique cette classe que là.
function rcRefusAuth(error) {
  var m = String((error && error.message) || "");
  var c = String((error && error.code) || "");
  var st = (error && typeof error.status === "number") ? error.status : null;
  if (/captcha/i.test(m) || /captcha/i.test(c)) return "captcha";
  if (typeof window !== "undefined" && !window._supaReal) return "sdk";
  if (st === 0 || (st === null && estEchecReseau(error))) return "reseau";
  if (st !== null && st >= 500 && /error sending/i.test(m)) return "envoi";
  if (st !== null && st >= 500) return "serveur";
  if (error && error.name === "AuthUnknownError") return "serveur";
  if (/banned/i.test(m) || c === "user_banned") return "banni";
  if (/not confirmed/i.test(m) || c === "email_not_confirmed") return "non_confirme";
  if (/already registered|already exists/i.test(m) || c === "user_already_exists") return "deja_utilise";
  if (/rate limit|too many|security purposes/i.test(m) || /rate_limit/.test(c)) return "quota";
  if (/invalid login|password/i.test(m) || c === "invalid_credentials" || c === "weak_password") return "mdp";
  return "autre";
}

// Le message d'une PANNE lue par `rcRefusAuth`, ou `null` quand le code n'en
// est pas une : l'appelant garde alors sa propre traduction du refus.
// `porte` (facultative) : la sortie nommée dépend de l'endroit d'où l'on parle.
//   · « recover » : Google sous condition (voir `AUTH_ENVOI_KO_RECUP`) ;
//   · « google »  : on ne propose pas Google à qui vient de le toucher ;
//   · « sdk »     : « Recharge la page » est ici la VRAIE sortie — le SDK ne se
//     recharge pas tout seul. Aucune porte qui passe par ici n'est le formulaire
//     de nouveau mot de passe, où recharger condamne le lien (`AUTH_IMPREVU`).
function messagePanneAuth(rc, porte) {
  if (rc === "sdk") return AUTH_IMPREVU;
  if (rc === "serveur") return AUTH_SERVICE_KO;
  if (rc === "envoi") return porte === "recover" ? AUTH_ENVOI_KO_RECUP : (porte === "google" ? AUTH_SERVICE_KO : AUTH_ENVOI_KO);
  if (rc === "reseau") return (typeof navigator !== "undefined" && navigator.onLine === false) ? AUTH_HORS_LIGNE : AUTH_INJOIGNABLE;
  return null;
}

// Le message d'une EXCEPTION, sur le code rendu par `signalerExceptionAuth`.
// Une coupure levée suit la même règle qu'une coupure rendue : « pas de
// connexion internet » seulement si l'appareil se dit hors ligne.
function messageExceptionAuth(rcEx) {
  return rcEx === "reseau" ? messagePanneAuth("reseau") : AUTH_IMPREVU;
}

// ⚠️ UNE PANNE DOIT ÊTRE LUE, PAS SEULEMENT ÉCRITE (2026-11-21). Mesuré aux
// hauteurs utiles d'un iPhone sous Safari : après « Créer mon compte », tout en
// bas du formulaire de création, `#authMsg` est à −165…−87 px sur 390 × 664 et
// à −338…−245 px sur 320 × 568 — AU-DESSUS de l'écran, et « Continuer avec
// Google » avec lui sur le plus petit. Le texte de panne et la sortie qu'il
// nomme n'auraient été lus par personne. On cale donc le message en haut
// (`block: "start"`, la règle de `_showResendConfirmation`) : il se lit, et
// Google est dessous, sur le même écran.
// Le renvoi du lien l'emploie aussi : par le lien du BAS, à 320 × 568, le haut
// du message sortait de l'écran (−20 px). « Mot de passe oublié ? » garde
// `_showAuthMsg` : mesuré aux deux tailles, son message reste entier à l'écran
// (haut à 145 px au plus serré) — on n'y ajoute pas un geste que rien n'éprouve.
function _showPanneAuth(texte) {
  _showAuthMsg(texte, "error");
  try {
    var el = document.getElementById("authMsg");
    if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
  } catch (e) {}
}

// Une EXCEPTION levée sur un chemin d'authentification (2026-11-21), en code
// fermé :   reseau · code · autre
// ⚠️ LE RÉSEAU SE TESTE EN PREMIER : un `fetch` coupé est un TypeError
// (« Failed to fetch ») — le classer par son nom en ferait un défaut de code.
// Jamais le message ni la pile : ils peuvent citer une adresse.
function rcExceptionAuth(e) {
  if (estEchecReseau(e)) return "reseau";
  var n = e && e.name;
  if (n === "TypeError" || n === "ReferenceError" || n === "RangeError" || n === "SyntaxError") return "code";
  return "autre";
}

// Les portes d'où une exception d'authentification peut partir. Liste FERMÉE :
// `_authMode` reçoit ce que `switchAuthTab` reçoit, et une valeur de forme libre
// voyagerait telle quelle jusqu'au pilotage (leçon du code de lien refusé, 20/11).
const PORTES_EXCEPTION_AUTH = ["signin", "signup", "recover", "reset", "google", "apple", "resend"];

// Le SEUL point d'émission d'une exception d'authentification :
// `auth_exception { kind, rc }`. Les `catch` de ces portes n'émettaient rien et
// répondaient « pas de connexion internet » à tout, défaut de code compris.
// Rend `rc`, pour que l'appelant choisisse un message VRAI.
// ⚠️ PAS DE CATCH MUET SUR UN CHEMIN CRITIQUE : hors réseau, l'exception s'écrit
// dans la console — c'est un défaut à corriger, pas une coupure à attendre.
function signalerExceptionAuth(kind, e) {
  var rc = rcExceptionAuth(e);
  var porte = PORTES_EXCEPTION_AUTH.indexOf(kind) !== -1 ? kind : "autre";
  try { window.tel && tel.action("auth_exception", { kind: porte, rc: rc }); } catch (e2) {}
  if (rc !== "reseau") { try { console.warn("auth (" + porte + "):", e); } catch (e3) {} }
  return rc;
}

function switchAuthTab(mode) {
  _authMode = mode;
  try { _majBoutonApple(); } catch (e) {}
  document.getElementById("authTabSignin").classList.toggle("active", mode === "signin");
  document.getElementById("authTabSignup").classList.toggle("active", mode === "signup");
  // ENT-C11 : les deux onglets se disent onglets (role=tab) et disent lequel est choisi.
  document.getElementById("authTabSignin").setAttribute("aria-selected", mode === "signin" ? "true" : "false");
  document.getElementById("authTabSignup").setAttribute("aria-selected", mode === "signup" ? "true" : "false");
  // (Plus de champ « Confirmer le mot de passe » depuis le 2026-11-20 : voir index.html.)
  // Nom public : demandé UNIQUEMENT à la création (voir nomCompteValide plus bas).
  // ⚠️ Ici `""` et pas `"flex"` : `label.field` est `display:block` en CSS et
  // c'est exactement la mise en page voulue (libellé, champ, aide en dessous) —
  // la case de consentement, elle, a besoin d'une rangée, d'où son cas à part.
  const nameWrap = document.getElementById("authNameWrap");
  if (nameWrap) nameWrap.style.display = mode === "signup" ? "" : "none";
  const handleWrap = document.getElementById("authHandleWrap");
  if (handleWrap) handleWrap.style.display = mode === "signup" ? "" : "none";
  erreurIdentifiantInscription("");
  const anneeWrap = document.getElementById("authBirthYearWrap");
  if (anneeWrap) anneeWrap.style.display = mode === "signup" ? "" : "none";
  // ⚠️ `flex`, PAS `""` : `label.field` est `display:block` en CSS, et la case
  // de consentement a besoin d'une rangée (case + texte). Rendre la main au CSS
  // remettrait le texte SOUS la case, sur toute la largeur.
  const consentWrap = document.getElementById("authConsentWrap");
  if (consentWrap) consentWrap.style.display = mode === "signup" ? "flex" : "none";
  // L'écho du refus ne survit pas à une bascule d'onglet : en connexion la case
  // n'est même plus à l'écran, un refus orphelin y désignerait le vide.
  if (typeof _majRefusConsentement === "function") _majRefusConsentement(false);
  // Art. 13 RGPD : le responsable du traitement, nommé là où les données sont
  // recueillies (ASTRA-09). Texte unique, tenu par js/legal-textes.js.
  // Invitation en attente (app-06) : la création de compte DIT qu'elle fera
  // suivre l'invitant — on ne fait suivre personne sans l'avoir annoncé.
  if (typeof majInvitationAuth === "function") majInvitationAuth(mode);
  const resp = document.getElementById("authResponsable");
  if (resp) {
    resp.textContent = (typeof passioLigneResponsable === "function") ? passioLigneResponsable() : "";
    resp.style.display = mode === "signup" && resp.textContent ? "" : "none";
  }
  // ── AIDE AU CHOIX DU MOT DE PASSE — à l’écran UNIQUEMENT à la création ──
  // En connexion il n’y a rien à choisir, et un compte créé avant le passage à
  // 8 caractères (2026-09-13) a le droit d’entrer avec le sien.
  const pwdHint = document.getElementById("authPwdHint");
  if (pwdHint) pwdHint.style.display = mode === "signup" ? "block" : "none";
  [["authPassword", "current-password"]].forEach(function (paire) {
    const el = document.getElementById(paire[0]);
    if (!el) return;
    // ⚠️ Le `minlength` SUIT `MOT_DE_PASSE_MIN`, seule source du nombre. Posé
    // en connexion, il barrerait un ancien mot de passe de 6 caractères,
    // parfaitement valide côté serveur.
    if (mode === "signup") el.setAttribute("minlength", String(MOT_DE_PASSE_MIN));
    else el.removeAttribute("minlength");
    // ⚠️ C’EST `autocomplete` QUI FAIT APPARAÎTRE « Mot de passe fort » du
    // trousseau iOS / du gestionnaire du navigateur. Le champ était figé sur
    // `current-password` : en création, le trousseau se taisait et chacun
    // devait inventer son mot de passe tout seul — la cause silencieuse du
    // refus « mot de passe déjà fuité ». Le sens du champ change avec l’onglet.
    el.setAttribute("autocomplete", mode === "signup" ? "new-password" : paire[1]);
  });
  majAideMotDePasse();
  document.getElementById("authSubmitBtn").textContent = mode === "signin" ? "Se connecter" : "Créer mon compte";
  // ⚠️ LE SÉPARATEUR NOMME CE QU'IL Y A EN DESSOUS. Google est désormais le
  // PREMIER chemin de l'écran (2026-09-19, geste de capacité : un compte Google
  // ne consomme aucun des 300 e-mails/jour de Brevo, seul plafond d'acquisition
  // de PASSIO). Un « ou » nu laisserait croire qu'il n'y a rien d'autre, et le
  // formulaire commence par un champ « Nom d'utilisateur » qui ne dit pas de
  // quoi il est le début.
  const gou = document.getElementById("authGoogleOu");
  if (gou) gou.textContent = mode === "signup" ? "ou inscris-toi avec ton e-mail" : "ou connecte-toi avec ton e-mail";
  // "Mot de passe oublié ?" pertinent uniquement en connexion
  const forgot = document.getElementById("authForgotLink");
  if (forgot) forgot.style.display = mode === "signin" ? "" : "none";
  // La proposition d'installation n'appartient qu'au message « Compte créé ! »
  // (`proposerInstallationInscription`, app-09) : toute bascule la retire.
  const installTop = document.getElementById("authInstallTop");
  if (installTop) installTop.style.display = "none";
  const msg = document.getElementById("authMsg");
  msg.className = "onb-auth-msg";
  msg.textContent = "";
  // ⚠️ Remise à zéro de l'écran : le lien de renvoi ne survit pas à un
  // changement d'onglet. Les appelants qui basculent PUIS proposent le renvoi
  // (onbDoAuth) doivent donc appeler _showResendConfirmation APRÈS switchAuthTab.
  _showResendConfirmation("");
  // Le widget anti-robots se peint (ou se remet à zéro) à chaque affichage de l'écran.
  try { captchaPreparer(); } catch (e) {}
}

// ── Mot de passe oublié : envoie un e-mail de réinitialisation Supabase ──
async function onbForgotPassword() {
  const email = (document.getElementById("authEmail")?.value || "").trim();
  if (!email || !email.includes("@")) {
    _showAuthMsg("Entre ton adresse e-mail ci-dessus, puis reclique sur « Mot de passe oublié ».", "error");
    return;
  }
  if (authHorsLigne()) return;
  try {
    const captchaToken = await captchaJeton();
    const { error } = await supa.auth.resetPasswordForEmail(email, Object.assign({ redirectTo: window.location.origin + window.location.pathname }, captchaToken !== undefined ? { captchaToken } : {}));
    captchaReinitialiser();
    // (2026-11-21) La demande et son issue, jamais l'adresse. Cette porte
    // n'émettait rien : son seul effet mesuré était la requête elle-même.
    if (error) {
      const rc = rcRefusAuth(error);
      try { window.tel && tel.action("password_reset_requested", { ok: false, rc: rc }); } catch (e) {}
      // Une panne a son message et sa sortie ; un refus garde sa traduction.
      _showAuthMsg(messagePanneAuth(rc, "recover") || traduireRefusCaptcha(error.message || "Échec de l'envoi."), "error");
      return;
    }
    try { window.tel && tel.action("password_reset_requested", { ok: true }); } catch (e) {}
    _showAuthMsg("📧 E-mail de réinitialisation envoyé. Vérifie ta boîte (et les spams).", "success");
  } catch (e) {
    // « Pas de connexion internet » n'est vrai que pour un appareil hors ligne :
    // un défaut de code le disait aussi, et renvoyait la personne vérifier son Wi-Fi.
    const rcEx = signalerExceptionAuth("recover", e);
    _showAuthMsg(messageExceptionAuth(rcEx), "error");
  }
}

// ── Confirmation d'e-mail : renvoyer le lien ────────────────────────────────
//
// Depuis l'activation de « Confirm email » (SMTP Brevo, 2026-08-30), `signUp`
// ne rend PLUS de session : le compte existe mais reste inutilisable tant que
// l'adresse n'est pas confirmée. Sans ce renvoi, un lien non reçu (spam, boîte
// pleine, lien expiré au bout de 24 h) enferme la personne : l'inscription
// répond « cet e-mail est déjà utilisé », la connexion « confirme ton e-mail »,
// et aucun des deux écrans n'offrait de sortie.
//
// L'adresse est mémorisée par _showResendConfirmation pour que le lien reste
// utilisable après un changement d'onglet piloté par le code, mais la valeur
// SAISIE prime toujours : on renvoie là où la personne regarde.
// `sansAdresse` (2026-11-20) : montrer la sortie sans adresse connue — un lien
// refusé ne dit pas à qui il était destiné. `onbResendConfirmation` lit alors
// l'adresse saisie, et demande de la saisir si le champ est vide.
function _showResendConfirmation(email, sansAdresse) {
  _pendingConfirmEmail = String(email || "").trim();
  const actif = !!_pendingConfirmEmail || sansAdresse === true;
  const el = document.getElementById("authResendLink");
  if (el) el.style.display = actif ? "" : "none";
  // ⚠️ LA SORTIE DOIT ÊTRE SOUS LES YEUX, PAS SEULEMENT DANS LE DOM
  // (2026-09-18). Le lien du bas est mesuré à 647–669 px sur un iPhone 12 de
  // 664 px de haut, captcha ÉTEINT — déjà à cheval sur le pli — et le widget
  // Turnstile de la production l'enfonce à 724–746 px : entièrement hors écran. Le refus s'écrivait donc en
  // haut et sa seule sortie hors de l'écran — « je n'arrive pas à cliquer sur
  // l'encadré pour confirmer mon adresse mail ». Le bloc #authResendTop est
  // posé JUSTE SOUS le message : même endroit que le refus, même regard.
  const haut = document.getElementById("authResendTop");
  if (haut) haut.style.display = actif ? "block" : "none";
  // Sans adresse connue (lien refusé), le texte fixe « Ton compte attend que tu
  // ouvres le lien » peut être FAUX : le message au-dessus dit les cas, seul le
  // bouton reste. Toute autre ouverture le rétablit.
  const hautTexte = haut ? haut.querySelector("p") : null;
  if (hautTexte) hautTexte.style.display = sansAdresse === true ? "none" : "";
  // Et on l'amène à l'écran quand le formulaire est déjà défilé : `switchAuthTab`
  // appelle cette fonction avec "" à chaque bascule, donc jamais sur ce chemin.
  // ⚠️ ON CALE LE MESSAGE EN HAUT (`block: "start"` sur #authMsg), pas le bloc au
  // centre : centré, le bloc renvoyait « Se connecter » 18 px sous le pli avec
  // le captcha (mesuré par audit-passio, 634–682 px pour 664) — on aurait
  // appliqué au bouton le défaut qu'on venait de corriger pour le lien. Calé en
  // haut, message + sortie + champs + captcha + bouton tiennent sur un écran.
  if (actif && haut) {
    try {
      setTimeout(function () {
        var cible = document.getElementById("authMsg") || haut;
        cible.scrollIntoView({ block: "start", behavior: "smooth" });
      }, 0);
    } catch (e) {}
  }
}

async function onbResendConfirmation() {
  const saisi = (document.getElementById("authEmail")?.value || "").trim();
  const email = saisi || _pendingConfirmEmail;
  if (!email || !email.includes("@")) {
    // ⚠️ PAS « ci-dessus » (2026-11-20) : le bouton du haut (#authResendTop) est
    // AU-DESSUS du champ. On nomme le champ, et on l'amène sous le doigt — la
    // personne vient de demander l'envoi, le clavier est ce qu'elle attend.
    _showAuthMsg("Entre ton adresse dans le champ « Adresse e-mail », puis touche à nouveau « Renvoyer ».", "error");
    try {
      const champ = document.getElementById("authEmail");
      if (champ) { champ.focus(); champ.scrollIntoView({ block: "center", behavior: "smooth" }); }
    } catch (e) {}
    return;
  }
  if (authHorsLigne()) return;
  try {
    // Absent du client de repli hors ligne comme des SDK antérieurs à 2.7 :
    // le dire, plutôt que de lever un TypeError avalé en « erreur réseau ».
    if (!supa || !supa.auth || typeof supa.auth.resend !== "function") {
      _showAuthMsg("Renvoi indisponible pour l'instant. Réessaie dans un moment.", "error");
      return;
    }
    const captchaToken = await captchaJeton();
    const { error } = await supa.auth.resend(Object.assign({ type: "signup", email }, captchaToken !== undefined ? { options: { captchaToken } } : {}));
    captchaReinitialiser();
    // LOT E : le renvoi et son issue (`ok`), jamais l'adresse.
    try { window.tel && tel.action("confirmation_resent", { ok: !error }); } catch (e) {}
    if (error) {
      let m = traduireRefusCaptcha(error.message || "Échec de l'envoi.");
      // Supabase impose un délai minimal entre deux envois (anti-abus) : le
      // message brut est en anglais et cite des secondes, on le rend lisible.
      if (/security purposes|rate limit|too many/i.test(m)) m = "Un e-mail vient déjà d'être envoyé. Patiente une minute avant de réessayer.";
      // (2026-11-21) Ce renvoi EST la sortie promise par « un refus montre
      // toujours sa sortie » : en panne, il affichait de l'anglais ou « {} ».
      const panne = messagePanneAuth(rcRefusAuth(error));
      if (panne) _showPanneAuth(panne); else _showAuthMsg(m, "error");
      return;
    }
    // Supabase ne dit JAMAIS si l'adresse existe ou est déjà confirmée
    // (anti-énumération) : le message ne doit rien affirmer de plus que l'envoi.
    if (window.PassioFirstRun) PassioFirstRun.noterConfirmationDiscussion();
    _showAuthMsg("📧 Si ce compte attend une confirmation, le lien vient d'être renvoyé. Pense aux spams.", "success");
  } catch (e) {
    // `confirmation_resent {ok:false}` reste émis TEL QUEL (une ligne par
    // tentative, forme inchangée) ; `auth_exception` dit en plus si c'était une
    // coupure ou un défaut.
    try { window.tel && tel.action("confirmation_resent", { ok: false }); } catch (e2) {}
    const rcEx = signalerExceptionAuth("resend", e);
    _showPanneAuth(messageExceptionAuth(rcEx));
  }
}

// ── Connexion Google (OAuth) : redirige vers Google puis revient sur l'app ──
// Nécessite le provider Google activé dans le Dashboard Supabase (Authentication
// → Providers → Google). Le retour est géré par onAuthStateChange (boot, app-08)
// qui voit le flag passio_oauth_pending et finalise l'entrée dans l'app.
// ⚠️ UN REFUS DOIT DÉSIGNER QUELQUE CHOSE QU'ON PEUT ATTEINDRE (2026-09-19).
// Depuis que le bouton Google est passé EN TÊTE de l'écran, la case de
// consentement qu'il exige est PLUS BAS que lui — sur un téléphone, souvent hors
// champ. Le message « accepte les conditions » désignerait alors un élément
// invisible : très exactement le défaut refermé le 2026-09-18 sur le renvoi de
// confirmation, déplacé d'un cran. On amène donc la case sous les yeux.
// (2026-11-09) La case est désormais JUSTE AU-DESSUS de Google (index.html) : ce
// refus devient un filet — Google touché sans cocher, ou « Créer mon compte » en
// bas du formulaire, d'où la case est maintenant HORS champ, vers le haut.
// ⚠️ LES DEUX GARDES L'APPELLENT — `onbGoogleAuth` ET `onbDoAuth` portent le même
// refus mot pour mot. Posée à une seule porte, l'autre l'aurait oubliée (faute
// déjà payée par `quickCreateProfile` et le Studio sur le plafond de passions).
// ⚠️ `block: "center"` et non `"start"` : la case tient sur une ligne au milieu du
// formulaire — la caler en haut sortirait le message d'erreur de l'écran (leçon
// INVERSE de `#authMsg`, qui se cale en haut parce que c'est LUI qu'il faut voir).
// ⚠️ ET LE REFUS SE PRONONCE AUSSI *À CÔTÉ DE LA CASE*, PAS SEULEMENT EN HAUT.
// Amener la case sous les yeux ÉLOIGNE mécaniquement `#authMsg` : une fois la
// page défilée, on ne voyait plus qu'un halo violet sur une case, puis plus rien
// du tout — le motif était resté en haut, hors champ. Le geste censé réparer le
// défaut du 18/09 le reproduisait donc en miroir : la cible devient visible, le
// refus cesse de l'être. Avec l'écho, la position du défilement n'a plus besoin
// d'être parfaite pour que le refus reste lisible — c'est ce qui rend le lot
// robuste plutôt que réglé au pixel. Même patron que `#authPwdRefus` (2026-09-16).
const CONSENT_REFUS_TXT = "Coche cette case pour continuer : elle vaut acceptation des conditions générales et de la politique de confidentialité.";

function _majRefusConsentement(afficher) {
  const ligne = document.getElementById("authConsentRefus");
  if (!ligne) return;
  ligne.textContent = afficher ? CONSENT_REFUS_TXT : "";
  ligne.style.display = afficher ? "block" : "none";
  ligne.style.visibility = "";
}

function _amenerConsentementAuxYeux() {
  const wrap = document.getElementById("authConsentWrap");
  if (!wrap || wrap.style.display === "none") return;
  // L'écho AVANT le défilement : il change la hauteur du bloc, donc le poser
  // après ferait viser une géométrie périmée.
  _majRefusConsentement(true);
  try { wrap.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { try { wrap.scrollIntoView(); } catch (_) {} }
  // Un halo bref : le refus s'écrit EN HAUT, la case est au MILIEU — sans repère
  // visuel, on lit le message puis on cherche ce qu'il désigne.
  wrap.style.transition = "box-shadow 240ms ease";
  wrap.style.boxShadow = "0 0 0 3px var(--accent)";
  setTimeout(function () { try { wrap.style.boxShadow = ""; } catch (e) {} }, 1600);
  // Cocher efface le refus : répondre, c'est répondre (règle du 2026-09-16, où
  // c'était « retaper »). Écouteur posé une seule fois.
  const boite = document.getElementById("authConsent");
  if (boite && !boite._refusBranche) {
    boite._refusBranche = true;
    // ⚠️ COCHER NE FAIT RIEN SAUTER (2026-11-09). L'écho vit désormais ENTRE la
    // case et Google : l'effondrer remontait Google de 56 à 74 px sous le doigt,
    // et le toucher suivant tombait sur « Nom d'utilisateur ». On le rend
    // invisible en gardant sa place ; `_majRefusConsentement` (bascule d'onglet,
    // nouveau refus) le replie ou le remontre pour de bon.
    boite.addEventListener("change", function () {
      if (!boite.checked) return;
      const ligne = document.getElementById("authConsentRefus");
      if (ligne && ligne.style.display !== "none") ligne.style.visibility = "hidden";
    });
  }
}

async function onbGoogleAuth() {
  // Le bouton Google est unique pour les deux modes : en création de compte, il
  // forme le même contrat que le formulaire, donc il exige le même accord. En
  // connexion, le compte existe déjà et rien n'est redemandé.
  if (_authMode === "signup" && !document.getElementById("authConsent")?.checked) {
    _showAuthMsg("Pour créer ton compte, accepte les conditions générales et la politique de confidentialité.", "error");
    _amenerConsentementAuxYeux();
    return;
  }
  // ⚠️ L'INSTANT DE L'ACCORD SE PREND ICI, une seule fois : c'est le moment où
  // la personne a coché, pas celui où le serveur répond. Il part ensuite dans
  // `user_metadata` ET dans l'état local — les deux doivent porter la MÊME
  // valeur, sinon la trace serveur et la trace locale se contrediraient.
  const _cguAccepteA = new Date().toISOString();
  if (authHorsLigne()) return;
  // Entonnoir d'inscription (2026-12-01) : le départ vers Google quitte la page
  // et n'émet pas `auth_submitted` ; sans ce signal, un tiers des comptes
  // naissaient hors de toute mesure. Envoi IMMÉDIAT en keepalive, comme `signin_ok` :
  // iOS coupe les requêtes en vol avant le `pagehide` (contre-revue P3).
  try { if (window.tel) { tel.action("auth_google_started", { kind: _authMode === "signup" ? "signup" : "signin" }); if (tel.flush) tel.flush({ keepalive: true }); } } catch (e) {}
  try {
    try { localStorage.setItem("passio_oauth_pending", "1"); } catch (e) {}
    // ⚠️ `signInWithOAuth` QUITTE LA PAGE : il n'y a pas d'`options.data` sur ce
    // chemin, et tout ce qui vit en mémoire est perdu. L'accord est donc mis de
    // côté ici et posé au RETOUR, quand la session existe (`_poserConsentementOAuth`).
    // Clé d'APPAREIL et transitoire, comme `passio_oauth_pending` juste au-dessus.
    //
    // ⚠️ SEULEMENT SI L'ACCORD A ÉTÉ DONNÉ (AUTH-03, 2026-09-14). Ce bloc
    // s'exécutait aussi en mode CONNEXION — où la case n'est même pas à l'écran
    // — et le retour posait alors sur le compte un consentement que personne
    // n'avait donné. Google crée le compte s'il n'existe pas : depuis l'écran de
    // connexion, un compte NEUF naissait avec un accord fabriqué. En connexion,
    // rien n'est mémorisé ; au retour, un compte neuf sans accord se voit
    // DEMANDER le sien (`_verifierConsentementApresOAuth`).
    try { localStorage.removeItem("passio_oauth_cgu"); } catch (e) {}
    if (_authMode === "signup") {
      try {
        localStorage.setItem("passio_oauth_cgu", JSON.stringify({
          cgu_version: PASSIO_CGU_VERSION,
          cgu_accepted_at: _cguAccepteA,
          confidentialite_version: PASSIO_CONFIDENTIALITE_VERSION,
        }));
      } catch (e) {}
    }
    const { error } = await supa.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) {
      try { localStorage.removeItem("passio_oauth_pending"); } catch (e) {}
      // (2026-11-21) Un départ vers Google refusé ne laissait aucune trace :
      // le premier chemin de l'écran pouvait tomber sans que rien ne le dise.
      const rc = rcRefusAuth(error);
      try { window.tel && tel.action("google_refused", { rc: rc }); } catch (e) {}
      // Une panne a son message ici aussi : SDK non chargé, service en 5xx ou
      // injoignable s'affichaient en texte brut (« Supabase non disponible »).
      // Un refus (fournisseur désactivé…) garde le sien.
      _showAuthMsg(messagePanneAuth(rc, "google") || error.message || "Connexion Google indisponible.", "error");
    }
  } catch (e) {
    try { localStorage.removeItem("passio_oauth_pending"); } catch (e2) {}
    signalerExceptionAuth("google", e);
    _showAuthMsg("Connexion Google indisponible.", "error");
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// « CONTINUER AVEC APPLE » (2026-12-21) — application iPhone seulement
// ═══════════════════════════════════════════════════════════════════════════
// Exigé par l'App Store (règle 4.8) dès qu'une connexion tierce est proposée.
// L'application mène la connexion avec la fenêtre d'Apple et rend un jeton
// d'identité ; le site l'échange contre une session (`signInWithIdToken`).
//
// ⚠️ ELLE NE QUITTE PAS LA PAGE, mais elle emprunte la MÊME suite que Google :
// `passio_oauth_pending` posé avant, et c'est l'écouteur `SIGNED_IN` (app-08)
// qui pose l'accord, adopte le compte et recharge. Rien n'est refait ici.
// ⚠️ MÊME RÈGLE D'ACCORD QUE GOOGLE (AUTH-03) : en création, la case est exigée
// et l'accord mémorisé ; en connexion, RIEN n'est mémorisé — un compte neuf né
// depuis l'onglet « Se connecter » se voit demander le sien au retour.
// ⚠️ LE NOMBRE À USAGE UNIQUE : l'application n'en reçoit que l'EMPREINTE, Apple
// la scelle dans le jeton, et le nombre lui-même n'est présenté qu'à Supabase.
// ⚠️ `onbGoogleAuth` N'EST PAS TOUCHÉE : sa télémétrie est verrouillée à
// l'événement près (`telemetrie-inscription.spec.js`).
function appleDisponible() {
  try {
    return !!(window.PASSIO_IOS && window.PASSIO_IOS.apple && window.webkit
      && window.webkit.messageHandlers && window.webkit.messageHandlers.passio);
  } catch (e) { return false; }
}
function _majBoutonApple() {
  const b = document.getElementById("authAppleBtn");
  if (!b) return;
  b.style.display = appleDisponible() ? "flex" : "none";
}
var _appleEnCours = false;
function _attendreJetonApple(empreinte, pour) {
  return new Promise(function (resolve) {
    var fini = false;
    function rendre(detail) {
      if (fini) return;
      fini = true;
      window.removeEventListener("passio-apple", ecoute);
      clearTimeout(garde);
      resolve(detail || { erreur: "echec" });
    }
    function ecoute(ev) { rendre(ev && ev.detail); }
    // Trois minutes : la fenêtre d'Apple peut demander Face ID, un code, un choix d'adresse.
    var garde = setTimeout(function () { rendre({ erreur: "delai" }); }, 180000);
    window.addEventListener("passio-apple", ecoute);
    try { window.webkit.messageHandlers.passio.postMessage(pour ? { action: "apple", nonce: empreinte, pour: pour } : { action: "apple", nonce: empreinte }); }
    catch (e) { rendre({ erreur: "echec" }); }
  });
}
async function onbAppleAuth() {
  if (_appleEnCours) return;
  if (!appleDisponible()) { _showAuthMsg("La connexion avec Apple n'est disponible que dans l'application iPhone.", "error"); return; }
  // La porte est FIGÉE avant toute attente : l'onglet peut changer pendant que la fenêtre d'Apple
  // s'ouvre, et la case n'a été contrôlée que pour celui-ci (AUTH-03).
  const _mode = _authMode;
  if (_mode === "signup" && !document.getElementById("authConsent")?.checked) {
    _showAuthMsg("Pour créer ton compte, accepte les conditions générales et la politique de confidentialité.", "error");
    _amenerConsentementAuxYeux();
    return;
  }
  const _cguAccepteA = new Date().toISOString();
  if (authHorsLigne()) return;
  _appleEnCours = true;
  try {
    const octets = new Uint8Array(32);
    crypto.getRandomValues(octets);
    const hex = function (t) { return Array.prototype.map.call(t, function (o) { return ("0" + o.toString(16)).slice(-2); }).join(""); };
    const nombre = hex(octets);
    const empreinte = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nombre))));
    const rendu = await _attendreJetonApple(empreinte);
    // Fenêtre refermée par la personne : ce n'est pas une erreur, on ne dit rien.
    if (rendu.erreur === "annule") return;
    if (!rendu.jeton) { _showAuthMsg("La connexion avec Apple n'a pas abouti. Réessaie.", "error"); return; }
    try { localStorage.setItem("passio_oauth_pending", "1"); } catch (e) {}
    try { localStorage.removeItem("passio_oauth_cgu"); } catch (e) {}
    if (_mode === "signup") {
      try {
        localStorage.setItem("passio_oauth_cgu", JSON.stringify({
          cgu_version: PASSIO_CGU_VERSION,
          cgu_accepted_at: _cguAccepteA,
          confidentialite_version: PASSIO_CONFIDENTIALITE_VERSION,
        }));
      } catch (e) {}
    }
    const { error } = await supa.auth.signInWithIdToken({ provider: "apple", token: rendu.jeton, nonce: nombre });
    if (error) {
      try { localStorage.removeItem("passio_oauth_pending"); } catch (e) {}
      try { localStorage.removeItem("passio_oauth_cgu"); } catch (e) {}
      const rc = rcRefusAuth(error);
      _showAuthMsg(messagePanneAuth(rc, "google") || "La connexion avec Apple a été refusée. Réessaie, ou passe par ton e-mail.", "error");
      return;
    }
    // ⚠️ L'ÉCOUTEUR `SIGNED_IN` N'EXISTE PAS TOUJOURS (contre-revue du 2026-12-21) : `boot()` ne
    // l'enregistre que s'il n'a trouvé aucune session. Google ne le voit jamais, parce qu'il
    // RECHARGE la page ; ce chemin-ci, non. Si personne n'a consommé le drapeau, la session
    // existe mais l'écran n'a pas bougé : on recharge, et `boot()` finalise comme au retour Google.
    setTimeout(function () {
      var reste = false;
      try { reste = !!localStorage.getItem("passio_oauth_pending"); } catch (e) {}
      if (reste) { try { location.reload(); } catch (e) {} }
    }, 800);
  } catch (e) {
    try { localStorage.removeItem("passio_oauth_pending"); } catch (e2) {}
    try { localStorage.removeItem("passio_oauth_cgu"); } catch (e2) {}
    signalerExceptionAuth("apple", e);
    _showAuthMsg("Connexion avec Apple indisponible.", "error");
  } finally {
    _appleEnCours = false;
  }
}

// SUPPRESSION DU COMPTE (2026-12-22) : Apple demande que le lien « Se connecter avec Apple » soit
// coupé avec le compte. L'app redemande la fenêtre d'Apple et rend un code à usage unique, que
// `delete-account` échange puis révoque — rien d'Apple n'est gardé chez nous.
// Rend { annule: true } si la personne referme la fenêtre, sinon { code: "…" | null } : une panne
// d'Apple n'empêche jamais de supprimer son compte.
async function _codeAppleSuppression() {
  if (!appleDisponible() || !window.PASSIO_IOS.revocation) return { code: null };
  if (_appleEnCours) return { annule: true };   // une fenêtre d'Apple est déjà ouverte : jamais deux suppressions
  try {
    const s = typeof _sessionSdkPersistee === "function" ? _sessionSdkPersistee() : null;
    const identites = (s && s.user && s.user.identities) || [];
    const fournisseurs = (s && s.user && s.user.app_metadata && s.user.app_metadata.providers) || [];
    if (!identites.some(function (i) { return i && i.provider === "apple"; }) && fournisseurs.indexOf("apple") === -1) return { code: null };
  } catch (e) { return { code: null }; }
  _appleEnCours = true;
  try {
    const octets = new Uint8Array(32);
    crypto.getRandomValues(octets);
    const rendu = await _attendreJetonApple(Array.prototype.map.call(octets, function (o) { return ("0" + o.toString(16)).slice(-2); }).join(""), "suppression");
    if (rendu.erreur === "annule") return { annule: true };
    return { code: typeof rendu.code === "string" && rendu.code ? rendu.code : null };
  } catch (e) { return { code: null }; } finally { _appleEnCours = false; }
}

// RELIER APPLE À UN COMPTE EXISTANT (2026-12-22). Un compte né par Google ou par e-mail n'est
// reconnu par Apple que si l'adresse est la même ; avec « Masquer mon adresse », Apple ouvrait un
// second compte, vide. Ici la personne est DÉJÀ dans son compte : l'identité Apple s'y ajoute.
// ⚠️ `linkIdentity`, JAMAIS `signInWithIdToken` : ce dernier changerait de compte.
// Prérequis hors dépôt : « Allow manual linking » activé dans Supabase (Authentication).
function _compteReliableApple() {
  const s = typeof _sessionSdkPersistee === "function" ? _sessionSdkPersistee() : null;
  const u = s && s.user;
  if (!u || !u.id || u.is_anonymous) return false;
  const fournisseurs = (u.app_metadata && u.app_metadata.providers) || [];
  return fournisseurs.indexOf("apple") === -1
    && !(u.identities || []).some(function (i) { return i && i.provider === "apple"; });
}
async function lierCompteApple() {
  if (_appleEnCours) return false;
  if (!appleDisponible()) { toast("Relier Apple n'est possible que dans l'application iPhone."); return false; }
  if (!_compteReliableApple()) { toast("Ton compte Apple est déjà relié."); return false; }
  const compte = _sessionSdkPersistee().user.id;
  _appleEnCours = true;
  try {
    const octets = new Uint8Array(32);
    crypto.getRandomValues(octets);
    const hex = function (t) { return Array.prototype.map.call(t, function (o) { return ("0" + o.toString(16)).slice(-2); }).join(""); };
    const nombre = hex(octets);
    const empreinte = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nombre))));
    const rendu = await _attendreJetonApple(empreinte);
    if (rendu.erreur === "annule") return false;
    if (!rendu.jeton) { toast("Apple n'a pas répondu. Réessaie."); return false; }
    // Le compte a pu changer pendant que la fenêtre d'Apple était ouverte.
    const apres = _sessionSdkPersistee();
    if (!apres || !apres.user || apres.user.id !== compte) { toast("Ton compte a changé entre-temps : rien n'a été relié."); return false; }
    const { error } = await supa.auth.linkIdentity({ provider: "apple", token: rendu.jeton, nonce: nombre });
    if (error) {
      if (error.code === "identity_already_exists") { _expliquerAppleDejaPris(); return false; }
      try { if (typeof diagLog === "function") diagLog("lien_apple_refus " + (error.code || error.status || "?")); } catch (e) {}
      toast("Impossible de relier Apple pour l'instant. Ton compte n'a pas changé.");
      return false;
    }
    toast("C'est relié : « Continuer avec Apple » ouvrira ce compte.");
    return true;
  } catch (e) {
    // Pas une porte de connexion : `signalerExceptionAuth` ne compte que celles-là.
    try { if (typeof diagLog === "function") diagLog("lien_apple_exception " + ((e && e.name) || "?")); } catch (e2) {}
    toast("Impossible de relier Apple pour l'instant. Ton compte n'a pas changé.");
    return false;
  } finally { _appleEnCours = false; }
}
function _expliquerAppleDejaPris() {
  openModal(
    '<div class="modal-title">Ton Apple ouvre déjà un autre compte</div>' +
    '<p style="font-size:14px;line-height:1.5;margin:8px 0 12px;">Un second compte PASSIO a été créé avec Apple. Pour relier Apple à ton compte habituel :</p>' +
    '<ol style="font-size:14px;line-height:1.5;margin:0 0 14px 20px;padding:0;">' +
      '<li>déconnecte-toi, puis touche « Continuer avec Apple » ;</li>' +
      '<li>vérifie que ce compte est bien vide : sa suppression est définitive ;</li>' +
      '<li>supprime-le dans Paramètres › Compte ;</li>' +
      '<li>reviens dans ton compte habituel et relie Apple.</li>' +
    '</ol>' +
    '<button class="btn primary block" onclick="closeModal()">J’ai compris</button>'
  );
}

// L'écran de connexion peut être peint avant tout changement d'onglet.
try {
  if (typeof document !== "undefined") {
    if (document.readyState !== "loading") _majBoutonApple();
    else document.addEventListener("DOMContentLoaded", _majBoutonApple);
  }
} catch (e) {}

// Pose sur le compte l'accord donné AVANT le départ vers Google. Appelée au
// retour OAuth, une fois la session établie.
//
// ⚠️ ELLE N'ÉCRASE JAMAIS UN ACCORD DÉJÀ POSÉ : une reconnexion Google ne doit
// pas réécrire la date du premier consentement — c'est justement cette date qui
// a une valeur. Et elle ne SUPPOSE rien : sans accord mémorisé, elle ne fait
// rien plutôt que d'en inventer un.
async function _poserConsentementOAuth() {
  var brut = null;
  try { brut = localStorage.getItem("passio_oauth_cgu"); } catch (e) {}
  if (!brut) { try { await _verifierConsentementApresOAuth(); } catch (e) {} return false; }
  var accord = null;
  try { accord = JSON.parse(brut); } catch (e) { accord = null; }
  try { localStorage.removeItem("passio_oauth_cgu"); } catch (e) {}
  if (!accord || !accord.cgu_version) { try { await _verifierConsentementApresOAuth(); } catch (e) {} return false; }
  try {
    var u = await supa.auth.getUser();
    var deja = u && u.data && u.data.user && u.data.user.user_metadata
      && u.data.user.user_metadata.cgu_accepted_at;
    if (deja) return false;
    // ⚠️ ON LIT `{ error }` : le SDK ne LÈVE PAS. Une trace de consentement
    // qu'on croit posée et qui ne l'est pas est pire que pas de trace du tout.
    var res = await supa.auth.updateUser({ data: accord });
    if (res && res.error) {
      try { if (typeof diagLog === "function") diagLog("cgu_oauth_refus " + res.error.message); } catch (e) {}
      return false;
    }
    try {
      if (typeof state !== "undefined" && state) {
        state.user = state.user || {};
        state.user.cgu = { version: accord.cgu_version, acceptedAt: accord.cgu_accepted_at,
                           confidentialite: accord.confidentialite_version };
      }
    } catch (e) {}
    return true;
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("cgu_oauth_echec " + ((e && e.message) || "?")); } catch (e2) {}
    return false;
  }
}

// ── Consentement REQUIS pour tout compte sans accord tracé (AUTH-03) ──────
// Né pour le compte que Google crée depuis l'écran de connexion (il n'a rien
// accepté), il vaut pour TOUT compte sans accord : on le lui DEMANDE, on
// n'invente rien. Le critère est celui du serveur : aucun `cgu_accepted_at`
// dans `user_metadata`. Le TEXTE dépend du motif (`_motifConsentement`) : le
// compte Google tout juste né apprend qu'il est neuf — c'est souvent un DOUBLON
// d'un compte e-mail (même personne, autre adresse) —, les autres apprennent
// qu'il n'y a pas de trace de leur accord aux conditions en vigueur.
// ⚠️ PLUS DE BORNE À QUINZE MINUTES (contre-revue Astra du 2026-09-15, AUTH-02/03
// PARTIEL) : « un compte créé depuis seize minutes : absence de rappel
// reproduite ». La borne renvoyait les comptes anciens sans trace à un autre
// lot ; ce lot, c'est celui-ci. Tout compte sans accord tracé est sollicité à
// la session suivante — y compris les comptes d'avant le 10/09 (les CGU ont
// changé le 09/09 : 18 ans et plus), qui n'ont jamais accepté celles-là. Le
// rappel vit sur l'appareil, le temps que l'accord soit donné ou refusé ; un
// refus déconnecte.
var CONSENTEMENT_REQUIS_KEY = "passio_consentement_requis_v1";
async function _verifierConsentementApresOAuth() {
  if (typeof supa === "undefined" || !supa || !window._supaReal) return false;
  var u = await supa.auth.getUser();
  var user = u && u.data && u.data.user;
  if (!user || !user.id) return false;
  var meta = user.user_metadata || {};
  if (meta.cgu_accepted_at) return false;
  window._consentementMotif = _motifConsentement(user);
  try { localStorage.setItem(CONSENTEMENT_REQUIS_KEY, "1"); } catch (e) {}
  try { if (typeof diagLog === "function") diagLog("cgu_requis sans accord (" + window._consentementMotif + ")"); } catch (e) {}
  planifierConsentementRequis();
  return true;
}
// « google_neuf » : compte né par Google il y a moins de 30 min ; sinon « sans_trace ».
// Le motif ne sert QU'AU TEXTE ; inconnu (rappel rouvert avant la vérification),
// c'est le texte neutre, vrai pour tous.
function _motifConsentement(user) {
  try {
    var app = (user && user.app_metadata) || {};
    var parGoogle = app.provider === "google"
      || ((user && user.identities) || []).some(function (i) { return i && i.provider === "google"; });
    var age = Date.now() - new Date(user && user.created_at).getTime();
    if (_compteAppleNeuf(user)) return "apple_neuf";
    return parGoogle && age >= 0 && age < 30 * 60 * 1000 ? "google_neuf" : "sans_trace";
  } catch (e) { return "sans_trace"; }
}
// Né par Apple, et par Apple SEULEMENT, il y a moins de 30 min : ce critère autorise aussi la
// suppression du doublon (`abandonnerCompteAppleNeuf`), il ne s'élargit donc pas.
function _compteAppleNeuf(user) {
  if (!user || !user.id || (user.user_metadata || {}).cgu_accepted_at) return false;
  var ids = user.identities || [], f = (user.app_metadata || {}).providers || [];
  var age = Date.now() - new Date(user.created_at).getTime();
  return ids.length > 0 && ids.every(function (i) { return i && i.provider === "apple"; })
    && f.every(function (p) { return p === "apple"; })
    && age >= 0 && age < 30 * 60 * 1000;
}
function consentementRequis() {
  try { return localStorage.getItem(CONSENTEMENT_REQUIS_KEY) === "1"; } catch (e) { return false; }
}
// L'écran n'est pas prêt à l'instant du retour : reprise bornée (40 × 600 ms),
// puis, tant que la réponse n'est pas donnée, la modale RÉAPPARAÎT si elle est
// fermée autrement (Échap, fond, lien vers un texte) — elle ne se ferme que
// par une réponse.
function planifierConsentementRequis() {
  if (window._consentementPlanifie) return;
  window._consentementPlanifie = true;
  var essais = 0;
  var tick = function () {
    if (!consentementRequis()) { window._consentementPlanifie = false; return; }
    var bd = document.getElementById("modalBackdrop");
    var pret = bd && typeof openModal === "function" && document.querySelector(".app-shell") && typeof state !== "undefined" && state && state.onboarded;
    if (pret && !bd.classList.contains("active")) ouvrirConsentementRequis();
    essais++;
    if (essais < 40 || consentementRequis()) setTimeout(tick, 600); else window._consentementPlanifie = false;
  };
  setTimeout(tick, 600);
}
function ouvrirConsentementRequis() {
  if (!consentementRequis() || typeof openModal !== "function") return;
  if (typeof suspendreQrPourConsentement === "function") suspendreQrPourConsentement();
  // Le retour de connexion recharge la page : le motif se relit alors dans la session gardée.
  if (!window._consentementMotif) {
    try { window._consentementMotif = _motifConsentement((_sessionSdkPersistee() || {}).user); } catch (e) {}
  }
  const appleNeuf = window._consentementMotif === "apple_neuf";
  // ENT-C16 (audit UX/UI du 2026-11-10) : deux réponses seulement — la croix
  // générique promettait une sortie que la modale ne donne pas (elle se rouvre
  // tant qu'aucune réponse n'est donnée) ; case de 22 px dans une ligne de 44 px ;
  // le refus en action secondaire.
  openModal(
    '<div class="modal-title">Avant de continuer</div>' +
    // Texte VRAI selon le motif (2026-11-22, simulation « village ») : la feuille
    // s'ouvre pour TOUT compte sans accord tracé, dont les comptes e-mail d'avant
    // le 10/09 — « Ton compte vient d'être créé avec Google » était faux pour eux.
    // Le compte Google neuf garde l'alerte, utile : il est souvent le doublon
    // d'un compte e-mail, et la sortie est de refuser. Les deux textes disent que
    // rien n'a été accepté à sa place. Verrous : consentement-google.spec.js ⑥ ⑦.
    '<p id="consentRequisIntro" style="font-size:13px;color:var(--muted);margin:8px 0 12px;">' +
      (window._consentementMotif === "google_neuf"
        ? 'Ton compte vient d’être créé avec Google. Si tu avais déjà un compte PASSIO avec ton e-mail, refuse et reconnecte-toi avec lui. Sinon, accepte les conditions générales et la politique de confidentialité pour l’utiliser — rien n’a été accepté à ta place.'
        : appleNeuf
        ? 'Apple vient d’ouvrir un NOUVEAU compte PASSIO, vide. Si tu avais déjà un compte (Google ou e-mail), touche « J’ai déjà un compte » : ce compte vide sera supprimé et tu te reconnecteras comme d’habitude. Tu pourras ensuite relier Apple dans Paramètres › Compte. Sinon, accepte les conditions générales et la politique de confidentialité — rien n’a été accepté à ta place.'
        : 'Nous n’avons pas de trace de ton accord aux conditions en vigueur, réservées aux 18 ans et plus. Pour continuer à utiliser ton compte, accepte les conditions générales et la politique de confidentialité — rien n’a été accepté à ta place.') +
    '</p>' +
    (appleNeuf ? '<button class="btn ghost block consent-requis-btn" id="consentAppleDejaCompte" onclick="abandonnerCompteAppleNeuf()" style="margin-bottom:12px;">J’ai déjà un compte</button>' : '') +
    '<label class="field consent-requis-ligne">' +
      '<input type="checkbox" id="consentRequisCase"/>' +
      '<span style="font-size:13px;">J’ai 18 ans ou plus et j’accepte les <a href="#" onclick="event.preventDefault();event.stopPropagation();openTermsOfService();return false;">conditions générales</a> et la <a href="#" onclick="event.preventDefault();event.stopPropagation();openPrivacyPolicy();return false;">politique de confidentialité</a>.</span>' +
    '</label>' +
    '<div id="consentRequisMsg" style="font-size:12px;color:#ef4444;min-height:16px;margin-top:6px;"></div>' +
    '<button class="btn primary block consent-requis-btn" onclick="accepterConsentementRequis()">J’accepte et je continue</button>' +
    '<button class="btn ghost block consent-requis-btn consent-requis-refus" onclick="refuserConsentementRequis()">Refuser et me déconnecter</button>'
  );
  var _croix = document.querySelector("#modalContent > .modal-close");
  if (_croix) _croix.remove();
}
async function accepterConsentementRequis() {
  var caseAccord = document.getElementById("consentRequisCase");
  const compteAccord = MY_UID, etatAccord = state;
  var msg = document.getElementById("consentRequisMsg");
  if (!caseAccord || !caseAccord.checked) { if (msg) msg.textContent = "Coche la case pour accepter."; return false; }
  if (caseAccord.disabled) return false;
  caseAccord.disabled = true;
  const actions = caseAccord.closest("#modalContent").querySelectorAll(".consent-requis-btn");
  actions.forEach(action => { action.disabled = true; });
  var accord = { cgu_version: PASSIO_CGU_VERSION, cgu_accepted_at: new Date().toISOString(), confidentialite_version: PASSIO_CONFIDENTIALITE_VERSION };
  try {
    // ⚠️ ON LIT `{ error }` : une trace qu'on croit posée et qui ne l'est pas est pire que pas de trace.
    var res = await supa.auth.updateUser({ data: accord });
    if (compteAccord !== MY_UID || etatAccord !== state) return false;
    if (res && res.error) {
      if (msg) msg.textContent = "Enregistrement impossible — réessaie.";
      try { if (typeof diagLog === "function") diagLog("cgu_requis_refus " + res.error.message); } catch (e) {}
      return false;
    }
  } catch (e) { if (msg) msg.textContent = "Enregistrement impossible — réessaie."; return false; }
  finally {
    caseAccord.disabled = false;
    actions.forEach(action => { action.disabled = false; });
  }
  try {
    state.user = state.user || {};
    state.user.cgu = { version: accord.cgu_version, acceptedAt: accord.cgu_accepted_at, confidentialite: accord.confidentialite_version };
    saveState();
  } catch (e) {}
  try { localStorage.removeItem(CONSENTEMENT_REQUIS_KEY); } catch (e) {}
  if (typeof _identifiantApresConsentementUid !== "undefined" && _identifiantApresConsentementUid === compteAccord) {
    _identifiantApresConsentementUid = null;
    setTimeout(() => { if (MY_UID === compteAccord) supaEnsureProfileExists(); }, 0);
  }
  if (!caseAccord.closest("#modalBackdrop.active")) {
    if (typeof oublierQrDeConsentement === "function") oublierQrDeConsentement();
    return true;
  }
  if (typeof reprendreQrApresConsentement === "function" && reprendreQrApresConsentement(caseAccord)) return true;
  closeModal();
  toast("Merci — c’est enregistré");
  return true;
}
// « J'ai déjà un compte » : le compte Apple né à l'instant est vide ; le garder empêcherait de relier
// Apple au vrai. ⚠️ SUPPRESSION : le critère est RELU au serveur juste avant (`getUser`), jamais
// déduit de l'écran. Au moindre doute, rien n'est supprimé : on déconnecte seulement.
async function abandonnerCompteAppleNeuf() {
  if (window._abandonAppleEnCours) return false;
  window._abandonAppleEnCours = true;
  var boutons = document.querySelectorAll("#modalContent .consent-requis-btn");
  boutons.forEach(function (b) { b.disabled = true; });
  var supprime = false;
  try {
    var u = await supa.auth.getUser();
    var user = u && !u.error && u.data && u.data.user;
    if (user && user.id === MY_UID && _compteAppleNeuf(user)) {
      discardPendingStateSave();
      window._suppressionEnCours = true;   // aucune écriture d'état pendant la purge (SUP-10)
      var v = await supa.functions.invoke("delete-account");
      supprime = !!(v && !v.error && v.data && v.data.ok === true);
    }
  } catch (e) {}
  if (!supprime) {
    window._suppressionEnCours = false;
    try { if (typeof diagLog === "function") diagLog("compte_apple_neuf non supprimé"); } catch (e) {}
  }
  if (typeof oublierQrDeConsentement === "function") oublierQrDeConsentement();
  try { localStorage.removeItem(CONSENTEMENT_REQUIS_KEY); } catch (e) {}
  closeModal();
  try { await doLogout("signin"); } catch (e) {}
  window._abandonAppleEnCours = false;
  return supprime;
}
async function refuserConsentementRequis() {
  if (typeof oublierQrDeConsentement === "function") oublierQrDeConsentement();
  try { localStorage.removeItem(CONSENTEMENT_REQUIS_KEY); } catch (e) {}
  closeModal();
  toast("Conditions refusées : tu es déconnecté");
  try { if (typeof doLogout === "function") await doLogout("signin"); } catch (e) {}
}

// ── Récupération de mot de passe : UI minimale affichée quand Supabase émet
// l'événement PASSWORD_RECOVERY (retour depuis le lien e-mail). ──
function _showPasswordRecoveryUI() {
  window._recuperationMotDePasse = true;
  if (document.getElementById("pwdRecoveryOverlay")) return;
  const ov = document.createElement("div");
  ov.id = "pwdRecoveryOverlay";
  ov.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:20px;";
  ov.innerHTML =
    '<div style="background:var(--bg-card,#fff);border-radius:18px;padding:24px;max-width:360px;width:100%;box-shadow:0 12px 48px rgba(0,0,0,0.3);">' +
      '<div style="font-size:18px;font-weight:800;margin-bottom:6px;">Nouveau mot de passe</div>' +
      '<div style="font-size:13px;color:var(--muted);margin-bottom:16px;">Choisis un nouveau mot de passe pour ton compte.</div>' +
      // 👁 (2026-11-20) : le formulaire d'inscription n'a plus de champ de
      // confirmation ; celui-ci, qui rattrape une faute de frappe, doit au moins
      // laisser LIRE ce qu'on tape. Même bouton, même fonction que l'inscription.
      '<div style="position:relative;margin-bottom:8px;"><input type="password" id="pwdRecoveryInput" placeholder="••••••••" minlength="8" autocomplete="new-password" class="input" style="width:100%;box-sizing:border-box;font-size:16px;padding-right:44px;"/>' +
        '<button type="button" onclick="togglePwd(\'pwdRecoveryInput\',this)" aria-label="Afficher ou masquer le mot de passe" style="position:absolute;right:0;top:50%;transform:translateY(-50%);width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;background:none;border:none;cursor:pointer;font-size:18px;color:var(--muted);padding:0;">👁</button></div>' +
      '<div id="pwdRecoveryMsg" style="font-size:12px;min-height:16px;margin-bottom:10px;"></div>' +
      '<button id="pwdRecoveryBtn" class="btn primary block" style="padding:13px;font-weight:800;">Valider</button>' +
    '</div>';
  document.body.appendChild(ov);
  const input = ov.querySelector("#pwdRecoveryInput");
  const btn = ov.querySelector("#pwdRecoveryBtn");
  const msg = ov.querySelector("#pwdRecoveryMsg");
  setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
  btn.onclick = async function () {
    const pwd = input.value || "";
    if (pwd.length < MOT_DE_PASSE_MIN) { msg.style.color = "#e11d48"; msg.textContent = "Au moins " + MOT_DE_PASSE_MIN + " caractères."; return; }
    btn.disabled = true; btn.textContent = "…";
    try {
      const { error } = await supa.auth.updateUser({ password: pwd });
      if (error) {
        // (2026-11-21) L'issue du nouveau mot de passe, en code fermé : ce
        // formulaire est la fin du parcours « Mot de passe oublié » et ne
        // laissait aucune trace, réussite comprise.
        try { window.tel && tel.action("password_reset_done", { ok: false, rc: rcRefusAuth(error) }); } catch (e) {}
        msg.style.color = "#e11d48"; msg.textContent = error.message; btn.disabled = false; btn.textContent = "Valider"; return;
      }
      msg.style.color = "#16a34a"; msg.textContent = "Mot de passe mis à jour.";
      // `flush` en keepalive : la page recharge 900 ms plus loin, bien avant le
      // minuteur d'envoi (même raison que `signin_ok`).
      try { if (window.tel) { tel.action("password_reset_done", { ok: true }); if (tel.flush) tel.flush({ keepalive: true }); } } catch (e) {}
      // ⚠️ L'ADOPTION SE FAIT ICI, ET NULLE PART AILLEURS SUR CE PARCOURS.
      // `boot()` et le handler `onAuthStateChange` s'abstiennent tant que le
      // fragment `type=recovery` est là : recharger pendant que ce formulaire
      // est affiché condamnerait un lien à usage unique. Ce point-ci est le
      // seul moment sûr — le mot de passe est changé, et on recharge de toute
      // façon. L'ordre compte : adopter AVANT `state.onboarded = true` +
      // `saveState()`, la paire qui arme le beacon de `pagehide`.
      (async function () {
        try {
          if (typeof adopterCompteConnecte === "function") await adopterCompteConnecte(MY_UID);
        } catch (e) { console.warn("adoption récupération:", e); }
        if (typeof state !== "undefined") { state.onboarded = true; try { saveState(); } catch (e) {} }
        setTimeout(function () { window.location.reload(); }, 900);
      })();
    } catch (e) {
      // La trace seulement : le texte ne propose PAS de recharger (`AUTH_IMPREVU`),
      // ce qui condamnerait le lien à usage unique qui a ouvert ce formulaire.
      signalerExceptionAuth("reset", e);
      msg.style.color = "#e11d48"; msg.textContent = "Erreur réseau."; btn.disabled = false; btn.textContent = "Valider";
    }
  };
  input.onkeypress = function (e) { if (e.key === "Enter") btn.click(); };
}
window._showPasswordRecoveryUI = _showPasswordRecoveryUI;

function _showAuthMsg(text, type) {
  const el = document.getElementById("authMsg");
  if (!el) return;
  el.textContent = text;
  el.className = "onb-auth-msg " + type;
}


// ── NOM D'UTILISATEUR : DEMANDÉ À L'INSCRIPTION (2026-09-09) ────────────────
//
// Rapporté par un testeur : « à l'inscription le nom d'utilisateur n'est pas
// demandé ». Constat, mesuré dans le code : il l'était bien — mais à l'étape
// `name` de l'onboarding, qui n'est PLUS JAMAIS ATTEINTE par un compte neuf
// depuis l'activation de « Confirm email » (2026-08-30). `signUp` ne rend plus
// de session, donc `onbDoAuth` bascule sur « Se connecter » et sort ; au retour
// du lien de confirmation, la branche `signin` pose `state.onboarded = true` et
// RECHARGE — `boot()` entre alors directement dans l'app, sans onboarding. Le
// compte s'appelait donc « Passionné », nom de repli de `supaEnsureProfileExists`.
// La correction ne déplace pas l'étape : elle pose la question au SEUL écran que
// tout compte traverse, le formulaire de création.
function normaliserIdentifiant(v) {
  return String(v || "").trim().replace(/^@/, "").toLowerCase();
}

function refusIdentifiant(handle) {
  if (!/^[a-z0-9._]{3,30}$/.test(handle) || !/[a-z0-9]/.test(handle)) {
    return "Utilise 3 à 30 caractères, dont au moins une lettre ou un chiffre.";
  }
  return nomCompteReserve(handle) ? "Cet identifiant est réservé. Essaie une autre variante." : "";
}

function erreurIdentifiantInscription(message) {
  const champ = document.getElementById("authHandle");
  const erreur = document.getElementById("authHandleErreur");
  if (!champ || !erreur) return;
  erreur.hidden = !message;
  erreur.textContent = message;
  if (message) { champ.setAttribute("aria-invalid", "true"); champ.focus(); }
  else champ.removeAttribute("aria-invalid");
}

// Le contrôle avant de quitter le formulaire est indicatif. L'index unique
// tranche à la création du profil, y compris si un autre compte vient de choisir le même.
async function lireIdentifiantInscription() {
  const champ = document.getElementById("authHandle");
  const brut = champ?.value.trim() || "";
  if (!brut) return "";
  const handle = normaliserIdentifiant(brut);
  let erreur = refusIdentifiant(handle);
  if (!erreur) {
    try {
      const rep = await supa.from("profiles").select("handle").eq("handle", handle).limit(1);
      if (rep.error) throw rep.error;
      if (rep.data?.length) erreur = "Cet identifiant est déjà pris. Essaie une autre variante.";
    } catch (e) { erreur = "Impossible de vérifier cet identifiant. Réessaie dans un instant."; }
  }
  if (_authMode !== "signup" || champ.value.trim() !== brut) return null;
  if (erreur) { erreurIdentifiantInscription(erreur); return null; }
  champ.value = handle;
  return handle;
}

function identifiantHTML(handle) {
  return handle ? '<span class="profil-identifiant">@' + escapeHtml(handle) + '</span>' : "";
}

const NOM_COMPTE_MIN = 2, NOM_COMPTE_MAX = 40;

// Rend le nom NORMALISÉ, ou "" s'il est refusé. Un seul point de vérité :
// l'appelant ne re-teste jamais la longueur de son côté.
// Longueur minimale d'un mot de passe — la MÊME que le réglage serveur
// (Supabase → Authentication → Sign In / Providers → Email → « Minimum
// password length »). Le serveur tranche ; le client refuse plus tôt, en
// français. Passé de 6 à 8 le 2026-09-13 (audit de sécurité avant l'envoi à
// des milliers de personnes ; Supabase recommande 8).
const MOT_DE_PASSE_MIN = 8;

// Traduit les refus de mot de passe du serveur (inscription, changement,
// récupération), qui partaient tels quels en anglais (EM-6 du go/no-go du
// 2026-09-11, mesuré deux fois ce jour-là). Rend le message intact s'il n'est
// pas un refus de mot de passe.
function traduireRefusMotDePasse(m) {
  m = String(m || "");
  if (/known to be weak|easy to guess|pwned|leaked/i.test(m)) return "Ce mot de passe apparaît dans des fuites de données connues. Choisis-en un autre, plus original.";
  if (/at least \d+ characters|too short|Password should be at least/i.test(m)) return "Mot de passe trop court (" + MOT_DE_PASSE_MIN + " caractères minimum).";
  if (/should contain at least one|lowercase|uppercase|digit|symbol/i.test(m) && /password/i.test(m)) return "Le mot de passe doit mélanger lettres et chiffres.";
  if (/different from the old|same_password|same password/i.test(m)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  return m;
}

// ── AIDER À CHOISIR UN MOT DE PASSE, PLUTÔT QUE DE REFUSER CELUI QU'ON A ─────
//
// Un refus de mot de passe doit être expliqué au plus près du champ.
// l'écran répond « Ce mot de passe apparaît dans des fuites de données
// connues », EN HAUT du formulaire — à quatre champs de distance du mot de
// passe — et ne dit PAS quoi faire. Trois choses manquaient, et aucune n'est
// une exigence supplémentaire :
//   ① les règles n'étaient écrites NULLE PART (on les découvrait en étant
//      refusé, une à la fois) ;
//   ② le refus du serveur ne se prononçait pas LÀ où on tape ;
//   ③ « choisis-en un autre » est un ordre, pas une sortie : quelqu'un dont
//      les trois mots de passe habituels ont fuité n'a aucune idée du suivant.
//
// ⚠️ ON N'AJOUTE AUCUNE RÈGLE. Les trois exigences affichées sont EXACTEMENT
// celles que le serveur applique déjà (Supabase → Email : « Minimum password
// length » = MOT_DE_PASSE_MIN, « Password requirements » = lettres et
// chiffres). Les AFFICHER, ce n'est pas compliquer la sélection : c'est cesser
// de la faire deviner. Pas de majuscule, pas de caractère spécial, pas de
// jauge de « force » — rien de ce que le serveur ne demande pas.
const MOT_DE_PASSE_REGLES = [
  { id: "taille", texte: MOT_DE_PASSE_MIN + " caractères", ok: function (p) { return p.length >= MOT_DE_PASSE_MIN; } },
  { id: "lettres", texte: "des lettres", ok: function (p) { return /[a-zA-Z]/.test(p); } },
  { id: "chiffres", texte: "des chiffres", ok: function (p) { return /[0-9]/.test(p); } },
];

// Verdict par règle. SEULE autorité de « ce mot de passe convient-il ? » côté
// client : ni `onbDoAuth` ni l'aide à l'écran ne re-testent quoi que ce soit
// de leur côté (même contrat que `nomCompteValide`).
function motDePasseVerdict(pwd) {
  const p = String(pwd == null ? "" : pwd);
  return MOT_DE_PASSE_REGLES.map(function (r) { return { id: r.id, texte: r.texte, ok: !!r.ok(p) }; });
}

// Vrai si le mot de passe satisfait TOUTES les règles affichées.
function motDePasseAccepte(pwd) {
  return motDePasseVerdict(pwd).every(function (r) { return r.ok; });
}

// Mots du générateur : français, courants, SANS ACCENT (le mot de passe se
// retape un jour sur un autre clavier) et sans homographe piégeux. La liste
// n'a aucune valeur de secret — c'est le TIRAGE qui en a une.
const MOTS_MDP = ["soleil", "guitare", "montagne", "vent", "sable", "voile", "lune", "jardin",
  "piano", "danse", "roman", "photo", "tennis", "marche", "course", "surf",
  "judo", "yoga", "violon", "tambour", "dessin", "peinture", "poterie", "tricot",
  "couture", "cuisine", "recette", "potager", "bambou", "cactus", "olivier", "noisette",
  "amande", "mangue", "banane", "cerise", "fraise", "citron", "melon", "raisin",
  "tomate", "carotte", "oignon", "basilic", "menthe", "lavande", "safran", "cannelle",
  "vanille", "chocolat", "caramel", "biscuit", "galette", "brioche", "tartine", "marmite",
  "assiette", "bougie", "lanterne", "boussole", "carnet", "crayon", "pinceau", "palette",
  "sculpture", "vitrail", "village", "sentier", "falaise", "dune", "lagune", "cascade",
  "torrent", "glacier", "sommet", "prairie", "roseau", "saule", "platane", "figuier",
  "mimosa", "tournesol", "coquelicot", "marguerite", "pivoine", "jasmin", "muguet", "colibri",
  "chouette", "faucon", "cigogne", "dauphin", "baleine", "tortue", "papillon", "abeille",
  "renard", "marmotte", "chamois", "sanglier", "loutre", "castor", "hibou", "genet"];

// Entier aléatoire dans [0, max[. ⚠️ `Math.random()` ne convient pas pour
// fabriquer un secret ; il ne sert QUE de repli (contexte non sécurisé, très
// vieux navigateur), jamais de chemin nominal. Tirage par REJET : un simple
// `% max` favoriserait les premiers mots de la liste.
function _aleaEntier(max) {
  const n = Math.max(1, Math.floor(max));
  try {
    const source = (window.crypto || window.msCrypto);
    if (source && typeof source.getRandomValues === "function") {
      const buf = new Uint32Array(1), limite = Math.floor(4294967296 / n) * n;
      let v;
      do { source.getRandomValues(buf); v = buf[0]; } while (v >= limite);
      return v % n;
    }
  } catch (e) {}
  return Math.floor(Math.random() * n);
}

// Un mot de passe PRONONÇABLE, jamais une bouillie de symboles : trois mots
// tirés au sort et six chiffres — « lavande-colibri-saule-491723 », soit environ
// 40 bits (104 × 103 × 102 × 900 000). Deux mots et quatre chiffres n'en valaient
// que 26,5, ce qui tombe vite hors ligne après une fuite de la base (audit du
// 2026-11-06, A-16). Il satisfait les trois règles par construction, et il ne peut
// pas figurer dans une fuite (il vient d'être tiré). ⚠️ Des mots DIFFÉRENTS :
// « vent-vent-1234 » se lit comme un bug, et coûte de l'entropie.
function motDePasseSuggere() {
  const mots = [];
  while (mots.length < 3 && mots.length < MOTS_MDP.length) {
    const m = MOTS_MDP[_aleaEntier(MOTS_MDP.length)];
    if (mots.indexOf(m) < 0) mots.push(m);
  }
  return mots.join("-") + "-" + String(100000 + _aleaEntier(900000));
}

// Peint l'aide sous le champ : l'état des trois règles, et — s'il y en a un —
// le refus du SERVEUR, à l'endroit où l'on tape. `refus` non fourni = on
// efface le refus précédent (retaper, c'est répondre).
// ⚠️ L'état ne repose JAMAIS sur la seule couleur (✓ / ○) : un daltonien doit
// lire la même chose (règle d'accessibilité maison).
function majAideMotDePasse(refus) {
  const boite = document.getElementById("authPwdHint");
  const regles = document.getElementById("authPwdRules");
  if (!boite || !regles) return;
  const champ = document.getElementById("authPassword");
  const pwd = champ ? champ.value : "";
  const vierge = !pwd;
  regles.innerHTML = motDePasseVerdict(pwd).map(function (r) {
    // Tant que le champ est vide, aucune règle n'est « ratée » : on énonce, on
    // ne reproche pas. Le vert n'apparaît qu'à partir du premier caractère.
    const fait = r.ok && !vierge;
    return '<span style="display:inline-flex;align-items:center;gap:4px;color:' + (fait ? "#15803d" : "var(--muted)") + ';font-weight:' + (fait ? "700" : "600") + ';">'
      + '<span aria-hidden="true">' + (fait ? "✓" : "○") + "</span>" + escapeHtml(r.texte) + "</span>";
  }).join("");
  const ligne = document.getElementById("authPwdRefus");
  if (ligne) {
    ligne.textContent = refus ? String(refus) : "";
    ligne.style.display = refus ? "block" : "none";
    ligne.style.color = "#dc2626";
  }
}

// « Proposer un mot de passe » : la sortie qui manquait. On remplit le champ
// et on AFFICHE le mot de passe en clair — un mot de passe proposé qu'on ne
// peut pas lire est un mot de passe perdu. (Un seul champ depuis le
// 2026-11-20 : la confirmation a quitté le formulaire.)
function authProposerMotDePasse() {
  const a = document.getElementById("authPassword");
  if (!a) return;
  const mdp = motDePasseSuggere();
  a.value = mdp;
  // Le champ passe en clair, et le bouton « œil » doit DIRE cet état — sinon
  // le toucher suivant remet le masque à l'envers.
  a.type = "text";
  try {
    const oeil = a.parentElement ? a.parentElement.querySelector("button") : null;
    if (oeil) oeil.textContent = "🙈";
  } catch (e) {}
  majAideMotDePasse();
  const ligne = document.getElementById("authPwdRefus");
  if (ligne) {
    ligne.textContent = "Note-le : c'est ce mot de passe qu'il faudra pour te reconnecter.";
    ligne.style.color = "var(--muted)";
    ligne.style.display = "block";
  }
  try { if (window.tel && tel.action) tel.action("mdp_propose", { screen: "auth" }); } catch (e) {}
}

// Même liste que la contrainte `profiles_username_forme` du serveur (audit de sécurité du 2026-11-06) : sans ce
// contrôle, le compte se créait sans ligne `profiles`, avec un simple avertissement en console. Le tiret bas compte
// dans le mot, comme `\m…\M` côté PostgreSQL.
// LOT-4 (audit UX/UI du 2026-11-10, MSG-C06) : « lea » trouve « Léa », « ines »
// trouve « Inès ». Les DEUX côtés d'une comparaison de recherche passent par ici.
function plierRecherche(v) {
  var s = String(v == null ? "" : v);
  try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
  return s.toLowerCase();
}
function nomCompteReserve(v) {
  var plie = String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /(^|[^a-z0-9_])(passio|moderation|moderateur|administrateur|admin|support|securite)($|[^a-z0-9_])/.test(plie);
}
// ⚠️ CLI-01 (audit du 2026-11-10) : un pseudo est recopié dans des attributs et
// des gestionnaires partout dans l'interface, et `openUserProfile` retrouve un
// compte PAR PSEUDO. Le guillemet droit, les chevrons, l'accent grave et la barre
// oblique inverse n'y ont aucun usage légitime et ont servi au scénario
// d'injection : la base les refuse (`profiles_username_forme`, migration du
// 2026-11-12), le client les refuse AVANT, en français. L'apostrophe reste
// permise (« Zoé d'Annecy ») : `escapeJsArg` la traite.
const NOM_COMPTE_INTERDITS_RE = /["<>`\\]/;
function nomCompteCaracteresInterdits(v) {
  return NOM_COMPTE_INTERDITS_RE.test(String(v == null ? "" : v));
}
function nomCompteValide(v) {
  // Les blancs ne font pas une identité : « Ben   jamin » et «  Benjamin  »
  // ne doivent pas donner deux pseudos différents dans `profiles.username`.
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  if (s.length < NOM_COMPTE_MIN || s.length > NOM_COMPTE_MAX || nomCompteReserve(s) || nomCompteCaracteresInterdits(s)) return "";
  return s;
}

// ⚠️ LE NOM DOIT SURVIVRE À UN CHANGEMENT D'APPAREIL. On crée son compte sur le
// téléphone, on ouvre le lien de confirmation sur l'ordinateur : le `state`
// local de la création n'est plus là. La seule mémoire qui voyage avec le
// compte est `user_metadata` (auth.users), écrite par `signUp` et rendue avec
// CHAQUE session. `full_name`/`name` couvrent au passage le retour Google.
function nomCompteDepuisSession(session) {
  try {
    const m = (session && session.user && session.user.user_metadata) || {};
    return nomCompteValide(m.name || m.display_name || m.full_name || "");
  } catch (e) { return ""; }
}

// N'ÉCRASE JAMAIS un nom déjà choisi : la métadonnée est un filet pour le compte
// qui arrive sans rien, pas une autorité sur un profil existant (quelqu'un qui
// s'est renommé depuis les Paramètres ne doit pas retrouver son pseudo d'origine
// à chaque reconnexion). Les deux noms de REMPLISSAGE font exception, ce sont
// justement ceux que ce lot vient supprimer.
function appliquerNomCompte(session) {
  try {
    if (typeof state === "undefined" || !state) return "";
    state.user = state.user || {};
    const actuel = String(state.user.name || "").trim();
    const _remplissage = (n) => !n || n === "Passionn\u00e9" || n === "Profil" || n === "Moi";
    if (!_remplissage(actuel)) return actuel;
    const nom = nomCompteDepuisSession(session);
    if (!nom) return actuel;
    state.user.name = nom;
    state.user.general = state.user.general || {};
    // `general.username` est l'identité PUBLIQUE (celle poussée dans `profiles`)
    // et prime sur `state.user.name` dans `supaEnsureProfileExists` : la laisser
    // vide, c'est laisser le repli « Profil » gagner la course.
    if (_remplissage(String(state.user.general.username || "").trim())) state.user.general.username = nom;
    try { saveState(); } catch (e) {}
    return nom;
  } catch (e) { return ""; }
}

async function onbDoAuth() {
  // VRAIS NOMS (2026-12-16) : la création exige le vrai prénom et le vrai nom.
  // Le nom affiché (`authName`, caché) en est la concaténation : tout le reste
  // du parcours (`nomCompteValide`, métadonnées, profil local) reste inchangé.
  let _vraiNom = null;
  if (_authMode === "signup") {
    _vraiNom = vraiNomDepuisChamps("authPrenom", "authNom");
    if (_vraiNom.erreur) { _showAuthMsg(_vraiNom.erreur, "error"); return; }
    const _champNom = document.getElementById("authName");
    if (_champNom) _champNom.value = _vraiNom.complet;
  }
  const email = (document.getElementById("authEmail")?.value || "").trim();
  const pwd = document.getElementById("authPassword")?.value || "";
  const nom = nomCompteValide(document.getElementById("authName")?.value || "");
  const btn = document.getElementById("authSubmitBtn");

  // Le nom est le PREMIER champ de l'écran : son refus se prononce en premier,
  // sinon on renvoie quelqu'un vers le bas du formulaire pour un défaut du haut.
  if (_authMode === "signup" && !nom) {
    _showAuthMsg(nomCompteReserve(document.getElementById("authName")?.value || "")
      ? "Ce nom d'utilisateur est réservé : choisis-en un autre."
      : nomCompteCaracteresInterdits(document.getElementById("authName")?.value || "")
      ? "Ton nom d'utilisateur ne peut contenir ni guillemet droit, ni chevron, ni accent grave, ni barre oblique inverse."
      : "Choisis un nom d'utilisateur (" + NOM_COMPTE_MIN + " \u00e0 " + NOM_COMPTE_MAX + " caract\u00e8res).", "error");
    return;
  }
  // ⚠️ L'ANNÉE DE NAISSANCE EST DEMANDÉE À LA CRÉATION (2026-11-01). Le parcours
  // « Première visite » ne la demandait nulle part : la proposition IRL, qui exige
  // deux majeurs déclarés côté serveur, restait invisible pour tous les comptes nés
  // depuis le 2026-09-01.
  // ⚠️ SOUS 18 ANS, RIEN NE PART (relecture du 2026-11-04). La politique (§ 10) dit
  // que l'inscription est refusée : créer le compte garderait l'e-mail et l'année
  // d'une personne qu'on sait mineure. Le message laisse corriger une faute de frappe.
  // Ne pas confondre avec `admissionValiderAnnee` (app-07), où le compte existe déjà :
  // là, l'année part au serveur, qui en fait un refus durable.
  const _anneeNaissance = parseInt(document.getElementById("authBirthYear")?.value || "", 10);
  if (_authMode === "signup") {
    const _courante = new Date().getFullYear();
    if (!_anneeNaissance || _anneeNaissance < 1900 || _anneeNaissance > _courante) {
      _showAuthMsg("Indique ton ann\u00e9e de naissance.", "error");
      return;
    }
    if (_courante - _anneeNaissance < 18) {
      _showAuthMsg("PASSIO est r\u00e9serv\u00e9 aux 18 ans et plus. Si tu t'es tromp\u00e9 d'ann\u00e9e, corrige-la.", "error");
      return;
    }
  }

  // Validation de format stricte (en plus de la confirmation par e-mail Supabase).
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!EMAIL_RE.test(email)) { _showAuthMsg("Adresse e-mail invalide.", "error"); return; }
  if (pwd.length < MOT_DE_PASSE_MIN) { _showAuthMsg("Le mot de passe doit contenir au moins " + MOT_DE_PASSE_MIN + " caractères.", "error"); majAideMotDePasse(); return; }
  // ⚠️ EN CRÉATION SEULEMENT, ET ÇA N’AJOUTE AUCUNE RÈGLE : le serveur exige
  // déjà lettres + chiffres (« Password requirements »), mais il ne le disait
  // qu’APRÈS un aller-retour réseau, par un message traduit d’anglais. On le
  // dit avant, à côté de la liste des trois règles, qui montre laquelle manque.
  // ⚠️ JAMAIS en connexion : un mot de passe choisi avant ce réglage serveur
  // est parfaitement valide, le refuser à la porte enfermerait son compte.
  if (_authMode === "signup" && !motDePasseAccepte(pwd)) {
    _showAuthMsg("Le mot de passe doit mélanger des lettres et des chiffres.", "error");
    majAideMotDePasse();
    return;
  }
  // ⚠️ LE CONSENTEMENT EST UNE CONDITION D'INSCRIPTION, PAS UNE DÉCORATION.
  // Il est demandé au SEUL moment où un contrat se forme (la création de
  // compte) : l'exiger à la connexion redemanderait son accord à quelqu'un qui
  // l'a déjà donné. La case n'est à l'écran qu'en mode `signup` (switchAuthTab),
  // donc en mode `signin` cette garde ne peut pas se déclencher.
  if (_authMode === "signup" && !document.getElementById("authConsent")?.checked) {
    _showAuthMsg("Pour créer ton compte, accepte les conditions générales et la politique de confidentialité.", "error");
    _amenerConsentementAuxYeux();
    return;
  }
  // L'instant de l'accord : celui où la personne a coché, jamais celui où le
  // serveur répond. La MÊME valeur part dans `user_metadata` et dans l'état
  // local — deux horodatages pour un seul geste seraient une trace inexploitable.
  const _cguAccepteA = new Date().toISOString();
  if (authHorsLigne()) return;

  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="auth-loading"></span>' + (_authMode === "signin" ? "Connexion…" : "Création…"); }

  // ⚠️ LA PORTE EST FIGÉE ICI, pour le `catch`. Après une inscription réussie,
  // `switchAuthTab("signin")` change `_authMode` à l'intérieur du même `try` :
  // une exception levée ensuite partait en `kind: "signin"`, attribuée à une
  // porte que personne n'avait poussée.
  const _mode = _authMode;

  // LOT E : l'INTENTION, avant l'appel. Le seul signal qui existait était la
  // requête HTTP du hook fetch — muette sur le mode et sur l'issue que l'app lit.
  // Clé `kind` (pas `mode`) : track() pose `mode: pwa|web` sur CHAQUE événement
  // et une meta `mode` l'écraserait — le pilotage perdrait le support.
  try { window.tel && tel.action("auth_submitted", { kind: _authMode }); } catch (e) {}

  try {
    let result;
    // Jeton anti-robots : `undefined` tant que le captcha est inactif (appel inchangé).
    const handle = _mode === "signup" ? await lireIdentifiantInscription() : "";
    if (handle === null || _authMode !== _mode) {
      if (btn) { btn.disabled = false; btn.textContent = _authMode === "signup" ? "Créer mon compte" : "Se connecter"; }
      return;
    }
    const captchaToken = await captchaJeton();
    if (_authMode !== _mode || (_mode === "signup" && normaliserIdentifiant(document.getElementById("authHandle")?.value) !== handle)) {
      if (btn) { btn.disabled = false; btn.textContent = _authMode === "signup" ? "Créer mon compte" : "Se connecter"; }
      return;
    }
    if (_authMode === "signin") {
      result = await supa.auth.signInWithPassword(Object.assign({ email, password: pwd }, captchaToken !== undefined ? { options: { captchaToken } } : {}));
    } else {
      // ⚠️ LE NUMÉRO DE TÉLÉPHONE A ÉTÉ RETIRÉ DE L'INSCRIPTION (2026-09-10).
      // Il était OBLIGATOIRE — 8 à 15 chiffres, sans quoi l'inscription était
      // refusée — et il n'était lu NULLE PART : une recherche exhaustive du
      // dépôt ne rendait que la ligne qui l'écrivait. Aucun SMS, aucune
      // récupération de compte, aucune vérification n'en dépendait. Exiger une
      // donnée directement identifiante pour une finalité qui n'existe pas
      // enfreint la minimisation (RGPD art. 5.1.c), et la politique de
      // confidentialité affichée au même écran énumérait « adresse e-mail et
      // nom d'utilisateur » — elle ne le mentionnait même pas (art. 13).
      // Mesuré : 3 comptes sur 7 en portaient un en production.
      // S'il revient un jour, il revient FACULTATIF, avec sa finalité écrite
      // sous le champ et au §2 de la politique, et demandé au moment où il sert.
      //
      // `name` est la clé que relit `nomCompteDepuisSession` ; `display_name` est
      // celle qu'affiche le tableau de bord Supabase. Les deux portent la MÊME
      // valeur normalisée : deux orthographes du même pseudo seraient un piège.
      // ⚠️ LE CONSENTEMENT VOYAGE AVEC LE COMPTE, PAS AVEC L'APPAREIL (2026-09-10).
      // Il n'était écrit que dans `state.user.cgu`, EN MÉMOIRE, et n'atteignait
      // jamais le serveur : mesuré, ZÉRO trace sur 85 lignes `user_state`, y
      // compris pour le seul compte créé depuis la mise en place du dispositif.
      // Deux chemins l'effaçaient — le retour par « Se connecter » (`signUp` ne
      // rend pas de session depuis « Confirm email », donc aucun `saveState()`
      // n'intervient) et `purgeAccountScopedData()`, dont `STATE_KEY` est le
      // premier élément. En cas de litige — une rencontre qui tourne mal — rien
      // ne prouvait que la personne avait accepté l'art. 7 ni l'art. 10 : c'est
      // le bouclier lui-même qui était en cause.
      //
      // `user_metadata` est la SEULE mémoire qui voyage sans migration, et elle
      // est déjà le chemin du nom d'utilisateur depuis le 2026-09-09 : elle
      // survit à la confirmation d'e-mail, au changement d'appareil et à la
      // purge locale. La VERSION est aussi importante que la date — sans elle,
      // « a accepté » ne dit pas QUOI.
      // `invite_de` (app-06) : l'invitation voyage AVEC le compte. Le lien de
      // confirmation s'ouvre souvent dans un autre navigateur que celui où le
      // lien d'invitation a été ouvert — l'invitation locale n'y existe pas.
      const _invitation = (typeof invitationPourInscription === "function") ? invitationPourInscription() : {};
      result = await supa.auth.signUp({ email, password: pwd, options: Object.assign({ data: Object.assign({
        name: nom, display_name: nom,
        // Lues par le serveur à la création du profil (`profiles_vrai_nom`).
        ...(_vraiNom && !_vraiNom.erreur ? { first_name: _vraiNom.prenom, last_name: _vraiNom.nom } : {}),
        ...(handle ? { passio_signup_handle: handle } : {}),
        // Relue par `admissionRappelServeur` (app-07) à la première session,
        // qui la déclare enfin au serveur (`declare_birth_year`).
        birth_year: _anneeNaissance,
        cgu_version: PASSIO_CGU_VERSION,
        cgu_accepted_at: _cguAccepteA,
        confidentialite_version: PASSIO_CONFIDENTIALITE_VERSION,
      }, _invitation) }, captchaToken !== undefined ? { captchaToken } : {}) });
      // L'invitation est partie avec le compte : elle n'a plus rien à faire sur
      // l'appareil, où elle serait sinon reproposée au compte suivant.
      if (_invitation.invite_de && result && !result.error && typeof oublierInvitation === "function") oublierInvitation();
      // Copie locale pour le profil et les prochaines synchros.
      try {
        if (typeof state !== "undefined") {
          state.user = state.user || {};
          state.user.general = state.user.general || {};
          // Copie locale du nom public : sert au cas (rare) où `signUp` rend une
          // session — l'onboarding continue alors sans redemander le prénom.
          state.user.name = nom;
          state.user.general.username = nom;
          // ⚠️ L'année n'entre dans l'état que sur un compte créé AVEC une session : un
          // refus (« déjà utilisé ») ou une attente de confirmation laisserait sinon
          // l'année de cette saisie sur l'état du compte qui se reconnectera ensuite.
          // Sans session, `user_metadata` suffit (`admissionAnneeDuCompte`, app-07).
          if (result && !result.error && result.data && result.data.session) {
            state.user.birthYear = _anneeNaissance;
            state.user.isMinor = (new Date().getFullYear() - _anneeNaissance) < 18;
          }
          try { const el = document.getElementById("userName"); if (el) el.value = nom; } catch (e2) {}
          // Qui a accepté QUOI, et QUAND. Sans la version, une réécriture des
          // CGU rendrait la trace inexploitable : « a accepté » ne dit rien.
          // Même valeur que celle partie dans `user_metadata` : deux horodatages
          // différents pour un seul geste seraient une trace inexploitable.
          state.user.cgu = { version: PASSIO_CGU_VERSION, acceptedAt: _cguAccepteA, confidentialite: PASSIO_CONFIDENTIALITE_VERSION };
        }
      } catch (e) {}
    }
    // Le jeton est consommé par l'appel, réussi ou non.
    captchaReinitialiser();
    const { data, error } = result;
    if (error) {
      // ⚠️ LE REFUS DOIT SE PRONONCER LÀ OÙ L’ON TAPE. Sur la capture du
      // 2026-09-16, le bandeau du HAUT est à quatre champs du mot de passe —
      // sur un téléphone, il est hors de l’écran quand on regarde le champ, et
      // « choisis-en un autre » reste alors sans destinataire.
      // ⚠️ Le discriminant se prend sur le message BRUT, AVANT les réécritures
      // qui suivent (captcha, « déjà utilisé », quota d’e-mails) : après, la
      // table ne reconnaîtrait plus son propre refus.
      const _refusMdp = (traduireRefusMotDePasse(error.message || "") !== (error.message || ""));
      // LOT E : le refus tel que l'app le LIT, en code fermé (rcRefusAuth) —
      // jamais le message brut. Le hook fetch marque ces 400 `refus_attendu`
      // et les tait au pilotage ; « Email not confirmed » ou un captcha cassé
      // en série ne se voyaient donc nulle part.
      // Calculé UNE fois : le même code choisit le signal et, plus bas, le message.
      const _rc = rcRefusAuth(error);
      try { window.tel && tel.action(_authMode === "signin" ? "signin_refused" : "signup_refused", { rc: _rc }); } catch (e) {}
      // (2026-11-21) UNE PANNE PREND LE PAS SUR TOUTE TRADUCTION : service en
      // 5xx, e-mail qui ne part pas, requête jamais arrivée, SDK non chargé. Le
      // message brut partait à l'écran — de l'anglais, « {} », parfois une
      // adresse technique.
      // ⚠️ CALCULÉ AVANT les branches qui se décident sur le TEXTE du refus :
      // sous une panne, ce texte est celui d'un corps d'erreur quelconque, et
      // ses effets de bord (bloc de renvoi, signal de quota, aide au mot de
      // passe) seraient ceux d'un refus qui n'a pas eu lieu.
      const _panne = messagePanneAuth(_rc);
      let msg = traduireRefusCaptcha(error.message);
      if (msg.includes("Invalid login")) msg = "E-mail ou mot de passe incorrect.";
      // Compte SUSPENDU par la modération (MOD-01, 2026-09-15) : GoTrue rend
      // « User is banned » / `user_banned`. Le motif est dans sa cloche (notification
      // `moderation`, écrite par `scripts/moderation.js suspendre`) ; ici, l'écran
      // de connexion dit l'état et la voie de contestation — jamais le message brut.
      if (/banned/i.test(msg) || (error.code === "user_banned")) msg = "Ce compte est suspendu par la modération. Pour contester : " + PASSIO_EDITEUR.email;
      msg = traduireRefusMotDePasse(msg);
      if (msg.includes("already registered")) msg = "Cet e-mail est déjà utilisé. Connecte-toi.";
      // Seule sortie possible pour qui n'a jamais reçu le lien : sans ce renvoi,
      // le compte est inaccessible pour toujours (« déjà utilisé » à
      // l'inscription, « confirme ton e-mail » à la connexion, et rien d'autre).
      // ⚠️ `!_panne` : un 5xx dont le corps cite « Email not confirmed » ouvrait
      // le bloc « Renvoyer le lien » sous un message de panne.
      if (!_panne && msg.includes("Email not confirmed")) {
        msg = "Confirme ton e-mail avant de te connecter : ouvre le lien qu'on t'a envoyé, ou fais-le renvoyer juste en dessous.";
        _showResendConfirmation(email);
      }
      // ⚠️ LE MODE DE PANNE LE PLUS PROBABLE D'UN JOUR DE LANCEMENT, ET IL
      // S'AFFICHAIT EN ANGLAIS. Supabase impose 30 e-mails d'authentification
      // par HEURE à tout projet équipé d'un SMTP externe — un seau PARTAGÉ entre
      // l'inscription, le renvoi de lien et le mot de passe oublié. Au-delà, la
      // réponse est un 429 dont le message brut (« Email rate limit exceeded »)
      // partait tel quel dans une interface française. Le chemin « Renvoyer le
      // lien » traduisait déjà ce même refus ; c'est le chemin de L'INSCRIPTION,
      // celui qui compte le jour où on poste le lien, qui ne le faisait pas.
      //
      // Et surtout : la personne doit comprendre que son adresse n'est PAS
      // perdue, sinon elle s'en va pour de bon.
      // ⚠️ `!_panne` : « remaining connection slots are reserved: too many
      // connections » en 503 est une saturation du SERVICE. Elle émettait
      // `signup_quota_email` — une erreur prioritaire, gardée 7 jours, qui nomme
      // le quota d'e-mails — pour ce qui n'en est pas un.
      if (!_panne && /rate limit|too many|security purposes/i.test(msg)) {
        msg = "Beaucoup de monde s'inscrit en ce moment. Réessaie dans quelques minutes — ton adresse n'est pas perdue.";
        // Sans cette remontée, la panne est invisible : personne ne saura que
        // des inscriptions ont été refusées ce soir-là.
        try { if (window.tel && tel.error) tel.error("signup_quota_email", { screen: "auth" }); } catch (e) {}
      }
      if (_panne) _showPanneAuth(_panne); else _showAuthMsg(msg, "error");
      // Le même refus, à côté du champ, AVEC la sortie : « Proposer un mot de
      // passe » est juste en dessous. Un refus sans porte de sortie est ce qui
      // fait abandonner l’inscription.
      // ⚠️ `!_panne` : un 5xx dont le texte cite « password » n'est pas un refus
      // de mot de passe — en proposer un autre ne répare pas un service en panne.
      if (_refusMdp && !_panne && _authMode === "signup") {
        majAideMotDePasse(msg + " Le plus simple : touche « Proposer un mot de passe » juste en dessous.");
        try { document.getElementById("authPwdHint").scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
      }
      if (btn) { btn.disabled = false; btn.textContent = _authMode === "signin" ? "Se connecter" : "Créer mon compte"; }
      return;
    }
    if (_authMode === "signup") {
      // Avec « Confirm email » activé, Supabase NE renvoie PAS d'erreur si l'e-mail
      // existe déjà (anti-énumération) : il renvoie un user aux `identities` vides.
      // On le détecte pour garantir « un seul compte par e-mail ».
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        // ⚠️ switchAuthTab() VIDE #authMsg (il remet la classe et le texte à zéro) :
        // basculer AVANT d'écrire, sinon l'explication est effacée dans la
        // milliseconde et l'écran change sans un mot. Ces deux branches ne sont
        // atteignables que depuis l'activation de « Confirm email » (2026-08-30) —
        // le défaut était donc invisible tant que signUp rendait une session.
        try { window.tel && tel.action("signup_refused", { rc: "deja_utilise" }); } catch (e) {}
        switchAuthTab("signin");
        _showAuthMsg("Cet e-mail est déjà utilisé. Connecte-toi.", "error");
        // ⚠️ LA MÊME SORTIE QUE LES DEUX AUTRES BRANCHES (2026-09-18, relevé par
        // audit-passio). Quelqu'un qui n'a jamais reçu son lien ne sait plus si
        // son compte existe : le geste le plus naturel est de RECRÉER — et cette
        // branche répondait « déjà utilisé » sans proposer le renvoi. Le dernier
        // cul-de-sac sans porte de sortie, sur le chemin le plus probable.
        _showResendConfirmation(email);
        if (btn) { btn.disabled = false; btn.textContent = "Se connecter"; }
        return;
      }
      // Un compte vient de NAÎTRE (la branche « déjà utilisé » est sortie juste
      // au-dessus) : si un lien suivi a amené cet appareil, c'est la dernière
      // marche de son entonnoir au pilotage. Émis ICI, sur l'appareil d'arrivée,
      // et pas à la confirmation : le lien de confirmation s'ouvre souvent dans
      // un AUTRE navigateur, qui ne sait rien du lien d'arrivée.
      try { if (window.tel && tel.linkSignup) tel.linkSignup("email", { invite: !!(data && data.user && data.user.user_metadata && data.user.user_metadata.invite_de), compte: data && data.user && data.user.id }); } catch (e) {}
      // Pas de session → e-mail à confirmer. On NE rentre PAS dans l'app sans
      // adresse confirmée (exigence : « il faut une adresse mail valide »).
      if (!data?.session) {
        // LOT E : « compte créé, à confirmer ». Le marqueur (un horodatage,
        // rien d'autre) permet à boot/SIGNED_IN d'émettre `signup_confirmed`
        // avec le délai à la première session vue sur cet appareil
        // (signalerInscriptionConfirmee, app-08).
        try { window.tel && tel.action("signup_pending_confirmation"); } catch (e) {}
        if (window.PassioFirstRun) PassioFirstRun.noterConfirmationDiscussion();
        try { localStorage.setItem("passio_signup_pending", String(Date.now())); } catch (e) {}
        switchAuthTab("signin");
        _showAuthMsg("✅ Compte créé ! Vérifie tes e-mails (et les spams) pour confirmer, puis reviens te connecter.", "success");
        _showResendConfirmation(email);
        // L'installation se propose ici une seconde fois (2026-12-03) — la
        // première est le bandeau INSTALLER, dès l'ouverture (2026-12-04).
        // APRÈS `switchAuthTab`, qui la retire à chaque bascule.
        if (typeof proposerInstallationInscription === "function") proposerInstallationInscription();
        if (btn) { btn.disabled = false; btn.textContent = "Se connecter"; }
        return;
      }
    }
    if (data?.session?.user) {
      const uidCompte = data.session.user.id;
      // ⚠️ AVANT `MY_UID` ET AVANT `passio_uid` : `adopterCompteConnecte` se
      // décide sur l'identifiant PRÉCÉDEMMENT connu de cet appareil, et les
      // deux lignes suivantes l'effaçaient. Un état d'exploration anonyme (ou
      // celui d'un AUTRE compte) est purgé ici, donc avant que `saveState` +
      // le beacon de `pagehide` aient la moindre chance de le poster dans
      // `user_state` sous cette identité. Le rechargement repart d'un appareil
      // propre : `supaLoadUserState` restitue l'état du compte, qui fait foi.
      //
      // ⚠️ SUR LA SEULE BRANCHE `signin`, ET C'EST DÉLIBÉRÉ. Elle est la seule à
      // recharger : une inscription, elle, CONTINUE l'onboarding (âge, prénom)
      // dans l'état en cours, et purger+recharger ici jetterait ce que la
      // personne vient de saisir. Le compte neuf est couvert autrement — sa
      // première session complète repasse par `boot`, qui porte la même garde.
      if (_authMode === "signin") {
        // LOT E : connexion réussie. `flush` en keepalive AVANT le rechargement
        // (deux chemins ci-dessous) : sans lui l'événement attendrait le
        // minuteur de 3 s et partirait au `pagehide`, ou resterait en backlog.
        try { if (window.tel) { tel.action("signin_ok"); if (tel.flush) tel.flush({ keepalive: true }); } } catch (e) {}
      }
      if (_authMode === "signin" && await adopterCompteConnecte(uidCompte)) {
        window.location.reload();
        return;
      }
      // ⚠️ INSCRIPTION QUI REND UNE SESSION : l'état local (âge, prénom, passions
      // en cours de saisie) appartient à ce compte qui naît — on DÉCLARE la
      // propriété au lieu de l'adopter, sinon le handler `onAuthStateChange`
      // (app-08), qui adopte toute session arrivant sur une page qui n'en avait
      // pas, purgerait l'onboarding en cours.
      if (_authMode !== "signin") { try { attribuerEtatLocalAuCompte(uidCompte); } catch (e) {} }
      MY_UID = uidCompte;
      window.MY_UID = MY_UID;   // reflet pour telemetry.js / platform.js (`let` de portée script)
      try { passioParticipation(); } catch (_) {}
      localStorage.setItem("passio_uid", MY_UID);
      if (_authMode === "signin") {
        // Compte existant → marque onboardé et recharge : boot() lance l'app directement
        state.onboarded = true;
        saveState();
        window.location.reload();
        return;
      }
    }
    onbNext();
  } catch(e) {
    // (2026-11-21) Ce `catch` n'émettait rien et répondait « Pas de connexion
    // internet » à TOUTE exception : une connexion qui plantait sur un défaut de
    // code envoyait la personne vérifier son Wi-Fi, et le pilotage ne voyait rien.
    // `_mode`, pas `_authMode` : la porte POUSSÉE, figée en tête de fonction. Le
    // libellé du bouton, lui, suit l'onglet AFFICHÉ (`_authMode`) : après une
    // bascule, « Créer mon compte » sous l'onglet « Se connecter » serait faux.
    const _rcEx = signalerExceptionAuth(_mode, e);
    _showPanneAuth(messageExceptionAuth(_rcEx));
    if (btn) { btn.disabled = false; btn.textContent = _authMode === "signin" ? "Se connecter" : "Créer mon compte"; }
  }
}

async function onbSkipAuth() {
  // Auth anonyme Supabase : donne un vrai auth.uid() aux utilisateurs sans compte,
  // indispensable depuis les policies RLS strictes (sinon publication impossible).
  // ⚠️ onbNext() AVANT l'await : la promesse de signInAnonymously() peut rester
  // bloquée par le verrou auth interne de supabase-js (constaté 2026-06-12, selon
  // le timing) — l'onboarding restait figé sur l'écran auth. L'UI avance tout de
  // suite ; MY_UID est posé par le retour ci-dessous OU par onAuthStateChange (boot).
  //
  // ⚠️ Mais pendant cette fenêtre, MY_UID peut encore porter l'identifiant du compte
  // PRÉCÉDENT de cet appareil (restauré depuis passio_uid au boot). Une écriture
  // partie là partirait sous une identité qui n'est plus la nôtre. On l'efface donc
  // AVANT d'avancer : les fonctions d'écriture testent toutes `!MY_UID` et
  // s'abstiennent — ne rien écrire vaut mieux qu'écrire sous le nom d'un autre.
  MY_UID = null;
  window.MY_UID = null;
  try { passioParticipation(); } catch (_) {}
  try { localStorage.removeItem("passio_uid"); } catch (e) {}
  onbNext();
  try {
    if (supa && supa.auth && typeof supa.auth.signInAnonymously === "function") {
      const { data, error } = await supa.auth.signInAnonymously();
      if (!error && data && data.session) {
        MY_UID = data.session.user.id;
        window.MY_UID = MY_UID;
        try { passioParticipation(); } catch (_) {}
        // ⚠️ DÉCLARER LA PROPRIÉTÉ, PAS ADOPTER. `signInAnonymously` rend un
        // VRAI uuid : sans cette ligne, le handler `onAuthStateChange` (app-08)
        // verrait « un autre compte » que l'instantané pris au chargement, et
        // purgerait l'onboarding que la personne est en train de saisir. Cet
        // état-là appartient bien à la session qui vient de naître.
        try { attribuerEtatLocalAuCompte(MY_UID); } catch (e) {}
        try { localStorage.setItem("passio_uid", MY_UID); } catch(e) {}
        console.log("Session anonyme créée");
      } else if (error) {
        console.warn("Auth anonyme refusée:", error.message);
      }
    }
  } catch(e) { console.warn("Auth anonyme indisponible:", e); }
}

// ── Écran « Qu'est-ce qui te passionne ? » (spec §5) ─────────────────────────
//
// Trois écarts corrigés par rapport à l'écran d'origine :
//
// ① Le plafond était de 3. La spec demande 1 minimum, 3 en recommandation, 7 au
//    maximum : « ne pas bloquer un utilisateur qui n'a réellement qu'une passion
//    forte simplement pour satisfaire un chiffre produit ».
// ② La copie disait « Chacune crée un profil dédié ». Depuis le lot 1 (V2),
//    c'est FAUX : un seul profil de départ est créé, les autres passions restent
//    des intérêts de Fil. L'écran promettait une mécanique que le code ne fait
//    plus.
// ③ Le profil de départ était choisi en silence (`selectedPassions[0]`).
//    La spec : « Ainsi, le choix n'est pas silencieux. »
//
// Tout est derrière onbV2Actif() : drapeau à false → ancienne copie, ancien
// plafond, aucune recherche, aucun sélecteur de départ.
var ONB_MAX_PASSIONS = 7;      // plafond V2 (spec §5)
var ONB_MAX_PASSIONS_V1 = 3;   // plafond historique, conservé pour le repli
var ONB_SEARCH_SEUIL = 12;     // « permettre la recherche si le catalogue devient long »

function onbMaxPassions() {
  if (!onbV2Actif()) return ONB_MAX_PASSIONS_V1;
  // ⚠️ LE CHOIX DE L'ONBOARDING SUIT LE PLAFOND DU COMPTE (2026-09-18). Depuis
  // que chaque passion choisie ici devient une passion du compte (`onbFinish`),
  // laisser cocher sept passions pour n'en garder que trois serait un mensonge
  // d'interface. `PASSIONS_OFFERTES` vit dans app-06, chargé APRÈS ce fichier :
  // lu paresseusement ; plafond coupé (compte de l'éditeur) = les sept de la spec.
  var max = ONB_MAX_PASSIONS;
  try {
    if (typeof plafondPassionsActif === "function" && plafondPassionsActif()
        && typeof PASSIONS_OFFERTES !== "undefined") max = Math.min(max, PASSIONS_OFFERTES);
  } catch (e) {}
  return max;
}

function renderPassionGrid() {
  const grid = $("#passionGrid");
  if (!grid) return;
  const v2 = onbV2Actif();
  const all = allPassions();

  const titreEl = $("#onbPassionsTitle");
  const texteEl = $("#onbPassionsText");
  if (titreEl) titreEl.textContent = v2 ? "Qu'est-ce qui te passionne ?" : "Tes premières passions";
  if (texteEl) {
    texteEl.textContent = v2
      ? "Choisis ce que tu veux voir dans ton Fil. Tu pourras tout modifier plus tard."
      : "Choisis 1 à 3 passions. Chacune crée un profil dédié.";
  }

  // ── Lot flat_passions_v1 : la grille devient une RECHERCHE ────────────────
  // « Recherche et choisis directement ce que tu aimes. » On ne fait plus
  // choisir dans une grille de 19 tuiles : on tape « Enduro », et c'est tout.
  //
  // ⚠️ MONTÉ UNE SEULE FOIS (`monterOnboarding` porte le garde). Cette fonction
  // est rappelée à CHAQUE sélection : re-monter le composant viderait le champ
  // et refermerait le clavier à chaque passion cochée.
  //
  // Hors lot, la suite de la fonction s'exécute exactement comme avant.
  if (typeof PassioFlatUI !== "undefined" && PassioFlatUI.actif()) {
    if (titreEl) titreEl.textContent = "Qu'est-ce qui te passionne ?";
    if (texteEl) texteEl.textContent = "Recherche et choisis directement ce que tu aimes.";
    const champHisto = $("#onbPassionSearch");
    if (champHisto) champHisto.style.display = "none";   // le sélecteur a le sien
    PassioFlatUI.monterOnboarding(grid, {
      selection: selectedPassions,
      max: onbMaxPassions(),
      onChangement: function (ids) {
        // On VIDE et on remplit le tableau en place. `selectedPassions` est
        // un `let` de portée script — donc absent de `window` : le réaffecter
        // depuis un autre fichier serait impossible, et `onbFinish` lit
        // `selectedPassions[0]` comme passion de départ.
        selectedPassions.length = 0;
        ids.forEach(function (id) { selectedPassions.push(id); });
        renderOnbStarter();
      },
    });
    renderOnbStarter();
    return;
  }

  // Recherche : n'apparaît qu'en V2 et qu'au-delà du seuil — un champ de
  // recherche au-dessus de douze tuiles ajoute une étape sans rien filtrer.
  const rechercheEl = $("#onbPassionSearch");
  const rechercheActive = v2 && all.length > ONB_SEARCH_SEUIL;
  let filtre = "";
  if (rechercheEl) {
    rechercheEl.style.display = rechercheActive ? "block" : "none";
    if (rechercheActive) filtre = (rechercheEl.value || "").trim().toLowerCase();
  }

  let visibles = all;
  if (filtre) {
    visibles = all.filter(function (p) {
      // Une passion déjà cochée reste visible même hors résultats : la voir
      // disparaître donnerait à croire qu'elle a été décochée.
      if (selectedPassions.includes(p.id)) return true;
      return String(p.label || "").toLowerCase().indexOf(filtre) >= 0
          || String(p.id || "").toLowerCase().indexOf(filtre) >= 0;
    });
  }

  const depart = v2 ? selectedPassions[0] : null;
  const tiles = visibles.map(p => `
    <div class="passion-tile ${selectedPassions.includes(p.id) ? "selected" : ""} ${p.custom ? "passion-custom" : ""}"
         data-passion="${escapeHtml(p.id)}"
         onclick="togglePassion('${escapeJsArg(p.id)}')">
      <div class="passion-tile-emoji">${p.emoji}</div>
      <div class="passion-tile-label">${escapeHtml(p.label)}</div>
      ${p.custom ? '<div class="passion-custom-badge">custom</div>' : ''}
      ${p.id === depart ? '<div class="passion-depart-badge" data-depart="1" style="position:absolute;top:4px;left:5px;font-size:11px;">★</div>' : ''}
    </div>
  `).join("");
  // ⛔ Tuile masquée tant que `passionsPersoSuspendues()` : voir la note de
  // `openCreateCustomPassion`. Le garde du point de convergence reste en place.
  const createTile = passionsPersoSuspendues() ? "" : `
    <div class="passion-tile passion-tile-create" onclick="openCreateCustomPassion()">
      <div class="passion-tile-emoji">＋</div>
      <div class="passion-tile-label">Créer la mienne</div>
    </div>
  `;
  // Tuile masquée tant que la création est suspendue (hotfix 2026-08-30) : une
  // porte qui refuse au tap est un cul-de-sac. Le garde d'`openCreateCustomPassion`
  // reste en place — il couvre tout appelant que ce masquage oublierait.
  const _peutCreer = !(typeof passionsPersoSuspendues === "function" && passionsPersoSuspendues());
  grid.innerHTML = tiles + ((filtre || !_peutCreer) ? "" : createTile);

  renderOnbStarter();
}

// Le profil de départ, énoncé et modifiable (spec §5).
//
// Le tap sur une tuile est déjà pris : il coche/décoche. Le surcharger pour
// « promouvoir en départ » rendrait le décochage imprévisible. D'où une rangée
// dédiée sous la grille, où le tap ne veut dire qu'une chose.
function renderOnbStarter() {
  const hote = $("#onbStarter");
  if (!hote) return;
  if (!onbV2Actif() || selectedPassions.length === 0) {
    hote.style.display = "none";
    hote.innerHTML = "";
    return;
  }

  const depart = selectedPassions[0];
  const puces = selectedPassions.map(function (id) {
    const p = passionById(id);
    const actif = id === depart;
    return '<button type="button" class="onb-starter-chip" data-passion-depart="' + escapeHtml(id) + '"'
      + ' onclick="setStarterPassion(\'' + escapeJsArg(id) + '\')"'
      + ' aria-pressed="' + (actif ? "true" : "false") + '"'
      + ' style="display:inline-flex;align-items:center;gap:5px;padding:7px 11px;border-radius:999px;font-size:12px;'
      + 'cursor:pointer;min-height:34px;border:1.5px solid ' + (actif ? "var(--accent)" : "var(--border)") + ';'
      + 'background:' + (actif ? "var(--accent)" : "var(--bg-card)") + ';'
      + 'color:' + (actif ? "#fff" : "var(--text)") + ';font-weight:' + (actif ? "700" : "600") + ';">'
      + (actif ? "★ " : "") + (p && p.emoji ? p.emoji : "✨") + " " + escapeHtml((p && p.label) ? p.label : id)
      + '</button>';
  }).join("");

  hote.innerHTML =
      '<div style="font-size:12px;font-weight:700;margin-bottom:5px;">Ta passion de départ</div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + puces + '</div>'
    + '<div style="font-size:11px;color:var(--muted);margin-top:6px;line-height:1.45;">'
    +   'Tu pourras ajouter d\'autres passions ensuite. Les autres passions choisies '
    +   'alimentent ton Fil sans que tu aies à les créer.'
    + '</div>';
  hote.style.display = "block";
}

// Désigne la passion de départ en la plaçant en tête : `selectedPassions[0]` est
// la seule définition du profil de départ (onbFinish la lit là), et l'ordre de
// la liste n'a pas d'autre usage que celui-là.
function setStarterPassion(id) {
  const idx = selectedPassions.indexOf(id);
  if (idx <= 0) return;                     // absente, ou déjà en tête
  selectedPassions.splice(idx, 1);
  selectedPassions.unshift(id);
  renderPassionGrid();
}

// ⛔ CRÉATION DE PASSIONS PERSONNALISÉES SUSPENDUE
// (hotfix du 2026-08-30, MAINTENUE sur ADR-010 par arbitrage de Benjamin
//  le 2026-08-31.)
//
// LE MOTIF TECHNIQUE. Une passion personnalisée reçoit un id `custom_<slug>_<rand>`
// qui ne vit que dans l'état local. Or `posts`, `profiles`, `stories`, `events`
// et `conversations` portent une clé étrangère vers `passions(id)`, table qui
// n'a qu'une policy SELECT : aucun client ne peut y insérer la ligne. Publier
// dans une telle passion échoue en 23503, définitivement.
//
// ⚠️ LE MOTIF PRODUIT, qui décide seul de la question. La sortie A permettait de
// la garder comme centre d'intérêt du fil, puisque le filtre de lecture est
// 100 % local. Mais une passion non canonique ne peut alimenter AUCUN contenu
// serveur : la conserver comme NOUVEAU centre d'intérêt créerait un filtre sans
// contenu — une fonctionnalité qui ne peut rien montrer. ADR-010 ne rouvre donc
// pas cette porte.
//
// CE QUI N'EST PAS TOUCHÉ : les passions déjà créées restent dans
// `state.user.customPassions`, restent publiées dans le jsonb `profiles.passions`
// (qui ne porte aucune clé étrangère), et leurs publications restent en place.
// Aucune suppression, aucune transformation.
//
// LA SUITE : « Proposer une passion », avec validation avant ajout au référentiel
// canonique. Hors périmètre d'ADR-010.
//
// ⚠️ Masquer les tuiles NE SUFFIT PAS : un appelant futur passerait à côté du
// masquage. Garder sans masquer offrirait une porte qui refuse au tap. Les deux
// sont nécessaires — c'est le point de convergence qui fait foi.
function passionsPersoSuspendues() { return true; }

function openCreateCustomPassion() {
  if (passionsPersoSuspendues()) {
    openModal('\
      <div class="modal-handle"></div>\
      <div class="modal-title">Créer ta passion</div>\
      <div style="font-size:13px;color:var(--muted);line-height:1.6;margin-bottom:16px;">\
        La création de passions personnalisées est <b>momentanément indisponible</b>.\
        Une passion à toi ne peut pas encore recevoir de contenu : tu te retrouverais\
        avec un filtre qui ne montre rien.<br/><br/>\
        Tes passions déjà créées ne sont pas touchées : elles restent sur ton profil.\
        Choisis une passion du catalogue pour publier dès maintenant.\
      </div>\
      <button class="btn primary block" onclick="closeModal()">J\'ai compris</button>\
    ');
    return;
  }

  const palette = [
    { emoji: "⭐", color: "#8b5cf6" },
    { emoji: "🎯", color: "#8b5cf6" },
    { emoji: "🔥", color: "#7c3aed" },
    { emoji: "💡", color: "#7c3aed" },
    { emoji: "🌿", color: "#8b5cf6" },
    { emoji: "🎭", color: "#a78bfa" },
    { emoji: "⚡", color: "#a78bfa" },
    { emoji: "🛸", color: "#a78bfa" },
    { emoji: "🧩", color: "#a78bfa" },
    { emoji: "🦄", color: "#c4b5fd" },
    { emoji: "🌈", color: "#7c3aed" },
    { emoji: "♟", color: "#8b5cf6" },
  ];
  window._customPassionDraft = { emoji: "⭐", color: "#8b5cf6" };

  // Voir les demandes en attente
  var pending = JSON.parse(localStorage.getItem("passio_passion_requests") || "[]");
  var pendingHTML = pending.length ? '<div style="margin-bottom:14px;"><div style="font-weight:700;font-size:12px;color:var(--text);margin-bottom:6px;">Mes demandes en cours</div>' +
    pending.map(function(r) {
      var statusColor = r.status === "approved" ? "#10b981" : r.status === "rejected" ? "#ef4444" : "#f59e0b";
      var statusLabel = r.status === "approved" ? "Approuvée" : r.status === "rejected" ? "Refusée" : "En attente";
      return '<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--bg-card);border:1px solid var(--border);border-radius:10px;margin-bottom:4px;">' +
        '<span style="font-size:18px;">' + r.emoji + '</span>' +
        '<div style="flex:1;"><div style="font-weight:700;font-size:12px;">' + escapeHtml(r.name) + '</div><div style="font-size:10px;color:var(--muted);">' + escapeHtml(r.reason || "") + '</div></div>' +
        '<span style="font-size:10px;font-weight:700;color:' + statusColor + ';">' + statusLabel + '</span>' +
      '</div>';
    }).join("") + '</div>' : '';

  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Créer ta passion</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:14px;line-height:1.5;">Ta passion est ajoutée tout de suite, rien que pour toi : elle sert à choisir ce que tu vois dans ton fil. Elle n'entre pas dans le catalogue commun, et on ne peut pas encore publier dedans.</div>

    ${pendingHTML}

    <label class="field">
      <span>Nom de la passion</span>
      <input type="text" class="input" id="customPassionName" placeholder="Ex: Astronomie, Jonglage, Calligraphie…" maxlength="30" />
    </label>

    <label class="field">
      <span>Pourquoi cette passion ?</span>
      <textarea class="textarea" id="customPassionReason" placeholder="Décris en quelques mots pourquoi tu veux cette catégorie, combien de personnes seraient intéressées…" maxlength="200" style="min-height:70px;"></textarea>
    </label>

    <label class="field">
      <span>Es-tu créateur/influenceur dans ce domaine ?</span>
      <div style="display:flex;gap:8px;margin-top:4px;">
        <button class="pill" id="creatorYes" onclick="document.getElementById('creatorYes').classList.add('active');document.getElementById('creatorNo').classList.remove('active');">Oui</button>
        <button class="pill" id="creatorNo" onclick="document.getElementById('creatorNo').classList.add('active');document.getElementById('creatorYes').classList.remove('active');">Non</button>
      </div>
    </label>

    <label class="field">
      <span>Lien vers ton contenu (optionnel)</span>
      <input type="url" class="input" id="customPassionLink" placeholder="https://instagram.com/..." maxlength="100" />
    </label>

    <div class="field">
      <span class="field-label">Choisis un symbole</span>
      <div class="emoji-palette" id="customEmojiPalette">
        ${palette.map((opt, i) => `
          <button type="button" class="emoji-chip ${i === 0 ? 'selected' : ''}" data-emoji="${escapeHtml(opt.emoji)}" data-color="${escapeHtml(opt.color)}" onclick="selectCustomEmoji('${escapeJsArg(opt.emoji)}','${escapeJsArg(opt.color)}')">${opt.emoji}</button>
        `).join("")}
      </div>
    </div>

    <div class="field">
      <span class="field-label">Aperçu</span>
      <div class="passion-preview" id="customPassionPreview">
        <div class="passion-tile selected" style="max-width:120px;">
          <div class="passion-tile-emoji" id="previewEmoji">⭐</div>
          <div class="passion-tile-label" id="previewLabel">Ma passion</div>
        </div>
      </div>
    </div>

    <div style="background:rgba(139,92,246,0.06);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:14px;">
      <div style="font-size:11px;color:var(--text);line-height:1.5;">
        <b>Critères d'approbation :</b><br>
        · La passion n'existe pas déjà dans PASSIO<br>
        · Elle concerne un centre d'intérêt réel et partagé<br>
        · Elle respecte les règles de la communauté<br>
        · Les créateurs/influenceurs sont prioritaires
      </div>
    </div>

    <button class="btn primary block" onclick="submitPassionRequest()">Envoyer ma demande</button>
  `);
  setTimeout(() => {
    const input = document.getElementById("customPassionName");
    if (input) {
      input.addEventListener("input", () => {
        const v = input.value.trim();
        const lbl = document.getElementById("previewLabel");
        if (lbl) lbl.textContent = v || "Ma passion";
      });
      input.focus();
    }
  }, 60);
}

function selectCustomEmoji(emoji, color) {
  window._customPassionDraft = { emoji, color };
  const prev = document.getElementById("previewEmoji");
  if (prev) prev.textContent = emoji;
  const chips = document.querySelectorAll("#customEmojiPalette .emoji-chip");
  chips.forEach(c => c.classList.toggle("selected", c.getAttribute("data-emoji") === emoji));
  const tile = document.querySelector("#customPassionPreview .passion-tile");
  if (tile) tile.style.borderColor = color;
}

function submitPassionRequest() {
  const input = document.getElementById("customPassionName");
  const name = input ? input.value.trim() : "";
  if (name.length < 2) { toast("Donne un nom à ta passion (2+ caractères)"); return; }
  const reason = (document.getElementById("customPassionReason") || {}).value || "";
  const link = (document.getElementById("customPassionLink") || {}).value || "";
  const isCreator = document.getElementById("creatorYes") && document.getElementById("creatorYes").classList.contains("active");
  const draft = window._customPassionDraft || { emoji: "⭐", color: "#8b5cf6" };

  const request = {
    id: "req_" + uid(),
    name: name,
    emoji: draft.emoji,
    color: draft.color,
    reason: reason,
    link: link,
    isCreator: isCreator,
    status: "pending",
    createdAt: Date.now(),
  };

  // Sauvegarder la demande localement
  var requests = JSON.parse(localStorage.getItem("passio_passion_requests") || "[]");
  requests.unshift(request);
  localStorage.setItem("passio_passion_requests", JSON.stringify(requests));

  // Envoyer dans Supabase si disponible
  if (typeof supa !== "undefined") {
    try {
      supa.from("passion_requests").insert({
        id: request.id,
        user_id: MY_UID,
        name: name,
        emoji: draft.emoji,
        reason: reason,
        link: link,
        is_creator: isCreator,
        status: "pending",
        created_at: new Date().toISOString(),
      });
    } catch(e) {}
  }

  closeModal();
  // ⚠️ Ce message annonçait « Demande envoyée ! Tu seras notifié quand elle sera
  // examinée », et la modale promettait une revue « par l'équipe PASSIO […] sous
  // 48h ». Aucune revue n'a jamais existé : le code auto-approuvait après cinq
  // secondes. Une promesse de modération humaine qu'aucun humain ne tient n'est
  // pas un détail de formulation — on dit ce que le produit fait.
  toast("Passion ajoutée à tes passions", "success");

  // Ajout IMMÉDIAT. C'était un `setTimeout(…, 5000)` commenté « Simuler une
  // approbation après 5 secondes pour la démo » : la passion n'existait donc pas
  // pendant 5 secondes, et le toast de succès mentait sur son propre effet.
  // La passion est PERSONNELLE (`state.user.customPassions`, jamais publiée) :
  // il n'y a rien à approuver, et personne pour le faire.
  (function() {
    var reqs = JSON.parse(localStorage.getItem("passio_passion_requests") || "[]");
    var req = reqs.find(function(r) { return r.id === request.id; });
    if (req) {
      req.status = "approved";
      localStorage.setItem("passio_passion_requests", JSON.stringify(reqs));

      // Créer la passion automatiquement
      var newPassion = {
        id: "custom_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 20) + "_" + Math.random().toString(36).slice(2, 6),
        emoji: draft.emoji,
        label: name,
        color: draft.color,
        custom: true,
        approved: true,
        createdAt: Date.now(),
      };
      if (!state.user.customPassions) state.user.customPassions = [];
      state.user.customPassions.push(newPassion);
      saveState();
      if (typeof renderExplorer === "function") renderExplorer();
    }
  })();
}

function saveCustomPassion() {
  // Redirige vers le nouveau flow de demande
  submitPassionRequest();
}

function togglePassion(id) {
  const idx = selectedPassions.indexOf(id);
  if (idx >= 0) selectedPassions.splice(idx, 1);
  else {
    const max = onbMaxPassions();
    if (selectedPassions.length >= max) { toast("Max " + max + " passions pour commencer"); return; }
    selectedPassions.push(id);
  }
  renderPassionGrid();
}

// ── Onboarding V2 — intérêts Feed ────────────────────────────────────────────
// Drapeau de repli. Mettre window.PASSIO_ONBOARDING_V2 = false AVANT le boot
// rebascule tout le lot sur l'ancien parcours, sans toucher au code.
function onbV2Actif() {
  try { return window.PASSIO_ONBOARDING_V2 !== false; } catch (e) { return true; }
}

// SOURCE DE VÉRITÉ des intérêts du Fil.
//
// Il y en avait deux, jamais synchronisées : `_activeFeedPassions` (Set runtime,
// lu par le rendu) et `state.selectedFeedPassions` (déclaré app-02 l.58, validé
// au chargement… et JAMAIS écrit ni lu ailleurs — état mort). Résultat mesuré le
// 2026-08-22 : les passions choisies à l'inscription n'alimentaient pas le Fil,
// et aucun filtre ne survivait à un rechargement.
//
// Cette fonction est le seul endroit qui écrit les deux à la fois. Tout appelant
// qui modifie les intérêts DOIT passer par ici, sinon la divergence revient.
// ══════════════════════════════════════════════════════════════════════════
// SÉLECTIONS DU FIL — « Suivis », passions et envies, en OU INCLUSIF
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ CE QUI CHANGE PAR RAPPORT À ADR-010, et pourquoi. ADR-010 avait posé deux
// VUES EXCLUSIVES : « Accueil » (union passions + suivis) et « Suivis » (rien
// d'autre). Toucher une passion quittait « Suivis », et allumer « Suivis »
// grisait les passions — la contradiction était rendue impossible plutôt
// qu'affichée. La refonte multi-passion remplace cette exclusivité par une
// SÉLECTION ADDITIVE : « Suivis » est un critère au même titre qu'une passion
// ou qu'une envie, et il reste coché pendant qu'on en ajoute d'autres.
//
// Une publication entre dans le fil si elle satisfait AU MOINS UN critère coché :
//     auteur suivi   OU   passion cochée   OU   envie cochée
// Les résultats sont fondus dans UNE liste, dédupliquée par `p.id`, puis classés
// par le moteur existant (`rankFeedPosts` / bonus d'intention). Aucune section
// par source, par passion ni par envie.
//
// ⚠️ CE QUI NE REVIENT PAS EN ARRIÈRE — la persistance. L'ancienne bascule
// `_showFollowingFeed` était une variable de portée script jamais écrite : elle
// repartait à `false` à chaque ouverture, donc suivre quelqu'un n'avait aucun
// effet durable. « Suivis » vit désormais dans `state.feedFollowingOn`,
// sauvegardé, et les deux anciennes vues s'y migrent à `true` (loadState).
//
// ⚠️ Ces sélections sont un état de LECTURE. Elles ne touchent jamais à la
// passion de publication (`currentProfileId`) — cf. ADR-010, décision 6.
// ══════════════════════════════════════════════════════════════════════════
// LA BULLE DE PASSION — UN SEUL COMPOSANT, DEUX SURFACES
// ──────────────────────────────────────────────────────────────────────────
// Le Fil (multi-sélection) et le Profil (choix unique) affichent désormais la
// MÊME bulle : mêmes classes `.profile-tile*`, donc mêmes dimensions, mêmes
// espacements, mêmes états visuels. C'est une exigence de la refonte
// multi-passion (§1 et §7), et c'est aussi une leçon de ce dépôt : les deux
// tables de libellés de mood, puis les deux écrans de profil, avaient divergé
// parce que chacun portait sa copie du rendu.
//
// ⚠️ LE GESTIONNAIRE N'EST PAS UNE CHAÎNE LIBRE. `action` désigne l'un des
// quatre gestes possibles, et chaque branche écrit son appel EN TOUTES LETTRES
// ci-dessous. Laisser l'appelant fournir la chaîne d'`onclick` aurait fait
// entrer une valeur non relue dans un attribut `on*` — exactement ce que
// `audit:echappement` refuse, et il a raison : un gestionnaire doit se relire à
// l'oeil, sans remonter la provenance de la chaîne. Seul `arg` circule, et il
// passe par `escapeJsArg`.
//
// Champs : { emoji, label, photoUrl, fallbackUrl, count, selected, dimmed,
//            action, arg, title, tileKey }
function _passionTileOnclick(action, arg) {
  var a = escapeJsArg(String(arg == null ? "" : arg));
  if (action === "feedFollowing")  return "toggleFeedFollowing()";
  if (action === "feedPassion")    return "toggleProfileFilter('" + a + "')";
  if (action === "profilePassion") return arg == null ? "setProfilePassion(null)" : "setProfilePassion('" + a + "')";
  if (action === "visitedPassion") return "setVisitedPassion('" + a + "')";
  return "";
}

// ⚠️ PAS D'ACTIVATION CLAVIER ICI, ET C'EST DÉLIBÉRÉ (mesuré le 2026-08-31).
// Une bulle est un `<div role="button" tabindex="0">`, donc Entrée et Espace
// doivent l'activer — mais `app-08` porte DÉJÀ un délégué générique qui active
// tout `[role="button"]` non natif, et il est le bon endroit pour ça. Ajouter
// ici un second écouteur produisait DEUX activations pour une touche.
//
// Tant que le geste était une AFFECTATION (`filtre = 'pp_pod'`), la répétition
// était idempotente et invisible ; devenue une BASCULE avec la multisélection,
// elle s'annulait — la touche ne faisait plus rien du tout, sans la moindre
// erreur. Le délégué d'app-08 documente exactement ce piège à propos des
// `.nav-item`, qu'il exclut « pour ne pas activer deux fois ».
//
// Règle générale : ne jamais ajouter d'activation clavier pour un `role="button"`
// dans ce dépôt — elle existe, une fois, dans `app-08`.

function passionTileHTML(o) {
  o = o || {};
  var emoji = String(o.emoji || "✨");
  var label = String(o.label || "Passion");
  var selected = !!o.selected;
  var dimmed = !!o.dimmed;
  // ⚠️ UNE VIGNETTE QUI NE CHARGE PAS S'EFFACE (2026-11-10). Sans `onerror`, une
  // image en échec (hors ligne, relais d'images en panne, bloqueur de contenu)
  // laissait l'icône « image cassée » du navigateur et le texte alternatif
  // tronqué dans chaque bulle — la première rangée du fil et l'en-tête du
  // profil. Effacée, la bulle garde son fond. Avec
  // `fallbackUrl`, on l'essaie d'abord, UNE fois (`data-repli`) : une image de
  // repli elle-même en échec ne boucle pas.
  // ⚠️ `visibility`, JAMAIS `display` : `display` reste l'autorité de la MISE EN
  // PAGE (le lot UI-7 vérifie que la bulle porte une vignette et non le glyphe) ;
  // un échec de chargement n'est pas une décision de mise en page. Mesuré : avec
  // `display: none`, `ui-v7-lot` §3 lisait « pas de vignette » là où seule
  // l'image de démonstration manquait (404 hors Netlify).
  // L'attribut ENTIER est écrit d'un seul tenant : `audit:echappement` lit le
  // contexte dans le littéral qui précède l'interpolation — `onerror="` doit y
  // être, sinon `this.src='` passe pour un attribut d'URL. `fallbackUrl` vient
  // de `passionPhotoFallback` (catalogue interne), jamais d'un autre compte.
  var surErreur = o.fallbackUrl
    ? ' onerror="if(this.dataset.repli){this.onerror=null;this.style.visibility=\'hidden\';}else{this.dataset.repli=\'1\';this.src=\'' + escapeJsArg(o.fallbackUrl) + '\';}"'
    : ' onerror="this.onerror=null;this.style.visibility=\'hidden\';"';
  var avatarContent = o.photoUrl
    ? '<img loading="lazy" decoding="async" class="profile-tile-photo" ' + passioMediaProteges.attributImage(passioThumb(o.photoUrl, 192)) + '="' + safeUrlAttr(passioThumb(o.photoUrl, 192)) + '" alt="' + escapeHtml(label) + '"'
      + surErreur
      + '/>'
      + '<span class="profile-tile-glyph" aria-hidden="true">' + escapeHtml(emoji) + '</span>'
    : escapeHtml(emoji) + '<span class="profile-tile-glyph" aria-hidden="true">' + escapeHtml(emoji) + '</span>';
  // ⚠️ PLUS DE PASTILLE D'EMOJI SUR LA PHOTO (Benjamin, 2026-12-01 : « supprime
  // les petites icônes dans les onglets de passion »). La bulle à photo ne porte
  // plus le rond blanc `.profile-tile-emoji-badge` en bas à droite, ni au Fil ni
  // au Profil ; la classe est partie avec ses trois règles CSS.
  // ⚠️ PLUS DE PASTILLE CHIFFRÉE (Benjamin, 2026-11-13 : « supprime les chiffres
  // sur les onglets de passion »). La bulle n'annonce plus de nombre de
  // publications, ni au Fil ni au Profil : `o.count` est ignoré, et la classe
  // `.profile-tile-count` est partie avec ses règles CSS.
  return '<div class="profile-tile ' + (selected ? "active" : "") + '"'
    + ' onclick="' + _passionTileOnclick(o.action, o.arg) + '"'
    + ' title="' + escapeHtml(o.title || label) + '"'
    // Cle d'identification de la bulle, pour la resynchronisation et les tests.
    // Le neutre « Toutes » porte la chaine vide, comme la selection qu'il pose.
    + (o.tileKey === undefined ? "" : ' data-passion-tile="' + escapeHtml(String(o.tileKey)) + '"')
    + ' role="button" tabindex="0" aria-pressed="' + (selected ? "true" : "false") + '"'
    + ' style="opacity:' + (dimmed ? "0.3" : "1") + ';transform:' + (selected ? "scale(1.07)" : "scale(1)") + ';transition:all 0.2s;">'
    + '<div class="profile-tile-avatar" style="position:relative;' + (o.photoUrl ? "overflow:hidden;" : "") + (o.avatarStyle || "") + '">'
    + avatarContent + '</div>'
    // ⚠️ GRAISSE CONSTANTE, cochée ou non (2026-12-01). Le titre revient à la
    // ligne en entier (styles.css, `.profile-tile-label`) : passer de 600 à 800
    // au toucher élargissait le texte et REDÉCOUPAIT 3 à 4 % des titres —
    // « Gymnastique » tenait sur sa ligne du Fil et devenait « Gymnas-tique »,
    // et le rail sautait d'une ligne sous le doigt. L'accent de la bulle cochée
    // vient de la classe `active` (couleur + trait `-webkit-text-stroke`, qui
    // épaissit le dessin sans toucher aux métriques), de l'anneau et du scale.
    + '<div class="profile-tile-label" style="font-weight:600;color:' + (selected ? "var(--accent)" : "") + ';">'
    + escapeHtml(label) + '</div>'
    + '</div>';
}

// ⚠️ `passionChipHTML` A VÉCU ICI LE 2026-09-02, ET SEULEMENT CE JOUR-LÀ. Elle
// rendait le rail du profil en pastilles de texte (emoji · libellé · décompte),
// sur une lecture trop littérale de « enlève les onglets ronds violets sous le
// pseudo des passions, c'est trop gros trop visible ; tu mets juste les passions
// en question, fin élégant » : Benjamin visait la LIGNE DE TITRES de la carte
// d'identité, qui répétait les mêmes mots 5 px plus haut. Verdict le soir même :
// « sur le profil remets les bulles rondes comme avant, pas de rangée de
// passions ovale. » La ligne de titres reste retirée, la bulle revient, et la
// fonction part avec ses règles CSS plutôt que de survivre sans appelant.
//
// Ce qu'il faut en retenir avant de refaire une pastille : le Fil et le Profil
// affichent la MÊME bulle (`passionTileHTML` ci-dessus), c'est une exigence de
// la refonte multi-passion (§1 et §7) et une leçon de ce dépôt — les deux tables
// de libellés de mood, puis les deux écrans de profil, ont divergé parce que
// chacun portait sa copie du rendu.

// ── LE RAIL DE PASSIONS EST COULISSANT — GARDER SA POSITION ───────────────
// Depuis le 2026-09-02 les bulles ont une largeur FIXE : la rangée déborde et
// se fait défiler au doigt (`.profile-strip { overflow-x: auto }`). Réécrire
// `innerHTML` remet alors `scrollLeft` à ZÉRO — et la bulle qu'on venait de
// toucher tout à droite sortait de l'écran à l'instant même où elle s'allumait,
// puisque cocher une passion change le HTML du rail et le fait reconstruire.
//
// Tout point qui réécrit un `.profile-strip` passe donc par ici plutôt que
// d'écrire `innerHTML` directement. La position est reposée SYNCHRONEMENT :
// le navigateur calcule la mise en page à la demande sur l'affectation, donc
// rien ne clignote, et une rangée devenue plus courte se borne d'elle-même.
function ecrireRailCoulissant(rail, html) {
  if (!rail) return;
  var x = rail.scrollLeft || 0;
  rail.innerHTML = html;
  if (x > 0) { try { rail.scrollLeft = x; } catch (e) {} }
}

// ══════════════════════════════════════════════════════════════════════════
// LA PHOTO D'UNE PASSION EST PARTAGÉE (2026-12-02)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « associer une photo à une bulle et que tout le monde
// voie la même » ; « toutes les passions ont une photo représentative ».
// Avant : la bulle montrait la photo PERSONNELLE de chacun (`prof.photoUrl`) —
// la même passion changeait de visage d'un profil à l'autre.
//
// UNE SEULE AUTORITÉ, `passionPhotoPartagee(id)`, dans cet ordre :
//   ① la photo posée EN BASE (`passions.photo_url`) : par le CRÉATEUR d'une
//      passion créée dans l'app, ou par un ÉDITEUR (remplacement) ;
//   ② l'image du CATALOGUE, servie par PASSIO : img/passions/<id>.webp
//      (5 001 passions, Wikimedia Commons sous licence libre — crédits dans
//      data/passions-photos-credits.json). Jamais une adresse tierce : l'IP du
//      visiteur ne part chez personne (même règle que /demo/, G-03) ;
//   ③ rien (null) pour une passion CRÉÉE sans photo : la bulle garde son emoji.
//
// La photo PERSONNELLE n'est plus lue par une bulle ; la personnalisation de
// chacun passe par la photo de FOND de sa carte passion, qui reste à lui.
//
// ⚠️ ÉCRITURE : jamais directe (`passions` n'a qu'une policy SELECT) — la RPC
// `definir_photo_passion` vérifie le droit ET la forme de l'URL côté serveur.
// `peutChangerPhotoPassion` ne fait que décider d'AFFICHER le 📷.
//
// Coupure : localStorage.passio_photo_passion_partagee_v1 = "0" (ou
// window.PASSIO_PHOTO_PASSION_PARTAGEE = false) — la bulle retrouve la photo
// personnelle puis l'illustration du socle, comme avant.
// ══════════════════════════════════════════════════════════════════════════
var CLE_PHOTOS_PASSIONS = "passio_passion_photos_v1";
var _photosPassionsServeur = (function () {
  try {
    var d = JSON.parse(localStorage.getItem(CLE_PHOTOS_PASSIONS) || "null");
    return (d && typeof d === "object" && d.p && typeof d.p === "object") ? d.p : {};
  } catch (e) { return {}; }
})();
var _editeurPhotosPassions = false;

function photoPassionPartageeActive() {
  try { if (window.PASSIO_PHOTO_PASSION_PARTAGEE === false) return false; } catch (e) {}
  try { if (localStorage.getItem("passio_photo_passion_partagee_v1") === "0") return false; } catch (e) {}
  return true;
}

// Une URL de photo partagée n'est acceptée QUE sous ces deux formes — la même
// règle que la RPC, relue ici parce que le cache local peut avoir été écrit
// par n'importe quel script de la page.
function _photoPassionUrlValide(u) {
  if (typeof u !== "string" || !u) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(u)) return true;   // aperçu optimiste, jamais envoyé
  if (/^\/img\/passions\/[a-z0-9-]{1,80}\.webp$/.test(u)) return true;
  // Hôte ÉPINGLÉ aux projets de PASSIO : un projet Supabase tiers servirait le
  // même chemin hors de toute modération (revue de sécurité du 2026-12-02).
  return /^https:\/\/(njkiyoklssvefstljemx|fcksxofaelcdmmifnwjo)\.supabase\.co\/storage\/v1\/object\/public\/content\/passion_photos\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/.test(u);
}
function _photoPassionAbsolue(u) {
  if (u.charAt(0) !== "/") return u;
  var origine = (typeof location !== "undefined" && /^https?:/.test(String(location.origin))) ? location.origin : "";
  return origine ? origine + u : null;
}

function passionPhotoPartagee(passionId) {
  if (typeof passionId !== "string" || !/^[a-z0-9-]{1,80}$/.test(passionId)) return null;
  var s = _photosPassionsServeur[passionId];
  if (s && typeof s === "object") {
    if (_photoPassionUrlValide(s.u)) return _photoPassionAbsolue(s.u);
    if (s.c) return null;   // ③ passion créée dans l'app, sans photo : l'emoji
  }
  return _photoPassionAbsolue("/img/passions/" + passionId + ".webp");   // ②
}

// La photo d'une BULLE : la photo partagée, ou — coupure posée — l'ancien ordre
// (photo personnelle, puis illustration du socle).
function photoBullePassion(passionId, profil, meta) {
  if (photoPassionPartageeActive()) return passionPhotoPartagee(passionId);
  return (profil && (profil.photoUrl || profil.photo)) || passionPhotoUrlSocle(meta);
}

// La photo d'une CARTE ou d'un aperçu, en calque PAR-DESSUS l'emoji : si
// l'image manque (pas encore produite, réseau), `onerror` la retire et l'emoji
// reste visible. En `background:` sur l'avatar, un 404 laissait un disque vide,
// sans photo ni emoji (revue du 2026-12-02).
function photoPassionCalque(url) {
  if (!url || safeUrlAttr(passioThumb(url, 192)) === "#") return "";
  return '<img class="passion-photo-calque" src="' + safeUrlAttr(passioThumb(url, 192)) + '" alt="" loading="lazy" decoding="async"'
    + ' onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;"/>';
}

// Qui voit le 📷 : le créateur d'une passion créée dans l'app, ou un éditeur.
function peutChangerPhotoPassion(passionId) {
  if (!photoPassionPartageeActive() || !passionId) return false;
  try { if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return false; } catch (e) { return false; }
  if (_editeurPhotosPassions) return true;
  // ⚠️ JAMAIS `_passionsCreees` : ce Set dit « publiable », pas « à moi » —
  // `passionResolue` (passions-flat) y inscrit aussi une passion EXISTANTE rendue
  // sur un doublon ou un alias (revue du 2026-12-02). Seul le créateur réel compte.
  var s = _photosPassionsServeur[passionId];
  return !!(s && s.c && s.c === MY_UID);
}

// Une passion que CE compte vient de CRÉER (`creer_passion`, création effective) :
// sans photo tant qu'il n'en pose pas une, et le 📷 est à lui — sans attendre le
// prochain `chargerPhotosPassions`. Appelée par passions-flat.js.
function noterPassionCreeeParMoi(passionId) {
  if (typeof passionId !== "string" || !passionId) return;
  try { if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return; } catch (e) { return; }
  var s = _photosPassionsServeur[passionId] || {};
  _photosPassionsServeur[passionId] = { u: s.u || null, c: MY_UID };
  _enregistrerPhotosPassions();
}

// Le 📷 d'une carte passion : sous la photo partagée, à qui peut la changer ;
// sous la coupure, à tout le monde (c'est alors sa photo personnelle).
function badgePhotoPassionVisible(passionId) {
  return !photoPassionPartageeActive() || peutChangerPhotoPassion(passionId);
}

function _enregistrerPhotosPassions() {
  // L'aperçu optimiste (`data:`) n'est JAMAIS persisté : un onglet fermé pendant
  // l'envoi le laisserait passer pour la photo partagée, et 480 px en base64
  // pèsent sur le quota du localStorage.
  var copie = {};
  Object.keys(_photosPassionsServeur).forEach(function (id) {
    var s = _photosPassionsServeur[id] || {};
    copie[id] = { u: (typeof s.u === "string" && s.u.indexOf("data:") === 0) ? null : (s.u || null), c: s.c || null };
  });
  try { localStorage.setItem(CLE_PHOTOS_PASSIONS, JSON.stringify({ t: Date.now(), p: copie })); } catch (e) {}
}

// Pose (ou retire) localement la photo partagée d'une passion et repeint les
// bulles. Appelée par le changement de photo (aperçu, puis URL confirmée).
function poserPhotoPassionLocale(passionId, url) {
  if (!passionId) return;
  var s = _photosPassionsServeur[passionId] || {};
  _photosPassionsServeur[passionId] = { u: url || null, c: s.c || null };
  _enregistrerPhotosPassions();
  repeindreBullesPassions();
}

function repeindreBullesPassions() {
  try { window._feedDomSig = null; } catch (e) {}
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
  try { if (typeof renderProfilePassionRail === "function") renderProfilePassionRail(); } catch (e) {}
  try {
    var ecran = document.getElementById("screen-profiles");
    if (ecran && ecran.classList.contains("active") && typeof renderProfilesScreen === "function") renderProfilesScreen();
  } catch (e) {}
}

// Lit les photos posées en base (peu de lignes : passions créées dans l'app,
// et passions du catalogue dont un éditeur a remplacé l'image). Publique, donc
// lue aussi pour un visiteur — mais APRÈS le fil (bloc différé de `supaInit`).
// Le droit d'éditeur ne se lit que pour un COMPTE réel.
async function chargerPhotosPassions() {
  if (!photoPassionPartageeActive()) return false;
  if (typeof supa === "undefined" || !supa || !window._supaReal) return false;
  // PAGINÉ, ordonné : max-rows de PostgREST = 1 000 — au-delà, une page sans
  // `order` rendait un sous-ensemble arbitraire, différent à chaque lecture.
  var neuf = {}, PAS = 1000;
  for (var debut = 0; debut < 20000; debut += PAS) {
    var r = await supa.from("passions").select("id,photo_url,created_by")
      .or("photo_url.not.is.null,source.eq.user_suggested").order("id").range(debut, debut + PAS - 1);
    if (r && r.error) { try { diagLog("photos passions : " + (r.error.code || r.error.message)); } catch (e) {} return false; }
    var lignes = (r && r.data) || [];
    lignes.forEach(function (l) {
      if (!l || typeof l.id !== "string") return;
      neuf[l.id] = { u: _photoPassionUrlValide(l.photo_url) ? l.photo_url : null, c: l.created_by || null };
    });
    if (lignes.length < PAS) break;
  }
  // Un envoi EN COURS (aperçu `data:`) n'est pas effacé par une lecture qui
  // se termine pendant qu'il vole : l'URL finale le remplacera.
  Object.keys(_photosPassionsServeur).forEach(function (id) {
    var s = _photosPassionsServeur[id];
    if (s && typeof s.u === "string" && s.u.indexOf("data:") === 0) neuf[id] = { u: s.u, c: (neuf[id] && neuf[id].c) || s.c || null };
  });
  var change = JSON.stringify(neuf) !== JSON.stringify(_photosPassionsServeur);
  _photosPassionsServeur = neuf;
  _enregistrerPhotosPassions();
  try {
    if (typeof _compteAuthReel === "function" && _compteAuthReel()) {
      var e = await supa.from("passion_photo_editeurs").select("user_id").eq("user_id", MY_UID).limit(1);
      var avant = _editeurPhotosPassions;
      _editeurPhotosPassions = !!(e && !e.error && e.data && e.data.length);
      if (avant !== _editeurPhotosPassions) change = true;
    }
  } catch (e) {}
  if (change) repeindreBullesPassions();
  return true;
}

// L'URL de la photo d'illustration d'une passion du SOCLE (identifiant
// Unsplash) — ne sert plus qu'à la coupure de la photo partagée.
function passionPhotoUrlSocle(passionMeta) {
  var id = passionMeta && passionMeta.photo;
  return id ? imageDemo(id, "avatar") : null;
}
// L'illustration d'une passion, telle que toute surface doit l'afficher.
function passionPhotoUrl(passionMeta) {
  if (photoPassionPartageeActive() && passionMeta && passionMeta.id) {
    var u = passionPhotoPartagee(passionMeta.id);
    if (u) return u;
  }
  return passionPhotoUrlSocle(passionMeta);
}
// Plus de photo de repli chez un tiers (picsum) : une photo qui ne charge pas laisse l'emoji de la tuile.
function passionPhotoFallback(passionId) {
  return null;
}

function feedFollowingSelected() {
  try { return state ? state.feedFollowingOn !== false : true; } catch (e) { return true; }
}

// Repeint le fil après un changement de sélection. Facteur commun des trois
// familles de critères : sans lui, chacune redécouvrait l'invalidation du guard
// no-op et le retour en tête de liste.
function _feedSelectionChanged() {
  // ⚠️ Invalider le guard no-op AVANT de repeindre. `renderFeed` sort tôt quand
  // la signature est inchangée ET que la liste a des enfants — et le repli
  // d'exploration écrit dans `_feedDomSig` une signature d'une AUTRE forme
  // (« repli§… »), incomparable à la nôtre. Un changement de sélection est un
  // geste explicite : il doit toujours repeindre.
  try { window._feedDomSig = null; } catch (e) {}
  try { if (typeof syncFeedViewUi === "function") syncFeedViewUi(); } catch (e) {}
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
  try { renderFeed(); } catch (e) {}
  try {
    var appMain = document.getElementById("appMain");
    if (appMain) setTimeout(function () { appMain.scrollTop = 0; }, 60);
  } catch (e) {}
}

function setFeedFollowing(on) {
  var v = !!on;
  try {
    if (state.feedFollowingOn === v) return v;
    state.feedFollowingOn = v;
    // `feedView` n'est plus lue par le rendu. On la fige sur « accueil » pour
    // qu'un client ANTÉRIEUR relisant ce blob montre l'union (un sur-ensemble)
    // plutôt que de rester bloqué sur l'ancienne vue « suivis » seule.
    state.feedView = "accueil";
    saveState();
  } catch (e) {}
  _feedSelectionChanged();
  return v;
}

function toggleFeedFollowing() {
  // Toucher « Suivis » quand il est le focus (appui long, app-06) rétablit la sélection d'avant.
  if (typeof _tapFocusFil === "function" && _tapFocusFil("__suivis__")) { try { toast("Sélection rétablie"); } catch (e) {} return feedFollowingSelected(); }
  return setFeedFollowing(!feedFollowingSelected());
}

// Compat : `setFeedView` reste appelable (liens anciens, tests, code en vol).
// Elle ne rend PLUS une vue exclusive — « suivis » coche simplement « Suivis ».
function setFeedView(vue) {
  setFeedFollowing(true);
  return (vue === "suivis") ? "suivis" : "accueil";
}

// Aligne l'interface sur la vue courante. Appelée à chaque `renderFeed` (le fil
// peut être repeint sans passer par `setFeedView` : boot, realtime, navigation).
//
// ⚠️ ELLE NE PILOTE PLUS DE COMMUTATEUR. La rangée « Accueil / Suivis » a été
// retirée le 2026-08-31 sur demande de Benjamin, après essai réel : elle coûtait
// une ligne de chrome en haut du Fil pour un choix que la tuile « Suivis » du
// rail exprime déjà. C'est `renderProfileStrip` (app-06) qui rend l'état de la
// vue, dans cette tuile.
//
// ⚠️ ELLE RESTE UTILE, et ce n'est pas une coquille vide : le bloc de passions
// était MASQUÉ en vue « Suivis » par la version précédente. Un compte qui a
// quitté l'application dans cet état porte encore `hidden` sur ce nœud au
// rechargement — l'attribut est dans le DOM servi, pas dans l'état. Sans cette
// remise à zéro, le rail resterait invisible pour toujours, tuile « Suivis »
// comprise : plus aucune commande pour en sortir. C'est le même piège que le
// filtre du Fil resté accroché à une passion archivée.
function syncFeedViewUi() {
  var bloc = document.getElementById("feedPassionsBlock");
  // On n'écrit QUE si la valeur change : ce nœud est dans #screen-feed, observé
  // par plusieurs lots UI, et une écriture inconditionnelle à chaque rendu
  // réveillerait leurs MutationObserver pour rien.
  if (bloc && bloc.hidden) bloc.hidden = false;
}

// ══════════════════════════════════════════════════════════════════════════
// LES PASSIONS DU FIL SONT CELLES DU COMPTE (2026-09-18)
// ──────────────────────────────────────────────────────────────────────────
// Rapport de Benjamin, deux captures à l'appui : le rail du Fil peignait
// « Suivis · Metallerie · Course à pied · Wakeboard · Ski freestyle · … », le
// Profil disait « 3 PASSIONS ». Mesuré en base sur le compte de la capture :
// `user.profiles` porte TROIS passions vivantes, `selectedFeedPassions` en
// porte SEPT — les quatre de trop sont les choix d'une exploration sans compte,
// migrés par `migrerPreferences` (js/first-run.js) comme INTÉRÊTS de fil,
// jamais devenus des passions du compte, et que rien ne bornait ensuite : le
// compte a ajouté ses trois passions au Profil, et le Fil les a EMPILÉES sur
// les quatre autres.
//
// La règle est celle que le dépôt écrit depuis le 2026-09-01 (passions-flat-ui :
// « le rail du Fil reste une commande de LECTURE — on y coche et décoche ce
// qu'on possède ; on acquiert au Profil ») : pour un COMPTE, les intérêts du
// Fil sont un SOUS-ENSEMBLE des passions qu'il possède. Un intérêt que le
// compte ne possède pas est une bulle de plus que le plafond n'a jamais
// accordée — et un Fil qui ne dit pas la même chose que le Profil.
//
// ⚠️ POUR UN VISITEUR, RIEN NE CHANGE. Il n'a pas de compte et choisit ses
// intérêts dans le panneau de première visite (`appliquerPrefs`) : ce sont
// EUX ses passions du moment, et `renderProfileStrip` (app-06) continue de
// les peindre sans profil (`_interet_…`). La borne ne vaut qu'avec un compte
// (`comptePassioReel()`, la SEULE définition du mot « compte ») qui possède
// au moins une passion vivante — un compte neuf SANS passion garde ses
// intérêts le temps que `migrerPreferences` les lui ATTACHE (c'est désormais
// ce qu'elle fait : les choix du visiteur deviennent les passions du compte,
// bornés par `PASSIONS_OFFERTES`).
//
// ⚠️ LA BORNE VIT DANS `setFeedPassions`, seul point d'écriture des intérêts,
// et nulle part ailleurs : posée à chaque porte, la prochaine porte
// l'oublierait (défaut déjà payé par `quickCreateProfile` et le Studio pour
// le plafond). `restoreFeedPassions` y passe au démarrage, donc un blob
// serveur qui porte encore des intérêts orphelins est assaini au premier
// rendu et re-persisté. `renderProfileStrip` ne rajoute rien à l'affichage
// pour un compte : les deux rails comptent les mêmes bulles par construction.
//
// ⚠️ `_parDefaut` EXCLU : le profil de remplissage fabriqué par `boot()`
// (« Musique ») n'est pas une possession — le compter ferait d'un compte
// neuf un compte « qui possède Musique », et la borne jetterait ses vrais
// choix. Même exclusion que `comptePossedeSesPassions` et `_comptePassionsServeur`.
function passionsPossedeesIds() {
  var out = [];
  try {
    var profils = (state && state.user && Array.isArray(state.user.profiles)) ? state.user.profiles : [];
    profils.forEach(function (p) {
      if (!p || typeof p.passion !== "string" || !p.passion) return;
      if (p.archived || p._parDefaut) return;
      if (out.indexOf(p.passion) < 0) out.push(p.passion);
    });
  } catch (e) {}
  return out;
}

function interetsBornesAuCompte() {
  try {
    if (typeof comptePassioReel !== "function" || !comptePassioReel()) return false;
    return passionsPossedeesIds().length > 0;
  } catch (e) { return false; }
}

function setFeedPassions(ids, opts) {
  var liste = Array.isArray(ids) ? ids.filter(function (x) { return typeof x === "string" && x; }) : [];
  // Dédup en conservant l'ordre de sélection : le premier choisi est le primaire.
  var vues = {}, propre = [];
  for (var i = 0; i < liste.length; i++) {
    if (!vues[liste[i]]) { vues[liste[i]] = 1; propre.push(liste[i]); }
  }
  // Les passions du fil sont celles du compte (bloc ci-dessus) : un compte
  // qui possède des passions ne peut pas en lire d'autres dans son Fil.
  if (interetsBornesAuCompte()) {
    var possedees = passionsPossedeesIds();
    propre = propre.filter(function (id) { return possedees.indexOf(id) >= 0; });
  }
  _activeFeedPassions = new Set(propre);
  try { state.selectedFeedPassions = propre.slice(); } catch (e) {}
  // Marqueur de migration explicite (spec §12). Dès qu'un écrit passe par ici,
  // le compte vit dans le nouveau modèle : `selectedFeedPassions` devient une
  // valeur, y compris quand elle est VIDE. Sans ce marqueur, une liste vide est
  // indiscernable d'une liste jamais renseignée, et restoreFeedPassions
  // « répare » un fil que l'utilisateur venait délibérément de vider.
  // L'amorçage depuis les profils passe `migration: true` pour ne pas se
  // marquer lui-même avant d'avoir tracé l'événement.
  try { if (!opts || opts.migration !== true) state.feedInterestsMigrated = true; } catch (e) {}
  if (!opts || opts.save !== false) { try { saveState(); } catch (e) {} }
  return propre;
}

// Restaure les intérêts persistés dans le Set runtime. Appelée au boot, sur TOUS
// les chemins de démarrage.
//
// Migration (spec §12) : un compte antérieur au lot Onboarding V2 n'a pas de
// `selectedFeedPassions` mais possède des profils passion. Sans amorçage, il
// retombe sur `nothingSelected` — c'est-à-dire l'écran « Choisis une passion »,
// fil VIDE (voir renderFeed : un Set vide ne veut pas dire « tout le fil »).
// On amorce donc depuis les passions uniques de ses profils. Aucun profil n'est
// supprimé ni modifié.
//
// ⚠️ Historique, à ne pas re-supprimer par erreur : cette migration a été
// retirée quelques heures le 2026-08-22 sur un MAUVAIS diagnostic. Elle faisait
// tomber profils-types.spec.js, et j'en avais conclu qu'elle « rétrécissait le
// fil des comptes existants ». Faux. La vraie cause était dans le test : il
// appelait toggleProfileFilter(passion) — une BASCULE — sur une passion que la
// migration venait justement d'activer, ce qui la DÉSACTIVAIT. Mesuré :
// passion publiée « musique », profil « musique ». Le test exprime désormais son
// intention (s'assurer que la passion est sélectionnée) au lieu de basculer.
function restoreFeedPassions() {
  var persistees = [];
  try { persistees = Array.isArray(state.selectedFeedPassions) ? state.selectedFeedPassions : []; } catch (e) {}
  if (persistees.length) {
    var bornees = setFeedPassions(persistees, { save: false });
    // La borne « les passions du fil sont celles du compte » a retiré des
    // intérêts que le compte ne possède pas : on persiste tout de suite, sinon
    // le blob `user_state` les rapporterait au prochain démarrage et sur
    // chaque autre appareil (c'est l'état mesuré en production le 2026-09-18).
    if (bornees.length !== persistees.length) { try { saveState(); } catch (e) {} }
    return bornees;
  }

  // ── Le vide VOULU n'est pas le vide JAMAIS RENSEIGNÉ (spec §12) ────────────
  //
  // « Ne pas [migrer] si l'utilisateur a explicitement vidé ses filtres dans le
  // nouveau modèle : d'où l'intérêt d'un marqueur de migration explicite. »
  //
  // Mesuré le 2026-08-23, avant ce garde : un utilisateur qui décochait sa
  // DERNIÈRE passion obtenait bien un fil vide… et la retrouvait cochée au
  // rechargement suivant, la migration prenant sa liste vide pour une absence
  // de données. Son choix était défait en silence, à chaque démarrage.
  var dejaMigre = false;
  try { dejaMigre = state.feedInterestsMigrated === true; } catch (e) {}
  if (dejaMigre) { _activeFeedPassions = new Set(); return []; }

  var profils = [];
  try { profils = (state.user && Array.isArray(state.user.profiles)) ? state.user.profiles : []; } catch (e) {}
  // ⚠️ LE PROFIL DE REMPLISSAGE N'AMORCE RIEN. `boot()` en fabrique un
  // (`allPassions()[0]` = « Musique ») pour tout compte dont le serveur ne rend
  // aucun profil, et le marque `_parDefaut`. L'amorcer ici recopiait son
  // identifiant dans `selectedFeedPassions` — où le marqueur ne survit pas,
  // puisque seul l'IDENTIFIANT voyage — et de là dans `user_state`. Le verdict
  // `_comptePassionsServeur` y voyait ensuite « ce compte a ses passions », et
  // les choix du visiteur étaient jetés : le défaut exact que `_parDefaut` ferme
  // sur les profils, rouvert par le seul chemin qui transporte le remplissage
  // d'un champ à l'autre (constat majeur de la revue du 2026-09-02).
  var depuisProfils = profils.filter(function (p) { return p && !p._parDefaut; })
                             .map(function (p) { return p && p.passion; })
                             .filter(function (x) { return typeof x === "string" && x; });
  if (!depuisProfils.length) { _activeFeedPassions = new Set(); return []; }

  var restaurees = setFeedPassions(depuisProfils, { migration: true });
  try {
    if (window.tel && tel.action) {
      tel.action("feed_interests_migrated", { n_interests: restaurees.length, source: "profiles" });
    }
  } catch (e) {}
  // La migration a eu lieu : elle ne doit plus jamais se rejouer sur ce compte.
  try { state.feedInterestsMigrated = true; saveState(); } catch (e) {}
  return restaurees;
}

function onbFinish() {
  if (selectedPassions.length === 0) {
    toast("Choisis au moins 1 passion.");
    return;
  }

  var v2 = onbV2Actif();
  var primaire = selectedPassions[0];

  // PROFILS — V2 : UN SEUL profil passion de départ (spec §6). Sélectionner trois
  // passions créait trois profils, soit une taxe d'identité imposée avant la
  // première valeur. Les autres passions restent des INTÉRÊTS de Fil ; l'utilisateur
  // crée un second profil plus tard, s'il en veut un.
  // ⚠️ DEPUIS LE 2026-09-18, CHAQUE PASSION CHOISIE DEVIENT UNE PASSION DU
  // COMPTE, dans la limite du plafond (`onbMaxPassions`, qui suit
  // `PASSIONS_OFFERTES`). La règle V2 d'origine — un seul profil, les autres
  // choix en simples intérêts — datait d'avant ADR-011 (identité centralisée :
  // une passion n'est plus un « profil » à remplir) et d'avant le plafond :
  // elle laissait un compte lire jusqu'à SEPT passions dans son Fil pendant
  // que son Profil en affichait UNE. Les passions du fil sont celles du compte.
  var passionsProfil = v2 ? selectedPassions.slice(0, onbMaxPassions()) : selectedPassions;
  state.user.profiles = passionsProfil.map(function (pid) {
    var p = passionById(pid);
    return {
      id: uid(),
      name: state.user.name,
      passion: pid,
      emoji: p.emoji,
      bio: "Profil " + p.label + " · Débutant·e passionné·e",
      color: p.color,
      createdAt: Date.now(),
    };
  });
  state.user.currentProfileId = state.user.profiles[0].id;

  // INTÉRÊTS DU FIL — V2 : les passions choisies alimentent le Fil IMMÉDIATEMENT.
  // L'ancien code faisait `_activeFeedPassions = new Set()` ici même, avec le
  // commentaire « pas de filtre par défaut après onboarding » : l'utilisateur
  // atterrissait donc sur un fil qui ignorait ses choix.
  if (v2) {
    // Les mêmes que les passions du compte, ni plus ni moins (borne
    // d'`setFeedPassions` comprise : `state.onboarded` n'est posé qu'après).
    setFeedPassions(passionsProfil, { save: false });
  } else {
    _activeFeedPassions = new Set();
  }
  state.onboarded = true;

  // ADR-009 : plus aucune récompense d'activation (`first_login`, `daily`).
  // Le chemin de repli suit désormais le parcours V2 sur ce point.

  saveState();

  // ACTIVATION — aucune donnée personnelle. Les noms de clés évitent la liste
  // noire PII de telemetry.js : « passion_count » et « primary_passion_id »,
  // demandés par la spec, percutent « pass » et seraient jetés en SILENCE.
  // scripts/audit-telemetry-keys.js verrouille ce point.
  try {
    if (window.tel && tel.action) {
      tel.action("signup_completed", { signup_method: "email", flag_v2: v2 });
      tel.action("passions_selected", {
        n_interests: passionsProfil.length,
        primary_id: primaire,
        starter_profiles: state.user.profiles.length,
        flag_v2: v2,
      });
    }
  } catch (e) {}

  document.getElementById("onboarding").classList.remove("active");
  document.getElementById("landing").classList.remove("active");
  try { renderEverything(); } catch(e) { console.warn("renderEverything error:", e); }
  document.body.classList.add("screen-feed-active");

  try {
    if (v2 && window.tel && tel.action) {
      tel.action("personalized_feed_viewed", { n_interests: passionsProfil.length, flag_v2: true });
    }
  } catch (e) {}

  try { if (typeof supaInit === "function") supaInit(); } catch(e) {}
  // Compte créé AVEC une session (rare depuis « Confirm email ») : l'onboarding
  // continue sans redémarrage, donc `boot` ne passera pas avant la prochaine
  // ouverture — l'invitation (app-06) s'applique ici.
  try {
    if (typeof appliquerInvitation === "function" && typeof _uidEstUnCompte === "function" && _uidEstUnCompte()
        && typeof supa !== "undefined" && supa && supa.auth && typeof supa.auth.getSession === "function") {
      supa.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        if (s) {
          try { if (typeof reprendreInvitationActivite === "function") setTimeout(reprendreInvitationActivite, 0); } catch (e) {}
          return appliquerInvitation(s);
        }
      }).catch(function (e) { diagLog("invitation_onboarding", e && e.message); });
    }
  } catch (e) {}
  // Flush IMMÉDIAT des profils-passion vers user_state dès la fin de l'onboarding.
  // Sans ça, si l'utilisateur ferme l'app dans les 2.5s suivant le choix de ses
  // passions, le debounce n'a pas eu le temps de sauvegarder → profils perdus à
  // la prochaine connexion. supaInit appelle aussi supaLoadUserState qui peut faire
  // un save, mais on garantit ici un flush explicite en parallèle.
  setTimeout(function() {
    try { if (typeof supaSaveUserState === "function") supaSaveUserState(); } catch(e) {}
    // ⚠️ L'onboarding est une sauvegarde EXPLICITE du pseudo et des passions,
    // mais il ne propose AUCUN contrôle de confidentialité : il n'a donc rien à
    // dire sur `is_private`, et ne l'envoie pas. Écrire `false` « parce qu'on
    // enregistre » rendrait public un compte que la ligne minimale a créé privé.
    // Le caractère explicite d'une action ne rend pas tous ses champs autoritaires.
    try {
      if (typeof supaSavePublicProfile === "function") {
        var _g = (state.user && state.user.general) || {};
        supaSavePublicProfile({ username: _g.username, bio: _g.bio });
      }
      if (typeof supaSavePassionState === "function") supaSavePassionState();
    } catch(e) {}
  }, 800);

  // Pas de tour forcé en V2 (spec §8) : « le tour long actuel ne doit pas suivre
  // l'inscription, la compréhension doit venir du produit lui-même ».
  //
  // ⚠️ Ne PAS se contenter de sauter l'appel ici. Mesuré le 2026-08-23 : le tour
  // réapparaissait ~800 ms après l'entrée sur PASSIO. `launchTourSafe` a QUATRE
  // appelants (ici, exitLanding, exitLandingAsAuth, initApp) et les trois autres
  // sont gardés par `if (!state.tourSeen)`. Sauter le seul appel d'onbFinish
  // laissait donc le drapeau à false : le premier des trois autres à s'exécuter
  // relançait le tour. La règle §8 était contournée en une seconde.
  //
  // Poser le drapeau exprime la règle là où elle se décide, sans dépendre de
  // quel appelant gagne la course. Le tour reste lançable à la main (« Tour
  // démo »), il n'est plus imposé.
  //
  // ⚠️ ET CE N'EST PLUS ICI QUE LA RÈGLE SE DÉCIDE (2026-09-12). Depuis
  // « Confirm email », un compte neuf n'atteint JAMAIS `onbFinish` : `signUp` ne
  // rend pas de session, la personne revient par le lien de confirmation ou par
  // « Se connecter », `adopterCompteConnecte` purge `tourSeen` avec le reste de
  // l'état, et `initApp` (appelé par `emoji-misc.js` après `boot`) relançait le
  // tour historique par-dessus le Fil. La garde vit désormais dans
  // `launchTourSafe` (app-08), seul entonnoir des lancements AUTOMATIQUES.
  // Les deux lignes ci-dessous restent justes — elles n'ont simplement plus à
  // porter la règle à elles seules.
  if (v2) {
    state.tourSeen = true;
    try { saveState(); } catch (e) {}
  } else {
    launchTourSafe();
  }

  // ── PREMIÈRE VISITE : transfert du mode invité ───────────────────────────
  // Migre les préférences locales (passions, spécialités, envies, état du tour)
  // vers le compte qui vient d'exister, puis restaure l'écran et le contenu
  // consultés et RAPPELLE l'action demandée.
  //
  // ⚠️ ELLE NE REJOUE AUCUNE ACTION. Publier, envoyer un message ou inscrire à
  // une activité automatiquement après une création de compte serait un effet
  // externe que personne n'a confirmé. Inerte si aucune préférence d'invité
  // n'existe — donc sans effet sur le parcours historique.
  try { if (window.PassioFirstRun) PassioFirstRun.apresAuthentification(); } catch (e) {}
}

// Recherche un post par id dans TOUTES les sources : seed (démo), posts perso
// (userPosts) ET posts réseau Supabase (vrais utilisateurs). De nombreux
// handlers ne regardaient que seed + userPosts → impossible d'ouvrir/commenter/
// réagir sur un vrai post d'un autre compte, et les notifs de like ne partaient
// pas. Centralisé le 2026-06-17. Voir [[project_passio]].
// ⚠️ PRIORITÉ ≠ CELLE DU FIL. Un post publié vit SIMULTANÉMENT dans `userPosts`
// (copie locale conservée à la publication) et dans `supabasePosts` (copie serveur
// revenue au chargement). Cette fonction rend la copie LOCALE, tandis que
// `allFeedPosts` dédoublonne dans l'ordre seed → supabase → me et affiche donc la
// copie SERVEUR. Conséquence : MUTER l'objet rendu ici ne change rien à l'écran.
// Pour ÉCRIRE, passer par allPostCopies(id). Pour LIRE, c'est sans importance
// TANT QUE ce que le serveur rend est aussi recopié sur ma copie : `supaLoadPosts`
// y écrit `commentsTotal` et les réactions d'autrui (RV-39, 2026-11-05 — avant, la
// pastille d'une publication à moi ne montrait jamais une réaction lue du serveur),
// et le compte de « j'aime » (`_postLikeRecopierMesCopies`, app-03, 2026-12-11 —
// avant, la page d'une publication à moi restait à 0 malgré le « j'aime » d'autrui).
function findPostAnywhere(id) {
  return (state.seed.posts || []).find(p => p.id === id)
      || (state.userPosts || []).find(p => p.id === id)
      || (state.supabasePosts || []).find(p => p.id === id)
      || null;
}

// Toutes les copies d'un post portant cet id, à travers les trois sources. À
// utiliser dès qu'on MODIFIE un post : sinon la mutation atterrit sur une copie
// que le fil n'affiche pas (le ❤️ passait rouge, le compteur restait figé).
function allPostCopies(id) {
  var out = [];
  [state.seed && state.seed.posts, state.userPosts, state.supabasePosts].forEach(function (src) {
    (src || []).forEach(function (p) { if (p && p.id === id) out.push(p); });
  });
  return out;
}

// ══════════════════════════════════════════════════════════════════════════
// SUPPRESSIONS DURABLES — « pierres tombales » de publication (2026-09-01)
// ──────────────────────────────────────────────────────────────────────────
// Défaut réel, signalé après un essai de publication : les posts supprimés
// RESSORTAIENT tous dans le fil au moment de la publication suivante. Trois
// causes se cumulaient, et aucune ne pouvait être vue depuis l'écran :
//
//   ① `deletePost` ne retirait la publication que de `userPosts` et de
//      `seed.posts`. Ni `supabasePosts` (la copie SERVEUR du même post) ni
//      `window._feedExtraPosts` (le tampon anti-écrasement du rafraîchissement)
//      n'étaient touchés — or `startFeedRefreshLoop` fait
//      `state.supabasePosts = posts.concat(extra)` toutes les 60 s : une entrée
//      d'`extra` que le serveur ne renvoie plus est RÉINJECTÉE indéfiniment.
//   ② la suppression serveur partait en `.then(()=>{}).catch(()=>{})`, sans
//      lire `{ error }` NI compter les lignes touchées, et sans vérifier
//      `window._supaReal` : envoyée au stub noop (SDK pas encore chargé, réseau
//      coupé) elle rendait `{ data: [], error: null }` — un faux succès. La
//      ligne restait en base, et personne ne réessayait jamais.
//   ③ `publishPost` recopiait ENSUITE toute la page serveur dans
//      `state.seed.posts` : d'où la réapparition EN BLOC, exactement au moment
//      de la publication.
//
// La parade est une liste de suppressions, persistée dans l'état et
// synchronisée par le blob `user_state` (donc valable sur tous les appareils du
// compte) : quelle que soit la voie par laquelle une publication supprimée
// revient — page serveur, temps réel, blob de synchronisation périmé, file de
// pagination —, elle est écartée. Une suppression ne s'annule jamais : la
// fusion de deux listes est donc toujours une UNION, jamais un remplacement.
//
// ⚠️ Bornée à POSTS_SUPPRIMES_MAX : le blob `user_state` part EN ENTIER à
// chaque synchronisation (même raison que `passionSignals`). Les plus anciennes
// entrées sortent en premier — leur ligne a eu tout le temps d'être réellement
// effacée en base, et la file de suppression (app-04) garantit le rattrapage.
// ══════════════════════════════════════════════════════════════════════════
var POSTS_SUPPRIMES_MAX = 500;

// Liste vivante (créée à la volée sur un état ancien qui ne la porte pas).
function postsSupprimes() {
  if (typeof state === "undefined" || !state) return [];
  if (!Array.isArray(state.deletedPostIds)) state.deletedPostIds = [];
  return state.deletedPostIds;
}

function postSupprime(id) {
  if (!id) return false;
  return postsSupprimes().indexOf(id) > -1;
}

// Enregistre la suppression. Ré-inscrit en QUEUE un id déjà connu : la borne
// évacue les plus anciens, et une suppression qu'on vient de rejouer est la
// dernière chose qu'il faut oublier.
function marquerPostSupprime(id) {
  if (!id) return;
  // Une publication supprimée emporte ses photos gardées sur l'appareil (cache des photos publiques).
  try { passioMediaProteges.cachePhotos.oublierPublication(String(id)); } catch (_) {}
  var liste = postsSupprimes();
  var i = liste.indexOf(id);
  if (i > -1) liste.splice(i, 1);
  liste.push(id);
  if (liste.length > POSTS_SUPPRIMES_MAX) liste.splice(0, liste.length - POSTS_SUPPRIMES_MAX);
}

// UNION avec une liste venue d'ailleurs (blob serveur d'un autre appareil).
// ⚠️ Jamais un remplacement : `_applyUserState` recopie les clés du blob telles
// quelles, donc un blob écrit AVANT une suppression locale l'effacerait — et le
// post reviendrait au rafraîchissement suivant, ce que tout ce bloc existe pour
// empêcher.
function fusionnerPostsSupprimes(entrants) {
  if (!Array.isArray(entrants) || !entrants.length) return;
  var liste = postsSupprimes();
  entrants.forEach(function (id) {
    if (typeof id === "string" && id && liste.indexOf(id) === -1) liste.push(id);
  });
  if (liste.length > POSTS_SUPPRIMES_MAX) liste.splice(0, liste.length - POSTS_SUPPRIMES_MAX);
}

// Retire de TOUS les tableaux vivants les copies d'une publication supprimée.
// Appelée à la suppression, après une hydratation serveur et au démarrage : un
// seul oubli de tableau suffit à faire réapparaître le contenu (cause ①).
function purgerPostsSupprimes() {
  try {
    if (typeof state === "undefined" || !state) return 0;
    var liste = postsSupprimes();
    if (!liste.length) return 0;
    var morts = {};
    liste.forEach(function (id) { morts[id] = true; });
    var retires = 0;
    var filtre = function (arr) {
      if (!Array.isArray(arr)) return arr;
      var out = arr.filter(function (p) { return !(p && morts[p.id]); });
      retires += (arr.length - out.length);
      return out;
    };
    state.userPosts = filtre(state.userPosts);
    state.supabasePosts = filtre(state.supabasePosts);
    if (state.seed) state.seed.posts = filtre(state.seed.posts);
    window._feedExtraPosts = filtre(window._feedExtraPosts || []);
    return retires;
  } catch (e) { return 0; }
}

// « Cette publication est-elle la mienne ? » — donc : puis-je la supprimer ?
//
// ⚠️ Le test portait sur `p._source === "me"`, c'est-à-dire sur la PROVENANCE DE
// LA COPIE AFFICHÉE, pas sur l'auteur. Or `allFeedPosts` dédoublonne dans
// l'ordre seed → supabase → me : dès que la copie SERVEUR d'un post est
// chargée, c'est elle qui s'affiche, avec `_source === "supabase"` — et le
// bouton « ⋯ » de MA propre publication disparaissait de la carte. Rien ne le
// signalait ; il ne restait que la fiche ouverte (qui, elle, teste bien
// `userPosts`) pour supprimer. La question est l'AUTEUR, jamais la source.
// ⚠️ LE ⋯ D'UNE PUBLICATION D'AUTRUI OUVRE « SIGNALER / BLOQUER » (MOD-02, 2026-09-14).
// `reportPost` existait, avec son motif et son verdict lu, mais AUCUNE surface
// ne l'appelait : le ⋯ n'était rendu que sur ses propres publications. Un
// contenu illicite dans le fil n'avait donc pas de porte de signalement — ce
// que le règlement européen (DSA art. 16) exige d'un hébergeur. Le contenu de
// DÉMONSTRATION (auteur `u_…`) n'a pas de ⋯ : il n'existe pas en base.
function _boutonOptionsPost(p) {
  if (!p || !p.id) return "";
  var svg = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
  if (_estMonPost(p)) {
    return '<button class="post-menu-btn" onclick="event.stopPropagation();openPostOptions(\'' + escapeJsArg(p.id) + '\')" aria-label="Options de la publication" title="Options">' + svg + '</button>';
  }
  var auteur = String(p.authorId || "");
  if (!auteur || /^u_/.test(auteur)) return "";
  return '<button class="post-menu-btn" onclick="event.stopPropagation();openPostOptionsAutrui(\'' + escapeJsArg(p.id) + '\')" aria-label="Signaler ou bloquer" title="Signaler ou bloquer">' + svg + '</button>';
}

function _estMonPost(p) {
  if (!p || !p.id) return false;
  if ((state.userPosts || []).some(function (up) { return up && up.id === p.id; })) return true;
  var moi = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : null;
  // Le contenu de démonstration n'appartient à personne : il n'a pas d'options.
  if (p._source === "seed") return false;
  return !!(moi && p.authorId && p.authorId === moi);
}

// ======== MODÉRATION ========
// Vrai si l'utilisateur `id` est bloqué (son contenu doit être masqué et ses
// interactions ignorées). Centralisé pour filtrer feed, commentaires, stories,
// conversations et notifications. Voir [[project_passio]].
function isBlocked(id) {
  if (!id) return false;
  return (state.user.blocked || []).includes(id);
}

// ======== FEED ========
// ── LE FIL NE MONTRE NI LES SORTIES TERMINÉES NI LES SOUVENIRS (2026-12-16) ──
// Benjamin, sur capture du post de Marc (« Sortie passée » dans le fil) :
//  ① une activité TERMINÉE ne vit plus que dans les profils de ceux qui y
//    étaient → toute publication reliée à elle (annonce, partage de la carte)
//    quitte le fil ;
//  ② une photo / vidéo partagée par « Partager mon expérience » ne vit que dans
//    l'album de la fiche, jamais dans le fil. Elle se reconnaît à son lien
//    DIRECT (`eventId`) et à sa date : publiée après le début de la sortie
//    (le serveur ne garde pas le drapeau local `souvenirSortie`).
// Une activité inconnue de l'appareil ne fait rien disparaître pour de bon : on
// ne masque que sur une preuve, jamais sur une absence. MAIS on ne montre pas
// non plus avant d'avoir regardé (2026-12-16, Benjamin : « elle apparaît encore
// quelques secondes ») : le fil se peint avant que les sorties ne soient lues,
// donc une publication reliée à une sortie pas encore connue est TENUE hors du
// fil le temps d'une lecture ciblée (`_sortieFilEnAttente`). Lue → la règle
// ordinaire tranche ; introuvable ou lecture en échec → elle revient.
function _idSortieDuPost(p) {
  if (!p) return "";
  const direct = p.eventId || p.event_id || "";
  const sd = p.sharedReelData;
  return String(direct || (sd && sd.kind === "event" && sd.id) || "");
}

// Verdicts PAR COMPTE : une sortie lisible par A n'est pas lue pour B.
// evId → { etat: "attente" | "en_cours" | "lue" | "introuvable" | "echec", reprise }
let _sortiesFilLecture = new Map();
let _sortiesFilCompte = null;
let _sortiesFilMinuteur = null;
const SORTIE_FIL_DELAI_MS = 8000;     // une lecture qui pend rend la publication
const SORTIE_FIL_REPRISE_MS = 30000;  // un échec se relit, jamais un verdict définitif
const SORTIE_FIL_LOT = 4;             // lectures de front, au plus

function _sortiesFilDuCompte() {
  if (_sortiesFilCompte !== state || _sortiesFilLecture._compte !== MY_UID) {
    _sortiesFilCompte = state;
    _sortiesFilLecture = new Map();
    _sortiesFilLecture._compte = MY_UID;
  }
  return _sortiesFilLecture;
}

function _sortieFilEnAttente(p) {
  const evId = _idSortieDuPost(p);
  if (!evId) return false;
  // Sans base réelle (démo, tests isolés), rien à attendre.
  if (!window._supaReal || typeof supaLoadEvents !== "function") return false;
  const lectures = _sortiesFilDuCompte();
  const l = lectures.get(evId);
  if (l && (l.etat === "lue" || l.etat === "introuvable")) return false;
  if (l && l.etat === "echec" && Date.now() < l.reprise) return false;
  if (!l || l.etat === "echec") {
    lectures.set(evId, { etat: "attente" });
    if (!_sortiesFilMinuteur) _sortiesFilMinuteur = setTimeout(_lireSortiesFil, 0);
  }
  return true;
}

function _lireUneSortieFil(id) {
  return Promise.race([
    supaLoadEvents(null, id),
    new Promise(function (res, rej) { setTimeout(function () { rej(new Error("délai dépassé")); }, SORTIE_FIL_DELAI_MS); }),
  ]);
}

async function _lireSortiesFil() {
  _sortiesFilMinuteur = null;
  const lectures = _sortiesFilDuCompte();
  const ids = [];
  lectures.forEach(function (l, id) { if (l.etat === "attente") ids.push(id); });
  if (!ids.length) return;
  ids.forEach(function (id) { lectures.set(id, { etat: "en_cours" }); });
  for (let i = 0; i < ids.length; i += SORTIE_FIL_LOT) {
    await Promise.all(ids.slice(i, i + SORTIE_FIL_LOT).map(async function (id) {
      let verdict;
      try {
        if (!_findCanonicalEvent(id)) {
          const lues = await _lireUneSortieFil(id);
          // Compte changé pendant la lecture : ce résultat n'est pas le sien.
          if (_sortiesFilLecture !== lectures) return;
          const ev = (lues || []).find(function (e) { return e && e.id === id; });
          if (ev && typeof fusionnerEvenementsServeur === "function") fusionnerEvenementsServeur([ev]);
        }
        verdict = { etat: _findCanonicalEvent(id) ? "lue" : "introuvable" };
      } catch (e) {
        if (typeof diagLog === "function") diagLog("fil : lecture de sortie indisponible", e);
        verdict = { etat: "echec", reprise: Date.now() + SORTIE_FIL_REPRISE_MS };
      }
      if (_sortiesFilLecture === lectures) lectures.set(id, verdict);
    }));
  }
  if (_sortiesFilLecture !== lectures) return;
  try {
    window._feedDomSig = null;
    if (typeof renderFeed === "function") renderFeed();
  } catch (e) {
    if (typeof diagLog === "function") diagLog("fil : repeinte après lecture de sortie", e);
  }
}

function _sortieDuPost(p) {
  if (!p || typeof _findCanonicalEvent !== "function") return null;
  const direct = p.eventId || p.event_id || "";
  const sd = p.sharedReelData;
  const evId = direct || (sd && sd.kind === "event" && sd.id) || "";
  if (!evId) return null;
  try { return _findCanonicalEvent(String(evId)); } catch (e) { return null; }
}

// Souvenir de sortie (« Partager mon expérience ») : il ne vit QUE dans l'album
// de la fiche — ni au fil, ni dans les publications des profils (2026-12-16).
function estSouvenirSortie(p) {
  if (!p) return false;
  if (p.souvenirSortie) return true;
  if (!(p.eventId || p.event_id)) return false;
  const ev = _sortieDuPost(p);
  if (!ev) return false;
  const debut = Number(ev.date), publie = Number(p.createdAt);
  return Number.isFinite(debut) && Number.isFinite(publie) && publie >= debut;
}

function postHorsDuFilSortie(p) {
  if (!p) return false;
  if (estSouvenirSortie(p)) return true;
  const ev = _sortieDuPost(p);
  if (!ev) return _sortieFilEnAttente(p);
  return typeof _eventIsOver === "function" && _eventIsOver(ev);
}

function allFeedPosts() {
  // ✅ NOUVELLES SOURCES DE POSTS:
  // 1. Posts SEED de démo (faux utilisateurs)
  const seedPosts = (state.seed.posts || []).map(p => ({ ...p, _source: "seed" }));

  // 2. Posts vrais utilisateurs depuis Supabase
  const supabasePosts = (state.supabasePosts || []).map(p => ({ ...p, _source: "supabase" }));

  // 3. Mes posts (posts locaux de l'utilisateur courant)
  const myPosts = (state.userPosts || []).map(p => ({ ...p, _source: "me" }));

  // Combiner TOUS les posts
  const allPosts = [...seedPosts, ...supabasePosts, ...myPosts];

  // Dédup par ID + masquer auteurs bloqués (modération) + exclure les bobines
  // (isReel) : elles vivent dans le viewer Bobines, pas dans le fil.
  // ⚠️ ORDRE : filtrer D'ABORD, dédoublonner ENSUITE. L'ancienne version marquait
  // l'id comme « vu » AVANT de tester isReel et le blocage : si la première copie
  // rencontrée était rejetée, elle avait déjà consommé l'id et TOUTES les autres
  // copies étaient écartées comme doublons — le post disparaissait entièrement du
  // fil. Cas réel : la copie seed marquée bobine et la copie serveur normale.
  const blocked = state.user.blocked || [];
  // La modération, elle, s'applique à l'ID ENTIER : si UNE copie porte un auteur
  // bloqué, aucune copie ne doit passer. Corriger l'ordre ne doit pas ouvrir une
  // porte dérobée où une seconde copie ferait réapparaître un contenu masqué.
  const idsBloques = new Set();
  if (blocked.length) {
    // Un état incomplet peut encore contenir une chaîne. Un Set la
    // découperait en caractères et laisserait réapparaître l'auteur bloqué.
    const auteursBloques = Array.isArray(blocked) ? new Set(blocked) : null;
    allPosts.forEach(p => {
      if (p && (auteursBloques ? auteursBloques.has(p.authorId) : blocked.includes(p.authorId))) idsBloques.add(p.id);
    });
  }
  const seenIds = new Set();
  const deduplicated = allPosts.filter(p => {
    if (p.isReel) return false;
    if (idsBloques.has(p.id)) return false;
    // ⚠️ FILET FINAL DE LA SUPPRESSION. Les tableaux sources sont déjà purgés à
    // la suppression et après chaque hydratation, mais ce fil est la surface où
    // un oubli se VOIT : un contenu supprimé qui revient d'un blob de
    // synchronisation périmé ou d'une page serveur en vol s'arrête ici. Testé à
    // l'ID, jamais à la source — les trois copies portent le même.
    if (postSupprime(p.id)) return false;
    // Un repartage d'autrui dont l'original m'est illisible (compte privé que
    // je ne suis pas, original supprimé ou masqué) : rien à montrer, il ne
    // passe pas (`repartageMasquePourMoi`, 2026-12-11). Toutes les copies d'un
    // même id rendent le même verdict : la relecture serveur (`_originalCite`)
    // est lue sur la copie de `supabasePosts`, quelle que soit celle testée.
    if (repartageMasquePourMoi(p)) return false;
    // ⚠️ LES CARNETS SONT RETIRÉS (§6), ET C'EST AUSSI UNE GARANTIE DE
    // CONFIDENTIALITÉ. La visibilité d'un carnet vivait dans le blob jsonb
    // `vlog` (pas de colonne), donc la RLS ne pouvait PAS la faire respecter :
    // la ligne `posts` part à tous ceux qui peuvent lire l'auteur, et seul un
    // filet CLIENT empêchait un carnet « Privé » de s'afficher dans le fil de
    // tout le monde. En excluant les publications de type `vlog` d'office, ce
    // filet devient inconditionnel — un carnet ancien, quelle que soit sa
    // visibilité déclarée, n'entre plus nulle part.
    if (p.type === "vlog") return false;
    // Sortie terminée ou souvenir de sortie : hors du fil, pour TOUS ses
    // lecteurs (rendu, comptes de passion, recalcul de mood) — 2026-12-16.
    if (postHorsDuFilSortie(p)) return false;
    if (seenIds.has(p.id)) return false;
    seenIds.add(p.id);
    return true;
  });

  // Trier par date décroissante (guard `|| 0` : un post sans createdAt donnait
  // NaN → ordre instable, cartes éparpillées dans le fil).
  return deduplicated.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Profils sélectionnés pour filtrer le fil (multi-sélection)

// ======== MOOD MULTI-SELECT ========
var selectedMoods = new Set(["creation"]); // Par défaut "Création"

// ══════════════════════════════════════════════════════════════════════════
// ENVIE DU MOMENT (drapeau `feed_intents_v1`)
// ──────────────────────────────────────────────────────────────────────────
// Cette couche remplace visuellement les anciens moods quand le drapeau est
// actif, mais ne filtre JAMAIS le fil : elle réordonne uniquement le set déjà
// autorisé par les passions et les suivis. Le mood historique reste lu/écrit
// pour la compatibilité et reprend exactement son comportement quand le
// drapeau est coupé.
//
// ── UI-2 : le rail SUIT le shell V2, il n'a plus d'activation propre ────────
// Depuis la validation visuelle du 2026-08-26, le shell V2 est actif par défaut
// sur l'URL normale. Les drapeaux ci-dessous ne savent toujours que RETIRER :
// une valeur positive héritée (`"1"`, `window...=true`) est ignorée, et l'ancien
// aperçu séparé `?passio_preview=feed-intents-v1` ne constitue plus un canal.
//
//     localStorage.passio_feed_intents_v1 = "0"   → kill switch immédiat
//     window.PASSIO_FEED_INTENTS_V1 = false        → coupure en mémoire
//     localStorage.passio_ui_v2 = "0" / PASSIO_UI_V2 = false → coupent le shell,
//                                                   donc le rail avec lui
//
// ⚠️ Aucune de ces gardes n'ÉCRIT dans le navigateur : lecture seule.
// ══════════════════════════════════════════════════════════════════════════
var FEED_INTENTS_VERSION = "v1";
var activeFeedIntent = "for_you";

function feedIntentsEnabled() {
  // Coupures propres au rail, prioritaires et purement soustractives.
  if (window.PASSIO_FEED_INTENTS_V1 === false) return false;
  var stored = null;
  try {
    stored = localStorage.getItem("passio_feed_intents_v1");
  } catch (e) {}
  if (stored === "0") return false;
  // Puis le shell V2 tranche. `ui-v2-shell.js` est chargé après ce fichier mais
  // AVANT tout rendu ; le repli ci-dessous applique le même défaut actif, pour
  // qu'un chargement partiel ne fasse jamais diverger les deux réponses.
  try {
    if (window.PassioUIV2 && typeof window.PassioUIV2.isEnabled === "function") {
      return !!window.PassioUIV2.isEnabled();
    }
  } catch (e) {}
  if (window.PASSIO_UI_V2 === false) return false;
  try {
    if (localStorage.getItem("passio_ui_v2") === "0") return false;
  } catch (e) {}
  return true;
}

// Les envies RÉELLEMENT sélectionnables comme critère. « for_you » n'en fait pas
// partie : c'est le NEUTRE, c'est-à-dire l'absence de critère d'envie — le
// cocher revient à tout décocher.
var FEED_INTENT_SOURCES = ["discover", "learn", "create", "meet"];

// Les libellés des quatre envies, en UN SEUL endroit. Ils sont écrits en dur
// dans `index.html` (les boutons `.feed-intent-btn`), et le fil a besoin de les
// NOMMER quand une envie vide l'écran (« Aucune publication pour « Conseils » ») : sans table,
// on aurait recopié les mots, et deux copies finissent toujours par diverger.
// Verrou : `feed-envie-filtre.spec.js` ⑦ compare cette table aux boutons rendus.
var PASSIO_FEED_INTENT_LABELS = {
  discover: "Explorer",
  create: "Expériences",
  learn: "Conseils",
  meet: "À faire ensemble",
};

function feedIntentLabel(intent) {
  return PASSIO_FEED_INTENT_LABELS[intent] || "";
}

function normalizeFeedIntent(intent) {
  return ["for_you", "discover", "learn", "create", "meet"].indexOf(intent) > -1
    ? intent : "for_you";
}

// ── MULTI-SÉLECTION DES ENVIES ────────────────────────────────────────────────
// `activeFeedIntent` (une seule valeur) reste la source de vérité du CLASSEMENT
// quand exactement une envie est cochée : c'est ce qui garde intact le
// comportement mesuré du rail d'intentions. Dès qu'il y en a plusieurs, le bonus
// retenu est le MEILLEUR des envies cochées (cf. `rankFeedPostsForIntents`).
function feedIntentsSelected() {
  var out = [];
  try {
    var brut = (state && Array.isArray(state.feedIntents)) ? state.feedIntents : [];
    for (var i = 0; i < brut.length; i++) {
      if (FEED_INTENT_SOURCES.indexOf(brut[i]) > -1 && out.indexOf(brut[i]) === -1) out.push(brut[i]);
    }
  } catch (e) {}
  return out;
}

function setFeedIntents(liste) {
  var propres = [];
  (Array.isArray(liste) ? liste : []).forEach(function (i) {
    if (FEED_INTENT_SOURCES.indexOf(i) > -1 && propres.indexOf(i) === -1) propres.push(i);
  });
  try { state.feedIntents = propres; saveState(); } catch (e) {}
  // `activeFeedIntent` porte le classement : une seule envie cochée le pilote,
  // zéro ou plusieurs le ramènent au neutre (le bonus multiple est calculé
  // ailleurs, à partir de la liste).
  activeFeedIntent = (propres.length === 1) ? propres[0] : "for_you";
  return propres;
}

// Un post satisfait-il l'envie `intent` ? Utilisé comme FILTRE du fil (ET), et
// comme bonus de classement.
//
// ⚠️ CE N'EST PLUS UN CRITÈRE D'ENTRÉE (revirement du 2026-09-09, cf. l'amendement
// d'ADR-011 §1). Tant que les envies étaient une TROISIÈME SOURCE en OU inclusif,
// cocher « Conseils » ouvrait le fil à TOUT PASSIO : n'importe quelle publication
// du réseau portant ce mood entrait, quelle que soit sa passion et quel que soit
// son auteur. Mesuré en production le 2026-09-09 sur le compte de Benjamin
// (« Suivis » DÉCOCHÉ, passions = randonnée/sport-santé, `feedIntents = ["learn"]`) :
// une publication « Musculation » d'un autre compte s'affichait dans son fil, sans
// qu'aucune passion ni aucun abonnement ne l'y ait amenée. Une envie dit COMMENT on
// veut lire, pas OÙ l'on veut aller chercher.
//
// ⚠️ « Explorer » n'a aucun mood correspondant, et ne peut pas en avoir : c'est
// une question posée au LECTEUR (« qu'est-ce qui vient d'ailleurs ? »), pas une
// étiquette posée par l'auteur. Son prédicat reprend donc exactement les deux
// signaux que `rankFeedPostsForIntent` utilise déjà pour le bonus « discover » :
// auteur que je ne suis pas, ou passion que je n'ai pas cochée.
//
// ⚠️ MA PROPRE PUBLICATION N'EST JAMAIS UNE DÉCOUVERTE (2026-11-14). Je ne me
// « suis » pas moi-même : l'auteur tombait donc toujours « hors suivis », et
// tout ce que je publiais remontait sous « Explorer ». Vu sur la capture de
// Benjamin : sa propre activité « Rénovation marquise » en tête d'Explorer.
// On juge l'AUTEUR, jamais le tableau où la publication est rangée :
// `state.userPosts` sert aussi de réserve à des cartes d'autrui (suites de tests,
// copies optimistes), et `_estMonPost` les aurait toutes exclues.
function feedPostMatchesIntent(p, intent) {
  if (!p) return false;
  if (intent === "discover") {
    try {
      var moi = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : null;
      if (p.authorId && (p.authorId === "me" || (moi && p.authorId === moi))) return false;
      var suivis = (state.user && state.user.following) || [];
      var horsSuivis = !!p.authorId && suivis.indexOf(p.authorId) === -1;
      var horsPassions = !!p.passion && !_activeFeedPassions.has(p.passion);
      return horsSuivis || horsPassions;
    } catch (e) { return false; }
  }
  return legacyMoodToFeedIntent(p.mood) === intent;
}

// Fonction pure, volontairement conservatrice : les valeurs historiques sans
// équivalent sûr restent génériques et ne reçoivent aucun bonus d'intention.
function legacyMoodToFeedIntent(mood) {
  if (mood === "creation") return "create";
  if (mood === "learn") return "learn";
  if (mood === "irl") return "meet";
  return "generic"; // actu, chill, all, absent ou valeur inconnue
}

// ── VOCABULAIRE DES MOODS ────────────────────────────────────────────────────
//
// Une seule table, parce que les deux surfaces qui affichaient un mood avaient
// chacune la leur et qu'elles avaient DIVERGÉ : le fil connaissait « irl » mais
// pas « actu », les bobines l'inverse. Conséquence mesurée le 2026-08-29 :
// tous les posts d'actualité du seed sortaient avec une étiquette de mood VIDE
// (`moodMap[p.mood] || ""`), et un post « irl » sortait « IRL » ici et « Tout »
// là-bas.
//
// Les LIBELLÉS suivent le rail d'intentions du Fil (Explorer · Expériences ·
// Conseils · À faire ensemble) : ce qu'on choisit en publiant porte le même mot que ce
// qu'on choisit en lisant. Les VALEURS, elles, ne bougent pas — elles sont
// écrites en base (`posts.mood`), relues par `legacyMoodToFeedIntent`, et
// portées par des milliers de publications existantes.
//
// ⚠️ TROIS entrées, et c'est le produit qui les compte, pas cette table :
// le Studio ne propose que Expériences · Conseils · À faire ensemble · Sans étiquette.
// « Explorer » n'est PAS ici et ne peut pas y être : c'est une question posée au
// LECTEUR (auteur non suivi, passion non cochée), jamais une étiquette posée par
// l'auteur — lui donner une pastille la rendrait décorative, donc mensongère.
// « chill » et « actu » n'y sont plus : voir la scission juste en dessous.
//
// ⚠️ « all » n'est PAS dans la table, et c'est délibéré : le neutre ne porte
// aucune étiquette sur la carte (`moodTagLabel` rend ""). L'ajouter collerait un
// badge à TOUS les posts venus de Supabase, qui retombent sur `mood: "all"`.
// Le Studio, lui, a bien une pastille « ✨ Tous » : y choisir le neutre est un
// geste, ne rien afficher ensuite en est la conséquence voulue.
var PASSIO_MOOD_LABELS = {
  creation: { label: "Expériences" },
  learn:    { label: "Conseils" },
  irl:      { label: "À faire ensemble" },
};

// ── AFFICHER ET ADMETTRE SONT DEUX CHOSES (2026-09-02) ───────────────────────
//
// `PASSIO_MOOD_LABELS` portait CINQ entrées et servait à DEUX usages qui n'ont
// rien à voir — c'est en retirant « chill » et « actu » du produit qu'on s'en
// est aperçu :
//
//   ① NOMMER une envie sur une carte (`moodTagLabel`, `moodShortLabel`) ;
//   ② ADMETTRE une valeur de `posts.mood` dans le repli d'exploration
//      (`moodsAffichables`, plus bas dans ce fichier).
//
// Les deux listes viennent de DIVERGER, et devaient diverger : le Studio ne
// propose plus que Expériences · Conseils · À faire ensemble · Sans étiquette — « chill » et « actu »
// ne sont plus publiables depuis le 2026-08-29 — donc plus rien ne doit les
// NOMMER. Mais la base de production porte des milliers de publications qui les
// portent encore, et les retirer de la liste d'ADMISSION les ferait disparaître
// du fil de tout le monde. Un retrait de vocabulaire ne doit pas effacer du
// contenu réel.
//
// D'où la scission. `PASSIO_MOOD_LABELS` ne garde que ce qui s'affiche ;
// `PASSIO_MOODS_ADMIS` garde tout ce qui a le droit d'exister en base.
//
// ⚠️ Conséquence VOULUE : une publication « chill » ou « actu » se comporte
// désormais exactement comme le neutre `all` — elle entre dans le fil, elle
// entre dans l'exploration, et elle ne porte AUCUNE pastille. C'est ce que
// `moodTagLabel` fait déjà de toute valeur qu'elle ne connaît pas.
//
// ⚠️ `legacyMoodToFeedIntent` n'est PAS touchée : elle rendait déjà « generic »
// pour « chill » et « actu ». Ces publications ne satisfaisaient donc déjà
// aucune des envies du rail — le produit avait tranché avant l'affichage.
//
// ⚠️ NE PAS confondre le MOOD « actu », mort, et la PASSION « actu »
// (Actualité 🌍), qui est l'une des 19 du catalogue et reste vivante.
var PASSIO_MOODS_ADMIS = (function () {
  var admis = {};
  Object.keys(PASSIO_MOOD_LABELS).forEach(function (m) { admis[m] = 1; });
  // Valeurs LÉGUÉES : plus publiables, plus affichables, toujours admises.
  admis.chill = 1;
  admis.actu = 1;
  return admis;
})();

// Étiquette de la carte (fil, post ouvert) : le libellé seul, ou "" pour le
// neutre et pour toute valeur inconnue venue de la base.
function moodTagLabel(mood) {
  var m = PASSIO_MOOD_LABELS[mood];
  return m ? m.label : "";
}

// Libellé nu (bobines), où le neutre s'écrit « Tout » depuis toujours.
function moodShortLabel(mood) {
  var m = PASSIO_MOOD_LABELS[mood];
  return m ? m.label : "Tout";
}

// Étiquette « Exemple PASSIO » du contenu de démonstration, posée pour TOUT LE
// MONDE — visiteur comme compte inscrit (2026-09-10). Elle ne s'éteint plus que
// sur le kill switch du lot (`first_run_experience_v1`), qui rend alors le HTML
// d'une carte identique à l'octet près.
//
// ⚠️ ELLE ÉTAIT RÉSERVÉE AUX VISITEURS, ET C'ÉTAIT L'INVERSE DU BESOIN : elle
// disparaissait à la création du compte, donc pour les personnes à qui l'app est
// envoyée. Mesuré le 2026-09-10 : 550 publications de démonstration et 29 faux
// comptes dans `app-01-diag-seed.js`, contre 33 publications réelles en
// production — un testeur inscrit lisait un fil fabriqué à 94 % sans le savoir,
// et écrivait à des gens qui n'existent pas.
//
// ⚠️ Le discriminant est `p._source === "seed"`, posé par `allFeedPosts`, et
// jamais la forme de l'identifiant : deviner finirait par étiqueter une vraie
// publication comme un exemple.
function _firstRunDemoTag(p) {
  try {
    if (!window.PassioFirstRun) return "";
    return PassioFirstRun.etiquetteDemo(p) || "";
  } catch (e) { return ""; }
}

// La pastille ELLE-MÊME, ou rien. Ne jamais rendre `<span class="post-mood-tag">`
// avec un libellé vide : la classe porte `padding: 3px 9px`, `border: 1px` et un
// fond opaque, donc un libellé vide dessine une CAPSULE CREUSE — mesurée à
// 20 × 8 px sur un post neutre. Or `moodTagLabel` rend "" pour `all`, pour un
// mood inconnu et pour un mood absent : tous les posts venus de Supabase
// retombent sur `mood: "all"`, donc TOUS en portaient une.
// ⚠️ C'est bien le neutre qui ne doit porter aucun badge (cf. la note de
// `PASSIO_MOOD_LABELS`) — l'intention était juste, seul le rendu la trahissait.
// ⚠️ `data-mood` porte la COULEUR de la pastille (une teinte par envie, cf. le
// bloc « PASTILLE DE MOOD » de styles.css). Il n'est posé que sur la branche où
// `moodTagLabel` a rendu un libellé : le mood y est donc forcément une CLÉ de
// `PASSIO_MOOD_LABELS`, jamais une valeur libre venue de la base. L'échappement
// reste là par principe — cette table peut grandir, la garde ne doit pas
// dépendre de sa forme actuelle.
function _moodTagHTML(mood) {
  var t = moodTagLabel(mood);
  return t ? '<span class="post-mood-tag" data-mood="' + escapeHtml(String(mood)) + '">' + t + '</span>' : "";
}

function feedIntentMeta(intent) {
  return { v: FEED_INTENTS_VERSION, flag: "on", intent: normalizeFeedIntent(intent) };
}

function feedIntentTrack(name, intent) {
  if (!feedIntentsEnabled()) return;
  try {
    if (window.tel && tel.action) tel.action(name, feedIntentMeta(intent));
  } catch (e) {}
}

function syncFeedIntentUi() {
  var enabled = feedIntentsEnabled();
  var legacy = document.getElementById("moodSelector");
  var selector = document.getElementById("feedIntentSelector");
  if (legacy) legacy.hidden = enabled;
  if (selector) selector.hidden = !enabled;
  if (!enabled) { activeFeedIntent = "for_you"; try { state.feedIntents = []; } catch (e) {} }
  activeFeedIntent = normalizeFeedIntent(activeFeedIntent);
  if (!selector) return;
  // MULTI-SÉLECTION : chaque envie cochée est active. « Tous » (for_you) est le
  // neutre — actif exactement quand aucune envie n'est cochée.
  var choisies = feedIntentsSelected();
  // Le classement suit la sélection persistée : sans cette ligne, `activeFeedIntent`
  // repartirait à « for_you » à chaque rechargement alors qu'une envie est cochée.
  activeFeedIntent = (choisies.length === 1) ? choisies[0] : "for_you";
  // ⚠️ « Tous » n'a plus de bouton (2026-08-31) : rien de coché DIT « tous ».
  // La branche `for_you` reste écrite pour un balisage ancien encore servi par
  // un cache — sans elle, un tel bouton resterait allumé à jamais.
  selector.querySelectorAll(".feed-intent-btn").forEach(function(btn) {
    var cle = btn.getAttribute("data-intent");
    var active = (cle === "for_you") ? (choisies.length === 0) : (choisies.indexOf(cle) > -1);
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function setupFeedIntentDelegation() {
  var selector = document.getElementById("feedIntentSelector");
  if (!selector || selector._delegationAttached) return;
  selector.addEventListener("click", function(e) {
    var btn = e.target.closest(".feed-intent-btn");
    if (!btn || !selector.contains(btn)) return;
    e.preventDefault();
    e.stopPropagation();
    setFeedIntent(btn.getAttribute("data-intent"));
  });
  selector._delegationAttached = true;
}

// Bascule une envie. « Tous » remet le neutre (aucune envie cochée) ; toute
// autre s'ajoute ou se retire sans toucher aux autres, ni aux passions, ni à
// « Suivis » : les envies sont multi-sélectionnables entre elles (une
// publication passe si elle satisfait AU MOINS UNE envie cochée), et elles
// n'éteignent aucune source. Elles ne peuvent qu'en RETRANCHER (amendement
// d'ADR-011 §1) : cocher une envie ne fait jamais entrer une publication qu'une
// passion ou un abonnement n'avait pas déjà amenée.
function setFeedIntent(intent) {
  if (!feedIntentsEnabled()) return;
  var requested = normalizeFeedIntent(intent);
  var choisies = feedIntentsSelected();
  var reset = (requested === "for_you");
  if (reset) {
    choisies = [];
  } else if (choisies.indexOf(requested) > -1) {
    choisies = choisies.filter(function (x) { return x !== requested; });
    reset = choisies.length === 0;
  } else {
    choisies = choisies.concat([requested]);
  }
  setFeedIntents(choisies);
  feedIntentTrack(reset ? "feed_intent_reset" : "feed_intent_selected", activeFeedIntent);
  window._feedDomSig = null;
  renderFeed();
  syncFeedIntentUi();
}

function feedIntentTrackContentClick() {
  if (!feedIntentsEnabled() || activeFeedIntent === "for_you") return;
  feedIntentTrack("feed_intent_content_click", activeFeedIntent);
}

function feedIntentTrackMeetToIrl() {
  if (!feedIntentsEnabled() || activeFeedIntent !== "meet") return;
  feedIntentTrack("feed_intent_meet_irl", activeFeedIntent);
}

function openFeedPost(id) {
  // Première visite : trace l'OUVERTURE d'un contenu par un visiteur — un
  // compteur, jamais un identifiant ni un libellé. Inerte hors mode invité.
  try { if (window.PassioFirstRun) PassioFirstRun.contenuOuvert("post"); } catch (e) {}
  feedIntentTrackContentClick();
  return openPost(id);
}

// ✅ EVENT DELEGATION pour les moods - Plus robuste et fluide!
function setupMoodDelegation() {
  var moodSelector = document.getElementById("moodSelector");
  if (!moodSelector) return;

  // Enlever les anciens listeners (si présent)
  if (moodSelector._delegationAttached) return;

  moodSelector.addEventListener("click", function(e) {
    var btn = e.target.closest(".mood-btn");
    if (!btn) return;

    e.stopPropagation();
    e.preventDefault();

    var mood = btn.getAttribute("data-mood");
    if (!mood) return;

    toggleMood(mood);
  });

  moodSelector._delegationAttached = true;
}

function toggleMood(mood) {
  if (selectedMoods.has(mood)) {
    selectedMoods.delete(mood);
  } else {
    selectedMoods.add(mood);
  }

  // À partir d'ici le filtre mood exprime une INTENTION, plus un défaut d'usine :
  // renderFeed cesse de l'élargir automatiquement (spec §7, « règle absolue »).
  // Marqueur persistant, car `selectedMoods` repart à {"creation"} à chaque
  // chargement : sans persistance, l'élargissement reviendrait contredire
  // l'utilisateur au rechargement suivant.
  if (!state.feedMoodsTouched) {
    state.feedMoodsTouched = true;
    try { saveState(); } catch (e) {}
  }

  renderFeed();
  // renderFeed reconstruit le DOM du feed mais pas le sélecteur de moods —
  // on resynchronise les classes .active immédiatement après.
  updateMoodButtonsUI();
}

function updateMoodButtonsUI() {
  var buttons = document.querySelectorAll("#moodSelector .mood-btn");

  buttons.forEach(function(b) {
    var mood = b.getAttribute("data-mood");
    if (selectedMoods.has(mood)) {
      b.classList.add("active");
    } else {
      b.classList.remove("active");
    }
  });
}

// Attache les event listeners individuels aux boutons de mood (fallback si delegation échoue)
function setupMoodButtons() {
  var buttons = document.querySelectorAll("#moodSelector .mood-btn");
  buttons.forEach(function(btn) {
    var moodValue = btn.getAttribute("data-mood");
    btn.addEventListener("click", function(e) {
      e.stopPropagation();
      e.preventDefault();
      toggleMood(moodValue);
    });
  });
}

// ⚠️ `renderFeedCdvLives` — le carrousel « CDV Live en direct » posé en tête du
// fil — a été RETIRÉ avec la fonctionnalité Carnet de voyage (§6). Il n'avait
// déjà aucun appelant : la fonction était morte avant même ce retrait.

// ======== PULL-TO-REFRESH ========
// Détecte un swipe vers le bas depuis le haut du feed et recharge les posts Supabase.
(function _setupPullToRefresh() {
  var _touchStartY = 0;
  var _pullActive = false;
  var _pulling = false;

  document.addEventListener("touchstart", function(e) {
    var feedEl = document.getElementById("screen-feed");
    if (!feedEl || !feedEl.classList.contains("active")) return;
    // ⚠️ LE CONTENEUR QUI DÉFILE EST `#appMain`, PAS `#feedList`.
    // `.app-main` porte `overflow-y: auto` ; `#feedList` n'a aucun overflow et
    // grandit avec son contenu. Son `scrollTop` vaut donc TOUJOURS 0, et le
    // garde « ne déclenche qu'en haut du fil » ne gardait rien : n'importe quel
    // balayage vers le bas — c'est-à-dire le geste NORMAL pour remonter dans le
    // fil — armait le rafraîchissement, à n'importe quelle hauteur. Sur iPhone
    // le rebond élastique de WebKit rend le faux départ encore plus visible.
    var list = document.getElementById("appMain");
    if (!list) return;
    // Déclenche seulement si on est réellement en haut du défilement.
    if (list.scrollTop > 10) return;
    _touchStartY = e.touches[0].clientY;
    _pullActive = true;
  }, { passive: true });

  document.addEventListener("touchmove", function(e) {
    if (!_pullActive) return;
    var delta = e.touches[0].clientY - _touchStartY;
    if (delta > 60 && !_pulling) {
      _pulling = true;
      var ind = document.getElementById("_pullIndicator");
      if (ind) ind.style.display = "flex";
    }
  }, { passive: true });

  document.addEventListener("touchend", function() {
    if (!_pullActive) return;
    _pullActive = false;
    if (_pulling) {
      _pulling = false;
      var ind = document.getElementById("_pullIndicator");
      if (ind) ind.style.display = "none";
      // Recharge les posts depuis Supabase
      if (typeof supaLoadPosts === "function" && typeof MY_UID !== "undefined" && MY_UID) {
        supaLoadPosts().then(function(posts) {
          if (posts && posts.length > 0) {
            var extra = (window._feedExtraPosts || []).filter(function(p) { return !posts.some(function(x) { return x.id === p.id; }); });
            state.supabasePosts = posts.concat(extra);
            renderFeed();
          }
        }).catch(function() {});
      } else {
        renderFeed();
      }
    }
  }, { passive: true });
})();

// ══════════════════════════════════════════════════════════════════════════
// CLASSEMENT DU FIL PAR PERTINENCE (2026-08-04)
// Le fil est DÉJÀ filtré en amont (passions sélectionnées + suivis) ; ce
// classement ne change QUE l'ordre à l'intérieur de ce set — jamais ce qui est
// visible. C'est le différenciateur d'un réseau de PASSIONS : on remonte le
// contenu le plus pertinent pour MOI plutôt que le simple « plus récent ».
// Repli chronologique strict via localStorage.passio_feed_rank="0" (soupape).
// Signaux :
//   • fraîcheur — dominante (décroissance douce τ≈48 h) : le fil reste vivant
//   • affinité — +1 passion que JE pratique (profil), +1 auteur que je suis
//   • engagement — likes + 2×commentaires + réactions, log-compressé, plafonné
// ⚠️ Les scores utilisent le MÊME bucket 5 min que le guard _feedDomSig de
// renderFeed → l'ordre est STABLE dans la fenêtre du guard (pas de repaint
// parasite entre deux rendus rapprochés). Ne pas remplacer nowBucket par un
// Date.now() continu sans revoir le guard.
// ══════════════════════════════════════════════════════════════════════════
function _myPassionSet() {
  var s = new Set();
  var profs = (state.user && state.user.profiles) || [];
  for (var i = 0; i < profs.length; i++) {
    if (profs[i] && profs[i].passion) s.add(profs[i].passion);
  }
  return s;
}
// Passions marquées « Ça m'intrigue » (lot UI-5). Relu À CHAUD à chaque
// classement : le signal peut être posé pendant la session, depuis le viewer de
// bobines, sans que rien ne re-crée l'ensemble.
function _passionSignalSet() {
  var s = new Set();
  try {
    var m = (state && state.user && state.user.passionSignals) || {};
    for (var k in m) { if (Object.prototype.hasOwnProperty.call(m, k) && m[k]) s.add(k); }
  } catch (e) {}
  return s;
}
// Fenêtre et poids du terme « je viens de publier » (cf. `feedPostScore`).
// Le bonus doit dépasser le MEILLEUR score atteignable par une autre
// publication : fraîcheur 1,0 + affinité maximale (passion + auteur suivi +
// curiosité = 2,6 × 0,35 = 0,91) + engagement plafonné (3 × 0,12 = 0,36), soit
// 2,27. Une publication à moi vaut au pire 1,0 + 0,35 + 0 + 1,20 = 2,55 : elle
// passe devant, toujours, pendant la fenêtre.
//
// ⚠️ RELEVÉ À 4,5 LE 2026-10-23, en même temps que naissait la garantie
// « compte suivi » ci-dessous : la publication fraîche d'un compte suivi peut
// valoir jusqu'à 1,0 + 0,91 + 0,36 + 2,2 + 0,55 (bonus d'envie) = 5,02. La
// mienne vaut au pire 0,96 + 4,5 = 5,46 : elle reste devant, comme promis.
var FEED_MA_PUBLI_HEURES = 2;
var FEED_MA_PUBLI_BONUS = 4.5;

// ── GARANTIE « COMPTE SUIVI » (2026-10-23) ───────────────────────────────────
// Rapport de Benjamin après un essai à trois comptes : « Jerem a fait un post
// mais il n'apparaît pas dans mon feed ». Mesuré : la publication ARRIVAIT
// (reçue en temps réel, présente dans `allFeedPosts`, « Suivis » coché), mais
// sortait 19e sur 40 derrière le contenu de démonstration — dont les dates sont
// recalculées à chaque ouverture, donc éternellement fraîches, et l'engagement
// fabriqué. Une publication neuve a un engagement NUL : c'est exactement le
// défaut du 2026-09-02 (« je viens de publier »), que la garantie n'avait réglé
// que pour l'auteur lui-même. Sur le téléphone, le post n'était qu'à son profil.
//
// La vraie publication d'un compte suivi passe devant tout ce qui n'a pas de
// garantie pendant la fenêtre : au pire 0,368 (48 h) + 0,35 (suivi) + 2,2 =
// 2,92, contre 2,27 + 0,56 (meilleur bonus d'envie) = 2,83 pour le meilleur
// score ordinaire. ⚠️ JAMAIS pour la démo : « Léa Moreau » est suivie par
// défaut sur certains comptes, et lui donner la garantie recréerait le défaut.
var FEED_SUIVI_HEURES = 48;
var FEED_SUIVI_BONUS = 2.2;

function feedPostScore(p, nowBucket, myPassions, followingSet, signalSet) {
  // Fraîcheur : âge en heures via buckets 5 min (12/h), décroissance exp τ=48 h.
  var postB = Math.floor((p.createdAt || 0) / 300000);
  var ageHours = Math.max(0, nowBucket - postB) / 12;
  var recency = Math.exp(-ageHours / 48); // 1.0 (frais) → 0.37 (48 h) → 0.14 (96 h)

  // Affinité : 0 à 3 (passion pratiquée, auteur suivi, Passio qui m'intrigue).
  var affinity = 0;
  if (p.passion && myPassions.has(p.passion)) affinity += 1;
  if (p.authorId && followingSet.has(p.authorId)) affinity += 1;
  // Lot UI-5 : « Ça m'intrigue », posé depuis une bobine. Sans ce terme le
  // bouton serait DÉCORATIF — `state.user.likedPosts` n'est lu par aucun
  // classement, et le viewer de bobines n'en a aucun. Volontairement plus
  // faible qu'une passion pratiquée (0,6 contre 1) : c'est une curiosité, pas
  // une déclaration. Même soupape que le reste : `passio_feed_rank = "0"`
  // court-circuite tout le classement en amont.
  if (p.passion && signalSet && signalSet.has(p.passion)) affinity += 0.6;

  // Engagement : commentaires > réactions ; log-compressé, plafonné (un vieux
  // post viral ne doit pas écraser la fraîcheur).
  var likes = p.likes || 0;
  var comments = (typeof nbCommentairesPost === "function") ? nbCommentairesPost(p) : (p.comments || []).length;
  var reactions = Array.isArray(p.reactions) ? p.reactions.length : 0;
  var engagement = Math.min(3, Math.log(1 + likes + 2 * comments + reactions));

  // ── « JE VIENS DE PUBLIER » : GARANTIE DE VISIBILITÉ, BORNÉE ───────────────
  //
  // Sans ce terme, une publication toute neuve ne peut PAS gagner : elle a la
  // fraîcheur maximale mais un engagement NUL, quand n'importe quelle
  // publication un peu établie plafonne l'engagement dès ~20 j'aime. Mesuré le
  // 2026-09-02 avec un compte « musique » : la publication de l'utilisateur
  // sortait 25e sur 40, et `renderFeed` n'en peint que 20 — donc INVISIBLE.
  // L'utilisateur publie, et ne voit rien.
  //
  // ⚠️ Le défaut ne vient PAS du contenu de démonstration, il vient du barème.
  // Le socle l'a seulement rendu ATTEIGNABLE en ajoutant des publications
  // fraîches et engageantes : avant, la publication neuve sortait 20e, soit la
  // toute dernière carte peinte. Elle tenait à une place. Corriger le socle
  // sans corriger le barème aurait rendu les tests verts en laissant le
  // produit à une publication du même défaut.
  //
  // ⚠️ BORNÉ DANS LE TEMPS, et c'est ce qui le rend acceptable : passé le
  // délai, le bonus disparaît entièrement et le fil redevient exactement
  // celui d'avant. Il ne s'agit pas de promouvoir mes publications, il s'agit
  // de me montrer ce que je viens de faire. Au-delà, mes propres publications
  // sont classées comme les autres — la fraîcheur s'en charge.
  //
  // ⚠️ La propriété se teste par `_estMonPost` (l'AUTEUR), jamais par `_source` :
  // c'est la règle du projet, et elle écarte d'office le contenu de
  // démonstration, qui n'appartient à personne.
  var mienneEtFraiche = (ageHours < FEED_MA_PUBLI_HEURES && _estMonPost(p)) ? FEED_MA_PUBLI_BONUS : 0;

  // Garantie « compte suivi » (cf. FEED_SUIVI_BONUS) : une VRAIE publication,
  // jamais la démo (`_source === "seed"`, même discriminant que l'étiquette
  // « Exemple PASSIO »), et jamais la mienne (elle a déjà sa garantie).
  var suivieEtFraiche = (ageHours < FEED_SUIVI_HEURES && p._source !== "seed"
    && p.authorId && followingSet.has(p.authorId) && !mienneEtFraiche) ? FEED_SUIVI_BONUS : 0;

  return recency * 1.0 + affinity * 0.35 + engagement * 0.12 + mienneEtFraiche + suivieEtFraiche;
}
// Ordre du Fil (2026-10-24) : date décroissante, ex-æquo départagés par
// l'identifiant pour un ordre stable d'un rendu à l'autre. Un post sans date
// (`createdAt` absent) passe en dernier plutôt que de produire un NaN.
function trierFilChronologique(posts) {
  return (posts || []).slice().sort(function (a, b) {
    var d = (b.createdAt || 0) - (a.createdAt || 0);
    if (d) return d;
    return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
  });
}

// ══════════════════════════════════════════════════════════════════════════
// LE RÉEL D'ABORD, LES EXEMPLES ENSUITE (2026-11-01)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « le contenu exemple PASSIO est là juste pour remplir le
// feed en attendant qu'il y ait beaucoup d'utilisateurs, il faut toujours
// afficher les contenus des vrais utilisateurs en priorité en haut et faire
// passer en second plan les exemples ».
//
// Le fil chronologique du 2026-10-24 INTERCALAIT la démo et les vraies
// publications selon la date — or la date de la démo est FABRIQUÉE (recalculée
// à chaque ouverture, `buildSeed`), donc toujours fraîche : une publication
// réelle d'avant-hier passait derrière une vingtaine d'exemples.
//
// L'ordre devient : TOUTES les publications réelles (serveur, les miennes, le
// direct), en chronologique ; PUIS les exemples, en chronologique entre eux.
// Les deux groupes gardent `trierFilChronologique` : rien ne réordonne À
// L'INTÉRIEUR d'un groupe, donc la garantie du 2026-10-24 (« le plus récent en
// haut ») tient toujours pour le réel.
//
// ⚠️ LE DISCRIMINANT EST `p._source === "seed"`, posé par `allFeedPosts` — le
// même que l'étiquette « Exemple PASSIO » (`PassioFirstRun.etiquetteDemo`) et
// que la garantie « compte suivi ». Jamais la forme de l'identifiant ni de
// l'auteur : `getMyUserId()` fabrique un `u_<aléatoire>` pour un appareil sans
// session, et sa publication est bien RÉELLE.
//
// Coupures (soustractives, lecture seule) — l'ordre redevient celui du 2026-10-24
// et le séparateur disparaît :
//     localStorage.passio_fil_reel_dabord_v1 = "0"
//     window.PASSIO_FIL_REEL_DABORD = false
function filReelDabordActif() {
  if (window.PASSIO_FIL_REEL_DABORD === false) return false;
  try { if (localStorage.getItem("passio_fil_reel_dabord_v1") === "0") return false; } catch (e) {}
  return true;
}
// LOT-6 (audit UX/UI du 2026-11-10, PRO-C05) : un abonnement COMPTÉ ou LISTÉ est un
// abonnement ACCEPTÉ. Une demande à un compte privé (`pending`) n'est pas un abonné :
// « 8 abonnés » valait 7 acceptés + 1 demande. Base ancienne sans colonne `status`
// (`_followsSansStatut`, app-08) : tout suivi y est accepté, la requête reste nue.
function seulementAbonnementsAcceptes(q) {
  return (window._followsSansStatut === true || !q || typeof q.eq !== "function") ? q : q.eq("status", "accepted");
}
// LOT-10 (PAR-C06) — LA CARTE CITÉE D'UN REPARTAGE. `sharedReelData` est écrit par
// le compte qui repartage (`posts.shared_data`) : donnée HOSTILE, tout est échappé,
// la vignette passe par `safeUrlAttr`. L'originale encore en mémoire fait foi
// (vignette, auteur à jour) ; la copie sert de repli. Toucher la carte ouvre
// l'ORIGINALE (`sharedReel` = son identifiant), plus le repartage lui-même.
async function ouvrirPublicationCitee(carte) {
  const id = carte.dataset.citee;
  if (!findPostAnywhere(id)) await _lienPartageChercherPost(id);
  if (carte.dataset.bobine === "1") return openReelById(id);
  return feedIntentsEnabled() ? openFeedPost(id) : openPost(id);
}

// La carte citée n'a RIEN à montrer : l'original est supprimé, absent de la
// relecture serveur (`_originalCite === null` : compte privé non suivi, masqué,
// bloqué), carnet retiré, auteur bloqué, ou compte privé que je ne suis pas.
// UNE définition pour la carte (« Publication indisponible ») et pour le fil
// (`repartageMasquePourMoi`) : les deux ne peuvent pas diverger.
function citationIndisponible(p) {
  if (!p || !p.sharedReel) return false;
  const id = p.sharedReel;
  const relu = p.fromSupabase ? p : (state.supabasePosts || []).find(q => q.id === p.id && q.sharedReel === id) || p;
  const source = relu._originalCite === undefined ? findPostAnywhere(id) : relu._originalCite;
  return !!(postSupprime(id) || relu._originalCite === null || (source && (source.type === "vlog"
      || (state.user.blocked || []).includes(source.authorId)
      || (source.authorPrive && source.authorId !== MY_UID && !(state.user.following || []).includes(source.authorId)))));
}

// UN REPARTAGE ILLISIBLE N'ENTRE PAS DANS LE FIL (2026-12-11). Capture de
// Benjamin : « Ben - fondateur a partagé » au-dessus d'une carte vide
// « Publication indisponible », dans le fil d'un compte qui ne suivait pas
// l'auteur — PRIVÉ — de l'original. Sa décision : « il ne faut même pas
// afficher dans le fil le post pour les gens qui ne suivent pas la personne ».
// Un repartage ne porte rien d'autre que son original (`sharePostInFeed`
// n'ajoute aucun texte) : sans lui, il n'y a rien à montrer. La base ne sert
// plus un tel repartage à un non-abonné (`migration_repartage_compte_prive_2026-12-11.sql`) ;
// ce filet couvre ce qu'un appareil a déjà en mémoire et un original
// supprimé ou masqué. Le fil et le profil visité le retirent ; l'ouverture
// directe (lien, détail) garde la carte « Publication indisponible ».
// ⚠️ MES repartages restent visibles pour moi : c'est ma publication, je dois
// pouvoir la retrouver pour la supprimer.
function repartageMasquePourMoi(p) {
  if (!p || !p.sharedReel) return false;
  if (typeof MY_UID !== "undefined" && MY_UID && p.authorId === MY_UID) return false;
  return citationIndisponible(p);
}

function carteCiteeHTML(p) {
  if (!p || !p.sharedReel) return "";
  const id = p.sharedReel;
  const relu = p.fromSupabase ? p : (state.supabasePosts || []).find(q => q.id === p.id && q.sharedReel === id) || p;
  const source = relu._originalCite === undefined ? findPostAnywhere(id) : relu._originalCite;
  if (citationIndisponible(p)) {
    return '<div class="post-citee">Publication indisponible</div>';
  }
  const copie = p.sharedReelData || {};
  const original = source ? passioMediaProteges.contextualiser(source, { type: "posts", id: id }) : null;
  const heritage = projectionHeritageLecture();
  // Les sources réseau ont déjà été projetées. Une copie locale ancienne ou
  // une vignette historique attend sa référence protégée avant affichage.
  if (original) {
    for (const champ of ["image", "photo", "poster", "coverPhotoUrl", "video", "audio"]) {
      if (heritage.candidat(original[champ])) original[champ] = null;
    }
  }
  const auteur = original?.authorName || copie.authorName || "Passionné";
  const profil = { id: original?.authorId, photoUrl: original?.authorAvatar, profileEmoji: original?.authorEmoji || copie.authorEmoji || "✨",
    avatar: original?.authorColor || copie.authorColor };
  const passion = passionById(original?.passion || copie.passion);
  const bobine = !!(original?.isReel || copie.isReel || copie.type === "bobine");
  const activite = original?.sharedReelData?.kind === "event";
  const texte = original ? (activite ? "" : original.text || original.caption) : copie.text;
  const visuel = original ? mediaPublicationFilHTML(original, passion) : "";
  const image = !visuel && (original ? original.poster || original.photo || original.coverPhotoUrl : copie.media);
  const media = visuel || (image && !heritage.candidat(image) && !/^data:/i.test(image) ? '<div class="post-media"><img class="post-citee-media" '
    + passioMediaProteges.attributImage(image) + '="' + safeUrlAttr(image) + '" alt="" loading="lazy" decoding="async" onerror="imageFilIndisponible(this)"></div>' : "");
  return '<div class="post-citee' + (activite ? ' post-citee--activite' : '') + '" data-citee="' + escapeHtml(id) + '" data-bobine="' + (bobine ? "1" : "0") + '"'
    + ' onclick="event.stopPropagation();if(!event.target.closest(\'button,a,audio,video,[role=button]\'))ouvrirPublicationCitee(this)">'
    + '<button type="button" class="post-citee-entete" onclick="event.stopPropagation();ouvrirPublicationCitee(this.parentElement)">'
    + '<span class="avatar" style="background:' + avatarBg(profil) + '">' + avatarInner(profil) + '</span>'
    + '<span><strong class="post-citee-auteur">' + escapeHtml(auteur) + '</strong>'
    + '<span class="post-citee-passion">' + (passion?.id ? escapeHtml(passion.emoji || "") + " " + escapeHtml(passion.label) : "")
    + (original?.createdAt ? (passion?.id ? " · " : "") + fmtTime(original.createdAt) : "") + '</span></span>'
    + _moodTagHTML(original?.mood || p.mood) + '</button>'
    + (texte ? '<div class="post-body">' + corpsPublicationHTML(texte, original || { _source: p._source }) + '</div>' : "") + media + '</div>';
}

// LOT-11 (audit UX/UI du 2026-11-10, REC-C09) — LE COMPTE D'UNE PASSION. La tuile
// des tendances disait « 4 posts », la fiche « 42 posts » (exemples compris).
// Une seule source : les publications RÉELLES (les miennes et celles du serveur,
// comptées une fois par identifiant), jamais le socle de démonstration.
function _publicationsReellesParPassion() {
  var counts = {};
  var vus = Object.create(null);
  [].concat(state.userPosts || [], state.supabasePosts || []).forEach(function (p) {
    if (!p || !p.passion) return;
    if (p.id != null) { if (vus[p.id]) return; vus[p.id] = true; }
    counts[p.passion] = (counts[p.passion] || 0) + 1;
  });
  return counts;
}
function nbPublicationsPassion(pid) { return _publicationsReellesParPassion()[pid] || 0; }
// Les passions qui ont des publications réelles, la plus active d'abord ; jamais
// une passion que l'app ne sait pas nommer (REC-C15 : « ✨ Passion »).
function passionsAvecPublications() {
  var counts = _publicationsReellesParPassion();
  return Object.keys(counts).map(function (id) {
    var p = passionById(id);
    return { id: id, emoji: p.emoji, label: p.label, count: counts[id] };
  }).filter(function (p) { return p.label && p.label !== "Passion"; })
    .sort(function (a, b) { return (b.count - a.count) || String(a.label).localeCompare(String(b.label), "fr"); });
}

function estExempleDuFil(p) { return !!p && p._source === "seed"; }
// LOT-4/5 (audit UX/UI du 2026-11-10, MSG-C03, MSG-C04, REC-C02) : une PERSONNE
// d'exemple est un membre du socle de démonstration (`state.seed.users`) qui
// n'est pas un vrai profil mis en cache (`distant: true`, app-02) — même règle
// que `_estConvDemo`. Jamais la forme de l'identifiant (`u_…`) : les bancs s'en
// servent pour des fixtures réelles.
function estPersonneExemple(uid) {
  if (!uid) return false;
  try { return (state.seed.users || []).some(function (u) { return u && u.id === uid && !u.distant; }); } catch (e) { return false; }
}
function ordonnerFil(posts) {
  var tries = trierFilChronologique(posts);
  if (!filReelDabordActif()) return tries;
  var reels = [], exemples = [];
  for (var i = 0; i < tries.length; i++) (estExempleDuFil(tries[i]) ? exemples : reels).push(tries[i]);
  return reels.concat(exemples);
}

// Repère du séparateur « Exemples PASSIO » : le PREMIER exemple de la fenêtre
// peinte, et combien de publications réelles le précèdent. `null` = aucun
// exemple à l'écran (le fil réel suffit à le remplir) ou lot coupé.
function repereExemplesFil(visible) {
  if (!filReelDabordActif() || !Array.isArray(visible)) return null;
  for (var i = 0; i < visible.length; i++) {
    if (estExempleDuFil(visible[i])) return { id: String(visible[i].id), reels: i };
  }
  return null;
}

// Pose (ou déplace, ou retire) le séparateur juste AVANT la carte du premier
// exemple. Idempotente : appelée après chaque peinture — rapide, complément
// différé, incrémentale, et le chemin no-op.
//
// ⚠️ FRÈRE DES CARTES, JAMAIS DEDANS. Le fenêtrage ne compte que les
// `.post[data-postid]` (préfixe du repeint incrémental, ancre de scroll,
// déshydratation) et la réhydratation régénère l'INTÉRIEUR d'une carte : un
// séparateur logé dans le HTML d'une carte disparaîtrait à la première
// déshydratation. Même position que les modules du lot UI-2 (`insertAfterNthPost`).
// ⚠️ Rien d'utilisateur dans ce bloc : textes en dur, aucun échappement à oublier.
function poserSeparateurExemples(list, repere) {
  if (!list) return;
  var ancien = list.querySelector(":scope > .feed-exemples-sep");
  if (!repere) { if (ancien) ancien.remove(); return; }
  var cible = null;
  var cartes = list.querySelectorAll(":scope > .post[data-postid]");
  for (var i = 0; i < cartes.length; i++) {
    if (cartes[i].getAttribute("data-postid") === repere.id) { cible = cartes[i]; break; }
  }
  // Trois textes : après du réel, seul — ou PANNE (2026-11-09) : la lecture du
  // réel a échoué faute de réseau et rien de réel n'est en mémoire. Annoncer
  // alors « pas encore de publication » mentait sur la communauté.
  var genre = repere.reels > 0 ? "apres-reel"
    : filCommunauteInjoignable() && !document.getElementById("feedRecherchePassions") ? "panne" : "seul";
  // « Inviter quelqu'un » : pour un VRAI compte seulement (son lien porte
  // `?inv=`, c'est lui qui fait suivre l'invitant), jamais sur une panne.
  var invite = genre !== "panne" && _uidEstUnCompte();
  if (!cible) {
    // Carte pas encore montée (au-delà de la peinture rapide) : le complément
    // différé rappellera. Un séparateur resté d'un rendu précédent, lui, part.
    if (ancien) ancien.remove();
    return;
  }
  var _visiteurAvant = false;
  try { _visiteurAvant = !!(window.PassioFirstRun && typeof PassioFirstRun.estVisiteur === "function" && PassioFirstRun.estVisiteur()); } catch (e) {}
  if (ancien && ancien.nextElementSibling === cible && ancien.getAttribute("data-genre") === genre
      && ancien.hasAttribute("data-invite") === invite && ancien.hasAttribute("data-visiteur") === _visiteurAvant) return;
  if (ancien) ancien.remove();
  var sep = document.createElement("div");
  sep.className = "feed-exemples-sep";
  sep.setAttribute("role", "note");
  sep.setAttribute("data-genre", genre);
  if (invite) sep.setAttribute("data-invite", "1");
  // FIL-C15 (audit UX/UI du 2026-11-10) : un VISITEUR n'a ni communauté ni
  // droit de publier — le séparateur se réduit à son titre et une ligne.
  var visiteur = false;
  try { visiteur = !!(window.PassioFirstRun && typeof PassioFirstRun.estVisiteur === "function" && PassioFirstRun.estVisiteur()); } catch (e) {}
  if (visiteur) sep.setAttribute("data-visiteur", "1");
  var gestes = (genre === "seul" && !visiteur
      ? '<button type="button" class="btn small primary feed-exemples-sep-cta" onclick="goTo(\'studio\')">Publier la première</button>'
      : "")
    + (genre === "panne"
      ? '<button type="button" class="btn small primary feed-exemples-sep-cta" onclick="reessayerFilCommunaute(this)">Réessayer</button>'
      : "")
    + (invite
      ? '<button type="button" class="btn small ghost feed-exemples-sep-invite" onclick="inviterDesAmis(\'fil\')">Inviter quelqu\'un</button>'
      : "");
  sep.innerHTML = '<div class="feed-exemples-sep-titre"><span>Exemples PASSIO</span></div>'
    + '<div class="feed-exemples-sep-texte">'
    // FIL-C16 : une phrase, pas quatre lignes.
    + (genre === "apres-reel"
        ? "Tu es à jour. En dessous : des exemples de ce qui se partage sur PASSIO."
        : genre === "panne"
        ? "Impossible de charger les publications de ta communauté pour l'instant. En attendant, voici des exemples de ce qui s'y partage."
        : visiteur
        ? "Voici des exemples de ce qui se partage sur PASSIO."
        : "Pas encore de publication de ta communauté ici : voici des exemples.")
    + '</div>'
    + (gestes ? '<div class="feed-exemples-sep-actions">' + gestes + '</div>' : "");
  cible.parentNode.insertBefore(sep, cible);
}

// ══════════════════════════════════════════════════════════════════════════
// UNE PANNE N'EST PAS UNE COMMUNAUTÉ VIDE (2026-11-09)
// ──────────────────────────────────────────────────────────────────────────
// Reproduit en coupant `*.supabase.co` : `navigator.onLine` reste vrai (aucun
// bandeau hors ligne), `supaLoadPosts` rend `[]` comme pour une table vide, et
// le séparateur annonçait « Pas encore de publication de ta communauté par
// ici » + « Publier la première » — un mensonge sur la communauté.
// La lecture de TÊTE du fil (`supaLoadPosts`, app-08) rend ici son verdict :
// panne RÉSEAU (`estEchecReseau`, seule autorité) ou serveur joint. Le
// séparateur dit la panne tant que rien de réel n'a été lu — une page déjà en
// mémoire, même ancienne, dit vrai sur la communauté. Aucun minuteur de plus :
// le filet du fil et le retour en ligne relisent déjà la tête, et une réponse
// du serveur efface la panne.
var _filTeteEchecReseau = false;
function noterLectureTeteFil(echecReseau) {
  var avant = _filTeteEchecReseau;
  _filTeteEchecReseau = echecReseau === true;
  if (avant !== _filTeteEchecReseau) _majSeparateurExemples();
}
function filCommunauteInjoignable() {
  if (!_filTeteEchecReseau) return false;
  if (state && Array.isArray(state.supabasePosts) && state.supabasePosts.length) return false;
  return !(window._feedExtraPosts || []).length;
}
// Le verdict change hors de tout rendu (le démarrage ne repeint pas le fil sur
// une page vide) : on repose le séparateur DÉJÀ peint, sans toucher aux cartes.
// Son repère se relit dans le DOM (il précède le premier exemple). Pas besoin
// d'invalider `_feedDomSig` : chaque chemin de `renderFeed`, no-op compris,
// repose le séparateur selon ce même verdict.
function _majSeparateurExemples() {
  var list = document.getElementById("feedList");
  if (!list) return;
  var sep = list.querySelector(":scope > .feed-exemples-sep");
  var cible = sep && sep.nextElementSibling;
  if (!cible || !cible.matches(".post[data-postid]")) return;
  poserSeparateurExemples(list, {
    id: cible.getAttribute("data-postid"),
    reels: sep.getAttribute("data-genre") === "apres-reel" ? 1 : 0,
  });
}
// « Réessayer » : UNE lecture de tête, au geste (jamais un minuteur), fusionnée
// comme le tirer-pour-rafraîchir, puis un rendu complet.
function reessayerFilCommunaute(btn) {
  if (typeof supaLoadPosts !== "function") return;
  if (btn) { btn.disabled = true; btn.textContent = "Chargement…"; }
  supaLoadPosts().then(function (posts) {
    if (Array.isArray(posts) && posts.length) {
      var extra = (window._feedExtraPosts || []).filter(function (p) {
        return !posts.some(function (x) { return x.id === p.id; });
      });
      state.supabasePosts = posts.concat(extra);
    }
    if (filCommunauteInjoignable()) toast("Toujours impossible de joindre PASSIO — réessaie dans un instant.");
  }).catch(function (e) {
    diagLog("fil_reessayer", e && e.message);
  }).then(function () {
    if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "Réessayer"; }
    window._feedDomSig = null;
    renderFeed();
  });
}
function rankFeedPosts(posts) {
  var arr = (posts || []).slice();
  var off = false;
  try { off = localStorage.getItem("passio_feed_rank") === "0"; } catch (e) {}
  if (off) {
    return arr.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }
  var nowBucket = Math.floor(Date.now() / 300000);
  var myPassions = _myPassionSet();
  var following = (state.user && state.user.following) || state.following || [];
  var followingSet = new Set(following);
  var signalSet = _passionSignalSet();
  // Les posts ici sont déjà des copies (allFeedPosts fait {...p}) → mutation sûre.
  for (var i = 0; i < arr.length; i++) {
    arr[i]._feedScore = feedPostScore(arr[i], nowBucket, myPassions, followingSet, signalSet);
  }
  arr.sort(function(a, b) {
    var d = b._feedScore - a._feedScore;
    if (d) return d;
    d = (b.createdAt || 0) - (a.createdAt || 0); // ex-æquo : plus récent d'abord
    if (d) return d;
    return String(a.id) < String(b.id) ? -1 : 1; // tri stable & déterministe
  });
  return arr;
}

// Réordonne le résultat de rankFeedPosts sans jamais ajouter, retirer ou
// dupliquer un post. La soupape historique passio_feed_rank="0" coupe aussi les
// bonus d'intention : un seul kill switch suffit pour retrouver la chronologie.
// Bonus de classement d'UN post pour UNE envie. Extrait de `rankFeedPostsForIntent`
// pour que la version multi-envies applique EXACTEMENT la même règle : deux
// copies auraient divergé, comme les deux tables de libellés de mood avant elles.
// `lot` sert au seul garde-fou de « Explorer » (au moins un signal fiable dans
// le lot classé, sinon aucun bonus n'est distribué).
function _feedIntentBonus(p, intent, lot) {
  var myPassions = _myPassionSet();
  var following = (state.user && state.user.following) || state.following || [];
  var followingSet = new Set(following);
  if (intent === "discover") {
    // Découvrir n'est permis que si au moins un signal de nouveauté fiable existe.
    // À défaut, le classement neutre est rendu exactement dans le même ordre,
    // sans heuristique inventée à partir du texte libre.
    var reliable = (lot || []).some(function (x) {
      return !!((x.authorId && followingSet.size) || (x.passion && myPassions.size));
    });
    if (!reliable) return 0;
    var bonus = 0;
    if (p.authorId && followingSet.size && !followingSet.has(p.authorId)) bonus += 0.28;
    if (p.passion && myPassions.size && !myPassions.has(p.passion)) bonus += 0.28;
    return bonus;
  }
  if (legacyMoodToFeedIntent(p.mood) !== intent) return 0;
  // « À faire ensemble » ne remonte que des posts dont le parcours IRL existant est
  // réellement actionnable ; il n'active ni proposition ni géolocalisation.
  var sharedEventActionable = intent === "meet"
    && p.sharedReelData && p.sharedReelData.kind === "event"
    && p.sharedReelData.id && typeof openEventDetails === "function";
  if (intent !== "meet" || sharedEventActionable
      || (typeof feedIrlBridgeEligible === "function" && feedIrlBridgeEligible(p))) {
    return 0.55;
  }
  return 0;
}

// Plusieurs envies cochées : le bonus retenu est le MEILLEUR des envies, jamais
// leur somme — cumuler ferait passer un post « Conseils + À faire ensemble » devant
// tout le reste pour une raison que l'écran n'explique pas. Zéro ou une envie
// retombe EXACTEMENT sur `rankFeedPostsForIntent`, dont le comportement mesuré
// ne bouge pas.
function rankFeedPostsForIntents(posts, intents) {
  var liste = (Array.isArray(intents) ? intents : []).filter(function (i) {
    return FEED_INTENT_SOURCES.indexOf(i) > -1;
  });
  if (liste.length <= 1) return rankFeedPostsForIntent(posts, liste[0] || "for_you");
  var ranked = rankFeedPosts(posts);
  if (!feedIntentsEnabled()) return ranked;
  try {
    if (localStorage.getItem("passio_feed_rank") === "0") return ranked;
  } catch (e) {}
  return ranked.map(function (p, index) {
    var meilleur = 0;
    for (var i = 0; i < liste.length; i++) {
      var b = _feedIntentBonus(p, liste[i], ranked);
      if (b > meilleur) meilleur = b;
    }
    var baseScore = typeof p._feedScore === "number" ? p._feedScore : 0;
    return { post: p, index: index, total: baseScore + meilleur };
  }).sort(function (a, b) {
    var d = b.total - a.total;
    return d || a.index - b.index;
  }).map(function (x) { return x.post; });
}

function rankFeedPostsForIntent(posts, intent) {
  var ranked = rankFeedPosts(posts);
  intent = normalizeFeedIntent(intent);
  if (!feedIntentsEnabled() || intent === "for_you") return ranked;
  try {
    if (localStorage.getItem("passio_feed_rank") === "0") return ranked;
  } catch (e) {}

  // ⚠️ Le garde-fou de « Explorer » (au moins un signal de nouveauté fiable dans
  // le lot, sinon aucun bonus) vit désormais dans `_feedIntentBonus`, partagé
  // avec la version multi-envies : il rend 0 pour chaque post, donc l'ordre
  // neutre est rendu à l'identique — même résultat qu'un retour anticipé.
  return ranked.map(function(p, index) {
    var bonus = _feedIntentBonus(p, intent, ranked);
    var baseScore = typeof p._feedScore === "number" ? p._feedScore : 0;
    return { post: p, index: index, total: baseScore + bonus };
  }).sort(function(a, b) {
    var d = b.total - a.total;
    return d || a.index - b.index;
  }).map(function(x) { return x.post; });
}

// ── REPLI EXPLORATION du Fil (spec §7) ────────────────────────────────────────
//
// Quand les passions choisies ne donnent rien à afficher, la version précédente
// s'arrêtait sur « Aucun post pour cette sélection. Essaie un autre mood ou sois
// le premier à publier ici. » — un cul-de-sac : aucune des deux issues n'était
// cliquable depuis cet écran.
//
// La spec §7 impose un ordre de repli : ① les autres passions sélectionnées
// (déjà couvert : le fil est l'UNION des intérêts, pas une intersection),
// ② des contenus d'exploration CLAIREMENT ÉTIQUETÉS, ③ des personnes,
// ④ ajouter une passion, ⑤ publier. Et : « le repli doit rester lisible comme
// exploration, pas prétendre être une personnalisation exacte » — d'où le
// bandeau explicite au-dessus des cartes, et la mention de la passion d'origine
// sur chacune.
//
// Retourne true dès que le repli est peint. Il l'est même sans contenu à
// explorer (base vide, ou l'utilisateur suit déjà tout) : les trois issues
// restent la vraie valeur de cet écran, et le message historique n'en offrait
// aucune. false n'arrive que si le nœud de liste manque.
var FEED_EXPLORATION_MAX = 6;

function titrePremierFilVide() {
  if (_activeFeedPassions.size !== 1) return "Pas encore de publication pour tes passions";
  const id = _activeFeedPassions.values().next().value;
  return "Pas encore de publication pour « " + (passionById(id)?.label || id) + " »";
}

function renderFeedExplorationFallback(list, absenceConfirmee) {
  if (!list) return false;

  var mesInterets = Array.from(_activeFeedPassions);
  var etiquettes = mesInterets.map(function(id) {
    var p = passionById(id);
    return (p && p.label) ? p.label : id;
  });

  // Contenus hors de mes passions, affichables dans le fil (un mood sans bouton
  // — "irl" — resterait invisible : l'y mettre ferait une carte fantôme).
  var moodsAffichables = {};
  // ⚠️ Cette liste se construisait en LISANT LES BOUTONS de `#moodSelector`.
  // Deux raisons de ne plus le faire, et la seconde est un défaut mesuré :
  //  · sous UI-7 ce rail est MASQUÉ (`#feedIntentSelector` le remplace) — faire
  //    dépendre le classement du fil du DOM d'une surface cachée est fragile ;
  //  · `irl` n'a JAMAIS eu de bouton dans ce rail. Une publication « À faire ensemble »
  //    venue d'une passion que l'on ne suit pas était donc exclue de
  //    l'exploration — invisible pour exactement les gens qu'elle cherche.
  //    Le mood `irl` est devenu publiable le 2026-08-29 (#194) ; le défaut
  //    n'existait pas avant, faute de moyen de produire un tel post.
  // La table canonique `PASSIO_MOODS_ADMIS` fait foi. Elle reste une liste
  // BLANCHE : un mood inconnu venu de la base n'entre toujours pas.
  // ⚠️ C'est bien `PASSIO_MOODS_ADMIS` et NON `PASSIO_MOOD_LABELS` : depuis la
  // scission du 2026-09-02, la seconde ne contient plus que ce qui s'AFFICHE
  // (trois envies). Lire les libellés ici ferait disparaître du fil toutes les
  // publications de production portant « chill » ou « actu » — c'est-à-dire du
  // contenu réel effacé par un changement de vocabulaire.
  try {
    Object.keys(PASSIO_MOODS_ADMIS).forEach(function(m) { moodsAffichables[m] = 1; });
  } catch (e) {}

  var candidats = [];
  try {
    candidats = allFeedPosts().filter(function(p) {
      if (!p || p.type === "vlog" || postHorsDuFilSortie(p)) return false;
      if (_activeFeedPassions.has(p.passion)) return false;
      return p.mood === "all" || !p.mood || !!moodsAffichables[p.mood];
    });
  } catch (e) { candidats = []; }

  var seen = {};
  candidats = candidats.filter(function(p) {
    if (seen[p.id]) return false;
    seen[p.id] = 1;
    return true;
  });

  var aExplorer = [];
  // Le réel d'abord, ici aussi (2026-11-01) : `ordonnerFil` = chronologique par groupe.
  try { aExplorer = ordonnerFil(candidats).slice(0, FEED_EXPLORATION_MAX); }
  catch (e) { aExplorer = candidats.slice(0, FEED_EXPLORATION_MAX); }

  var quoi = etiquettes.length === 1
    ? "Rien encore dans " + escapeHtml(etiquettes[0])
    : "Rien encore dans tes passions";
  if (absenceConfirmee) quoi = escapeHtml(titrePremierFilVide());

  var html = ''
    + '<div class="feed-repli-tete" style="padding:18px 16px 8px;text-align:center;">'
    +   '<div style="font-size:30px;line-height:1;">🌱</div>'
    +   '<div style="font-size:16px;font-weight:800;margin-top:8px;">' + quoi + '</div>'
    +   '<div style="font-size:13px;color:var(--muted);margin-top:6px;line-height:1.5;">'
    +     (absenceConfirmee ? "Découvre ce qui se partage autour d’autres passions."
            : "Personne n'a encore publié ici. En attendant, voici ce qui vit ailleurs sur PASSIO.")
    +   '</div>'
    + '</div>'
    + '<div class="feed-repli-actions" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:6px 16px 16px;">'
    // ⚠️ `ouvrirGestionPassions()`, PAS `goTo('profiles')` (2026-09-03). Ce bouton
    // NOMME un geste : il doit le livrer. `goTo('profiles')` était juste tant que
    // la bulle « + » était en tête du rail du profil ; depuis qu'elle est
    // descendue dans `#passionManager`, replié par défaut, il déposait
    // l'utilisateur devant un écran où plus rien n'annonçait l'ajout — trois taps
    // à deviner. Une cible qui déménage emporte tout ce qui la visait, y compris
    // ce qui ne la nommait pas.
    +   '<button class="btn ghost" onclick="ouvrirGestionPassions()" style="flex:1 1 auto;">Ajouter une passion</button>'
    +   '<button class="btn ghost" onclick="goTo(\'explore\')" style="flex:1 1 auto;">Découvrir des personnes</button>'
    +   '<button class="btn primary" onclick="goTo(\'studio\')" style="flex:1 1 100%;">Publier le premier contenu</button>'
    + '</div>';

  if (aExplorer.length) {
    html += '<div class="feed-repli-bandeau" style="margin:4px 12px 10px;padding:9px 12px;border:1.5px dashed var(--border);border-radius:12px;background:var(--bg-card);">'
          +   '<div style="font-size:12px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:var(--accent);">Exploration</div>'
          +   '<div style="font-size:12px;color:var(--muted);margin-top:2px;">Hors de tes passions — ce n\'est pas ton fil personnalisé.</div>'
          + '</div>';
    html += aExplorer.map(function(p) {
      var pa = passionById(p.passion);
      var nom = (pa && pa.label) ? pa.label : (p.passion || "");
      var badge = '<div style="padding:2px 12px 0;font-size:11px;color:var(--muted);">Exploration · '
                + escapeHtml(nom) + '</div>';
      return '<div class="feed-repli-carte">' + badge + _renderPostHTMLSafe(p) + '</div>';
    }).join("");
  }

  list.innerHTML = html;

  // Le guard no-op de renderFeed compare `_feedDomSig` ET exige que la liste
  // ait des enfants. Sans cette ligne, un rendu normal ultérieur retombant sur
  // la signature d'avant le repli serait sauté et le repli resterait à l'écran.
  window._feedDomSig = "repli§" + mesInterets.join(",") + "§" + aExplorer.length;

  try {
    if (window.tel && tel.action) {
      tel.action("feed_exploration_fallback", {
        n_interests: mesInterets.length,
        n_explore: aExplorer.length,
      });
    }
  } catch (e) {}

  return true;
}

// ── AIDES CONTEXTUELLES (spec §8) ────────────────────────────────────────────
//
// « La compréhension doit venir du produit lui-même. » Le §8 interdit le tour
// long après l'inscription (fermé par ailleurs) et autorise, à la place, des
// aides contextuelles sous trois conditions non négociables :
//
//   ① UNE SEULE à la fois — jamais deux bulles à l'écran ;
//   ② dismissible — l'utilisateur peut la faire taire ;
//   ③ « Aucun carrousel de sept écrans avant de pouvoir utiliser PASSIO » :
//      une aide n'est jamais modale, ne bloque rien, et ne se remontre pas.
//
// Ce n'est donc PAS un mini-tour déguisé. Chaque aide est déclenchée par le
// geste auquel elle se rapporte, une fois, et disparaît pour toujours.
//
// ⚠️ `hintsVus` est marqué à l'AFFICHAGE, pas au rejet. Une aide vue puis
// ignorée (l'utilisateur navigue ailleurs) a joué son rôle ; la remontrer
// tournerait au harcèlement, ce que le §8 refuse.
var HINTS = {
  // ENT-C14 (audit UX/UI du 2026-11-10) : « sa Passio » était un mot propre à
  // l'aide ; on dit « profil » partout.
  feed_auteur: "Touche le nom pour voir son profil",
  profil_visite: "Suis-le, ou envoie-lui un message",
  // ⚠️ La CLÉ reste `second_profil` — `hintsVus`, les tests et les ancres en
  // dépendent. Seul le LIBELLÉ suit ADR-011 : on n'ajoute plus un « profil »,
  // on ajoute une PASSION à son profil unique (2026-09-01).
  // ⚠️ LE LIBELLÉ DIT LE CHEMIN DEPUIS LE 2026-09-03. « Tu peux ajouter une autre
  // passion à ton profil » était juste tant que l'aide pouvait se poser SUR la
  // porte (la bulle « + » du rail). Elle se pose désormais, le plus souvent, sur
  // le crayon ou le « ⋯ » — dont les libellés disent « Modifier le profil » et
  // « Options ». Une aide qui montre une porte sans la nommer ne s'affiche
  // qu'UNE fois (`hintsVus` est marqué à l'AFFICHAGE, pas au clic) : elle n'a
  // pas de second essai pour se faire comprendre.
  second_profil: "Ajoute une autre passion depuis « Gérer mes passions »",
  conversation_irl: "Quand vous êtes prêts, propose un moment IRL autour de votre passion",
  // Appui long sur une bulle = seulement cette passion (2026-11-29). Montrée
  // APRÈS `feed_auteur` (jamais deux à la fois), et seulement quand le rail
  // porte au moins DEUX passions : avec une seule, « ne garder que celle-ci »
  // ne veut rien dire. Voir `montrerAideBullesAppuiLong`.
  bulles_appui_long: "Reste appuyé sur une bulle pour ne garder que cette passion — touche-la de nouveau pour revenir à ta sélection",
};

// L'aide de l'appui long, ancrée sur la première bulle de passion du Fil.
// Refuse en silence (comme `montrerHint`) si le Fil n'est pas à l'écran ou si
// le rail compte moins de deux passions.
var _SEL_BULLES_PASSION_FIL = '#profileStrip .profile-tile[data-passion-tile]:not([data-passion-tile="__suivis__"])';
function montrerAideBullesAppuiLong() {
  try {
    if (hintDejaVu("bulles_appui_long")) return false;
    var ecran = document.getElementById("screen-feed");
    if (!ecran || !ecran.classList.contains("active")) return false;
    // Jamais par-dessus une modale ou une feuille (« Créer », Passio) : c'est
    // précisément pour les dégager qu'elles appellent `fermerHint`.
    if (document.querySelector("#modalBackdrop.active, .v2-sheet-backdrop.open")) return false;
    var bulles = document.querySelectorAll(_SEL_BULLES_PASSION_FIL);
    if (bulles.length < 2) return false;
    // La première bulle VISIBLE du rail (il coulisse, sa position est conservée).
    var rail = document.getElementById("profileStrip");
    var rr = rail ? rail.getBoundingClientRect() : null;
    var cible = null;
    for (var i = 0; i < bulles.length && !cible; i++) {
      var r = bulles[i].getBoundingClientRect();
      if (!rr || (r.left >= rr.left - 1 && r.right <= rr.right + 1)) cible = bulles[i];
    }
    return cible ? montrerHint("bulles_appui_long", cible) : false;
  } catch (e) { return false; }
}

function hintDejaVu(id) {
  try { return !!(state.hintsVus && state.hintsVus[id]); } catch (e) { return true; }
}

function hintVisible() {
  return !!document.querySelector(".passio-hint");
}

function _estAideDuFil(id) {
  return id === "feed_auteur" || id === "bulles_appui_long";
}

// Retire l'aide à l'écran, s'il y en a une. Appelé aussi à chaque navigation :
// une bulle ancrée sur un élément d'un autre écran n'a plus de sens.
function fermerHint(compris) {
  var el = document.querySelector(".passio-hint");
  var id = el ? el.getAttribute("data-hint") : null;
  if (el && el.parentNode) el.parentNode.removeChild(el);
  // L'aide du Fil vient d'être COMPRISE (bouton, jamais une fermeture faite
  // pour dégager une feuille ou une navigation) : celle de l'appui long prend
  // la suite — une seule à l'écran, l'une après l'autre.
  if (compris === true && id === "feed_auteur") setTimeout(montrerAideBullesAppuiLong, 600);
}

// Affiche l'aide `id` ancrée sous `cible`. Ne fait rien si l'aide a déjà été
// vue, si une autre est à l'écran, ou si la cible n'est pas visible.
function montrerHint(id, cible) {
  try {
    // ⚠️ DEUX SYSTÈMES D'AIDE NE PEUVENT PAS COHABITER À L'ÉCRAN. Pendant le
    // parcours de première visite, les indications contextuelles sont celles du
    // lot (trois au maximum, ancrées, mémorisées) : laisser les aides
    // historiques se déclencher en plus produisait une bulle POSÉE SUR la carte
    // de bienvenue, dont elle recouvrait l'action principale (mesuré en capture
    // 390 px). Elles reprennent dès que le parcours est terminé ou coupé.
    //
    // ⚠️ CETTE GARDE LISAIT `estVisiteur()`, ET CE N'EST PLUS SUFFISANT
    // (2026-09-12). Depuis que les trois repères atteignent aussi un compte
    // NEUF, « visiteur » ne décrit plus l'état où la présentation occupe
    // l'écran : les quatre aides contextuelles se seraient superposées aux
    // repères, rouvrant le défaut exact que ce commentaire décrit.
    // `aidesHistoriquesEnPause()` est la seule autorité : elle rend la branche
    // visiteur À L'OCTET PRÈS (pause toute la session) et, pour un compte, ne
    // met en pause que le temps de la présentation — sans quoi on retirerait à
    // un compte des aides qu'il recevait hier.
    if (window.PassioFirstRun && typeof PassioFirstRun.aidesHistoriquesEnPause === "function"
        && PassioFirstRun.aidesHistoriquesEnPause()) return false;
    var texte = HINTS[id];
    if (!texte || hintDejaVu(id) || hintVisible()) return false;
    // Le fil reste actif derrière la fiche. Un minuteur du fil peut donc
    // arriver après son ouverture. Garder l'aide pour une prochaine visite.
    if (_estAideDuFil(id)) {
      const fiche = document.getElementById("eventDetailPage");
      if (fiche && fiche.style.display && fiche.style.display !== "none") return false;
    }
    var el = (typeof cible === "string") ? document.querySelector(cible) : cible;
    if (!el || !el.offsetParent) return false;

    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;

    var bulle = document.createElement("div");
    bulle.className = "passio-hint";
    bulle.setAttribute("role", "status");
    bulle.setAttribute("data-hint", id);
    // Texte statique venu de HINTS — aucune donnée utilisateur n'entre ici.
    bulle.innerHTML = '<span class="passio-hint-texte">' + escapeHtml(texte) + '</span>'
      + '<button type="button" class="passio-hint-ok" onclick="fermerHint(true)">Compris</button>';

    // Ancrage sous la cible, borné à la fenêtre pour ne jamais sortir à droite.
    var largeur = Math.min(300, window.innerWidth - 24);
    var gauche = Math.max(12, Math.min(r.left, window.innerWidth - largeur - 12));
    var haut = r.bottom + 8;
    // Si la cible est en bas d'écran, on passe la bulle au-dessus.
    if (haut + 70 > window.innerHeight) haut = Math.max(12, r.top - 70);
    // ENT-C14 : une flèche montre la cible (le nom), au lieu d'une bulle
    // anonyme posée sur la photo ; elle pointe vers le haut ou le bas.
    var fleche = Math.max(14, Math.min(largeur - 24, Math.round(r.left + Math.min(r.width, 80) / 2 - gauche)));
    bulle.classList.add(haut > r.top ? "passio-hint-sous" : "passio-hint-sur");
    bulle.style.cssText = "position:fixed;z-index:9000;left:" + Math.round(gauche) + "px;top:"
      + Math.round(haut) + "px;width:" + largeur + "px;--hint-fleche:" + fleche + "px;";
    document.body.appendChild(bulle);

    try {
      state.hintsVus = state.hintsVus || {};
      state.hintsVus[id] = true;
      saveState();
    } catch (e) {}
    try { if (window.tel && tel.action) tel.action("hint_shown", { hint: id }); } catch (e) {}
    return true;
  } catch (e) { return false; }
}

// ══════════════════════════════════════════════════════════════════════════
// FIL FENÊTRÉ (drapeau `feed_window_v1`) — PERF-IOS phase 2
// ──────────────────────────────────────────────────────────────────────────
// Borne le nombre de cartes RÉELLEMENT montées dans #feedList, charge les
// suivantes par lots quand on approche du bas, et conserve l'ancre de scroll
// à la navigation aller-retour. Le classement, `_feedDomSig`, le HTML des
// cartes et le parcours Fil → IRL sont strictement inchangés.
//
//     localStorage.passio_feed_window_v1 = "1"  → fenêtrage actif
//     localStorage.passio_feed_window_v1 = "0"  → kill switch immédiat
//     window.PASSIO_FEED_WINDOW_V1 = false      → coupure en mémoire
//     ?passio_preview=feed-window-v1            → canari pour cette URL seulement
//
// ⚠️ POURQUOI L'ANCRE SAUTAIT (19–78 px sur le prototype, contre-revue Codex).
// `.post` porte `content-visibility: auto; contain-intrinsic-size: auto 320px`
// (styles.css). Tant qu'une carte n'a JAMAIS été peinte, le navigateur lui
// prête 320 px — or les cartes réelles vont de ~150 px (texte seul) à ~560 px
// (cover). Chaque carte qui entre pour la première fois dans le flux corrige
// alors sa hauteur d'un coup, et tout ce qui est en dessous se décale de la
// différence. Le mot-clé `auto` mémorise la taille après la première peinture,
// mais iOS abandonne cette mémoire sous pression mémoire : d'où le retour des
// sauts en session longue.
//
// Le correctif ne relâche AUCUN seuil, il supprime l'estimation :
//   ① une carte déshydratée garde son élément en place, avec une hauteur
//      explicite égale à sa hauteur mesurée (`getBoundingClientRect`, donc
//      fractionnaire, et box-sizing:border-box partout → boîte identique) ;
//      seuls ses enfants sont retirés. Marges et place dans le flux inchangées,
//      donc décalage nul par construction ;
//   ② une carte hydratée reçoit un `contain-intrinsic-size` explicite égal à sa
//      hauteur réelle, qui remplace la supposition de 320 px et survit à
//      l'oubli du `auto`.
// ══════════════════════════════════════════════════════════════════════════
var FEED_WINDOW_VERSION = "v1";
// Marge d'hydratation de part et d'autre du viewport. Large exprès : l'oeil ne
// doit jamais croiser une carte vide, même en scroll rapide au doigt.
var FEED_WINDOW_MARGIN_PX = 1400;
// Taille d'un lot de chargement progressif (identique au pas historique du
// bouton « Charger plus », pour ne pas changer la pagination serveur).
var FEED_WINDOW_BATCH = 20;

function feedWindowEnabled() {
  if (typeof window.PASSIO_FEED_WINDOW_V1 === "boolean") return window.PASSIO_FEED_WINDOW_V1;
  var stored = null;
  try { stored = localStorage.getItem("passio_feed_window_v1"); } catch (e) {}
  if (stored === "0") return false;  // kill switch local prioritaire
  if (stored === "1") return true;
  try {
    var preview = new URLSearchParams(window.location.search).get("passio_preview");
    if (preview === "feed-window-v1") return true;
  } catch (e) {}
  return false; // défaut sûr : rendu historique, à l'octet près
}

// Signature d'une carte : ce qui, dans le modèle, change son HTML rendu.
// Sert au repeint incrémental — jamais à décider d'un affichage.
function _feedWindowCardSig(p) {
  return p.id + ":" + (p.likes || 0) + ":" + nbCommentairesPost(p)
       + ":" + (Array.isArray(p.reactions) ? p.reactions.length : 0)
       + (p.eventId ? ":event:" + p.eventId : "") + signaturePublicationCitee(p);
}

function signaturePublicationCitee(p) {
  if (!p.sharedReel || p._originalCite === undefined) return "";
  const s = p._originalCite;
  return s ? JSON.stringify([s.id, s.authorName, s.authorAvatar, s.editedAt, s.text, s.mood,
    s.passion, s.image, s.video, s.audio, s.sharedReelData]) : ":source-indisponible";
}

// Marge d'hydratation, réglable pour les tests et pour un éventuel ajustement
// terrain sans redéploiement. Toute valeur non numérique retombe sur le défaut.
function feedWindowMarginPx() {
  var v = window.PASSIO_FEED_WINDOW_MARGIN;
  return (typeof v === "number" && isFinite(v) && v >= 0) ? v : FEED_WINDOW_MARGIN_PX;
}

function _feedWindowScroller() {
  return document.querySelector(".app-main") || document.getElementById("appMain");
}

// Déshydrate une carte : son élément RESTE dans le flux, à hauteur figée.
// Refuse tant qu'elle contient le focus (saisie en cours) ou une sélection.
function feedWindowDehydrate(card) {
  if (!card || card._fwOff) return false;
  try {
    if (document.activeElement && card.contains(document.activeElement)) return false;
  } catch (e) {}
  var h = card.getBoundingClientRect().height;
  if (!(h > 0)) return false;                       // jamais peinte : rien à figer
  card._fwHtml = card.innerHTML;
  card.style.height = h + "px";
  card.style.containIntrinsicSize = h + "px";
  card.innerHTML = "";
  card._fwOff = true;
  card.setAttribute("data-fw", "off");
  return true;
}

// Réhydrate une carte. Le HTML est REGÉNÉRÉ depuis le modèle quand le post est
// retrouvable : un like ou un commentaire arrivé pendant que la carte était
// démontée a modifié le modèle, pas le DOM absent — restaurer la chaîne mise de
// côté rafficherait des compteurs périmés. Repli sur la chaîne conservée.
function feedWindowHydrate(card) {
  if (!card || !card._fwOff) return false;
  var html = card._fwHtml || "";
  try {
    var id = card.getAttribute("data-postid");
    var post = (id && typeof findPostAnywhere === "function") ? findPostAnywhere(id) : null;
    if (post) {
      var tpl = document.createElement("template");
      tpl.innerHTML = _renderPostHTMLSafe(post);
      var fresh = tpl.content.firstElementChild;
      if (fresh && fresh.innerHTML) html = fresh.innerHTML;
    }
  } catch (e) {}
  card.innerHTML = html;
  card._fwHtml = null;
  card.style.height = "";
  card._fwOff = false;
  card.removeAttribute("data-fw");
  _feedWindowRedecorer(card);
  // La taille intrinsèque reste posée : elle vaut la dernière hauteur réelle
  // mesurée, ce qui est toujours plus juste que la supposition de 320 px.
  return true;
}

// ⚠️ Défaut relevé en contre-revue indépendante sur cette PR, et REPRODUIT le
// 2026-08-29 : 12 passerelles avant, 11 après une seule déshydratation, et elles
// ne revenaient jamais.
//
// Réhydrater REMPLACE l'intérieur de la carte. La passerelle UI-3
// (`[data-v3-bridge]`) posée DEDANS disparaît donc, alors que le marqueur
// `data-v3-decore` vit sur l'ÉLÉMENT et survit à `innerHTML`. Or c'est ce
// marqueur, et lui seul, qui autorise `styles.css` à masquer le CTA historique
// (`.post[data-v3-decore] .feed-irl-bridge`) : la carte se retrouvait avec la
// porte neuve retirée ET l'ancienne toujours masquée — donc AUCUNE porte vers
// l'IRL. Et l'observateur d'UI-3 écoute `#feedList` en `childList` SANS
// `subtree` : remplacer le contenu d'une carte ne le réveille pas, rien ne
// repose la passerelle. `feedWindowTeardown()` réhydratant tout, une simple
// navigation suffisait à vider le fil de ses passerelles.
//
// On redécore donc explicitement, à la seule sortie commune de toutes les
// réhydratations — observateur, coupure du drapeau, redimensionnement.
function _feedWindowRedecorer(card) {
  try {
    // Les marqueurs partent AVEC la décoration qu'ils accompagnaient : une carte
    // non décorée ne doit jamais rester porteuse de la condition qui masque le
    // CTA historique, même le temps d'une trame. `decorerArticle` les repose.
    card.removeAttribute("data-v3-decore");
    card.removeAttribute("data-v3-activity-source");
    if (window.PassioUIV3
        && typeof PassioUIV3.decorateFeed === "function"
        && typeof PassioUIV3.isEnabled === "function"
        && PassioUIV3.isEnabled()) {
      PassioUIV3.decorateFeed();
    }
  } catch (e) {
    // Jamais muet : un `catch` large sur un chemin de rendu a déjà masqué six
    // jours de fil vide dans ce dépôt.
    try { if (typeof diagLog === "function") diagLog("feedWindow.redecorer", e && e.message); } catch (_) {}
  }
}

// Fige la taille intrinsèque d'une carte montée sur sa hauteur réelle, pour que
// le navigateur n'ait plus jamais à la supposer (cause des sauts d'ancre).
function _feedWindowPinIntrinsic(card) {
  if (!card || card._fwOff) return;
  var h = card.getBoundingClientRect().height;
  if (h > 0) card.style.containIntrinsicSize = h + "px";
}

// UN SEUL observateur pour tout le fil, recréé seulement quand la liste change
// d'identité. `_fwObsToken` empêche d'en empiler un par rendu — c'est la fuite
// classique d'un fenêtrage naïf.
function feedWindowSync(list) {
  if (!feedWindowEnabled()) return;
  list = list || document.getElementById("feedList");
  if (!list) return;

  var scroller = _feedWindowScroller();
  if (!window._feedWindowObserver || window._feedWindowRoot !== scroller) {
    if (window._feedWindowObserver) {
      try { window._feedWindowObserver.disconnect(); } catch (e) {}
    }
    window._feedWindowObserverCount = (window._feedWindowObserverCount || 0) + 1;
    window._feedWindowRoot = scroller;
    window._feedWindowObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var el = entry.target;
        if (el.id === "feedWindowSentinel") {
          if (entry.isIntersecting) feedWindowLoadNextBatch();
          // Sortie de la marge : le prochain passage sera un vrai défilement,
          // le frein d'un lot stérile (cf. feedWindowLoadNextBatch) se lève.
          // ⚠️ Seulement pour une sentinelle encore DANS la page : un repeint
          // complet détache l'ancienne, et l'observateur rend pour elle une
          // dernière entrée « hors marge » qui n'est le geste de personne — elle
          // levait le frein juste avant que la nouvelle sentinelle, ramenée en
          // bas par l'ancrage, ne relance la boucle (35 lots en 1,5 s, mesuré).
          else if (el.isConnected) window._feedWindowFrein = null;
          return;
        }
        if (entry.isIntersecting) feedWindowHydrate(el);
        else feedWindowDehydrate(el);
      });
    }, { root: scroller || null, rootMargin: feedWindowMarginPx() + "px 0px" });
  }

  var obs = window._feedWindowObserver;
  var cards = list.querySelectorAll(".post[data-postid]");
  for (var i = 0; i < cards.length; i++) {
    var c = cards[i];
    if (c._fwObserved) continue;
    c._fwObserved = true;
    _feedWindowPinIntrinsic(c);
    obs.observe(c);
  }
  var sentinel = document.getElementById("feedWindowSentinel");
  if (sentinel && !sentinel._fwObserved) {
    sentinel._fwObserved = true;
    obs.observe(sentinel);
  }
}

// Chargement progressif : appelé quand la sentinelle de fin de liste entre dans
// la marge. Réutilise EXACTEMENT le chemin de pagination historique.
//
// ⚠️ UN LOT STÉRILE NE SE RELANCE PAS TOUT SEUL (2026-11-07). Un lot qui n'a
// ajouté AUCUNE carte (page serveur entièrement filtrée par les passions du fil)
// repeint quand même le fil en entier : `renderLimit` a bougé, et il n'y a rien à
// ajouter en queue. Sous Chromium 158, l'ancrage de défilement ramène alors la
// page tout en bas une fois la liste regonflée : la NOUVELLE sentinelle est
// aussitôt dans la marge, un autre lot part, et ainsi de suite — mesuré : 45
// pages serveur en 1,5 s, sans un geste (`feed-window.spec.js`, « ne se relance
// pas tout seul »). Sous Chromium ≤ 157, la même reconstruction renvoie le lecteur
// vers la 11ᵉ carte — c'est TOUJOURS le cas pour un lot serveur stérile, seule la
// boucle est corrigée ici — et ce saut servait de frein, par accident.
// Le frein est désormais explicite : après un lot stérile, plus rien ne part avant
// que la sentinelle soit sortie de la marge (un vrai défilement), ou que le nombre
// de cartes peintes ait changé (temps réel, autre chargement) ; `feedWindowTeardown`
// le lève aussi.
function _feedWindowFreinActif() {
  return window._feedWindowFrein != null && window._feedWindowFrein === window._feedWindowVisibles;
}

// Tenu par `renderFeed` : le nombre de cartes de la fenêtre peinte. Un frein posé
// pour un autre nombre ne vaut plus rien.
function _feedWindowNoterVisibles(n) {
  window._feedWindowVisibles = n;
  if (window._feedWindowFrein != null && window._feedWindowFrein !== n) window._feedWindowFrein = null;
}

function feedWindowLoadNextBatch() {
  if (!feedWindowEnabled()) return;
  if (window._feedWindowLoading) return;
  if (_feedWindowFreinActif()) return;
  var feedEl = document.getElementById("screen-feed");
  if (!feedEl || !feedEl.classList.contains("active")) return;
  window._feedWindowLoading = true;
  try {
    if (window.tel && tel.action) {
      tel.action("feed_window_batch", {
        v: FEED_WINDOW_VERSION,
        limit: window._feedRenderLimit || FEED_WINDOW_BATCH,
      });
    }
  } catch (e) {}
  var avant = window._feedWindowVisibles;
  var done = function () {
    window._feedWindowLoading = false;
    // `loadMoreFeedPosts` a repeint (ou renoncé) AVANT de rendre la main : le
    // compte relu ici est celui du lot. Inchangé = lot stérile = frein.
    if (window._feedWindowVisibles !== avant) return;
    window._feedWindowFrein = avant;
    // ⚠️ Le frein part de la position ACTUELLE de la sentinelle. Ses entrées ont
    // pu être consommées AVANT qu'il existe : un rendu intermédiaire pendant
    // l'attente du serveur (temps réel, `completerFilAvecLeReel`) peint déjà la
    // limite relevée, le repeint du lot n'est plus qu'un no-op qui ne pose aucune
    // sentinelle neuve — et un lecteur remonté pendant la lecture voyait son
    // geste perdu (relevé par audit-passio, mesuré sous Chromium 153 et 158). On
    // la fait réobserver : hors de la marge, le frein tombe aussitôt.
    var s = document.getElementById("feedWindowSentinel"), o = window._feedWindowObserver;
    if (s && o) {
      try { o.unobserve(s); o.observe(s); }
      catch (e) { try { diagLog("feedWindow.frein", e && e.message); } catch (_) {} }
    }
  };
  // Jamais muet : un lot qui lève (une ReferenceError dans `renderFeed`…)
  // poserait EN PLUS le frein, en silence.
  var echec = function (e) {
    try { diagLog("feedWindow.lot", e && e.message ? e.message : String(e)); } catch (_) {}
    done();
  };
  if (typeof loadMoreFeedPosts !== "function") { done(); return; }
  try {
    var r = loadMoreFeedPosts();
    if (r && typeof r.then === "function") r.then(done, echec);
    else done();
  } catch (e) { echec(e); }
}

// Repeint INCRÉMENTAL : n'ajoute que la queue manquante, sans toucher aux
// cartes déjà montées — donc sans réinitialiser le scroll ni re-décoder les
// images déjà à l'écran. Renvoie false dès que le moindre doute existe, et le
// rendu complet historique reprend la main.
function feedWindowPaintIncremental(list, visible, hasMore, moreBtnHtml) {
  if (!feedWindowEnabled()) return false;
  var mounted = list.querySelectorAll(".post[data-postid]");
  var n = mounted.length;
  if (n === 0 || n >= visible.length) return false;
  var sigs = list._fwSigs;
  if (!sigs || sigs.length !== n) return false;
  for (var i = 0; i < n; i++) {
    if (mounted[i].getAttribute("data-postid") !== visible[i].id) return false;
    if (sigs[i] !== _feedWindowCardSig(visible[i])) return false;   // compteur périmé
  }
  var tail = list.querySelector("#feedWindowTail");
  if (tail) tail.remove();
  list.insertAdjacentHTML("beforeend",
    visible.slice(n).map(_renderPostHTMLSafe).join("") + feedWindowTailHtml(hasMore, moreBtnHtml));
  list._fwSigs = visible.map(_feedWindowCardSig);
  feedWindowSync(list);
  return true;
}

// Pied de liste : bouton historique + sentinelle de chargement progressif.
// Le bouton reste, seul et inchangé, quand le drapeau est coupé.
//
// ⚠️ LA SENTINELLE N'EXISTE QUE S'IL RESTE QUELQUE CHOSE À CHARGER (2026-11-07),
// exactement comme le bouton dont elle est le jumeau automatique. Toujours posée,
// elle déclenchait en fin de liste un lot sur RIEN : `loadMoreFeedPosts` élargissait
// la fenêtre, `renderFeed` n'avait aucune carte à ajouter (60 montées pour 60
// visibles) et repeignait tout — saut vers la 11ᵉ carte sous Chromium 153, boucle
// sans fin sous Chromium 158 (une reconstruction toutes les deux trames, limite
// 80 → 400 en une demi-seconde). C'était le rouge intermittent de
// `feed-window.spec.js` ② en CI (« Received: 12 »).
function feedWindowTailHtml(hasMore, moreBtnHtml) {
  if (!feedWindowEnabled()) return hasMore ? moreBtnHtml : "";
  return '<div id="feedWindowTail">'
       + (hasMore
          ? moreBtnHtml + '<div id="feedWindowSentinel" aria-hidden="true" style="height:1px;"></div>'
          : "")
       + '</div>';
}

// ── Ancre de scroll ───────────────────────────────────────────────────────
// On ne mémorise PAS un `scrollTop` brut : à la navigation retour, les images
// ne sont pas encore décodées et le même pixel ne désigne plus le même post.
// On mémorise la carte de tête et son décalage, puis on corrige jusqu'à
// convergence — c'est ce qui tient l'écart sous 2 px.
function feedWindowRememberScroll() {
  if (!feedWindowEnabled()) return;
  var scroller = _feedWindowScroller();
  var list = document.getElementById("feedList");
  if (!scroller || !list) return;
  var top = scroller.getBoundingClientRect().top;
  var cards = list.querySelectorAll(".post[data-postid]");
  var anchor = null, delta = 0;
  for (var i = 0; i < cards.length; i++) {
    var d = cards[i].getBoundingClientRect().top - top;
    if (d >= -1) { anchor = cards[i]; delta = d; break; }   // 1re carte non dépassée
    anchor = cards[i]; delta = d;                            // sinon, la dernière au-dessus
  }
  window._feedScrollAnchor = {
    id: anchor ? anchor.getAttribute("data-postid") : null,
    delta: anchor ? delta : 0,
    y: scroller.scrollTop,
    // ⚠️ L'ancre mémorisait aussi l'état de l'en-tête rétractable, qui retirait
    // ~150 px au-dessus du fil une fois replié : restaurer la position sans
    // restaurer sa hauteur, c'était viser une page d'une autre géométrie, et
    // c'était la moitié haute des sauts de 19 à 78 px relevés en contre-revue.
    // Le repli a été RETIRÉ (#196) : la géométrie ne varie plus, il n'y a donc
    // plus rien à mémoriser ici. Ne pas le réintroduire sans le repli.
  };
}

var _FEED_GESTES = ["wheel", "touchstart", "pointerdown", "keydown"];

function feedWindowRestoreScroll() {
  if (!feedWindowEnabled()) return;
  var memo = window._feedScrollAnchor;
  if (!memo) return;
  var scroller = _feedWindowScroller();
  if (!scroller) return;

  // Une restauration déjà en cours appartient à une navigation précédente.
  _feedWindowArreterVeille();

  // ⚠️ `_feedScrollRestoring` neutralisait la bascule d'en-tête pendant la
  // convergence : sans ça, chaque correction de scroll la redéclenchait et la
  // cible bougeait sous la correction. Ce consommateur a disparu avec le repli
  // lui-même (#196). Le marqueur SURVIT parce qu'il dit « une restauration est
  // en cours » et que le test de cycle de vie exige qu'il soit bien relâché —
  // c'est ce qui prouve que la restauration se termine et ne fuit pas.
  window._feedScrollRestoring = true;

  // Toute la restauration — convergence PUIS veille — s'interrompt au premier
  // GESTE de l'utilisateur : dès qu'il touche l'écran, c'est lui qui décide où
  // est la page, plus nous. Les écouteurs sont posés tout de suite, et pas
  // seulement à l'ouverture de la veille : un doigt posé pendant la convergence
  // doit rendre la main immédiatement.
  var minuteries = [];
  var vivante = true;
  var arret = function () {
    if (!vivante) return;
    vivante = false;
    minuteries.forEach(clearTimeout);
    minuteries.length = 0;
    _FEED_GESTES.forEach(function (ev) { window.removeEventListener(ev, arret, true); });
    window._feedScrollRestoring = false;
    window._feedWindowVeille = null;
  };
  _FEED_GESTES.forEach(function (ev) {
    window.addEventListener(ev, arret, { capture: true, passive: true });
  });
  window._feedWindowVeille = arret;

  // Viser la carte mémorisée : renvoie l'écart corrigé, 0 si déjà en place,
  // null si le post a disparu du fil.
  var viser = function () {
    var list = document.getElementById("feedList");
    var card = (memo.id && list)
      ? list.querySelector('.post[data-postid="' + (window.CSS && CSS.escape ? CSS.escape(memo.id) : memo.id) + '"]')
      : null;
    if (!card) return null;
    var diff = (card.getBoundingClientRect().top - scroller.getBoundingClientRect().top) - memo.delta;
    if (Math.abs(diff) > 0.5) { scroller.scrollTop += diff; return diff; }
    return 0;
  };

  // Convergence : viser, mesurer, corriger — jusqu'à deux trames stables. La
  // mise en page et le décodage des images se posent de façon asynchrone : viser
  // une seule fois manque la cible, et trois trames n'y suffisaient pas (150 px
  // d'écart résiduel mesuré).
  var attempts = 0, stable = 0;
  var step = function () {
    if (!vivante) return;
    attempts++;
    var diff = viser();
    if (diff === null) { scroller.scrollTop = memo.y; arret(); return; }  // post disparu : repli brut
    if (diff !== 0) stable = 0; else stable++;
    if (stable < 2 && attempts < 12) { requestAnimationFrame(step); return; }
    _feedWindowVeillerAncre(viser, arret, minuteries, function () { return vivante; });
  };
  requestAnimationFrame(step);
}

// ── Veille d'ancre après convergence ──────────────────────────────────────
// ⚠️ Mesuré le 2026-08-29 : tant que l'ancrage de défilement NATIF du navigateur
// (`overflow-anchor`) opère, il rattrape lui-même toute croissance de contenu
// au-dessus du viewport, et la convergence ci-dessus paraît suffisante. Elle ne
// l'est pas : elle s'appuyait sans le savoir sur cette béquille. En la coupant
// (`overflow-anchor: none`), la même navigation dérivait de 114 à 138 px — c'est
// la forme locale du rouge CI, où le Chromium du runner ne compensait pas.
//
// On ne s'en remet donc plus au navigateur : après la convergence, on REVÉRIFIE
// l'ancre à quelques instants choisis et on corrige tout écart. Une veille par
// échéances plutôt qu'un observateur : coût borné, rien à démonter, aucune fuite.
var _FEED_VEILLE_MS = [90, 200, 350, 550, 800, 1100];

function _feedWindowVeillerAncre(viser, arret, minuteries, vivante) {
  _FEED_VEILLE_MS.forEach(function (ms, i) {
    minuteries.push(setTimeout(function () {
      if (!vivante()) return;
      // Le fil a pu être quitté entre-temps : ne rien corriger sur un écran caché.
      var ecran = document.getElementById("screen-feed");
      if (!ecran || ecran.style.display === "none" || !feedWindowEnabled()) { arret(); return; }
      if (viser() === null || i === _FEED_VEILLE_MS.length - 1) arret();
    }, ms));
  });
}

function _feedWindowArreterVeille() {
  if (typeof window._feedWindowVeille === "function") window._feedWindowVeille();
}

// Une rotation ou un changement de largeur périme toute hauteur figée : on les
// relâche et on laisse le flux se recalculer, plutôt que de conserver des
// hauteurs fausses qui décaleraient l'ancre (tests 320/390/430 px).
function feedWindowSetupResize() {
  if (window._feedWindowResizeAttached) return;
  window._feedWindowResizeAttached = true;
  var t = null;
  window.addEventListener("resize", function () {
    if (!feedWindowEnabled()) return;
    clearTimeout(t);
    t = setTimeout(function () {
      var list = document.getElementById("feedList");
      if (!list) return;
      list.querySelectorAll('.post[data-fw="off"]').forEach(feedWindowHydrate);
      list.querySelectorAll(".post[data-postid]").forEach(function (c) {
        c.style.containIntrinsicSize = "";
      });
      requestAnimationFrame(function () {
        list.querySelectorAll(".post[data-postid]").forEach(_feedWindowPinIntrinsic);
      });
    }, 150);
  }, { passive: true });
}

// Coupe tout : observateur, hauteurs figées, mémoire d'ancre. Appelé par le kill
// switch et quand on quitte le fil, pour qu'aucun observateur ne survive.
function feedWindowTeardown() {
  // La veille d'ancre survivrait au démontage et corrigerait un fil qu'on vient
  // de rendre à son état historique : la couper d'abord.
  _feedWindowArreterVeille();
  if (window._feedWindowObserver) {
    try { window._feedWindowObserver.disconnect(); } catch (e) {}
  }
  window._feedWindowObserver = null;
  window._feedWindowRoot = null;
  // Revenir sur le fil est un geste : le frein d'un lot stérile ne lui survit pas.
  window._feedWindowFrein = null;
  var list = document.getElementById("feedList");
  if (list) {
    list.querySelectorAll('.post[data-fw="off"]').forEach(feedWindowHydrate);
    list.querySelectorAll(".post[data-postid]").forEach(function (c) { c._fwObserved = false; });
  }
  var s = document.getElementById("feedWindowSentinel");
  if (s) s._fwObserved = false;
}

// Compteurs d'état — lus par les tests et par le pilotage. Aucune donnée
// utilisateur : uniquement des nombres et un booléen.
function feedWindowStats() {
  var list = document.getElementById("feedList");
  var cards = list ? list.querySelectorAll(".post[data-postid]") : [];
  var off = list ? list.querySelectorAll('.post[data-fw="off"]').length : 0;
  return {
    enabled: feedWindowEnabled(),
    total: cards.length,
    mounted: cards.length - off,
    dehydrated: off,
    observers: window._feedWindowObserver ? 1 : 0,
    observersCreated: window._feedWindowObserverCount || 0,
    loading: !!window._feedWindowLoading,
    frein: _feedWindowFreinActif(),
  };
}
window.feedWindowStats = feedWindowStats;

function afficherRecherchePremierFil(list, phase) {
  const ancien = document.getElementById("feedRecherchePassions");
  const message = phase === "vide" ? titrePremierFilVide() : phase === "chargement" ? "Recherche des publications de tes passions…"
    : phase === "panne" ? "Impossible de charger les publications de tes passions pour le moment."
    : phase === "suite" ? "D’autres publications restent à vérifier pour tes passions." : "";
  if (ancien && ancien.querySelector(".empty-text").textContent === message) return;
  if (ancien) ancien.remove();
  if (!message) return;

  const note = document.createElement("div");
  note.id = "feedRecherchePassions";
  note.className = "empty";
  note.dataset.phase = phase;
  const texte = document.createElement("p");
  texte.className = "empty-text";
  texte.setAttribute("role", "status");
  texte.textContent = message;
  note.appendChild(texte);
  if (phase !== "chargement") {
    const bouton = document.createElement("button");
    bouton.className = "btn ghost";
    bouton.type = "button";
    bouton.textContent = phase === "vide" ? "Explorer d’autres passions" : phase === "panne" ? "Réessayer" : "Continuer la recherche";
    bouton.addEventListener("click", phase === "vide" ? () => goTo("explore") : PassioFirstRun.reprendrePremierFil);
    note.appendChild(bouton);
  }
  list.before(note);
}

function renderFeed() {
  // 🎯 Masquer le skeleton loader
  const skeleton = $("#feedSkeleton");
  if (skeleton) skeleton.style.display = "none";

  const list = $("#feedList");

  // Kill switch : drapeau coupé alors que le fenêtrage a laissé des traces
  // (observateur vivant, cartes déshydratées). On remonte tout et on force un
  // rendu complet historique — le retour arrière est immédiat, sans rechargement.
  if (!feedWindowEnabled()
      && (window._feedWindowObserver || (list && list.querySelector('.post[data-fw="off"]')))) {
    try { feedWindowTeardown(); } catch (e) {}
    if (list) list._fwSigs = null;
    window._feedDomSig = null;
  }

  const mood = state.currentMood || "all";
  syncFeedViewUi();
  setupFeedIntentDelegation();
  syncFeedIntentUi();
  const intentsEnabled = feedIntentsEnabled();

  // Tous les posts (hors vlogs)
  let allPosts = allFeedPosts().filter(function(p) { return p.type !== "vlog" && !postHorsDuFilSortie(p); });

  let posts = [];
  let availablePostsForMood = []; // Pour afficher les moods disponibles

  // ── SÉLECTION DU FIL — DEUX SOURCES, PUIS UN FILTRE ─────────────────────────
  //
  //   SOURCES (OU inclusif, cumulables)   :  auteur suivi   OU   passion cochée
  //   FILTRE  (ET, seulement s'il est posé):  envie cochée
  //
  // Deux familles de critères DISENT D'OÙ VIENT LE CONTENU, et elles seules :
  // les comptes que je suis, et les passions que j'ai cochées. Cocher l'une
  // n'éteint jamais l'autre. Si je suis Alice sans partager aucune de ses
  // passions, TOUTES ses publications restent admissibles tant que « Suivis »
  // est coché ; et une publication Moto d'un inconnu entre si « Moto » est
  // cochée, même si je ne suis personne.
  //
  // Une troisième famille — les ENVIES (Explorer · Expériences · Conseils · À faire ensemble)
  // — dit COMMENT je veux lire ce que ces sources m'apportent. Elle RESTREINT,
  // elle n'apporte RIEN.
  //
  // ⚠️ REVIREMENT DU 2026-09-09 (amendement d'ADR-011 §1). L'ADR faisait des
  // envies une TROISIÈME SOURCE, en OU inclusif avec les deux autres. Mesuré en
  // production le jour même, sur le compte de Benjamin : « Suivis » DÉCOCHÉ,
  // passions = randonnée + sport-santé, `feedIntents = ["learn"]` — et une
  // publication « Musculation » d'un autre compte s'affichait dans son fil. Rien
  // ne l'y avait amenée qu'un mood partagé. En OU, une envie cochée ouvre le fil
  // à TOUT le réseau : c'est le contraire exact de ce que la promesse du produit
  // annonce (« ce que je poste dans une passion arrive dans cette passion ; si tu
  // ne l'as pas, tu ne le vois que parce que tu me suis »).
  //
  // ⚠️ L'ADR l'avait pressenti sans aller au bout : « le défaut par défaut ne
  // doit pas ÉLARGIR », d'où `state.feedIntents` démarrant vide. Mais un critère
  // qui élargit dès qu'on le coche n'est pas moins élargissant parce qu'il part
  // décoché — il l'est seulement plus tard, et sans que personne fasse le lien.
  const suivisOn = feedFollowingSelected();
  const enviesChoisies = intentsEnabled ? feedIntentsSelected() : [];
  const followingIds = (state.user && state.user.following) || [];
  const suitQuelquun = followingIds.length > 0;

  // « Republier dans mon fil » ajoute ma carte aux sources du fil, même si
  // la passion de l'original est décochée. Les filtres d'envie restent actifs.
  let combinedPosts = allPosts.filter(p => p.sharedReel && MY_UID && p.authorId === MY_UID);

  // ⚠️ DEUX NOTIONS DISTINCTES, et les confondre change ce que l'écran vide
  // PROPOSE. Elles ne coïncident que dans un cas : « Suivis » coché alors qu'on
  // ne suit personne.
  //
  //   · `aucuneSource`    — rien de coché ne peut ajouter de contenu aux
  //                         republications du compte.
  //   · `aucuneSelection` — l'utilisateur n'a coché AUCUN critère. C'est ce que
  //                         `nothingSelected` a toujours voulu dire : l'écran
  //                         qui invite à choisir, et son action « Explorer ».
  //
  // Les fondre faisait dire « Choisis tes passions » à quelqu'un qui a coché
  // « Suivis » et ne suit personne — donc qui a bel et bien choisi. Son écran
  // dit « Tu ne suis encore personne », et l'action que le lot UI-2 §5 y attache
  // est « Publier », pas « Explorer ».
  //
  // ⚠️ LES ENVIES N'ENTRENT DANS AUCUNE DES DEUX. Elles ne sont pas une source :
  // n'avoir coché QUE des envies, c'est n'avoir choisi aucune source — donc un
  // fil vide, et l'écran « Choisis tes passions » qui dit par où commencer. Les
  // laisser ici aurait rendu `nothingSelected` faux pour quelqu'un qui n'a
  // pourtant désigné aucune provenance, et l'écran vide n'aurait plus proposé
  // la seule sortie qui marche.
  const aucuneSource = !(suivisOn && suitQuelquun)
    && _activeFeedPassions.size === 0;
  const nothingSelected = !suivisOn
    && _activeFeedPassions.size === 0;

  if (!aucuneSource) {
    if (_activeFeedPassions.size > 0) {
      combinedPosts = combinedPosts.concat(allPosts.filter(function(p) { return _activeFeedPassions.has(p.passion); }));
    }
    if (suivisOn && suitQuelquun) {
      // L'abonnement peut changer sur place entre deux rendus.
      const comptesSuivis = Array.isArray(followingIds) ? new Set(followingIds) : null;
      combinedPosts = combinedPosts.concat(allPosts.filter(function(p) {
        return comptesSuivis ? comptesSuivis.has(p.authorId) : followingIds.includes(p.authorId);
      }));
    }
    // ⚠️ AUCUNE TROISIÈME CONCATÉNATION ICI, ET C'EST LE CORRECTIF DU 2026-09-09.
    // Les envies s'appliquent PLUS BAS, sur l'union déjà constituée (`_envieRetient`).
  }
  // ── PREMIÈRE VISITE : FIL DE DÉCOUVERTE ─────────────────────────────────
  //
  // Un visiteur qui n'a encore RIEN choisi verrait sinon un cul-de-sac, et pas
  // n'importe lequel : `feedFollowingOn` vaut `true` par défaut et il ne suit
  // personne, donc `aucuneSource` est vrai, `combinedPosts` reste vide, et
  // l'écran affiche « Tu ne suis encore personne » — c'est-à-dire l'exact
  // contraire de la promesse du lot (« voir immédiatement du contenu »).
  //
  // On lui montre donc TOUT le contenu affichable, classé par le moteur
  // habituel. ⚠️ Rien n'est coché ni persisté : aucune tuile ne s'allume,
  // `_activeFeedPassions` et `state.selectedFeedPassions` restent vides — sans
  // quoi la migration vers son futur compte transférerait des « choix » qu'il
  // n'a jamais faits. Dès qu'il coche une passion, la sélection additive
  // ci-dessus reprend la main sans transition.
  var _frDecouverte = false;
  try { _frDecouverte = !!(window.PassioFirstRun && PassioFirstRun.filDecouverte()); } catch (e) {}
  if (_frDecouverte) combinedPosts = allPosts.slice();

  // ⚠️ La déduplication qui suit (`seenIds`) n'est plus une précaution mais une
  // NÉCESSITÉ : une publication d'un compte suivi, dans une passion cochée, et
  // portant une envie cochée entre par les TROIS sources à chaque rendu. Elle
  // ne doit apparaître qu'une fois — la clé est l'identifiant `p.id`.

  // Dédupliquer les posts
  const seenIds = new Set();
  availablePostsForMood = combinedPosts.filter(function(p) {
    if (seenIds.has(p.id)) return false;
    seenIds.add(p.id);
    return true;
  });

  // Un post passe le filtre mood s'il est universel, ou si son mood est coché.
  function _moodVisible(p) {
    return p.mood === "all" || !p.mood || selectedMoods.has(p.mood);
  }

  // ── §7 « RÈGLE ABSOLUE » : le mood par défaut ne doit jamais masquer TOUT le
  // contenu des passions choisies.
  //
  // `selectedMoods` démarre à {"creation"} (l. ~2486). Mesuré le 2026-08-23 sur
  // le seed : 4 passions sur 17 (yoga, bienetre, cinema, actu) ont du contenu
  // et AUCUN post de mood "creation". Un compte neuf qui choisissait « yoga »
  // atterrissait donc sur « Aucun post pour cette sélection » alors que trois
  // posts yoga existaient — et le bouton "creation", seul mood actif, était
  // grisé avec pointer-events:none par renderMoodStripSmart : impossible de le
  // décocher. Cul-de-sac complet, pour la raison exactement inverse de celle
  // affichée.
  //
  // Tant que l'utilisateur n'a JAMAIS touché au filtre mood, celui-ci n'est pas
  // une intention : c'est un défaut d'usine. On l'élargit alors aux moods
  // réellement présents. Dès qu'il y touche (`state.feedMoodsTouched`, posé par
  // toggleMood), son choix est respecté sans condition — y compris s'il vide le
  // fil : c'est le sien.
  if (!intentsEnabled && onbV2Actif() && !state.feedMoodsTouched && availablePostsForMood.length > 0
      && availablePostsForMood.filter(_moodVisible).length === 0) {
    var _presents = {};
    availablePostsForMood.forEach(function(p) {
      if (p.mood && p.mood !== "all") _presents[p.mood] = 1;
    });
    // Seuls les moods qui ont un bouton : élargir vers "irl" (sans bouton dans
    // #moodSelector) donnerait un filtre actif que l'utilisateur ne pourrait ni
    // voir ni retirer.
    var _elargis = Object.keys(_presents).filter(function(m) {
      return !!document.querySelector('.mood-btn[data-mood="' + m + '"]');
    });
    if (_elargis.length) {
      selectedMoods = new Set(_elargis);
      if (typeof updateMoodButtonsUI === "function") updateMoodButtonsUI();
      try {
        if (window.tel && tel.action) {
          tel.action("feed_moods_widened", { n_moods: _elargis.length, n_interests: _activeFeedPassions.size });
        }
      } catch (e) {}
    }
  }

  // ── LE FILTRE D'ENVIE (ET) ──────────────────────────────────────────────────
  //
  // Il s'applique à l'UNION DÉJÀ CONSTITUÉE — jamais à `allPosts`. C'est toute
  // la différence entre « montre-moi ce qui s'apprend DANS MON FIL » et
  // « montre-moi tout ce qui s'apprend SUR PASSIO ». Aucune envie cochée = pas
  // de filtre : le neutre laisse passer l'union entière.
  function _envieRetient(p) {
    if (!enviesChoisies.length) return true;
    for (var _i = 0; _i < enviesChoisies.length; _i++) {
      if (feedPostMatchesIntent(p, enviesChoisies[_i])) return true;
    }
    return false;
  }

  // Appliquer le filtre mood :
  // - selectedMoods vide → rien
  // - mood "all" sur un post → visible quel que soit le mood sélectionné (post universel)
  // - sinon → correspondance exacte
  posts = intentsEnabled
    ? availablePostsForMood.filter(_envieRetient)
    : (selectedMoods.size === 0 ? [] : availablePostsForMood.filter(_moodVisible));

  renderProfileStrip();

  // L'ancien rail n'est recalculé que lorsqu'il est réellement utilisé. Le
  // nouveau rail conserve les mêmes posts et ne pilote que leur ordre.
  if (intentsEnabled) syncFeedIntentUi();
  else renderMoodStripSmart(availablePostsForMood);

  renderStories();

  const _envieAVide = posts.length === 0 && intentsEnabled && enviesChoisies.length > 0
    && availablePostsForMood.length > 0;
  window.PassioFirstRun?.prioriserRetourFil?.(_envieAVide && !!window.PassioUIV2?.isEnabled?.());

  const moreBtnHtml = `<div style="text-align:center;padding:14px 0 24px;"><button class="btn ghost" id="feedLoadMoreBtn" onclick="loadMoreFeedPosts()">Afficher la suite</button></div>`;
  const premierFil = window.PassioFirstRun?.etatPremierFil?.(posts, intentsEnabled && !enviesChoisies.length);
  afficherRecherchePremierFil(list, premierFil === "vide" && !posts.length ? "" : premierFil);
  if (premierFil === "chargement" || ((premierFil === "panne" || premierFil === "suite") && !posts.length)) {
    // Une recherche inachevée ne peint ni un faux vide ni d'autres passions.
    window._feedRenderToken = (window._feedRenderToken || 0) + 1;
    window._feedDomSig = null;
    _feedWindowNoterVisibles(0);
    list.replaceChildren();
    list._fwSigs = null;
    $("#feedEmpty").style.display = "none";
    return;
  }
  if (posts.length === 0) {
    _feedWindowNoterVisibles(0);   // aucune carte : aucun frein de fenêtre ne tient
    // Ce rendu périme AUSSI le complément différé d'un rendu complet précédent :
    // sans ce jeton, il s'ajoutait 300 ms plus tard sous l'état vide ou le repli
    // — 8 cartes périmées, un second #feedLoadMoreBtn et, fil fenêtré, une
    // sentinelle de plus qui relançait un lot (relevé par audit-passio).
    window._feedRenderToken = (window._feedRenderToken || 0) + 1;
    // ── §7 : REPLI EXPLORATION plutôt qu'un cul-de-sac.
    // Déclenché quand les intérêts de l'utilisateur ne donnent rien À AFFICHER —
    // soit qu'aucun contenu n'existe, soit qu'il n'en existe que d'inaffichable
    // dans le fil (mood "irl", qui n'a pas de bouton). On ne le déclenche PAS
    // quand l'utilisateur a lui-même restreint les moods et que du contenu
    // existe derrière : ce vide-là est son choix, pas une impasse.
    // Repli d'exploration : « voici ce qui vit ailleurs ». Il ne se déclenche
    // que sur une sélection de PASSIONS restée vide de contenu. Une sélection
    // « Suivis » seule ne le déclenche pas : montrer du contenu d'inconnus
    // contredirait exactement ce que ce critère promet.
    // ⚠️ UN FIL VIDÉ PAR UNE ENVIE N'EST PAS UN FIL SANS CONTENU, et le repli
    // d'exploration ment s'il s'y déclenche : il annonce « rien encore dans tes
    // passions » et va chercher SIX PUBLICATIONS D'AUTRES PASSIONS. C'est
    // exactement le défaut qu'on vient de fermer, réintroduit par la porte de
    // l'état vide. Quand les sources ont du contenu et que seule l'envie l'a
    // retranché, on le DIT, et on nomme la commande qui l'a fait.
    if (!_envieAVide && onbV2Actif() && _activeFeedPassions.size > 0
        && (availablePostsForMood.length === 0 || !state.feedMoodsTouched)
        && renderFeedExplorationFallback(list, premierFil === "vide")) {
      var emptyElRepli = $("#feedEmpty");
      if (emptyElRepli) emptyElRepli.style.display = "none";
      if (window._feedServerMayHaveMore && !nothingSelected) list.insertAdjacentHTML("beforeend", moreBtnHtml);
      return;
    }
    // Une page de réseau vide APRÈS les filtres n'est pas une fin de liste.
    // Laisser la porte vers les pages suivantes, sans élargir les passions.
    list.innerHTML = window._feedServerMayHaveMore && !nothingSelected ? moreBtnHtml : "";
    var emptyEl = $("#feedEmpty");
    if (emptyEl) {
      var emptyTitle = emptyEl.querySelector(".empty-title");
      var emptyText = emptyEl.querySelector(".empty-text");

      // ⚠️ `enviesChoisies` ne pèse plus dans `_seulSuivis` : une envie cochée ne
      // change pas le fait que « Suivis » est la seule SOURCE.
      var _seulSuivis = suivisOn && _activeFeedPassions.size === 0;
      if (_envieAVide) {
        var _noms = enviesChoisies.map(feedIntentLabel).filter(function (x) { return !!x; });
        if (emptyTitle) {
          emptyTitle.textContent = _noms.length === 1
            ? "Aucune publication pour « " + _noms[0] + " »"
            : "Aucune publication pour ces envies";
        }
        if (emptyText) {
          emptyText.textContent = _noms.length === 1
            ? "Retire ce filtre pour retrouver les publications de ton fil."
            : "Retire ces filtres pour retrouver les publications de ton fil.";
        }
      } else if (_seulSuivis && !suitQuelquun) {
        // « Suivis » coché, aucun abonnement : le message dit quoi FAIRE, et où.
        // Ne jamais y proposer du contenu d'inconnus (cf. repli ci-dessus).
        if (emptyTitle) emptyTitle.textContent = "Tu ne suis encore personne";
        if (emptyText) emptyText.textContent = "Ouvre le profil de quelqu'un et touche « Suivre » : ses publications apparaîtront ici. Tu peux aussi cocher une passion ci-dessus.";
      } else if (_seulSuivis) {
        if (emptyTitle) emptyTitle.textContent = "Rien de neuf chez tes abonnements";
        if (emptyText) emptyText.textContent = "Les comptes que tu suis n'ont rien publié pour le moment. Coche une passion ci-dessus pour élargir ton fil.";
      } else if (nothingSelected) {
        // Aucun critère coché du tout : le seul vrai cul-de-sac. Il énonce les
        // DEUX sorties, puisqu'il y en a deux.
        if (emptyTitle) emptyTitle.textContent = "Choisis tes passions";
        if (emptyText) emptyText.textContent = "Ton fil réunit les passions que tu choisis et les personnes que tu suis. Touche une passion ci-dessus pour commencer.";
      } else if (!intentsEnabled && selectedMoods.size === 0) {
        if (emptyTitle) emptyTitle.textContent = "Choisis un mood";
        if (emptyText) emptyText.textContent = "Sélectionne un mood pour filtrer le contenu.";
      } else if (_activeFeedPassions.size === 0 && suitQuelquun) {
        if (emptyTitle) emptyTitle.textContent = "Rien de neuf pour l'instant";
        // ⚠️ PLUS DE « CI-DESSUS » (2026-09-03). Le rail du Fil n'a plus de porte
        // d'ajout depuis le 2026-09-01, ni celui du Profil depuis le 2026-09-03 :
        // la phrase désignait une bulle disparue, et ce genre de mot survit
        // d'autant mieux qu'aucun test ne le lit.
        if (emptyText) emptyText.textContent = "Les personnes que tu suis n'ont rien publié. Ajoute une passion depuis « Gérer mes passions », sur ton profil, pour découvrir d'autres contenus.";
      } else if (_activeFeedPassions.size > 0) {
        if (emptyTitle) emptyTitle.textContent = "Aucune publication pour cette sélection";
        if (emptyText) emptyText.textContent = intentsEnabled
          ? "Sois le premier à publier autour de cette passion."
          : "Essaie un autre mood ou sois le premier à publier ici.";
      } else {
        if (emptyTitle) emptyTitle.textContent = "Aucun contenu";
        if (emptyText) emptyText.textContent = intentsEnabled
          ? "Sélectionne une passion pour découvrir son contenu."
          : "Sélectionne une passion et un mood.";
      }
      // UI-2 : quand la V2 est active, l'état vide se termine par une action
      // (§5). Les textes ci-dessus ne bougent pas — le module ajoute un bouton
      // et le retire de lui-même dès que la V2 est coupée.
      if (window.PassioUIV2 && typeof window.PassioUIV2.decorateEmpty === "function") {
        window.PassioUIV2.decorateEmpty(emptyEl, { nothingSelected: nothingSelected, envieAVide: _envieAVide,
          // FIL-C17 : le bouton fait ce que le message conseille.
          aucunSuivi: !_envieAVide && _seulSuivis && !suitQuelquun });
      }
      emptyEl.style.display = "block";
    }
    // L'aide « Touche le nom » a perdu sa cible : le fil vient de se vider (un
    // filtre). En position fixe, la bulle flottait sur l'écran vide et
    // recouvrait son bouton « Voir tout mon fil » (mesuré le 2026-12-14, lot 41).
    try {
      if (document.querySelector('.passio-hint[data-hint="feed_auteur"]')) fermerHint(false);
    } catch (e) {}
    return;
  }
  var emptyEl2 = $("#feedEmpty");
  if (emptyEl2) emptyEl2.style.display = "none";

  // ✅ ORDRE CHRONOLOGIQUE STRICT : le plus récent en haut, TOUJOURS (2026-10-24).
  // Demande de Benjamin après l'essai à trois comptes : « il faut mettre toujours
  // les posts les plus récents en haut du feed ». Le classement par pertinence
  // (`rankFeedPosts` / bonus d'envie) n'ordonne plus le fil : une publication
  // neuve sortait derrière des publications plus anciennes mais plus engagées,
  // jusqu'à disparaître des 20 cartes peintes. Les envies FILTRENT toujours
  // (`_envieRetient`, plus haut) ; elles ne réordonnent plus rien.
  //
  // ✅ ET LE RÉEL D'ABORD (2026-11-01) : toutes les publications réelles, puis
  // les exemples — chacun des deux groupes en chronologique (`ordonnerFil`).
  const sortedPosts = ordonnerFil(posts);

  const renderLimit = window._feedRenderLimit || 20;
  const visible = sortedPosts.slice(0, renderLimit);
  const hasMore = sortedPosts.length > renderLimit || window._feedServerMayHaveMore;
  _feedWindowNoterVisibles(visible.length);
  // Premier exemple de la fenêtre peinte → séparateur « Exemples PASSIO ».
  const _repereEx = repereExemplesFil(visible);
  // Des exemples sont à l'écran alors que le serveur a peut-être encore des
  // publications RÉELLES plus anciennes : on va les chercher MAINTENANT. Sans
  // ça, elles n'arrivaient qu'au bas de la fenêtre (sentinelle) — c'est-à-dire
  // après une vingtaine d'exemples, et insérées AU-DESSUS de ce qu'on lit.
  if (!premierFil && _repereEx && window._feedServerMayHaveMore && typeof completerFilAvecLeReel === "function") {
    try { completerFilAvecLeReel(); } catch (e) { try { diagLog("completerFilAvecLeReel", e && e.message); } catch (_) {} }
  }

  // ── Guard no-op : si le contenu visible est STRICTEMENT le même que le
  // dernier rendu (mêmes posts, mêmes compteurs, mêmes filtres), on ne
  // reconstruit pas le DOM. Revenir sur le fil (goTo) ou pull-to-refresh sans
  // nouveauté ne re-décode plus 20 cartes d'images. Le bucket 5 min force un
  // repaint occasionnel pour rafraîchir les temps relatifs (« il y a X min »).
  const _domSig = [
    mood, Array.from(selectedMoods).join(","), Array.from(_activeFeedPassions).join(","),
    intentsEnabled ? "intents1:" + activeFeedIntent : "intents0",
    suivisOn ? "sv1" : "sv0", enviesChoisies.join("+"), followingIds.length, renderLimit, hasMore ? 1 : 0,
    Math.floor(Date.now() / 300000),
    // Le pont Fil → IRL change le HTML des cartes sans toucher aux posts : sans
    // lui dans la signature, basculer le drapeau ne repeindrait pas le fil.
    (typeof feedIrlBridgeEnabled === "function" && feedIrlBridgeEnabled()) ? "irl1" : "irl0",
    // Le séparateur dépend de l'ordre ET du lot : le couper doit repeindre.
    _repereEx ? "ex:" + _repereEx.id + ":" + _repereEx.reels : (filReelDabordActif() ? "ex-" : "ex0"),
    // La liste de BLOCAGE : bloquer un compte qui n'est qu'un RÉACTEUR ne change
    // aucune publication visible, mais change ce que les cartes comptent (la
    // pastille `_postReactItems`, « ▼ N réponses » des aperçus). Sans elle, le
    // `renderFeed()` de `blockUser` / `unblockUser` était sauté, et le compte
    // bloqué restait compté jusqu'à la tranche suivante de 5 minutes.
    "bl:" + ((state.user && state.user.blocked) || []).join(","),
    visible.map(_feedWindowCardSig).join("|"),
  ].join("§");
  if (_domSig === window._feedDomSig && list.children.length > 0) {
    // Le DOM est déjà le bon, mais l'observateur a pu être démonté en quittant
    // le fil : sans ce réarmement, revenir sur le fil laissait un fenêtrage
    // mort (plus rien ne s'hydrate ni ne se démonte) — trouvé par le test des
    // dix navigations, jamais par une relecture.
    feedWindowSync(list);
    poserSeparateurExemples(list, _repereEx);
    return;
  }
  window._feedDomSig = _domSig;

  // ── Peinture en 2 temps : on affiche d'abord FAST cartes (paint initial ~2×
  // plus rapide à la navigation), puis on complète jusqu'à renderLimit juste
  // après, en idle, SANS reconstruire les premières cartes (insertAdjacentHTML).
  // Le nombre total affiché est inchangé — seul l'instant du paint diffère.
  // ── Fil fenêtré : si les cartes déjà montées sont exactement le début de ce
  // qu'il faut afficher (cas du chargement progressif), on n'ajoute que la
  // queue. Le DOM en place n'est pas retouché : ni scroll réinitialisé, ni
  // images re-décodées. Toute divergence renvoie au rendu complet ci-dessous.
  if (feedWindowPaintIncremental(list, visible, hasMore, moreBtnHtml)) {
    poserSeparateurExemples(list, _repereEx);
    return;
  }

  const FAST = Math.min(12, visible.length);
  list.innerHTML = visible.slice(0, FAST).map(_renderPostHTMLSafe).join("")
    + (visible.length <= FAST ? feedWindowTailHtml(hasMore, moreBtnHtml) : "");
  list._fwSigs = feedWindowEnabled() && visible.length <= FAST
    ? visible.map(_feedWindowCardSig) : null;
  feedWindowSetupResize();
  feedWindowSync(list);

  // UI-2 : Bobine du fil et module « Passionnés à découvrir », insérés APRÈS
  // les premières cartes quand la V2 est active. Si elle est coupée, la fonction
  // ne fait rien : aucun post n'est ajouté, retiré ni réordonné dans les deux
  // cas — la décoration ne touche pas `sortedPosts`. Placée ici (dans la
  // peinture rapide) : les deux points d'insertion sont sous FAST, le
  // complément idle append derrière et l'ordre reste correct.
  if (window.PassioUIV2 && typeof window.PassioUIV2.decorateFeed === "function") {
    window.PassioUIV2.decorateFeed(list, visible);
  }
  // APRÈS la décoration UI-2 : un module inséré « après la Nᵉ carte » se glisse
  // alors devant le séparateur, jamais entre lui et le premier exemple.
  poserSeparateurExemples(list, _repereEx);

  // Aide §8 « première carte ». Différée d'un tick : la bulle s'ancre sur le
  // rectangle de la carte, qui n'est mesurable qu'une fois la peinture faite.
  // Ne part que si l'écran du Fil est bien celui qu'on regarde — renderFeed est
  // aussi appelé par renderEverything pendant que l'utilisateur est ailleurs.
  try {
    if (!hintDejaVu("feed_auteur")) {
      setTimeout(function () {
        var ecran = document.getElementById("screen-feed");
        if (!ecran || !ecran.classList.contains("active")) return;
        montrerHint("feed_auteur", "#feedList .post .post-author");
      }, 400);
    } else if (!hintDejaVu("bulles_appui_long")) {
      setTimeout(montrerAideBullesAppuiLong, 400);
    }
  } catch (e) {}

  // Jeton de rendu : si renderFeed est rappelé (filtre/refresh) avant que le
  // complément idle ne s'exécute, l'ancien complément est annulé.
  const _token = (window._feedRenderToken = (window._feedRenderToken || 0) + 1);
  if (visible.length > FAST) {
    const _fill = function() {
      if (window._feedRenderToken !== _token) return;          // rendu obsolète
      if (!document.body.contains(list)) return;
      // ⚠️ `visible` est un INSTANTANÉ pris avant l'attente idle, et ses posts
      // sont des copies (`allFeedPosts` fait `{...p}`). Ses compteurs ont pu
      // bouger depuis — c'est exactement ce qui arrive à un like optimiste
      // ANNULÉ par un refus serveur : la carte sortait « 🤍 5 », le cœur relu en
      // direct (`state.user.likedPosts`) mais le nombre figé à sa valeur
      // optimiste, et ce faux compteur survivait jusqu'au prochain rendu
      // complet. Les cartes du premier lot, elles, sont rattrapées par la
      // retouche en place ; celles-ci n'existaient pas encore, donc rien ne
      // pouvait les corriger. Défaut mesuré le 2026-09-02, atteignable dès
      // qu'une carte dépasse la douzième position.
      // On ne re-CLASSE rien : l'ordre reste celui de l'instantané, sinon les
      // cartes sauteraient sous le doigt pendant le défilement.
      const frais = visible.map(_feedCompteursFrais);
      list.insertAdjacentHTML("beforeend",
        frais.slice(FAST).map(_renderPostHTMLSafe).join("") + feedWindowTailHtml(hasMore, moreBtnHtml));
      if (feedWindowEnabled()) list._fwSigs = frais.map(_feedWindowCardSig);
      feedWindowSync(list);
      // Le premier exemple peut être au-delà de la peinture rapide.
      poserSeparateurExemples(list, _repereEx);
    };
    (window.requestIdleCallback || function(f){ return setTimeout(f, 50); })(_fill, { timeout: 300 });
  }

  // Cascade d'apparition : UNIQUEMENT au premier rendu du fil de la session.
  // Sinon chaque re-render (refresh, like realtime, filtre) rejouait l'anim
  // sur 20 cartes → ~840ms de "lag" perçu à chaque fois.
  if (!window._feedIntroDone) {
    window._feedIntroDone = true;
    list.classList.add("feed-intro");
    setTimeout(function(){ list.classList.remove("feed-intro"); }, 700);
  } else {
    list.classList.remove("feed-intro");
  }
}

// Met à jour en place le compteur de like d'un post dans le DOM (fil + détail),
// sans reconstruire tout le fil. Utilisé par les canaux realtime (like d'un AUTRE
// compte) : avant, chaque like reçu déclenchait un renderFeed() complet (~34ms +
// re-décodage des images + scroll qui saute). post.liked = MON état (inchangé par
// le like d'autrui), on le préserve.
function patchPostLikeDom(post) {
  if (!post) return;
  var liked = !!post.liked;
  var sel = '.post[data-postid="' + post.id + '"] .post-action[data-action="like"]';
  document.querySelectorAll(sel).forEach(function(span){
    peindreLikePost(span, liked, post.likes || 0);
  });
  peindreAimePar(post.id, liked, post.likes || 0);
}

// renderFeed() différé + coalescé, et SEULEMENT si le fil est visible. Pour les
// événements realtime peu fréquents (nouveau post) : évite de reconstruire le fil
// à chaque insert et de le faire pour rien quand on est sur un autre écran.
var _feedRenderTimer = null;
function scheduleFeedRender() {
  var feedEl = document.getElementById("screen-feed");
  if (!feedEl || !feedEl.classList.contains("active")) return;
  clearTimeout(_feedRenderTimer);
  _feedRenderTimer = setTimeout(function(){ try { renderFeed(); } catch(e){} }, 350);
}

// Real-photo cover, maps each `cover` variant to an Unsplash HD photo.
// Unsplash allows hotlinking of their official image URLs indefinitely.
// A light dark gradient is overlaid at the bottom for legibility of the caption chip.
const COVER_PHOTOS = {
  stage:       "photo-1501386761578-eac5c94b800a", // live concert crowd
  street:      "photo-1519608487953-e999c86e7455", // street photography
  nature:      "photo-1470071459604-3b5ec3a7fe05", // forest light
  neon:        "photo-1550745165-9bc0b252726f",   // neon lights
  studio:      "photo-1598488035139-bdbb2231ce04", // studio mic / recording
  horizon:     "photo-1507525428034-b723cf961d3e", // ocean horizon
  dark_matter: "photo-1462331940025-496dfbfc7564", // galaxy / stars
  news:        "photo-1504711434969-e33886168f5c", // stacked newspapers
  news_asia:   "photo-1540959733332-eab4deabeeaf", // Tokyo skyline
  news_africa: "photo-1489392191049-fc10c97e64b6", // African landscape
  news_europe: "photo-1529699211952-734e80c4d42b", // European Parliament
  climate:     "photo-1569163139394-de4798d9c2c3", // melting ice
  tech:        "photo-1518770660439-4636190af475", // circuit board
  workshop:    "photo-1513519245088-0e12902e5a38", // woodworker hands
  kitchen:     "photo-1556909114-f6e7ad7d3136",   // chef plating
  dance:       "photo-1508700115892-45ecd05ae2ad", // dancer in motion
  book:        "photo-1519681393784-d120267933ba", // mountain/book contemplative
  trail:       "photo-1464822759023-fed622ff2c3b", // trail running
  sunrise:     "photo-1513745405825-efaf9a49315f", // sunrise horizon
  // ── Variantes du contenu d'exemple (2026-11-01) ────────────────────────────
  // 19 photos pour 369 exemples : la même photo de forêt revenait 36 fois, et
  // c'était le premier signe qu'un fil est fabriqué. Ces identifiants sont
  // TOUS déjà servis par l'application (photos du catalogue `PASSIONS`,
  // affiches des bobines d'exemple, app-05) : aucun n'est une supposition.
  // `buildSeed` (app-01, `curerExemples`) les répartit par famille de passion.
  guitar:      "photo-1510915361894-db8b60106cb1",
  concert:     "photo-1514320291840-2e0a9bf2a9ae",
  mic:         "photo-1511671782779-c97d3d27a1d4",
  camera:      "photo-1552168324-d612d77725e3",
  film:        "photo-1502920917128-1aa500764cbd",
  tirage:      "photo-1452587925148-ce544e77e70d",
  voyage:      "photo-1488085061387-422e29b40080",
  coast:       "photo-1530841377377-3ff06c0ca713",
  city:        "photo-1502602898657-3e91760cbb34",
  food:        "photo-1565299624946-b28f40a0ae38",
  coffee:      "photo-1495474472287-4d71bcdd2085",
  gym:         "photo-1534438327276-14e5300c3a48",
  warmup:      "photo-1517649763962-0c623066013b",
  skate:       "photo-1543364195-077a52659557",
  library:     "photo-1521587760476-6c12a4b040da",
  reading:     "photo-1456513080510-7bf3a84b82f8",
  cinema:      "photo-1485846234645-a62644f84728",
  ai:          "photo-1531746790731-6c087fecd65a",
  art:         "photo-1513364776144-60967b0f800f",
  garden:      "photo-1416879595882-3373a0480b5b",
  gaming:      "photo-1542751371-adc38448a05e",
  yoga:        "photo-1544367567-0f2fcb009e0b",
  fashion:     "photo-1483985988355-763728e1935b",
  podcast:     "photo-1589903308904-1010c2294adc",
  moto:        "photo-1558980664-10e7ec7b39cb",
  dog:         "photo-1450778869180-41d0601e046e",
};
const COVER_FALLBACK_EMOJI = {
  stage: "🎤", street: "🚶", nature: "🌿", neon: "✨", studio: "🎧",
  horizon: "🌅", dark_matter: "🌌", news: "📡", news_asia: "🗾", news_africa: "🌍",
  news_europe: "🇪🇺", climate: "🌱", tech: "💠", workshop: "🛠", kitchen: "🥘",
  dance: "💃", book: "📚", trail: "🥾", sunrise: "🌄",
};

function renderPostCover(p, passion) {
  const coverKey = (typeof p.cover === "string" && COVER_PHOTOS[p.cover]) ? p.cover : null;
  const photoId = coverKey ? COVER_PHOTOS[coverKey] : null;
  const passionLabel = passion.label || "";
  const passionEmoji = passion.emoji || "✨";

  const primary = photoId ? imageDemo(photoId, "couverture") : null;
  if (primary) {
    const pc = passion.color || "#8b5cf6";
    // Plus de repli chez des tiers (picsum, loremflickr) : une photo qui ne charge pas laisse le dégradé.
    // ⚠️ `load` PEUT ARRIVER SUR UNE IMAGE DÉTACHÉE (2026-11-10, STAB-02) : le fil est repeint pendant
    // que la photo charge, et l'image n'a plus de parent. Vu en production le 10/11 (iPhone, navigateur
    // intégré d'Instagram) : une TypeError sur la lecture de la classe du parent. D'où `p&&`.
    // Verrou : tests/e2e/couverture-image-detachee.spec.js.
    const onerr = "this.style.display='none'";
    return `<div class="post-media post-cover-photo" style="
      background:
        radial-gradient(circle at 30% 30%, ${pc}55, transparent 55%),
        linear-gradient(135deg, ${pc}33 0%, #2a2450 60%, #1c1938 100%);
    ">
      <img class="post-cover-img" ${passioMediaProteges.attributImage(primary)}="${safeUrlAttr(primary)}" alt="${escapeHtml(passionLabel)}" loading="lazy" onload="var p=this.parentNode;if(p)p.classList.add('cover-ok');" onerror="${onerr}" />
      <div class="post-cover-overlay"></div>
      <div class="post-cover-caption">${passionEmoji} ${escapeHtml(passionLabel)}</div>
    </div>`;
  }

  // Fallback for posts without a mapped cover: subtle passion-colored gradient
  const pc = passion.color || "#8b5cf6";
  const fbEmoji = COVER_FALLBACK_EMOJI[p.cover] || passionEmoji;
  return `<div class="post-media post-cover" style="
    height: 220px;
    background:
      radial-gradient(circle at 30% 30%, ${pc}99, transparent 55%),
      linear-gradient(135deg, ${pc}44 0%, #2a2450 60%, #1c1938 100%);
  ">
    <div class="post-cover-emoji">${fbEmoji}</div>
    <div class="post-cover-caption">${passionEmoji} ${escapeHtml(passionLabel)}</div>
  </div>`;
}

// ════════════════════════════════════════════════════════════════════════
// LIKES CROSS-COMPTE SUR LES COMMENTAIRES (IRL & CDV) — table comment_likes.
// Compteurs partagés et visibles par TOUS. Cache mémoire window._commentLikeData
// = { id: {count, liked} }, hydraté depuis Supabase à l'ouverture d'un fil.
// + tri des commentaires (récents / plus aimés).
// ════════════════════════════════════════════════════════════════════════
function commentLikeInfo(id) {
  window._commentLikeData = window._commentLikeData || {};
  return window._commentLikeData[id] || { liked: false, count: 0 };
}
// NB : le bouton like inline (commentLikeBtnHtml) et son handler (toggleCommentLike)
// ont été retirés le 2026-08-04 — code mort : plus aucune surface ne les émettait
// depuis l'unification des likes de commentaires via comment_interactions
// (cf. _cl/sortComments plus bas qui lisent c.likes). commentLikeInfo/_commentLikeData
// restent utilisés comme repli de l'ancien cache comment_likes.
// Hydrate les compteurs réels depuis Supabase pour un lot d'ids, puis re-render.
async function hydrateCommentLikes(ids, rerender) {
  ids = (ids || []).filter(Boolean);
  if (!ids.length || typeof supaLoadCommentLikes !== "function" || !window._supaReal) return;
  try {
    var data = await supaLoadCommentLikes(ids);
    if (!data) return;
    window._commentLikeData = window._commentLikeData || {};
    Object.keys(data).forEach(function(id) { window._commentLikeData[id] = data[id]; });
    if (typeof rerender === "function") rerender();
  } catch (e) {}
}
function sortComments(list, mode) {
  var arr = (list || []).slice();
  // Likes : système unifié (c.likes via comment_interactions) avec repli sur l'ancien
  // cache comment_likes ; date : at (IRL/CDV) ou createdAt (fil).
  function _cl(c) { return (c.likes != null) ? c.likes : ((typeof commentLikeInfo === "function" ? commentLikeInfo(c.id).count : 0) || 0); }
  function _at(c) { return c.at || c.createdAt || 0; }
  if (mode === "liked") {
    arr.sort(function(a, b) { return _cl(b) - _cl(a) || _at(b) - _at(a); });
  } else {
    arr.sort(function(a, b) { return _at(b) - _at(a); }); // récents d'abord
  }
  return arr;
}
// Barre de tri (pills) réutilisable. `current` = "recent"|"liked", `onpick` = nom
// d'une fonction globale recevant le mode.
function commentSortBarHtml(current, onpick) {
  current = current || "recent";
  function pill(mode, label) {
    var active = current === mode;
    return '<button onclick="' + onpick + '(\'' + escapeJsArg(mode) + '\')" style="background:' + (active ? "var(--accent)" : "var(--bg-deep)") + ';color:' + (active ? "#fff" : "var(--muted)") + ';border:none;border-radius:999px;font-size:11px;font-weight:700;padding:4px 10px;cursor:pointer;">' + label + '</button>';
  }
  return '<div style="display:flex;gap:6px;margin-bottom:8px;">' + pill("recent", "Récents") + pill("liked", "Aimés") + '</div>';
}

// Rend UNE carte de post sans jamais faire echouer tout le fil : un post
// malforme (tableau attendu = undefined, .map/.includes sur du vide) est saute
// au lieu de vider #feedList entier (TypeError qui remontait jusqu'a renderFeed).
function _renderPostHTMLSafe(p) {
  try { return renderPostHTML(p); }
  catch (e) { try { if (typeof diagLog === "function") diagLog("renderPostHTML fail", (p && p.id) || "?", e && e.message); } catch (_) {} return ""; }
}
// Compteurs volatils relus sur l'objet CANONIQUE, sans toucher au classement.
//
// Un post rendu dans le fil est une COPIE (`allFeedPosts` fait `{...p}`), figée
// à l'instant du classement. Tout ce qui bouge après — un like optimiste, son
// annulation sur refus serveur, un commentaire arrivé en realtime — ne bouge que
// sur l'original. Peindre la copie plus tard affiche donc un nombre périmé.
//
// ⚠️ La propriété du post se retrouve par `findPostAnywhere`, jamais par
// `seed.posts.find || userPosts.find` : un post vit dans QUATRE tableaux.
// ⚠️ On ne recopie QUE les compteurs. Reprendre l'objet canonique entier
// perdrait les champs d'affichage que `allFeedPosts` a posés sur la copie
// (`_source`, `authorName`, `authorEmoji`…), et la carte sortirait anonyme.
// ⚠️ Retour tel quel quand rien n'a bougé : pas de copie inutile par carte.
function _feedCompteursFrais(p) {
  try {
    if (!p || !p.id || typeof findPostAnywhere !== "function") return p;
    var vrai = findPostAnywhere(p.id);
    if (!vrai) return p;
    var nbC = (vrai.comments || []).length, nbCp = (p.comments || []).length;
    var nbR = Array.isArray(vrai.reactions) ? vrai.reactions.length : -1;
    var nbRp = Array.isArray(p.reactions) ? p.reactions.length : -1;
    if ((vrai.likes || 0) === (p.likes || 0) && nbC === nbCp && nbR === nbRp && vrai.commentsTotal === p.commentsTotal) return p;
    var copie = Object.assign({}, p);
    copie.likes = vrai.likes;
    if (vrai.comments) copie.comments = vrai.comments;
    // Le total exact vit sur la copie `supabasePosts` ; `findPostAnywhere`
    // préfère `userPosts` (mes publications), qui ne l'a pas toujours : on
    // garde le plus grand connu, jamais on ne le jette.
    var totalMax = [vrai.commentsTotal, p.commentsTotal].filter(Number.isSafeInteger);
    if (totalMax.length) copie.commentsTotal = Math.max.apply(null, totalMax);
    if (Array.isArray(vrai.reactions)) copie.reactions = vrai.reactions;
    return copie;
  } catch (e) { return p; }
}

// FIL-C18 (audit UX/UI du 2026-11-10) : une photo qui ne charge pas laissait
// un rectangle gris #eee muet. L'échec se dit, sur le lavis de la palette.
function imageFilIndisponible(img) {
  try {
    if (!img || !img.parentNode) return;
    img.onerror = null;
    var boite = document.createElement("div");
    boite.className = "post-image-indisponible";
    boite.setAttribute("role", "img");
    boite.setAttribute("aria-label", "Image indisponible");
    boite.textContent = "Image indisponible";
    img.parentNode.replaceChild(boite, img);
  } catch (e) {}
}

// FIL-C03 (audit UX/UI du 2026-11-10) : MON j'aime, tel que l'écran doit le
// peindre. `state.user.likedPosts` est l'état local ; la lecture du fil porte
// aussi `liked` (= `aime`, lu en base pour MOI). Sur un appareil neuf, la liste
// locale est vide : le cœur restait gris quelques secondes et un toucher
// envoyait un SECOND j'aime. Une copie serveur qui dit « aimé » est adoptée
// dans la liste — sauf pendant une écriture de j'aime en vol sur ce post, où
// l'intention locale fait foi (jamais re-déduire l'écriture d'une lecture).
function postAimeParMoi(p) {
  if (!p || !p.id) return false;
  var list = (state.user && state.user.likedPosts) || [];
  if (list.indexOf(p.id) > -1) return true;
  try {
    var enVol = typeof _postLikeRefreshEntries !== "undefined" && _postLikeRefreshEntries.get(p.id);
    if (enVol && enVol.pending) return false;
    var copies = typeof _postLikeCopies === "function" ? _postLikeCopies(p.id) : [p];
    var aime = (copies.length ? copies : [p]).some(function (c) { return c && c.fromSupabase && c.liked === true; });
    if (!aime) return false;
    if (!state.user.likedPosts) state.user.likedPosts = [];
    state.user.likedPosts.push(p.id);
    return true;
  } catch (e) { return false; }
}

// ═══════════════════════════════════════════════════════════════════════════
// LA CARTE D'UNE ACTIVITÉ PARTAGÉE (2026-11-14, demande de Benjamin)
// « Quand on partage une activité sur le feed, il faut mieux la mettre en
// avant : la photo de l'activité + le rectangle orange date / heure / lieu » —
// et, le même soir, « sur le profil tu l'affiches en violet, ce n'est pas bon ».
// UNE seule fabrique, donc : le fil et le profil peignent la même carte, celle
// du bloc « Le rendez-vous » de la fiche (tuile corail, date, heure, lieu).
// ⚠️ La photo et l'heure viennent de l'activité VIVANTE quand elle est chargée,
// du bloc `sharedReelData` sinon (une activité pas encore lue ne doit pas
// vider la carte). Tout est échappé : le titre et la ville sont d'autrui.
// ⚠️ La classe `.post-vlog-card` RESTE sur le nœud (suites e2e, kill switch).
// ═══════════════════════════════════════════════════════════════════════════
function carteActiviteFilHTML(p) {
  const se = (p && p.sharedReelData) || {};
  let ev = null;
  try {
    if (typeof _findCanonicalEvent === "function") ev = _findCanonicalEvent(se.id);
    if (!ev && typeof allEvents === "function") ev = allEvents().find(function (e) { return e && e.id === se.id; }) || null;
  } catch (e) { ev = null; }
  const titre = (ev && ev.title) || se.title || "Activité";
  const ville = (ev && ev.city) || se.city || "";
  const date = (ev && ev.date) || se.date || null;
  // 2026-11-15 (Benjamin) : « fais apparaître le titre et la description au-dessus
  // du rectangle orange ». La description vient de l'activité vivante, du bloc
  // partagé sinon ; elle est d'autrui → échappée, et bornée à 3 lignes en CSS.
  const desc = String((ev && ev.desc) || se.desc || "").replace(/\s+/g, " ").trim();
  let photo = (ev && ev.coverUrl) || se.coverUrl || "";
  if (projectionHeritageLecture().candidat(photo)) photo = "";
  if (/^data:/.test(String(photo))) photo = (ev && ev.coverUrl) ? photo : "";
  let jour = "📍", mois = "", quand = "";
  const d = date ? new Date(date) : null;
  if (d && !isNaN(d.getTime())) {
    jour = String(d.getDate());
    mois = d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "");
    quand = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    let heure = "";
    try { if (ev && typeof _eventTimeLabel === "function") heure = _eventTimeLabel(ev); } catch (e) { heure = ""; }
    if (!heure) heure = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    quand += " · " + heure;
  }
  const img = photo
    ? `<img class="post-activite-photo" ${passioMediaProteges.attributImage(passioThumb(typeof urlMediaDirecte === "function" ? urlMediaDirecte(photo) : photo, 700))}="${safeUrlAttr(passioThumb(typeof urlMediaDirecte === "function" ? urlMediaDirecte(photo) : photo, 700))}" alt="" loading="lazy" decoding="async" onerror="this.remove()"/>`
    : "";
  return `<div class="post-vlog-card post-activite" role="button" tabindex="0" aria-label="Voir la sortie ${escapeHtml(titre)}" onclick="event.stopPropagation();openEventDetails('${escapeJsArg(se.id)}')">${img}
      <div class="post-activite-titre">${escapeHtml(titre)}</div>
      ${desc ? `<div class="post-activite-desc">${escapeHtml(desc)}</div>` : ""}
      <div class="post-activite-rdv">
        <div class="post-activite-tuile" aria-hidden="true"><span class="post-activite-jour">${escapeHtml(jour)}</span><span class="post-activite-mois">${escapeHtml(mois)}</span></div>
        <div class="post-activite-corps">
          ${quand ? `<div class="post-activite-quand">${escapeHtml(quand)}</div>` : ""}
          ${ville ? `<div class="post-activite-ou">${escapeHtml(ville)}</div>` : ""}
        </div>
      </div>
    </div>`;
}

// Le texte stocké d'un partage d'activité répète le titre, la passion, la ville
// et la date (il reste lisible par un client qui n'a pas la carte). La carte
// les porte déjà : seule la première ligne est peinte.
function texteActivitePartagee(p) {
  const t = String((p && p.text) || "");
  if (p && p.sharedReelData && p.sharedReelData.kind === "event" && /^📍 A partagé une activité/.test(t)) {
    return t.split("\n")[0];
  }
  return t;
}

// ═══════════════════════════════════════════════════════════════════════════
// FILTRE DES CONTENUS — injures haineuses et insultes visant une personne (2026-12-20)
// ═══════════════════════════════════════════════════════════════════════════
// Demandé par la règle 1.2 de l'App Store (un réseau social doit FILTRER, pas
// seulement laisser signaler). Deux usages, une seule liste :
//   · `contientInterdit(texte)` : refus AU POINT DE PUBLICATION (publication,
//     commentaire) — l'auteur lit pourquoi et peut corriger ;
//   · `masquerInterdits(texte)` : masquage À L'AFFICHAGE, pour ce qui est entré
//     par un autre client ou avant ce filtre.
// ⚠️ Ce filtre est côté CLIENT : il n'est pas une frontière (tout compte peut
// insérer en base). La frontière reste le signalement et la modération.
// ⚠️ Le masquage CONSERVE LA LONGUEUR (une puce par caractère) : les mentions
// d'une publication sont repérées par position dans le texte.
// ⚠️ Mots ENTIERS seulement, sur un texte normalisé caractère par caractère
// (minuscules, sans accent) : « Scunthorpe », « dispute », « députe » ne
// déclenchent rien. Les jurons courants sans cible (« merde », « putain ») ne
// sont pas dans la liste, délibérément. La messagerie privée n'est pas filtrée.
// ⚠️ Limites connues : un « @Nom » de compte qui contiendrait un mot de la liste est
// masqué lui aussi (son lien de mention disparaît) ; une lettre accentuée saisie en
// deux caractères (lettre + accent combinant) échappe au filtre.
var FILTRE_CONTENUS_MOTS = [
  "negre", "negresse", "bougnoule", "bicot", "youpin", "youtre", "chinetoque", "niakoue",
  "pede", "tarlouze", "tafiole", "tantouze", "gouine", "travelo",
  "salope", "pute", "connasse", "pouffiasse", "petasse", "encule", "fdp",
  "nigger", "nigga", "faggot", "kike", "tranny", "whore", "slut", "cunt"
];
var FILTRE_CONTENUS_EXPRESSIONS = ["nique\\s+ta\\s+mere", "nique\\s+ta\\s+race", "sale\\s+(?:arabe|noir|noire|juif|juive|blanc|blanche|chinois|chinoise)"];
function _filtreNormaliser(texte) {
  var t = String(texte == null ? "" : texte), out = "";
  for (var i = 0; i < t.length; i++) {
    var c = t.charAt(i), n = c.toLowerCase().normalize("NFD").charAt(0);
    out += n.length === 1 && c.toLowerCase().length === 1 ? n : c;
  }
  return out;
}
function _filtreMotif() {
  return new RegExp("(^|[^a-z0-9])((?:" + FILTRE_CONTENUS_MOTS.join("|") + ")(?:e?s)?|" + FILTRE_CONTENUS_EXPRESSIONS.join("|") + ")(?![a-z0-9])", "g");
}
function contientInterdit(texte) {
  return _filtreMotif().test(_filtreNormaliser(texte));
}
function masquerInterdits(texte) {
  var t = String(texte == null ? "" : texte), n = _filtreNormaliser(t);
  if (n.length !== t.length) return t;
  var motif = _filtreMotif(), m, out = t;
  while ((m = motif.exec(n))) {
    var debut = m.index + m[1].length, fin = debut + m[2].length;
    out = out.slice(0, debut) + out.slice(debut, fin).replace(/\S/g, "•") + out.slice(fin);
    motif.lastIndex = fin;
  }
  return out;
}
var MESSAGE_CONTENU_INTERDIT = "Ce texte contient des mots interdits par les règles de PASSIO. Reformule-le.";

// Le TEXTE d'une publication en HTML, ses « @Nom » de comptes réels en liens
// vers leur profil (js/mentions-publications.js, 2026-12-12). Module coupé ou
// absent : le texte échappé d'avant, à l'octet près. Une publication d'EXEMPLE
// (`_source === "seed"`) n'a jamais de mention. `longueur` (carte tronquée) :
// seul le début est peint, mais les mentions se lisent sur le texte ENTIER.
// ⚠️ `openPost` ne l'appelle que derrière `typeof` : la fixture
// `tests/e2e/medias-proteges-local.cjs` la reconstruit sans cette fonction.
function corpsPublicationHTML(texte, p, longueur) {
  const t = masquerInterdits(String(texte == null ? "" : texte));
  const lim = typeof longueur === "number" ? longueur : t.length;
  try {
    if (window.PassioMentions && typeof PassioMentions.corpsHTML === "function") {
      return PassioMentions.corpsHTML(t, { demo: !!(p && p._source === "seed"), longueur: lim });
    }
  } catch (e) { try { diagLog("corpsPublicationHTML", e && e.message); } catch (_) {} }
  return escapeHtml(t.slice(0, lim));
}
// « Lire la suite » ne coupe pas une mention en deux : `n`, ou le début de la
// mention qui le chevauche.
function coupureTextePost(texte, n) {
  try {
    if (window.PassioMentions && typeof PassioMentions.coupure === "function") return PassioMentions.coupure(texte, n);
  } catch (e) {}
  return n;
}

// La passion d'une publication, CLIQUABLE (2026-11-30, demande de Benjamin :
// « pouvoir cliquer et ouvrir la page de la passion sur un post »). Un seul
// émetteur pour les deux en-têtes (carte du fil et `openPost`).
// ⚠️ `event.stopPropagation()` (dans `_ouvrirPassionDepuisPost`) : la mention vit
// DANS `.post-author`, dont le clic ouvre le profil de l'auteur.
// ⚠️ Le `textContent` reste celui d'avant à l'octet près (deux suites l'assertent).
// Sans identifiant de passion, la mention reste un simple texte. Idem pour un
// identifiant INCONNU (passion perso d'un autre compte, référentiel pas encore
// chargé) : `passionById` rend alors son générique « ✨ Passion », le seul
// retour SANS `id` — rien de vrai à ouvrir.
// Activation clavier : le gestionnaire générique des `[role="button"]` (app-08).
// ⚠️ Toute fonction appelée ici l'est aussi par `openPost`, que la fixture
// `tests/e2e/medias-proteges-local.cjs` extrait avec ses dépendances NOMMÉES.
function _lienPassionPost(pid, passion) { return !!(pid && passion && passion.id); }
function _passionTagPostHTML(pid, passion, authorId) {
  const txt = escapeHtml(passion.emoji) + " " + escapeHtml(passion.label);
  if (!_lienPassionPost(pid, passion)) return '<span class="post-passion-tag">' + txt + '</span>';
  return '<span class="post-passion-tag" role="button" tabindex="0" data-passion-id="' + escapeHtml(pid) + '"'
    + ' aria-label="Voir la passion ' + escapeHtml(passion.label) + '"'
    + ' onclick="_ouvrirPassionDepuisPost(event,\'' + escapeJsArg(pid) + '\',\'' + escapeJsArg(passion.label) + '\',\'' + escapeJsArg(authorId || "") + '\')">' + txt + '</span>';
}
// ⚠️ UN BOUTON NE CONTIENT PAS DE BOUTON (ARIA). Quand la mention est cliquable,
// `.post-author` devient un conteneur tabulable (`data-clavier`, la convention
// DEV-02 d'app-08) au lieu d'un `role="button"` : Entrée l'active toujours, et
// la photo garde son nom accessible « Profil de X ».
function _roleAuteurPost(pid, passion) {
  return _lienPassionPost(pid, passion) ? 'data-clavier="1"' : 'role="button"';
}
// Le CHEMIN DE RETOUR (2026-11-30). `openModal` N'EMPILE PAS : ouvrir la page
// d'une passion depuis un post affiché dans le profil visité REMPLAÇAIT ce
// profil, et la fermeture rendait le fil. Les posts de `#visitedContent` sont
// ceux du compte visité : leur auteur EST le profil à restituer, et
// `openPassionExplorer` sait peindre « ← Retour au profil » (son 2ᵉ argument,
// gardé exprès pour ce jour — voir la note sur `openPassionExplorer` plus haut).
function _ouvrirPassionDepuisPost(ev, pid, label, authorId) {
  try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (e) {}
  let retour = "";
  try {
    // L'ENDROIT CLIQUÉ, pas le document : seule une carte peinte DANS le profil
    // visité (modale active) restitue son auteur — une surface future peinte
    // par `renderPostHTML` ailleurs au-dessus de la modale n'en hérite pas.
    const ici = ev && ev.target && ev.target.closest ? ev.target.closest("#visitedContent") : null;
    if (authorId && ici && ici.closest("#modalBackdrop.active")) retour = authorId;
  } catch (e) { retour = ""; }
  openPassionExplorer(pid, retour, label);
}

function mediaPublicationFilHTML(p, passion) {
  let media = "";
  // ⚠️ La carte « Carnet de voyage » du fil a été RETIRÉE (§6). Les
  // publications de type `vlog` n'entrent plus dans aucun fil (`allFeedPosts`),
  // donc cette branche n'avait plus de contenu à peindre — et son `onclick`
  // appelait `openVlogViewer`, qui n'existe plus. La classe `.post-vlog-card`,
  // elle, RESTE : la carte d'événement partagé s'en sert (juste dessous).
  // Événement IRL partagé dans le feed (shareEventInFeed, app-07) → carte
  // compacte cliquable vers la fiche. Porté par sharedReelData.kind==="event".
  if (p.sharedReelData && p.sharedReelData.kind === "event") {
    media = carteActiviteFilHTML(p);
  }
  const shouldCover = p.type === "photo" || (p.cover && p.type !== "vlog");
  if (shouldCover) {
    // ✅ VALIDATION PHOTO - Vérifier que l'URL est valide
    if (p.image && p.image.trim()) {
      // ✅ Ajouter fallback si l'image échoue à charger
      media = `<div class="post-media">
        <img
          ${passioMediaProteges.attributImage(passioThumb(p.image, 700))}="${safeUrlAttr(passioThumb(p.image, 700))}"
          alt="Image de la publication"
          loading="lazy" decoding="async"
          onerror="imageFilIndisponible(this)"
          style="width:100%;display:block;background:var(--accent-tile, #f5f3ff);"
        />
      </div>`;
    } else {
      media = renderPostCover(p, passion);
    }
  }
  if (p.type === "audio") {
    // ✅ VALIDATION AUDIO - Vérifier que l'URL est valide
    if (p.audio && p.audio.trim()) {
      media = `<div class="post-audio">
        🎙 <audio
          controls
          ${passioMediaProteges.local(p.audio)?"data-video-public-src":"src"}="${safeUrlAttr(p.audio)}"
          onerror="this.setAttribute('aria-label','Audio indisponible')"
          style="width:100%;"
        ></audio>
      </div>`;
    } else {
      media = `<div class="post-audio" style="background:#f0f0f0;padding:12px;border-radius:8px;text-align:center;color:#666;">
        [Audio indisponible] 🎙
      </div>`;
    }
  }
  if (p.type === "video") {
    // ✅ VALIDATION VIDÉO - Vérifier que l'URL est valide
    if (p.video && p.video.trim()) {
      media = videoPubliqueHTML(p.video);
    } else {
      media = renderPostCover(p, passion);
    }
  }
  return media;
}

// Le texte d'un commentaire dans un APERÇU (carte du fil, carte d'activité, bobine) :
// un commentaire dont le texte EST l'adresse d'un GIF se peint en image, comme dans
// la discussion (`_commentBodyHtml`, app-04) — l'aperçu écrivait l'adresse en clair
// (2026-12-11). Plus strict que la discussion, parce qu'un aperçu se charge sans
// aucun geste du lecteur : l'adresse seule, sans espace, et sur l'HÔTE d'un
// fournisseur de GIF (jamais « n'importe où dans la chaîne ») — sinon un commentaire
// ferait requêter un serveur tiers à tout appareil qui affiche la carte. Tout le
// reste demeure du texte échappé, sans lien.
function _estGifApercu(txt) {
  var t = String(txt == null ? "" : txt).trim();
  if (!/^https:\/\/\S+$/i.test(t)) return false;
  var hote = "";
  try { hote = new URL(t).hostname.toLowerCase(); } catch (e) { return false; }
  return /(^|\.)(klipy\.com|giphy\.com|tenor\.com)$/.test(hote)
    && typeof _looksLikeMediaUrl === "function" && _looksLikeMediaUrl(t);
}
function _texteApercuCommentaire(txt) {
  if (typeof _commentBodyHtml === "function" && _estGifApercu(txt)) {
    return _commentBodyHtml(String(txt).trim());
  }
  return escapeHtml(txt || "");
}

function renderPostHTML(p) {
  p = passioMediaProteges.contextualiser(p,{type:"posts",id:p.id});
  // ✅ AFFICHER TOUJOURS LE VRAI NOM DU PROFIL!
  let authorName = p.authorName;

  // Si source est "me", utiliser le profil courant
  if (p._source === "me") {
    authorName = p.authorName || currentProfile()?.name || state.user.name;
  }
  // Si pas de nom et c'est un post Supabase, chercher dans les posts Supabase
  else if (!authorName && p._source === "supabase") {
    const supaPost = state.supabasePosts?.find(sp => sp.id === p.id);
    authorName = supaPost?.authorName || p.authorName;
  }
  // Si toujours pas de nom, chercher dans tous les posts
  if (!authorName) {
    const anyPost = [...(state.seed.posts || []), ...(state.supabasePosts || []), ...(state.userPosts || [])].find(post => post.id === p.id);
    authorName = anyPost?.authorName;
  }

  const _cuAuthor = userById(p.authorId) || {};
  const author = {
    // ⚠️ `id`, `passions` et `passion` DOIVENT être recopiés ici. Cet objet est
    // reconstruit de zéro à partir de quatre champs d'affichage, et il est passé
    // tel quel à des lecteurs qui ont besoin de savoir DE QUI ils parlent
    // (`userById`, `avatarBg`, la passion de repli). Sans eux, ces lecteurs
    // rendent "" sans erreur ni test rouge ailleurs.
    id: p.authorId,
    passions: _cuAuthor.passions,
    passion: _cuAuthor.passion || p.passion,
    name: authorName || _cuAuthor.name || "Profil",  // Fallback minimal au lieu de "Utilisateur"
    profileEmoji: p.authorEmoji || _cuAuthor.profileEmoji || "✨",
    avatar: p.authorColor || _cuAuthor.avatar || "#8b5cf6",
    photoUrl: _cuAuthor.photoUrl || p.authorAvatar || null,  // 📷 photo de profil (live > snapshot)
  };
  const passion = passionById(p.passion);
  const liked = postAimeParMoi(p);
  const likeClass = liked ? "liked" : "";

  const media = mediaPublicationFilHTML(p, passion);

  const commentsPreview = (p.comments || []).slice(0, 2).map(c => {
    // Le pseudo que le serveur a rendu avec le commentaire (`authorName`) prime,
    // comme dans la discussion (`_renderCommentsList`, app-04). Sans lui, un
    // auteur absent du cache local s'affichait « ? » sur la carte du fil, alors
    // que la page de la publication donnait son nom (2026-11-13).
    const cuCache = userById(c.authorId);
    const cu = (c.authorName && c.authorName !== "Profil")
      ? { avatar: (cuCache && cuCache.avatar) || "#8b5cf6", profileEmoji: (cuCache && cuCache.profileEmoji) || c.authorEmoji || "✨", name: c.authorName, photoUrl: (cuCache && cuCache.photoUrl) || null }
      : (cuCache || { name: "?", profileEmoji: "👤", avatar: "#64748b" });
    const cSrc = c.authorId === "me" ? "me" : "seed";
    // « Aimé par moi » : likeComment() enregistre le like sous MY_UID (souvent ≠
    // state.user.id, parfois vide) → comparer likedBy à TOUTES mes identités,
    // sinon le ❤️ de l'aperçu du fil repassait en 🤍 (like « qui ne marche pas »).
    const _cSelfIds = [(typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : null, state.user?.id, "me"].filter(Boolean);
    const cLiked = (c.likedBy || []).some(x => _cSelfIds.indexOf(x) > -1);
    const cLikes = c.likes || 0;
    // « ▼ N réponses » compte aussi les réactions emoji de `c.replies` : celle
    // d'un compte BLOQUÉ n'y entre pas, même règle que la pastille
    // (`_reponsesComptees`, app-04). Réponses texte et GIF inchangés.
    // Réponses dépliables sur place, façon Facebook / Instagram (2026-11-13) :
    // le lien ne renvoie plus à la discussion, il ouvre les réponses sous le
    // commentaire (`_apercuReponsesHtml`, app-04 — même rendu de ligne que la
    // discussion).
    const cRep = (typeof _apercuReponsesHtml === "function") ? _apercuReponsesHtml(p.id, c, _cSelfIds) : { lien: "", bloc: "" };

    return `<div class="comment" data-commentid="${escapeHtml(c.id)}">
      <div class="avatar sm" role="link" aria-label="Profil de ${escapeHtml(cu.name)}" style="background:${avatarBg(cu)};cursor:pointer;" onclick="event.stopPropagation();openUserProfile('${escapeJsArg(c.authorId)}','${escapeJsArg(cSrc)}')">${avatarInner(cu)}</div>
      <div class="comment-body">
        <div class="comment-author" style="cursor:pointer;" onclick="event.stopPropagation();openUserProfile('${escapeJsArg(c.authorId)}','${escapeJsArg(cSrc)}')">${escapeHtml(cu.name)}</div>
        <div class="comment-text">${_texteApercuCommentaire(c.text)}</div>
        <div class="comment-meta">${fmtTime(c.createdAt)}</div>
        <div class="comment-actions">
          <span class="comment-action ${cLiked ? "liked" : ""}" role="button" aria-label="J'aime ce commentaire${cLikes > 0 ? " — " + cLikes : ""}" data-cmtlike="${escapeHtml(c.id)}" onclick="return likeComment('${escapeJsArg(p.id)}','${escapeJsArg(c.id)}', event);">
            ${coeurCommentaire(cLiked, cLikes)}${cLikes > 0 ? " " + cLikes : ""}
          </span>${/* LOT-30 (audit UX/UI du 2026-11-10, FIL-C26) : l'aperçu est servi
            SANS interactions (`fil_compteurs`) — un commentaire aimé y lisait
            « 🤍 0 ». Zéro ne s'écrit plus : un nombre n'apparaît que s'il vient
            d'une lecture. */ ""}
          <span class="comment-action" role="button" aria-label="Répondre" onclick="return replyToComment('${escapeJsArg(p.id)}','${escapeJsArg(c.id)}','${escapeJsArg(cu.name)}', event);" title="Répondre">💬</span>
          <span class="comment-action" role="button" aria-label="Réagir" onclick="return showEmojiPickerForComment('${escapeJsArg(p.id)}','${escapeJsArg(c.id)}', event);" title="Emoji & GIF">😊</span>
          ${cRep.lien}
        </div>
        ${cRep.bloc}
      </div>
    </div>`;
  }).join("");

  // LOT-10 (audit UX/UI du 2026-11-10, PAR-C06) : un REPARTAGE montre l'originale
  // comme une carte citée (vignette, auteur, passion, extrait) qui y mène. Le
  // texte « 📤 A partagé… » que les anciens repartages portent en clair n'est pas
  // repeint : la citation le remplace.
  const _citee = carteCiteeHTML(p);
  // Tronquer le texte long avec un "Lire la suite"
  const fullText = _citee ? "" : texteActivitePartagee(p);
  // « Lire la suite » DÉPLIE le texte sur place (Benjamin, 2026-12-02 : « qu'il
  // agrandisse et prolonge simplement le texte, pas qu'il ouvre en grand »).
  // L'état déplié survit aux re-rendus du fil (`_postsDeplies`, par id).
  const _deplie = !!(window._postsDeplies && window._postsDeplies.has(p.id));
  const truncated = !_deplie && fullText.length > 220;
  // La coupe ne tombe jamais dans une mention (`coupureTextePost`) ; le « … » suit.
  const coupe = truncated ? coupureTextePost(fullText, 220) : fullText.length;
  // Le HTML historique reste littéralement identique quand le flag est OFF.
  const FEED_POST_OPEN_FN = feedIntentsEnabled() ? "openFeedPost" : "openPost";

  // ⚠️ L'en-tête de la carte NE PORTE PAS la ligne d'identité
  // (identitePassionsHTML), et c'est une décision de Benjamin du 2026-09-02,
  // sur essai réel : « sur un post dans le fil tu écris deux fois la passion
  // concernée, je veux qu'il n'y en ait qu'une, celle avec l'heure du post. »
  // Les deux lignes se suivaient — « Moto · Podcast · Tech », puis « Moto ·
  // il y a 2 h » — et sur un compte mono-passion elles répétaient littéralement
  // le même mot. Seule reste post-author-meta, qui nomme la passion DE LA
  // PUBLICATION : la bonne question sur une carte, alors que la ligne
  // d'identité répondait « quelles sont les passions du compte ? ».
  //
  // ⚠️ `post-passion-tag` n'AJOUTE PAS une seconde mention : il enrobe celle qui
  // existait déjà, pour la rendre lisible (accent + graisse) au lieu du gris
  // `--muted` à 11 px qu'elle partageait avec l'heure. Retour de testeur du
  // 2026-09-02 : « on ne voit pas assez à quelle passion appartient un post ».
  // Le `textContent` de `.post-author-meta` est INCHANGÉ à l'octet près —
  // deux suites l'assertent (`profil-entete-passions`, `refonte-multi-passion`).
  //
  // ⚠️ `passion.label` PASSE PAR `escapeHtml`, et ce n'est pas décoratif :
  // `passionById` peut rendre une entrée de `state.user.customPassions`, dont le
  // libellé est de la saisie libre (`label: name`). La portée est le compte
  // lui-même — aucun libellé d'un TIERS n'atteint cette ligne — mais la
  // convention maison ne souffre pas d'exception, et la ligne d'origine ne
  // l'échappait déjà pas. Corrigé en même temps que l'enrobage plutôt que laissé
  // pour plus tard.
  // L'identité complète reste centralisée (ADR-011 §3) : elle vit sur les DEUX
  // en-têtes de profil, où elle est cliquable, et sur les surfaces denses
  // (commentaires, listes, inbox) — aucune de celles-là n'affiche de passion à
  // côté, donc aucune n'y fait doublon. Même retrait dans openPost, qui
  // affichait exactement la même paire.
  //
  // ⚠️ LE TEXTE EST COLLÉ À SES BALISES, ET CE N'EST PAS DU STYLE (2026-11-10).
  // `.post-body` est en `white-space: pre-wrap` — les sauts de ligne de l'auteur
  // comptent — donc le retour à la ligne et l'indentation du GABARIT comptaient
  // aussi. Mesuré sur chaque carte du fil : une ligne vide au-dessus du texte,
  // la première ligne décalée de six espaces, « Lire la suite » rejeté seul à la
  // ligne, et deux lignes vides sous un texte court — trois lignes de 22 px
  // perdues par publication (7 lignes peintes pour 4 écrites). `openPost`
  // écrivait déjà le texte collé. Verrou : `controle-general-2026-11-10.spec.js` ①.
  return `<article class="post${p.sharedReelData && p.sharedReelData.kind === "event" ? " post--activite" : ""}" data-postid="${escapeHtml(p.id)}">
    <div class="post-header">
      <div class="avatar" role="button" tabindex="0" aria-label="Profil de ${escapeHtml(author.name || "Moi")}" style="background:${avatarBg(author)};cursor:pointer;" onclick="_contexteDepuisPublication('${escapeJsArg(p.id)}');openUserProfile('${escapeJsArg(p.authorId)}','${escapeJsArg(p._source)}')">${avatarInner(author)}</div>
      <div class="post-author" ${_roleAuteurPost(p.passion, passion)} tabindex="0" style="cursor:pointer;" onclick="_contexteDepuisPublication('${escapeJsArg(p.id)}');openUserProfile('${escapeJsArg(p.authorId)}','${escapeJsArg(p._source)}')">
        <div class="post-author-name">${escapeHtml(author.name || "Moi")}${_citee ? " a partagé" : ""}</div>
        <div class="post-author-meta">
          ${_citee ? "" : _passionTagPostHTML(p.passion, passion, p.authorId) + " · "}${fmtTime(p.createdAt)}${p.editedAt ? ' · <span class="post-modifie">modifié</span>' : ""}
          ${p._source === "me" && p.syncStatus ? `
            ${/* LOT-1 (CRE-C04) : 12 px et couleurs AA sur blanc (#0f5c3d 7,8:1, #7a4c05 7,3:1, #8f1d18 8,9:1) — l'ancien vert #22c55e en 10 px tombait à 2,3:1. */ ""}
            ${p.syncStatus === "syncing" ? '<span class="post-sync" style="margin-left:8px;font-size:12px;color:var(--muted);">Envoi…</span>' : ""}
            ${p.syncStatus === "synced" ? '<span class="post-sync" style="margin-left:8px;font-size:12px;font-weight:600;color:#0f5c3d;">En ligne</span>' : ""}
            ${p.syncStatus === "offline" ? '<span class="post-sync" style="margin-left:8px;font-size:12px;font-weight:600;color:#7a4c05;">En attente · renvoi auto</span>' : ""}
            ${p.syncStatus === "refusee" ? '<span class="post-sync" style="margin-left:8px;font-size:12px;font-weight:600;color:#8f1d18;">Non publiée</span>' : ""}
            ${p.syncStatus === "perdue" ? '<span class="post-sync" style="margin-left:8px;font-size:12px;font-weight:600;color:#8f1d18;">Média perdu</span>' : ""}
          ` : ""}
        </div>
      </div>
      ${_boutonOptionsPost(p)}
      ${_firstRunDemoTag(p)}
      ${_citee ? "" : _moodTagHTML(p.mood)}
    </div>

    ${_citee ? "" : `<div class="post-body" onclick="${FEED_POST_OPEN_FN}('${escapeJsArg(p.id)}')" style="cursor:pointer;">${corpsPublicationHTML(fullText, p, coupe)}${truncated ? "…" : ""}${truncated ? ` <span class="post-lire-suite" role="button" tabindex="0" onclick="return deplierTextePost(event, '${escapeJsArg(p.id)}', this);" style="color:var(--accent);font-weight:700;white-space:nowrap;cursor:pointer;">Lire la suite</span>` : ""}</div>`}
    ${_citee}
    <div class="post-media-porte" onclick="ouvrirMediaFilPleinEcran(event,'${escapeJsArg(p.id)}','${FEED_POST_OPEN_FN}')" style="cursor:pointer;">${media}</div>

    <div class="post-actions">
      <span class="post-action ${likeClass}" data-action="like"${attrsLikePost(liked, p.likes || 0)} onclick="likePost('${escapeJsArg(p.id)}', false, this)">${contenuLikePost(liked, p.likes || 0)}</span>
      <span class="post-action" data-cmtcount="${escapeHtml(p.id)}"${attrsCommentairesPost(nbCommentairesPost(p))} onclick="openComments('${escapeJsArg(p.id)}')">${contenuCommentairesPost(nbCommentairesPost(p))}</span>
      <span class="post-action" role="button" tabindex="0" onclick="return showEmojiPickerForPost('${escapeJsArg(p.id)}', event);" title="Réagir avec un emoji ou un GIF" aria-label="Réagir">${contenuReagirPost()}</span>
      <span class="post-action" onclick="event.stopPropagation();sharePost('${escapeJsArg(p.id)}')" title="Partager" aria-label="Partager">
        ${shareIconSvg(18)}
      </span>
      <span class="post-react-chip-holder" data-postchip="${escapeHtml(p.id)}" style="margin-left:auto;">${_postReactChipHtml(p.id)}</span>
    </div>
    ${ligneAimeParHTML(p, liked)}

    ${typeof feedIrlBridgeCtaHtml === "function" ? feedIrlBridgeCtaHtml(p) : ""}

    ${commentsPreview ? `<div style="margin-top:8px;" onclick="openPost('${escapeJsArg(p.id)}')" style="cursor:pointer;">${commentsPreview}</div>` : ""}
  </article>`;
}

// « Lire la suite » : prolonge le texte DANS la carte, sans ouvrir la page.
// Le toucher s'arrête ici (sinon le `.post-body` parent ouvrirait la publication).
// Toutes les copies de la carte (fil, profil visité…) se déplient ensemble.
function deplierTextePost(ev, id, el) {
  if (ev) { ev.stopPropagation(); ev.preventDefault(); }
  const p = findPostAnywhere(id);
  const corps = el && el.closest(".post-body");
  // Introuvable (tampon de rafraîchissement…) : jamais un bouton mort — on ouvre.
  if (!p || !corps) { try { openPost(id); } catch (e) {} return false; }
  (window._postsDeplies = window._postsDeplies || new Set()).add(id);
  const texte = texteActivitePartagee(p);
  // Le texte d'un autre compte passe par `corpsPublicationHTML` : tout est
  // échappé, seules ses mentions deviennent des liens (2026-12-12 ; c'était un
  // `textContent`, qui les perdait au dépliage).
  // Le prochain rendu complet relit `_postsDeplies` : il rend la même chose.
  const html = corpsPublicationHTML(texte, p);
  document.querySelectorAll('.post[data-postid="' + CSS.escape(id) + '"] .post-body').forEach(function (b) {
    if (b.querySelector(".post-lire-suite")) b.innerHTML = html;
  });
  // Le span focalisé vient de partir : le clavier garde sa place sur la carte.
  try { corps.setAttribute("tabindex", "-1"); corps.focus({ preventScroll: true }); } catch (e) {}
  // Le lot UI-3B ré-enveloppe la ligne 📍 d'un souvenir (texte repeint sur place).
  try { if (window.PassioUIV3) { PassioUIV3.decorateFeed(); PassioUIV3.decorateOpenPost(); } } catch (e) {}
  return false;
}

var _postDetailProjectionSequence=0;
async function openPost(id) {
  // La modale ouverte AU GESTE (avant tout `await`) : c'est elle, et elle seule,
  // que la page devra fermer plus bas. Une modale ouverte APRÈS le toucher
  // (commentaires enchaînés par l'appelant) n'est pas à nous.
  const _fondAuGeste = document.getElementById("modalBackdrop");
  const _contenuAuGeste = _fondAuGeste && _fondAuGeste.classList.contains("active")
    ? (document.getElementById("modalContent") || {}).firstElementChild || null : null;
  const projectionSequence=++_postDetailProjectionSequence;
  const projectionUid=typeof MY_UID==="string"?MY_UID:null;
  await passioMediaProteges.projeterHeritageCartes(allPostCopies(id));
  if(projectionSequence!==_postDetailProjectionSequence||projectionUid!==(typeof MY_UID==="string"?MY_UID:null))return;
  // Une lecture concurrente peut avoir remplacé une copie durant le RPC.
  // Fermer tout candidat resté brut avant la recherche et le rendu synchrones.
  allPostCopies(id).forEach(function(copie){if(projectionHeritageLecture().candidat(copie.image))copie.image=null;});
  const trouve = findPostAnywhere(id);
  const post = trouve && passioMediaProteges.contextualiser(trouve,{type:"posts",id:trouve.id});
  if (!post) return;
  const page = document.getElementById("postDetailPage");
  const content = document.getElementById("postDetailContent");
  if (!page || !content) return;

  // ⚡ Les commentaires Supabase ne sont PLUS chargés en bloquant ici : la page
  // détail s'affichait après ~700 ms (le temps du réseau) = grosse impression de
  // lag. On rend TOUT DE SUITE avec les commentaires locaux puis on rafraîchit en
  // arrière-plan (_loadPostDetailComments, en bas de la fonction).
  // ⚠️ MÊME PIÈGE QUE `renderPostHTML` : ces objets sont reconstruits à partir de
  // champs d'affichage. Sans `id` ni `passions`, les lecteurs qui remontent au
  // compte (`userById`, passion de repli) ne savent pas de qui ils parlent.
  const author = (post._source === "me" || (typeof MY_UID !== "undefined" && post.authorId === MY_UID))
    ? { id: (typeof MY_UID !== "undefined" && MY_UID) || "me", name: currentProfile()?.name || state.user.name, profileEmoji: currentProfile()?.emoji || "✨", avatar: currentProfile()?.color || "#8b5cf6", photoUrl: (state.user.general || {}).avatarPhoto || null }
    // ⚠️ MÊME CHAÎNE DE REPLI QUE LA CARTE DU FIL (`renderPostHTML`) : l'emoji et la
    // couleur du COMPTE quand la publication n'en porte pas. Sans elle, la page
    // montrait « ✨ » sur fond violet pour un auteur que la carte, une seconde
    // plus tôt, montrait avec son avatar (2026-11-10, mesuré sur les exemples).
    : (function(){ const cu = userById(post.authorId) || {}; return post.authorName ? { id: post.authorId, passions: cu.passions, passion: cu.passion || post.passion, name: post.authorName, profileEmoji: post.authorEmoji || cu.profileEmoji || "✨", avatar: post.authorColor || cu.avatar || "#8b5cf6", photoUrl: cu.photoUrl || post.authorAvatar || null } : cu; })();
  const passion = passionById(post.passion);
  const liked = postAimeParMoi(post);

  // Media (réutilise la logique de renderPostHTML)
  let media = "";
  if (post.type === "photo" || (post.cover && post.type !== "vlog" && post.type !== "audio")) {
    media = post.image
      ? `<div class="post-media"><img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(passioThumb(post.image, 700))}="${safeUrlAttr(passioThumb(post.image, 700))}" alt="Image de la publication" style="width:100%;border-radius:14px;"/></div>`
      : renderPostCover(post, passion);
  }
  if (post.type === "audio") {
    media = post.audio
      ? `<div class="post-audio">🎙 <audio controls ${passioMediaProteges.local(post.audio)?"data-video-public-src":"src"}="${safeUrlAttr(post.audio)}" style="flex:1;"></audio></div>`
      : `<div class="post-audio" style="padding:14px;background:var(--bg-card);border-radius:13px;border:1px solid var(--border);gap:10px;">🎙 <div style="flex:1;font-size:13px;color:var(--text-dim);">Podcast de ${escapeHtml(author.name || "un créateur")} · Mode démo</div></div>`;
  }
  if (post.type === "video" && post.video) {
    media = videoPubliqueHTML(post.video);
  }

  // Renderer UNIFIÉ (identique au fil / IRL / CDV / modale). Le bloc inline
  // dupliqué qui vivait ici divergeait du canonique : pas de pastille de
  // réactions agrégées « 😍 N », pas de menu ⋯, like non résolu sur toutes mes
  // identités (MY_UID/state.user.id/"me"). _renderCommentsList (app-04) est la
  // source unique de vérité — plus aucune divergence à maintenir en double.
  const allComments = (post.comments && post.comments.length)
    ? _renderCommentsList(post.comments, id) : "";

  const citation = post.sharedReel ? carteCiteeHTML(post) : "";
  content.innerHTML = `
    <div class="post" data-postid="${escapeHtml(id)}" style="cursor:default;">
      <div class="post-header">
        <div class="avatar" role="button" tabindex="0" aria-label="Profil de ${escapeHtml(author.name || "Utilisateur")}" style="background:${avatarBg(author)};cursor:pointer;" onclick="openUserProfile('${escapeJsArg(post.authorId)}','${escapeJsArg(post._source || "seed")}')">${avatarInner(author)}</div>
        <div class="post-author" ${_roleAuteurPost(post.passion, passion)} tabindex="0" style="cursor:pointer;" onclick="openUserProfile('${escapeJsArg(post.authorId)}','${escapeJsArg(post._source || "seed")}')">
          <div class="post-author-name">${escapeHtml(author.name || "Utilisateur")}${citation ? " a partagé" : ""}</div>
          <div class="post-author-meta">${citation ? "" : _passionTagPostHTML(post.passion, passion, post.authorId) + " · "}${fmtTime(post.createdAt)}${post.editedAt ? ' · <span class="post-modifie">modifié</span>' : ""}</div>
        </div>
        ${_boutonOptionsPost(post)}
        ${citation ? "" : _moodTagHTML(post.mood)}
      </div>
      ${citation || `<div class="post-body" style="white-space:pre-wrap;">${typeof corpsPublicationHTML === "function" ? corpsPublicationHTML(post.text || "", post) : escapeHtml(post.text || "")}</div>`}
      ${media ? `<div class="dbl-like" ondblclick="_dblLikeDetail('${escapeJsArg(id)}', event)" title="Double-clic pour aimer ❤️">${media}</div>` : ""}
      <div class="post-actions">
        <span class="post-action ${liked ? "liked" : ""}"${attrsLikePost(liked, post.likes || 0)} onclick="event.stopPropagation(); likePostDetail('${escapeJsArg(id)}', this);">
          ${contenuLikePost(liked, post.likes || 0)}
        </span>
        <span class="post-action" data-cmtcount="${escapeHtml(id)}"${attrsCommentairesPost(nbCommentairesPost(post))} onclick="openComments('${escapeJsArg(id)}')">${contenuCommentairesPost(nbCommentairesPost(post))}</span>
        <span class="post-action" role="button" tabindex="0" onclick="return showEmojiPickerForPost('${escapeJsArg(id)}', event);" title="Réagir avec un emoji ou un GIF" aria-label="Réagir">${contenuReagirPost()}</span>
        <span class="post-action" onclick="event.stopPropagation();sharePost('${escapeJsArg(id)}')" title="Partager" aria-label="Partager">
          ${shareIconSvg(18)}
        </span>
        <span class="post-react-chip-holder" data-postchip="${escapeHtml(id)}" style="margin-left:auto;">${_postReactChipHtml(id)}</span>
      </div>
      ${ligneAimeParHTML(post, liked)}
    </div>
    <div style="margin-top:8px;">
      <div class="post-page-intertitre">Discussion (${nbCommentairesPost(post)})</div>
      <div id="postDetailComments" data-thread="${escapeHtml(id)}">${allComments || '<div class="post-page-vide">Aucun commentaire — sois le premier 💬</div>'}</div>
      <button type="button" class="btn primary post-page-ecrire" onclick="openComments('${escapeJsArg(id)}')">Écrire un commentaire</button>
    </div>
    <div style="height:20px;"></div>
  `;

  // ⚠️ UNE MODALE OUVERTE PASSE DEVANT LA PAGE (2026-12-02). `#modalBackdrop`
  // est en z-index 10001, `#postDetailPage` en 200 : toucher « Lire la suite »
  // (ou le texte, ou la photo) d'une carte du PROFIL VISITÉ ouvrait la page
  // DERRIÈRE la modale — rien ne bougeait à l'écran (capture de Benjamin,
  // télémétrie : quatre `ios_tap_post_open` d'affilée sur la même publication).
  // Même schéma que `ouvrirBobineDepuisProfil` : on ferme la modale, et
  // `closePost` ramène au profil d'où l'on venait.
  // Seulement la modale du geste, et seulement si elle est toujours là.
  const _fondModale = document.getElementById("modalBackdrop");
  if (_contenuAuGeste && _fondModale && _fondModale.classList.contains("active") && _contenuAuGeste.isConnected
      && _fondModale.contains(_contenuAuGeste)) {
    const _v = window._visited;
    window._postRetourProfil = (_v && _v.authorId && _fondModale.querySelector("#visitedContent")) ? String(_v.authorId) : null;
    try { closeModal(); } catch (e) {}
  }

  // Une entrée d'historique, pour que le geste de retour ferme la page au lieu
  // de changer d'écran DERRIÈRE elle. Seulement à l'OUVERTURE : rouvrir une
  // autre publication alors que la page est déjà à l'écran ne doit pas empiler.
  if (page.style.display === "none" || !page.style.display) pushOverlayHistory("post", "#post");
  page.style.display = "flex";
  page.scrollTop = 0;
  window.PassioUIV3?.decorateOpenPost?.();
  // Le sujet privé de cette discussion (`fil:<id>`, app-08), avant la lecture.
  try { if (typeof _filsRtReconcilier === "function") _filsRtReconcilier(); } catch (e) {}

  // Rafraîchit les commentaires depuis Supabase EN ARRIÈRE-PLAN (n'ayant plus
  // bloqué l'affichage) puis patche #postDetailComments sans jank (scroll préservé,
  // no-op si inchangé). Cache 20 s partagé avec openComments → rouvrir = instantané.
  _loadPostDetailComments(id, post);
}

async function _loadPostDetailComments(id, post) {
  if (!_peutChargerDiscussion(post)) return;
  window._cmtThreadLoadedAt = window._cmtThreadLoadedAt || {};
  if ((Date.now() - (window._cmtThreadLoadedAt[id] || 0)) < 20000) return; // déjà frais
  try {
    // Première page (les plus récents) ; « précédents » charge la suite (app-04).
    const supaComments = await supaLoadComments(id);
    if (supaComments && supaComments.length > 0 && typeof _fusionnerPageCommentaires === "function") {
      _fusionnerPageCommentaires(post, supaComments);
    }
    if (typeof hydrateCommentInteractions === "function") {
      try { await hydrateCommentInteractions(post); } catch(e) {}
    }
    window._cmtThreadLoadedAt[id] = Date.now();
    const pd = document.getElementById("postDetailComments");
    if (pd && pd.getAttribute("data-thread") === id && typeof _setThreadHtml === "function") {
      _setThreadHtml(pd, post.comments.length
        ? _renderCommentsList(post.comments, id)
        : '<div class="post-page-vide">Aucun commentaire — sois le premier 💬</div>');
    }
  } catch(e) {}
}

// Like depuis la vue détail d'un post : délègue au likePost() canonique
// (cherche dans seed + userPosts + supabasePosts via findPostAnywhere, sync
// Supabase, notif auteur) puis met à jour le bouton EN PLACE — sans re-render
// global. Remplace l'ancien handler inline dupliqué qui oubliait supabasePosts
// (cf. CLAUDE.md) et désynchronisait le compteur → « double like ».
function likePostDetail(id, el) {
  likePost(id, true); // skipRender : on est en vue détail, pas dans le fil
  const liked = state.user.likedPosts.includes(id);
  const p = findPostAnywhere(id);
  const n = p ? (p.likes || 0) : 0;
  if (el) {
    peindreLikePost(el, liked, n);
  }
  peindreAimePar(id, liked, n);
}

// ═══════════════════════════════════════════════════════════════════════════
// LOT-39 (audit UX/UI du 2026-11-10, FIL-C23, MSG-C82) : PICTOGRAMMES DE FONCTION
// La charte réserve les emojis au CONTENU (passions, réactions) ; une FONCTION
// (répondre, signaler, supprimer…) se dessine au trait, en currentColor — le
// menu « + » le faisait déjà, les menus d'un commentaire, d'un message, d'une
// publication d'autrui et des réglages d'une conversation mêlaient des emojis
// dont le rendu varie d'un appareil à l'autre. Markup CONSTANT : aucune donnée
// n'y entre, `picto(nom)` se pose tel quel dans un gabarit.
var PICTO_TRACES = {
  repondre: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v4"/>',
  transferer: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0-6 6v4"/>',
  copier: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  signaler: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  supprimer: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  emoji: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01"/><path d="M15 9.5h.01"/>',
  gif: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10H8v4h2v-2"/><path d="M13 10v4"/><path d="M16 14v-4h2"/><path d="M16 12h1.5"/>',
  epingler: '<path d="M12 17v4"/><path d="M8 3h8l-1 6 3 4H6l3-4z"/>',
  modifier: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  masquer: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.6 3.2"/><path d="M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  oeil: '<path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="3"/>',
  bloquer: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  debloquer: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  cloche: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  clocheCoupee: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/><path d="M3 3l18 18"/>',
  recherche: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  trombone: '<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l7.5-7.5"/>',
  archiver: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9"/><path d="M10 13h4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.9 1.5-1.6 0-1.4-1-1.6-1-2.9 0-1 .8-1.5 1.8-1.5H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  nonLu: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  exporter: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  quitter: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/>',
};
function picto(nom) {
  var t = PICTO_TRACES[nom];
  if (!t) return "";
  return '<svg class="picto" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + t + '</svg>';
}

// ═══════════════════════════════════════════════════════════════════════════
// VRAIS NOMS — fin de l'anonymat (2026-12-16, décision de Benjamin)
// Sur PASSIO, chaque compte porte un prénom et un nom (OBLIGATOIRES).
// Le SERVEUR est l'autorité (`profiles_vrai_nom`) : il écrit lui-même
// `profiles.username` = « Prénom Nom ». Tant que le nom n'est pas déclaré, il
// affiche l'ancien nom public, à défaut celui du compte (2026-12-19, Benjamin :
// « pour l'instant on affiche tout »). NOM_EN_VERIFICATION : ancien libellé, qui
// peut rester dans la copie locale d'un appareil.
// ⚠️ PAS DE CONTRÔLE DE FORME POUR L'INSTANT (2026-12-17, Benjamin : « enlève le
// contrôle de vérification, on contrôlera plus tard ») : chiffres, symboles,
// une seule lettre — tout passe, il faut seulement un prénom ET un nom. Restent
// les seules protections techniques, appliquées EN SILENCE comme au serveur
// (migration_vrais_noms_sans_controle_2026-12-17) : caractères de contrôle et
// `" < > ` \` retirés (le nom est recopié dans du HTML), 30 caractères par
// partie, 40 au total (le nom est coupé, jamais refusé). Seul refus : un mot
// réservé (admin, support…), que la contrainte `profiles_username_forme` exige.
// ═══════════════════════════════════════════════════════════════════════════
var NOM_EN_VERIFICATION = "Membre en vérification";
function vraiNomPartie(v) {
  var s = String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f"<>`\\]/g, " ")
    .replace(/\s+/g, " ").trim().replace(/’/g, "'");
  s = s.slice(0, 30).trim();
  if (!s) return "";
  // Tout en minuscules : majuscule à chaque mot (même règle que le serveur).
  if (s === s.toLowerCase()) s = s.replace(/(^|[ '\-])(.)/g, function (m, sep, c) { return sep + c.toUpperCase(); });
  return s;
}
// { prenom, nom, complet, erreur } — `erreur` vide quand tout est bon.
// Seule exigence : un prénom ET un nom.
function vraiNomLire(prenomBrut, nomBrut) {
  var prenom = vraiNomPartie(prenomBrut), nom = vraiNomPartie(nomBrut);
  var erreur = "";
  if (!prenom || !nom) erreur = "Indique ton vrai prénom et ton vrai nom.";
  // 40 caractères au total : le nom est coupé (même règle que le serveur).
  else if ((prenom + " " + nom).length > 40) nom = nom.slice(0, 40 - prenom.length - 1).trim();
  return { prenom: prenom, nom: nom, complet: erreur ? "" : prenom + " " + nom, erreur: erreur };
}
function vraiNomDepuisChamps(idPrenom, idNom) {
  return vraiNomLire(document.getElementById(idPrenom)?.value || "", document.getElementById(idNom)?.value || "");
}

// Copie locale du nom que le SERVEUR a posé (jamais l'inverse).
function _appliquerVraiNomLocal(ligne) {
  try {
    if (!ligne || !ligne.username || typeof state === "undefined" || !state) return;
    state.user = state.user || {};
    state.user.general = state.user.general || {};
    state.user.name = ligne.username;
    state.user.general.username = ligne.username;
    state.user.general.prenom = ligne.first_name || "";
    state.user.general.nom = ligne.last_name || "";
    state.user.general.identiteStatut = ligne.identite_statut || "";
    try { saveState(); } catch (e) {}
    try { if (typeof renderMainProfile === "function") renderMainProfile(); } catch (e) {}
  } catch (e) { try { if (typeof diagLog === "function") diagLog("vrai_nom_local " + (e && e.message)); } catch (x) {} }
}

// Au démarrage d'une session : le compte a-t-il déclaré son vrai nom ?
// Avant la migration (colonnes absentes), la lecture échoue : on ne fait rien.
async function verifierVraiNomRequis() {
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal) return false;
    var u = await supa.auth.getUser();
    var user = u && u.data && u.data.user;
    if (!user || !user.id || String(user.id) !== String(MY_UID)) return false;
    var r = await supa.from("profiles").select("username,first_name,last_name,identite_statut").eq("id", MY_UID).maybeSingle();
    if (r.error || !r.data) { if (r.error && typeof diagLog === "function") diagLog("vrai_nom_lecture " + r.error.message); return false; }
    if (r.data.identite_statut === "a_completer") {
      window._vraiNomRequis = true;
      // Le nom d'attente vient du serveur : il remplace l'ancien libellé gardé par l'appareil.
      if (r.data.username && r.data.username !== NOM_EN_VERIFICATION) _appliquerVraiNomLocal(r.data);
      planifierVraiNomRequis();
      return true;
    }
    window._vraiNomRequis = false;
    _appliquerVraiNomLocal(r.data);
    return false;
  } catch (e) { try { if (typeof diagLog === "function") diagLog("vrai_nom_verif " + (e && e.message)); } catch (x) {} return false; }
}
// Même mécanique que le consentement : l'écran n'est pas prêt au retour de
// session, et la feuille RÉAPPARAÎT tant que le nom n'est pas donné. Le
// consentement aux conditions passe d'abord.
function planifierVraiNomRequis() {
  if (window._vraiNomPlanifie) return;
  window._vraiNomPlanifie = true;
  var tick = function () {
    if (!window._vraiNomRequis) { window._vraiNomPlanifie = false; return; }
    var bd = document.getElementById("modalBackdrop");
    var pret = bd && typeof openModal === "function" && document.querySelector(".app-shell") && typeof state !== "undefined" && state && state.onboarded;
    var consentement = typeof consentementRequis === "function" && consentementRequis();
    if (pret && !consentement && !bd.classList.contains("active")) ouvrirVraiNom(true);
    setTimeout(tick, 800);
  };
  setTimeout(tick, 600);
}
// `obligatoire` : compte sans vrai nom (pas de croix, la feuille revient).
// Sinon : correction depuis « Modifier le profil ».
function ouvrirVraiNom(obligatoire) {
  if (typeof openModal !== "function") return;
  var g = (typeof state !== "undefined" && state && state.user && state.user.general) || {};
  // Pré-remplissage : l'ancien nom de CET appareil, s'il a déjà la forme
  // « Prénom Nom » (beaucoup de comptes s'étaient inscrits sous leur vrai nom).
  // Rien ne part sans que la personne appuie sur « Enregistrer ».
  var pre = { prenom: g.prenom || "", nom: g.nom || "" };
  if (!pre.prenom && !pre.nom) {
    var ancien = String((state && state.user && state.user.name) || "").trim();
    var morceaux = ancien.split(/\s+/);
    if (ancien && ancien !== NOM_EN_VERIFICATION && ancien !== "Nouveau membre" && morceaux.length >= 2) {
      var essai = vraiNomLire(morceaux[0], morceaux.slice(1).join(" "));
      if (!essai.erreur) pre = { prenom: essai.prenom, nom: essai.nom };
    }
  }
  openModal(
    '<div class="modal-title">' + (obligatoire ? 'PASSIO passe aux vrais noms' : 'Mon vrai nom') + '</div>' +
    '<p style="font-size:13px;color:var(--muted);margin:8px 0 12px;line-height:1.5;">' +
      (obligatoire
        ? 'Sur PASSIO, plus de pseudo ni d’anonymat : chacun apparaît sous son vrai prénom et son vrai nom, et répond de ce qu’il écrit. Il te suffit d’indiquer ton prénom et ton nom.'
        : 'Ton nom sur PASSIO est ton vrai prénom et ton vrai nom.') +
    '</p>' +
    '<label class="field"><span>Prénom</span><input type="text" class="input" id="vraiPrenom" maxlength="30" autocomplete="given-name" style="font-size:16px;" value="' + escapeHtml(pre.prenom) + '"/></label>' +
    '<label class="field"><span>Nom</span><input type="text" class="input" id="vraiNom" maxlength="30" autocomplete="family-name" style="font-size:16px;" value="' + escapeHtml(pre.nom) + '"/></label>' +
    '<p style="font-size:11px;color:var(--muted);margin:2px 0 8px;line-height:1.4;">Ton nom pourra être confirmé plus tard par une pièce d’identité. Un faux nom peut entraîner la suspension du compte.</p>' +
    '<div id="vraiNomMsg" role="alert" style="font-size:12px;color:#ef4444;min-height:16px;margin-top:4px;"></div>' +
    '<button class="btn primary block vrai-nom-btn" onclick="enregistrerVraiNom(' + (obligatoire ? 'true' : 'false') + ')">Enregistrer mon vrai nom</button>' +
    (obligatoire ? '<button class="btn ghost block vrai-nom-btn" onclick="quitterVraiNom()">Me déconnecter</button>' : '')
  );
  if (obligatoire) { var _croix = document.querySelector("#modalContent > .modal-close"); if (_croix) _croix.remove(); }
}
async function enregistrerVraiNom(obligatoire) {
  var msg = document.getElementById("vraiNomMsg");
  var lu = vraiNomDepuisChamps("vraiPrenom", "vraiNom");
  if (lu.erreur) { if (msg) msg.textContent = lu.erreur; return false; }
  var compte = MY_UID;
  var boutons = document.querySelectorAll(".vrai-nom-btn");
  boutons.forEach(function (b) { b.disabled = true; });
  try {
    // ⚠️ ON LIT `{ error }` ET la ligne rendue : un UPDATE refusé par la RLS
    // touche 0 ligne sans lever.
    var r = await supa.from("profiles").update({ first_name: lu.prenom, last_name: lu.nom })
      .eq("id", compte).select("username,first_name,last_name,identite_statut").maybeSingle();
    if (compte !== MY_UID) return false;
    if (r.error || !r.data) {
      var m = (r.error && (r.error.message || "")) || "";
      if (msg) msg.textContent = /vrai_nom_invalide/.test(m) ? "Ce prénom ou ce nom n’est pas accepté (mot réservé : admin, support…)."
        : /vrai_nom_trop_long/.test(m) ? "Prénom et nom ensemble : 40 caractères au plus."
        : /vrai_nom_verifie_fige/.test(m) ? "Ton nom a été vérifié : il ne peut plus être changé ici."
        : "Enregistrement impossible — réessaie.";
      try { if (typeof diagLog === "function") diagLog("vrai_nom_refus " + m); } catch (e) {}
      return false;
    }
    window._vraiNomRequis = false;
    _appliquerVraiNomLocal(r.data);
    // La métadonnée voyage avec le compte (autre appareil, retour Google).
    try { await supa.auth.updateUser({ data: { first_name: r.data.first_name, last_name: r.data.last_name, name: r.data.username, display_name: r.data.username } }); } catch (e) {}
    try { closeModal(); } catch (e) {}
    toast(obligatoire ? "Merci ! Tu apparaîts désormais sous ton vrai nom." : "Nom enregistré", "success");
    return true;
  } catch (e) {
    if (msg) msg.textContent = "Enregistrement impossible — réessaie.";
    return false;
  } finally {
    boutons.forEach(function (b) { b.disabled = false; });
  }
}
async function quitterVraiNom() {
  window._vraiNomRequis = false;
  try { closeModal(); } catch (e) {}
  toast("Tu pourras donner ton vrai nom à ta prochaine connexion.");
  try { if (typeof doLogout === "function") await doLogout("signin"); } catch (e) {}
}
