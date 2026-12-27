// ══════════════════════════════════════════════════════════════════════════
// PONT FIL → IRL (drapeau `feed_irl_bridge_v1`) — Lot 1A.1
// ──────────────────────────────────────────────────────────────────────────
// Un CTA discret sur une carte du fil ouvre le formulaire IRL EXISTANT
// (openCreateEvent) en pré-remplissant au maximum deux données techniques :
// la passion déjà normalisée du post, et l'identifiant du post source. Aucun
// backend, aucune migration, aucun événement créé automatiquement.
//
// Drapeau : OFF par défaut. Soupape par appareil relue à CHAQUE rendu (et pas
// figée au chargement comme PASSIO_REALTIME_V*) → couper le pont ne demande ni
// redéploiement ni rechargement :
//     localStorage.passio_feed_irl_bridge_v1 = "1"  → pont actif
//     localStorage.passio_feed_irl_bridge_v1 = "0"  → pont coupé (kill switch)
//     window.PASSIO_FEED_IRL_BRIDGE_V1 = false      → coupure immédiate en mémoire
// ⚠️ Aucun texte libre de l'utilisateur (titre, description, commentaire) ne
// transite par une URL, un attribut inline, un log ou la télémétrie : seuls un
// identifiant technique et des booléens de présence circulent.
// ══════════════════════════════════════════════════════════════════════════
var FEED_IRL_BRIDGE_VERSION = "v1a1";

function feedIrlBridgeEnabled() {
  if (typeof window.PASSIO_FEED_IRL_BRIDGE_V1 === "boolean") return window.PASSIO_FEED_IRL_BRIDGE_V1;
  try {
    var v = localStorage.getItem("passio_feed_irl_bridge_v1");
    if (v === "1") return true;
    if (v === "0") return false;
  } catch (e) {}
  return false; // défaut : OFF — le parcours Feed/IRL est strictement inchangé
}

// Éligibilité d'un post du fil. Un post qui PARTAGE déjà un événement IRL
// (sharedReelData.kind === "event") n'a pas besoin du pont.
function feedIrlBridgeEligible(p) {
  if (!feedIrlBridgeEnabled()) return false;
  if (!p || !p.id) return false;
  if (p.sharedReelData && p.sharedReelData.kind === "event") return false;
  return true;
}

// Passion NORMALISÉE du post : on ne renvoie un id que s'il correspond à une
// passion réellement connue. Une valeur libre/inconnue vaut « absente ».
function feedIrlBridgePassion(p) {
  var id = p && p.passion;
  if (!id || typeof id !== "string") return "";
  if (typeof allPassions !== "function") return "";
  var found = allPassions().find(function (x) { return x && x.id === id; });
  return found ? found.id : "";
}

// Métadonnées AUTORISÉES : version, état effectif du drapeau, présence/absence
// de la passion et de la référence. Rien d'autre.
// ⚠️ `has_psn` et non `has_passion` : le filtre PII de js/telemetry.js rejette
// toute clé contenant « pass ». Nommer la clé « has_passion » la ferait
// disparaître en silence — l'événement serait émis, la donnée jamais reçue.
function feedIrlBridgeMeta(hasPassion, hasRef) {
  return {
    v: FEED_IRL_BRIDGE_VERSION,
    flag: feedIrlBridgeEnabled() ? "on" : "off",
    has_psn: !!hasPassion,
    has_ref: !!hasRef,
  };
}

// Échec de transition : visible du Centre de pilotage / de la Sentinelle via le
// diagnostic client existant (diagLog + tel.error), jamais via une erreur montrée
// à l'utilisateur.
function feedIrlBridgeFail(where, err, meta) {
  var msg = "feed_irl_bridge (" + where + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      tel.error(err instanceof Error ? err : new Error(msg), { action: "feed_irl_bridge", meta: meta });
    }
  } catch (e) {}
}

// Une vue par post et par session : un re-rendu du fil (pull-to-refresh,
// retour sur l'écran) ne doit pas gonfler le compteur.
function feedIrlBridgeTrackView(p, hasPassion) {
  if (!window._feedIrlBridgeViewed) window._feedIrlBridgeViewed = {};
  var k = String(p.id);
  if (window._feedIrlBridgeViewed[k]) return;
  window._feedIrlBridgeViewed[k] = 1;
  try {
    if (window.tel && tel.action) tel.action("feed_irl_cta_view", feedIrlBridgeMeta(hasPassion, true));
  } catch (e) { feedIrlBridgeFail("view", e, null); }
}

// CTA rendu dans la carte du fil. Renvoie "" quand le drapeau est OFF ou que le
// post n'est pas éligible → la carte est alors strictement celle d'avant.
function feedIrlBridgeCtaHtml(p) {
  if (!feedIrlBridgeEligible(p)) return "";
  feedIrlBridgeTrackView(p, feedIrlBridgePassion(p));
  return '<div class="feed-irl-bridge">'
    + '<button type="button" class="feed-irl-cta"'
    + ' data-feed-irl-pont="' + escapeHtml(String(p.id)) + '"'
    + ' aria-label="Organiser une rencontre IRL autour de ce post">'
    + "\u{1F91D} Organiser un IRL</button></div>";
}

