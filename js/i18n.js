// ═══════════════════════════════════════════════════════════════════════════
// LANGUE DE L'INTERFACE (2026-12-03) — « pour que toute la planète puisse
// l'utiliser ».
//
// LE PRINCIPE. Toute l'application est écrite en français, en dur, dans
// ~5 Mo de gabarits. Les réécrire un à un derrière des clés serait des mois
// de travail et un risque de régression partout. Ce module traduit donc le
// RENDU : chaque nœud de texte (et `placeholder`, `title`, `aria-label`, `alt`)
// dont le contenu EXACT est un libellé connu est remplacé par sa traduction,
// au chargement puis à chaque insertion (MutationObserver).
//
// ⚠️ LE FRANÇAIS NE COÛTE RIEN : langue `fr` = aucun dictionnaire chargé,
// aucun observateur posé. Le chemin historique reste octet pour octet celui
// d'avant.
//
// ⚠️ CORRESPONDANCE EXACTE, JAMAIS PARTIELLE. Un libellé n'est traduit que si
// le texte entier (espaces normalisés) est une clé du dictionnaire. Le contenu
// d'un membre n'est donc jamais retouché, sauf à recopier mot pour mot un
// libellé de l'interface. Les bulles de messages, les champs de saisie et tout
// ce qui porte `data-no-i18n` sont exclus par principe.
//
// ⚠️ LES NOMBRES SONT DES GABARITS : « J'aime — 13 j'aime » se cherche sous
// « J'aime — {0} j'aime ». `{t}` en fin de clé capture un nom (« Profil de {t} »).
//
// ⚠️ LES TEXTES JURIDIQUES RESTENT EN FRANÇAIS (CGU, confidentialité, mentions
// légales) : c'est la seule version qui fait foi. Ils ne figurent dans aucun
// dictionnaire.
//
// Dictionnaires : `data/i18n/<langue>.json` (clé = libellé français), chargés à
// la demande — jamais inlinés par le build — et gardés en localStorage pour
// traduire dès la première peinture des ouvertures suivantes.
// Choix : `localStorage.passio_langue` ; à défaut, la langue du navigateur.
// Verrou : tests/e2e/langue-interface.spec.js.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var LANGUES = [
    { code: "fr", nom: "Français" },
    { code: "en", nom: "English" },
    { code: "es", nom: "Español" },
    { code: "pt", nom: "Português" },
    { code: "de", nom: "Deutsch" },
    { code: "it", nom: "Italiano" },
    { code: "ar", nom: "العربية" },
    { code: "zh", nom: "中文" },
    { code: "ja", nom: "日本語" },
    { code: "hi", nom: "हिन्दी" },
    { code: "ru", nom: "Русский" },
  ];
  // Le mot « Langue » dans chaque langue : le titre du sélecteur doit se lire
  // même quand on s'est trompé de langue.
  var MOT_LANGUE = { fr: "Langue", en: "Language", es: "Idioma", pt: "Idioma", de: "Sprache", it: "Lingua", ar: "اللغة", zh: "语言", ja: "言語", hi: "भाषा", ru: "Язык" };
  var CLE_CHOIX = "passio_langue";
  var CLE_DICO = "passio_langue_dico_v1_";
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  // Contenu d'autrui et textes juridiques : jamais traduits, même si un mot
  // coïncide avec un libellé (« Demain », « Cuisine »…).
  var CONTENU = "[data-no-i18n],.conv-bubble,.conv-reply-text,.post-body,.post-accroche,.st-pub-accroche,.st-pub-texte,.st-pub-qui,.comment-text,.main-profile-bio,.post-author-name,.comment-author,.event-title,.legal-corps";
  // Nœuds de TEXTE : on exclut aussi les champs (leur valeur est une saisie).
  var EXCLUS = "script,style,textarea,input,select,code,pre,[contenteditable=''],[contenteditable='true']," + CONTENU;
  // ATTRIBUTS : le `placeholder` d'un champ est un libellé, lui se traduit.
  var EXCLUS_ATTR = "script,style,code,pre,[contenteditable=''],[contenteditable='true']," + CONTENU;

  function connue(code) {
    for (var i = 0; i < LANGUES.length; i++) if (LANGUES[i].code === code) return true;
    return false;
  }
  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ecrire(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // La langue du navigateur ne décide qu'à défaut d'un choix explicite.
  // Un navigateur piloté (tests) reste en français : la suite e2e lit les
  // libellés français, et un test de langue pose son choix lui-même.
  function detecter() {
    var choix = lire(CLE_CHOIX);
    if (choix && connue(choix)) return choix;
    try { if (navigator.webdriver) return "fr"; } catch (e) {}
    var prefs = [];
    try { prefs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || "fr"]; } catch (e) { prefs = ["fr"]; }
    for (var i = 0; i < prefs.length; i++) {
      var c = String(prefs[i] || "").toLowerCase().split("-")[0];
      if (connue(c)) return c;
    }
    return "fr";
  }

  var langue = detecter();
  var dico = null;          // { cléFrançaise: traduction }
  var gabaritsTexte = [];   // [{ re, trad }] pour les clés en `{t}`
  var traduits = new WeakMap(); // nœud → dernière valeur écrite par nous
  var observateur = null;

  function normaliser(s) { return String(s).replace(/\s+/g, " ").trim(); }

  function preparer(d) {
    dico = d || {};
    gabaritsTexte = [];
    Object.keys(dico).forEach(function (k) {
      if (k.indexOf("{t}") < 0) return;
      var motif = k.split("{t}").map(function (p) {
        return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{(\d+)\\\}/g, "(\\d+(?:[.,]\\d+)?)");
      }).join("(.+)");
      gabaritsTexte.push({ re: new RegExp("^" + motif + "$"), cle: k });
    });
  }

  // Cherche la traduction d'un texte normalisé, ou null.
  function chercher(t) {
    if (!dico || !t) return null;
    if (Object.prototype.hasOwnProperty.call(dico, t)) return dico[t];
    var nombres = [];
    var i = 0;
    var cle = t.replace(/\d+(?:[.,]\d+)?/g, function (m) { nombres.push(m); return "{" + (i++) + "}"; });
    if (nombres.length && Object.prototype.hasOwnProperty.call(dico, cle)) {
      return dico[cle].replace(/\{(\d+)\}/g, function (m, n) { return nombres[+n] != null ? nombres[+n] : m; });
    }
    for (var g = 0; g < gabaritsTexte.length; g++) {
      var m = gabaritsTexte[g].re.exec(t);
      if (!m) continue;
      var trad = dico[gabaritsTexte[g].cle];
      var nom = m[m.length - 1];
      var n2 = 1;
      // Fonction de remplacement : un nom qui contient « $& » reste tel quel.
      return trad.replace(/\{(\d+)\}/g, function (x) { return m[n2++] || x; }).replace("{t}", function () { return nom; });
    }
    return null;
  }

  function exclu(el) {
    try { return !!(el && el.closest && el.closest(EXCLUS)); } catch (e) { return false; }
  }
  function excluAttr(el) {
    try { return !!(el && el.closest && el.closest(EXCLUS_ATTR)); } catch (e) { return false; }
  }

  function traduireTexte(n) {
    var v = n.nodeValue;
    if (!v || traduits.get(n) === v) return;
    var t = normaliser(v);
    if (!t || !/[A-Za-zÀ-ÿ]/.test(t)) return;
    var p = n.parentElement;
    if (!p || exclu(p)) return;
    var tr = chercher(t);
    if (tr == null || tr === t) return;
    var debut = v.match(/^\s*/)[0], fin = v.match(/\s*$/)[0];
    var nv = debut + tr + fin;
    traduits.set(n, nv);
    n.nodeValue = nv;
  }

  function traduireAttributs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i];
      if (!el.hasAttribute(a)) continue;
      var v = el.getAttribute(a);
      var t = normaliser(v);
      if (!t) continue;
      var tr = chercher(t);
      if (tr != null && tr !== v) el.setAttribute(a, tr);
    }
  }

  function traduireArbre(racine) {
    if (!racine) return;
    if (racine.nodeType === 3) { traduireTexte(racine); return; }
    if (racine.nodeType !== 1 && racine.nodeType !== 9 && racine.nodeType !== 11) return;
    if (racine.nodeType === 1) {
      if (excluAttr(racine)) return; // contenu d'autrui : ni texte ni attribut
      traduireAttributs(racine);
      if (racine.querySelectorAll) {
        var avecAttr = racine.querySelectorAll("[placeholder],[title],[aria-label],[alt]");
        for (var j = 0; j < avecAttr.length; j++) if (!excluAttr(avecAttr[j])) traduireAttributs(avecAttr[j]);
      }
    }
    var w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = w.nextNode())) traduireTexte(n);
  }

  function traduireTitre() {
    var tr = chercher(normaliser(document.title));
    if (tr) document.title = tr;
  }

  function demarrer() {
    if (!dico || !document.body) return;
    traduireArbre(document.body);
    traduireTitre();
    if (observateur) return;
    observateur = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === "childList") {
          for (var k = 0; k < m.addedNodes.length; k++) traduireArbre(m.addedNodes[k]);
        } else if (m.type === "characterData") {
          traduireTexte(m.target);
        } else if (m.type === "attributes" && m.target.nodeType === 1 && !excluAttr(m.target)) {
          traduireAttributs(m.target);
        }
      }
    });
    observateur.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function chargerDico(code) {
    var enCache = lire(CLE_DICO + code);
    if (enCache) {
      try { preparer(JSON.parse(enCache)); } catch (e) { dico = null; }
    }
    // On relit toujours le fichier : une nouvelle version de l'app apporte
    // des libellés neufs. Le cache ne sert qu'à peindre sans attendre.
    try {
      fetch("data/i18n/" + code + ".json", { cache: "no-cache" })
        .then(function (r) {
          if (r.ok) return r.text();
          try { console.warn("[i18n] dictionnaire « " + code + " » : HTTP " + r.status); } catch (x) {}
          return null;
        })
        .then(function (txt) {
          if (!txt) return;
          var d = JSON.parse(txt);
          var neuf = txt !== enCache;
          ecrire(CLE_DICO + code, txt);
          if (neuf || !dico) { preparer(d); demarrer(); }
        })
        .catch(function (e) {
          // Dictionnaire absent ou illisible : l'app reste en français, mais on le dit.
          try { console.warn("[i18n] dictionnaire « " + code + " » indisponible :", e && e.message); } catch (x) {}
        });
    } catch (e) {}
  }

  function appliquerLangueDocument() {
    try {
      document.documentElement.lang = langue;
      document.documentElement.setAttribute("data-langue", langue);
    } catch (e) {}
  }

  // ── Sélecteur ─────────────────────────────────────────────────────────────
  // Construit au DOM (pas de gabarit HTML) : aucun contenu à échapper.
  function construireListe(surChoix) {
    var liste = document.createElement("div");
    liste.className = "langue-liste";
    liste.setAttribute("role", "listbox");
    liste.setAttribute("data-no-i18n", "");
    LANGUES.forEach(function (l) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "langue-option" + (l.code === langue ? " active" : "");
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", l.code === langue ? "true" : "false");
      b.setAttribute("data-langue", l.code);
      b.setAttribute("lang", l.code);
      b.textContent = l.nom;
      b.addEventListener("click", function () { surChoix(l.code); });
      liste.appendChild(b);
    });
    return liste;
  }

  function choisir(code) {
    if (!connue(code)) return;
    ecrire(CLE_CHOIX, code);
    if (code === langue) {
      try { var f = document.querySelector(".langue-feuille-fond"); if (f) f.remove(); } catch (e) {}
      try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
      return;
    }
    // Recharger est le seul retour fiable au texte d'origine : les gabarits
    // déjà peints portent la langue précédente.
    try { location.reload(); } catch (e) {}
  }

  function ouvrirChoixLangue() {
    var mot = MOT_LANGUE[langue] || "Langue";
    var html = '<div class="modal-handle"></div><div class="modal-title" data-no-i18n>' + (langue === "fr" ? "Langue" : mot + " · Langue") + '</div><div id="langueListeHote"></div>';
    if (typeof openModal === "function") {
      openModal(html);
      var hote = document.getElementById("langueListeHote");
      if (hote) hote.appendChild(construireListe(choisir));
      return;
    }
    // Avant l'application (page d'accueil seule) : une feuille autonome.
    var fond = document.createElement("div");
    fond.className = "langue-feuille-fond";
    fond.addEventListener("click", function (e) { if (e.target === fond) fond.remove(); });
    var feuille = document.createElement("div");
    feuille.className = "langue-feuille";
    var titre = document.createElement("div");
    titre.className = "modal-title";
    titre.setAttribute("data-no-i18n", "");
    titre.textContent = langue === "fr" ? "Langue" : (MOT_LANGUE[langue] || "Language") + " · Langue";
    feuille.appendChild(titre);
    feuille.appendChild(construireListe(choisir));
    fond.appendChild(feuille);
    document.body.appendChild(fond);
  }

  function nomLangue(code) {
    for (var i = 0; i < LANGUES.length; i++) if (LANGUES[i].code === code) return LANGUES[i].nom;
    return code;
  }

  window.PassioLangue = {
    langues: LANGUES.slice(),
    courante: function () { return langue; },
    nom: nomLangue,
    motLangue: function () { return MOT_LANGUE[langue] || "Langue"; },
    choisir: choisir,
    traduire: function (t) { var r = chercher(normaliser(t)); return r == null ? t : r; },
  };
  window.ouvrirChoixLangue = ouvrirChoixLangue;

  appliquerLangueDocument();
  if (langue !== "fr") {
    chargerDico(langue);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
    else demarrer();
  }
  // Les boutons « 🌐 » portent le nom de la langue courante, dans cette langue.
  function peindreBoutons() {
    // Lier la langue dès que le DOM est prêt, sans dépendance aux lots applicatifs.
    var bouton = document.getElementById("landingLangueBtn");
    if (bouton && bouton.dataset.commandeFixe !== "1") {
      bouton.dataset.commandeFixe = "1";
      bouton.addEventListener("click", function () { window.ouvrirChoixLangue(); });
    }
    var bs = document.querySelectorAll("[data-langue-courante]");
    for (var i = 0; i < bs.length; i++) bs[i].textContent = nomLangue(langue);
    var ms = document.querySelectorAll("[data-langue-mot]");
    var mot = MOT_LANGUE[langue] || "Langue";
    for (var j = 0; j < ms.length; j++) ms[j].textContent = langue === "fr" ? "Langue" : mot + " · Langue";
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", peindreBoutons);
  else peindreBoutons();
})();
