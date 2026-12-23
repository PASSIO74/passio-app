// =====================================================
// SUPABASE — Toutes fonctionnalités temps réel
// =====================================================
// ⚠️ LE PROJET VISÉ N'EST PLUS ÉCRIT EN DUR — il l'est PAR DÉFAUT (SUP-04 /
// TCI-04, contre-revue Astra, 2026-09-14). Un seul projet servait au
// développement, aux aperçus de PR, aux tests à comptes réels et à la
// production ; le staging existait et ne pouvait pas être visé. Désormais un
// script posé AVANT app-08 (`window.PASSIO_SUPABASE_CIBLE = { url, anon }` —
// `scripts/build.js` l'écrit depuis PASSIO_SUPABASE_URL/PASSIO_SUPABASE_ANON,
// les suites `prod` de Playwright l'injectent par `tests/e2e/cible-supabase.js`)
// fait viser un autre projet à TOUT le client : SDK, REST direct, télémétrie
// (`window.PASSIO_SUPABASE`), jeton `sb-<ref>-auth-token` (dérivé de l'URL).
// Sans ce script, rien ne change : la production. ⚠️ Une cible ne se prend
// que si elle a la FORME attendue (URL https://<ref>.supabase.co ET une clé) —
// un objet partiel serait une production à moitié détournée.
function _cibleSupabase() {
  try {
    var c = window.PASSIO_SUPABASE_CIBLE;
    if (!c || typeof c !== "object") return null;
    if (!/^https:\/\/[a-z]{20}\.supabase\.co$/.test(String(c.url || "")) || !c.anon || typeof c.anon !== "string") return null;
    return { url: c.url, anon: c.anon };
  } catch (e) { return null; }
}
const SUPABASE_URL = (_cibleSupabase() || {}).url || "https://njkiyoklssvefstljemx.supabase.co";
const SUPABASE_KEY = (_cibleSupabase() || {}).anon || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qa2l5b2tsc3N2ZWZzdGxqZW14Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2OTc3MDQsImV4cCI6MjA5NDI3MzcwNH0.wbFAexVW75vlXZ7mRRxeZ28zKevOAYYe0lda0F22dTM";
// Exposé pour la télémétrie (js/telemetry.js, chargé AVANT ce fichier) : lui
// permet d'envoyer ses lots par un POST REST direct avec `keepalive` + backlog
// persistant, INDÉPENDAMMENT du client SDK. Sans ça, un testeur en coupure
// réseau perd ses événements (queue en mémoire vidée à la fermeture) → ses
// problèmes de connexion n'apparaissaient JAMAIS dans le centre de pilotage.
window.PASSIO_SUPABASE = { url: SUPABASE_URL, anon: SUPABASE_KEY };
// Base du CDN des médias, appliquée par `cdnUrl()` à chaque envoi. VIDE depuis le
// 2026-11-09 : les médias sont servis EN DIRECT par le CDN de Supabase (forfait
// Pro : cache d'un an, `x-smart-cdn`, 250 Go de sortie + 250 Go servis depuis son
// cache), et non plus par le relais Netlify `/media/*` — dont le cache, mesuré,
// ne servait rien, et dont les 100 Go/mois sont ceux de l'application elle-même.
// `cdnUrl()` reste le POINT UNIQUE de tout envoi : un futur CDN (Cloudflare R2,
// sortie gratuite) n'y sera qu'une valeur à poser. Les anciennes URL `/media/…`
// se lisent à la source (`urlMediaDirecte`, app-02) ou sont renvoyées par la
// fonction (301). Sans slash final. Voir docs/CDN_MEDIAS.md.
// Sitekey PUBLIQUE du widget Cloudflare Turnstile (anti-robots à l'inscription,
// SEC-06). VIDE = captcha inactif côté client : aucun script chargé, aucun jeton
// envoyé. ⚠️ À renseigner et DÉPLOYER AVANT d'allumer « Enable Captcha
// protection » dans Supabase (Authentication → Attack Protection), sinon 100 %
// des inscriptions échouent en `captcha_failed`. Le secret, lui, ne vit QUE dans
// Supabase. Moteur : captcha* dans app-02. Hôte à garder dans la CSP :
// challenges.cloudflare.com (script-src ET frame-src).
// Widget « PASSIO » créé chez Cloudflare le 2026-09-15 (mode Managed).
const PASSIO_TURNSTILE_SITEKEY = "0x4AAAAAAE1sSuozcaZqYV3T";
// ⚠️ UN WIDGET TURNSTILE EST LIÉ À DES HÔTES. Ailleurs (localhost, aperçu de
// PR `deploy-preview-N--…`), il ne peut QUE rendre une erreur — et le moteur
// attendrait 20 s un jeton qui ne viendra jamais, à chaque inscription et
// chaque connexion. `captchaActif()` (app-02) ne s'allume donc que sur un hôte
// déclaré ici, le même que chez Cloudflare (sous-domaines compris). Un banc
// qui pose `window.PASSIO_TURNSTILE_SITEKEY` reste maître, hôte ou pas.
const PASSIO_TURNSTILE_HOTES = ["passio-app.netlify.app"];
const PASSIO_CDN_BASE = "";
function cdnUrl(url) {
  if (!PASSIO_CDN_BASE || typeof url !== "string" || url.indexOf("data:") === 0) return url;
  const marker = "/storage/v1/object/public/";
  const i = url.indexOf(marker);
  if (i === -1) return url;
  const rel = url.slice(i + marker.length);
  // ⚠️ Le seau `attachments` est PRIVÉ (2026-09-11) : ses objets se lisent par
  // URL SIGNÉE (`urlPieceJointeSignee`, app-02), jamais via un cache public. On
  // garde l'URL canonique telle quelle — c'est elle que le résolveur reconnaît.
  if (rel.indexOf("attachments/") === 0) return url;
  return PASSIO_CDN_BASE + "/" + rel;
}
window.cdnUrl = cdnUrl;
// Lue par `passioThumb` (app-02, chargé AVANT ce fichier) : une propriété de
// `window`, jamais la const elle-même — `typeof` sur une const encore en zone
// morte lève, il ne rend pas "undefined".
window.PASSIO_CDN_BASE = PASSIO_CDN_BASE;