// Commandes du pont et de la fenêtre d'admission SANS script dans le balisage
// (CSP) : un seul écouteur, en CAPTURE sur `document`, la même fonction nommée
// (addEventListener la déduplique, jamais deux appels par geste). Les
// arguments sont des DONNÉES (`data-feed-irl-pont` = identifiant du post,
// `data-admission-ctx` = contexte), relues par getAttribute ; l'action vient
// d'une liste FERMÉE. Le pont arrête le clic comme son ancien
// `event.stopPropagation()` (la carte du fil ne le reçoit pas).
function _clicPontEtAdmission(ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  var pont = t.closest(".feed-irl-bridge > button.feed-irl-cta[data-feed-irl-pont]");
  if (pont) {
    ev.stopPropagation();
    feedIrlBridgeOpen(pont.getAttribute("data-feed-irl-pont") || "");
    return;
  }
  var el = t.closest("#modalBackdrop.active > #modalContent > .onb-footer > button[data-admission-geste]");
  if (!el) return;
  var geste = el.getAttribute("data-admission-geste");
  if (geste === "valider") admissionValiderAnnee(el.getAttribute("data-admission-ctx") || "");
  else if (geste === "compris") closeModal();
}
if (typeof document !== "undefined") document.addEventListener("click", _clicPontEtAdmission, true);

// Clic : ouvre le parcours IRL EXISTANT. Toute donnée absente ou invalide mène au
// formulaire standard, sans préremplissage et sans message d'erreur.
function feedIrlBridgeOpen(postId) {
  var p = null;
  try {
    if (typeof findPostAnywhere === "function") p = findPostAnywhere(postId);
  } catch (e) { feedIrlBridgeFail("lookup", e, null); }

  var passion = feedIrlBridgePassion(p);
  var ref = (p && p.id) ? String(p.id) : "";
  try {
    if (window.tel && tel.action) tel.action("feed_irl_cta_click", feedIrlBridgeMeta(passion, ref));
  } catch (e) { feedIrlBridgeFail("click", e, null); }
  if (typeof feedIntentTrackMeetToIrl === "function") feedIntentTrackMeetToIrl();

  if (typeof openCreateEvent !== "function") {
    feedIrlBridgeFail("open", "openCreateEvent indisponible", feedIrlBridgeMeta(passion, ref));
    if (typeof goTo === "function") goTo("irl");
    return;
  }
  try {
    openCreateEvent();
  } catch (e) {
    feedIrlBridgeFail("open", e, feedIrlBridgeMeta(passion, ref));
    if (typeof goTo === "function") goTo("irl");
    return;
  }
  // openCreateEvent injecte le formulaire de façon synchrone via openModal :
  // préremplir immédiatement garantit que le brouillon et sa télémétrie sont
  // cohérents dès que le formulaire devient observable. Un délai arbitraire
  // créait une fenêtre où le modal était visible mais encore non prérempli.
  feedIrlBridgePrefill(passion, ref);
}

// Préremplissage sûr : la passion normalisée (seulement si l'option existe dans
// CE formulaire) et la référence technique du post source. La référence est posée
// via setAttribute — jamais concaténée dans une chaîne HTML. Elle n'est lue par
// personne pour l'instant : la création et la participation relèvent du Lot 1B.
function feedIrlBridgePrefill(passion, ref) {
  var applied = false;
  try {
    var sel = document.getElementById("evPassion");
    if (sel && passion) {
      var has = Array.prototype.some.call(sel.options || [], function (o) { return o.value === passion; });
      if (has) { sel.value = passion; applied = true; }
    }
    var host = document.getElementById("modalContent");
    if (host) {
      if (ref) host.setAttribute("data-feed-irl-source", ref);
      else host.removeAttribute("data-feed-irl-source");
    }
    window._feedIrlBridgeSourcePostId = ref || null;
  } catch (e) {
    feedIrlBridgeFail("prefill", e, feedIrlBridgeMeta(applied, ref));
    return; // formulaire standard : rien de plus n'est tenté, aucune erreur montrée
  }
  try {
    if (window.tel && tel.action) tel.action("feed_irl_draft_prefilled", feedIrlBridgeMeta(applied, ref));
  } catch (e) { feedIrlBridgeFail("prefill_track", e, null); }
}

// Origine « pont Fil → IRL » d'un brouillon, LUE UNE FOIS PUIS EFFACÉE.
// Le marqueur (`data-feed-irl-source` + `_feedIrlBridgeSourcePostId`) n'était
// nettoyé nulle part : un brouillon ouvert depuis le fil puis abandonné aurait
// attribué au pont la création suivante, faite depuis l'écran IRL. Consommer
// évite d'attribuer au pont une conversion qui ne lui revient pas.
function feedIrlBridgeConsumeOrigin() {
  var from = false;
  try {
    var host = document.getElementById("modalContent");
    if (host) {
      if (host.getAttribute("data-feed-irl-source")) from = true;
      host.removeAttribute("data-feed-irl-source");
    }
    if (!from && window._feedIrlBridgeSourcePostId) from = true;
    window._feedIrlBridgeSourcePostId = null;
  } catch (e) { feedIrlBridgeFail("origin", e, null); }
  return from;
}

