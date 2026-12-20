// ═══════════════════════════════════════════════════════════════════════════
// ÉCRAN DE LANCEMENT (2026-12-20) : l'ouverture ne montre plus ses coulisses.
// Fiche : docs/lots-ui/42-ECRAN-LANCEMENT-2026-12-20.md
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

  var ecran = document.getElementById("ecranLancement");
  var leve = false, quitte = false, minuteur = null;

  function retirer() {
    if (ecran && ecran.parentNode) ecran.parentNode.removeChild(ecran);
    ecran = null;
  }

  function lever() {
    if (leve || quitte || !ecran) return;
    leve = true;
    clearTimeout(minuteur);
    // Couleurs choisies dans « Affichage » : posées avant de montrer l'application.
    try { if (localStorage.getItem("passio_config") && typeof applyConfig === "function") applyConfig(); } catch (e) {}
    ecran.classList.add("el-fin");
    setTimeout(retirer, FONDU_MS + 40);
  }

  function pret() {
    if (leve || !ecran) return;
    clearTimeout(minuteur);
    minuteur = setTimeout(lever, POSE_MS);
  }

  window.PassioLancement = { pret: pret };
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
  // instant montrerait l'application une fraction de seconde. Page rendue par le
  // cache de navigation : on lève.
  window.addEventListener("pagehide", function () { quitte = true; });
  window.addEventListener("pageshow", function (e) { if (e.persisted) { quitte = false; lever(); } });
})();
