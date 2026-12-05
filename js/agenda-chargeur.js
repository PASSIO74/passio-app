// Le bouton et la porte des pages de passion restent disponibles avant le premier
// chargement. Le calendrier complet s'exécute seulement à la demande.
(function () {
  "use strict";
  var calendrier = null;
  var chargement = null;
  var intention = 0;
  var asset = document.querySelector('meta[name="passio-agenda"]');

  function autorise() {
    if (window.PASSIO_UI_4A6 === false) return false;
    try { return localStorage.getItem("passio_ui_4a6") !== "0"; } catch (e) { return true; }
  }

  function actif() { return calendrier ? calendrier.isActive() : autorise(); }

  function poserOnglet(barre) {
    barre = barre || document.getElementById("v4a3Vue");
    if (!barre || !actif()) return false;
    var bouton = barre.querySelector("#v4a6Onglet");
    if (!bouton) {
      bouton = document.createElement("button");
      bouton.type = "button";
      bouton.id = "v4a6Onglet";
      bouton.className = "v4a3-onglet v4a6-onglet";
      bouton.setAttribute("role", "tab");
      bouton.setAttribute("aria-selected", "false");
      bouton.setAttribute("aria-controls", "v4a6Agenda");
      bouton.textContent = "Agenda";
    }
    var carte = barre.querySelector('[data-v4a3-onglet="carte"]');
    if (bouton.parentNode !== barre || (carte && bouton.nextElementSibling !== carte)) {
      barre.insertBefore(bouton, carte);
    }
    if (!barre.hasAttribute("data-v4a6")) barre.setAttribute("data-v4a6", "");
    return true;
  }

  function appliquer() {
    if (calendrier) return calendrier.apply();
    var on = autorise();
    document.documentElement.classList.toggle("passio-ui-4a6", on);
    if (on) return poserOnglet();
    intention++;
    var bouton = document.getElementById("v4a6Onglet");
    if (bouton) {
      bouton.parentNode.removeAttribute("data-v4a6");
      bouton.remove();
    }
    return false;
  }

  function charger() {
    if (chargement) return chargement;
    chargement = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = asset.content;
      if (asset.dataset.integrity) script.integrity = asset.dataset.integrity;
      script.onload = function () {
        if (calendrier) resolve();
        else reject(new Error("agenda_module_absent"));
      };
      script.onerror = function () { script.remove(); reject(new Error("agenda_chargement")); };
      document.head.appendChild(script);
    }).catch(function (err) {
      chargement = null;
      throw err;
    });
    return chargement;
  }

  function demander(afficher, concerne) {
    if (!actif()) return false;
    if (calendrier) return afficher();
    var demande = ++intention;
    charger().then(function () {
      if (demande === intention && actif() && concerne()) afficher();
    }, function (err) {
      if (demande !== intention || !actif() || !concerne()) return;
      if (window.tel && typeof window.tel.error === "function") window.tel.error(err, { action: "ui_v4a6_agenda", meta: { step: "chargement" } });
      if (typeof toast === "function") toast("Agenda indisponible. Réessaie dans un instant.");
    });
    return false;
  }

  function ouvrir(source) {
    return demander(function () { calendrier.open(source || "api"); }, function () {
      return source !== "onglet" || !!document.querySelector("#screen-irl.active");
    });
  }

  function fermer(raison) {
    intention++;
    if (calendrier) calendrier.close(raison || "api");
  }

  // Capture comme UI-4A5. Une autre vue choisie pendant le téléchargement
  // l'emporte sur le premier geste.
  document.addEventListener("click", function (event) {
    var cible = event.target;
    if (!actif() || !cible || typeof cible.closest !== "function") return;
    if (cible.closest("#v4a6Onglet")) {
      event.preventDefault();
      ouvrir("onglet");
    } else if (cible.closest("[data-v4a3-onglet], #irlToolsBtn")) fermer("vue");
  }, true);

  window.PassioUIV4A6 = {
    isEnabled: autorise,
    isActive: actif,
    apply: appliquer,
    open: ouvrir,
    close: fermer,
    isOpen: function () { return !!calendrier && calendrier.isOpen(); },
    peindrePassion: function (pid, label, retour) {
      var hote = document.getElementById("pexAgenda");
      return demander(function () { return calendrier.peindrePassion(pid, label, retour); }, function () {
        return !!hote && document.getElementById("pexAgenda") === hote;
      });
    },
    poserOnglet: poserOnglet,
    installer: function (module) { calendrier = module; },
  };
  window.addEventListener("passio:coupures", function () { if (!calendrier) appliquer(); });
  appliquer();
})();