// ══════════════════════════════════════════════════════════════════════════
// FUNNEL FIL → IRL : RÉSULTATS RÉELS (Lot 1B)
// ──────────────────────────────────────────────────────────────────────────
// Le Lot 1A instrumentait l'INTENTION (vue du CTA, clic, brouillon prérempli).
// Ce bloc instrumente le RÉSULTAT : création et participation. Trois règles,
// toutes apprises à nos dépens sur ce dépôt :
//
//   ① Le succès n'est JAMAIS déduit d'un clic ni d'un affichage optimiste. Il
//      vient du verdict de l'écriture Supabase — `supaPublishEvent` et
//      `supaSetEventRsvp` lisent déjà leur `{ error }` et renvoient un booléen ;
//      c'est CE booléen qui décide, et rien d'autre (cf. bobines fantômes du
//      2026-07-19 : « publié ! » alors que rien n'était en base).
//   ② Aucune écriture tentée (mode local / hors ligne) ≠ succès : la cause
//      normalisée `offline` dit que le résultat n'a jamais atteint l'autorité.
//   ③ Métadonnées bornées : version du lot, état effectif du drapeau du pont,
//      origine Fil quand elle est RÉELLEMENT connue, cause d'échec normalisée.
//      Jamais de titre, de ville, de coordonnée, d'identifiant de compte ni
//      d'identifiant d'événement — le dédoublonnage garde les identifiants en
//      mémoire locale et n'en envoie aucun.
// ⚠️ Toute clé ajoutée ici doit être vérifiée contre `DENY_KEY` (js/telemetry.js) :
// une clé qui matche est jetée EN SILENCE (piège déjà payé sur `has_passion`).
// ══════════════════════════════════════════════════════════════════════════
var IRL_FUNNEL_VERSION = "v1b1";
// Fenêtre de dédoublonnage : absorbe une double émission (double soumission,
// ré-entrance d'un handler) sans masquer un vrai retrait/ré-inscription, qui
// demande plusieurs secondes à un humain.
var IRL_FUNNEL_DEDUP_MS = 4000;
// Seules ces intentions comptent comme une PARTICIPATION. « declined » et le
// retrait (`rsvp` nul) sont des sorties du funnel, pas des conversions.
// (liste, et non objet : un objet aurait rendu « toString » ou « constructor »
// éligibles via son prototype)
var IRL_FUNNEL_JOIN_INTENTS = ["going", "maybe", "waitlist"];

// true la première fois qu'on voit cette clé dans la fenêtre. Les clés
// expirées sont purgées à chaque appel : la table ne grossit pas.
function irlFunnelOnce(key) {
  var now = Date.now();
  var seen = window._irlFunnelSeen || (window._irlFunnelSeen = {});
  Object.keys(seen).forEach(function (k) {
    if (now - seen[k] > IRL_FUNNEL_DEDUP_MS) delete seen[k];
  });
  if (seen[key]) return false;
  seen[key] = now;
  return true;
}

function irlFunnelMeta(reason, fromFeed) {
  var m = { v: IRL_FUNNEL_VERSION, flag: feedIrlBridgeEnabled() ? "on" : "off" };
  if (typeof fromFeed === "boolean") m.from_feed = fromFeed;  // omis si inconnu
  if (reason) m.reason = String(reason);
  return m;
}

function irlFunnelTrack(name, dedupKey, meta) {
  try {
    if (!irlFunnelOnce(name + "|" + dedupKey)) return false;
    if (window.tel && tel.action) tel.action(name, meta);
    return true;
  } catch (e) { feedIrlBridgeFail("funnel", e, meta); return false; }
}

// Résultat d'une CRÉATION. `ok` : true/false = verdict de l'écriture Supabase,
// null = aucune écriture tentée. Les éditions n'entrent pas dans ce funnel.
function irlFunnelTrackCreate(eventId, ok, fromFeed) {
  if (ok === true) return irlFunnelTrack("irl_create_success", String(eventId), irlFunnelMeta(null, !!fromFeed));
  return irlFunnelTrack("irl_create_failed", String(eventId),
    irlFunnelMeta(ok === null ? "offline" : "write_failed", !!fromFeed));
}

// Résultat d'une PARTICIPATION. Même contrat que ci-dessus. L'origine Fil n'est
// pas transmise : à ce point du parcours elle n'est pas connue de façon sûre,
// et une valeur devinée vaut moins que pas de valeur.
function irlFunnelTrackJoin(eventId, rsvp, ok) {
  if (IRL_FUNNEL_JOIN_INTENTS.indexOf(rsvp) < 0) return false;
  var key = String(eventId) + "|" + rsvp;
  if (ok === true) return irlFunnelTrack("irl_join_success", key, irlFunnelMeta(null));
  return irlFunnelTrack("irl_join_failed", key, irlFunnelMeta(ok === null ? "offline" : "write_failed"));
}

// ══════════════════════════════════════════════════════════════════════════
// ADMISSION 18+ — LA PORTE CÔTÉ CLIENT (migrations/migration_admission_18_plus.sql)
// ──────────────────────────────────────────────────────────────────────────
// La BARRIÈRE est serveur : les policies RLS d'`events` et d'`event_attendees`
// refusent l'écriture d'un compte non admis. Ce bloc-ci n'est pas une barrière,
// c'est une PORTE : il explique avant le refus, et il demande l'année de
// naissance à qui ne l'a jamais déclarée.
//
// ⚠️ IL ÉCHOUE DONC OUVERT, ET C'EST VOULU — l'inverse exact de la garde
// `irlProposalVerdict` juste en dessous. Celle-là protège une frontière que
// PERSONNE d'autre ne tient, donc elle retient au moindre doute. Celle-ci
// double une frontière déjà tenue par la base : si le statut est illisible
// (migration pas encore appliquée, réseau coupé, SDK absent), retenir
// couperait l'IRL à TOUT LE MONDE pour une panne de courtoisie, alors que le
// serveur, lui, sait très bien décider. On laisse passer, et le serveur refuse.
//
// C'est ce qui rend ce lot déployable AVANT la migration : tant que
// `adult_access_status` n'existe pas, la porte est transparente.
// ══════════════════════════════════════════════════════════════════════════
var ADMISSION_VERSION = "v1";
// Statut du compte pour la session : "off" (règle éteinte) · "admitted" ·
// "undeclared" (aucune année déclarée) · "minor" · "inconnu" (illisible).
var _admissionStatut = null;
var _admissionAnneePoussee = false;

