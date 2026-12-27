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
//   • échange — un coup de pouce borné à la première réponse et aux sorties compatibles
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

  // Favoriser le premier échange sans donner de prime au volume de réponses.
  // Le montant maximal reste sous l'ancien plafond de 0,36. Aucune source
  // ni aucun droit d'accès supplémentaire, jamais de demande de localisation.
  var vraie = p._source !== "seed" && !_estMonPost(p);
  var premiereReponse = vraie && ageHours < 48 && !nbCommentairesPost(p) ? 0.18 * recency : 0;
  var rencontre = 0;
  var ev = vraie && _idSortieDuPost(p) && _sortieDuPost(p);
  if (ev && ev.date > nowBucket * 300000 && !_eventIsCancelled(ev)) {
    var choixHoraire = irlTimeFilter || irlDateFilters.size;
    var proche = _eventDistanceKm(ev);
    if ((choixHoraire || (proche != null && (irlDistanceFilter || proche <= 25))) && _filterIrlEvents([ev]).length) {
      rencontre = 0.16;
    }
  }

  // ── « JE VIENS DE PUBLIER » : GARANTIE DE VISIBILITÉ, BORNÉE ───────────────
  // La publication de son auteur reste visible dès l'envoi, même sur un fil chargé.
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

  return recency + affinity * 0.35 + premiereReponse + rencontre + mienneEtFraiche + suivieEtFraiche;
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
// Le fil affiche les publications réelles par groupes de six heures du plus
// récent au plus ancien. Dans chaque groupe, le classement favorise les
// échanges. Les exemples suivent, dans l’ordre chronologique.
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
    + accrocheHTML(texte) + (lireAccroche(texte).reste ? '<div class="post-body">' + corpsPublicationHTML(lireAccroche(texte).reste, original || { _source: p._source }) + '</div>' : "") + media + '</div>';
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
  // Classer uniquement entre publications réelles d'âge voisin. Les plus
  // anciennes gardent leur place et les exemples restent toujours à la fin.
  // L'ancre de chaque groupe est sa carte la plus récente, pas l'heure locale.
  if (reels.length < 2) return reels.concat(exemples);
  const ordonnes = [];
  for (let debut = 0; debut < reels.length;) {
    const limite = Number(reels[debut].createdAt) - 6 * 3600000;
    let fin = debut + 1;
    while (fin < reels.length && reels[fin].createdAt > limite) fin++;
    const groupe = reels.slice(debut, fin);
    ordonnes.push(...(groupe.length > 1 ? rankFeedPosts(groupe) : groupe));
    debut = fin;
  }
  return ordonnes.concat(exemples);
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
//
// GESTES DU FIL LIÉS EN JS (action 09 de l'audit de sécurité) : le séparateur,
// le repli d'exploration et la bulle d'aide ne portent plus d'`onclick`. Le
// bouton porte `data-fil-geste`, simple CLÉ d'une liste FERMÉE — jamais évaluée.
// Une clé inconnue ne fait rien. L'écouteur est UNE fonction nommée :
// `addEventListener` ne la pose pas deux fois sur le même bouton.
var _GESTES_FIL = {
  studio: function () { goTo("studio"); },
  explore: function () { goTo("explore"); },
  passions: function () { ouvrirGestionPassions(); },
  reessayer: function (btn) { reessayerFilCommunaute(btn); },
  inviter: function () { inviterDesAmis("fil"); },
  compris: function () { fermerHint(true); }
};

function _clicGesteFil() {
  var cle = this.getAttribute("data-fil-geste");
  if (!Object.prototype.hasOwnProperty.call(_GESTES_FIL, cle)) return;
  _GESTES_FIL[cle](this);
}

