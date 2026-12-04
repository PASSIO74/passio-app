    // ═══ MODE PRODUCTION : logs désactivés ═══
    // Pour réactiver les logs : localStorage.setItem("passio_debug", "1") puis recharger.
    (function() {
      try {
        window.PASSIO_DEBUG = localStorage.getItem("passio_debug") === "1"
          || location.hostname === "localhost" || location.hostname === "127.0.0.1";
      } catch (e) { window.PASSIO_DEBUG = false; }
      if (!window.PASSIO_DEBUG) {
        console.log = function() {};
        console.debug = function() {};
        console.info = function() {}; // même sort que log/debug (warn/error restent)
      }
    })();

    // ═══ MONITORING : remonte les erreurs JS dans Supabase (table client_errors) ═══
    // platform.js est chargé dans <head>, AVANT app-08 qui crée le client et fait
    // `window.supa = supa`. Les erreurs survenant pendant le boot (les plus
    // utiles) arrivent donc avant que window.supa existe → on les met en file et
    // on les vide dès que le client est prêt.
    (function() {
      var sent = 0;
      var pending = [];

      // ─── Bug connu de Safari : pas un défaut de PASSIO ───────────────────
      // Les contrôles vidéo INTÉGRÉS à Safari lisent une variable qui n'existe
      // pas (`EmptyRanges`) quand le navigateur a déjà libéré la vidéo. Corrigé
      // chez WebKit le 2026-07-04 (bug 318284, commit b13f9879ad3), encore vu sur
      // Safari 26.6.2. Mesuré le 2026-11-03 : 10 erreurs en une seconde sur un
      // seul appareil, juste avant que l'onglet soit masqué ou fermé — « Pic
      // d'erreurs » levé et les 5 remontées de la session consommées.
      //
      // Signature volontairement étroite : le nom de la variable, un des trois
      // accesseurs fautifs en tête de pile, et AUCUNE adresse dans la pile ni la
      // source. Une ligne de PASSIO porte toujours une adresse : une erreur de
      // notre code ne peut pas passer pour celle-ci.
      function estBugVideoSafari(message, source, pile) {
        var p = String(pile || "").trim();
        if (String(message || "").indexOf("EmptyRanges") < 0) return false;
        if (String(source || "").indexOf("://") >= 0) return false;
        if (!/^(buffered|played|seekable)@/.test(p)) return false;
        return !/@(?!\[native code\])\S/.test(p);
      }
      window.passioBugVideoSafari = estBugVideoSafari;

      // ─── Ne pas remonter depuis localhost ────────────────────────────────
      // Il n'existe qu'UNE base : ce qui part d'ici atterrit dans la table de
      // PRODUCTION. Or la suite e2e provoque des erreurs VOLONTAIRES — le spec
      // d'échappement vérifie qu'une charge hostile rend le handler non
      // compilable, et le `SyntaxError` qui en résulte EST la preuve que
      // l'attaque est inerte.
      //
      // Mesuré le 2026-08-16 : « Unexpected token ')' » occupait la PREMIÈRE
      // place du monitoring avec 55 occurrences et 55 clients distincts, toutes
      // venant de 127.0.0.1. Une vraie erreur d'un vrai testeur serait passée
      // inaperçue dessous — c'est exactement ce qu'une table d'erreurs ne doit
      // jamais faire. Même raisonnement que pour la télémétrie (localhost en
      // opt-in strict depuis ce jour-là).
      //
      // `?monitoring=1` force la remontée pour déboguer la chaîne elle-même.
      var MONITORING_ACTIF = (function() {
        try {
          if (new URLSearchParams(location.search).get("monitoring") === "1") return true;
          return location.hostname !== "localhost" && location.hostname !== "127.0.0.1";
        } catch (e) { return true; }   // en cas de doute, on remonte
      })();
      function doInsert(payload) {
        try { window.supa.from("client_errors").insert(payload).then(function(){}, function(){}); } catch (e) {}
      }
      // ⚠️ `window.supa` existe dès le PARSE d'app-08 : c'est le stub noop, dont
      // l'insert ne part nulle part. Vider la file dessus jetait justement les
      // erreurs les plus utiles — celles du boot — alors que le vrai client
      // arrive une à deux secondes plus tard. On attend `_supaReal`.
      function flush() {
        if (!window._supaReal) return;
        while (pending.length) doInsert(pending.shift());
      }
      function report(message, source, line, col, stackText) {
        try {
          if (!MONITORING_ACTIF) return;
          // La case « Mesure d'usage » annonce « écrans ouverts, erreurs » : un refus couvre ce chemin (audit 2026-11-06).
          try { if (localStorage.getItem("passio_telemetry") === "0") return; } catch (e) {}
          if (sent >= 5) return; // max 5 erreurs par session (anti-spam)
          sent++;
          var payload = {
            message: String(message).slice(0, 500),
            source: String(source || "").replace(/[?#].*$/, "").slice(0, 200),
            line: line || null,
            stack: String(stackText || "").replace(/([?#&](?:access_token|refresh_token|token|code)=)[^\s&#)]+/gi, "$1[retiré]").slice(0, 1500),
            url: location.pathname,
            ua: navigator.userAgent.slice(0, 200),
            uid: window.MY_UID || null,
          };
          if (window._supaReal) doInsert(payload);
          else pending.push(payload); // boot (ou stub noop) : on garde pour plus tard
        } catch (e) {}
      }
      window.addEventListener("error", function(e) {
        var pile = e.error && e.error.stack;
        if (estBugVideoSafari(e.message, e.filename, pile)) return;
        report(e.message, e.filename, e.lineno, e.colno, pile);
        flush();
      });
      window.addEventListener("unhandledrejection", function(e) {
        var r = e.reason || {};
        report("Promise rejetée: " + (r.message || String(r)).slice(0, 300), "", null, null, r.stack);
        flush();
      });
      // Vide la file dès que le client Supabase est dispo (boot ~ quelques s).
      var tries = 0;
      var iv = setInterval(function() {
        tries++;
        if (window._supaReal) flush();
        if (window._supaReal || tries > 40) clearInterval(iv); // abandon après ~20s
      }, 500);
    })();

    var _ua           = navigator.userAgent;
    var _isIOS        = /iphone|ipad|ipod/i.test(_ua) && !window.MSStream;
    var _isAndroid    = /android/i.test(_ua);
    var _isWindows    = /windows/i.test(_ua);
    var _isMac        = /mac os x/i.test(_ua) && !_isIOS;
    var _isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    // _pwaInstalled : référencé par app-09 (et pwa-landing.js, retiré le 2026-12-03) mais jamais déclaré
    // → « ReferenceError: _pwaInstalled is not defined » (4310 erreurs en 3 j).
    // Vrai si l'app tourne en standalone OU déjà installée (flag persistant).
    var _pwaInstalled = _isStandalone;
    try { _pwaInstalled = _pwaInstalled || localStorage.getItem('passio_pwa_installed') === '1'; } catch (e) {}
    window.addEventListener('appinstalled', function () {
      _pwaInstalled = true;
      try { localStorage.setItem('passio_pwa_installed', '1'); } catch (e) {}
    });

    // Navigateur actuel
    var _isChrome   = /chrome|chromium/i.test(_ua) && !/edg|opr|samsungbrowser|crios/i.test(_ua);
    var _isEdge     = /edg(e|\/)/i.test(_ua);
    var _isSamsung  = /samsungbrowser/i.test(_ua);
    var _isOpera    = /opr\//i.test(_ua);
    var _isFirefox  = /firefox|fxios/i.test(_ua);
    var _isSafari   = /safari/i.test(_ua) && !/chrome|crios|chromium/i.test(_ua);
    var _isIOSSafari= _isIOS && _isSafari;
    var _isIOSOther = _isIOS && !_isIOSSafari;

    // Navigateur compatible PWA install natif ?
    var _supportsPWA = _isChrome || _isEdge || _isSamsung || _isOpera;

    window._pwaPrompt = null;

    // ⚠️ DEV-05 (2026-09-15) : l'audit cherchait `window.PassioPlatform` pour
    // distinguer navigateur et application installée — il n'existait pas. Le
    // voici, en LECTURE (instantané figé ; `installee()` est une fonction parce
    // que `appinstalled` peut arriver après). La télémétrie n'en dépend PAS :
    // elle mesure le mode elle-même (`meta.mode`, telemetry.js), ce qui la rend
    // juste même si ce fichier n'est pas encore chargé ou vient du cache.
    window.PassioPlatform = Object.freeze({
      standalone: _isStandalone,
      installee: function () { return _pwaInstalled; },
      ios: _isIOS, android: _isAndroid, windows: _isWindows, mac: _isMac,
      supportePWA: _supportsPWA,
      deploiementPassio: _estDeploiementPassio(),
    });

    // Sommes-nous déjà sur un déploiement PASSIO ? L'adresse canonique, mais
    // AUSSI les previews de PR et de branche (`pr-232--passio-app.netlify.app`,
    // `<branche>--passio-app.netlify.app`), que Netlify sert sous un sous-domaine
    // — donc sous une ORIGINE différente. Les redirections ci-dessous ne doivent
    // jamais faire quitter un de ces déploiements : elles ramèneraient en
    // production quelqu'un venu tester autre chose.
    function _estDeploiementPassio() {
      try {
        var h = window.location.hostname || '';
        return h === 'passio-app.netlify.app' || /--passio-app\.netlify\.app$/.test(h);
      } catch (e) { return false; }
    }

    if (!_isStandalone) {

      // ══ ANDROID / DESKTOP compatible ══
      // Stocke le prompt natif dès qu'il arrive, puis le déclenche automatiquement
      window.addEventListener('beforeinstallprompt', function(e) {
        e.preventDefault();
        window._pwaPrompt = e;
        // NE PAS appeler e.prompt() ici : Chrome exige un geste utilisateur,
        // sinon « Failed to execute 'prompt' on 'BeforeInstallPromptEvent' »
        // (4305 erreurs en 3 jours). Le prompt est déclenché par un geste :
        // INSTALLER du bandeau posé sur le fil dès la première ouverture
        // (js/installer-bandeau.js, 2026-12-04), ou « Installer PASSIO » sous
        // « Compte créé ! » (app-09) — jamais sur la page d'accueil (2026-12-03).
      });

      window.addEventListener('load', function() {
        // ⚠️ (2026-12-03) Plus de bouton « Installer l'application » sur la page
        // d'accueil, qu'aucun visiteur ne voit : l'installation se propose par le
        // bandeau INSTALLER dès la première ouverture (2026-12-04) et sous
        // « Compte créé ! » (app-09).
        // Les deux redirections plus bas étaient accrochées, par un `else`, au
        // `if (btn)` de ce bouton — TOUJOURS présent dans index.html : elles ne
        // s'exécutaient donc jamais. Retirer le bouton les aurait réveillées en
        // silence (Firefox Android renvoyé vers Chrome dès l'ouverture). On garde
        // le comportement de la production : inertes.
        var _redirectionsNavigateurInertes = true;
        if (_redirectionsNavigateurInertes) { /* voir ci-dessus */ }

        // ⚠️ PLUS DE MUR AUTOMATIQUE SUR iPHONE SAFARI (UXO-01, contre-revue
        // Astra, 2026-09-14). Le guide « Installer sur iPhone / iPad » s'ouvrait
        // 1,5 s après le chargement, PAR-DESSUS le fil de première visite — avant
        // que la personne ait vu quoi que ce soit. Les portes : le bandeau
        // INSTALLER en bas du fil dès la première ouverture (2026-12-04 : un
        // bandeau qu'on range d'un ×, jamais un mur), et « Installer PASSIO »
        // sous « Compte créé ! ». Aucun guide ne s'ouvre tout seul.
        // ══ iOS autre navigateur : ramener sur l'adresse canonique ══
        // ⚠️ Rectifié le 2026-08-28. Cette redirection n'ouvre PAS Safari : le
        // schéma reste `https`, donc on demeure dans le navigateur courant.
        // Elle avait donc deux effets, tous deux non voulus :
        //   ① elle DÉTRUISAIT la query — un lien d'aperçu
        //      `?passio_preview=…` était effacé 800 ms après le chargement, en
        //      pleine saisie du code d'accès. C'est l'une des causes mesurées
        //      des « aperçus invisibles » du 2026-08-28 ;
        //   ② lancée depuis l'adresse canonique elle-même, elle rechargeait la
        //      page pour rien, et pouvait le refaire à chaque chargement.
        // On ne ramène donc plus que depuis une AUTRE origine, et en conservant
        // query et fragment.
        //   ③ ⚠️ UNE PREVIEW DE PR EST UNE AUTRE ORIGINE. Netlify sert les
        //      déploiements de branche sous `pr-<n>--passio-app.netlify.app` :
        //      la garde d'origine du ② les prenait donc pour « un autre site »
        //      et ramenait sur la PRODUCTION — c'est-à-dire hors de l'aperçu
        //      qu'on venait précisément d'ouvrir. Le paramètre `?passio_preview=…`
        //      survivait au voyage, mais atterrissait sur un code qui ne contient
        //      pas encore le lot : on concluait « l'aperçu ne marche pas » alors
        //      qu'il n'avait jamais été chargé. Mesuré le 2026-09-01 en préparant
        //      la preview de la PR #232. Même famille que ①, et même remède :
        //      ne jamais déplacer quelqu'un qui est DÉJÀ sur un déploiement PASSIO.
        else if (_isIOSOther) {
          setTimeout(function() {
            try {
              if (_estDeploiementPassio()) return;
              window.location.href = 'https://passio-app.netlify.app/'
                + window.location.search + window.location.hash;
            } catch (e) {}
          }, 800);
        }
        // ══ Firefox Android : ouvrir Chrome ══
        // Même garde : depuis une preview de PR, cet `intent://` renverrait sur
        // la production, et l'aperçu testé serait perdu en silence.
        else if (_isAndroid && _isFirefox && !_estDeploiementPassio()) {
          setTimeout(function() {
            window.location.href = 'intent://passio-app.netlify.app/#Intent;scheme=https;package=com.android.chrome;end';
          }, 600);
        }
      });
    }
