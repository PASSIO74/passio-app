/* ═══════════════════════════════════════════════════════════════════════════
   LES NOTIFICATIONS S'ACTIVENT TOUTES SEULES — autant que le téléphone le permet
   (2026-12-28)
   ═══════════════════════════════════════════════════════════════════════════
   Demande de Benjamin : « que les notifications soient automatiquement activées à
   l'installation de l'app ».

   ⚠️ AUCUNE APPLICATION N'A LE DROIT DE S'EN PASSER : Android (depuis 13) et l'iPhone
   exigent l'accord de la personne, dans LEUR fenêtre. Ce module pose donc la question
   LUI-MÊME, sans qu'on ait à la chercher dans les réglages. Mesuré avant : 5 comptes
   actifs sur 13 avaient les alertes ; la question n'était posée qu'à la première
   conversation ouverte, ou après « Je participe ».

   • App installée sur Android, ou sur ordinateur, et application iPhone : la fenêtre du
     système s'ouvre d'elle-même, dès que l'app est au repos. Un seul appui : « Autoriser ».
   • App ajoutée à l'écran d'accueil d'un iPhone : Apple exige un toucher DANS la page —
     une carte, un bouton « Activer », puis la fenêtre d'Apple.
   • Simple onglet de navigateur : la même carte (une fenêtre du système à l'ouverture d'un
     site est ce que les navigateurs punissent en coupant la question pour de bon).

   JAMAIS à un visiteur : sans compte, il n'y a personne à prévenir (`push_subscriptions` est
   une ligne DE COMPTE) — la question vient à la connexion. Jamais deux fois un refus : une
   fois « denied », le système ne la repose plus, et les réglages expliquent comment revenir.
   Sans réponse : le lendemain. « Plus tard » : 3 jours, puis 7, puis 30.
   Déjà accordée : rien à l'écran, `ensureCallPushSubscription` abonne l'appareil au démarrage.

   Coupures : localStorage.passio_alertes_auto_v1 = "0"  ·  window.PASSIO_ALERTES_AUTO = false
   Verrou : tests/e2e/alertes-auto.spec.js
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var CLE_COUPURE = "passio_alertes_auto_v1";
  var CLE_ETAT = "passio_alertes_auto_etat";
  var ID = "bandeauAlertes";
  var JOUR_MS = 864e5;
  var PAUSES_J = [3, 7, 30];          // après le 1er, le 2e, puis chaque « Plus tard »
  var REPOS_MS = 2500;                // l'app finit de s'ouvrir
  var ESSAI_MS = 2000, ESSAIS_MAX = 60;
  var CARTE_VISIBLE_S = 60;
  var SANS_AFFICHAGE_MS = 700;        // une réponse plus rapide qu'un doigt : rien ne s'est affiché
  var demarre = false;

  function actif() {
    try { if (window.PASSIO_ALERTES_AUTO === false) return false; } catch (e) {}
    try { if (localStorage.getItem(CLE_COUPURE) === "0") return false; } catch (e) {}
    return true;
  }
  // Sous automate, silence (même règle que `installer-bandeau.js`) : une carte imprévue
  // au bas du fil intercepterait les clics d'une centaine de suites.
  function sousAutomate() {
    try { return !!navigator.webdriver && localStorage.getItem("passio_alertes_auto_test") !== "1"; } catch (e) { return false; }
  }
  function permission() {
    try { return typeof Notification === "undefined" ? "" : String(Notification.permission || ""); } catch (e) { return ""; }
  }
  function compte() {
    try {
      if (typeof _uidEstUnCompte !== "function" || !_uidEstUnCompte() || !window._supaReal) return false;
      return !(typeof sessionExpiree === "function" && sessionExpiree());
    } catch (e) { return false; }
  }
  function installee() {
    try { if (window.PassioPlatform && window.PassioPlatform.standalone) return true; } catch (e) {}
    try { if (navigator.standalone === true || /^android-app:\/\//.test(document.referrer || "")) return true; } catch (e) {}
    try { return ["standalone", "fullscreen", "minimal-ui"].some(function (m) { return window.matchMedia("(display-mode: " + m + ")").matches; }); } catch (e) { return false; }
  }
  function mode() {
    if (window.PassioPushIOS) return "app_iphone";
    if (!installee()) return "onglet";
    var iphone = !!window._isIOS || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    return iphone ? "iphone_accueil" : "installee";
  }
  function sansToucher() { var m = mode(); return m === "app_iphone" || m === "installee"; }

  // ── La mémoire de l'appareil (la permission est celle de l'appareil, pas du compte) ──
  function lire() {
    try {
      var e = JSON.parse(localStorage.getItem(CLE_ETAT) || "null");
      if (e && typeof e.n === "number" && typeof e.le === "number") return e;
    } catch (e) {}
    return { n: 0, le: 0 };
  }
  function noter(plusTard) {
    try { localStorage.setItem(CLE_ETAT, JSON.stringify({ n: lire().n + (plusTard ? 1 : 0), le: Date.now() })); } catch (e) {}
  }
  function enRepos() {
    var e = lire();
    if (!e.le) return false;
    var jours = e.n ? PAUSES_J[Math.min(e.n, PAUSES_J.length) - 1] : 1;
    var ecoule = Date.now() - e.le;
    return ecoule >= 0 && ecoule < jours * JOUR_MS;
  }

  /** Ce qu'il faut faire, sans rien afficher : "demander" · "proposer" · une raison de se taire. */
  function verdict() {
    if (!actif()) return "coupe";
    if (sousAutomate()) return "automate";
    if (!compte()) return "sans_compte";
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "non_supporte";
    var p = permission();
    if (p === "granted") return "deja";
    if (p !== "default") return p === "denied" ? "refuse" : "non_supporte";
    if (enRepos()) return "repos";
    return sansToucher() ? "demander" : "proposer";
  }

  // L'app est-elle au repos ? Ni fenêtre, ni story, ni direct, ni page ouverte, ni saisie :
  // la question ne coupe jamais un geste en cours, et la carte ne couvre pas un champ.
  function affiche(id) { var el = document.getElementById(id); return !!el && el.getClientRects().length > 0; }
  function occupe() {
    try {
      if (document.visibilityState !== "visible") return true;
      if (["modalBackdrop", "storyViewer", "tourOverlay", "conv-fullpage"].some(function (id) {
        var el = document.getElementById(id); return !!el && el.classList.contains("active");
      })) return true;
      if (["onboarding", "eventDetailPage", "postDetailPage", "callOverlay", "vliveOverlay", "pwdRecoveryOverlay", "installerGuide",
        "installerBandeau", "bandeauRappels", "bandeauInviterAmi"].some(affiche)) return true;
      if (window._call || window._callIncoming || window._vliveHost || window._vliveView) return true;
      if (typeof reelsState !== "undefined" && reelsState && reelsState.open) return true;
      var f = document.activeElement;
      return !!f && (f.tagName === "INPUT" || f.tagName === "TEXTAREA" || f.isContentEditable === true);
    } catch (e) { return true; }
  }

  function mesurer(etape) { try { if (window.tel && tel.action) tel.action("alertes_auto", { v: 1, etape: etape, mode: mode() }); } catch (e) {} }
  function dire(texte, ton) { try { if (typeof toast === "function") toast(texte, ton); } catch (e) {} }

  // Pose la question du système, puis abonne l'appareil. `toucher` : appelée depuis un clic.
  function demander(toucher) {
    var debut = Date.now(), reponse = null;
    noter(false);
    mesurer("demande");
    try { reponse = Notification.requestPermission(); } catch (e) {}
    return Promise.resolve(reponse).catch(function () {}).then(function () {
      var p = permission();   // l'état FAIT FOI, pas la valeur rendue (vieux Safari : un rappel, pas une promesse)
      if (p === "default" && !toucher && Date.now() - debut < SANS_AFFICHAGE_MS) { montrerCarte(); return "carte"; }
      if (p === "default") noter(true);
      mesurer(p === "granted" ? "accordee" : p === "denied" ? "refusee" : "plus_tard");
      if (p !== "granted") return p;
      return Promise.resolve(typeof ensureCallPushSubscription === "function" ? ensureCallPushSubscription() : false).then(function (ok) {
        // La promesse suit le verdict : sans ligne `push_subscriptions`, rien ne sonnera.
        if (ok === true) dire("Notifications activées : ton téléphone te prévient, même PASSIO fermée", "success");
        else { mesurer("abonnement_ko"); dire("Notifications autorisées — PASSIO finira de les activer à la prochaine ouverture", "info"); }
        return p;
      });
    });
  }

  function retirerCarte() {
    var c = document.getElementById(ID);
    if (!c) return;
    if (c._veille) clearInterval(c._veille);
    c.remove();
  }
  function element(balise, classe, texte) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte) e.textContent = texte;
    return e;
  }
  function montrerCarte() {
    if (document.getElementById(ID) || !document.body) return;
    var c = element("div", "bandeau-rappels");
    c.id = ID;
    c.setAttribute("role", "region");
    c.setAttribute("aria-label", "Activer les notifications");
    var texte = element("div", "bandeau-rappels-texte");
    texte.appendChild(element("div", "bandeau-rappels-titre", "Active tes notifications 🔔"));
    texte.appendChild(element("div", "bandeau-rappels-sous", "Messages, commentaires, abonnés, activités : ton téléphone te prévient, même PASSIO fermée."));
    var actions = element("div", "bandeau-rappels-actions");
    var oui = element("button", "btn primary", "Activer"), tard = element("button", "btn ghost", "Plus tard");
    oui.type = tard.type = "button";
    // Le clic EST le toucher qu'exige Apple : la question part DANS l'écouteur, sans attente.
    oui.addEventListener("click", function () { retirerCarte(); demander(true); });
    tard.addEventListener("click", function () { retirerCarte(); noter(true); mesurer("plus_tard"); });
    actions.appendChild(oui); actions.appendChild(tard);
    c.appendChild(texte); c.appendChild(actions);
    document.body.appendChild(c);
    noter(false);
    mesurer("carte");
    // Elle s'efface devant ce qu'on ouvre, revient après, et part seule au bout d'une minute vue.
    var vue = 0;
    c._veille = setInterval(function () {
      if (permission() !== "default") { retirerCarte(); return; }
      var cachee = occupe();
      c.style.display = cachee ? "none" : "";
      if (!cachee && ++vue >= CARTE_VISIBLE_S) retirerCarte();
    }, 1000);
  }

  function essayer(reste) {
    var v = verdict();
    if (v !== "demander" && v !== "proposer") return;
    if (occupe()) { if (reste > 0) setTimeout(function () { essayer(reste - 1); }, ESSAI_MS); return; }
    if (v === "demander") demander(false); else montrerCarte();
  }

  window.PassioAlertes = Object.freeze({
    // Une fois par ouverture, quand un COMPTE est connecté (`supaSubscribe`, app-08l) —
    // au lancement, ou juste après une connexion.
    demarrer: function () { if (demarre) return; demarre = true; setTimeout(function () { essayer(ESSAIS_MAX); }, REPOS_MS); },
    // Le bouton « Activer » de la cloche : le même geste, tout de suite.
    activer: function () { retirerCarte(); return demander(true); },
    _verdict: verdict, _mode: mode, _occupe: occupe,
  });
})();
