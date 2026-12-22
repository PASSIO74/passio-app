// ═════════════════════════════════════════════════
// PASSIO — NOTIFICATIONS DE L'APPLICATION iPHONE (2026-12-22)
//
// La vue web d'une app iPhone n'a ni `Notification` ni `PushManager` : l'app native demande
// l'autorisation, reçoit le jeton d'Apple et le rend au site. Ce module présente ces gestes
// sous la forme que le site connaît déjà — les écrans (réglages, rappels d'activité, cloche)
// lisent `Notification.permission` et n'ont pas eu à apprendre l'iPhone.
//
// Contrat avec `EcranPassio.swift` :
//   window.PASSIO_IOS.push = "granted" | "denied" | "default"  (posé avant la page)
//   → passio.postMessage({ action: "push", demander: bool })     demande / renouvelle
//   → passio.postMessage({ action: "push_retrait" })             se désabonne
//   ← événement `passio-push` { etat, jeton?, seul? } — `seul` : l'autorisation a changé dans les
//     réglages du téléphone ; ce n'est la réponse à aucune demande.
// Hors de l'application (ou dans une version qui ne sait pas notifier) : rien n'est posé.
// ═════════════════════════════════════════════════
(function () {
  "use strict";
  var app = window.PASSIO_IOS;
  var ETATS = ["granted", "denied", "default"];
  if (!app || ETATS.indexOf(app.push) === -1) return;
  var relais = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.passio;
  if (!relais) return;

  var etat = app.push;
  var PREFIXE = "https://api.push.apple.com/3/device/";
  var CLE = "passio_push_iphone";
  var enCours = null, demandeEnCours = false;

  window.addEventListener("passio-push", function (ev) {
    var d = ev && ev.detail;
    if (d && ETATS.indexOf(d.etat) !== -1) etat = d.etat;
  });

  function parler(demander) {
    // Une DEMANDE n'est pas satisfaite par une simple lecture déjà partie : elle part après.
    if (enCours) return (demander && !demandeEnCours) ? enCours.then(function () { return parler(true); }) : enCours;
    demandeEnCours = demander;
    enCours = new Promise(function (rendre) {
      var garde;
      function fin(d) {
        window.removeEventListener("passio-push", ecoute);
        clearTimeout(garde);
        enCours = null; demandeEnCours = false;
        rendre(d);
      }
      function ecoute(ev) { var d = (ev && ev.detail) || {}; if (!d.seul) fin(d); }
      // Deux minutes : la fenêtre du système attend une réponse humaine.
      garde = setTimeout(function () { fin({}); }, demander ? 120000 : 10000);
      window.addEventListener("passio-push", ecoute);
      try { relais.postMessage({ action: "push", demander: !!demander }); } catch (e) { fin({}); }
    });
    return enCours;
  }

  window.PassioPushIOS = {
    // L'adresse de CET iPhone, ou null. Ne demande jamais rien à la personne.
    adresse: function () {
      if (etat !== "granted") return Promise.resolve(null);
      return parler(false).then(function (d) {
        if (!d || !/^[0-9a-f]{64,200}$/.test(String(d.jeton || ""))) return null;
        try { localStorage.setItem(CLE, PREFIXE + d.jeton); } catch (e) {}
        return PREFIXE + d.jeton;
      });
    },
    // La dernière adresse rendue, sans attendre Apple : la déconnexion ne dure que 2,5 s, et une
    // autorisation retirée depuis dans les réglages ne rend plus d'adresse du tout.
    connue: function () {
      try { var a = localStorage.getItem(CLE) || ""; return /^[0-9a-f]{64,200}$/.test(a.slice(PREFIXE.length)) && a.indexOf(PREFIXE) === 0 ? a : null; } catch (e) { return null; }
    },
    retirer: function () { try { relais.postMessage({ action: "push_retrait" }); } catch (e) {} },
  };

  function NotificationIOS() { throw new TypeError("Les notifications de l'application iPhone viennent du serveur."); }
  Object.defineProperty(NotificationIOS, "permission", { get: function () { return etat; } });
  NotificationIOS.requestPermission = function () {
    if (etat !== "default") return Promise.resolve(etat);
    return parler(true).then(function () { return etat; });
  };
  window.Notification = NotificationIOS;
  // Les gardes du site cherchent ce nom ; l'abonnement, lui, passe par `PassioPushIOS`.
  if (!("PushManager" in window)) window.PushManager = function PushManager() {};
})();
