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
  var FONDU_MS = 180;
  // Après boot(), le temps laissé aux vraies publications et stories : sans lui, l'écran se
  // levait sur les exemples, que le serveur remplaçait aussitôt sous les yeux.
  var CONTENU_MS = 2500;

  var ecran = document.getElementById("ecranLancement");
  var leve = false, quitte = false, minuteur = null;
  var attendu = false, arrive = false, demarre = false;
  var publications = null, photo = null;

  function retirer() {
    if (ecran && ecran.parentNode) ecran.parentNode.removeChild(ecran);
    ecran = null;
  }

  function lever() {
    if (leve || quitte || !ecran) return;
    leve = true;
    clearTimeout(minuteur);
    if (photo) photo.removeEventListener("load", verifierAuRendu);
    photo = publications = null;
    // Couleurs choisies dans « Affichage » : posées avant de montrer l'application.
    try { if (localStorage.getItem("passio_config") && typeof applyConfig === "function") applyConfig(); } catch (e) {}
    ecran.classList.add("el-fin");
    setTimeout(retirer, FONDU_MS + 40);
  }

  // Visiteur uniquement. Au second rendu, le fil n'anime plus ses cartes.
  // Si la première photo publique est déjà prête, ne pas refaire les 340 ms
  // d'attente. La pose habituelle reste armée, même si l'image échoue.
  function photoDuFil() {
    var carte = document.querySelector("#screen-feed.active #feedList:not(.feed-intro) .post");
    if (!carte || !publications.has(carte.dataset.postid)) return null;
    return carte.querySelector(".post-media img");
  }
  function verifierAuRendu() {
    if (leve || quitte || !photo || !photo.complete || photo.naturalWidth <= 1) return;
    var src = photo.currentSrc;
    // Une image chargée peut encore être en décodage. Si l'API est absente,
    // échoue ou tarde, le minuteur de secours reste maître de la sortie.
    if (!src || typeof photo.decode !== "function") return;
    photo.decode().then(function () { verifierApresDecodage(src); }, function () {});
  }
  function verifierApresDecodage(src) {
    requestAnimationFrame(function () {
      if (leve || quitte || document.hidden || !photo || !photo.complete || photo.naturalWidth <= 1) return;
      if (photo.currentSrc !== src) return;
      if (!window.PassioFirstRun || !window.PassioFirstRun.estVisiteur() || photoDuFil() !== photo) return;
      if (!document.documentElement.classList.contains("passio-ui-v2") ||
          !document.getElementById("frWelcome") || document.querySelector("#landing.active, #feedSkeleton")) return;
      var logo = document.getElementById("logoTopbar");
      if (logo && logo.complete && logo.naturalWidth) lever();
    });
  }
  function verifierFilInvite() {
    if (!attendu || !publications || leve || quitte) return;
    photo = photoDuFil();
    if (!photo) return;
    if (photo.complete) verifierAuRendu();
    else photo.addEventListener("load", verifierAuRendu, { once: true });
  }

  // boot() est fini (app-09).
  function pret() {
    if (leve || !ecran || demarre) return;
    demarre = true;
    clearTimeout(minuteur);
    var reste = Math.max(POSE_MS, MAX_MS - performance.now());
    minuteur = setTimeout(lever, attendu && !arrive ? Math.min(CONTENU_MS, reste) : POSE_MS);
    verifierFilInvite();
  }
  // Une lecture du fil est partie : l'attendre. Appelé PENDANT boot() (supaInit, first-run) ;
  // les chemins sans lecture (landing, session expirée) n'attendent donc rien.
  function attendre() { if (!demarre) attendu = true; }
  // Elle est rentrée (ou a échoué) et elle est peinte.
  function contenu(idsPublics) {
    if (arrive || leve || !ecran) return;
    arrive = true;
    publications = idsPublics;
    if (!demarre) return;
    clearTimeout(minuteur);
    minuteur = setTimeout(lever, POSE_MS);
    verifierFilInvite();
  }

  window.PassioLancement = { pret: pret, attendre: attendre, contenu: contenu };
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
  window.addEventListener("pagehide", function () { quitte = true; });
  function revenir() { if (quitte && !document.hidden) { quitte = false; lever(); } }
  window.addEventListener("pageshow", revenir);
  document.addEventListener("visibilitychange", revenir);
})();
