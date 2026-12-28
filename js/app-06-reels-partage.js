// ══════════════════════════════════════════════════════════════════════════
// LIEN PARTAGÉ D'UNE BOBINE — #reel=<id>
//
// ⚠️ Ces liens EXISTAIENT depuis toujours : openReelShareModal les fabrique et
// les envoie sur WhatsApp, Telegram, X, Facebook, e-mail, SMS et presse-papier.
// Mais AUCUN code ne les lisait au démarrage — ouvrir un lien de bobine partagée
// retombait bêtement sur le fil. La boucle de partage, c'est-à-dire le seul
// chemin d'entrée d'une personne qui ne connaît pas encore PASSIO, était rompue
// en silence. Même défaut et même correctif que #cdv-live-<id> (app-03) et
// #irl-event-<id> (app-07), corrigés eux le 2026-07-21.
//
// Cinq règles que ce routage tient, et qui expliquent sa forme :
//   ① il n'ouvre JAMAIS une autre bobine que celle demandée. openReels() montre
//      la première de la liste quand l'id est absent — pire qu'une erreur : un
//      lien qui ment sans le dire. D'où la vérification d'APPARTENANCE à
//      buildReels(id) AVANT toute ouverture. ⚠️ Tester isReel + média ne suffit
//      pas : buildReels écarte aussi les comptes BLOQUÉS, et une bobine d'un
//      compte bloqué passait donc la garde puis ouvrait le viewer sur autrui ;
//   ② il attend que l'application soit vraiment prête. `state` vaut **null**
//      (pas undefined) jusqu'à `state = loadState()` dans boot(), qui part
//      APRÈS `await ensureSupabase()` — un aller-retour CDN. Sonder trop tôt
//      levait un TypeError dans findPostAnywhere ; comme l'appel vient d'un
//      setTimeout, l'exception n'était rattrapée par personne et TUAIT la
//      chaîne de reprise, en silence (piège déjà payé sur ui-v4b-fiche.js le
//      2026-08-28). Le corps entier est donc sous try, et une exception
//      REPLANIFIE au lieu de conclure ;
//   ③ il n'ouvre rien par-dessus le gate, la landing ou l'onboarding : le
//      viewer est en z-index 9999, il recouvrirait l'inscription de la personne
//      même qui vient d'ouvrir le lien. Ces attentes ne consomment pas d'essai ;
//   ④ il ne nettoie le hash que sur le chemin de SUCCÈS. Le nettoyer sur échec
//      rendait le lien irrécupérable — même un rechargement ne pouvait plus rien
//      retenter (le précédent _openIrlEventFromHash ne le nettoie jamais) ;
//   ⑤ il mémorise l'id au premier passage : pendant l'attente, une ouverture
//      normale des Bobines empile « #reels » et le lien aurait été perdu sans
//      un mot.
//
// ⚠️ Télémétrie : le marqueur ci-dessous n'est PAS corrélé au `?plk=` du lien.
// telemetry.js consomme et RETIRE ce paramètre au chargement de la page, bien
// avant que le bloc app n'existe (en prod il n'est même pas téléchargé). Son
// propre événement `link_open` prouve l'ouverture du lien ; celui-ci prouve
// l'affichage effectif de la bobine. Les apparier demanderait une API publique
// de telemetry.js qui n'existe pas encore.
var _reelLinkId = "";         // id capturé au premier passage
var _reelLinkEssais = 0;      // tentatives « le contenu n'est pas encore là »
var _reelLinkAttentes = 0;    // tentatives « l'application n'est pas prête »
var _reelLinkTimer = null;

function _reelLinkReplanifier(delai) {
  if (_reelLinkTimer) return;
  _reelLinkTimer = setTimeout(function () {
    _reelLinkTimer = null;
    _openReelDeepLink();
  }, delai || 700);
}

// Retire le #reel=<id> sans toucher à la query (?plk=… sert au suivi du lien,
// et telemetry.js l'a déjà lu et retiré au chargement).
function _reelLinkNettoyerHash() {
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
}

// L'application peut-elle répondre, et l'écran est-il libre ?
function _reelLinkAppPrete() {
  if (document.documentElement.classList.contains("passio-locked")) return false;
  // ⚠️ `state` est déclaré `let state = null` : `typeof state === "undefined"`
  // seul ne protège de rien, c'est l'accès à `.seed` qui lève.
  if (typeof state === "undefined" || !state || !state.seed) return false;
  if (typeof findPostAnywhere !== "function" || typeof openReelById !== "function") return false;
  if (typeof buildReels !== "function") return false;
  var l = document.getElementById("landing");
  if (l && l.classList.contains("active")) return false;
  var o = document.getElementById("onboarding");
  if (o && o.classList.contains("active")) return false;
  return true;
}

function _openReelDeepLink() {
  var m = /^#reel=(.+)$/.exec(location.hash || "");
  if (m) {
    var lu = m[1];
    try { lu = decodeURIComponent(lu); } catch (e) {}
    _reelLinkId = lu;
  }
  var id = _reelLinkId;
  if (!id) return false;

  try {
    // Gate, landing, onboarding, application pas encore chargée : on attend,
    // sans consommer d'essai de contenu. Bornée — aucun minuteur ne doit
    // tourner seul indéfiniment (600 × 700 ms ≈ 7 min, le temps d'une
    // inscription), et le hash reste en place, donc un rechargement retente.
    if (!_reelLinkAppPrete()) {
      if (++_reelLinkAttentes <= 600) _reelLinkReplanifier();
      return false;
    }

    var post = findPostAnywhere(id);
    var jouable = !!post && !!post.isReel
      && !!(post.video || post.image || post.photo || post.coverPhotoUrl || post.cover);
    // Seule garde qui compte : la bobine est-elle DANS la liste que le viewer
    // va afficher ? buildReels(id) épingle la cible même hors des 30 plus
    // récentes, et écarte les comptes bloqués — d'où cette vérification plutôt
    // qu'une copie de ses conditions, qui divergerait tôt ou tard.
    var dansLaListe = jouable && buildReels(id).some(function (p) { return p.id === id; });

    if (!dansLaListe) {
      // Une bobine RÉELLE n'arrive qu'avec supaLoadPosts : on retente avant de
      // conclure. Le hash n'est PAS nettoyé ici — le lien doit rester rejouable
      // par un simple rechargement si le réseau a été plus lent que le budget.
      if (++_reelLinkEssais <= 12) { _reelLinkReplanifier(); return false; }
      _reelLinkId = "";
      if (typeof toast === "function") toast("Bobine introuvable ou supprimée");
      return false;
    }

    // Le hash part AVANT l'ouverture : openReels() empile son propre « #reels »,
    // et le retour arrière doit fermer le viewer, pas rejouer le lien en boucle.
    _reelLinkNettoyerHash();
    _reelLinkId = "";
    _reelLinkEssais = 0;
    _reelLinkAttentes = 0;

    if (openReelById(id) === false) {
      if (typeof toast === "function") toast("Bobine introuvable ou supprimée");
      return false;
    }
    try { if (window.tel && tel.action) tel.action("reel_link_open", { source: "deeplink" }); } catch (e) {}
    return true;
  } catch (e) {
    // Une exception ne doit PAS tuer la chaîne : on la journalise (un catch muet
    // ici rendrait un lien mort indiscernable d'un lien absent) et on retente.
    try { console.warn("[reel] lien partagé :", e); } catch (e2) {}
    if (++_reelLinkEssais <= 12) _reelLinkReplanifier();
    return false;
  }
}

// Un lien collé pendant que l'app tourne : budget neuf seulement si la CIBLE
// change (sinon une page qui réécrit son hash ré-armerait le compteur sans fin).
window.addEventListener("hashchange", function () {
  var m = /^#reel=(.+)$/.exec(location.hash || "");
  if (!m) return;
  var id = m[1];
  try { id = decodeURIComponent(id); } catch (e) {}
  if (id && id !== _reelLinkId) {
    _reelLinkId = id;
    _reelLinkEssais = 0;
    _reelLinkAttentes = 0;
  }
  _openReelDeepLink();
});

(function _reelDeepLinkBoot() {
  if (!/^#reel=/.test(location.hash || "")) return;
  // On attend le déverrouillage plutôt que de sonder : `__gateReady` est la
  // promesse que boot() attend déjà (js/access-gate.js). Elle ne dit PAS que
  // l'application est prête (cf. règle ②) — c'est _reelLinkAppPrete qui le dit.
  // Repli immédiat si le gate est absent (page de test, build sans gate).
  var demarrer = function () { _reelLinkReplanifier(400); };
  var g = window.__gateReady;
  if (g && typeof g.then === "function") g.then(demarrer); else demarrer();
})();

// ══════════════════════════════════════════════════════════════════════════
// LIENS PARTAGÉS D'UNE PUBLICATION ET D'UN PROFIL — #post-<id>, #user-<id>
// (2026-10-03)
//
// ⚠️ DEUX BOUCLES DE PARTAGE SUR QUATRE ÉTAIENT ROMPUES, EN SILENCE.
//   · « Partager en dehors » une PUBLICATION envoyait l'URL de l'accueil
//     (`https://passio-app.netlify.app`, en dur) : le destinataire tombait sur
//     un fil quelconque, jamais sur ce qu'on lui montrait. Le lien précédent
//     (`#carnet-<id>`) avait été retiré avec le Carnet de voyage, et rien ne
//     l'avait remplacé.
//   · « Partager le profil » fabriquait `#user-<id>`… que PERSONNE ne lisait.
//     Même défaut que `#irl-event-` (2026-07-21) et `#reel=` : un lien fabriqué,
//     envoyé, et lu par personne.
// Or un lien partagé est le SEUL chemin d'entrée de quelqu'un qui ne connaît
// pas encore PASSIO : c'est la boucle d'acquisition elle-même.
//
// Mêmes règles que les deux routeurs voisins (`#reel=` ci-dessus, `#irl-event-`
// en app-07), pour les mêmes raisons :
//   ① attendre que l'application soit prête SANS consommer d'essai de contenu
//      (`state` vaut null avant `loadState()`) ;
//   ② mémoriser la cible au premier passage (toute navigation pendant l'attente
//      réécrit le hash) ;
//   ③ le corps entier sous `try` : une exception REPLANIFIE, elle ne conclut pas ;
//   ④ le hash n'est nettoyé que sur le chemin de SUCCÈS, et AVANT l'ouverture :
//      `openPost` pose son entrée « #post » et `openModal` la sienne — le retour
//      arrière doit fermer la page, pas rejouer le lien en boucle ;
//   ⑤ rien ne s'ouvre par-dessus la landing ou l'onboarding.
// Et deux règles propres :
//   ⑥ une publication absente de la page chargée (plus ancienne que le fil
//      courant) est cherchée UNE fois, de façon CIBLÉE : son auteur, puis ses
//      publications — même chemin que le profil visité (app-04), fusion dans
//      `supabasePosts`, JAMAIS dans `seed.posts`. La RLS tranche : une
//      publication d'un compte privé ne remonte pas, et le lien le DIT ;
//   ⑦ un compte BLOQUÉ n'est jamais ouvert par un lien, ni sa publication.
// ⚠️ `#post-<id>` est un préfixe RÉSERVÉ AU PARTAGE : `openPost` pose « #post »
// sans identifiant, donc le routeur ne réagit jamais à sa propre navigation.
// `#passion-<id>` (2026-12-12) l'est aussi : la page d'une passion est une
// modale, qui pose « #modal » — aucune navigation ne fabrique ce préfixe.
var LIEN_PARTAGE_RE = /^#(post|user|passion)-(.+)$/;
var LIEN_PARTAGE_COMPTE_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|u_[A-Za-z0-9_-]{1,64})$/i;
var _lienPartage = null;          // { genre, id } capturé au premier passage
var _lienPartageEssais = 0;       // « le contenu n'est pas encore là »
var _lienPartageAttentes = 0;     // « l'application n'est pas prête »
var _lienPartageCible = false;    // la recherche ciblée ⑥ a-t-elle été faite ?
var _lienPartageTimer = null;

function _lienPartageLire() {
  var m = LIEN_PARTAGE_RE.exec(location.hash || "");
  if (!m) return null;
  var id = m[2];
  try { id = decodeURIComponent(id); } catch (e) {}
  return id ? { genre: m[1], id: id } : null;
}

function _lienPartageReplanifier(delai) {
  if (_lienPartageTimer) return;
  _lienPartageTimer = setTimeout(function () {
    _lienPartageTimer = null;
    _ouvrirLienPartage();
  }, delai || 700);
}

function _lienPartageAppPrete() {
  if (document.documentElement.classList.contains("passio-locked")) return false;
  if (typeof state === "undefined" || !state || !state.seed || !state.user) return false;
  if (typeof findPostAnywhere !== "function" || typeof openPost !== "function") return false;
  if (typeof openUserProfile !== "function") return false;
  var l = document.getElementById("landing");
  if (l && l.classList.contains("active")) return false;
  var o = document.getElementById("onboarding");
  if (o && o.classList.contains("active")) return false;
  return true;
}

function _lienPartageConclure(message) {
  _lienPartage = null;
  _lienPartageEssais = 0;
  _lienPartageAttentes = 0;
  _lienPartageCible = false;
  if (message && typeof toast === "function") toast(message);
}

// ⑥ Une publication plus ancienne que la page chargée : on cherche son auteur,
// puis on charge cette publication précise avec les filtres habituels. Une seule fois par lien — un identifiant
// inconnu ne doit pas faire marteler la base.
async function _lienPartageChercherPost(id) {
  if (!window._supaReal || typeof supa === "undefined" || !supa || typeof supaLoadPosts !== "function") return;
  try {
    var r = await supa.from("posts").select("author_id").eq("id", id).maybeSingle();
    if (r.error) { diagLog("lien_partage_post", r.error.message); return; }
    var auteur = r.data && r.data.author_id;
    if (!auteur) return;
    var lus = await supaLoadPosts(0, auteur, { postId: id });
    state.supabasePosts = state.supabasePosts || [];
    (lus || []).forEach(function (p) {
      if (p && p.id && !state.supabasePosts.some(function (q) { return q.id === p.id; })) state.supabasePosts.push(p);
    });
  } catch (e) {
    diagLog("lien_partage_post", e && e.message);
  }
}

// ══════════════════════════════════════════════════════════════════════════
// LA PAGE D'UNE PASSION — #passion-<id> (2026-12-12). Demande de Benjamin :
// « je voudrais envoyer le lien de la passion Métallerie dans un groupe
// WhatsApp pour qu'ils mettent du contenu, mais je ne peux pas ». La page d'une
// passion n'avait NI bouton de partage NI adresse : elle n'existait que pour
// qui l'ouvrait depuis l'application.
//
// Même routeur, mêmes règles ①–⑤, et trois propres :
//   ⑧ la passion est lue UNE fois en base (`passions`, lisible par tous, sous
//      la RLS), et retenue pour la session : une passion créée DANS
//      l'application (« Metallerie ») n'est dans aucun référentiel d'un appareil
//      neuf. Hors ligne ou en panne (une seconde lecture au plus), l'appareil
//      tranche seul : socle, référentiel embarqué, exemples, noms déjà résolus ;
//   ⑨ seule une passion ACTIVE s'ouvre, et c'est la BASE qui le dit — même pour
//      une passion que l'appareil sait nommer : retirée par la modération
//      (`status = 'archived'`), elle ne revient pas par un lien, et le lien le
//      DIT. « Absente » en base mais nommée par l'appareil (une passion
//      d'exemple) : elle s'ouvre, c'est de l'affichage ;
//   ⑩ une page de ses publications est chargée de façon CIBLÉE, en même temps
//      (`supaLoadPosts` filtré sur la passion, borné à 2,5 s) : le fil d'un
//      visiteur ne les contient pas forcément, et une page partagée « pour
//      qu'ils publient » ne doit pas s'ouvrir vide quand elle ne l'est pas.
//      Arrivées APRÈS l'ouverture (réseau lent), elles sont repeintes dans la
//      page (`pexRafraichirPublications`, app-07).
// Une réponse DÉFINITIVE (forme invalide, absente de la base et inconnue de
// l'appareil, retirée) vide l'adresse ; une absence de réponse (hors ligne,
// base muette) la garde pour qu'un rechargement retente (règle ④), sans que
// les retours arrière de la session relancent le cycle (`_lienPassionConclure`).
// ⚠️ C'est de l'AFFICHAGE : `estPassionCanonique` reste seule juge de ce qui
// est publiable — aucune passion ne le devient parce qu'un lien l'a nommée.
// ══════════════════════════════════════════════════════════════════════════
var _lienPassionsLues = Object.create(null);         // id → verdict de la BASE : passion, { absente } ou { retiree }
var _lienPassionLectures = Object.create(null);      // id → lectures en base tentées (2 au plus)
var _lienPassionPublications = Object.create(null);  // id → lecture ciblée ⑩ déjà lancée
var _lienPassionEnVol = false;                       // une lecture ⑧/⑩ est en cours

// Ce que l'APPAREIL sait nommer — sans aucun verdict de statut.
function _lienPassionLocale(id) {
  try {
    var p = passionById(id);
    // `passionById` rend TOUJOURS un objet : son générique (« ✨ Passion ») n'a
    // pas d'identifiant. Une passion est connue quand l'objet rendu est ELLE.
    if (p && p.id === id && p.label) return p;
  } catch (e) {}
  return null;
}

// Le verdict ⑨ : la base d'abord, l'appareil ensuite. Rend une passion, un
// refus ({ absente } / { retiree }), ou null quand rien n'est encore su.
function _lienPassionVerdict(id) {
  var lue = _lienPassionsLues[id];
  if (lue && !lue.absente) return lue;            // active (lue) ou retirée
  return _lienPassionLocale(id) || lue || null;
}

// ⑧ et ⑨ — une lecture, une ligne, sous la clé du visiteur ou du compte.
async function _lienPartageChercherPassion(id) {
  _lienPassionLectures[id] = (_lienPassionLectures[id] || 0) + 1;
  if (!window._supaReal || typeof supa === "undefined" || !supa) return;
  try {
    var r = await supa.from("passions").select("id,label,emoji,color,status").eq("id", id).maybeSingle();
    if (r.error) { diagLog("lien_partage_passion", r.error.message); return; }
    var l = r.data;
    if (!l || l.id !== id || !l.label) { _lienPassionsLues[id] = { absente: true }; return; }
    if (l.status && l.status !== "active") { _lienPassionsLues[id] = { retiree: true }; return; }
    // Retenue dans le référentiel de la session : le Studio, les bulles et la
    // recherche la nomment ensuite comme toute autre passion.
    var retenue = null;
    try { if (window.PassioPassions && typeof PassioPassions.retenirLue === "function") retenue = PassioPassions.retenirLue(l); } catch (e) {}
    _lienPassionsLues[id] = (retenue && retenue.id === id) ? retenue
      : { id: l.id, label: String(l.label), emoji: l.emoji || "✨", color: l.color || "#8b5cf6" };
  } catch (e) {
    diagLog("lien_partage_passion", e && e.message);
  }
}

// ⑩ Une page des publications de CETTE passion, une fois par session. Rend une
// promesse qui se règle à la fin de la lecture OU au bout de 2,5 s : la page
// s'ouvre alors avec ce qui est déjà là, et ce qui arrive ensuite y est repeint.
function _lienPassionChargerPublications(id) {
  _lienPassionPublications[id] = 1;
  var lecture = Promise.resolve().then(function () {
    return supaLoadPosts(0, null, { pagePassions: { ids: [id] } });
  }).then(function (posts) {
    var ajoutees = 0;
    (posts || []).forEach(function (p) {
      try { if (typeof feedAddRealtimePost === "function" && feedAddRealtimePost(p)) ajoutees++; } catch (e) {}
    });
    if (ajoutees && typeof pexRafraichirPublications === "function") {
      try { pexRafraichirPublications(id); } catch (e) { diagLog("lien_partage_passion_repeint", e && e.message); }
    }
  }).catch(function (e) { diagLog("lien_partage_passion_posts", e && e.message); });
  return Promise.race([lecture, new Promise(function (r) { setTimeout(r, 2500); })]);
}

// Le hash n'est retiré que s'il EST un lien de partage : une ouverture
// PROGRAMMÉE (`ouvrirLienPassion`) ne touche pas à l'adresse de l'écran courant.
function _lienPartageNettoyer() {
  if (LIEN_PARTAGE_RE.test(location.hash || "")) _reelLinkNettoyerHash();
}

// Quelque chose que la personne a ouvert occupe-t-il l'écran ? Une ouverture
// PROGRAMMÉE ne passe jamais par-dessus : elle attend, puis renonce.
function _lienPartageEcranOccupe() {
  try {
    var mb = document.getElementById("modalBackdrop");
    if (mb && mb.classList.contains("active")) return true;
    var pd = document.getElementById("postDetailPage");
    if (pd && pd.style.display && pd.style.display !== "none") return true;
    var ev = document.getElementById("eventDetailPage");
    if (ev && ev.style.display && ev.style.display !== "none") return true;
    if (typeof reelsState !== "undefined" && reelsState && reelsState.open) return true;
  } catch (e) {}
  return false;
}

// L'écran principal à l'instant (« feed », « studio »…) — une ouverture
// programmée est annulée si la personne en a CHANGÉ entre-temps.
function _lienPartageEcranActif() {
  try { var e = document.querySelector(".screen.active"); return e ? String(e.id || "") : ""; } catch (e) { return ""; }
}

// Un lien de passion qui n'a pas abouti FAUTE DE RÉPONSE (hors ligne, base
// muette) garde son adresse — un rechargement retente (règle ④). Un retour
// arrière qui retombe sur cette entrée ne relance pas le cycle dans la session.
var _lienPassionAbandons = Object.create(null);

// Conclusion d'un lien de passion. `definitif` : la réponse ne changera pas
// (forme invalide, absente de la base et inconnue de l'appareil, retirée) — le
// hash part, sinon il resterait la première entrée d'historique et chaque
// fenêtre fermée depuis le Fil y retomberait, toast compris, la carte de
// bienvenue bloquée derrière (`lienProfond()`, contre-revue du 2026-12-12).
function _lienPassionConclure(cible, message, definitif) {
  if (cible.programme) { _lienPartageConclure(""); return; }
  if (definitif) _lienPartageNettoyer();
  else _lienPassionAbandons[cible.id] = 1;
  _lienPartageConclure(message);
}

function _lienPartageOuvrirPassion(cible) {
  if (typeof openPassionExplorer !== "function" || typeof passionById !== "function") {
    if (++_lienPartageAttentes <= 600) _lienPartageReplanifier();
    return false;
  }
  var id = cible.id;
  if (!LIEN_COURT_ID_RE.test(id)) { _lienPassionConclure(cible, "Passion introuvable", true); return false; }
  // Une ouverture PROGRAMMÉE (retour après création de compte) appartient au
  // compte et à l'écran qui l'ont demandée : un autre compte ou un autre écran
  // l'annule ; une fenêtre ouverte entre-temps la fait ATTENDRE (20 essais).
  if (cible.programme) {
    var uid = null;
    try { uid = (typeof MY_UID !== "undefined") ? MY_UID : null; } catch (e) {}
    if (uid !== cible.uid || _lienPartageEcranActif() !== cible.ecran) { _lienPartageConclure(""); return false; }
    if (_lienPartageEcranOccupe()) {
      cible.attentesFenetre = (cible.attentesFenetre || 0) + 1;
      if (cible.attentesFenetre <= 20) _lienPartageReplanifier();
      else _lienPartageConclure("");
      return false;
    }
  }
  if (_lienPassionEnVol) return false;   // la lecture en cours replanifie elle-même

  // ⑧ ⑨ ⑩ — la passion et ses publications, lues ENSEMBLE, une fois.
  if (window._supaReal && !_lienPassionsLues[id] && (_lienPassionLectures[id] || 0) < 2) {
    _lienPassionEnVol = true;
    var lectures = [Promise.race([_lienPartageChercherPassion(id), new Promise(function (r) { setTimeout(r, 4000); })])];
    if (!_lienPassionPublications[id] && typeof supaLoadPosts === "function") lectures.push(_lienPassionChargerPublications(id));
    // Réglée dans TOUS les cas : un rejet laisserait `_lienPassionEnVol` levé, et
    // chaque lien de passion de la session resterait en attente.
    var fin = function () { _lienPassionEnVol = false; _lienPartageReplanifier(50); };
    Promise.all(lectures).then(fin, fin);
    return false;
  }

  var p = _lienPassionVerdict(id);
  var referentielEnRoute = false;
  try { referentielEnRoute = !!(window.PassioPassions && PassioPassions.actif() && !PassioPassions.pret()); } catch (e) {}
  if (!p || (p.absente && referentielEnRoute)) {
    // Le référentiel embarqué arrive en différé : on le demande (promesse
    // mémoïsée, aucun second chargement ; `replanifier` ne double pas un minuteur).
    if (referentielEnRoute) {
      try { PassioPassions.charger().then(function () { _lienPartageReplanifier(50); }, function () {}); } catch (e) {}
    }
    if (++_lienPartageEssais <= 12) { _lienPartageReplanifier(); return false; }
    // Absente en base : définitif. Aucune réponse (hors ligne, base muette) : le
    // lien garde son adresse, et le DIT autrement.
    if (p && p.absente) _lienPassionConclure(cible, "Passion introuvable", true);
    else _lienPassionConclure(cible, "Impossible d'ouvrir cette passion pour l'instant. Réessaie dans un instant.", false);
    return false;
  }
  if (p.absente) { _lienPassionConclure(cible, "Passion introuvable", true); return false; }
  if (p.retiree) { _lienPassionConclure(cible, "Cette passion n'est plus disponible", true); return false; }

  var programme = !!cible.programme;
  var apres = typeof cible.apresOuverture === "function" ? cible.apresOuverture : null;
  // L'adresse n'est vidée que pour un LIEN : une ouverture programmée laisse
  // celle de l'écran courant intacte (sous la page, qui pose « #modal »).
  if (!programme) _lienPartageNettoyer();
  _lienPartageConclure("");
  openPassionExplorer(id, "", p.label);
  if (!programme) {
    try { if (window.tel && tel.action) tel.action("shared_link_open", { kind: "passion" }); } catch (e) {}
  }
  if (apres) setTimeout(function () { try { apres(); } catch (e) {} }, 400);
  return true;
}

// Ouvre la page d'une passion PAR LE ROUTEUR, sans passer par l'adresse : il
// attend l'application, lit la passion (⑧ ⑨) et ses publications (⑩) comme
// pour un lien. Appelée par le retour après création de compte
// (`js/first-run.js`) quand l'appareil ne nomme pas encore la passion — poser
// `#passion-<id>` y serait écrasé par la navigation qui suit dans la même tâche.
// Elle appartient au compte et à l'écran courants : un changement de l'un ou de
// l'autre l'annule, et elle ne passe jamais par-dessus une fenêtre ouverte
// entre-temps (elle attend qu'on la ferme).
function ouvrirLienPassion(id, apresOuverture) {
  if (typeof id !== "string" || !LIEN_COURT_ID_RE.test(id)) return false;
  var uid = null;
  try { uid = (typeof MY_UID !== "undefined") ? MY_UID : null; } catch (e) {}
  _lienPartage = { genre: "passion", id: id, programme: true, uid: uid, ecran: _lienPartageEcranActif(),
    apresOuverture: typeof apresOuverture === "function" ? apresOuverture : null };
  _lienPartageEssais = 0;
  _lienPartageAttentes = 0;
  _lienPartageCible = false;
  _ouvrirLienPartage();
  return true;
}

function _ouvrirLienPartage() {
  var lu = _lienPartageLire();
  // Une ouverture PROGRAMMÉE n'est pas remplacée par un hash resté dans
  // l'adresse (un lien d'avant, gardé par la règle ④) : seul un lien NOUVEAU
  // (écouteur `hashchange`, plus bas) la remplace.
  if (lu && !(_lienPartage && _lienPartage.programme)) _lienPartage = lu;
  var cible = _lienPartage;
  if (!cible) return false;

  try {
    // Bornée : 600 × 700 ms ≈ 7 min, le temps d'une inscription. Le hash reste
    // en place, donc un rechargement retente.
    if (!_lienPartageAppPrete()) {
      if (++_lienPartageAttentes <= 600) _lienPartageReplanifier();
      return false;
    }

    if (cible.genre === "passion") return _lienPartageOuvrirPassion(cible);

    if (cible.genre === "user") {
      // ⚠️ UN IDENTIFIANT DE COMPTE, ET RIEN D'AUTRE. `openUserProfile` sait
      // aussi retrouver un compte par son PSEUDO (local, puis `ilike` en base —
      // où `%` et `_` sont des jokers). Un lien `#user-<pseudo>` aurait donc
      // ouvert un compte dont l'identifiant n'est pas celui que la garde de
      // blocage ci-dessous examine : un compte BLOQUÉ restait atteignable par
      // un lien fabriqué (revue de sécurité du 2026-10-03). Comptes réels :
      // uuid d'auth ; comptes de démonstration : `u_…` (pour qui
      // `openUserProfile` ne tente jamais le pseudo).
      if (!LIEN_PARTAGE_COMPTE_RE.test(cible.id)) {
        _lienPartageConclure("Profil introuvable");
        return false;
      }
      if (typeof isBlocked === "function" && isBlocked(cible.id)) {
        _reelLinkNettoyerHash();
        _lienPartageConclure("Ce profil n'est pas disponible");
        return false;
      }
      _reelLinkNettoyerHash();
      _lienPartageConclure("");
      // `openUserProfile` cherche lui-même le compte en base et DIT « Profil non
      // trouvé » s'il n'existe pas : on ne double pas ce verdict.
      openUserProfile(cible.id, "lien");
      try { if (window.tel && tel.action) tel.action("shared_link_open", { kind: "profile" }); } catch (e) {}
      return true;
    }

    var post = findPostAnywhere(cible.id);
    if (!post) {
      // Une publication RÉELLE peut n'arriver qu'avec `supaLoadPosts` : on
      // retente, puis on la cherche de façon ciblée (⑥), puis on conclut.
      if (!_lienPartageCible && _lienPartageEssais >= 3 && window._supaReal) {
        _lienPartageCible = true;
        _lienPartageChercherPost(cible.id).then(function () { _lienPartageReplanifier(50); });
        _lienPartageEssais++;
        return false;
      }
      if (++_lienPartageEssais <= 12) { _lienPartageReplanifier(); return false; }
      _lienPartageConclure("Publication introuvable ou supprimée");
      return false;
    }
    if (typeof isBlocked === "function" && isBlocked(post.authorId)) {
      _reelLinkNettoyerHash();
      _lienPartageConclure("Cette publication n'est pas disponible");
      return false;
    }

    _reelLinkNettoyerHash();
    _lienPartageConclure("");
    openPost(cible.id);
    try { if (window.tel && tel.action) tel.action("shared_link_open", { kind: "post" }); } catch (e) {}
    return true;
  } catch (e) {
    // Une exception ne conclut JAMAIS : c'est exactement ce qui tuait la reprise
    // des liens voisins en silence. On la trace et on retente.
    diagLog("lien_partage", e && e.message);
    if (++_lienPartageAttentes <= 600) _lienPartageReplanifier();
    return false;
  }
}

// Un lien collé pendant que l'application tourne. On sort si le hash n'est pas
// un lien de partage ; budget neuf seulement si la CIBLE change.
window.addEventListener("hashchange", function () {
  var lu = _lienPartageLire();
  if (!lu) return;
  // Un lien de passion resté sans réponse dans cette session (son adresse est
  // gardée pour un rechargement) : un retour arrière qui y retombe ne le relance pas.
  if (lu.genre === "passion" && _lienPassionAbandons[lu.id]) return;
  if (!_lienPartage || lu.genre !== _lienPartage.genre || lu.id !== _lienPartage.id) {
    _lienPartage = lu;
    _lienPartageEssais = 0;
    _lienPartageAttentes = 0;
    _lienPartageCible = false;
  }
  _ouvrirLienPartage();
});

(function _lienPartageBoot() {
  if (!LIEN_PARTAGE_RE.test(location.hash || "")) return;
  var demarrer = function () { _lienPartageReplanifier(400); };
  var g = window.__gateReady;
  if (g && typeof g.then === "function") g.then(demarrer); else demarrer();
})();

// En production le bloc app peut arriver après le premier sondage : on repart au
// signal, compteurs remis à zéro (règle des modules voisins).
window.addEventListener("passio:app-ready", function () {
  if (!_lienPartage && !LIEN_PARTAGE_RE.test(location.hash || "")) return;
  _lienPartageAttentes = 0;
  _lienPartageEssais = 0;
  _ouvrirLienPartage();
});

// ═══════════════════════════════════════════════════════════════════════════
// LE LIEN À DIFFUSER — liens COURTS en production (2026-10-04)
//
// Un lien en hash (`/#post-<id>`) s'ouvre bien, mais un robot d'aperçu
// (WhatsApp, iMessage, Messenger…) ne lit JAMAIS le fragment : chaque partage
// s'affichait avec l'aperçu GÉNÉRIQUE d'index.html. Les liens COURTS
// (`/p/<id>`, `/u/<id>`, `/e/<id>`, et `/passion/<id>` depuis le 2026-12-12)
// sont des chemins, servis par l'Edge
// Function netlify/edge-functions/apercu.js : un robot reçoit l'aperçu de CE
// contenu, un humain est renvoyé (302) vers le lien profond en hash — celui que
// les routeurs d'app-06 et d'app-07 ouvrent déjà. Rien ne change pour eux.
//
// ⚠️ LA FORME COURTE N'EXISTE QUE LÀ OÙ LA FONCTION TOURNE : la production et
// les previews Netlify. En local (`npm run serve`), `/p/<id>` serait un 404 :
// on y garde la forme en hash. Un identifiant hors des formes que la fonction
// accepte (mêmes expressions qu'elle) garde lui aussi le hash — sinon elle le
// renverrait à l'accueil, la cible perdue.
// ⚠️ Coupures : `localStorage.passio_liens_courts_v1 = "0"` ou
// `window.PASSIO_LIENS_COURTS = false` rendent la forme en hash partout.
// Un lien court déjà envoyé reste valide tant que la fonction est déployée.
// `lienPartageDe` est la SEULE source de ces quatre formes d'URL.
// ═══════════════════════════════════════════════════════════════════════════
var LIEN_COURT_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
// `passion` (2026-12-12) : le chemin est un MOT, pas une lettre — le lien est
// posté dans un groupe, et « …/passion/metallerie » dit ce qu'il ouvre avant
// qu'on le touche. Les identifiants de passion sont des mots (`metallerie`,
// `musique-metal`) : la même forme que celle de la fonction.
var LIENS_PARTAGE = {
  post:    { court: "/p/",       hash: "#post-",      idRe: LIEN_COURT_ID_RE },
  user:    { court: "/u/",       hash: "#user-",      idRe: LIEN_PARTAGE_COMPTE_RE },
  event:   { court: "/e/",       hash: "#irl-event-", idRe: LIEN_COURT_ID_RE },
  passion: { court: "/passion/", hash: "#passion-",   idRe: LIEN_COURT_ID_RE },
};

function _liensCourtsActifs(hote) {
  try {
    if (window.PASSIO_LIENS_COURTS === false) return false;
    if (localStorage.getItem("passio_liens_courts_v1") === "0") return false;
  } catch (e) {}
  var h = String(hote || (location && location.hostname) || "");
  return h === "passio-app.netlify.app" || /--passio-app\.netlify\.app$/.test(h);
}

// `hote` ne sert qu'aux tests (le banc tourne sur localhost) : il remplace le
// NOM d'hôte consulté, jamais l'origine écrite dans le lien.
// Le lien porte `?inv=<mon compte>` quand un VRAI compte partage (voir plus bas,
// « L'INVITATION ») : c'est ce qui permet à la personne qui l'ouvre d'être
// accueillie par mon nom, puis de me suivre en créant son compte.
function lienPartageDe(type, id, hote) {
  var f = LIENS_PARTAGE[type];
  var cle = String(id == null ? "" : id);
  if (!f) return location.origin + location.pathname;
  var inv = _invitationParametre();
  if (_liensCourtsActifs(hote) && f.idRe.test(cle)) return location.origin + f.court + cle + inv;
  return location.origin + location.pathname + inv + f.hash + encodeURIComponent(cle);
}

function lienPartagePublication(id) {
  return lienPartageDe("post", id);
}

// ═══════════════════════════════════════════════════════════════════════════
// L'INVITATION — « Léa t'invite », et Léa suivie à l'inscription (2026-10-04)
//
// Mesuré en production le 2026-10-04 : 10 comptes, aucun créé dans la semaine.
// Un lien partagé est le seul chemin d'entrée de quelqu'un qui ne connaît pas
// PASSIO, et ce chemin arrivait ANONYME : rien ne disait qui avait envoyé le
// lien, et le compte créé au bout repartait de zéro, sans un seul abonnement —
// donc un fil vide, alors que la personne qui l'a fait venir est précisément
// celle qu'elle veut retrouver.
//
// ① Le lien porte `inv=<uuid>` : l'identifiant du compte qui partage. Il n'est
//    posé que par un VRAI compte (`_uidEstUnCompte`) : un `u_…` de démonstration
//    n'existe pas côté serveur. ⚠️ Il désigne l'auteur d'ORIGINE du partage et
//    survit aux transferts : un lien relayé reste attribué à qui l'a créé.
// ② À l'arrivée, un VISITEUR mémorise l'invitation sur l'appareil (clé
//    d'APPAREIL, hors `ACCOUNT_SCOPED_KEYS` : elle doit survivre à la purge
//    d'adoption), le paramètre est retiré de la barre d'adresse, et un toast
//    nomme la personne. Un appareil qui porte déjà un compte n'est pas un
//    invité : rien n'est mémorisé. Un compte sans nom valable n'est pas
//    annonçable : on ne fait pas consentir à suivre quelqu'un qu'on ne nomme pas.
// ③ Le formulaire de création DIT ce qui va se passer (`#authInvite`) — un
//    abonnement, ou une DEMANDE vers un compte privé — et porte sa sortie
//    (« Ne pas suivre »).
// ④ L'invitation voyage avec le compte (`user_metadata.invite_de`, posé par
//    `signUp`) SEULEMENT si l'annonce ③ était à l'écran, pour l'invitant qu'elle
//    nommait : c'est elle qui vaut accord. Le lien de confirmation s'ouvre
//    souvent dans un AUTRE navigateur que celui de WhatsApp, où l'invitation
//    locale n'existe pas. L'invitation locale est consommée par l'envoi.
// ⑤ Au premier démarrage du compte (`boot`, ou `onbFinish` quand `signUp` a
//    rendu une session), `appliquerInvitation` fait suivre l'invitant ANNONCÉ,
//    une fois. Garde-fous : compte créé il y a moins de 7 jours (la métadonnée
//    est permanente, le verdict d'état ne l'est pas forcément), verdict écrit
//    dans l'état du COMPTE (synchronisé), et tout geste MANUEL sur l'invitant
//    (suivre, ne plus suivre) clôt l'invitation — un désabonnement n'est jamais
//    défait par un démarrage suivant.
// ⑥ Une invitation venue de l'APPAREIL seulement (Google, appareil partagé)
//    n'a pas forcément été annoncée à qui crée le compte : on DEMANDE « Suivre
//    Léa ? », on ne suit pas d'office (revue de sécurité du 2026-10-04). La
//    question est reposée à un démarrage suivant si elle n'a pas eu de réponse
//    (fermée sans choix, fenêtre déjà ouverte), trois fois au plus.
// ⚠️ La relation passe par `supaFollowUser`, donc par la RLS : blocage, compte
//    privé (demande en attente) et débit sont tranchés par le SERVEUR.
// ⚠️ Coupures : `localStorage.passio_invitations_v1 = "0"` ou
//    `window.PASSIO_INVITATIONS = false` — plus de paramètre posé, plus rien
//    de mémorisé, plus rien d'appliqué.
// ═══════════════════════════════════════════════════════════════════════════
var INVITATION_CLE = "passio_invitation_v1";
var INVITATION_TTL_MS = 14 * 86400000;
// L'horloge de l'appareil (date de l'invitation) contre celle du serveur (date
// de création du compte) : quelques minutes d'écart ne doivent pas faire
// prendre un compte neuf pour un compte existant.
var INVITATION_MARGE_MS = 15 * 60000;
// La métadonnée `invite_de` ne s'efface pas : passé ce délai après la création
// du compte, elle ne vaut plus rien (une régression du blob d'état ne doit pas
// faire re-suivre quelqu'un des mois plus tard).
var INVITATION_COMPTE_FENETRE_MS = 7 * 86400000;
var INVITATION_ESSAIS_MAX = 3;
var INVITATION_PROPOSITIONS_MAX = 3;
// La seule autorité de forme d'un uuid de compte (app-02).
var INVITATION_UID_RE = RE_UID_COMPTE;
var _invitationAccueilEssais = 0;
var _invitationAccueilTimer = null;
var _invitationEnCours = null;   // l'invitant examiné par `appliquerInvitation`

function _invitationsActives() {
  try {
    if (window.PASSIO_INVITATIONS === false) return false;
    if (localStorage.getItem("passio_invitations_v1") === "0") return false;
  } catch (e) {}
  return true;
}

// `diagLog` n'écrit que dans un tampon en mémoire : une panne de ce chemin doit
// aussi atteindre la télémétrie, sinon elle ressemble au calme.
function _invitationEchec(ou, e) {
  try { diagLog("invitation_" + ou, e && e.message); } catch (_) {}
  try { if (window.tel && tel.error) tel.error(e || new Error(ou), { action: "invitation_" + ou, severity: "warn" }); } catch (_) {}
}

// ① « ?inv=<mon compte> », ou rien.
function _invitationParametre() {
  if (!_invitationsActives()) return "";
  if (typeof _uidEstUnCompte !== "function" || !_uidEstUnCompte()) return "";
  return "?inv=" + String(MY_UID).toLowerCase();
}

function invitationEnAttente() {
  try {
    var brut = localStorage.getItem(INVITATION_CLE);
    if (!brut) return null;
    var o = JSON.parse(brut);
    if (!o || !INVITATION_UID_RE.test(String(o.de || "")) || !(o.at > 0)
        || Date.now() - o.at > INVITATION_TTL_MS) {
      oublierInvitation();
      return null;
    }
    return o;
  } catch (e) {
    oublierInvitation();
    return null;
  }
}

function _invitationEcrire(o) {
  try { localStorage.setItem(INVITATION_CLE, JSON.stringify(o)); } catch (e) {}
}

function oublierInvitation() {
  try { localStorage.removeItem(INVITATION_CLE); } catch (e) {}
}

function _appareilPorteUnCompte() {
  if (typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) return true;
  try { return INVITATION_UID_RE.test(localStorage.getItem("passio_uid") || ""); } catch (e) { return false; }
}

// ② Lu au CHARGEMENT de ce fichier, avant `boot()` : le paramètre ne doit ni
// survivre dans la barre d'adresse (il serait re-partagé avec le lien suivant),
// ni attendre un routeur qui réécrit l'URL.
function capterInvitation() {
  try {
    var params = new URLSearchParams(location.search);
    var de = params.get("inv");
    if (de === null) return null;
    params.delete("inv");
    var q = params.toString();
    try { history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash); } catch (e) {}
    if (!_invitationsActives() || !INVITATION_UID_RE.test(de)) return null;
    de = de.toLowerCase();
    // Un appareil qui porte déjà un compte n'est pas un invité, et mon propre
    // lien ne m'invite pas. ⚠️ `MY_UID` est un `let` d'app-08 : en production
    // les fichiers sont concaténés en UN script et il n'est pas encore
    // initialisé ici (`_uidEstUnCompte` avale l'erreur et rend `false`). La clé
    // `passio_uid` dit la même chose, sans dépendre de l'ordre de chargement.
    if (_appareilPorteUnCompte()) return null;
    var inv = { de: de, at: Date.now() };
    _invitationEcrire(inv);
    return inv;
  } catch (e) {
    _invitationEchec("capture", e);
    return null;
  }
}

// Le nom de l'invitant (et s'il est privé), ou le verdict « on ne sait pas
// encore » / « pas annonçable ». `profiles` est lisible sans compte (policy
// « Lecture publique »).
async function _invitationLireAuteur(de) {
  if (!window._supaReal || typeof supa === "undefined" || !supa) return { attendre: true };
  try {
    var r = await supa.from("profiles").select("username,is_private").eq("id", de).maybeSingle();
    if (r.error) { diagLog("invitation_auteur", r.error.message); return { attendre: true }; }
    if (!r.data) return { absent: true };
    var nom = (typeof nomCompteValide === "function") ? nomCompteValide(r.data.username || "") : "";
    if (!nom) return { absent: true };
    return { nom: nom, prive: r.data.is_private === true };
  } catch (e) {
    diagLog("invitation_auteur", e && e.message);
    return { attendre: true };
  }
}

function _invitationReplanifierAccueil() {
  if (_invitationAccueilTimer) return;
  if (++_invitationAccueilEssais > 60) return;
  _invitationAccueilTimer = setTimeout(function () {
    _invitationAccueilTimer = null;
    accueillirInvitation();
  }, 500);
}

// ② Le toast d'arrivée, UNE fois par invitation. Touché, il ouvre la création
// de compte.
function accueillirInvitation() {
  try {
    var inv = invitationEnAttente();
    if (!inv || inv.accueillie) return false;
    if (_appareilPorteUnCompte()) return false;
    if (document.documentElement.classList.contains("passio-locked")
        || typeof state === "undefined" || !state || !state.user || typeof toast !== "function") {
      _invitationReplanifierAccueil();
      return false;
    }
    _invitationLireAuteur(inv.de).then(function (a) {
      var courante = invitationEnAttente();
      // Une autre invitation a pu arriver entre-temps : on ne nomme pas la mauvaise personne.
      if (!courante || courante.de !== inv.de || courante.accueillie) return;
      if (a.attendre) { _invitationReplanifierAccueil(); return; }
      if (a.absent) { oublierInvitation(); return; }
      courante.nom = a.nom;
      courante.prive = !!a.prive;
      courante.accueillie = true;
      _invitationEcrire(courante);
      toast("👋 " + a.nom + " t'invite sur PASSIO — touche ici pour créer ton compte", "reward", function () {
        try { if (window.PassioFirstRun && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription("invitation"); } catch (e) {}
      });
      try { if (window.tel && tel.action) tel.action("invitation_accueil", { v: 1 }); } catch (e) {}
      majInvitationAuth();
      peindreBandeauInvitation();
    }).catch(function (e) { _invitationEchec("accueil", e); });
    return true;
  } catch (e) {
    _invitationEchec("accueil", e);
    return false;
  }
}

// LOT-12 (audit UX/UI du 2026-11-10, PAR-C20) — L'INVITATION RESTE VISIBLE.
// Le seul signe de l'invitation était un toast de 6 s : le visiteur qui lit
// d'abord le contenu ne revoyait jamais qui l'avait invité ni pourquoi s'inscrire.
// Un bandeau bas, discret et persistant, tant que l'appareil ne porte aucun
// compte ; une croix le range pour la session. Posé sur <body> (jamais dans
// #appMain : un `position: fixed` y défilerait avec le conteneur sous WebKit).
function peindreBandeauInvitation() {
  try {
    var ancien = document.getElementById("invitationBandeau");
    var inv = invitationEnAttente();
    var range = false;
    try { range = sessionStorage.getItem("passio_invitation_bandeau_range") === "1"; } catch (e) {}
    if (!inv || !inv.nom || _appareilPorteUnCompte() || range) { if (ancien) ancien.remove(); return; }
    var b = ancien || document.createElement("div");
    b.id = "invitationBandeau";
    b.className = "invitation-bandeau";
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Invitation");
    b.innerHTML = '<div class="invitation-bandeau-texte"><strong class="invitation-bandeau-nom"></strong>'
      + '<span>Le réseau des passions : partage ce que tu aimes, retrouve des gens près de chez toi.</span></div>'
      + '<button type="button" class="btn primary invitation-bandeau-cta">Créer mon compte</button>'
      + '<button type="button" class="invitation-bandeau-fermer" aria-label="Fermer l\'invitation">×</button>';
    b.querySelector(".invitation-bandeau-nom").textContent = inv.nom + " t'invite sur PASSIO";
    b.querySelector(".invitation-bandeau-cta").onclick = function () {
      try { if (window.PassioFirstRun && PassioFirstRun.allerInscription) PassioFirstRun.allerInscription("invitation"); } catch (e) {}
    };
    b.querySelector(".invitation-bandeau-fermer").onclick = function () {
      try { sessionStorage.setItem("passio_invitation_bandeau_range", "1"); } catch (e) {}
      b.remove();
    };
    if (!ancien) document.body.appendChild(b);
  } catch (e) { try { diagLog("bandeau invitation : " + (e && e.message)); } catch (_e) {} }
}

// ③ La ligne du formulaire de création. `mode` vient de `switchAuthTab` ; sans
// lui, on relit l'onglet actif.
function majInvitationAuth(mode) {
  try {
    var el = document.getElementById("authInvite");
    if (!el) return;
    if (!mode) {
      var onglet = document.getElementById("authTabSignup");
      mode = (onglet && onglet.classList.contains("active")) ? "signup" : "signin";
    }
    var inv = invitationEnAttente();
    var montrer = mode === "signup" && !!(inv && inv.nom) && !_appareilPorteUnCompte();
    // Rendu DOM (`textContent`) : le nom vient d'un AUTRE compte.
    el.textContent = "";
    // L'invitant AFFICHÉ, celui que l'inscription a le droit d'emporter (④) :
    // un autre onglet peut remplacer l'invitation pendant que ce formulaire
    // montre encore l'ancienne.
    el.setAttribute("data-de", montrer ? inv.de : "");
    if (montrer) {
      var texte = document.createElement("span");
      // Vers un compte PRIVÉ, c'est une DEMANDE (le serveur tranche) : dire
      // « tu suivras » serait promettre un fil que personne n'a encore accepté.
      texte.textContent = "👋 " + inv.nom + " t'invite sur PASSIO. " + (inv.prive
        ? "En créant ton compte, une demande d'abonnement partira vers " + inv.nom + ". "
        : "En créant ton compte, tu suivras automatiquement " + inv.nom + ". ");
      // ⚠️ UN ABONNEMENT ANNONCÉ SE REFUSE AU MÊME ENDROIT : sans cette sortie,
      // la seule façon de ne pas suivre aurait été de ne pas créer de compte.
      var non = document.createElement("button");
      non.type = "button";
      non.id = "authInviteNon";
      non.textContent = "Ne pas suivre";
      non.style.cssText = "background:none;border:none;padding:0 4px;min-height:44px;color:var(--accent);font-weight:700;font-size:13px;text-decoration:underline;cursor:pointer;";
      non.addEventListener("click", function () {
        oublierInvitation();
        try { if (window.tel && tel.action) tel.action("invitation_refusee", { v: 1 }); } catch (e) {}
        majInvitationAuth();
      });
      el.appendChild(texte);
      el.appendChild(non);
    }
    el.style.display = montrer ? "block" : "none";
  } catch (e) {
    _invitationEchec("formulaire", e);
  }
}

// ④ Ce que `signUp` emporte dans `user_metadata` — SEULEMENT si l'annonce
// était à l'écran au moment du geste, pour l'invitant qu'elle nommait : c'est
// elle qui vaut accord pour l'abonnement automatique. Nom jamais résolu, ligne
// masquée, invitation refusée (« Ne pas suivre ») : rien ne part.
function invitationPourInscription() {
  var inv = _invitationsActives() ? invitationEnAttente() : null;
  var el = document.getElementById("authInvite");
  var annoncee = !!(el && el.style.display === "block" && inv && el.getAttribute("data-de") === inv.de);
  return (inv && inv.nom && annoncee) ? { invite_de: inv.de } : {};
}

// L'invitation changée dans un AUTRE onglet : on repeint l'annonce, qui ne
// doit jamais nommer quelqu'un d'autre que celui que l'inscription emporterait.
window.addEventListener("storage", function (e) {
  if (e && e.key === INVITATION_CLE) majInvitationAuth();
});

function _invitationTraitee(verdict) {
  state.user.invitationTraitee = { verdict: verdict, at: Date.now() };
  delete state.user.invitationEssais;
  delete state.user.invitationPropositions;
  _invitationEnCours = null;
  oublierInvitation();
  try { saveState(); } catch (e) {}
  return verdict;
}

// ⑤ Un geste MANUEL sur l'invitant (`toggleFollowUser`, app-04) clôt
// l'invitation : la personne a décidé elle-même, aucun démarrage suivant ne
// doit revenir dessus — surtout pas un désabonnement.
function invitationGesteManuel(uid) {
  try {
    if (!uid || typeof state === "undefined" || !state || !state.user || state.user.invitationTraitee) return false;
    var locale = invitationEnAttente();
    var cible = String(uid).toLowerCase();
    if (cible !== _invitationEnCours && !(locale && locale.de === cible)) return false;
    _invitationTraitee("manuel");
    return true;
  } catch (e) {
    _invitationEchec("geste_manuel", e);
    return false;
  }
}

// L'écriture elle-même, commune aux deux chemins (automatique et proposé).
// Rend { ok, demande } ; ne touche ni au verdict ni à l'invitation.
async function _suivreInvitant(de) {
  var r = null;
  try { r = await supaFollowUser(de); } catch (e) { r = null; }
  if (!r || r.ok !== true) return { ok: false, demande: false };
  var demande = r.status === "pending";
  state.user.following = state.user.following || [];
  state.user.followingPending = state.user.followingPending || [];
  var liste = demande ? state.user.followingPending : state.user.following;
  if (liste.indexOf(de) < 0) liste.push(de);
  return { ok: true, demande: demande };
}

function _annoncerSuiviInvitant(de, nom, demande) {
  toast((demande
    ? "Demande d'abonnement envoyée à " + nom
    : "Tu suis maintenant " + nom) + " : c'est son invitation qui t'a fait venir", "reward", function () {
      try { if (typeof openUserProfile === "function") openUserProfile(de); } catch (e) {}
    });
  try { if (typeof renderEverything === "function") renderEverything(); } catch (e) {}
}

// ⑥ Une invitation de l'APPAREIL (inscription par Google, appareil partagé,
// confirmation sur le même navigateur sans passer par le formulaire) n'a pas
// forcément été ANNONCÉE à la personne qui crée le compte : on ne la fait pas
// suivre d'office, on lui DEMANDE. Revue de sécurité du 2026-10-04 : suivre sur
// la seule foi d'une clé locale, c'était abonner quelqu'un à un compte qu'il n'a
// jamais vu nommé (un lien ouvert par un autre sur le même téléphone, ou un
// lien fabriqué).
// ⚠️ LE VERDICT N'EST ÉCRIT QUE SUR UNE RÉPONSE : une fenêtre fermée sans choix,
// remplacée par une autre (`openModal` n'empile pas) ou un abonnement qui échoue
// ne figent rien — la question revient au démarrage suivant, trois fois au plus.
function _proposerSuiviInvitant(de, auteur) {
  var nom = auteur.nom;
  var fond = document.getElementById("modalBackdrop");
  // On ne remplace jamais une fenêtre ouverte : la question reviendra.
  if (fond && fond.classList.contains("active")) return "attente";
  state.user.invitationPropositions = (state.user.invitationPropositions || 0) + 1;
  if (state.user.invitationPropositions > INVITATION_PROPOSITIONS_MAX) return _invitationTraitee("ignoree");
  try { saveState(); } catch (e) {}
  openModal('<div class="modal-handle"></div>'
    + '<div class="modal-title">👋 Invitation de ' + escapeHtml(nom) + '</div>'
    + '<div class="modal-subtitle">' + escapeHtml(nom) + " t'a fait découvrir PASSIO. "
    + (auteur.prive ? "Son compte est privé : tu peux lui envoyer une demande d'abonnement." : "Tu veux suivre ses publications ?") + '</div>'
    + '<button class="btn primary block" id="_invSuivre">' + (auteur.prive ? "Demander à suivre " : "Suivre ") + escapeHtml(nom) + '</button>'
    + '<button class="btn ghost block" id="_invNon" style="margin-top:8px;">Non merci</button>', "invitation");
  try { if (window.tel && tel.action) tel.action("invitation_proposee", { v: 1 }); } catch (e) {}
  var oui = document.getElementById("_invSuivre");
  var non = document.getElementById("_invNon");
  if (non) non.addEventListener("click", function () {
    _invitationTraitee("refuse");
    try { if (window.tel && tel.action) tel.action("invitation_refusee", { v: 1 }); } catch (e) {}
    closeModal();
  });
  if (oui) oui.addEventListener("click", async function () {
    oui.disabled = true;
    var r = await _suivreInvitant(de);
    closeModal();
    if (!r.ok) { toast("Impossible de suivre " + nom + " pour le moment — on te le reproposera"); return; }
    var verdict = _invitationTraitee(r.demande ? "demande" : "suivi");
    try { if (window.tel && tel.action) tel.action("invitation_suivie", { verdict: verdict, source: "appareil" }); } catch (e) {}
    _annoncerSuiviInvitant(de, nom, r.demande);
  });
  return "proposee";
}

// ⑤ Rend un verdict lisible (les tests le lisent ; le démarrage l'ignore).
async function appliquerInvitation(session) {
  try {
    if (!_invitationsActives()) return "coupee";
    var user = session && session.user;
    if (!user || !user.id) return "sans_session";
    var moi = String(user.id).toLowerCase();
    var meta = user.user_metadata || {};
    var locale = invitationEnAttente();
    // ⚠️ `Date.parse`, et PAS `supaTs` : `supaTs` replie sur `Date.now()` quand
    // il ne sait pas lire, ce qui ferait passer un compte EXISTANT pour neuf.
    // `Date.parse` rend NaN, et les deux comparaisons ci-dessous retombent alors
    // du côté sûr (« compte existant », « trop ancien »).
    var cree = Date.parse(user.created_at || "");
    var de = null, source = "";
    if (meta.invite_de && INVITATION_UID_RE.test(String(meta.invite_de))) {
      // Posée par `signUp` alors que l'annonce était à l'écran : c'est l'accord.
      if (!(Date.now() - cree <= INVITATION_COMPTE_FENETRE_MS)) { oublierInvitation(); return "trop_ancien"; }
      de = String(meta.invite_de).toLowerCase();
      source = "compte";
    } else if (locale) {
      // Compte créé AVANT l'invitation : quelqu'un qui avait déjà un compte et
      // s'est connecté depuis le lien. Il ne suit personne.
      if (!(cree >= locale.at - INVITATION_MARGE_MS)) { oublierInvitation(); return "compte_existant"; }
      de = locale.de;
      source = "appareil";
    }
    if (!de) return "aucune";
    if (de === moi) { oublierInvitation(); return "soi"; }
    _invitationEnCours = de;
    // L'état du COMPTE doit avoir parlé : c'est lui qui dit si l'invitation a
    // déjà servi. Sans verdict d'hydratation, on s'abstient (prochain démarrage).
    if (typeof state === "undefined" || !state || !state.user) return "attente";
    if (typeof _peutPousserEtat === "function" && !_peutPousserEtat()) return "attente";
    if (state.user.invitationTraitee) { oublierInvitation(); _invitationEnCours = null; return "deja"; }
    if (typeof isBlocked === "function" && isBlocked(de)) return _invitationTraitee("bloque");
    if (typeof etatSuivi === "function" && etatSuivi(de) !== "aucun") return _invitationTraitee("deja_suivi");
    var auteur = await _invitationLireAuteur(de);
    if (auteur.attendre) return "attente";
    if (auteur.absent) return _invitationTraitee("absent");
    if (source === "appareil") return _proposerSuiviInvitant(de, auteur);
    var r = await _suivreInvitant(de);
    if (!r.ok) {
      state.user.invitationEssais = (state.user.invitationEssais || 0) + 1;
      if (state.user.invitationEssais >= INVITATION_ESSAIS_MAX) return _invitationTraitee("echec");
      try { saveState(); } catch (e) {}
      return "echec";
    }
    var verdict = _invitationTraitee(r.demande ? "demande" : "suivi");
    try { if (window.tel && tel.action) tel.action("invitation_suivie", { verdict: verdict, source: source }); } catch (e) {}
    _annoncerSuiviInvitant(de, auteur.nom, r.demande);
    return verdict;
  } catch (e) {
    _invitationEchec("application", e);
    return "erreur";
  }
}

// ── Câblage : capture au chargement, accueil dès que l'application répond ──
// En développement les fichiers se chargent un par un et `passio:app-ready`
// n'est jamais émis : c'est la reprise bornée qui accueille. En production le
// bloc app peut arriver après elle : le signal remet les compteurs à zéro.
capterInvitation();
window.addEventListener("passio:app-ready", function () {
  _invitationAccueilEssais = 0;
  accueillirInvitation();
  // LOT-12 (PAR-C20) : une invitation déjà accueillie garde son bandeau aux visites
  // suivantes, tant qu'aucun compte n'est né sur l'appareil.
  setTimeout(peindreBandeauInvitation, 1500);
});
(function _invitationBoot() {
  if (!invitationEnAttente()) return;
  var g = window.__gateReady;
  var demarrer = function () { _invitationReplanifierAccueil(); };
  if (g && typeof g.then === "function") g.then(demarrer); else demarrer();
})();

// ═══════════════════════════════════════════════════════════════════════════
// INVITER DES AMIS — un lien qui porte MON nom, et des portes qu'on trouve
// (2026-11-09)
//
// Le seul bouton « Inviter des amis » vivait dans Paramètres → Support et
// diffusait l'ACCUEIL NU : sans `?inv=`, l'invité n'était ni accueilli par mon
// nom ni abonné à moi en créant son compte — la boucle ci-dessus, contournée
// par sa propre porte. Son texte parlait avec la voix du fondateur et
// promettait « leurs données restent sur leur appareil », faux depuis les
// comptes Supabase.
// ① Un VRAI compte invite avec le lien de SON profil, signé `?inv=` par
//    `lienPartageDe` (seule source des formes d'URL : court en production).
//    Un visiteur, avec le lien de l'app, sans invitant. Jamais `location.href` :
//    une page ouverte depuis un lien de connexion porte des jetons dans son
//    fragment (audit du 2026-11-06).
// ② Le texte est à la première personne de qui invite.
// ③ Le partage part du CLIC (`partagerOuCopier`, synchrone). `link_create` et
//    `link_share` sont émis au geste ; le type `beta` est gardé pour la
//    continuité du pilotage, la cible nomme la porte.
// Portes : Paramètres → Support (`shareBeta`), le menu ⋯ (crayon) de mon profil,
// le séparateur « Exemples PASSIO » du fil (compte seulement).
// ═══════════════════════════════════════════════════════════════════════════
var INVITATION_AMIS_TEXTE = "Je suis sur PASSIO, le réseau des passions. Viens me rejoindre 👇";

function lienInvitationAmis() {
  if (typeof _uidEstUnCompte === "function" && _uidEstUnCompte()) return lienPartageDe("user", MY_UID);
  return location.origin + location.pathname;
}

// ⚠️ `partagerMonProfil` (LOT-12, PAR-C14 : le bouton « Partager mon profil » de
// la carte d'identité) a été RETIRÉE le 2026-11-14 avec son unique appelant, sur
// demande de Benjamin (« il sert à rien »). Le lien de mon profil part toujours
// par « Inviter des amis » (menu du crayon), qui envoie `lienPartageDe("user",
// MY_UID)` pour un vrai compte.

function inviterDesAmis(porte) {
  var brut = lienInvitationAmis();
  var cible = porte ? "invite_" + String(porte).slice(0, 20) : "invite";
  var url = (window.tel && tel.shareLink)
    ? tel.shareLink(brut, "beta", cible, navigator.share ? "native" : "clipboard") : brut;
  partagerOuCopier({ title: "PASSIO", text: INVITATION_AMIS_TEXTE, url: url }, "Lien d'invitation copié");
}

// LOT-12 (audit UX/UI du 2026-11-10, PAR-C07) : `copyReelLink`, `shareReelVia`,
// `shareReelEmail`, `shareReelSMS` et `_telLinkShare` RETIRÉES avec les huit
// boutons de l'ancienne feuille de bobine. La bobine passe par la feuille unique
// (`ouvrirFeuillePartage`, app-02) : la feuille du téléphone couvre WhatsApp,
// Telegram, SMS, e-mail…, et le lien est compté par `tel.shareLink`.

function scrollToReel(idx) {
  const list = document.getElementById("reelsList");
  if (!list) return;
  const items = list.querySelectorAll(".reel-item");
  if (!items.length) return;
  const target = Math.max(0, Math.min(idx, items.length - 1));
  const el = items[target];
  if (el && el.scrollIntoView) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  updateReelsNavState(target);
}

function nextReel() {
  if (!reelsState.open) return;
  scrollToReel(reelsState.current + 1);
}

function prevReel() {
  if (!reelsState.open) return;
  scrollToReel(reelsState.current - 1);
}

function updateReelsNavState(idx) {
  const total = reelsState.items.length;
  const prev = document.getElementById("reelsPrevBtn");
  const next = document.getElementById("reelsNextBtn");
  if (prev) prev.classList.toggle("disabled", idx <= 0);
  if (next) next.classList.toggle("disabled", idx >= total - 1);
}

// Navigation clavier (flèches + Échap)
document.addEventListener("keydown", (e) => {
  if (!reelsState.open) {
    return;
  }
  // LOT-10 (audit UX/UI du 2026-11-10, BOB-C01) : une touche frappée DANS UN CHAMP
  // (commentaire d'une bobine, recherche…) n'est pas une commande du lecteur.
  // L'Espace passait à la bobine suivante : « Bonjour à tous » devenait
  // « Bonjouràtous », et le panneau restait sur les commentaires de la précédente.
  // LOT-14 (BOB-C12) : Échap ferme ce qui est AU-DESSUS du lecteur d'abord — le
  // panneau de commentaires (même depuis son champ), puis une fenêtre ou une
  // feuille (leurs propres écouteurs s'en chargent) — et le lecteur en dernier.
  if (e.key === "Escape" && !document.querySelector("#modalBackdrop.active, .cmt-sheet-ov, #feuilleConfirmation")) {
    var panneau = document.getElementById("reelCommentsPanel");
    if (panneau && panneau.classList.contains("open")) { e.preventDefault(); closeReelComments(); return; }
  }
  var cible = e.target;
  if (cible && (cible.tagName === "INPUT" || cible.tagName === "TEXTAREA" || cible.isContentEditable)) return;
  if (document.querySelector("#reelCommentsPanel.open, .cmt-sheet-ov, #modalBackdrop.active, #feuilleConfirmation")) return;
  if (e.key === "Escape") { closeReels(); return; }
  // La zone vidéo, l’auteur et leurs boutons traitent déjà Espace. Les
  // autres raccourcis du lecteur, dont les flèches, restent disponibles.
  if (e.key === " " && cible?.closest?.("#reelsList .reel-media-container, #reelsList .reel-author")) return;
  if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
    e.preventDefault();
    nextReel();
  } else if (e.key === "ArrowUp" || e.key === "PageUp") {
    e.preventDefault();
    prevReel();
  }
});

// ======== PROFILES ========
// Initiales pour l'avatar par défaut : 2 premières lettres de mots ("Léa Moreau" → "LM")
function _profileInitials(name) {
  var words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  var ini = words.slice(0, 2).map(function(w) { return w.charAt(0); }).join("");
  return ini.toUpperCase();
}

// ── La hauteur RÉELLE du corps de la carte, pour la répartition du haut de page
// (2026-11-14). `--espace-profil` (styles.css, bloc `#screen-profiles`) répartit
// la place libre entre la carte, le rail et les onglets pour que « tout tienne sur
// une page » (Benjamin, 2026-09-10). Il comptait un corps FIXE de 145 px ; une bio
// réelle et le bouton « Partager » en faisaient 249, et les onglets passaient sous
// la barre du bas. On MESURE donc le corps et on le pose en variable CSS.
// ⚠️ ResizeObserver, jamais de rAF ni d'écouteur de défilement. ⚠️ Une `style`
// sur l'écran, jamais une CLASSE : UI-6B et UI-7 observent l'attribut `class` de
// l'écran et de ses descendants. ⚠️ Écran masqué = hauteur 0 : on garde la
// dernière mesure. La variable ne change pas la hauteur du corps (elle ne règle
// que des marges SOUS la carte et la couverture AU-DESSUS) : aucune boucle.
// ⚠️ PAS `corps.offsetHeight` : la marge négative de l'avatar (−130 px) traverse
// le corps, dont la boîte REMONTE dans la photo (mesuré : 300 px pour 170 sous la
// couverture). Ce qui compte est ce qui dépasse SOUS la photo : bas du corps −
// bas de la couverture, indépendant de la hauteur de la couverture elle-même.
var _corpsCarteProfilObs = null;
var _corpsCarteProfilPx = 0;
function _suivreCorpsCarteProfil() {
  if (_corpsCarteProfilObs || typeof ResizeObserver !== "function") return;
  var corps = document.querySelector("#mainProfileCard .main-profile-body");
  var couverture = document.getElementById("mainProfileCover");
  var ecran = document.getElementById("screen-profiles");
  if (!corps || !couverture || !ecran) return;
  try {
    _corpsCarteProfilObs = new ResizeObserver(function () {
      var h = Math.round(corps.getBoundingClientRect().bottom - couverture.getBoundingClientRect().bottom);
      if (!(h > 0) || h === _corpsCarteProfilPx) return;
      _corpsCarteProfilPx = h;
      ecran.style.setProperty("--corps-carte-profil", h + "px");
    });
    _corpsCarteProfilObs.observe(corps);
  } catch (e) {
    // Repli : la formule garde son corps supposé de 145 px. Journalisé, jamais muet.
    _corpsCarteProfilObs = null;
    try { if (typeof diagLog === "function") diagLog("profil_corps_mesure " + (e && e.message)); } catch (x) {}
  }
}

// ── La hauteur RÉELLE du rail des passions, pour la même répartition
// (2026-12-01). Le titre d'une passion s'écrit désormais EN ENTIER, sur autant de
// lignes qu'il lui faut (Benjamin : « affiche les titres des passions en entier
// sur les bulles de passion, que l'on puisse tout lire ») : le rail n'a plus la
// hauteur fixe de 65 px que `--espace-profil` supposait — 101 px mesurés avec un
// titre de quatre lignes, et la rangée de formats repassait sous la barre du
// bas. On le MESURE donc, exactement comme le corps de la carte, et on pose
// `--rail-profil` sur l'écran (styles.css, bloc `#screen-profiles`).
// ⚠️ Le rail est un nœud qui peut être RECRÉÉ (retiré par la coupure d'UI-8,
// refait par `renderProfilePassionRail`) : on suit le nœud COURANT, jamais le
// premier vu — un observateur resté sur un nœud détaché ne mesure plus rien.
// ⚠️ La variable ne règle que des MARGES autour du rail et la hauteur de la photo
// au-dessus : la boîte du rail n'en dépend pas, aucune boucle. Écran masqué =
// hauteur 0 : on garde la dernière mesure. Rail retiré (`rail` nul) : la variable
// part avec lui, et la formule retombe sur ses 65 px d'avant.
var _railProfilObs = null;
var _railProfilNoeud = null;
var _railProfilPx = 0;
function _suivreRailProfil(rail) {
  var ecran = document.getElementById("screen-profiles");
  if (!ecran) return;
  if (!rail) {
    if (_railProfilObs && _railProfilNoeud) { try { _railProfilObs.unobserve(_railProfilNoeud); } catch (e) {} }
    _railProfilNoeud = null;
    _railProfilPx = 0;
    ecran.style.removeProperty("--rail-profil");
    return;
  }
  if (rail === _railProfilNoeud || typeof ResizeObserver !== "function") return;
  try {
    if (!_railProfilObs) {
      _railProfilObs = new ResizeObserver(function () {
        var r = _railProfilNoeud;
        if (!r) return;
        var h = Math.round(r.getBoundingClientRect().height);
        if (!(h > 0) || h === _railProfilPx) return;
        _railProfilPx = h;
        ecran.style.setProperty("--rail-profil", h + "px");
      });
    } else if (_railProfilNoeud) {
      _railProfilObs.unobserve(_railProfilNoeud);
    }
    _railProfilNoeud = rail;
    _railProfilObs.observe(rail);
  } catch (e) {
    // Repli : la formule garde son rail supposé de 65 px. Journalisé, jamais muet.
    _railProfilNoeud = null;
    try { if (typeof diagLog === "function") diagLog("profil_rail_mesure " + (e && e.message)); } catch (x) {}
  }
}

// Une seule lecture en vol par compte. Une réponse ancienne ne remplace jamais un choix enregistré.
let identifiantPersonnel = { uid: null, valeur: "", lecture: null };
function afficherIdentifiantPersonnel() {
  const uid = typeof MY_UID !== "undefined" && _compteAuthReel() ? MY_UID : null;
  if (identifiantPersonnel.uid !== uid) identifiantPersonnel = { uid, valeur: "", lecture: null };
  const profil = identifiantPersonnel;
  const ligne = document.getElementById("mainProfileHandle");
  if (ligne) {
    ligne.hidden = !profil.valeur;
    ligne.textContent = profil.valeur ? "@" + profil.valeur : "";
  }
  if (!uid || profil.valeur || profil.lecture || !supa) return;
  profil.lecture = (async function () {
    const { data } = await supa.from("profiles").select("handle").eq("id", uid).maybeSingle();
    if (!data?.handle || profil !== identifiantPersonnel || MY_UID !== uid || profil.valeur) return;
    profil.valeur = data.handle;
    const champ = document.getElementById("editHandle");
    if (champ && !champ.value) champ.value = data.handle;
    afficherIdentifiantPersonnel();
  })().catch(function () {}).finally(function () { profil.lecture = null; });
}

function renderMainProfile() {
  _suivreCorpsCarteProfil();
  var g = state.user.general || {};
  var cur = currentProfile();
  var avatarEl = document.getElementById("mainProfileAvatar");
  var usernameEl = document.getElementById("mainProfileUsername");
  var bioEl = document.getElementById("mainProfileBio");
  var rsEl = document.getElementById("mainProfileRs");
  if (!avatarEl) return;

  var cover = document.getElementById("mainProfileCover");
  if (cover) {
    // data-has-photo protège la photo uploadée des overrides !important du
    // Configurateur (app-05) ; sans photo : mesh gradient au lieu de l'aplat vide
    var ouvrirCouverture = document.getElementById("mainCoverOpen");
    ouvrirCouverture.hidden = !g.coverPhoto;
    ouvrirCouverture.onclick = () => openFullImg(g.coverPhoto, ouvrirCouverture);
    cover.dataset.hasPhoto = g.coverPhoto ? "1" : "";
    cover.style.background = g.coverPhoto
      ? "url(" + passioThumb(g.coverPhoto, 880) + ") center/cover"
      : "radial-gradient(130% 140% at 12% -10%, #c4b5fd 0%, rgba(196,181,253,0) 55%), radial-gradient(120% 130% at 95% 15%, #8b5cf6 0%, rgba(139,92,246,0) 60%), radial-gradient(160% 130% at 50% 115%, #5b21b6 0%, #6d28d9 70%)";
  }

  avatarEl.setAttribute("aria-label", g.avatarPhoto ? "Agrandir la photo de profil" : "Changer ma photo de profil");
  avatarEl.onclick = g.avatarPhoto
    ? () => openFullImg(g.avatarPhoto, avatarEl)
    : () => document.getElementById("avatarPhotoInput").click();
  avatarEl.dataset.hasPhoto = g.avatarPhoto ? "1" : "";
  if (g.avatarPhoto) {
    // 116 px de CSS, donc 352 px sur un écran à 3× — et pas les 2,59 Mo de
    // l'original. `passioThumb` laisse intactes les URLs qu'il ne sait pas
    // transformer (data:, blob:, externes), donc l'aperçu d'un recadrage tout
    // juste terminé passe sans être touché.
    avatarEl.style.backgroundImage = "url(" + passioThumb(g.avatarPhoto, 352) + ")";
    avatarEl.style.backgroundSize = "cover";
    avatarEl.style.backgroundPosition = "center";
    avatarEl.textContent = "";
  } else {
    // Initiales façon Notion/Slack (identifiable sans photo) ; emoji en repli
    avatarEl.style.backgroundImage = "";
    var _ini = _profileInitials(g.username || state.user.name);
    avatarEl.innerHTML = (_ini
        ? '<span style="font-weight:800;font-size:40px;color:#fff;letter-spacing:.02em;">' + escapeHtml(_ini) + '</span>'
        : escapeHtml(g.emoji || (cur ? cur.emoji : "✨")))
      + '<div class="main-profile-avatar-badge" aria-hidden="true">📷</div>';
  }

  afficherIdentifiantPersonnel();
  usernameEl.textContent = g.username || state.user.name || "Mon profil";
  // ⚠️ PLUS DE LIGNE DE PASSIONS SOUS LE PSEUDO, et c'est un choix de Benjamin du
  // 2026-09-02 : « on va supprimer les titres de passion dans le profil sous le
  // pseudo et garder seulement les bulles dessous. » Le profil les nommait DEUX
  // fois à 5 px d'écart — ici en pastilles-portes (§2 + lot du 2026-09-01), puis
  // dans le rail `#v9ProfilePassions` juste dessous, qui filtre et compte. Deux
  // rangées disant les mêmes mots : c'est le doublon de la carte du fil, sur le
  // profil. Le rail reste, la ligne part.
  //
  // ⚠️ NE PAS RECRÉER `#mainProfileIdent` ICI SANS RELIRE CE QUI SUIT. Le nœud
  // était créé par ce renderer, rappelé à CHAQUE publication, commentaire et
  // RSVP : le remettre ferait revenir la rangée partout, sans qu'aucun test de
  // rendu ne s'en émeuve. L'identité complète reste centralisée (ADR-011 §3) et
  // s'affiche sur les surfaces denses, où rien ne la double.
  // Bio : afficher seulement si renseignée (sinon rien, pas de placeholder).
  // En paragraphes (2026-11-14, `bioEnParagraphesHtml`, app-02) : une ligne vide
  // devient un écart de 6 px au lieu d'une ligne blanche entière. Contenu ÉCHAPPÉ
  // morceau par morceau ; `textContent` rend la bio à l'octet près.
  var _bioHtml = bioEnParagraphesHtml(g.bio);
  bioEl.innerHTML = _bioHtml;
  bioEl.style.display = _bioHtml ? "" : "none";
  // Stories à la une (lot E, 2026-11-26) : cache 60 s, sans effet sous drapeau éteint.
  // Rangée absente tant qu'aucun groupe n'existe (plus de bulle « + Nouveau », 2026-11-27).
  try { if (typeof peindreStoriesUne === "function" && typeof MY_UID !== "undefined" && MY_UID) peindreStoriesUne(document.getElementById("mainStoriesUne"), MY_UID); } catch (e) {}

  var RS_ICONS = { instagram:"📸", facebook:"👤", tiktok:"🎵", youtube:"▶️", twitter:"𝕏", linkedin:"💼", snapchat:"👻", autre:"🔗" };
  var links = g.rsLinks || [];
  // Réseaux sociaux : afficher seulement s'il y en a (sinon rien)
  rsEl.innerHTML = links.length
    ? links.map(function(l) { return '<a class="main-profile-rs-link" href="' + safeUrlAttr(l.url) + '" target="_blank" rel="noopener noreferrer">' + (RS_ICONS[l.platform]||"🔗") + " " + escapeHtml(l.platform) + '</a>'; }).join("")
    : "";
  rsEl.style.display = links.length ? "" : "none";

  // ADR-009 : plus de pastille score/rang ni de solde Passia sur le profil.
  // Le cœur produit est Passion → contenu → personne → conversation → IRL ;
  // aucun score global ne doit concurrencer cette promesse.

  // ⚠️ 2026-08-31 : la pastille « 🏅 N » a été RETIRÉE du profil avec sa rangée
  // (index.html). Rien à écrire ici — et surtout aucun `getElementById` laissé
  // derrière : un renderer qui adresse un nœud supprimé est exactement le piège
  // du `renderTopbar` d'ADR-009, et `renderMainProfile` est rappelée à chaque
  // publication. Le moteur de badges lui-même est parti le 2026-12-26.

  // Les souvenirs de sortie vivent dans l'album, pas dans les publications (2026-12-16).
  var postCount = state.userPosts.filter(function (p) { return !estSouvenirSortie(p); }).length;
  document.getElementById("mainStatPosts").textContent = postCount;
  // Abonnements : vraie donnée locale (les gens que je suis)
  var foEl = document.getElementById("mainStatFollowing"); if (foEl) foEl.textContent = (state.user.following || []).length;
  // Abonnés : vrai compte Supabase (async). Affiche le cache en attendant.
  var fEl = document.getElementById("mainStatFollowers"); if (fEl) fEl.textContent = (typeof window._followersCount === "number" ? window._followersCount : 0);
  // Passions : vivantes + archivées (une archive se réactive, elle reste possédée).
  var pEl = document.getElementById("mainStatPassions"); if (pEl) pEl.textContent = nbPassionsTotales();
  loadFollowersCount();

  // Activités — ORGANISÉES et REJOINTES (§6 du lot UI-7).
  // ⚠️ Ce bloc listait `state.seed.events.slice(0,3)`, c'est-à-dire les TROIS
  // PREMIÈRES activités du contenu de démonstration : ni les miennes, ni celles
  // auxquelles je participe. La section s'appelait « Événements participés » et
  // ne montrait donc, littéralement, jamais une participation. On lit désormais
  // les moteurs existants — `allEvents()`, `_isMyEvent()`, `myRsvp()` — sans en
  // créer aucun, et chaque ligne porte une miniature, une date et une ville.
  var eventsEl = document.getElementById("profileEvents");
  if (eventsEl) _peindreActivitesProfil(eventsEl);
  // Refonte multi-passion (§1) : UN SEUL sélecteur, en haut, au-dessus des
  // onglets — il remplace la ligne « Passion active » (UI-8) et les deux
  // rangées de puces jumelles (Publications / Activités), qui disaient trois
  // fois la même chose à trois endroits différents.
  try { renderProfilePassionRail(); } catch (e) { _v8Echec("rail_passions", e); }

  // ⚠️ 2026-08-31 : la section « 🔥 Publications populaires » a été retirée du
  // profil sur demande de Benjamin. Le calcul qui l'alimentait part avec elle —
  // un bloc de tri gardé par `if (topEl)` serait resté silencieusement inerte,
  // et c'est le genre de survivant que ce projet paie cher.
}

// ===== STATS PROFIL CLIQUABLES (posts / abonnés / abonnements) =====

// Charge le vrai nombre d'abonnés depuis Supabase (follows.following_id = MY_UID)
async function loadFollowersCount() {
  if (typeof supa === "undefined" || !supa || typeof MY_UID === "undefined" || !MY_UID) return;
  try {
    const { count } = await seulementAbonnementsAcceptes(supa.from("follows").select("*", { count: "exact", head: true }).eq("following_id", MY_UID));
    window._followersCount = count || 0;
    var fEl = document.getElementById("mainStatFollowers");
    if (fEl) fEl.textContent = window._followersCount;
  } catch (e) {}
}

// Clic « posts » : sélectionne tous mes profils, onglet Posts, défile vers le contenu
function openMyPostsTab() {
  // Lot UI-8 : « tous mes posts », c'est le neutre « Toutes », pas une
  // sélection de toutes les cartes (qui n'existe plus).
  if (passionsUnifieesActives()) {
    _migrerFiltresPassion();
    state.user.profilePostFilterId = null;
    saveState();
  }
  window.profilesFilterSelection = new Set((state.user.profiles || []).map(function(p){ return p.id; }));
  _persistProfileFilter();
  window.activeProfileTab = "posts";
  window.profileTabSelection = new Set(["posts"]);
  _persistProfileTabs();
  _syncProfileTabButtons();
  renderProfilesScreen();
  // Sous le lot UI-7, #myPosts vit dans l'onglet « Publications » : défiler
  // vers un nœud masqué ne fait rien. On ouvre l'onglet d'abord — inerte dès
  // que le lot est coupé.
  try {
    if (window.PassioUIV7 && typeof window.PassioUIV7.selectProfileTab === "function"
        && document.querySelector('[data-v7-tab="publications"]')) {
      window.PassioUIV7.selectProfileTab("publications");
    }
  } catch (e) {}
  var anchor = document.getElementById("myPosts");
  if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Une ligne de personne (avatar + nom), clic -> ouvre son profil
// LOT-16 (audit UX/UI du 2026-11-10, PRO-C09 / PRO-C10) : une ligne de personne
// est un vrai bouton (rôle, clavier) ; le profil ouvert depuis une LISTE sait
// y revenir (« ← Abonnés »), au lieu de ramener à mon profil.
// 2026-11-13 (Benjamin) : plus de ligne de passions sous le pseudo, ici non plus.
// Chaque ouverture conserve son propre carnet de liaisons (app-07a). Les
// identifiants sont capturés au rendu, sans commande à lire dans les attributs.
function _personRowHTML(id, u, liste, proprio, liens) {
  // 2026-12-01 : la liste d'un AUTRE compte porte son propriétaire dans la
  // source (« liste-abonnes|<uid> »), pour que « ← Abonnés » ramène à SA liste.
  var src = liste ? "liste-" + liste + (proprio ? "|" + proprio : "") : "";
  var uid = String(id);
  var clic = liens ? liens.clic(function () { closeModal(); openUserProfile(uid, src); }) : "";
  return '<div class="personne-ligne" role="button" tabindex="0"' + clic + ' style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--border);border-radius:12px;cursor:pointer;">'
    + '<div style="width:40px;height:40px;border-radius:50%;background:' + avatarBg(u) + ';display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">' + avatarInner(u) + '</div>'
    + '<div style="min-width:0;"><div style="font-weight:700;font-size:14px;color:var(--text);">' + escapeHtml(u.name || 'Utilisateur') + '</div>'
    + '</div></div>';
}
function _peopleEmpty(msg) {
  return '<div style="text-align:center;padding:24px;color:var(--muted);font-size:13px;">' + escapeHtml(msg) + '</div>';
}
function _peopleModal(title, bodyHTML, proprio, liens = _rechLiaisons()) {
  // LOT-16 (PRO-C09) : une seule croix — celle d'`openModal`.
  // Liste d'un autre compte : un retour vers SON profil (openModal remplace le profil).
  var retour = proprio
    ? '<button type="button" class="profil-retour-liste personnes-retour-profil"' + liens.clic(() => openUserProfile(String(proprio))) + '>← Profil</button>'
    : '';
  openModal(retour + '<div class="modal-title">' + escapeHtml(title) + '</div>'
    + '<div id="peopleListBody" style="display:flex;flex-direction:column;gap:8px;margin-top:8px;max-height:60vh;overflow-y:auto;">' + bodyHTML + '</div>');
  liens.lier(document.getElementById("modalContent"));
}
function _estMaListe(uid) {
  return !uid || (typeof MY_UID !== "undefined" && MY_UID && uid === MY_UID);
}
// Lignes de personnes à partir d'identifiants, profils lus en base.
async function _rangeesPersonnes(ids, liste, proprio, liens) {
  const { data: profs, error } = await supa.from("profiles").select("id,username,emoji,color,passions,avatar_url").in("id", ids);
  if (error) throw error;
  var map = {}; (profs || []).forEach(function(p){ map[p.id] = p; });
  return ids.map(function(id){
    var p = map[id] || {};
    var connu = userById(id) || {};
    var u = { name: p.username || connu.name || "Utilisateur", profileEmoji: p.emoji || "👤", avatar: p.color || "#64748b",
      photoUrl: p.avatar_url || connu.photoUrl || null, passions: Array.isArray(p.passions) ? p.passions : (connu.passions || []) };
    return _personRowHTML(id, u, liste, proprio, liens);
  }).join("");
}
// Liste d'un AUTRE compte (abonnés ou abonnements), lue en base. La RLS de
// `follows` (follows_lecture : seulement `accepted`, et `graphe_visible` des
// deux bouts) décide de ce qui sort ; un compte privé que je ne suis pas
// n'ouvre pas sa liste ici non plus.
async function _openListeAutreCompte(uid, sens) {
  var titre = sens === "abonnes" ? "Abonnés" : "Abonnements";
  _peopleModal(titre, '<div style="text-align:center;padding:20px;color:var(--muted);font-size:12px;">Chargement…</div>', uid);
  var body = document.getElementById("peopleListBody");
  var v = window._visited;
  if (v && v.authorId === uid && v.locked) {
    if (body) body.innerHTML = _peopleEmpty("Ce compte est privé : abonne-toi pour voir sa liste.");
    return;
  }
  if (typeof supa === "undefined" || !supa) {
    if (body) body.innerHTML = _peopleEmpty("Liste indisponible pour l'instant.");
    return;
  }
  try {
    var col = sens === "abonnes" ? "following_id" : "follower_id";
    var autre = sens === "abonnes" ? "follower_id" : "following_id";
    const { data: rels, error } = await seulementAbonnementsAcceptes(supa.from("follows").select(autre).eq(col, uid)).limit(500);
    if (error) throw error;
    var ids = (rels || []).map(function(r){ return r[autre]; }).filter(Boolean);
    var vide = sens === "abonnes" ? "Personne ne suit ce compte pour l'instant." : "Ce compte ne suit personne pour l'instant.";
    if (!ids.length) { if (body) body.innerHTML = _peopleEmpty(vide); return; }
    var liens = _rechLiaisons();
    var rows = await _rangeesPersonnes(ids, sens, uid, liens);
    // Une liste ouverte pendant la requête garde son contenu et ses propres commandes.
    if (!body || !body.isConnected) return;
    body.innerHTML = rows || _peopleEmpty(vide);
    liens.lier(body);
  } catch (e) {
    console.warn("[_openListeAutreCompte]", e);
    if (body && body.isConnected) body.innerHTML = _peopleEmpty("Impossible de charger la liste.");
  }
}

// Clic « abonnements » : liste des gens que je suis (vraie donnée locale),
// ou — avec un identifiant — la liste d'un autre compte (2026-12-01).
function openFollowingList(uid) {
  if (!_estMaListe(uid)) return _openListeAutreCompte(uid, "abonnements");
  var ids = state.user.following || [];
  var liens = _rechLiaisons();
  var rows = ids.map(function(id){
    var u = userById(id) || { name: "Utilisateur", profileEmoji: "👤", avatar: "#64748b" };
    return _personRowHTML(id, u, "abonnements", null, liens);
  }).join("");
  _peopleModal("Abonnements", ids.length ? rows : _peopleEmpty("Tu ne suis personne pour l'instant."), null, liens);
}

// Clic « abonnés » : liste réelle depuis Supabase (follows + profiles)
async function openFollowersList(uid) {
  if (!_estMaListe(uid)) return _openListeAutreCompte(uid, "abonnes");
  _peopleModal("Abonnés", '<div style="text-align:center;padding:20px;color:var(--muted);font-size:12px;">Chargement…</div>');
  var body = document.getElementById("peopleListBody");
  if (typeof supa === "undefined" || !supa || typeof MY_UID === "undefined" || !MY_UID) {
    if (body) body.innerHTML = _peopleEmpty("Connecte-toi pour voir tes abonnés.");
    return;
  }
  try {
    const { data: rels } = await seulementAbonnementsAcceptes(supa.from("follows").select("follower_id").eq("following_id", MY_UID));
    var ids = (rels || []).map(function(r){ return r.follower_id; }).filter(Boolean);
    if (!ids.length) { if (body) body.innerHTML = _peopleEmpty("Personne ne te suit encore."); return; }
    // LOT-16 (PRO-C09) : la photo et les passions, comme dans « Abonnements ».
    var liens = _rechLiaisons();
    var rows = await _rangeesPersonnes(ids, "abonnes", null, liens);
    if (!body || !body.isConnected) return;
    body.innerHTML = rows || _peopleEmpty("Personne ne te suit encore.");
    liens.lier(body);
  } catch (e) {
    if (body) body.innerHTML = _peopleEmpty("Impossible de charger les abonnés.");
  }
}

// Onglets de contenu : MULTI-SÉLECTION (union des types cochés).
// L'ordre fait foi pour l'affichage et la persistance.
// ⚠️ « carnets » a quitté cette liste avec la fonctionnalité Carnet de voyage
// (§6). Son bouton est retiré du balisage, son prédicat aussi : un sous-filtre
// qui ne peut plus rien montrer est un contrôle mort.
// ⚠️ « audio » PREND SA PLACE le 2026-08-31, sur demande de Benjamin (« supprime
// le carnet dans les choix de contenu, ça ne fait plus partie de l'app, et mets
// audio / podcast à la place — sur tous les profils, le mien compris »). Le
// format existe depuis toujours côté publication (`studioType === "audio"` →
// `post.type = "audio"`, cf. `publishPost`) et se rend déjà dans la carte
// (app-02) : il n'avait simplement jamais eu de sous-filtre pour le retrouver.
var PROFILE_TAB_KEYS = ["posts", "photos", "videos", "bobines", "audio"];

// Prédicats par type. « posts » = tout (l'onglet historique, non filtrant) : le
// cocher avec d'autres donne donc l'union complète, ce qui reste cohérent.
var PROFILE_TAB_PRED = {
  posts:   function(p) { return true; },
  photos:  function(p) { return !p.isReel && (p.type === "photo" || p.image); },
  videos:  function(p) { return p.type === "video" && !p.isReel; },
  bobines: function(p) { return !!p.isReel; },
  // Une bobine n'est jamais un podcast : `isReel` prime, comme pour photos/vidéos.
  audio:   function(p) { return !p.isReel && (p.type === "audio" || !!p.audio); },
};

// Sélection courante (Set), restaurée depuis l'état, repli sur « posts ».
function _profileTabSel() {
  if (!window.profileTabSelection) {
    var saved = ((state.user || {}).contentTabIds) || [];
    var valid = saved.filter(function(k){ return PROFILE_TAB_KEYS.indexOf(k) !== -1; });
    window.profileTabSelection = new Set(valid.length ? valid : ["posts"]);
  }
  return window.profileTabSelection;
}

// Compat : anciens appelants qui voulaient UN onglet → le premier coché.
function _activeProfileTab() {
  var sel = _profileTabSel();
  for (var i = 0; i < PROFILE_TAB_KEYS.length; i++) {
    if (sel.has(PROFILE_TAB_KEYS[i])) return PROFILE_TAB_KEYS[i];
  }
  return "posts";
}

function _persistProfileTabs() {
  try {
    if (!state.user) return;
    state.user.contentTabIds = [...(_profileTabSel())];
    saveState();
  } catch (e) {}
}

// Reflète la sélection sur les boutons (classe + aria-pressed).
function _syncProfileTabButtons() {
  var sel = _profileTabSel();
  // Scopé à MON écran profil : la vue « profil visité » (app-04) a ses propres
  // onglets .profile-tab dans #visitedTabs, avec leur propre sélection.
  document.querySelectorAll("#screen-profiles .profile-tab").forEach(function(b){
    var k = b.getAttribute("data-tab");
    var on = !!k && sel.has(k);
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

// Activités de MON profil : celles que j'organise et celles où j'ai répondu
// (« je viens », « peut-être », liste d'attente). Les à-venir d'abord, du plus
// proche au plus lointain, puis les passées de la plus récente à la plus
// ancienne — l'écran de profil sert d'abord à retrouver ce qui arrive.
// Aucun moteur nouveau : `allEvents`, `_isMyEvent` et `myRsvp` sont ceux d'IRL.
// La lecture privée est propre au compte et à cette ouverture de l'onglet.
// Une invitation retirée ne doit pas revenir depuis le catalogue en cache.
let lecturePriveesProfil = null;
async function relirePriveesProfil() {
  const lecture = { etat: state, compte: MY_UID, ids: new Set() };
  lecturePriveesProfil = lecture;
  const box = document.getElementById("profileEvents");
  if (!box) return;
  _peindreActivitesProfil(box);
  if (!window._supaReal || !_compteAuthReel()) return;
  try {
    const evs = await supaLoadEvents(null, null, true, null, true);
    if (lecture !== lecturePriveesProfil || state !== lecture.etat || MY_UID !== lecture.compte) return;
    fusionnerEvenementsServeur(evs);
    lecture.ids = new Set(evs.filter(activiteEstPrivee).map(e => e.id));
    _peindreActivitesProfil(box);
  } catch (e) {
    if (typeof diagLog === "function") diagLog("profil_activites_privees " + (e && e.message));
  }
}

function _myProfileEvents(limit) {
  var out = [];
  try {
    var tous = (typeof allEvents === "function") ? allEvents() : [];
    out = tous.filter(function (e) {
      if (!e) return false;
      // Terminée : seulement si j'y étais (2026-12-16, `_etaisPresentActivite`).
      if (typeof activiteTermineeMasqueePourMoi === "function" && activiteTermineeMasqueePourMoi(e)) return false;
      var mien = (typeof _isMyEvent === "function") ? _isMyEvent(e) : false;
      var rep = (typeof myRsvp === "function") ? myRsvp(e.id) : null;
      if (activiteEstPrivee(e) && !mien) {
        return rep !== "declined" && lecturePriveesProfil && lecturePriveesProfil.etat === state
          && lecturePriveesProfil.compte === MY_UID && lecturePriveesProfil.ids.has(e.id);
      }
      return mien || (rep && rep !== "declined");
    });
  } catch (e) {
    // ⚠️ Jamais muet : un `catch` large sur un chemin d'affichage a déjà masqué
    // un ReferenceError six jours dans ce dépôt (fiche « catch large »).
    if (typeof diagLog === "function") diagLog("profil_activites " + (e && e.message));
    else if (window.console && console.error) console.error("[profil] activités :", e);
    return [];
  }
  // Lot UI-8 : filtre à choix unique de l'onglet « Activités ». Aucun moteur IRL
  // parallèle — on ne fait que restreindre la liste déjà produite par `allEvents`,
  // `_isMyEvent` et `myRsvp`. `limit === 9999` est l'appel de COMPTAGE des cartes
  // de passion : il ne doit jamais être restreint par le filtre d'affichage.
  if (limit !== 9999 && typeof passionsUnifieesActives === "function" && passionsUnifieesActives()) {
    try {
      out = out.filter(function (e) { return activiteEstPrivee(e) || _evtDansFiltreProfil(e); });
    } catch (x) {}
  }
  var maintenant = Date.now();
  out.sort(function (a, b) {
    var fa = a.date >= maintenant, fb = b.date >= maintenant;
    if (fa !== fb) return fa ? -1 : 1;
    return fa ? (a.date - b.date) : (b.date - a.date);
  });
  return out.slice(0, limit || 4);
}

// Une ligne = miniature + titre + « date · ville ». Tout contenu d'activité
// passe par escapeHtml (titre, ville), l'identifiant par escapeJsArg (argument
// JS d'un onclick) et la couverture par safeUrlAttr (URL posée par autrui).
function _peindreActivitesProfil(box) {
  const liens = _rechLiaisons();
  box.innerHTML = _myProfileEventsHTML(liens);
  liens.lier(box);
}

function _myProfileEventsHTML(liens) {
  var evs = _myProfileEvents(passionsUnifieesActives() ? 8 : 4);
  if (!evs.length) {
    var _f = "";
    try { if (passionsUnifieesActives()) _f = _libelleFiltreProfil(); } catch (x) {}
    var _msg = _f
      ? "Aucune activité en " + _f + " pour l'instant — décoche cette passion ou propose une sortie depuis « Rencontrer »."
      : "Aucune activité pour le moment — rejoins ou propose une sortie depuis « Rencontrer ».";
    return '<div style="font-size:12px;color:var(--muted);padding:10px;">' + escapeHtml(_msg) + '</div>';
  }
  return evs.map(function (e) {
    var emoji = e.emoji || "📍";
    try {
      if (!e.emoji && typeof passionById === "function") emoji = (passionById(e.passion) || {}).emoji || "📍";
    } catch (x) {}
    var vignette = e.coverUrl
      ? '<img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(urlMediaDirecte(e.coverUrl)) + '="' + safeUrlAttr(urlMediaDirecte(e.coverUrl)) + '" alt="" '
        + 'style="width:100%;height:100%;object-fit:cover;display:block;" '
        + liens.erreur(_rechMasquerImage) + '/>'
      : '<span style="font-size:20px;">' + escapeHtml(String(emoji)) + '</span>';
    var quand = "";
    try {
      quand = new Date(e.date).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
    } catch (x) {}
    var bas = [quand, e.city ? String(e.city) : ""].filter(Boolean).join(" · ");
    var role = ((typeof _isMyEvent === "function") && _isMyEvent(e)) ? "Tu organises" : "";
    if (!role && activiteEstPrivee(e) && !myRsvp(e.id)) role = "Sur invitation";
    var id = String(e.id);
    return '<div data-profile-event="' + escapeHtml(String(e.id)) + '" '
      + 'role="button" tabindex="0"' + liens.clic(() => openEventDetails(id)) + ' '
      + 'style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--bg-card);'
      + 'border:1px solid var(--border);border-radius:12px;margin-bottom:6px;cursor:pointer;">'
      + '<div style="width:44px;height:44px;flex:0 0 44px;border-radius:10px;overflow:hidden;'
      + 'background:var(--bg-tint);display:grid;place-items:center;">' + vignette + '</div>'
      + '<div style="flex:1;min-width:0;">'
      + '<div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
      + escapeHtml(e.title || "Activité") + '</div>'
      + '<div style="font-size:12px;color:var(--muted);">' + escapeHtml(bas) + '</div>'
      + '</div>'
      + (role ? '<span style="font-size:10px;color:var(--muted);white-space:nowrap;">' + role + '</span>' : '')
      + '</div>';
  }).join("");
}

// ══════════════════════════════════════════════════════════════════════════
// MES PUBLICATIONS ET MES PASSIONS NE DISPARAISSENT JAMAIS (2026-11-14)
// ──────────────────────────────────────────────────────────────────────────
// Défaut vécu par Benjamin : publier « soirée trkl a la maisons » en Course à
// pied depuis l'ordinateur, fermer, rouvrir — la passion et le post avaient
// disparu du profil. Le post était BIEN en base ; c'est l'appareil qui l'avait
// perdu : ① l'onglet « Publications » ne lisait que `state.userPosts`, une
// copie locale que l'état serveur remplaçait à la réouverture ; ② la passion,
// réactivée ici, avait été re-archivée par un blob serveur plus ancien.
//
// La règle : la table `posts` est la vérité de MES publications, et une passion
// dans laquelle j'ai publié APRÈS l'avoir archivée est une passion que j'ai
// reprise. Rien n'est jamais supprimé ni masqué sans un geste de l'utilisateur.
window._mesPublicationsServeur = window._mesPublicationsServeur || [];

// Toutes mes publications connues de l'appareil : copie locale + relecture
// serveur dédiée + celles du fil. Dédoublonnées par id, pierres tombales exclues.
function mesPublicationsConnues() {
  var moi = (typeof MY_UID !== "undefined") ? MY_UID : null;
  var vus = Object.create(null);
  var out = [];
  function prendre(p, exigerAuteur) {
    if (!p || !p.id || vus[p.id]) return;
    if (exigerAuteur && (!moi || p.authorId !== moi)) return;
    try { if (typeof postSupprime === "function" && postSupprime(p.id)) return; } catch (e) {}
    vus[p.id] = 1;
    out.push(p);
  }
  (state.userPosts || []).forEach(function (p) { prendre(p, false); });
  (window._mesPublicationsServeur || []).forEach(function (p) { prendre(p, true); });
  (state.supabasePosts || []).forEach(function (p) { prendre(p, true); });
  return out;
}

// Une passion ARCHIVÉE dans laquelle j'ai publié APRÈS son archivage revient,
// en silence et sans consommer de changement : publier dedans EST le geste de
// la reprendre (le Studio refuse de publier dans une passion archivée, donc
// elle était vivante à ce moment-là — c'est la synchronisation qui l'a perdue).
// Un archivage postérieur à ma dernière publication reste, lui, respecté.
function reactiverPassionsPubliees() {
  if (!state || !state.user || !Array.isArray(state.user.profiles)) return 0;
  var derniere = Object.create(null);   // passion → date de ma dernière publication
  mesPublicationsConnues().forEach(function (p) {
    if (!p || !p.passion) return;
    var t = Number(p.createdAt) || 0;
    if (t > (derniere[p.passion] || 0)) derniere[p.passion] = t;
  });
  var reprises = [];
  state.user.profiles.forEach(function (pr) {
    if (!pr || !pr.archived || !pr.passion) return;
    var t = derniere[pr.passion];
    if (!t || t <= (Number(pr.archivedAt) || 0)) return;
    // Une passion « vivante » de même identifiant existe déjà : rien à reprendre.
    if (state.user.profiles.some(function (x) { return x && x !== pr && x.passion === pr.passion && !x.archived; })) return;
    pr.archived = false;
    delete pr.archivedAt;
    delete pr._parDefaut;
    pr.restoredAt = t;
    reprises.push(pr.passion);
  });
  if (!reprises.length) return 0;
  reprises.forEach(function (id) { try { ajouterPassionAuFil(id); } catch (e) {} });
  try { saveState(); } catch (e) {}
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch (e) {} }
  try { if (typeof diagLog === "function") diagLog("passions_reprises_par_publication " + reprises.join(",")); } catch (e) {}
  return reprises.length;
}

// Relit MES publications dans la table `posts` (60 dernières) et repeint le
// profil. Lecture « de moi » : réservée à un compte réel (un visiteur n'a rien).
var _rapatriementEnCours = null;
function rapatrierMesPublications() {
  if (_rapatriementEnCours) return _rapatriementEnCours;
  _rapatriementEnCours = (async function () {
    try {
      if (!window._supaReal || typeof supaLoadPosts !== "function") return 0;
      if (typeof _uidEstUnCompte === "function" && !_uidEstUnCompte()) return 0;
      var moi = MY_UID;
      var lus = await supaLoadPosts(0, moi);
      if (moi !== MY_UID) return 0;                       // le compte a changé pendant la lecture
      window._mesPublicationsServeur = (lus || []).filter(function (p) { return p && p.authorId === moi; });
      var reprises = reactiverPassionsPubliees();
      try {
        var ecran = document.getElementById("screen-profiles");
        if (ecran && ecran.classList.contains("active")) {
          if (reprises && typeof renderProfilesScreen === "function") renderProfilesScreen();
          else renderProfileContent();
        }
        if (reprises && typeof renderProfileStrip === "function") renderProfileStrip();
      } catch (e) { if (typeof diagLog === "function") diagLog("rapatrier_publications_rendu " + (e && e.message)); }
      return window._mesPublicationsServeur.length;
    } catch (e) {
      if (typeof diagLog === "function") diagLog("rapatrier_publications " + (e && e.message));
      return 0;
    } finally { _rapatriementEnCours = null; }
  })();
  return _rapatriementEnCours;
}

// Rend la zone #myPosts selon l'onglet actif ET la multi-sélection de profils.
// Sélection vide => invite à sélectionner (pas de fallback profil actif).
function renderProfileContent() {
  var myPostsDiv = document.getElementById("myPosts");
  if (!myPostsDiv) return;
  // ⚠️ AUCUNE PASSION COCHÉE = AUCUN FILTRE, donc TOUT s'affiche.
  //
  // Ce n'était pas le cas, et le défaut était double. ① « Réinitialiser » —
  // le seul mot que porte cette ligne — appelle `clearProfilesFilter()`, qui
  // VIDAIT l'écran au lieu de retirer le filtre : une remise à zéro qui efface
  // le contenu ne remet rien à zéro. ② Un compte neuf n'a pas encore de
  // `profileFilterIds` : il arrivait donc sur « Sélectionne un profil passion »
  // et ne voyait AUCUNE de ses publications, sans avoir rien filtré.
  //
  // La règle appliquée ici est celle que ce fichier énonce déjà quinze lignes
  // plus bas pour les types de contenu — « Aucune icône cochée = AUCUN filtre :
  // on affiche tout (et non un état vide) ». Les deux rangées vivent sur le même
  // écran ; elles se contredisaient.
  // ⚠️ Les carnets (§6) sont retirés de l'affichage, y compris sur MON profil.
  // `allFeedPosts` les exclut déjà pour le fil, mais cette liste-ci lit
  // `state.userPosts` en direct : sans ce filtre, un carnet ancien s'y
  // afficherait avec un `onclick` vers un viewer qui n'existe plus.
  // ⚠️ `mesPublicationsConnues()` ET NON `state.userPosts` SEUL (2026-11-14) :
  // la copie locale peut avoir perdu un post que la base, elle, a gardé.
  // Un souvenir de sortie ne vit que dans l'album de la fiche (2026-12-16).
  var mine = mesPublicationsConnues().filter(function (p) { return p && p.type !== "vlog" && !estSouvenirSortie(p); });
  mine.sort(function (a, b) { return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0); });

  if (passionsUnifieesActives()) {
    // ── LOT UI-8 : le filtre de contenu vit ICI, dans « Publications », et il
    // est à choix UNIQUE. « Toutes » (aucun filtre) est le neutre. Les anciennes
    // publications qui n'ont qu'une passion OU qu'un profileId restent
    // atteignables : l'appariement est le même que celui de la multisélection
    // historique (`_postDeLaPassion`).
    mine = mine.filter(function (p) { return _postDansFiltreProfil(p); });
  } else {
    var sel = window.profilesFilterSelection || new Set();

    // Filtrage cohérent : un profil sélectionné = sa passion. On matche STRICTEMENT
    // par PASSION (donnée fiable, figée à la création). Le profileId ne sert QUE de
    // repli pour un post sans passion. Matcher aussi par profileId (comme avant)
    // faisait fuiter un post « photo » publié pendant que le profil « musique » était
    // actif (profileId=musique) DANS le profil musique, et le double-comptait.
    if (sel.size > 0) {
      var selProfiles = (state.user.profiles || []).filter(function(pr){ return sel.has(pr.id); });
      var selPassions = new Set(selProfiles.map(function(pr){ return pr.passion; }));
      mine = mine.filter(function(p){ return selPassions.has(p.passion) || (!p.passion && sel.has(p.profileId)); });
    }
  }

  // Multi-sélection des types : union des prédicats cochés.
  var tabSel = _profileTabSel();
  var tabKeys = PROFILE_TAB_KEYS.filter(function(k){ return tabSel.has(k); });
  // Aucune icône cochée = AUCUN filtre : on affiche tout (et non un état vide).
  var tab = tabKeys.length === 1 ? tabKeys[0] : null; // null = vue mixte / non filtrée
  if (tabKeys.length) {
    mine = mine.filter(function(p){
      return tabKeys.some(function(k){ return PROFILE_TAB_PRED[k](p); });
    });
  }

  // État vide guidé — même format que l'état vide des bobines (emoji + titre +
  // texte + bouton primaire), CTA direct vers le Studio. On reste sur la classe
  // inline `.empty` (et non `.reels-empty`, qui est en position:absolute pour le
  // viewer plein écran des bobines et casserait la mise en page ici).
  // Lot UI-8 : quand un filtre de passion est posé, l'état vide doit dire que
  // c'est LUI qui vide l'écran — sinon il affirme « tu n'as rien publié » à
  // quelqu'un qui a publié ailleurs.
  var _filtreNom = "";
  try {
    if (passionsUnifieesActives()) {
      _filtreNom = _libelleFiltreProfil();
    }
  } catch (e) { _v8Echec("etat_vide", e); }

  var liens = _rechLiaisons();
  function guidedEmpty(emoji, title, text) {
    if (_filtreNom) {
      title = "Rien en " + _filtreNom;
      // LOT-16 (PRO-C11) : aucun bouton ne s'appelle « Toutes » — on nomme le geste réel.
      text = "Touche de nouveau la bulle « " + _filtreNom + " » pour revoir tout ce que tu as publié, ou crée dans cette passion.";
    }
    return '<div class="empty">'
      + '<div class="empty-icon">'+emoji+'</div>'
      + '<div class="empty-title">'+title+'</div>'
      + '<div class="empty-text">'+text+'</div>'
      + '<button class="btn primary"' + liens.clic(() => goTo("studio")) + '>Créer une publication</button>'
      + '</div>';
  }

  if (tab==="photos") {
    var photos = mine.filter(function(p){return !p.isReel && (p.type==="photo"||p.image);});
    myPostsDiv.innerHTML = photos.length ? '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">'+photos.map(function(p){var src=p.image?passioThumb(passioMediaProteges.route(p.image,{type:"posts",id:p.id}), 360):"";if(!src)return '<div style="aspect-ratio:1;border-radius:8px;background:linear-gradient(135deg,rgba(139,92,246,.28),rgba(28,25,56,.9));"></div>';return '<div style="aspect-ratio:1;border-radius:8px;overflow:hidden;"><img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(src) + '="' + safeUrlAttr(src) + '" style="width:100%;height:100%;object-fit:cover;"/></div>';}).join("")+'</div>' : guidedEmpty("📷","Ajoute ta première photo","Un cliché de ton univers, ton atelier, ton travail en cours.");
  } else if (tab==="videos") {
    // Vidéos « classiques » : on exclut les bobines (elles ont leur propre onglet).
    var videos = mine.filter(function(p){return p.type==="video" && !p.isReel;});
    myPostsDiv.innerHTML = videos.length ? videos.map(function(p){return renderPostHTML(Object.assign({},p,{_source:"me"}));}).join("") : guidedEmpty("🎬","Publie ta première vidéo","Montre ton geste, ton processus en mouvement.");
  } else if (tab==="bobines") {
    var bobines = mine.filter(function(p){return p.isReel;});
    myPostsDiv.innerHTML = bobines.length
      ? '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">'+bobines.map(function(p){
          p=passioMediaProteges.contextualiser(p,{type:"posts",id:p.id});
          var poster = p.image || p.poster || "";
          var thumb = miniatureVideoPubliqueHTML(poster, p.video);
          var id = String(p.id);
          return '<div role="button" tabindex="0"' + liens.clic(() => openReelById(id)) + ' style="aspect-ratio:9/16;border-radius:8px;overflow:hidden;position:relative;cursor:pointer;">'+thumb+'<span style="position:absolute;left:6px;bottom:6px;font-size:14px;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.6));">🎞️</span></div>';
        }).join("")+'</div>'
      // ⚠️ `emptyBlock` n'a jamais existé → ReferenceError en prod (8× le 20/07)
      // pour tout profil sans bobine ouvrant cet onglet. guidedEmpty est le
      // même état vide que les autres onglets.
      : guidedEmpty("🎞️","Aucune bobine","Filme un moment de ta passion en format vertical.");
  } else {
    // État vide guidé : au lieu d'un simple « rien publié », on invite à créer
    // (raccourci direct vers le Studio), au même format que l'état vide des bobines.
    myPostsDiv.innerHTML = mine.length
      ? mine.map(function(p){return renderPostHTML(Object.assign({},p,{_source:"me"}));}).join("")
      : guidedEmpty("🎨","Publie ta première création","Montre ton processus, pas juste le résultat.");
  }
  // Réponses dépliables des aperçus de commentaires (app-04).
  liens.lier(myPostsDiv);
  if (typeof _lierCartesFil === "function") _lierCartesFil(myPostsDiv);
}

// ── La rangée de formats (Tout · Photos · Vidéos · Bobines · Audio) est
// TOUJOURS peinte sur mon profil (2026-11-14, demande de Benjamin : « je ne
// vois plus les onglets photo / vidéo à cocher »). Le masquage « tant qu'elle
// ne filtre rien » (fiche 31 ⑨) est retiré : un compte sans média la croyait
// disparue. Ne pas la remasquer selon le contenu.

// Bascule un format dans une sélection (pure, partagée avec le profil visité).
// Multi-sélection : chaque format se coche/décoche, l'affichage est l'UNION.
// « Tout » (`posts`) est EXCLUSIF : le toucher vide les formats, et cocher un
// format le retire — Tout ∪ Photos ne filtrait rien (PRO-C04, LOT-16). Une
// sélection vidée retombe sur `vide` ("posts" pour mon profil, "" pour le
// profil visité, où rien de coché = tout).
function _basculerFormat(sel, tab, vide) {
  var res = new Set(sel);
  res.delete("posts");
  if (tab === "posts") res.clear();
  else if (res.has(tab)) res.delete(tab);
  else res.add(tab);
  if (!res.size && vide) res.add(vide);
  return res;
}

// Bascule un type de contenu (multi-sélection) : re-toucher une icône la décoche.
function switchProfileTab(tab, btn) {
  if (PROFILE_TAB_KEYS.indexOf(tab) === -1) return;
  var sel = _profileTabSel();
  var nouv = _basculerFormat(sel, tab, "posts");
  sel.clear();
  nouv.forEach(function (k) { sel.add(k); });
  window.activeProfileTab = _activeProfileTab(); // compat
  _persistProfileTabs();
  _syncProfileTabButtons();
  renderProfileContent();
}

// Upload une photo de profil/couverture vers Supabase Storage puis pousse l'URL
// dans la table `profiles` (via supaUpsertProfile) → visible par TOUS les autres
// comptes. Affichage optimistic en base64 d'abord, remplacé par l'URL Storage.
// `field` = "avatarPhoto" | "coverPhoto" ; `folder` = dossier Storage.
async function _syncProfilePhoto(field, folder, dataUrl) {
  if (!state.user.general) state.user.general = {};
  // 1) Optimistic : affiche tout de suite la photo locale (base64).
  state.user.general[field] = dataUrl;
  saveState();
  renderMainProfile();
  // 2) Upload Storage → URL durable (sinon le base64 ne quitte jamais l'appareil).
  try {
    if (typeof supaUploadMedia === "function" && typeof MY_UID !== "undefined" && MY_UID) {
      const key = field + "_" + MY_UID + "_" + Date.now();
      // Version légère (2026-11-09) : l'avatar et la couverture s'affichent sans
      // transformation d'image — quota de 100 images d'origine/mois en Pro.
      const url = await supaUploadMedia(key, folder, dataUrl, "photo", { legere: true });
      if (url && /^https?:\/\//.test(url)) {
        state.user.general[field] = url; // remplace le base64 par l'URL partageable
        saveState();
        renderMainProfile();
      }
    }
    // 3) Pousse l'URL — et ELLE SEULE. Republier le profil complet ici, c'était
    // réécrire pseudo, bio et confidentialité depuis l'état local à chaque
    // changement de photo (P0 confidentialité du 2026-08-31).
    // `field` vaut "avatarPhoto" ou "coverPhoto" ; la colonne correspondante est
    // `avatar_url` / `cover_url`, et on ne publie qu'une URL Storage.
    const _col = (field === "avatarPhoto") ? "avatar_url" : (field === "coverPhoto" ? "cover_url" : null);
    const _val = state.user.general[field];
    if (_col && typeof _val === "string" && /^https?:\/\//.test(_val) && typeof supaSavePublicProfile === "function") {
      await supaSavePublicProfile({ [_col]: _val });
    } else if (typeof supaEnsureProfileExists === "function") {
      await supaEnsureProfileExists();   // la ligne doit exister, rien de plus
    }
    // LOT-16 (PRO-C18) : avec un compte, la photo n'est « mise à jour » que si
    // elle est PARTIE (URL Storage) ; sinon on le dit, au lieu d'un succès annoncé
    // avant l'envoi et d'un échec avalé.
    if (window._supaReal && typeof MY_UID !== "undefined" && MY_UID && !(typeof _val === "string" && /^https?:\/\//.test(_val))) {
      toast("La photo n'a pas pu être envoyée — elle reste sur cet appareil. Réessaie.", "warning");
      return false;
    }
    return true;
  } catch (e) {
    console.warn("Sync photo profil échouée:", e && e.message);
    try { toast("La photo n'a pas pu être envoyée — réessaie.", "warning"); } catch (_e) {}
    return false;
  }
}

// ════════════════════════════════════════════════════════════════════════
// RECADREUR DE PHOTO (vanilla, sans dépendance) — utilisé pour l'avatar, la
// couverture et les photos de profil passion. Glisser pour déplacer, molette /
// pince / curseur pour zoomer ; exporte un JPEG recadré à la bonne résolution.
// passioOpenCropper(src, {aspect,outW,outH,round,title}) → Promise<dataUrl>.
// ════════════════════════════════════════════════════════════════════════
function passioOpenCropper(src, opts) {
  opts = opts || {};
  var aspect = opts.aspect || 1;
  var outW = opts.outW || 480;
  var outH = opts.outH || Math.round(outW / aspect);
  var round = !!opts.round;
  var title = opts.title || "Recadrer la photo";
  return new Promise(function(resolve, reject) {
    var VW = Math.min((window.innerWidth || 360) - 48, 360);
    var VH = Math.round(VW / aspect);
    var ov = document.createElement("div");
    ov.className = "passio-cropper-ov";
    // LOT-10 (audit UX/UI du 2026-11-10, PRO-C02) : 10050 et non 6000. Ouvert depuis
    // « Modifier le profil » (modale à 10001), le recadreur s'ouvrait DESSOUS : après
    // le choix de la photo, rien ne bougeait. Au-dessus des modales, sous les
    // feuilles de confirmation (100005) et les toasts (100010).
    ov.style.cssText = "position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;";
    ov.innerHTML =
      '<div style="color:#fff;font-weight:800;font-size:16px;margin-bottom:14px;text-align:center;">' + escapeHtml(title) + '</div>'
      + '<div id="pcropView" style="position:relative;width:' + VW + 'px;height:' + VH + 'px;overflow:hidden;border-radius:' + (round ? "50%" : "14px") + ';touch-action:none;background:#000;box-shadow:0 0 0 2px rgba(255,255,255,0.9);cursor:grab;">'
      + '<img id="pcropImg" alt="" draggable="false" style="position:absolute;left:0;top:0;user-select:none;-webkit-user-drag:none;max-width:none;"/>'
      + '<div class="pcrop-grid" style="position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,0.35) 1px,transparent 1px),linear-gradient(rgba(255,255,255,0.35) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.35) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.35) 1px,transparent 1px);background-position:0 33.33%,0 66.66%,33.33% 0,66.66% 0;background-size:100% 1px,100% 1px,1px 100%,1px 100%;background-repeat:no-repeat;"></div>'
      + '</div>'
      + '<div style="display:flex;align-items:center;gap:10px;width:' + VW + 'px;margin-top:16px;">'
      + '<span style="display:inline-flex;"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" aria-hidden=\"true\" style=\"width:14px;height:14px;color:var(--muted);display:block;\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M20 20 L16.4 16.4\"/></svg></span>'
      + '<input id="pcropZoom" type="range" min="1" max="4" step="0.01" value="1" style="flex:1;accent-color:var(--accent);"/>'
      + '</div>'
      + '<div style="display:flex;gap:10px;margin-top:18px;width:' + VW + 'px;">'
      + '<button class="btn ghost" id="pcropCancel" style="flex:1;background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.25);">Annuler</button>'
      + '<button class="btn primary" id="pcropOk" style="flex:1;">Valider</button>'
      + '</div>'
      + '<div style="color:rgba(255,255,255,0.6);font-size:11px;margin-top:10px;text-align:center;">Glisse pour déplacer · pince ou molette pour zoomer</div>';
    document.body.appendChild(ov);

    var img = ov.querySelector("#pcropImg");
    var view = ov.querySelector("#pcropView");
    var zoomEl = ov.querySelector("#pcropZoom");
    var NW = 0, NH = 0, baseScale = 1, zoom = 1, ox = 0, oy = 0;

    function clamp() {
      var dispW = NW * baseScale * zoom, dispH = NH * baseScale * zoom;
      ox = Math.min(0, Math.max(VW - dispW, ox));
      oy = Math.min(0, Math.max(VH - dispH, oy));
    }
    function apply() {
      clamp();
      img.style.width = (NW * baseScale * zoom) + "px";
      img.style.height = (NH * baseScale * zoom) + "px";
      img.style.left = ox + "px";
      img.style.top = oy + "px";
    }
    function zoomTo(nz, cx, cy) {
      nz = Math.min(4, Math.max(1, nz));
      var k = nz / zoom;
      ox = cx - (cx - ox) * k; oy = cy - (cy - oy) * k;
      zoom = nz; zoomEl.value = zoom; apply();
    }
    img.onload = function() {
      NW = img.naturalWidth || 1; NH = img.naturalHeight || 1;
      baseScale = Math.max(VW / NW, VH / NH);
      zoom = 1;
      ox = (VW - NW * baseScale) / 2; oy = (VH - NH * baseScale) / 2;
      apply();
    };
    img.onerror = function() { ov.remove(); reject(new Error("img load failed")); };
    if(!passioMediaProteges.poserImage(img,src))img.src=src;

    zoomEl.addEventListener("input", function() { zoomTo(parseFloat(zoomEl.value), VW / 2, VH / 2); });
    view.addEventListener("wheel", function(e) {
      e.preventDefault();
      var rect = view.getBoundingClientRect();
      zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 0.92), e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    var pts = {}, pinch = null;
    view.addEventListener("pointerdown", function(e) {
      try { view.setPointerCapture(e.pointerId); } catch (_) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      view.style.cursor = "grabbing";
      if (Object.keys(pts).length === 2) {
        var a = Object.values(pts);
        pinch = { dist: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), zoom: zoom };
      }
    });
    view.addEventListener("pointermove", function(e) {
      if (!pts[e.pointerId]) return;
      var prev = pts[e.pointerId];
      if (Object.keys(pts).length === 2 && pinch) {
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        var a = Object.values(pts);
        var dist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        var rect = view.getBoundingClientRect();
        zoomTo(pinch.zoom * (dist / pinch.dist), (a[0].x + a[1].x) / 2 - rect.left, (a[0].y + a[1].y) / 2 - rect.top);
        return;
      }
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      ox += dx; oy += dy; apply();
    });
    function up(e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; view.style.cursor = "grab"; }
    view.addEventListener("pointerup", up);
    view.addEventListener("pointercancel", up);

    ov.querySelector("#pcropCancel").onclick = function() { ov.remove(); reject(new Error("cancelled")); };
    ov.querySelector("#pcropOk").onclick = function() {
      try {
        var s = baseScale * zoom;
        var c = document.createElement("canvas");
        c.width = outW; c.height = outH;
        var ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, (-ox) / s, (-oy) / s, VW / s, VH / s, 0, 0, outW, outH);
        var out = c.toDataURL("image/jpeg", 0.9);
        ov.remove(); resolve(out);
      } catch (err) { ov.remove(); reject(err); }
    };
  });
}

// Lit le fichier choisi, ouvre le recadreur, renvoie le dataURL recadré.
function _readAndCrop(file, cropOpts) {
  return new Promise(function(resolve, reject) {
    if (!file) { reject(new Error("no file")); return; }
    // LOT-16 (PRO-C18) : une vidéo choisie ne fait plus RIEN en silence.
    if (file.type && !/^image\//i.test(file.type)) {
      try { toast("Ce fichier n'est pas une image — choisis une photo.", "warning"); } catch (e) {}
      reject(new Error("pas une image"));
      return;
    }
    var reader = new FileReader();
    reader.onload = function(e) { passioOpenCropper(e.target.result, cropOpts).then(resolve, reject); };
    reader.onerror = function() { reject(reader.error); };
    reader.readAsDataURL(file);
  });
}

function changeCoverPhoto(event) {
  const file = event.target.files[0];
  if (event.target) event.target.value = "";
  if (!file) { _reopenEditProfileAfterCover(); return; }
  // 3:2 — même ratio que l'affichage .main-profile-cover (agrandi le 2026-07-20) :
  // la photo est visible ENTIÈRE sur le profil, telle que cadrée ici.
  _readAndCrop(file, { aspect: 3 / 2, outW: 1080, outH: 720, round: false, title: "Recadre ta photo de couverture" })
    .then(function(dataUrl) {
      _syncProfilePhoto("coverPhoto", "covers", dataUrl).then(function (ok) { if (ok) toast("Photo de couverture mise à jour", "success"); });
      _reopenEditProfileAfterCover();
    })
    .catch(function() { _reopenEditProfileAfterCover(); });
}

// Rouvre la modale « Mon profil principal » si le changement de couverture a été
// lancé depuis elle (le recadreur l'avait remplacée).
function _reopenEditProfileAfterCover() {
  if (!window._editProfileReopen) return;
  window._editProfileReopen = false;
  setTimeout(function() { if (typeof openEditMainProfile === "function") openEditMainProfile(); }, 220);
}

function changeAvatarPhoto(event) {
  const file = event.target.files[0];
  if (event.target) event.target.value = "";
  if (!file) return;
  _readAndCrop(file, { aspect: 1, outW: 480, outH: 480, round: true, title: "Recadre ta photo de profil" })
    .then(function(dataUrl) {
      _syncProfilePhoto("avatarPhoto", "avatars", dataUrl).then(function (ok) { if (ok) toast("Photo de profil mise à jour", "success"); });
    })
    .catch(function() {});
}

// ── LA PHOTO PARTAGÉE D'UNE PASSION (2026-12-02) ─────────────────────────
// Elle se pose pour TOUT LE MONDE : envoi dans Storage (`passion_photos/<moi>/`),
// puis `definir_photo_passion`, qui vérifie côté serveur le droit (créateur de
// la passion ou éditeur) et la forme de l'URL. L'aperçu est optimiste et
// ANNULÉ si le serveur refuse : `{ error }` est toujours lu (une RPC refusée ne
// lève pas).
async function changerPhotoPartageePassion(passionId, dataUrl) {
  if (!peutChangerPhotoPassion(passionId)) { toast("Seul le créateur de cette passion peut changer sa photo", "error"); return false; }
  if (typeof supa === "undefined" || !supa || !window._supaReal || typeof supaUploadMedia !== "function") {
    toast("Connexion nécessaire pour changer la photo", "error"); return false;
  }
  var avant = (_photosPassionsServeur[passionId] || {}).u || null;
  poserPhotoPassionLocale(passionId, dataUrl);
  var url = null;
  // Un NOM NEUF à chaque changement : réécrire le même chemin gardait l'ancienne
  // image dans les caches (navigateurs, CDN) des autres comptes jusqu'à une heure.
  try { url = await supaUploadMedia("passion_" + passionId + "_" + Date.now(), "passion_photos", dataUrl, "photo", { legere: true, cache: "31536000" }); } catch (e) { url = null; }
  if (!url || String(url).indexOf("https://") !== 0) {
    poserPhotoPassionLocale(passionId, avant);
    toast("La photo n'a pas pu être envoyée", "error"); return false;
  }
  var r = null;
  try { r = await supa.rpc("definir_photo_passion", { p_id: passionId, p_url: url }); } catch (e) { r = { error: e }; }
  if (!r || r.error) {
    poserPhotoPassionLocale(passionId, avant);
    // Refusé : le fichier déposé ne sert à personne — on le retire du seau public.
    try {
      var _chemin = decodeURIComponent(String(url).split("/storage/v1/object/public/content/")[1] || "");
      if (_chemin) {
        var _aRetirer = [_chemin];
        var _orig = _chemin.replace(/\.v720\.(webp|jpg|png)$/, "");
        if (_orig !== _chemin) _aRetirer.push(_orig);
        supa.storage.from("content").remove(_aRetirer).catch(function () {});
      }
    } catch (e) {}
    try { diagLog("definir_photo_passion : " + ((r && r.error && (r.error.code || r.error.message)) || "?")); } catch (e) {}
    toast("La photo n'a pas été enregistrée", "error"); return false;
  }
  poserPhotoPassionLocale(passionId, url);
  toast("Photo de la passion mise à jour pour tout le monde", "success");
  return true;
}

function changePassionPhoto(event, profileId) {
  const file = event.target.files[0];
  if (event.target) event.target.value = "";
  if (!file) { _reopenEditPassionAfterPhoto(); return; }
  if (photoPassionPartageeActive()) {
    const profP = state.user.profiles.find(p => p.id === profileId);
    if (!profP) return;
    _readAndCrop(file, { aspect: 1, outW: 480, outH: 480, round: true, title: "Recadre la photo de la passion" })
      .then(function (dataUrl) { _reopenEditPassionAfterPhoto(); return changerPhotoPartageePassion(profP.passion, dataUrl); })
      .catch(function () { _reopenEditPassionAfterPhoto(); });
    return;
  }
  _readAndCrop(file, { aspect: 1, outW: 480, outH: 480, round: true, title: "Recadre la photo de la passion" })
    .then(async function(base64) {
    const prof = state.user.profiles.find(p => p.id === profileId);
    if (!prof) return;
    prof.photo = base64; // cache local immédiat pour l'affichage
    saveState();
    renderProfilesScreen();
    toast("Photo de la passion mise à jour", "success");
    _reopenEditPassionAfterPhoto();
    // Tente un upload vers Storage → stocke l'URL (sync cross-appareil sans base64)
    if (typeof supaUploadMedia === "function" && window._supaReal) {
      try {
        // ⚠️ Signature `(postId, folder, base64, type)` — l'ancien appel
        // `(base64, folder, "photo")` visait une définition supprimée et
        // renvoyait la chaîne "photo" en guise d'URL (photoUrl corrompue).
        // Légère (sans transformation d'image) et cache d'une heure : le chemin
        // est RÉÉCRIT à chaque changement de photo (`upsert`, même clé).
        const url = await supaUploadMedia(profileId, "passion_photos", base64, "photo", { legere: true, cache: "3600" });
        // On ne stocke QUE une vraie URL http : le fallback base64 ne doit pas
        // partir dans user_state (payload ~1 Mo max, et _syncableState ne
        // strippe que prof.photo, pas photoUrl).
        if (url && url.indexOf("http") === 0) {
          prof.photoUrl = url;
          saveState();
        }
      } catch(_e) {}
    }
    // Flush immédiat vers user_state (sans attendre le debounce 2500ms).
    if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(_e) {} }
    // La photo d'une passion n'atteint les VISITEURS que par `profiles.passions`,
    // écrit uniquement par `supaSavePassionState` (cf. `savePassionProfile`).
    if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch(_e) {} }
    })
    .catch(function() { _reopenEditPassionAfterPhoto(); });
}

// Photo de FOND d'un profil passion (bandeau derrière la carte). Même chaîne
// que la couverture principale : recadrage 3:2, cache local base64 puis URL
// Storage quand l'upload aboutit (le base64 ne part pas dans user_state).
function changePassionCoverPhoto(event, profileId) {
  const file = event.target.files[0];
  if (event.target) event.target.value = "";
  if (!file) { _reopenEditPassionAfterPhoto(); return; }
  _readAndCrop(file, { aspect: 3 / 2, outW: 1080, outH: 720, round: false, title: "Recadre la photo de fond" })
    .then(async function(base64) {
      const prof = state.user.profiles.find(p => p.id === profileId);
      if (!prof) return;
      prof.coverPhoto = base64; // cache local immédiat
      saveState();
      renderProfilesScreen();
      toast("Photo de fond mise à jour", "success");
      _reopenEditPassionAfterPhoto();
      if (typeof supaUploadMedia === "function" && window._supaReal) {
        try {
          const url = await supaUploadMedia(profileId + "_cover", "passion_covers", base64, "photo", { legere: true, cache: "3600" });
          if (url && url.indexOf("http") === 0) { prof.coverUrl = url; saveState(); }
        } catch(_e) {}
      }
      if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(_e) {} }
      if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch(_e) {} }
    })
    .catch(function() { _reopenEditPassionAfterPhoto(); });
}

// ⋯ MENU D'ÉDITION DES PROFILS (2026-07-20) — remplace le crayon ✏️ par trois
// petits points discrets en haut à droite de la carte (profil principal ET
// cartes de profil passion). Le menu est un popover ancré au bouton ; il se
// ferme au clic extérieur, au scroll, à Escape ou après un choix.
// Préfixe `_profileDots*` pour éviter toute collision de globals (cf. CLAUDE.md).
function _profileDotsClose() {
  const old = document.getElementById("profileDotsMenu");
  if (old) old.remove();
  document.removeEventListener("click", _profileDotsClose, true);
  window.removeEventListener("scroll", _profileDotsClose, true);
  window.removeEventListener("resize", _profileDotsClose, true);
  document.removeEventListener("keydown", _profileDotsKey);
}

function _profileDotsKey(e) {
  if (e.key === "Escape") _profileDotsClose();
}

// items = [{ icon, label, run: function, danger?:true }]
function _profileDotsOpen(ev, items) {
  if (ev) { ev.stopPropagation(); ev.preventDefault(); }
  const btn = ev && ev.currentTarget;
  const already = document.getElementById("profileDotsMenu");
  _profileDotsClose();
  if (already) return; // re-clic sur les ⋯ = fermeture

  const menu = document.createElement("div");
  menu.id = "profileDotsMenu";
  menu.className = "profile-dots-menu";
  menu.setAttribute("role", "menu");
  items.forEach(function(it, i) {
    const b = document.createElement("button");
    b.className = "profile-dots-item" + (it.danger ? " danger" : "");
    b.setAttribute("role", "menuitem");
    // ⚠️ L'icône est OPTIONNELLE depuis le retrait des emojis décoratifs
    // (2026-09-03) : sans cette garde, un `icon` vide rendait quand même le
    // `<span class="profile-dots-ico">` — 20 px de largeur PLUS les 10 px de
    // `gap` de `.profile-dots-item` — et toutes les entrées restaient
    // décalées de 30 px derrière une colonne vide, invisible à la lecture du
    // code comme aux tests de libellé.
    var ico = it.icon ? '<span class="profile-dots-ico">' + escapeHtml(it.icon) + "</span>" : "";
    b.innerHTML = ico + escapeHtml(it.label || "");
    b.onclick = function(e) {
      e.stopPropagation();
      _profileDotsClose();
      try { it.run(); } catch (err) {}
    };
    menu.appendChild(b);
    if (it.sep && i < items.length - 1) {
      const hr = document.createElement("div");
      hr.className = "profile-dots-sep";
      menu.appendChild(hr);
    }
  });
  document.body.appendChild(menu);

  // Ancrage sous le bouton, aligné à droite, borné à la fenêtre.
  const r = btn ? btn.getBoundingClientRect() : { bottom: 60, right: window.innerWidth - 12 };
  const w = menu.offsetWidth || 210;
  let left = Math.min(r.right - w, window.innerWidth - w - 8);
  if (left < 8) left = 8;
  let top = r.bottom + 6;
  const h = menu.offsetHeight || 160;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
  menu.style.left = left + "px";
  menu.style.top  = top + "px";

  setTimeout(function() {
    document.addEventListener("click", _profileDotsClose, true);
    window.addEventListener("scroll", _profileDotsClose, true);
    window.addEventListener("resize", _profileDotsClose, true);
    document.addEventListener("keydown", _profileDotsKey);
  }, 0);
}

// Menu du PROFIL PRINCIPAL (⋯ en haut à droite de la couverture).
function openMainProfileMenu(ev) {
  _profileDotsOpen(ev, [
    { label: "Modifier le profil", run: function() { openEditMainProfile(); } },
    { label: "Photo de profil", run: function() { const i = document.getElementById("avatarPhotoInput"); if (i) i.click(); } },
    { label: "Photo de couverture", run: function() { const i = document.getElementById("coverPhotoInput"); if (i) i.click(); }, sep: true },
    // ⚠️ LA SEULE PORTE VERS LA GESTION DES PASSIONS depuis la refonte
    // multi-passion : l'onglet « À propos » qui la portait a disparu (§1).
    // Retirer un onglet ne doit jamais emporter la seule commande d'une
    // fonction — ajouter, renommer, illustrer ou archiver une passion passe
    // désormais par ici.
    // ⚠️ LE COMPTE D'ARCHIVES EST ÉCRIT ICI, sur la SEULE porte visible vers la
    // gestion des passions. `#passionArchiveBox` rend la liste en clair, mais
    // elle vit dans `#passionManager`, `hidden` par défaut : après un
    // rechargement, rien à l'écran ne disait qu'on possède encore une passion
    // rangée. C'est la moitié restante du défaut rapporté le 2026-09-02 — la
    // liste existait, mais rien n'invitait à l'ouvrir.
    // ⚠️ « GÉRER mes passions » (demande de Benjamin, 2026-09-03) : le rail de
    // bulles en haut du profil montre DÉJÀ « mes passions ». Cette entrée-ci
    // n'ouvre pas une vue, elle ouvre l'ADMINISTRATION — et c'est désormais le
    // seul endroit d'où l'on ajoute une passion, la bulle « + » ayant quitté le
    // rail pour le panneau. Le verbe est ce qui distingue les deux surfaces.
    { label: "Gérer mes passions" + (function () {
        try {
          var n = (typeof passionsArchivees === "function") ? passionsArchivees().length : 0;
          return n ? " (" + n + " archivée" + (n > 1 ? "s" : "") + ")" : "";
        } catch (e) { return ""; }
      })(), run: function() { if (typeof openPassionManager === "function") openPassionManager(); } },
    // Pages pro (2026-12-17) : club, association, entreprise, artiste — le nom
    // de la structure en principal, « Géré par Prénom Nom » dessous.
    { label: "Mes Pages pro", run: function() { if (window.PassioPages) PassioPages.ouvrirMesPages(); } },
    { label: "Affichage", run: function() { if (typeof openConfigurator === "function") openConfigurator(); }, sep: true },
    // L'invitation avait pour seule porte Paramètres → Support (2026-11-09).
    // `run` est appelé dans le clic même : le partage natif garde son geste.
    { label: "Inviter des amis", run: function() { inviterDesAmis("profil"); } }
  ]);
}

// Menu d'un PROFIL PASSION (⋯ en haut à droite de la carte).
function openPassionProfileMenu(ev, profileId) {
  const p = (state.user.profiles || []).find(x => x.id === profileId);
  if (!p) return;
  const passion = passionById(p.passion);
  // ⚠️ Lot UI-8 : « Supprimer ce profil » effaçait la passion ET TOUS SES POSTS.
  // Elle est remplacée par l'archivage, qui ne retire aucun contenu. La
  // suppression reste le comportement rendu par le kill switch.
  var v8 = passionsUnifieesActives();
  var dernier = v8
    ? { label: "Archiver cette passion", run: function() { confirmArchivePassion(profileId); } }
    : { label: "Supprimer ce profil", danger: true, run: function() { confirmDeleteProfile(profileId, (passion && passion.label) || ""); } };
  _profileDotsOpen(ev, [
    { label: v8 ? "Modifier cette passion" : "Modifier ce profil", run: function() { openEditPassionProfile(profileId); } },
    // La photo de la passion est PARTAGÉE (2026-12-02) : l'entrée n'existe que
    // pour qui peut la changer — le créateur de la passion, ou un éditeur.
    badgePhotoPassionVisible(p.passion) ? { label: v8 ? "Photo de la passion" : "Photo du profil", run: function() { const i = document.getElementById("passionPhoto_" + profileId); if (i) i.click(); } } : null,
    { label: "Photo de fond", run: function() { const i = document.getElementById("passionCover_" + profileId); if (i) i.click(); }, sep: true },
    dernier
  ].filter(Boolean));
}

// ⚠️ PREUVE D'INTERACTION, pas déduction. Le marqueur `privacyChoisi` ne doit
// PAS se déduire de la valeur finale au moment de la soumission : « la case est
// décochée » ne distingue pas « j'ai choisi public » de « je n'y ai pas touché ».
// Seul un `change` sur le contrôle prouve un geste.
function marquerConfidentialiteTouchee() { window._privacyTouched = true; }

function openEditMainProfile() {
  // Remis à zéro à CHAQUE ouverture : un geste d'hier ne prouve pas celui d'aujourd'hui.
  // (`editCoverFromModal` réouvre la modale ; il restaure ce drapeau lui-même.)
  window._privacyTouched = false;
  // ⚠️ HYDRATATION SERVEUR, en arrière-plan. La case est d'abord rendue depuis
  // l'état local (instantané), puis corrigée dès que la base répond — sinon un
  // profil créé PRIVÉ par `ensure` s'afficherait public, et le rendre vraiment
  // public demanderait deux allers-retours au lieu d'un geste.
  // On ne corrige QUE si la personne n'a pas encore touché au contrôle : sinon
  // la case basculerait sous son doigt.
  setTimeout(function () {
    try {
      if (typeof supaHydraterConfidentialite !== "function") return;
      supaHydraterConfidentialite().then(function (v) {
        if (v === null || v === undefined) return;
        if (window._privacyTouched === true) return;
        var el = document.getElementById("editIsPrivate");
        if (el !== confidentialite) return;
        if (el) el.checked = !!v;
      }).catch(function () {});
    } catch (e) {}
  }, 0);
  const g = state.user.general || {};
  const RS_LIST = ["instagram","tiktok","facebook","youtube","twitter","linkedin","snapchat","autre"];
  const links = g.rsLinks || [];

  const liens = _rechLiaisons();
  const html = `
    <div class="modal-handle"></div>
    <div class="modal-title">Modifier mon profil</div>

    <!-- Photo de couverture : unique point d'entrée (le bouton « Changer » a été
         retiré de la carte profil pour ne garder QU'UN seul onglet d'édition). -->
    <div class="field">
      <span>Photo de couverture</span>
      <div style="display:flex;gap:8px;align-items:center;">
        <div id="editCoverPreview" style="flex:1;height:64px;border-radius:12px;border:1px solid var(--border);background:${g.coverPhoto && _cssUrl(passioThumb(g.coverPhoto, 880)) ? "url('" + _cssUrl(passioThumb(g.coverPhoto, 880)) + "') center/cover" : "linear-gradient(135deg,#8b5cf6,#6d28d9)"};"></div>
        <button class="btn ghost" style="white-space:nowrap;"${liens.clic(() => editCoverFromModal())}>Changer</button>
      </div>
    </div>

    <label class="field">
      <span>Ton vrai nom</span>
      <!-- VRAIS NOMS (2026-12-16) : le nom affiché est « Prénom Nom », écrit par le
           serveur. Il se corrige par « Mon vrai nom », jamais en champ libre. -->
      <input type="text" class="input" id="editUsername" value="${escapeHtml(g.username || state.user.name || "")}" maxlength="40" readonly aria-readonly="true" aria-describedby="editUsernameErreur"/>
      <span class="champ-erreur" id="editUsernameErreur" role="alert" hidden></span>
      ${_compteAuthReel() && g.identiteStatut !== "verifie" ? `<button type="button" class="btn ghost" style="margin-top:6px;align-self:flex-start;"${liens.clic(() => ouvrirVraiNom(false))}>Corriger mon prénom ou mon nom</button>` : ""}
    </label>

    ${_compteAuthReel() ? `<label class="field">
      <span>Nom d’utilisateur</span>
      <input type="text" class="input" id="editHandle" value="${escapeHtml(identifiantPersonnel.uid === MY_UID ? identifiantPersonnel.valeur : "")}" placeholder="@lea.rando" maxlength="31" autocapitalize="none" spellcheck="false" aria-describedby="editHandleAide editHandleErreur"/>
      <small id="editHandleAide">3 à 30 caractères. Lettres de a à z, chiffres, points et tirets bas.</small>
      <span class="champ-erreur" id="editHandleErreur" role="alert" hidden></span>
    </label>` : ""}

    <label class="field">
      <span>Biographie <span style="font-weight:400;color:var(--muted);" id="bioCount">${(g.bio||"").length}/200</span></span>
      <textarea class="textarea" id="editBio" maxlength="200" placeholder="Présente-toi en quelques mots, parle de tes passions…" style="min-height:90px;">${escapeHtml(g.bio||"")}</textarea>
    </label>

    <!-- Confidentialité : compte privé (façon Instagram). L'en-tête du profil
         (avatar, prénom et nom, identifiant, passions, compteurs) reste public ;
         seul le CONTENU est réservé aux abonnés. Même discours que la politique §2 ter. -->
    <div class="field">
      <span>Confidentialité</span>
      <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--border);border-radius:12px;cursor:pointer;">
        <input type="checkbox" id="editIsPrivate" ${g.isPrivate ? "checked" : ""} style="width:20px;height:20px;flex-shrink:0;margin-top:1px;accent-color:var(--accent);"/>
        <span style="flex:1;">
          <span style="display:block;font-weight:700;font-size:13px;color:var(--text);">Compte privé</span>
          <span style="display:block;font-size:11px;color:var(--muted);line-height:1.45;margin-top:3px;">Seuls les abonnés que tu as <b>acceptés</b> voient tes publications, photos et bobines : chaque demande d'abonnement t'est soumise dans tes notifications. Ton prénom et ton nom, ton identifiant, ton avatar, ta photo de couverture et tes passions restent visibles pour que l'on puisse te trouver. Les nouveaux médias de tes publications et stories sont protégés : leur accès dépend des droits. Les fichiers publics (avatar, couverture) restent ouvrables par lien direct. Un ancien lien peut encore fonctionner si le fichier reste public. Une copie déjà obtenue peut subsister.</span>
        </span>
      </label>
    </div>

    <div style="font-weight:700;font-size:13px;color:var(--text);margin:14px 0 10px;">Mes réseaux sociaux</div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${RS_LIST.map(platform => {
        const icons = { instagram:"📸", tiktok:"🎵", facebook:"👤", youtube:"▶️", twitter:"𝕏", linkedin:"💼", snapchat:"👻", autre:"🔗" };
        const existing = links.find(l => l.platform === platform);
        // LOT-16 (PRO-C15) : seuls les réseaux REMPLIS sont affichés (les autres
        // restent dans le formulaire, masqués : l'enregistrement lit tous les
        // champs) ; « ＋ Ajouter un réseau » les montre. Noms de marque corrects.
        const NOMS = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", youtube: "YouTube", twitter: "X (Twitter)", linkedin: "LinkedIn", snapchat: "Snapchat", autre: "Autre lien" };
        return `<div class="rs-ligne" style="display:flex;align-items:center;gap:8px;"${existing && existing.url ? "" : " hidden"}>
          <span style="width:24px;text-align:center;font-size:16px;">${icons[platform]||"🔗"}</span>
          <input type="url" class="input rs-link-input" data-platform="${escapeHtml(platform)}"
            aria-label="${escapeHtml(NOMS[platform] || platform)}"
            placeholder="${escapeHtml(NOMS[platform] || platform)} — adresse"
            value="${escapeHtml(existing?.url||"")}"
            style="flex:1;font-size:16px;padding:8px 12px;"/>
        </div>`;
      }).join("")}
      ${RS_LIST.some(p => !links.find(l => l.platform === p && l.url)) ? `<button type="button" class="btn ghost rs-ajouter">＋ Ajouter un réseau</button>` : ""}
    </div>

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
      <button class="btn ghost"${liens.clic(() => { closeModal(); setTimeout(openConfigurator, 200); })} style="width:100%;font-size:13px;padding:12px;">Affichage</button>
    </div>

    <div class="edit-profil-actions" style="display:flex;gap:8px;margin-top:12px;">
      <button class="btn ghost"${liens.clic(() => closeModal())}>Annuler</button>
      <button class="btn primary" style="flex:1;"${liens.clic(() => saveMainProfile())}>Sauvegarder</button>
    </div>`;

  openModal(html);
  const modale = document.getElementById("modalContent");
  liens.lier(modale);
  const confidentialite = modale.querySelector("#editIsPrivate");
  confidentialite.addEventListener("change", () => marquerConfidentialiteTouchee());
  const ajouterReseau = modale.querySelector(".rs-ajouter");
  if (ajouterReseau) ajouterReseau.addEventListener("click", () => {
    ajouterReseau.parentNode.querySelectorAll(".rs-ligne[hidden]").forEach(r => { r.hidden = false; });
    ajouterReseau.remove();
  });
  afficherIdentifiantPersonnel();
  const bioTa = document.getElementById("editBio");
  const bioCount = document.getElementById("bioCount");
  if (bioTa && bioCount) bioTa.addEventListener("input", () => bioCount.textContent = `${bioTa.value.length}/200`);

  // Restaure la saisie en cours si on revient d'un changement de couverture
  // (le recadrage ouvre sa propre modale et fermait celle-ci).
  const draft = window._editProfileDraft;
  if (draft) {
    window._editProfileDraft = null;
    const u = document.getElementById("editUsername"); if (u) u.value = draft.username || "";
    const h = document.getElementById("editHandle"); if (h && draft.handle) h.value = draft.handle;
    if (bioTa) { bioTa.value = draft.bio || ""; if (bioCount) bioCount.textContent = `${bioTa.value.length}/200`; }
    const pv = document.getElementById("editIsPrivate"); if (pv) pv.checked = !!draft.isPrivate;
    // Un aller-retour par le recadreur ne doit pas effacer la preuve du geste.
    window._privacyTouched = !!draft.privacyTouched;
    (draft.rs || []).forEach(function(r) {
      const inp = document.querySelector('.rs-link-input[data-platform="' + r.platform + '"]');
      if (inp) inp.value = r.url || "";
    });
  }
}

// Changement de couverture DEPUIS la modale d'édition : on mémorise la saisie
// en cours (le recadreur ouvre sa propre modale et écrase celle-ci) puis on
// rouvre la modale une fois l'opération terminée (cf. changeCoverPhoto).
function editCoverFromModal() {
  window._editProfileDraft = {
    handle: document.getElementById("editHandle")?.value,
    username: document.getElementById("editUsername")?.value || "",
    bio: document.getElementById("editBio")?.value || "",
    isPrivate: !!document.getElementById("editIsPrivate")?.checked,
    privacyTouched: !!window._privacyTouched,
    rs: [...document.querySelectorAll(".rs-link-input")].map(function(i) { return { platform: i.dataset.platform, url: i.value }; })
  };
  window._editProfileReopen = true;
  const inp = document.getElementById("coverPhotoInput");
  if (inp) inp.click();
}

// LOT-6 (audit UX/UI du 2026-11-10, PRO-C03) : l'erreur d'un pseudo se dit SOUS le
// champ, modale ouverte — un toast se peignait sous la modale, invisible.
function _erreurPseudo(msg) {
  var e = document.getElementById("editUsernameErreur");
  var inp = document.getElementById("editUsername");
  if (e) { e.textContent = msg || ""; e.hidden = !msg; }
  if (inp) { if (msg) { inp.setAttribute("aria-invalid", "true"); try { inp.focus(); } catch (x) {} } else inp.removeAttribute("aria-invalid"); }
  if (msg && !e) toast("⚠️ " + msg);
}

async function saveMainProfile() {
  const _champNom = document.getElementById("editUsername");
  // VRAIS NOMS (2026-12-16) : champ en lecture seule, le nom affiché est écrit par
  // le serveur. On garde le nom courant tel quel et on ne bloque JAMAIS
  // l'enregistrement du profil (bio, liens, confidentialité) sur une règle de pseudo.
  const _nomFige = !!(_champNom && _champNom.readOnly);
  const _g0 = (state.user && state.user.general) || {};
  const username = _nomFige ? String(_g0.username || state.user.name || _champNom.value || "").trim() : (_champNom?.value.trim() || "");
  _erreurPseudo("");
  // LOT-6 (PRO-C03) : la même règle qu'à l'inscription (`nomCompteValide`, app-02,
  // seule autorité du nom) — un pseudo vide ou réservé (« Admin ») partait en PATCH
  // et l'écran disait « Profil mis à jour ».
  if (!_nomFige && typeof nomCompteValide === "function" && !nomCompteValide(username)) {
    _erreurPseudo(!username
      ? "Choisis un pseudo."
      : (typeof nomCompteReserve === "function" && nomCompteReserve(username))
        ? "Ce pseudo est réservé, choisis-en un autre."
        : "Ton pseudo doit faire entre " + (typeof NOM_COMPTE_MIN !== "undefined" ? NOM_COMPTE_MIN : 2) + " et " + (typeof NOM_COMPTE_MAX !== "undefined" ? NOM_COMPTE_MAX : 40) + " caractères.");
    return;
  }
  // ⚠️ PAS de `.trim()` seul : il écrase les espaces aux bouts mais laisse passer
  // les \r d'un collage Windows, et n'a jamais borné les lignes vides. La bio est
  // MULTILIGNE (rendue en `white-space: pre-line`), donc elle passe par le
  // normaliseur commun, qui préserve les sauts de ligne écrits.
  const bio      = normaliserTexteMultiligne(document.getElementById("editBio")?.value || "");
  if (contientInterdit(bio)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  const rsInputs = document.querySelectorAll(".rs-link-input");
  const rsLinks  = [];
  rsInputs.forEach(inp => { if (inp.value.trim()) rsLinks.push({ platform: inp.dataset.platform, url: inp.value.trim() }); });

  // CLI-01 : mêmes caractères interdits que la base (`profiles_username_forme`).
  if (!_nomFige && username && typeof nomCompteCaracteresInterdits === "function" && nomCompteCaracteresInterdits(username)) {
    _erreurPseudo("Ton pseudo ne peut contenir ni guillemet droit, ni chevron, ni accent grave, ni barre oblique inverse.");
    return;
  }
  const champ = document.getElementById("editHandle");
  const handle = champ ? normaliserIdentifiant(champ.value) : "";
  const changerHandle = !!champ && handle !== identifiantPersonnel.valeur;
  function erreurIdentifiant(message) {
    const erreur = document.getElementById("editHandleErreur");
    erreur.textContent = message;
    erreur.hidden = !message;
    champ.setAttribute("aria-invalid", String(!!message));
    if (message) champ.focus();
  }
  if (champ) erreurIdentifiant("");
  const refusHandle = changerHandle && refusIdentifiant(handle);
  if (refusHandle) {
    erreurIdentifiant(refusHandle);
    return;
  }

  if (!state.user.general) state.user.general = {};
  // ⚠️ INSTANTANÉ AVANT TOUTE ÉCRITURE (ETAT-03, 2026-11-10) : un refus du serveur rend
  // cet état — jamais « Profil mis à jour » sur une ligne que la base n'a pas gardée.
  const _avantGeneral = JSON.parse(JSON.stringify(state.user.general));
  const _avantNom = state.user.name;
  const _avantNomsPassions = (state.user.profiles || []).map(function (pr) { return pr && pr.name; });
  state.user.general.username = username;
  state.user.general.bio      = bio;
  state.user.general.rsLinks  = rsLinks;
  // ⚠️ MARQUEUR DE CHOIX DE CONFIDENTIALITÉ (2026-08-31, venu du hotfix #226).
  // `general.isPrivate` est la SEULE trace de confidentialité de l'application,
  // et cette ligne est sa SEULE assignation dans tout le dépôt. Un `false` n'y
  // prouve donc rien : la case a pu rester décochée pendant qu'on enregistrait
  // simplement sa bio. Le marqueur n'est posé que si la personne AGIT sur le
  // contrôle (`change`) — jamais déduit de la valeur finale à la soumission.
  var _prive = !!document.getElementById("editIsPrivate")?.checked;
  if (window._privacyTouched === true) state.user.general.privacyChoisi = true;
  state.user.general.isPrivate = _prive;
  // ⚠️ NE PLUS écraser l'emoji du compte avec celui de la passion ACTIVE (ADR-010).
  // `main` écrit ici `state.user.general.emoji = currentProfile()?.emoji` SANS
  // condition : la dériver de la passion active à chaque enregistrement ramène le
  // défaut que ce lot corrige — l'avatar public change au gré de la passion.
  // On ne l'initialise que s'il est absent.
  if (!state.user.general.emoji) state.user.general.emoji = currentProfile()?.emoji || "✨";
  // ⚠️ ET LA COULEUR, symétriquement. `general.color` n'était assigné NULLE PART
  // — `git grep "general\.color\s*="` ne rendait rien sur aucune branche. `g.color`
  // valait donc toujours `undefined`, et la couleur publiée retombait
  // systématiquement sur celle de la passion ACTIVE : la moitié du défaut avait
  // survécu à son correctif.
  if (!state.user.general.color) state.user.general.color = currentProfile()?.color || "#8b5cf6";
  if (username) state.user.name = username;
  // ⚠️ Renommer TOUTES les passions, pas seulement l'active. `supaUpsertProfile` et
  // `_msgSenderMeta` prennent bien le pseudo général en priorité, mais `prof.name`
  // survit ailleurs — `supaInsertNotif` s'en sert pour nommer l'expéditeur : après
  // un renommage, les notifications envoyées depuis une AUTRE passion partaient
  // sous l'ANCIEN nom, chez le destinataire, sans que rien ne le signale.
  if (username) (state.user.profiles || []).forEach(function (pr) { pr.name = username; });

  saveState();
  // await : on garantit que le serveur (source de vérité du profil stable) est à
  // jour AVANT de rendre la main, pour qu'un éventuel re-sync adopte le nouveau nom.
  // ⚠️ SAUVEGARDE EXPLICITE, champ par champ. C'est le SEUL parcours qui porte
  // un contrôle de confidentialité, donc le seul autorisé à écrire
  // `is_private` — et encore : `supaSavePublicProfile` le refusera si
  // `privacyChoisi` n'est pas posé (cf. le marqueur, plus haut dans cette
  // fonction). L'ancien appel republiait tout le profil depuis l'état local.
  // ⚠️ `is_private` NE PART QUE SUR LE GESTE DE CETTE OUVERTURE (ETAT-03, 2026-11-10).
  // `privacyChoisi` reste posé pour toujours et voyage entre appareils : s'y fier faisait
  // repartir la valeur AFFICHÉE par la case à chaque enregistrement — celle de l'état local,
  // périmé, quand la relecture serveur était lente ou en panne. Un compte rendu privé
  // ailleurs redevenait public en enregistrant une bio.
  if (typeof supaSavePublicProfile === "function") {
    const champs = {
      username: state.user.general.username,
      bio: state.user.general.bio,
      rs_links: Array.isArray(state.user.general.rsLinks) ? state.user.general.rsLinks : [],
    };
    if (window._privacyTouched === true) champs.is_private = state.user.general.isPrivate;
    if (changerHandle) champs.handle = handle;
    const refus = {};
    let enregistre = false;
    try { enregistre = (await supaSavePublicProfile(champs, refus)) !== false; } catch (e) { enregistre = false; }
    // ⚠️ LE VERDICT SE LIT (ETAT-03). L'ancien appel l'avalait dans un `catch` vide et
    // disait toujours « Profil mis à jour » : hors ligne ou sur un refus, la personne
    // se croyait en compte privé pendant que sa ligne restait publique.
    // Un visiteur n'a pas de ligne `profiles` : son profil vit sur l'appareil, et le
    // refus serveur attendu (0 ligne) n'est pas un échec pour lui.
    const compteReel = typeof _compteAuthReel === "function" ? _compteAuthReel() : true;
    if (!enregistre && compteReel) {
      state.user.general = _avantGeneral;
      state.user.name = _avantNom;
      (state.user.profiles || []).forEach(function (pr, i) { if (pr) pr.name = _avantNomsPassions[i]; });
      saveState();
      if (changerHandle && refus.code === "23505") {
        erreurIdentifiant("Cet identifiant est déjà pris. Essaie une autre variante.");
        return;
      }
      toast("Profil non enregistré — vérifie ta connexion et réessaie", "warning");
      return;   // l'écran reste ouvert : la saisie n'est pas perdue
    }
  }
  if (changerHandle) identifiantPersonnel.valeur = handle;
  // Flush user_state immédiat (username/bio/rsLinks doivent être dans le blob sync).
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  closeModal();
  renderMainProfile();
  toast("Profil mis à jour", "success");
}

// ══════════════════════════════════════════════════════════════════════════
// LOT UI-8 — « une personne, plusieurs passions »
// ──────────────────────────────────────────────────────────────────────────
// PASSIO ne doit plus donner l'impression que l'on possède plusieurs COMPTES.
// Le modèle devient : UN profil personnel (pseudo, avatar, abonnés) + plusieurs
// PASSIONS, univers de contenu rattachés à ce même profil. Une seule passion
// est active pour CRÉER ; consulter se fait par des filtres séparés.
//
// ⚠️ CINQ POINTS À CONNAÎTRE AVANT D'Y TOUCHER.
//
// ① `currentProfileId` reste la SEULE source de vérité de l'identité active,
//    et `switchToProfile()` son seul point d'écriture. Rien n'est dupliqué.
//    ⚠️ ADR-011 §4 : ses trois appelants d'alors — la ligne « Passion active »,
//    le sélecteur et le bouton « Utiliser pour créer » — ont TOUS été retirés
//    du profil. Le Studio (`onStudioPassionChange`) est le seul point de choix.
//
// ② La multisélection des cartes (`toggleProfileSelect`) est REMPLACÉE, pas
//    supprimée : elle reste le comportement rendu par le kill switch. Le filtre
//    de contenu devient à choix UNIQUE (`state.user.profilePostFilterId`), plus
//    un filtre jumeau
//    pour « Activités » (`profileEventFilterId`). Aucun filtre = « Toutes ».
//
// ③ Migration défensive de l'ancien état : `profileFilterIds` n'est jamais
//    effacé. S'il contient EXACTEMENT une passion encore valide, elle devient
//    le filtre unique ; vide ou multiple, on retombe sur « Toutes ». La
//    migration ne tourne qu'une fois (`_v8FiltresMigres`).
//
// ④ L'ARCHIVAGE remplace la suppression, qui effaçait le profil ET tous ses
//    posts. Archiver ne retire RIEN : la passion reste dans `state.user.profiles`
//    avec `archived:true`, ses publications restent visibles dans « Toutes ».
//    Aucune migration Supabase — le drapeau voyage dans le blob `user_state`.
//    ⚠️ Ce point parlait d'un quota payant (`isNextProfilePaid`) : ADR-009 a
//    retiré l'économie interne, il n'y a donc plus ni limite ni emplacement à
//    payer. Archiver et restaurer sont gratuits, et le restent.
//
// ⑤ Le filtre est monté PAR RAPPORT au bloc qu'il commande
//    (`insertBefore(rangee, #myPosts)`), jamais à une position fixe de l'écran :
//    sous le lot UI-7, `#myPosts` et `#profileEvents` vivent dans des panneaux
//    d'onglet, et une rangée posée « en haut de l'écran » sortirait du panneau.
//
// Coupure, prioritaire sur tout :
//   window.PASSIO_UI_8 === false   ·   localStorage.passio_ui_8 === "0"
// Le drapeau ne sait qu'ENLEVER : aucune valeur positive n'active, et rien
// n'est écrit dans `localStorage`.
// ══════════════════════════════════════════════════════════════════════════

// ⚠️ Jamais muet : un `catch(e){}` sur un chemin d'affichage a déjà masqué un
// ReferenceError six jours dans ce dépôt (fiche « catch large »), et une surface
// qui disparaît sans un mot est indiscernable d'un kill switch ou d'un lot non
// déployé — la cause exacte des quatre aperçus invisibles du 2026-08-28.
function _v8Echec(etape, e) {
  try {
    if (typeof diagLog === "function") diagLog("ui_v8 " + etape + " " + (e && e.message));
    else if (window.console && console.error) console.error("[ui-v8] " + etape + " :", e);
  } catch (x) {}
}

function passionsUnifieesActives() {
  try { if (window.PASSIO_UI_8 === false) return false; } catch (e) {}
  try { if (localStorage.getItem("passio_ui_8") === "0") return false; } catch (e) {}
  return true;
}

// Les passions utilisables (non archivées) et les archivées. Une liste vide de
// passions vivantes ne doit jamais arriver — `archiverPassion` refuse la
// dernière — mais on retombe sur la liste complète plutôt que sur un écran vide.
// ⚠️ LE PROFIL DE REMPLISSAGE (`_parDefaut`) N'EST PAS UNE PASSION POSSÉDÉE,
// ET IL ÉTAIT PEINT COMME TELLE — défaut mesuré en production le 2026-09-22 sur
// le compte de l'éditeur : une bulle « Musique » dans le rail du Fil, grisée,
// que TAPER NE FAISAIT RIEN. Le remplissage est fabriqué par `boot()` quand le
// serveur ne rend aucun profil (`allPassions()[0]` = « Musique ») ; il est déjà
// exclu de `passionsPossedeesIds` (app-02), donc `setFeedPassions` JETAIT
// l'identifiant à chaque tap — l'état ne changeait pas, le rail se repeignait
// à l'identique, et rien ne se prononçait. **Un refus qui ne se prononce pas
// est indiscernable d'une panne** (jurisprudence du 2026-09-04) ; ici il n'y
// avait même rien à refuser : la bulle n'aurait jamais dû exister.
//
// La borne vit donc à l'AFFICHAGE, dans l'autorité unique des passions
// utilisables, et elle a le même discriminant que la borne d'écriture : dès
// que le compte possède une vraie passion, le remplissage cède. Rien n'est
// supprimé — l'entrée reste dans `state.user.profiles`, et « Ajouter Musique »
// la PROMEUT (`ajouterPassionAuCompte`) au lieu d'en créer une seconde.
//
// ⚠️ LE REPLI EST CONSERVÉ À L'OCTET PRÈS pour un compte qui n'a QUE son
// remplissage : le rendre vide donnerait un Studio sans passion de
// destination et un profil sans bulle. Une liste vide ne doit jamais arriver —
// `archiverPassion` refuse la dernière — mais on retombe sur la liste complète
// plutôt que sur un écran vide.
function _estRemplissagePassion(p) { return !!(p && p._parDefaut); }
function passionsVivantes() {
  var tous = (state.user && state.user.profiles) || [];
  var vifs = tous.filter(function (p) { return p && !p.archived; });
  var possedees = vifs.filter(function (p) { return !_estRemplissagePassion(p); });
  if (possedees.length) return possedees;
  return vifs.length ? vifs : tous;
}
function passionsArchivees() {
  return ((state.user && state.user.profiles) || []).filter(function (p) { return !!p.archived; });
}

// « Yoga / Bien-être » → « Yoga ». Affichage SEUL : la clé métier ne bouge pas.
function _passionCourte(label) {
  var s = String(label || "");
  var i = s.search(/\s*[\/&·]\s*/);
  return (i > 0 ? s.slice(0, i) : s).trim() || s;
}
// Une couleur de passion part dans un attribut `style` : on n'y laisse entrer
// qu'une forme connue. Elle est locale aujourd'hui, mais un attribut de style
// n'est pas un endroit où faire confiance à une chaîne libre.
function _couleurSure(c) {
  var s = String(c || "");
  return /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\)|[a-zA-Z]{3,20})$/.test(s) ? s : "var(--accent)";
}

function _passionEtiquette(pr) {
  var meta = {};
  try { meta = passionById(pr.passion) || {}; } catch (e) {}
  return {
    emoji: meta.emoji || pr.emoji || "✨",
    label: _passionCourte(meta.label || pr.passion || "Passion"),
  };
}

// ③ Migration défensive, une seule fois, sans jamais effacer l'ancien état.
//
// ⚠️ DEUX ÉTAGES, et il faut les DEUX. Le profil a connu trois modèles : une
// multisélection (`profileFilterIds`), puis un choix unique (ADR-011 §1), puis
// de nouveau une multisélection (`profilePassionIds`). Un compte peut donc
// arriver ici avec l'un ou l'autre — celui qui a utilisé l'app entre les deux
// versions porte `profilePostFilterId`, celui qui ne l'a pas ouverte depuis
// porte encore `profileFilterIds`. Sauter l'un des deux étages perdrait
// silencieusement le filtre de l'un des deux groupes.
function _migrerFiltresPassion() {
  if (!state.user) return;
  if (!state.user._v8FiltresMigres) {
    state.user._v8FiltresMigres = true;
    if (state.user.profilePostFilterId === undefined) {
      var anciens = state.user.profileFilterIds || [];
      var valides = new Set((state.user.profiles || []).map(function (p) { return p.id; }));
      var retenus = anciens.filter(function (id) { return valides.has(id); });
      state.user.profilePostFilterId = (retenus.length === 1) ? retenus[0] : null;
    }
    if (state.user.profileEventFilterId === undefined) state.user.profileEventFilterId = null;
  }
  // Retour à la multisélection : la valeur unique devient une liste d'un
  // élément, une absence de valeur une liste vide (« toutes »).
  if (!Array.isArray(state.user.profilePassionIds)) {
    var seul = state.user.profilePostFilterId || null;
    state.user.profilePassionIds = seul ? [seul] : [];
  }
}

// Les passions cochées, en OBJETS et déjà nettoyées : une passion disparue ou
// archivée est ignorée plutôt que de vider l'écran sans explication. On NE
// RÉÉCRIT PAS l'état ici — cette fonction est appelée pendant le rendu, et une
// écriture non persistée y serait un mensonge de plus. C'est `archiverPassion`
// et `deleteProfile` qui nettoient, une fois, au point d'ÉCRITURE.
function profilePassionsSelectionnees() {
  try {
    _migrerFiltresPassion();
    var ids = state.user.profilePassionIds || [];
    if (!ids.length) return [];
    var profils = state.user.profiles || [];
    return ids.map(function (id) {
      return profils.find(function (p) { return p.id === id; });
    }).filter(function (p) { return p && !p.archived; });
  } catch (e) { return []; }
}

// Le prédicat d'affichage. AUCUNE passion cochée = tout passe : c'est le neutre
// qui remplace l'ancienne bulle « Toutes », retirée parce que la multisélection
// le dit déjà — tout décocher et cocher « Toutes » sont le même geste.
function _postDansFiltreProfil(post) {
  var sel = profilePassionsSelectionnees();
  if (!sel.length) return true;
  return sel.some(function (pr) { return _postDeLaPassion(post, pr); });
}

function _evtDansFiltreProfil(ev) {
  var sel = profilePassionsSelectionnees();
  if (!sel.length) return true;
  return sel.some(function (pr) { return ev && ev.passion === pr.passion; });
}

// « Moto », ou « Moto · Yoga ». Vide quand rien n'est coché — l'état vide doit
// alors dire « tu n'as rien publié », pas « rien en … ».
function _libelleFiltreProfil() {
  var sel = profilePassionsSelectionnees();
  if (!sel.length) return "";
  return sel.map(function (pr) { return _passionEtiquette(pr).label; }).join(" · ");
}

// Compatibilité : plusieurs appels historiques attendent UNE passion. Ils ne
// s'en servent que pour un libellé ou un tri, jamais pour filtrer — le filtrage
// passe par les prédicats ci-dessus, qui voient toute la sélection.
function _passionDuFiltre(cle) {
  var sel = profilePassionsSelectionnees();
  return sel.length === 1 ? sel[0] : null;
}

// Appariement post ↔ passion. La PASSION est la source de vérité (figée à la
// création) ; `profileId` ne sert que de repli pour un post sans passion —
// c'est exactement la règle déjà appliquée par la multisélection historique.
function _postDeLaPassion(p, pr) {
  return p.passion === pr.passion || (!p.passion && p.profileId === pr.id);
}

// Rend une passion VISIBLE dans le Fil (2026-08-30).
//
// ⚠️ Le Fil ne montre que les passions présentes dans `_activeFeedPassions`, et un
// Set VIDE n'y veut pas dire « tout » : il veut dire « rien » (app-02 ~3993). Or ni
// `confirmCreateProfile`, ni `quickCreateProfile`, ni `restaurerPassion` n'y
// touchaient. Conséquences mesurables, et c'est le défaut qui rendait le
// multi-passion incompréhensible à l'usage : ① une passion neuve naissait GRISÉE
// dans la rangée du Fil ; ② publier dedans rendait son propre post invisible dans
// son propre fil, sans le moindre message ; ③ archiver puis restaurer perdait
// l'appartenance au Fil en silence (`archiverPassion` retire — à raison, sinon le
// filtre survivrait à sa commande — mais `restaurerPassion` ne remettait pas).
//
// On AJOUTE seulement : jamais de remise à zéro de la sélection existante.
function ajouterPassionAuFil(passionId) {
  if (!passionId) return;
  try {
    if (typeof setFeedPassions !== "function" || typeof _activeFeedPassions === "undefined") return;
    if (_activeFeedPassions.has(passionId)) return;
    setFeedPassions(Array.from(_activeFeedPassions).concat([passionId]));
  } catch (e) {}
}

// ⚠️ COMPAT. Le profil n'a plus qu'UN sélecteur de passion (`setProfilePassion`),
// posé au-dessus des onglets, qui commande Publications ET Activité. Ces deux
// noms restent des points d'entrée : ils écrivaient chacun leur clé, et du code
// en vol — ou un test — peut encore les appeler. Ils délèguent, plutôt que de
// disparaître en laissant deux filtres divergents derrière eux.
function setPostPassionFilter(profileId) { return setProfilePassion(profileId); }
function setEventPassionFilter(profileId) { return setProfilePassion(profileId); }

// ⚠️ `_passionFilterRowHTML` et `_monterFiltrePassion` ont été RETIRÉES par la
// refonte multi-passion (§1) : elles montaient deux rangées de puces jumelles
// (`#v8PostFilter` sous Publications, `#v8EventFilter` sous Activités) qui
// posaient la MÊME question à deux endroits, avec deux réponses possibles.
// Un seul rail de bulles les remplace, au-dessus des onglets, et il commande
// les deux — voir `renderProfilePassionRail`.

// ══════════════════════════════════════════════════════════════════════════
// LE RAIL DE PASSIONS DU PROFIL (refonte multi-passion, §1)
// ──────────────────────────────────────────────────────────────────────────
// Les passions se présentent en haut du profil, dans le MÊME composant que le
// Fil — `passionTileHTML` (app-02), donc mêmes classes, mêmes dimensions, mêmes
// espacements, mêmes états.
//
// ⚠️ ELLES SONT PASSÉES PAR DES PASTILLES DE TEXTE PENDANT UNE JOURNÉE, LE
// 2026-09-02, ET C'ÉTAIT UNE ERREUR DE LECTURE — ne pas la refaire. Benjamin
// avait dit « enlève les onglets ronds violets sous le pseudo des passions,
// c'est trop gros trop visible ; tu mets juste les passions en question, fin
// élégant » : c'était la LIGNE DE TITRES de la carte d'identité qu'il visait,
// celle qui répétait les mêmes mots 5 px plus haut, pas les bulles. Il a
// tranché le soir même : « sur le profil remets les bulles rondes comme avant,
// pas de rangée de passions ovale. » La ligne de titres, elle, reste retirée.
//
// Deux différences assumées avec le Fil, et une seule est visuelle :
//
//   · MULTI-SÉLECTION, comme le Fil. La version précédente imposait ici un choix
//     unique et une bulle « Toutes » ; Benjamin a demandé l'inverse le
//     2026-08-31, et il a raison : deux écrans qui montrent le même composant
//     doivent répondre au même geste. « Toutes » disparaît avec ce changement —
//     tout décocher DIT déjà « toutes », et garder les deux, c'était offrir deux
//     commandes pour un seul état.
//   · La sélection pilote les DEUX onglets à la fois (Publications ET Activité) :
//     ce qui est coché sous le sélecteur, tout ce qui est dessous le suit.
//
// ⚠️ La liste `profilePassionIds` est la SEULE source de vérité. Les deux clés
// historiques (`profilePostFilterId`, `profileEventFilterId`) ne sont plus lues
// pour filtrer — seulement migrées une fois — et sont tenues à jour pour qu'un
// appareil resté sur l'ancienne version ne réaffiche pas un filtre fantôme.
function _profilePassionSelected() {
  try { var sel = profilePassionsSelectionnees(); return sel.length === 1 ? sel[0] : null; }
  catch (e) { return null; }
}

// Bascule une passion : elle s'ajoute ou se retire sans toucher aux autres.
// `null` remet le neutre (rien de coché = tout), ce qui garde un chemin
// programmatique vers l'état « toutes » maintenant que la bulle a disparu.
function setProfilePassion(profileId) {
  if (_tapFocusProfil(profileId)) { try { toast("Sélection rétablie"); } catch (e) {} return; }
  _migrerFiltresPassion();
  var ids = (state.user.profilePassionIds || []).slice();
  if (!profileId) {
    ids = [];
  } else {
    var i = ids.indexOf(profileId);
    if (i > -1) ids.splice(i, 1); else ids.push(profileId);
  }
  _appliquerPassionsProfil(ids);
}

// Pose une sélection ENTIÈRE et repeint UNE fois — partagé par la bascule et
// par le retour d'un focus (qui, par bascules successives, aurait repeint le
// profil une fois par passion).
function _appliquerPassionsProfil(ids) {
  state.user.profilePassionIds = ids;
  // Miroir de compatibilité : une seule cochée se relit par un ancien client,
  // plusieurs ou aucune valent « toutes » pour lui.
  state.user.profilePostFilterId = (ids.length === 1) ? ids[0] : null;
  state.user.profileEventFilterId = state.user.profilePostFilterId;
  saveState();
  renderProfilePassionRail();
  try { renderProfileContent(); } catch (e) { _v8Echec("rail_posts", e); }
  try {
    var box = document.getElementById("profileEvents");
    if (box) _peindreActivitesProfil(box);
  } catch (e) { _v8Echec("rail_events", e); }
}

// L'ancre : le rail se pose JUSTE AVANT le groupe d'onglets qu'il commande.
// ⚠️ Jamais « après la carte d'identité » : le lot UI-7 insère sa barre
// d'onglets à `carte.nextSibling`, donc un rail posé là se retrouverait SOUS
// les onglets au rendu suivant. On vise ce qui vient après lui, pas ce qui
// vient avant.
function _ancreRailPassions() {
  var ec = document.getElementById("screen-profiles");
  if (!ec) return null;
  return document.getElementById("v7ProfileTabs")
      || ec.querySelector(".profile-tabs-hint")
      || ec.querySelector(".profile-tabs")
      || document.getElementById("myPosts");
}

// Pose le rail JUSTE AVANT son ancre — la SEULE règle de sa place, partagée
// par `renderProfilePassionRail` et par le lot UI-7 (`js/ui-v7-lot.js`), qui
// l'appelle après chacun de ses déplacements de nœuds (construction ET
// coupure). ⚠️ UI-7 rejoue un ordre d'enfants photographié : sans ce rappel,
// une coupure suivie d'un repeint puis d'un rétablissement posait le rail SOUS
// les panneaux, et sans le repeint AU-DESSUS de la carte (défaut préexistant
// relevé le 2026-11-14, verrou « KILL SWITCH » de `ui-v7-lot.spec.js`).
// Ne fait que DÉPLACER un rail existant : rien n'est créé ni réécrit.
function ancrerRailPassions(rail) {
  rail = rail || document.getElementById("v9ProfilePassions");
  var ancre = _ancreRailPassions();
  if (!rail || !ancre || !ancre.parentNode || rail === ancre) return null;
  // ⚠️ DÉPLACER UN NŒUD REMET SON `scrollLeft` À ZÉRO, tout comme réécrire son
  // `innerHTML`. Et le chemin du rendu échappe à `ecrireRailCoulissant` : la
  // sortie anticipée sur `data-v9-sig` rend le rail sans jamais réécrire son
  // contenu, donc sans jamais repasser par lui. On repose la position ici même.
  if (rail.nextSibling !== ancre || rail.parentNode !== ancre.parentNode) {
    var _xRail = rail.scrollLeft || 0;
    ancre.parentNode.insertBefore(rail, ancre);
    if (_xRail > 0) { try { rail.scrollLeft = _xRail; } catch (e) {} }
  }
  return rail;
}

function renderProfilePassionRail() {
  var ancre = _ancreRailPassions();
  if (!ancre || !ancre.parentNode) return null;
  var rail = document.getElementById("v9ProfilePassions");

  // Kill switch du lot UI-8 : sans le modèle « une personne, plusieurs
  // passions », ce rail n'a pas de sens — l'écran historique revient entier.
  if (!passionsUnifieesActives()) {
    if (rail && rail.parentNode) rail.parentNode.removeChild(rail);
    _suivreRailProfil(null);
    return null;
  }

  if (!rail) {
    rail = document.createElement("div");
    rail.id = "v9ProfilePassions";
    rail.className = "profile-strip v9-profile-strip";
    rail.setAttribute("role", "group");
    rail.setAttribute("aria-label", "Passions de mon profil");
  }
  // Sa place : juste avant l'ancre (le `scrollLeft` y est préservé).
  ancrerRailPassions(rail);
  // Sa hauteur, que les titres écrits en entier font varier (2026-12-01) :
  // mesurée pour que « tout tienne sur une page » (`--rail-profil`).
  _suivreRailProfil(rail);

  var vivantes = passionsVivantes();
  var selIds = {};
  var nbSel = 0;
  profilePassionsSelectionnees().forEach(function (pr) { selIds[pr.id] = 1; nbSel++; });

  // Bouton « Ajouter » relié par écouteur fixe (`_lierAjoutPassion`, plus bas),
  // dans le cas vide comme dans le cas général ; `openCreateProfile` garde le
  // contrôle du plafond.
  var ajouter = '<button type="button" class="profile-tile profile-passion-add" aria-label="Ajouter une passion">'
    + '<span class="profile-tile-avatar" aria-hidden="true">+</span>'
    + '<span class="profile-tile-label">Ajouter</span></button>';
  if (!vivantes.length) {
    var vide = ajouter + '<div class="v9-strip-empty">Aucune passion pour l’instant</div>';
    if (rail.getAttribute("data-v9-sig") !== "vide") {
      rail.setAttribute("data-v9-sig", "vide");
      ecrireRailCoulissant(rail, vide);
    }
    rail.classList.toggle("has-filter", false);
    _lierAjoutPassion(rail);
    return rail;
  }

  var posts = state.userPosts || [];
  var sig = (Object.keys(selIds).sort().join("+") || "-") + "|"
    + vivantes.map(function (p) { return p.id + ":" + p.passion; }).join(",")
    + "|" + posts.length;
  if (rail.getAttribute("data-v9-sig") === sig) { _lierAjoutPassion(rail); return rail; }
  rail.setAttribute("data-v9-sig", sig);
  rail.classList.toggle("has-filter", nbSel > 0);

  // ⚠️ PLUS DE BULLE « TOUTES » (demande de Benjamin, 2026-08-31). En
  // multisélection elle faisait double emploi : tout décocher et la cocher
  // produisent le même état. En garder une aurait laissé deux commandes pour un
  // seul résultat — et la question « laquelle est active ? » quand on coche une
  // passion alors que « Toutes » l'est déjà.
  var html = ajouter + vivantes.map(function (pr) {
    var et = _passionEtiquette(pr);
    var meta = {};
    try { meta = passionById(pr.passion) || {}; } catch (e) {}
    var on = !!selIds[pr.id];
    return passionTileHTML({
      emoji: et.emoji,
      label: et.label,
      photoUrl: photoBullePassion(pr.passion, pr, meta),   // photo PARTAGÉE (app-02)
      fallbackUrl: passionPhotoFallback(pr.passion),
      selected: on,
      dimmed: !on && nbSel > 0,
      action: "profilePassion", arg: String(pr.id),
      title: et.label,
      tileKey: pr.id,
    });
  }).join("");

  // Même raison qu'au Fil : le rail coulisse, sa position doit survivre
  // à la reconstruction déclenchée par le choix d'une passion (`ecrireRailCoulissant`).
  ecrireRailCoulissant(rail, html);
  _lierAjoutPassion(rail);
  return rail;
}

// Relie le bouton « Ajouter » du rail du Profil, enfant DIRECT du rail. Le
// drapeau du nœud empêche une seconde liaison quand le rail est rendu sans être
// réécrit (signature `data-v9-sig` inchangée) ; un bouton neuf reçoit la sienne.
function _lierAjoutPassion(rail) {
  if (!rail || !rail.querySelector) return null;
  var btn = rail.querySelector(":scope > .profile-passion-add");
  if (!btn || btn._passioAjoutLie) return btn;
  btn._passioAjoutLie = true;
  btn.addEventListener("click", function () { openCreateProfile(); });
  return btn;
}

// ── Gérer ses passions : un panneau, plus une section de la page ────────────
// La refonte retire l'onglet « À propos » où le lot UI-7 avait rangé la liste
// des cartes de passion. Elles ne disparaissent pas pour autant : elles sont
// dans `#passionManager`, ouvert à la demande depuis les options du profil.
// Sans cette porte, ajouter une passion, changer sa photo ou en archiver une
// deviendrait inatteignable — un retrait d'onglet ne doit jamais emporter la
// seule commande d'une fonction (leçon du Studio après un carnet, 2026-08-29).
// ⚠️ TÉLÉMÉTRIE ET SENTINELLE. Deux canaux, deux rôles :
//   · `_passionsPageTel` → `tel.action`, la piste d'usage du Centre de pilotage
//     (ouvertures, refus au plafond, refus de quota, repli des archives) ;
//   · `_passionsPageEchec` → `tel.error` ET `diagLog`, pour qu'un rendu qui casse
//     remonte comme une ERREUR et non comme un écran vide silencieux — c'est ce
//     que la Sentinelle lit.
// ⚠️ AUCUNE CLÉ DE `meta` NE DOIT PERCUTER LE FILTRE PII de `js/telemetry.js`
// (liste NOIRE `DENY_KEY`, qui contient entre autres « pass », « name »,
// « label » et « tel ») : une clé filtrée disparaît EN SILENCE. D'où `actives`,
// `plafond`, `restants`, `archivees`, `bloque` — et jamais « passions ».
// `npm run audit:telemetry-keys` (gate de `npm run verif`) le vérifie.
function _passionsPageTel(nom, meta) {
  try { if (window.tel && typeof tel.action === "function") tel.action(nom, meta || {}); } catch (e) {}
}

function _passionsPageEchec(etape, e) {
  try {
    if (window.tel && typeof tel.error === "function") {
      tel.error(e, { action: "passions_page_" + etape, screen: "profiles", severity: "error" });
    }
  } catch (x) {}
  _v8Echec(etape, e);
}

// La classe de PAGE. Elle vit sur `#screen-profiles` et masque tous les frères
// de `#passionManager` : carte d'identité, rail de bulles, onglets UI-7 (donc
// l'état vide « Créer un post ») et Studio. MASQUER, jamais RETIRER : les
// rendus continuent d'écrire dedans, et refermer la page les rend intacts.
var PASSIONS_PAGE_CLASSE = "passions-page-open";

function _ecranProfilsNoeud() { return document.getElementById("screen-profiles"); }

function passionsPageOuverte() {
  try {
    var box = document.getElementById("passionManager");
    return !!(box && !box.hidden);
  } catch (e) { return false; }
}

function openPassionManager() {
  var box = document.getElementById("passionManager");
  if (!box) return;
  try { closeModal(); } catch (e) {}
  box.hidden = false;
  var ec = _ecranProfilsNoeud();
  if (ec) ec.classList.add(PASSIONS_PAGE_CLASSE);
  try { renderProfilesScreen(); } catch (e) { _passionsPageEchec("ouverture", e); }
  // ⚠️ ON REMONTE LE CONTENEUR DÉFILANT, PAS LE BLOC. `scrollIntoView` sur un
  // bloc devenu le SEUL contenu visible de l'écran ne fait plus rien d'utile :
  // c'est `#appMain` qui défile (cf. `goTo`), et une page dédiée commence à son
  // en-tête.
  try { var m = document.getElementById("appMain"); if (m) m.scrollTop = 0; } catch (e) {}
  _passionsPageTel("passions_page_ouverte", {
    actives: nbPassionsVivantes(),
    archivees: passionsArchivees().length,
    plafond: plafondPassionsAtteint(),
  });
}

function closePassionManager() {
  var box = document.getElementById("passionManager");
  if (box) box.hidden = true;
  var ec = _ecranProfilsNoeud();
  if (ec) ec.classList.remove(PASSIONS_PAGE_CLASSE);
  try { var m = document.getElementById("appMain"); if (m) m.scrollTop = 0; } catch (e) {}
}

// ── L'AIDE DE LA PAGE (le « ? » de l'en-tête) ──────────────────────────────
// ⚠️ ELLE DIT CE QUE LA PAGE NE DIT PLUS, et surtout ce qu'elle NE DIT PAS :
// il n'existe AUCUNE passion principale, favorite ou prioritaire. C'est la
// question que l'ancienne pastille « Passion du Studio ✓ » posait à chaque
// ouverture, et à laquelle la page répondait de travers.
function openPassionsAide() {
  var plafondActif = false;
  try { plafondActif = plafondPassionsActif(); } catch (e) {}
  var restants = changementsPassionRestants();
  openModal(
    '<div class="modal-handle"></div>'
    + '<div class="modal-title">Comment marchent tes passions</div>'
    + '<div class="passions-aide">'
    + "<p><b>Aucune passion n'est principale.</b> Elles ont toutes exactement la "
    + "même importance : aucune n'est mise en avant, aucune ne sert de passion "
    + "par défaut.</p>"
    + "<p><b>La passion se choisit au moment de publier.</b> Quand tu crées une "
    + "publication ou une activité, le Studio te demande dans quelle passion "
    + "elle part — et rien d'autre ne le décide à ta place.</p>"
    + (plafondActif
        ? "<p><b>Tu peux suivre " + PASSIONS_OFFERTES + " passions à la fois.</b> "
          + "Au-delà, il faut en archiver une pour en reprendre une autre.</p>"
        : "")
    + "<p><b>Archiver ne supprime rien.</b> Publications, activités, bobines et "
    + "médias d'une passion archivée restent enregistrés ; tu peux la réactiver "
    // LOT-16 (PRO-C12) : la condition ne se dit que quand le plafond est en vigueur.
    + (plafondActif ? "quand une place et un changement sont disponibles.</p>" : "quand tu veux.</p>")
    + (restants === Infinity ? ""
        : "<p><b>Réorganiser coûte un changement.</b> Il t'en reste <b>" + restants
          + "</b> sur " + CHANGEMENTS_PASSION_OFFERTS + ". Seul l'archivage d'une "
          + "passion active en consomme un — réactiver est gratuit.</p>")
    + "</div>"
    + '<button type="button" class="btn primary block" data-tel="passions_aide_compris"'
    + '>J\'ai compris</button>'
  );
  _lierGestePassion(document.getElementById("modalContent"), '[data-tel="passions_aide_compris"]', function () { closeModal(); });
  _passionsPageTel("passions_aide_ouverte", { actives: nbPassionsVivantes() });
}

// ⚠️ `renderActivePassionLine` (la ligne « Publier dans : X · Changer », UI-8)
// et `openPassionSwitcher` ont été RETIRÉES par la refonte multi-passion.
// §1 supprime le bloc « Passion active » du profil, et §3 fait du Studio le
// SEUL endroit où l'on choisit la passion de destination d'un contenu.
// `currentProfileId` reste la source de vérité de l'identité d'écriture et
// `switchToProfile` son seul point d'écriture — mais plus aucun écran hors
// Studio ne l'expose comme un choix.

// ── ④ ARCHIVAGE (remplace la suppression, qui effaçait aussi les posts) ────
function confirmArchivePassion(profileId) {
  var pr = (state.user.profiles || []).find(function (p) { return p.id === profileId; });
  if (!pr) return;
  var et = _passionEtiquette(pr);
  // ⚠️ LA MÊME EXPRESSION QU'AU POINT D'ÉCRITURE (`archiverPassion`), et c'est
  // tout l'enjeu : ce filtre maison comptait le profil de REMPLISSAGE. Un
  // compte « remplissage + une vraie passion » en voyait DEUX ici — la porte
  // ouvrait la confirmation, annonçait le coût, l'utilisateur validait — et le
  // point d'écriture, lui, en comptait UNE et refusait. Lire, comprendre,
  // valider, se faire refuser : la leçon `meOpen` prise par son autre bout,
  // enfreinte par le correctif qui n'avait redressé qu'un des deux bouts.
  var vivantes = passionsVivantes().filter(function (p) { return !_estRemplissagePassion(p); });
  if (vivantes.length <= 1) {
    toast("Tu dois garder au moins une passion active");
    return;
  }
  // ⚠️ LA PORTE DU QUOTA, avant d'ouvrir la confirmation. Laisser l'utilisateur
  // lire, comprendre et valider un archivage qu'on refusera ensuite au point
  // d'écriture, c'est la moitié de la leçon de `meOpen` — garder la fonction qui
  // ÉCRIT ne suffit pas, il faut garder celle qui OUVRE LA PORTE.
  if (quotaChangementsAtteint()) { openPassionPaywall(); return; }
  var _restants = changementsPassionRestants();

  // ⚠️ On n'exige plus de « choisir d'abord une autre passion active » : la
  // refonte multi-passion retire cette notion de l'interface (§1), donc exiger
  // un geste qui n'existe plus serait un cul-de-sac. `archiverPassion` bascule
  // lui-même sur une autre passion vivante.
  //
  // ⚠️ LE COÛT EST ANNONCÉ AVANT LE GESTE. Un compteur qu'on découvre une fois
  // épuisé donne le sentiment d'avoir été piégé ; il est donc écrit dans la
  // confirmation, à chaque fois. Illimité (démo sans compte, ou kill switch) →
  // pas une ligne à l'écran : on ne montre pas un compteur qui ne compte rien.
  var _coutHTML = (_restants === Infinity) ? ""
    : '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:12px;'
      + 'padding:10px 12px;font-size:12.5px;color:var(--muted);line-height:1.5;margin-bottom:12px;" '
      + 'data-passion-cout="1">Ce changement en consommera <b>1</b> sur tes '
      + CHANGEMENTS_PASSION_OFFERTS + '. Il t\'en restera alors <b>' + Math.max(0, _restants - 1) + '</b>.</div>';

  openModal(
    '<div class="modal-handle"></div>'
    + '<div style="text-align:center;margin-bottom:16px;">'
    + '<div style="font-size:36px;margin-bottom:8px;">🗄️</div>'
    + '<div style="font-weight:800;font-size:16px;color:var(--text);">Archiver cette passion ?</div>'
    + '<div style="font-size:13px;color:var(--muted);margin-top:6px;line-height:1.5;">'
    + escapeHtml(et.emoji + " " + et.label) + ' quitte tes passions actives.<br/>'
    + '<b>Rien n\'est supprimé</b> : tes publications, activités, bobines et médias restent visibles dans « Toutes », et tu peux la restaurer quand tu veux.'
    + "</div></div>"
    + _coutHTML
    + '<div style="display:flex;gap:8px;">'
    + '<button class="btn ghost" data-passion-archive-annuler="1" style="flex:1;">Annuler</button>'
    + '<button class="btn primary" data-v8-archiver="' + escapeHtml(String(profileId)) + '" style="flex:1;">Archiver</button>'
    + "</div>"
  );
  // (#1552) Reliés par fermeture sur l'identifiant du rendu : rien n'est relu
  // dans le HTML. La modale est réécrite à chaque ouverture, donc des nœuds neufs.
  var _racine = document.getElementById("modalContent");
  _lierGestePassion(_racine, "[data-passion-archive-annuler]", function () { closeModal(); });
  _lierGestePassion(_racine, "[data-v8-archiver]", function () { archiverPassion(String(profileId)); });
}

// (#1552) Relie UN nœud de `racine` à une action, par fermeture. Jamais de
// script dans le HTML : l'action et ses arguments viennent des données du rendu.
function _lierGestePassion(racine, selecteur, action) {
  var n = racine && racine.querySelector(selecteur);
  if (n) n.addEventListener("click", function () { action(); });
  return n;
}

// Retire une passion de TOUS les filtres du profil. Appelée aux points
// d'ÉCRITURE (archivage, suppression) et jamais à l'affichage : une passion
// cochée puis archivée laisserait sinon un filtre que plus aucune bulle ne peut
// décocher — le rail ne rend que les passions vivantes.
function _retirerPassionDesFiltres(profileId) {
  try {
    _migrerFiltresPassion();
    state.user.profilePassionIds = (state.user.profilePassionIds || [])
      .filter(function (id) { return id !== profileId; });
    if (state.user.profilePostFilterId === profileId) state.user.profilePostFilterId = null;
    if (state.user.profileEventFilterId === profileId) state.user.profileEventFilterId = null;
  } catch (e) {}
}

// `silencieux` : l'échange (`echangerPassion`) archive puis restaure d'un seul
// geste. Il ne veut ni le toast intermédiaire, ni le re-rendu intermédiaire —
// l'écran afficherait une seconde l'état à deux passions, que l'utilisateur
// n'a jamais demandé. Rend `true` si l'archivage a bien eu lieu.
function archiverPassion(profileId, silencieux) {
  var pr = (state.user.profiles || []).find(function (p) { return p.id === profileId; });
  if (!pr) { closeModal(); return false; }
  if (pr.archived) { closeModal(); return false; }   // déjà rangée : rien à consommer
  // ⚠️ `passionsVivantes()` ET NON UN FILTRE MAISON : le profil de remplissage
  // (`_parDefaut`) n'est pas une passion active. Compté ici, il autorisait à
  // ranger sa DERNIÈRE vraie passion (« 2 vivantes, donc on peut en archiver
  // une ») et laissait un compte sans aucune passion possédée derrière une
  // garde qui promet exactement l'inverse. C'est aussi lui qui servait de
  // `_remplacante` à `currentProfileId` : on publiait alors sous une passion
  // qu'on ne possède pas.
  var vivantes = passionsVivantes().filter(function (p) { return !_estRemplissagePassion(p); });
  if (vivantes.length <= 1) { toast("Tu dois garder au moins une passion active"); closeModal(); return false; }
  // ⚠️ LE POINT D'ÉCRITURE, répété après la porte. Tout appelant futur passe
  // ici : `echangerPassion`, un test, un deep link, une main future. Le journal
  // refuse d'inscrire un quatrième archivage, et sans inscription on n'écrit
  // RIEN — le compteur ne peut donc pas diverger de l'état.
  if (!_inscrireChangementPassion(pr, "archive")) {
    closeModal();
    openPassionPaywall();
    return false;
  }
  // ⚠️ La passion de publication ne doit JAMAIS pointer une passion archivée :
  // `currentProfile()` rend `null` dans ce cas et tout le modèle suppose cet
  // état impossible. On rebascule ici, au POINT D'ÉCRITURE — pas à l'affichage,
  // qui ne persiste rien.
  if (state.user.currentProfileId === profileId) {
    var _remplacante = vivantes.find(function (p) { return p.id !== profileId; });
    if (_remplacante) state.user.currentProfileId = _remplacante.id;
  }

  pr.archived = true;
  pr.archivedAt = Date.now();
  // Un filtre qui pointait dessus le lâche — sinon l'écran se vide sans que rien
  // ne l'explique, et la seule commande capable de le décocher (sa bulle) vient
  // justement de disparaître du rail.
  _retirerPassionDesFiltres(profileId);
  // ⚠️ Et le FIL, surtout. Sa tuile quitte `renderProfileStrip` (qui ne rend
  // plus que les passions vivantes) mais la passion resterait dans
  // `_activeFeedPassions` : le filtre survivrait à sa propre commande. Si
  // c'était la seule sélectionnée, le Fil n'afficherait plus QUE la passion
  // qu'on vient de ranger, sans rien à l'écran pour en sortir.
  try {
    if (typeof setFeedPassions === "function" && typeof _activeFeedPassions !== "undefined"
        && _activeFeedPassions.has(pr.passion)) {
      setFeedPassions(Array.from(_activeFeedPassions).filter(function (x) { return x !== pr.passion; }));
    }
  } catch (e) {
    if (typeof diagLog === "function") diagLog("v8_archive_filtre_fil " + (e && e.message));
    else if (window.console && console.error) console.error("[ui-v8] filtre du fil :", e);
  }
  saveState();
  // Passions seules : ni pseudo, ni bio, ni avatar, ni confidentialité.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch (e) {} }
  _resyncStudioSiVisible();
  if (silencieux) return true;
  closeModal();
  renderProfilesScreen();
  if (typeof renderProfileStrip === "function") { try { renderProfileStrip(); } catch (e) {} }
  var et = _passionEtiquette(pr);
  var _reste = changementsPassionRestants();
  toast("🗄️ " + et.label + " archivée — rien n'a été supprimé"
    + (_reste === Infinity ? "" : " · " + _reste + " changement" + (_reste > 1 ? "s" : "") + " restant" + (_reste > 1 ? "s" : "")));
  return true;
}

// `silencieux` : voir `archiverPassion`. Rend `true` si la passion est revenue.
function restaurerPassion(profileId, silencieux) {
  var pr = (state.user.profiles || []).find(function (p) { return p.id === profileId; });
  if (!pr) return false;
  // ⚠️ LA LISTE DES ARCHIVÉES EST UNE PORTE D'ACQUISITION, ELLE AUSSI. Sans ce
  // garde, un compte au plafond en archivait une, en restaurait deux, et se
  // retrouvait à quatre vivantes : le plafond n'aurait tenu que sur le chemin
  // qu'on avait pensé à garder.
  //
  // ⚠️ MAIS UNE PORTE FERMÉE DOIT DIRE PAR OÙ PASSER. Avant le 2026-09-02 ce
  // chemin ouvrait une fenêtre payante muette : la passion archivée refusait de
  // revenir, la liste des archives se faisait remplacer par la fenêtre, et il
  // n'y avait plus rien à cliquer. C'est le défaut rapporté après essai réel
  // — « je n'ai plus jamais pu revenir à la passion que j'avais archivée ».
  // On passe donc l'id de la CIBLE : la fenêtre propose l'échange, qui est la
  // sortie réelle.
  if (pr.archived && plafondPassionsAtteint()) {
    try { openPassionPaywall({ restaurer: pr.id }); } catch (e) {}
    return false;
  }
  pr.archived = false;
  delete pr.archivedAt;
  // Date du geste : c'est elle qui arbitre la fusion avec un blob serveur plus
  // ancien (app-02) — sans elle, la réactivation était annulée à la réouverture.
  pr.restoredAt = Date.now();
  // ⚠️ RESTAURER, C'EST POSSÉDER. Sans cette ligne, réactiver un remplissage
  // archivé consommait un changement et ne faisait RÉAPPARAÎTRE RIEN — ni
  // carte, ni bulle, ni compteur, puisque `passionsVivantes()` l'écarte. Un
  // geste payant sans effet visible est pire qu'un refus.
  delete pr._parDefaut;
  try { _inscrireChangementPassion(pr, "restore"); } catch (e) {}
  // Symétrique d'`archiverPassion`, qui l'avait retirée du Fil : sans ça, un
  // aller-retour archiver→restaurer perdait le réglage, en silence.
  ajouterPassionAuFil(pr.passion);
  saveState();
  // Passions seules : ni pseudo, ni bio, ni avatar, ni confidentialité.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch (e) {} }
  _resyncStudioSiVisible();
  if (silencieux) return true;
  closeModal();
  renderProfilesScreen();
  if (typeof renderProfileStrip === "function") { try { renderProfileStrip(); } catch (e) {} }
  toast("✅ " + _passionEtiquette(pr).label + " est de retour dans tes passions");
  // ⚠️ PLUS RIEN À ROUVRIR ICI. La liste des archivées vit dans la page, sous les
  // cartes : `renderProfilesScreen()` (ci-dessus) vient de la repeindre avec une
  // ligne de moins. La modale qu'on rouvrait à sa place n'existe plus.
  return true;
}

// ── L'ÉCHANGE : ranger l'une pour reprendre l'autre, d'un seul geste ───────
// C'est la SORTIE que le compte au plafond n'avait pas. Elle ne contourne rien :
// elle enchaîne les deux gestes existants, dans l'ordre qui garde l'invariant
// (on libère AVANT de reprendre — l'inverse buterait sur le plafond), et elle
// consomme exactement UN changement, celui de l'archivage.
//
// ⚠️ AUCUNE COPIE DE LOGIQUE. Elle appelle `archiverPassion` et
// `restaurerPassion`, les deux seuls points d'écriture. Deux façons de ranger
// une passion auraient divergé au premier correctif — c'est très exactement ce
// qui est arrivé à `sharePostInFeed` / `shareReelInFeed` dans ce dépôt.
//
// ⚠️ ET SI LA RESTAURATION ÉCHOUE, ON REMET LA RANGÉE EN PLACE. Sans cette
// reprise, un échec laisserait le compte avec DEUX passions et un changement
// consommé pour rien : il aurait payé un échange qui n'a pas eu lieu.
function echangerPassion(idArchivee, idVivante) {
  var cible = (state.user.profiles || []).find(function (p) { return p.id === idArchivee && p.archived; });
  var sortante = (state.user.profiles || []).find(function (p) { return p.id === idVivante && !p.archived; });
  if (!cible || !sortante) { toast("Cette passion n'est plus disponible"); return false; }
  if (cible.id === sortante.id) return false;

  if (!archiverPassion(sortante.id, true)) return false;   // quota refusé, ou dernière vivante
  if (!restaurerPassion(cible.id, true)) {
    // Reprise : la place libérée n'a servi à rien, on la rend.
    try {
      sortante.archived = false;
      delete sortante.archivedAt;
      var j = journalPassions();
      // On retire l'inscription qu'on vient de poser : le changement n'a pas eu lieu.
      for (var i = j.entries.length - 1; i >= 0; i--) {
        if (j.entries[i] && j.entries[i].type === "archive" && j.entries[i].passion === sortante.passion) {
          // (l'entrée la plus récente pour cette passion : c'est la nôtre)
          j.entries.splice(i, 1);
          break;
        }
      }
      if (typeof ajouterPassionAuFil === "function") ajouterPassionAuFil(sortante.passion);
      saveState();
    } catch (e) {
      if (typeof diagLog === "function") diagLog("echange_passion_reprise " + (e && e.message));
      else if (window.console && console.error) console.error("[passions] reprise d'échange :", e);
    }
    toast("L'échange n'a pas abouti — rien n'a changé");
    return false;
  }

  closeModal();
  renderProfilesScreen();
  if (typeof renderProfileStrip === "function") { try { renderProfileStrip(); } catch (e) {} }
  if (typeof renderFeed === "function") { try { renderFeed(); } catch (e) {} }
  var _reste = changementsPassionRestants();
  toast("🔄 " + _passionEtiquette(sortante).label + " rangée · " + _passionEtiquette(cible).label + " de retour"
    + (_reste === Infinity ? "" : " · " + _reste + " changement" + (_reste > 1 ? "s" : "") + " restant" + (_reste > 1 ? "s" : "")));
  return true;
}

// ⚠️ `openArchivedPassions` A ÉTÉ RETIRÉE avec sa dernière porte (2026-09-03).
// Elle rendait la liste des archivées dans une MODALE, ouverte par le lien
// « Passions archivées (N) » de `#profilesQuotaSub` — un lien que la page
// « Mes passions » remplace par une section repliable, en clair, sous les
// cartes. Une cible supprimée emporte tout ce qui la vise : gardée, cette
// fonction serait devenue une huitième fonction globale sans appelant, du genre
// que l'audit du 2026-06-10 a trouvé sept fois. Son unique constructeur de
// lignes (`_lignesArchiveesHTML`) est resté, lui, et sert la page.

// ══════════════════════════════════════════════════════════════════════════
// LA LISTE DES PASSIONS ARCHIVÉES  (2026-09-02)
// ──────────────────────────────────────────────────────────────────────────
// « Il faut les enregistrer et en faire une liste. » Avant, la seule trace
// d'une passion rangée était un LIEN, dans `#profilesQuotaSub`, à l'intérieur
// de `#passionManager` — un panneau `hidden` qu'on n'ouvre que depuis le menu
// ⋯ du profil. Trois portes fermées devant une passion qu'on venait de ranger :
// du point de vue de l'utilisateur, elle avait disparu.
//
// Elle est maintenant écrite EN CLAIR, sous les cartes, avec sa date et son
// issue — et REPLIABLE depuis le 2026-09-03. La modale `openArchivedPassions`
// a été retirée le même jour : elle n'avait plus de porte.
//
// ⚠️ AUCUN NOUVEAU MAGASIN. Les archives sont les entrées `archived:true` de
// `state.user.profiles`, comme depuis le lot UI-8 : une seconde liste tenue en
// parallèle aurait divergé de la première au premier correctif, et c'est
// justement ce que la colonne jsonb `profiles.passions` a déjà coûté.
// ⚠️ FRÈRE de `#profileList`, jamais son enfant : `renderProfilesScreen`
// réécrit `#profileList.innerHTML` en entier à chaque rendu.
// ══════════════════════════════════════════════════════════════════════════
function _dateCourtePassion(ts) {
  var n = Number(ts);
  if (!n || !isFinite(n)) return "";
  try {
    return new Date(n).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  } catch (e) { return ""; }
}

// ⚠️ REPLIABLE, ET L'ÉTAT DU REPLI VIT EN MÉMOIRE — pas dans le DOM. Le
// conteneur est réécrit en entier à chaque rendu (`renderProfilesScreen` est
// rappelée par toute archive, toute réactivation, tout retour sur l'écran) :
// lire l'état sur le nœud qu'on s'apprête à détruire l'aurait perdu à chaque
// geste. Il démarre OUVERT — une passion rangée doit rester visible sans un
// geste de plus, c'est tout le défaut corrigé le 2026-09-02.
var _passionArchiveDeplie = true;

function togglePassionArchive() {
  _passionArchiveDeplie = !_passionArchiveDeplie;
  try { renderPassionArchiveBox(); } catch (e) { _passionsPageEchec("archive_repli", e); }
  _passionsPageTel("passions_archives_repli", {
    ouvert: _passionArchiveDeplie,
    archivees: passionsArchivees().length,
  });
}

function renderPassionArchiveBox() {
  var box = document.getElementById("passionArchiveBox");
  if (!box) return;
  if (!passionsUnifieesActives()) { box.hidden = true; box.innerHTML = ""; return; }

  var archivees = passionsArchivees().slice().sort(function (a, b) {
    return (Number(b.archivedAt) || 0) - (Number(a.archivedAt) || 0);
  });
  if (!archivees.length) { box.hidden = true; box.innerHTML = ""; return; }

  var ouvert = !!_passionArchiveDeplie;
  // ⚠️ PLUS DE PHRASE « leur contenu est conservé ». Elle disait une chose vraie
  // au mauvais endroit : une liste qu'on doit rassurer en trois lignes à chaque
  // ouverture. La garantie est passée dans l'aide (« ? » de l'en-tête), où on
  // va la chercher une fois, et la liste ne porte plus que ce qui change.
  box.innerHTML = '<button type="button" class="passions-arch-head" id="passionArchiveToggle"'
    + ' aria-expanded="' + (ouvert ? "true" : "false") + '" aria-controls="passionArchiveList">'
    + '<span class="passions-arch-titre">Passions archivées (' + archivees.length + ")</span>"
    + '<span class="passions-arch-chevron' + (ouvert ? " est-ouvert" : "") + '" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'
    + "</span></button>"
    + '<div class="v8-switch-list" id="passionArchiveList"' + (ouvert ? "" : " hidden") + ">"
    + _lignesArchiveesHTML(archivees) + "</div>"
    // Le motif du refus est écrit UNE fois, sous la liste, et seulement quand il
    // s'applique : répété sur chaque ligne il serait devenu du décor.
    + (ouvert && _passionReactivationBloquee()
        ? '<p class="passions-arch-motif" data-passion-reactivation="bloquee">'
          + escapeHtml(PASSION_REACTIVATION_MOTIF) + "</p>"
        : "");
  // (#1552) Le conteneur est réécrit à chaque rendu : nœuds neufs, un seul
  // écouteur chacun. Chaque « Réactiver » est relié à SA passion par fermeture
  // sur `archivees` (même ordre que les lignes), jamais par relecture du HTML.
  _lierGestePassion(box, "#passionArchiveToggle", function () { togglePassionArchive(); });
  var _boutonsRestaurer = box.querySelectorAll("#passionArchiveList [data-v8-restaurer]");
  archivees.forEach(function (pr, i) {
    var b = _boutonsRestaurer[i];
    if (!b) return;
    var _id = String(pr.id);
    b.addEventListener("click", function () { restaurerPassion(_id); });
  });
  box.hidden = false;
}

// ⚠️ UN SEUL CONSTRUCTEUR DE LIGNE, partagé par le panneau et par la modale.
// Deux rendus de la même liste auraient divergé au premier ajustement — et
// c'est la liste qui dit à l'utilisateur ce qu'il possède encore.
// ⚠️ LA RÉACTIVATION EST IMPOSSIBLE QUAND LE PLAFOND EST ATTEINT **ET** LE QUOTA
// ÉPUISÉ, ET DANS CE SEUL CAS. Reprendre une passion demande alors d'en archiver
// une autre — ce qui coûte le changement qu'on n'a plus. Les deux autres états
// AGISSENT : sous le plafond la réactivation est directe et gratuite ; au
// plafond avec un changement en réserve, `restaurerPassion` propose l'échange.
//
// ⚠️ UN SEUL LIBELLÉ, « Réactiver », dans les trois états. Les trois libellés
// d'avant (« Restaurer » / « Échanger » / « Indisponible ») faisaient porter au
// BOUTON l'explication du quota : l'utilisateur devait deviner la règle en
// lisant un mot qui changeait sous ses yeux. La règle est désormais écrite en
// toutes lettres, sous la liste, et le bouton ne dit plus que son geste.
//
// ⚠️ IL N'EST PLUS `disabled` DEPUIS LE 2026-09-04, ET C'EST UN REVIREMENT
// ASSUMÉ. Il l'était « pas seulement grisé », pour qu'aucun chemin ne puisse
// atteindre `restaurerPassion` alors que l'écran annonce refuser. Le résultat
// mesuré chez Benjamin : un `<button disabled>` n'envoie pas son `onclick`,
// donc le tap ne produisait RIEN — et son verdict n'a pas été « c'est bloqué »
// mais « réactiver ne fonctionne pas ». Un refus qui ne se prononce pas est
// indiscernable d'une panne. Le bouton garde son aspect gris (`.est-bloquee`),
// son `aria-disabled`, son `title` et le motif écrit sous la liste, mais il
// RÉPOND : `restaurerPassion` ouvre `openPassionPaywall({restaurer})`, qui dit
// que les changements sont épuisés. C'est la règle de la fiche 16 — une porte
// fermée doit dire par où passer — appliquée jusqu'au bout.
// ⚠️ ET LA GARDE N'A PAS BOUGÉ D'UN POUCE : elle vit dans `restaurerPassion`,
// point d'écriture, exactement comme le plafond. Retirer `disabled` ne
// réactive AUCUNE passion — le verrou « appelée directement, elle ne ramène pas
// la passion en douce » de `mes-passions-page.spec.js` ⑩ bis le mesure déjà.
function _passionReactivationBloquee() {
  try { return plafondPassionsAtteint() && quotaChangementsAtteint(); }
  catch (e) { return false; }
}

var PASSION_REACTIVATION_MOTIF = "Réactivation possible lorsqu'un changement sera disponible.";

function _lignesArchiveesHTML(archivees) {
  var bloque = _passionReactivationBloquee();
  return archivees.map(function (pr) {
    var et = _passionEtiquette(pr);
    var quand = _dateCourtePassion(pr.archivedAt);
    return '<div class="v8-switch-row" data-v8-archived="' + escapeHtml(String(pr.id)) + '">'
      + '<span class="v8-switch-emoji" aria-hidden="true">' + escapeHtml(et.emoji) + "</span>"
      + '<span class="v8-switch-name">' + escapeHtml(et.label)
      + (quand ? '<span style="display:block;font-weight:400;font-size:11px;color:var(--muted);">Archivée le '
                 + escapeHtml(quand) + "</span>" : "")
      + "</span>"
      // ⚠️ NI `disabled` NI `aria-disabled` (2026-09-04). Les deux DÉSARMENT :
      // le premier n'envoie pas l'`onclick`, le second retire la commande aux
      // lecteurs d'écran et à toute automatisation — Playwright refuse de
      // cliquer un `aria-disabled="true"` avec « element is not enabled », ce
      // qui a d'ailleurs révélé le défaut. Poser l'un ou l'autre sur un bouton
      // qui RÉPOND serait mentir ; ne rien dire de l'état serait pire. L'état
      // vit donc dans le NOM ACCESSIBLE (`aria-label`), dans l'aspect
      // (`.est-bloquee`), dans le `title` et dans le motif écrit sous la liste.
      + '<button type="button" class="v8-switch-go' + (bloque ? " est-bloquee" : "") + '"'
      + ' data-v8-restaurer="' + escapeHtml(String(pr.id)) + '"'
      + (bloque ? ' data-v8-reactivation="bloquee" title="' + escapeHtml(PASSION_REACTIVATION_MOTIF) + '"'
                  + ' aria-label="Réactiver ' + escapeHtml(et.label)
                  + ' — indisponible pour le moment, appuie pour savoir pourquoi"'
                : ' data-v8-reactivation="ouverte"')
      + '>'
      + "Réactiver</button>"
      + "</div>";
  }).join("");
}

// ══════════════════════════════════════════════════════════════════════════
// L'EN-TÊTE DE LA PAGE « MES PASSIONS »  (2026-09-03)
// ──────────────────────────────────────────────────────────────────────────
// Trois nœuds, une seule source de vérité pour chacun :
//   ① `#passionsResume`     « X passions actives sur N »
//   ② `#profilesQuotaSub`   l'alerte de quota, ou la ligne d'information
//   ③ `#nouveauProfilLien`  la porte d'ajout, ouverte ou réellement désarmée
//
// ⚠️ AUCUN NOMBRE ÉCRIT EN DUR. `X` est `nbPassionsVivantes()`, `N` est
// `PASSIONS_OFFERTES`, le quota vient de `changementsPassionRestants()`. Les
// trois nœuds lisent les MÊMES fonctions : une seconde source dirait faux dès
// le premier ajout, et c'est exactement ce que le compteur tenu à côté du
// journal des changements avait déjà coûté.
//
// ⚠️ LE PLAFOND PEUT NE PAS S'APPLIQUER. `passionsRestantesOffertes()` rend
// `Infinity` sous la coupure du sélecteur plat, et `changementsPassionRestants()`
// rend `Infinity` pour un visiteur sans compte ou en démo. Dans ces cas on
// n'écrit NI « sur N » NI d'alerte : annoncer une limite qui ne borne rien est
// un mensonge, et une alerte permanente n'alerte plus de rien.
// ══════════════════════════════════════════════════════════════════════════
function _rendrePagePassionsEntete() {
  var vivantes = nbPassionsVivantes();
  var plafondActif = false;
  try { plafondActif = plafondPassionsActif(); } catch (e) {}
  var restants = changementsPassionRestants();
  var plein = plafondPassionsAtteint();

  // ① Le résumé.
  var resume = document.getElementById("passionsResume");
  if (resume) {
    resume.innerHTML = '<svg class="passions-resume-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
      + ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19"/>'
      + '<circle cx="10" cy="8" r="3.2"/><path d="M20 19v-1.4a3.5 3.5 0 0 0-2.6-3.4"/>'
      + '<path d="M15.4 5.2a3.2 3.2 0 0 1 0 5.6"/></svg>'
      + '<span class="passions-resume-mot" data-passion-resume="1"><b>' + vivantes + "</b> passion"
      + (vivantes > 1 ? "s" : "") + " active" + (vivantes > 1 ? "s" : "")
      + (plafondActif ? " sur " + PASSIONS_OFFERTES : "") + "</span>";
    resume.hidden = false;
  }

  // ② Le quota. L'ALERTE ne paraît que si le quota est RÉELLEMENT épuisé.
  var sub = document.getElementById("profilesQuotaSub");
  if (sub) {
    if (restants === Infinity) {
      sub.innerHTML = "";
      sub.className = "section-subtitle passions-quota";
      sub.removeAttribute("data-passion-quota");
      sub.removeAttribute("role");
      sub.style.display = "none";
    } else if (restants <= 0) {
      sub.className = "section-subtitle passions-quota est-alerte";
      sub.setAttribute("data-passion-quota", "epuise");
      // `role="status"` et non `alert` : l'information est une contrainte de
      // l'écran, pas un incident — un lecteur d'écran ne doit pas être coupé.
      sub.setAttribute("role", "status");
      sub.innerHTML = '<svg class="passions-quota-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
        + ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        + '<circle cx="12" cy="12" r="9.2"/><path d="M12 11v5.2"/><path d="M12 7.6h.01"/></svg>'
        + '<span data-passion-compteur="1">Aucun changement disponible pour le moment.</span>';
      sub.style.display = "";
    } else {
      sub.className = "section-subtitle passions-quota";
      sub.setAttribute("data-passion-quota", "disponible");
      sub.removeAttribute("role");
      sub.innerHTML = '<span data-passion-compteur="1"><b>' + restants + "</b> changement"
        + (restants > 1 ? "s" : "") + " de passion disponible" + (restants > 1 ? "s" : "")
        + " sur " + CHANGEMENTS_PASSION_OFFERTS + ".</span>";
      sub.style.display = "";
    }
  }

  // ③ La porte d'ajout.
  var porte = document.getElementById("nouveauProfilLien");
  var mot = document.getElementById("nouveauProfilSous");
  if (porte) {
    var ferme = plafondActif && plein;
    porte.classList.toggle("is-plein", ferme);
    // ══════════════════════════════════════════════════════════════════════
    // ⚠️ ELLE RESTE ARMÉE, MÊME AU PLAFOND (2026-09-04). REVIREMENT ASSUMÉ.
    // ──────────────────────────────────────────────────────────────────────
    // La fiche 19 la DÉSARMAIT (`aria-disabled`, `role` et `tabindex` retirés,
    // `pointer-events: none`), au motif qu'une cible qui répond à un geste
    // qu'elle annonce refuser est une promesse trompeuse. Le raisonnement était
    // juste sur le papier ; à l'usage il produit exactement l'inverse.
    //
    // Mesuré sur l'appareil de Benjamin le 2026-09-04, et reproduit au
    // navigateur : un compte à trois passions — c'est-à-dire un compte NORMAL,
    // arrivé au bout de sa dotation — tape la porte et **rien ne se passe**.
    // Pas un toast, pas une fenêtre, pas un mot. Le verdict de l'utilisateur
    // n'est pas « c'est plein », c'est « c'est cassé » : « ajouter une passion
    // ne fonctionne pas ». Un refus qui ne se prononce pas est indiscernable
    // d'une panne — et ce dépôt a déjà écrit la règle qui tranche (fiche 16) :
    // UNE PORTE FERMÉE DOIT DIRE PAR OÙ PASSER.
    //
    // Elle mène donc toujours à `openCreateProfile`, qui au plafond ouvre
    // `openPassionPaywall()` : la fenêtre nomme la limite, dit qu'aucun
    // paiement n'est ouvert, et donne la sortie réelle (« archives-en une pour
    // en activer une autre »). C'est le comportement de TOUTES les autres
    // portes d'acquisition — le Studio, `quickCreateProfile`,
    // `ajouterPassionAuCompte` — dont celle-ci était devenue la seule
    // exception muette. Et la boucle « mur → panneau → mur » reste fermée par
    // `_paywallCacheGerer()`, qui retire « Gérer mes passions » quand on tape
    // depuis le panneau déjà ouvert.
    //
    // ⚠️ DONC PAS D'`aria-disabled` NON PLUS. Le poser sur une cible qui répond
    // mentirait aux lecteurs d'écran, et `pointer-events` a quitté le CSS avec
    // lui : l'état « plein » est désormais VISUEL et TEXTUEL, jamais inerte.
    // `data-passion-porte` garde ses deux valeurs — c'est le marqueur d'état,
    // pas un marqueur d'inertie.
    // ══════════════════════════════════════════════════════════════════════
    porte.removeAttribute("aria-disabled");
    porte.setAttribute("role", "button");
    porte.setAttribute("tabindex", "0");
    porte.setAttribute("title", ferme
      ? "Limite de " + PASSIONS_OFFERTES + " atteinte — voir comment changer de passion"
      : "Ajouter une passion");
    porte.setAttribute("data-passion-porte", ferme ? "fermee" : "ouverte");
  }
  if (mot) {
    // Le motif du refus ET la sortie, dans la même ligne : « c'est plein » seul
    // laissait l'utilisateur devant un constat sans geste.
    mot.textContent = (plafondActif && plein)
      ? "Limite de " + PASSIONS_OFFERTES + " atteinte — appuie pour voir comment en changer"
      : "Ajoute une passion à ton profil et à ton fil.";
  }
}

// Sous la coupure `passio_ui_8="0"`, l'écran d'avant revient — et ce qui n'existe
// que pour la page « Mes passions » doit partir AVEC lui. Une cible supprimée
// emporte tout ce qui la vise : laissés en place, ces trois nœuds auraient gardé
// le texte du dernier rendu UI-8, dans un écran qui ne les connaît pas.
function _effacerPagePassionsEntete() {
  var resume = document.getElementById("passionsResume");
  if (resume) { resume.innerHTML = ""; resume.hidden = true; }
  var porte = document.getElementById("nouveauProfilLien");
  if (porte) {
    porte.classList.remove("is-plein");
    porte.removeAttribute("aria-disabled");
    porte.setAttribute("role", "button");
    porte.setAttribute("tabindex", "0");
    porte.removeAttribute("data-passion-porte");
  }
}

// ── Cartes de passion : gestes posés par écouteurs, sans script dans le HTML ──
// (#1543) Chaque nœud reçoit son écouteur DIRECTEMENT, par une fermeture sur
// l'identifiant d'origine (`ids`, dans l'ordre exact du rendu) : rien n'est
// relu ni interprété depuis le balisage. Les nœuds sont neufs à chaque rendu
// (`innerHTML`), donc deux rendus n'empilent jamais deux effets.
// ⚠️ Le « ⋯ » DOIT porter son propre écouteur : `_profileDotsOpen` ancre le
// menu sur `ev.currentTarget`. Les globaux sont résolus À L'APPEL (une suite
// peut les intercepter), jamais capturés au rendu.
function _brancherCartesPassions(list, ids, unifiees) {
  if (!list) return;
  var cartes = list.children;
  for (var i = 0; i < cartes.length && i < ids.length; i++) {
    (function (carte, id) {
      carte.addEventListener("click", function () {
        if (unifiees) openEditPassionProfile(id);
        else toggleProfileSelect(id);
      });
      var badge = carte.querySelector(".passion-photo-badge");
      if (badge) badge.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var inp = document.getElementById("passionPhoto_" + id);
        if (inp) inp.click();
      });
      var photo = carte.querySelector('input[id^="passionPhoto_"]');
      if (photo) {
        photo.addEventListener("click", function (ev) { ev.stopPropagation(); });
        photo.addEventListener("change", function (ev) { ev.stopPropagation(); changePassionPhoto(ev, id); });
      }
      var fond = carte.querySelector('input[id^="passionCover_"]');
      if (fond) {
        fond.addEventListener("click", function (ev) { ev.stopPropagation(); });
        fond.addEventListener("change", function (ev) { ev.stopPropagation(); changePassionCoverPhoto(ev, id); });
      }
      var dots = carte.querySelector(".profile-dots-btn");
      if (dots) dots.addEventListener("click", function (ev) { openPassionProfileMenu(ev, id); });
    })(cartes[i], ids[i]);
  }
}

function renderProfilesScreen() {
  renderMainProfile();
  // Le rail de passions se remonte à chaque rendu : le lot UI-7 reconstruit sa
  // barre d'onglets, et le rail doit rester juste au-dessus d'elle.
  try { renderProfilePassionRail(); } catch (e) { _v8Echec("rail_passions", e); }

  // 🔄 Initialiser la sélection des profils (multi-select), restaurée depuis la
  // dernière session (state.user.profileFilterIds), filtrée sur les profils existants.
  if (!window.profilesFilterSelection) {
    var _saved = (state.user && state.user.profileFilterIds) || [];
    var _valid = new Set((state.user.profiles || []).map(function(p){ return p.id; }));
    window.profilesFilterSelection = new Set(_saved.filter(function(id){ return _valid.has(id); }));
  }

  // Onglets de contenu : refléter la multi-sélection restaurée sur les icônes.
  _syncProfileTabButtons();

  const list = $("#profileList");
  const sub  = $("#profilesQuotaSub");

  // ── LOT UI-8 : les passions sont des UNIVERS rattachés au profil personnel ──
  // Plus de multisélection sur les cartes : le filtre de contenu a déménagé dans
  // « Publications » (et son jumeau dans « Activités »). Ici, une carte ne dit
  // plus qu'une chose — « avec laquelle je crée ? » — et le reste de la carte
  // ouvre l'édition existante (photo, couverture, bio).
  if (passionsUnifieesActives()) {
    _migrerFiltresPassion();

    // Comptages : une seule lecture d'`allEvents()` pour toutes les cartes.
    var _mesEvs = _myProfileEvents(9999);

    // ── L'en-tête de la page : le résumé, le quota, l'état de la porte ──────
    try { _rendrePagePassionsEntete(); } catch (e) { _passionsPageEchec("entete", e); }

    // ⚠️ L'EN-TÊTE ET LES CARTES DOIVENT COMPTER PAREIL (2026-09-22).
    // `_rendrePagePassionsEntete` lit `nbPassionsVivantes()`, qui exclut le
    // profil de REMPLISSAGE ; `passionsVivantes()`, lui, le RETOURNE en repli
    // (pour qu'un compte qui n'a que lui garde une passion de destination au
    // Studio). Un compte dans cet état lisait donc « 0 passion active sur 3 »
    // au-dessus d'UNE carte « Musique » — la carte étant le mensonge, pas le
    // compteur : il ne possède rien, et ses trois places sont libres. On retire
    // la carte ICI, sur cette page seulement, plutôt que de toucher l'autorité
    // et son repli dont dépendent dix autres surfaces. L'état vide de cette
    // page existe déjà (`refonte-multi-passion` ① quater).
    var _idsCartesV8 = [];
    list.innerHTML = passionsVivantes().filter(function (p) { return !_estRemplissagePassion(p); }).map(function (p) {
      _idsCartesV8.push(String(p.id));
      var et = _passionEtiquette(p);
      // Photo PARTAGÉE en calque par-dessus l'emoji (`photoPassionCalque`, app-02) :
      // une image absente laisse l'emoji, jamais un disque vide.
      var _pPhoto = photoBullePassion(p.passion, p, passionById(p.passion));
      var avatarStyle = "background:" + _couleurSure(p.color) + ";";
      var avatarContent = escapeHtml(et.emoji) + photoPassionCalque(_pPhoto);
      var _pCover = p.coverUrl || p.coverPhoto || null;
      var _pCoverSure = _pCover ? _cssUrl(urlMediaDirecte(_pCover)) : null;
      var coverStyle = _pCoverSure
        ? "background:linear-gradient(90deg, rgba(0,0,0,0.62), rgba(0,0,0,0.30)), url('" + _pCoverSure + "') center/cover;"
        : "";

      var nbPosts = (state.userPosts || []).filter(function (x) { return _postDeLaPassion(x, p); }).length;
      var nbEvs = _mesEvs.filter(function (e) { return e && e.passion === p.passion; }).length;
      var compte = nbPosts + " publication" + (nbPosts > 1 ? "s" : "") + " · " + nbEvs + " activité" + (nbEvs > 1 ? "s" : "");

      // ⚠️ TOUTES LES CARTES SONT IDENTIQUES, ET C'EST UNE RÈGLE PRODUIT.
      // Il n'existe AUCUNE passion principale, favorite ou prioritaire : plus de
      // pastille « Passion du Studio ✓ », plus de liseré d'élection (`is-active`),
      // plus de bio qui allongeait une carte sur deux. La passion d'une
      // publication se choisit AU STUDIO, au moment de publier (ADR-011 §3).
      // `currentProfileId` reste la source de vérité de l'identité d'écriture et
      // `switchToProfile` son seul point d'écriture — cet écran ne l'expose plus
      // comme un rang, parce qu'il n'en est pas un.
      return '<div class="profile-card v8-passion-card' + (_pCover ? " has-cover" : "") + '"'
        + ' data-v8-card="' + escapeHtml(String(p.id)) + '" style="' + coverStyle + 'touch-action:manipulation;"'
        + ' tabindex="0" data-tabulable="1" data-clavier="1">'
        + '<div class="avatar lg" style="' + avatarStyle + 'position:relative;">' + avatarContent
        + (badgePhotoPassionVisible(p.passion) ? '<div class="passion-photo-badge" role="button" tabindex="0" aria-label="Changer la photo de cette passion">📷</div>' : '')
        + '<input type="file" id="passionPhoto_' + escapeHtml(String(p.id)) + '" accept="image/*" style="display:none;"/>'
        + '<input type="file" id="passionCover_' + escapeHtml(String(p.id)) + '" accept="image/*" style="display:none;"/>'
        + '</div>'
        + '<div class="profile-card-body">'
        + '<div class="profile-card-name">' + escapeHtml(et.emoji) + " " + escapeHtml(et.label) + '</div>'
        + '<div class="v8-card-meta">' + escapeHtml(compte) + '</div>'
        + '</div>'
        + '<button class="profile-dots-btn" title="Options" aria-label="Options de la passion" aria-haspopup="menu">⋯</button>'
        + '</div>';
    }).join("");
    _brancherCartesPassions(list, _idsCartesV8, true);
  } else {

    _effacerPagePassionsEntete();

    if (sub) {
      // Plus de décompte verbeux : on garde uniquement la fonction Réinitialiser
      // quand une sélection est active, sinon rien.
      if (window.profilesFilterSelection.size > 0) {
        sub.innerHTML = `<span class="link" role="button" tabindex="0" data-tabulable="1">Réinitialiser</span>`;
        var _reinit = sub.querySelector(".link");
        if (_reinit) _reinit.addEventListener("click", function () { clearProfilesFilter(); });
        sub.style.display = "";
      } else {
        sub.innerHTML = "";
        sub.style.display = "none";
      }
    }

    const _idsCartesHisto = [];
    list.innerHTML = state.user.profiles.map(p => {
      _idsCartesHisto.push(String(p.id));
      const passion    = passionById(p.passion);
      const isSelected = window.profilesFilterSelection.has(p.id);
      const _pPhoto = photoBullePassion(p.passion, p, passion);
      const avatarStyle = `background:${_cssColor(p.color)};`;
      const avatarContent = escapeHtml(p.emoji) + photoPassionCalque(_pPhoto);

      // Photo de fond du profil passion (facultative) : voile sombre par-dessus
      // pour que le nom et la bio restent lisibles.
      const _pCover = p.coverUrl || p.coverPhoto || null;
      const _pCoverSure = _pCover ? _cssUrl(urlMediaDirecte(_pCover)) : null;
      const coverStyle = _pCoverSure
        ? `background:linear-gradient(90deg, rgba(0,0,0,0.62), rgba(0,0,0,0.30)), url('${_pCoverSure}') center/cover;`
        : "";

      return `<div class="profile-card ${isSelected?"selected":""} ${_pCover?"has-cover":""}" style="${coverStyle}${isSelected ? "border:2px solid var(--accent);" : ""}touch-action:manipulation;" data-profile-card="${escapeHtml(String(p.id))}" tabindex="0" data-tabulable="1" data-clavier="1">
        <div class="avatar lg" style="${avatarStyle}position:relative;">${avatarContent}
          ${badgePhotoPassionVisible(p.passion) ? `<div class="passion-photo-badge" role="button" tabindex="0" aria-label="Changer la photo de cette passion">📷</div>` : ""}
          <input type="file" id="passionPhoto_${escapeHtml(String(p.id))}" accept="image/*" style="display:none;"/>
          <input type="file" id="passionCover_${escapeHtml(String(p.id))}" accept="image/*" style="display:none;"/>
        </div>
        <div class="profile-card-body" style="flex:1;">
          <div class="profile-card-name">
            ${escapeHtml(passion.emoji)} ${escapeHtml(passion.label)}
          </div>
          ${p.bio ? `<div class="profile-card-bio">${escapeHtml(p.bio)}</div>` : ""}
        </div>
        <button class="profile-dots-btn" title="Options du profil" aria-label="Options du profil" aria-haspopup="menu" style="flex-shrink:0;">⋯</button>
      </div>`;
    }).join("");
    _brancherCartesPassions(list, _idsCartesHisto, false);
  }

  // La liste des archives, HORS des deux branches : sous kill switch elle doit
  // être RETIRÉE, pas laissée avec le contenu du rendu précédent. Une cible
  // supprimée emporte tout ce qui la vise.
  // ⚠️ `_passionsPageEchec` et non `_v8Echec` : la liste des archives est le seul
  // endroit où l'on retrouve une passion rangée. Une panne y donne un écran
  // amputé sans une erreur — précisément ce que la Sentinelle ne peut pas voir
  // si on ne le lui dit pas.
  try { renderPassionArchiveBox(); } catch (e) { _passionsPageEchec("archive_box", e); }

  // Contenu en dessous : filtré par l'onglet actif ET la multi-sélection
  renderProfileContent();


  // Aide §8 « premier retour Profil » : montrer comment créer un second profil
  // passion. Elle n'a de sens que si l'utilisateur en a exactement UN — celui
  // créé à l'inscription. Avec deux profils ou plus, il a déjà trouvé tout seul,
  // et le §8 interdit d'expliquer ce qui est acquis.
  // ⚠️ L'ANCRE dépend de l'écran réellement affiché. `montrerHint` refuse une
  // cible sans `offsetParent` — et la porte d'ajout vit maintenant dans le
  // panneau `#passionManager`, masqué tant qu'on ne l'ouvre pas : ancrer l'aide
  // sur `#nouveauProfilLien` la rendrait simplement invisible, sans que rien
  // n'échoue.
  //
  // ⚠️ L'ORDRE DE REPLI A CHANGÉ LE 2026-09-03, ET LE RAIL Y RECULE AU DERNIER
  // RANG. Il venait en second parce qu'il PORTAIT la bulle « + » : montrer le
  // rail, c'était montrer la porte. La bulle en est descendue dans
  // « Gérer mes passions » ; le rail ne montre plus que les passions qu'on a
  // DÉJÀ, et une aide qui dit « tu peux en ajouter une autre » en le désignant
  // montrerait exactement ce qu'on possède. Les portes réelles passent devant :
  // le crayon d'UI-6B puis le « ⋯ », qui ouvrent tous deux `openMainProfileMenu`
  // — le menu où vit « Gérer mes passions ».
  //
  // ⚠️ LE RAIL RESTE EN DERNIER RESSORT, ET CE N'EST PAS DU ZÈLE. Sous UI-6B le
  // « ⋯ » de la couverture est MASQUÉ (remplacé par le crayon), et sous le kill
  // switch c'est le crayon qui n'existe pas : aucune des deux portes n'est
  // visible dans tous les états. Sans ce dernier cran, l'aide disparaîtrait
  // dans l'un d'eux SANS ERREUR — `montrerHint` refuse une cible sans
  // `offsetParent` en silence, et `aides-contextuelles.spec.js` (§8, « avec un
  // seul profil, l'aide s'affiche ») serait alors rouge sans dire pourquoi.
  //
  // ⚠️ ON TESTE `offsetParent`, PAS L'EXISTENCE. La version d'avant se
  // contentait de `ecran.querySelector(".profile-dots-btn")` : sous UI-6B ce
  // nœud EXISTE et est masqué, donc l'ancre était retenue puis refusée — le
  // repli suivant n'était jamais atteint.
  try {
    if (typeof montrerHint === "function" && (state.user.profiles || []).length === 1) {
      setTimeout(function () {
        var ecran = document.getElementById("screen-profiles");
        if (!ecran || !ecran.classList.contains("active")) return;
        var ancre = "";
        [["#nouveauProfilLien", document.getElementById("nouveauProfilLien")],
         ["#v6bModifier", document.getElementById("v6bModifier")],
         ["#screen-profiles .profile-dots-btn", ecran.querySelector(".profile-dots-btn")],
         ["#v9ProfilePassions", document.getElementById("v9ProfilePassions")],
        ].some(function (c) {
          if (c[1] && c[1].offsetParent) { ancre = c[0]; return true; }
          return false;
        });
        if (!ancre) return;
        montrerHint("second_profil", ancre);
      }, 400);
    }
  } catch (e) {}
}

// 🔄 MULTI-SÉLECTION DES PROFILS (écran profil). Nom distinct de toggleProfileFilter
// (feed, _activeFeedPassions, plus bas) pour éviter la collision de noms qui masquait ce handler.
// Persiste la sélection de profils pour la restaurer à la prochaine session.
function _persistProfileFilter() {
  try {
    if (!state.user) return;
    state.user.profileFilterIds = [...(window.profilesFilterSelection || [])];
    saveState();
  } catch (e) {}
}

function toggleProfileSelect(profileId) {
  if (!window.profilesFilterSelection) {
    window.profilesFilterSelection = new Set();
  }

  if (window.profilesFilterSelection.has(profileId)) {
    window.profilesFilterSelection.delete(profileId);
  } else {
    window.profilesFilterSelection.add(profileId);
  }

  _persistProfileFilter();
  renderProfilesScreen();
}

function clearProfilesFilter() {
  if (!window.profilesFilterSelection) {
    window.profilesFilterSelection = new Set();
  }
  window.profilesFilterSelection.clear();
  _persistProfileFilter();
  renderProfilesScreen();
}

function switchToProfile(id) {
  state.user.currentProfileId = id;
  definirPassionStudioHorsProfil(null);
  const p = currentProfile();
  // switchToProfile ne force plus de filtre — l'utilisateur choisit lui-même
  saveState();
  // Lot UI-8 : le changement de passion active n'est JAMAIS muet — c'est avec
  // elle que l'utilisateur publiera ensuite. Le toast dit ce qui change
  // vraiment : l'univers de création, pas le compte.
  if (passionsUnifieesActives()) {
    try {
      var _et = _passionEtiquette(p || {});
      toast("Tu crées maintenant dans " + _et.label);
    } catch (e) {}
  }
  // Le profil actif = identité publique (1 ligne profiles par compte) → on la
  // resynchronise pour que la recherche/messagerie reflètent le bon pseudo.
  // Passions seules : ni pseudo, ni bio, ni avatar, ni confidentialité.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  // Flush immédiat de user_state pour persister le changement de profil actif.
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  renderTopbar();
  renderProfilesScreen();
  renderFeed();
  // Le Studio prend la passion active comme valeur par défaut : s'il est déjà
  // monté, son sélecteur doit suivre immédiatement (sinon la prochaine
  // publication partirait dans l'ancienne passion).
  // ⚠️ `#postPassion` est dans le markup statique : tester sa présence ne garde
  // RIEN. Ce qu'il faut tester, c'est que le Studio soit à l'écran — sinon
  // `renderStudio()` réécrit le <select> et écrase une passion choisie à la
  // main pour la publication en cours.
  _resyncStudioSiVisible();
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) { _v8Echec("strip_resync", e); }
}

// Repeint le sélecteur du Studio s'il est à l'écran — un seul point, appelé
// par la bascule ET par l'archivage/restauration (PRO-05, 2026-09-14) : après
// `archiverPassion('sport')`, `#postPassion` proposait encore `sport` et la
// publication partait dans un profil archivé.
function _resyncStudioSiVisible() {
  try {
    var _st = document.getElementById("screen-studio");
    if (_st && _st.classList.contains("active") && typeof renderStudio === "function") renderStudio();
  } catch (e) { _v8Echec("studio_resync", e); }
}

// ===== ÉDITION D'UN PROFIL PASSION (crayon sur la carte) =====
// Un seul point d'entrée par profil passion : photo, petite bio, et la
// suppression (déplacée ici — plus de corbeille sur la carte).
function openEditPassionProfile(profileId) {
  const p = (state.user.profiles || []).find(x => x.id === profileId);
  if (!p) return;
  const passion = passionById(p.passion);
  // ⚠️ Lot UI-8 : cette modale est désormais ouverte par TOUTE la surface de la
  // carte de passion. Y laisser « Supprimer ce profil » — qui efface aussi
  // `state.userPosts` — mettrait la suppression destructrice à deux taps, plus
  // près qu'avant le lot. Sous UI-8, c'est l'archivage, et lui seul.
  const _v8 = passionsUnifieesActives();
  // La photo de la passion est PARTAGÉE (2026-12-02) : on montre celle que tout
  // le monde voit, et « Changer » n'existe que pour qui en a le droit.
  const photo = photoBullePassion(p.passion, p, passion);
  const _photoModifiable = badgePhotoPassionVisible(p.passion);
  const cover = p.coverUrl || p.coverPhoto || null;

  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Modifier « ${escapeHtml(passion.label)} »</div>

    <div class="field">
      <span>Photo de la passion</span>
      <div style="display:flex;gap:10px;align-items:center;">
        <div style="position:relative;overflow:hidden;width:56px;height:56px;border-radius:50%;flex-shrink:0;background:${_cssColor(p.color || "#8b5cf6")};display:flex;align-items:center;justify-content:center;font-size:24px;">${escapeHtml(p.emoji || "")}${photoPassionCalque(photo)}</div>
        ${_photoModifiable
          ? `<button class="btn ghost" data-passion-edit="photo">Changer</button>`
          : `<span class="passion-photo-commune" style="font-size:12px;color:var(--muted);">La même pour tous les passionnés</span>`}
      </div>
    </div>

    <div class="field">
      <span>Photo de fond</span>
      <div style="display:flex;gap:10px;align-items:center;">
        <div style="flex:1;height:60px;border-radius:12px;border:1px solid var(--border);${cover && _cssUrl(passioThumb(cover, 880)) ? "background:url('" + _cssUrl(passioThumb(cover, 880)) + "') center/cover;" : "background:var(--bg-deep);"}"></div>
        <button class="btn ghost" style="white-space:nowrap;" data-passion-edit="fond">Changer</button>
      </div>
      ${cover ? `<button class="btn ghost" style="margin-top:6px;font-size:12px;padding:8px;color:var(--muted);" data-passion-edit="retirer-fond">Retirer la photo de fond</button>` : ""}
    </div>

    <label class="field">
      <span>Ce que tu partages ici <span style="font-weight:400;color:var(--muted);" id="passionBioCount">${(p.bio||"").length}/150</span></span>
      <textarea class="textarea" id="editPassionBio" maxlength="150" placeholder="Décris ce que tu partages avec cette passion…" style="min-height:80px;">${escapeHtml(p.bio||"")}</textarea>
    </label>

    <div style="display:flex;gap:8px;margin-top:12px;">
      <button class="btn ghost" data-passion-edit="annuler">Annuler</button>
      <button class="btn primary" style="flex:1;" data-passion-edit="sauver">Sauvegarder</button>
    </div>

    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
      ${_v8 ? `<button class="btn ghost" data-v8-archiver-lien="1" style="width:100%;font-size:13px;padding:12px;">Archiver cette passion</button>`
            : `<button class="btn ghost" data-passion-edit="supprimer" style="width:100%;font-size:13px;padding:12px;color:#ef4444;">Supprimer ce profil</button>`}
    </div>`);

  // (#1552) Gestes reliés par fermeture sur `p.id` et `passion.label` du rendu,
  // jamais relus dans le HTML. La modale est réécrite à chaque ouverture (et à
  // chaque réouverture après une photo) : des nœuds neufs, un écouteur chacun.
  const _racine = document.getElementById("modalContent");
  const _pid = p.id;
  const _label = passion.label;
  if (_photoModifiable) _lierGestePassion(_racine, '[data-passion-edit="photo"]', function () { _editPassionPhotoFromModal(_pid); });
  _lierGestePassion(_racine, '[data-passion-edit="fond"]', function () { _editPassionCoverFromModal(_pid); });
  if (cover) _lierGestePassion(_racine, '[data-passion-edit="retirer-fond"]', function () { removePassionCover(_pid); });
  _lierGestePassion(_racine, '[data-passion-edit="annuler"]', function () { closeModal(); });
  _lierGestePassion(_racine, '[data-passion-edit="sauver"]', function () { savePassionProfile(_pid); });
  if (_v8) _lierGestePassion(_racine, "[data-v8-archiver-lien]", function () { closeModal(); setTimeout(function () { confirmArchivePassion(_pid); }, 200); });
  else _lierGestePassion(_racine, '[data-passion-edit="supprimer"]', function () { closeModal(); setTimeout(function () { confirmDeleteProfile(_pid, _label); }, 200); });

  const ta = document.getElementById("editPassionBio");
  const cnt = document.getElementById("passionBioCount");
  if (ta && cnt) ta.addEventListener("input", () => cnt.textContent = `${ta.value.length}/150`);
}

// Changement de photo depuis la modale d'édition d'un profil passion : le
// recadreur ouvre sa propre modale → on mémorise la bio saisie et on rouvre.
function _editPassionPhotoFromModal(profileId) {
  window._editPassionDraft = { id: profileId, bio: document.getElementById("editPassionBio")?.value || "" };
  const inp = document.getElementById("passionPhoto_" + profileId);
  if (inp) inp.click();
}

function _editPassionCoverFromModal(profileId) {
  window._editPassionDraft = { id: profileId, bio: document.getElementById("editPassionBio")?.value || "" };
  const inp = document.getElementById("passionCover_" + profileId);
  if (inp) inp.click();
}

function removePassionCover(profileId) {
  const p = (state.user.profiles || []).find(x => x.id === profileId);
  if (!p) return;
  const bio = document.getElementById("editPassionBio")?.value || "";
  delete p.coverPhoto; delete p.coverUrl;
  p.bio = normaliserTexteMultiligne(bio);
  saveState();
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch(e) {} }
  renderProfilesScreen();
  openEditPassionProfile(profileId);
  toast("Photo de fond retirée");
}

function _reopenEditPassionAfterPhoto() {
  const d = window._editPassionDraft;
  if (!d) return;
  window._editPassionDraft = null;
  setTimeout(function() {
    openEditPassionProfile(d.id);
    const ta = document.getElementById("editPassionBio");
    const cnt = document.getElementById("passionBioCount");
    if (ta) { ta.value = d.bio || ""; if (cnt) cnt.textContent = ta.value.length + "/150"; }
  }, 220);
}

function savePassionProfile(profileId) {
  const p = (state.user.profiles || []).find(x => x.id === profileId);
  if (!p) { closeModal(); return; }
  if (contientInterdit(document.getElementById("editPassionBio")?.value || "")) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  p.bio = normaliserTexteMultiligne(document.getElementById("editPassionBio")?.value || "");
  saveState();
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  // ⚠️ La carte de passion telle qu'un VISITEUR la voit est servie par la colonne
  // jsonb `profiles.passions`, alimentée UNIQUEMENT par `supaSavePassionState`. Sans
  // cet appel, modifier la bio d'une passion ne changeait rien pour les autres :
  // la nouvelle bio n'atteignait le public qu'au prochain geste qui, par hasard,
  // republiait le profil (changer de passion active, renommer son pseudo…).
  //
  // ⚠️ CE FUT `supaUpsertProfile` — et la fusion du 2026-08-31 l'y avait REMIS,
  // dans les quatre chemins de cette famille (photo, couverture, retrait de
  // couverture, bio). Ce nom ne désigne plus la même chose : depuis la séparation
  // des autorités, ce n'est qu'un ALIAS d'`ensure`, qui n'écrit AUCUN champ d'une
  // ligne existante. Le défaut que ce commentaire décrit était donc revenu,
  // silencieusement et à l'identique — l'appel restait présent, la fonction
  // existait, l'écriture ne partait plus. C'est le pire genre de régression de
  // fusion : elle ne se voit ni dans le diff ni à l'exécution.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch(e) {} }
  closeModal();
  renderProfilesScreen();
  toast("Passion mise à jour", "success");
}

function confirmDeleteProfile(profileId, passionLabel) {
  var profiles = state.user.profiles || [];
  if (profiles.length <= 1) {
    toast("Tu dois garder au moins 1 passion");
    return;
  }
  openModal('\
    <div class="modal-handle"></div>\
    <div style="text-align:center;margin-bottom:16px;">\
      <div style="font-size:40px;margin-bottom:8px;">🗑</div>\
      <div style="font-weight:800;font-size:16px;color:var(--text);">Supprimer ce profil ?</div>\
      <div style="font-size:13px;color:var(--muted);margin-top:6px;">Le profil <b>' + escapeHtml(passionLabel) + '</b> et tous ses posts seront supprimés.</div>\
    </div>\
    <div style="display:flex;gap:8px;">\
      <button class="btn ghost" data-passion-suppr-annuler="1" style="flex:1;">Annuler</button>\
      <button class="btn primary" data-passion-suppr-confirmer="1" style="flex:1;background:#ef4444;">Supprimer</button>\
    </div>\
  ');
  // (#1552) Fermeture sur l'identifiant reçu, jamais relu dans le HTML.
  var _racine = document.getElementById("modalContent");
  _lierGestePassion(_racine, "[data-passion-suppr-annuler]", function () { closeModal(); });
  _lierGestePassion(_racine, "[data-passion-suppr-confirmer]", function () { deleteProfile(profileId); });
}

function deleteProfile(profileId) {
  var profiles = state.user.profiles || [];
  if (profiles.length <= 1) { toast("Tu dois garder au moins 1 profil"); closeModal(); return; }
  var _supprime = profiles.find(function (p) { return p.id === profileId; });
  state.user.profiles = profiles.filter(function(p) { return p.id !== profileId; });
  state.userPosts = state.userPosts.filter(function(p) { return p.profileId !== profileId; });
  if (state.user.currentProfileId === profileId) {
    // ⚠️ Le repli doit désigner une passion VIVANTE : sinon supprimer la
    // dernière non archivée rendait active une passion rangée — un état que
    // tout le lot UI-8 suppose impossible.
    // ⚠️ Hors remplissage : l'id persisté ne doit pas diverger de l'autorité
    // (`currentProfile()`, app-02), qui, elle, l'écarte déjà à la lecture.
    var _vivantes = passionsVivantes().filter(function (x) { return !_estRemplissagePassion(x); });
    state.user.currentProfileId = (_vivantes[0] || state.user.profiles[0]).id;
  }
  // selectedFeedPassions ne contient pas d'IDs de profil, rien à nettoyer ici
  // ⚠️ Les filtres du PROFIL, si : depuis le passage en multisélection, une
  // passion supprimée qui y resterait serait un filtre que plus aucune bulle ne
  // peut décocher (le rail ne rend que les passions existantes). Même raison
  // qu'à l'archivage, et même point d'écriture.
  _retirerPassionDesFiltres(profileId);
  // Et le Fil, même geste qu'`archiverPassion` : une passion qui n'est plus au
  // compte ne doit pas continuer à filtrer un fil où aucune bulle ne la montre.
  try {
    if (_supprime && _supprime.passion && typeof setFeedPassions === "function"
        && _activeFeedPassions.has(_supprime.passion)
        && !(state.user.profiles || []).some(function (x) { return x && x.passion === _supprime.passion; })) {
      setFeedPassions(Array.from(_activeFeedPassions).filter(function (x) { return x !== _supprime.passion; }), { save: false });
    }
  } catch (e) {}
  saveState();
  // Re-synchronise le profil public pour retirer la passion supprimée de la
  // liste affichée aux autres.
  // Passions seules : ni pseudo, ni bio, ni avatar, ni confidentialité.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  // Flush immédiat de user_state pour ne pas perdre la suppression si l'utilisateur
  // se déconnecte dans les 2500ms suivantes.
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  closeModal();
  renderProfilesScreen();
  renderProfileStrip();
  toast("Profil supprimé");
}

function renderProfileStrip() {
  const box = document.getElementById("profileStrip");
  if (!box) return;
  // Lot UI-8 : une passion archivée ne pèse plus sur le Fil. Rien n'est
  // supprimé — la restaurer la fait revenir ici telle quelle.
  var profiles = passionsUnifieesActives() ? passionsVivantes() : (state.user.profiles || []);

  // ⚠️ Toute passion qui FILTRE le fil doit avoir sa bulle (ADR-010 : une passion
  // sert à choisir le contenu du fil — une préférence de lecture invisible n'est
  // pas une préférence, c'est un piège).
  //
  // Défaut mesuré : l'onboarding fait choisir jusqu'à 7 passions et les met TOUTES
  // dans `_activeFeedPassions` (`setFeedPassions(selectedPassions)`), mais ne crée
  // qu'UNE passion (`passionsProfil = [primaire]`). Ce rail ne dessinait que les
  // passions AYANT un profil : les autres décidaient réellement de ce qui entrait
  // dans le fil, sans tuile pour les voir ni les décocher. Un compte neuf ayant
  // coché 3 passions voyait donc une seule bulle et un fil nourri par trois.
  //
  // On complète donc avec les passions actives sans profil. Ce sont des entrées
  // d'AFFICHAGE : rien n'est créé dans `state.user.profiles`, et les décocher les
  // fait disparaître d'elles-mêmes.
  //
  // ⚠️ VISITEUR SEULEMENT DEPUIS LE 2026-09-18. Pour un compte, les passions
  // du fil SONT celles du compte (`interetsBornesAuCompte`, app-02) : la borne
  // est posée à l'ÉCRITURE (`setFeedPassions`), et ce rail n'en rajoute aucune
  // à l'affichage — le Fil et le Profil comptent les mêmes bulles. Défaut
  // mesuré en production : quatre intérêts d'exploration jamais attachés au
  // compte faisaient SEPT bulles ici pour « 3 PASSIONS » au Profil. Un
  // visiteur, lui, n'a que ses intérêts : ils restent peints.
  try {
    var _avecProfil = {};
    profiles.forEach(function (p) { _avecProfil[p.passion] = 1; });
    var _bornes = (typeof interetsBornesAuCompte === "function") && interetsBornesAuCompte();
    var _orphelines = _bornes ? [] : Array.from(_activeFeedPassions).filter(function (id) { return id && !_avecProfil[id]; });
    if (_orphelines.length) {
      profiles = profiles.concat(_orphelines.map(function (id) {
        var pas = passionById(id);
        return { id: "_interet_" + id, passion: id, emoji: (pas && pas.emoji) || "✨", _interetSeul: true };
      }));
    }
  } catch (e) {}

  // ⚠️ PAS DE RETOUR ANTICIPÉ QUI EMPORTE « SUIVIS ». Ce garde vidait le rail
  // dès qu'aucune passion n'était résoluble — et il emportait donc la tuile
  // « Suivis » avec lui, puisqu'elle vit dans ce même rail depuis le
  // 2026-08-31. Conséquence : un compte sans passion mais QUI SUIT des gens
  // n'avait plus aucune commande pour voir leurs publications. Il ne pouvait
  // pas non plus en sortir, la vue étant persistée.
  //
  // ⚠️ Le défaut existait déjà sur `main`, où la tuile était construite APRÈS
  // ce retour : il n'est pas né du déplacement, il devient seulement visible
  // maintenant que cette tuile est la seule porte vers les comptes suivis.
  // Le cas n'est pas théorique : c'est l'état d'un compte neuf, et c'est
  // exactement celui qu'exerce `gate-sans-app`.
  var _sansPassion = (profiles.length === 0);

  // ⚠️ « SUIVIS » EST DE RETOUR DANS CE RAIL (2026-08-31), sur demande de
  // Benjamin après essai de la preview : « je préfère que tu mettes Suivis avec
  // les passions à afficher comme avant ; ça rajoute encore une ligne en haut,
  // pas confortable ». Le commutateur « Accueil / Suivis » posé au-dessus par
  // ADR-010 est retiré : sur un écran de téléphone, deux lignes de chrome en
  // moins valent mieux qu'une taxonomie propre.
  //
  // ⚠️ CE QUI NE REVIENT PAS EN ARRIÈRE. L'ancienne tuile inversait
  // `_showFollowingFeed`, une variable de session NON persistée : elle repartait
  // à faux à chaque ouverture, donc suivre quelqu'un n'avait aucun effet
  // durable. Celle-ci pilote `state.feedFollowingOn`, sauvegardé. Même place,
  // même geste, mais le défaut de fond reste corrigé.
  //
  // ⚠️ ELLE N'EST PLUS EXCLUSIVE DES PASSIONS (refonte multi-passion). La
  // version d'ADR-010 grisait les passions dès que « Suivis » était allumé,
  // parce que le moteur ne les consultait alors pas : la contradiction était
  // rendue impossible plutôt qu'affichée. Le moteur fait désormais l'UNION des
  // trois familles de critères (`renderFeed`, app-02), donc les cocher ensemble
  // a un effet réel — et le rail doit les montrer TOUTES actives en même temps.
  // Cocher une passion ne décoche plus « Suivis », et réciproquement.
  var enSuivis = (typeof feedFollowingSelected === "function") ? feedFollowingSelected() : true;
  var hasPassionFilter = _activeFeedPassions.size > 0;
  box.classList.toggle("has-filter", hasPassionFilter || enSuivis);

  // Aucun chiffre sur les bulles (2026-11-13) : voir `passionTileHTML` (app-02).
  // ⚠️ Le rendu de la bulle est CENTRALISÉ dans `passionTileHTML` (app-02) : le
  // Profil affiche exactement la même, et deux copies auraient divergé.
  var followingTile = passionTileHTML({
    emoji: "👥",
    label: "Suivis",
    photoUrl: imageDemo("photo-1529156069898-49953e39b3ac", "avatar"),
    avatarStyle: "background:linear-gradient(135deg, rgba(139, 92, 246, 0.15), rgba(124, 58, 237, 0.10));",
    selected: enSuivis,
    dimmed: !enSuivis,
    action: "feedFollowing",
    title: "Suivis",
    tileKey: "__suivis__",
  });

  var tilesHTML = followingTile + (_sansPassion ? [] : profiles).map(function(p) {
    const passion = passionById(p.passion);
    // Une passion cochée reste cochée quel que soit l'état de « Suivis » : les
    // critères sont additifs. Le grisé ne signale plus qu'une chose — « ce
    // critère-ci n'est pas coché » — et jamais « il est sans effet ».
    const isSelected = _activeFeedPassions.has(p.passion);
    const isDimmed = !isSelected && (hasPassionFilter || enSuivis);
    return passionTileHTML({
      // ⚠️ Le référentiel D'ABORD, l'entrée persistée ensuite. Une passion
      // ajoutée avant le correctif de `passionById` porte un « ✨ » ÉCRIT dans
      // `state.user.profiles` : sans cette préférence, la bulle garderait
      // l'emoji générique même après réparation. `_passionEtiquette` (rail du
      // Profil) applique déjà cet ordre — le Fil en était le seul survivant.
      emoji: passion.emoji || p.emoji,
      label: passion.label,
      // La photo PARTAGÉE de la passion, la même au Fil, au Profil et chez les
      // autres (2026-12-02, `photoBullePassion`, app-02) — elle a remplacé la
      // photo personnelle que l'utilisateur posait sur SA passion.
      photoUrl: photoBullePassion(p.passion, p, passion),
      fallbackUrl: passionPhotoFallback(p.passion),
      selected: isSelected,
      dimmed: isDimmed,
      action: "feedPassion", arg: p.passion,
      title: passion.label,
      tileKey: p.passion,
    });
  }).join("");

  // ⚠️ PAS DE BULLE « AJOUTER » ICI (demande de Benjamin, 2026-09-01 : « la
  // bulle de rajout de passion doit être sur le profil, pas dans le fil »).
  // Le rail du Fil est une commande de LECTURE — il dit ce qu'on veut voir. Y
  // poser la porte d'acquisition mélangeait deux gestes, et surtout plaçait
  // devant une offre payante quelqu'un qui voulait seulement filtrer son fil.
  // La porte unique est la bulle « + » du rail du Profil
  // (`renderProfilePassionRail`), à côté des passions qu'on possède.

  // Perf : appelé à chaque renderFeed — pas de rebuild si rien n'a changé
  // (les tuiles portent des photos Unsplash : re-set innerHTML = re-décodage/flash).
  // ⚠️ `ecrireRailCoulissant` (app-02), pas `innerHTML` : le rail défile
  // horizontalement, et une réécriture brute renverrait la rangée tout à gauche
  // — donc hors de vue la bulle qu'on vient de cocher, si elle était à droite.
  if (box._lastHtml !== tilesHTML) { ecrireRailCoulissant(box, tilesHTML); box._lastHtml = tilesHTML; }
  // Liaison de la tuile « Suivis » (app-02), rail réutilisé OU reconstruit :
  // le drapeau du nœud évite toute double liaison.
  lierTuileSuivis(box);
}

// ⚠️ `ouvrirRecherchePassionsCompte` A ÉTÉ RETIRÉE ICI LE 2026-09-03, avec la
// bulle « + » du rail du Profil qui était son unique appelant. Même raison que
// pour `ouvrirRecherchePassionsFil`, retirée le 2026-09-01 avec la bulle du
// Fil : une fonction globale sans appelant est exactement ce que l'audit du
// 2026-06-10 a trouvé sept fois, et elle survit d'autant plus facilement
// qu'elle ne casse rien.
//
// ⚠️ ELLE N'EST PAS « DÉPLACÉE » DANS LE PANNEAU : la porte de `#passionManager`
// appelle `openCreateProfile`, qui n'est pas son équivalent.
//
// ⚠️ ET LA DIFFÉRENCE N'EST PAS LE PLAFOND. Les deux le gardaient — celle-ci
// indirectement, par le `placesRestantes() <= 0` de
// `PassioFlatUI.ouvrirAjoutPassions`, qui appelle le même `openPassionPaywall`.
// Écrire l'inverse aurait laissé croire qu'une porte non gardée a existé, et
// aurait rendu suspecte une règle qui, elle, est bien tenue aux deux bouts.
// La différence est le REPLI : `openCreateProfile` garde le plafond PUIS, si le
// sélecteur plat est coupé (`flat_passions_v1="0"`), rend encore sa modale de
// choix historique. Celle-ci déléguait à `PassioFlatUI` sans repli — sous la
// coupure, `ouvrirAjoutPassions` rendait `false` et le tap était mort, sans un
// message.

// ══════════════════════════════════════════════════════════════════════════
// TROIS PASSIONS OFFERTES, LES SUIVANTES SERONT PAYANTES (2026-09-01)
// ──────────────────────────────────────────────────────────────────────────
// ⛔ DÉCISION REMPLACÉE PAR ADR-013 (2026-11-12) : les passions sont illimitées
// pour tous, définitivement, et un membre ne paie jamais. Le récit ci-dessous
// reste pour l'histoire ; le plafond ne s'arme plus que sur un appareil de test
// (`plafondPassionsArme`), et aucune fenêtre n'annonce plus d'offre payante.
//
// Demande de Benjamin : « 3 profils gratuits, le reste payant ; pour l'instant
// tu bloques et tu mets une fenêtre qui annonce que ça sera payant » — puis,
// une minute plus tard : « ne mets pas de valeur, tu mets juste que ça va être
// payant mais pas de tarif pour l'instant ». AUCUN MONTANT N'EST AFFICHÉ.
//
// ⚠️ CE N'EST PAS UN RETOUR DE L'ÉCONOMIE INTERNE RETIRÉE PAR ADR-009. L'ADR
// interdit une monnaie intermédiaire (Passia, points, étoiles) et prévoit
// explicitement qu'« un paiement futur devra être un paiement DIRECT en monnaie
// réelle ». Un abonnement est exactement ce cas-là. Rien de ce que l'ADR a
// retiré n'est réintroduit : ni solde, ni pack, ni prix libellé en jeton.
//
// ⚠️ LE PLAFOND VIT SOUS LE DRAPEAU `flat_passions_v1`, ET C'EST DÉLIBÉRÉ.
// Le drapeau est COUPÉ par défaut : aucun compte de production ne se voit donc
// imposer une limite qu'il n'avait pas hier. Couper le drapeau rend le
// comportement historique — passions illimitées — à l'octet près.
//
// ⚠️ ON COMPTE LES PASSIONS VIVANTES, PAS LES ENTRÉES. Écart ASSUMÉ avec la
// règle héritée du lot UI-8 (« archiver ne libère pas d'emplacement payant ») :
// sans cet écart, un compte au plafond n'aurait AUCUNE sortie — il ne pourrait
// ni ajouter, ni échanger, et la fenêtre lui annoncerait une offre fermée sans
// rien lui proposer. Le plafond se lit donc « trois passions À LA FOIS », ce
// que la fenêtre dit en toutes lettres.
//
// ⚠️ ET IL NE REFERME PAS LA PORTE DÉROBÉE ④ DU LOT UI-8. Là-bas, le paywall
// barrait la RESTAURATION d'une passion déjà possédée, en comptant les
// archivées : on réclamait de l'argent pour reprendre ce qu'on avait déjà.
// Ici, restaurer une passion archivée est GRATUIT tant qu'on reste sous trois
// vivantes, et la fenêtre nomme le geste qui débloque.
// ══════════════════════════════════════════════════════════════════════════
const PASSIONS_OFFERTES = 3;

// ══════════════════════════════════════════════════════════════════════════
// LE QUOTA DE CHANGEMENTS  (2026-09-02, après essai réel de Benjamin)
// ──────────────────────────────────────────────────────────────────────────
// « Sinon les utilisateurs archivent autant de passions qu'ils veulent et
//   changent quand ils veulent, et la fonction payante n'est plus utile. »
//
// Le plafond de TROIS PASSIONS VIVANTES, seul, ne borne rien : archiver libère
// une place, donc un compte pouvait posséder l'intégralité du référentiel en
// faisant tourner ses trois emplacements, gratuitement et indéfiniment. Ce que
// l'offre payante vend, ce n'est pas « trois passions » — c'est la LIBERTÉ D'EN
// CHANGER. C'est donc le CHANGEMENT qui est compté.
//
// ① LE GESTE COMPTÉ EST L'ARCHIVAGE D'UNE PASSION VIVANTE, et lui seul.
//    C'est le seul geste qui libère une place : sans lui on ne dépasse jamais
//    trois passions, avec lui on en obtient une de plus. Compter aussi la
//    restauration ferait payer DEUX FOIS le même échange ; compter les trois
//    premiers ajouts ferait payer la dotation initiale.
//
// ② REPRENDRE UNE PASSION QU'ON POSSÈDE DÉJÀ RESTE GRATUIT sous le plafond.
//    C'est la porte dérobée ④ du lot UI-8, refermée le 2026-09-01 : réclamer de
//    l'argent pour reprendre ce qu'on avait déjà rangé. Elle le reste — le
//    compteur ne s'incrémente pas à la restauration.
//
// ③ LA DÉMO SANS COMPTE EST ILLIMITÉE. Exigence explicite : un visiteur qui
//    essaie l'application ne rencontre AUCUN plafond et AUCUN compteur. Le
//    quota — le plafond de trois comme le compteur de changements — ne
//    s'applique qu'à un COMPTE. `comptePassioReel()` en décide, et une seule
//    fois : deux définitions divergentes du mot « compte » seraient exactement
//    l'écart qui se voit chez l'utilisateur avant de se voir dans le code.
//
// ④ LE JOURNAL EST LA LISTE, et la liste est le journal. Benjamin demande
//    qu'on « enregistre les passions archivées et qu'on en fasse une liste » :
//    les passions archivées restent dans `state.user.profiles` (source unique,
//    jamais dupliquée dans un second magasin qui divergerait), et chaque
//    mouvement est inscrit dans `state.user.passionChanges.entries`. Le
//    compteur se LIT donc dans le journal — il n'est pas un nombre à part qui
//    pourrait mentir sur son propre historique.
// ══════════════════════════════════════════════════════════════════════════
const CHANGEMENTS_PASSION_OFFERTS = 3;

// ⚠️ `MY_UID` N'EST PAS UNE PREUVE DE COMPTE (leçon du lot « première visite ») :
// `getMyUserId()` fabrique un identifiant local `u_xxxxxxxx` pour TOUT LE MONDE
// au chargement du script. Seul un uuid Supabase prouve un compte.
var _RE_UUID_PASSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un compte existe-t-il sur cet appareil ? Deux preuves, chacune suffisante —
// exactement celles de `PassioFirstRun.compteExistant()`, dont c'est le miroir :
// l'onboarding local mené à son terme, ou un uuid Supabase connu. On NE délègue
// PAS à `PassioFirstRun` : ce module a sa propre coupure (`first_run_experience_v1`),
// et un quota qui s'éteindrait avec le drapeau d'un AUTRE lot serait une porte
// dérobée par kill switch.
//
// ⚠️ `state` vaut `null` — pas `undefined` — avant `loadState()`.
function comptePassioReel() {
  try {
    var s = (typeof state !== "undefined") ? state : null;
    if (s && s.onboarded) return true;
    var v = null;
    try { if (typeof MY_UID !== "undefined" && MY_UID) v = MY_UID; } catch (e) {}
    if (!v) { try { v = localStorage.getItem("passio_uid"); } catch (e) {} }
    return !!(typeof v === "string" && _RE_UUID_PASSION.test(v));
  } catch (e) { return false; }
}

// ⚠️ LE PLAFOND EST UNIVERSEL, LE QUOTA DE CHANGEMENTS NE L'EST PAS.
// Ces deux règles ont été confondues une première fois, et le trou était réel :
// mesuré le 2026-09-02, un visiteur atteignait `#screen-profiles`, y trouvait
// « Ajouter une passion » (la porte d'ajout n'est PAS gardée par
// `requireAuthentication` — le lot « première visite » la laisse ouverte
// délibérément), en ajoutait HUIT, puis créait son compte : `state.onboarded`
// basculait et il gardait ses huit passions vivantes, définitivement au-dessus
// du plafond. Le miroir exact de la dette de démo — un CRÉDIT de démo — et il
// défaisait l'offre payante aussi sûrement que la rotation illimitée.
//
// La demande est « dans la démo sans compte, illimité ; sur un compte créé,
// limiter à trois CHANGEMENTS » : c'est le CHANGEMENT qui est exempté en démo,
// pas le nombre de passions. Le plafond de trois vivantes reste donc ce qu'il
// était avant ce lot — universel — et le visiteur qui s'inscrit arrive dans son
// dû, sans qu'on ait rien à lui reprendre au passage.
// ══════════════════════════════════════════════════════════════════════════
// LE MODE « PASSIONS ILLIMITÉES »  (2026-09-04, demande de Benjamin)
// ──────────────────────────────────────────────────────────────────────────
// « Mets mon compte test en illimité avec les passions pour les tests. »
//
// ⚠️ CE N'EST PAS UNE COUPURE DE LOT, C'EST UNE ADHÉSION. Toutes les autres
// bascules de ce dépôt (`flat_passions_v1`, `passio_ui_8`, `passio_ui_4a5`…)
// ne savent qu'ENLEVER : seule la valeur « 0 » décide, rien n'est jamais écrit
// pour activer. Celle-ci fait l'inverse — elle n'existe que si on l'ALLUME,
// explicitement, sur cet appareil. Le défaut du produit reste donc le produit :
// trois passions, trois changements.
//
// ⚠️ ELLE EST LUE À UN SEUL ENDROIT, ET C'EST CE QUI LA REND SÛRE. Les deux
// interrupteurs de tout le système de quota sont `plafondPassionsActif()` et
// `quotaChangementsActif()` : TOUT le reste en découle par lecture —
// `passionsRestantesOffertes` → Infinity, donc `plafondPassionsAtteint` → faux,
// donc les gardes d'`ajouterPassionAuCompte`, de `restaurerPassion`, du Studio
// et de `PassioFlatUI.placesRestantes` s'ouvrent ; `changementsPassionRestants`
// → Infinity, donc `quotaChangementsAtteint` → faux, donc
// `_inscrireChangementPassion` n'échoue plus, `confirmArchivePassion` n'ouvre
// plus la fenêtre payante et `_passionReactivationBloquee` rend faux. Poser le
// drapeau à chaque porte aurait laissé la prochaine porte l'oublier — la faute
// exacte que `quickCreateProfile` et le Studio ont déjà commise sur le plafond.
//
// ⚠️ ET L'ÉCRAN NE MENT PAS. `_rendrePagePassionsEntete` n'écrit « sur N » que
// si `plafondPassionsActif()`, et n'affiche l'alerte de quota que si
// `changementsPassionRestants()` est un nombre fini : les deux mentions
// disparaissent d'elles-mêmes, sans une ligne de plus. Annoncer une limite qui
// ne borne rien est un mensonge (règle de la fiche 19).
//
// ⚠️ AUCUNE PORTE DÉROBÉE OUVERTE. C'est du client vanilla : n'importe qui peut
// déjà écrire `state.user.profiles` depuis la console de son navigateur, et
// c'est le SERVEUR qui décidera d'un jour facturer. Ce drapeau ne desserre
// aucune RLS et n'écrit rien en base que la console ne puisse écrire seule.
// ══════════════════════════════════════════════════════════════════════════
var CLE_PASSIONS_ILLIMITEES = "passio_passions_illimitees_v1";

// ══════════════════════════════════════════════════════════════════════════
// ⚠️ ET DEPUIS LE 2026-09-18, CE MODE EST RÉSERVÉ À UN SEUL COMPTE
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « il y a un mode illimité pour les passions, applique-le
// seulement pour le compte passioadmin@gmail.com. Tous les autres non, moi seul
// doit en bénéficier. »
//
// Jusqu'ici le drapeau était un fait de l'APPAREIL : une ligne de
// `localStorage` — ou un `window.PASSIO_PASSIONS_ILLIMITEES` de console —
// suffisait, sur n'importe quel téléphone et pour n'importe quel compte, à
// lever le plafond de trois passions ET le quota de trois changements. Le
// commentaire ci-dessus assume la porte dérobée (« la console peut déjà écrire
// `state.user.profiles` »), ce qui reste vrai ; mais ce n'est pas une raison
// pour que le PRODUIT l'offre en un tap, dans ses propres Paramètres, à tout le
// monde.
//
// ⚠️ LE DISCRIMINANT EST L'ADRESSE DE LA SESSION, ET IL ÉCHOUE FERMÉ. Pas de
// session lisible, pas de `user.email`, une autre adresse → le plafond et le
// quota s'appliquent. C'est l'INVERSE VOULU de la porte d'admission 18+
// (`requireAdmission`, app-07), qui échoue OUVERT parce qu'elle double une
// frontière déjà tenue par la RLS : ici rien ne double la garde, donc un
// inconnu ne doit jamais être servi. Refuser à tort à l'éditeur ne coûte qu'une
// reconnexion ; accorder à tort, c'est très exactement le défaut qu'on referme.
//
// ⚠️ ON LIT LA SESSION, JAMAIS `MY_UID` NI L'ÉTAT LOCAL. `getMyUserId()`
// fabrique un `u_<aléatoire>` pour tout visiteur, et `state.user` est un
// fichier de l'appareil que la console réécrit : ni l'un ni l'autre ne prouve
// un compte. Seul le jeton du SDK le fait, et `_sessionSdkPersistee()` (app-08)
// est le SEUL endroit du dépôt qui le lit — on n'en écrit pas une deuxième
// copie (règle du 2026-09-13 : une seule lecture du jeton pour tous les
// verdicts, deux copies du parsing finissent toujours par diverger).
//
// ⚠️ CE DROIT N'EST PAS CELUI DE CRÉER DES PASSIONS, et il ne peut pas l'être :
// le plafond des créations (3 à vie) est tenu par le SERVEUR (`creer_passion` +
// `public.passion_quotas`), et AUCUN drapeau client ne lève un plafond serveur.
// Ce qui se lève ici, ce sont les DEUX limites locales : passions vivantes et
// changements.
// ══════════════════════════════════════════════════════════════════════════
var COMPTE_PASSIONS_ILLIMITEES = "passioadmin@gmail.com";

// L'adresse du compte connecté, normalisée, ou "" si rien ne la prouve.
// ⚠️ Normalisée aux DEUX bouts (blancs + casse) : une adresse ne se compare
// jamais octet à octet — « PassioAdmin@Gmail.com » est le même compte, et le
// jeton porte ce que le fournisseur a écrit, pas ce qu'on a tapé.
function _emailSessionCourante() {
  try {
    if (typeof _sessionSdkPersistee !== "function") return "";
    var s = _sessionSdkPersistee();
    var m = s && s.user && s.user.email;
    return m ? String(m).trim().toLowerCase() : "";
  } catch (e) { return ""; }
}

// La SEULE autorité du droit. Ses trois lecteurs (`passionsIllimitees`, la
// bascule, le bouton) ne re-testent rien — même contrat que `nomCompteValide`.
function compteAutorisePassionsIllimitees() {
  return _emailSessionCourante() === COMPTE_PASSIONS_ILLIMITEES;
}

function passionsIllimitees() {
  // ⚠️ LE DROIT SE VÉRIFIE AVANT LE DRAPEAU, et l'ordre est le lot entier : un
  // `window.PASSIO_PASSIONS_ILLIMITEES = true` posé plus loin ne doit jamais
  // court-circuiter la garde. Aucun autre compte ne passe, par aucune des deux
  // portes.
  if (!compteAutorisePassionsIllimitees()) return false;
  try { if (window.PASSIO_PASSIONS_ILLIMITEES === true) return true; } catch (e) {}
  try { if (window.PASSIO_PASSIONS_ILLIMITEES === false) return false; } catch (e) {}
  try { return localStorage.getItem(CLE_PASSIONS_ILLIMITEES) === "1"; } catch (e) { return false; }
}

// ══════════════════════════════════════════════════════════════════════════
// LE LANCEMENT GRATUIT  (2026-11-01, `docs/PLAN_MONETISATION_2026-11-01.md`)
// ──────────────────────────────────────────────────────────────────────────
// « C'est parti, je lance l'app en gratuit, mets tout en place. »
//
// Le plafond de trois passions et le quota de trois changements ne servent
// qu'à l'offre payante — qui n'existe pas (`openPassionPaywall` le dit : aucun
// paiement possible). Mesuré le 01/11 : 14 comptes, aucune connexion sur sept
// jours. À cette échelle le mur ne rapporte rien et coûte la découverte : plus
// de passions = plus de croisements = plus de rencontres. Il est donc LEVÉ
// POUR TOUT LE MONDE, par le chemin même du mode « passions illimitées » de
// l'éditeur — déjà construit et verrouillé : `plafondPassionsActif()` rend faux,
// donc `passionsRestantesOffertes` → Infinity, le quota (`quotaChangementsActif`)
// tombe avec lui, l'écran retire seul « sur N » et l'alerte de quota.
//
// ⚠️ LEVÉ DÉFINITIVEMENT (ADR-013, 2026-11-12) : PASSIO+ est abandonné, et le
// plafond ne sera jamais vendu. Le mécanisme reste dans le code, armable sur un
// appareil (les suites qui l'éprouvent), comme limite anti-abus de secours :
// le réarmer pour tous demanderait de rouvrir l'ADR, jamais une constante.
//   • Un compte qui a pris cinq passions pendant le lancement les GARDE : la
//     fusion n'ajoute que sous le plafond, elle ne rétrograde jamais l'état
//     serveur (`reinjecterProfilsLocauxBornes`, fiche 16).
//   • Un changement fait pendant le lancement ne sera JAMAIS facturé : le
//     journal fige `compte: quotaChangementsActif()` À L'ÉCRITURE — faux ici.
//
// ⚠️ LE SENS DE L'INTERRUPTEUR EST CELUI DU RIDEAU D'ACCÈS (2026-09-11) : levé
// par défaut, il ne s'ARME que sur adhésion explicite de l'appareil
// (`localStorage[CLE_PLAFOND_PASSIONS] = "1"` ou `window.PASSIO_PLAFOND_PASSIONS
// = true`). C'est ce que font les suites qui éprouvent le plafond. Armer une
// limite sur SON appareil ne donne rien à personne ; aucune lecture ne lève
// une limite que le produit applique.
//
// ⚠️ CE QUI N'EST PAS LEVÉ : les TROIS CRÉATIONS de passion (noms absents du
// catalogue de 1 908) sont tenues par le SERVEUR (`creer_passion` +
// `public.passion_quotas`), et un drapeau client ne lève jamais un plafond
// serveur. Elles servent aussi d'anti-abus et passent en modération.
// ══════════════════════════════════════════════════════════════════════════
var PLAFOND_PASSIONS_EN_VIGUEUR = false;
var CLE_PLAFOND_PASSIONS = "passio_plafond_passions_v1";

function plafondPassionsArme() {
  if (PLAFOND_PASSIONS_EN_VIGUEUR) return true;
  try { if (window.PASSIO_PLAFOND_PASSIONS === true) return true; } catch (e) {}
  try { return localStorage.getItem(CLE_PLAFOND_PASSIONS) === "1"; } catch (e) { return false; }
}

function plafondPassionsActif() {
  if (!plafondPassionsArme()) return false;
  if (passionsIllimitees()) return false;
  try { return typeof PassioFlatUI !== "undefined" && PassioFlatUI.actif(); }
  catch (e) { return false; }
}

// Le quota de CHANGEMENTS, lui, ne s'applique qu'à un compte : essayer
// l'application, c'est ranger et reprendre autant qu'on veut.
// ⚠️ La garde d'illimité est répétée ici et n'est PAS redondante : elle survit
// à toute évolution qui rendrait ces deux fonctions indépendantes.
function quotaChangementsActif() {
  if (passionsIllimitees()) return false;
  return plafondPassionsActif() && comptePassioReel();
}

// La bascule, appelée depuis les Paramètres → Démo. Elle DIT ce qu'elle fait et
// repeint tout de suite ce qui en dépend : la page « Mes passions » affiche ou
// retire « sur N », l'alerte de quota, l'état de la porte et celui des boutons
// « Réactiver ». Sans ce re-rendu, l'écran garderait l'état d'avant la bascule
// et on croirait le drapeau sans effet.
function basculerPassionsIllimitees() {
  // ⚠️ LA GARDE EST RÉPÉTÉE ICI, ET ELLE N'EST PAS REDONDANTE : le bouton est
  // masqué pour les autres comptes, mais cette fonction est GLOBALE — la
  // console, un onclick recopié ou un futur raccourci l'atteignent. Sans elle,
  // le drapeau s'écrirait pour quelqu'un qui n'en tire rien : un interrupteur
  // qui s'allume et ne fait rien est pire qu'un refus.
  // ⚠️ ET LE REFUS SE PRONONCE (un refus muet est indiscernable d'une panne,
  // 2026-09-04) PUIS SE TRACE : une tentative silencieuse ressemble au calme.
  // Lancement gratuit (2026-11-01) : le plafond est levé pour tous, la bascule
  // n'aurait aucun effet — le dire plutôt qu'annoncer « retour à 3 passions ».
  if (!plafondPassionsArme()) {
    try { majBoutonPassionsIllimitees(); } catch (e) {}
    toast("Lancement gratuit : les passions sont déjà illimitées pour tout le monde.");
    return;
  }
  if (!compteAutorisePassionsIllimitees()) {
    try { majBoutonPassionsIllimitees(); } catch (e) {}
    try { diagLog("passions illimitées : refusé, compte non autorisé"); } catch (e) {}
    toast("Mode réservé au compte de l'éditeur — le plafond reste à "
      + PASSIONS_OFFERTES + " passions.", "warning");
    return;
  }
  var actif = !passionsIllimitees();
  try { localStorage.setItem(CLE_PASSIONS_ILLIMITEES, actif ? "1" : "0"); } catch (e) {}
  // Une bascule en mémoire prendrait le pas sur le stockage à la lecture
  // suivante : on l'aligne, sinon un `window.PASSIO_PASSIONS_ILLIMITEES` posé
  // par un test ou une console figerait le bouton.
  try { window.PASSIO_PASSIONS_ILLIMITEES = actif; } catch (e) {}
  try { majBoutonPassionsIllimitees(); } catch (e) {}
  try { if (typeof renderProfilesScreen === "function") renderProfilesScreen(); } catch (e) {}
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
  _passionsPageTel("passions_illimitees_bascule", {
    ouvert: actif,
    actives: nbPassionsVivantes(),
  });
  toast(actif
    ? "♾️ Passions illimitées — plafond et quota levés sur cet appareil"
    : "Passions illimitées désactivées — retour à " + PASSIONS_OFFERTES + " passions");
}

// Le bouton des Paramètres doit dire l'état COURANT, pas le geste supposé : il
// est du balisage statique, relu à chaque ouverture du panneau (comme
// `majSectionCompte`), sinon il annonce l'état de la dernière fois.
function majBoutonPassionsIllimitees() {
  var b = document.getElementById("settingsPassionsIllimitees");
  if (!b) return;
  // ⚠️ POUR TOUT AUTRE COMPTE, LA PORTE N'EXISTE PAS — elle est MASQUÉE, pas
  // désarmée. Un bouton grisé qui répond « réservé » à chaque tap annoncerait à
  // chacun un régime de faveur qu'il ne peut pas obtenir, et un `disabled`
  // n'aurait de toute façon jamais été une garde (elle est dans
  // `passionsIllimitees`). Même idiome que `majSectionCompte`, qui masque dans
  // ce panneau STATIQUE tout ce qui suppose un compte.
  // ⚠️ La visibilité se pilote et se LIT par `style.display` : `[hidden]` ne
  // replie rien sur un élément dont le CSS impose un `display` (fiche 19).
  // ⚠️ PLAFOND LEVÉ (lancement gratuit) : la bascule ne lève plus rien, elle
  // disparaît — un interrupteur qui s'allume et ne fait rien est pire qu'un refus.
  if (!compteAutorisePassionsIllimitees() || !plafondPassionsArme()) {
    b.style.display = "none";
    b.setAttribute("data-passions-reserve", "1");
    b.setAttribute("data-passions-illimitees", "0");
    b.setAttribute("aria-pressed", "false");
    return;
  }
  b.style.display = "";
  b.removeAttribute("data-passions-reserve");
  var on = passionsIllimitees();
  b.textContent = on ? "Passions illimitées : ACTIVÉ" : "Passions illimitées (test)";
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.setAttribute("data-passions-illimitees", on ? "1" : "0");
}

// ── Le journal des changements ────────────────────────────────────────────
// Normalisé À LA LECTURE et jamais supposé bien formé : il traverse le blob
// `user_state`, donc un état antérieur au lot, un état tronqué ou un tableau
// là où on attend un objet sont des entrées NORMALES, pas des anomalies.
// Écrit dans `state.user` → porté par `_syncableState`, donc synchronisé et
// restauré sur un appareil neuf sans aucune migration Supabase.
function journalPassions() {
  try {
    if (!state || !state.user) return { entries: [] };
    var j = state.user.passionChanges;
    if (!j || typeof j !== "object" || Array.isArray(j)) j = {};
    if (!Array.isArray(j.entries)) j.entries = [];
    state.user.passionChanges = j;
    return j;
  } catch (e) { return { entries: [] }; }
}

// ⚠️ ON COMPTE LES ENTRÉES « archive », PAS UN COMPTEUR SÉPARÉ. Un nombre tenu
// à côté de son historique finit toujours par le contredire — et c'est
// l'historique qu'on montre à l'utilisateur.
function changementsPassionUtilises() {
  try {
    return journalPassions().entries.filter(_estChangementFacturable).length;
  } catch (e) { return 0; }
}

// ⚠️ UN MOUVEMENT FAIT EN DÉMO NE SE FACTURE JAMAIS, MÊME APRÈS INSCRIPTION.
// Sans ce marqueur, un visiteur qui a essayé l'application — c'est-à-dire
// exactement ce que la démo illimitée l'invite à faire — arrivait sur son
// compte tout neuf avec ses trois changements DÉJÀ consommés : la démo illimitée
// facturait, avec un jour de retard. `state.onboarded` bascule à la création du
// compte, donc la seule protection possible se pose à l'ÉCRITURE, au moment où
// l'on sait encore que c'était une démo.
//
// Une entrée SANS marqueur vient d'un client antérieur à ce lot : elle compte
// (c'est le cas d'un compte réel, le seul qui écrivait alors).
function _estChangementFacturable(e) {
  return !!(e && e.type === "archive" && e.compte !== false);
}

// `Infinity` quand le quota ne s'applique pas : la valeur est comparée telle
// quelle, et `Infinity` ne barre jamais rien.
function changementsPassionRestants() {
  if (!quotaChangementsActif()) return Infinity;
  return Math.max(0, CHANGEMENTS_PASSION_OFFERTS - changementsPassionUtilises());
}

function quotaChangementsAtteint() { return changementsPassionRestants() <= 0; }

// Inscrit un mouvement. Rend `false` si le quota refuse le geste — l'appelant
// NE DOIT alors rien écrire. C'est le point de convergence : les portes le
// répètent pour ne pas laisser l'utilisateur aller au bout d'un geste qu'on
// refusera (leçon de `meOpen`, prise dans les deux sens).
function _inscrireChangementPassion(pr, type) {
  try {
    var j = journalPassions();
    if (type === "archive" && quotaChangementsAtteint()) return false;
    var et = {};
    try { et = _passionEtiquette(pr); } catch (e) { et = { emoji: "✨", label: "Passion" }; }
    j.entries.push({
      type: type,
      passion: (pr && pr.passion) || null,
      label: et.label,
      emoji: et.emoji,
      at: Date.now(),
      // Le mouvement compte-t-il dans le quota ? Décidé ICI, à l'écriture, et
      // figé : la démo est illimitée pour de bon, pas jusqu'à l'inscription.
      compte: quotaChangementsActif(),
    });
    // Journal BORNÉ : il voyage dans le blob `user_state`, envoyé à chaque
    // sauvegarde. Les cent derniers mouvements suffisent largement à afficher
    // une liste, et le compteur d'archives n'est jamais tronqué en dessous de
    // ce qu'il a déjà atteint — on ne garde que les cent DERNIERS, et le quota
    // est de trois.
    if (j.entries.length > 100) j.entries = j.entries.slice(-100);
    return true;
  } catch (e) { return type !== "archive"; }
}

// ⚠️ `_parDefaut` EXCLU, et ce compteur était le dernier à ne pas le faire.
// Le commentaire de `nbPassionsTotales` juste en dessous affirmait déjà que le
// remplissage « n'est compté NULLE PART ailleurs » — c'était faux ICI, et ça
// coûtait une des trois places offertes à tout compte entré par « Se
// connecter » (chemin où `attacherPassionsAuCompte` ne passe pas et où le
// remplissage survit). Trois passions choisies + le remplissage = quatre
// vivantes, donc `plafondPassionsAtteint()` à TROIS : la porte d'ajout
// refusait la troisième passion d'un compte qui n'en possédait que deux.
function nbPassionsVivantes() {
  try {
    return ((state && state.user && state.user.profiles) || [])
      .filter(function (p) { return p && !p.archived && !p._parDefaut; }).length;
  } catch (e) { return 0; }
}

// Le compteur « passions » de l'en-tête du profil : les VIVANTES **et** les
// ARCHIVÉES (demande du 2026-09-04). Une passion archivée reste une passion
// possédée — elle se réactive — donc elle compte ici, contrairement au
// plafond, qui ne borne que les vivantes (`nbPassionsVivantes`).
// ⚠️ Le profil de remplissage fabriqué par `boot()` (`_parDefaut`) n'est
// compté NULLE PART ailleurs : il ne l'est pas davantage ici, sinon un
// visiteur qui n'a rien choisi verrait « 1 passion ».
function nbPassionsTotales() {
  try {
    return ((state && state.user && state.user.profiles) || [])
      .filter(function (p) { return p && p.id && !p._parDefaut; }).length;
  } catch (e) { return 0; }
}

// Rend `Infinity` quand le plafond ne s'applique pas : la valeur est passée
// telle quelle au `max` du sélecteur, qui traite tout nombre non nul comme un
// plafond — `Infinity` n'en bloque jamais aucune.
function passionsRestantesOffertes() {
  if (!plafondPassionsActif()) return Infinity;
  return Math.max(0, PASSIONS_OFFERTES - nbPassionsVivantes());
}

function plafondPassionsAtteint() { return passionsRestantesOffertes() <= 0; }

// ⚠️ « GÉRER MES PASSIONS » DISPARAÎT QUAND LE QUOTA EST ÉPUISÉ. C'est la seule
// action réelle TANT QU'IL RESTE UN CHANGEMENT — réorganiser ses trois passions.
// Une fois les trois consommés, elle ne mène plus nulle part : elle ramène au
// panneau où le bouton refusé attend, et l'utilisateur tourne en rond entre deux
// écrans qui se renvoient l'un à l'autre. Mur légible plutôt que boucle :
// « J'ai compris » devient alors l'action principale.
//
// ⚠️ AUCUN BOUTON « PAYER ». Le paiement n'est pas ouvert : un bouton qui ne
// mène nulle part est un clic mort, et ce dépôt en a déjà payé le prix (l'aide
// « bobines » d'UI-4A4, ancrée sur une cible inexistante). La fenêtre dit ce
// qui est vrai aujourd'hui — c'est à venir, rien n'est débité — et offre la
// seule action qui existe réellement : réorganiser ses trois passions.
// ⚠️ DEUX MOTIFS, UNE SEULE FENÊTRE. Le compte peut buter sur le plafond
// (« trois passions à la fois ») OU sur le quota de changements (« tu as déjà
// échangé trois fois »). Deux fenêtres auraient divergé au premier ajustement ;
// une seule fenêtre muette sur le motif laisserait l'utilisateur devant une
// porte fermée sans savoir laquelle. Le motif change le PARAGRAPHE et l'ISSUE,
// jamais le titre — c'est la même offre.
//
// `opts.restaurer` = l'id d'une passion ARCHIVÉE que l'utilisateur essaie de
// reprendre. La fenêtre propose alors l'ÉCHANGE, seule sortie réelle : sans
// elle, le compte au plafond voyait sa passion archivée refuser de revenir et
// n'avait rien à cliquer — le défaut rapporté après essai réel le 2026-09-02
// (« j'ai archivé une passion, je suis passé à une autre, et je n'ai plus
// jamais pu revenir à la première »).
function openPassionPaywall(opts) {
  opts = opts || {};
  const archivees = (typeof passionsArchivees === "function") ? passionsArchivees().length : 0;
  const restants = (typeof changementsPassionRestants === "function") ? changementsPassionRestants() : Infinity;
  const quotaEpuise = restants <= 0;

  // La cible à reprendre, si le geste refusé était une restauration.
  let cible = null;
  if (opts.restaurer) {
    try { cible = (state.user.profiles || []).find(function (p) { return p.id === opts.restaurer && p.archived; }) || null; }
    catch (e) { cible = null; }
  }

  // L'échange n'a de sens que si le quota le permet ENCORE : proposer de ranger
  // une passion à un compte qui n'a plus de changement serait lui ouvrir une
  // porte qui se refermerait sur lui au clic suivant.
  const liens = _rechLiaisons();
  let echange = "";
  if (cible && !quotaEpuise) {
    const etC = _passionEtiquette(cible);
    // ⚠️ `passionsVivantes()` ET NON LA LISTE BRUTE : le profil de remplissage
    // y apparaissait avec son bouton « Ranger », et cette ligne ne pouvait
    // débloquer RIEN — il n'occupe aucune place (`nbPassionsVivantes` ne le
    // compte pas), donc l'archiver consommait un changement puis l'échange
    // butait sur le plafond et se reprenait : « rien n'a changé ». Une sortie
    // proposée qui ne sort de nulle part est pire qu'une absence de sortie.
    const vivantes = passionsVivantes().filter(function (p) { return !_estRemplissagePassion(p); });
    const aRestaurer = String(cible.id);
    echange = '<div style="font-weight:800;font-size:13px;color:var(--text);margin:2px 0 8px;">'
      + "Ou échange : range une passion pour reprendre " + escapeHtml(etC.emoji + " " + etC.label)
      + "</div>"
      + '<div class="v8-switch-list" style="margin-bottom:14px;">'
      + vivantes.map(function (p) {
          const et = _passionEtiquette(p);
          const aRanger = String(p.id);
          return '<div class="v8-switch-row" data-passion-echange="' + escapeHtml(String(p.id)) + '">'
            + '<span class="v8-switch-emoji" aria-hidden="true">' + escapeHtml(et.emoji) + "</span>"
            + '<span class="v8-switch-name">' + escapeHtml(et.label) + "</span>"
            + '<button type="button" class="v8-switch-go"'
            + liens.clic(() => echangerPassion(aRestaurer, aRanger)) + '>Ranger</button>'
            + "</div>";
        }).join("")
      + "</div>";
  }

  // ⚠️ AUCUN TARIF, AUCUN BOUTON « PAYER » : ordre explicite de Benjamin, et
  // verrou de `passions-plates.spec.js` (㉒). Un bouton qui ne mène nulle part
  // est un clic mort — ce dépôt en a déjà payé le prix.
  // ⚠️ TROIS PLAFONDS DISTINCTS ABOUTISSENT ICI, et la fenêtre doit dire
  // LEQUEL a refusé — sinon quelqu'un qui vient de se faire refuser une
  // CRÉATION lit qu'il « suit déjà 3 passions », ce qui peut être faux (il peut
  // n'en suivre qu'une et avoir créé trois noms). Un mur qui parle d'autre
  // chose que du geste refusé est un mur qu'on croit cassé.
  //   • `opts.creation` : les trois CRÉATIONS de passion sont utilisées ;
  //   • `quotaEpuise`   : les trois CHANGEMENTS sont utilisés ;
  //   • défaut          : les trois passions VIVANTES sont occupées.
  // ⚠️ AUCUNE OFFRE PAYANTE ANNONCÉE (ADR-013, 2026-11-12) : les passions sont
  // illimitées, définitivement, et un membre ne paie jamais. Ces fenêtres disent
  // la limite qui a refusé le geste, jamais qu'elle se lève en payant.
  //   • la CRÉATION (noms absents du catalogue) reste bornée par le SERVEUR :
  //     c'est l'anti-abus du catalogue, chaque nom neuf est relu ;
  //   • le plafond et le quota ne s'arment plus que sur un appareil de test.
  const corps = opts.creation
    ? `Tu as créé <strong>${PASSIONS_OFFERTES} passions</strong> qui n'existaient pas
       encore au catalogue : c'est la limite par compte. Chaque nom nouveau est
       relu, pour garder un catalogue sans doublons ni abus.`
    : quotaEpuise
    ? `Tu as utilisé tes <strong>${CHANGEMENTS_PASSION_OFFERTS} changements de passion</strong>.`
    : `Tu suis déjà <strong>${PASSIONS_OFFERTES} passions</strong> : c'est la limite en vigueur.`;

  const suite = opts.creation
    ? `Les passions déjà présentes au catalogue restent accessibles : cherche-les,
       elles s'ajoutent sans consommer de création. Seuls les noms qui n'existent
       nulle part sont comptés.`
    : quotaEpuise
    ? `Tes passions actuelles ne bougent pas : tu continues à publier, commenter et
       participer dans les ${PASSIONS_OFFERTES} que tu as.${archivees ? ` Tes ${archivees} passion${archivees > 1 ? "s" : ""} archivée${archivees > 1 ? "s" : ""} reste${archivees > 1 ? "nt" : ""} enregistrée${archivees > 1 ? "s" : ""} — rien n'est supprimé.` : ""}`
    : `En attendant, il te reste <strong>${restants === Infinity ? "des" : restants} changement${restants > 1 ? "s" : ""}</strong> :
       archives-en une pour en activer une autre.${archivees ? ` Tu en as ${archivees} en archive.` : ""}`;

  openModal(`
    <div class="modal-handle"></div>
    <div style="text-align:center;margin-bottom:16px;">
      <div style="font-size:30px;margin-bottom:8px;">🔒</div>
      <div style="font-weight:800;font-size:18px;color:var(--text);margin-bottom:6px;">${opts.creation ? "Trois créations de passion" : "Trois passions à la fois"}</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.6;">${corps}</div>
    </div>
    <div style="font-size:12.5px;color:var(--muted);line-height:1.6;margin-bottom:14px;">${suite}</div>
    ${echange}
    ${_paywallCacheGerer() ? "" : `<button type="button" class="btn primary block" data-tel="passion_paywall_gerer"
     ${liens.clic(() => ouvrirGestionPassions())}>Gérer mes passions</button>`}
    <button type="button" class="btn ${_paywallCacheGerer() ? "primary" : ""} block" style="${_paywallCacheGerer() ? "" : "margin-top:8px;"}"
      data-tel="passion_paywall_compris"${liens.clic(() => closeModal())}>J'ai compris</button>
  `);
  liens.lier(document.getElementById("modalContent"));
}

// ⚠️ « MUR → PANNEAU → MUR », LA BOUCLE ROUVERTE PAR LE DÉMÉNAGEMENT DU
// 2026-09-03, ET REFERMÉE ICI. L'invariant existait déjà pour le quota épuisé :
// une fenêtre qui ne mène plus nulle part ne doit pas offrir « Gérer mes
// passions ». Il ne suffisait plus.
//
// Tant que la porte d'ajout vivait dans le RAIL, ce bouton déplaçait vraiment :
// on venait du rail, il ouvrait le panneau. Depuis que la porte EST dans le
// panneau, le chemin le plus fréquent au plafond est « je suis dans le panneau,
// je tape la bulle, le mur s'ouvre » — et le bouton m'y renvoie, devant la même
// bulle qui vient de refuser. Un clic mort, sur le seul chemin qui compte.
//
// On le retire donc aussi quand le panneau est DÉJÀ ouvert et à l'écran. Le
// second bouton reprend alors le style primaire, exactement comme pour le quota
// épuisé : une fenêtre à une seule sortie ne laisse pas deviner laquelle.
function _paywallCacheGerer() {
  try {
    if (typeof quotaChangementsAtteint === "function" && quotaChangementsAtteint()) return true;
  } catch (e) {}
  try {
    var box = document.getElementById("passionManager");
    // `offsetParent` et non `.hidden` : le panneau vit DANS `#screen-profiles`,
    // qui peut être inactif — déplié sur un écran qu'on ne regarde pas, il n'est
    // pas « déjà là » pour l'utilisateur, et le bouton reprend tout son sens.
    return !!(box && !box.hidden && box.offsetParent);
  } catch (e) { return false; }
}

// ⚠️ FONCTION À PART, et pas trois instructions dans l'`onclick`. Le panneau
// `#passionManager` vit DANS `#screen-profiles` : ouvert depuis le Fil sans
// changer d'écran, il serait déplié mais invisible — le défaut exact des aides
// d'UI-7 posées sur une ancre sans `offsetParent`.
//
// ⚠️ RENOMMÉE `ouvrirGestionPassionsDepuisPaywall` → `ouvrirGestionPassions` le
// 2026-09-03 : elle ne sert plus le seul paywall. Le repli du fil vide
// (`renderFeedExplorationFallback`, app-02) portait un bouton
// « ➕ Ajouter une passion » qui faisait `goTo('profiles')` — vrai tant que la
// bulle « + » était en tête du rail, devenu un CUL-DE-SAC le jour où la porte
// est descendue dans un panneau replié. Un bouton qui nomme un geste doit le
// livrer ; il passe donc par ici.
function ouvrirGestionPassions() {
  try { closeModal(); } catch (e) {}
  try { if (typeof goTo === "function") goTo("profiles"); } catch (e) {}
  try { if (typeof openPassionManager === "function") openPassionManager(); } catch (e) {}
}

function ouvrirRecherchePassionStudio() {
  try { if (typeof PassioFlatUI !== "undefined") PassioFlatUI.ouvrirChoixStudio(); }
  catch (e) { if (typeof diagLog === "function") diagLog("studio_recherche_passion " + (e && e.message)); }
}

// `toggleFollowingFilter` a été SUPPRIMÉE le 2026-08-30 (ADR-010) avec la
// bascule `_showFollowingFeed` qu'elle inversait. Le choix « voir mes suivis »
// passe désormais par `setFeedView("suivis")`, qui persiste.

function toggleProfileFilter(passionId) {
  // Toucher la passion « focus » défait le focus (sélection d'avant rétablie).
  if (_tapFocusFil(passionId)) { try { toast("Sélection rétablie"); } catch (e) {} return; }
  // ⚠️ NE TOUCHE PLUS À « SUIVIS ». La version d'ADR-010 forçait le retour en
  // vue « accueil » ici, parce que le moteur ignorait les passions tant que
  // « Suivis » était allumé — un tap sur une passion n'aurait rien fait sinon.
  // Les critères sont désormais additifs : cocher une passion s'ajoute à
  // « Suivis » au lieu de le remplacer (refonte multi-passion, §4).
  if (_activeFeedPassions.has(passionId)) {
    _activeFeedPassions.delete(passionId);
  } else {
    _activeFeedPassions.add(passionId);
  }
  // Persiste le nouvel état : le Set runtime seul ne survivrait pas au rechargement.
  try { setFeedPassions(Array.from(_activeFeedPassions), { save: false }); } catch (e) {}
  // Auto-reset le mood si le mood actuel n'a plus de contenu dans la nouvelle sélection
  var mood = state.currentMood || "all";
  if (mood !== "all") {
    var allPostsNow = allFeedPosts().filter(function(p) { return p.type !== "vlog" && !postHorsDuFilSortie(p); });
    var byPassion = _activeFeedPassions.size > 0
      ? allPostsNow.filter(function(p) { return _activeFeedPassions.has(p.passion); })
      : allPostsNow;
    var hasMoodContent = byPassion.some(function(p) { return (p.mood || "all") === mood; });
    if (!hasMoodContent) { state.currentMood = "all"; }
  }
  saveState();
  renderFeed();
  var appMain = document.getElementById("appMain");
  if (appMain) setTimeout(function() { appMain.scrollTop = 0; }, 60);
}

// ══════════════════════════════════════════════════════════════════════════
// APPUI LONG SUR UNE BULLE DE PASSION = « SEULEMENT CELLE-CI » (2026-11-29)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « si j'ai 25 passions c'est trop long pour décocher
// toutes les autres et en garder une seule ; si je reste appuyé longtemps sur
// une bulle, ça désélectionne toutes les autres » — puis « pareil sur les
// profils ». Le tap reste une BASCULE ; l'appui long pose une sélection SOLO,
// sur les TROIS rails multi-sélection qui partagent `passionTileHTML` :
//   · Fil (`#profileStrip`) : cette passion seule, « Suivis » ÉTEINT — sinon le
//     fil resterait nourri par les comptes suivis et le geste mentirait.
//     Appui long sur « Suivis » = Suivis seul, aucune passion.
//   · Mon profil (`#v9ProfilePassions`) : `profilePassionIds = [id]`.
//   · Profil visité (`#visitedPassions`) : `_visited.passionSel = {id}`.
// Les deux profils passent par leurs propres fonctions (remise à zéro puis
// bascule) : leur miroir de compatibilité et leurs repeints restent les leurs.
//
// ⚠️ Écouteurs DÉLÉGUÉS sur `document` : les rails sont réécrits à chaque
// rendu, un écouteur posé sur une bulle mourrait avec elle.
// ⚠️ Le clic de synthèse qui suit le relâchement est AVALÉ (phase de capture) :
// sans cela il rebasculerait aussitôt la bulle qu'on vient de poser en solo.
// ⚠️ Un glissé annule : les rails défilent au doigt, un défilement n'est pas un appui.
// ── LE FOCUS SE DÉFAIT (2026-11-29, retour de Benjamin après essai : « il faut
// tout recocher après pour remettre toutes les passions ; on pourrait pas juste
// désélectionner la passion focus et revenir à la normale ? »).
// L'appui long MÉMORISE la sélection d'avant (`avant`). Tant que la sélection
// est exactement le focus, toucher la bulle focus — ou y rester appuyé de
// nouveau — RÉTABLIT cette sélection. Un appui long sur une AUTRE bulle déplace
// le focus et garde la même mémoire. Tout autre changement (tap sur une autre
// bulle, passion retirée…) fait sortir du focus : la mémoire n'est valable que
// si la sélection courante est encore celle que le focus a posée (`_focus*Valide`),
// jamais sur sa seule présence — une mémoire périmée rétablirait autre chose.
// Fil et mon profil : persistée (le focus survit au rechargement) ; profil
// visité : le temps de la visite (`_visited`).
function _memesIds(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var x = a.slice().sort(), y = b.slice().sort();
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

function _focusFilValide() {
  try {
    var f = state.feedFocus;
    if (!f || !f.id || !f.avant) return null;
    var sel = Array.from(_activeFeedPassions), suivis = feedFollowingSelected();
    var ok = (f.id === "__suivis__") ? (sel.length === 0 && suivis) : (!suivis && _memesIds(sel, [f.id]));
    if (!ok) { state.feedFocus = null; return null; }
    return f;
  } catch (e) { return null; }
}

function _restaurerFocusFil() {
  var f = _focusFilValide(); if (!f) return false;
  state.feedFocus = null;
  // Une passion retirée depuis le focus (du compte ou du référentiel) ne revient
  // pas : `setFeedPassions` ne borne qu'un COMPTE, d'où ce filtre en plus.
  var possedees = [];
  try { possedees = passionsPossedeesIds(); } catch (e) {}
  var avant = (f.avant.passions || []).filter(function (id) {
    if (possedees.indexOf(id) >= 0) return true;
    try { return typeof estPassionCanonique !== "function" || estPassionCanonique(id); } catch (e) { return false; }
  });
  try { setFeedPassions(avant, { save: false }); } catch (e) {}
  try { state.feedFollowingOn = f.avant.suivis !== false; state.feedView = "accueil"; } catch (e) {}
  saveState();
  _feedSelectionChanged();
  return true;
}

// Appelée par le TAP (`toggleProfileFilter`, `toggleFeedFollowing`) : rend vrai
// si le tap a défait le focus — le geste est alors consommé.
function _tapFocusFil(cle) {
  var f = _focusFilValide();
  if (!f) return false;
  if (f.id !== cle) { state.feedFocus = null; return false; }
  return _restaurerFocusFil();
}

function _poserFocusFil(cle) {
  var f = _focusFilValide();
  var avant = f ? f.avant : { passions: Array.from(_activeFeedPassions), suivis: feedFollowingSelected() };
  state.feedFocus = { id: cle, avant: avant };
}

// Rend "retour" quand l'appui long a défait le focus, "solo" sinon.
function soloFeedPassion(passionId) {
  if (!passionId) return;
  var f = _focusFilValide();
  if (f && f.id === passionId) { _restaurerFocusFil(); return "retour"; }
  _poserFocusFil(passionId);
  try { setFeedPassions([passionId], { save: false }); } catch (e) { _activeFeedPassions = new Set([passionId]); }
  try { state.feedFollowingOn = false; state.feedView = "accueil"; } catch (e) {}
  try { state.currentMood = "all"; } catch (e) {}
  saveState();
  _feedSelectionChanged();
  return "solo";
}

function soloFeedFollowing() {
  var f = _focusFilValide();
  if (f && f.id === "__suivis__") { _restaurerFocusFil(); return "retour"; }
  _poserFocusFil("__suivis__");
  try { setFeedPassions([], { save: false }); } catch (e) { _activeFeedPassions = new Set(); }
  try { state.feedFollowingOn = true; state.feedView = "accueil"; } catch (e) {}
  saveState();
  _feedSelectionChanged();
  return "solo";
}

// ── Envies du Fil, les « moods » (`#feedIntentSelector`, 2026-12-28) ──
// Benjamin : « sur la sélection des moods, fais comme la sélection des profils
// passion ». Même règle, mémoire À PART : une passion et une envie peuvent être
// en focus ensemble, et défaire l'une ne défait pas l'autre.
// ⚠️ Aucune envie cochée DIT « toutes » : un `avant` vide est un vrai retour.
function _focusEnvieValide() {
  var f = state.feedIntentFocus;
  if (!f || !f.id || !Array.isArray(f.avant)) return null;
  if (!_memesIds(feedIntentsSelected(), [f.id])) { state.feedIntentFocus = null; return null; }
  return f;
}
function _restaurerFocusEnvie() {
  var f = _focusEnvieValide(); if (!f) return false;
  state.feedIntentFocus = null;
  _poserEnvies(f.avant);
  return true;
}
// Appelée par le TAP (`setFeedIntent`, app-02g) : vrai si le tap a défait le focus.
function _tapFocusEnvie(intent) {
  var f = _focusEnvieValide();
  if (!f) return false;
  if (f.id !== intent) { state.feedIntentFocus = null; return false; }
  return _restaurerFocusEnvie();
}
function soloFeedIntent(intent) {
  if (FEED_INTENT_SOURCES.indexOf(intent) < 0) return;
  var f = _focusEnvieValide();
  if (f && f.id === intent) { _restaurerFocusEnvie(); return "retour"; }
  var avant = f ? f.avant : feedIntentsSelected();
  // Déjà seule : la mémoriser ferait d'un toucher un retour SANS EFFET. Sans
  // mémoire, la retoucher la décoche, donc rend tout le fil.
  state.feedIntentFocus = _memesIds(avant, [intent]) ? null : { id: intent, avant: avant };
  _poserEnvies([intent]);
  return "solo";
}

// ── Mon profil ──
function _focusProfilValide() {
  try {
    var f = state.user.profilePassionFocus;
    if (!f || !f.id || !Array.isArray(f.avant)) return null;
    if (!_memesIds(state.user.profilePassionIds || [], [f.id])) { state.user.profilePassionFocus = null; return null; }
    return f;
  } catch (e) { return null; }
}
var _focusProfilEnCours = false;
function _restaurerFocusProfil() {
  var f = _focusProfilValide(); if (!f) return false;
  state.user.profilePassionFocus = null;
  var existants = {};
  (state.user.profiles || []).forEach(function (p) { if (p && p.id) existants[p.id] = 1; });
  _migrerFiltresPassion();
  _appliquerPassionsProfil(f.avant.filter(function (id) { return existants[id]; }));
  return true;
}
// Appelée en tête de `setProfilePassion` (le TAP) ; jamais pendant un solo ou
// une restauration, qui passent eux-mêmes par `setProfilePassion`.
function _tapFocusProfil(profileId) {
  if (_focusProfilEnCours || !profileId) return false;
  var f = _focusProfilValide();
  if (!f) return false;
  if (f.id !== profileId) { state.user.profilePassionFocus = null; return false; }
  return _restaurerFocusProfil();
}
function soloProfilePassion(profileId) {
  if (!profileId) return;
  var f = _focusProfilValide();
  if (f && f.id === profileId) { _restaurerFocusProfil(); return "retour"; }
  var avant = f ? f.avant : (state.user.profilePassionIds || []).slice();
  _focusProfilEnCours = true;
  try { setProfilePassion(null); setProfilePassion(profileId); } finally { _focusProfilEnCours = false; }
  state.user.profilePassionFocus = { id: profileId, avant: avant };
  saveState();
  return "solo";
}

// ── Profil visité ──
function _focusVisiteValide() {
  var v = window._visited;
  if (!v || !v.focus) return null;
  if (!_memesIds(Array.from(v.passionSel || []), [v.focus.id])) { v.focus = null; return null; }
  return v.focus;
}
var _focusVisiteEnCours = false;
function _restaurerFocusVisite() {
  var f = _focusVisiteValide(); if (!f) return false;
  window._visited.focus = null;
  // Une seule passe de rendu, comme `setVisitedPassion` (app-04) : interface
  // puis les DEUX sections.
  window._visited.passionSel = new Set(f.avant);
  try { _syncVisitedUI(); } catch (e) {}
  try { _renderVisitedContent(); } catch (e) {}
  try { _renderVisitedEvents(); } catch (e) {}
  return true;
}
function _tapFocusVisite(pid) {
  if (_focusVisiteEnCours || !pid) return false;
  var f = _focusVisiteValide();
  if (!f) return false;
  if (f.id !== pid) { window._visited.focus = null; return false; }
  return _restaurerFocusVisite();
}
function soloVisitedPassion(pid) {
  if (!pid || !window._visited) return;
  var f = _focusVisiteValide();
  if (f && f.id === pid) { _restaurerFocusVisite(); return "retour"; }
  var avant = f ? f.avant : Array.from(window._visited.passionSel || []);
  _focusVisiteEnCours = true;
  try { setVisitedPassion(null); setVisitedPassion(pid); } finally { _focusVisiteEnCours = false; }
  window._visited.focus = { id: pid, avant: avant };
  return "solo";
}

var APPUI_LONG_BULLE_MS = 500;
(function () {
  if (typeof document === "undefined") return;
  var RAILS = "#profileStrip, #v9ProfilePassions, #visitedPassions, #feedIntentSelector";
  // `arme` : l'appui long s'est déclenché, le doigt est encore posé.
  // `faitA` : instant du RELÂCHEMENT qui a suivi — la fenêtre qui avale le clic
  // de synthèse part de là, jamais du déclenchement (sinon un appui tenu plus
  // de 1,3 s laissait passer le clic, qui rebasculait la bulle aussitôt posée).
  var minuteur = null, depart = null, arme = false, faitA = 0;
  function bulle(t) {
    var b = t && t.closest ? t.closest(".profile-tile[data-passion-tile], .feed-intent-btn[data-intent]") : null;
    return (b && b.parentElement && b.parentElement.matches(RAILS)) ? b : null;
  }
  function annuler() { clearTimeout(minuteur); minuteur = null; depart = null; }
  function solo(rail, cle) {
    if (rail === "profileStrip") return (cle === "__suivis__") ? soloFeedFollowing() : soloFeedPassion(cle);
    if (rail === "v9ProfilePassions") return soloProfilePassion(cle);
    if (rail === "visitedPassions") return soloVisitedPassion(cle);
    if (rail === "feedIntentSelector") return soloFeedIntent(cle);
  }
  document.addEventListener("pointerdown", function (e) {
    // Un nouveau geste commence : ce qui restait du précédent ne vaut plus.
    arme = false; faitA = 0;
    var b = bulle(e.target); if (!b) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    annuler();
    depart = { x: e.clientX, y: e.clientY };
    var rail = b.parentElement.id, envie = rail === "feedIntentSelector";
    var cle = b.getAttribute(envie ? "data-intent" : "data-passion-tile");
    var nom = envie ? "« " + feedIntentLabel(cle) + " »" : (b.getAttribute("title") || "cette passion");
    minuteur = setTimeout(function () {
      minuteur = null; depart = null; arme = true;
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) {}
      var issue;
      try { issue = solo(rail, cle); } catch (x) { if (typeof diagLog === "function") diagLog("appui_long_bulle " + (x && x.message)); return; }
      try {
        toast(issue === "retour" ? "Sélection rétablie"
          : "Seulement " + (cle === "__suivis__" ? "les comptes suivis" : nom) + " · touche-" + (envie ? "le" : "la") + " pour revenir");
      } catch (x) {}
    }, APPUI_LONG_BULLE_MS);
  }, { passive: true });
  document.addEventListener("pointermove", function (e) {
    if (!depart) return;
    if (Math.abs(e.clientX - depart.x) > 10 || Math.abs(e.clientY - depart.y) > 10) annuler();
  }, { passive: true });
  document.addEventListener("pointerup", function () {
    annuler();
    if (arme) { arme = false; faitA = Date.now(); }
  }, { passive: true });
  document.addEventListener("pointercancel", function () { annuler(); arme = false; }, { passive: true });
  document.addEventListener("click", function (e) {
    if (faitA && Date.now() - faitA < 600 && bulle(e.target)) { e.preventDefault(); e.stopPropagation(); }
    faitA = 0;
  }, true);
  // Le menu contextuel (appui long Android, clic droit) ne s'ouvre pas sur une bulle.
  document.addEventListener("contextmenu", function (e) { if (bulle(e.target)) e.preventDefault(); });
})();

function selectAllProfiles() {
  // ⚠️ Le nom trompe : aucune passion active ne veut PAS dire « tout le fil ».
  // renderFeed calcule `nothingSelected` et affiche « Choisis une passion » —
  // le fil est VIDE. C'est précisément la confusion qui a produit un mauvais
  // diagnostic le 2026-08-22 (PR #126, corrigée par #127). Persisté, sinon le
  // rechargement ressusciterait les intérêts que l'utilisateur vient de retirer.
  // Cette fonction n'est aujourd'hui câblée à aucun élément d'interface.
  try { setFeedPassions([]); } catch (e) { _activeFeedPassions = new Set(); }
  renderFeed();
}

// Met à jour les boutons mood : actif selon selectedMoods (multi-select),
// grisé si aucun post disponible dans la sélection de passions courante
function renderMoodStripSmart(availablePosts) {
  // Compter les posts par mood dans la sélection de passions courante
  var countByMood = { all: availablePosts.length };
  availablePosts.forEach(function(p) {
    var m = p.mood || "all";
    if (m !== "irl") countByMood[m] = (countByMood[m] || 0) + 1;
  });
  var hasPassionFilter = _activeFeedPassions.size > 0;
  $$(".mood-btn").forEach(function(btn) {
    var m = btn.getAttribute("data-mood");
    // ✅ UTILISER selectedMoods AU LIEU DE state.currentMood
    var isActive = selectedMoods.has(m);
    var count = m === "all" ? availablePosts.length : (countByMood[m] || 0);
    var hasContent = m === "all" ? true : count > 0;
    btn.classList.toggle("active", isActive);
    // Griser les moods sans contenu uniquement quand un filtre passion est actif
    if (hasPassionFilter) {
      btn.style.opacity = hasContent ? "1" : "0.25";
      btn.style.pointerEvents = hasContent ? "" : "none";
      btn.style.filter = hasContent ? "" : "grayscale(1)";
    } else {
      btn.style.opacity = "1";
      btn.style.pointerEvents = "";
      btn.style.filter = "";
    }
  });
}

// ===== Profils multiples =====
// ADR-009 : plus aucune limite payante ni monnaie interne. Créer un profil-passion
// supplémentaire est libre et gratuit — le paywall « 150 💎 », le « Pass Passion »
// et le compteur `profilesCount()` qui ne servait qu'à eux ont été retirés du
// cœur produit avec le reste de l'économie Passia.

function openCreateProfile() {
  // ⚠️ Lot UI-8 : une passion ARCHIVÉE ne compte pas comme « déjà prise ». Sans
  // ça elle n'apparaissait ni dans la liste, ni dans le catalogue. La choisir
  // ici la RESTAURE (cf. confirmCreateProfile), elle n'en crée pas une seconde.
  // ⚠️ ADR-009 : le paywall qui gardait cette porte (quota gratuit de 3, Pass
  // Passion, paiement en 💎) est retiré avec le reste de l'économie interne.
  // Créer une passion est désormais toujours gratuit, et sans limite — il n'y a
  // plus aucun moyen de payer, donc plus rien à barrer.
  const _v8Cr = passionsUnifieesActives();
  const already = state.user.profiles
    .filter(p => !(_v8Cr && p.archived))
    .map(p => p.passion);
  // ⚠️ SORTIE A (2026-08-30). La grille est bâtie sur les passions PUBLIABLES,
  // pas sur `allPassions()`. Une passion personnalisée n'existe que sur cet
  // appareil : en faire un rangement de publication menait à un insert refusé
  // par la clé étrangère, donc à des posts invisibles de tous — et, quand
  // c'était la seule passion du compte, à un profil public jamais synchronisé.
  // Elle reste entière dans `state.user.customPassions` et reste un centre
  // d'intérêt du fil ; c'est la porte d'ÉCRITURE qui se ferme, pas la passion.
  const pool = passionsPubliables().filter(p => !already.includes(p.id));

  // ── Lot flat_passions_v1 : on ne présente plus une grille ────────────────
  // ⚠️ La grille montrait `passionsPubliables()` — 19 tuiles. Avec 1 900
  // passions elle serait illisible, et surtout elle raconterait le contraire
  // de ce lot : on ne CHOISIT PLUS dans une liste, on CHERCHE. Le sélecteur
  // remplace donc la modale entière, y compris la bio (facultative, et
  // modifiable ensuite depuis la carte de passion).
  if (typeof PassioFlatUI !== "undefined" && PassioFlatUI.actif()) {
    // Au plafond, on n'ouvre pas une recherche qui ne pourra rien conclure.
    if (plafondPassionsAtteint()) { openPassionPaywall(); return; }
    PassioFlatUI.ouvrirAjoutPassions({ titre: "Ajouter une passion" });
    return;
  }

  openModal(`
    <div class="modal-handle"></div>
    <div style="text-align:center;margin-bottom:18px;">
      <div style="font-size:28px;margin-bottom:6px;">✨</div>
      <div style="font-weight:800;font-size:17px;color:var(--text);margin-bottom:4px;">Nouvelle passion</div>
      <div style="font-size:12px;color:var(--muted);line-height:1.5;">Une passion range ce que tu publies — ton profil et tes abonnés, eux, restent les mêmes.</div>
    </div>
    <div class="passion-grid new-profile-passion-grid" id="newProfileGrid">
      ${pool.map(p => `
        <div class="passion-tile ${p.custom ? 'passion-custom' : ''}" role="button" tabindex="0" data-passion="${escapeHtml(p.id)}">
          <div class="passion-tile-emoji">${escapeHtml(p.emoji)}</div>
          <div class="passion-tile-label">${escapeHtml(p.label)}</div>
          ${p.custom ? '<div class="passion-custom-badge">Perso</div>' : ''}
        </div>
      `).join("")}
    </div>
    ${pool.length === 0 ? '<div style="font-size:12px;color:var(--muted);text-align:center;margin:8px 0;">Tu as déjà toutes les passions du catalogue ✨</div>' : ''}

    <label class="field" style="margin-top:4px;">
      <span>Bio courte <span style="font-weight:400;color:var(--muted);">(optionnel)</span></span>
      <input type="text" class="input" id="newProfileBio" placeholder="Ex : Photographe amateur · Paris" maxlength="80" />
    </label>
    <button class="btn primary block" id="confirmNewPassionBtn" style="margin-top:12px;">Ajouter cette passion</button>
  `);
  // Le catalogue peut être long. Un seul parcours relie les tuiles
  // au tableau qui vient de les produire, sans relire un identifiant du DOM.
  const contenu = document.getElementById("modalContent");
  const tuiles = contenu.querySelectorAll("#newProfileGrid > .passion-tile");
  tuiles.forEach((tuile, i) => {
    const id = String(pool[i].id);
    tuile.addEventListener("click", () => selectNewProfilePassion(id));
  });
  contenu.querySelector("#confirmNewPassionBtn").addEventListener("click", () => confirmCreateProfile());
  window._newProfilePassion = null;
}

function selectNewProfilePassion(id) {
  window._newProfilePassion = id;
  $$("#newProfileGrid .passion-tile").forEach(t => {
    t.classList.toggle("selected", t.getAttribute("data-passion") === id);
  });
}

async function confirmCreateProfile() {
  const pid = window._newProfilePassion;
  if (!pid) { toast("Choisis une passion"); return; }
  const bio = ($("#newProfileBio") ? $("#newProfileBio").value.trim() : "") || "";
  const ajoutee = ajouterPassionAuCompte(pid, bio);
  if (!ajoutee) return;                       // restauration : déjà traitée
  closeModal();
  renderProfilesScreen();
  renderTopbar();
  toast(`✨ ${passionById(pid).label} ajoutée à tes passions`, "success");
}

// ⚠️ EXTRAIT DE `confirmCreateProfile` (lot flat_passions_v1) — un SEUL moteur
// d'ajout de passion au compte. Le sélecteur de recherche peut en ajouter
// plusieurs d'un coup ; recopier cette logique là-bas aurait donné deux façons
// de créer une passion, qui auraient divergé au premier correctif — c'est
// exactement ce qui est arrivé à `sharePostInFeed` et `shareReelInFeed`
// (`createdAt` manquant d'un seul côté, partages jamais arrivés au serveur).
//
// Rend l'entrée créée, ou `null` quand la passion a été RESTAURÉE depuis les
// archives (le chemin de restauration se suffit à lui-même : il rend la main
// après avoir rendu l'écran).
function ajouterPassionAuCompte(pid, bio) {
  if (!pid) return null;
  // ⚠️ LE REMPLISSAGE N'EST PAS UNE POSSESSION, ET LE PRENDRE POUR UNE
  // POSSESSION RENDAIT « Ajouter Musique » MUET. Ce test acceptait l'entrée
  // `_parDefaut` fabriquée par `boot()` : quelqu'un qui cherchait « Musique »
  // dans « Mes passions » et validait obtenait un retour « déjà là », donc
  // AUCUNE écriture, AUCUN passage par `ajouterPassionAuFil`, et le marqueur
  // de remplissage intact — la bulle restait insélectionnable pour toujours,
  // sans un message. C'est la moitié du défaut mesuré le 2026-09-22 ; l'autre
  // moitié est la bulle elle-même (`passionsVivantes`).
  const _existante = (state.user.profiles || []).find(function (x) {
    return x && x.passion === pid && !x.archived && !_estRemplissagePassion(x);
  });
  if (_existante) return _existante;          // déjà là : rien à créer

  // Le remplissage porte peut-être DÉJÀ cette passion : on le PROMEUT plus
  // bas, une fois le plafond consulté — on n'en crée pas un second. Deux
  // entrées pour la même passion seraient dédupliquées en silence par la
  // fusion défensive d'app-02, et c'est l'entrée promue qui doit survivre.
  const _remplissage = (state.user.profiles || []).find(function (x) {
    return x && x.passion === pid && !x.archived && _estRemplissagePassion(x);
  });

  // ⚠️ LE PLAFOND EST GARDÉ ICI, AU POINT DE CONVERGENCE, ET AUSSI AUX PORTES.
  // Garder seulement les portes laisserait passer tout appelant futur ; garder
  // seulement ce point laisserait quelqu'un chercher, choisir, valider, puis se
  // faire refuser — la leçon de `meOpen` (garder la fonction qui ÉCRIT ne suffit
  // pas, il faut garder celle qui OUVRE LA PORTE), prise dans les deux sens.
  //
  // Placé AVANT la restauration : restaurer une quatrième passion vivante
  // dépasserait le plafond aussi sûrement qu'en créer une. Sous le plafond,
  // la restauration reste gratuite (voir la note d'`openPassionPaywall`).
  // ⚠️ Lot UI-8 : cette passion existe peut-être déjà, ARCHIVÉE. La recréer
  // ferait un doublon (deux entrées pour la même passion, que la fusion
  // défensive d'app-02 dédupliquerait ensuite en silence). On la restaure, sans
  // rien effacer. La LECTURE se fait avant le plafond — pas l'écriture : au
  // plafond, la fenêtre doit pouvoir proposer l'ÉCHANGE de cette passion-là,
  // et elle a besoin de son id pour ça.
  const _arch = passionsUnifieesActives()
    ? (state.user.profiles || []).find(function (x) { return x.archived && x.passion === pid; })
    : null;

  if (plafondPassionsAtteint()) {
    try { openPassionPaywall(_arch ? { restaurer: _arch.id } : {}); } catch (e) {}
    return null;
  }

  if (_arch) { restaurerPassion(_arch.id); return null; }

  // ⚠️ PROMOTION DU REMPLISSAGE — APRÈS le plafond, jamais avant. Le
  // remplissage ne compte pour aucune place (`nbPassionsVivantes` l'exclut),
  // donc l'adopter en OCCUPE une : au plafond, la fenêtre doit refuser et
  // proposer l'échange, comme pour n'importe quelle autre passion. Sous le
  // plafond, on retire le marqueur et l'entrée devient une possession
  // ordinaire : `passionsPossedeesIds` la rend, `setFeedPassions` cesse de la
  // jeter, et la bulle redevient sélectionnable. Aucune ligne n'est créée ni
  // détruite — c'est le même objet, avec la même passion, qui cesse d'être un
  // remplissage.
  if (_remplissage) {
    delete _remplissage._parDefaut;
    _remplissage.createdAt = _remplissage.createdAt || Date.now();
    if (bio && !_remplissage.bio) _remplissage.bio = bio;
    state.user.currentProfileId = _remplissage.id;
    ajouterPassionAuFil(pid);
    saveState();
    if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
    if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch (e) {} }
    return _remplissage;
  }

  // Identité centralisée : on réutilise toujours le nom principal du compte.
  const name = (state.user.general && state.user.general.username) || state.user.name || "Passionné";
  const p = passionById(pid);
  const np = {
    id: uid(),
    name,
    passion: pid,
    emoji: p.emoji,
    // Pas de bio par défaut : elle s'affichait telle quelle sur la carte, et
    // « Profil Cuisine » réintroduisait à l'écran le mot que le lot retire.
    bio: bio || "",
    color: p.color,
    createdAt: Date.now(),
  };

  state.user.profiles.push(np);
  state.user.currentProfileId = np.id;
  // Une passion qu'on vient de créer doit être visible dans le Fil, sinon elle
  // naît grisée et le premier post publié dedans est invisible pour son auteur.
  ajouterPassionAuFil(pid);
  saveState();
  // Synchronise tout de suite le profil actif vers Supabase → découvrable dans la
  // recherche et messageable sans attendre le prochain boot.
  // Passions seules : ni pseudo, ni bio, ni avatar, ni confidentialité.
  if (typeof supaSavePassionState === "function") { try { supaSavePassionState(); } catch (e) {} }
  // Pousse immédiatement user_state (liste complète des profils) sans attendre le
  // debounce de 2500ms — sinon un logout rapide perd le nouveau profil.
  if (typeof supaSaveUserState === "function") { try { supaSaveUserState(); } catch(e) {} }
  return np;
}

function switchProfileModal() {
  $("#devPanel").classList.remove("active");
  goTo("profiles");
}

// ======== STUDIO ========
let studioType = "text";
let studioMood = "creation";
let photoDataUrl = null;
let audioDataUrl = null;
let videoDataUrl = null;


// ── §3 : LE STUDIO EST LE SEUL POINT DE CHOIX DE LA PASSION DE DESTINATION ──
// Et il doit s'en souvenir. Depuis que la refonte multi-passion a retiré la
// ligne « Passion active » du profil, `#postPassion` est la SEULE commande qui
// désigne une passion d'écriture : si elle ne persistait rien, quelqu'un qui
// publie toujours dans « Podcast » devrait le re-choisir à chaque fois, et le
// Studio rouvrirait sur la passion de son inscription pour toujours.
//
// ⚠️ Cela ne touche AUCUNE préférence de lecture (ADR-010, décision 6) :
// `switchToProfile` écrit `currentProfileId`, jamais `_activeFeedPassions`.
// ── PUBLIER HORS DE SON PROFIL (2026-12-27) ─────────────────────────────────
// La destination choisie quand ce n'est PAS une passion du compte. `renderStudio`
// reconstruit le `<select>` depuis les passions du profil : sans cette mémoire,
// un aller-retour d'écran ramenait la publication en cours dans une autre passion,
// en silence. En mémoire seulement, liée au compte, et rendue après publication :
// rien n'est ajouté au profil ni au Fil.
let _studioHorsProfil = null;   // { id, compte }
function passionStudioHorsProfil() {
  const h = _studioHorsProfil;
  return h && h.compte === _brouillonStudioCompte() && estPassionCanonique(h.id) ? h.id : null;
}
function definirPassionStudioHorsProfil(id) {
  _studioHorsProfil = id && estPassionCanonique(id) ? { id: id, compte: _brouillonStudioCompte() } : null;
}

function onStudioPassionChange() {
  try {
    var sel = document.getElementById("postPassion");
    if (!sel || !sel.value) return;
    var pr = (state.user.profiles || []).find(function (p) {
      return p && !p.archived && !p._parDefaut && p.passion === sel.value;
    });
    definirPassionStudioHorsProfil(pr ? null : sel.value);
    if (pr && pr.id !== state.user.currentProfileId && typeof switchToProfile === "function") {
      switchToProfile(pr.id);
    }
    // Le brouillon suit la destination, même choisie après la dernière frappe.
    enregistrerBrouillonStudio();
  } catch (e) {
    if (typeof diagLog === "function") diagLog("studio_passion_change " + (e && e.message));
  }
}

function renderStudio() {
  // ⚠️ Le filet « le Studio se répare après l'éditeur de carnet » a disparu avec
  // l'éditeur (§6) : plus rien ne masque les champs du Studio, donc plus rien à
  // restaurer. Un état résiduel `studioType === "vlog"` — venu d'un brouillon
  // enregistré avant le retrait — est ramené au neutre, sinon le composeur
  // publierait dans un type qui n'existe plus.
  if (studioType === "vlog" || studioType === "cdvlive") studioType = "text";

  // Passion dropdown based on user profiles
  const sel = $("#postPassion");
  // Lot UI-8 : on ne propose pas de créer dans une passion archivée. Les
  // publications existantes gardent la leur — seul le choix futur est borné.
  const _poolBrut = passionsUnifieesActives() ? passionsVivantes() : state.user.profiles;
  // ⚠️ SORTIE A : un compte peut DÉJÀ posséder une passion personnalisée créée
  // avant ce correctif. Elle reste dans son profil et dans son fil, mais on ne
  // lui propose plus d'y publier — l'insert serait refusé et le post perdu.
  const _pool = _poolBrut.filter(p => p && estPassionCanonique(p.passion));
  sel.innerHTML = _pool.map(p => {
    const pn = passionById(p.passion);
    return `<option value="${escapeHtml(p.passion)}" ${p.id === state.user.currentProfileId ? "selected" : ""}>${escapeHtml(pn.emoji)} ${escapeHtml(pn.label)}</option>`;
  }).join("");
  // Une passion hors profil déjà choisie pour cette publication reste choisie.
  const _hors = passionStudioHorsProfil();
  if (_hors) {
    if (![].some.call(sel.options, o => o.value === _hors)) {
      const _ph = passionById(_hors);
      const _oh = document.createElement("option");
      _oh.value = _hors;
      _oh.textContent = _ph.emoji + " " + _ph.label;
      sel.appendChild(_oh);
    }
    sel.value = _hors;
  }
  // La ligne d'explication n'apparaît QUE si quelque chose a été écarté : sinon
  // elle inquiéterait pour rien l'immense majorité des comptes.
  //
  // ⚠️ Deux situations, deux messages. « Certaines passions sont écartées » est
  // une information ; « AUCUNE passion publiable » est une impasse, et une
  // impasse doit nommer la sortie. Les confondre laissait un compte 100 %
  // passions personnelles devant un select vide, sans rien à faire.
  // ── Lot flat_passions_v1 : le `<select>` cède la place à une recherche ───
  // ⚠️ `#postPassion` RESTE dans le DOM et RESTE la source de vérité :
  // `publishPost` lit `$("#postPassion").value`. On le masque, on ne le retire
  // pas — le retirer publierait sous la mauvaise passion, en silence (piège
  // exact du lot UI-6 avec `studioType`).
  const _btnP = $("#studioPassionBtn");
  if (_btnP) {
    const _flat = (typeof PassioFlatUI !== "undefined") && PassioFlatUI.actif();
    _btnP.hidden = !_flat;
    sel.style.display = _flat ? "none" : "";
    if (_flat) PassioFlatUI.rafraichirBoutonStudio();
  }

  const _horsCat = _poolBrut.length - _pool.length;
  const _noteP = $("#studioPassionNote");
  if (_noteP) {
    if (!_pool.length && _horsCat) {
      _noteP.innerHTML = "Tes passions n'existent que chez toi : elles rangent ton fil, mais on ne peut pas encore y publier. "
        + '<a href="#" style="color:var(--accent);font-weight:700;">Choisis une passion du catalogue</a> pour publier.';
      _noteP.querySelector("a").addEventListener("click", (e) => {
        e.preventDefault();
        ouvrirRecherchePassionStudio();
      });
      _noteP.style.display = "block";
    } else if (_horsCat) {
      _noteP.textContent = "Tes passions personnelles rangent ton fil, mais on ne peut pas encore y publier.";
      _noteP.style.display = "block";
    } else {
      _noteP.textContent = "";
      _noteP.style.display = "none";
    }
  }

  // LOT-15 (CRE-C05) : le brouillon automatique se propose sur un champ vide.
  try { proposerBrouillonStudio(); } catch (e) {}
  try { rafraichirQuestionStudio(); } catch (e) {}
  // LOT-15 (CRE-C10) : qui verra la publication.
  try { var _bp = document.querySelector('#screen-studio #studioPublierBtn'); if (_bp) peindreLigneAudience(_bp.parentNode, "publication"); } catch (e) {}
  // Pages pro (2026-12-17) : « Publier au nom de », si je gère une page.
  try { if (window.PassioPages) PassioPages.peindreStudio(); } catch (e) {}
}

function applyTemplate(kind) {
  const ta = $("#postText");
  const templates = {
    journal: "📔 Jour X de mon aventure [PASSION] :\n\nCe que j'ai fait :\n— \n\nCe qui a marché :\n— \n\nCe qui a cassé :\n— \n\nProchaine étape :\n— ",
    tuto: "🧠 Mini-tuto : [sujet]\n\n1. La règle cachée :\n2. L'erreur classique :\n3. Le shortcut que j'aurais aimé connaître :",
    coulisses: "🎬 Coulisses, ce que vous ne voyez pas :\n\nAvant : \nPendant : \nAprès : \n\nLeçon retenue :",
    question: "❓ Question à la communauté :\n\nContexte : \nCe que j'ai déjà essayé : \nCe que j'aimerais savoir :",
  };
  ta.value = templates[kind] || "";
  // Marquer le template actif
  document.querySelectorAll("#fieldTemplates .pill").forEach(function(b) { b.classList.remove("active"); });
  var clicked = document.querySelector('#fieldTemplates .pill[onclick*="' + kind + '"]');
  if (clicked) clicked.classList.add("active");
  toast("Template appliqué");
}

// Studio type tabs
$$("#studioTypeTabs .studio-type").forEach(el => {
  el.addEventListener("click", () => {
    // « Bobine » se crée dans l'éditeur média (façon Instagram : vidéo/photo +
    // overlays texte/emoji/GIF), pas dans le formulaire du Studio.
    if (el.getAttribute("data-type") === "bobine") {
      if (typeof meOpen === "function") meOpen("bobine");
      return;
    }
    $$("#studioTypeTabs .studio-type").forEach(e => e.classList.remove("active"));
    el.classList.add("active");
    studioType = el.getAttribute("data-type");
    $("#studioPhoto").style.display = studioType === "photo" ? "block" : "none";
    // « Bobine » réutilise le même bloc d'upload vidéo que « Vidéo » (mais publie
    // en is_reel → va dans les Bobines, pas le feed).
    $("#studioVideo").style.display = (studioType === "video" || studioType === "bobine") ? "block" : "none";
    $("#studioAudio").style.display = studioType === "audio" ? "block" : "none";
    // ⚠️ Le masquage des champs « en mode carnet/live » a été retiré avec le
    // Carnet de voyage (§6). Les types `vlog` et `cdvlive` n'existent plus, donc
    // le texte libre, la passion, le mood et les modèles restent TOUJOURS
    // visibles ici — c'est précisément le défaut que ce masquage avait produit
    // le 2026-08-29 (un Studio amputé, sans chemin de retour).
  });
});

// ⚠️ RETRAIT DU CARNET DE VOYAGE (refonte multi-passion, §6).
// Quatre fonctions vivaient ici et sont parties avec l'écran CDV :
// `_studioChampsTexteVisibles` (elle ne servait qu'à masquer puis rendre les
// champs que l'éditeur de carnet empruntait au Studio), `activateStudioVlog`,
// `closeCarnetEditor` et `saveCarnetEdits`.
//
// ⚠️ Le défaut qu'elles portaient disparaît avec elles, et il vaut d'être
// retenu : ouvrir l'éditeur de carnet AMPUTAIT le Studio (texte libre, passion
// et mood masqués), et le seul chemin de restauration était un onglet de format
// que le lot UI-6 avait retiré de l'écran. Un composeur muet, sans erreur ni
// message, jusqu'au rechargement. Famille générale : retirer un chemin d'accès
// peut supprimer le seul chemin de RETOUR d'un état transitoire.


// ⚠️ Les moods « chill » et « actu » ont quitté le Studio avec l'alignement du
// vocabulaire sur le rail d'intentions du Fil : ils n'ont plus de pastille.
// Un brouillon plus ancien qui en porte un rechargeait donc une rangée SANS
// pastille active — état muet, que l'auteur ne pouvait corriger qu'en cliquant
// au hasard, et qui republiait en silence un mood absent de l'écran. Les deux
// valaient déjà « generic » pour `legacyMoodToFeedIntent`, exactement comme le
// neutre « all » : les y ramener ne perd aucun classement.
// La rangée est lue dans le DOM plutôt qu'en dur : une pastille ajoutée demain
// est reconnue sans toucher à cette fonction.
function normalizeStudioMood(mood) {
  var connu = false;
  $$("#postMoodRow .pill").forEach(function (el) {
    if (el.getAttribute("data-postmood") === mood) connu = true;
  });
  return connu ? mood : "all";
}

function choisirCategorieStudio(mood) {
  studioMood = normalizeStudioMood(mood);
  const message = $("#postText");
  $$("#postMoodRow .pill").forEach(el => {
    const choisie = el.getAttribute("data-postmood") === studioMood;
    el.classList.toggle("active", choisie);
    el.setAttribute("aria-pressed", String(choisie));
    if (choisie) message.placeholder = el.dataset.exemple || "";
  });
  try { rafraichirQuestionStudio(); } catch (e) {}
}

// ── Question facultative (Studio, 2026-12-24) ─────────────────────────────
// Chaque intention propose UNE question concrète, ajoutée seulement au geste
// (jamais automatiquement), en fin du texte existant, sans doublon, et
// modifiable ensuite comme le reste du message : elle est persistée dans le
// texte même, donc dans le brouillon et dans la publication, sans aucun champ
// nouveau. « Partage libre » (`all`) ne propose rien.
// Coupures : window.PASSIO_STUDIO_QUESTION === false · localStorage.passio_studio_question === "0".
function _questionStudioCoupee() {
  try {
    if (window.PASSIO_STUDIO_QUESTION === false) return true;
    return localStorage.getItem("passio_studio_question") === "0";
  } catch (e) { return false; }
}
function suggestionQuestionStudio(mood) {
  let passion = "";
  try {
    const sel = document.getElementById("postPassion");
    const pn = sel && sel.value && typeof passionById === "function" ? passionById(sel.value) : null;
    passion = String((pn && pn.label) || "").trim();
  } catch (e) { passion = ""; }
  const cote = passion ? "Côté " + passion + ", " : "";
  if (mood === "creation") return "Et toi, tu as déjà vécu quelque chose de pareil ?";
  if (mood === "learn") return cote + (cote ? "tu" : "Tu") + " aurais un conseil à me donner ?";
  if (mood === "irl") return cote + (cote ? "qui" : "Qui") + " serait partant pour se retrouver bientôt ?";
  return "";
}
function questionStudioDisponible() {
  // L'ajout enregistre immédiatement le texte. Préserver le brouillon proposé
  // tant que son auteur n'a pas choisi de le reprendre ou de l'effacer.
  if (_questionStudioCoupee() || document.getElementById("studioBrouillon")) return "";
  return suggestionQuestionStudio(studioMood);
}
function rafraichirQuestionStudio() {
  const btn = document.getElementById("studioQuestionBtn");
  if (!btn) return;
  // Le navigateur ne lie qu’une fois le même gestionnaire à ce bouton.
  btn.addEventListener("click", ajouterQuestionStudio);
  const ta = document.getElementById("postText");
  const q = questionStudioDisponible();
  const deja = !!(q && ta && String(ta.value || "").indexOf(q) !== -1);
  btn.hidden = !q || deja;
  btn.textContent = q ? "+ Ajouter la question : « " + q + " »" : "";
}
function ajouterQuestionStudio() {
  const ta = document.getElementById("postText");
  const q = questionStudioDisponible();
  if (!ta || !q) return false;
  const texte = String(ta.value || "");
  if (texte.indexOf(q) === -1) {
    const sep = !texte.trim() ? "" : (/\n$/.test(texte) ? "" : "\n");
    const suite = texte + sep + q;
    if (suite.length > 1200) { toast("Ton message est trop long pour ajouter la question."); return false; }
    ta.value = suite;
    try { if (window.tel && tel.action) tel.action("studio_question_ajoutee", { mood: studioMood }); } catch (e) {}
  }
  try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
  enregistrerBrouillonStudio();
  rafraichirQuestionStudio();
  return true;
}
document.addEventListener("input", function (e) {
  if (e.target && e.target.id === "postText") rafraichirQuestionStudio();
});
document.addEventListener("change", function (e) {
  if (e.target && e.target.id === "postPassion") rafraichirQuestionStudio();
});

$$("#postMoodRow .pill").forEach(p => {
  p.addEventListener("click", () => {
    choisirCategorieStudio(p.getAttribute("data-postmood"));
    if ($("#postText").value.trim()) enregistrerBrouillonStudio();
  });
});
choisirCategorieStudio(studioMood);

// Photo upload
document.addEventListener("click", (e) => {
  if (e.target.closest("#uploadZone")) {
    $("#photoInput").click();
  }
  if (e.target.closest("#videoUploadZone")) {
    $("#videoInput").click();
  }
});

// Compression d'image côté client : redimensionne à maxDim px max et ré-encode
// en JPEG. Permet de partager N'IMPORTE QUELLE photo (plus de limite 500 Ko) en
// la ramenant à un poids raisonnable (~150-400 Ko) avant l'upload Storage.
window.passioCompressImage = function (file, maxDim, quality) {
  maxDim = maxDim || 1600; quality = quality || 0.82;
  return new Promise(function (resolve, reject) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) { reject(new Error("not-image")); return; }
    var reader = new FileReader();
    reader.onerror = function () { reject(new Error("read-fail")); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { reject(new Error("decode-fail")); };
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        try {
          var canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          // WebP si supporté (~30 % plus léger), sinon JPEG.
          var out = canvas.toDataURL("image/webp", quality);
          if (out.indexOf("data:image/webp") !== 0) out = canvas.toDataURL("image/jpeg", quality);
          resolve(out);
        } catch (e) { reject(e); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
};

$("#photoInput").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (!f.type || f.type.indexOf("image/") !== 0) { toast("Choisis une image."); return; }
  // Garde-fou mémoire uniquement (très large) — la photo est ensuite compressée.
  if (f.size > 40 * 1024 * 1024) { toast("Image trop lourde (>40 Mo)."); return; }
  try {
    photoDataUrl = await passioCompressImage(f); // ✅ compression auto, plus de limite 500 Ko
    studioType = "photo";
    $$("#studioTypeTabs .studio-type").forEach(el => el.classList.remove("active"));
    document.querySelector('[data-type="photo"]')?.classList.add("active");
    $("#studioPhoto").style.display = "block";
    $("#studioVideo").style.display = "none";
    $("#studioAudio").style.display = "none";
    renderPhotoPreview();
  } catch (err) {
    console.warn("compress photo:", err);
    toast("Impossible de lire cette image.");
  }
});

// LOT-15 (audit UX/UI du 2026-11-10, CRE-C01) : « Créer → Publication » ouvre le
// Studio sur le média RÉELLEMENT attaché, sinon sur le texte — l'audio choisi
// avant (« Créer → Audio ») ne restait plus en mémoire pour refuser un texte.
function ouvrirStudioPublication() {
  if (studioType !== "bobine") studioType = photoDataUrl ? "photo" : videoDataUrl ? "video" : audioDataUrl ? "audio" : "text";
  // Rien en cours : une destination hors profil abandonnée ne vaut plus.
  if (!photoDataUrl && !videoDataUrl && !audioDataUrl && !String($("#postText").value || "").trim()
    && !String($("#postAccroche")?.value || "").trim()) definirPassionStudioHorsProfil(null);
  goTo("studio");
  return true;
}

// LOT-15 (CRE-C07) : le bouton du composer dit « Changer la photo » quand une photo est là.
function _libelleBoutonMedia(type, present) {
  const b = document.querySelector('[data-v6-media="' + type + '"]');
  if (b) b.textContent = present ? (type === "photo" ? "Changer la photo" : "Changer la vidéo") : (type === "photo" ? "Ajouter une photo" : "Ajouter une vidéo");
}

function renderPhotoPreview() {
  const box = $("#photoPreviewBox");
  _libelleBoutonMedia("photo", !!photoDataUrl);
  if (!photoDataUrl) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="photo-preview">
    <img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(photoDataUrl)}="${safeUrlAttr(photoDataUrl)}" alt="preview"/>
    <button type="button" class="photo-clear" aria-label="Retirer la photo">✕</button>
  </div>`;
  box.querySelector(".photo-clear").addEventListener("click", () => clearPhoto());
}

// LOT-15 (CRE-C01) : retirer le média rend le Studio au texte.
function clearPhoto() { photoDataUrl = null; if (studioType === "photo") studioType = "text"; renderPhotoPreview(); }

// Video upload
// ⚠️ CETTE PORTE ENVOYAIT LE FICHIER BRUT, jusqu'à 30 Mo, pendant que l'éditeur
// média compressait depuis des mois. Mesuré le 2026-09-19 : 9 vidéos = 68 Mo =
// 85 % de tout le Storage. Les seuils ne sont PAS recopiés ici — ils vivent dans
// `passioVideoPourEnvoi` (app-08), seule autorité, qui rend une data URL ou lève
// une erreur portant le message exact à afficher.
$("#videoInput").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  // ⚠️ Sans cette remise à zéro, rechoisir LE MÊME fichier n'émet plus
  // d'événement `change` et le Studio a l'air de ne pas répondre (meOnMedia le
  // fait depuis toujours, cette porte ne le faisait pas).
  e.target.value = "";
  if (!f) return;

  toast("Chargement vidéo…");

  try {
    videoDataUrl = await passioVideoPourEnvoi(f);
    studioType = "video";

    $$("#studioTypeTabs .studio-type").forEach(el => el.classList.remove("active"));
    document.querySelector('[data-type="video"]')?.classList.add("active");

    $("#studioPhoto").style.display = "none";
    $("#studioVideo").style.display = "block";
    $("#studioAudio").style.display = "none";

    renderVideoPreview();
    toast("Vidéo chargée", "success");
  } catch (err) {
    toast((err && err.motifUtilisateur) || "Erreur lors du traitement de la vidéo.");
  }
});

function renderVideoPreview() {
  const box = $("#videoPreviewBox");
  _libelleBoutonMedia("video", !!videoDataUrl);
  if (!box) return;
  if (!videoDataUrl) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="photo-preview">
    <video ${passioMediaProteges.local(passioMediaProteges.route(videoDataUrl))?"data-video-public-src":"src"}="${safeUrlAttr(videoDataUrl)}" controls playsinline style="width:100%;max-height:360px;border-radius:14px;display:block;background:#000;"></video>
    <button type="button" class="photo-clear" aria-label="Retirer la vidéo">✕</button>
  </div>`;
  box.querySelector(".photo-clear").addEventListener("click", () => clearVideo());
}

function clearVideo() { videoDataUrl = null; if (studioType === "video") studioType = "text"; renderVideoPreview(); }

// ✅ Audio file upload
$("#audioInput").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  // ✅ LIMITE AUDIO: 500 KB max (base64 serait 667 KB)
  if (f.size > 500 * 1024) {
    toast("Audio > 500 KB, compresse-la!");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    audioDataUrl = reader.result;
    // Changer automatiquement le type à "audio"
    studioType = "audio";
    // Mettre à jour l'affichage des boutons studio-type
    $$("#studioTypeTabs .studio-type").forEach(e => e.classList.remove("active"));
    document.querySelector('[data-type="audio"]')?.classList.add("active");
    // Afficher la section audio
    // 🔧 FIX AUDIT 2026-06-10 : #studioText n'existe pas (le textarea
    // #postText est toujours visible) → TypeError qui cassait l'import
    // audio avant l'affichage du lecteur.
    $("#studioAudio").style.display = "block";
    $("#studioVideo").style.display = "none";
    $("#studioPhoto").style.display = "none";
    // Afficher l'audio en lecture
    $("#recStatus").textContent = "Audio chargé et prêt à publier";
    $("#recPlayback").innerHTML = `<audio controls ${passioMediaProteges.local(passioMediaProteges.route(audioDataUrl))?"data-video-public-src":"src"}="${safeUrlAttr(audioDataUrl)}" style="width:100%;margin-top:6px;"></audio>`;
    toast("Audio chargé", "success");
  };
  reader.readAsDataURL(f);
});

// Audio recording
let mediaRecorder = null;
let audioChunks = [];
let recStartTs = 0;
let recTimer = null;

// Conteneur audio réellement encodable par CET appareil, mp4 d'abord (le seul
// que Safari/iOS sache produire ET relire). Renvoie "" si rien n'est négociable
// — MediaRecorder choisit alors son défaut, et c'est le type des morceaux
// produits qui fera foi.
function _passioBestAudioMime() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  var prefs = [
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
  ];
  for (var i = 0; i < prefs.length; i++) {
    try { if (MediaRecorder.isTypeSupported(prefs[i])) return prefs[i]; } catch (e) {}
  }
  return "";
}

async function toggleRecording() {
  // LOT-15 (CRE-C14) : aucune demande de micro avant un compte — la règle de
  // première visite (« aucune permission à l'entrée ») ; la porte d'inscription
  // explique l'action, comme pour publier.
  if (!(mediaRecorder && mediaRecorder.state === "recording") && window.requireAuthentication && !requireAuthentication("publier")) return;
  if (mediaRecorder && mediaRecorder.state === "recording") {
    _mediaEnPreparation();
    mediaRecorder.stop();
    $("#recBtn").classList.remove("recording");
    $("#recStatus").textContent = "Traitement...";
    clearInterval(recTimer);
    return;
  }
  if (!navigator.mediaDevices) {
    toast("Ton navigateur ne supporte pas l'enregistrement audio.");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    // ⚠️ NE PAS forcer webm ici. Safari/iOS n'encode PAS en webm : son
    // MediaRecorder produit de l'`audio/mp4`. L'ancien code créait le Blob avec
    // `type: "audio/webm"` en dur, quel que soit l'appareil — sur iPhone la
    // data-URL annonçait donc un conteneur que le fichier n'était pas, et le
    // vocal était injouable PARTOUT (y compris pour le destinataire Android).
    // Même famille que la vidéo, corrigée dans app-08 (_passioBestVideoMime).
    const _audioMime = _passioBestAudioMime();
    try {
      mediaRecorder = _audioMime ? new MediaRecorder(stream, { mimeType: _audioMime })
                                 : new MediaRecorder(stream);
    } catch (e) {
      mediaRecorder = new MediaRecorder(stream);   // repli : réglages par défaut
    }
    window._enregistreurStudio = mediaRecorder;   // lu par pwa-detect.js (`let` n'est pas sur window)
    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      // Le type RÉEL est celui des morceaux produits par l'encodeur — jamais
      // une valeur devinée. On retombe sur celui négocié, puis sur webm.
      const _reel = (audioChunks[0] && audioChunks[0].type) || _audioMime || "audio/webm";
      const blob = new Blob(audioChunks, { type: _reel.split(";")[0] });
      const reader = new FileReader();
      reader.onload = () => {
        audioDataUrl = reader.result;
        // 🎯 Changer automatiquement le type à "audio"
        studioType = "audio";
        // Mettre à jour l'affichage des boutons studio-type
        $$("#studioTypeTabs .studio-type").forEach(e => e.classList.remove("active"));
        document.querySelector('[data-type="audio"]')?.classList.add("active");
        // Afficher la section audio et masquer les autres
        $("#studioPhoto").style.display = "none";
        $("#studioVideo").style.display = "none";
        $("#studioAudio").style.display = "block";
        $("#recStatus").textContent = "Enregistrement prêt à publier";
        const lecture = $("#recPlayback");
        lecture.innerHTML = `<audio controls ${passioMediaProteges.local(passioMediaProteges.route(audioDataUrl))?"data-video-public-src":"src"}="${safeUrlAttr(audioDataUrl)}" style="width:100%;margin-top:6px;"></audio>
          <button class="btn small ghost" style="margin-top:6px;">Supprimer</button>`;
        lecture.querySelector("button").addEventListener("click", () => clearAudio());
      };
      reader.readAsDataURL(blob);
      stream.getTracks().forEach(t => t.stop());
    };
    mediaRecorder.start();
    recStartTs = Date.now();
    $("#recBtn").classList.add("recording");
    $("#recStatus").textContent = "Enregistrement en cours, tap pour stopper";
    recTimer = setInterval(() => {
      const s = Math.floor((Date.now() - recStartTs) / 1000);
      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      $("#recTime").textContent = `${mm}:${ss}`;
      if (s >= 120) toggleRecording();
    }, 250);
  } catch (e) {
    console.warn(e);
    toast("Micro refusé, active l'autorisation navigateur");
    // ⚠️ PAS de fausse piste audio ici. L'ancien repli posait
    // `data:audio/webm;base64,` — une URL de données VIDE et mal typée : le
    // Studio basculait alors sur « audio prêt à publier » et laissait publier un
    // post sonore sans le moindre son. Micro refusé = rien à publier.
    audioDataUrl = null;
    $("#recStatus").textContent = "Micro non accessible — enregistrement impossible";
  }
}

function clearAudio() {
  audioDataUrl = null;
  $("#recPlayback").innerHTML = "";
  $("#recStatus").textContent = "Tap pour démarrer l'enregistrement";
  $("#recTime").textContent = "00:00";
}

// Verrou anti-double-clic : empêche deux soumissions simultanées du même post
let _publishInProgress = false;

function messageDisponiblePourSortie(postId) {
  if (!window.PassioUIV3?.isEnabled() || postSupprime(postId)) return null;
  const post = state.userPosts.find(p => p.id === postId && p.authorId === MY_UID);
  if (!post || post.mood !== "irl" || post.isReel || post.sharedFromPostId || post.sharedReelData) return null;
  if (post.sortieDifferee === "publiee") return null;
  const copies = allPostCopies(postId).concat((window._feedExtraPosts || []).filter(p => p.id === postId));
  return copies.some(p => p.eventId || p.sortieARelier) ? null : post;
}

function ouvrirSortieDepuisMessage(post) {
  window.PassioUIV3.proposeOuting(post.passion, post.id);
  const titre = document.getElementById("evTitle");
  const caseFil = document.getElementById("evAuFil");
  if (titre && caseFil && document.getElementById("modalContent").dataset.feedIrlSource === post.id) {
    titre.dataset.publicationStudio = post.id;
    titre.dataset.auteurStudio = post.authorId;
    // Une sortie reliée à un message Studio garde sa propre confirmation
    // (« Réessayer le lien ») : pas de section « Inviter des personnes » ici.
    const inviteDirecte = document.querySelector("#evInviteBandeau.ev-invite-directe");
    if (inviteDirecte) { inviteDirecte.remove(); window._evInviteCtx = null; }
    caseFil.checked = false;
    const legende = caseFil.closest("label");
    legende.querySelector("strong").textContent = "Publier aussi une carte de la sortie";
    legende.querySelector("small").textContent = "La sortie sera reliée à ton message même si tu laisses cette case décochée.";
  }
}

function preparerSuiteSortieStudio(post) {
  if (!messageDisponiblePourSortie(post.id)) return null;
  const suite = document.createElement("section");
  suite.id = "studioSuiteSortie";
  suite.hidden = true;
  suite.setAttribute("aria-label", "Après la publication");
  suite.innerHTML = '<strong role="status">Ton message est en ligne.</strong>'
    + '<button type="button" class="btn primary">Proposer une sortie</button>'
    + '<button type="button" class="btn ghost">Plus tard</button>';
  suite.querySelector(".ghost").onclick = () => {
    suite.remove();
    const message = messageDisponiblePourSortie(post.id);
    if (message && post.authorId === MY_UID) {
      message.sortieDifferee = "aProposer";
      saveStateNow();
    }
  };
  suite.querySelector(".primary").onclick = () => {
    suite.remove();
    const message = messageDisponiblePourSortie(post.id);
    if (message && post.authorId === MY_UID) ouvrirSortieDepuisMessage(message);
  };
  $("#screen-feed").prepend(suite);
  return suite;
}

async function publishPost() {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("publier")) return false;
  if (_publishInProgress) {
    toast("Publication en cours, attends un moment...");
    return;
  }

  const _champAccroche = document.getElementById("postAccroche");
  const text = composerAccroche(studioType === "bobine" || !_champAccroche ? "" : _champAccroche.value, $("#postText").value);
  const passion = $("#postPassion").value;
  if (contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }

  // ⚠️ UNE PASSION ARCHIVÉE NE SE PUBLIE PAS, MÊME SI LE SÉLECTEUR LA PROPOSE
  // ENCORE (PRO-05, 2026-09-14) : le `<select>` peut être périmé (archivage
  // depuis un autre écran, un autre appareil, une hydratation). La garde est au
  // POINT D'ÉCRITURE, pas à l'affichage — et elle repeint le sélecteur.
  if (passion && typeof passionsUnifieesActives === "function" && passionsUnifieesActives()) {
    const _vivante = (state.user.profiles || []).some(function (p) { return p && !p.archived && p.passion === passion; });
    const _archivee = !_vivante && (state.user.profiles || []).some(function (p) { return p && p.archived && p.passion === passion; });
    // Choisie exprès pour cette publication, elle passe comme toute passion hors profil.
    if (_archivee && passionStudioHorsProfil() !== passion) {
      toast("Cette passion est archivée — réactive-la ou choisis-en une autre", "warning");
      try { renderStudio(); } catch (e) {}
      return;
    }
  }

  // LOT-10 (audit UX/UI du 2026-11-10, CRE-C01) : le format du DERNIER média restait
  // en mémoire — photo ajoutée puis retirée, ou déjà publiée, ou « Créer → Audio »
  // puis « Publication » : le Studio refusait ensuite un texte seul (« Ajoute une
  // photo. »), et les onglets pour revenir à « Texte » sont masqués depuis UI-6.
  // `studioType` reste la SEULE source de ce qui est publié : on le REMET juste
  // quand le média qu'il annonce n'est pas là et qu'un texte est écrit. La
  // bobine, format choisi explicitement, n'est pas concernée.
  var _mediaAttendu = { photo: photoDataUrl, video: videoDataUrl, audio: audioDataUrl };
  if (Object.prototype.hasOwnProperty.call(_mediaAttendu, studioType) && !_mediaAttendu[studioType] && text.length >= 3) {
    studioType = "text";
  }
  // LOT-15 (CRE-C01, suite) : et dans l'autre sens — un média RÉELLEMENT attaché
  // décide du type, même si le Studio croyait écrire un texte.
  if (studioType === "text") {
    if (photoDataUrl) studioType = "photo";
    else if (videoDataUrl) studioType = "video";
    else if (audioDataUrl) studioType = "audio";
  }
  if (studioType === "text" && text.length < 3) {
    toast("Écris quelque chose.");
    return;
  }
  if (studioType === "photo" && !photoDataUrl) {
    toast("Ajoute une photo.");
    return;
  }
  if ((studioType === "video" || studioType === "bobine") && !videoDataUrl) {
    toast(studioType === "bobine" ? "Ajoute une vidéo pour ta bobine." : "Ajoute une vidéo.");
    return;
  }
  if (studioType === "audio" && !audioDataUrl) {
    toast("Enregistre un audio.");
    return;
  }

  _publishInProgress = true;

  // ⚠️ IMPASSE FERMÉE LE 2026-08-31. La sortie A retire du `<select>` les
  // passions non publiables. Un compte dont TOUTES les passions sont
  // personnelles se retrouve donc devant un select VIDE, `value` vaut "", et
  // l'ancien chemin créait quand même le post EN LOCAL (affichage optimiste)
  // avant que le garde central ne le refuse. Résultat : un post visible chez
  // son auteur, jamais parti, perdu au changement d'appareil — exactement la
  // perte silencieuse que ce chantier ferme.
  //
  // On refuse donc ICI, avant toute création locale, et on dit quoi faire.
  if (!estPassionCanonique(passion)) {
    _publishInProgress = false;
    // Depuis le 2026-12-27, « Changer » ouvre tout le catalogue : même un compte
    // sans passion publiable a de quoi choisir, sans rien ajouter à son profil.
    toast(passionParDefautPourPublier()
      ? "Choisis une passion pour publier."
      : "⚠️ Choisis une passion du catalogue pour publier — tes passions personnelles rangent ton fil, mais on ne peut pas encore y publier.");
    return;
  }

  const _toastEnCours = toast("Publication en cours…", "loading");

  // ✅ Afficher directement le nom du profil courant!
  const prof = currentProfile();
  const g = state.user.general || {};

  // Username manquant : résolution en ARRIÈRE-PLAN — l'await ici bloquait
  // l'affichage optimiste du post d'un aller-retour réseau complet.
  if (!g.username && typeof supa !== "undefined" && supa && MY_UID) {
    supa.from("profiles").select("username").eq("id", MY_UID).maybeSingle().then(({ data }) => {
      if (data?.username) {
        state.user.general.username = data.username;
        post.authorName = data.username;
        saveState();
      }
    }).catch(() => {});
  }

  // ✅ L'auteur d'un post est le COMPTE (ADR-010), jamais une passion.
  //
  // ⚠️ Le nom suivait déjà `general.username`, mais l'emoji et la couleur
  // restaient ceux de la passion ACTIVE. Deux conséquences, mesurées :
  //  · publier dans une passion autre que l'active produisait un post dont
  //    `passion`/`profileId` disaient A et dont l'emoji disait B ;
  //  · la carte optimiste locale ne correspondait pas à ce que le serveur rend
  //    ensuite — `supaLoadPosts` reconstruit l'avatar depuis `profiles.emoji`,
  //    c'est-à-dire l'identité du compte. L'emoji changeait donc au rechargement.
  // Même correction que dans `supaUpsertProfile` le 2026-08-30 : l'identité
  // publiée est celle du compte, avec repli sur la passion pour un état ancien
  // qui n'aurait jamais renseigné `general`.
  const authorName = (state.user.general?.username) || prof?.name || state.user.name || "Profil";
  const authorEmoji = g.emoji || prof?.emoji || "✨";
  const authorColor = g.color || prof?.color || "#8b5cf6";

  // Rattacher le post à la passion CHOISIE (pas à la passion active) pour que le
  // filtre de l'écran profil reste cohérent. Repli sur la passion active.
  // ⚠️ On ne retient qu'une passion VIVANTE : le `<select>` ne propose que
  // celles-là, mais cette recherche balayait `profiles` en entier, archivées
  // comprises — un `profileId` rangé restait donc atteignable par du code qui
  // poserait la valeur du select lui-même.
  const _matchProf = (state.user.profiles || []).find(function(pr){ return pr.passion === passion && !pr.archived; })
    || (state.user.profiles || []).find(function(pr){ return pr.passion === passion; });
  const post = {
    id: uid(),
    authorId: (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me",
    profileId: (_matchProf && _matchProf.id) || state.user.currentProfileId,
    passion,
    mood: studioMood,
    // Une bobine est une vidéo verticale, mais marquée is_reel (→ Bobines, pas le feed)
    type: studioType === "bobine" ? "video" : studioType,
    isReel: studioType === "bobine",
    text,
    image: studioType === "photo" ? photoDataUrl : null,
    video: (studioType === "video" || studioType === "bobine") ? videoDataUrl : null,
    audio: studioType === "audio" ? audioDataUrl : null,
    createdAt: Date.now(),
    likes: 0,
    liked: false,
    comments: [],
    syncStatus: "syncing", // 🔄 Tracker le statut de sync
    authorName: authorName,
    authorEmoji: authorEmoji,
    authorColor: authorColor,
  };

  // ⚠️ Les champs de carnet (destination, étapes, budget, transport…) ont été
  // retirés du post publié avec la fonctionnalité (§6).

  // Pages pro (2026-12-17) : « Publier au nom de » une page que je gère.
  // L'auteur reste la personne ; seule l'étiquette de la page est ajoutée.
  try { if (window.PassioPages) PassioPages.preparerPublication(post); } catch (e) {}

  // Album d'événement : le Studio a été ouvert depuis « Partager mon expérience »
  // sur la fiche d'un événement (window._pendingEventPost) → on rattache le post
  // à cet événement pour qu'il remonte dans son album. Le drapeau est à usage
  // UNIQUE (sinon toutes les publications suivantes seraient rattachées aussi).
  if (window._pendingEventPost) {
    post.eventId = window._pendingEventPost;
    // Souvenir de sortie : il vit dans l'album de la fiche, jamais dans le fil
    // (`postHorsDuFilSortie`, app-02 — 2026-12-16).
    post.souvenirSortie = true;
    window._pendingEventPost = null;
  }

  // Partage en story refusé par l'auteur : le réglage voyage avec la publication
  // (`overlays`, déjà lu par tous les chargements) — voir `publicationPartageableEnStory`.
  const _caseStory = document.getElementById("postStoryPermis");
  if (_caseStory && !_caseStory.checked && !post.isReel) post.overlays = [{ type: "reglage", story: false }];

  // Ajouter au state local IMMÉDIATEMENT (optimistic update)
  state.userPosts.unshift(post);
  saveState();

  // Le post garde ses propres médias. Vider seulement la saisie qui vient
  // de partir, avant que la personne puisse commencer un autre brouillon.
  $("#postText").value = "";
  if (_champAccroche) _champAccroche.value = "";
  if (_caseStory) _caseStory.checked = true;
  definirPassionStudioHorsProfil(null);
  try { effacerBrouillonStudio(); } catch (e) {}
  photoDataUrl = null;
  videoDataUrl = null;
  audioDataUrl = null;
  renderPhotoPreview();
  renderVideoPreview();
  $("#recPlayback").innerHTML = "";
  $("#recTime").textContent = "00:00";
  $("#recStatus").textContent = "Tap pour démarrer l'enregistrement";

  // Naviguer et afficher immédiatement. Une bobine → viewer Bobines (pas le feed).
  if (post.souvenirSortie) {
    // Le souvenir ne va pas dans le fil : on revient à la fiche, sur son album.
    const evSouvenir = post.eventId;
    goTo("irl");
    setTimeout(() => {
      // Sur une sortie terminée où je n'étais pas, la fiche reste fermée :
      // pas de toast « terminée » juste après avoir publié.
      try {
        const evA = typeof _findCanonicalEvent === "function" ? _findCanonicalEvent(evSouvenir) : null;
        if (typeof openEventDetails === "function" && !(evA && activiteTermineeMasqueePourMoi(evA))) openEventDetails(evSouvenir);
      } catch (e) {}
      toast("Ajouté à l'album de l'activité");
    }, 80);
  } else if (post.isReel) {
    try { renderFeed(); } catch(e) {}
    setTimeout(() => { try { if (typeof openReels === "function") openReels(); } catch(e) {} }, 80);
  } else {
    goTo("feed");
    setTimeout(() => renderFeed(), 50);
  }

  const suiteSortie = preparerSuiteSortieStudio(post);
  // Synchroniser EN BACKGROUND avec timeout 5s
  let syncSuccess = false;
  try {
    const timeoutPromise = new Promise((resolve) =>
      setTimeout(() => resolve(false), 5000)
    );

    // Quand l'upload se termine (même après le timeout d'affichage), l'URL Storage
    // a remplacé le base64 dans `post` → on persiste et on re-rend pour fixer l'image.
    // ⚠️ LOT-1 (audit UX/UI du 2026-11-10, CRE-C04) : la carte restait sur
    // « Sync… » après le verdict — succès comme refus — parce que `renderFeed`
    // sautait le repeint (`_feedDomSig` ne voit pas `syncStatus`). On invalide
    // la signature AU VERDICT, quel qu'il soit, et seulement à lui.
    const _repeindreVerdict = () => { try { saveState(); window._feedDomSig = null; renderFeed(); } catch (e) {} };
    const syncPromise = supaPublishPostWithRetry(post).then((ok) => {
      _repeindreVerdict();
      if (suiteSortie && suiteSortie.isConnected) {
        if (ok && post.authorId === (MY_UID || "me")) suiteSortie.hidden = false;
        else suiteSortie.remove();
      }
      return ok;
    }, (e) => {
      _repeindreVerdict();
      if (suiteSortie) suiteSortie.remove();
      throw e;
    });
    syncSuccess = await Promise.race([syncPromise, timeoutPromise]);
    // Le verdict remplace « Publication en cours… » : jamais les deux à l'écran.
    try { if (_toastEnCours && _toastEnCours.remove) _toastEnCours.remove(); } catch (e) {}

    if (syncSuccess) {
      if (!suiteSortie || !suiteSortie.isConnected) toast("Publication en ligne", "success");
      try { supaTrack("publish_post", { type: post.type, passion: post.passion, is_reel: !!post.isReel }); } catch(_) {}
    } else {
      // ⚠️ « connexion lente » accusait le RÉSEAU pour une erreur de DONNÉES :
      // l'utilisateur réessayait une opération qui ne pouvait jamais aboutir
      // (docs/PASSION_PERSONNALISEE_FK_2026-08-30.md §3). Le statut posé par
      // `supaPublishPostWithRetry` (app-08) dit lequel des trois cas on vit.
      var _msgP = (typeof messageEchecPassion === "function") ? messageEchecPassion() : null;
      if (_msgP) toast(_msgP, "error");
      else if (post.syncStatus === "refusee") toast("Publication refusée par le serveur : elle n'est visible que sur cet appareil.", "error");
      else if (post.syncStatus === "offline") toast("Pas de réseau : ta publication partira automatiquement dès que possible.", "warning");
      else toast("Envoi plus long que prévu : ta publication s'affichera « En ligne » dès qu'elle est reçue.", "info");
    }
  } catch (e) {
    try { if (_toastEnCours && _toastEnCours.remove) _toastEnCours.remove(); } catch (e2) {}
    toast("Pas de réseau : ta publication partira automatiquement dès que possible.", "warning");
  } finally {
    _publishInProgress = false; // libère le verrou quoi qu'il arrive
  }

  // Navigation immédiate
  {
    // 🔄 RECHARGER LES POSTS APRÈS PUBLICATION
    if (syncSuccess) {
      try {
        diagLog("🔄 Reloading posts after publish...");
        const newPosts = await supaLoadPosts();
        if (newPosts && newPosts.length > 0) {
          // ⚠️ DANS `supabasePosts`, JAMAIS DANS `seed.posts` — c'est CETTE
          // ligne qui faisait « ressortir dans le fil tout l'ancien contenu
          // supprimé » au moment d'une publication (signalé le 2026-09-01).
          // Elle déversait la page serveur ENTIÈRE dans le tableau du contenu
          // de DÉMONSTRATION, c'est-à-dire précisément celui que `deletePost`
          // venait de filtrer : tout ce que la base avait gardé (une
          // suppression serveur non vérifiée en laissait) réapparaissait d'un
          // bloc. Elle écrasait au passage le contenu de démonstration jusqu'au
          // rechargement suivant. Le tableau des posts RÉSEAU est
          // `supabasePosts` — la convention de tous les autres chemins
          // (temps réel, pull-to-refresh, boucle de rafraîchissement), et le
          // seul que `_feedExtraPosts` sait protéger.
          const extra = (window._feedExtraPosts || []).filter(function (p) {
            return !newPosts.some(function (x) { return x.id === p.id; });
          });
          state.supabasePosts = newPosts.concat(extra);
          diagLog(`✅ ${newPosts.length} posts reloaded`);
        }
      } catch(e) { /* erreur réseau non bloquante */ }
    }

    // Le formulaire peut être ouvert pendant la relecture du fil.
    // Un souvenir de sortie laisse la personne sur la fiche (son album), pas au fil.
    if (post.souvenirSortie) { if (typeof _loadEventAlbum === "function" && window._openEventDetailId === post.eventId) _loadEventAlbum(post.eventId); }
    else if (!suiteSortie) goTo("feed");
    else if ($("#screen-feed").classList.contains("active")) renderFeed();
    pushNotification(`Ta publication est ${syncSuccess ? "en ligne" : "en attente"}`, "✨");
  }
}

// ══════════════════════════════════════════════════════════════════════════
// LOT-15 (audit UX/UI du 2026-11-10, CRE-C05) — LE BROUILLON AUTOMATIQUE
// ──────────────────────────────────────────────────────────────────────────
// Une fermeture de la PWA, une mise à jour ou un rechargement effaçait la
// création en cours : `saveDraft` n'avait plus aucun appelant, et `#draftList`
// n'existait plus. Ce code orphelin est RETIRÉ ; à sa place, le texte (avec la
// passion et l'envie) se garde seul, en local, et se propose à la réouverture
// (« Reprendre / Effacer »). Pas de liste de brouillons.
// ⚠️ Une file locale appartient à un compte (AUTH-06) : le brouillon porte le
// compte qui l'a écrit et ne se propose qu'à lui ; sa clé est déjà dans
// ACCOUNT_SCOPED_KEYS (purgée au changement de compte). Le texte seul : jamais
// un média (base64) dans localStorage.
const BROUILLON_STUDIO_KEY = "passio_vlog_draft_v1";
const BROUILLON_STUDIO_DUREE_MS = 14 * 24 * 3600 * 1000;
let _brouillonStudioMinuteur = null;
function _brouillonStudioCompte() {
  try { return (typeof _fileProprietaire === "function" && _fileProprietaire()) || "visiteur"; } catch (e) { return "visiteur"; }
}
function enregistrerBrouillonStudio() {
  const ta = document.getElementById("postText");
  // Un brouillon attend encore sa réponse (Reprendre / Effacer) : écrire ici
  // l'écraserait, et « Reprendre » rendrait la saisie neuve à sa place.
  if (!ta || document.getElementById("studioBrouillon")) return false;
  const text = String(ta.value || "");
  const accroche = String((document.getElementById("postAccroche") || {}).value || "").slice(0, ACCROCHE_MAX);
  try {
    if (!text.trim() && !accroche.trim()) { localStorage.removeItem(BROUILLON_STUDIO_KEY); return false; }
    const sel = document.getElementById("postPassion");
    localStorage.setItem(BROUILLON_STUDIO_KEY, JSON.stringify({
      v: 1, compte: _brouillonStudioCompte(), text: text.slice(0, 1200), accroche: accroche,
      passion: (sel && sel.value) || "", mood: studioMood || "", at: Date.now(),
    }));
    return true;
  } catch (e) { return false; }
}
function lireBrouillonStudio() {
  try {
    const d = JSON.parse(localStorage.getItem(BROUILLON_STUDIO_KEY) || "null");
    if (!d || d.v !== 1 || typeof d.text !== "string" || !(d.text.trim() || String(d.accroche || "").trim())) return null;
    if (d.compte !== _brouillonStudioCompte()) return null;
    if (!(Date.now() - Number(d.at) < BROUILLON_STUDIO_DUREE_MS)) return null;
    return d;
  } catch (e) { return null; }
}
function effacerBrouillonStudio() {
  try { localStorage.removeItem(BROUILLON_STUDIO_KEY); } catch (e) {}
  const b = document.getElementById("studioBrouillon");
  if (b && b.parentNode) b.parentNode.removeChild(b);
  rafraichirQuestionStudio();
}
// Le bandeau ne se pose que sur un champ VIDE : il ne remplace jamais ce qu'on écrit.
function proposerBrouillonStudio() {
  const ta = document.getElementById("postText");
  const ancien = document.getElementById("studioBrouillon");
  if (ancien && ancien.parentNode) ancien.parentNode.removeChild(ancien);
  if (!ta || String(ta.value || "").trim() || String((document.getElementById("postAccroche") || {}).value || "").trim()) return false;
  const d = lireBrouillonStudio();
  if (!d) return false;
  const b = document.createElement("div");
  b.id = "studioBrouillon";
  b.className = "studio-brouillon";
  b.setAttribute("role", "status");
  const apercu = d.text.trim() || String(d.accroche || "").trim();
  const extrait = apercu.slice(0, 60) + (apercu.length > 60 ? "…" : "");
  b.innerHTML = '<span class="studio-brouillon-texte">Un brouillon t’attend : « ' + escapeHtml(extrait) + ' »</span>'
    + '<button type="button" class="btn small primary">Reprendre</button>'
    + '<button type="button" class="btn small ghost">Effacer</button>';
  b.querySelector(".primary").addEventListener("click", () => reprendreBrouillonStudio());
  b.querySelector(".ghost").addEventListener("click", () => effacerBrouillonStudio());
  ta.parentNode.insertBefore(b, ta);
  rafraichirQuestionStudio();
  return true;
}
function reprendreBrouillonStudio() {
  const d = lireBrouillonStudio();
  if (!d) { effacerBrouillonStudio(); return false; }
  const ta = document.getElementById("postText");
  if (ta) ta.value = d.text;
  const champAccroche = document.getElementById("postAccroche");
  if (champAccroche) champAccroche.value = String(d.accroche || "").slice(0, ACCROCHE_MAX);
  const sel = document.getElementById("postPassion");
  if (sel && d.passion) {
    if ([].slice.call(sel.options).some(function (o) { return o.value === d.passion; })) {
      // Sans cet oubli, un aller-retour d'écran ramènerait la destination hors profil d'avant.
      if (passionStudioHorsProfil() !== d.passion) definirPassionStudioHorsProfil(null);
      sel.value = d.passion;
    }
    else if (estPassionCanonique(d.passion)) { definirPassionStudioHorsProfil(d.passion); renderStudio(); }
  }
  const b = document.getElementById("studioBrouillon");
  if (b && b.parentNode) b.parentNode.removeChild(b);
  choisirCategorieStudio(d.mood);
  return true;
}
document.addEventListener("input", function (e) {
  if (!e.target || (e.target.id !== "postText" && e.target.id !== "postAccroche")) return;
  clearTimeout(_brouillonStudioMinuteur);
  _brouillonStudioMinuteur = setTimeout(enregistrerBrouillonStudio, 600);
});

// ======== EXPLORER ========
// ══════════════════════════════════════════════════════════════════════════
// LA PAGE « RECHERCHER » (la loupe du bandeau) — 2026-09-03
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ ELLE A VÉCU TROIS LOTS EN RETARD. Tout ce qu'elle classait, comptait et
// proposait sortait de `PASSIONS` — les 19 entrées du socle embarqué d'app-01,
// un repli d'affichage — alors que le référentiel PLAT en publie 5 001 (1 908
// à sa mise en production le 2026-09-01). Conséquences mesurées :
//   • « Toutes les passions » en annonçait 19, et le pitch parlait de milliers ;
//   • « Passions tendance » ne pouvait faire monter QUE ces 19 : une passion du
//     réseau portant dix publications n'avait aucun chemin vers la section ;
//   • la recherche ne trouvait pas « Enduro », qui existe pourtant et se publie.
//
// Le référentiel est désormais la SEULE autorité de cette page, et le socle son
// SEUL repli — jamais l'inverse.
//
// ⚠️ INVARIANT « 568 Ko JAMAIS AU DÉMARRAGE » (passions-plates ⑤ et ⑰ bis).
// Le chargement part à l'OUVERTURE de cette page, ce qui est très exactement
// l'usage réel de la recherche que l'invariant réserve : `boot()` n'appelle pas
// `renderExplorer`. Le premier rendu est SYNCHRONE avec ce qu'on a sous la main
// (socle + passions perso) ; le référentiel repeint quand il arrive.
//
// ⚠️ ON N'AFFICHE JAMAIS 5 001 TUILES. La grille montre une sélection
// (`suggestions()`, qui alterne précis et grandes familles) ; le nombre réel est
// écrit à côté, et c'est la RECHERCHE qui donne accès au reste.
// ══════════════════════════════════════════════════════════════════════════
function renderExplorer() {
  // Stories (déplacées du Fil vers Explorer)
  if (typeof renderStories === "function") renderStories();

  var moteur = null;
  try { if (window.PassioPassions && PassioPassions.actif()) moteur = PassioPassions; } catch (e) {}
  var pret = false;
  try { pret = !!(moteur && moteur.pret()); } catch (e) {}

  // ── PASSIONS TENDANCE ────────────────────────────────────────────────────
  // Le classement part des passions RÉELLEMENT publiées (userPosts +
  // supabasePosts), et le socle ne sert plus qu'à compléter une section qui
  // serait autrement creuse sur un réseau encore vide.
  // ⚠️ JAMAIS `state.seed.posts` (2026-11-09) : la démo y affichait « Musique
  // 41 posts » pour 2 publications réelles. Une publication à moi revient aussi
  // du serveur : comptée une fois (par id). Sans publication réelle, la tuile
  // ne porte aucun compteur plutôt qu'un « 0 post ».
  function peindreTendances() {
    var cible = document.getElementById("trendingGrid");
    if (!cible) return;
    // LOT-11 (REC-C14, REC-C15) : seules les passions qui ont des publications
    // réelles, nommées ; sans elles, la section dit « Pour commencer » et montre
    // le socle — plus de « Hot » posé sur l'ordre alphabétique.
    var actives = (typeof passionsAvecPublications === "function") ? passionsAvecPublications().slice(0, 6) : [];
    var titre = document.getElementById("trendingTitle");
    if (titre) titre.textContent = actives.length ? "Passions actives" : "Pour commencer";
    var liens = _rechLiaisons();
    if (actives.length) {
      cible.innerHTML = actives.map(function (p) {
        const id = String(p.id);
        return '<div class="trending-tile" role="button" tabindex="0"' + liens.clic(() => openPassionExplorer(id)) + '>'
          + '<div class="trending-emoji">' + escapeHtml(p.emoji) + '</div>'
          + '<div class="trending-name">' + escapeHtml(p.label) + '</div>'
          + '<div class="trending-stat">' + p.count + ' publication' + (p.count > 1 ? "s" : "") + '</div>'
          + '</div>';
      }).join("");
      liens.lier(cible);
      return;
    }
    var counts = {};
    var dejaComptes = Object.create(null);
    [].concat(state.userPosts || [], state.supabasePosts || []).forEach(function (p) {
      if (!p || !p.passion) return;
      if (p.id != null) { if (dejaComptes[p.id]) return; dejaComptes[p.id] = true; }
      counts[p.passion] = (counts[p.passion] || 0) + 1;
    });
    var vus = Object.create(null);
    var ids = Object.keys(counts).concat(PASSIONS.map(function (p) { return p.id; }));
    var ranked = ids
      .filter(function (id) { return vus[id] ? false : (vus[id] = true); })
      .map(function (id) {
        var p = passionById(id);
        return { id: id, emoji: p.emoji, label: p.label, count: counts[id] || 0 };
      })
      .sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        return String(a.label).localeCompare(String(b.label), "fr");
      })
      .slice(0, 6);
    cible.innerHTML = ranked.map(function (p) {
      const id = String(p.id);
      return '<div class="trending-tile" role="button" tabindex="0"' + liens.clic(() => openPassionExplorer(id)) + '>'
        + '<div class="trending-emoji">' + escapeHtml(p.emoji) + '</div>'
        + '<div class="trending-name">' + escapeHtml(p.label) + '</div>'
        + (p.count > 0 ? '<div class="trending-stat">' + p.count + ' post' + (p.count > 1 ? "s" : "") + '</div>' : "")
        + '</div>';
    }).join("");
    liens.lier(cible);
  }

  // ── TOUTES LES PASSIONS ──────────────────────────────────────────────────
  function peindreGrille() {
    var cible = document.getElementById("allPassions");
    if (!cible) return;

    // ⚠️ LE REPLI HORS LIGNE N'EST PAS UN RÉFÉRENTIEL, et le croire RÉTRÉCIT la
    // page au lieu de l'élargir. Quand le `fetch` échoue — cas que
    // `passions-flat.js` documente : service worker vidé juste après un
    // déploiement —, `repliHorsLigne()` fabrique une vingtaine de lignes toutes
    // à `popularity: 0`. `suggestions()` filtre sur `popularity >= 1000` : elle
    // ne rend alors que les récentes, une à trois entrées — NON VIDE, donc le
    // repli sur le socle ne se déclenchait pas et la grille tombait de 19 tuiles
    // à deux. On pose donc la question franchement.
    var complet = false;
    try { complet = !!(moteur && moteur.pret() && !moteur.horsLigne()); } catch (e) { complet = false; }

    var base = [];
    if (complet) {
      // `suggestions()` alterne un terme PRÉCIS et une grande famille : c'est ce
      // qui dit sans un mot que tout est au même niveau, et que la recherche
      // n'oblige à traverser aucune catégorie.
      try { base = moteur.suggestions(24, null) || []; }
      catch (e) { base = []; try { diagLog("explorer suggestions " + (e && e.message)); } catch (_) {} }
    }
    if (!base.length) base = PASSIONS.slice();

    // ⚠️ LES PASSIONS PERSO RESTENT TOUJOURS AFFICHÉES. Elles ne se créent plus
    // (`passionsPersoSuspendues`), mais celles qui existent sont sur des profils :
    // les faire disparaître de la grille les rendrait introuvables.
    var customs = (state.user.customPassions || []);
    var vus = Object.create(null);
    var liste = base.concat(customs).filter(function (p) {
      if (!p || !p.id || vus[p.id]) return false;
      vus[p.id] = true;
      return true;
    });

    // ⛔ Tuile masquée tant que `passionsPersoSuspendues()` — arbitrage du
    // 2026-08-31 : une passion non canonique ne peut alimenter aucun contenu
    // serveur, donc l'offrir comme centre d'intérêt créerait un filtre sans
    // contenu. Les passions DÉJÀ créées restent affichées ci-dessus : rien
    // n'est supprimé.
    var liens = _rechLiaisons();
    var createCta = (typeof passionsPersoSuspendues === "function" && passionsPersoSuspendues()) ? "" : ''
      + '<div class="passion-tile passion-tile-create" role="button" tabindex="0"' + liens.clic(() => openCreateCustomPassionFromExplorer()) + '>'
      +   '<div class="passion-tile-emoji">＋</div>'
      +   '<div class="passion-tile-label">Créer une passion</div>'
      + '</div>';

    cible.innerHTML = liste.map(function (p) {
      const id = String(p.id);
      return '<div class="passion-tile ' + (p.custom ? "passion-custom" : "") + '"'
        + ' role="button" tabindex="0"' + liens.clic(() => openPassionExplorer(id)) + '>'
        + '<div class="passion-tile-emoji">' + escapeHtml(p.emoji || "✨") + '</div>'
        + '<div class="passion-tile-label">' + escapeHtml(p.label || p.id) + '</div>'
        + (p.custom ? '<div class="passion-custom-badge">Perso</div>' : '')
        + '</div>';
    }).join("") + createCta;
    liens.lier(cible);

    // ⚠️ LE NOMBRE VIENT DU RÉFÉRENTIEL, JAMAIS D'UNE CONSTANTE. Tant qu'il n'a
    // pas répondu, on se tait : annoncer un ordre de grandeur inventé est
    // exactement le défaut qu'on répare ici.
    // ⚠️ ET IL NE S'ANNONCE QUE SI LE RÉFÉRENTIEL EST COMPLET. Sur le repli,
    // `taille()` rend la taille du REPLI (socle + profils + récentes) : la page
    // aurait dit « un aperçu parmi 21 passions », un nombre inventé présenté
    // comme mesuré — le défaut même qu'on répare. Se taire est la seule réponse
    // juste quand on ne sait pas.
    var compteur = document.getElementById("explorePassionsCount");
    if (compteur) {
      var n = 0;
      try { n = complet ? moteur.taille() : 0; } catch (e) { n = 0; }
      compteur.textContent = n > liste.length
        ? "Un aperçu parmi " + n.toLocaleString("fr-FR") + " passions — cherche la tienne juste au-dessus."
        : "";
    }
  }

  peindreTendances();
  peindreGrille();

  if (moteur && !pret) {
    try {
      moteur.charger().then(function () {
        // Les deux sections nomment des passions : sans ce repeint, une passion
        // du référentiel resterait « ✨ Passion » jusqu'au prochain rendu.
        peindreTendances();
        peindreGrille();
      }).catch(function (e) {
        // ⚠️ SANS CE LOG, LA PANNE EST INDISCERNABLE DU COMPORTEMENT D'AVANT LE
        // LOT : la page rend les 19 du socle, et personne ne peut dire si le
        // référentiel a échoué ou s'il n'avait rien à proposer. C'est le motif
        // du bug `diagLog` (fil vide six jours).
        try { diagLog("explorer charger " + (e && e.message ? e.message : e)); } catch (_) {}
      });
    } catch (e) { try { diagLog("explorer charger_sync " + (e && e.message)); } catch (_) {} }
  }

  // ── CRÉATEURS À SUIVRE ───────────────────────────────────────────────────
  // ⚠️ UN SEUL CONSTRUCTEUR DE LIGNE, ET UN SEUL MOTEUR DE SUIVI. Cette section
  // en portait deux : le seed rendait un `toast('+ X suivi·e')` — un bouton qui
  // ne suivait personne — et les profils réels un second moteur d'écriture SANS
  // garde d'authentification, si bien qu'un visiteur sans compte écrivait un
  // suivi. Tout passe désormais par `toggleFollowUser` (app-04), qui garde
  // `requireAuthentication`, sait DÉSUIVRE, et synchronise.
  // LOT-11 (REC-C05) : « à suivre » = personnes que je ne suis pas encore (ni
  // suivies, ni en demande, ni bloquées), celles qui partagent une de mes
  // passions d'abord.
  var _mesPassions = {};
  try { (state.user.profiles || []).forEach(function (p) { if (p && !p.archived && !p._parDefaut && p.passion) _mesPassions[p.passion] = 1; }); } catch (e) {}
  function _aSuivre(id) { return id && (typeof etatSuivi !== "function" || etatSuivi(id) === "aucun") && !(typeof isBlocked === "function" && isBlocked(id)); }
  function _parAffinite(a, b) { return (_mesPassions[b.passion || b.passion_id] ? 1 : 0) - (_mesPassions[a.passion || a.passion_id] ? 1 : 0); }
  function ligneCreateur(u, liens) {
  // LOT-6 (audit UX/UI du 2026-11-10, REC-C03) : une personne qu'on a BLOQUÉE ne revient
  // pas comme suggestion ni comme résultat. Les garde-fous serveur restent inchangés.
    if (typeof isBlocked === "function" && isBlocked(u.id)) return "";
    var uid = String(u.id), nom = String(u.name || "");
    return '<div class="list-row" tabindex="0" data-clavier="1"' + liens.clic(() => openUserProfile(uid)) + '>'
      + '<div class="avatar" style="background:' + avatarBg(u) + ';">' + avatarInner(u) + '</div>'
      + '<div class="list-row-body">'
      +   '<div class="list-row-title">' + escapeHtml(u.name || "Passionné") + '</div>'
      +   '<div class="list-row-meta">' + escapeHtml(u.meta || "") + '</div>'
      + '</div>'
      + '<button class="btn small" id="followBtn_' + escapeHtml(u.id) + '" data-follow-uid="' + escapeHtml(u.id) + '"' + attrsBoutonSuivi(u.id)
      +   liens.clic((e) => { e.stopPropagation(); toggleFollowUser(uid, nom); }) + '>'
      +   libelleBoutonSuivi(u.id) + '</button>'
      + '</div>';
  }

  function createursSeed(liens) {
    return (state.seed.users || []).filter(function (u) { return _aSuivre(u.id); }).slice().sort(_parAffinite).slice(0, 4).map(function (u) {
      var p = passionById(u.passion);
      return ligneCreateur({
        id: u.id, name: u.name, avatar: u.avatar, profileEmoji: u.profileEmoji,
        photoUrl: u.photoUrl, emoji: u.emoji, color: u.color,
        meta: p.emoji + " " + p.label + (u.bio ? " · " + u.bio : ""),
      }, liens);
    }).join("");
  }

  var boite = document.getElementById("suggestedCreators");
  if (boite) {
    var liensSeed = _rechLiaisons();
    boite.innerHTML = createursSeed(liensSeed);
    liensSeed.lier(boite);
  }

  // Charger les vrais profils Supabase en async et les mettre EN TÊTE
  if (typeof supa !== "undefined" && supa) {
    supa.from("profiles")
      .select("id, username, emoji, color, passion_id, bio, avatar_url")
      .not("username", "is", null)
      .limit(12)
      .then(function (r) {
        var data = r && r.data;
        if ((r && r.error) || !data || !data.length) return;
        var el = document.getElementById("suggestedCreators");
        if (!el) return;
        var others = data.filter(function (u) { return u.id !== MY_UID && u.username && _aSuivre(u.id); }).sort(_parAffinite);
        if (!others.length) return;
        var liens = _rechLiaisons();
        var supaHtml = others.map(function (u) {
          var p = passionById(u.passion_id);
          var bio = String(u.bio || "");
          return ligneCreateur({
            id: u.id,
            name: u.username || "Passionné",
            avatar: u.color || "#8b5cf6",
            profileEmoji: u.emoji || "✨",
            photoUrl: u.avatar_url || null,
            meta: p.emoji + " " + p.label + (bio ? " · " + bio.slice(0, 40) : ""),
          }, liens);
        }).join("");
        el.innerHTML = supaHtml + createursSeed(liens);
        liens.lier(el);
      })
      .catch(function () {});
  }

  // La recherche est gérée par filterExplore() (oninput sur l'input HTML)
}

// ⚠️ `followUserFromExplorer` A ÉTÉ RETIRÉE avec son dernier appelant (2026-09-03).
// C'était un SECOND moteur de suivi : sans garde `requireAuthentication` (un
// visiteur sans compte écrivait donc un suivi), sans chemin de retour (elle ne
// savait que suivre, jamais désuivre) et sans mise à jour du bouton. Les lignes
// de « Créateurs à suivre » passent par `toggleFollowUser` (app-04), le moteur
// unique — deux moteurs pour un même geste divergent toujours au premier
// correctif.

function openCreateCustomPassionFromExplorer() {
  window._returnToExplorer = true;
  openCreateCustomPassion();
}

// ======== EXPLORER — ONGLET IA ========

function switchExploreTab(tab) {
  var tabS = document.getElementById("exTab_search");
  var tabA = document.getElementById("exTab_ai");
  var panelS = document.getElementById("exPanel_search");
  var panelA = document.getElementById("exPanel_ai");
  if (!tabS || !tabA) return;
  if (tab === "search") {
    tabS.classList.add("active"); tabA.classList.remove("active");
    panelS.style.display = ""; panelA.style.display = "none";
  } else {
    tabA.classList.add("active"); tabS.classList.remove("active");
    panelS.style.display = "none"; panelA.style.display = "flex";
    setTimeout(function() {
      var inp = document.getElementById("aiInput");
      if (inp) inp.focus();
    }, 100);
  }
}

// ---- Base de connaissance passions ----
var AI_KNOWLEDGE = {
  photographie: {
    tips: ["Maîtrise la règle des tiers pour des compositions plus dynamiques.", "Shoot en RAW pour garder le maximum de latitude en post-traitement.", "La lumière naturelle du matin (golden hour) est la plus flatteuse.", "Un trépied change tout pour la photo de nuit et longue exposition.", "Apprends les bases de Lightroom : exposition, contraste, courbes de tons."],
    ressources: ["r/photography sur Reddit", "YouTube : Peter McKinnon, Mango Street", "Livre : 'Understanding Exposure' de Bryan Peterson"],
    pour_debuter: "Commence avec un 50mm f/1.8 (moins de 150€), facile à maîtriser et très polyvalent. Photographie ce qui t'entoure chaque jour pour progresser vite.",
    tendance: "La pellicule argentique fait un grand retour. Les filtres 'film' sur Lightroom cartonnent aussi."
  },
  musique: {
    tips: ["Pratique 20 min/jour vaut mieux que 3h le weekend.", "Apprends les gammes pentatoniques pour improviser rapidement.", "Écoute activement : analyse les arrangements de tes morceaux préférés.", "Enregistre-toi régulièrement pour mesurer ta progression.", "La théorie musicale est une aide, pas une contrainte — commence par les accords de base."],
    ressources: ["Yousician pour apprendre en jouant", "YouTube : Adam Neely, Paul Davids", "GuitarTricks ou JustinGuitar pour guitare"],
    pour_debuter: "Commence par 3 accords (Do, Sol, Ré) à la guitare — tu peux déjà jouer des dizaines de chansons. Pour piano : les gammes de Do majeur d'abord.",
    tendance: "La production musicale à domicile (bedroom pop) explose. FL Studio et Ableton sont accessibles même aux débutants."
  },
  cuisine: {
    tips: ["La mise en place (préparer tous les ingrédients avant) change tout.", "Maîtrise 5 techniques de base : sauter, rôtir, braiser, pocher, griller.", "Un bon couteau bien aiguisé est plus important que tout autre équipement.", "Goûte à chaque étape et assaisonne progressivement.", "Les fonds (bouillon maison) élèvent n'importe quel plat à un autre niveau."],
    ressources: ["YouTube : Ethan Chlebowski, Joshua Weissman", "Livre : 'Salt Fat Acid Heat' de Samin Nosrat", "App : Marmiton, 750g"],
    pour_debuter: "Maîtrise d'abord les œufs sous toutes leurs formes — brouillés, pochés, omelette. C'est le test ultime d'un bon cuisinier.",
    tendance: "La fermentation (kimchi, kefir, kombucha) et la cuisine végétale créative sont en plein boom."
  },
  skateboard: {
    tips: ["L'Ollie est la base absolue — ne passe pas à autre chose avant de le maîtriser.", "Filmer tes sessions t'aide à corriger ta technique.", "Les genouillères et le casque : indispensables au début.", "Skate sur différentes surfaces pour développer ton équilibre.", "Regarde des vidéos en slow motion pour analyser les tricks."],
    ressources: ["YouTube : Braille Skateboarding, Jonny Giger", "App : Skater XL pour visualiser les tricks", "Skatepark local pour rencontrer la communauté"],
    pour_debuter: "Un bon deck 8.0', des roues dures (99A+) pour le street, des trucks Indy ou Thunder. Budget ~100-150€ pour un setup complet décent.",
    tendance: "Le bowl et la transition reviennent fort, surtout après les JO de Paris 2024."
  },
  lecture: {
    tips: ["Fixe-toi un objectif réaliste : 10-20 pages/jour plutôt que 100 pages/semaine.", "Prends des notes ou surligne — ça ancre mieux les idées.", "Alterne fiction et non-fiction pour garder la curiosité.", "Rejoins un club de lecture pour partager et rester motivé.", "Lis ce qui t'attire vraiment, pas ce que tu penses 'devoir' lire."],
    ressources: ["Goodreads pour suivre tes lectures", "Babelio (version française)", "Podcast : 'Des livres et vous' sur France Culture"],
    pour_debuter: "Commence par des romans courts (200-250 pages) dans un genre qui te passionne. La SF et le thriller sont souvent de bons points d'entrée.",
    tendance: "Le 'romantasy' (romance + fantasy) cartonne en 2026, notamment les séries type SJM."
  },
  voyage: {
    tips: ["Voyage hors saison pour moins de monde et des prix réduits.", "Les transports locaux (bus, train) t'immergent vraiment dans la culture.", "Un carnet de voyage physique crée des souvenirs durables.", "Contacte des locals via Couchsurfing ou Workaway pour des expériences uniques.", "Réserve l'hébergement et les transports, laisse le reste flexible."],
    ressources: ["App : Rome2Rio pour les itinéraires", "Skyscanner + Google Flights pour les prix", "Blog : 'Le Routard' pour les incontournables"],
    pour_debuter: "Commence par un voyage solo de 3-5 jours dans une ville européenne proche. Amsterdam, Lisbonne ou Barcelone sont parfaites.",
    tendance: "Le 'slow travel' (rester plus longtemps dans moins d'endroits) remplace le tourisme de masse."
  },
  gaming: {
    tips: ["Les tutoriels in-game sont souvent insuffisants — cherche des guides communautaires.", "Joue avec les paramètres graphiques pour optimiser performance vs qualité.", "La communauté (Discord, Reddit du jeu) accélère énormément la progression.", "Fais des pauses régulières — 1h30 max puis 15 min de pause.", "Essaie des genres différents, tu te découvriras des goûts inattendus."],
    ressources: ["Metacritic pour choisir un jeu", "Twitch pour regarder avant d'acheter", "HumbleBundle pour les deals"],
    pour_debuter: "Sur PC : Steam. Sur console : les abonnements Game Pass / PS Plus offrent une centaine de jeux pour ~15€/mois.",
    tendance: "Les jeux indépendants (Balatro, Hades II, Manor Lords) dominent les charts 2025-2026."
  },
  sport: {
    tips: ["La régularité prime sur l'intensité — 3 fois/semaine vaut mieux qu'un effort épuisé.", "L'échauffement et les étirements réduisent les blessures de 60%.", "Suis tes progrès (application, carnet) pour rester motivé.", "L'alimentation et le sommeil représentent 70% des résultats.", "Trouve un partenaire d'entraînement pour l'accountability."],
    ressources: ["App : Strava (course/vélo), MyFitnessPal (nutrition)", "YouTube : Athlean-X, Jeff Nippard pour la musculation", "Garmin/Polar pour le suivi de performance"],
    pour_debuter: "Commence par 3 séances de 30 min par semaine. La marche rapide est une excellente base avant de courir.",
    tendance: "Le padel explose en France (+300% de pratiquants depuis 2022). Le trail running aussi."
  },
  art: {
    tips: ["Dessine tous les jours, même 5 minutes — la constance est la clé.", "Copie les maîtres pour apprendre les techniques.", "L'observation est plus importante que la technique au début.", "Expérimente différents médiums avant de te spécialiser.", "Montre ton travail, même imparfait — les retours accélèrent la progression."],
    ressources: ["Proko sur YouTube pour l'anatomie", "Ctrl+Paint pour le digital", "Skillshare / Domestika pour des cours structurés"],
    pour_debuter: "Un carnet de croquis + des crayons HB, 2B, 4B. Commence par dessiner des objets du quotidien sous différents angles.",
    tendance: "L'art génératif et le Procreate pour l'iPad dominent, mais l'aquarelle connaît un grand retour."
  },
  danse: {
    tips: ["Filme-toi pour voir ce que tu fais réellement vs ce que tu penses faire.", "La musicalité s'apprend — écoute et ressens le beat avant de bouger.", "Les bases solides avant les figures spectaculaires.", "Danse devant un miroir pour corriger ta posture.", "Les cours collectifs sont meilleurs que le solo pour débuter."],
    ressources: ["YouTube : Learn Quick, 1Million Dance Studio", "App : Steezy (hip-hop, contemp)", "Cours locaux pour la technique"],
    pour_debuter: "Le hip-hop ou la salsa sont accessibles et très sociaux. Compte 3-6 mois avant de te sentir à l'aise.",
    tendance: "Afrobeats et K-pop dance covers explosent sur les réseaux sociaux en 2026."
  }
};

// Mots-clés pour matcher les passions
var AI_PASSION_KEYWORDS = {
  photographie: ["photo","photographie","appareil","objectif","lightroom","raw","portrait","paysage","reflex","mirrorless"],
  musique: ["musique","guitare","piano","basse","batterie","chant","accord","gamme","mélodie","instrument","produire","prod"],
  cuisine: ["cuisine","cuisinier","recette","plat","chef","cook","repas","manger","gastronomie","pâtisserie","boulangerie"],
  skateboard: ["skate","skateboard","ollie","kickflip","trick","planche","skatepark","street"],
  lecture: ["lecture","livre","roman","lire","bouquin","auteur","littérature","bibliothèque","kindle"],
  voyage: ["voyage","voyager","partir","destination","trip","pays","ville","backpack","sac à dos","carnet de voyage","cdv"],
  gaming: ["jeu","gaming","gamer","console","pc","steam","playstation","xbox","nintendo","rpg","fps","mmo"],
  sport: ["sport","fitness","musculation","course","vélo","natation","yoga","cardio","entraînement","workout"],
  art: ["dessin","peinture","art","illustration","aquarelle","croquis","procreate","digital"],
  danse: ["danse","danser","chorégraphie","hip-hop","salsa","contemporain","ballet","afrobeats"]
};

// ---- Moteur de réponse IA ----
function aiDetectIntent(q) {
  var ql = q.toLowerCase();
  // App-specific intents
  if (/irl|événement|event|rencontre|près de|proximité/.test(ql)) return "irl";
  // ⚠️ PAS D'INTENTION « cdv » : le Carnet de voyage est RETIRÉ (ADR-011 §6).
  // Elle captait `voyage`, `carnet`, `live`, `en direct` AVANT la branche
  // générale — donc ces questions-là n'atteignaient jamais le référentiel, et
  // le raccourci « ✈️ Voyage » d'`index.html` (« Conseils voyage et aventure »)
  // menait tout droit à un panneau « 📔 Carnets de Voyage » renvoyant vers un
  // onglet qui n'existe plus. Retirer le texte de repli ne suffisait pas : la
  // PORTE était au-dessus. Ces questions tombent désormais dans la branche
  // générale, qui cherche dans les 5 001 passions.
  if (/créateur|profil|suivre|utilisateur|qui suit/.test(ql)) return "creators";
  if (/mode pause|bien-être|digital wellbeing|temps d'écran|pause/.test(ql)) return "wellbeing";
  if (/post|publier|créer|studio/.test(ql) && !/passion/.test(ql)) return "create";
  // Passion knowledge
  for (var pid in AI_PASSION_KEYWORDS) {
    var kws = AI_PASSION_KEYWORDS[pid];
    for (var i = 0; i < kws.length; i++) {
      if (ql.includes(kws[i])) return "passion:" + pid;
    }
  }
  // Generic passion search
  var allP = allPassions ? allPassions() : PASSIONS;
  for (var j = 0; j < allP.length; j++) {
    if (ql.includes(allP[j].label.toLowerCase())) return "passion:" + allP[j].id;
  }
  return "general";
}

// ⚠️ LE MOTEUR LOCAL NE CONNAISSAIT QUE 19 PASSIONS SUR 5 001 (2026-09-12).
// C'est le dernier de la famille corrigée le même jour sur trois autres surfaces
// (« Ski » ne rendait rien dans la première visite, la création de groupe et
// l'organisation d'une rencontre) : `allPassions()` = socle embarqué + passions
// du compte, jamais le référentiel. Ses cartes sont CLIQUABLES, donc c'est bien
// une surface de découverte, et elle envoyait vers un cul-de-sac sur tout ce qui
// n'est pas dans les 19.
//
// ⚠️ ELLE DEVIENT ASYNCHRONE, ET C'EST VOULU. Consulter le référentiel, c'est
// peut-être le charger (568 Ko, au premier usage réel seulement). Son UNIQUE
// appelant (`app-07`) vit déjà dans un `.then` et porte déjà la garde « la
// question a-t-elle changé ? » — la rendre asynchrone ne lui coûte rien et évite
// le piège inverse : répondre depuis le socle pendant que le référentiel répond.
//
// ⚠️ Ce n'est PAS un blocage produit : ce moteur est le REPLI de l'Edge Function
// Claude, qui répond en temps normal. On corrige une surface dégradée, pas le
// chemin principal.
async function aiGenerateResponse(query, liens = _rechLiaisons()) {
  var ql = query.toLowerCase();
  var intent = aiDetectIntent(query);

  // --- IRL Events ---
  if (intent === "irl") {
    var evts = (state.seed.events || []);
    var matched = evts.filter(function(e) {
      return ql.includes(e.city ? e.city.toLowerCase() : "") ||
             ql.includes((e.passion || "").toLowerCase()) || evts.length > 0;
    }).slice(0, 5);
    var cardsHTML = matched.length ? matched.map(function(e) {
      var p = passionById(e.passion) || { emoji:"📍", label: e.passion };
      return '<div class="ai-card" role="button" tabindex="0"' + liens.clic(() => navigateTo("irl")) + '>' +
        '<div class="ai-card-title">' + escapeHtml(p.emoji) + ' ' + escapeHtml(e.title || "Activité") + '</div>' +
        '<div class="ai-card-meta">📍 ' + escapeHtml(e.city || "France") + ' · ' + escapeHtml(e.date || "Bientôt") + '</div>' +
      '</div>';
    }).join("") : '<div style="font-size:12px;color:var(--muted);">Aucune activité trouvée pour ta recherche.</div>';
    return '<div><div class="ai-section-label">📍 Activités IRL</div>' + cardsHTML +
      '<div style="margin-top:10px;font-size:12px;color:var(--muted);">Tu peux aussi créer ta propre activité dans l\'onglet Rencontrer → <b>+ Créer</b>.</div></div>';
  }

  // --- Créateurs ---
  if (intent === "creators") {
    var allPid = null;
    for (var pid in AI_PASSION_KEYWORDS) {
      var kws = AI_PASSION_KEYWORDS[pid];
      for (var ki = 0; ki < kws.length; ki++) {
        if (ql.includes(kws[ki])) { allPid = pid; break; }
      }
      if (allPid) break;
    }
    var users = (state.seed.users || []);
    var filtered = allPid ? users.filter(function(u) { return u.passion === allPid; }) : users;
    filtered = filtered.slice(0, 5);
    var uCards = filtered.map(function(u) {
      var p = passionById(u.passion) || { emoji:"✨", label:"" };
      const id = String(u.id);
      return '<div class="ai-card" role="button" tabindex="0"' + liens.clic(() => openUserProfile(id)) + '>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<div style="width:32px;height:32px;border-radius:50%;background:' + avatarBg(u) + ';display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;">' + avatarInner(u) + '</div>' +
          '<div><div class="ai-card-title" style="margin:0;">' + escapeHtml(u.name) + '</div><div class="ai-card-meta">' + escapeHtml(p.emoji) + ' ' + escapeHtml(p.label) + '</div></div>' +
        '</div>' +
      '</div>';
    }).join("");
    return '<div><div class="ai-section-label">👤 Créateurs' + (allPid ? ' · ' + allPid : '') + '</div>' + uCards + '</div>';
  }

  // --- Gamification ---
  // --- Bien-être ---
  if (intent === "wellbeing") {
    return '<div><div class="ai-section-label">🌿 Bien-être digital sur PASSIO</div>' +
      '<div style="font-size:13px;line-height:1.6;">' +
      'PASSIO intègre des outils de bien-être uniques :<br><br>' +
      '⏱ <b>Temps d\'écran</b> — Fixe une limite quotidienne (30 min à illimité) via <b>⋯ → Temps d\'écran</b><br><br>' +
      '⏸ <b>Mode Pause</b> — Active une pause volontaire instantanée via <b>⋯ → Mode pause</b><br><br>' +
      '🔐 <b>Contrôle parental</b> — Code PIN pour protéger les paramètres, activable depuis <b>⋯ → Temps d\'écran</b><br><br>' +
      '<span style="color:var(--accent);font-weight:700;">PASSIO est le seul réseau social qui t\'encourage activement à poser ton téléphone.</span>' +
      '</div></div>';
  }

  // --- Créer du contenu ---
  if (intent === "create") {
    return '<div><div class="ai-section-label">➕ Créer du contenu</div>' +
      '<div style="font-size:13px;line-height:1.6;">' +
      'Depuis l\'onglet <b>Créer</b> (bouton + en bas), tu peux :<br><br>' +
      '📝 <b>Post texte</b> — Partage une pensée, une expérience<br>' +
      '📷 <b>Photo</b> — Upload depuis ta galerie<br>' +
      '🎙 <b>Podcast audio</b> — Enregistre directement depuis le micro<br><br>' +
      'Des <b>templates</b> pré-remplis sont disponibles (Journal de route, Mini-tuto, Coulisses).<br>' +
      'Tes brouillons sont sauvegardés automatiquement.' +
      '</div></div>';
  }

  // --- Passion knowledge ---
  if (intent.startsWith("passion:")) {
    var pid2 = intent.split(":")[1];
    var knowledge = AI_KNOWLEDGE[pid2];
    var passionObj = passionById(pid2);
    var passionLabel = passionObj ? passionObj.label : pid2;
    var passionEmoji = passionObj ? passionObj.emoji : "🎯";

    // Déterminer le sous-type de question
    var isDebutant = /débuter|commencer|débutant|démarrer|comment apprendre|conseils pour|start/.test(ql);
    var isTips = /conseil|astuce|tips|améliorer|progresser|technique/.test(ql);
    var isRessource = /ressource|apprendre|tuto|tutoriel|livre|site|app|outil/.test(ql);
    var isTendance = /tendance|trend|nouveauté|actuel|2025|2026/.test(ql);

    // Chercher créateurs de cette passion dans l'app
    var passionCreators = (state.seed.users || []).filter(function(u) { return u.passion === pid2; }).slice(0, 3);
    var passionEvents = (state.seed.events || []).filter(function(e) { return e.passion === pid2; }).slice(0, 2);

    var html = '<div>';
    html += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">';
    html += '<span style="font-size:28px;">' + escapeHtml(passionEmoji) + '</span>';
    html += '<div><div style="font-weight:800;font-size:15px;">' + escapeHtml(passionLabel) + '</div>';
    html += '<div style="font-size:11px;color:var(--muted);">Passion PASSIO</div></div></div>';

    if (!knowledge) {
      // Passion sans base de connaissance — réponse générique + données app
      html += '<div style="font-size:13px;line-height:1.6;margin-bottom:10px;">La passion <b>' + escapeHtml(passionLabel) + '</b> rassemble une belle communauté sur PASSIO. Explore les publications, connecte-toi aux créateurs et participe aux activités IRL !</div>';
    } else if (isDebutant) {
      html += '<div class="ai-section-label">Pour débuter</div>';
      html += '<div style="font-size:13px;line-height:1.6;background:var(--bg-deep);border-radius:12px;padding:12px;margin-bottom:8px;">' + knowledge.pour_debuter + '</div>';
    } else if (isRessource) {
      html += '<div class="ai-section-label">📚 Ressources recommandées</div>';
      knowledge.ressources.forEach(function(r) {
        html += '<div class="ai-card"><div class="ai-card-title" style="font-size:12px;font-weight:600;">→ ' + r + '</div></div>';
      });
    } else if (isTendance) {
      html += '<div class="ai-section-label">🔥 Tendances 2026</div>';
      html += '<div style="font-size:13px;line-height:1.6;background:var(--bg-deep);border-radius:12px;padding:12px;margin-bottom:8px;">' + knowledge.tendance + '</div>';
    } else {
      // Tips par défaut
      html += '<div class="ai-section-label">💡 Conseils clés</div>';
      knowledge.tips.slice(0, 4).forEach(function(t) {
        html += '<div style="display:flex;gap:8px;align-items:flex-start;padding:5px 0;border-bottom:1px solid var(--border);font-size:12px;line-height:1.5;"><span style="color:var(--accent);font-weight:700;flex-shrink:0;">→</span><span>' + t + '</span></div>';
      });
    }

    // Créateurs dans l'app
    if (passionCreators.length) {
      html += '<div class="ai-section-label" style="margin-top:10px;">👤 Créateurs sur PASSIO</div>';
      passionCreators.forEach(function(u) {
        const id = String(u.id);
        html += '<div class="ai-card" role="button" tabindex="0"' + liens.clic(() => openUserProfile(id)) + '>' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<div style="width:30px;height:30px;border-radius:50%;background:' + avatarBg(u) + ';display:flex;align-items:center;justify-content:center;font-size:14px;">' + avatarInner(u) + '</div>' +
            '<div><div class="ai-card-title" style="margin:0;">' + escapeHtml(u.name) + '</div><div class="ai-card-meta">' + escapeHtml(u.bio || "") + '</div></div>' +
          '</div></div>';
      });
    }

    // Events
    if (passionEvents.length) {
      html += '<div class="ai-section-label" style="margin-top:10px;">📍 Events IRL</div>';
      passionEvents.forEach(function(e) {
        html += '<div class="ai-card" role="button" tabindex="0"' + liens.clic(() => navigateTo("irl")) + '>' +
          '<div class="ai-card-title">' + escapeHtml(e.title || "Activité") + '</div>' +
          '<div class="ai-card-meta">📍 ' + escapeHtml(e.city || "France") + ' · ' + escapeHtml(e.date || "") + '</div>' +
        '</div>';
      });
    }

    html += '</div>';
    return html;
  }

  // --- Réponse générale ---
  // Le socle d'abord (instantané, hors ligne compris), le référentiel ENSUITE :
  // un résultat vide pendant que le moteur a la réponse serait un mensonge, et
  // c'est très exactement ce que l'écran affichait avant ce correctif.
  var allP2 = allPassions ? allPassions() : PASSIONS;
  var matchedPassions = allP2.filter(function(p) {
    return ql.includes(p.label.toLowerCase()) || p.label.toLowerCase().includes(ql);
  });

  var moteur = window.PassioPassions;
  // ⚠️ `actif()`, comme les QUATRE autres appelants de `chercherAsync`
  // (app-07, first-run) : sans lui, `localStorage.flat_passions_v1="0"` ne
  // couperait pas cette surface — elle chargerait quand même les 568 Ko et
  // rendrait quand même des résultats du référentiel. Un drapeau qui ne sait
  // qu'ENLEVER doit enlever ICI aussi.
  if (moteur && typeof moteur.chercherAsync === "function" &&
      (typeof moteur.actif !== "function" || moteur.actif())) {
    try {
      var duRef = await moteur.chercherAsync(query);
      // Le moteur connaît les alias et les accents, la comparaison littérale
      // ci-dessus non : ses résultats passent DEVANT, sans écraser les nôtres.
      var vus = {};
      var fusion = [];
      (duRef || []).concat(matchedPassions).forEach(function (p) {
        if (!p || !p.id || vus[p.id]) return;
        vus[p.id] = true;
        fusion.push(p);
      });
      matchedPassions = fusion;
    } catch (e) {
      // ⚠️ ON LOGUE AVANT DE REPLIER, et `diagLog` n'est pas décoratif ici : le
      // symptôme d'une erreur avalée dans ce bloc est EXACTEMENT celui du défaut
      // que ce correctif vient de fermer — le moteur ne rend que les 19 du
      // socle. Sans trace dans `client_errors`, la Sentinelle ne peut pas le
      // voir, et personne ne saurait distinguer « le référentiel a répondu » de
      // « le code a levé ». Même geste qu'app-07 (`_exChercherPassions`).
      try { diagLog("ia referentiel echec: " + (e && e.message)); } catch (_) {}
      console.warn("aiGenerateResponse/referentiel:", e && e.message);
    }
  }
  matchedPassions = matchedPassions.slice(0, 4);

  if (matchedPassions.length) {
    var html2 = '<div><div class="ai-section-label">🎯 Passions trouvées</div>';
    matchedPassions.forEach(function(p) {
      const id = String(p.id);
      html2 += '<div class="ai-card" role="button" tabindex="0"' + liens.clic(() => openPassionExplorer(id)) + '>' +
        '<div class="ai-card-title">' + escapeHtml(p.emoji) + ' ' + escapeHtml(p.label) + '</div>' +
        '<div class="ai-card-meta">Explore les créateurs et posts → cliquer pour voir</div>' +
      '</div>';
    });
    html2 += '</div>';
    return html2;
  }

  return '<div style="font-size:13px;line-height:1.6;">' +
    'Je n\'ai pas de réponse précise pour <em>"' + escapeHtml(query) + '"</em>.<br><br>' +
    'Tu peux :<br>' +
    '• Explorer une passion dans l\'onglet <b>Recherche</b><br>' +
    '• Chercher des activités IRL<br>' +
    '• Organiser ou rejoindre une rencontre<br><br>' +
    'Essaie des questions comme :<br>' +
    '<em>"Conseils en photographie"</em>, <em>"Events IRL Lyon"</em>, <em>"Rencontrer des passionnés"</em>' +
    '</div>';
}

