/* ═══════════════════════════════════════════════════════════════════════════
   BANDEAU « INSTALLER » — un lien partagé, puis UN bouton (2026-12-01)
   ═══════════════════════════════════════════════════════════════════════════
   Demande de Benjamin : « cliquer sur le lien et ensuite directement un bouton
   INSTALLER, tout très simple ».

   Mesuré avant ce lot (iPhone 13 et Pixel 7 émulés) : quelqu'un qui ouvre un
   lien partagé arrive DIRECTEMENT dans le fil (`first-run.js`, entrée directe) —
   le seul bouton « Installer l'application » vivait sur l'ancienne landing, qui
   n'est plus jamais montrée à un visiteur. Il n'y avait donc AUCUNE porte
   d'installation visible au premier clic, ni sur iPhone ni sur Android.

   Ce module pose un bandeau en bas du fil, au-dessus de la barre de navigation :
   [logo] PASSIO · « Installe l'app sur ton téléphone »  [INSTALLER]  [×]

   Au toucher de INSTALLER :
   • Android (Chrome, Edge, Samsung, Opera) : la fenêtre NATIVE d'installation
     (`beforeinstallprompt`, capté par platform.js). Un geste, une confirmation.
   • Android dans une appli (Instagram, Facebook, Messenger… = WebView) ou
     Firefox : ouverture du MÊME lien dans Chrome (`intent://`), qui sait installer.
   • iPhone : Apple n'autorise AUCUNE installation par un bouton, dans aucun
     navigateur. On montre donc le chemin EXACT du navigateur ouvert (2026-12-20,
     `cheminIPhone()`, seule autorité) :
       – Safari 26 et plus : Partager est rangé derrière « ··· » ;
       – Safari plus ancien : Partager est en bas (en haut à droite sur iPad) ;
       – Chrome, Edge, Firefox, Opera sous iOS 16.4+ : ils installent EUX-MÊMES
         (Partager → Sur l'écran d'accueil). Safari n'est plus que le repli ;
       – iOS plus ancien, ou appli (Instagram, Facebook, Google…) : « Ouvrir dans
         Safari » par `x-safari-https://`, et « Copier le lien » si l'appli hôte
         bloque ce schéma ou si l'iPhone ne le connaît pas.
     Porte permanente, compte ou non, bandeau fermé ou non : Paramètres →
     « Installer l'app » (`majBoutonInstaller`, app-02).

   Jamais de mur : le bandeau ne recouvre rien d'autre que le bas du fil, il
   n'apparaît que sur l'écran Découvrir (`body.screen-feed-active`), sous toute
   modale (z-index 900 < 10001), et × le range pour 3 jours. Une page fixe ne
   vit JAMAIS dans `#appMain` (WebKit) : le bandeau est un enfant de <body>.

   Coupures (un drapeau ne sait qu'ENLEVER) :
     localStorage.passio_ui_installer = "0"   ·   window.PASSIO_INSTALLER = false
   Verrou : tests/e2e/installer-bandeau.spec.js
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var CLE_FERME = "passio_installer_ferme_le";
  var PAUSE_APRES_FERMETURE_MS = 3 * 24 * 3600 * 1000;
  var ID = "installerBandeau";
  var ID_GUIDE = "installerGuide";

  function g(nom) { try { return window[nom]; } catch (e) { return undefined; } }
  var UA = navigator.userAgent || "";
  var IOS = !!g("_isIOS") || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  var ANDROID = /android/i.test(UA);
  var APPLI_CONNUE = /FBAN|FBAV|FB_IAB|Instagram|Messenger|LinkedInApp|Snapchat|musical_ly|Bytedance|Line\/|MicroMessenger|Twitter|Pinterest|GSA\//i;
  // iPad : signature de Mac depuis iPadOS 13 (aucune version d'iOS à y lire).
  var IPAD = IOS && (/ipad/i.test(UA) || /Macintosh/.test(UA));

  // Le chemin d'installation sur iPhone, d'après la seule signature (pure : les
  // tests lui passent des signatures réelles).
  //   "safari26" · "safari" · "chrome" · "edge" · "firefox" · "opera"
  //   → le navigateur ouvert sait installer ;
  //   "safari-requis" → il ne sait pas : passer par Safari.
  // ⚠️ Safari 26 FIGE « iPhone OS 18_x » dans sa signature : sa version se lit
  // dans « Version/26 », jamais dans le numéro d'iOS.
  function cheminIPhone(ua) {
    if (APPLI_CONNUE.test(ua)) return "safari-requis";
    var autre = /crios\//i.test(ua) ? "chrome" : /edgios\//i.test(ua) ? "edge"
      : /fxios\//i.test(ua) ? "firefox" : /opios\/|opt\/|opx\//i.test(ua) ? "opera" : "";
    if (autre) {
      // Avant iOS 16.4, Apple réservait l'installation à Safari. Version
      // illisible (iPad en signature de Mac) : on suppose un appareil à jour,
      // le repli Safari reste sous les étapes.
      var m = /OS (\d+)_(\d+)/.exec(ua);
      if (m && (Number(m[1]) < 16 || (Number(m[1]) === 16 && Number(m[2]) < 4))) return "safari-requis";
      return autre;
    }
    var v = /Version\/(\d+)/.exec(ua);
    // Vue web d'une appli inconnue : ni « Version/ » ni « Safari/ ».
    if (!v || !/safari\//i.test(ua)) return "safari-requis";
    return Number(v[1]) >= 26 ? "safari26" : "safari";
  }
  // Navigateur intégré d'une appli (Android) : WebView (`; wv)`) ou signature connue.
  var APPLI_ANDROID = ANDROID && (/; wv\)/.test(UA)
    || /FBAN|FBAV|FB_IAB|Instagram|Messenger|LinkedInApp|Snapchat|musical_ly|Bytedance|Line\/|MicroMessenger|Twitter/i.test(UA));
  var FIREFOX_ANDROID = ANDROID && /firefox/i.test(UA);

  function actif() {
    try { if (window.PASSIO_INSTALLER === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_ui_installer") === "0") return false; } catch (e) {}
    return true;
  }
  function dejaInstallee() {
    try { if (window.PassioPlatform && window.PassioPlatform.standalone) return true; } catch (e) {}
    try { if (window.PassioPlatform && window.PassioPlatform.installee()) return true; } catch (e) {}
    try { if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) return true; } catch (e) {}
    return false;
  }
  function fermeRecemment() {
    try {
      var t = Number(localStorage.getItem(CLE_FERME) || 0);
      return t > 0 && Date.now() - t < PAUSE_APRES_FERMETURE_MS;
    } catch (e) { return false; }
  }
  // Sous automate (Playwright, `navigator.webdriver`), le bandeau se tait : une
  // vingtaine de suites émulent un iPhone ou un Pixel, et un élément fixe imprévu
  // en bas du fil y intercepterait des clics. Sa propre suite l'appelle par
  // `passio_installer_test="1"` — clé de banc, sans effet hors automate.
  function sousAutomate() {
    try {
      if (!navigator.webdriver) return false;
      return localStorage.getItem("passio_installer_test") !== "1";
    } catch (e) { return false; }
  }
  function doitMontrer() {
    return actif() && (IOS || ANDROID) && !sousAutomate() && !dejaInstallee() && !fermeRecemment();
  }

  function logo() {
    try { if (typeof LOGO_SRC === "string" && LOGO_SRC) return LOGO_SRC; } catch (e) {}
    return "icon-192.png";
  }

  function poserStyles() {
    if (document.getElementById("installerStyles")) return;
    var s = document.createElement("style");
    s.id = "installerStyles";
    s.textContent = [
      "#" + ID + "{position:fixed;left:50%;transform:translateX(-50%);width:calc(100% - 24px);max-width:416px;",
      "bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:900;display:flex;align-items:center;gap:10px;",
      "background:#fff;border:1px solid rgba(124,58,237,.18);border-radius:18px;padding:10px 8px 10px 10px;",
      "box-shadow:0 10px 32px rgba(76,29,149,.22);animation:installerEntree .35s cubic-bezier(.16,1,.3,1) both;}",
      "body:not(.screen-feed-active) #" + ID + "{display:none;}",
      "@keyframes installerEntree{from{opacity:0;transform:translate(-50%,16px)}to{opacity:1;transform:translate(-50%,0)}}",
      "#" + ID + " img{width:40px;height:40px;border-radius:11px;flex-shrink:0;}",
      "#" + ID + " .installer-txt{flex:1;min-width:0;line-height:1.25;}",
      "#" + ID + " .installer-nom{font-weight:900;font-size:15px;color:#1e0a3c;}",
      "#" + ID + " .installer-sous{font-size:12px;color:#6b7280;}",
      "#" + ID + " .installer-go{border:0;border-radius:12px;padding:0 16px;min-height:44px;font-size:14px;font-weight:900;",
      "letter-spacing:.04em;color:#fff;background:linear-gradient(135deg,#6d28d9,#8b5cf6);box-shadow:0 4px 14px rgba(109,40,217,.35);cursor:pointer;}",
      "#" + ID + " .installer-go:active{transform:scale(.96);}",
      "#" + ID + " .installer-x{border:0;background:transparent;color:#9ca3af;font-size:20px;min-width:36px;min-height:44px;cursor:pointer;}",
      "#" + ID_GUIDE + "{position:fixed;inset:0;z-index:99998;background:rgba(10,0,30,.62);display:flex;align-items:flex-end;justify-content:center;}",
      "#" + ID_GUIDE + " .installer-feuille{background:#fff;width:100%;max-width:440px;border-radius:24px 24px 0 0;",
      "box-sizing:border-box;max-height:100%;overflow-y:auto;padding:22px 20px calc(20px + env(safe-area-inset-bottom,0px));animation:installerEntreeG .3s ease both;}",
      "#" + ID_GUIDE + ".installer-avec-fleche .installer-feuille{padding-bottom:calc(84px + env(safe-area-inset-bottom,0px));}",
      "@keyframes installerEntreeG{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}",
      "#" + ID_GUIDE + " h3{margin:0 0 14px;font-size:18px;font-weight:900;color:#1e0a3c;text-align:center;}",
      "#" + ID_GUIDE + " ol{margin:0 0 16px;padding:0;list-style:none;counter-reset:e;}",
      "#" + ID_GUIDE + " li{counter-increment:e;display:flex;align-items:center;gap:12px;padding:10px 12px;margin-bottom:8px;",
      "background:#f5f3ff;border-radius:14px;font-size:15px;color:#1f1235;line-height:1.35;}",
      "#" + ID_GUIDE + " li::before{content:counter(e);flex-shrink:0;width:28px;height:28px;border-radius:50%;background:#7c3aed;",
      "color:#fff;font-weight:900;display:flex;align-items:center;justify-content:center;font-size:14px;}",
      "#" + ID_GUIDE + " .installer-note{font-size:12px;color:#6b7280;text-align:center;margin:0 0 12px;}",
      "#" + ID_GUIDE + " button{width:100%;min-height:48px;border:0;border-radius:14px;font-size:15px;font-weight:800;cursor:pointer;margin-top:6px;}",
      "#" + ID_GUIDE + " .installer-principal{color:#fff;background:linear-gradient(135deg,#6d28d9,#8b5cf6);}",
      "#" + ID_GUIDE + " .installer-secours{color:#6d28d9;background:#ede9fe;}",
      "#" + ID_GUIDE + " .installer-second{color:#6d28d9;background:transparent;}",
      "#" + ID_GUIDE + " .installer-fleche{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));",
      "transform:translateX(-50%);font-size:44px;color:#7c3aed;animation:installerRebond 1s ease-in-out infinite;pointer-events:none;}",
      "@keyframes installerRebond{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,10px)}}",
      "@media (prefers-reduced-motion:reduce){#" + ID + ",#" + ID_GUIDE + " .installer-feuille,#" + ID_GUIDE + " .installer-fleche{animation:none;}}",
    ].join("");
    (document.head || document.body).appendChild(s);
  }

  function retirerBandeau() {
    var b = document.getElementById(ID);
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }
  function fermerGuide() {
    var gd = document.getElementById(ID_GUIDE);
    if (gd && gd.parentNode) gd.parentNode.removeChild(gd);
  }

  function bouton(classe, texte, action) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = classe;
    b.textContent = texte;
    b.addEventListener("click", action);
    return b;
  }

  // Guide plein écran (bas de page). `etapes` = textes simples, jamais de contenu
  // utilisateur : textContent, aucun innerHTML.
  function montrerGuide(titre, etapes, opts) {
    opts = opts || {};
    fermerGuide();
    poserStyles();
    var fond = document.createElement("div");
    fond.id = ID_GUIDE;
    fond.setAttribute("role", "dialog");
    fond.setAttribute("aria-modal", "true");
    fond.setAttribute("aria-label", titre);
    fond.addEventListener("click", function (e) { if (e.target === fond) fermerGuide(); });
    var f = document.createElement("div");
    f.className = "installer-feuille";
    var h = document.createElement("h3");
    h.textContent = titre;
    f.appendChild(h);
    if (opts.principal) f.appendChild(bouton("installer-principal", opts.principal.texte, opts.principal.action));
    if (etapes && etapes.length) {
      if (opts.principal) {
        var n = document.createElement("p");
        n.className = "installer-note";
        n.style.marginTop = "14px";
        n.textContent = "Si rien ne s'ouvre :";
        f.appendChild(n);
      }
      var ol = document.createElement("ol");
      etapes.forEach(function (t) { var li = document.createElement("li"); li.textContent = t.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»"); ol.appendChild(li); });
      f.appendChild(ol);
    }
    if (opts.note) {
      var p = document.createElement("p");
      p.className = "installer-note";
      p.textContent = opts.note;
      f.appendChild(p);
    }
    if (opts.secours) {
      if (opts.titreSecours) {
        var q = document.createElement("p");
        q.className = "installer-note";
        q.style.margin = "0";
        q.textContent = opts.titreSecours;
        f.appendChild(q);
      }
      opts.secours.forEach(function (x) { f.appendChild(bouton("installer-secours", x.texte, x.action)); });
    }
    f.appendChild(bouton("installer-second", "Fermer", fermerGuide));
    fond.appendChild(f);
    if (opts.fleche) {
      fond.className = "installer-avec-fleche";
      var fl = document.createElement("div");
      fl.className = "installer-fleche";
      fl.setAttribute("aria-hidden", "true");
      fl.textContent = "⬇";
      fond.appendChild(fl);
    }
    document.body.appendChild(fond);
  }

  function lienCourant() {
    try { return location.href; } catch (e) { return "https://passio-app.netlify.app/"; }
  }

  // Le même lien, ouvert dans Chrome (Android). Le fragment ne survit pas à la
  // syntaxe `intent://…#Intent;…` ; chemin et paramètres (liens courts, `?plk`) oui.
  function intentChrome() {
    var u = lienCourant().split("#")[0];
    var sansSchema = u.replace(/^https?:\/\//, "");
    return "intent://" + sansSchema + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url="
      + encodeURIComponent(u) + ";end";
  }

  // Le même lien, ouvert dans Safari (iOS 17+), chemin, paramètres et fragment compris.
  function lienSafari() { return "x-safari-" + lienCourant().replace(/^http:/, "https:"); }

  function copierLien(b) {
    function dire(ok) { b.textContent = ok ? "Lien copié ✅ Colle-le dans Safari" : "Copie impossible : tape passio-app.netlify.app dans Safari"; }
    function secours() {
      var ok = false;
      try {
        var t = document.createElement("textarea");
        t.value = lienCourant();
        t.setAttribute("readonly", "");
        t.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px;";
        document.body.appendChild(t);
        t.select();
        t.setSelectionRange(0, t.value.length);
        ok = document.execCommand("copy");
        document.body.removeChild(t);
      } catch (e) {}
      dire(ok);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lienCourant()).then(function () { dire(true); }, secours);
        return;
      }
    } catch (e) {}
    secours();
  }
  function gesteSafari() { try { location.href = lienSafari(); } catch (e) {} }
  var OUVRIR_SAFARI = { texte: "🧭  Ouvrir dans Safari", action: gesteSafari };
  var COPIER_LIEN = { texte: "🔗  Copier le lien pour Safari", action: function () { copierLien(this); } };

  var ETAPE_CHOISIR = "Fais défiler et choisis « Sur l'écran d'accueil » (parfois sous « En voir plus »)";
  var ETAPE_AJOUTER = "Touche « Ajouter », puis ouvre PASSIO depuis son icône";
  // L'app de l'écran d'accueil ne partage pas la session du navigateur : sans
  // cette phrase, la personne croit devoir refaire un compte.
  var NOTE_COMPTE = "Tu as déjà un compte ? Garde-le : connecte-toi avec dans l'app.";

  function guideIPhone() {
    var chemin = cheminIPhone(UA);
    var titre = IPAD ? "Installer PASSIO sur ton iPad" : "Installer PASSIO sur ton iPhone";
    if (chemin === "safari-requis") {
      montrerGuide(titre, [
        "Copie le lien avec le bouton ci-dessous",
        "Ouvre Safari et colle le lien dans la barre d'adresse",
        "Dans Safari, touche à nouveau INSTALLER",
      ], { principal: OUVRIR_SAFARI, secours: [COPIER_LIEN], note: "Ici, l'installation passe par Safari. " + NOTE_COMPTE });
      return;
    }
    var premiere = {
      safari26: "Touche ··· à côté de l'adresse, puis « Partager » ⬆️ (ou directement ⬆️ s'il est visible)",
      safari: IPAD ? "Touche le bouton Partager ⬆️ en haut à droite" : "Touche le bouton Partager ⬆️ en bas de l'écran",
      chrome: "Touche le bouton Partager ⬆️ dans la barre d'adresse",
      edge: "Touche le menu ··· ou ≡, puis « Partager » ⬆️",
      firefox: "Touche Partager ⬆️ dans la barre d'adresse, ou le menu ≡ puis « Partager »",
      opera: "Ouvre le menu du navigateur, puis « Partager » ⬆️",
    }[chemin];
    var safari = chemin === "safari" || chemin === "safari26";
    montrerGuide(titre, [premiere, ETAPE_CHOISIR, ETAPE_AJOUTER], {
      fleche: chemin === "safari" && !IPAD,
      // Même dans « Safari » : la page ouverte DANS une appli (SFSafariViewController)
      // porte exactement la signature de Safari, sans proposer l'installation.
      secours: safari ? [OUVRIR_SAFARI] : [OUVRIR_SAFARI, COPIER_LIEN],
      titreSecours: "Tu ne vois pas « Sur l'écran d'accueil » ?",
      note: NOTE_COMPTE,
    });
  }

  function guideAndroidMenu() {
    var samsung = /samsungbrowser/i.test(UA);
    montrerGuide("Installer PASSIO", samsung
      ? ["Touche le menu ≡ en bas de l'écran", "Choisis « Ajouter la page à » puis « Écran d'accueil »"]
      : ["Touche le menu ⋮ en haut à droite", "Choisis « Installer l'application » (ou « Ajouter à l'écran d'accueil »)"],
      { note: "Ton navigateur n'a pas encore proposé l'installation directe." });
  }

  function attendrePrompt(ms) {
    return new Promise(function (res) {
      if (window._pwaPrompt) return res(window._pwaPrompt);
      var t = 0, iv = setInterval(function () {
        t += 250;
        if (window._pwaPrompt || t >= ms) { clearInterval(iv); res(window._pwaPrompt || null); }
      }, 250);
    });
  }

  function installee() {
    retirerBandeau();
    fermerGuide();
    try { localStorage.setItem("passio_pwa_installed", "1"); } catch (e) {}
    try { var ins = document.getElementById("authInstallTop"); if (ins) ins.style.display = "none"; } catch (e) {}
    try { if (typeof toast === "function") toast("PASSIO installée ! 🎉", "success"); } catch (e) {}
  }

  function installer() {
    if (IOS) { guideIPhone(); return Promise.resolve("guide"); }
    if (APPLI_ANDROID || FIREFOX_ANDROID) {
      try { location.href = intentChrome(); } catch (e) {}
      return Promise.resolve("chrome");
    }
    return attendrePrompt(window._pwaPrompt ? 0 : 3000).then(function (p) {
      if (!p) { guideAndroidMenu(); return "guide"; }
      try {
        p.prompt();
        return p.userChoice.then(function (r) {
          window._pwaPrompt = null;
          if (r && r.outcome === "accepted") { installee(); return "accepte"; }
          return "refuse";
        }, function () { return "erreur"; });
      } catch (e) { guideAndroidMenu(); return "guide"; }
    });
  }

  function montrerBandeau() {
    if (!doitMontrer() || document.getElementById(ID) || !document.body) return;
    poserStyles();
    var b = document.createElement("div");
    b.id = ID;
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Installer l'application PASSIO");
    var img = document.createElement("img");
    img.src = logo();
    img.alt = "";
    var txt = document.createElement("div");
    txt.className = "installer-txt";
    var nom = document.createElement("div");
    nom.className = "installer-nom";
    nom.textContent = "PASSIO";
    var sous = document.createElement("div");
    sous.className = "installer-sous";
    sous.textContent = "Installe l'app sur ton téléphone";
    txt.appendChild(nom);
    txt.appendChild(sous);
    var go = bouton("installer-go", "INSTALLER", function () {
      // Android peut attendre jusqu'à 3 s la proposition du navigateur : le
      // bouton le dit, au lieu de sembler mort.
      go.disabled = true;
      go.textContent = "…";
      Promise.resolve(installer()).then(fin, fin);
      function fin() { go.disabled = false; go.textContent = "INSTALLER"; }
    });
    var x = bouton("installer-x", "×", function () {
      try { localStorage.setItem(CLE_FERME, String(Date.now())); } catch (e) {}
      retirerBandeau();
    });
    x.setAttribute("aria-label", "Plus tard");
    b.appendChild(img);
    b.appendChild(txt);
    b.appendChild(go);
    b.appendChild(x);
    document.body.appendChild(b);
  }

  window.addEventListener("appinstalled", installee);

  window.PassioInstaller = Object.freeze({
    installer: installer,
    montrer: montrerBandeau,
    // Téléphone ou tablette, et l'app pas encore installée : ce que lit l'entrée
    // des Paramètres. Le × du bandeau n'y change rien : c'est une porte demandée.
    proposable: function () { return actif() && (IOS || ANDROID) && !dejaInstallee(); },
    _cheminIPhone: cheminIPhone,
    _intentChrome: intentChrome,
    _lienSafari: lienSafari,
  });

  // DÈS LA PREMIÈRE OUVERTURE, DE NOUVEAU (2026-12-04). Benjamin : « Il faut
  // remettre la possibilité d'installer passio dès la première ouverture ».
  // La veille au soir (#1200), le bandeau avait été réservé à un compte connecté
  // (`proposerInstallationCompte`, retiré) : un visiteur arrivé par un lien
  // partagé — Instagram compris — n'avait plus AUCUNE porte d'installation.
  // Il repart donc au chargement, pour tout visiteur sur téléphone, avec ou sans
  // compte. Ses règles ne changent pas : fil seulement, jamais de mur, × = 3 jours.
  // La proposition sous « ✅ Compte créé ! » (#authInstallTop, app-09) reste.
  function demarrer() { setTimeout(montrerBandeau, 1200); }
  if (document.readyState === "complete") demarrer();
  else window.addEventListener("load", demarrer, { once: true });
})();
