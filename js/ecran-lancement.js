// ═══════════════════════════════════════════════════════════════════════════
// ÉCRAN DE LANCEMENT (2026-12-20) : l'ouverture ne montre plus ses coulisses.
// Fiche : docs/lots-ui/43-ECRAN-LANCEMENT-2026-12-20.md
//
// Le navigateur peint la page avant que les modules d'interface aient posé leurs
// classes sur <html>, puis avant que `boot()` ait rempli le fil : l'ancienne barre
// du bas, un logo cassé et des onglets qui bougent défilaient à chaque ouverture.
// Cet écran (#ecranLancement, styles dans le <head>) couvre ce temps-là et se lève
// UNE fois, sur l'application déjà en place.
//
// ⚠️ Il doit TOUJOURS se lever, trois fois garanti : `pret()` à la fin de boot()
//    (réussi ou non, app-09), la borne MAX_MS, et une animation CSS sans script.
// Coupure : localStorage.passio_ecran_lancement="0" ou window.PASSIO_ECRAN_LANCEMENT=false.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";
  // Réseau lent : au-delà, on laisse voir le fil en chargement plutôt qu'un logo.
  var MAX_MS = 6000;
  // Le temps que finissent les apparitions lancées par boot() (cartes, landing : 320 ms).
  var POSE_MS = 340;
  var FONDU_MS = 180, FONDU_FIL_MS = 80; // durées des transitions dans index.html
  // Après boot(), le temps laissé aux vraies publications et stories : sans lui, l'écran se
  // levait sur les exemples, que le serveur remplaçait aussitôt sous les yeux.
  var CONTENU_MS = 2500;

  var ecran = document.getElementById("ecranLancement");
  var leve = false, quitte = false, minuteur = null;
  var attendu = false, arrive = false, demarre = false, limitePhoto = 0;
  var publications = null, photo = null, logoAttendu = null, suiviPhoto = null;
  var lecteur = null, filInitial = null, filRecu = null, teteInitiale = 0, teteRecue = null;

  // Temps depuis le début de la navigation. Une ouverture interrompue ne
  // renseigne rien. Seules les mesures terminées survivent au retrait.
  var interrompu = !!document.hidden, enCours = null, resultat = null;
  function terminerMesure(source) {
    try {
      if (!enCours || interrompu || document.hidden) return;
      var fin = Math.round(performance.now());
      var pret = !!enCours.carte && enCours.carte === premiereCarte() &&
        !document.querySelector("#landing.active, #feedSkeleton");
      resultat = Object.freeze({ debut_ms: enCours.debut, fin_ms: fin, fin_src: source,
        compte: enCours.compte, fil_pret: pret });
      enCours = null;
    } catch (e) {}
  }
  function finDuFondu(evt) {
    if (evt.target === ecran && evt.propertyName === "opacity" && !evt.pseudoElement) terminerMesure("transition");
  }
  function sansFondu() {
    try {
      if (!enCours || interrompu || !ecran) return;
      // Une durée nulle ne produit pas de transitionend. Lire le style
      // au rendu suivant, sans forcer de recalcul dans lever().
      var style = getComputedStyle(ecran);
      if (style.opacity === "0" && parseFloat(style.transitionDuration) === 0 &&
          parseFloat(style.transitionDelay) === 0) terminerMesure("immediat");
    } catch (e) {}
  }
  function commencerMesure() {
    try {
      if (interrompu || document.hidden) return;
      var compte = !!lecteur && lecteur === compteCourant();
      var carte = carteDuFil();
      ecran.addEventListener("transitionend", finDuFondu);
      if (window.requestAnimationFrame) requestAnimationFrame(sansFondu);
      enCours = { debut: Math.round(performance.now()), carte: carte, compte: compte };
    } catch (e) {}
  }

  function retirer() {
    if (ecran && ecran.parentNode) ecran.parentNode.removeChild(ecran);
    terminerMesure("retrait");
    enCours = null;
    ecran = null;
  }

  function cesserEcoute() {
    if (suiviPhoto) suiviPhoto.disconnect();
    suiviPhoto = null;
    if (photo) photo.removeEventListener("load", verifierAuRendu);
    if (logoAttendu) logoAttendu.removeEventListener("load", verifierAuRendu);
    logoAttendu = null;
  }
  function lever(carteComptePrete) {
    if (leve || quitte || !ecran) return;
    leve = true;
    clearTimeout(minuteur);
    cesserEcoute();
    // Couleurs choisies dans « Affichage » : posées avant de montrer l'application.
    try { if (localStorage.getItem("passio_config") && typeof applyConfig === "function") applyConfig(); } catch (e) {}
    commencerMesure();
    // Au retour sur un compte, la première carte est validée à ce rendu
    // et sa photo éventuelle déjà décodée. L'afficher immédiatement.
    if (carteComptePrete === true && lecteur) ecran.classList.add("el-direct");
    photo = publications = null;
    lecteur = filInitial = filRecu = teteRecue = null;
    ecran.classList.add("el-fin");
    var duree = document.body && document.body.classList.contains("screen-feed-active") ? FONDU_FIL_MS : FONDU_MS;
    setTimeout(retirer, duree + 40);
  }

  // Au second rendu, le fil n'anime plus ses cartes.
  // Si la première photo est déjà prête, ne pas refaire les 340 ms
  // d'attente. La pose habituelle reste armée, même si l'image échoue.
  function compteCourant() {
    try {
      if (window._supaReal && typeof _compteAuthReel === "function" && _compteAuthReel() &&
          !_accountPurged && typeof state !== "undefined" && state && _uidProprietaireEtat === MY_UID &&
          localStorage.getItem("passio_uid") === MY_UID) return MY_UID;
    } catch (e) {}
    return null;
  }
  function comptePret() {
    return lecteur && lecteur === compteCourant() && window._etatCompteCharge &&
      typeof _peutPousserEtat === "function" && _peutPousserEtat() &&
      filRecu && filRecu === state.supabasePosts && teteRecue && teteRecue === _feedPagination;
  }
  function premiereCarte() {
    return document.querySelector("#screen-feed.active #feedList:not(.feed-intro) .post");
  }
  function carteDuFil() {
    var carte = premiereCarte();
    if (!carte) return null;
    var id = carte.dataset.postid;
    if (!id) return null;
    if (lecteur) {
      if (!comptePret() || teteRecue.head.split("|").indexOf(id) < 0 || !filRecu.some(function (p) {
        return p && p.id === id && p._source !== "seed";
      })) return null;
    } else if (!publications || !publications.has(id)) return null;
    return carte;
  }
  function photoDuFil() {
    var carte = carteDuFil();
    return carte && carte.querySelector(".post-media img");
  }
  // Une publication texte n'émettra aucun événement de chargement d'image.
  // Vérifier la carte et son propriétaire au rendu, comme pour une photo.
  function verifierTexte() {
    if (!lecteur || photo || !filRecu) return;
    var carte = carteDuFil();
    if (!carte) return;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", verifierTexte, { once: true });
      return;
    }
    var logo = document.getElementById("logoTopbar");
    if (!logo) return;
    if (!logo.complete) {
      logo.addEventListener("load", verifierTexte, { once: true });
      return;
    }
    requestAnimationFrame(function () {
      if (leve || quitte || document.hidden ||
          !lecteur || carte !== carteDuFil() || !window.PassioFirstRun || window.PassioFirstRun.estVisiteur() ||
          !document.documentElement.classList.contains("passio-ui-v2") ||
          document.querySelector("#landing.active, #feedSkeleton")) return;
      var texte = carte.querySelector(".post-body, .post-accroche");
      if (texte && texte.textContent.trim() && !carte.querySelector(".post-media, video, audio") &&
          logo === document.getElementById("logoTopbar") && logo.complete && logo.naturalWidth) lever(true);
    });
  }
  function verifierCarte() {
    verifierFil();
    if (!photo) verifierTexte();
  }
  function verifierAuRendu() {
    if (leve || quitte || !photo || !photo.complete || photo.naturalWidth <= 1) return;
    var image = photo, src = image.currentSrc;
    // Une image chargée peut encore être en décodage. Si l'API est absente,
    // échoue ou tarde, le minuteur de secours reste maître de la sortie.
    if (!src || typeof photo.decode !== "function") return;
    image.decode().then(function () { verifierApresDecodage(image, src); }, function () {});
  }
  function verifierApresDecodage(image, src) {
    requestAnimationFrame(function () {
      if (leve || quitte || document.hidden || !photo || !photo.complete || photo.naturalWidth <= 1) return;
      if (image !== photo || photo.currentSrc !== src) return;
      // Si la pagination a avancé pendant le délai supplémentaire, la
      // photo est prête mais la sortie directe n'est plus justifiée.
      if (!window.PassioFirstRun || photoDuFil() !== photo ||
          (lecteur ? window.PassioFirstRun.estVisiteur() :
            !window.PassioFirstRun.estVisiteur() || !document.getElementById("frWelcome")) ||
          !document.documentElement.classList.contains("passio-ui-v2") ||
          document.querySelector("#landing.active, #feedSkeleton")) {
        if (suiviPhoto) lever();
        return;
      }
      var logo = document.getElementById("logoTopbar");
      if (logo && logo.complete && logo.naturalWidth) lever(!!lecteur);
      else if (suiviPhoto) lever();
      else if (logo && logo !== logoAttendu) {
        if (logoAttendu) logoAttendu.removeEventListener("load", verifierAuRendu);
        logoAttendu = logo;
        logo.addEventListener("load", verifierAuRendu);
      }
    });
  }
  function suivreImage(image) {
    if (photo) photo.removeEventListener("load", verifierAuRendu);
    photo = image;
    if (!photo) return;
    // Seule la tête du fil confirmée par le serveur est prioritaire. Laisser
    // le chargeur des médias protégés fournir lui-même la source autorisée.
    photo.fetchPriority = "high";
    photo.loading = "eager";
    // Une photo protégée peut d'abord être vide, puis afficher le pixel
    // neutre avant que la vraie image n'arrive sur le même élément.
    photo.addEventListener("load", verifierAuRendu);
    if (photo.complete) verifierAuRendu();
  }
  function verifierFil() {
    if (!attendu || (!publications && !filRecu) || leve || quitte) return;
    cesserEcoute();
    suivreImage(photoDuFil());
  }

  // Le courtier peut n'avoir encore livré que le pixel transparent carré.
  // Réserver le reste du budget du fil à cette seule photo confirmée.
  function attendrePhoto() {
    var reste = limitePhoto - performance.now();
    if (reste <= 0 || !photo || !photo.dataset.pmpSrc) return false;
    var id = photo.closest(".post").dataset.postid, source = photo.dataset.pmpSrc;
    // Un complément du fil peut recréer la carte pendant la lecture.
    // Suivre uniquement la même photo du même post, sans réarmer le délai.
    function courante() {
      var carte = premiereCarte();
      var img = carte && carte.dataset.postid === id && carte.querySelector(".post-media img");
      if (!img || img.dataset.pmpSrc !== source || img.getAttribute("aria-label") === "Média indisponible" ||
          (lecteur && lecteur !== compteCourant())) return null;
      return img;
    }
    var img = courante();
    if (!img || (img.complete && img.hasAttribute("src") && img.naturalWidth !== 1)) return false;
    if (img !== photo) suivreImage(img);
    suiviPhoto = new MutationObserver(function () {
      var nouvelle = courante();
      if (!nouvelle) lever();
      else if (nouvelle !== photo) suivreImage(nouvelle);
    });
    suiviPhoto.observe(document.getElementById("feedList"), {
      childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label"]
    });
    minuteur = setTimeout(lever, reste);
    return true;
  }

  // Sur une page encore en cours de lecture, la barre peut attendre
  // DOMContentLoaded. Laisser ses gestionnaires finir avant le fondu,
  // sans dépasser la borne de secours si un fichier manque.
  function apresPose() {
    if (leve || quitte || !ecran) return;
    try { if (attendrePhoto()) return; } catch (e) {}
    if (document.readyState !== "loading" || performance.now() >= MAX_MS) { lever(); return; }
    var secours = minuteur = setTimeout(lever, MAX_MS - performance.now());
    document.addEventListener("DOMContentLoaded", function () {
      // Si le fil a répondu depuis, respecter sa nouvelle pose.
      requestAnimationFrame(function () { if (minuteur === secours) lever(); });
    }, { once: true });
  }

  // boot() est fini (app-09).
  function pret() {
    if (leve || !ecran || demarre) return;
    demarre = true;
    clearTimeout(minuteur);
    var maintenant = performance.now();
    limitePhoto = Math.min(MAX_MS, maintenant + CONTENU_MS);
    var reste = Math.max(POSE_MS, MAX_MS - maintenant);
    minuteur = setTimeout(apresPose, attendu && !arrive ? Math.min(CONTENU_MS, reste) : POSE_MS);
    verifierCarte();
  }
  // Une lecture du fil est partie : l'attendre. Appelé PENDANT boot() (supaInit, first-run) ;
  // les chemins sans lecture (landing, session expirée) n'attendent donc rien.
  function attendre() {
    if (demarre || attendu || leve || !ecran) return;
    attendu = true;
    lecteur = compteCourant();
    if (lecteur) {
      filInitial = state.supabasePosts;
      if (typeof _feedTeteDerniereServie === "number") teteInitiale = _feedTeteDerniereServie;
    }
  }
  // Elle est rentrée (ou a échoué) et elle est peinte.
  function contenu(idsPublics) {
    if (leve || !ecran) return;
    // supaInit signale ici le retour des stories ET des publications.
    // La liste en mémoire au départ ne suffit jamais à lever le logo.
    if (lecteur && !idsPublics && lecteur === compteCourant() &&
        typeof _feedTeteDerniereServie === "number" && _feedTeteDerniereServie > teteInitiale &&
        typeof _feedPagination !== "undefined" && _feedPagination && _feedPagination.owner === lecteur &&
        !_feedPagination.advanced && typeof _feedPagination.head === "string" &&
        Array.isArray(state.supabasePosts) && state.supabasePosts !== filInitial && filRecu !== state.supabasePosts) {
      filRecu = state.supabasePosts;
      teteRecue = _feedPagination;
      // Une reconnexion peut remplacer la carte avant le décodage.
      // Reprendre la photo courante sans repousser le délai de secours.
      if (arrive && demarre) verifierCarte();
    }
    if (arrive) return;
    arrive = true;
    publications = idsPublics;
    if (!demarre) return;
    clearTimeout(minuteur);
    minuteur = setTimeout(apresPose, POSE_MS);
    verifierCarte();
  }

  window.PassioLancement = { pret: pret, attendre: attendre, contenu: contenu, mesure: function () { return resultat; } };
  if (!ecran) return;

  var coupe = window.PASSIO_ECRAN_LANCEMENT === false;
  try { coupe = coupe || localStorage.getItem("passio_ecran_lancement") === "0"; } catch (e) {}
  // Le code d'accès a son propre écran : rien à couvrir.
  if (coupe || document.documentElement.classList.contains("passio-locked")) { retirer(); return; }

  // Thème « Sombre » : jamais d'éclair blanc avant lui.
  try {
    if (JSON.parse(localStorage.getItem("passio_config") || "{}").accent === "noir") ecran.classList.add("el-sombre");
  } catch (e) {}

  minuteur = setTimeout(lever, MAX_MS);

  // `boot()` peut finir par un rechargement (adoption d'un compte) : se lever à cet
  // instant montrerait l'application une fraction de seconde. Mais un `pagehide` peut
  // aussi venir d'un simple passage à une autre appli (iPhone) : la personne revient sur
  // la MÊME page, l'écran se lève aussitôt.
  window.addEventListener("pagehide", function () { interrompu = quitte = true; cesserEcoute(); });
  function revenir() {
    if (document.hidden) interrompu = true;
    if (quitte && !document.hidden) { quitte = false; lever(); }
    // Un changement d'onglet n'émet pas forcément pagehide. Si le décodage
    // s'est terminé en arrière-plan, reprendre sa vérification dès le retour.
    else if (!document.hidden && interrompu && demarre && arrive && !leve) {
      if (photo) verifierAuRendu();
      else verifierTexte();
    }
  }
  window.addEventListener("pageshow", revenir);
  document.addEventListener("visibilitychange", revenir);
})();