// Métadonnées AUTORISÉES : version, statut, contexte. Aucune année, aucun
// identifiant. ⚠️ Toute clé ajoutée ici doit survivre à `DENY_KEY`
// (js/telemetry.js) : une clé qui matche est jetée EN SILENCE.
function admissionMeta(statut, ctx) {
  return { v: ADMISSION_VERSION, statut: String(statut || "?"), ctx: String(ctx || "-") };
}

// Un `catch` muet sur un chemin de décision masque un ReferenceError. Tout échec
// est journalisé et remonté au Centre de pilotage, jamais montré à l'utilisateur.
// ⚠️ Une COUPURE RÉSEAU n'est pas un défaut de ce bloc : il est conçu pour
// échouer ouvert (voir l'en-tête), et le serveur tient la barrière. Elle part
// donc en `warn`, statut `reseau` — le fait reste tracé, il ne remplit plus le
// Centre de pilotage d'`error` à chaque mise en arrière-plan sur iOS (mesuré le
// 2026-09-16 : `rpc/declare_birth_year` coupé par `pagehide`, comme les trois
// lectures de démarrage à côté). Un refus du SERVEUR (code PostgREST, fonction
// absente) reste une `error` : `estEchecReseau` (app-02) refuse par défaut.
function admissionEchec(ou, err) {
  var msg = "admission (" + ou + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      var reseau = false;
      try { reseau = typeof estEchecReseau === "function" && estEchecReseau(err); } catch (e) {}
      tel.error(err instanceof Error ? err : new Error(msg),
                { action: "admission",
                  severity: reseau ? "warn" : "error",
                  meta: admissionMeta(reseau ? "reseau" : "erreur", ou) });
    }
  } catch (e) {}
}

// Un vrai compte connecté, avec un SDK utilisable. `MY_UID` ne prouve rien à lui
// seul (il survit à une déconnexion) : on exige aussi la session Supabase.
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — invariant du projet, et ma
// première version l'a enfreint. `getMyUserId()` fabrique un `u_<aléatoire>`
// pour TOUT visiteur, y compris sans compte : la garde s'ouvrait donc au
// démarrage, et `admissionRappelServeur()` partait appeler le RPC en production
// sous une identité qui n'existe pas. Seul un uuid Supabase prouve un compte.
//
// Le défaut ne se voyait PAS en local — le SDK est chargé depuis un CDN, donc
// `_supaReal` reste faux ici — et cassait la CI, qui l'atteint : le rappel
// consommait son drapeau « une fois par session » AU BOOT, et les cas qui le
// mesurent trouvaient zéro appel au lieu d'un. Un test vert en local et rouge
// en CI est presque toujours une divergence d'environnement de cette famille.
function admissionCompteReel() {
  try {
    return typeof MY_UID === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(MY_UID);
  } catch (e) { return false; }
}

function admissionCanalPret() {
  try {
    return !!(window._supaReal && typeof supa !== "undefined" && supa
              && typeof supa.rpc === "function"
              && admissionCompteReel());
  } catch (e) { return false; }
}

// Déclare au serveur l'année déjà connue localement. Le RPC dérive lui-même la
// date de majorité (31 décembre de l'année des 18 ans) et refuse tout
// « vieillissement » ultérieur : le client ne choisit jamais sa date.
async function admissionDeclarerAnnee(annee) {
  if (!admissionCanalPret()) return false;
  var an = Number(annee);
  var courante = new Date().getFullYear();
  if (!Number.isInteger(an) || an < 1900 || an > courante) return false;
  try {
    var res = await supa.rpc("declare_birth_year", { _birth_year: an });
    if (!res || res.error) {
      // Fonction absente = migration #136 pas appliquée sur cet environnement.
      // Ce n'est pas une panne à signaler à l'utilisateur, mais on la trace.
      admissionEchec("declare", res && res.error);
      return false;
    }
    _admissionStatut = null; // le statut vient de changer : on le relira
    return true;
  } catch (e) {
    admissionEchec("declare", e);
    return false;
  }
}

// Statut de l'APPELANT, mis en cache pour la session. `force` le relit.
// ⚠️ Illisible → "inconnu", qui laisse passer (voir l'en-tête du bloc).
async function admissionLireStatut(force) {
  if (!force && _admissionStatut) return _admissionStatut;
  if (!admissionCanalPret()) return (_admissionStatut = "inconnu");
  try {
    var res = await supa.rpc("adult_access_status");
    if (!res || res.error || typeof res.data !== "string") {
      admissionEchec("statut", res && res.error);
      return (_admissionStatut = "inconnu");
    }
    return (_admissionStatut = res.data);
  } catch (e) {
    admissionEchec("statut", e);
    return (_admissionStatut = "inconnu");
  }
}