let supa;
// Le SDK Supabase est chargé en PARESSEUX (supabase-loader.js, post-gate). Tant
// qu'il n'est pas prêt, `supa` est un stub noop : tout appel retombe dessus sans
// casser (offline-safe). Le VRAI client est construit par _initRealSupa() en tête
// de boot(), une fois ensureSupabase() résolu.
function _buildNoopSupa() {
  // Le stub doit couvrir TOUTE la surface Supabase que l'app appelle : un seul
  // maillon manquant transforme la coupure réseau en TypeError non rattrapée,
  // exactement ce que ce stub existe pour éviter. Constaté le 2026-08-22 :
  // `.not()`, `.or()`, `.update()`, `supa.storage` et `supa.functions` étaient
  // absents — `getEventRatings` et l'annuaire des profils cassaient hors ligne
  // (« supa.from(...).select(...).not is not a function »), et un envoi de
  // pièce jointe levait sur `supa.storage` undefined au lieu de garder sa copie
  // locale. `scripts/audit-supa-stub.js` (CI) empêche la prochaine omission.
  // `error: null` = on garde la sémantique historique côté BASE : hors ligne
  // l'app continue en local, elle ne crie pas à l'échec sur chaque écriture.
  // ⚠️ `data: []` n'est PAS neutre pour autant : `_writeVerdict` (app-02) lit
  // `res.data.length`, donc un appel marqué `expectRows` bascule de « OK »
  // (ancien stub : pas de `.data` du tout → rows null → règle inerte) à
  // « ÉCHEC » (0 ligne). C'est le verdict HONNÊTE — hors ligne l'écriture n'a
  // effectivement pas eu lieu — et tous les appelants `expectRows` sont gardés
  // par `window._supaReal`, donc inatteignables ici. Ne pas « restaurer »
  // l'ancien comportement en croyant corriger une régression.
  const _res = (data) => ({ data: data === undefined ? [] : data, error: null, count: 0, status: 200, statusText: "OK" });
  // Erreur explicite pour tout ce qui SORT de l'appareil (upload, fonction
  // edge) : là, un faux succès serait pire qu'un échec — l'appelant garde sa
  // copie locale (la publication la garde en local, la messagerie la met en file,
  // jamais en base) au lieu de publier une URL distante qui n'existe pas.
  const _ko = () => Promise.resolve({ data: null, error: { message: "Supabase non disponible" } });
  function _noopQ() {
    const q = {
      // Terminateurs : le builder est lui-même « thenable », donc n'importe quel
      // maillon de chaîne peut être `await`é ou suivi d'un .then/.catch — comme
      // le vrai PostgREST, où select/insert/update/delete sont des promesses.
      then: (onOk, onKo) => Promise.resolve(_res()).then(onOk, onKo),
      catch: (onKo) => Promise.resolve(_res()).catch(onKo),
      finally: (fn) => Promise.resolve(_res()).finally(fn),
      single: () => Promise.resolve({ data: null, error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      csv: () => Promise.resolve({ data: "", error: null }),
      geojson: () => Promise.resolve({ data: null, error: null }),
      explain: () => Promise.resolve({ data: null, error: null }),
    };
    // Verbes et filtres : tous rendent le MÊME builder, donc toute chaîne, quel
    // que soit son ordre, reste valide (le vrai SDK se chaîne librement aussi).
    [
      "select", "insert", "update", "upsert", "delete",
      "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in",
      "contains", "containedBy", "rangeGt", "rangeGte", "rangeLt", "rangeLte",
      "rangeAdjacent", "overlaps", "textSearch", "match", "not", "or", "filter",
      "order", "limit", "range", "abortSignal", "throwOnError", "returns",
      "setHeader", "rollback",
    ].forEach((m) => { q[m] = () => q; });
    return q;
  }
  return {
    from: () => _noopQ(),
    rpc: () => _noopQ(),
    channel: () => ({ on: function(){ return this; }, subscribe: () => null, send: () => Promise.resolve("ok"), httpSend: () => Promise.resolve({ success: false }), track: () => Promise.resolve("ok"), untrack: () => Promise.resolve("ok"), unsubscribe: () => Promise.resolve("ok"), presenceState: () => ({}) }),
    removeChannel: () => {},
    removeAllChannels: () => [],
    getChannels: () => [],
    // Socket au repos (2026-09-21) : fermer/rouvrir le transport sans SDK est un no-op.
    realtime: { disconnect: () => {}, connect: () => {}, isConnected: () => false },
    storage: {
      from: () => ({
        upload: _ko,
        update: _ko,
        remove: _ko,
        download: _ko,
        list: _ko,
        move: _ko,
        copy: _ko,
        createSignedUrl: _ko,
        createSignedUrls: _ko,
        // getPublicUrl est SYNCHRONE dans le SDK et déréférencé sans garde
        // (app-09 fait `.getPublicUrl(p).data.publicUrl`) : rendre la forme
        // exacte, sinon la coupure réseau lève au lieu de dégrader.
        // ⚠️ L'URL VIDE n'est sans danger que parce que `upload` échoue juste
        // au-dessus : tous les appelants testent `error` d'abord et gardent leur
        // copie locale. Rendre `upload` « réussi » ferait partir cette
        // chaîne vide comme `file_url` en base — une pièce jointe morte. Les
        // deux valeurs se tiennent : ne pas en changer une seule.
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
      }),
    },
    functions: { invoke: _ko },
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      refreshSession: () => Promise.resolve({ data: { session: null, user: null }, error: null }),
      signInWithPassword: _ko,
      signInWithOAuth: _ko,
      signInWithIdToken: _ko,
      linkIdentity: _ko,
      signInAnonymously: _ko,
      signUp: _ko,
      updateUser: _ko,
      // Preuve fraîche avant un changement de mot de passe (session > 24 h) : hors ligne, refus propre.
      reauthenticate: _ko,
      resetPasswordForEmail: _ko,
      resend: _ko,
      signOut: () => Promise.resolve({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
}
supa = _buildNoopSupa();
// Exposer le client sur window : `supa` est un `let` (binding lexical) qui ne
// crée PAS de propriété window → le monitoring d'erreurs (platform.js, chargé
// avant) testait `window.supa` toujours undefined et ne loggait JAMAIS rien
// dans client_errors. (Corrigé le 2026-06-19.) Réaffecté par _initRealSupa().
window.supa = supa;

// Un réseau qui ne répond pas laissait des promesses jamais réglées, donc des écrans figés sans message
// (audit du 2026-11-06, H-19). Un dépôt ou une purge de compte a le droit d'être long. `AbortSignal.any`
// manque avant iOS 17.4 : on garde alors le signal de l'appelant, sans délai plutôt que sans annulation.
function _delaiFetch(url, o) {
  // Un dépôt peut peser 25 Mo sur un réseau lent : `js/pwa-detect.js` lui accorde 13 minutes, et le couper
  // ici renverrait le fichier en base64 dans le message.
  if (o && o.body && typeof o.body !== "string") return 900000;
  return /\/(?:storage|functions)\/v1\//.test(String(url)) ? 120000 : 30000;
}
function _fetchBorne(url, o, delai) {
  o = o || {};
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") return fetch(url, o);
  var t = AbortSignal.timeout(delai || _delaiFetch(url, o));
  var signal = !o.signal ? t : (typeof AbortSignal.any === "function" ? AbortSignal.any([o.signal, t]) : o.signal);
  return fetch(url, Object.assign({}, o, { signal: signal })).catch(function (e) {
    // Le SDK rejoue trois fois une TimeoutError, jamais une AbortError : un GET bloqué tenait 127 s, pas 30.
    if (e && e.name === "TimeoutError") { var a = new Error(e.message || "signal timed out"); a.name = "AbortError"; throw a; }
    throw e;
  });
}

// Construit le VRAI client une fois le SDK chargé. Idempotent. Appelé en tête de
// boot() après `await ensureSupabase()`. Retourne false si le SDK est absent
// (réseau coupé) → on reste sur le stub noop, l'app fonctionne en local.
function _initRealSupa() {
  if (window._supaReal) return true;
  if (typeof supabase === "undefined") return false;
  try {
    supa = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: _fetchBorne } });
    window.supa = supa;
    window._supaReal = true;
    // Référentiel des passions (ADR-010) : chargé UNE fois, en arrière-plan.
    // Volontairement NI attendu NI await : le démarrage ne doit pas dépendre de
    // cette requête, et tant qu'elle n'a pas répondu `estPassionCanonique`
    // utilise le repli local. Un échec laisse donc les 19 passions utilisables.
    try { if (typeof chargerReferentielPassions === "function") chargerReferentielPassions(); } catch (e) {}
    // Admission 18+ : pousser UNE fois l'année déjà saisie à l'onboarding, pour
    // que les comptes EXISTANTS soient admis sans qu'on leur redemande rien.
    // ⚠️ Sans ce rappel, allumer la règle couperait l'IRL à tous les comptes
    // créés avant elle : ils ont une année en local et AUCUNE ligne côté
    // serveur (2 lignes `user_safety` pour 6 comptes, mesuré le 2026-09-08).
    // ⚠️ Différé et jamais attendu : c'est une politesse d'arrière-plan, le
    // démarrage ne doit dépendre d'aucune requête, et une requête Supabase
    // lancée dans le fil d'un changement d'auth peut bloquer le SDK.
    try {
      setTimeout(function () {
        try { if (typeof admissionRappelServeur === "function") admissionRappelServeur(); } catch (e) {}
      }, 0);
    } catch (e) {}
    return true;
  } catch(e) { console.warn("Supabase init failed:", e); return false; }
}

function getMyUserId() {
  let id = localStorage.getItem("passio_uid");
  if (!id) { id = "u_" + Math.random().toString(36).slice(2,10); localStorage.setItem("passio_uid", id); }
  return id;
}
let MY_UID = getMyUserId();