function _lierGestesFil(racine) {
  if (!racine) return;
  var btns = racine.querySelectorAll("button[data-fil-geste]");
  for (var i = 0; i < btns.length; i++) btns[i].addEventListener("click", _clicGesteFil);
}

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
      ? '<button type="button" class="btn small primary feed-exemples-sep-cta" data-fil-geste="studio">Publier la première</button>'
      : "")
    + (genre === "panne"
      ? '<button type="button" class="btn small primary feed-exemples-sep-cta" data-fil-geste="reessayer">Réessayer</button>'
      : "")
    + (invite
      ? '<button type="button" class="btn small ghost feed-exemples-sep-invite" data-fil-geste="inviter">Inviter quelqu\'un</button>'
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
  _lierGestesFil(sep);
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
  // Le réel d’abord, avec le même classement que dans le fil.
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
    +   '<button class="btn ghost" data-fil-geste="passions" style="flex:1 1 auto;">Ajouter une passion</button>'
    +   '<button class="btn ghost" data-fil-geste="explore" style="flex:1 1 auto;">Découvrir des personnes</button>'
    +   '<button class="btn primary" data-fil-geste="studio" style="flex:1 1 100%;">Publier le premier contenu</button>'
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
  _lierGestesFil(list.querySelector(".feed-repli-actions"));
  _lierCartesFil(list);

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
      + '<button type="button" class="passio-hint-ok" data-fil-geste="compris">Compris</button>';
    _lierGestesFil(bulle);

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
  // Un changement de photo ne touche pas forcément les compteurs. Ne pas
  // recopier les données d'une photo locale en base64 dans la signature.
  const image = typeof p.image === "string" && !p.image.startsWith("data:") ? p.image : "";
  return p.id + ":" + nbCommentairesPost(p)
       + ":" + JSON.stringify([p.type, p.cover, image])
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
  _lierCartesFil(card);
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
  _lierCartesFil(list);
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
  // Publier hors de son profil (2026-12-27) : cette passion n'a pas de bulle à
  // cocher, donc l'auteur ne verrait pas ce qu'il vient d'envoyer. Même borne
  // que la garantie « je viens de publier » ; ensuite, la publication vit sur
  // le profil et chez ceux qui ont la passion.
  const miennesFil = passionsPossedeesIds();
  combinedPosts = combinedPosts.concat(allPosts.filter(p => p.passion && miennesFil.indexOf(p.passion) < 0
    && Date.now() - (Number(p.createdAt) || 0) < FEED_MA_PUBLI_HEURES * 3600000 && _estMonPost(p)));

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

  const moreBtnHtml = `<div style="text-align:center;padding:14px 0 24px;"><button class="btn ghost" id="feedLoadMoreBtn">Afficher la suite</button></div>`;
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
      _lierSuiteFil(list);
      return;
    }
    // Une page de réseau vide APRÈS les filtres n'est pas une fin de liste.
    // Laisser la porte vers les pages suivantes, sans élargir les passions.
    list.innerHTML = window._feedServerMayHaveMore && !nothingSelected ? moreBtnHtml : "";
    _lierSuiteFil(list);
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

  // Les envies filtrent les cartes en amont. À âge voisin, le fil privilégie
  // les premières réponses et les affinités. Les exemples restent à la fin.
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
  _lierCartesFil(list);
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
      _lierCartesFil(list);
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
    // Une réouverture peut garder exactement le même DOM après validation
    // serveur. Ne pas animer ces cartes derrière le logo opaque, ce qui
    // empêcherait de constater que la première photo est prête.
    if (!document.querySelector("html:not(.passio-locked) #ecranLancement:not(.el-fin)")) {
      list.classList.add("feed-intro");
      setTimeout(function(){ list.classList.remove("feed-intro"); }, 700);
    }
  } else {
    list.classList.remove("feed-intro");
  }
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