// L'ANNÉE DU COMPTE RÉELLEMENT CONNECTÉ, ET RIEN D'AUTRE (relecture du 2026-11-04).
// `declare_birth_year` part avec le jeton de la SESSION, alors que `state` et
// `MY_UID` peuvent être encore ceux d'un autre compte : le rappel part au
// démarrage, avant l'adoption, et un lien de confirmation ouvert dans ce navigateur
// apporte la session de B sur l'état de A. L'année de A partait alors sous le jeton
// de B, et c'est définitif : le serveur ne recule jamais une date de majorité (un
// adulte classé mineur, ou un compte sans âge déclaré admis).
// L'année locale n'est donc retenue que si l'état appartient à ce compte. Sinon seule
// compte `user_metadata.birth_year`, où l'inscription l'a déposée : `signUp` ne rend
// pas de session (« Confirm email ») et le lien de confirmation s'ouvre souvent sur
// un autre appareil. Rend `{ uid, an }`, ou `null` s'il n'y a rien à déclarer.
async function admissionAnneeDuCompte() {
  try {
    if (!supa || !supa.auth || typeof supa.auth.getSession !== "function") return null;
    var res = await supa.auth.getSession();
    var u = res && res.data && res.data.session && res.data.session.user;
    if (!u || !u.id) return null;
    var courante = new Date().getFullYear();
    var valide = function (x) {
      var n = Number(x);
      return Number.isInteger(n) && n >= 1900 && n <= courante ? n : null;
    };
    var locale = null;
    if (_uidProprietaireEtat === u.id && MY_UID === u.id && state && state.user) locale = valide(state.user.birthYear);
    var an = locale !== null ? locale : valide(u.user_metadata && u.user_metadata.birth_year);
    return an === null ? null : { uid: u.id, an: an };
  } catch (e) {
    admissionEchec("metadonnee", e);
    return null;
  }
}

// UNE déclaration par compte et par page : le rappel du démarrage, la connexion et
// chaque conversation ouverte la demandent, et la proposition IRL est active pour
// tout le monde. Un échec libère la place : la demande suivante réessaie.
var _admissionDeclaration = null;
function admissionDeclarerUneFois(compte) {
  if (_admissionDeclaration && _admissionDeclaration.uid === compte.uid) return _admissionDeclaration.promesse;
  var suivi = { uid: compte.uid, promesse: null };
  suivi.promesse = admissionDeclarerAnnee(compte.an).then(function (ok) {
    if (!ok && _admissionDeclaration === suivi) _admissionDeclaration = null;
    return ok;
  });
  _admissionDeclaration = suivi;
  return suivi.promesse;
}

// Au démarrage : pousser une fois l'année déjà connue, pour que les comptes
// EXISTANTS deviennent admis sans qu'on leur redemande rien.
// ⚠️ Sans ce rappel, allumer la règle couperait l'IRL à tous les comptes créés
// avant elle — ils ont une année en local et aucune ligne côté serveur.
// ⚠️ LE VERROU SE POSE APRÈS LA LECTURE : un démarrage sans session ne le consomme
// pas, sinon une session arrivée sans rechargement ne déclarerait plus rien, et la
// porte redemanderait une année déjà donnée à l'inscription.
async function admissionRappelServeur() {
  if (_admissionAnneePoussee || !admissionCanalPret()) return false;
  var compte = await admissionAnneeDuCompte();
  if (!compte || _admissionAnneePoussee) return false;
  _admissionAnneePoussee = true;
  return await admissionDeclarerUneFois(compte);
}

// LA PORTE. Rend `true` si l'action peut continuer, `false` si elle est refusée
// ici — et dans ce cas l'utilisateur a reçu une explication, jamais un silence.
// `reprise` (facultative) : l'action à REJOUER une fois l'année validée.
// ⚠️ Sans elle, la porte avalait l'action : `openModal` n'empile pas, la
// question d'âge REMPLAÇAIT le formulaire « Créer une activité », et « Valider »
// fermait tout sans rien publier — vécu le 2026-10-23 (compte neuf, Android :
// `admission_declaree` admis, puis aucun POST `events`, saisie perdue).
async function requireAdmission(ctx, reprise) {
  var statut = await admissionLireStatut(false);
  // Règle éteinte, statut illisible, ou compte admis : on ne s'interpose pas.
  if (statut === "off" || statut === "inconnu" || statut === "admitted") return true;

  if (statut === "undeclared") {
    // Une année existe peut-être en local (compte d'avant la règle) : on tente
    // de la pousser avant d'ouvrir une fenêtre qui ne servirait à rien.
    if (await admissionRappelServeur()) {
      if (await admissionLireStatut(true) === "admitted") return true;
    }
    admissionOuvrirPorte(ctx, reprise);
    return false;
  }

  try { if (window.tel && tel.action) tel.action("admission_refus", admissionMeta(statut, ctx)); } catch (e) {}
  try { openModal(admissionRefusHTML()); } catch (e) { admissionEchec("refus", e); }
  return false;
}

// Action interrompue par la porte : la fonction à rejouer et, si une modale
// était ouverte (le formulaire d'activité), ses NŒUDS mis de côté tels quels —
// valeurs saisies, photo choisie et rangement UI-6A0 compris.
var _admissionReprise = null;

function admissionMettreDeCote(reprise) {
  _admissionReprise = null;
  if (typeof reprise !== "function") return;
  var garde = { fn: reprise, noeuds: null, panel: null };
  try {
    var bd = document.getElementById("modalBackdrop");
    var mc = document.getElementById("modalContent");
    if (bd && mc && bd.classList.contains("active")) {
      var frag = document.createDocumentFragment();
      while (mc.firstChild) frag.appendChild(mc.firstChild);
      garde.noeuds = frag;
      garde.panel = (typeof _modalPanelCourant !== "undefined") ? _modalPanelCourant : null;
    }
  } catch (e) { admissionEchec("mise_de_cote", e); }
  _admissionReprise = garde;
}

