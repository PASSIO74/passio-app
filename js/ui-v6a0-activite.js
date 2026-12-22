// ══════════════════════════════════════════════════════════════════════════
// UI-6A0 — « CRÉER UNE ACTIVITÉ » : la photo d'abord, l'essentiel ensuite (#174)
//
// En moins d'une minute, une personne doit pouvoir proposer une activité qui
// DONNE ENVIE — pas remplir un formulaire administratif. Le formulaire
// d'`openCreateEvent` (app-07) avait tout le moteur (couverture réelle, date,
// heure, durée, récurrence, lieu, places) mais le rangeait comme un dossier :
// une couverture de 140 px, la description en quinzième position, la
// récurrence au milieu de l'horaire, et « Publier » sans garde contre le
// double envoi.
//
// Ce module ne réécrit RIEN du moteur. Il RANGE la modale déjà rendue :
//   ① titre « Créer une activité » ;
//   ② couverture dominante (16:9), devenue un vrai contrôle : rôle bouton,
//      tabulation, Entrée/Espace (délégué d'app-08), nom « Ajouter / Changer la
//      couverture » qui suit l'image posée ; le « Retirer » sort de la zone (un
//      bouton dans un bouton n'est pas atteignable au clavier) ; fallback Passio
//      si aucune photo ;
//   ③ Titre · Passion · Description (guidée en une phrase) remontés ensemble ;
//   ④ Date · Heure · Durée, puis le lieu, puis places et prix ;
//   ⑤ récurrence, contact et lien dans « Plus d'options » (rien n'est retiré) ;
//   ⑥ « Aperçu » : la future fiche, rendue par `textContent` ;
//   ⑦ une seule action primaire, « Publier l'activité », gardée contre le
//      double envoi (deux clics = deux activités, mesuré sur le moteur).
//
// ⚠️ INVARIANTS : chaque champ garde son `id` — `submitEvent` les relit tels
// quels. Les nœuds sont DÉPLACÉS, jamais recréés : leurs `oninput`/`onchange`
// inline (autocomplétion du lieu, récurrence) suivent. Les en-têtes de section
// d'origine sont MASQUÉS, jamais retirés. Le bouton « Créer un événement » de
// Rencontrer est déjà masqué par UI-4A0 : le « + » central reste la seule porte.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_UI_6A0 === false   ·   localStorage.passio_ui_6a0 === "0"
// (liste blanche des réglages distants : coupable chez tout le monde depuis le
// pilotage). Le drapeau ne sait qu'ENLEVER : coupé, la modale d'avant revient
// telle quelle à la prochaine ouverture.
// Verrous : tests/e2e/ui-v6a0-activite.spec.js (fichiers de développement) et
// tests/e2e/ui-v6a0-artefact.spec.js (l'artefact de production, où le moteur
// arrive APRÈS ce module — docs/lots-ui/27-UI6A0-ARTEFACT-2026-11-09.md).
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var CLASSE = "v6a0";

  function actif() {
    try { if (window.PASSIO_UI_6A0 === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_ui_6a0") === "0") return false; } catch (e) {}
    return true;
  }
  function fail(etape, e) {
    try {
      if (window.console && console.error) console.error("[ui-v6a0] " + etape + " :", e);
      if (typeof diagLog === "function") diagLog("ui_v6a0 " + etape);
    } catch (x) {}
  }
  function el(id) { return document.getElementById(id); }
  function champ(id) { var n = el(id); return n ? (n.closest("label.field") || n) : null; }
  function grille(id) { var n = champ(id); return n && n.parentElement && n.parentElement !== racine() ? n.parentElement : n; }
  function racine() { return el("modalContent"); }
  function enTete(texte) {
    var r = racine(); if (!r) return null;
    var divs = r.children;
    for (var i = 0; i < divs.length; i++) {
      if (divs[i].tagName === "DIV" && (divs[i].textContent || "").trim() === texte) return divs[i];
    }
    return null;
  }

  // ── ② la couverture, contrôle accessible ─────────────────────────────────
  function libelleCouverture() {
    var zone = el("evCoverPreviewWrap"), img = el("evCoverPreviewImg");
    if (!zone) return;
    var avec = !!(img && img.style.display === "block" && img.getAttribute("src"));
    var nom = avec ? "Changer la couverture" : "Ajouter une couverture";
    zone.setAttribute("aria-label", nom);
    zone.classList.toggle("v6a0-cover-pleine", avec);
    var ph = el("evCoverPreviewPlaceholder");
    var t = ph && ph.querySelector(".v6a0-cover-titre");
    if (t) t.textContent = nom;
  }
  // Le moteur pose et retire l'image lui-même : `previewEventCover` dans le
  // `onload` d'un FileReader, l'édition à 20 ms, `removeEventCover`. On relit
  // quand l'image CHANGE, jamais après un délai : une photo lourde sur un
  // téléphone chargé dépassait les 60 ms d'une ancienne relecture, et rien ne
  // relisait ensuite (nom bloqué sur « Ajouter une couverture »). Observer sert
  // aussi la coupure : rien n'est branché tant que `ranger` n'a pas tourné.
  function suivreImage() {
    var img = el("evCoverPreviewImg");
    if (!img) return;
    new MutationObserver(function () {
      try {
        libelleCouverture();
        var a = el("v6a0Apercu");
        if (a && !a.hidden) rendreApercu();
      } catch (e) { fail("relire", e); }
    }).observe(img, { attributes: true, attributeFilter: ["src", "style"] });
  }
  function couverture() {
    var zone = el("evCoverPreviewWrap");
    if (!zone || zone.getAttribute("data-v6a0")) return;
    zone.setAttribute("data-v6a0", "1");
    zone.classList.add("v6a0-cover");
    // Entrée et Espace : le délégué `[role="button"]` d'app-08 appelle `click()`
    // sur la zone. Aucun `keydown` ici : un second écouteur ouvrait deux
    // sélecteurs de fichiers à chaque touche.
    zone.setAttribute("role", "button");
    zone.setAttribute("tabindex", "0");
    var ph = el("evCoverPreviewPlaceholder");
    if (ph) {
      ph.textContent = "";
      var t = document.createElement("div"); t.className = "v6a0-cover-titre";
      var s = document.createElement("div"); s.className = "v6a0-cover-aide";
      s.textContent = "La photo qui donne envie de venir";
      ph.appendChild(t); ph.appendChild(s);
    }
    var retirer = el("evCoverRemoveBtn");
    if (retirer) {
      retirer.setAttribute("type", "button");
      retirer.className = "v6a0-cover-retirer";
      retirer.removeAttribute("style");
      retirer.style.display = "none";
      retirer.textContent = "Retirer la couverture";
      zone.parentNode.insertBefore(retirer, zone.nextSibling);
      // Le moteur bascule `style.display` de ce bouton : on l'aligne sur l'image.
    }
    suivreImage();
    libelleCouverture();
  }

  // ── ⑥ l'aperçu de la future fiche ────────────────────────────────────────
  function valeur(id) { var n = el(id); return n ? String(n.value || "").trim() : ""; }
  function texteOption(id) { var n = el(id); return n && n.selectedOptions && n.selectedOptions[0] ? n.selectedOptions[0].textContent.replace(/\s*✦\s*$/, "").trim() : ""; }
  function rendreApercu() {
    var box = el("v6a0Apercu");
    if (!box) return;
    box.textContent = "";
    var carte = document.createElement("div"); carte.className = "v6a0-apercu-carte";
    var visuel = document.createElement("div"); visuel.className = "v6a0-apercu-visuel";
    var img = el("evCoverPreviewImg");
    if (img && img.style.display === "block" && img.getAttribute("src")) {
      var i = document.createElement("img"); i.alt = ""; i.src = img.getAttribute("src"); visuel.appendChild(i);
    }
    var corps = document.createElement("div"); corps.className = "v6a0-apercu-corps";
    var titre = document.createElement("div"); titre.className = "v6a0-apercu-titre";
    titre.textContent = valeur("evTitle") || "Titre de ton activité";
    var meta = document.createElement("div"); meta.className = "v6a0-apercu-meta";
    var quand = "";
    var d = valeur("evDate");
    if (d) {
      try { quand = new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); } catch (e) { quand = d; }
    }
    var parts = [texteOption("evPassion"), [quand, valeur("evTime")].filter(Boolean).join(" · "), window.PassioVisio && PassioVisio.choixFormulaire() === "visio" ? PassioVisio.VILLE : (valeur("evVenue") || valeur("evCity"))].filter(Boolean);
    meta.textContent = parts.join("  ·  ");
    var desc = document.createElement("div"); desc.className = "v6a0-apercu-desc";
    desc.textContent = valeur("evDesc");
    corps.appendChild(titre); corps.appendChild(meta); if (desc.textContent) corps.appendChild(desc);
    carte.appendChild(visuel); carte.appendChild(corps);
    box.appendChild(carte);
  }

  // ── ①③④⑤⑦ le rangement ───────────────────────────────────────────────────
  function ranger(editId) {
    var r = racine();
    // ⚠️ LE MARQUEUR « DÉJÀ RANGÉ » VIT DANS LE FORMULAIRE, PAS SUR SON CONTENEUR
    // (2026-11-27). `#modalContent` survit à toutes les fenêtres : un attribut posé
    // sur lui restait après la première ouverture, et dès la SECONDE le rangement
    // ne s'appliquait plus (bouton « Publier » nu, pas de « Plus d'options », plus
    // de garde visuelle). La barre d'actions, elle, part avec le formulaire.
    if (!r || !el("evTitle") || r.querySelector(".v6a0-actions")) return;
    r.classList.add(CLASSE);

    var t = r.querySelector(".modal-title");
    if (t) t.textContent = editId ? "Modifier l'activité" : "Créer une activité";
    var st = r.querySelector(".modal-subtitle");
    if (st) st.textContent = editId ? "Les inscrits seront prévenus de tes changements."
      : "Une photo, un titre, un moment : en moins d'une minute.";

    ["Photo de couverture", "Infos principales", "Lieu", "Détails"].forEach(function (h) {
      var n = enTete(h); if (n) n.classList.add("v6a0-masque");
    });
    couverture();

    var publier = r.querySelector("button.btn.primary.block");
    if (!publier) return;
    var ancre = el("evCoverData");                       // juste après la couverture
    function apres(n) { if (n && ancre && ancre.parentNode === r) { r.insertBefore(n, ancre.nextSibling); ancre = n; } }

    // ③ Titre, Passion (+ Type), Description
    apres(champ("evTitle"));
    apres(grille("evPassion"));
    var desc = el("evDesc");
    if (desc) desc.setAttribute("placeholder", "Ce qu'on va vivre ensemble, en une ou deux phrases.");
    apres(champ("evDesc"));
    // ④ Quand, puis Où, puis combien
    var quand = grille("evDate");
    if (quand) quand.classList.add("v6a0-quand");      // la date prend sa ligne (CSS)
    apres(quand);
    apres(r.querySelector(".ev-format"));
    apres(champ("evVisioLien"));
    apres(champ("evPlaceSearch"));
    apres(el("evPlaceSuggestions"));
    apres(el("evPlacePicked"));
    apres(champ("evVenue"));
    apres(champ("evAddress"));
    apres(grille("evCity"));
    apres(grille("evMax"));

    // ⑤ Plus d'options : récurrence, contact, lien (déplacés, rien n'est retiré).
    // DÉPLIÉS d'office (Benjamin, 2026-11-28 : « qu'on n'ait pas besoin de
    // cliquer ») : le <details> naît ouvert et son titre ne replie plus rien.
    var options = document.createElement("details");
    options.className = "v6a0-options";
    options.open = true;
    var resume = document.createElement("summary");
    resume.textContent = "Plus d'options";
    resume.tabIndex = -1;
    resume.addEventListener("click", function (e) { e.preventDefault(); });
    options.appendChild(resume);
    [grille("evRecurrence"), champ("evContact"), champ("evLink")].forEach(function (n) { if (n) options.appendChild(n); });
    apres(options);

    // ⑥ ⑦ actions
    var apercu = document.createElement("div"); apercu.id = "v6a0Apercu"; apercu.className = "v6a0-apercu"; apercu.hidden = true;
    var actions = document.createElement("div"); actions.className = "v6a0-actions";
    var bApercu = document.createElement("button");
    bApercu.type = "button"; bApercu.className = "btn ghost v6a0-btn-apercu"; bApercu.textContent = "Aperçu";
    bApercu.setAttribute("aria-expanded", "false"); bApercu.setAttribute("aria-controls", "v6a0Apercu");
    bApercu.addEventListener("click", function () {
      var ouvrir = apercu.hidden;
      if (ouvrir) rendreApercu();
      apercu.hidden = !ouvrir;
      bApercu.setAttribute("aria-expanded", ouvrir ? "true" : "false");
      bApercu.textContent = ouvrir ? "Masquer l'aperçu" : "Aperçu";
    });
    publier.classList.add("v6a0-publier");
    publier.style.marginTop = "0";
    publier.textContent = editId ? "Enregistrer les modifications" : "Publier l'activité";
    r.insertBefore(apercu, publier);
    r.insertBefore(actions, publier);
    actions.appendChild(bApercu);
    actions.appendChild(publier);
  }

  // ── Branchements ─────────────────────────────────────────────────────────
  // UNE enveloppe par fonction, retenue ICI et non sur la fonction : le marqueur
  // `__v6a0` ne vit que sur NOTRE enveloppe, et un module qui envelopperait
  // `submitEvent` par-dessus le cacherait. Une seconde enveloppe ne serait pas
  // un doublon inoffensif (du temps où la garde vivait ici, l'extérieure la
  // posait et l'intérieure rendait la main sans jamais appeler le moteur — plus
  // aucune activité publiée). `brancher` est appelée jusqu'à trois fois (chargement,
  // `DOMContentLoaded`, `passio:app-ready`) : elle ne pose que ce qui manque.
  var branche = {};
  function envelopper(nom, fabrique) {
    if (branche[nom]) return;
    var origine = window[nom];
    if (typeof origine !== "function") return;
    branche[nom] = true;
    if (origine.__v6a0) return;
    var f = fabrique(origine);
    f.__v6a0 = true;
    window[nom] = f;
  }

  function brancher() {
    envelopper("openCreateEvent", function (origine) {
      return function (editId) {
        var r = origine.apply(this, arguments);
        if (actif()) { try { ranger(editId); } catch (e) { fail("ranger", e); } }
        return r;
      };
    });
    // ⑦ Un seul envoi à la fois. La GARDE est dans le moteur depuis le 2026-11-27
    // (`submitEvent`, app-07 : elle tient aussi quand ce lot est coupé, et se
    // relâche dès que la fenêtre est fermée). Celle d'ici tenait jusqu'à la fin de
    // toute la publication : un second formulaire ouvert entre-temps voyait ses
    // appuis avalés sans un mot. Il ne reste ici que l'état VISUEL du bouton.
    envelopper("submitEvent", function (origine) {
      return async function () {
        if (!actif()) return origine.apply(this, arguments);
        var b = document.querySelector("#modalContent .v6a0-publier");
        if (b) { b.disabled = true; b.setAttribute("aria-busy", "true"); }
        try { return await origine.apply(this, arguments); }
        finally {
          if (b && b.isConnected) { b.disabled = false; b.removeAttribute("aria-busy"); }
        }
      };
    });
  }

  // ⚠️ EN PRODUCTION, LE MOTEUR ARRIVE APRÈS CE MODULE, ET APRÈS
  // `DOMContentLoaded`. En développement ce fichier suit le bloc app :
  // `openCreateEvent` existe déjà, l'enveloppe se pose tout de suite. Au build,
  // `scripts/build.js` inline ce module dans la page, mais le bloc app sort en
  // neuf scripts injectés APRÈS le gate, un par un : ni au chargement ni à
  // `DOMContentLoaded` le moteur n'est là. Le module n'écoutait que ces deux
  // moments, et le lot ne s'est jamais appliqué en production — titre
  // « Créer un événement IRL », formulaire d'avant, double envoi possible
  // (mesuré le 2026-11-09 sur l'artefact : 10 tests rouges, verts en dev).
  // `passio:app-ready` part une fois, après le neuvième script : c'est le signal
  // de tous les lots inlinés (docs/lots-ui/INDEX.md). Aucune reprise par minuteur :
  // en dev le moteur est là au chargement, en production ce signal suffit.
  // Verrou sur l'artefact : tests/e2e/ui-v6a0-artefact.spec.js.
  if (typeof window.openCreateEvent === "function") brancher();
  else document.addEventListener("DOMContentLoaded", brancher, { once: true });
  window.addEventListener("passio:app-ready", brancher);
  window.PassioUiV6a0 = { actif: actif, _ranger: ranger };
})();