function renderPostCover(p, passion, fil) {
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
    const chargement = fil ? 'data-carte-media="couverture"'
      : `onload="var p=this.parentNode;if(p)p.classList.add('cover-ok');" onerror="this.style.display='none'"`;
    return `<div class="post-media post-cover-photo" style="
      background:
        radial-gradient(circle at 30% 30%, ${pc}55, transparent 55%),
        linear-gradient(135deg, ${pc}33 0%, #2a2450 60%, #1c1938 100%);
    ">
      <img class="post-cover-img" ${passioMediaProteges.attributImage(primary)}="${safeUrlAttr(primary)}" alt="${escapeHtml(passionLabel)}" loading="lazy" ${chargement} />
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

// L'ordre de lecture ne dépend plus des réactions des anciens clients.
function sortComments(list) {
  return (list || []).slice().sort(function(a, b) {
    return (b.at || b.createdAt || 0) - (a.at || a.createdAt || 0);
  });
}

// Rend UNE carte de post sans jamais faire echouer tout le fil : un post
// malforme (tableau attendu = undefined, .map/.includes sur du vide) est saute
// au lieu de vider #feedList entier (TypeError qui remontait jusqu'a renderFeed).
function _renderPostHTMLSafe(p) {
  try { return renderPostHTML(p, true); }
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
    if (nbC === nbCp && vrai.commentsTotal === p.commentsTotal) return p;
    var copie = Object.assign({}, p);
    if (vrai.comments) copie.comments = vrai.comments;
    // Le total exact vit sur la copie `supabasePosts` ; `findPostAnywhere`
    // préfère `userPosts` (mes publications), qui ne l'a pas toujours : on
    // garde le plus grand connu, jamais on ne le jette.
    var totalMax = [vrai.commentsTotal, p.commentsTotal].filter(Number.isSafeInteger);
    if (totalMax.length) copie.commentsTotal = Math.max.apply(null, totalMax);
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

// ═══════════════════════════════════════════════════════════════════════════
// ACCROCHE D'UNE PUBLICATION (2026-12-27) — une phrase en gras AU-DESSUS du média.
// Elle vit dans `content` : première ligne, précédée d'un caractère INVISIBLE
// (U+2063). Ni colonne ni migration, elle se corrige par la seule colonne que
// l'auteur peut modifier, et un client ancien la lit comme une ligne ordinaire.
// ⚠️ `lireAccroche` est la SEULE lecture, `composerAccroche` la SEULE écriture.
// ═══════════════════════════════════════════════════════════════════════════
const ACCROCHE_MARQUE = "\u2063";
const ACCROCHE_MAX = 80;
function lireAccroche(texte) {
  const t = String(texte == null ? "" : texte);
  if (t.charAt(0) !== ACCROCHE_MARQUE) return { accroche: "", reste: t };
  const fin = t.indexOf("\n");
  const accroche = (fin < 0 ? t : t.slice(0, fin)).slice(1).trim();
  // Une ligne trop longue n'est pas une accroche (contenu forgé) : texte ordinaire.
  if (!accroche || accroche.length > ACCROCHE_MAX) return { accroche: "", reste: t.slice(1) };
  return { accroche: accroche, reste: fin < 0 ? "" : t.slice(fin + 1).replace(/^\n+/, "") };
}
function composerAccroche(accroche, texte) {
  const a = String(accroche == null ? "" : accroche).split(ACCROCHE_MARQUE).join("").replace(/\s+/g, " ").trim().slice(0, ACCROCHE_MAX).trim();
  const t = String(texte == null ? "" : texte).split(ACCROCHE_MARQUE).join("").trim();
  return a ? ACCROCHE_MARQUE + a + (t ? "\n" + t : "") : t;
}
function accrocheHTML(texte, attributs) {
  const a = lireAccroche(texte).accroche;
  return a ? '<div class="post-accroche"' + (attributs ? " " + attributs : "") + '>' + escapeHtml(masquerInterdits(a)) + '</div>' : "";
}
// Aperçu du texte d'une carte : court sous un média (2 ou 3 lignes), inchangé sans.
function limiteApercuTexte(p, texte) {
  if (!(p && (p.image || p.photo || p.video || p.poster))) return 220;
  const max = 110;
  if (texte.length <= max + 30 && texte.split("\n").length <= 3) return texte.length;
  const lignes = texte.split("\n");
  const borne = Math.min(max, lignes.length > 3 ? lignes.slice(0, 3).join("\n").length : max);
  // Jamais au milieu d'un mot, sauf mot démesuré.
  const mot = texte.slice(0, borne + 1).search(/\s+\S*$/);
  return mot > borne / 2 ? mot : borne;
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
function _passionTagPostHTML(pid, passion, authorId, fil) {
  const txt = escapeHtml(passion.emoji) + " " + escapeHtml(passion.label);
  if (!_lienPassionPost(pid, passion)) return '<span class="post-passion-tag">' + txt + '</span>';
  return '<span class="post-passion-tag" role="button" tabindex="0" data-passion-id="' + escapeHtml(pid) + '"'
    + ' aria-label="Voir la passion ' + escapeHtml(passion.label) + '"'
    + (fil ? ` data-carte-clic="passion" data-libelle="${escapeHtml(passion.label)}" data-auteur="${escapeHtml(authorId || "")}"`
      : ' onclick="_ouvrirPassionDepuisPost(event,\'' + escapeJsArg(pid) + '\',\'' + escapeJsArg(passion.label) + '\',\'' + escapeJsArg(authorId || "") + '\')"')
    + '>' + txt + '</span>';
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

function mediaPublicationFilHTML(p, passion, fil) {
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
          ${fil ? 'data-carte-media="photo"' : 'onerror="imageFilIndisponible(this)"'}
          style="width:100%;display:block;background:var(--accent-tile, #f5f3ff);"
        />
      </div>`;
    } else {
      media = renderPostCover(p, passion, fil);
    }
  }
  if (p.type === "audio") {
    // ✅ VALIDATION AUDIO - Vérifier que l'URL est valide
    if (p.audio && p.audio.trim()) {
      media = `<div class="post-audio">
        🎙 <audio
          controls
          ${passioMediaProteges.local(p.audio)?"data-video-public-src":"src"}="${safeUrlAttr(p.audio)}"
          ${fil ? 'data-carte-media="audio"' : `onerror="this.setAttribute('aria-label','Audio indisponible')"`}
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

// Les cartes de profil et de page sont montées ailleurs. Seul le fil appelle
// _lierCartesFil après chaque insertion, y compris au retour d'une carte fenêtrée.
// Les écouteurs sont posés sur la commande elle-même pour garder currentTarget,
// le geste des enfants et stopPropagation. Aucun nom de fonction ne vient du DOM.
function _clicCarteFil(ev) {
  const carte = this.closest("article.post[data-postid]");
  if (!carte) return;
  const id = carte.getAttribute("data-postid");
  const action = this.getAttribute("data-carte-clic");
  switch (action) {
    case "auteur":
      // pages-pro.js peut confier le profil à une page après la peinture.
      if (this.onclick) return;
      _contexteDepuisPublication(id);
      openUserProfile(this.getAttribute("data-auteur"), this.getAttribute("data-source"));
      break;
    case "passion":
      _ouvrirPassionDepuisPost(ev, this.getAttribute("data-passion-id"), this.getAttribute("data-libelle"), this.getAttribute("data-auteur"));
      break;
    case "publication": openPost(id); break;
    case "intention": openFeedPost(id); break;
    case "suite":
      if (deplierTextePost(ev, id, this) === false) ev.preventDefault();
      break;
    case "media": case "media-intention":
      ouvrirMediaFilPleinEcran(ev, id, action === "media-intention" ? "openFeedPost" : "openPost");
      break;
    case "commentaires": openComments(id); break;
    case "partager": ev.stopPropagation(); sharePost(id); break;
    case "profil-commentaire":
      ev.stopPropagation();
      openUserProfile(this.getAttribute("data-auteur"), this.getAttribute("data-source"));
      break;
    case "repondre":
      if (replyToComment(id, this.closest(".comment").getAttribute("data-commentid"), this.getAttribute("data-nom"), ev) === false) ev.preventDefault();
      break;
  }
}
function _chargementCarteFil(ev) {
  if (ev.type === "load") {
    if (this.parentElement) this.parentElement.classList.add("cover-ok");
  } else if (this.getAttribute("data-carte-media") === "couverture") this.style.display = "none";
  else if (this.getAttribute("data-carte-media") === "photo") imageFilIndisponible(this);
  else this.setAttribute("aria-label", "Audio indisponible");
}
function _chargerSuiteFil() { loadMoreFeedPosts(); }
function _lierSuiteFil(racine) {
  const suite = racine.querySelector("#feedLoadMoreBtn");
  if (suite) suite.addEventListener("click", _chargerSuiteFil);
}
function _lierCartesFil(racine) {
  _lierSuiteFil(racine);
  // Aperçus des commentaires : réponses dépliables et profils (app-04).
  if (typeof _lierGestesCommentaires === "function") _lierGestesCommentaires(racine);
  // Réutiliser la même fonction évite de doubler un clic quand la liste s'allonge.
  racine.querySelectorAll("[data-carte-clic]").forEach(function (el) {
    // Même règle que le délégué clavier de app-08e. Un groupe qui contient déjà
    // un bouton ou un lien garde Entrée/Espace sans masquer ce contrôle en ARIA.
    if (el.hasAttribute("data-tabulable") && !el.querySelector('button,a[href],input,select,textarea,audio[controls],video[controls],[onclick],[role="button"]')) {
      el.removeAttribute("data-clavier");
      el.setAttribute("role", "button");
    }
    el.addEventListener("click", _clicCarteFil);
  });
  racine.querySelectorAll("[data-carte-media]").forEach(function (el) {
    el.addEventListener("error", _chargementCarteFil);
    if (el.getAttribute("data-carte-media") === "couverture") el.addEventListener("load", _chargementCarteFil);
  });
}

function renderPostHTML(p, fil = false) {
  // La recherche et les pages passent directement cette fonction à Array.map.
  // Son deuxième argument est alors un index, jamais une demande de rendu du fil.
  fil = fil === true;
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

  const media = mediaPublicationFilHTML(p, passion, fil);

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
    // « ▼ N réponses » compte aussi les réactions emoji de `c.replies` : celle
    // d'un compte BLOQUÉ n'y entre pas, même règle que la pastille
    // (`_reponsesComptees`, app-04). Réponses texte et GIF inchangés.
    // Réponses dépliables sur place, façon Facebook / Instagram (2026-11-13) :
    // le lien ne renvoie plus à la discussion, il ouvre les réponses sous le
    // commentaire (`_apercuReponsesHtml`, app-04 — même rendu de ligne que la
    // discussion).
    const cRep = (typeof _apercuReponsesHtml === "function") ? _apercuReponsesHtml(p.id, c, _cSelfIds) : { lien: "", bloc: "" };
    const profil = fil
      ? `data-carte-clic="profil-commentaire" data-auteur="${escapeHtml(c.authorId ?? "")}" data-source="${cSrc}" tabindex="0"`
      : `onclick="event.stopPropagation();openUserProfile('${escapeJsArg(c.authorId)}','${escapeJsArg(cSrc)}')"`;
    const repondre = fil
      ? `data-carte-clic="repondre" data-nom="${escapeHtml(cu.name ?? "")}"`
      : `onclick="return replyToComment('${escapeJsArg(p.id)}','${escapeJsArg(c.id)}','${escapeJsArg(cu.name)}', event);"`;

    return `<div class="comment" data-commentid="${escapeHtml(c.id)}">
      <div class="avatar sm" role="link" aria-label="Profil de ${escapeHtml(cu.name)}" style="background:${avatarBg(cu)};cursor:pointer;" ${fil ? 'data-clavier="1" ' : ""}${profil}>${avatarInner(cu)}</div>
      <div class="comment-body">
        <div class="comment-author" style="cursor:pointer;" ${fil ? 'role="button" ' : ""}${profil}>${escapeHtml(cu.name)}</div>
        <div class="comment-text">${_texteApercuCommentaire(c.text)}</div>
        <div class="comment-meta">${fmtTime(c.createdAt)}</div>
        <div class="comment-actions">
          <button type="button" class="comment-action" aria-label="Répondre" title="Répondre" ${repondre}>Répondre</button>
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
  const _texteComplet = _citee ? "" : texteActivitePartagee(p);
  const fullText = lireAccroche(_texteComplet).reste;
  // « Lire la suite » DÉPLIE le texte sur place (Benjamin, 2026-12-02 : « qu'il
  // agrandisse et prolonge simplement le texte, pas qu'il ouvre en grand »).
  // L'état déplié survit aux re-rendus du fil (`_postsDeplies`, par id).
  const _deplie = !!(window._postsDeplies && window._postsDeplies.has(p.id));
  const _limite = limiteApercuTexte(p, fullText);
  const truncated = !_deplie && fullText.length > _limite;
  // La coupe ne tombe jamais dans une mention (`coupureTextePost`) ; le « … » suit.
  const coupe = truncated ? coupureTextePost(fullText, _limite) : fullText.length;
  const FEED_POST_OPEN_FN = feedIntentsEnabled() ? "openFeedPost" : "openPost";
  const auteur = fil
    ? `data-carte-clic="auteur" data-auteur="${escapeHtml(p.authorId ?? "")}" data-source="${escapeHtml(p._source ?? "")}"`
    : `onclick="_contexteDepuisPublication('${escapeJsArg(p.id)}');openUserProfile('${escapeJsArg(p.authorId)}','${escapeJsArg(p._source)}')"`;
  const corps = fil
    ? `data-carte-clic="${FEED_POST_OPEN_FN === "openFeedPost" ? "intention" : "publication"}" tabindex="0" data-tabulable="1" data-clavier="1"`
    : `onclick="${FEED_POST_OPEN_FN}('${escapeJsArg(p.id)}')"`;
  const suite = fil ? 'data-carte-clic="suite"' : `onclick="return deplierTextePost(event, '${escapeJsArg(p.id)}', this);"`;
  const porte = fil
    ? `data-carte-clic="${FEED_POST_OPEN_FN === "openFeedPost" ? "media-intention" : "media"}" tabindex="0" data-tabulable="1" data-clavier="1"`
    : `onclick="ouvrirMediaFilPleinEcran(event,'${escapeJsArg(p.id)}','${FEED_POST_OPEN_FN}')"`;
  const commentaires = fil ? 'data-carte-clic="commentaires"' : `onclick="openComments('${escapeJsArg(p.id)}')"`;
  const partager = fil ? 'data-carte-clic="partager"' : `onclick="event.stopPropagation();sharePost('${escapeJsArg(p.id)}')"`;
  const apercu = fil ? 'data-carte-clic="publication" tabindex="0" data-clavier="1"' : `onclick="openPost('${escapeJsArg(p.id)}')"`;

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
      <div class="avatar" role="button" tabindex="0" aria-label="Profil de ${escapeHtml(author.name || "Moi")}" style="background:${avatarBg(author)};cursor:pointer;" ${auteur}>${avatarInner(author)}</div>
      <div class="post-author" ${_roleAuteurPost(p.passion, passion)} tabindex="0" style="cursor:pointer;" ${auteur}>
        <div class="post-author-name">${escapeHtml(author.name || "Moi")}${_citee ? " a partagé" : ""}</div>
        <div class="post-author-meta">
          ${_citee ? "" : _passionTagPostHTML(p.passion, passion, p.authorId, fil) + " · "}${fmtTime(p.createdAt)}${p.editedAt ? ' · <span class="post-modifie">modifié</span>' : ""}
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

    ${accrocheHTML(_texteComplet, (fullText ? corps.replace(/ tabindex="0" data-tabulable="1" data-clavier="1"/, "") : corps) + ' style="cursor:pointer;"')}
    ${_citee || (!fullText && _texteComplet) ? "" : `<div class="post-body" ${corps} style="cursor:pointer;">${corpsPublicationHTML(fullText, p, coupe)}${truncated ? "…" : ""}${truncated ? ` <span class="post-lire-suite" role="button" tabindex="0" ${suite} style="color:var(--accent);font-weight:700;white-space:nowrap;cursor:pointer;">Lire la suite</span>` : ""}</div>`}
    ${_citee}
    <div class="post-media-porte" ${porte} style="cursor:pointer;">${media}</div>

    <div class="post-actions post-echange">
      <button type="button" class="post-action" data-cmtcount="${escapeHtml(p.id)}"${attrsCommentairesPost()} ${commentaires}>${contenuCommentairesPost()}</button>
      <button type="button" class="post-action" ${partager} aria-label="Partager">${shareIconSvg(18)} Partager</button>
    </div>

    ${typeof feedIrlBridgeCtaHtml === "function" ? feedIrlBridgeCtaHtml(p) : ""}

    ${commentsPreview ? `<div style="margin-top:8px;" ${apercu} style="cursor:pointer;">${commentsPreview}</div>` : ""}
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
  const texte = lireAccroche(texteActivitePartagee(p)).reste;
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
      ${!citation && typeof accrocheHTML === "function" ? accrocheHTML(post.text || "") : ""}
      ${citation || `<div class="post-body" style="white-space:pre-wrap;">${typeof corpsPublicationHTML === "function" ? corpsPublicationHTML(typeof lireAccroche === "function" ? lireAccroche(post.text || "").reste : (post.text || ""), post) : escapeHtml(post.text || "")}</div>`}
      ${media ? `<div class="post-detail-media">${media}</div>` : ""}
      <div class="post-actions post-echange">
        <button type="button" class="post-action" data-cmtcount="${escapeHtml(id)}"${attrsCommentairesPost()} onclick="openComments('${escapeJsArg(id)}')">${contenuCommentairesPost()}</button>
        <button type="button" class="post-action" onclick="event.stopPropagation();sharePost('${escapeJsArg(id)}')" aria-label="Partager">${shareIconSvg(18)} Partager</button>
      </div>
    </div>
    <div style="margin-top:8px;">
      <div class="post-page-intertitre">Discussion</div>
      <div id="postDetailComments" data-thread="${escapeHtml(id)}">${allComments || '<div class="post-page-vide">Aucun commentaire — sois le premier 💬</div>'}</div>
      <button type="button" class="btn primary post-page-ecrire" onclick="openComments('${escapeJsArg(id)}')">Écrire un commentaire</button>
    </div>
    <div style="height:20px;"></div>
  `;
  if (typeof _lierGestesCommentaires === "function") _lierGestesCommentaires(document.getElementById("postDetailComments"));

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
