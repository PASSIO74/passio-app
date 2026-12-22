/* ═══════════════════════════════════════════════════════════════════════════
 * PASSIO — Télémétrie (instrumentation du centre de pilotage)
 * ---------------------------------------------------------------------------
 * Service CENTRALISÉ de télémétrie : un seul point d'émission, un schéma
 * d'événement commun, du masquage PII, de l'échantillonnage et un opt-in strict.
 * Écrit dans la table Supabase `telemetry_events` (voir migration_telemetry.sql),
 * lue en temps réel par le backend du tableau de bord (clé service_role).
 *
 * CHARGEMENT : classique dans <head>, APRÈS platform.js (réutilise window.supa).
 * Ne dépend d'aucun autre script app-*, ne casse rien s'ils manquent (guards).
 *
 * ACTIVATION : en production, ACTIVE par défaut (suivi continu de la beta) avec
 * OPT-OUT, données minimisées (aucun PII — voir plus bas). À refléter dans la
 * politique de confidentialité.
 *   • ?telemetry=0  (ou localStorage.passio_telemetry="0") → désactive DURABLEMENT ;
 *   • ?telemetry=1  → force la capture complète (debug ciblé) ;
 *   • localhost / 127.0.0.1 → toujours actif ;
 *   • PASSIO_TELEMETRY_SAMPLE ∈ [0,1] → fraction d'appareils capturés (1 = tous) ;
 *   • PASSIO_TELEMETRY_DEFAULT_ON = false → repli opt-in strict (seul ?telemetry=1).
 *
 * CONFIDENTIALITÉ : jamais de mot de passe, token, clé, e-mail, code d'accès ni
 * contenu de message privé. `meta` est filtré par liste blanche + scrubber ;
 * `message` passe par redactString(). Cf. section 28 du cahier des charges.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  // Version de l'application telle que le pilotage la lit (`app_version`).
  // ⚠️ ELLE VALAIT « 2026.08.0 » EN DUR DEPUIS AOÛT — `PASSIO_APP_VERSION`
  // n'était posé nulle part — donc TOUS les clients, du plus vieux `app.js`
  // gardé par une PWA au déploiement du jour, se déclaraient identiques :
  // « ancien client » et « défaut vivant » étaient indiscernables (2026-09-16,
  // six 401 d'un même appareil que rien dans le code courant ne produit plus).
  // La source est le contrat de release que `scripts/build.js` pose AVANT ce
  // script (`window.PASSIO_RELEASE`, le même que /release.json) : le commit
  // déployé quand la CI le fournit, sinon l'empreinte de build. Hors artefact
  // (sources servies telles quelles : `npm run serve`, bancs locaux) : « dev ».
  // Ce que le pilotage regroupe par version reste par version : deux
  // déploiements sont deux versions, et c'est bien ce qu'on veut lire.
  function versionApp() {
    if (window.PASSIO_APP_VERSION) return String(window.PASSIO_APP_VERSION).slice(0, 40);
    try {
      var r = window.PASSIO_RELEASE;
      if (r && typeof r.commit === "string" && /^[0-9a-f]{7,40}$/i.test(r.commit)) return r.commit.slice(0, 8);
      if (r && typeof r.buildId === "string" && r.buildId) return "b" + r.buildId.slice(0, 8);
    } catch (e) {}
    return "dev";
  }
  var APP_VERSION = versionApp();

  // ─── Activation (opt-out en prod) ──────────────────────────────────────────
  var TELEMETRY_DEFAULT_ON = (window.PASSIO_TELEMETRY_DEFAULT_ON !== false); // false = opt-in strict
  var TELEMETRY_SAMPLE = (typeof window.PASSIO_TELEMETRY_SAMPLE === "number") ? window.PASSIO_TELEMETRY_SAMPLE : 1;

  // ⚠️ AUTH-04 / EXP-15 (contre-revue Astra, 2026-09-15) : l'identifiant d'appareil
  // n'est CRÉÉ que si la mesure est active, et il TOMBE avec l'opposition — la
  // politique le promet (« il tombe avec l'opposition »), le code ne le faisait
  // pas : il naissait avant le garde et survivait au refus. Sans mesure, aucune
  // clé n'est écrite ; `creer` n'est vrai qu'une fois `ENABLED` connu.
  function _deviceIdRaw(creer) {
    try {
      var d = localStorage.getItem("passio_device_id");
      if (!d && creer) { d = "dev_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 18); localStorage.setItem("passio_device_id", d); }
      return d || "dev_ephemere";
    } catch (e) { return "dev_ephemere"; }
  }
  function _oublierDeviceId() { try { localStorage.removeItem("passio_device_id"); } catch (e) {} }
  // Décision d'échantillonnage STABLE par appareil (toujours dedans ou dehors).
  function _sampledIn(frac) {
    if (frac >= 1) return true;
    if (frac <= 0) return false;
    var d = _deviceIdRaw(true), h = 0;
    for (var i = 0; i < d.length; i++) h = (h * 31 + d.charCodeAt(i)) >>> 0;
    return (h % 10000) / 10000 < frac;
  }
  function readEnabled() {
    try {
      var q = new URLSearchParams(location.search);
      // Un refus enregistré l'emporte sur un lien (audit 2026-11-06) : `?telemetry=1` dans une
      // adresse reçue ne doit pas défaire le choix de la personne. La reprise passe par les réglages.
      if (q.get("telemetry") === "1" && localStorage.getItem("passio_telemetry") !== "0") { localStorage.setItem("passio_telemetry", "1"); return true; } // capture complète forcée
      if (q.get("telemetry") === "0") { localStorage.setItem("passio_telemetry", "0"); return false; } // opt-out durable
      var stored = localStorage.getItem("passio_telemetry");
      if (stored === "1") return true;
      if (stored === "0") return false;                            // l'utilisateur a refusé
      // En local : opt-in EXPLICITE, jamais par défaut.
      //
      // Il n'existe qu'une seule base Supabase : ce qui est émis depuis
      // localhost atterrit dans la table de PRODUCTION. Or les ~15 specs e2e
      // chargent l'app sur localhost à chaque exécution. Mesuré le 2026-08-16 :
      // 40 625 événements `development` contre 10 532 `production` — 79 % de la
      // table était du bruit de test. Le dashboard filtre bien sur
      // `env=production`, donc il restait honnête ; mais la table, son coût et
      // toute analyse SQL directe, non.
      //
      // Les cas explicites sont déjà traités au-dessus : `?telemetry=1` et le
      // choix mémorisé continuent de fonctionner. Pour déboguer la télémétrie
      // en local, ouvrir `?telemetry=1` — c'est ce que fait
      // tests/e2e/telemetrie-preauth.spec.js, qui reste donc valide.
      if (location.hostname === "localhost" || location.hostname === "127.0.0.1") return false;
      return TELEMETRY_DEFAULT_ON && _sampledIn(TELEMETRY_SAMPLE); // défaut prod : actif (échantillonné)
    } catch (e) { return false; }
  }
  var ENABLED = readEnabled();

  // ─── Environnement ──────────────────────────────────────────────────────
  function detectEnv() {
    var h = location.hostname;
    if (h === "localhost" || h === "127.0.0.1") return "development";
    if (/deploy-preview|--/.test(h) || /netlify\.app$/.test(h) && /preview/.test(h)) return "preview";
    return "production";
  }
  function detectPlatform() {
    var ua = navigator.userAgent;
    if (/iphone|ipad|ipod/i.test(ua)) return "ios";
    if (/android/i.test(ua)) return "android";
    if (/windows/i.test(ua)) return "windows";
    if (/mac os x/i.test(ua)) return "mac";
    if (/linux/i.test(ua)) return "linux";
    return "other";
  }
  function detectBrowser() {
    var ua = navigator.userAgent;
    if (/edg(e|\/)/i.test(ua)) return "edge";
    if (/samsungbrowser/i.test(ua)) return "samsung";
    if (/opr\//i.test(ua)) return "opera";
    if (/firefox|fxios/i.test(ua)) return "firefox";
    if (/chrome|crios|chromium/i.test(ua) && !/edg/i.test(ua)) return "chrome";
    if (/safari/i.test(ua)) return "safari";
    return "other";
  }
  function connectionType() {
    try {
      var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      return c && c.effectiveType ? c.effectiveType : "";
    } catch (e) { return ""; }
  }

  // ─── Identifiants ─────────────────────────────────────────────────────────
  function uid16() {
    // id court non cryptographique (dédup/corrélation, pas un secret).
    var s = "";
    var a = "0123456789abcdefghijklmnopqrstuvwxyz";
    for (var i = 0; i < 16; i++) s += a[(Math.random() * a.length) | 0];
    return Date.now().toString(36) + "-" + s;
  }
  // Mesure REFUSÉE (« 0 ») : aucun identifiant n'est posé, et un ancien est effacé.
  // Hors échantillon sans refus : l'identifiant reste (c'est lui qui rend la
  // décision d'échantillonnage stable) — la politique promet sa disparition à
  // l'OPPOSITION, pas à la non-sélection.
  var REFUSE = false; try { REFUSE = localStorage.getItem("passio_telemetry") === "0"; } catch (e) {}
  if (REFUSE) _oublierDeviceId();
  var DEVICE_ID = ENABLED ? _deviceIdRaw(true) : "dev_opposition";
  var SESSION_ID = "s_" + uid16();       // une session logique par onglet/chargement
  var ENV = detectEnv();
  var PLATFORM = detectPlatform();
  var BROWSER = detectBrowser();
  // ⚠️ DEV-05 (2026-09-15) : le MODE — application installée (standalone) ou
  // navigateur — n'était mesuré NULLE PART. `platform` est le système (ios,
  // android…), pas le mode, et l'audit cherchait un `window.PassioPlatform`
  // qui n'a jamais existé. Le mode se lit ICI, au chargement, sans dépendre de
  // platform.js ni du cache du service worker : `matchMedia` répond aussi hors
  // ligne. Il part dans `meta.mode` de CHAQUE événement (`pwa` ou `web`),
  // sous le même filtre PII que le reste — une primitive, une clé de plus.
  var MODE = detectMode();
  function detectMode() {
    try {
      if (window.navigator.standalone === true) return "pwa";                       // iOS Safari « Sur l'écran d'accueil »
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return "pwa";
      if (window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches) return "pwa";
    } catch (e) {}
    return "web";
  }
  var SCREEN_SIZE = (window.screen ? screen.width + "x" + screen.height : "");

  // ─── TRAFIC HORS PUBLIC : robots, émulations, équipe (2026-10-05) ──────────
  // Mesuré en production du 28/09 au 04/10 : 19 appareils sans compte, et 15
  // d'entre eux n'étaient PERSONNE. Dix « iPhone » en 390 × 844 qui déclaraient
  // une connexion « 4g » — or `navigator.connection` n'existe sur AUCUN
  // navigateur iOS (WebKit ne l'implémente pas ; les vrais iPhone de la même
  // semaine envoient ""), arrivés 13 à 16 min après chaque fusion sur `main`,
  // zéro clic : nos propres vérifications d'après déploiement. Plus des
  // fenêtres 800 × 600, 1366 × 768 ou 400 × 400 d'une seconde. L'entonnoir du
  // pilotage (visiteurs → lien → compte) les comptait comme des visiteurs : son
  // taux de conversion mesurait nos contrôles, pas le public.
  //
  // ⚠️ ON NE JETTE RIEN. L'événement part exactement comme avant — une erreur
  // vue par un robot reste une erreur de la production, et la veille comme la
  // Sentinelle la lisent toujours. Il porte seulement `meta.trafic`, et ce sont
  // les chiffres d'AUDIENCE qui l'écartent : visiteurs, entonnoir des liens,
  // appareils en ligne (dashboard/server/trafic.js), pilotage téléphone
  // (supabase/functions/_shared/pilotage.js), « appareils actifs 7 j » de la
  // veille et du digest. Trois lecteurs, UNE définition :
  // tests/unit/trafic-hors-public.test.mjs les confronte.
  //   • "robot"     — `navigator.webdriver` (Playwright, Puppeteer, Selenium),
  //                   « HeadlessChrome », ou un robot d'indexation connu ;
  //   • "emulation" — un agent iPhone/iPad/iPod servi par un moteur Chromium
  //                   (`navigator.connection` ou `navigator.userAgentData`, deux
  //                   API qu'aucun navigateur iOS n'expose) : mode appareil des
  //                   DevTools, navigateur intégré d'un outil, Playwright ;
  //   • "equipe"    — appareil marqué UNE fois par `?equipe=1` (retiré par
  //                   `?equipe=0`) : les téléphones de l'équipe, un test de lien
  //                   en navigation privée, les vérifications de Claude en prod.
  // Ordre : robot > emulation > equipe — un fait mesuré passe avant une
  // déclaration. Un visiteur ordinaire ne reçoit AUCUNE clé de plus.
  // ⚠️ LIMITE CONNUE : si un navigateur iOS à moteur Blink sortait un jour
  // (Union européenne), il serait classé « emulation ». Aucun n'existait au
  // 05/10/2026 ; si cela change, c'est ici et dans trafic.js qu'il faut regarder.
  // ⚠️ PAS DE LOOKBEHIND dans ROBOT_UA_RE : Safari < 16.4 refuse la syntaxe à
  // l'analyse, et c'est TOUT ce fichier qui ne se chargerait plus. D'où une
  // liste nommée plutôt que `bot\b` — qui attraperait aussi les téléphones CUBOT.
  var TRAFIC_KEY = "passio_trafic";
  var ROBOT_UA_RE = /headlesschrome|chrome-lighthouse|google-inspectiontool|googlebot|adsbot-google|mediapartners-google|storebot-google|bingbot|applebot|yandexbot|baiduspider|duckduckbot|petalbot|bytespider|gptbot|claudebot|perplexitybot|amazonbot|semrushbot|ahrefsbot|gtmetrix|pingdom|uptimerobot/i;
  function lireTraficEquipe() {
    try {
      var v = new URLSearchParams(location.search).get("equipe");
      if (v === "1") localStorage.setItem(TRAFIC_KEY, "equipe");
      else if (v === "0") localStorage.removeItem(TRAFIC_KEY);
      // Comme `?plk` : le marqueur quitte la barre d'adresse, sinon un lien
      // copié ensuite marquerait « équipe » chaque personne qui l'ouvre.
      if (v !== null && window.history && history.replaceState) {
        var u = new URL(location.href); u.searchParams.delete("equipe");
        history.replaceState(history.state, "", u.pathname + u.search + u.hash);
      }
      return localStorage.getItem(TRAFIC_KEY) === "equipe";
    } catch (e) { return false; }
  }
  function detecterTrafic() {
    var equipe = lireTraficEquipe();
    try {
      var ua = navigator.userAgent || "";
      if (navigator.webdriver === true || ROBOT_UA_RE.test(ua)) return "robot";
      // 2026-12-03 : un « Android » à écran CARRÉ (400 × 400, 32 Go de mémoire,
      // une seconde, zéro geste, connexion US) comptait pour un visiteur. Aucun
      // téléphone ni tablette n'a un écran carré : c'est la fenêtre par défaut
      // d'un navigateur automatisé qui se déguise. Bureau exclu (moniteurs carrés).
      if (/android|iphone|ipad|ipod|mobile/i.test(ua) && window.screen && screen.width > 0 && screen.width === screen.height) return "robot";
      if (/iphone|ipad|ipod/i.test(ua) && (navigator.connection || navigator.userAgentData)) return "emulation";
    } catch (e) {}
    return equipe ? "equipe" : null;
  }
  var TRAFIC = detecterTrafic();
  // Ville approximative de la connexion, posée par `lieuConnexion` seulement (voir track).
  var LIEU = null;

  // ─── Masquage PII ─────────────────────────────────────────────────────────
  // ⚠️ C'est une liste NOIRE, pas une liste blanche — la documentation du projet
  // affirmait le contraire, c'était faux. Le choix reste délibéré : une liste
  // blanche stricte ferait disparaître EN SILENCE toute clé nouvelle, et une
  // télémétrie qui perd des champs sans le dire est pire qu'inutile. La sécurité
  // ne repose donc pas sur les noms de clés mais sur ce que `scrubMeta` accepte :
  // uniquement des primitives (les objets et tableaux sont jetés), passées par
  // `redactString`, tronquées à 160 caractères, et 30 clés au maximum.
  // Vérifié en production le 2026-08-15 sur 20 205 événements : 22 clés distinctes,
  // toutes techniques, zéro e-mail, zéro JWT, zéro base64.
  // Noms personnels ajoutés le 2026-08-15 : la liste précédente couvrait les
  // secrets et le contenu, mais laissait passer un pseudo, un titre ou une
  // recherche — exactement le genre de valeur courte qui traverse `redactString`
  // sans être touchée.
  var DENY_KEY = /(pass|pwd|token|secret|apikey|api_key|\bkey\b|auth|jwt|bearer|code|email|mail|phone|tel|iban|card|cvv|ssn|content|body|\btext\b|message|vocal|base64|password|name|pseudo|user|\btitle\b|titre|query|search|\bq\b|label|city|ville|address|adresse|\blat\b|\blng\b|location|bio)/i;
  var EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
  var JWT_RE = /eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{5,}/g;
  var LONGHEX_RE = /\b[a-f0-9]{32,}\b/gi;

  function redactString(v) {
    if (v == null) return v;
    var s = String(v);
    if (/^data:/i.test(s)) return "[data-uri]";
    if (s.length > 4000) s = s.slice(0, 4000);
    s = s.replace(JWT_RE, "[jwt]").replace(EMAIL_RE, "[email]").replace(LONGHEX_RE, "[hex]");
    return s.length > 500 ? s.slice(0, 500) + "…" : s;
  }
  // Le libellé d'un clic vient d'un attribut ou du TEXTE AFFICHÉ, et un bouton peut porter le nom
  // d'une personne (« Bloquer Prénom Nom »), une adresse, un numéro (audit 2026-11-06 : 1 libellé
  // sur 42 en production contenait un pseudo). `action` ne passait par aucun filtre.
  var TEL_RE = /\+?\d[\d\s().-]{6,}\d/g;
  function _nomConnuDans(s) {
    try {
      var noms = [];
      if (typeof state !== "undefined" && state) {
        if (state.user && state.user.name) noms.push(state.user.name);
        var us = state.seed && state.seed.users;
        if (us) for (var i = 0; i < us.length && i < 5000; i++) if (us[i] && us[i].name) noms.push(us[i].name);
      }
      var bas = s.toLowerCase();
      for (var j = 0; j < noms.length; j++) {
        var n = String(noms[j]).trim().toLowerCase();
        if (n.length < 3 || bas.indexOf(n) === -1) continue;
        // Limite de mot : sans elle, un compte nommé « Bob » masquait « Bobines », et la Sentinelle ne
        // retrouvait plus le libellé dans le code.
        var motif = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp("(^|[^\\p{L}\\p{N}])" + motif + "($|[^\\p{L}\\p{N}])", "u").test(bas)) return true;
      }
    } catch (e) {}
    return false;
  }
  function _texteLibre(s) {
    var v = redactString(s).replace(TEL_RE, "[num]");
    return _nomConnuDans(v) ? "[nom]" : v;
  }
  function _libelleClic(t) {
    var fixe = t.getAttribute("data-tel") || t.getAttribute("data-screen");
    if (fixe) return fixe;
    var aria = t.getAttribute("aria-label");
    if (aria) return _texteLibre(aria);
    if (t.id) return "#" + t.id;
    var texte = (t.textContent || "").trim().slice(0, 40);
    return texte ? _texteLibre(texte) : t.tagName.toLowerCase();
  }
  function scrubMeta(obj) {
    var out = {};
    if (!obj || typeof obj !== "object") return out;
    var keys = Object.keys(obj).slice(0, 30);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (DENY_KEY.test(k)) continue;                 // clé sensible → ignorée
      var val = obj[k];
      if (val == null) continue;
      var t = typeof val;
      if (t === "number" || t === "boolean") out[k] = val;
      else if (t === "string") {
        var s = redactString(val);
        out[k] = s.length > 160 ? s.slice(0, 160) + "…" : s;
      }
      // objets/tableaux imbriqués ignorés (évite fuite de contenu volumineux)
    }
    return out;
  }

  // ─── Échantillonnage / anti-flood ──────────────────────────────────────────
  var minuteBucket = 0, minuteCount = 0;
  var CAP_PER_MIN = 400;                 // plafond dur d'événements/minute/onglet
  function overCap() {
    var b = Math.floor(Date.now() / 60000);
    if (b !== minuteBucket) { minuteBucket = b; minuteCount = 0; }
    minuteCount++;
    return minuteCount > CAP_PER_MIN;
  }
  // Types échantillonnés (bruit potentiel). 1 = tout garder.
  var SAMPLE = { click: 1, api: 1, perf: 1, nav: 1, action: 1, heartbeat: 1 };
  // Au-delà, un toucher est « lent » : l'utilisateur voit l'écran ne pas réagir
  // (seuil « mauvais » de l'INP du web : 500 ms).
  var CLIC_LENT_MS = 500;
  // Secours de la mesure d'un clic (voir l'écouteur de clic) : un minuteur qui
  // se déclenche avec ce retard prouve un fil bloqué. Et une « latence » de plus
  // de `CLIC_DUREE_MAX_MS` n'en est pas une : la page a dormi (gel, veille),
  // personne n'a regardé un écran figé une demi-minute — la mesure part vide.
  var CLIC_FIL_BLOQUE_MS = 250;
  var CLIC_DUREE_MAX_MS = 30000;

  // ─── ÉCHANTILLONNAGE DU BRUIT DE LECTURE (2026-09-19) ──────────────────────
  // Mesuré sur 7 jours en production : 61 470 lignes, dont **20 575 `api` en
  // http 200** (97 % de toutes les lignes `api`) et **9 867 `perf`** — soit la
  // MOITIÉ de la base de télémétrie, qui pesait à elle seule 43 % des 69 Mo.
  // Ces deux familles ne servent qu'à des agrégats (p50/p95, débit) : un p95
  // calculé sur 2 000 mesures vaut celui calculé sur 20 000.
  //
  // ⚠️ ON N'ÉCHANTILLONNE QUE LE 200, ET C'EST TOUT LE LOT. Le pilotage compte
  // l'ACTIVITÉ RÉELLE sur les codes d'écriture — `store.js` lit publications,
  // messages, commentaires, réactions et notifications comme
  // `type === "api" && http_status === 201`. Échantillonner les 2xx en bloc
  // aurait divisé par dix l'activité affichée à l'écran, sans une erreur :
  // 287 lignes en 201 et 42 en 204 sur sept jours, le prix de les garder
  // TOUTES est nul, le prix de les perdre est un tableau de bord qui ment.
  // Les échecs (0, 4xx, 5xx) sont gardés entiers pour la même raison, et parce
  // que `CRITICAL_TYPE` ne couvre pas `api` — un 401 est un `api`, pas un
  // `error`.
  //
  // ⚠️ LA LIGNE GARDÉE PORTE SON POIDS (`meta.ech`). Sans lui, le pilotage
  // verrait les succès divisés par dix et les échecs entiers : le TAUX D'ERREUR
  // afficherait dix fois la réalité et déclencherait de fausses alertes. Le
  // poids est lu par `poidsEvenement` (dashboard/server/store.js) — les deux
  // moitiés de ce correctif ne valent QUE l'une avec l'autre.
  //
  // ⚠️ EFFET DE BORD VOULU, À CONNAÎTRE : une ligne écartée par l'échantillon
  // sort AVANT `overCap()` et ne consomme donc plus de place dans le plafond par
  // minute (`CAP_PER_MIN`). Sous une rafale, ce sont désormais les `action`, les
  // `session` et les erreurs qui occupent ce plafond plutôt que 20 000 lectures
  // en 200 — c'est le sens qu'on veut, mais c'est bien un changement de
  // comportement, pas seulement un changement de volume.
  var ECH_API_200 = 0.1;   // 1 lecture réussie sur 10

  // ⚠️ `perf` N'EST PAS ÉCHANTILLONNÉ, ET LE PREMIER JET DE CE LOT LE FAISAIT —
  // c'est le banc `perf-ios.spec.js` ⑧ qui l'a arrêté, pas la relecture.
  // MESURÉ sur 7 jours : les 9 867 lignes `perf` ne sont PAS des mesures brutes.
  // 38 % sont des `ios_stat_*`, c'est-à-dire **déjà des agrégats** — une ligne
  // par instantané, portant p50/p95/p99 et `n` dans `meta`. Échantillonner un
  // agrégat n'a aucun sens : on ne résume pas un résumé, on le PERD, et une
  // moyenne de p95 tirés au sort ne vaut rien. Le reste est un RECENSEMENT :
  // `page_load` (20 %) et `ios_context` (8 %) sont émis une fois par session.
  // Au total ~4 lignes par session — ce n'était jamais le volume, contrairement
  // à ce que le lot avait écrit en rangeant `perf` avec les lectures `api`.
  // La seule famille qui soit réellement du volume répétitif est `api` en 200.
  // ⚠️ « ~4 LIGNES PAR SESSION » ÉTAIT FAUX, ET LA RÈGLE RESTE JUSTE (2026-11-20).
  // Remesuré sur 72 h : `perf` = 77 % des lignes, dont 83 % d'instantanés
  // `ios_stat_*` « periodic » — l'agrégat CUMULÉ de chaque métrique réémis
  // toutes les 3 min, même inchangé, même onglet masqué (`ios_stat_gate_ready` :
  // 1 218 lignes pour 66 sessions, la valeur n'étant mesurée qu'une fois). Le
  // volume ne venait pas de l'absence d'échantillonnage mais des RÉÉMISSIONS :
  // c'est à la source qu'on le coupe (`snapshot`, js/perf-ios.js — une métrique
  // ne repart que si son `n` a bougé, pas de photo périodique onglet masqué ni
  // sous délestage), sans jamais tirer au sort un agrégat.
  var ECH_PERF = 1;        // recensement et agrégats : on garde TOUT

  // Rend la probabilité de GARDER l'événement. Fonction pure : c'est elle que
  // le banc unitaire éprouve, jamais `track` (qui touche la file et le réseau).
  function tauxEchantillon(type, action, fields) {
    if (CRITICAL_TYPE[type]) return 1;
    // ⚠️ UN APPEL LENT EST UN SIGNAL, MÊME EN 200 — et le premier jet le jetait
    // comme du bruit (relevé par `audit-passio`). Le hook `fetch` pose
    // `status: "slow"` / `severity: "warn"` dès 1,5 s AVEC un code 200, et le
    // pilotage n'arme son alerte « Lenteur » qu'à partir de N appels lents
    // (`evaluerLenteur`, alerts.js) : à un sur dix, il aurait fallu dix fois plus
    // de lenteurs RÉELLES pour que l'alerte se déclenche. Un 200 à six secondes
    // est très exactement ce qu'on cherche à voir.
    // Cette garde vient AVANT le test du code HTTP : c'est l'état de l'appel qui
    // décide, pas son statut seul.
    if (fields && (fields.status === "slow" || fields.severity === "warn" || fields.severity === "error")) return 1;
    // ⚠️ UNE LIGNE QUI PORTE UN `correlation_id` EST UNE PREUVE INDIVIDUELLE,
    // PAS UN AGRÉGAT — et c'est le seul endroit où un `api` en 200 ne se résume
    // pas. `dashboard/server/traces.js` reconstitue un flow (clic → gestionnaire
    // → requête → confirmation) et son `_setStep` laisse le DERNIER écrivain
    // fixer l'étape `request`. Échantillonnés, les 200 rapides disparaissent 9
    // fois sur 10 et la population survivante penche vers les lignes lentes :
    // mesuré sur un flow réel de production (`fl_mu04au5u-…`, action `cint`), les
    // événements 3, 4 et 5 sautent, le n° 2 — le seul `slow` — devient le
    // dernier, le verdict passe de `success` à `slow`, et `alerts.js` lève un
    // « Action anormalement lente » sur une action qui a parfaitement abouti.
    // Pire cas voisin : un flow dont la seule requête serait un 200 perdrait son
    // étape `request` et serait classé `dead_click` — alerte `high` « Clic sans
    // effet ». Le coût de cette garde est nul : 18 lignes corrélées en 30 jours.
    if (fields && fields.correlation_id != null && fields.correlation_id !== "") return 1;
    if (type === "api") {
      // `http_status` absent = requête qui n'a jamais abouti → c'est un signal.
      var st = fields && typeof fields.http_status === "number" ? fields.http_status : null;
      return st === 200 ? ECH_API_200 : 1;
    }
    if (type === "perf") return ECH_PERF;   // = 1, voir ci-dessus
    if (action != null && SAMPLE[action] != null) return SAMPLE[action];
    if (SAMPLE[type] != null) return SAMPLE[type];
    return 1;
  }
  // Types JAMAIS échantillonnés ni plafonnés : ce sont EXACTEMENT les signaux de
  // problème qu'on ne veut pas rater (une erreur / une coupure réseau doit
  // toujours remonter, même si l'appareil a déjà atteint le plafond/minute).
  // « link » inclus : une création/partage/ouverture de lien est un signal rare et
  // précieux (funnel du centre de pilotage) — jamais échantillonné ni plafonné.
  // « flow » et « rt_recv » ajoutés le 2026-09-18 (LOT E) : ce sont les preuves
  // de la chaîne de validation du pilotage (handler → requête → enregistré →
  // livré). Plafonnés, une rafale de clics/perf pouvait laisser passer le
  // `start` et jeter son `step`/`end` → verdict « clic mort » ou « non
  // confirmé » FABRIQUÉ par le plafond, pas par l'app. Volume faible par
  // nature (un flow = 2 à 3 événements par action métier), donc sans risque.
  var CRITICAL_TYPE = { error: 1, connectivity: 1, link: 1, flow: 1, rt_recv: 1 };

  // ─── PRIORITÉ DANS LA FILE (2026-11-20, audit « 100 000 », AFF-02 / CLIC-04) ──
  // Un signal de panne passe AVANT le reste à DEUX endroits où il était traité
  // comme le reste : le débordement de la file (300) et la composition du lot.
  // MESURÉ sur 72 h de production : 77 % des lignes sont des `perf`, et le
  // serveur refuse un lot ENTIER en 429 dès qu'un réservoir est plein — la file
  // jetait alors « les plus anciens » quel que soit leur type, et le lot suivant
  // repartait dans l'ordre d'arrivée : sous la pointe, une erreur ou la fin d'un
  // flow attendait derrière soixante photos de performance, ou disparaissait
  // avec elles. Exactement au moment où la Sentinelle et la veille en ont besoin.
  // Prioritaire = type critique (jamais échantillonné) OU gravité ≥ avertissement
  // (un appel lent, un clic lent, un refus) : ce sont les lignes qui disent
  // qu'un utilisateur souffre. L'ordre RELATIF de chaque classe est conservé —
  // les étapes d'un même flow (toutes `flow`) restent dans leur ordre.
  // ⚠️ UNE LIGNE CORRÉLÉE VOYAGE AVEC SON FLOW (contre-revue du 20/11, S1). La
  // requête `api` qui porte un `correlation_id` est l'étape « request » du flow
  // (`tauxEchantillon` la garde entière pour cela). Non prioritaire, elle partait
  // un lot après le `start`, ou tombait la première au débordement — et
  // `dashboard/server/traces.js` lit un flow sans requête ni confirmation comme
  // un « clic sans effet ». Avant ce lot, le début et sa requête vieillissaient
  // et tombaient ensemble : la priorité ne doit pas les séparer.
  function _estPrioritaire(ev) {
    if (!ev) return false;
    if (CRITICAL_TYPE[ev.type]) return true;
    if (ev.correlation_id != null && ev.correlation_id !== "") return true;
    var g = ev.severity;
    return g === "warn" || g === "error" || g === "critical";
  }
  // Ramène une file à `max` en jetant d'abord les plus anciens NON prioritaires ;
  // si tout est prioritaire, les plus anciens tout court (comportement d'avant).
  function _bornerFile(q, max) {
    var exces = q.length - max;
    if (exces <= 0) return q;
    var garde = [];
    for (var i = 0; i < q.length; i++) {
      if (exces > 0 && !_estPrioritaire(q[i])) { exces--; continue; }
      garde.push(q[i]);
    }
    if (exces > 0) garde.splice(0, exces);
    return garde;
  }
  // Poids d'un événement dans le corps d'un envoi, en octets (majorant : on
  // compte 3 octets pour tout caractère hors ASCII, le pire cas en UTF-8).
  // `KEEPALIVE_OCTETS_MAX` : ce que la télémétrie s'autorise EN VOL en keepalive,
  // tous envois confondus — ce qu'un envoi de fermeture pesait déjà avant la
  // priorité (vingt lignes ordinaires ≈ 12 Ko), avec une marge. Voir `flush`.
  var KEEPALIVE_OCTETS_MAX = 16000;
  function _poids(ev) {
    var s = "";
    try { s = JSON.stringify(ev) || ""; } catch (e) { return KEEPALIVE_OCTETS_MAX; }
    var n = s.length;
    for (var i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) n += 2;
    return n;
  }
  // Les envois keepalive encore en vol, avec leur poids. Un envoi sans réponse
  // au bout de `EN_VOL_MAX_MS` n'est plus compté — même borne que `enVol`,
  // même raison : une requête perdue ne doit pas bloquer la suite pour toujours.
  var keepaliveVols = [];
  function _poidsKeepaliveEnVol() {
    var t = Date.now(), somme = 0;
    keepaliveVols = keepaliveVols.filter(function (v) { return v.poids > 0 && t - v.t <= EN_VOL_MAX_MS; });
    for (var i = 0; i < keepaliveVols.length; i++) somme += keepaliveVols[i].poids;
    return somme;
  }

  // ─── File + envoi ──────────────────────────────────────────────────────────
  var queue = [];
  var MAX_QUEUE = 300;
  var flushTimer = null;
  var retryTimer = null;
  var sending = false;          // un envoi réseau est en cours
  var sendFailures = 0;         // échecs INEXPLIQUÉS consécutifs (appareil injoignable)
  var softFailures = 0;         // échecs EXPLIQUÉS consécutifs — page qui se ferme,
                                // onglet masqué, navigateur qui se déclare hors ligne.
                                // Ils règlent le backoff ; ils ne lèvent PAS d'alarme.
  var authRetries = 0;          // rejets d'auth CONSÉCUTIFS (token expiré, ≠ coupure)
  var limite = false;           // débit refusé (429) : une seule trace par épisode
  var derniereLimite = 0;       // instant (ms) du dernier refus de débit reçu par CET appareil
  // Mémoire d'un refus de débit : pendant ce délai, l'appareil se sait « sous
  // pression » et les familles qui peuvent attendre se taisent (`sousPression`).
  var PRESSION_MEMOIRE_MS = 600000;
  var limiteJusqua = 0;         // … et rien ne repart avant cet instant (ms), quel que soit l'appelant
  var AUTH_MAX_RETRIES = 6;     // grâce (~30 s) laissée au SDK pour rafraîchir le token
  var offlineSince = 0;         // ms epoch du passage hors-ligne (0 = en ligne)
  var offlineParEchec = false;  // `offlineSince` posé par un échec d'envoi (pas par l'événement `offline`)
  var verdictTimer = null;      // premier échec inexpliqué : verdict DIFFÉRÉ (voir onSendFailure)
  var verdictRendu = false;     // vrai une fois la série jugée inexpliquée : les seuils 3 / ×10 reprennent
  var VERDICT_DELAY = 4000;     // > premier réessai (3 s) : un succès entre-temps annule l'alarme
  var unloading = false;        // vrai entre `pagehide` et un éventuel `pageshow` :
                                // le navigateur annule alors les requêtes en vol
  var BACKLOG_KEY = "passio_tel_backlog";  // file persistée (survit reload/coupure)
  // ⚠️ CE QUI EST PARTI ET ATTEND SON VERDICT (2026-10-11). `event_id` → jeton
  // de l'envoi qui le porte. Mesuré en production sur 30 jours : 718 lignes sur
  // 3 949 (18 %) étaient la COPIE d'un événement déjà reçu, et 602 d'entre elles
  // arrivaient moins de 5 s après l'original. Cause : le chemin `keepalive`
  // (onglet masqué, `pagehide`) ignore `sending` et reprenait la TÊTE de la file
  // — c'est-à-dire exactement les événements déjà en vol — puis chaque succès
  // retirait `batch.length` événements de la tête : le second retrait jetait
  // des événements JAMAIS envoyés. Deux défauts pour un : des doublons qui
  // gonflent tout comptage, et des pertes qui ne laissent aucune trace.
  var enVol = Object.create(null);
  var envoiSeq = 0;

  // Persiste la file : si l'appareil est en coupure et que l'onglet se ferme,
  // les événements (dont les erreurs de connexion) sont rejoués au prochain
  // chargement → l'incident devient VISIBLE au lieu d'être perdu.
  function persistBacklog() {
    try { localStorage.setItem(BACKLOG_KEY, JSON.stringify(queue.slice(-MAX_QUEUE))); } catch (e) {}
  }
  function loadBacklog() {
    try {
      var raw = localStorage.getItem(BACKLOG_KEY);
      if (!raw) return;
      var arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) queue = _bornerFile(arr.concat(queue), MAX_QUEUE);
    } catch (e) {}
  }

  // La policy d'insertion est : user_id IS NULL OR user_id = auth.uid()::text.
  // Or `window.MY_UID` ne contient PAS toujours un identifiant d'authentification :
  // avant toute connexion, l'app s'en forge un localement (« u_ » + aléatoire,
  // getMyUserId dans app-08, puis emoji-misc 100 ms après le chargement). Un tel
  // identifiant n'est ni NULL ni auth.uid() : il ne satisfera JAMAIS la policy.
  //
  // Mesuré le 2026-08-15 sur un navigateur vierge (tests/e2e/telemetrie-preauth) :
  // 20 envois, 20 × HTTP 401. Et comme un lot part en UN SEUL insert multi-lignes,
  // le compagnon légitime `user_id: null` du même lot mourait avec lui — y compris
  // l'alarme `server_reject`, qui portait elle aussi l'identité fabriquée et se
  // faisait donc rejeter par la cause exacte qu'elle signalait.
  //
  // On ne transmet donc que ce qui PEUT satisfaire la policy : un UUID d'auth.
  // Tout le reste part à NULL — valeur explicitement tolérée. L'événement survit,
  // rattachable par appareil et par session, au lieu d'être détruit avec ses voisins.
  var UUID_AUTH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function authUserId() {
    var id = window.MY_UID;
    return (typeof id === "string" && UUID_AUTH.test(id)) ? id : null;
  }

  function currentUser() {
    var id = authUserId();
    var label = null;
    try {
      // pseudo public affichable, jamais l'e-mail
      if (window.state && state.user) {
        var g = state.user.general || {};
        label = g.username || state.user.name || null;
      }
    } catch (e) {}
    return { id: id, label: label ? redactString(label).slice(0, 40) : null };
  }
  function currentScreen() {
    try {
      var el = document.querySelector(".screen.active");
      if (el && el.id) return el.id.replace(/^screen-/, "");
    } catch (e) {}
    return window._telScreen || null;
  }

  function enqueue(ev) {
    queue.push(ev);
    if (queue.length > MAX_QUEUE) queue = _bornerFile(queue, MAX_QUEUE);
    persistBacklog();                      // durable : rien n'est perdu même en coupure
    // Un réessai armé = envoi en backoff après échec. Sans cette garde, l'événement
    // émis PAR un échec relançait immédiatement un envoi, qui échouait de nouveau :
    // l'alarme se nourrissait d'elle-même (#1 puis #3 en quelques millisecondes,
    // donc gravité « error », sur un appareil parfaitement en ligne).
    if (retryTimer) return;
    if (queue.length >= 12) flush();
    else if (!flushTimer) flushTimer = setTimeout(flushDiffere, 3000);
  }
  // Le minuteur de lot a pu s'armer pendant qu'un envoi était EN VOL, donc avant
  // que son échec arme le réessai : sans cette garde, il repartait au milieu du
  // backoff (mesuré : 3 s puis 20 ms au lieu de 3 s puis 6 s, 5 fois sur 8). Le
  // réessai emporte la file, rien n'est perdu.
  function flushDiffere() {
    flushTimer = null;
    if (!retryTimer) flush();
  }

  // Config d'envoi (URL + clé anon) exposée par app-08 ; runtime, pas au load.
  function supaCfg() { return window.PASSIO_SUPABASE || null; }

  // Session persistée par le SDK Supabase dans localStorage (lue SANS dépendre du
  // SDK — telemetry.js reste autonome). Gère le format v2 (champs à plat) et v1
  // (imbriqué dans currentSession).
  function readStoredSession(cfg) {
    try {
      var ref = (String(cfg.url).match(/https?:\/\/([^.]+)\./) || [])[1];
      var raw = ref && localStorage.getItem("sb-" + ref + "-auth-token");
      if (!raw) return null;
      var j = JSON.parse(raw);
      var s = (j && j.currentSession) ? j.currentSession : j;   // v1 vs v2
      if (s && s.access_token) return s;
    } catch (e) {}
    return null;
  }

  // Nudge non bloquant : demande au SDK (s'il est chargé) de rafraîchir la session.
  // getSession() est dédupliqué par le verrou interne du SDK → aucun double refresh
  // même si son timer d'auto-refresh tourne déjà. Anti-rafale 15 s. Effet : au
  // prochain essai d'envoi, localStorage portera un access_token frais.
  var _lastRefreshNudge = 0;
  function nudgeSessionRefresh() {
    var now = Date.now();
    if (now - _lastRefreshNudge < 15000) return;
    _lastRefreshNudge = now;
    try {
      var sb = window.supa;
      if (sb && sb.auth && typeof sb.auth.getSession === "function") {
        var p = sb.auth.getSession();
        if (p && typeof p.then === "function") p.then(function () {}, function () {});
      }
    } catch (e) {}
  }

  // Jeton d'accès pour la RLS `user_id = auth.uid()` (compte connecté).
  // ⚠️ Un onglet resté en arrière-plan peut porter un token EXPIRÉ dans localStorage
  // tant que le SDK ne l'a pas rafraîchi → PostgREST renverrait 401 (JWT invalide)
  // et le lot serait rejeté. On DÉTECTE l'expiration pour demander au SDK un refresh
  // immédiat (le prochain essai relira un token frais). On renvoie tout de même le
  // token courant : un repli sur la clé anon échouerait de toute façon (event.user_id
  // non-null ≠ auth.uid() NULL sous la policy « user_id IS NULL OR user_id=auth.uid() »).
  //
  // ⚠️ MAIS ON N'ENVOIE UN JETON DE SESSION QUE SI L'APPLICATION RÉPOND DE CE
  // COMPTE (`authUserId()` non nul) — mesuré le 2026-09-16 : un appareil SANS
  // compte (toutes ses lignes en `user_id` NULL, « 0 utilisateur » au pilotage)
  // portait encore un `sb-<ref>-auth-token` périmé — déconnexion restée hors
  // ligne, session révoquée — que le SDK ne rafraîchira jamais. Chaque lot
  // partait avec ce jeton mort : 401 × 6, puis lot JETÉ, quatre fois de suite.
  // Or `flush` désattribue déjà toute ligne dont l'identité n'est pas celle que
  // l'app reconnaît : sous `authUserId()` nul le lot est ENTIÈREMENT à NULL, la
  // clé anon suffit — et c'est la seule identité que le serveur acceptera.
  // Même repli quand un jeton porté par un vrai compte reste refusé après la
  // grâce (voir `onAuthReject`) : ce jeton-là est mémorisé (`jetonRefuse`) et
  // écarté tant qu'il n'a pas CHANGÉ — sinon chaque lot suivant repaierait six
  // essais et ~30 s avant de partir. Dès que le SDK en écrit un autre, on
  // retente l'attribution.
  var jetonRefuse = null;
  function authToken(cfg) {
    if (!authUserId()) return cfg.anon;
    var s = readStoredSession(cfg);
    if (!s) return cfg.anon;                    // pré-auth : insert user_id NULL toléré
    if (jetonRefuse && s.access_token === jetonRefuse) return cfg.anon;
    var expMs = (typeof s.expires_at === "number") ? s.expires_at * 1000 : 0;
    if (expMs && Date.now() >= expMs - 10000) nudgeSessionRefresh();  // marge d'horloge 10 s
    return s.access_token || cfg.anon;
  }

  // Envoi d'un lot par POST REST direct + keepalive (survit à la fermeture de
  // l'onglet, contrairement au client SDK). La file n'est vidée qu'en cas de
  // succès → une coupure garde les événements pour un rejeu ultérieur.
  // ⚠️ UN ÉVÉNEMENT EN VOL NE REPART PAS — avec UNE exception, et elle est
  // voulue. Au `pagehide`, le navigateur ANNULE une requête ordinaire en vol
  // (seul `keepalive` survit au déchargement) : ses événements sont alors
  // doublés en keepalive, sinon une visite qui se termine perdrait ses derniers
  // gestes — précisément ceux d'un visiteur qui ne revient pas. Onglet
  // seulement MASQUÉ, la requête ordinaire continue : rien n'est doublé.
  // Un événement parti en keepalive n'est JAMAIS redoublé (il survit).
  // ⚠️ ET UN VERDICT QUI N'ARRIVE JAMAIS NE BLOQUE RIEN : une page restaurée du
  // cache aller-retour (bfcache) peut ne jamais voir se régler la promesse d'un
  // keepalive parti au `pagehide`. Passé EN_VOL_MAX_MS, l'événement redevient
  // envoyable — un doublon tardif vaut mieux qu'un événement figé pour la vie
  // de l'onglet.
  var EN_VOL_MAX_MS = 60000;
  function _peutPartir(ev, keepalive) {
    var j = ev && ev.event_id ? enVol[ev.event_id] : null;
    if (!j) return true;
    if (Date.now() - j.t > EN_VOL_MAX_MS) { delete enVol[ev.event_id]; return true; }
    return !!(keepalive && unloading && !j.keepalive);
  }
  // Retire de la file les événements DE CE LOT, par identité — jamais « les n
  // premiers » : deux envois peuvent se chevaucher, et la tête de la file n'est
  // plus forcément ce qui vient de partir.
  function _retirerDeLaFile(lot) {
    if (!lot || !lot.length) return;
    var ids = Object.create(null), refs = [];
    lot.forEach(function (ev) {
      if (ev && ev.event_id) ids[ev.event_id] = 1; else refs.push(ev);
    });
    queue = queue.filter(function (ev) {
      if (ev && ev.event_id) return !ids[ev.event_id];
      return refs.indexOf(ev) === -1;
    });
  }
  // Rend la main sur les événements d'un envoi réglé (succès, refus ou panne) —
  // seulement ceux que CET envoi porte encore : au `pagehide`, un keepalive a pu
  // reprendre un événement d'une requête ordinaire, et c'est alors lui qui en
  // répond.
  function _liberer(jeton, lot) {
    (lot || []).forEach(function (ev) {
      if (ev && ev.event_id && enVol[ev.event_id] === jeton) delete enVol[ev.event_id];
    });
    if (jeton) jeton.poids = 0;            // rend son poids au budget keepalive
  }

  function flush(opts) {
    opts = opts || {};
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (!queue.length) return;
    // Débit refusé (429) : AUCUN appelant ne fait repartir un lot avant la
    // minute suivante — erreurs, liens, boucle de démarrage, `pagehide`
    // appellent flush() directement, sans passer par le minuteur. La file est
    // persistée : la fermeture la rejouera au prochain chargement.
    // Une attente ne dure jamais plus de 71 s : au-delà, l'horloge a reculé
    // (heure changée à la main, correction réseau) et l'attente serait celle du
    // recul — la télémétrie se tairait d'autant.
    if (limiteJusqua && limiteJusqua - Date.now() > 72000) limiteJusqua = 0;
    if (limiteJusqua && Date.now() < limiteJusqua) {
      // Un appelant a pu retirer le minuteur (retour au premier plan) : on le
      // réarme sur la fin de l'attente, pour que la file reparte seule.
      if (!retryTimer) retryTimer = setTimeout(function () { retryTimer = null; flush(); }, limiteJusqua - Date.now());
      return;
    }
    var cfg = supaCfg();
    if (!cfg) return;                      // config pas prête → file persistée, on réessaiera
    if (!opts.keepalive && sending) return;
    var max = opts.keepalive ? 20 : 60;    // keepalive : lots plus petits (limite 64 Ko)
    var batch = [];
    // Deux passes : les signaux de panne d'abord (`_estPrioritaire`), le reste
    // ensuite, chaque classe dans son ordre d'arrivée. Sous un refus 429, c'est
    // le PREMIER lot de la minute suivante qui passe : il porte désormais les
    // erreurs et les flows, pas soixante photos de performance.
    // ⚠️ EN KEEPALIVE, LA TÉLÉMÉTRIE SE BORNE AUSSI EN POIDS (`KEEPALIVE_OCTETS_MAX`).
    // Le navigateur plafonne à 64 Kio la SOMME des envois `keepalive` en vol, et
    // la sauvegarde d'état du compte part sur le même événement, juste après
    // (`supaSaveUserStateBeacon`, jusqu'à 60 Ko). Vingt lignes ordinaires pèsent
    // ≈ 12 Ko ; mais les prioritaires sont désormais en tête, et ce sont les plus
    // lourdes — mesuré le 20/11 : 1,2 à 1,8 Ko par erreur à pile pleine, 32 Ko
    // pour vingt. Sans borne, un orage d'erreurs à la fermeture faisait refuser
    // toute sauvegarde d'état de plus de ~32 Ko (rejouée au démarrage suivant,
    // mais c'est l'état du compte qui attend, pour de la télémétrie).
    // · Le budget est COMMUN aux envois keepalive en vol : deux `flush` partent
    //   sur un même passage en arrière-plan (celui-ci, puis la photo de
    //   js/perf-ios.js) — une borne par lot en laissait 31 Ko en vol.
    // · La composition S'ARRÊTE au premier événement qui ne tient pas : pas de
    //   plus léger qui double, ni de bruit qui comble devant une erreur — l'ordre
    //   reste celui de la file.
    // · Ce qui ne part pas reste dans la file persistée et repart au prochain
    //   envoi (événement suivant, retour au premier plan, démarrage suivant) :
    //   un succès keepalive n'enchaîne pas de lui-même. Le premier événement part
    //   toujours quand rien n'est en vol — jamais de blocage sur un seul trop gros.
    var poids = 0, plein = false;
    var dejaEnVol = opts.keepalive ? _poidsKeepaliveEnVol() : 0;
    var budget = KEEPALIVE_OCTETS_MAX - dejaEnVol;
    for (var passe = 0; passe < 2 && !plein && batch.length < max; passe++) {
      for (var qi = 0; qi < queue.length && batch.length < max; qi++) {
        if ((passe === 0) !== _estPrioritaire(queue[qi])) continue;
        if (!_peutPartir(queue[qi], !!opts.keepalive)) continue;
        if (opts.keepalive) {
          var p = _poids(queue[qi]);
          if ((batch.length || dejaEnVol > 0) && poids + p > budget) { plein = true; break; }
          poids += p;
        }
        batch.push(queue[qi]);
      }
    }
    if (!batch.length) return;
    // Le lot ORIGINAL (références de la file) : c'est lui qu'on retire au succès,
    // les copies désattribuées ci-dessous n'étant pas dans la file.
    var lot = batch;
    var envoi = { seq: ++envoiSeq, keepalive: !!opts.keepalive, t: Date.now(), poids: opts.keepalive ? poids : 0 };
    if (envoi.poids) keepaliveVols.push(envoi);
    lot.forEach(function (ev) { if (ev && ev.event_id) enVol[ev.event_id] = envoi; });
    // Un lot part en UN SEUL insert multi-lignes : une ligne refusée par la RLS
    // annule TOUTES les autres. Il suffit donc d'un événement dont l'identité ne
    // correspond plus à la session courante pour détruire ses 59 voisins légitimes.
    // Deux cas produisent ça : une identité fabriquée en pré-auth, et un backlog
    // estampillé sous un compte puis rejoué sous un autre (déconnexion, changement
    // de compte, expiration) — qu'aucun rafraîchissement de jeton ne réconciliera.
    // On désattribue plutôt que de perdre : NULL est explicitement toléré.
    // ⚠️ ET L'IDENTITÉ DES LIGNES SUIT LE JETON, JAMAIS L'INVERSE : sous la clé
    // anon (pas de compte reconnu, jeton retiré par le SDK, ou repli après la
    // grâce) `auth.uid()` est NULL, donc toute ligne portant un uuid ferait
    // refuser le lot entier. Le jeton se choisit d'abord, les lignes s'alignent.
    var jeton = authToken(cfg);
    var moi = (jeton === cfg.anon) ? null : authUserId();
    // La décision voyage AVEC la requête : deux envois peuvent être en vol (le
    // chemin `keepalive` ignore `sending`), et un rejet doit être jugé sur ce
    // que SON lot portait, jamais sur un drapeau global qui a pu changer.
    opts = { keepalive: !!opts.keepalive, viaAnon: jeton === cfg.anon, jeton: jeton, lot: lot, envoi: envoi };
    batch = batch.map(function (ev) {
      if (ev && ev.user_id != null && ev.user_id !== moi) {
        var copie = {}; for (var k in ev) if (Object.prototype.hasOwnProperty.call(ev, k)) copie[k] = ev[k];
        copie.user_id = null; copie.user_label = null;   // le pseudo suivrait l'identité qu'on vient de retirer
        return copie;
      }
      return ev;
    });
    if (!opts.keepalive) sending = true;
    var req;
    try {
      req = fetch(cfg.url + "/rest/v1/telemetry_events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.anon,
          Authorization: "Bearer " + jeton,
          Prefer: "return=minimal",
        },
        body: JSON.stringify(batch),
        keepalive: !!opts.keepalive,
      });
    } catch (e) { sending = false; _liberer(envoi, lot); onSendFailure(0, lot.length, opts); return; }
    req.then(function (res) {
      sending = false;
      _liberer(envoi, lot);
      if (res && res.ok) {
        _retirerDeLaFile(lot);             // retire CE qui est parti, par identité
        persistBacklog();
        onSendSuccess();
        if (queue.length && !opts.keepalive) flush();   // écoule le reste
      } else {
        onSendReject(res ? res.status : 0, lot.length, opts);
        if (res && res.status === 429 && typeof res.json === "function") {
          res.json().then(function (b) { ajusterAttente(parseInt(b && b.hint, 10)); }, function () {});
        }
      }
    }, function () { sending = false; _liberer(envoi, lot); onSendFailure(0, lot.length, opts); });
  }

  // Réponse serveur non-OK : distingue un REJET définitif (RLS/validation 4xx →
  // le lot ne passera jamais, on le retire pour ne pas bloquer la file) d'une
  // panne temporaire (réseau/5xx → on garde et on réessaie en backoff).
  function onSendReject(status, n, opts) {
    // 401/403 = quasi toujours un JWT expiré / en cours de rafraîchissement (timing
    // d'auth), PAS une donnée invalide NI une panne réseau : on GARDE le lot et on
    // réessaie APRÈS refresh du token — sans le compter comme une coupure (aucun
    // événement offline/recovered parasite pour un simple retour d'arrière-plan).
    if (status === 401 || status === 403) { onAuthReject(status, n, opts); return; }
    if (status === 429) { onThrottle(n, opts); return; }
    var permanent = status >= 400 && status < 500 && status !== 408 && status !== 429;
    if (permanent) {
      _retirerDeLaFile(opts.lot); persistBacklog();
      track("connectivity", "server_reject", {
        severity: "warn", status: "error", http_status: status,
        message: "Lot de télémétrie rejeté par le serveur (HTTP " + status + ")",
        meta: { dropped: n },
      });
      if (queue.length && !opts.keepalive) flush();
      return;
    }
    onSendFailure(status, n, opts);
  }

  // 429 = débit refusé (`trg_debit_lot` en base répond PT429 — un réservoir ou
  // le plafond de ce compte est plein pour la minute — ou la passerelle). Ni un
  // rejet ni une panne : le lot RESTE en file et repart à la minute suivante
  // (horloge locale, plus une gigue : les appareils refusés ne reviennent pas
  // ensemble). Aucun compteur de connectivité ne bouge — sinon « appareil
  // peut-être hors ligne » sur un appareil joignable. Avant (2026-10-16), le
  // refus était un 400 : lot jeté, `server_reject` émis et renvoyé aussitôt,
  // refusé à son tour — une boucle au rythme du réseau jusqu'à la minute
  // suivante. Une seule trace `connectivity/throttled` par épisode.
  function onThrottle(n, opts) {
    sending = false;
    persistBacklog();
    // Le serveur a répondu : un échec réseau précédent en attente de verdict
    // était passager — on le solde comme le ferait un succès (sinon « appareil
    // peut-être hors ligne » sur un appareil joignable, contre-revue du 19/10).
    if (verdictTimer) { clearTimeout(verdictTimer); verdictTimer = null; requalifierEnSoft(); }
    var attente = (61 - new Date().getSeconds()) * 1000 + Math.floor(Math.random() * 10000);
    limiteJusqua = Date.now() + attente;
    derniereLimite = Date.now();
    if (unloading) return;                 // plus de page : rejoué au prochain chargement
    armerAttente();
    if (!limite) {
      limite = true;
      track("connectivity", "throttled", {
        severity: "info", status: "ok", http_status: 429,
        message: "Télémétrie limitée par le serveur : envoi repris à la minute suivante",
        meta: { garde: n, backlog: queue.length },
      });
    }
  }

  // L'indice du SERVEUR (`hint` de PT429 : secondes avant SA minute suivante)
  // l'emporte sur l'horloge locale quand il demande d'attendre plus longtemps :
  // un appareil en avance réessayait dans la même minute serveur et se faisait
  // refuser deux fois. Jamais au-delà de 61 s.
  function ajusterAttente(secondes) {
    if (!(secondes >= 1 && secondes <= 60) || !limiteJusqua) return;
    var serveur = Date.now() + (secondes + 1) * 1000 + Math.floor(Math.random() * 10000);
    if (serveur <= limiteJusqua) return;
    limiteJusqua = serveur;
    if (!unloading) armerAttente();
  }
  // Le minuteur d'abord : une trace émise ensuite passe par `enqueue`, qui
  // n'envoie rien tant qu'un réessai est armé.
  function armerAttente() {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { retryTimer = null; flush(); }, Math.max(0, limiteJusqua - Date.now()));
  }

  // Rejet d'AUTH (token périmé) : le SDK rafraîchit la session en tâche de fond (et
  // notre nudge l'a demandé). On relance un envoi en léger backoff, borné, SANS
  // toucher aux compteurs de connectivité. Au-delà de la grâce (session réellement
  // révoquée ?), le lot repart DÉSATTRIBUÉ sous la clé anon — « on désattribue
  // plutôt que de perdre », la règle de `flush` — et n'est jeté que si même
  // cette identité-là est refusée (clé anon invalide : le lot ne passera jamais).
  // ⚠️ Jeter était le comportement d'avant (2026-09-16 : 4 lots perdus sur un
  // appareil sans compte qui portait un jeton mort) ; un lot désattribué reste
  // rattachable par appareil et par session, ce que le pilotage exploite.
  function onAuthReject(status, n, opts) {
    sending = false;
    if (opts.viaAnon) {
      // Refusé SOUS LA CLÉ ANON, lignes toutes à NULL : ce lot ne passera
      // jamais, on le retire pour ne pas bloquer la file.
      authRetries = 0;
      _retirerDeLaFile(opts.lot); persistBacklog();
      track("connectivity", "server_reject", {
        severity: "warn", status: "error", http_status: status,
        message: "Lot de télémétrie rejeté sous la clé anon (HTTP " + status + ")",
        meta: { dropped: n },
      });
      if (queue.length && !opts.keepalive) flush();
      return;
    }
    nudgeSessionRefresh();
    if (authRetries >= AUTH_MAX_RETRIES) {
      authRetries = 0;
      jetonRefuse = opts.jeton || null;   // écarté tant que le SDK n'en écrit pas un autre
      track("connectivity", "auth_desattribue", {
        severity: "info", status: "ok", http_status: status,
        message: "Jeton de session refusé " + AUTH_MAX_RETRIES + " fois (HTTP " + status + ") : lot désattribué, envoyé sous la clé anon",
        meta: { desattribue: n },
      });
      persistBacklog();
      if (!opts.keepalive) flush();
      return;
    }
    authRetries++;
    persistBacklog();                     // le lot reste en file (rien de retiré)
    if (opts.keepalive) return;           // page en fermeture → rejoué au prochain load
    var delay = Math.min(15000, 1500 * authRetries);   // 1.5 s → 15 s
    if (!retryTimer) retryTimer = setTimeout(function () { retryTimer = null; flush(); }, delay);
  }

  // Contexte d'un échec d'envoi. Le navigateur ANNULE les requêtes en vol quand la
  // page part ou passe en arrière-plan : le lot meurt alors pour une raison CONNUE,
  // sur un appareil parfaitement joignable. Même distinction que le hook fetch plus
  // bas — « la requête a échoué » et « notre code a un défaut » ne sont pas la même
  // chose, et cette fonction-ci les confondait encore.
  // ⚠️ Rechargement DÉCIDÉ par l'application (déconnexion, session rétablie) :
  // `window._rechargementImminent`, posé par app-02 (`annoncerRechargement`) AVANT
  // `location.reload()`. Même preuve que `unloading`, mais disponible AVANT
  // `pagehide` — qu'iOS n'émet qu'APRÈS avoir coupé les requêtes en vol
  // (mesuré en production le 2026-09-18 : GET /posts en `error`, page « visible »).
  function rechargementImminent() {
    try { return window._rechargementImminent === true; } catch (e) { return false; }
  }
  function contexteEchec(opts) {
    var masquee = false, horsLigne = false;
    try { masquee = (typeof document !== "undefined" && document.visibilityState === "hidden"); } catch (e) {}
    try { horsLigne = (typeof navigator !== "undefined" && navigator.onLine === false); } catch (e) {}
    return { masquee: masquee, hors_ligne: horsLigne, fermeture: unloading || rechargementImminent() || !!(opts && opts.keepalive) };
  }

  // Backoff commun (3 s → 60 s) sur le TOTAL des échecs consécutifs, expliqués ou
  // non : on ne martèle ni un serveur ni une radio en difficulté.
  function armerReessai() {
    var essais = Math.max(1, sendFailures + softFailures);
    var delay = Math.min(60000, 3000 * Math.pow(2, Math.min(essais - 1, 5)));
    if (!retryTimer) retryTimer = setTimeout(function () { retryTimer = null; flush(); }, delay);
  }

  // Panne d'envoi (réseau/serveur). Le lot RESTE en file dans tous les cas : rien
  // n'est perdu, il repart au prochain essai ou au prochain chargement (backlog).
  // On ne lève une alarme que pour un échec INEXPLIQUÉ — page visible, navigateur
  // qui se déclare en ligne : celui-là, on ne sait pas l'expliquer, il doit remonter.
  function onSendFailure(httpStatus, n, opts) {
    sending = false;
    persistBacklog();
    var ctx = contexteEchec(opts);
    if (ctx.fermeture || ctx.masquee || ctx.hors_ligne) {
      // Cause connue. Le vrai hors-ligne a DÉJÀ son signal dédié
      // (connectivity/offline, émis par l'écouteur `offline`) ; inventer ici un
      // « appareil peut-être hors ligne » à chaque fermeture d'onglet remplissait
      // le centre de pilotage de faux problèmes — précisément l'écran qui sert à
      // voir les vrais.
      softFailures++;
      if (unloading) return;           // plus de page : aucun timer ne s'exécutera
      armerReessai();                  // onglet masqué / hors ligne : on réessaiera
      return;
    }
    sendFailures++;
    if (!offlineSince) { offlineSince = Date.now(); offlineParEchec = true; }
    // ⚠️ Un PREMIER échec « inexpliqué » ne prouve rien : iOS coupe les requêtes
    // en vol AVANT d'émettre `visibilitychange`/`pagehide` (mesuré en production
    // le 2026-09-19 : GET /passions, /events, /posts et le POST télémétrie tous en
    // `error` à la même seconde, page « visible » et en ligne, `hidden` 1 s après).
    // Le verdict est donc DIFFÉRÉ : si la page se masque/part d'ici là, ou si le
    // réessai passe, l'échec était expliqué et rien ne remonte. ⚠️ Et AUCUN seuil
    // ne court-circuite l'attente : une page bavarde (événements critiques, burst
    // de sortie) enchaîne plusieurs envois morts dans la même seconde — mesuré en
    // CI, 3 échecs avant que `hidden` n'arrive. Compter n'est pas juger.
    if (!verdictRendu) { differerVerdict(httpStatus); armerReessai(); return; }
    if (sendFailures === 3 || sendFailures % 10 === 0) alarmeEnvoi(httpStatus, "error");
    armerReessai();
  }

  function alarmeEnvoi(httpStatus, severity) {
    track("connectivity", "send_failed", {
      severity: severity, status: "error", http_status: httpStatus,
      message: "Échec d'envoi de la télémétrie #" + sendFailures + " (appareil peut-être hors ligne)",
      meta: { failed_sends: sendFailures, ignores: softFailures, online: navigator.onLine, backlog: queue.length },
    });
  }

  // L'échec initial est requalifié en échec EXPLIQUÉ : on le compte comme tel et
  // on efface la « coupure » qu'il avait ouverte (sinon `recovered` la signalerait).
  function requalifierEnSoft() {
    softFailures += sendFailures; sendFailures = 0;
    if (offlineParEchec) { offlineSince = 0; offlineParEchec = false; }
  }

  function differerVerdict(httpStatus) {
    if (verdictTimer) return;
    verdictTimer = setTimeout(function () {
      verdictTimer = null;
      if (!sendFailures) return;                 // déjà résolu (succès entre-temps)
      var ctx = contexteEchec();
      if (ctx.fermeture || ctx.masquee || ctx.hors_ligne) { requalifierEnSoft(); return; }
      verdictRendu = true;
      alarmeEnvoi(httpStatus, "warn");           // premier verdict = avertissement ; la persistance (seuils) escalade
    }, VERDICT_DELAY);
  }

  // Envoi réussi : si on sortait d'une série d'échecs, trace la RÉCUPÉRATION
  // (fenêtre de coupure) pour que l'incident soit visible dans le dashboard.
  function onSendSuccess() {
    // Succès AVANT le verdict : l'échec initial était transitoire, aucune alarme
    // n'a été émise, donc aucune « récupération » à annoncer non plus.
    if (verdictTimer) { clearTimeout(verdictTimer); verdictTimer = null; requalifierEnSoft(); }
    if (sendFailures >= 3 || offlineSince) {
      track("connectivity", "recovered", {
        severity: "warn", status: "ok",
        message: "Connexion rétablie après " + sendFailures + " échec(s) d'envoi",
        meta: { failed_sends: sendFailures, offline_ms: offlineSince ? Date.now() - offlineSince : null, backlog: queue.length },
      });
    }
    sendFailures = 0; softFailures = 0; offlineSince = 0; offlineParEchec = false; verdictRendu = false; authRetries = 0;
    // `jetonRefuse` n'est PAS relevé ici : il l'est par un jeton DIFFÉRENT dans
    // le stockage (voir `authToken`), pas par un succès obtenu sans lui.
    // Pendant une attente de débit, un succès ne peut venir que d'un envoi
    // parti AVANT le refus : il ne lève ni l'attente ni son minuteur (sinon un
    // lot repartait aussitôt dans la même minute, refusé à son tour).
    if (limiteJusqua && Date.now() < limiteJusqua) return;
    limite = false; limiteJusqua = 0;
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }

  // Rejoue le backlog persistant au boot, puis vide la file dès que la config
  // d'envoi est prête (app-08 pose window.PASSIO_SUPABASE en différé).
  // Respecte l'opt-out : si la télémétrie est désactivée, on purge le backlog
  // au lieu de le rejouer.
  // ⚠️ CETTE BOUCLE N'ATTEND QUE LA CONFIGURATION (2026-11-07). Elle rappelait
  // `flush()` toutes les 500 ms tant que la file n'était pas vide, jusqu'à 60 s,
  // sans égard pour `retryTimer` : le backoff d'`onAuthReject` (1,5 s → 9 s) et
  // celui d'`armerReessai` (3 s → 60 s) n'existaient pas pendant la première
  // minute d'une page. Mesuré : 7 refus du jeton en 2,5 s au lieu de ~32 s, puis
  // désattribution ; en production, aucun écart au-dessus de 726 ms entre deux
  // refus sur 7 jours. Le premier envoi suffit : un succès écoule le reste, un
  // refus ou une panne arment leur minuteur. Et un réessai déjà armé garde la main.
  if (ENABLED) {
    loadBacklog();
    (function waitCfg() {
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        if (supaCfg()) {
          clearInterval(iv);
          if (!retryTimer) flush();
          return;
        }
        if (tries > 120) clearInterval(iv);
      }, 500);
    })();
  } else {
    try { localStorage.removeItem(BACKLOG_KEY); } catch (e) {}
  }

  // ─── Lien d'arrivée : quel lien suivi a amené CET appareil (2026-10-04) ─────
  // `captureLinkOpen` le mémorise ; `linkSignup` le consomme quand un compte naît
  // ici. C'est la dernière marche de l'entonnoir du pilotage : partagé → ouvert
  // → COMPTE CRÉÉ. Clé d'APPAREIL (jamais dans ACCOUNT_SCOPED_KEYS : elle doit
  // survivre à la purge d'adoption), un identifiant de lien et une date, rien
  // d'autre — pas d'URL, pas de cible.
  var LIEN_ARRIVEE_KEY = "passio_lien_arrivee_v1";
  var LIEN_ARRIVEE_TTL_MS = 14 * 24 * 3600 * 1000;
  var LIEN_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  function lienArrivee() {
    try {
      var a = JSON.parse(localStorage.getItem(LIEN_ARRIVEE_KEY) || "null");
      if (!a || typeof a.lk !== "string" || !LIEN_ID_RE.test(a.lk) || !(a.at > 0)) return null;
      if (Date.now() - a.at > LIEN_ARRIVEE_TTL_MS) { localStorage.removeItem(LIEN_ARRIVEE_KEY); return null; }
      return a;
    } catch (e) { return null; }
  }
  function oublierLienArrivee() { try { localStorage.removeItem(LIEN_ARRIVEE_KEY); } catch (e) {} }

  // ─── Source d'arrivée (2026-11-01, onglet Croissance du pilotage) ──────────
  // D'où vient la visite : `utm_source` (forme bornée) d'une campagne, sinon le
  // site d'origine ramené à une FAMILLE d'une liste fermée — jamais une adresse,
  // jamais un chemin. Le PREMIER contact est gardé 30 jours (clé d'appareil,
  // comme le lien d'arrivée) : c'est lui qu'on attribue à l'inscription.
  // Agrégé en base chaque heure (migration_croissance_2026-11-01.sql).
  var ACQ_KEY = "passio_acq_v1";
  var ACQ_FAIT_KEY = "passio_acq_signale_v1";
  var ACQ_TTL_MS = 30 * 24 * 3600 * 1000;
  var ACQ_RE = /^[a-z0-9_-]{1,32}$/;
  var FAMILLES_REFERENT = [
    ["instagram", /(^|\.)instagram\.com$/], ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/],
    ["tiktok", /(^|\.)tiktok\.com$/], ["google", /(^|\.)google\.[a-z.]+$/], ["whatsapp", /(^|\.)(whatsapp\.com|wa\.me)$/],
    ["x", /(^|\.)(twitter\.com|x\.com|t\.co)$/], ["linkedin", /(^|\.)(linkedin\.com|lnkd\.in)$/],
    ["snapchat", /(^|\.)snapchat\.com$/], ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/], ["reddit", /(^|\.)reddit\.com$/],
  ];
  function sourceVisite() {
    var p = null;
    try { p = new URLSearchParams(location.search); } catch (e) {}
    var utm = p ? String(p.get("utm_source") || "").toLowerCase() : "";
    var camp = p ? String(p.get("utm_campaign") || "").toLowerCase() : "";
    var out = { src: null, camp: ACQ_RE.test(camp) ? camp : null };
    if (ACQ_RE.test(utm)) { out.src = utm; return out; }
    if (p && p.get("plk")) { out.src = "lien"; return out; }
    var hote = "";
    try { hote = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ""; } catch (e) {}
    if (!hote) { out.src = "direct"; return out; }
    if (hote === location.hostname) { out.src = "direct"; return out; }   // navigation interne
    out.src = "autre";
    for (var i = 0; i < FAMILLES_REFERENT.length; i++) if (FAMILLES_REFERENT[i][1].test(hote)) { out.src = FAMILLES_REFERENT[i][0]; break; }
    return out;
  }
  function premierContact(visite) {
    try {
      var a = JSON.parse(localStorage.getItem(ACQ_KEY) || "null");
      if (a && ACQ_RE.test(a.src || "") && a.at > 0 && Date.now() - a.at <= ACQ_TTL_MS) return a;
      if (!visite || !visite.src) return null;
      a = { src: visite.src, camp: visite.camp || null, at: Date.now() };
      localStorage.setItem(ACQ_KEY, JSON.stringify(a));
      return a;
    } catch (e) { return visite && visite.src ? visite : null; }
  }
  var VISITE = sourceVisite();
  premierContact(VISITE);

  // ─── MÉDIAS QUI NE S'AFFICHENT PAS (2026-11-21, audit de surveillance, T5) ──
  // Une photo ou une vidéo qui ne se charge pas ne laissait AUCUNE trace : les
  // `onerror` en ligne du produit masquent ou remplacent l'élément (un seul,
  // `imageFilIndisponible`, écrit « Image indisponible ») et se taisent tous.
  // Ici, chaque appareil COMPTE les emplacements de média affichés
  // et ceux qui échouent (écouteurs en capture sur `document`, section 8 plus
  // bas — aucun `onerror` n'est modifié), puis envoie UN bilan par période et
  // par famille EN ÉCHEC : `media` / `bilan`, meta `{famille, ko, vus, ko_av,
  // vus_av}`. Des nombres et un mot d'une liste fermée — jamais une adresse,
  // un hôte, un chemin ni un identifiant. Rien ne part sans échec.
  //   · `ko` / `vus` : emplacements en échec / affichés depuis le bilan
  //     précédent (un DELTA, jamais un cumul) ; `ko_av` / `vus_av` : leur part
  //     audio ou vidéo (distingue une panne de codec d'une panne de stockage).
  //     ⚠️ `vus` est un MINORANT (fenêtre de 60 s, images détachées avant la
  //     fin de leur chargement) : `ko / vus` n'est pas un taux d'échec.
  //   · `stockage` : chemin /storage/v1/ sur l'hôte EXACT du projet configuré.
  //     Tout autre `*.supabase.co` est `externe` : n'importe qui peut publier
  //     une image pointant vers un autre projet.
  //   · `demo` (/demo/ de la même origine), `app` (reste de la même origine),
  //     `local` (blob:, et data: pour l'audio et la vidéo), `externe` (le reste).
  // ⚠️ SEULES `stockage` ET `demo` PEUVENT ÊTRE « NOTABLES » (`warn`, donc
  // prioritaires et gardées 7 jours) : les trois autres sont bruyantes par
  // nature (hôtes tiers, adresse refusée par `safeUrlAttr`, vocal illisible).
  // Un notable reste soumis au plancher de période, au plafond client de
  // `track`, et — sous pression (429) — à UN SEUL envoi par session et par
  // famille : les suivants attendent comme le bruit de fond.
  // ⚠️ GIGUE : le premier délai et la période sont multipliés par un facteur
  // de 0,7 à 1,3 tiré UNE fois par session (`_mediaGigue`). Sans elle, toutes
  // les sessions touchées par la même panne émettaient à 22 s, 322 s, 622 s —
  // un pic contre le plafond serveur au pire moment.
  // ⚠️ CE SIGNAL DIT CE QU'UN APPAREIL A VU, PAS L'ÉTAT DU STOCKAGE : une
  // publication à image morte le fabrique chez tous ses lecteurs. Le lecteur
  // ne doit jamais sonner sans recoupement serveur (fiche du journal).
  var FAMILLES_MEDIA = ["stockage", "demo", "app", "local", "externe"];
  var FAMILLES_MEDIA_PANNE = { stockage: 1, demo: 1 };
  var MEDIA_VERDICT_MS = 2000;     // un échec n'est compté qu'après ce délai (iOS coupe AVANT d'annoncer l'arrière-plan)
  var MEDIA_PREMIER_MS = 20000;    // premier bilan : le temps que la rafale d'un écran se pose
  var MEDIA_PERIODE_MS = 300000;   // puis un bilan par période au plus (× le délestage)
  var MEDIA_AVANT_MS = 60000;      // fenêtre du dénominateur tant qu'aucun échec n'attend
  var MEDIA_SORTIE_MS = 30000;     // plancher court du bilan de sortie (allers-retours du cache aller-retour)
  var MEDIA_GIGUE = 0.3;           // ± 30 % sur le premier délai et sur la période
  var MEDIA_KO_NOTABLE = 3;
  var MEDIA_BORNE = 9999;
  var mediaCompte = {};            // famille → { ko, vus, ko_av, vus_av }
  var mediaDebut = Date.now();
  var mediaDernier = 0;            // dernier bilan PARTI
  var mediaSortie = 0;             // dernier bilan PARTI À LA SORTIE (`pagehide`) : seul repère du plancher court
  var mediaEssai = 0;              // dernier bilan périodique TENTÉ (parti ou retenu)
  var mediaTimer = null;
  var mediaAttente = 0;            // échecs dont le verdict (2 s) n'est pas encore rendu
  var mediaEpoque = 0;             // avance à chaque refus de la mesure : un verdict d'avant le refus ne compte plus
  var mediaGigue = 0;              // facteur de gigue de la session (0 = pas encore tiré)
  var mediaNotable = {};           // famille → 1 dès qu'un bilan notable est parti dans cette session
  var _mediaHote = null;           // { url, hote } : l'hôte du projet, relu si la configuration change

  function _mediaHoteProjet() {
    try {
      var cfg = supaCfg(), u = cfg && cfg.url;
      if (!u || typeof u !== "string") return null;
      if (!_mediaHote || _mediaHote.url !== u) _mediaHote = { url: u, hote: new URL(u).host.toLowerCase() };
      return _mediaHote.hote;
    } catch (e) { return null; }
  }
  // Pure : rend une famille de la liste fermée, ou `null` (pas un média à
  // compter). Ne garde et ne rend jamais l'adresse. Le schéma se lit sur les
  // cinq premiers caractères AVANT toute autre opération : une adresse `data:`
  // peut peser plusieurs Mo (les vocaux).
  function familleMedia(url) {
    if (typeof url !== "string" || !url) return null;
    var tete = url.slice(0, 5).toLowerCase();
    if (tete === "data:") return null;
    if (tete === "blob:") return "local";
    var u;
    try { u = new URL(url, location.href); } catch (e) { return "externe"; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "externe";
    var h = String(u.host || "").toLowerCase(), p = String(u.pathname || "");
    var projet = _mediaHoteProjet();
    if (projet && h === projet && p.indexOf("/storage/v1/") === 0) return "stockage";
    if (h !== String(location.host || "").toLowerCase()) return "externe";
    return p.indexOf("/demo/") === 0 ? "demo" : "app";
  }
  // L'élément d'un événement de ressource → { fam, av }, ou `null`. Ordre
  // mesuré (sondes Chrome du 21/11) : un `src` PRÉSENT et blanc d'abord —
  // `img.src` rend alors l'adresse de la PAGE, et une vidéo vidée par `src=""`
  // garde son ANCIENNE adresse dans `currentSrc` ; puis `currentSrc`, sinon
  // `src` (une <source> n'a pas de `currentSrc`). Une image `data:` n'est pas
  // un média (le pixel neutre) ; un audio ou une vidéo `data:` est `local`.
  function _mediaClasser(el) {
    try {
      var balise = el && el.tagName;
      if (balise !== "IMG" && balise !== "VIDEO" && balise !== "AUDIO" && balise !== "SOURCE") return null;
      var av = balise !== "IMG";
      var attr = el.getAttribute("src");
      if (attr != null && !/\S/.test(attr) && !el.getAttribute("srcset")) return null;
      var url = el.currentSrc || el.src;
      if (typeof url !== "string" || !url) return null;
      if (url.slice(0, 5).toLowerCase() === "data:") return av ? { fam: "local", av: true } : null;
      var fam = familleMedia(url);
      return fam ? { fam: fam, av: av } : null;
    } catch (e) { return null; }
  }
  function _mediaReste() {
    for (var i = 0; i < FAMILLES_MEDIA.length; i++) {
      var c = mediaCompte[FAMILLES_MEDIA[i]];
      if (c && c.ko > 0) return true;
    }
    return false;
  }
  // Dénominateur fenêtré : sans échec compté NI échec en attente de verdict,
  // les `vus` d'une longue session noieraient la première panne. Appelée à
  // chaque comptage ET à l'événement `error`, avant que l'échec n'attende :
  // un échec n'entre dans `mediaCompte` que 2 s plus tard, et sans
  // `mediaAttente` son propre verdict effaçait les affichages qui le
  // précédaient dès que la borne des 60 s tombait dans ces 2 s (vingt images
  // affichées + trois échecs = « ko 3 / vus 0 », un faux `warn`).
  function _mediaFenetre(t) {
    if (t - mediaDebut > MEDIA_AVANT_MS && !mediaAttente && !_mediaReste()) { mediaCompte = {}; mediaDebut = t; }
  }
  // ⚠️ Le refus de la mesure ne se juge PAS ici : les deux écouteurs sortent
  // en tête (`!ENABLED`) et un verdict d'avant le refus est périmé par
  // `mediaEpoque`. Tout nouvel appelant doit porter la même garde.
  function _mediaCompter(fam, av, echec) {
    if (FAMILLES_MEDIA.indexOf(fam) < 0) return;
    _mediaFenetre(Date.now());
    var c = mediaCompte[fam] || (mediaCompte[fam] = { ko: 0, vus: 0, ko_av: 0, vus_av: 0 });
    if (echec) { c.ko++; if (av) c.ko_av++; }
    else { c.vus++; if (av) c.vus_av++; }
  }
  // Le facteur de délestage se lit à l'ARMEMENT, jamais en cache (même forme
  // que `battementDelai`) : sous délestage, les répétitions s'espacent ; le
  // PREMIER bilan d'une session garde ses 20 s (× la gigue).
  function _mediaGigue() {
    if (!mediaGigue) mediaGigue = 1 - MEDIA_GIGUE + 2 * MEDIA_GIGUE * Math.random();
    return mediaGigue;
  }
  function _mediaPeriode() {
    var f = (typeof delestageFacteur === "function") ? delestageFacteur() : 1;
    return Math.round(MEDIA_PERIODE_MS * ((f === 2 || f === 4) ? f : 1) * _mediaGigue());
  }
  // Un bilan qui n'est pas notable est du bruit de fond : il attend sous
  // délestage ou sous pression (429). Sous pression, un notable n'attend que
  // si sa famille en a déjà envoyé un dans cette session.
  function _mediaDeleste() {
    try { return typeof delestageFacteur === "function" && delestageFacteur() > 1; } catch (e) { return false; }
  }
  function _mediaPression() {
    try { return !!Telemetry.sousPression(); } catch (e) { return false; }
  }
  function _mediaNombre(n) { return Math.min(MEDIA_BORNE, Math.max(0, n | 0)); }
  // Pose une ligne par famille EN ÉCHEC et remet les compteurs à zéro (delta).
  // `raison` : "periode" (minuteur), "masque" (arrière-plan), "sortie"
  // (`pagehide`). Rend le nombre de lignes.
  //   · plancher : la période depuis le dernier bilan parti ; à la sortie,
  //     `MEDIA_SORTIE_MS` depuis la dernière SORTIE seulement (`mediaSortie`).
  //     Une page qui entre et sort du cache aller-retour émettait une ligne
  //     par passage ; mais compté depuis N'IMPORTE QUEL bilan (période,
  //     masquage), ce plancher perdait les échecs d'après — panne du stockage
  //     comprise — quand la page se fermait moins de 30 s plus tard. Pas
  //     `e.persisted` : il est vrai à toute sortie éligible au cache, la
  //     première comprise, et ne distingue donc pas un aller-retour.
  //     Une horloge qui RECULE (`t` avant le repère) vaut plancher échu : sans
  //     cela la mesure se tait jusqu'à ce que l'horloge rattrape son retard.
  //   · à la sortie, rien n'attend (ni pression, ni famille qui a déjà parlé) :
  //     tout part — sauf le bruit de fond sous délestage, qui est JETÉ (la
  //     consigne est la sobriété, et il n'y aura pas de plus tard), et sauf
  //     une seconde sortie moins de 30 s après une première (plancher court).
  function _mediaBilan(raison) {
    var sortie = (raison === "sortie");
    var t = Date.now();
    var repere = sortie ? mediaSortie : mediaDernier;
    if (repere && t >= repere && t - repere < (sortie ? MEDIA_SORTIE_MS : _mediaPeriode())) return 0;
    if (raison === "periode") mediaEssai = t;
    var garde = {}, n = 0, jete = 0, deleste = null, pression = null;
    for (var i = 0; i < FAMILLES_MEDIA.length; i++) {
      var f = FAMILLES_MEDIA[i], c = mediaCompte[f];
      if (!c || !(c.ko > 0)) continue;
      var notable = FAMILLES_MEDIA_PANNE[f] === 1 && c.ko >= MEDIA_KO_NOTABLE && c.ko >= c.vus;
      if (!notable) {
        if (deleste === null) deleste = _mediaDeleste();
        if (sortie) {
          if (deleste) { jete++; continue; }
        } else {
          if (!deleste && pression === null) pression = _mediaPression();
          if (deleste || pression) { garde[f] = c; continue; }
        }
      } else if (!sortie && mediaNotable[f] === 1) {
        if (pression === null) pression = _mediaPression();
        if (pression) { garde[f] = c; continue; }
      }
      track("media", "bilan", {
        severity: notable ? "warn" : "info", status: "ok",
        meta: { famille: f, ko: _mediaNombre(c.ko), vus: _mediaNombre(c.vus), ko_av: _mediaNombre(c.ko_av), vus_av: _mediaNombre(c.vus_av) },
      });
      if (notable) mediaNotable[f] = 1;
      n++;
    }
    if (n || jete) { mediaCompte = garde; mediaDebut = t; }
    if (n) { mediaDernier = t; if (sortie) mediaSortie = t; }
    return n;
  }
  function _mediaArmer() {
    if (mediaTimer || !_mediaReste()) return;
    var ref = Math.max(mediaDernier, mediaEssai);
    var premier = Math.round(MEDIA_PREMIER_MS * _mediaGigue());
    var periode = _mediaPeriode();
    var delai = ref ? Math.max(premier, ref + periode - Date.now()) : premier;
    // Jamais plus d'une période : une horloge qui recule laissait un délai de
    // plusieurs jours (au-delà de 2^31 ms, `setTimeout` sonne tout de suite).
    delai = Math.min(delai, periode);
    mediaTimer = setTimeout(function () {
      mediaTimer = null;
      try { _mediaBilan("periode"); } catch (e) {}
      _mediaArmer();
    }, delai);
  }

  // ─── API publique ───────────────────────────────────────────────────────────
  function track(type, action, fields) {
    if (!ENABLED) return;
    fields = fields || {};
    var _taux = tauxEchantillon(type, action, fields);
    // DÉLESTAGE (2026-10-11, js/reglages-distants.js) : sous charge, une
    // famille DÉJÀ échantillonnée (les lectures `api` en 200) l'est 2 ou 4 fois
    // plus. Jamais une famille gardée entière (erreurs, échecs, lenteurs,
    // écritures, preuves de flow : `_taux === 1`) — et le poids `meta.ech`
    // suit, donc le pilotage compte juste.
    if (_taux < 1 && typeof delestageFacteur === "function") {
      var _fDel = delestageFacteur();
      if (_fDel === 2 || _fDel === 4) _taux = _taux / _fDel;
    }
    if (!CRITICAL_TYPE[type]) {            // erreurs & connexion : jamais filtrées
      if (_taux < 1 && Math.random() > _taux) return;
      if (overCap()) return;
    }
    var u = fields.sansCompte === true ? { id: null, label: null } : currentUser();
    var ev = {
      event_id: uid16(),
      client_ts: new Date().toISOString(),
      env: ENV,
      type: String(type || "action").slice(0, 24),
      action: action ? String(action).slice(0, 80) : null,
      screen: fields.screen || currentScreen(),
      status: fields.status || "ok",
      severity: fields.severity || "info",
      duration_ms: (typeof fields.duration_ms === "number") ? Math.round(fields.duration_ms) : null,
      user_id: u.id,
      user_label: u.label,
      session_id: SESSION_ID,
      device_id: DEVICE_ID,
      platform: PLATFORM,
      browser: BROWSER,
      app_version: APP_VERSION,
      screen_size: SCREEN_SIZE,
      connection: connectionType(),
      endpoint: fields.endpoint ? String(fields.endpoint).slice(0, 200) : null,
      http_status: (typeof fields.http_status === "number") ? fields.http_status : null,
      // ⚠️ Ce champ était le SEUL de cet objet à ne subir aucun traitement : ni
      // String(), ni redactString(), ni troncature — alors que ses voisins
      // immédiats ont les trois. Or il peut venir de l'extérieur : captureLinkOpen
      // y recopie le `?plk=` de l'URL. N'importe qui partageant un lien PASSIO
      // avec un marqueur fabriqué écrivait donc du texte libre, non borné, dans
      // la base. Vérifié en prod le 2026-08-15 : 310 valeurs, toutes au format
      // attendu, 28 caractères au plus — jamais exploité, mais trivial à faire.
      correlation_id: fields.correlation_id != null
        ? redactString(String(fields.correlation_id).slice(0, 64))
        : null,
      message: fields.message != null ? redactString(fields.message) : null,
      stack: fields.stack ? redactString(String(fields.stack).slice(0, 4000)) : null,
      // `mode` d'abord, puis les clés de l'appelant : un appelant qui pose sa
      // propre clé `mode` gagne — le filtre ne trie pas par origine.
      // `ech` = le poids de la ligne : 10 veut dire « celle-ci en représente 10 ».
      // Absent = poids 1. Estampillé ICI et pas dans `tauxEchantillon`, qui doit
      // rester pure. Clé volontairement courte et neutre : `DENY_KEY` (filtre
      // PII) écarte en silence toute clé contenant name/user/label/tel/code…
      // ⚠️ `ech` EST POSÉ EN DERNIER, donc il GAGNE sur une clé homonyme de
      // l'appelant. Placé avant, n'importe quel `meta: { ech: 1000 }` aurait
      // piloté un multiplicateur du tableau de bord depuis le client — et
      // `poidsEvenement` accepte jusqu'à 1000. Aucun appelant ne le fait
      // aujourd'hui ; c'est précisément pour que ça reste vrai.
      meta: scrubMeta(Object.assign(
        { mode: MODE },
        (fields.meta && typeof fields.meta === "object") ? fields.meta : {}
      )),
    };
    // ⚠️ `ech` EST POSÉ APRÈS `scrubMeta`, ET C'EST LA RAISON D'ÊTRE DE CES DEUX
    // LIGNES. Passé DANS l'objet nettoyé, il tombait sous le plafond de 30 clés
    // de `scrubMeta` (`Object.keys(obj).slice(0, 30)`) : un appelant à 29 clés ou
    // plus aurait fait partir une ligne échantillonnée SANS son poids, donc
    // sous-comptée dix fois au pilotage, en silence. Aucun appelant n'en approche
    // aujourd'hui — c'est précisément pour que ça reste sans conséquence.
    // Posé ici, il gagne aussi sur une clé homonyme de l'appelant : sans quoi un
    // `meta: { ech: 1000 }` piloterait un multiplicateur du tableau de bord
    // depuis le client (`poidsEvenement` accepte jusqu'à 1000).
    // ⚠️ ET IL EST RETIRÉ D'ABORD (audit du 2026-11-02) : « gagner » ne valait
    // que sur une ligne ÉCHANTILLONNÉE. Sur toute autre ligne — l'immense
    // majorité —, un `ech` de l'appelant traversait `scrubMeta` (clé hors de
    // DENY_KEY, valeur numérique acceptée) et partait tel quel : un poids de
    // 1000 forgé côté client, que `poidsEvenement` (dashboard) et `fluxHeures`
    // (veille) auraient multiplié. Seul CE fichier pose `ech`, jamais un appelant.
    if (ev.meta && typeof ev.meta === "object" && Object.prototype.hasOwnProperty.call(ev.meta, "ech")) delete ev.meta.ech;
    if (_taux < 1) { if (!ev.meta || typeof ev.meta !== "object") ev.meta = {}; ev.meta.ech = Math.round(1 / _taux); }
    // `trafic` : même règle que `ech`, posé APRÈS le filtre — il échappe au
    // plafond de 30 clés, et seul ce fichier le décide. Un appelant ne peut ni
    // l'effacer sur un robot, ni le fabriquer sur un visiteur (où il est retiré) :
    // c'est lui qui fait sortir un appareil des chiffres d'audience du pilotage.
    if (TRAFIC) { if (!ev.meta || typeof ev.meta !== "object") ev.meta = {}; ev.meta.trafic = TRAFIC; }
    else if (ev.meta && typeof ev.meta === "object" && Object.prototype.hasOwnProperty.call(ev.meta, "trafic")) delete ev.meta.trafic;
    // LIEU (2026-12-01) : la ville approximative de la connexion, que seul
    // `lieuConnexion` (plus bas) lit chez notre Edge Function `/geo`. DENY_KEY
    // écarte `ville`/`city`/`location` de TOUT appelant, délibérément : une ville
    // tapée par quelqu'un est une donnée libre. Celle-ci n'est posée qu'APRÈS le
    // filtre, sur le seul événement `context/lieu`, depuis la variable de ce
    // fichier — un appelant ne peut ni l'écrire ni la falsifier.
    if (ev.meta && typeof ev.meta === "object") { delete ev.meta.lieu; delete ev.meta.region; delete ev.meta.pays; }
    if (type === "context" && action === "lieu" && LIEU) {
      if (!ev.meta || typeof ev.meta !== "object") ev.meta = {};
      if (LIEU.ville) ev.meta.lieu = LIEU.ville;
      if (LIEU.region) ev.meta.region = LIEU.region;
      if (LIEU.pays) ev.meta.pays = LIEU.pays;
    }
    enqueue(ev);
    return ev.correlation_id || ev.event_id;
  }

  // ─── Traçage bout-en-bout (chaîne de validation d'une action) ──────────────
  // Un flow relie, via un correlation_id unique, toutes les étapes d'UNE action :
  // clic → gestionnaire → requête réseau → enregistrement → (livraison). Le hook
  // fetch tague automatiquement l'appel réseau qui suit le démarrage du flow, si
  // bien qu'une action wrappée par flowStart capture son étape réseau sans effort.
  var FLOW_AMBIENT_MS = 4000;   // fenêtre pendant laquelle un fetch hérite du cid
  var _activeFlow = null;       // { cid, until }
  function _flowMeta(base, extra) {
    var m = {}; if (base) for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) m[k] = base[k];
    if (extra) for (var k2 in extra) if (Object.prototype.hasOwnProperty.call(extra, k2)) m[k2] = extra[k2];
    return m;
  }

  var Telemetry = {
    version: APP_VERSION,
    enabled: ENABLED,
    deviceId: DEVICE_ID,
    sessionId: SESSION_ID,
    trafic: TRAFIC,          // null | "robot" | "emulation" | "equipe" (voir TRAFIC HORS PUBLIC)
    track: track,
    nav: function (screen) { window._telScreen = screen; track("nav", "screen_view", { screen: screen }); },
    action: function (name, meta) { track("action", name, { meta: meta }); },
    // flowStart : ouvre une chaîne de validation. Renvoie le correlation_id à
    // repasser à step()/flowEnd(). Émet l'étape « handler » (gestionnaire lancé).
    flowStart: function (action, meta) {
      if (!ENABLED) return null;
      var cid = "fl_" + uid16();
      _activeFlow = { cid: cid, until: Date.now() + FLOW_AMBIENT_MS };
      track("flow", "start", { correlation_id: cid, status: "ok", severity: "info",
        meta: _flowMeta(meta, { flow_action: String(action || "action").slice(0, 60), step: "handler" }) });
      return cid;
    },
    // step : consigne une étape nommée du flow (status "ok"|"error"|"slow").
    step: function (cid, key, status, meta, sansCompte) {
      if (!cid) return;
      track("flow", "step", { correlation_id: cid, status: status || "ok", sansCompte: sansCompte,
        severity: status === "error" ? "error" : "info",
        meta: _flowMeta(meta, { step: String(key || "step").slice(0, 40) }) });
    },
    // settle : consigne l'étape de confirmation ET clôt le flow en un appel.
    // `err` accepte une erreur Supabase ({ message, code }) ou une Error.
    // ⚠️ Les clés de meta passent par la liste noire PII : « code » y figure
    // (→ `rc`), tout comme « message » (→ `detail`, redacté comme le reste).
    // Un geste interrompu au changement de compte garde son identifiant de
    // corrélation sans attribuer sa fin à la personne qui vient d'arriver.
    settle: function (cid, key, ok, err, sansCompte) {
      if (!cid) return;
      var meta = null;
      if (!ok && err) {
        meta = { detail: String(err.message || err).slice(0, 120) };
        // 40 comme la clé d'étape : les codes serveur fermés (`infrastructure_absente`,
        // 22 caractères) arrivaient amputés à 20 au pilotage.
        if (err.code != null) meta.rc = String(err.code).slice(0, 40);
      }
      this.step(cid, key, ok ? "ok" : "error", meta, sansCompte);
      this.flowEnd(cid, ok ? "ok" : "error", null, sansCompte);
    },
    // flowEnd : clôt le flow (et lève l'ambiance de corrélation réseau).
    flowEnd: function (cid, status, meta, sansCompte) {
      if (!cid) return;
      if (_activeFlow && _activeFlow.cid === cid) _activeFlow = null;
      track("flow", "end", { correlation_id: cid, status: status || "ok", sansCompte: sansCompte,
        severity: status === "error" ? "error" : "info",
        meta: _flowMeta(meta, { step: "done" }) });
    },
    // _ambientFlowCid : correlation_id du flow actif si encore dans la fenêtre
    // (utilisé par le hook fetch pour taguer l'étape réseau). Interne.
    _ambientFlowCid: function () {
      if (_activeFlow && Date.now() <= _activeFlow.until) return _activeFlow.cid;
      _activeFlow = null; return null;
    },
    // Réception d'un événement realtime venu d'un AUTRE appareil (preuve de
    // livraison cross-device). type dédié "rt_recv" → n'entre dans aucun compteur
    // d'activité existant ; le centre de pilotage l'apparie à l'émission par cible.
    recv: function (name, meta) { track("rt_recv", name, { meta: meta }); },
    // Un toucher qui met plus de `CLIC_LENT_MS` à se peindre est un signal, pas
    // du volume : `severity: "warn"` le garde entier (`tauxEchantillon`) et le
    // fait passer en tête de lot (`_estPrioritaire`). PAS de `status: "slow"` :
    // `dashboard/server/traces.js` juge les parcours sur ce champ, et un clic
    // n'est pas une étape réseau. Aucun compteur ne lit `click` en `warn`
    // (la veille ne compte que `type = error`).
    click: function (label, meta) {
      var lent = !!(meta && typeof meta.ms === "number" && meta.ms >= CLIC_LENT_MS);
      if (lent) meta.lent = 1;
      track("click", label, lent ? { meta: meta, severity: "warn" } : { meta: meta });
    },
    _libelleClic: _libelleClic,
    perf: function (name, ms, meta) { track("perf", name, { duration_ms: ms, status: ms > 2000 ? "slow" : "ok", meta: meta }); },
    api: function (f) { track("api", f && f.action || "request", f); },
    // ── Fenêtres de MESURE, pour les bancs uniquement ───────────────────────
    // `tauxEchantillon` est pure : c'est elle qu'on éprouve, jamais `track`, qui
    // touche la file, le plafond/minute et le réseau. Et `_queue` rend la file
    // telle qu'elle partira — sans quoi un banc devrait intercepter la requête
    // pour lire l'estampille `meta.ech`, donc mesurer le transport au lieu de la
    // décision. Aucune des deux n'écrit quoi que ce soit.
    _tauxEchantillon: tauxEchantillon,
    _queue: function () { return queue.slice(); },
    _estPrioritaire: _estPrioritaire,
    _bornerFile: function (q, max) { return _bornerFile(q.slice(), max); },
    // Médias (T5) : la famille d'une adresse (pure), les compteurs en cours
    // (copie) et le bilan, pour les bancs. Aucune n'écrit hors du module.
    _familleMedia: familleMedia,
    _medias: function () {
      var o = {};
      for (var f in mediaCompte) if (Object.prototype.hasOwnProperty.call(mediaCompte, f)) {
        var c = mediaCompte[f];
        o[f] = { ko: c.ko, vus: c.vus, ko_av: c.ko_av, vus_av: c.vus_av };
      }
      return o;
    },
    _mediaBilan: function (raison) { return _mediaBilan(raison); },
    // Le facteur de gigue de la session (le tire s'il ne l'est pas encore).
    _mediaGigue: function () { return _mediaGigue(); },
    // ── Contre-pression (2026-11-20) ────────────────────────────────────────
    // Vrai après un refus de débit (429) reçu par CET appareil : pendant
    // l'attente, puis tant qu'AUCUN envoi n'a réussi depuis (`limite` — le tuyau
    // n'a pas prouvé qu'il était rouvert), et encore `PRESSION_MEMOIRE_MS` après
    // le dernier refus. Ce que la base refuse, elle le refuse à tous : un
    // appareil qui vient d'être refusé sait que le tuyau est plein, sans
    // attendre que la veille pose un délestage (5 min au mieux). Sur un appareil
    // sain, le battement de la session (60 s) garantit un envoi, donc une sortie.
    // Lu par les familles qui peuvent attendre — aujourd'hui les photos de
    // performance (js/perf-ios.js) — jamais par un signal de panne.
    sousPression: function () {
      var t = Date.now();
      if (limite || (limiteJusqua && t < limiteJusqua)) return true;
      return !!derniereLimite && t >= derniereLimite && t - derniereLimite < PRESSION_MEMOIRE_MS;
    },
    // ── Suivi des liens partagés (funnel honnête) ─────────────────────────────
    // linkCreate : à l'instant où l'app FABRIQUE une URL partageable. Renvoie un
    // identifiant de lien stable (à insérer dans l'URL via tagUrl) qui permettra
    // d'apparier, côté pilotage, la CRÉATION à une ÉVENTUELLE ouverture confirmée.
    linkCreate: function (kind, target) {
      // 10 caractères [a-z0-9] (3,6·10^15 tirages) : assez pour corréler, et
      // assez court pour le lien compact `?s=` (app-02, 2026-11-14).
      var id = "lk_";
      var abc = "0123456789abcdefghijklmnopqrstuvwxyz";
      for (var k = 0; k < 10; k++) id += abc[(Math.random() * abc.length) | 0];
      track("link", "link_create", {
        correlation_id: id, severity: "info", status: "ok", message: "Lien créé",
        meta: {
          link_id: id,
          link_kind: String(kind || "app").slice(0, 24),
          link_target: target != null ? String(target).slice(0, 40) : null,
        },
      });
      return id;
    },
    // linkShare : le lien vient d'être copié ou envoyé via un canal (clipboard,
    // whatsapp, email, sms, natif…). N'affirme rien sur l'ouverture.
    linkShare: function (id, channel) {
      if (!id) return;
      track("link", "link_share", {
        correlation_id: id, severity: "info", status: "ok",
        message: "Lien partagé (" + (channel || "?") + ")",
        meta: { link_id: id, link_channel: String(channel || "?").slice(0, 24) },
      });
      flush();
    },
    // tagUrl : insère le marqueur de suivi ?plk=<id> AVANT le hash de l'URL, sans
    // toucher au routage par hash de l'app (deep-links #reel/#irl-event conservés).
    tagUrl: function (url, id) {
      if (!id) return url;
      try {
        var u = new URL(url, location.href);
        u.searchParams.set("plk", id);
        return u.toString();
      } catch (e) {
        var s = String(url || ""), hash = "", hi = s.indexOf("#");
        if (hi >= 0) { hash = s.slice(hi); s = s.slice(0, hi); }
        s += (s.indexOf("?") >= 0 ? "&" : "?") + "plk=" + encodeURIComponent(id);
        return s + hash;
      }
    },
    // linkFromUrl : relit l'identifiant de suivi d'une URL taguée (pour émettre un
    // link_share depuis une fonction qui ne reçoit que l'URL).
    linkFromUrl: function (url) {
      try { return new URL(url, location.href).searchParams.get("plk") || null; }
      catch (e) { var m = /[?&]plk=([^&#]+)/.exec(String(url || "")); return m ? decodeURIComponent(m[1]) : null; }
    },
    // shareLink : raccourci « tout-en-un » pour un point de partage à action unique.
    // Crée le lien, tague l'URL et enregistre le partage en un appel ; renvoie
    // l'URL taguée À DIFFUSER. Idéal quand création et partage sont simultanés
    // (carnet, live, profil, événement, invitation beta…).
    shareLink: function (rawUrl, kind, target, channel) {
      var id = this.linkCreate(kind, target);
      var url = this.tagUrl(rawUrl, id);
      this.linkShare(id, channel || "?");
      return url;
    },
    // linkSignup : un compte vient de NAÎTRE sur l'appareil qu'un lien suivi a
    // amené. Consomme le lien d'arrivée (une inscription = un signal, jamais
    // deux) et rend vrai s'il a émis. `voie` : email | google | … ; `invite` :
    // l'inscription emportait-elle un invitant annoncé (app-06) ?
    // ⚠️ L'APPELANT DIT « UN COMPTE EST NÉ » ; il ne dit jamais « le lien l'a
    // amené ». C'est la mémoire de l'appareil qui le dit, et rien d'autre.
    // acqSignup : un compte est né sur cet appareil, lien ou pas — la marche
    // « inscription » de l'onglet Croissance, avec la source du premier contact.
    // Une fois par compte (`compte` = son identifiant quand l'appelant le
    // connaît) : le chemin Google repasse par ici à chaque démarrage des
    // 30 premières minutes.
    acqSignup: function (voie, compte) {
      try {
        if (compte && localStorage.getItem(ACQ_FAIT_KEY) === String(compte)) return false;
        if (compte) localStorage.setItem(ACQ_FAIT_KEY, String(compte));
      } catch (e) {}
      var pc = premierContact(null);
      track("link", "acq_signup", {
        severity: "info", status: "ok",
        meta: { src: (pc && pc.src) || "direct", camp: (pc && pc.camp) || null, voie: String(voie || "?").slice(0, 24) },
      });
      return true;
    },
    linkSignup: function (voie, meta) {
      this.acqSignup(voie, meta && meta.compte);
      var a = lienArrivee();
      if (!a) return false;
      oublierLienArrivee();
      track("link", "link_signup", {
        correlation_id: a.lk, severity: "info", status: "ok",
        message: "Compte créé après l'ouverture du lien",
        meta: {
          link_id: a.lk,
          voie: String(voie || "?").slice(0, 24),
          invite: !!(meta && meta.invite),
          delai_s: Math.max(0, Math.round((Date.now() - a.at) / 1000)),
        },
      });
      flush();
      return true;
    },
    // Le lien d'arrivée ne désigne pas un compte qui EXISTAIT déjà : quelqu'un qui
    // se reconnecte depuis un lien n'est pas une inscription, et la mémoire ne
    // doit pas attendre le prochain compte créé sur l'appareil pour s'y attribuer.
    linkArrivalForget: oublierLienArrivee,
    _lienArrivee: lienArrivee,
    error: function (err, ctx) {
      var e = err || {};
      track("error", (ctx && ctx.action) || "js_error", {
        severity: (ctx && ctx.severity) || "error",
        status: "error",
        message: e.message || String(e),
        stack: e.stack || (ctx && ctx.stack) || "",
        screen: ctx && ctx.screen,
        meta: ctx && ctx.meta,
      });
      flush();
    },
    setEnabled: function (on) {
      ENABLED = !!on;
      // Persiste le choix : "1" = capture, "0" = opt-out durable (respecté aux prochains chargements).
      try { localStorage.setItem("passio_telemetry", on ? "1" : "0"); } catch (e) {}
      // AUTH-04 : l'opposition emporte l'identifiant d'appareil ; la reprise en pose un NEUF.
      if (!on) {
        _oublierDeviceId(); DEVICE_ID = "dev_opposition";
        // La ville gardée pour la session part avec l'opposition (contre-revue 2026-12-01).
        LIEU = null; try { sessionStorage.removeItem("passio_lieu_v1"); } catch (e) {}
        // Le refus vaut aussi pour ce qui attend d'être envoyé (audit 2026-11-06).
        queue = [];
        if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
        // … et pour ce qui était COMPTÉ en mémoire (médias, T5).
        // Les verdicts en attente sont périmés (`mediaEpoque`) ; la gigue
        // sera retirée à la reprise, et la réserve « un notable sous
        // pression » repart de zéro.
        mediaCompte = {};
        mediaAttente = 0; mediaEpoque++; mediaGigue = 0;
        mediaNotable = {};             // la reprise est une autre identité : son premier notable part
        if (mediaTimer) { clearTimeout(mediaTimer); mediaTimer = null; }
        try { localStorage.removeItem(BACKLOG_KEY); } catch (e) {}
      }
      else DEVICE_ID = _deviceIdRaw(true);
    },
    flush: flush,
  };
  window.PassioTelemetry = Telemetry;
  window.tel = Telemetry;   // alias court

  if (!ENABLED) return;      // hooks passifs seulement si activé

  // ─── Hooks automatiques ─────────────────────────────────────────────────────

  // 1) Cycle de vie / session
  track("session", "start", { meta: { referrer: document.referrer ? "external" : "direct", online: navigator.onLine, src: VISITE.src, camp: VISITE.camp } });

  // 1bis) LIEU DE CONNEXION (2026-12-01) : la ville approximative, déduite par
  // Netlify de la connexion (netlify/edge-functions/geo.js). L'adresse IP n'est ni
  // lue ni écrite. Une fois par session d'onglet, en production seulement, jamais
  // pour nos robots / émulations / appareils d'équipe. POST : ni le service
  // worker, ni aucun cache ne le gardent. Le pilotage l'affiche à côté de chaque
  // appareil des « Ouvertures aujourd'hui ».
  (function lieuConnexion() {
    if (ENV !== "production" || TRAFIC || typeof fetch !== "function") return;
    var CLE = "passio_lieu_v1";
    function emettre(l) {
      if (!l || typeof l !== "object") return;
      var b = function (v, max) { return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null; };
      var lieu = { ville: b(l.ville, 60), region: b(l.region, 60), pays: b(l.pays, 2) };
      if (!lieu.ville && !lieu.region && !lieu.pays) return;
      LIEU = lieu;
      track("context", "lieu");
    }
    try { var deja = sessionStorage.getItem(CLE); if (deja) { emettre(JSON.parse(deja)); return; } } catch (e) {}
    try {
      fetch("/geo", { method: "POST", credentials: "omit", cache: "no-store" })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (l) {
          if (!l || !(l.ville || l.region || l.pays)) return;   // rien de connu : ne pas figer l'échec pour la session
          try { sessionStorage.setItem(CLE, JSON.stringify(l)); } catch (e) {}
          emettre(l);
        }, function () {});
    } catch (e) {}
  })();

  // 1quater) OUVERTURE DE LIEN CONFIRMÉE. Si l'URL porte le marqueur ?plk=<id>,
  // c'est que la page a RÉELLEMENT chargé sur l'appareil cible et que ce code
  // s'exécute → preuve honnête d'ouverture (aucune supposition : sans ce signal,
  // le pilotage ne prétend jamais qu'un lien a été ouvert). On nettoie ensuite le
  // marqueur de la barre d'adresse pour ne pas le re-partager par erreur.
  (function captureLinkOpen() {
    try {
      var plk = new URLSearchParams(location.search).get("plk");
      if (!plk) return;
      // Défense au point d'entrée : nos marqueurs sont des identifiants générés.
      // Tout ce qui n'en a pas la forme ne vient pas de nous — on l'ignore au lieu
      // de le tronquer, pour qu'aucun texte étranger n'entre dans la base par un
      // lien fabriqué. La sanitisation dans track() reste le filet de sécurité.
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(plk)) return;
      // Lien d'arrivée de l'appareil : le DERNIER lien ouvert l'emporte (c'est
      // lui qui a fait revenir la personne). Lu par `linkSignup`.
      try { localStorage.setItem(LIEN_ARRIVEE_KEY, JSON.stringify({ lk: plk, at: Date.now() })); } catch (e) {}
      track("link", "link_open", {
        correlation_id: plk, severity: "info", status: "ok",
        message: "Ouverture de lien confirmée (page chargée)",
        meta: { link_id: plk, referrer: document.referrer ? "external" : "direct", online: navigator.onLine },
      });
      flush();
      if (window.history && history.replaceState) {
        var u = new URL(location.href); u.searchParams.delete("plk");
        history.replaceState(null, "", u.pathname + u.search + u.hash);
      }
    } catch (e) {}
  })();
  document.addEventListener("visibilitychange", function () {
    track("lifecycle", document.hidden ? "hidden" : "visible");
    // Le bilan des médias entre en file AVANT l'envoi de masquage (soumis au
    // plancher de période) : un visiteur ne recharge jamais la page. Sous le
    // plancher, les échecs restent en mémoire : perdus si l'onglet est tué
    // sans `pagehide` (limite écrite dans la fiche, rien n'est persisté).
    if (document.hidden) { _mediaBilan("masque"); flush({ keepalive: true }); }
    else {
      // Retour au premier plan : le backoff accumulé en arrière-plan n'a plus de
      // raison d'être (les envois y étaient annulés par le navigateur, pas refusés
      // par le serveur). On repart à plein régime pour écouler le backlog.
      softFailures = 0;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      flush();
    }
  });
  // `unloading` est posé AVANT le moindre envoi : telemetry.js est chargé avant
  // perf-ios.js (index.html:57 puis :62), son écouteur `pagehide` passe donc en
  // premier et le burst de snapshots « exit » de perf-ios trouve le drapeau levé.
  window.addEventListener("pagehide", function () {
    unloading = true;
    _mediaBilan("sortie");      // ce qui est compté part avec le lot de fermeture (plancher court entre deux sorties, bruit de fond jeté sous délestage)
    track("session", "end");
    flush({ keepalive: true });
  });
  // Retour depuis le cache aller-retour (bfcache) : la page revit, le contexte JS
  // aussi. Sans ce réarmement, `unloading` resterait vrai et TOUTE panne d'envoi
  // serait avalée en silence pour le reste de la vie de l'onglet.
  window.addEventListener("pageshow", function () { unloading = false; });

  // 1bis) Connectivité réseau : capture EXPLICITE des coupures (le signal le plus
  // demandé — un testeur qui perd le réseau doit apparaître, pas disparaître).
  window.addEventListener("offline", function () {
    if (!offlineSince) offlineSince = Date.now();
    track("connectivity", "offline", {
      severity: "warn", status: "error",
      message: "Appareil passé hors ligne", meta: { online: false },
    });
    persistBacklog();
  });
  window.addEventListener("online", function () {
    track("connectivity", "online", {
      severity: "info", status: "ok", message: "Appareil de nouveau en ligne",
      meta: { online: true, offline_ms: offlineSince ? Date.now() - offlineSince : null, backlog: queue.length },
    });
    flush();   // tente d'écouler le backlog dès le retour du réseau
  });

  // 2) Heartbeat de présence (l'appareil est « en ligne » pour le dashboard)
  // ⚠️ LOT 4 DU 2026-11-15 (capacité) : toutes les 20 s par onglet visible, le
  // battement saturait les plafonds d'écriture de la télémétrie dès quelques
  // centaines d'onglets — et un lot refusé emporte ses lignes d'erreur avec lui.
  // Il passe à 60 s et SUIT LE DÉLESTAGE (×2, ×4, js/reglages-distants.js) comme
  // les filets. Le pilotage tient un appareil « en ligne » 270 s
  // (dashboard/server/store.js, ONLINE_MS) : compatible avec le délestage ×4.
  // Une chaîne de `setTimeout`, pas un `setInterval` : le délai se relit à chaque tour.
  var BATTEMENT_MS = 60000;
  function battementDelai() {
    var f = (typeof delestageFacteur === "function") ? delestageFacteur() : 1;
    return BATTEMENT_MS * ((f === 2 || f === 4) ? f : 1);
  }
  window.passioBattementDelai = battementDelai;
  // ⚠️ ONGLET VISIBLE SANS GESTE DEPUIS 15 MIN (2026-11-23, ADR-013 décision 5,
  // D15-01) : le battement se TAIT, comme les filets (`filetsEnRepos`, app-02,
  // chargé après ce fichier — lu au moment du tour). Il part une DERNIÈRE fois
  // avec `meta.repos: true` : l'appareil sort des « en ligne » du pilotage
  // 270 s plus tard (ONLINE_MS), et ce marqueur dit pourquoi — personne ne
  // regarde, ce n'est pas une panne. Au premier geste (`passio:activite-reprise`),
  // un battement part TOUT DE SUITE et la chaîne reprend.
  var battementSuspendu = false;
  function battre() {
    setTimeout(function () {
      try {
        if (!document.hidden) {
          if (typeof window.filetsEnRepos === "function" && window.filetsEnRepos()) {
            track("lifecycle", "heartbeat", { meta: { online: navigator.onLine, repos: true } });
            battementSuspendu = true;
            return;                      // aucun réarmement : la reprise relance
          }
          track("lifecycle", "heartbeat", { meta: { online: navigator.onLine } });
        }
      } catch (e) {}
      battre();
    }, battementDelai());
  }
  battre();
  window.addEventListener("passio:activite-reprise", function () {
    if (!battementSuspendu) return;
    battementSuspendu = false;
    try { if (!document.hidden) track("lifecycle", "heartbeat", { meta: { online: navigator.onLine } }); } catch (e) {}
    battre();
  });

  // 3) Erreurs JS (complète platform.js, table distincte, usage distinct)
  // Le bug des contrôles vidéo de Safari (voir js/platform.js) laisse UNE trace
  // par session, pour voir quand il disparaît, mais hors du type « error » : le
  // pic, la veille et le verdict du pilotage comptent ce type-là.
  var _bugVideoSafariVu = false;
  window.addEventListener("error", function (e) {
    var _pile = e.error && e.error.stack;
    if (typeof window.passioBugVideoSafari === "function"
        && window.passioBugVideoSafari(e.message, e.filename, _pile)) {
      if (!_bugVideoSafariVu) {
        _bugVideoSafariVu = true;
        track("context", "safari_video_controls_bug", { severity: "info", status: "ok" });
      }
      return;
    }
    track("error", "window_error", {
      severity: "error", status: "error",
      message: e.message, stack: _pile,
      endpoint: e.filename ? String(e.filename).replace(/\?.*$/, "") : null,
      meta: { line: e.lineno, col: e.colno },
    });
    flush();
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason || {};
    track("error", "unhandled_rejection", {
      severity: "error", status: "error",
      message: r.message || String(r), stack: r.stack,
    });
    flush();
  });

  // 4) Navigation : encapsule goTo() quand il apparaît (défini dans app-02)
  //
  // ⚠️ EN PRODUCTION, `goTo` PEUT ARRIVER APRÈS LA FIN DU SONDAGE. Ce fichier est
  // inliné dans le <head> par `scripts/build.js` ; le bloc app sort en neuf
  // scripts injectés APRÈS le gate. Le sondage (60 × 300 ms = 18 s, comptées
  // depuis le <head>) suffit au démarrage ordinaire. Mais si le gate est réarmé
  // (`passio_gate_actif="1"`), les 18 s courent pendant que la personne tape le
  // code : le sondage abandonnait, et toute la navigation de la session était
  // perdue (`screen_view`, `_telScreen`), sans aucune erreur. `passio:app-ready`
  // part une fois, après le neuvième script, et retente ici
  // (docs/lots-ui/INDEX.md : tout module inliné hors bloc app l'écoute). En
  // développement ce signal n'est jamais émis : le sondage reste.
  //
  // ⚠️ LA RÉUSSITE EST RETENUE DANS CE MODULE (`pose`), JAMAIS PAR `goTo.__tel` :
  // perf-ios.js enveloppe `goTo` par-dessus nous, et son enveloppe cache notre
  // marqueur. Se fier au marqueur poserait une seconde enveloppe au signal, et
  // chaque navigation serait comptée deux fois (le piège corrigé par #813).
  // Verrou sur l'artefact : tests/e2e/navigation-artefact.spec.js.
  (function hookGoTo() {
    var pose = false, tries = 0, iv = null;
    function poser() {
      if (pose) return true;
      if (typeof window.goTo !== "function") return false;
      pose = true;
      if (window.goTo.__tel) return true;   // double inclusion : déjà enveloppé
      var orig = window.goTo;
      window.goTo = function (screen) {
        try { Telemetry.nav(screen); } catch (e) {}
        return orig.apply(this, arguments);
      };
      window.goTo.__tel = true;
      return true;
    }
    iv = setInterval(function () {
      if (poser() || ++tries > 60) clearInterval(iv);
    }, 300);
    window.addEventListener("passio:app-ready", function () {
      if (poser()) clearInterval(iv);
    });
  })();

  // Horloge de la mesure des clics, et DERNIER instant où la page a cessé d'être
  // regardée (arrière-plan, gel, départ) ou en est revenue. Un écouteur pour
  // toute la page, pas un par clic. `emettre` (ci-dessous) s'en sert pour ne
  // jamais prendre une absence pour une lenteur.
  function _horloge() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  var _occultation = -1;
  (function suivreOccultation() {
    var noter = function () { _occultation = _horloge(); };
    try {
      document.addEventListener("visibilitychange", noter);
      document.addEventListener("freeze", noter);
      document.addEventListener("resume", noter);
      window.addEventListener("pagehide", noter);
      window.addEventListener("pageshow", function (e) { if (e && e.persisted) noter(); });
    } catch (e) {}
  })();

  // 5) Clics : délégation sur les éléments intéressants (nav, boutons, [data-tel])
  document.addEventListener("click", function (e) {
    try {
      var t = e.target && e.target.closest
        ? e.target.closest("[data-tel],.nav-item,button,[role=button],.btn,a[href^='#']")
        : null;
      if (!t) return;
      var label = _libelleClic(t);

      // ─── Latence perçue : du tap à la première image peinte ────────────────
      // On est en phase de CAPTURE : `t0` précède tout handler applicatif. Deux
      // rAF enchaînés rendent la main APRÈS la peinture de la frame suivante ;
      // l'écart est donc le délai au bout duquel l'utilisateur voit quelque
      // chose bouger.
      //
      // Ce que ça mesure, précisément : le temps jusqu'au premier rendu, PAS le
      // temps jusqu'au résultat confirmé par le serveur. Un « j'aime » optimiste
      // peint en 20 ms et se confirme en 300 ; c'est bien 20 qui est ressenti.
      //
      // L'événement est émis APRÈS la peinture pour ne pas doubler le volume de
      // la table. Filet indispensable : `requestAnimationFrame` ne se déclenche
      // JAMAIS sur un onglet caché — sans le délai de secours, tout clic suivi
      // d'un passage en arrière-plan disparaîtrait purement et simplement.
      var t0 = _horloge();
      var emis = false;
      var emettre = function (ms) {
        if (emis) return;
        emis = true;
        // ⚠️ UNE DURÉE N'EST UNE LATENCE QUE SI QUELQU'UN REGARDAIT (contre-revue
        // du 20/11, R2). Depuis ce lot un clic « lent » sonne (`warn`) : une
        // durée gonflée par une page partie en arrière-plan ou gelée entre le
        // toucher et la peinture (suspension iOS, veille, retour par le cache
        // de navigation) fabriquerait de faux clics lents. Page occultée depuis
        // le toucher, ou durée invraisemblable : la mesure part vide.
        if (typeof ms === "number" && (_occultation >= t0 || ms > CLIC_DUREE_MAX_MS)) ms = null;
        Telemetry.click(String(label).slice(0, 60), { tag: t.tagName.toLowerCase(), ms: ms });
      };
      if (window.requestAnimationFrame) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            emettre(Math.round(_horloge() - t0));
          });
        });
        // ⚠️ LE SECOURS NE DOIT NI EFFACER LE CLIC LE PLUS LENT, NI INVENTER UN
        // DÉLAI (2026-11-20, CLIC-03). Il est armé AVANT le gestionnaire : si
        // celui-ci bloque le fil plus d'une seconde, le minuteur échu peut passer
        // avant la seconde peinture, et le clic le plus lent partait avec
        // `ms: null` — indiscernable d'un passage en arrière-plan. Mais émettre
        // « le temps écoulé » dès qu'il n'y a pas de peinture fabriquerait un
        // délai là où rien n'a été rendu (`latence-percue.spec.js` ② le garde).
        // Le discriminant est le RETARD DU MINUTEUR LUI-MÊME : s'il se déclenche
        // en retard, le fil était bloqué — l'utilisateur a réellement attendu
        // tout ce temps, on le rapporte. À l'heure, onglet masqué ou non : rien
        // n'a été peint dans la seconde, la mesure part vide, comme avant.
        // ⚠️ UN SEUL MINUTEUR, À 1 s, ET C'EST UN CONTRAT : la Sentinelle apparie
        // un clic à son effet en supposant que le clic est horodaté au plus
        // ~1 s après le toucher (`BOUTON_AVANCE_MS`, scripts/sentinelle-detecter
        // .mjs). Attendre la peinture plus longtemps (le premier jet attendait
        // 5 s) aurait fait passer des boutons vivants pour morts (S2).
        setTimeout(function () {
          if (emis) return;
          var tF = _horloge();
          var masque = false;
          try { masque = document.visibilityState === "hidden"; } catch (e) {}
          if (!masque && tF - (t0 + 1000) >= CLIC_FIL_BLOQUE_MS) { emettre(Math.round(tF - t0)); return; }
          emettre(null);
        }, 1000);
      } else {
        emettre(null);
      }
    } catch (err) {}
  }, true);

  // 6) Réseau : chronomètre les requêtes fetch (endpoint SANS query = pas de PII)
  (function hookFetch() {
    if (!window.fetch || window.fetch.__tel) return;
    var orig = window.fetch;
    window.fetch = function (input, init) {
      var url = "", method = (init && init.method) || (input && input.method) || "GET";
      try { url = typeof input === "string" ? input : (input && input.url) || ""; } catch (e) {}
      var path = "";
      try { var u = new URL(url, location.href); path = u.host + u.pathname; } catch (e) { path = String(url).split("?")[0]; }
      var t0 = (performance && performance.now) ? performance.now() : Date.now();
      // ⛔ NE PAS chronométrer nos PROPRES envois de télémétrie (ni le monitoring
      // d'erreurs) : sinon chaque insert crée un événement api → réinséré →
      // boucle qui noie les vraies données (telemetry_events apparaissait 90×).
      var _selfCall = /telemetry_events|client_errors/i.test(path);
      return orig.apply(this, arguments).then(function (res) {
        var dt = ((performance && performance.now) ? performance.now() : Date.now()) - t0;
        // n'enregistre que les appels applicatifs pertinents (Supabase + API)
        if (/supabase|functions|api/i.test(path) && !_selfCall) {
          // ⚠️ « LE SERVEUR A DIT NON » ET « NOTRE CODE A UN DÉFAUT » NE SONT PAS
          // LA MÊME CHOSE. Un mot de passe faux est un 400 sur `/auth/v1/token`,
          // un e-mail déjà pris un 400/422 sur `/auth/v1/signup` : c'est la
          // réponse ATTENDUE de GoTrue, et l'écran de connexion la traduit déjà
          // (« E-mail ou mot de passe incorrect. », onbDoAuth). Mesuré en
          // production le 2026-09-18 : 12 refus, 0 utilisateur touché, 2
          // appareils — un testeur qui se trompe deux fois de mot de passe
          // ouvrait un « problème » dans le centre de pilotage, même famille
          // que les coupures « au départ » (#482). On ne dégrade QUE le refus
          // 4xx d'une porte d'authentification, jamais un 429 (quota : lui,
          // il doit se voir) ni un 5xx. Le refus reste un événement `api` en
          // `error` — les compteurs le voient — mais marqué `refus_attendu`,
          // la preuve que lit `_echecExpliqueParLeClient` côté pilotage.
          // Même famille (2026-09-21) : le 404 de `POST /rest/v1/rpc/fil_compteurs`
          // signifie « fonction pas (ou plus) en base » — l'état documenté du
          // retour arrière et de l'attente de migration (app-08, PGRST202) ; le
          // client retombe sur les lectures d'avant et le mémorise une heure.
          // Un 404 par onglet et par heure n'est pas un problème à ouvrir.
          var _refusAttendu = !res.ok
            && ((/\/auth\/v1\/(token|signup)$/i.test(path)
                 && (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 422))
              || (/\/rest\/v1\/rpc\/fil_compteurs$/i.test(path) && res.status === 404)
              || (/\/rest\/v1\/rpc\/fil_likes_visibles$/i.test(path) && res.status === 404)
              // Même contrat (2026-10-11) : la table des réglages distants pas
              // encore en base — js/reglages-distants.js le mémorise une heure.
              || (/\/rest\/v1\/reglages_distants$/i.test(path) && res.status === 404)
              // Même contrat (C-04, 2026-11-03) : entre le déploiement du client
              // et la migration `participants_visibilite`, CHAQUE session
              // connectée reçoit un 404 (PGRST202) sur ces deux RPC — app-08 le
              // mémorise UNE HEURE (`_memoRpcAbsenteActif` : `_participantsCompteAbsent`,
              // `_notesEvenementAbsente`), levé plus tôt par SIGNED_IN /
              // TOKEN_REFRESHED, et retombe sur la lecture d'avant : au plus
              // un 404 par onglet et par heure, comme `fil_compteurs`.
              || (/\/rest\/v1\/rpc\/(participants_compte|notes_evenement)$/i.test(path) && res.status === 404));
          Telemetry.api({
            action: method + " " + path.replace(/\/rest\/v1\//, "/"),
            endpoint: path, http_status: res.status,
            duration_ms: dt,
            status: res.ok ? (dt > 1500 ? "slow" : "ok") : "error",
            severity: res.ok ? (dt > 1500 ? "warn" : "info") : (_refusAttendu ? "info" : "warn"),
            meta: _refusAttendu ? { refus_attendu: true } : undefined,
            // Étape « requête » de la chaîne de validation : hérite du flow actif.
            correlation_id: Telemetry._ambientFlowCid(),
          });
        }
        return res;
      }, function (err) {
        var dt = ((performance && performance.now) ? performance.now() : Date.now()) - t0;
        if (/supabase|functions|api/i.test(path) && !_selfCall) {
          // ⚠️ « LA REQUÊTE A ÉCHOUÉ » ET « NOTRE CODE A UN DÉFAUT » NE SONT PAS
          // LA MÊME CHOSE, et cette ligne les confondait. Un `http_status = 0`
          // veut dire que la requête n'a jamais atteint le serveur : appareil
          // hors ligne, ou page mise en arrière-plan qui fait tomber d'un coup
          // toutes les requêtes en vol (mesuré en production : jusqu'à 23 dans
          // la même seconde, 448 sur 14 jours). Les peindre en `error` au même
          // titre qu'un vrai défaut remplissait le centre de pilotage de bruit
          // — précisément l'écran qui sert à voir les vrais défauts, même
          // famille que « newestWorker is null » le 2026-09-08.
          //
          // On ne dégrade QUE lorsque la cause est PROUVÉE au moment de l'échec
          // (page masquée, ou navigateur qui se déclare hors ligne). Un échec
          // réseau page visible et en ligne reste une `error` : celui-là, on ne
          // sait pas l'expliquer, et il ne doit pas se taire.
          //
          // ⚠️ SUR iOS, `pagehide` ARRIVE AVANT `visibilitychange` (mesuré en
          // production le 2026-09-16 : `session end` → quatre fetch en échec
          // « Failed to fetch » → `lifecycle hidden`, la même seconde, sur
          // quatre appareils d'un même compte). À l'instant de l'échec la page
          // se dit encore « visible » et en ligne : la cause ÉTAIT prouvée,
          // mais par le drapeau `unloading` — que cette ligne ne lisait pas.
          // Même preuve que `contexteEchec()` plus haut, même distinction :
          // « la page part » n'est pas « notre code a un défaut ».
          //
          // ⚠️ ET LA PREUVE PEUT PRÉCÉDER `pagehide` (2026-09-18) : un
          // `location.reload()` décidé par l'application (déconnexion via
          // « Se reconnecter ») coupe les requêtes en vol AVANT que `pagehide`
          // ne pose `unloading` — mesuré en production, GET /posts en `error`
          // avec page « visible » et en ligne. `window._rechargementImminent`
          // est posé par app-02 avant le rechargement ; il vaut `fermeture`.
          var _rechargement = rechargementImminent();
          var _masquee = false, _horsLigne = false, _fermeture = !!unloading || _rechargement;
          try { _masquee = (typeof document !== "undefined" && document.visibilityState === "hidden"); } catch (e) {}
          try { _horsLigne = (typeof navigator !== "undefined" && navigator.onLine === false); } catch (e) {}
          var _transitoire = _masquee || _horsLigne || _fermeture;
          Telemetry.api({
            action: method + " " + path, endpoint: path,
            duration_ms: dt, status: "error",
            severity: _transitoire ? "warn" : "error",
            http_status: 0, message: err && err.message,
            meta: { masquee: _masquee, hors_ligne: _horsLigne, fermeture: _fermeture, rechargement: _rechargement },
            correlation_id: Telemetry._ambientFlowCid(),
          });
        }
        throw err;
      });
    };
    window.fetch.__tel = true;
  })();

  // 7) Perf de démarrage (Navigation Timing) une fois la page chargée
  window.addEventListener("load", function () {
    setTimeout(function () {
      try {
        var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (nav) {
          Telemetry.perf("page_load", nav.loadEventEnd || nav.duration, {
            ttfb: Math.round(nav.responseStart),
            dom: Math.round(nav.domContentLoadedEventEnd),
          });
        }
      } catch (e) {}
    }, 0);
  });

  // 8) Médias : photos, vidéos et sons qui s'affichent ou échouent (T5 — le
  // modèle et les règles sont au bloc « MÉDIAS QUI NE S'AFFICHENT PAS »).
  // `error`, `load` et `loadedmetadata` ne remontent pas : seule la CAPTURE au
  // niveau du document les voit, et elle passe AVANT le `onerror` en ligne qui
  // remplace l'élément (mesuré). `loadedmetadata` et pas `loadeddata` : un
  // `preload="metadata"` réussi n'émet que le premier.
  // ⚠️ UN ÉCHEC N'EST COMPTÉ QU'APRÈS VERDICT (`MEDIA_VERDICT_MS`). À
  // l'événement : rien si la page est masquée, ni dans la fenêtre qui SUIT un
  // retour au premier plan ou une bascule réseau (les chargements coupés en
  // arrière-plan tombent au réveil). Au verdict : rien si une occultation ou
  // une bascule réseau est survenue depuis, ni hors ligne, ni en fermeture.
  // Rien n'est classé ni armé tant que la mesure est refusée (`!ENABLED`).
  var _mediaCoupure = -1;
  (function suivreMedias() {
    try {
      var basculer = function () { _mediaCoupure = _horloge(); };
      window.addEventListener("offline", basculer);
      window.addEventListener("online", basculer);
      var vu = function (e) {
        if (!ENABLED) return;                              // refus de la mesure : pas même un classement
        try { var c = _mediaClasser(e && e.target); if (c) _mediaCompter(c.fam, c.av, false); } catch (e2) {}
      };
      document.addEventListener("load", vu, true);
      document.addEventListener("loadedmetadata", vu, true);
      document.addEventListener("error", function (e) {
        if (!ENABLED) return;
        try {
          // La famille se lit À L'ÉVÉNEMENT : l'élément sera remplacé une ligne plus tard.
          var c = _mediaClasser(e && e.target);
          if (!c) return;
          if (contexteEchec().masquee) return;
          var t = _horloge();
          if (_occultation >= 0 && t - _occultation < MEDIA_VERDICT_MS) return;
          if (_mediaCoupure >= 0 && t - _mediaCoupure < MEDIA_VERDICT_MS) return;
          // La fenêtre du dénominateur se juge AVANT que l'échec n'attende,
          // puis l'attente la tient ouverte jusqu'au verdict.
          _mediaFenetre(Date.now());
          var epoque = mediaEpoque;
          mediaAttente++;
          setTimeout(function () {
            if (epoque !== mediaEpoque) return;            // la mesure a été refusée entre-temps
            try {
              if (_occultation >= t || _mediaCoupure >= t) return;
              var ctx = contexteEchec();
              if (ctx.hors_ligne || ctx.fermeture) return;
              _mediaCompter(c.fam, c.av, true);
              _mediaArmer();
            } catch (e3) {
            } finally { mediaAttente--; }
          }, MEDIA_VERDICT_MS);
        } catch (e1) {}
      }, true);
    } catch (e0) {}
  })();
})();