// Remet la modale d'origine à sa place et rejoue l'action. Rend `true` si une
// reprise existait (la modale n'est alors PAS fermée : l'action s'en charge).
function admissionReprendre() {
  var garde = _admissionReprise;
  _admissionReprise = null;
  if (!garde) return false;
  try {
    var mc = document.getElementById("modalContent");
    if (garde.noeuds && mc) {
      mc.innerHTML = "";
      mc.appendChild(garde.noeuds);
      try { _modalPanelCourant = garde.panel; } catch (e) {}
    } else {
      closeModal();
    }
  } catch (e) { admissionEchec("restauration", e); try { closeModal(); } catch (e2) {} }
  try {
    var r = garde.fn();
    if (r && typeof r.catch === "function") r.catch(function (e) { admissionEchec("reprise", e); });
  } catch (e) { admissionEchec("reprise", e); }
  return true;
}

// Fenêtre « quel âge as-tu ? ». Un seul champ, et ce qu'on en fait est dit.
function admissionOuvrirPorte(ctx, reprise) {
  try { if (window.tel && tel.action) tel.action("admission_porte", admissionMeta("undeclared", ctx)); } catch (e) {}
  admissionMettreDeCote(reprise);
  var an = "";
  try { an = state && state.user && state.user.birthYear ? String(state.user.birthYear) : ""; } catch (e) {}
  try {
    openModal(''
      + '<div class="modal-handle"></div>'
      + '<div class="modal-title">Ton année de naissance</div>'
      + '<div class="modal-subtitle">Les rencontres en vrai sont réservées aux personnes majeures. '
      + 'Ton année n\'est jamais affichée sur ton profil.</div>'
      + '<label class="field"><span>Année</span>'
      + '<input type="number" class="input" id="admissionAnnee" inputmode="numeric" '
      + 'placeholder="1995" min="1900" max="' + new Date().getFullYear() + '" value="' + escapeHtml(an) + '" /></label>'
      + '<div class="onb-footer">'
      + '<button type="button" class="btn primary block" data-admission-geste="valider" data-admission-ctx="' + escapeHtml(String(ctx || "")) + '">Valider</button>'
      + '</div>');
    var champ = document.getElementById("admissionAnnee");
    if (champ) champ.focus();
  } catch (e) { admissionEchec("porte", e); }
}

// Refus explicite : on dit POURQUOI, et on ne redemande pas l'année — elle est
// déclarée, elle n'est simplement pas celle d'une personne majeure.
function admissionRefusHTML() {
  return ''
    + '<div class="modal-handle"></div>'
    + '<div class="modal-title">Réservé aux majeurs</div>'
    + '<div class="modal-subtitle">PASSIO est réservé aux personnes de 18 ans et plus. '
    + 'D\'après l\'année que tu as déclarée, tu n\'as pas encore l\'âge requis : ton compte ne peut pas être maintenu.</div>'
    + '<div class="onb-footer"><button type="button" class="btn ghost block" data-admission-geste="compris">J\'ai compris</button></div>';
}

// Appelée par la fenêtre. Enregistre l'année localement ET côté serveur.
async function admissionValiderAnnee(ctx) {
  var champ = document.getElementById("admissionAnnee");
  var an = parseInt(champ ? champ.value : "", 10);
  var courante = new Date().getFullYear();
  if (!an || an < 1900 || an > courante) { toast("Année invalide", "info"); return false; }
  // ⚠️ NE PAS remonter ce seuil à 18 : entre 13 et 17 ans, la déclaration doit
  // PARTIR au serveur pour y être enregistrée — c'est elle qui rend le refus
  // durable. Refuser localement ne garde RIEN, donc la personne ressaisit une
  // autre année et passe. Ici on n'écarte qu'une saisie manifestement erronée.
  if (courante - an < 13) { toast("Vérifie ton année de naissance.", "info"); return false; }

  try {
    state.user.birthYear = an;
    state.user.isMinor = (courante - an) < 18;
    saveState();
  } catch (e) { admissionEchec("local", e); }

  var envoye = await admissionDeclarerAnnee(an);
  var statut = await admissionLireStatut(true);
  try { if (window.tel && tel.action) tel.action("admission_declaree", admissionMeta(statut, ctx)); } catch (e) {}

  if (statut === "admitted" || statut === "off" || (statut === "inconnu" && envoye)) {
    if (!admissionReprendre()) closeModal();
    toast("Merci — c'est enregistré");
    return true;
  }
  if (statut === "minor") { _admissionReprise = null; openModal(admissionRefusHTML()); return false; }
  // Envoi impossible (hors ligne, migration absente) : on n'enferme personne
  // dehors pour une panne de courtoisie — le serveur reste seul juge.
  if (!admissionReprendre()) closeModal();
  return true;
}

// ══════════════════════════════════════════════════════════════════════════
// GARDE TRUST & SAFETY — PROPOSITION IRL (drapeau `irl_proposal_v1`) — #134/#136
// ──────────────────────────────────────────────────────────────────────────
// #136 a fermé côté serveur les trois trous qui interdisaient le CTA : âge
// prudent des deux comptes, blocage bidirectionnel non observable et création
// de conversation non forçable. Le client ne reçoit qu'un booléen via
// `irl_interaction_allowed` : aucun âge, motif privé ou relation de blocage.
//
// Le drapeau reste un kill switch d'EXPOSITION, jamais une permission :
//     (rien)                                      → ACTIF (défaut depuis le 2026-11-01)
//     localStorage.passio_irl_proposal_v1 = "0"  → coupée
//     window.PASSIO_IRL_PROPOSAL_V1 = false      → coupure immédiate en mémoire
//     réglages distants (`coupures`)              → coupure chez tout le monde
// ⚠️ ALLUMÉ PAR DÉFAUT le 2026-11-01, sur ordre de Benjamin (« tout le monde »),
// APRÈS que l'inscription demande l'année de naissance : sans elle, les comptes
// nés par « Première visite » n'avaient aucune année, et le serveur (fail-closed)
// leur refusait le bouton. Comme `first_run_experience_v1`, le drapeau ne sait
// plus qu'ENLEVER : un "1" ou `?passio_preview=` ne décident plus rien.
// ══════════════════════════════════════════════════════════════════════════
var IRL_TS_VERSION = "v1";

