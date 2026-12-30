// ══════════════════════════════════════════════════════════════════════════
// PASSIO — IMPRESSIONS ET STATISTIQUES, FAÇON LINKEDIN (2026-12-30)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « Nous n'avons plus les likes sur le contenu, par contre
// rajoute tout le même système que LinkedIn avec les impressions, mets les
// statistiques, fais pareil. »
//
//   · Une IMPRESSION = une publication à l'écran : la moitié de la carte au
//     moins, 300 ms, rien par-dessus. Comptée pour un COMPTE, jamais pour
//     l'auteur sur sa propre publication, jamais pour une carte d'exemple.
//   · Sous CHACUNE DE MES publications : « N impressions · Voir les
//     statistiques ». Personne d'autre que l'auteur ne voit cette ligne.
//   · La page d'une publication : impressions, personnes touchées, visites du
//     profil, abonnés gagnés, commentaires, partages, qui a vu (part d'abonnés,
//     passions les plus représentées).
//   · Sur mon profil : la carte « Statistiques » (visible par moi seul) et son
//     tableau de bord sur 7, 28 ou 90 jours.
//
// Le serveur tranche tout (migration_impressions_statistiques_2026-12-30.sql) :
// ce module n'envoie que des identifiants de publication et de profil, et ne
// reçoit que des NOMBRES. Aucune liste « qui a vu quoi » n'est servie à personne.
//
// ⚠️ LA CARTE N'EST PAS RÉÉCRITE AU RENDU : `renderPostHTML` reste intact. Les
// cartes `.post[data-postid]` sont OBSERVÉES et DÉCORÉES après coup, comme le
// fait js/pages-pro.js. Une base sans la migration (PGRST202), une lecture en
// panne : rien ne s'affiche, rien ne part, et l'app est celle d'avant.
//
// ⚠️ SECOND MORCEAU DU LOT 03 (publications), et non un script à part : la page
// compilée plafonne ses scripts intégrés (csp-locale.spec.js). Tout ce qui vient
// d'un lot chargé plus tard (`supa`, `pushOverlayHistory`…) n'est lu qu'à
// l'usage, sous `typeof` — jamais au chargement.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_STATISTIQUES === false
//   localStorage.passio_statistiques === "0"
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var VISIBLE_MS = 300;                 // durée à l'écran avant de compter
  var PART_VISIBLE = 0.5;               // moitié de la carte (ou moitié de l'écran pour une carte haute)
  var ENVOI_MS = 15 * 1000;             // un envoi groupé toutes les 15 s au plus
  var REVU_MS = 10 * 60 * 1000;         // la même carte ne recompte pas avant 10 min
  var PAUSE_DEBIT_MS = 10 * 60 * 1000;  // après un refus de débit : on ne retente pas chaque minute
  var LOT_PUBLICATIONS = 50;            // mêmes plafonds que `enregistrer_vues`
  var LOT_PROFILS = 10;
  var LOT_COMPTEURS = 60;               // même plafond que `impressions_de_mes_publications`
  var COMPTEURS_FRAIS_MS = 60 * 1000;
  var CARTE_PROFIL_FRAIS_MS = 60 * 1000;
  var PERIODES = [7, 28, 90];
  var SELECTEUR_CARTES = ".post[data-postid], .reel-item[data-post-id]";
  var ID_POST_RE = /^[A-Za-z0-9_:.+-]{1,120}$/;
  var UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

  var serveurAbsent = false;            // la migration n'est pas en base : on se tait
  var pauseJusqua = 0;
  var dernierCompte = Object.create(null);     // postId | "profil:<uid>" → dernier comptage
  var fileImpressions = new Set();
  var fileVisites = new Set();
  var fileProfils = new Set();
  var fileProprietaire = null;          // le compte qui a VU ce qui attend (une file appartient à un compte)
  var minuteurEnvoi = null;
  var observateurVue = null;
  var attentes = typeof WeakMap === "function" ? new WeakMap() : null;   // carte → minuteur des 300 ms

  var compteurs = Object.create(null);  // postId → { n, lu, owner }
  var aLire = new Set();
  var minuteurLecture = null;

  var vues = [];                        // pile de la page : [{ type: "createur" | "publication", id, jours }]
  var jetonRendu = 0;
  var focusAvant = null;
  var carteProfil = { owner: null, lue: 0, enVol: false };

  // ── Garde-fous communs ─────────────────────────────────────────────────
  function actif() {
    try { if (window.PASSIO_STATISTIQUES === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_statistiques") === "0") return false; } catch (e) {}
    return true;
  }
  function fail(etape, e) {
    try { if (typeof diagLog === "function") diagLog("statistiques " + etape, e && e.message); } catch (x) {}
  }
  function base() {
    return !!(window._supaReal && typeof supa !== "undefined" && supa && typeof supa.rpc === "function");
  }
  function moi() {
    try { return (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : null; } catch (e) { return null; }
  }
  // Compter et lire « mes » chiffres n'a de sens que pour un COMPTE (jamais un visiteur `u_…`).
  function estCompte() {
    try { return typeof _uidEstUnCompte === "function" ? !!_uidEstUnCompte() : false; } catch (e) { return false; }
  }
  function pret() { return actif() && !serveurAbsent && base() && estCompte(); }
  function publication(id) {
    try { return typeof findPostAnywhere === "function" ? findPostAnywhere(id) : null; } catch (e) { return null; }
  }
  function idDeCarte(carte) {
    if (!carte || !carte.getAttribute) return null;
    var id = carte.getAttribute("data-postid") || carte.getAttribute("data-post-id");
    return id && ID_POST_RE.test(id) ? id : null;
  }
  function estAMoi(p) {
    if (!p) return false;
    var m = moi();
    return p._source === "me" || (!!m && String(p.authorId || "") === m);
  }
  // Une publication RÉELLE d'un autre compte. Une carte d'exemple, une des
  // miennes, une publication pas encore partie : rien ne se compte.
  function comptable(id) {
    var p = publication(id);
    if (!p) return false;
    if (p._source === "seed" || estAMoi(p)) return false;
    return p._source === "supabase" || p.fromSupabase === true;
  }
  // La migration n'est pas (encore) en base : fonction inconnue de PostgREST.
  function fonctionAbsente(err) {
    var t = String((err && err.code) || "") + " " + String((err && err.message) || "") + " " + String((err && err.status) || "");
    return /PGRST202|42883|Could not find the function|\b404\b/.test(t);
  }
  function appeler(nom, params) {
    return Promise.resolve().then(function () { return supa.rpc(nom, params); }).then(function (r) {
      if (r && r.error) {
        if (fonctionAbsente(r.error)) { serveurAbsent = true; toutRetirer(); }
        return { data: null, error: r.error };
      }
      return { data: r ? r.data : null, error: null };
    }).catch(function (e) { return { data: null, error: e || { message: "erreur" } }; });
  }

  // ── Compter : ce qui passe à l'écran ───────────────────────────────────
  function auPremierPlan(carte) {
    try {
      var r = carte.getBoundingClientRect();
      var h = window.innerHeight || document.documentElement.clientHeight || 0;
      var l = window.innerWidth || document.documentElement.clientWidth || 0;
      var haut = Math.max(r.top, 0), bas = Math.min(r.bottom, h);
      var gauche = Math.max(r.left, 0), droite = Math.min(r.right, l);
      if (bas - haut <= 0 || droite - gauche <= 0) return false;
      var visible = bas - haut;
      if (visible < r.height * PART_VISIBLE && visible < h * PART_VISIBLE) return false;
      // Rien par-dessus (une page, une modale) : le point du milieu de ce qui dépasse est à la carte.
      var el = document.elementFromPoint((gauche + droite) / 2, (haut + bas) / 2);
      return !!el && (el === carte || carte.contains(el));
    } catch (e) { return false; }
  }
  function compter(carte) {
    if (!pret() || document.hidden || !carte.isConnected) return;
    var id = idDeCarte(carte);
    if (!id || !comptable(id) || !auPremierPlan(carte)) return;
    var t = Date.now();
    if (dernierCompte[id] && t - dernierCompte[id] < REVU_MS) return;
    dernierCompte[id] = t;
    tenirFile();
    fileImpressions.add(id);
    armerEnvoi();
  }
  function surIntersection(entrees) {
    for (var i = 0; i < entrees.length; i++) {
      var e = entrees[i], carte = e.target;
      var assez = e.isIntersecting && (e.intersectionRatio >= PART_VISIBLE
        || (e.rootBounds && e.intersectionRect.height >= e.rootBounds.height * PART_VISIBLE));
      var enCours = attentes.get(carte);
      // Une carte rendue avant la connexion n'a pas encore sa ligne : elle la prend en arrivant à l'écran.
      if (e.isIntersecting) decorerCarte(carte);
      if (assez && !enCours) {
        attentes.set(carte, setTimeout((function (c) {
          return function () { attentes.delete(c); compter(c); };
        })(carte), VISIBLE_MS));
      } else if (!assez && enCours) {
        clearTimeout(enCours);
        attentes.delete(carte);
      }
    }
  }
  function observerCarte(carte) {
    if (!observateurVue || !idDeCarte(carte) || carte.hasAttribute("data-stats-vue")) return;
    carte.setAttribute("data-stats-vue", "1");
    observateurVue.observe(carte);
  }
  function viderFiles() { fileImpressions.clear(); fileVisites.clear(); fileProfils.clear(); }
  // Ce qui attend a été vu par UN compte : changer de compte avant l'envoi jette la file,
  // elle ne part jamais sous le nom du suivant.
  function tenirFile() {
    var m = moi();
    if (fileProprietaire !== m) { viderFiles(); fileProprietaire = m; }
  }
  function armerEnvoi() {
    if (minuteurEnvoi) return;
    var delai = typeof delaiDeleste === "function" ? delaiDeleste(ENVOI_MS) : ENVOI_MS;
    minuteurEnvoi = setTimeout(envoyer, delai);
  }
  function prendre(file, max) {
    var lot = [];
    file.forEach(function (v) { if (lot.length < max) lot.push(v); });
    lot.forEach(function (v) { file.delete(v); });
    return lot;
  }
  // ⚠️ Un envoi refusé ou perdu n'est PAS rejoué : compter n'est pas idempotent,
  // et une impression de moins vaut mieux qu'une impression en double.
  function envoyer() {
    if (minuteurEnvoi) { clearTimeout(minuteurEnvoi); minuteurEnvoi = null; }
    if (!pret() || Date.now() < pauseJusqua || fileProprietaire !== moi()) { viderFiles(); return; }
    var impressions = prendre(fileImpressions, LOT_PUBLICATIONS);
    var visites = prendre(fileVisites, LOT_PUBLICATIONS);
    var profils = prendre(fileProfils, LOT_PROFILS);
    if (!impressions.length && !visites.length && !profils.length) return;
    appeler("enregistrer_vues", { p_impressions: impressions, p_visites: visites, p_profils: profils }).then(function (r) {
      if (r.error && !serveurAbsent) {
        fail("envoi", r.error);
        if (/rate limit|P0001/.test(String(r.error.code || "") + " " + String(r.error.message || ""))) pauseJusqua = Date.now() + PAUSE_DEBIT_MS;
      }
      if (fileImpressions.size || fileVisites.size || fileProfils.size) armerEnvoi();
    });
  }
  // Aller d'une publication au profil de son auteur : la « visite du profil ».
  function surClic(ev) {
    var cible = ev.target && ev.target.closest ? ev.target.closest('[data-carte-clic="auteur"], [data-carte-clic="auteur-detail"]') : null;
    if (!cible || !pret()) return;
    var id = idDeCarte(cible.closest(".post[data-postid]"));
    if (!id || !comptable(id)) return;
    tenirFile();
    fileVisites.add(id);
    armerEnvoi();
  }
  // Le profil visité vient de s'afficher (`#visitedContent`, app-04).
  function profilAffiche() {
    if (!pret()) return;
    var v = window._visited;
    var uid = v && v.authorId ? String(v.authorId) : "";
    if (!UID_RE.test(uid) || uid === moi()) return;
    var cle = "profil:" + uid, t = Date.now();
    if (dernierCompte[cle] && t - dernierCompte[cle] < REVU_MS) return;
    dernierCompte[cle] = t;
    tenirFile();
    fileProfils.add(uid);
    armerEnvoi();
  }

  // ── Sous mes publications : « N impressions · Voir les statistiques » ───
  function nombre(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    // L'espace fine insécable de « fr-FR » (U+202F) manque à certaines polices : une insécable ordinaire.
    try { return Math.round(v).toLocaleString("fr-FR").replace(/[\u202f\u00a0 ]/g, "\u00a0"); } catch (e) { return String(Math.round(v)); }
  }
  function pluriel(n, un, plusieurs) { return Number(n) === 1 || Number(n) === 0 ? un : plusieurs; }
  function mienneEnLigne(id) {
    var p = publication(id);
    if (!estAMoi(p)) return false;
    // Une publication pas encore partie (ou refusée) n'a rien à mesurer.
    return !p.syncStatus || p.syncStatus === "synced";
  }
  function icone() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "currentColor");
    [[4, 13, 7], [10, 5, 15], [16, 9, 11]].forEach(function (b) {
      var r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      r.setAttribute("x", String(b[0])); r.setAttribute("y", String(b[1]));
      r.setAttribute("width", "4"); r.setAttribute("height", String(b[2])); r.setAttribute("rx", "1.5");
      svg.appendChild(r);
    });
    return svg;
  }
  function peindreLigne(ligne, id) {
    var c = compteurs[id];
    var texte = ligne.querySelector(".post-stats-compte-texte");
    if (!texte) return;
    texte.textContent = "";
    if (c && c.owner === moi()) {
      var fort = document.createElement("strong");
      fort.textContent = nombre(c.n);
      texte.appendChild(fort);
      texte.appendChild(document.createTextNode(" " + pluriel(c.n, "impression", "impressions")));
      ligne.setAttribute("aria-label", nombre(c.n) + " " + pluriel(c.n, "impression", "impressions") + ". Voir les statistiques de la publication");
    } else {
      texte.textContent = "Statistiques";
      ligne.setAttribute("aria-label", "Voir les statistiques de la publication");
    }
  }
  function decorerCarte(carte) {
    if (!carte.matches || !carte.matches(".post[data-postid]")) return;
    var id = idDeCarte(carte);
    var ligne = carte.querySelector(":scope > .post-stats-ligne");
    if (!id || !pret() || !mienneEnLigne(id)) { if (ligne) ligne.remove(); return; }
    if (!ligne) {
      ligne = document.createElement("button");
      ligne.type = "button";
      ligne.className = "post-stats-ligne";
      var compte = document.createElement("span");
      compte.className = "post-stats-compte";
      compte.appendChild(icone());
      var texte = document.createElement("span");
      texte.className = "post-stats-compte-texte";
      compte.appendChild(texte);
      var voir = document.createElement("span");
      voir.className = "post-stats-voir";
      voir.textContent = "Voir les statistiques";
      ligne.appendChild(compte);
      ligne.appendChild(voir);
      ligne.addEventListener("click", function (ev) {
        ev.stopPropagation();
        ouvrirPublication(id);
      });
      var actions = carte.querySelector(":scope > .post-actions");
      if (actions) actions.insertAdjacentElement("afterend", ligne); else carte.appendChild(ligne);
    }
    peindreLigne(ligne, id);
    var c = compteurs[id];
    if (!c || c.owner !== moi() || Date.now() - c.lu > COMPTEURS_FRAIS_MS) demander(id);
  }
  function demander(id) {
    aLire.add(id);
    if (minuteurLecture) return;
    minuteurLecture = setTimeout(lireCompteurs, 150);
  }
  function lireCompteurs() {
    minuteurLecture = null;
    if (!pret()) { aLire.clear(); return; }
    var ids = prendre(aLire, LOT_COMPTEURS);
    if (!ids.length) return;
    var owner = moi();
    appeler("impressions_de_mes_publications", { p_post_ids: ids }).then(function (r) {
      if (aLire.size) minuteurLecture = setTimeout(lireCompteurs, 150);
      if (r.error) { if (!serveurAbsent) fail("compteurs", r.error); return; }
      if (moi() !== owner) return;
      var lus = Object.create(null);
      (Array.isArray(r.data) ? r.data : []).forEach(function (l) {
        if (l && typeof l.post_id === "string") lus[l.post_id] = Number(l.impressions) || 0;
      });
      var t = Date.now();
      ids.forEach(function (id) {
        // Absente de la réponse : pas (encore) en base sous mon nom — zéro, sans redemander en boucle.
        compteurs[id] = { n: lus[id] || 0, lu: t, owner: owner };
        try {
          document.querySelectorAll('.post[data-postid="' + CSS.escape(id) + '"] > .post-stats-ligne').forEach(function (ligne) { peindreLigne(ligne, id); });
        } catch (e) { fail("peindre", e); }
      });
    });
  }
  function toutRetirer() {
    try { document.querySelectorAll(".post-stats-ligne").forEach(function (l) { l.remove(); }); } catch (e) {}
    try { var c = document.getElementById("profilStatistiques"); if (c) { c.hidden = true; c.textContent = ""; } } catch (e) {}
  }

  // ── Petits constructeurs ───────────────────────────────────────────────
  function el(balise, classe, texte) {
    var n = document.createElement(balise);
    if (classe) n.className = classe;
    if (texte != null) n.textContent = texte;
    return n;
  }
  function jourEnDate(jour) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(jour || ""));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  function cleJour(d) { return d.toISOString().slice(0, 10); }
  function jourCourt(jour) {
    var d = jourEnDate(jour);
    return d ? d.getUTCDate() + " " + MOIS[d.getUTCMonth()] : "";
  }
  // Une série complète, un jour par barre : les jours sans impression valent zéro.
  function serieJours(lignes, debut, fin) {
    var par = Object.create(null);
    (Array.isArray(lignes) ? lignes : []).forEach(function (l) {
      if (l && l.jour) par[String(l.jour).slice(0, 10)] = Number(l.impressions) || 0;
    });
    var a = jourEnDate(debut), b = jourEnDate(fin), out = [];
    if (!a || !b || a > b) return out;
    for (var d = a, garde = 0; d <= b && garde < 400; d = new Date(d.getTime() + 86400000), garde++) {
      var k = cleJour(d);
      out.push({ jour: k, n: par[k] || 0 });
    }
    return out;
  }
  function tendance(maintenant, avant, jours) {
    var a = Number(avant) || 0, m = Number(maintenant) || 0;
    var n = el("div", "stats-tendance");
    if (!a && !m) { n.textContent = "Aucune sur les " + jours + " jours précédents non plus"; return n; }
    if (!a) { n.textContent = "Aucune sur les " + jours + " jours précédents"; return n; }
    var pct = Math.round((m - a) / a * 100);
    var signe = el("span", "stats-tendance-signe " + (pct > 0 ? "hausse" : pct < 0 ? "baisse" : "stable"));
    signe.textContent = (pct > 0 ? "▲ " : pct < 0 ? "▼ " : "= ") + nombre(Math.abs(pct)) + " %";
    n.appendChild(signe);
    n.appendChild(document.createTextNode(" par rapport aux " + jours + " jours précédents"));
    return n;
  }
  function tuile(valeur, libelle, detail) {
    var t = el("div", "stats-tuile");
    t.appendChild(el("div", "stats-tuile-valeur", nombre(valeur)));
    t.appendChild(el("div", "stats-tuile-libelle", libelle));
    if (detail) t.appendChild(el("div", "stats-tuile-detail", detail));
    return t;
  }
  function rangee(libelle, valeur, detail) {
    var r = el("div", "stats-rangee");
    var g = el("div", "stats-rangee-texte");
    g.appendChild(el("div", "stats-rangee-libelle", libelle));
    if (detail) g.appendChild(el("div", "stats-rangee-detail", detail));
    r.appendChild(g);
    r.appendChild(el("div", "stats-rangee-valeur", nombre(valeur)));
    return r;
  }
  function section(titre, sousTitre) {
    var s = el("section", "stats-section");
    s.appendChild(el("h3", "stats-section-titre", titre));
    if (sousTitre) s.appendChild(el("p", "stats-section-sous", sousTitre));
    return s;
  }
  function noteConfidentialite() {
    return el("p", "stats-note", "🔒 Visible uniquement par toi. PASSIO te donne des nombres, jamais la liste des personnes qui ont vu une publication.");
  }
  // Une barre par jour, une seule teinte : la hauteur dit le nombre. La ligne de
  // lecture au-dessus donne le chiffre du jour touché ou survolé.
  function graphe(serie, titre) {
    var boite = el("div", "stats-graphe");
    var total = 0, max = 0, pic = null;
    serie.forEach(function (j) { total += j.n; if (j.n > max) { max = j.n; pic = j; } });
    var resume = total
      ? titre + " : " + nombre(total) + " sur " + serie.length + " jours, au plus " + nombre(max) + " le " + jourCourt(pic.jour)
      : titre + " : aucune sur " + serie.length + " jours";
    var lecture = el("div", "stats-graphe-lecture", total ? "Touche une barre pour lire le jour" : "Aucune impression sur la période");
    lecture.setAttribute("aria-live", "polite");
    boite.appendChild(lecture);
    var barres = el("div", "stats-barres" + (serie.length > 30 ? " dense" : ""));
    barres.setAttribute("role", "img");
    barres.setAttribute("aria-label", resume);
    var choisie = null;
    function lire(barre, j) {
      if (choisie) choisie.classList.remove("choisie");
      choisie = barre;
      barre.classList.add("choisie");
      lecture.textContent = jourCourt(j.jour) + " · " + nombre(j.n) + " " + pluriel(j.n, "impression", "impressions");
    }
    serie.forEach(function (j) {
      var colonne = el("div", "stats-barre-colonne");
      var barre = el("div", "stats-barre" + (j.n ? "" : " vide"));
      barre.style.height = j.n && max ? Math.max(4, Math.round(j.n / max * 100)) + "%" : "2px";
      colonne.appendChild(barre);
      colonne.title = jourCourt(j.jour) + " · " + nombre(j.n);
      colonne.addEventListener("pointerenter", function () { lire(barre, j); });
      colonne.addEventListener("pointerdown", function () { lire(barre, j); });
      barres.appendChild(colonne);
    });
    boite.appendChild(barres);
    if (serie.length) {
      var axe = el("div", "stats-axe");
      axe.appendChild(el("span", null, jourCourt(serie[0].jour)));
      axe.appendChild(el("span", null, jourCourt(serie[serie.length - 1].jour)));
      boite.appendChild(axe);
    }
    // La même chose en tableau, pour qui ne lit pas un graphique.
    var jours = serie.filter(function (j) { return j.n > 0; });
    if (jours.length) {
      var details = el("details", "stats-tableau");
      details.appendChild(el("summary", null, "Voir le détail par jour"));
      var table = el("table");
      var tete = el("tr");
      tete.appendChild(el("th", null, "Jour"));
      tete.appendChild(el("th", null, "Impressions"));
      table.appendChild(tete);
      jours.slice().reverse().forEach(function (j) {
        var tr = el("tr");
        tr.appendChild(el("td", null, jourCourt(j.jour)));
        tr.appendChild(el("td", null, nombre(j.n)));
        table.appendChild(tr);
      });
      details.appendChild(table);
      boite.appendChild(details);
    }
    return boite;
  }
  function jauge(part) {
    var j = el("div", "stats-jauge");
    var rempli = el("div", "stats-jauge-rempli");
    rempli.style.width = Math.max(0, Math.min(100, Math.round(part * 100))) + "%";
    j.appendChild(rempli);
    return j;
  }
  function texteCourt(contenu, max) {
    var t = String(contenu || "");
    try { if (typeof lireAccroche === "function") { var a = lireAccroche(t); t = [a.accroche, a.reste].filter(Boolean).join(" — "); } } catch (e) {}
    t = t.replace(/[\u2063\u200b]/g, "").replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max - 1).trim() + "…" : t;
  }
  function datePublication(valeur) {
    try {
      var t = typeof valeur === "number" ? valeur : (typeof supaTs === "function" ? supaTs(valeur) : Date.parse(valeur));
      var d = new Date(t);
      if (isNaN(d.getTime())) return "";
      return d.getDate() + " " + MOIS[d.getMonth()] + " " + d.getFullYear();
    } catch (e) { return ""; }
  }

  // ── La page (une publication, ou le tableau de bord) ────────────────────
  function page() {
    var p = document.getElementById("statsPage");
    if (p) return p;
    p = el("div", "stats-page");
    p.id = "statsPage";
    p.hidden = true;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-modal", "true");
    p.setAttribute("aria-labelledby", "statsTitre");
    var tete = el("div", "stats-tete");
    var retour = el("button", "stats-retour", "←");
    retour.type = "button";
    retour.id = "statsRetour";
    retour.setAttribute("aria-label", "Retour");
    retour.addEventListener("click", function () { fermer(); });
    var titre = el("h2", "stats-titre");
    titre.id = "statsTitre";
    tete.appendChild(retour);
    tete.appendChild(titre);
    p.appendChild(tete);
    var corps = el("div", "stats-corps");
    corps.id = "statsCorps";
    p.appendChild(corps);
    p.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { ev.stopPropagation(); fermer(); } });
    // À côté de la page d'une publication, hors de `#appMain` (une page fixe n'y vit jamais).
    var voisine = document.getElementById("postDetailPage");
    if (voisine && voisine.parentNode) voisine.parentNode.insertBefore(p, voisine.nextSibling);
    else document.body.appendChild(p);
    return p;
  }
  function pageOuverte() {
    var p = document.getElementById("statsPage");
    return !!p && !p.hidden && vues.length > 0;
  }
  function etat(corps, texte, reessayer) {
    corps.textContent = "";
    var boite = el("div", "stats-etat");
    boite.appendChild(el("p", null, texte));
    if (reessayer) {
      var b = el("button", "btn ghost", "Réessayer");
      b.type = "button";
      b.addEventListener("click", reessayer);
      boite.appendChild(b);
    }
    corps.appendChild(boite);
  }
  function empiler(vue) {
    if (!actif() || typeof document === "undefined") return;
    if (window.requireAuthentication && !estCompte()) { try { requireAuthentication("voir tes statistiques"); } catch (e) {} return; }
    var p = page();
    // Une aide contextuelle ancrée à l'écran d'en dessous ne flotte pas sur la page.
    try { if (typeof fermerHint === "function") fermerHint(); } catch (e) {}
    // Une modale ouverte passe DEVANT la page (10001 contre 210) : une de mes cartes affichée
    // dans une modale (ma Page pro, un profil) ouvrait les statistiques derrière elle — rien
    // ne bougeait à l'écran. On la ferme d'abord, comme le fait `openPost`.
    try {
      var fond = document.getElementById("modalBackdrop");
      if (fond && fond.classList.contains("active") && typeof closeModal === "function") closeModal();
    } catch (e) { fail("modale", e); }
    if (!pageOuverte()) { vues = []; focusAvant = document.activeElement; }
    vues.push(vue);
    try { if (typeof pushOverlayHistory === "function") pushOverlayHistory("stats", "#stats"); } catch (e) { fail("historique", e); }
    p.hidden = false;
    rendre();
    try { document.getElementById("statsRetour").focus({ preventScroll: true }); } catch (e) {}
  }
  // Un cran en arrière : de la publication au tableau de bord, ou la page se ferme.
  function retour() {
    if (!pageOuverte()) return false;
    vues.pop();
    var p = page();
    if (vues.length) { rendre(); return true; }
    jetonRendu++;
    p.hidden = true;
    document.getElementById("statsCorps").textContent = "";
    try { if (focusAvant && focusAvant.isConnected) focusAvant.focus({ preventScroll: true }); } catch (e) {}
    focusAvant = null;
    return true;
  }
  // Fermeture au doigt (flèche, Échap) : on rend aussi l'entrée d'historique posée à l'ouverture.
  function fermer() {
    if (!retour()) return;
    try { if (typeof releaseOverlayHistory === "function") releaseOverlayHistory(); } catch (e) { fail("historique", e); }
  }
  function rendre() {
    var vue = vues[vues.length - 1];
    if (!vue) return;
    var p = page();
    p.scrollTop = 0;
    document.getElementById("statsTitre").textContent = vue.type === "publication" ? "Statistiques de la publication" : "Statistiques";
    if (vue.type === "publication") rendrePublication(vue); else rendreCreateur(vue);
  }

  function ouvrirPublication(id) {
    if (!id || !ID_POST_RE.test(String(id))) return;
    empiler({ type: "publication", id: String(id) });
  }
  function ouvrirTableau() { empiler({ type: "createur", jours: 7 }); }

  function apercuPublication(id, extrait, creeLe) {
    var p = publication(id);
    var boite = el("div", "stats-apercu");
    var texte = texteCourt(p ? (p.text || p.caption || "") : extrait, 120);
    boite.appendChild(el("div", "stats-apercu-texte", texte || (p && (p.image || p.video) ? "Publication avec média" : "Publication")));
    var quand = datePublication(p ? p.createdAt : creeLe);
    if (quand) boite.appendChild(el("div", "stats-apercu-date", "Publiée le " + quand));
    return boite;
  }
  function rendrePublication(vue) {
    var corps = document.getElementById("statsCorps");
    var jeton = ++jetonRendu, owner = moi();
    if (!base() || serveurAbsent) { etat(corps, "Les statistiques ne sont pas disponibles pour l'instant."); return; }
    etat(corps, "Chargement…");
    appeler("statistiques_publication", { p_post_id: vue.id }).then(function (r) {
      if (jeton !== jetonRendu || moi() !== owner) return;
      if (r.error) { fail("publication", r.error); etat(corps, "Les statistiques n'ont pas pu être chargées.", function () { rendrePublication(vue); }); return; }
      var s = r.data;
      if (!s || typeof s !== "object") { etat(corps, "Ces statistiques ne sont visibles que par la personne qui a publié."); return; }
      corps.textContent = "";
      corps.appendChild(apercuPublication(vue.id, vue.extrait, vue.creeLe));

      var decouverte = section("Découverte");
      var duo = el("div", "stats-duo");
      duo.appendChild(tuile(s.impressions, pluriel(s.impressions, "Impression", "Impressions"), "Nombre d'affichages à l'écran"));
      duo.appendChild(tuile(s.personnes, pluriel(s.personnes, "Personne touchée", "Personnes touchées"), "Comptes différents"));
      decouverte.appendChild(duo);
      var fin = String(s.aujourdhui || cleJour(new Date())).slice(0, 10);
      var p = publication(vue.id);
      var debutMax = cleJour(new Date(jourEnDate(fin).getTime() - 27 * 86400000));
      var publiee = p && p.createdAt ? cleJour(new Date(p.createdAt)) : debutMax;
      var debut = publiee > debutMax && publiee <= fin ? publiee : debutMax;
      // Une publication du jour : trois barres au moins, sinon le graphique est une colonne.
      var tot = cleJour(new Date(jourEnDate(fin).getTime() - 6 * 86400000));
      if (debut > tot) debut = tot;
      decouverte.appendChild(el("h4", "stats-graphe-titre", "Impressions par jour"));
      decouverte.appendChild(graphe(serieJours(s.par_jour, debut, fin), "Impressions par jour"));
      corps.appendChild(decouverte);

      var profil = section("Activité du profil");
      profil.appendChild(rangee("Visites de ton profil depuis cette publication", s.visites_profil));
      profil.appendChild(rangee("Abonnés gagnés grâce à cette publication", s.abonnes_gagnes, "Abonnés le jour où ils sont venus sur ton profil par cette publication"));
      corps.appendChild(profil);

      var echanges = section("Échanges");
      echanges.appendChild(rangee("Commentaires", s.commentaires));
      echanges.appendChild(rangee("Partages", s.partages));
      corps.appendChild(echanges);

      var qui = section("Qui a vu ta publication");
      var touchees = Number(s.personnes_recentes) || 0;
      var seuil = Number(s.seuil_audience) || 5;
      // La part d'abonnés suit le même seuil que les passions : le serveur la rend nulle en dessous.
      if (touchees > 0 && s.abonnes_touches != null) {
        var abonnes = Math.min(touchees, Number(s.abonnes_touches) || 0);
        var part = abonnes / touchees;
        var ligne = el("div", "stats-partage");
        ligne.appendChild(el("span", null, "Abonnés " + Math.round(part * 100) + " %"));
        ligne.appendChild(el("span", null, "Non-abonnés " + (100 - Math.round(part * 100)) + " %"));
        qui.appendChild(ligne);
        qui.appendChild(jauge(part));
      }
      if (Array.isArray(s.passions) && s.passions.length) {
        qui.appendChild(el("h4", "stats-graphe-titre", "Leurs passions"));
        var liste = el("div", "stats-passions");
        s.passions.forEach(function (pa) {
          var n = Number(pa && pa.personnes) || 0;
          var item = el("div", "stats-passion");
          var haut = el("div", "stats-passion-haut");
          haut.appendChild(el("span", "stats-passion-nom", ((pa && pa.emoji) ? pa.emoji + " " : "") + String((pa && pa.label) || "Passion")));
          haut.appendChild(el("span", "stats-passion-part", Math.round(n / Math.max(1, touchees) * 100) + " %"));
          item.appendChild(haut);
          item.appendChild(jauge(n / Math.max(1, touchees)));
          liste.appendChild(item);
        });
        qui.appendChild(liste);
      } else {
        qui.appendChild(el("p", "stats-section-sous", "La part d'abonnés et les passions des personnes touchées s'affichent à partir de " + seuil + " personnes."));
      }
      corps.appendChild(qui);
      corps.appendChild(noteConfidentialite());
      if (typeof s.impressions === "number") {
        compteurs[vue.id] = { n: s.impressions, lu: Date.now(), owner: owner };
      }
    });
  }
  function rendreCreateur(vue) {
    var corps = document.getElementById("statsCorps");
    var jeton = ++jetonRendu, owner = moi();
    if (!base() || serveurAbsent) { etat(corps, "Les statistiques ne sont pas disponibles pour l'instant."); return; }
    corps.textContent = "";
    var puces = el("div", "stats-periodes");
    puces.setAttribute("role", "group");
    puces.setAttribute("aria-label", "Période");
    PERIODES.forEach(function (j) {
      var b = el("button", "stats-periode" + (j === vue.jours ? " active" : ""), j + " jours");
      b.type = "button";
      b.setAttribute("aria-pressed", j === vue.jours ? "true" : "false");
      b.addEventListener("click", function () { if (vue.jours !== j) { vue.jours = j; rendreCreateur(vue); } });
      puces.appendChild(b);
    });
    corps.appendChild(puces);
    var zone = el("div", "stats-zone");
    corps.appendChild(zone);
    etat(zone, "Chargement…");
    appeler("statistiques_createur", { p_jours: vue.jours }).then(function (r) {
      if (jeton !== jetonRendu || moi() !== owner) return;
      if (r.error) { fail("createur", r.error); etat(zone, "Les statistiques n'ont pas pu être chargées.", function () { rendreCreateur(vue); }); return; }
      var s = r.data;
      if (!s || typeof s !== "object") { etat(zone, "Les statistiques ne sont pas disponibles pour l'instant."); return; }
      var jours = Number(s.jours) || vue.jours;
      zone.textContent = "";

      var hero = section("Impressions de tes publications", "Sur les " + jours + " derniers jours");
      hero.classList.add("stats-hero");
      hero.appendChild(el("div", "stats-hero-valeur", nombre(s.impressions)));
      hero.appendChild(tendance(s.impressions, s.impressions_avant, jours));
      var fin = String(s.aujourdhui || cleJour(new Date())).slice(0, 10);
      var debut = String(s.debut || cleJour(new Date(jourEnDate(fin).getTime() - (jours - 1) * 86400000))).slice(0, 10);
      hero.appendChild(graphe(serieJours(s.par_jour, debut, fin), "Impressions par jour"));
      zone.appendChild(hero);

      var audience = section("Ton audience");
      var grille = el("div", "stats-grille");
      grille.appendChild(tuile(s.personnes, pluriel(s.personnes, "Personne touchée", "Personnes touchées"), "Comptes différents"));
      var nouveaux = Number(s.abonnes_nouveaux) || 0;
      grille.appendChild(tuile(s.abonnes, pluriel(s.abonnes, "Abonné", "Abonnés"), nouveaux ? "+" + nombre(nouveaux) + " sur la période" : "Aucun nouveau sur la période"));
      grille.appendChild(tuile(s.vues_profil, pluriel(s.vues_profil, "Vue de ton profil", "Vues de ton profil"), Number(s.vues_profil_avant) ? nombre(s.vues_profil_avant) + " la période d'avant" : null));
      grille.appendChild(tuile(s.visiteurs, pluriel(s.visiteurs, "Visiteur du profil", "Visiteurs du profil"), "Comptes différents"));
      audience.appendChild(grille);
      zone.appendChild(audience);

      var hautes = section("Tes publications les plus vues", "Sur les " + jours + " derniers jours");
      var liste = Array.isArray(s.publications) ? s.publications : [];
      if (!liste.length) {
        hautes.appendChild(el("p", "stats-section-sous", "Aucune de tes publications n'a encore été vue sur cette période."));
      } else {
        liste.forEach(function (pub) {
          if (!pub || !ID_POST_RE.test(String(pub.post_id || ""))) return;
          var b = el("button", "stats-publication");
          b.type = "button";
          var g = el("span", "stats-publication-texte");
          g.appendChild(el("span", "stats-publication-extrait", texteCourt(pub.extrait, 90) || (pub.media ? "Publication avec média" : "Publication")));
          var quand = datePublication(pub.cree_le);
          if (quand) g.appendChild(el("span", "stats-publication-date", quand));
          b.appendChild(g);
          var d = el("span", "stats-publication-nombre");
          d.appendChild(el("strong", null, nombre(pub.impressions)));
          d.appendChild(el("small", null, pluriel(pub.impressions, "impression", "impressions")));
          b.appendChild(d);
          b.addEventListener("click", function () {
            empiler({ type: "publication", id: String(pub.post_id), extrait: pub.extrait, creeLe: pub.cree_le });
          });
          hautes.appendChild(b);
        });
      }
      zone.appendChild(hautes);
      zone.appendChild(noteConfidentialite());
    });
  }

  // ── La carte « Statistiques » de mon profil ─────────────────────────────
  function peindreCarteProfil(s) {
    var carte = document.getElementById("profilStatistiques");
    if (!carte) return;
    carte.textContent = "";
    var tete = el("div", "profil-stats-tete");
    tete.appendChild(el("h3", "profil-stats-titre", "Statistiques"));
    tete.appendChild(el("span", "profil-stats-prive", "🔒 Visible uniquement par toi"));
    carte.appendChild(tete);
    var grille = el("div", "profil-stats-grille");
    [
      [s.impressions, pluriel(s.impressions, "impression", "impressions"), "7 derniers jours"],
      [s.abonnes, pluriel(s.abonnes, "abonné", "abonnés"), (Number(s.abonnes_nouveaux) || 0) ? "+" + nombre(s.abonnes_nouveaux) + " en 7 jours" : "au total"],
      [s.vues_profil, pluriel(s.vues_profil, "vue du profil", "vues du profil"), "7 derniers jours"],
    ].forEach(function (c) {
      var case_ = el("div", "profil-stats-case");
      case_.appendChild(el("div", "profil-stats-valeur", nombre(c[0])));
      case_.appendChild(el("div", "profil-stats-libelle", c[1]));
      case_.appendChild(el("div", "profil-stats-detail", c[2]));
      grille.appendChild(case_);
    });
    carte.appendChild(grille);
    var b = el("button", "profil-stats-voir", "Voir toutes les statistiques");
    b.type = "button";
    b.addEventListener("click", ouvrirTableau);
    carte.appendChild(b);
    placerCarteProfil(carte);
    carte.hidden = false;
  }
  // Juste sous l'en-tête du profil. Les lots d'interface rangent les autres sections dans
  // leurs panneaux : la place se reprend à chaque peinture plutôt que de se supposer.
  function placerCarteProfil(carte) {
    var tete = document.getElementById("mainProfileCard");
    if (tete && tete.parentNode && tete.nextElementSibling !== carte) tete.insertAdjacentElement("afterend", carte);
  }
  function rafraichirCarteProfil(force) {
    var carte = document.getElementById("profilStatistiques");
    if (!carte) return;
    if (!pret()) { carte.hidden = true; carte.textContent = ""; carteProfil.owner = null; return; }
    var ecran = document.getElementById("screen-profiles");
    if (!ecran || !ecran.classList.contains("active")) return;
    var owner = moi();
    if (carteProfil.owner !== owner) { carte.hidden = true; carte.textContent = ""; carteProfil = { owner: owner, lue: 0, enVol: false }; }
    if (carteProfil.enVol || (!force && Date.now() - carteProfil.lue < CARTE_PROFIL_FRAIS_MS)) return;
    carteProfil.enVol = true;
    appeler("statistiques_createur", { p_jours: 7 }).then(function (r) {
      carteProfil.enVol = false;
      if (moi() !== owner) return;
      if (r.error || !r.data || typeof r.data !== "object") { if (r.error && !serveurAbsent) fail("carte_profil", r.error); return; }
      carteProfil.lue = Date.now();
      peindreCarteProfil(r.data);
    });
  }

  // ── Observation du document ────────────────────────────────────────────
  function balayer(racine) {
    try {
      if (racine.matches && racine.matches(SELECTEUR_CARTES)) { observerCarte(racine); decorerCarte(racine); }
      if (racine.querySelectorAll) {
        racine.querySelectorAll(SELECTEUR_CARTES).forEach(function (c) { observerCarte(c); decorerCarte(c); });
        if (racine.id === "visitedContent" || racine.querySelector("#visitedContent")) profilAffiche();
      }
    } catch (e) { fail("balayer", e); }
  }
  var aBalayer = [];
  var balayagePrevu = false;
  function demarrer() {
    if (!actif() || typeof MutationObserver !== "function" || !document.body) return;
    if (typeof IntersectionObserver === "function" && attentes) {
      observateurVue = new IntersectionObserver(surIntersection, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    }
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var ajouts = mutations[i].addedNodes;
        for (var j = 0; j < ajouts.length; j++) if (ajouts[j].nodeType === 1) aBalayer.push(ajouts[j]);
      }
      if (!aBalayer.length || balayagePrevu) return;
      balayagePrevu = true;
      setTimeout(function () {
        balayagePrevu = false;
        var lot = aBalayer; aBalayer = [];
        if (!actif() || serveurAbsent) return;
        lot.forEach(function (n) { if (n.isConnected) balayer(n); });
      }, 0);
    }).observe(document.body, { childList: true, subtree: true });
    balayer(document.body);
    document.addEventListener("click", surClic, true);
    // L'onglet passe en arrière-plan ou la page s'en va : ce qui attend part maintenant.
    document.addEventListener("visibilitychange", function () { if (document.hidden) envoyer(); });
    window.addEventListener("pagehide", envoyer);
    var ecran = document.getElementById("screen-profiles");
    if (ecran) {
      new MutationObserver(function () { rafraichirCarteProfil(false); }).observe(ecran, { attributes: true, attributeFilter: ["class"] });
      rafraichirCarteProfil(false);
    }
  }

  window.PassioStatistiques = {
    actif: actif,
    ouvrirPublication: ouvrirPublication,
    ouvrirTableau: ouvrirTableau,
    pageOuverte: pageOuverte,
    retour: retour,
    fermer: fermer,
    // Une navigation (onglet, lien profond, notification) referme la page entière, sans toucher à l'historique.
    fermerTout: function () { while (pageOuverte()) retour(); },
    rafraichirProfil: function () { rafraichirCarteProfil(true); },
    // Pour les suites : envoyer tout de suite ce qui attend, lire ce qui attend, repartir de zéro.
    _envoyer: envoyer,
    _enAttente: function () {
      return { impressions: Array.from(fileImpressions), visites: Array.from(fileVisites), profils: Array.from(fileProfils) };
    },
    _oublier: function () {
      serveurAbsent = false; pauseJusqua = 0;
      dernierCompte = Object.create(null); compteurs = Object.create(null);
      viderFiles(); fileProprietaire = null;
      carteProfil = { owner: null, lue: 0, enVol: false };
    },
    _balayer: function () { balayer(document.body); },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();
