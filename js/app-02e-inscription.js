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
// pleine, lien expiré au bout d'une heure) enferme la personne : l'inscription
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
    '<button class="btn primary block apple-deja-pris-ok">J’ai compris</button>'
  );
  // Écouteur fixe : on ne vise que l'enfant direct de `#modalContent` posé
  // par le gabarit ci-dessus, statique.
  _lierCommandeModale("#modalContent > .apple-deja-pris-ok", function () { closeModal(); });
}

// Relie UNE commande d'un gabarit statique de cette feuille, juste après son
// rendu, par un écouteur fixe (aucun gestionnaire intégré). Sélecteur FIXE,
// fonction choisie dans le code et appelée au clic, jamais lue dans le DOM.
// Le marqueur `commandeFixe` empêche une double liaison du même nœud.
function _lierCommandeModale(selecteur, action) {
  var el = document.querySelector(selecteur);
  if (!el || el.dataset.commandeFixe === "1") return null;
  el.dataset.commandeFixe = "1";
  el.addEventListener("click", function (ev) { action(ev, el); });
  return el;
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
    (appleNeuf ? '<button class="btn ghost block consent-requis-btn" id="consentAppleDejaCompte" style="margin-bottom:12px;">J’ai déjà un compte</button>' : '') +
    '<label class="field consent-requis-ligne">' +
      '<input type="checkbox" id="consentRequisCase"/>' +
      '<span style="font-size:13px;">J’ai 18 ans ou plus et j’accepte les <a href="#" class="consent-requis-cgu">conditions générales</a> et la <a href="#" class="consent-requis-confidentialite">politique de confidentialité</a>.</span>' +
    '</label>' +
    '<div id="consentRequisMsg" style="font-size:12px;color:#ef4444;min-height:16px;margin-top:6px;"></div>' +
    '<button class="btn primary block consent-requis-btn consent-requis-accepter">J’accepte et je continue</button>' +
    '<button class="btn ghost block consent-requis-btn consent-requis-refus">Refuser et me déconnecter</button>'
  );
  var _croix = document.querySelector("#modalContent > .modal-close");
  if (_croix) _croix.remove();
  // Écouteurs fixes, posés à CHAQUE rendu (la réouverture après les CGU
  // repeint des nœuds neufs). Seuls les enfants directs de `#modalContent`
  // posés par ce gabarit sont visés. Les liens du label gardent
  // `preventDefault` (la case ne bascule pas, l'adresse ne change pas) et
  // `stopPropagation`.
  _lierCommandeModale("#modalContent > #consentAppleDejaCompte", function () { abandonnerCompteAppleNeuf(); });
  _lierCommandeModale("#modalContent > .consent-requis-ligne > span > a.consent-requis-cgu", function (ev) {
    ev.preventDefault(); ev.stopPropagation(); openTermsOfService();
  });
  _lierCommandeModale("#modalContent > .consent-requis-ligne > span > a.consent-requis-confidentialite", function (ev) {
    ev.preventDefault(); ev.stopPropagation(); openPrivacyPolicy();
  });
  _lierCommandeModale("#modalContent > .consent-requis-accepter", function () { accepterConsentementRequis(); });
  _lierCommandeModale("#modalContent > .consent-requis-refus", function () { refuserConsentementRequis(); });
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
        '<button type="button" class="pwd-recovery-oeil" aria-label="Afficher ou masquer le mot de passe" style="position:absolute;right:0;top:50%;transform:translateY(-50%);width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;background:none;border:none;cursor:pointer;font-size:18px;color:var(--muted);padding:0;">👁</button></div>' +
      '<div id="pwdRecoveryMsg" style="font-size:12px;min-height:16px;margin-bottom:10px;"></div>' +
      '<button id="pwdRecoveryBtn" class="btn primary block" style="padding:13px;font-weight:800;">Valider</button>' +
    '</div>';
  document.body.appendChild(ov);
  const input = ov.querySelector("#pwdRecoveryInput");
  const btn = ov.querySelector("#pwdRecoveryBtn");
  const msg = ov.querySelector("#pwdRecoveryMsg");
  // 👁 relié par écouteur fixe sur le calque NEUF : même appel que l'ancien
  // attribut, avec le bouton lui-même en second argument.
  const oeil = ov.querySelector(".pwd-recovery-oeil");
  if (oeil) oeil.addEventListener("click", function () { togglePwd("pwdRecoveryInput", oeil); });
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
  // Commandes sans script en attribut (CSP, 2026-12-26) : chaque tuile reçoit
  // plus bas un écouteur fixe qui porte l'identifiant EN MÉMOIRE (`visibles[i]`),
  // jamais relu du DOM. `role`/`tabindex` posés par le gabarit : la règle
  // DEV-02 ne les déduit plus d'un `onclick`, et le délégué clavier commun
  // (Entrée/Espace → `click()`) suffit — pas de second écouteur clavier ici.
  const tiles = visibles.map(p => `
    <div class="passion-tile ${selectedPassions.includes(p.id) ? "selected" : ""} ${p.custom ? "passion-custom" : ""}"
         data-passion="${escapeHtml(p.id)}" role="button" tabindex="0">
      <div class="passion-tile-emoji">${p.emoji}</div>
      <div class="passion-tile-label">${escapeHtml(p.label)}</div>
      ${p.custom ? '<div class="passion-custom-badge">custom</div>' : ''}
      ${p.id === depart ? '<div class="passion-depart-badge" data-depart="1" style="position:absolute;top:4px;left:5px;font-size:11px;">★</div>' : ''}
    </div>
  `).join("");
  // ⛔ Tuile masquée tant que `passionsPersoSuspendues()` : voir la note de
  // `openCreateCustomPassion`. Le garde du point de convergence reste en place.
  const createTile = passionsPersoSuspendues() ? "" : `
    <div class="passion-tile passion-tile-create" role="button" tabindex="0">
      <div class="passion-tile-emoji">＋</div>
      <div class="passion-tile-label">Créer la mienne</div>
    </div>
  `;
  // Tuile masquée tant que la création est suspendue (hotfix 2026-08-30) : une
  // porte qui refuse au tap est un cul-de-sac. Le garde d'`openCreateCustomPassion`
  // reste en place — il couvre tout appelant que ce masquage oublierait.
  const _peutCreer = !(typeof passionsPersoSuspendues === "function" && passionsPersoSuspendues());
  const _avecCreation = !(filtre || !_peutCreer) && !!createTile;
  grid.innerHTML = tiles + (_avecCreation ? createTile : "");

  // Liaison locale aux SEULS enfants directs que ce gabarit vient de peindre,
  // dans l'ordre de `visibles`. Une tuile dont la position ne correspond pas
  // à l'identifiant attendu n'est pas reliée (contenu imprévu : on ne devine
  // pas). `innerHTML` a remplacé les nœuds précédents : aucun écouteur doublé.
  const _enfants = grid.querySelectorAll(":scope > .passion-tile");
  visibles.forEach(function (p, i) {
    const el = _enfants[i];
    if (!el || el.classList.contains("passion-tile-create") || el.getAttribute("data-passion") !== String(p.id)) return;
    const id = p.id;
    el.addEventListener("click", function () { togglePassion(id); });
  });
  if (_avecCreation) {
    const tuileCreer = _enfants[visibles.length];
    if (tuileCreer && tuileCreer.classList.contains("passion-tile-create")) {
      tuileCreer.addEventListener("click", function () { openCreateCustomPassion(); });
    }
  }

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
  // Écouteurs fixes (CSP, 2026-12-26) : l'identifiant vient de l'instantané
  // `ids`, pris au rendu, jamais du DOM. Seules les puces de la rangée que ce
  // gabarit vient de peindre sont visées, dans leur ordre. Bouton natif :
  // Entrée/Espace déclenchent déjà `click`.
  const ids = selectedPassions.slice();
  const rangee = hote.children[1];
  const chips = rangee ? rangee.querySelectorAll(":scope > button.onb-starter-chip") : [];
  ids.forEach(function (id, i) {
    const b = chips[i];
    if (!b || b.getAttribute("data-passion-depart") !== String(id)) return;
    b.addEventListener("click", function () { setStarterPassion(id); });
  });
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
      <button type="button" class="btn primary block" data-passion-suspendue-ok="1">J\'ai compris</button>\
    ');
    // Écouteur fixe (CSP, 2026-12-26) sur le DERNIER enfant du contenu : le
    // bouton que ce gabarit statique vient d'injecter.
    const contenuSusp = document.getElementById("modalContent");
    const okSusp = contenuSusp ? contenuSusp.lastElementChild : null;
    if (okSusp && okSusp.getAttribute("data-passion-suspendue-ok") === "1") {
      okSusp.addEventListener("click", function () { closeModal(); });
    }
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
        <button class="pill" id="creatorYes">Oui</button>
        <button class="pill" id="creatorNo">Non</button>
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
          <button type="button" class="emoji-chip ${i === 0 ? 'selected' : ''}" data-emoji="${escapeHtml(opt.emoji)}" data-color="${escapeHtml(opt.color)}">${opt.emoji}</button>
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

    <button class="btn primary block" data-passion-demande-envoyer="1">Envoyer ma demande</button>
  `);
  // Écouteurs fixes (CSP, 2026-12-26). La liste `pendingHTML` (demandes
  // locales) précède le gabarit : on ne relie que des nœuds de la partie FIXE,
  // repérés par leur position (dernière occurrence, dernier enfant), et les
  // arguments viennent de `palette`, jamais du DOM.
  (function () {
    const contenu = document.getElementById("modalContent");
    if (!contenu) return;
    const dernier = function (sel) { const l = contenu.querySelectorAll(sel); return l.length ? l[l.length - 1] : null; };
    const oui = dernier("#creatorYes"), non = dernier("#creatorNo");
    if (oui && non) {
      oui.addEventListener("click", function () { oui.classList.add("active"); non.classList.remove("active"); });
      non.addEventListener("click", function () { non.classList.add("active"); oui.classList.remove("active"); });
    }
    const pal = dernier("#customEmojiPalette");
    const puces = pal ? pal.querySelectorAll(":scope > button.emoji-chip") : [];
    palette.forEach(function (opt, i) {
      const b = puces[i];
      if (!b || b.getAttribute("data-emoji") !== opt.emoji) return;
      b.addEventListener("click", function () { selectCustomEmoji(opt.emoji, opt.color); });
    });
    const envoyer = contenu.lastElementChild;
    if (envoyer && envoyer.getAttribute("data-passion-demande-envoyer") === "1") {
      envoyer.addEventListener("click", function () { submitPassionRequest(); });
    }
  })();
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