// Un `catch` muet sur un chemin de décision masque un ReferenceError — le défaut
// qui a coûté six jours de fil vide (bug diagLog). Tout échec de la garde est
// donc journalisé et remonté au Centre de pilotage, sans jamais être montré à
// l'utilisateur ni faire échouer l'action appelante.
function irlTsFail(ou, err) {
  var msg = "irl_ts (" + ou + ") : " + ((err && err.message) || err || "?");
  try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
  try {
    if (window.tel && tel.error) {
      // Une coupure réseau n'est pas une panne : la proposition IRL est active pour
      // tout le monde, ces refus nourriraient la veille à chaque tunnel de métro.
      var reseau = false;
      try { reseau = typeof estEchecReseau === "function" && estEchecReseau(err); } catch (e) {}
      tel.error(err instanceof Error ? err : new Error(msg), { action: "irl_ts", severity: reseau ? "warn" : "error", meta: { v: IRL_TS_VERSION, reason: String(ou) } });
    }
  } catch (e) {}
}

// ⚠️ CE DRAPEAU N'EST PAS UNE FRONTIÈRE DE SÉCURITÉ. Il vit dans le
// `localStorage` de l'appareil : n'importe qui peut le poser à "1" depuis la
// console. Il ne vaut que comme interrupteur d'exposition UX/dev — et comme
// kill switch, sens dans lequel il est fiable (le client peut toujours se
// couper lui-même, jamais s'autoriser). L'autorisation FINALE d'une
// proposition IRL vient donc TOUJOURS du serveur (`irlProposalServerVerdict`).
// `irlProposalAllowed` reste une défense locale et une API de compatibilité ;
// aucun CTA produit ne doit s'y fier seul.
function irlProposalEnabled() {
  if (typeof window.PASSIO_IRL_PROPOSAL_V1 === "boolean") return window.PASSIO_IRL_PROPOSAL_V1;
  var stored = null;
  try {
    stored = localStorage.getItem("passio_irl_proposal_v1");
  } catch (e) {}
  if (stored === "0") return false;
  return true; // défaut : ACTIF — le serveur reste seul juge de chaque paire
}

// Suis-je mineur d'après MA propre déclaration d'onboarding ? Auto-déclaratif :
// c'est une retenue, pas une vérification (cf. ① en tête de bloc).
//
// ⚠️ ÉCHEC FERMÉ. Une lecture d'état qui lève renvoie `true` — donc « retenir »,
// pas « laisser passer ». Le réflexe inverse (`catch { return false }`) rendrait
// la garde MUETTE exactement quand l'état est cassé, c'est-à-dire quand on a le
// moins de raisons de lui faire confiance. Une garde T&S qui échoue en position
// permissive est pire que pas de garde : elle a l'air de protéger.
function irlProposerEstMineur() {
  try {
    return !!(state && state.user && state.user.isMinor === true);
  } catch (e) {
    irlTsFail("minorite", e);
    return true;
  }
}

// Verdict UNIQUE de la garde. Tout point d'entrée d'une proposition IRL doit
// passer par là. Renvoie toujours un objet — jamais null, jamais une exception.
function irlProposalVerdict(targetUserId) {
  if (!irlProposalEnabled()) return { ok: false, reason: "flag_off" };
  var id = targetUserId ? String(targetUserId) : "";
  if (!id) return { ok: false, reason: "no_target" };
  if (id === "me") return { ok: false, reason: "self" };
  // ⚠️ ÉCHEC FERMÉ sur TOUT le reste du verdict : une exception dans la
  // comparaison d'identité ou dans `isBlocked` rend `guard_error`, jamais `ok`.
  // Avaler l'erreur puis tomber sur `return { ok: true }` laisserait passer
  // précisément la proposition qu'on ne sait plus juger.
  try {
    if (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID) return { ok: false, reason: "self" };
    if (irlProposerEstMineur()) return { ok: false, reason: "self_minor" };
    if (typeof isBlocked === "function" && isBlocked(id)) return { ok: false, reason: "blocked" };
  } catch (e) {
    irlTsFail("verdict", e);
    return { ok: false, reason: "guard_error" };
  }
  return { ok: true, reason: "ok" };
}

// Métadonnées AUTORISÉES : version, état du drapeau, motif du verdict. Aucun
// identifiant de compte, aucun texte, aucune coordonnée.
// ⚠️ Toute clé ajoutée ici doit être vérifiée contre `DENY_KEY` (js/telemetry.js) :
// une clé qui matche est jetée EN SILENCE — l'événement partirait, la donnée
// n'arriverait jamais (piège déjà payé sur `has_passion` → `has_psn`).
function irlProposalMeta(reason) {
  return { v: IRL_TS_VERSION, flag: irlProposalEnabled() ? "on" : "off", reason: String(reason || "?") };
}

// Décision locale + trace. Conservée pour la compatibilité et la défense en
// profondeur ; le CTA produit utilise le verdict asynchrone serveur ci-dessous.
function irlProposalAllowed(targetUserId) {
  var verdict = irlProposalVerdict(targetUserId);
  try {
    if (window.tel && tel.action) tel.action("irl_proposal_guard", irlProposalMeta(verdict.reason));
  } catch (e) {}
  return verdict.ok;
}

