// ══════════════════════════════════════════════════════════════════════════
// PASSIO — ACTIVITÉS EN VISIO, ÉTAPE 1 : L'ORGANISATEUR COLLE SON LIEN (2026-12-22)
//
// Une activité se tient « Sur place » ou « En visio ». En visio, l'organisateur
// colle le lien de SON outil (Zoom, Meet…) ; PASSIO n'héberge aucun appel.
//
// AUCUNE MIGRATION, et c'est voulu :
//   · le format se lit dans la VILLE (`city` = « En visio »), une colonne publique
//     que toutes les surfaces affichent déjà, app pas encore mise à jour comprise ;
//   · le lien vit dans `address`, la colonne que la base ne rend qu'à
//     l'organisation et aux participants VALIDÉS (`adresses_activites`).
// ⚠️ Ne JAMAIS ranger le lien dans `external_link`, `venue` ni `description` :
// ces colonnes se lisent sans compte, et n'importe qui entrerait dans l'appel.
//
// L'ouverture 15 minutes avant est un confort d'écran, pas une protection : un
// participant validé reçoit le lien dès sa validation.
//
// Une visio est gratuite pour l'instant (prix forcé à 0) : un événement en ligne
// payant relève des règles d'achat intégré d'Apple, pas de Stripe.
//
// Coupure : localStorage.passio_visio="0" ou window.PASSIO_VISIO=false. Elle
// retire la CRÉATION et le filtre ; une visio déjà publiée reste lisible.
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";
  var VILLE = "En visio";
  var AVANT_MS = 15 * 60000;
  var format = "";                 // "" (toutes) | "irl" | "visio"

  function actif() {
    if (window.PASSIO_VISIO === false) return false;
    try { return localStorage.getItem("passio_visio") !== "0"; } catch (e) { return true; }
  }
  function fail(ou, e) {
    try { if (typeof diagLog === "function") diagLog("visio " + ou + " — " + (e && e.message ? e.message : e)); } catch (_) {}
  }
  function est(ev) { return !!ev && String(ev.city || "").trim().toLowerCase() === "en visio"; }

  // Le lien vient d'un AUTRE compte : https seulement, sans identifiants cachés
  // dans l'adresse (« https://zoom.us@ailleurs.example »), et un vrai domaine.
  function lienSur(brut) {
    try {
      var u = new URL(String(brut || "").trim());
      if (u.protocol !== "https:" || u.username || u.password || u.hostname.indexOf(".") < 1) return "";
      return u.href;
    } catch (e) { return ""; }
  }
  function lien(ev) { return est(ev) ? lienSur(ev.address) : ""; }
  function hote(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } }
  function ouverture(ev) { return Number(ev.date) - AVANT_MS; }
  function heure(ts) { return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }

  // « à Annecy », « en visio », ou rien : la fin des phrases d'invitation.
  function lieuPhrase(ev) { return est(ev) ? " en visio" : (ev && ev.city ? " à " + ev.city : ""); }

  // ── Le bouton « Rejoindre la visio » ─────────────────────────────────────
  // Le verdict se prend AU CLIC : une fiche ouverte depuis une heure n'a besoin
  // d'aucun minuteur pour laisser entrer à temps.
  function rejoindre(e, ev) {
    if (Date.now() >= ouverture(ev)) {
      try { if (window.tel && tel.action) tel.action("visio_rejoindre", { v: 1 }); } catch (x) {}
      return;
    }
    e.preventDefault();
    var jour = new Date(ev.date).toDateString() === new Date().toDateString() ? ""
      : "le " + new Date(ev.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + " ";
    if (typeof toast === "function") toast("La visio ouvre " + jour + "à " + heure(ouverture(ev)));
  }
  function bouton(ev) {
    var url = lien(ev);
    if (!url) return null;
    var bloc = document.createElement("div");
    bloc.className = "visio-rejoindre";
    var a = document.createElement("a");
    a.className = "btn primary block";
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.setAttribute("data-visio-rejoindre", "1");
    a.textContent = "Rejoindre la visio";
    a.addEventListener("click", function (e) { e.stopPropagation(); rejoindre(e, ev); });
    var note = document.createElement("div");
    note.className = "visio-note";
    note.textContent = "Ouvre " + hote(url) + ", à partir de " + heure(ouverture(ev));
    bloc.appendChild(a); bloc.appendChild(note);
    return bloc;
  }
  // Pied de la fiche (js/ui-v4b-fiche.js) : posé avant la rangée d'actions.
  function poserBouton(box, ev) {
    try {
      var b = bouton(ev);
      if (!b) return;
      var suite = box.querySelector(".v4b-rsvp-suite");
      box.insertBefore(b, suite || null);
      var second = suite && suite.querySelector(".btn.primary");
      if (second) { second.classList.remove("primary"); second.classList.add("ghost"); }
    } catch (e) { fail("bouton", e); }
  }

  // ── Le filtre « Toutes · Sur place · En visio » ──────────────────────────
  // Il n'apparaît que s'il existe au moins une visio à venir : un onglet qui
  // mène toujours à une liste vide n'aide personne.
  function filtrer(liste) {
    if (!format || !actif()) return liste;
    return liste.filter(function (e) { return est(e) === (format === "visio"); });
  }
  function ilYEnA() {
    try {
      return allEvents().some(function (e) { return est(e) && !_eventIsOver(e) && !_eventIsCancelled(e); });
    } catch (e) { fail("compte", e); return false; }
  }
  function choisir(v) {
    format = v;
    try { if (typeof renderIRL === "function") renderIRL(); } catch (e) { fail("rendu", e); }
    poserFiltre();
  }
  function poserFiltre() {
    try {
      var liste = document.getElementById("eventList");
      if (!liste || !liste.parentNode) return;
      var barre = document.getElementById("visioFiltre");
      if (!actif() || !(ilYEnA() || format)) { if (barre) barre.remove(); return; }
      if (!barre) {
        barre = document.createElement("div");
        barre.id = "visioFiltre";
        barre.setAttribute("role", "group");
        barre.setAttribute("aria-label", "Sur place ou en visio");
        [["", "Toutes"], ["irl", "Sur place"], ["visio", "En visio"]].forEach(function (c) {
          var b = document.createElement("button");
          b.type = "button";
          b.setAttribute("data-visio-format", c[0]);
          b.textContent = c[1];
          b.addEventListener("click", function () { choisir(c[0]); });
          barre.appendChild(b);
        });
      }
      // Entre les onglets et la liste, où que les autres lots aient rangé leurs
      // panneaux : on ne se replace que si l'on n'y est plus.
      var onglets = document.getElementById("v4a3Vue");
      var apres = function (a, b) { return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); };
      if (barre.parentNode !== liste.parentNode || !apres(barre, liste) || (onglets && !apres(onglets, barre))) {
        var ici = onglets && onglets.parentNode === liste.parentNode ? onglets.nextSibling : liste;
        liste.parentNode.insertBefore(barre, ici);
      }
      barre.querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-visio-format") === format ? "true" : "false");
      });
    } catch (e) { fail("filtre", e); }
  }

  // ── Le formulaire ────────────────────────────────────────────────────────
  function choixFormulaire() {
    var r = document.querySelector('#modalContent input[name="evFormat"]:checked');
    return r && r.value === "visio" ? "visio" : "irl";
  }
  // Masquer, jamais vider : revenir à « Sur place » rend le lieu déjà tapé.
  function majFormulaire() {
    try {
      if (!document.getElementById("evFormatVisio")) return;
      var v = choixFormulaire() === "visio";
      var bloc = function (id) { var n = document.getElementById(id); return n && n.closest("label.field"); };
      ["evPlaceSearch", "evVenue", "evAddress", "evPostal", "evCity", "evPrice"].forEach(function (id) {
        var b = bloc(id); if (b) b.classList.toggle("visio-masque", v);
      });
      ["evPlaceSuggestions", "evPlacePicked"].forEach(function (id) {
        var n = document.getElementById(id); if (n) n.classList.toggle("visio-masque", v);
      });
      var l = bloc("evVisioLien"); if (l) l.classList.toggle("visio-masque", !v);
      var max = bloc("evMax");
      if (max) max.style.gridColumn = v ? "1 / -1" : "";
    } catch (e) { fail("formulaire", e); }
  }

  window.PassioVisio = {
    VILLE: VILLE, actif: actif, est: est, lien: lien, lienSur: lienSur, lieuPhrase: lieuPhrase,
    bouton: bouton, poserBouton: poserBouton,
    filtrer: filtrer, format: function () { return format; }, poserFiltre: poserFiltre,
    remettre: function () { format = ""; },
    choixFormulaire: choixFormulaire, majFormulaire: majFormulaire,
  };
})();
