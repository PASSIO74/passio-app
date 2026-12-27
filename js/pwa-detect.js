    if ('serviceWorker' in navigator) {
      // ══════════════════════════════════════════════════════════════════
      // UNE MISE À JOUR NE COUPE NI UN APPEL, NI UN LIVE, NI UNE SAISIE
      // ──────────────────────────────────────────────────────────────────
      // Chaque build qui change réinstalle le worker, et une page contrôlée se
      // rechargeait aussitôt, quoi qu'elle fût en train de faire : mesuré le
      // 2026-11-04 avec le vrai worker et deux vrais artefacts, un appel en cours,
      // une sonnerie et un Live tombaient en moins d'une seconde, et ce qu'on
      // tapait disparaissait (24 caractères tapés, 0 relu dans une conversation ;
      // tout perdu au Studio et dans un commentaire). Fiche :
      // docs/journal/social-messagerie.md.
      //
      // Le rechargement n'est donc jamais annulé : il attend. La nouvelle version
      // a déjà pris la main, seule la page reste sur l'ancienne le temps de finir.
      //
      // ⚠️ L'ÉTAT D'APPEL SE LIT SUR `window.`, ET C'EST CE QUI REND LA LECTURE
      // SÛRE. Ce script tourne en tête de page, avant le bloc app : un `_call` nu
      // lèverait une ReferenceError si le bloc n'a pas chargé, et la page ne se
      // rechargerait plus jamais.
      //
      // ⚠️ IL Y A UN TROU ENTRE LE GESTE ET L'ÉTAT. `acceptIncomingCall` efface la
      // sonnerie, puis attend la permission du micro AVANT de poser `_call` : à cet
      // instant ni l'un ni l'autre n'existe, et recharger perdrait un appel que
      // l'utilisateur vient d'accepter. `_appelLanceA` (app-05) couvre ce trou, et
      // il est BORNÉ dans le temps : un geste abandonné ne retient pas la page.
      // PURE (lot 4 du 2026-11-15, voir `reloadOnce`) : délai avant d'appliquer une
      // nouvelle version. `alea` dans [0, 1] (Math.random), toute autre valeur vaut 0,5.
      const MAJ_ABSENCE_MS = 6 * 3600000;
      const MAJ_VISIBLE_MIN_MS = 10 * 60000;
      const MAJ_VISIBLE_MAX_MS = 30 * 60000;
      const delaiMiseAJour = (alea) => {
        const a = (typeof alea === 'number' && alea >= 0 && alea <= 1) ? alea : 0.5;
        return Math.round(MAJ_VISIBLE_MIN_MS + a * (MAJ_VISIBLE_MAX_MS - MAJ_VISIBLE_MIN_MS));
      };
      window.passioDelaiMiseAJour = delaiMiseAJour;
      const PREPARATION_APPEL_MS = 60000;
      const appelOuLiveEnCours = () => {
        if (window._call || window._callIncoming || window._vliveHost || window._vliveView) return true;
        const lance = window._appelLanceA;
        return typeof lance === 'number' && performance.now() - lance < PREPARATION_APPEL_MS;
      };
      // ⚠️ SEUL COMPTE CE QUE L'UTILISATEUR A TAPÉ (`isTrusted`). Un champ que
      // l'application remplit elle-même (un brouillon restauré, un formulaire de
      // profil) n'a rien à perdre : s'il retenait la page, un simple champ prérempli
      // suffirait à ne plus jamais appliquer de mise à jour. Un WeakSet, pour ne
      // rien retenir d'un champ retiré du DOM ; le texte n'est lu que pour savoir
      // s'il est vide.
      const TYPES_SANS_TEXTE = /^(checkbox|radio|range|color|file|button|submit|reset|image|hidden)$/i;
      const champsSaisis = new WeakSet();
      document.addEventListener('input', (e) => {
        const c = e.target;
        if (!e.isTrusted || !c) return;
        if (c.tagName === 'TEXTAREA' || (c.tagName === 'INPUT' && !TYPES_SANS_TEXTE.test(c.type))) champsSaisis.add(c);
      }, true);
      // Un champ d'un écran masqué ou d'un panneau sorti sur le côté ne compte plus :
      // `#convFpInput` garde son texte quand la conversation se referme, et celui-ci
      // est déjà dans le brouillon. ⚠️ LE CADRE, PAS LA FENÊTRE : sur un grand écran,
      // `.app-shell` ne fait que 440 px, et le panneau refermé reste dans la fenêtre,
      // découpé seulement par le cadre. Pas de test vertical : dans un long formulaire,
      // le champ rempli passe souvent au-dessus ou au-dessous de ce qu'on regarde.
      const saisieEnCours = () => {
        const champs = document.querySelectorAll('input, textarea');
        for (let i = 0; i < champs.length; i++) {
          const c = champs[i];
          if (!champsSaisis.has(c) || !c.value.trim()) continue;
          const r = c.getBoundingClientRect();
          const cadre = (c.closest('.app-shell') || document.documentElement).getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.right > cadre.left && r.left < cadre.right) return true;
        }
        return false;
      };
      // ══════════════════════════════════════════════════════════════════
      // NI UN ENREGISTREMENT, NI UN MÉDIA EN ATTENTE, NI UN ENVOI
      // ──────────────────────────────────────────────────────────────────
      // Un média ne vit qu'en mémoire tant que le serveur ne l'a pas : `_leanState`
      // retire le base64 de tout ce qu'il écrit. Mesuré le 2026-11-04 avec le même
      // banc : un vocal, une capture ou son aperçu partaient sans trace ; une photo en
      // cours d'envoi revenait « perdue » ; une bobine restait sans vidéo, une story
      // disparaissait ; un vocal ou une pièce jointe en cours de dépôt restait affiché
      // chez son auteur sans jamais partir, sans erreur et sans file.
      //
      // ⚠️ RIEN ICI NE RETIENT CE QUI SURVIT AU RECHARGEMENT. Une publication de texte
      // en cours repart seule au démarrage suivant, et une caméra ouverte sans rien de
      // filmé n'a rien à perdre : mesurées, elles ne sont pas lues ici.
      //
      // ⚠️ TOUTE LECTURE EST BORNÉE, parce qu'un rechargement ne se perd jamais. Le
      // vocal n'a aucune durée maximale : sa borne est ici. La capture s'arrête seule à
      // 60 s de film — en plusieurs prises (bobine), chaque PAUSE se termine seule au
      // bout de 3 min (`ME_PAUSE_MAX_MS`, app-08) — et le Studio à 120 s. `ENVOI_MAX_MS` laisse passer la pièce jointe la plus
      // lourde (25 Mo à 256 kb/s : 13 min) ; une publication abandonne bien avant (deux
      // essais de 180 s). L'aperçu et le Studio se comportent comme un champ rempli :
      // ils finissent quand on les quitte.
      const ENREGISTREMENT_MAX_MS = 15 * 60000;
      const PREPARATION_MEDIA_MS = 15000;
      const ENVOI_MAX_MS = 15 * 60000;
      const enregistrementEnCours = () => {
        if (window._isRecording === true && Date.now() - window._voiceStartAt < ENREGISTREMENT_MAX_MS) return true;
        if (window.meCam && window.meCam.recording === true) return true;
        const studio = window._enregistreurStudio;
        return !!studio && studio.state === 'recording';
      };
      // ⚠️ IL Y A UN TROU ENTRE L'ARRÊT ET L'APERÇU, comme entre le geste et l'appel :
      // la lecture du fichier enregistré est asynchrone, et pendant ce temps plus aucun
      // état n'existe. `_mediaPrepareA` (app-02) le couvre, le temps de cette lecture.
      const mediaEnAttente = () => {
        const prepare = window._mediaPrepareA;
        if (typeof prepare === 'number' && performance.now() - prepare < PREPARATION_MEDIA_MS) return true;
        return !!document.querySelector('#meProgressOv, #mediaEditor.open.phase-edit, #screen-studio.active #photoPreviewBox > *, #screen-studio.active #videoPreviewBox > *, #screen-studio.active #recPlayback > *');
      };
      // Une publication en échec n'est pas finie : son média attend le prochain essai
      // (`_reelRetryTimer`, huit au plus), et recharger le perdrait à coup sûr.
      const envoiEnCours = () => {
        if (window._envoisEnCours > 0 && performance.now() - window._envoiLanceA < ENVOI_MAX_MS) return true;
        try { return typeof window._mediaARenvoyer === 'function' && window._mediaARenvoyer(); } catch (e) { return false; }
      };
      const pageOccupee = () => appelOuLiveEnCours() || saisieEnCours() || enregistrementEnCours() || mediaEnAttente() || envoiEnCours();
      window.addEventListener('load', async () => {
        try {
          // ⚠️ CAPTURÉ AVANT register : y a-t-il DÉJÀ un SW qui contrôle la page ?
          // - Première visite : controller === null → la 1re prise de contrôle
          //   (skipWaiting+claim) NE DOIT PAS recharger (sinon la page « saute »
          //   pendant que l'utilisateur saisit le code d'accès → bug testeur iOS).
          // - Visites suivantes : controller existe → un controllerchange = vraie
          //   mise à jour → on recharge pour appliquer la nouvelle version.
          const hadController = !!navigator.serviceWorker.controller;
          // Lu par le toast de mise à jour (app-09). Une page sans contrôleur ne recharge
          // pas d'elle-même : pour elle, ce toast reste la seule annonce (UXO-11).
          window.passioMajDifferee = () => hadController && pageOccupee();
          const reg = await navigator.serviceWorker.register('./sw.js');
          // ══════════════════════════════════════════════════════════════════
          // VÉRIFIER LA MISE À JOUR SANS JAMAIS LE DIRE À PERSONNE
          // ──────────────────────────────────────────────────────────────────
          // ⚠️ `update()` REND UNE PROMESSE, et le `try/catch` qui entoure ce
          // bloc NE L'ATTRAPE PAS : elle rejette plus tard, hors de la pile.
          // Le rejet remontait donc à `unhandledrejection` (js/platform.js) et
          // s'inscrivait dans `client_errors` — « Promise rejetée:
          // newestWorker is null », 5 occurrences en 24 h le 2026-09-08, pile
          // `update@[native code]`, sans le moindre effet pour l'utilisateur.
          //
          // « newestWorker is null » est le libellé de WebKit (iOS/Safari)
          // quand `update()` est demandé sur une registration qui n'a PLUS
          // aucun worker — installing, waiting et active tous nuls :
          // désinscription, worker devenu redondant, stockage du site vidé.
          // La minuterie de 60 s garde une référence sur cette registration :
          // elle repose donc la question toutes les minutes, et chaque refus
          // repartait en base.
          //
          // Deux gardes, et les deux comptent : on ne demande la mise à jour
          // que s'il reste un worker à mettre à jour, et on AVALE le rejet —
          // c'est une vérification d'arrière-plan, son échec n'a rien à dire.
          // ⚠️ UN SEUL POINT D'APPEL : la vérification immédiate et la
          // minuterie passent par ce passeur, sinon la seconde rouvrirait le
          // défaut à elle seule.
          const majSilencieuse = (r) => {
            if (!r || (!r.installing && !r.waiting && !r.active)) return;
            try {
              const p = r.update();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (e) {}
          };
          // Vérifie les mises à jour immédiatement puis toutes les 60s
          majSilencieuse(reg);
          // Onglet visible sans geste depuis 15 min (`filetsEnRepos`, app-02,
          // 2026-11-23) : l'intervalle bat à vide, sans requête ; le premier
          // geste vérifie tout de suite.
          const auRepos = () => typeof window.filetsEnRepos === 'function' && window.filetsEnRepos();
          setInterval(() => { if (!document.hidden && !auRepos()) majSilencieuse(reg); }, 60000);
          window.addEventListener('passio:activite-reprise', () => majSilencieuse(reg));
          // Garde anti-boucle : controllerchange ET SW_UPDATED peuvent arriver
          // quasi simultanément → on ne recharge qu'UNE fois, jamais en boucle.
          let _reloaded = false;
          // ⚠️ UN RECHARGEMENT REPORTÉ NE SE PERD PAS : on relit l'état au lieu de
          // brancher chaque fin d'appel, parce qu'un appel finit par de nombreux
          // chemins (raccrocher, le pair raccroche, refus, connexion perdue, pas de
          // réponse, session expirée) et qu'en oublier un laisserait la page sur
          // l'ancienne version. Minuterie armée seulement le temps du report.
          // Le calme à attendre laisse lire le toast de fin (« Live terminé · 3 min »,
          // un toast vit 3 s) et rattrape un appel relancé aussitôt.
          const CALME_AVANT_RECHARGE_MS = 3500;
          let _attente = null;
          const attendreLaFin = () => {
            if (_attente) return;
            let calmeDepuis = 0;
            _attente = setInterval(() => {
              if (pageOccupee()) { calmeDepuis = 0; return; }
              const t = performance.now();
              if (!calmeDepuis) { calmeDepuis = t; return; }
              if (t - calmeDepuis < CALME_AVANT_RECHARGE_MS) return;
              clearInterval(_attente);
              _attente = null;
              appliquerMaj();
            }, 500);
          };
          const appliquerMaj = () => {
            if (_reloaded) return;
            // Un report fini pendant l'absence : `planifierMaj` reprend au retour.
            if (document.hidden && window.__passioMajImmediate !== true) { _masqueeA = _masqueeA || Date.now(); return; }
            if (pageOccupee()) { attendreLaFin(); return; }
            _reloaded = true;
            window.location.reload();
          };
          // ══════════════════════════════════════════════════════════════════
          // LOT 4 DU 2026-11-15 (capacité) : UNE MISE EN LIGNE NE RECHARGE PLUS
          // TOUS LES ONGLETS DANS LA MINUTE
          // ──────────────────────────────────────────────────────────────────
          // Chaque onglet vérifie la version toutes les 60 s : une mise en ligne
          // rechargeait donc TOUS les écrans ouverts en moins d'une minute, soit un
          // démarrage complet (25 à 46 requêtes) par onglet, d'un coup — un pic que
          // l'application s'infligeait plusieurs fois par jour, et une page rechargée
          // sous les yeux du lecteur. La nouvelle version s'applique désormais :
          //   · page VISIBLE : après un délai tiré au hasard sur 10–30 min ;
          //   · page MASQUÉE : ⚠️ JAMAIS (2026-12-27). Elle se rechargeait dans la minute
          //     qui suit le départ, quand Android coupe le réseau de l'appli quittée : la page
          //     redémarrait sans réseau (20 à 27 requêtes en échec, trois fois en un jour
          //     sur un téléphone) et on la retrouvait bloquée ;
          //   · au RETOUR après six heures d'absence, si la version était déjà connue ;
          //     plus court, le délai REPREND où il en était : seul le temps visible compte.
          //     Le retirer à chaque retour laissait les courtes visites sur l'ancienne version.
          // Une app fermée puis rouverte prend de toute façon la nouvelle version.
          // Le toast « Mise à jour disponible » (app-09) reste : on peut recharger
          // soi-même. Les reports d'avant (appel, saisie, envoi…) s'appliquent
          // toujours au moment de recharger (`appliquerMaj`).
          // `window.__passioMajImmediate` (bancs e2e seulement) garde l'ancien geste.
          let _majTimer = null, _masqueeA = 0, _visibleA = 0, _reste = delaiMiseAJour(Math.random());
          const planifierMaj = () => {
            if (_reloaded) return;
            if (_majTimer !== null) {
              clearTimeout(_majTimer);
              _majTimer = null;
              _reste -= performance.now() - _visibleA;
            }
            if (document.hidden) { _masqueeA = _masqueeA || Date.now(); return; }
            const absence = _masqueeA ? Date.now() - _masqueeA : 0;
            _masqueeA = 0;
            if (_attente !== null) return;
            if (absence >= MAJ_ABSENCE_MS) { appliquerMaj(); return; }
            _visibleA = performance.now();
            // Une minute au moins : jamais sous les yeux de qui vient de rouvrir l'app.
            _majTimer = setTimeout(() => { _majTimer = null; _reste = 0; appliquerMaj(); }, Math.max(60000, _reste));
          };
          let _majAttendue = false;
          const reloadOnce = () => {
            if (!hadController) return; // jamais de reload à la 1re installation
            if (_reloaded) return;
            if (window.__passioMajImmediate === true) { appliquerMaj(); return; }
            if (_majAttendue) return;  // déjà planifiée (controllerchange ET SW_UPDATED)
            _majAttendue = true;
            planifierMaj();
            document.addEventListener('visibilitychange', planifierMaj);
          };
          // Quand un nouveau SW prend le contrôle → recharge la page (sauf 1re fois)
          navigator.serviceWorker.addEventListener('controllerchange', reloadOnce);
          // Message SW_UPDATED envoyé par le nouveau SW → recharge (sauf 1re fois)
          navigator.serviceWorker.addEventListener('message', e => {
            if (e.data && e.data.type === 'SW_UPDATED') reloadOnce();
          });
          // Active le SW en attente immédiatement
          const activate = (sw) => sw && sw.postMessage({ type: 'SKIP_WAITING' });
          if (reg.waiting) activate(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const n = reg.installing;
            if (!n) return;
            n.addEventListener('statechange', () => {
              if (n.state === 'installed' && navigator.serviceWorker.controller) activate(n);
            });
          });
        } catch(e) {}
      });
    }