// Déclare au serveur l'année du compte connecté (`admissionAnneeDuCompte`, seule
// autorité). Le RPC refuse une année invalide et interdit de « se vieillir » après
// une première valeur. Aucune année ni identité n'entre dans les logs ou la
// télémétrie. Le verdict d'interaction ci-dessous reste la seule autorité.
async function irlProposalDeclareBirthYear() {
  try {
    if (!irlProposalEnabled() || !admissionCanalPret()) return false;
    var compte = await admissionAnneeDuCompte();
    return compte ? await admissionDeclarerUneFois(compte) : false;
  } catch (e) {
    irlTsFail("birth_year_server", e);
    return false;
  }
}

// Autorité finale. Toute absence de réseau/session, toute erreur RPC et toute
// réponse non strictement booléenne ferme le parcours.
async function irlProposalServerVerdict(targetUserId) {
  var local = irlProposalVerdict(targetUserId);
  if (!local.ok) return local;
  // Un visiteur et une session expirée n'ont rien à demander : `anon` n'a pas EXECUTE
  // sur ce RPC, et chaque refus nourrirait la Sentinelle à chaque fil de démonstration.
  if (!admissionCanalPret() || sessionExpiree()) {
    return { ok: false, reason: "server_unavailable" };
  }
  // Politesse, pas condition : l'année a pu être déclarée depuis un AUTRE
  // appareil (inscription, porte d'admission) que celui-ci ne connaît pas.
  // Refuser sur l'absence d'année LOCALE cachait le bouton à un compte admis
  // côté serveur. `irl_interaction_allowed` refuse de lui-même une paire dont
  // l'un des deux n'a rien déclaré.
  await irlProposalDeclareBirthYear();
  try {
    var res = await supa.rpc("irl_interaction_allowed", { _other: String(targetUserId) });
    if (!res || res.error) {
      irlTsFail("interaction_server", res && res.error);
      return { ok: false, reason: "server_error" };
    }
    if (res.data !== true && res.data !== false) return { ok: false, reason: "server_error" };
    return res.data === true
      ? { ok: true, reason: "ok" }
      : { ok: false, reason: "server_denied" };
  } catch (e) {
    irlTsFail("interaction_server", e);
    return { ok: false, reason: "server_error" };
  }
}

function irlProposalTrack(name, reason) {
  try { if (window.tel && tel.action) tel.action(name, irlProposalMeta(reason)); } catch (e) {}
}

// Ajoute le bouton uniquement APRÈS un oui strict du serveur et seulement dans
// la conversation directe qui est toujours ouverte à la fin de l'attente.
async function irlProposalMountConversationAction(convId, targetUserId) {
  var verdict = await irlProposalServerVerdict(targetUserId);
  irlProposalTrack("irl_proposal_guard", verdict.reason);
  if (!verdict.ok || !irlProposalEnabled() || window._openedConvId !== convId) return false;

  var fp = document.getElementById("conv-fullpage");
  var actions = document.querySelector("#convFpHead .conv-actions");
  if (!fp || !fp.classList.contains("active") || fp.getAttribute("data-conv-id") !== String(convId) || !actions) return false;
  if (actions.querySelector("[data-irl-proposal-action]")) return true;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "conv-action-btn irl-proposal-action";
  btn.setAttribute("data-irl-proposal-action", "v1");
  btn.setAttribute("aria-label", "Proposer un moment IRL");
  btn.title = "Proposer un moment IRL";
  btn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6-5.3 6-11a6 6 0 1 0-12 0c0 5.7 6 11 6 11z"/><circle cx="12" cy="10" r="2"/><path d="M18.5 3.5v4M16.5 5.5h4"/></svg>';
  btn.addEventListener("click", function() { irlProposalOpenFromConversation(convId, targetUserId, btn); });
  actions.insertBefore(btn, actions.lastElementChild || null);
  irlProposalTrack("irl_proposal_cta_shown", "ok");
  try { if (typeof montrerHint === "function") montrerHint("conversation_irl", btn); } catch (e) {}
  return true;
}

// Le clic revalide : un blocage ou changement d'âge intervenu pendant que la
// conversation restait ouverte coupe immédiatement le CTA.
async function irlProposalOpenFromConversation(convId, targetUserId, btn) {
  if (!btn || btn.disabled) return false;
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  var verdict = await irlProposalServerVerdict(targetUserId);
  irlProposalTrack("irl_proposal_guard", verdict.reason);
  if (!verdict.ok || !irlProposalEnabled()) {
    try { if (btn.parentNode) btn.parentNode.removeChild(btn); } catch (e) {}
    try {
      var hint = document.querySelector('.passio-hint[data-hint="conversation_irl"]');
      if (hint && typeof fermerHint === "function") fermerHint();
    } catch (e) {}
    try { if (typeof toast === "function") toast("Cette proposition IRL n'est plus disponible"); } catch (e) {}
    return false;
  }
  if (window._openedConvId !== convId) return false;
  irlProposalTrack("irl_proposal_cta_clicked", "ok");
  try { if (typeof fermerHint === "function") fermerHint(); } catch (e) {}
  // LOT-46 (MSG-C69) : le même chemin que l'entrée du menu « + » — formulaire
  // prérempli par la passion. Le verdict vient d'être lu : on ne le relit pas.
  if (typeof window.PassioProposerIrl === "function") { window.PassioProposerIrl(true); return true; }
  try { if (typeof closeConversation === "function") closeConversation(); } catch (e) {}
  if (typeof openCreateEvent !== "function") return false;
  openCreateEvent();
  return true;
}

