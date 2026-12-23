// ════════════════════════════════════════════════════════════════════════
// ✂️ MONTAGE VIDÉO DANS L'APP (2026-11-26) — story ET bobine.
// « La possibilité de télécharger des vidéos et de les modifier direct dans
// l'app » (Benjamin). Une vidéo importée de plus d'une minute était coupée
// d'office à ses 60 PREMIÈRES secondes, sans choix ; aucune vidéo ne pouvait
// être raccourcie ni rendue muette. Désormais :
//   · le bouton ✂️ (vidéo seulement) ouvre une piste : vignettes, poignées
//     début/fin, cadre glissable, aperçu qui boucle sur le passage, son on/off ;
//   · une vidéo de galerie trop longue ouvre CETTE piste avant tout encodage,
//     pour choisir LA minute qu'on garde.
// Le passage est ENCODÉ pour de vrai (`passioVideoPourEnvoi(source, montage)`,
// la seule autorité de préparation) : la vidéo publiée est le passage choisi,
// lisible par tous les clients, anciens compris — pas une consigne d'affichage.
// La SOURCE (fichier choisi ou enregistrement caméra) est gardée dans
// `meState.source` : on peut rouvrir ✂️, rallonger le passage ou rendre le son,
// sans ré-encoder une vidéo déjà encodée.
// ════════════════════════════════════════════════════════════════════════
var ME_MONTAGE_MIN = 1;          // secondes : passage le plus court
var ME_MONTAGE_VIGNETTES = 8;
var meMontage = null;            // { source, importation, duree, debut, fin, sansSon, video, url }
function _meFmtDuree(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
}
// Durée FIABLE d'un <video> : une vidéo filmée par MediaRecorder annonce souvent
// `Infinity` tant qu'on ne l'a pas parcourue. `connue` (durée d'enregistrement)
// sert alors ; sinon on force le calcul en visant très loin. Rend 0 si illisible.
function _meDureeVideo(v, connue) {
  return new Promise(function (res) {
    var fini = false;
    function ok(d) { if (fini) return; fini = true; res(Number(d) > 0 && isFinite(d) ? d : 0); }
    function lire() { var d = v.duration; if (isFinite(d) && d > 0) { ok(d); return true; } return false; }
    function surMeta() {
      if (lire()) return;
      if (Number(connue) > 0) { ok(connue); return; }
      var t = function () {
        if (!(isFinite(v.duration) && v.duration > 0)) return;
        v.removeEventListener("durationchange", t);
        var d = v.duration; try { v.currentTime = 0; } catch (e) {} ok(d);
      };
      v.addEventListener("durationchange", t);
      try { v.currentTime = 1e7; } catch (e) {}
    }
    if (v.readyState >= 1) surMeta(); else v.addEventListener("loadedmetadata", surMeta, { once: true });
    v.addEventListener("error", function () { ok(connue || 0); }, { once: true });
    setTimeout(function () { ok(connue || 0); }, 8000);
  });
}
function _meDureeFichier(blob) {
  return new Promise(function (res) {
    var url; try { url = URL.createObjectURL(blob); } catch (e) { res(0); return; }
    var v = document.createElement("video");
    v.muted = true; v.preload = "metadata"; v.playsInline = true;
    _meDureeVideo(v, 0).then(function (d) {
      try { v.removeAttribute("src"); v.load(); } catch (e) {}
      try { URL.revokeObjectURL(url); } catch (e) {}
      res(d);
    });
    v.src = url;
  });
}
function meOuvrirMontage(opts) {
  opts = opts || {};
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  if (!opts.importation && meState.mediaType !== "video") { toast("Le montage concerne une vidéo"); return; }
  var src = opts.source || meState.source;
  if (!src) {
    // Vidéo posée par un chemin qui n'a pas gardé sa source : on part du média.
    var b = meState.media ? _meDataUrlToBlob(meState.media) : null;
    if (!b) { toast("Aucune vidéo à couper"); return; }
    src = meState.source = { blob: b, duree: 0, origine: "media" };
  }
  _meMontageDemonter();   // jamais deux pistes (ni deux URL blob) à la fois
  if (ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  meFermerDessin();
  ["meEmojiBar", "meGifPanel", "meStickerPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  var prec = (!opts.importation && meState.montage) || {};
  meMontage = { source: src, importation: !!opts.importation, duree: 0, debut: prec.debut || 0, fin: prec.fin || 0, sansSon: !!prec.sansSon };
  var m = meMontage;
  _meRemoveVideoControls();
  try { var vPrec = document.querySelector("#meMedia video"); if (vPrec) vPrec.pause(); } catch (e) {}
  var box = document.getElementById("meMedia");
  box.innerHTML = "";
  m.url = URL.createObjectURL(src.blob);
  var v = document.createElement("video");
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = "auto";
  v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
  v.src = m.url;
  box.appendChild(v);
  m.video = v;
  if (opts.importation) {
    document.getElementById("mePlaceholder").classList.add("hidden");
    meEnterEditPhase();
  }
  ed.classList.add("me-montage");
  var panneau = document.getElementById("meMontage");
  if (panneau) panneau.setAttribute("aria-hidden", "false");
  _meMontageBrancher();
  _meMontagePeindre();
  v.addEventListener("timeupdate", function () {
    if (m !== meMontage || m.glisse) return;
    if (m.fin && (v.currentTime >= m.fin - 0.05 || v.currentTime < m.debut - 0.3)) { try { v.currentTime = m.debut; } catch (e) {} }
    _meMontageTete();
  });
  // Passage qui finit avec la vidéo : `ended` met en pause, on reboucle.
  v.addEventListener("ended", function () {
    if (m !== meMontage || m.glisse) return;
    try { v.currentTime = m.debut; } catch (e) {}
    _meTryPlayPreview(v);
  });
  _meDureeVideo(v, src.duree).then(function (d) {
    if (m !== meMontage) return;
    if (!d) { toast("Durée de la vidéo illisible — impossible de la couper ici"); meFermerMontage(false); return; }
    m.duree = d;
    if (!src.duree) src.duree = d;
    if (!(m.fin > m.debut) || m.fin > d) m.fin = Math.min(d, m.debut + VIDEO_DUREE_MAX);
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.fin = m.debut + VIDEO_DUREE_MAX;
    _meMontagePeindre();
    try { v.currentTime = m.debut; } catch (e) {}
    _meTryPlayPreview(v);
    _meMontageVignettes(m);
  });
  try { if (typeof track === "function") track("me_montage_ouvert", { mode: meState.mode, importation: !!opts.importation }); } catch (e) {}
}
function _meMontagePeindre() {
  var m = meMontage; if (!m) return;
  var d = m.duree || 0;
  var pc = function (t) { return d ? Math.max(0, Math.min(100, t / d * 100)) : 0; };
  var g = pc(m.debut), r = d ? pc(m.fin) : 100;
  var set = function (id, prop, val) { var el = document.getElementById(id); if (el) el.style[prop] = val; };
  set("meMtDebut", "left", g + "%");
  set("meMtFin", "left", r + "%");
  set("meMtCadre", "left", g + "%");
  set("meMtCadre", "width", Math.max(0, r - g) + "%");
  set("meMtOmbreG", "width", g + "%");
  set("meMtOmbreD", "width", Math.max(0, 100 - r) + "%");
  var info = document.getElementById("meMtInfos");
  if (info) info.textContent = d
    ? _meFmtDuree(m.debut) + " → " + _meFmtDuree(m.fin) + " · " + Math.max(1, Math.round(m.fin - m.debut)) + " s gardées sur " + _meFmtDuree(d)
    : "Lecture de la vidéo…";
  var son = document.getElementById("meMtSon");
  if (son) { son.textContent = m.sansSon ? "🔇" : "🔊"; son.setAttribute("aria-pressed", m.sansSon ? "true" : "false"); son.setAttribute("aria-label", m.sansSon ? "Son coupé — toucher pour le garder" : "Son gardé — toucher pour le couper"); }
  [["meMtDebut", m.debut], ["meMtFin", m.fin]].forEach(function (x) {
    var el = document.getElementById(x[0]); if (!el) return;
    el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", String(Math.round(d)));
    el.setAttribute("aria-valuenow", String(Math.round(x[1]))); el.setAttribute("aria-valuetext", _meFmtDuree(x[1]));
  });
  var ok = document.getElementById("meMtOk"); if (ok) ok.disabled = !d;
}
function _meMontageTete() {
  var m = meMontage, t = document.getElementById("meMtTete");
  if (!m || !t || !m.duree || !m.video) return;
  t.style.left = Math.max(0, Math.min(100, m.video.currentTime / m.duree * 100)) + "%";
}
// Bornes : passage d'au moins ME_MONTAGE_MIN, d'au plus VIDEO_DUREE_MAX. Tirer
// une poignée au-delà de la minute ENTRAÎNE l'autre (comme Instagram).
function _meMontagePoser(quoi, t) {
  var m = meMontage; if (!m || !m.duree) return;
  var d = m.duree, lg = m.fin - m.debut;
  if (quoi === "debut") {
    m.debut = Math.max(0, Math.min(t, m.fin - ME_MONTAGE_MIN));
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.fin = m.debut + VIDEO_DUREE_MAX;
  } else if (quoi === "fin") {
    m.fin = Math.min(d, Math.max(t, m.debut + ME_MONTAGE_MIN));
    if (m.fin - m.debut > VIDEO_DUREE_MAX) m.debut = m.fin - VIDEO_DUREE_MAX;
  } else {
    m.debut = Math.max(0, Math.min(t, d - lg)); m.fin = m.debut + lg;
  }
  _meMontagePeindre();
}
function _meMontageBrancher() {
  var piste = document.getElementById("meMtPiste");
  if (!piste || piste._branche) return;
  piste._branche = true;
  function temps(e) {
    var r = piste.getBoundingClientRect();
    return meMontage && meMontage.duree ? Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * meMontage.duree : 0;
  }
  function brancher(el, quoi) {
    if (!el) return;
    var depart = 0, debut0 = 0;
    el.addEventListener("pointerdown", function (e) {
      var m = meMontage; if (!m || !m.duree) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      m.glisse = quoi; depart = temps(e); debut0 = m.debut;
      try { m.video.pause(); } catch (_) {}
    });
    el.addEventListener("pointermove", function (e) {
      var m = meMontage; if (!m || m.glisse !== quoi) return;
      var t = temps(e);
      _meMontagePoser(quoi, quoi === "cadre" ? debut0 + (t - depart) : t);
      try { m.video.currentTime = (quoi === "fin") ? m.fin : m.debut; } catch (_) {}
      _meMontageTete();
    });
    function fin(e) {
      var m = meMontage; if (!m || m.glisse !== quoi) return;
      m.glisse = null;
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      try { m.video.currentTime = m.debut; } catch (_) {}
      _meTryPlayPreview(m.video);
    }
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
    // Clavier : ← → déplacent d'une demi-seconde.
    el.addEventListener("keydown", function (e) {
      var m = meMontage; if (!m || !m.duree) return;
      var pas = e.key === "ArrowLeft" ? -0.5 : (e.key === "ArrowRight" ? 0.5 : 0);
      if (!pas) return;
      e.preventDefault();
      _meMontagePoser(quoi, (quoi === "fin" ? m.fin : m.debut) + pas);
      try { m.video.currentTime = m.debut; } catch (_) {}
    });
  }
  brancher(document.getElementById("meMtDebut"), "debut");
  brancher(document.getElementById("meMtFin"), "fin");
  brancher(document.getElementById("meMtCadre"), "cadre");
}
// Vignettes de la piste : au mieux. Une vidéo que l'appareil ne sait pas
// parcourir laisse une piste unie, le montage reste possible.
function _meMontageVignettes(m) {
  var piste = document.getElementById("meMtVignettes"); if (!piste) return;
  piste.innerHTML = "";
  var v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = m.url;
  var c = document.createElement("canvas"), i = 0;
  function finir() { try { v.removeAttribute("src"); v.load(); } catch (e) {} }
  function suivante() {
    if (m !== meMontage || i >= ME_MONTAGE_VIGNETTES) { finir(); return; }
    var fait = false;
    var dessiner = function () {
      if (fait) return; fait = true;
      v.removeEventListener("seeked", dessiner);
      if (m !== meMontage) { finir(); return; }
      try {
        var w = 72, h = Math.round(72 * (v.videoHeight || 16) / (v.videoWidth || 9));
        c.width = w; c.height = Math.max(8, Math.min(200, h));
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        var img = document.createElement("img");
        img.alt = ""; img.src = c.toDataURL("image/jpeg", 0.6);
        piste.appendChild(img);
      } catch (e) {}
      i++; suivante();
    };
    v.addEventListener("seeked", dessiner);
    setTimeout(dessiner, 2500);
    try { v.currentTime = Math.min(m.duree - 0.05, (i + 0.5) * m.duree / ME_MONTAGE_VIGNETTES); } catch (e) { dessiner(); }
  }
  v.addEventListener("loadeddata", suivante, { once: true });
  v.addEventListener("error", finir, { once: true });
}
function meMontageBasculerSon() {
  if (!meMontage) return;
  meMontage.sansSon = !meMontage.sansSon;
  _meMontagePeindre();
}
// Ferme la piste sans rien encoder. Annuler une IMPORTATION (vidéo longue pas
// encore préparée) ramène à la capture ; sinon l'aperçu du média courant revient.
function _meMontageDemonter() {
  var m = meMontage; meMontage = null;
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-montage");
  var panneau = document.getElementById("meMontage"); if (panneau) panneau.setAttribute("aria-hidden", "true");
  var vg = document.getElementById("meMtVignettes"); if (vg) vg.innerHTML = "";
  if (m) {
    try { m.video.pause(); m.video.removeAttribute("src"); m.video.load(); } catch (e) {}
    try { URL.revokeObjectURL(m.url); } catch (e) {}
  }
  return m;
}
function meFermerMontage(valider) {
  if (valider) { meAppliquerMontage(); return; }
  var m = _meMontageDemonter();
  if (!m) return;
  _meMontageRetablir();
}
// Rend l'éditeur tel qu'il était avant la piste : le média en place (photo ou
// vidéo, calques intacts) — même quand on annulait l'IMPORT d'une vidéo longue
// par-dessus un travail en cours. Sans média, retour à la capture.
function _meMontageRetablir() {
  if (!meState.media) { meBackToCapture(); return; }
  meSetMedia(meState.media, meState.mediaType || "video");
}
async function meAppliquerMontage() {
  var m = meMontage;
  if (!m || !m.duree) return;
  var src = m.source, prec = meState.montage || {};
  var plein = m.debut < 0.05 && m.fin >= m.duree - 0.05 && !m.sansSon;
  var proche = function (a, b) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.05; };
  var inchange = !m.importation && (plein ? !meState.montage
    : (!!meState.montage && proche(prec.debut, m.debut) && proche(prec.fin, m.fin) && !!prec.sansSon === m.sansSon));
  if (inchange) { meFermerMontage(false); return; }
  var reglage = plein ? null : { debut: m.debut, fin: m.fin, sansSon: m.sansSon };
  _meMontageDemonter();
  try {
    var dataUrl;
    if (plein && src.origine === "camera") dataUrl = await _meReadFile(src.blob);     // l'enregistrement tel quel, comme avant
    else if (plein) dataUrl = await passioVideoPourEnvoi(src.blob, { dureeConnue: src.duree });
    else dataUrl = await passioVideoPourEnvoi(src.blob, { debut: reglage.debut, fin: reglage.fin, sansSon: reglage.sansSon, dureeConnue: src.duree });
    meSetMedia(dataUrl, "video");
    meState.source = src;
    meState.montage = reglage;
    try { if (typeof track === "function") track("me_montage_applique", { mode: meState.mode, coupe: !!reglage && !(reglage.debut < 0.05 && reglage.fin >= m.duree - 0.05), sans_son: !!(reglage && reglage.sansSon), secondes: Math.round(m.fin - m.debut) }); } catch (e) {}
    if (reglage) toast(reglage.sansSon ? "Vidéo coupée, sans son" : "Vidéo coupée — " + Math.max(1, Math.round(m.fin - m.debut)) + " s", "success");
  } catch (e) {
    _meHideProgress();
    toast((e && e.motifUtilisateur) || "Montage impossible — ta vidéo n'a pas été modifiée");
    _meMontageRetablir();
  }
}

// Texte : éditeur EN PLACE façon Instagram (2026-11-26) — il remplace la
// feuille `demanderTexte` (LOT-6), qui cachait la story pendant qu'on écrivait.
function meAddText() { meOuvrirEditeurTexte(null); }

// Couleurs proposées (texte, ou fond du texte en style « fond »).
var ME_TEXTE_COULEURS = ["#ffffff", "#000000", "#7c3aed", "#ec4899", "#f97316", "#facc15", "#22c55e", "#0ea5e9", "#ef4444"];
var ME_TEXTE_ALIGNS = ["center", "left", "right"];
var ME_ALIGN_SVG = {
  center: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M6 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  left: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  right: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M9 10h8M3 15h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
};
// État de l'éditeur ; `couleur` survit d'un texte à l'autre (comme Instagram).
var meTe = { ov: null, couleur: "#ffffff", style: "", align: "center", police: "classique", taille: 30 };

// Styles d'un texte, partagés par l'éditeur ET le lecteur de story. Les valeurs
// viennent d'un autre compte côté lecteur : alignement en liste fermée,
// couleurs par `_cssColor`, contraste calculé ici (jamais lu dans la charge).
// Polices (2026-11-26) : liste FERMÉE — un identifiant reçu d'un autre compte
// ne choisit qu'une entrée, il n'est jamais recopié dans le style. Polices du
// système uniquement (rien à télécharger, la CSP reste fermée).
var ME_POLICES = [
  { id: "classique", nom: "Classique", famille: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", graisse: 800 },
  { id: "machine", nom: "Machine", famille: "'Courier New', Courier, ui-monospace, monospace", graisse: 700 },
  { id: "elegante", nom: "Élégante", famille: "Georgia, 'Times New Roman', serif", graisse: 700 },
  { id: "neon", nom: "Néon", famille: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", graisse: 800, neon: true },
  { id: "manuscrite", nom: "Manuscrite", famille: "'Segoe Script', 'Snell Roundhand', 'Brush Script MT', cursive", graisse: 400 }
];
function _storyPolice(id) {
  for (var i = 0; i < ME_POLICES.length; i++) if (ME_POLICES[i].id === id) return ME_POLICES[i];
  return ME_POLICES[0];
}
function _storyTexteStyles(o) {
  var couleur = _cssColor((o && o.color) || "#ffffff");
  var align = (o && (o.align === "left" || o.align === "right")) ? o.align : "center";
  var fond = !!(o && o.style === "fond");
  var clair = /^#(fff|ffffff|facc15)$/i.test(couleur);
  var pol = _storyPolice(o && o.font);
  var ombre = (pol.neon && !fond) ? ("0 0 4px #fff, 0 0 10px " + couleur + ", 0 0 22px " + couleur) : "";
  return {
    align: align, texte: fond ? (clair ? "#111111" : "#ffffff") : (pol.neon ? "#ffffff" : couleur), fond: fond ? couleur : "",
    famille: pol.famille, graisse: pol.graisse, ombre: ombre
  };
}
function _mePeindreTexte(el, ov) {
  if (!el) return;
  var content = el.firstChild; if (!content) return;
  var st = _storyTexteStyles(ov);
  content.textContent = ov.text;
  content.className = st.fond ? "story-txt-fond" : "";
  content.style.background = st.fond || "";
  el.style.color = st.texte;
  el.style.textAlign = st.align;
  el.style.fontFamily = st.famille;
  el.style.fontWeight = String(st.graisse);
  el.style.textShadow = st.ombre || (st.fond ? "none" : "");
  if (ov.size) el.style.fontSize = ov.size + "px";
}
function _meTeReinitialiser() {
  var ed = document.getElementById("meTexteEditeur");
  if (ed) { ed.classList.remove("open"); ed.setAttribute("aria-hidden", "true"); }
  if (meTe.ov) { var el = document.getElementById(meTe.ov.id); if (el) el.classList.remove("me-en-edition"); }
  meTe.ov = null;
}
function meOuvrirEditeurTexte(ov) {
  var box = document.getElementById("meTexteEditeur");
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (!box || !champ || !ed) return;
  if (ed.classList.contains("me-texte-ouvert")) return;
  var b = document.getElementById("meEmojiBar"); if (b) b.remove();
  var g = document.getElementById("meGifPanel"); if (g) g.remove();
  meTe.ov = ov || null;
  if (ov) { meTe.couleur = ov.color || "#ffffff"; meTe.style = ov.style === "fond" ? "fond" : ""; meTe.align = ov.align || "center"; meTe.police = _storyPolice(ov.font).id; meTe.taille = Math.max(16, Math.min(64, Number(ov.size) || 30)); }
  else { meTe.style = ""; meTe.align = "center"; meTe.taille = 30; }
  var curseur = document.getElementById("meTeTaille"); if (curseur) curseur.value = String(meTe.taille);
  champ.value = ov ? (ov.text || "") : "";
  if (ov) { var el = document.getElementById(ov.id); if (el) el.classList.add("me-en-edition"); }
  var row = document.getElementById("meTeCouleurs");
  if (row && !row.childElementCount) {
    ME_TEXTE_COULEURS.forEach(function (c) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-couleur"; bt.style.background = c;
      bt.setAttribute("data-couleur", c); bt.setAttribute("aria-label", "Couleur " + c);
      // pointerdown + preventDefault : le champ garde le focus, le clavier reste ouvert.
      bt.addEventListener("pointerdown", function (e) { e.preventDefault(); });
      bt.addEventListener("click", function () { meTe.couleur = c; _meTeAppliquer(); try { champ.focus(); } catch (e) {} });
      row.appendChild(bt);
    });
  }
  var rangeePol = document.getElementById("meTePolices");
  if (rangeePol && !rangeePol.childElementCount) {
    ME_POLICES.forEach(function (pol) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-police"; bt.textContent = pol.nom;
      bt.style.fontFamily = pol.famille; bt.style.fontWeight = String(pol.graisse);
      bt.setAttribute("data-police", pol.id); bt.setAttribute("aria-label", "Police " + pol.nom);
      bt.addEventListener("pointerdown", function (e) { e.preventDefault(); });
      bt.addEventListener("click", function () { meTe.police = pol.id; _meTeAppliquer(); try { champ.focus(); } catch (e) {} });
      rangeePol.appendChild(bt);
    });
  }
  box.classList.toggle("avec-fond", ed.classList.contains("me-fond"));
  _meMajBoutonsFond();
  box.classList.add("open"); box.setAttribute("aria-hidden", "false");
  ed.classList.add("me-texte-ouvert");
  _meTeAppliquer();
  try { champ.focus(); var n = champ.value.length; champ.setSelectionRange(n, n); } catch (e) {}
}
function _meTeAppliquer() {
  var champ = document.getElementById("meTeChamp"); if (!champ) return;
  var st = _storyTexteStyles({ color: meTe.couleur, style: meTe.style, align: meTe.align, font: meTe.police });
  champ.style.color = st.texte;
  champ.style.caretColor = st.texte;
  champ.style.background = st.fond || "transparent";
  champ.style.textAlign = st.align;
  champ.style.textShadow = st.ombre || (st.fond ? "none" : "");
  champ.style.fontFamily = st.famille;
  champ.style.fontWeight = String(st.graisse);
  // `important` : le filet anti-zoom iOS pose 16 px !important sur tout textarea
  // tactile ; la réglette va de 16 à 64, jamais sous le seuil.
  champ.style.setProperty("font-size", meTe.taille + "px", "important");
  document.querySelectorAll("#meTePolices .me-te-police").forEach(function (bt) { bt.classList.toggle("actif", bt.getAttribute("data-police") === meTe.police); });
  var sb = document.getElementById("meTeStyle");
  if (sb) { sb.classList.toggle("actif", meTe.style === "fond"); sb.setAttribute("aria-pressed", meTe.style === "fond" ? "true" : "false"); }
  var ab = document.getElementById("meTeAlign"); if (ab) ab.innerHTML = ME_ALIGN_SVG[st.align];
  document.querySelectorAll("#meTeCouleurs .me-te-couleur").forEach(function (bt) { bt.classList.toggle("actif", bt.getAttribute("data-couleur") === meTe.couleur); });
  _meTeAjuster();
}
function _meTeAjuster() {
  var champ = document.getElementById("meTeChamp"); if (!champ) return;
  champ.style.height = "auto";
  champ.style.height = Math.min(champ.scrollHeight + 2, Math.round(window.innerHeight * 0.5)) + "px";
}
function meTeBasculerStyle() {
  meTe.style = meTe.style === "fond" ? "" : "fond";
  _meTeAppliquer();
  var champ = document.getElementById("meTeChamp"); if (champ) { try { champ.focus(); } catch (e) {} }
}
function meTeBasculerAlign() {
  meTe.align = ME_TEXTE_ALIGNS[(ME_TEXTE_ALIGNS.indexOf(meTe.align) + 1) % ME_TEXTE_ALIGNS.length];
  _meTeAppliquer();
  var champ = document.getElementById("meTeChamp"); if (champ) { try { champ.focus(); } catch (e) {} }
}
// valider = true : le texte est posé / mis à jour (vidé = retiré). false : abandon.
function meFermerEditeurTexte(valider) {
  var box = document.getElementById("meTexteEditeur");
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (!box || !champ || !ed || !ed.classList.contains("me-texte-ouvert")) return;
  var t = String(champ.value || "").replace(/\r/g, "").replace(/^\s+|\s+$/g, "").slice(0, 200);
  var ov = meTe.ov;
  box.classList.remove("open"); box.setAttribute("aria-hidden", "true");
  ed.classList.remove("me-texte-ouvert");
  try { champ.blur(); } catch (e) {}
  meTe.ov = null;
  if (ov) {
    var el = document.getElementById(ov.id);
    if (el) el.classList.remove("me-en-edition");
    if (valider) {
      if (!t) meRemoveOverlay(ov.id);
      else { ov.text = t; ov.color = meTe.couleur; ov.style = meTe.style || undefined; ov.align = meTe.align; ov.font = meTe.police; ov.size = meTe.taille; _mePeindreTexte(el, ov); }
    }
  } else if (valider && t) {
    meAddOverlay({ type: "text", text: t, color: meTe.couleur, style: meTe.style || undefined, align: meTe.align, font: meTe.police, x: 50, y: 42, size: meTe.taille });
  }
  champ.value = "";
  _meMajVide();
}
(function _meTeBrancher() {
  function brancher() {
    var champ = document.getElementById("meTeChamp");
    var zone = document.getElementById("meTeZone");
    if (!champ || champ._meBranche) return;
    champ._meBranche = true;
    champ.addEventListener("input", _meTeAjuster);
    var curseur = document.getElementById("meTeTaille");
    if (curseur) {
      curseur.addEventListener("input", function () { meTe.taille = Math.max(16, Math.min(64, Number(curseur.value) || 30)); _meTeAppliquer(); });
      // Rendre le focus au champ après la réglette : le clavier reste ouvert.
      curseur.addEventListener("change", function () { try { champ.focus(); } catch (e) {} });
    }
    champ.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); meFermerEditeurTexte(true); } });
    // Toucher hors du champ = « OK » (comme Instagram).
    if (zone) zone.addEventListener("click", function (e) { if (e.target === zone) meFermerEditeurTexte(true); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();
// ── MUSIQUE (2026-11-26) ─────────────────────────────────────────────────────
// Gratuite et LÉGALE : morceaux sous licence libre trouvés par Openverse (moteur
// de la fondation WordPress, API gratuite sans clé). Seules les licences qui
// autorisent l'usage commercial ET l'adaptation (poser une musique sur une image
// est une adaptation) : CC BY, CC0, domaine public — jamais « ND » ni « SA ».
// Le crédit (titre, artiste, licence) s'ouvre d'un toucher sur le sticker.
// ⚠️ L'adresse du son vient d'un AUTRE compte côté lecteur : https et hébergeurs
// d'Openverse seulement (`musiqueSourceSure`), sinon une story piégée ferait
// charger un son depuis n'importe quel serveur (adresse IP du spectateur).
var OPENVERSE_AUDIO = "https://api.openverse.org/v1/audio/";
// BY-SA écartée (relecture du 2026-11-26) : synchronisée avec une image animée, la
// musique fait de la story une adaptation qui devrait alors être publiée en BY-SA.
var MUSIQUE_LICENCES = ["by", "cc0", "pdm"];
var MUSIQUE_HOTES = /^(?:[a-z0-9-]+\.)*(?:jamendo\.com|freesound\.org|wikimedia\.org|ccmixter\.org)$/i;
var MUSIQUE_SUGGESTIONS = ["chill", "acoustic", "piano", "lofi", "electronic", "jazz", "rock", "ambient"];
function musiqueSourceSure(url) {
  try {
    var u = new URL(String(url || ""));
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    return MUSIQUE_HOTES.test(u.hostname) ? u.href : "";
  } catch (e) { return ""; }
}
function _musiqueLicenceUrlSure(url) {
  try { var u = new URL(String(url || "")); return (u.protocol === "https:" && /(^|\.)creativecommons\.org$/i.test(u.hostname)) ? u.href : ""; } catch (e) { return ""; }
}
function _musiqueLibelleLicence(l, v) {
  l = String(l || "").toLowerCase();
  if (l === "cc0") return "CC0";
  if (l === "pdm") return "Domaine public";
  if (MUSIQUE_LICENCES.indexOf(l) < 0) return "";
  return "CC " + l.toUpperCase() + (v ? " " + String(v).replace(/[^0-9.]/g, "").slice(0, 4) : "");
}
// Un résultat Openverse → morceau utilisable, ou null (lecture DÉFENSIVE).
function _musiqueDepuisOpenverse(r) {
  if (!r || typeof r !== "object") return null;
  var src = musiqueSourceSure(r.url);
  var licence = String(r.license || "").toLowerCase();
  if (!src || MUSIQUE_LICENCES.indexOf(licence) < 0) return null;
  // MP3 seulement : l'iPhone ne lit pas l'Ogg (fréquent chez Wikimedia et Freesound).
  var ft = String(r.filetype || "").toLowerCase();
  if (ft ? ft !== "mp3" : !/\.mp3(?:$|\?)/i.test(src)) return null;
  return {
    id: String(r.id || "").slice(0, 64), src: src,
    titre: String(r.title || "Sans titre").slice(0, 80), artiste: String(r.creator || "Artiste inconnu").slice(0, 60),
    licence: licence, version: String(r.license_version || "").slice(0, 8),
    licenceUrl: _musiqueLicenceUrlSure(r.license_url), page: musiqueSourceSure(r.foreign_landing_url),
    duree: Math.max(0, Math.round(Number(r.duration) || 0))
  };
}
// Une recherche à la fois (la précédente est ANNULÉE) ; cache mémoire par requête :
// l'API gratuite plafonne les appels anonymes.
var _musiqueCache = {}, _musiqueCtrl = null;
async function rechercherMusique(q) {
  q = String(q || "").trim().toLowerCase().slice(0, 60);
  if (_musiqueCache[q]) return _musiqueCache[q];
  var url = OPENVERSE_AUDIO + "?q=" + encodeURIComponent(q) + "&license=" + MUSIQUE_LICENCES.join(",") + "&category=music&extension=mp3&mature=false&page_size=20";
  try { if (_musiqueCtrl) _musiqueCtrl.abort(); } catch (e) {}
  var ctrl = _musiqueCtrl = (typeof AbortController === "function") ? new AbortController() : null;
  var t = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : null;
  try {
    var r = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!r.ok) return { erreur: r.status === 429 ? "trop" : "reseau" };
    var d = await r.json();
    var res = { liste: (Array.isArray(d && d.results) ? d.results : []).map(_musiqueDepuisOpenverse).filter(Boolean) };
    _musiqueCache[q] = res;
    return res;
  } catch (e) { return { erreur: (e && e.name === "AbortError" && ctrl !== _musiqueCtrl) ? "annulee" : "reseau" }; }
  finally { if (t) clearTimeout(t); }
}
// UN SEUL élément audio par usage (éditeur, lecteur) : sur iPhone, un élément
// « débloqué » par un toucher le reste pour la suite des stories.
var _meMusiqueAudio = null, _storyMusiqueAudio = null;
function _meMusiqueArreter() { try { if (_meMusiqueAudio) { _meMusiqueAudio.pause(); _meMusiqueAudio.removeAttribute("src"); _meMusiqueAudio.load(); } } catch (e) {} }
function _meMusiqueJouer(src) {
  if (!src) return;
  if (!_meMusiqueAudio) { _meMusiqueAudio = new Audio(); _meMusiqueAudio.loop = true; _meMusiqueAudio.preload = "none"; _meMusiqueAudio.referrerPolicy = "no-referrer"; }
  if (_meMusiqueAudio.src !== src) _meMusiqueAudio.src = src;
  try { var pr = _meMusiqueAudio.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
}
function _meStickerMusique(panneau) {
  _meMusiqueArreter();
  var l = _meStickerListe(panneau, "🎵 Ajouter une musique");
  var champ = document.createElement("input");
  champ.type = "search"; champ.className = "me-sticker-recherche"; champ.placeholder = "Chercher une musique (chill, piano…)";
  champ.setAttribute("aria-label", "Chercher une musique");
  panneau.insertBefore(champ, l);
  var puces = document.createElement("div"); puces.className = "me-musique-puces";
  MUSIQUE_SUGGESTIONS.forEach(function (m) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-filtre"; b.textContent = m;
    b.addEventListener("click", function () { champ.value = m; chercher(); });
    puces.appendChild(b);
  });
  panneau.insertBefore(puces, l);
  var credit = document.createElement("div"); credit.className = "me-musique-source";
  credit.textContent = "Musiques libres de droits via Openverse — le crédit s'affiche sur ta story.";
  panneau.appendChild(credit);
  var jeton = 0;
  var chercher = async function () {
    clearTimeout(minuterie);
    var q = champ.value.trim() || "chill";
    var mien = ++jeton;
    l.innerHTML = ""; var att = document.createElement("div"); att.className = "me-sticker-vide"; att.textContent = "Recherche…"; l.appendChild(att);
    var r = await rechercherMusique(q);
    if (mien !== jeton || !document.body.contains(l) || r.erreur === "annulee") return;
    l.innerHTML = "";
    if (r.erreur || !r.liste.length) {
      var v = document.createElement("div"); v.className = "me-sticker-vide";
      v.textContent = r.erreur === "trop" ? "Trop de recherches — réessaie dans une minute." : r.erreur ? "Musique indisponible — vérifie ta connexion." : "Aucune musique pour « " + q + " ».";
      l.appendChild(v); return;
    }
    r.liste.forEach(function (m) {
      var ligne = document.createElement("div"); ligne.className = "me-musique-ligne";
      var ecoute = document.createElement("button"); ecoute.type = "button"; ecoute.className = "me-musique-ecoute"; ecoute.textContent = "▶"; ecoute.setAttribute("aria-label", "Écouter " + m.titre);
      ecoute.addEventListener("click", function () {
        var enCours = _meMusiqueAudio && !_meMusiqueAudio.paused && _meMusiqueAudio.src === m.src;
        l.querySelectorAll(".me-musique-ecoute").forEach(function (x) { x.textContent = "▶"; });
        if (enCours) { _meMusiqueArreter(); return; }
        _meMusiqueJouer(m.src); ecoute.textContent = "⏸";
      });
      var info = document.createElement("button"); info.type = "button"; info.className = "me-sticker-ligne me-musique-choix";
      var t = document.createElement("b"); t.textContent = m.titre;
      var a = document.createElement("span"); a.textContent = m.artiste + " · " + _musiqueLibelleLicence(m.licence, m.version);
      info.appendChild(t); info.appendChild(a); info.setAttribute("data-musique", m.id);
      info.addEventListener("click", function () {
        panneau.remove();
        // UNE musique par story : la nouvelle remplace l'ancienne.
        meState.overlays.filter(function (o) { return o.type === "musique"; }).forEach(function (o) { meRemoveOverlay(o.id); });
        meAddOverlay({ type: "musique", src: m.src, titre: m.titre, artiste: m.artiste, licence: m.licence, version: m.version, licenceUrl: m.licenceUrl, page: m.page, x: 50, y: 18 });
        _meMusiqueJouer(m.src);
      });
      ligne.appendChild(ecoute); ligne.appendChild(info);
      l.appendChild(ligne);
    });
  };
  var minuterie = null;
  champ.addEventListener("input", function () { clearTimeout(minuterie); minuterie = setTimeout(chercher, 450); });
  chercher();
}
// Lecteur de story : joue la musique de la story affichée, s'arrête avec elle.
// Jeton de la story qui JOUE : un rejet de lecture arrivé après qu'on est passé à
// la story suivante n'a plus rien à dire (il posait un 🔇 sur la mauvaise story).
var _storyMusiqueJeton = 0;
// `window._storyMusiqueCoupee` : le spectateur a coupé la musique (le temps de la session).
function _storyMusiqueAudioPret() {
  if (!_storyMusiqueAudio) {
    _storyMusiqueAudio = new Audio(); _storyMusiqueAudio.loop = true; _storyMusiqueAudio.preload = "auto";
    _storyMusiqueAudio.referrerPolicy = "no-referrer";
  }
  return _storyMusiqueAudio;
}
// iPhone : un élément audio n'est « débloqué » que par une lecture lancée PENDANT
// un geste. Appelée à l'ouverture du lecteur (un toucher), avec un silence.
function storyMusiqueDebloquer() {
  try {
    var a = _storyMusiqueAudioPret();
    if (a.dataset.debloque === "1" || a.src) return;
    a.dataset.debloque = "1";
    a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    var pr = a.play(); if (pr && pr.then) pr.then(function () { a.pause(); }, function () {});
  } catch (e) {}
}
function _storyMusiqueArreter() {
  _storyMusiqueJeton++;
  // Vider la source : sinon le navigateur continue de télécharger, et l'écran
  // verrouillé garde un lecteur capable de relancer le morceau app fermée.
  try { if (_storyMusiqueAudio) { _storyMusiqueAudio.pause(); _storyMusiqueAudio.removeAttribute("src"); _storyMusiqueAudio.load(); } } catch (e) {}
  var b = document.getElementById("storyMusiqueSon"); if (b) b.remove();
}
function _storyMusiqueBouton(card, coupe) {
  var b = document.getElementById("storyMusiqueSon");
  if (!b) {
    b = document.createElement("button"); b.type = "button"; b.id = "storyMusiqueSon"; b.className = "story-sound-btn";
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      var a = _storyMusiqueAudio; if (!a || !a.src) return;
      if (a.paused || a.muted) { window._storyMusiqueCoupee = false; a.muted = false; try { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (_) {} }
      else { window._storyMusiqueCoupee = true; a.muted = true; }
      _storyMusiqueBouton(card, a.muted || a.paused);
    });
    card.appendChild(b);
  }
  b.textContent = coupe ? "🔇" : "🔊";
  b.setAttribute("aria-label", coupe ? "Activer la musique" : "Couper la musique");
}
function _storyMusiqueJouer(s) {
  _storyMusiqueArreter();
  var o = (Array.isArray(s && s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "musique"; });
  var src = o && musiqueSourceSure(o.src);
  if (!src) return;
  var card = document.getElementById("storyCard"); if (!card) return;
  // Story VIDÉO avec musique : la musique remplace le son de la vidéo, et UN seul
  // bouton son (celui de la musique) — jamais deux boutons superposés.
  var vid = card.querySelector("#storyMedia video");
  if (vid) { vid.muted = true; vid.defaultMuted = true; var sb = document.getElementById("storySoundBtn"); if (sb) sb.remove(); }
  var a = _storyMusiqueAudioPret();
  var jeton = _storyMusiqueJeton;
  a.src = src;
  a.muted = !!window._storyMusiqueCoupee;
  _storyMusiqueBouton(card, a.muted);
  var pr = null;
  try { pr = a.play(); } catch (e) {}
  if (pr && pr.catch) pr.catch(function (e) {
    if (jeton !== _storyMusiqueJeton) return;           // on a changé de story entre-temps
    if (!e || e.name !== "NotAllowedError") return;      // interruption ordinaire, pas un refus
    _storyMusiqueBouton(card, true);                     // un toucher sur 🔇 lancera le son
  });
}
// Pause de la story (page masquée, maintien du doigt, saisie, feuille ouverte) =
// pause de la musique ; reprise = reprise. Appelée par la minuterie de la story.
function _storyMusiqueSuivrePause(enPause) {
  var a = _storyMusiqueAudio; if (!a || !a.src || a.src.indexOf("data:") === 0) return;
  if (enPause) { if (!a.paused) { a._pauseStory = true; a.pause(); } }
  else if (a._pauseStory) { a._pauseStory = false; try { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
}
// Quitter l'app (accueil, lien ouvert ailleurs) : le son ne continue pas en fond.
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    var sv = document.getElementById("storyViewer");
    if (sv && sv.classList.contains("active")) _storyMusiqueSuivrePause(false);
    return;
  }
  _storyMusiqueSuivrePause(true);
  _meMusiqueArreter();
});
// Crédit d'un morceau (toucher sur le sticker) : rendu DOM, liens validés.
function ouvrirCreditMusique(bouton) {
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  var o = (Array.isArray(s && s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "musique"; });
  if (!o) return;
  // Pas de pause à gérer ici : la minuterie de la story s'arrête d'elle-même tant
  // qu'une fenêtre est ouverte (#modalBackdrop.active), et la musique avec elle.
  openModal('<div class="modal-handle"></div><div class="modal-title">🎵 Musique</div><div id="mcCorps" class="mc-corps"></div>');
  var c = document.getElementById("mcCorps"); if (!c) return;
  var ligne = function (txt, cls) { var d = document.createElement("div"); d.className = cls || ""; d.textContent = txt; c.appendChild(d); return d; };
  ligne("« " + String(o.titre || "Sans titre").slice(0, 80) + " »", "mc-titre");
  ligne(String(o.artiste || "").slice(0, 60), "mc-artiste");
  var lib = _musiqueLibelleLicence(o.licence, o.version);
  if (lib) {
    var lu = _musiqueLicenceUrlSure(o.licenceUrl);
    if (lu) { var a = document.createElement("a"); a.href = lu; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Licence " + lib; a.className = "mc-lien"; c.appendChild(a); }
    else ligne("Licence " + lib, "mc-lien");
  }
  var page = musiqueSourceSure(o.page);
  if (page) { var p2 = document.createElement("a"); p2.href = page; p2.target = "_blank"; p2.rel = "noopener noreferrer"; p2.textContent = "Écouter sur la page d'origine"; p2.className = "mc-lien"; c.appendChild(p2); }
  ligne("Trouvée via Openverse (fondation WordPress).", "mc-source");
}

// ── FILTRES (2026-11-26) ─────────────────────────────────────────────────────
// Appliqués à l'AFFICHAGE, jamais dans le fichier : la story/bobine porte un
// overlay `{type:"filtre", f:<id>}` et chaque lecteur pose la classe
// `filtre-<id>` (liste FERMÉE, le CSS fait le reste) sur la couche média. Marche
// pour photo ET vidéo, caméra ET galerie, sans réencoder. Un identifiant inconnu
// = pas de filtre.
var ME_FILTRES = [
  { id: "normal", nom: "Normal" }, { id: "chaud", nom: "Chaud" }, { id: "froid", nom: "Froid" },
  { id: "vif", nom: "Vif" }, { id: "doux", nom: "Doux" }, { id: "vintage", nom: "Vintage" }, { id: "nb", nom: "N&B" }
];
function _storyFiltreId(f) {
  for (var i = 0; i < ME_FILTRES.length; i++) if (ME_FILTRES[i].id === f) return f;
  return "normal";
}
// Classe à poser sur la couche média d'un lecteur, d'après les overlays reçus.
function storyFiltreClasse(overlays) {
  var o = (Array.isArray(overlays) ? overlays : []).find(function (x) { return x && x.type === "filtre"; });
  var id = _storyFiltreId(o && o.f);
  return id === "normal" ? "" : "filtre-" + id;
}
function _mePoserFiltreClasse(el, id) {
  if (!el) return;
  ME_FILTRES.forEach(function (f) { el.classList.remove("filtre-" + f.id); });
  if (id && id !== "normal") el.classList.add("filtre-" + id);
}
function meChoisirFiltre(id) {
  meState.filtre = _storyFiltreId(id);
  _mePoserFiltreClasse(document.getElementById("meMedia"), meState.filtre);
  _mePoserFiltreClasse(document.getElementById("meCamVideo"), meState.filtre);
  document.querySelectorAll("#meFiltres .me-filtre").forEach(function (b) {
    var actif = b.getAttribute("data-filtre") === meState.filtre;
    b.classList.toggle("actif", actif); b.setAttribute("aria-pressed", actif ? "true" : "false");
  });
}
function _mePeindreFiltres() {
  var row = document.getElementById("meFiltres"); if (!row) return;
  if (!row.childElementCount) {
    ME_FILTRES.forEach(function (f) {
      var b = document.createElement("button"); b.type = "button"; b.className = "me-filtre";
      b.textContent = f.nom; b.setAttribute("data-filtre", f.id); b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function (e) { e.stopPropagation(); meChoisirFiltre(f.id); });
      row.appendChild(b);
    });
  }
  meChoisirFiltre(meState.filtre || "normal");
}
// En édition, la rangée se montre au bouton ✨ (la capture l'affiche toujours).
function meBasculerFiltres() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  if (!meState.media) { toast("Les filtres s'appliquent à une photo ou une vidéo"); return; }
  _mePeindreFiltres();
  ed.classList.toggle("me-filtres-ouverts");
}

// ── COMPTE À REBOURS (2026-11-26) ────────────────────────────────────────────
// `{type:"compte", titre, fin (ms), eid?}` : lié à une activité, un toucher ouvre
// sa fiche (même chemin que 📍). Le reste est calculé à l'affichage.
function storyCompteTexte(fin) {
  var ms = Number(fin) - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "C'est maintenant !";
  var min = Math.floor(ms / 60000), h = Math.floor(min / 60), j = Math.floor(h / 24);
  if (j >= 1) return "dans " + j + " j " + (h % 24) + " h";
  if (h >= 1) return "dans " + h + " h " + (min % 60) + " min";
  return "dans " + Math.max(1, min) + " min";
}
// Le lecteur de bobines rend toute la liste d'un coup : le reste d'un compte à
// rebours y serait figé. On le recalcule toutes les 30 s, et seulement s'il y en
// a un à l'écran (une requête, aucun rendu cadencé sur l'image).
setInterval(function () {
  var l = document.querySelectorAll(".st-compte[data-fin] span");
  for (var i = 0; i < l.length; i++) {
    var t = storyCompteTexte(Number(l[i].parentNode.getAttribute("data-fin")));
    if (t && l[i].textContent !== t) l[i].textContent = t;
  }
}, 30000);
function _meStickerCompte(panneau) {
  panneau.remove();
  var evs = (typeof allEvents === "function" ? allEvents() : []).filter(function (e) {
    return e && ME_ID_STICKER.test(String(e.id || "")) && Number(e.date) > Date.now();
  }).slice(0, 30);
  var options = '<option value="">— Aucune —</option>' + evs.map(function (e) {
    return '<option value="' + escapeHtml(e.id) + '">' + escapeHtml((e.emoji ? e.emoji + " " : "") + (e.title || "Activité")) + '</option>';
  }).join("");
  openModal('<div class="modal-handle"></div><div class="modal-title">⏳ Compte à rebours</div>'
    + '<label class="field" style="margin-top:8px;"><span>Lier à une activité</span><select class="input" id="meCrEvt">' + options + '</select></label>'
    + '<input class="input" id="meCrTitre" maxlength="60" placeholder="Titre (ex. Concert)" style="margin-top:8px;"/>'
    + '<input class="input" id="meCrDate" type="datetime-local" aria-label="Date et heure" style="margin-top:8px;"/>'
    + '<button type="button" class="btn primary block" id="meCrOk" style="margin-top:12px;">Ajouter le compte à rebours</button>');
  var sel = document.getElementById("meCrEvt"), titre = document.getElementById("meCrTitre"), date = document.getElementById("meCrDate");
  var versLocal = function (ts) { var d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  if (date) date.value = versLocal(Date.now() + 24 * 3600 * 1000);
  if (sel) sel.addEventListener("change", function () {
    var ev = evs.find(function (e) { return e.id === sel.value; });
    if (ev) { titre.value = String(ev.title || "Activité").slice(0, 60); date.value = versLocal(Number(ev.date)); }
  });
  var ok = document.getElementById("meCrOk");
  if (ok) ok.addEventListener("click", function () {
    var fin = date && date.value ? new Date(date.value).getTime() : NaN;
    var t = (titre.value || "").trim();
    if (!t) { toast("Donne un titre au compte à rebours"); return; }
    if (!Number.isFinite(fin) || fin <= Date.now()) { toast("Choisis une date à venir"); return; }
    var eid = sel && sel.value && ME_ID_STICKER.test(sel.value) ? sel.value : null;
    closeModal();
    var ov = { type: "compte", titre: t.slice(0, 60), fin: fin, x: 50, y: 60 };
    if (eid) ov.eid = eid;
    meAddOverlay(ov);
  });
}

// ── STICKERS (2026-11-26, lot B) ────────────────────────────────────────────
// 📍 Activité (renvoie à la fiche), @ Mention (le compte est prévenu par un
// message), ❓ Question (les réponses arrivent en message à l'auteur — story
// seulement). Les identifiants voyagent tels quels et sont VALIDÉS au rendu.
var ME_ID_STICKER = /^[A-Za-z0-9_-]{1,80}$/;
function _mePeindreSticker(content, ov) {
  content.className = "me-sticker me-sticker-" + ov.type;
  content.textContent = "";
  if (ov.type === "evenement") {
    var t = document.createElement("b"); t.textContent = "📍 " + (ov.titre || "Activité");
    content.appendChild(t);
    if (ov.quand) { var quandEl = document.createElement("span"); quandEl.textContent = ov.quand; content.appendChild(quandEl); }
  } else if (ov.type === "mention") {
    content.textContent = "@" + (ov.nom || "");
  } else if (ov.type === "musique") {
    var tm = document.createElement("b"); tm.textContent = "🎵 " + (ov.titre || "");
    var am = document.createElement("span"); am.textContent = ov.artiste || "";
    content.appendChild(tm); content.appendChild(am);
  } else if (ov.type === "compte") {
    var tc = document.createElement("b"); tc.textContent = "⏳ " + (ov.titre || "");
    var rc = document.createElement("span"); rc.textContent = storyCompteTexte(ov.fin);
    content.appendChild(tc); content.appendChild(rc);
  } else if (ov.type === "sondage") {
    var titre = document.createElement("b"); titre.textContent = ov.q || "Sondage";
    content.appendChild(titre);
    [ov.a, ov.b].forEach(function (lib) { var o = document.createElement("span"); o.className = "me-sticker-opt"; o.textContent = lib; content.appendChild(o); });
  } else if (ov.type === "question") {
    var qq = document.createElement("b"); qq.textContent = ov.q || "Pose-moi une question";
    var r = document.createElement("span"); r.className = "me-sticker-rep"; r.textContent = "Écris ta réponse…";
    content.appendChild(qq); content.appendChild(r);
  }
}
function _meQuandEvenement(ev) {
  try {
    var ts = Number(ev && ev.date); if (!Number.isFinite(ts) || !ts) return "";
    var d = new Date(ts);
    var f = (typeof fmtEventDate === "function") ? fmtEventDate(ts) : null;
    return d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "") + " " + (f ? f.day + " " + f.month + " · " + f.time : "");
  } catch (e) { return ""; }
}
function meOuvrirStickers() {
  var exist = document.getElementById("meStickerPanel"); if (exist) { exist.remove(); return; }
  ["meEmojiBar", "meGifPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  var panneau = document.createElement("div"); panneau.id = "meStickerPanel"; panneau.className = "me-panneau me-panneau-stickers";
  panneau.setAttribute("role", "dialog"); panneau.setAttribute("aria-label", "Ajouter un sticker");
  var titreTiroir = document.createElement("div"); titreTiroir.className = "me-tiroir-titre"; titreTiroir.textContent = "Stickers";
  panneau.appendChild(titreTiroir);
  // Emoji et GIF ouvrent le tiroir (2026-11-27, comme Instagram) : ils ont quitté la barre d'outils.
  var choix = [
    ["😀", "Emoji", function (pn) { pn.remove(); meAddEmoji(); }],
    ["GIF", "GIF", function (pn) { pn.remove(); meAddGif(); }],
    ["📍", "Activité", _meStickerActivite], ["@", "Mention", _meStickerMention], ["⏳", "Compte à rebours", _meStickerCompte]];
  // ❓ Question : story ET bobine (2026-11-26, « les mêmes fonctionnalités que la
  // story », Benjamin). Dans le lecteur de bobines, la réponse part à l'AUTEUR
  // DE LA BOBINE affichée, lu dans `reelsState.items` (la ligne serveur), jamais
  // dans l'overlay. 📊 Sondage : story (votes rangés par `story_id`) ; en BOBINE
  // il a sa propre table (`bobine_sondage_votes`, migration du 2026-11-27) et n'est
  // proposé qu'une fois celle-ci appliquée (`bobineSondageActif`).
  choix.push(["❓", "Question", _meStickerQuestion]);
  if (meState.mode === "story") { if (storySondageActif()) choix.push(["📊", "Sondage", _meStickerSondage]); choix.push(["🎵", "Musique", _meStickerMusique]); }
  else if (meState.mode === "bobine" && bobineSondageActif()) choix.push(["📊", "Sondage", _meStickerSondage]);
  choix.forEach(function (c) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-choix";
    var i = document.createElement("span"); i.className = "me-sticker-choix-ico"; i.textContent = c[0];
    var l = document.createElement("span"); l.textContent = c[1];
    b.appendChild(i); b.appendChild(l);
    b.setAttribute("data-sticker", c[1]);
    b.addEventListener("click", function () { c[2](panneau); });
    panneau.appendChild(b);
  });
  document.body.appendChild(panneau);
}
function _meStickerListe(panneau, titre) {
  panneau.innerHTML = "";
  panneau.classList.add("me-panneau-liste");
  var h = document.createElement("div"); h.className = "me-sticker-titre"; h.textContent = titre;
  panneau.appendChild(h);
  var l = document.createElement("div"); l.className = "me-sticker-liste";
  panneau.appendChild(l);
  return l;
}
function _meStickerActivite(panneau) {
  var maintenant = Date.now() - 3 * 3600 * 1000;
  var evs = (typeof allEvents === "function" ? allEvents() : []).filter(function (e) {
    return e && ME_ID_STICKER.test(String(e.id || "")) && Number(e.date) >= maintenant;
  }).slice(0, 30);
  var l = _meStickerListe(panneau, "📍 Épingler une activité");
  if (!evs.length) { var v = document.createElement("div"); v.className = "me-sticker-vide"; v.textContent = "Aucune activité à venir. Crée-en une dans Rencontrer."; l.appendChild(v); return; }
  evs.forEach(function (ev) {
    var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-ligne";
    var t = document.createElement("b"); t.textContent = (ev.emoji ? ev.emoji + " " : "") + (ev.title || "Activité");
    var quandEl = document.createElement("span"); quandEl.textContent = _meQuandEvenement(ev);
    b.appendChild(t); b.appendChild(quandEl);
    b.setAttribute("data-eid", ev.id);
    b.addEventListener("click", function () {
      panneau.remove();
      meAddOverlay({ type: "evenement", eid: String(ev.id), titre: String(ev.title || "Activité").slice(0, 80), quand: _meQuandEvenement(ev).slice(0, 40), x: 50, y: 66 });
    });
    l.appendChild(b);
  });
}
function _meStickerMention(panneau) {
  var dejaMentions = meState.overlays.filter(function (o) { return o.type === "mention"; }).length;
  if (dejaMentions >= ME_MENTIONS_MAX) { panneau.remove(); toast("10 mentions au plus par publication"); return; }
  var l = _meStickerListe(panneau, "@ Mentionner quelqu'un");
  var champ = document.createElement("input");
  champ.type = "search"; champ.className = "me-sticker-recherche"; champ.placeholder = "Chercher un nom"; champ.setAttribute("aria-label", "Chercher un compte");
  panneau.insertBefore(champ, l);
  var peindre = function () {
    l.innerHTML = "";
    var cherche = champ.value.trim().toLowerCase().replace(/^@/, "");
    var gens = (typeof _mentionCandidates === "function" ? _mentionCandidates(cherche) : []).filter(function (u) { return u && ME_ID_STICKER.test(String(u.id || "")); });
    if (!gens.length) { var v = document.createElement("div"); v.className = "me-sticker-vide"; v.textContent = "Personne à ce nom."; l.appendChild(v); return; }
    gens.forEach(function (u) {
      var b = document.createElement("button"); b.type = "button"; b.className = "me-sticker-ligne";
      var t = document.createElement("b"); t.textContent = "@" + u.name;
      b.appendChild(t);
      b.setAttribute("data-uid", u.id);
      b.addEventListener("click", function () {
        panneau.remove();
        meAddOverlay({ type: "mention", uid: String(u.id), nom: String(u.name).slice(0, 40), x: 50, y: 60 });
      });
      l.appendChild(b);
    });
  };
  champ.addEventListener("input", peindre);
  peindre();
  try { champ.focus(); } catch (e) {}
}
async function _meStickerQuestion(panneau) {
  panneau.remove();
  var saisie = await demanderTexte({ titre: "Ta question", valeur: "Pose-moi une question", libelle: "Ajouter", max: 120 });
  if (saisie == null) return; saisie = saisie.trim(); if (!saisie) return;
  meAddOverlay({ type: "question", q: saisie.slice(0, 120), x: 50, y: 60 });
}
// ⚠️ Le sticker Sondage n'est PROPOSÉ à la création qu'une fois la table des votes
// en base (migration `migration_story_sondage_2026-11-26.sql`, en attente de la
// contre-revue HUMAINE de Benjamin). Avant, on ne laisse personne poser un
// sondage auquel personne ne pourrait répondre. Le LECTEUR, lui, reste branché :
// un sondage déjà posé s'affiche, et dit « bientôt disponible » si la table manque.
// Activer : `STORY_SONDAGE_ACTIF = true` une fois la migration appliquée (ou
// `localStorage.passio_story_sondage = "1"` pour l'éprouver sur un appareil).
var STORY_SONDAGE_ACTIF = true;
function storySondageActif() {
  if (STORY_SONDAGE_ACTIF) return true;
  try { return localStorage.getItem("passio_story_sondage") === "1"; } catch (e) { return false; }
}
// 📊 Sondage : une question, deux réponses. Les votes vivent dans
// `story_sondage_votes` (story, migration du 2026-11-26) ou `bobine_sondage_votes`
// (bobine, migration du 2026-11-27) ; un vote par compte.
function _meStickerSondage(panneau) {
  panneau.remove();
  // UN sondage par story ou par bobine : la base n'enregistre qu'un vote par compte et par publication.
  if (meState.overlays.some(function (o) { return o.type === "sondage"; })) { toast("Un seul sondage par " + (meState.mode === "bobine" ? "bobine" : "story")); return; }
  openModal('<div class="modal-handle"></div><div class="modal-title">📊 Sondage</div>'
    + '<input class="input" id="meSdQ" maxlength="120" placeholder="Pose ta question" style="margin-top:8px;"/>'
    + '<input class="input" id="meSdA" maxlength="30" value="Oui" aria-label="Première réponse" style="margin-top:8px;"/>'
    + '<input class="input" id="meSdB" maxlength="30" value="Non" aria-label="Seconde réponse" style="margin-top:8px;"/>'
    + '<button type="button" class="btn primary block" id="meSdOk" style="margin-top:12px;">Ajouter le sondage</button>');
  var ok = document.getElementById("meSdOk");
  var champQ = document.getElementById("meSdQ");
  if (champQ) { try { champQ.focus(); } catch (e) {} }
  if (ok) ok.addEventListener("click", function () {
    var question = (document.getElementById("meSdQ").value || "").trim();
    var a = (document.getElementById("meSdA").value || "").trim() || "Oui";
    var b = (document.getElementById("meSdB").value || "").trim() || "Non";
    if (!question) { toast("Écris la question du sondage"); return; }
    closeModal();
    meAddOverlay({ type: "sondage", q: question.slice(0, 120), a: a.slice(0, 30), b: b.slice(0, 30), x: 50, y: 62 });
  });
}
// Lecteur de story : résultats d'un sondage (après mon vote, ou si c'est ma story).
function _storySondageAppliquer(carte, r) {
  if (!carte || !r || !r.a_vote) return;
  var a = Number(r.a) || 0, b = Number(r.b) || 0, total = a + b;
  carte.classList.add("st-sd-vote");
  carte.querySelectorAll(".st-sd-opt").forEach(function (bt) {
    var c = Number(bt.getAttribute("data-choix"));
    var n = c === 0 ? a : b;
    var pct = total ? Math.round(n * 100 / total) : 0;
    bt.style.setProperty("--pct", pct + "%");
    var el = bt.querySelector(".st-sd-pct"); if (el) el.textContent = pct + " %";
    bt.classList.toggle("st-sd-mien", r.mon_choix === c);
    bt.setAttribute("aria-pressed", r.mon_choix === c ? "true" : "false");
  });
  var tot = carte.querySelector(".st-sd-total");
  if (tot) tot.textContent = total + (total > 1 ? " votes" : " vote");
}
function _storySondageServeurPossible(s) {
  return !!(s && s.fromSupabase && window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
}
function _storySondagePeindre(s) {
  var carte = document.querySelector("#storyOverlays .st-sondage");
  if (!carte || !s) return;
  var local = (state.user && state.user.sondagesLocaux) || {};
  if (!_storySondageServeurPossible(s)) {
    if (local[s.id] != null) _storySondageAppliquer(carte, { a_vote: true, mon_choix: local[s.id], a: local[s.id] === 0 ? 1 : 0, b: local[s.id] === 1 ? 1 : 0 });
    return;
  }
  var id = s.id;
  Promise.resolve(supa.rpc("story_sondage_resultats", { _story_id: String(id) })).then(function (res) {
    if (!res || res.error || !res.data) return;
    var g = storyGroups[storyGroupIdx], cur = g && g.stories && g.stories[storyItemIdx];
    if (!cur || cur.id !== id) return;
    _storySondageAppliquer(document.querySelector("#storyOverlays .st-sondage"), res.data);
  }).catch(function () {});
}
function storyVoterSondage(bouton) {
  var sv = document.getElementById("storyViewer");
  if (!sv || !sv.classList.contains("active") || !bouton.closest("#storyOverlays")) return;
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  var carte = bouton.closest(".st-sondage");
  if (!s || !carte || carte.classList.contains("st-sd-vote") || carte._envoi) return;
  if (s.authorId === MY_UID || s.authorId === "me") { toast("Les votes de ton sondage s'affichent ici"); return; }
  var choix = Number(bouton.getAttribute("data-choix")) === 1 ? 1 : 0;
  if (!_storySondageServeurPossible(s)) {
    // Story d'exemple ou locale : le vote reste sur cet appareil, rien ne part.
    state.user.sondagesLocaux = state.user.sondagesLocaux || {};
    state.user.sondagesLocaux[s.id] = choix;
    // Borné : 50 derniers votes locaux (stories d'exemple), jamais une liste qui grossit.
    var cles = Object.keys(state.user.sondagesLocaux);
    if (cles.length > 50) cles.slice(0, cles.length - 50).forEach(function (k) { delete state.user.sondagesLocaux[k]; });
    try { saveState(); } catch (e) {}
    _storySondageAppliquer(carte, { a_vote: true, mon_choix: choix, a: choix === 0 ? 1 : 0, b: choix === 1 ? 1 : 0 });
    return;
  }
  carte._envoi = true;
  // L'INTENTION part (jamais une lecture préalable) ; le verdict de la base décide.
  Promise.resolve(supa.from("story_sondage_votes").insert({ story_id: String(s.id), choix: choix })).then(function (res) {
    carte._envoi = false;
    var err = res && res.error;
    if (err && err.code !== "23505") {
      var absente = err.code === "42P01" || err.code === "PGRST205";
      toast(absente ? "Les sondages arrivent bientôt" : "Vote non enregistré — réessaie", "warning");
      return;
    }
    _storySondagePeindre(s);
  }).catch(function () { carte._envoi = false; toast("Vote non enregistré — vérifie ta connexion", "warning"); });
}
// ── 📊 SONDAGE EN BOBINE (2026-11-27) ────────────────────────────────────────
// Le même sticker que la story, rangé par BOBINE : un vote s'écrit dans
// `bobine_sondage_votes (post_id, choix)`, les résultats se lisent par
// `bobine_sondage_resultats(_post_id)` (migration_bobine_sondage_2026-11-27.sql).
// ALLUMÉ le 2026-11-27, APRÈS l'application de la migration en production (journal
// n°96) et sa mesure en base (table, deux policies, trois fonctions, déclencheurs).
// Le drapeau ne sait qu'ENLEVER (règle des lots d'interface) : il ferme la CRÉATION
// du sticker, jamais le lecteur — un sondage déjà posé reste lisible et votable.
// Coupures : `BOBINE_SONDAGE_ACTIF = false` (constante, pour tous),
// `localStorage.passio_bobine_sondage = "0"` ou `window.PASSIO_BOBINE_SONDAGE = false`
// (un appareil).
var BOBINE_SONDAGE_ACTIF = true;
function bobineSondageActif() {
  if (!BOBINE_SONDAGE_ACTIF || window.PASSIO_BOBINE_SONDAGE === false) return false;
  try { return localStorage.getItem("passio_bobine_sondage") !== "0"; } catch (e) { return true; }
}
// La bobine AFFICHÉE qui porte cet élément : lue dans `reelsState.items` (la ligne
// du serveur) par l'identifiant de SA carte — jamais dans l'overlay, qu'un autre
// compte a écrit.
function _bobineDuSondage(el) {
  var carteBobine = el && el.closest ? el.closest(".reel-item[data-post-id]") : null;
  if (!carteBobine || typeof reelsState === "undefined" || !reelsState || !reelsState.open) return null;
  var pid = carteBobine.getAttribute("data-post-id");
  var post = (reelsState.items || []).find(function (p) { return p && String(p.id) === pid; });
  return post ? { post: post, carteBobine: carteBobine } : null;
}
function _bobineSondageServeurPossible(post) {
  return !!(post && post.fromSupabase && window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
}
// La carte du sondage de CETTE bobine, telle qu'elle est à l'écran maintenant (la
// liste a pu être repeinte entre la demande et la réponse).
function _bobineSondageCarte(id) {
  var trouvee = null;
  document.querySelectorAll("#reelsList .reel-item[data-post-id]").forEach(function (it) {
    if (!trouvee && it.getAttribute("data-post-id") === id) trouvee = it.querySelector(".st-sondage");
  });
  return trouvee;
}
// Résultats du sondage d'une bobine (après mon vote, ou si c'est ma bobine).
// Appelée quand la bobine devient ACTIVE (`playReelAt`, app-05) et après un vote :
// une requête par bobine à sondage REGARDÉE, jamais une par bobine de la liste.
function bobineSondagePeindre(carteBobine) {
  var carte = carteBobine && carteBobine.querySelector ? carteBobine.querySelector(".st-sondage") : null;
  if (!carte) return;
  var b = _bobineDuSondage(carte); if (!b) return;
  var post = b.post, id = String(post.id);
  if (!_bobineSondageServeurPossible(post)) {
    // Bobine d'exemple ou locale : seul MON vote, gardé sur cet appareil.
    var local = (state.user && state.user.sondagesLocaux) || {};
    if (local[id] != null) _storySondageAppliquer(carte, { a_vote: true, mon_choix: local[id], a: local[id] === 0 ? 1 : 0, b: local[id] === 1 ? 1 : 0 });
    return;
  }
  Promise.resolve(supa.rpc("bobine_sondage_resultats", { _post_id: id })).then(function (res) {
    // `null` : pas une bobine à sondage que je vois ; `{a_vote:false}` : pas encore voté.
    if (!res || res.error || !res.data) return;
    _storySondageAppliquer(_bobineSondageCarte(id), res.data);
  }).catch(function () {});
}
function bobineVoterSondage(bouton) {
  var b = _bobineDuSondage(bouton);
  var carte = bouton.closest(".st-sondage");
  if (!b || !carte || carte.classList.contains("st-sd-vote") || carte._envoi) return;
  var post = b.post, auteur = post.authorId || post.userId, id = String(post.id);
  if (auteur === MY_UID || auteur === "me") { toast("Les votes de ton sondage s'affichent ici"); return; }
  var choix = Number(bouton.getAttribute("data-choix")) === 1 ? 1 : 0;
  if (!_bobineSondageServeurPossible(post)) {
    // Bobine d'exemple ou locale : le vote reste sur cet appareil, rien ne part.
    state.user.sondagesLocaux = state.user.sondagesLocaux || {};
    state.user.sondagesLocaux[id] = choix;
    var cles = Object.keys(state.user.sondagesLocaux);
    if (cles.length > 50) cles.slice(0, cles.length - 50).forEach(function (k) { delete state.user.sondagesLocaux[k]; });
    try { saveState(); } catch (e) {}
    _storySondageAppliquer(carte, { a_vote: true, mon_choix: choix, a: choix === 0 ? 1 : 0, b: choix === 1 ? 1 : 0 });
    return;
  }
  carte._envoi = true;
  // L'INTENTION part (jamais une lecture préalable) ; le verdict de la base décide.
  // Deux colonnes seulement : `user_id` et `created_at` sont posés par la base.
  Promise.resolve(supa.from("bobine_sondage_votes").insert({ post_id: id, choix: choix })).then(function (res) {
    carte._envoi = false;
    var err = res && res.error;
    // 23505 : j'ai déjà voté (autre appareil) — l'état voulu existe, on montre les résultats.
    if (err && err.code !== "23505") {
      var absente = err.code === "42P01" || err.code === "PGRST205";
      toast(absente ? "Les sondages arrivent bientôt" : "Vote non enregistré — réessaie", "warning");
      return;
    }
    var actuelle = _bobineSondageCarte(id);
    if (actuelle) bobineSondagePeindre(actuelle.closest(".reel-item"));
  }).catch(function () { carte._envoi = false; toast("Vote non enregistré — vérifie ta connexion", "warning"); });
}
// Une bobine peut atterrir au rejeu (file de renvoi) : la marque, persistée avec
// la publication, garantit un seul envoi des messages de mention.
// La marque est posée AVANT la lecture des destinataires : une lecture en échec
// ne prévient personne, et ne rouvre pas un second envoi au prochain rejeu.
function _prevenirMentionsBobine(post) {
  if (!post || post._mentionsEnvoyees) return;
  post._mentionsEnvoyees = true;
  try { saveState(); } catch (e) {}
  try {
    Promise.resolve(_lireDestinatairesMentions(post.authorId, post.overlays)).then(function (ids) {
      if (ids && ids.length && String(post.authorId) === String(MY_UID)) _prevenirMentionsStory(post.overlays, "bobine", ids);
    }).catch(function () {});
  } catch (e) {}
}
// Les comptes mentionnés qui pourront LIRE la publication (red team du
// 2026-11-26) : si mon compte est PRIVÉ (`profiles.is_private`, relu au
// SERVEUR), les policies de lecture des stories et des posts ne laissent passer
// que mes abonnés ACCEPTÉS — un autre compte mentionné apprendrait qu'un contenu
// existe sans pouvoir l'ouvrir. Compte public : tous les mentionnés (hors
// comptes que j'ai bloqués). `null` si
// une lecture échoue (jamais un échec pris pour « tout le monde »), ou si
// l'auteur n'est plus le compte courant.
async function _lireDestinatairesMentions(auteur, overlays) {
  if (!auteur || String(auteur) !== String(MY_UID)) return null;
  if (typeof supa === "undefined" || !supa || typeof supa.from !== "function") return null;
  var ids = [];
  (overlays || []).forEach(function (o) {
    if (!o || o.type !== "mention" || !ME_ID_STICKER.test(String(o.uid || ""))) return;
    var u = String(o.uid);
    if (u === String(MY_UID) || u.indexOf("u_") === 0 || ids.indexOf(u) >= 0) return;
    // Un compte que J'AI bloqué n'est jamais prévenu. Celui qui M'A bloqué ne
    // se voit pas d'ici (RLS `blocks_select_own`) : la messagerie le refuse.
    if (typeof isBlocked === "function" && isBlocked(u)) return;
    ids.push(u);
  });
  if (!ids.length) return ids;
  var moi = MY_UID;
  try {
    var prof = await supa.from("profiles").select("is_private").eq("id", moi).maybeSingle();
    if (moi !== MY_UID || !prof || prof.error || !prof.data) return null;
    if (prof.data.is_private !== true) return ids;
    var ab = await seulementAbonnementsAcceptes(supa.from("follows").select("follower_id").eq("following_id", moi)).in("follower_id", ids);
    if (moi !== MY_UID || !ab || ab.error) return null;
    var acceptes = new Set((ab.data || []).map(function (r) { return String(r.follower_id); }));
    return ids.filter(function (id) { return acceptes.has(id); });
  } catch (e) { return null; }
}
var ME_MENTIONS_MAX = 10;
// Après une publication RÉUSSIE : chaque compte mentionné (réel, pas soi, pas
// un compte d'exemple « u_… ») reçoit un message, comme sur Instagram.
// `seulement` : la liste des comptes AUTORISÉS (`_lireDestinatairesMentions`) —
// tout autre compte mentionné n'est pas prévenu. Un tableau vide = personne.
function _prevenirMentionsStory(overlays, quoi, seulement) {
  var deja = {}, n = 0;
  var permis = Array.isArray(seulement) ? new Set(seulement.map(String)) : null;
  (overlays || []).forEach(function (o) {
    if (!o || o.type !== "mention" || !ME_ID_STICKER.test(String(o.uid || ""))) return;
    if (permis && !permis.has(String(o.uid))) return;
    if (n >= ME_MENTIONS_MAX) return;
    if (deja[o.uid] || o.uid === MY_UID || String(o.uid).indexOf("u_") === 0) return;
    deja[o.uid] = 1; n++;
    try { _envoyerALAuteurStory({ authorId: o.uid, authorName: o.nom }, o.nom, "📣 Je t'ai mentionné·e dans ma " + (quoi === "bobine" ? "bobine" : "story")); } catch (e) {}
  });
}
// Lecteurs (story ET bobine) : un toucher sur un sticker.
function _storyQuitterLecteurs() {
  try { if (typeof reelsState !== "undefined" && reelsState && reelsState.open) closeReels(); } catch (e) {}
  var sv = document.getElementById("storyViewer");
  if (sv && sv.classList.contains("active")) closeStoryViewer({ versAutreEcran: true });
}
// Question posée sur une BOBINE (2026-11-26). Le destinataire est l'auteur de
// la bobine dont la carte contient le bouton, lu dans `reelsState.items` — la
// ligne serveur (`author_id`), jamais un champ de l'overlay ni `storyGroups`.
function bobineRepondreQuestion(bouton) {
  var carteBobine = bouton.closest(".reel-item[data-post-id]");
  if (!carteBobine || typeof reelsState === "undefined" || !reelsState || !reelsState.open) return;
  var pid = carteBobine.getAttribute("data-post-id");
  var post = (reelsState.items || []).find(function (p) { return p && String(p.id) === pid; });
  var auteur = post && (post.authorId || post.userId);
  if (!post || !auteur) { toast("Bobine indisponible"); return; }
  if (auteur === MY_UID || auteur === "me") { toast("Les réponses arrivent dans tes messages"); return; }
  var reelle = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && ME_ID_STICKER.test(String(auteur)) && !/^u_/.test(String(auteur));
  if (!reelle) { toast("Bobine d'exemple — crée ton compte pour répondre aux vraies bobines"); return; }
  var carte = bouton.closest(".st-question");
  var question = carte ? (carte.getAttribute("data-q") || "") : "";
  var video = carteBobine.querySelector("video.reel-media");
  var jouait = !!(video && !video.paused);
  if (jouait) { try { video.pause(); } catch (e) {} }
  var nom = post.authorName || (typeof authorOfReel === "function" ? authorOfReel(post).name : "") || "l'auteur";
  demanderTexte({ titre: question || "Réponds", placeholder: "Ta réponse", libelle: "Envoyer", max: 300 }).then(function (t) {
    if (jouait && video && video.isConnected) { try { var p = video.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    if (t == null || !t.trim()) return;
    Promise.resolve(_envoyerALAuteurStory({ authorId: auteur, authorName: nom, authorEmoji: post.authorEmoji, authorColor: post.authorColor }, nom, "❓ « " + question + " » (ta bobine)\n" + t.trim())).then(function (ok) {
      if (ok === "envoye") toast("Réponse envoyée à " + nom, "success");
      else if (ok) toast("Réponse en attente — elle partira au retour du réseau");
    });
  });
}
function storyRepondreQuestion(bouton) {
  // Bouton dans une carte de BOBINE : son propre chemin, son propre destinataire.
  if (bouton.closest(".reel-item")) { bobineRepondreQuestion(bouton); return; }
  // La réponse part à l'auteur de la story OUVERTE (`storyGroups` garde la
  // DERNIÈRE story vue : une Question hors du lecteur actif partait chez
  // quelqu'un d'autre).
  var sv = document.getElementById("storyViewer");
  if (!sv || !sv.classList.contains("active") || !bouton.closest("#storyOverlays")) return;
  var g = storyGroups[storyGroupIdx], s = g && g.stories && g.stories[storyItemIdx];
  if (!s) return;
  if (s.authorId === MY_UID || s.authorId === "me") { toast("Les réponses arrivent dans tes messages"); return; }
  var reelle = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && s.authorId && !/^u_/.test(String(s.authorId));
  if (!reelle) { toast("Story d'exemple — crée ton compte pour répondre aux vraies stories"); return; }
  var carte = bouton.closest(".st-question");
  var question = carte ? (carte.getAttribute("data-q") || "") : "";
  var pauseAvant = window._storyEnPause;
  window._storyEnPause = true;
  demanderTexte({ titre: question || "Réponds", placeholder: "Ta réponse", libelle: "Envoyer", max: 300 }).then(function (t) {
    window._storyEnPause = pauseAvant;
    if (t == null || !t.trim()) return;
    Promise.resolve(_envoyerALAuteurStory(s, s.authorName, "❓ « " + question + " »\n" + t.trim())).then(function (ok) {
      if (ok === "envoye") toast("Réponse envoyée à " + (s.authorName || "l'auteur"), "success");
      else if (ok) toast("Réponse en attente — elle partira au retour du réseau");
    });
  });
}
(function _storyStickersBrancher() {
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest(".story-sticker[data-evt], .story-sticker[data-uid], .st-q-rep, .st-sd-opt, .st-musique");
    if (!b || b.closest("#mediaEditor")) return;
    e.preventDefault(); e.stopPropagation();
    var evt = b.getAttribute("data-evt"), u = b.getAttribute("data-uid");
    if (evt) {
      var ev = (typeof allEvents === "function" ? allEvents() : []).find(function (x) { return x && x.id === evt; });
      if (!ev) { toast("Cette activité n'est plus disponible"); return; }
      _storyQuitterLecteurs();
      openEventDetails(evt);
    } else if (u) {
      _storyQuitterLecteurs();
      openUserProfile(u);
    } else if (b.classList.contains("st-sd-opt")) { if (b.closest(".reel-item")) bobineVoterSondage(b); else storyVoterSondage(b); }
    else if (b.classList.contains("st-musique")) { if (b.closest("#storyOverlays")) ouvrirCreditMusique(b); }
    else storyRepondreQuestion(b);
  }, true);
})();
// ── DESSIN À MAIN LEVÉE (2026-11-26) ──────────────────────────────────────
// Les traits sont des VECTEURS (coordonnées 0–1000 de la scène) : ils voyagent
// dans `overlays` ({type:"dessin", traits:[{c,w,p}]}) — jamais une image base64
// en base. Bornes : 60 traits, 6 000 nombres en tout.
var ME_DESSIN_EPAISSEURS = [5, 10, 20];
var ME_DESSIN_MAX_TRAITS = 60, ME_DESSIN_MAX_NOMBRES = 6000;
var meDessin = { couleur: "#ffffff", ep: 1, gomme: false, trait: null, el: null, doigt: null };
function _meDessinTotal() { return (meState.dessin || []).reduce(function (n, t) { return n + t.p.length; }, 0); }
function _meDessinPolyline(t, i) {
  var ns = "http://www.w3.org/2000/svg";
  var pl = document.createElementNS(ns, "polyline");
  var pts = []; for (var k = 0; k + 1 < t.p.length; k += 2) pts.push(t.p[k] + "," + t.p[k + 1]);
  pl.setAttribute("points", pts.join(" "));
  pl.setAttribute("fill", "none");
  pl.setAttribute("stroke", t.c);
  pl.setAttribute("stroke-width", String(t.w));
  pl.setAttribute("stroke-linecap", "round");
  pl.setAttribute("stroke-linejoin", "round");
  pl.setAttribute("vector-effect", "non-scaling-stroke");
  if (i != null) pl.setAttribute("data-i", String(i));
  return pl;
}
function _meDessinRendre() {
  var svg = document.getElementById("meDessinSvg"); if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  (meState.dessin || []).forEach(function (t, i) { svg.appendChild(_meDessinPolyline(t, i)); });
}
function meOuvrirDessin() {
  var ed = document.getElementById("mediaEditor"); var barre = document.getElementById("meDessinBarre");
  if (!ed || !barre || !ed.classList.contains("phase-edit")) return;
  if (ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  ["meEmojiBar", "meGifPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  document.querySelectorAll("#meOverlays .me-overlay").forEach(function (e) { e.classList.remove("selected"); });
  var row = document.getElementById("meDessinCouleurs");
  if (row && !row.childElementCount) {
    ME_TEXTE_COULEURS.forEach(function (c) {
      var bt = document.createElement("button");
      bt.type = "button"; bt.className = "me-te-couleur"; bt.style.background = c;
      bt.setAttribute("data-couleur", c); bt.setAttribute("aria-label", "Crayon " + c);
      bt.addEventListener("click", function () { meDessin.couleur = c; meDessin.gomme = false; _meDessinBarre(); });
      row.appendChild(bt);
    });
  }
  meDessin.gomme = false;
  ed.classList.add("me-dessin");
  barre.classList.add("open"); barre.setAttribute("aria-hidden", "false");
  _meDessinBarre();
}
function meFermerDessin() {
  var ed = document.getElementById("mediaEditor"); var barre = document.getElementById("meDessinBarre");
  if (ed) ed.classList.remove("me-dessin");
  if (barre) { barre.classList.remove("open"); barre.setAttribute("aria-hidden", "true"); }
  meDessin.trait = null; meDessin.el = null; meDessin.gomme = false; meDessin.doigt = null;
  _meMajVide();
}
function _meDessinBarre() {
  document.querySelectorAll("#meDessinCouleurs .me-te-couleur").forEach(function (bt) { bt.classList.toggle("actif", !meDessin.gomme && bt.getAttribute("data-couleur") === meDessin.couleur); });
  var g = document.getElementById("meDsGommeBtn");
  if (g) { g.classList.toggle("actif", meDessin.gomme); g.setAttribute("aria-pressed", meDessin.gomme ? "true" : "false"); }
  var pt = document.querySelector("#meDsEpaisseurBtn .me-dessin-point");
  if (pt) { var w = ME_DESSIN_EPAISSEURS[meDessin.ep]; pt.style.width = pt.style.height = Math.max(6, Math.round(w * 0.9)) + "px"; pt.style.background = meDessin.couleur; }
}
function meDessinEpaisseur() { meDessin.ep = (meDessin.ep + 1) % ME_DESSIN_EPAISSEURS.length; _meDessinBarre(); }
function meDessinGomme() { meDessin.gomme = !meDessin.gomme; _meDessinBarre(); }
function meDessinAnnuler() { if (meState.dessin && meState.dessin.length) { meState.dessin.pop(); _meDessinRendre(); } }
function meDessinToutEffacer() { meState.dessin = []; _meDessinRendre(); }
function _meDessinPoint(svg, e) {
  var r = svg.getBoundingClientRect();
  var x = Math.round((e.clientX - r.left) / (r.width || 1) * 1000);
  var y = Math.round((e.clientY - r.top) / (r.height || 1) * 1000);
  return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))];
}
function _meDessinGommer(e) {
  var cible = document.elementFromPoint(e.clientX, e.clientY);
  var i = cible && cible.getAttribute && cible.getAttribute("data-i");
  if (i == null || !cible.closest || !cible.closest("#meDessinSvg")) return;
  meState.dessin.splice(Number(i), 1);
  _meDessinRendre();
}
(function _meDessinBrancher() {
  function brancher() {
    var svg = document.getElementById("meDessinSvg");
    if (!svg || svg._meBranche) return;
    svg._meBranche = true;
    svg.addEventListener("pointerdown", function (e) {
      var ed = document.getElementById("mediaEditor");
      if (!ed || !ed.classList.contains("me-dessin")) return;
      e.preventDefault();
      // UN doigt à la fois : un second (paume, deux doigts) écrasait le trait en cours.
      if (meDessin.doigt != null) return;
      if (meDessin.gomme) {
        meDessin.doigt = e.pointerId; meDessin.trait = "gomme";
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        _meDessinGommer(e); return;
      }
      if (meState.dessin.length >= ME_DESSIN_MAX_TRAITS || _meDessinTotal() >= ME_DESSIN_MAX_NOMBRES) { toast("Dessin complet — annule un trait pour continuer"); return; }
      try { svg.setPointerCapture(e.pointerId); } catch (_) {}
      meDessin.doigt = e.pointerId;
      var p = _meDessinPoint(svg, e);
      meDessin.trait = { c: meDessin.couleur, w: ME_DESSIN_EPAISSEURS[meDessin.ep], p: [p[0], p[1], p[0], p[1]] };
      meDessin.el = _meDessinPolyline(meDessin.trait, null);
      svg.appendChild(meDessin.el);
    });
    svg.addEventListener("pointermove", function (e) {
      if (e.pointerId !== meDessin.doigt) return;
      if (meDessin.trait === "gomme") { _meDessinGommer(e); return; }
      var t = meDessin.trait; if (!t || !meDessin.el) return;
      var p = _meDessinPoint(svg, e);
      var n = t.p.length;
      if (Math.hypot(p[0] - t.p[n - 2], p[1] - t.p[n - 1]) < 5) return;
      if (n >= 1200 || _meDessinTotal() + n >= ME_DESSIN_MAX_NOMBRES) return;
      if (n === 4 && t.p[0] === t.p[2] && t.p[1] === t.p[3]) t.p.length = 2;
      t.p.push(p[0], p[1]);
      var pts = []; for (var k = 0; k + 1 < t.p.length; k += 2) pts.push(t.p[k] + "," + t.p[k + 1]);
      meDessin.el.setAttribute("points", pts.join(" "));
    });
    function fin(e) {
      if (e.pointerId !== meDessin.doigt) return;
      var t = meDessin.trait;
      try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
      meDessin.trait = null; meDessin.el = null; meDessin.doigt = null;
      if (t && t !== "gomme") { meState.dessin.push(t); _meDessinRendre(); _meMajVide(); }
    }
    svg.addEventListener("pointerup", fin);
    svg.addEventListener("pointercancel", fin);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", brancher); else brancher();
})();
// Mode Créer : toucher le fond (hors d'un élément) ouvre l'écriture.
(function _meToucherPourEcrire() {
  document.addEventListener("click", function (e) {
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("open") || !ed.classList.contains("phase-edit") || !ed.classList.contains("me-fond")) return;
    if (ed.classList.contains("me-texte-ouvert") || ed.classList.contains("me-dessin")) return;
    var c = document.getElementById("meCanvas");
    if (!c || !c.contains(e.target)) return;
    if (e.target.closest && e.target.closest(".me-overlay, button")) return;
    meOuvrirEditeurTexte(null);
  });
})();
var ME_EMOJIS = ["🔥","😂","❤️","✨","😍","🎉","👏","🙌","💯","🎸","📸","🌍","☕","🍕","⚽","🎬","💜","😎","🥳","🤩"];
function meAddEmoji() {
  var existing = document.getElementById("meEmojiBar"); if (existing) { existing.remove(); return; }
  // LOT-15 (CRE-C11) : le panneau passe AU-DESSUS de la barre d'outils (il
  // couvrait le bouton qui le referme), pleine largeur, 44 px par emoji ; un
  // toucher dehors le referme (`_meFermerPanneauxDehors`).
  var bar = document.createElement("div"); bar.id = "meEmojiBar"; bar.className = "me-panneau";
  bar.setAttribute("role", "dialog"); bar.setAttribute("aria-label", "Choisir un emoji");
  ME_EMOJIS.forEach(function(em) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = em; b.className = "me-panneau-emoji"; b.setAttribute("aria-label", "Ajouter " + em);
    b.onclick = function() { meAddOverlay({ type: "emoji", emoji: em, x: 50, y: 55, size: 52 }); bar.remove(); };
    bar.appendChild(b);
  });
  document.body.appendChild(bar);
}
(function _meFermerPanneauxDehors() {
  document.addEventListener("pointerdown", function (e) {
    ["meEmojiBar", "meGifPanel", "meStickerPanel", "meBrouillonsPanel"].forEach(function (id) {
      var p = document.getElementById(id);
      if (!p || p.contains(e.target)) return;
      // La feuille « Supprimer ce brouillon ? » est posée PAR le panneau : y répondre ne le ferme pas.
      if (e.target.closest && e.target.closest("#feuilleConfirmation")) return;
      // Panneau musique fermé sans choisir : l'aperçu s'arrête (sauf musique déjà posée).
      if (id === "meStickerPanel" && !meState.overlays.some(function (o) { return o.type === "musique"; })) _meMusiqueArreter();
      // Le bouton qui l'ouvre le referme lui-même (bascule) : ne pas fermer deux fois.
      if (e.target.closest && e.target.closest(".me-tool, #meBrouillonsBtn")) return;
      p.remove();
    });
  }, true);
})();
function meAddGif() {
  if (typeof passioGifPanel !== "function") { toast("GIF indisponible"); return; }
  passioGifPanel({ id: "meGifPanel", position: "left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 140px);", onPick: function(url) { meAddOverlay({ type: "gif", url: url, x: 50, y: 55 }); } });
}
function meAddOverlay(ov) {
  ov.id = "ov_" + (++meState._seq);
  meState.overlays.push(ov);
  _meRenderOverlay(ov);
  meSelectOverlay(ov);
  _meMajVide();
}
function meSelectOverlay(ov) {
  document.querySelectorAll("#meOverlays .me-overlay").forEach(function(e) { e.classList.remove("selected"); });
  var el = document.getElementById(ov.id); if (el) el.classList.add("selected");
}
function meRemoveOverlay(id) {
  var retire = meState.overlays.find(function (o) { return o.id === id; });
  meState.overlays = meState.overlays.filter(function(o) { return o.id !== id; });
  var el = document.getElementById(id); if (el) el.remove();
  if (retire && retire.type === "musique") _meMusiqueArreter();
  _meOutilsEffaces(false);
  _meMajVide();
}
// Applique position (left/top) + transform (scale/rotation) et garde les
// poignées à taille constante (contre-scale).
function _meApplyTransform(el, ov) {
  var s = ov.scale || 1, r = ov.rot || 0;
  el.style.left = ov.x + "%"; el.style.top = ov.y + "%";
  el.style.transform = "translate(-50%,-50%) scale(" + s + ") rotate(" + r + "deg)";
  el.querySelectorAll(".me-ov-ctrl").forEach(function(b) { b.style.transform = "scale(" + (1 / s) + ")"; });
}
function _meRenderOverlay(ov) {
  if (ov.scale == null) ov.scale = 1;
  if (ov.rot == null) ov.rot = 0;
  var layer = document.getElementById("meOverlays");
  var el = document.createElement("div");
  el.className = "me-overlay " + ov.type; el.id = ov.id;
  var content = document.createElement("span");
  if (ov.type === "text") { /* peint après l'insertion du contenu (_mePeindreTexte) */ }
  else if (ov.type === "emoji") { content.textContent = ov.emoji; }
  else if (ov.type === "gif") { content.innerHTML = '<img ' + passioMediaProteges.attributImage(ov.url) + '="' + safeUrlAttr(ov.url) + '" alt="GIF"/>'; }
  else if (ov.type === "evenement" || ov.type === "mention" || ov.type === "question" || ov.type === "sondage" || ov.type === "compte" || ov.type === "musique") { _mePeindreSticker(content, ov); }
  el.appendChild(content);
  if (ov.type === "text") _mePeindreTexte(el, ov);
  var del = document.createElement("button"); del.className = "me-ov-del me-ov-ctrl"; del.textContent = "✕"; del.type = "button"; del.setAttribute("aria-label", "Supprimer cet élément");
  // Sans cet arrêt, le pointerdown remontait à l'overlay : un toucher bref sur ✕
  // passait pour « toucher le texte » et ouvrait l'éditeur au lieu de supprimer.
  del.addEventListener("pointerdown", function(e) { e.stopPropagation(); });
  del.onclick = function(e) { e.stopPropagation(); meRemoveOverlay(ov.id); };
  el.appendChild(del);
  var rsz = document.createElement("button"); rsz.className = "me-ov-resize me-ov-ctrl"; rsz.textContent = "⤡"; rsz.setAttribute("aria-label", "Redimensionner");
  el.appendChild(rsz);
  if (ov.type === "text") {
    // Éditeur en place (2026-11-26) ; un simple toucher sur le texte l'ouvre
    // aussi (`_meMakeInteractive`), comme Instagram.
    var modifier = function(e) { if (e) e.stopPropagation(); meOuvrirEditeurTexte(ov); };
    // LOT-15 (CRE-C09) : modifier un texte ne demande plus un double-clic de souris —
    // un bouton ✎ le fait au doigt.
    var edit = document.createElement("button"); edit.type = "button"; edit.className = "me-ov-edit me-ov-ctrl"; edit.textContent = "✎"; edit.setAttribute("aria-label", "Modifier le texte");
    edit.addEventListener("pointerdown", function(e) { e.stopPropagation(); });
    edit.onclick = modifier;
    el.appendChild(edit);
  }
  _meApplyTransform(el, ov);
  _meMakeInteractive(el, ov, rsz);
  layer.appendChild(el);
}
// Déplacement (1 doigt) + pincer pour redimensionner/pivoter (2 doigts)
// + poignée d'angle pour agrandir/rétrécir à la souris ou à 1 doigt.
function _meMakeInteractive(el, ov, handle) {
  var canvas = document.getElementById("meCanvas");
  var pointers = {}; var rect = null;
  var drag = null;            // { px, py, ox, oy }
  var pinch = null;           // { dist, ang, scale, rot }
  var tape = null;            // { x, y, t } — un toucher bref sans bouger = modifier le texte

  el.addEventListener("pointerdown", function(e) {
    if (e.target && e.target.closest && e.target.closest(".me-ov-ctrl")) return; // ✕ ✎ ⤡ gèrent leur geste
    e.preventDefault(); e.stopPropagation();
    meSelectOverlay(ov);
    rect = canvas.getBoundingClientRect();
    try { el.setPointerCapture(e.pointerId); } catch(_) {}
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    _meOutilsEffaces(true);
    var ids = Object.keys(pointers);
    if (ids.length === 1) { drag = { px: e.clientX, py: e.clientY, ox: ov.x, oy: ov.y }; tape = { x: e.clientX, y: e.clientY, t: Date.now() }; }
    else if (ids.length === 2) { drag = null; tape = null; pinch = _mePinchStart(pointers, ids, ov); }
  });
  el.addEventListener("pointermove", function(e) {
    if (!pointers[e.pointerId]) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(pointers);
    if (ids.length >= 2 && pinch) {
      var p = pointers[ids[0]], q = pointers[ids[1]];
      var dist = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      var ang = Math.atan2(q.y - p.y, q.x - p.x);
      ov.scale = Math.max(0.3, Math.min(meEchelleMax(ov), pinch.scale * (dist / pinch.dist)));
      ov.rot = pinch.rot + (ang - pinch.ang) * 180 / Math.PI;
      _meApplyTransform(el, ov);
    } else if (drag && rect) {
      var dx = (e.clientX - drag.px) / rect.width * 100;
      var dy = (e.clientY - drag.py) / rect.height * 100;
      ov.x = Math.max(3, Math.min(97, drag.ox + dx));
      ov.y = Math.max(3, Math.min(97, drag.oy + dy));
      _meApplyTransform(el, ov);
    }
  });
  function up(e) {
    var etaitTape = tape && e.type === "pointerup" && Object.keys(pointers).length === 1
      && Math.hypot(e.clientX - tape.x, e.clientY - tape.y) < 8 && (Date.now() - tape.t) < 350;
    if (Object.keys(pointers).length <= 1) tape = null;
    if (etaitTape && ov.type === "text") {
      delete pointers[e.pointerId];
      try { el.releasePointerCapture(e.pointerId); } catch(_) {}
      drag = null; pinch = null; _meOutilsEffaces(false);
      // Le clic synthétique qui suit tomberait sur la zone de l'éditeur et le refermerait.
      _meSwallowNextClick();
      meOuvrirEditeurTexte(ov);
      return;
    }
    delete pointers[e.pointerId];
    try { el.releasePointerCapture(e.pointerId); } catch(_) {}
    var ids = Object.keys(pointers);
    if (ids.length === 1) { pinch = null; drag = { px: pointers[ids[0]].x, py: pointers[ids[0]].y, ox: ov.x, oy: ov.y }; }
    else if (ids.length === 0) { drag = null; pinch = null; _meOutilsEffaces(false); }
  }
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  // Relâché perdu (clic droit, nœud retiré pendant le geste) : la capture du
  // pointeur est rendue quand même — les outils reviennent.
  el.addEventListener("lostpointercapture", function (e) {
    delete pointers[e.pointerId];
    if (!Object.keys(pointers).length) { drag = null; pinch = null; _meOutilsEffaces(false); }
  });

  // Poignée d'angle : redimensionne selon la distance au centre de l'overlay.
  if (handle) {
    handle.addEventListener("pointerdown", function(e) {
      e.preventDefault(); e.stopPropagation();
      meSelectOverlay(ov);
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var startD = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
      var sScale = ov.scale || 1;
      try { handle.setPointerCapture(e.pointerId); } catch(_) {}
      function mv(ev) {
        var d = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1;
        ov.scale = Math.max(0.3, Math.min(meEchelleMax(ov), sScale * (d / startD)));
        _meApplyTransform(el, ov);
      }
      function end(ev) {
        try { handle.releasePointerCapture(ev.pointerId); } catch(_) {}
        handle.removeEventListener("pointermove", mv);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
      }
      handle.addEventListener("pointermove", mv);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }
}
// Les colonnes d'outils et la rangée « Publier » s'effacent le temps d'un
// déplacement : l'élément peut aller partout, rien ne le masque.
function _meOutilsEffaces(oui) {
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.toggle("me-glisse", !!oui);
}
function _mePinchStart(pointers, ids, ov) {
  var p = pointers[ids[0]], q = pointers[ids[1]];
  return {
    dist: Math.hypot(p.x - q.x, p.y - q.y) || 1,
    ang: Math.atan2(q.y - p.y, q.x - p.x),
    scale: ov.scale || 1,
    rot: ov.rot || 0
  };
}
function _meOverlaysData() {
  return meState.overlays.map(function(o) {
    var c = { type: o.type, x: Math.round(o.x), y: Math.round(o.y), scale: +(o.scale || 1).toFixed(3), rot: Math.round(o.rot || 0) };
    if (o.type === "text") { c.text = o.text; c.color = o.color; c.size = o.size; if (o.style === "fond") c.style = "fond"; if (o.align === "left" || o.align === "right") c.align = o.align; if (o.font && o.font !== "classique") c.font = _storyPolice(o.font).id; }
    if (o.type === "emoji") { c.emoji = o.emoji; c.size = o.size; }
    if (o.type === "gif") { c.url = o.url; }
    if (o.type === "evenement") { c.eid = o.eid; c.titre = String(o.titre || "").slice(0, 80); c.quand = String(o.quand || "").slice(0, 40); }
    if (o.type === "mention") { c.uid = o.uid; c.nom = String(o.nom || "").slice(0, 40); }
    if (o.type === "question") { c.q = String(o.q || "").slice(0, 120); }
    if (o.type === "musique") { c.src = musiqueSourceSure(o.src); c.titre = String(o.titre || "").slice(0, 80); c.artiste = String(o.artiste || "").slice(0, 60); c.licence = String(o.licence || "").slice(0, 8); c.version = String(o.version || "").slice(0, 8); c.licenceUrl = _musiqueLicenceUrlSure(o.licenceUrl); c.page = musiqueSourceSure(o.page); }
    if (o.type === "compte") { c.titre = String(o.titre || "").slice(0, 60); c.fin = Math.round(Number(o.fin) || 0); if (o.eid) c.eid = o.eid; }
    if (o.type === "sondage") { c.q = String(o.q || "").slice(0, 120); c.a = String(o.a || "Oui").slice(0, 30); c.b = String(o.b || "Non").slice(0, 30); }
    return c;
  });
}
async function mePublish() {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("bobine")) return;
  // Anti clic-fantôme : ignore une publication déclenchée dans la foulée d'une capture.
  if (meState._enteredEditAt && (Date.now() - meState._enteredEditAt) < 700) return;
  if (meState.mode === "bobine" && meState.mediaType !== "video") { toast("Une bobine est une vidéo — filme ou choisis une vidéo"); return; }
  var _edPub = document.getElementById("mediaEditor");
  if (_edPub && _edPub.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  // Une story « Créer » sans rien dessus est un aplat de couleur : Instagram ne
  // la publie pas, nous non plus — on rouvre l'écriture.
  if (meState.mode === "story" && !meState.media && !meState.overlays.length && !(meState.dessin && meState.dessin.length)) {
    toast("Écris quelque chose sur ta story");
    meOuvrirEditeurTexte(null);
    return;
  }
  var p = (typeof currentProfile === "function" && currentProfile()) || {};
  var authorId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
  var overlays = _meOverlaysData();
  // Le fond choisi n'était JAMAIS envoyé (aucune colonne `bg`) : les autres
  // voyaient le dégradé par défaut. Il voyage dans `overlays` sous forme
  // d'INDICE dans STORY_BGS — jamais une chaîne CSS d'un autre compte.
  if (meState.mode === "story" && !meState.media) overlays.push({ type: "bg", i: meState.bgIdx });
  if (meState.media && meState.filtre && meState.filtre !== "normal") overlays.push({ type: "filtre", f: _storyFiltreId(meState.filtre) });
  // Le dessin passe SOUS les textes et stickers : premier de la liste.
  if (meState.dessin && meState.dessin.length) overlays.unshift({ type: "dessin", traits: meState.dessin.map(function (t) { return { c: t.c, w: t.w, p: t.p.slice() }; }) });
  var firstText = (meState.overlays.find(function(o) { return o.type === "text"; }) || {}).text || "";
  var media = meState.media, mediaType = meState.mediaType, bg = meState.bg, mode = meState.mode;
  var audience = (mode === "story" && meState._audience === "proches" && typeof storyProchesActif === "function" && storyProchesActif()) ? "proches" : null;

  // ⚠️ LE REFUS DOIT PRÉCÉDER `meClose()`. Une première version plaçait ce garde
  // plus bas, dans la branche bobine — donc APRÈS la fermeture de l'éditeur. Or
  // `meClose()` révoque l'URL de prévisualisation (`_meRevokePreviewUrl`) et la
  // seule ré-entrée, `meOpen()`, réinitialise `meState` à vide : la vidéo, les
  // overlays, le texte et la couverture étaient DÉTRUITS par un refus censé les
  // protéger. Le remède était pire que le mal. On refuse avant de fermer :
  // l'éditeur reste intact et le geste reste rattrapable.
  //
  // ⚠️ Et on RÉSOUT avant de refuser. `d.passion || p.passion || défaut` ne
  // consultait le repli que si les DEUX étaient vides : un compte dont la
  // passion active est personnelle voyait sa bobine refusée alors qu'il possède
  // par ailleurs une passion publiable. `passionDeRepartage` applique la même
  // règle que les trois partages — la passion demandée si elle peut partir, la
  // mienne sinon.
  var _passionBobine = null;
  if (mode !== "story") {
    var _dBob = meState.details || {};
    var _pBob = (typeof currentProfile === "function" && currentProfile()) || {};
    _passionBobine = (typeof passionDeRepartage === "function")
      ? passionDeRepartage(_dBob.passion || _pBob.passion)
      : (_dBob.passion || _pBob.passion);
    if (typeof publicationRefuseeFautePassion === "function"
        && publicationRefuseeFautePassion(_passionBobine)) return;   // éditeur INTACT
  }

  // Brouillon repris : il n'est supprimé qu'une fois la publication ARRIVÉE (un envoi
  // refusé ou interrompu ne doit pas emporter le travail avec lui). Story : au
  // verdict de `_publierStoryAvecVerdict`. Bobine : l'identifiant voyage SUR la
  // publication (`_brouillonId`) et `_verdictPublication` le retire au succès —
  // celui du premier essai comme celui d'un renvoi (45 s plus tard, ou au prochain
  // lancement). Un rappel passé à `_publishReelWithFeedback` ne voyait que le premier.
  // `_brouillonId` est un identifiant aléatoire de CET appareil ; il suit la
  // publication dans l'état synchronisé, et c'est voulu : il doit survivre à
  // l'hydratation du démarrage pour qu'un renvoi au prochain lancement retire le brouillon.
  var brouillonPublie = meState.brouillonId || null;
  meState.brouillonId = null;
  meClose();
  if (mode === "story") {
    var story = {
      id: "story_" + uid(), authorId: authorId,
      authorName: p.name || state.user.name || "Moi", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
      text: firstText, content: firstText,
      bg: media ? null : bg, media: media || null, mediaType: mediaType || null,
      overlays: overlays, emoji: p.emoji || "✨", passion: p.passion || null, createdAt: Date.now(), fromSupabase: false,
    };
    if (audience) story.audience = audience;
    state.seed.stories = state.seed.stories || [];
    state.seed.stories.unshift(story);
    try { state.seed.users = (state.seed.users || []).filter(function(u) { return u.id !== authorId; }); state.seed.users.push({ id: authorId, name: story.authorName, profileEmoji: story.authorEmoji, avatar: story.authorColor }); } catch(e) {}
    saveState();
    try { renderStories(); } catch(e) {}
    Promise.resolve(_publierStoryAvecVerdict(story)).then(function (ok) {
      // Mentions SEULEMENT si la story est sur le SERVEUR : une story gardée sur
      // l'appareil (pas de compte, SDK absent) ne doit annoncer à personne une
      // story qu'il ne pourra pas ouvrir.
      var serveur = !!window._supaReal && typeof _uidEstUnCompte === "function" && _uidEstUnCompte();
      // ⚠️ MÊME RÈGLE POUR LE BROUILLON : « Story enregistrée sur cet appareil » rend
      // VRAI aussi, mais une story locale ne survit pas au rechargement (`_leanState`
      // n'écrit pas `seed`) — supprimer le brouillon là, c'était perdre le travail.
      if (ok === true && serveur && brouillonPublie) meSupprimerBrouillon(brouillonPublie);
      if (ok !== true || !serveur) return;
      // Compte privé : seuls les abonnés ACCEPTÉS mentionnés sont prévenus.
      // Story « Amis proches » : en plus, seuls les MEMBRES de la liste (relue
      // au serveur) — un compte hors de la liste apprendrait qu'une story existe
      // sans pouvoir l'ouvrir. Une lecture en échec ne prévient personne.
      var proches = story.audience === "proches";
      Promise.all([
        _lireDestinatairesMentions(story.authorId, story.overlays),
        proches ? _lireAmisProchesPourMentions(story.authorId) : null,
      ]).then(function (r) {
        var ids = r[0], liste = r[1];
        if (proches) {
          if (!ids || !liste) return;
          var membres = new Set(liste);
          ids = ids.filter(function (id) { return membres.has(id); });
        }
        if (ids && ids.length && String(story.authorId) === String(MY_UID)) _prevenirMentionsStory(story.overlays, "story", ids);
      }).catch(function () {});
    });
  } else {
    // ── Finition de bobine (lot UI-7 §8) ────────────────────────────────────
    // `meState.details` est renseigné par la feuille légère qui suit l'aperçu
    // (description · passion · couverture · activité). Elle n'existe pas dans
    // tous les chemins (galerie, kill switch du lot) : chaque champ retombe
    // donc sur la valeur historique, jamais sur du vide.
    //   • `image` sert de POSTER de la bobine — `media_url` reste la vidéo,
    //     donc aucune image ne part en base par ce chemin ;
    //   • `eventId` est écrit tel quel par `supaPublishPostWithRetry` (colonne
    //     `event_id`) et c'est lui que `PassioUIV3.eventRefOf` lit pour poser
    //     « Voir l'activité » sur la bobine (lot UI-5).
    var d = meState.details || {};
    var post = {
      id: "reel_" + uid(), authorId: authorId, profileId: state.user.currentProfileId,
      authorName: p.name || state.user.name || "Profil", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
      // Résolue et VALIDÉE plus haut, avant `meClose()`. Le repli était la
      // valeur FANTÔME « autre », absente des 19 identifiants du référentiel :
      // elle faisait rejeter l'insert par la clé étrangère, donc la bobine ne
      // quittait jamais l'appareil.
      passion: _passionBobine, mood: "creation",
      type: (mediaType === "video") ? "video" : "photo", isReel: true,
      image: (mediaType === "photo") ? media : (d.cover || null),
      video: (mediaType === "video") ? media : null,
      text: (d.text || firstText), overlays: overlays,
      createdAt: Date.now(), likes: 0, liked: false, comments: [],
    };
    if (d.eventId) post.eventId = d.eventId;
    if (brouillonPublie) post._brouillonId = brouillonPublie;
    state.userPosts = state.userPosts || [];
    state.userPosts.unshift(post);
    saveState();
    // Publication ASYNCHRONE avec retour honnête : l'ancien code affichait
    // « Bobine publiée ! » sans attendre — en cas d'échec d'upload la bobine
    // n'existait nulle part (base64 purgé au reload) et l'utilisateur n'en
    // savait rien. Ici : envoi en arrière-plan, toast selon le résultat réel,
    // et réessais automatiques tant que l'onglet est ouvert.
    _publishReelWithFeedback(post);
    try { renderFeed(); } catch(e) {}
    setTimeout(function() { try { if (typeof openReels === "function") openReels(); } catch(e) {} }, 80);
    toast("Bobine en cours de publication…");
  }
}

// Envoie une bobine sur Supabase et informe honnêtement l'utilisateur. En cas
// d'échec : la copie locale (base64) reste jouable dans CETTE session, et on
// réessaie automatiquement (retour du réseau + toutes les 45 s, 8 essais max —
// puis au prochain lancement si la vidéo est déjà sur Storage, cf. la file de
// renvoi `_rejouerPublicationsEnAttente`).
function _publishReelWithFeedback(post) {
  if (typeof supaPublishPostWithRetry !== "function") return;
  supaPublishPostWithRetry(post).then(function(ok) {
    if (ok) {
      post._pendingSync = false;
      try { saveState(); } catch (e) {}
      toast("Bobine publiée", "success");
      _prevenirMentionsBobine(post);
      return;
    }
    // Échec de CLASSEMENT : réessayer est inutile, et le dire franchement vaut
    // mieux que huit tentatives silencieuses espacées de 45 s.
    var _msgP = (typeof messageEchecPassion === "function") ? messageEchecPassion() : null;
    if (_msgP) { post._pendingSync = false; try { saveState(); } catch (e) {} toast(_msgP, "warning"); return; }
    post._pendingSync = true;
    toast("Vidéo pas encore envoyée — nouvel essai automatique. Garde l'app ouverte.", "warning");
    _planifierReprisePublications();
  }).catch(function() { post._pendingSync = true; _planifierReprisePublications(); });
}
// ⚠️ FILE DE RENVOI DURABLE DES PUBLICATIONS (CONT-02 / ROB-01, 2026-09-14).
//
// Le défaut : `syncStatus` était posé à "syncing" à la création et n'était
// JAMAIS mis à jour ; après le dernier essai de `supaPublishPostWithRetry`,
// l'échec restait dans la console. La publication vivait sur cet appareil
// seulement (« Post en local »), et rien ne la renvoyait : ni au retour du
// réseau, ni au prochain lancement. Seules les bobines avaient un minuteur, en
// mémoire, perdu au rechargement.
//
// Désormais le point d'écriture central pose le VERDICT sur la publication
// elle-même — persistée par saveState() dans state.userPosts, donc durable :
//   · "synced"  — écrite par le serveur ;
//   · "refusee" — refus DÉFINITIF (passion absente/inconnue, clé étrangère) :
//                 la renvoyer ne changerait rien ;
//   · "offline" — échec transitoire : elle est REJOUÉE au retour du réseau,
//                 toutes les 45 s (8 essais par session) et au prochain
//                 lancement (`_rejouerPublicationsEnAttente`) ;
//   · "perdue"  — média absent de cet appareil (le base64 n'est jamais
//                 persisté, cf. `_leanState`) : on ne peut plus l'envoyer, on
//                 le dit, on ne l'insère surtout pas sans média.
// Seules MES publications (`authorId === MY_UID`, compte réel) sont rejouées :
// un état hydraté d'un autre compte ne publie jamais sous ce compte.
function _verdictPublication(post, ok) {
  if (!post || typeof post !== "object") return;
  if (ok) {
    post.syncStatus = "synced"; post._pendingSync = false;
    // Publiée depuis un brouillon : il a rempli son office, à CE verdict seulement
    // (premier essai ou renvoi). Un refus ou une attente le laissent en place.
    if (post._brouillonId) {
      var _brouillon = post._brouillonId; delete post._brouillonId;
      try { if (typeof meSupprimerBrouillon === "function") meSupprimerBrouillon(_brouillon); } catch (e) {}
    }
  }
  // Refus DÉFINITIF : aucun autre verdict ne viendra. Le brouillon RESTE (le travail
  // n'est pas perdu), seul le lien — désormais sans objet — quitte la publication.
  else if (window._passioEchecPublication) { post.syncStatus = "refusee"; post._pendingSync = false; delete post._brouillonId; }
  else { post.syncStatus = "offline"; post._pendingSync = true; _planifierReprisePublications(); }
  try { saveState(); } catch (e) {}
}
function _publicationRejouable(p) {
  if(p._pmpOwner===MY_UID&&passioMediaProteges.parser(p._pmpReference))return true;
  if (p.type === "photo") return typeof p.image === "string" && p.image.length > 0;
  if (p.type === "video") return typeof p.video === "string" && p.video.length > 0;
  if (p.type === "audio") return typeof p.audio === "string" && p.audio.length > 0;
  return true;
}
// Son média n'existe-t-il encore qu'en mémoire ? `_leanState` retire ces champs quand
// ils portent du base64 : après un rechargement, il n'en reste rien.
function _publicationPorteUnMedia(p) {
  return !!p && [p.image, p.video, p.audio].some(function (v) { return typeof v === "string" && v.indexOf("data:") === 0; });
}
// Lu par pwa-detect.js : un renvoi est prévu pour un média qui disparaîtrait au
// rechargement. Le minuteur borne l'attente : plus aucun après le dernier essai.
window._mediaARenvoyer = function () {
  return !!window._reelRetryTimer && _publicationsEnAttente().some(_publicationPorteUnMedia);
};
function _publicationsEnAttente() {
  if (!window._supaReal || typeof supaPublishPostWithRetry !== "function") return [];
  if (!(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return [];
  // ⚠️ SESSION EXPIRÉE (UXO-02) : sans jeton, chaque rejeu est un 401 CERTAIN —
  // et une alerte « Action en échec » de plus au pilotage (5 pour 1 clic, mesuré
  // le 2026-09-21). La publication RESTE en attente (« offline », rien n'est
  // perdu) ; elle repart au rechargement qui suit la reconnexion.
  if (typeof sessionExpiree === "function" && sessionExpiree()) return [];
  return (state.userPosts || []).filter(function (p) {
    return p && (p.syncStatus === "offline" || p._pendingSync === true) && p.authorId === MY_UID;
  });
}
async function _rejouerPublicationsEnAttente() {
  window._reelRetryTimer = null;
  var pending = _publicationsEnAttente();
  if (!pending.length) { window._reelRetryCount = 0; return 0; }
  window._reelRetryCount = (window._reelRetryCount || 0) + 1;
  var envoyees = 0;
  for (var i = 0; i < pending.length; i++) {
    var p = pending[i];
    if (!_publicationRejouable(p)) {
      p.syncStatus = "perdue"; p._pendingSync = false;
      delete p._brouillonId;   // le brouillon, lui, reste : c'est tout ce qu'il reste de ce travail
      try { saveState(); } catch (e) {}
      toast("⚠️ Une publication n'a pas pu être envoyée : son média n'est plus sur cet appareil — republie-la", "warning");
      try { if (typeof diagLog === "function") diagLog("publication perdue " + p.id); } catch (e) {}
      continue;
    }
    var ok = false;
    try { ok = await supaPublishPostWithRetry(p); } catch (e) { ok = false; }
    if (ok) {
      envoyees++;
      toast(p.isReel ? "Bobine publiée" : "Publication envoyée", "success");
      if (p.isReel) _prevenirMentionsBobine(p);
      try { renderFeed(); } catch (e) {}
    }
  }
  return envoyees;
}
function _planifierReprisePublications() {
  window._reelRetryCount = (window._reelRetryCount || 0);
  if (window._reelRetryTimer || window._reelRetryCount >= 8) return;
  // Même garde que `_publicationsEnAttente` : pas de minuteur pour un rejeu
  // qu'on sait refusé. La sonde 401 (app-02) pose le mode ; « online » ne le lève pas.
  if (typeof sessionExpiree === "function" && sessionExpiree()) return;
  window._reelRetryTimer = setTimeout(_rejouerPublicationsEnAttente, 45000);
  if (!window._reelRetryOnline) {
    window._reelRetryOnline = true;
    window.addEventListener("online", function() {
      clearTimeout(window._reelRetryTimer); window._reelRetryTimer = null;
      window._reelRetryCount = 0;
      _rejouerPublicationsEnAttente();
    });
  }
}
// Au lancement : ce qui n'est pas parti la dernière fois repart maintenant. Une
// publication encore "syncing" mais ANTÉRIEURE à ce chargement de page ne peut
// plus être en cours (l'application a été fermée pendant l'envoi) : elle passe
// en attente. Celles de cette session gardent leur envoi en cours — les rejouer
// doublerait l'upload.
function _requalifierEnvoisInterrompus() {
  var debutPage = (window.performance && performance.timeOrigin) || Date.now();
  var n = 0;
  (state.userPosts || []).forEach(function (p) {
    if (p && p.syncStatus === "syncing" && p.authorId === MY_UID && Number(p.createdAt) < debutPage) { p.syncStatus = "offline"; n++; }
  });
  if (n) { try { saveState(); } catch (e) {} }
  return n;
}
if (!window._reprisePublicationsArmee) {
  window._reprisePublicationsArmee = true;
  try { setTimeout(function () { try { _requalifierEnvoisInterrompus(); } catch (e) {} _rejouerPublicationsEnAttente(); }, 6000); } catch (e) {}
}

// Viewer groupé (Instagram) : un groupe = un auteur ; storyItemIdx = index de la
// story DANS le groupe courant.
let storyGroups = [];
let storyGroupIdx = 0;
let storyItemIdx = 0;
let storyTimer = null;
const STORY_DURATION = 4500;

// Ouvre le viewer sur toutes les stories d'un auteur, à la suite.
function openStoryGroup(authorId) {
  storyGroups = buildStoryGroups();
  const gi = storyGroups.findIndex(g => String(g.authorId) === String(authorId));
  // ⚠️ ÉCHOUER FERMÉ. Cette ligne faisait `if (gi < 0) gi = 0` : un auteur
  // introuvable — un compte qu'on vient de bloquer, une story expirée — ouvrait
  // le groupe n° 0, c'est-à-dire les stories de QUELQU'UN D'AUTRE. Filtrer le
  // rail sans corriger ça aurait remplacé une fuite par un mensonge. Même piège
  // que `openReels()`, qui montre la première bobine quand l'id est absent.
  if (gi < 0) return;
  // Instagram : on reprend à la PREMIÈRE story non vue du groupe (au début si tout est vu).
  const seen = (state.user && state.user.seenStories) || [];
  const g = storyGroups[gi];
  let ii = g ? g.stories.findIndex(s => !seen.includes(s.id)) : 0;
  if (ii < 0) ii = 0;
  openStoryViewerAt(gi, ii);
}

function openStoryViewerAt(groupIdx, itemIdx) {
  // Débloquer l'audio (iPhone) SEULEMENT s'il y a une musique à lire : sinon une
  // lecture de plus, inutile — et comptée comme telle en mode économe.
  try {
    var _avecMusique = (storyGroups || []).some(function (g) { return (g && g.stories || []).some(function (st) {
      return Array.isArray(st && st.overlays) && st.overlays.some(function (o) { return o && o.type === "musique"; }); }); });
    if (_avecMusique) storyMusiqueDebloquer();
  } catch (e) {}
  if (!storyGroups.length) storyGroups = buildStoryGroups();
  if (!storyGroups.length) return;
  // Ajouter à l'historique pour que le bouton back fonctionne
  pushOverlayHistory("story", "#story");
  storyGroupIdx = Math.max(0, Math.min(groupIdx, storyGroups.length - 1));
  storyItemIdx = itemIdx || 0;
  if (window.PassioFirstRun) window.PassioFirstRun.fermerBulle();
  $("#storyViewer").classList.add("active");
  playCurrentStory();
}

// Compat : ancien appel par index plat dans state.seed.stories → ouvre le groupe.
function openStoryViewer(idx) {
  const stories = state.seed.stories || [];
  const target = stories[idx];
  if (!target) return;
  openStoryGroup(target.authorId);
}

// HTML des overlays (texte/emoji/GIF positionnés) pour les viewers story & bobine.
// Fond d'une story : un indice de STORY_BGS porté par l'overlay `bg` (seule
// forme qui voyage), sinon le `bg` local (composeur de cet appareil).
function _storyFondCss(s) {
  if (!s) return "var(--grad-hero)";
  if (s.media) return "#000";
  var o = (Array.isArray(s.overlays) ? s.overlays : []).find(function (x) { return x && x.type === "bg"; });
  var i = o ? Number(o.i) : NaN;
  if (Number.isInteger(i) && i >= 0 && i < STORY_BGS.length) return STORY_BGS[i];
  return (typeof s.bg === "string" && s.bg) ? _cssColor(s.bg) : "var(--grad-hero)";
}
// Dessin d'une story d'un AUTRE compte : seuls des nombres bornés et une couleur
// passée par `_cssColor` entrent dans le SVG.
function _storyDessinHtml(o) {
  var nb = function (v, d) { var n = Number(v); return Number.isFinite(n) ? n : d; };
  var traits = Array.isArray(o && o.traits) ? o.traits.slice(0, 60) : [];
  // Plafond TOTAL, le même que l'éditeur : une ligne forgée ne peut pas peser
  // 72 000 nombres sur chaque bobine du fil.
  var reste = 6000;
  var corps = traits.map(function (t) {
    if (reste <= 0) return "";
    var p = (t && Array.isArray(t.p)) ? t.p.slice(0, Math.min(1200, reste)) : [];
    reste -= p.length;
    var pts = [];
    for (var k = 0; k + 1 < p.length; k += 2) {
      var x = Math.round(nb(p[k], NaN)), y = Math.round(nb(p[k + 1], NaN));
      if (!Number.isFinite(x) || !Number.isFinite(y)) return "";
      pts.push(Math.max(0, Math.min(1000, x)) + "," + Math.max(0, Math.min(1000, y)));
    }
    if (!pts.length) return "";
    if (pts.length === 1) pts.push(pts[0]);
    var w = Math.max(1, Math.min(40, nb(t.w, 8)));
    return '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + _cssColor(t.c || "#ffffff") + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  }).join("");
  return corps ? '<svg class="story-ov-dessin" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' + corps + '</svg>' : "";
}
// Taille maximale d'un sticker, dans l'éditeur comme dans les lecteurs. ⚠️ Le SONDAGE est borné
// plus bas (red team du 2026-11-27) : agrandi à toute la scène, chacune de ses deux réponses couvrait
// la moitié de l'écran — un toucher pour mettre la vidéo en pause devenait un vote, que l'auteur lit
// nominativement. À 1,6, la carte occupe au plus une bande de l'écran.
var ME_ECHELLE_MAX = 5, ME_SONDAGE_ECHELLE_MAX = 1.6;
function meEchelleMax(o) { return o && o.type === "sondage" ? ME_SONDAGE_ECHELLE_MAX : ME_ECHELLE_MAX; }
// `opts.story` : appelé par le lecteur de STORY ; `opts.bobine` : par le lecteur
// de BOBINES (`renderReelHTML`, app-05). Le sticker Question n'est rendu que par
// ces deux lecteurs, qui savent à qui va la réponse (la story active, ou la
// bobine dont la carte porte `data-post-id`). Le Sondage de même (2026-11-27) :
// le vote va à la story active, ou à la bobine de la carte.
function _storyOverlaysHtml(overlays, opts) {
  var dansStory = !!(opts && opts.story);
  var dansBobine = !!(opts && opts.bobine);
  var sondageRendu = false; // un seul sondage rendu : un seul vote par story (ou par bobine) en base
  // ⚠️ `overlays` arrive TEL QUEL d'une story Supabase (app-08 : `overlays:
  // r.overlays`), donc d'un autre compte : position, échelle, rotation, taille et
  // couleur atterrissaient brutes dans un attribut style. Un `"` dans o.x fermait
  // l'attribut. On force le type numérique (jamais une chaîne) et on passe la
  // couleur par _cssColor.
  var _nb = function(v, parDefaut) { var n = Number(v); return Number.isFinite(n) ? n : parDefaut; };
  return (overlays || []).map(function(o) {
    // Échelle BORNÉE à ce que l'éditeur permet (`meEchelleMax`) : une valeur forgée ne fait pas
    // d'un sticker un voile sur toute la story ou la bobine.
    var s = Math.max(0.3, Math.min(meEchelleMax(o), _nb(o.scale, 1))), r = _nb(o.rot, 0);
    var tr = "transform:translate(-50%,-50%) scale(" + s + ") rotate(" + r + "deg);";
    var pos = "left:" + _nb(o.x, 50) + "%;top:" + _nb(o.y, 50) + "%;" + tr;
    if (o.type === "text") {
      var st = _storyTexteStyles(o);
      var interieur = escapeHtml(o.text || "");
      if (st.fond) interieur = '<span class="story-txt-fond" style="background:' + st.fond + ';">' + interieur + '</span>';
      var taille = Math.max(10, Math.min(96, _nb(o.size, 26)));
      return '<div class="story-ov" style="' + pos + 'color:' + st.texte + ';font-size:' + taille + 'px;font-weight:' + st.graisse + ';font-family:' + st.famille + ';' + (st.ombre ? 'text-shadow:' + st.ombre + ';' : '') + 'text-align:' + st.align + ';">' + interieur + '</div>';
    }
    if (o.type === "dessin") return _storyDessinHtml(o);
    if (o.type === "evenement" && ME_ID_STICKER.test(String(o.eid || ""))) {
      return '<button type="button" class="story-ov story-sticker st-evt" style="' + pos + '" data-evt="' + escapeHtml(o.eid) + '"><b>📍 ' + escapeHtml(String(o.titre || "Activité").slice(0, 80)) + '</b>' + (o.quand ? '<span>' + escapeHtml(String(o.quand).slice(0, 40)) + '</span>' : '') + '</button>';
    }
    if (o.type === "mention" && ME_ID_STICKER.test(String(o.uid || ""))) {
      // Le nom affiché est celui du COMPTE quand on le connaît : un « @Alice »
      // forgé ne peut pas ouvrir le profil de Bob sous le nom d'Alice.
      var connu = (typeof userById === "function") ? userById(o.uid) : null;
      var nomAff = (connu && connu.id === o.uid && connu.name) ? connu.name : String(o.nom || "");
      return '<button type="button" class="story-ov story-sticker st-mention" style="' + pos + '" data-uid="' + escapeHtml(o.uid) + '">@' + escapeHtml(nomAff.slice(0, 40)) + '</button>';
    }
    if (o.type === "musique" && dansStory) {
      if (!musiqueSourceSure(o.src)) return "";
      return '<button type="button" class="story-ov story-sticker st-musique" style="' + pos + '"><b>🎵 ' + escapeHtml(String(o.titre || "").slice(0, 80)) + '</b><span>' + escapeHtml(String(o.artiste || "").slice(0, 60)) + '</span></button>';
    }
    if (o.type === "compte") {
      var fin = Number(o.fin), lien = ME_ID_STICKER.test(String(o.eid || ""));
      if (!Number.isFinite(fin)) return "";
      var corpsC = '<b>⏳ ' + escapeHtml(String(o.titre || "").slice(0, 60)) + '</b><span>' + escapeHtml(storyCompteTexte(fin)) + '</span>';
      return lien
        ? '<button type="button" class="story-ov story-sticker st-compte" style="' + pos + '" data-evt="' + escapeHtml(o.eid) + '" data-fin="' + Math.round(fin) + '">' + corpsC + '</button>'
        : '<div class="story-ov story-sticker st-compte" style="' + pos + '" data-fin="' + Math.round(fin) + '">' + corpsC + '</div>';
    }
    if (o.type === "sondage" && (dansStory || dansBobine) && !sondageRendu) {
      sondageRendu = true;
      var sq = String(o.q || "").slice(0, 120);
      var opt = function (c, lib) { return '<button type="button" class="st-sd-opt" data-choix="' + c + '" aria-pressed="false"><span class="st-sd-lib">' + escapeHtml(String(lib || (c ? "Non" : "Oui")).slice(0, 30)) + '</span><span class="st-sd-pct"></span></button>'; };
      // Espace INSÉCABLE devant « ? » et « ! » (après l'échappement : seul un espace est remplacé) —
      // sans elle, le point d'interrogation d'une question partait seul à la ligne.
      var sqHtml = escapeHtml(sq).replace(/ ([?!])/g, "\u00a0$1");
      return '<div class="story-ov story-sticker st-sondage" style="' + pos + '"><b>' + sqHtml + '</b>' + opt(0, o.a) + opt(1, o.b) + '<span class="st-sd-total"></span></div>';
    }
    if (o.type === "question" && (dansStory || dansBobine)) {
      var qv = String(o.q || "").slice(0, 120);
      return '<div class="story-ov story-sticker st-question" style="' + pos + '" data-q="' + escapeHtml(qv) + '"><b>' + escapeHtml(qv) + '</b><button type="button" class="st-q-rep">Écris ta réponse…</button></div>';
    }
    if (o.type === "emoji") {
      return '<div class="story-ov emoji" style="' + pos + 'font-size:' + _nb(o.size, 52) + 'px;">' + escapeHtml(o.emoji || "") + '</div>';
    }
    if (o.type === "gif") {
      return '<div class="story-ov gif" style="' + pos + '"><img ' + passioMediaProteges.attributImage(o.url || "") + '="' + safeUrlAttr(o.url || "") + '" alt="GIF"/></div>';
    }
    return "";
  }).join("");
}

function playCurrentStory() {
  clearInterval(storyTimer);
  const group = storyGroups[storyGroupIdx];
  if (!group) return closeStoryViewer();
  const stories = group.stories;
  if (!stories[storyItemIdx]) return closeStoryViewer();
  const s = passioMediaProteges.contextualiser(stories[storyItemIdx],{type:"stories",id:stories[storyItemIdx].id});
  // Priorité aux infos embarquées dans la story (Supabase), sinon fallback userById
  const uLocal = userById(s.authorId);
  const u = {
    name: s.authorName || uLocal?.name || "Passionné",
    avatar: s.authorColor || uLocal?.avatar || "#8b5cf6",
    profileEmoji: s.authorEmoji || uLocal?.profileEmoji || "✨",
  };

  // LOT-14 (BOB-C17) : la photo de profil quand elle existe, l'emoji sinon.
  const _photoStory = (typeof _userPhoto === "function") ? _userPhoto(uLocal) : null;
  $("#storyAvatar").style.background = _photoStory ? avatarBg({ photoUrl: _photoStory, avatar: u.avatar }) : u.avatar;
  $("#storyAvatar").textContent = _photoStory ? "" : (u.profileEmoji || u.name[0] || "?");
  $("#storyAvatar").style.cursor = "pointer";
  $("#storyAvatar").onclick = function(e) { e.stopPropagation(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(s.authorId); };
  $("#storyAuthor").textContent = u.name;
  $("#storyAuthor").style.cursor = "pointer";
  $("#storyAuthor").onclick = function(e) { e.stopPropagation(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(s.authorId); };
  $("#storyTime").textContent = fmtTime(s.createdAt);
  // ⚠️ UNE STORY A ENFIN UNE PORTE DE SIGNALEMENT (chantier 5, 2026-09-14) :
  // MOD-02 avait ouvert celle des publications, les stories n'en avaient aucune.
  // Sur la story d'un compte réel autre que moi ; rendu DOM (jamais d'onclick
  // inline avec un identifiant d'autrui — règle MSG-02).
  try {
    var _hdr = document.querySelector("#storyViewer .story-viewer-header");
    ["storyReportBtn", "storyOptionsBtn"].forEach(function (_id) { var _old = document.getElementById(_id); if (_old) _old.remove(); });
    var _reel = typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && s.authorId && s.authorId !== MY_UID && !/^u_/.test(String(s.authorId));
    // LOT-14 (BOB-C21) : MA story a son « ⋯ » : la supprimer.
    var _mienne = s.authorId && (s.authorId === MY_UID || s.authorId === "me");
    if (_hdr && _mienne) {
      var _b2 = document.createElement("button");
      _b2.id = "storyOptionsBtn"; _b2.type = "button"; _b2.className = "story-more-btn"; _b2.setAttribute("aria-label", "Options de ma story");
      _b2.textContent = "⋯";
      _b2.addEventListener("click", function (e) {
        e.stopPropagation();
        window._storyEnPause = true;
        var _actsUne = (typeof _storyActionsUne === "function") ? _storyActionsUne(s) : [];
        ouvrirFeuilleConfirmation({ titre: "Ta story", actions: _actsUne.concat([{ id: "supprimer", libelle: "Supprimer cette story", danger: true, agir: function () { supprimerMaStory(s.id); } }]), surAnnuler: function () { window._storyEnPause = false; } });
      });
      _hdr.insertBefore(_b2, _hdr.querySelector(".story-viewer-close"));
    }
    if (_hdr && _reel) {
      var _btn = document.createElement("button");
      _btn.id = "storyReportBtn"; _btn.type = "button"; _btn.setAttribute("aria-label", "Signaler cette story");
      _btn.textContent = "⋯"; _btn.className = "story-more-btn";
      _btn.addEventListener("click", function (e) { e.stopPropagation(); openModal('<div class="modal-handle"></div><div class="modal-title">Cette story</div><button class="btn ghost block" id="storyReportGo">🚩 Signaler cette story</button>'); var go = document.getElementById("storyReportGo"); if (go) go.addEventListener("click", function () { closeModal(); reportStory(s.id); }); });
      _hdr.insertBefore(_btn, _hdr.querySelector(".story-viewer-close"));
    }
    _barreReponseStory(s, u.name, _reel);
  } catch (e) {}
  try { _storyPastilleProches(s); } catch (e) {}

  const card = $("#storyCard");
  card.style.background = _storyFondCss(s);

  // Couche média (photo/vidéo) si présente
  const mediaLayer = document.getElementById("storyMedia");
  if (mediaLayer) { mediaLayer.className = "story-media-layer"; var _fc = storyFiltreClasse(s.overlays); if (_fc) mediaLayer.classList.add(_fc); }
  const oldSoundBtn = document.getElementById("storySoundBtn"); if (oldSoundBtn) oldSoundBtn.remove();
  const oldPlayBtn = card.querySelector('[data-video-public-play]'); if (oldPlayBtn) oldPlayBtn.remove();
  let storyVideo = null;
  if (mediaLayer) {
    mediaLayer.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
    if (s.media && s.mediaType === "video") {
      // Vidéo construite en DOM (muted en PROPRIÉTÉ — l'attribut via innerHTML
      // n'est pas répercuté → autoplay refusé, cf. meSetMedia) + bouton 🔊 :
      // une story vidéo a du SON, il doit être activable (choix mémorisé session).
      mediaLayer.innerHTML = "";
      const sv = document.createElement("video");
      sv.loop = true; sv.playsInline = true; sv.preload = "none";
      sv.muted = !window._storySoundOn; sv.defaultMuted = sv.muted;
      sv.setAttribute("playsinline", ""); sv.setAttribute("webkit-playsinline", "");
      sv.setAttribute("data-video-public-src", passioMediaProteges.route(s.media,{type:"stories",id:s.id}));
      mediaLayer.appendChild(sv);
      storyVideo = sv;
      card.insertAdjacentHTML("beforeend", boutonVideoPubliqueHTML());
      const sb = document.createElement("button");
      sb.type = "button"; sb.id = "storySoundBtn"; sb.className = "story-sound-btn";
      sb.setAttribute("aria-label", "Activer ou couper le son");
      sb.textContent = window._storySoundOn ? "🔊" : "🔇";
      sb.onclick = function(e) {
        e.stopPropagation();
        window._storySoundOn = !window._storySoundOn;
        sv.muted = !window._storySoundOn; sv.defaultMuted = sv.muted;
        sb.textContent = window._storySoundOn ? "🔊" : "🔇";
        if (sv.paused) lancerVideoPublique(sv, true);
      };
      card.appendChild(sb);
      lancerVideoPublique(sv, false);
    } else if (s.media) {
      mediaLayer.innerHTML = `<img ${passioMediaProteges.attributImage(s.media)}="${safeUrlAttr(s.media)}" alt="" onerror="this.style.display='none'"/>`;
    } else { mediaLayer.innerHTML = ""; }
  }

  // Overlays (texte/emoji/GIF positionnés). Si présents, ils remplacent le texte centré.
  const ovLayer = document.getElementById("storyOverlays");
  const overlays = Array.isArray(s.overlays) ? s.overlays : [];
  if (ovLayer) ovLayer.innerHTML = _storyOverlaysHtml(overlays, { story: true });
  try { if (overlays.some(function (o) { return o && o.type === "sondage"; })) _storySondagePeindre(s); } catch (e) {}
  try { _storyMusiqueJouer(s); } catch (e) {}

  if (overlays.length) {
    $("#storyContent").innerHTML = "";
  } else {
    $("#storyContent").innerHTML = `<div style="font-size:22px;font-weight:800;line-height:1.25;white-space:pre-line;color:#ffffff;text-shadow:0 2px 10px rgba(0,0,0,0.25);">${escapeHtml(masquerInterdits(s.text || s.content || ""))}</div>`;
  }

  // Progress bars
  const row = $("#storyProgressRow");
  row.innerHTML = stories.map((_, i) => `
    <div class="story-progress ${i < storyItemIdx ? "done" : ""}">
      <div class="story-progress-bar" id="sp-${i}" style="width:${i < storyItemIdx ? "100%" : "0"};"></div>
    </div>
  `).join("");

  // Mark as seen — et MAJ immédiate des anneaux de la barre (gris dès la lecture,
  // pas seulement à la fermeture du viewer). Liste bornée (stories = 24 h de vie).
  // Poussé aussi dans story_views (Supabase) pour synchroniser les anneaux
  // vus/non-vus entre les appareils du compte.
  if (!state.user.seenStories.includes(s.id)) {
    state.user.seenStories.push(s.id);
    if (state.user.seenStories.length > 600) state.user.seenStories = state.user.seenStories.slice(-500);
    saveState();
    try { renderStories(); } catch (e) {}
    try { if (typeof supaMarkStoryView === "function") supaMarkStoryView(s.id); } catch (e) {}
  }

  _storyPrecharger();

  // Animate current bar
  const bar = document.getElementById("sp-" + storyItemIdx);
  if (bar) {
    let ecoule = 0, dernierTour = Date.now(), derniereT = 0, vueEntiere = false;
    storyTimer = setInterval(() => {
      const maintenant = Date.now(), pas = maintenant - dernierTour;
      dernierTour = maintenant;
      // En mode économe/manuel, on attend le geste : la story ne disparaît pas
      // avant d'avoir été regardée. Une page masquée ne consomme pas les stories.
      // Une feuille ouverte par-dessus (partage, signalement, porte de compte)
      // met la story en pause ; elle reprend à la fermeture.
      const _enPause = document.hidden || window._storyEnPause
          || !!document.querySelector("#modalBackdrop.active, #feuilleConfirmation");
      try { _storyMusiqueSuivrePause(_enPause); } catch (_e) {}
      if (_enPause || (storyVideo && storyVideo.paused)) return;
      // Une story VIDÉO dure le temps de sa vidéo (bornée à 60 s), et sa barre
      // suit la LECTURE réelle : ni l'attente des métadonnées ni un temps de mise
      // en mémoire ne comptent (réseau lent), et la fin se lit au retour en
      // arrière de la boucle, jamais à l'horloge.
      let p;
      if (storyVideo) {
        if (storyVideo.readyState < 3 || !isFinite(storyVideo.duration) || !(storyVideo.duration > 0)) return;
        const d = Math.min(60, storyVideo.duration);
        const t = storyVideo.currentTime;
        if (t + 0.5 < derniereT) vueEntiere = true;
        derniereT = t;
        p = vueEntiere || t >= d - 0.15 ? 100 : Math.min(100, (t / d) * 100);
      } else {
        ecoule += pas;
        p = Math.min(100, (ecoule / STORY_DURATION) * 100);
      }
      bar.style.width = p + "%";
      if (p >= 100) {
        clearInterval(storyTimer);
        storyNext();
      }
    }, 80);
  }
}

// LOT-14 (audit UX/UI du 2026-11-10, BOB-C07) : MAINTENIR met en pause, et le
// relâchement ne navigue pas ; un toucher bref avance ou recule. Clavier : Échap
// ferme, ← → naviguent, Espace met en pause.
const STORY_MAINTIEN_MS = 300;
// Un commentaire en cours de saisie ne se perd pas d'un toucher sur la story.
function _storyBrouillonEnCours() {
  var champSaisi = document.querySelector("#storyReplyBar .story-reply-input");
  return !!(champSaisi && champSaisi.value && champSaisi.value.trim());
}
function storyTap(sens) {
  if (window._storyClicIgnore) { window._storyClicIgnore = false; return; }
  if (_storyBrouillonEnCours()) return;
  if (sens === "prev") storyPrev(); else storyNext();
}
(function _brancherMaintienStory() {
  // Gestes (2026-11-14, façon Instagram) : maintenir = pause et l'interface
  // s'efface ; balayer vers le BAS ferme ; balayer à GAUCHE / à DROITE passe à
  // l'auteur suivant / précédent. Un geste ne compte jamais comme un toucher
  // bref (`_storyClicIgnore`).
  var debut = 0, x0 = 0, y0 = 0, glisse = false, minuteurMaintien = null;
  var SEUIL_GLISSE = 12, SEUIL_FERMER = 90, SEUIL_AUTEUR = 60;
  var carteDe = function () { return document.getElementById("storyCard"); };
  var viewer = function () { return document.getElementById("storyViewer"); };
  document.addEventListener("pointerdown", function (e) {
    var carte = carteDe();
    if (!carte || !carte.contains(e.target) || e.target.closest("button")) return;
    debut = Date.now(); x0 = e.clientX; y0 = e.clientY; glisse = false;
    window._storyEnPause = true;
    clearTimeout(minuteurMaintien);
    minuteurMaintien = setTimeout(function () { var v = viewer(); if (debut && !glisse && v) v.classList.add("story-maintenu"); }, 250);
  }, true);
  document.addEventListener("pointermove", function (e) {
    if (!debut) return;
    var dx = e.clientX - x0, dy = e.clientY - y0;
    if (!glisse && Math.abs(dx) < SEUIL_GLISSE && Math.abs(dy) < SEUIL_GLISSE) return;
    glisse = true;
    var carte = carteDe();
    if (!carte) return;
    if (dy > 0 && dy > Math.abs(dx)) {
      carte.style.transform = "translateY(" + dy + "px) scale(" + Math.max(0.85, 1 - dy / 1600) + ")";
      carte.style.opacity = String(Math.max(0.4, 1 - dy / 600));
    } else if (Math.abs(dx) > Math.abs(dy)) {
      carte.style.transform = "translateX(" + (dx * 0.5) + "px)";
    }
  }, true);
  var relacher = function (e) {
    if (!debut) return;
    clearTimeout(minuteurMaintien);
    var v = viewer(); if (v) v.classList.remove("story-maintenu");
    var carte = carteDe();
    if (carte) { carte.style.transform = ""; carte.style.opacity = ""; }
    var dx = e && typeof e.clientX === "number" ? e.clientX - x0 : 0;
    var dy = e && typeof e.clientY === "number" ? e.clientY - y0 : 0;
    var annule = e && e.type === "pointercancel";
    window._storyClicIgnore = glisse || (Date.now() - debut) >= STORY_MAINTIEN_MS;
    // Le clic qui suit un relâchement part dans la même rafale ; s'il ne vient
    // pas (un balayage tactile n'en produit pas), le drapeau ne doit pas avaler
    // le PROCHAIN toucher.
    if (window._storyClicIgnore) setTimeout(function () { window._storyClicIgnore = false; }, 400);
    debut = 0;
    var brouillon = _storyBrouillonEnCours();
    if (!brouillon) window._storyEnPause = false;
    if (brouillon) return;
    if (!glisse || annule || !v || !v.classList.contains("active")) return;
    if (dy > SEUIL_FERMER && dy > Math.abs(dx)) { closeStoryViewer(); return; }
    if (Math.abs(dx) > SEUIL_AUTEUR && Math.abs(dx) > Math.abs(dy)) storyGroupeVoisin(dx < 0 ? +1 : -1);
  };
  document.addEventListener("pointerup", relacher, true);
  document.addEventListener("pointercancel", relacher, true);
  document.addEventListener("keydown", function (e) {
    var sv = document.getElementById("storyViewer");
    if (!sv || !sv.classList.contains("active")) return;
    if (document.querySelector("#modalBackdrop.active, #feuilleConfirmation")) return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "Escape") { e.preventDefault(); closeStoryViewer(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); storyNext(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); storyPrev(); }
    else if (e.key === " ") { e.preventDefault(); window._storyEnPause = !window._storyEnPause; }
  });
})();

// LOT-14 (BOB-C21) : supprimer MA story — la base d'abord (`{ error }` lu, zéro
// ligne = refus), puis l'état local et le rail. Une story locale (sans compte)
// part seulement de l'appareil.
async function supprimerMaStory(id) {
  var s = (state.seed.stories || []).find(function (x) { return x && x.id === id; });
  if (!s) return false;
  if (s.fromSupabase && typeof supa !== "undefined" && supa && window._supaReal) {
    try {
      var r = await supa.from("stories").delete().eq("id", id).eq("author_id", MY_UID).select("id");
      if (r.error || !r.data || !r.data.length) { toast("Suppression impossible — réessaie.", "warning"); window._storyEnPause = false; return false; }
    } catch (e) { toast("Suppression impossible — réessaie.", "warning"); window._storyEnPause = false; return false; }
  }
  state.seed.stories = (state.seed.stories || []).filter(function (x) { return x && x.id !== id; });
  try { saveState(); } catch (e) {}
  window._storyEnPause = false;
  closeStoryViewer();
  toast("Story supprimée", "success");
  return true;
}

function _estMonGroupeStory(g) {
  return !!g && (String(g.authorId) === String(MY_UID) || g.authorId === "me");
}
// Le groupe voisin dans le sens donné ; mon propre groupe est sauté, sauf si
// c'est lui que je regarde.
function _groupeStoryVoisin(depuis, sens) {
  var monTour = _estMonGroupeStory(storyGroups[depuis]);
  for (var i = depuis + sens; i >= 0 && i < storyGroups.length; i += sens) {
    if (!monTour && _estMonGroupeStory(storyGroups[i])) continue;
    return i;
  }
  return -1;
}

function storyNext() {
  clearInterval(storyTimer);
  const group = storyGroups[storyGroupIdx];
  if (!group) { closeStoryViewer(); return; }
  // Story suivante du même auteur…
  if (storyItemIdx < group.stories.length - 1) {
    storyItemIdx++;
    playCurrentStory();
    return;
  }
  // …sinon on passe à l'auteur suivant — jamais à MOI quand je parcours les
  // stories des autres (LOT-14, BOB-C21)…
  var suivant = _groupeStoryVoisin(storyGroupIdx, +1);
  if (suivant > -1) {
    storyGroupIdx = suivant;
    storyItemIdx = 0;
    playCurrentStory();
    return;
  }
  // …sinon fin.
  closeStoryViewer();
}

function storyPrev() {
  clearInterval(storyTimer);
  // Story précédente du même auteur…
  if (storyItemIdx > 0) {
    storyItemIdx--;
    playCurrentStory();
    return;
  }
  // …sinon dernière story de l'auteur précédent…
  var precedent = _groupeStoryVoisin(storyGroupIdx, -1);
  if (precedent > -1) {
    storyGroupIdx = precedent;
    const g = storyGroups[storyGroupIdx];
    storyItemIdx = g ? Math.max(0, g.stories.length - 1) : 0;
    playCurrentStory();
    return;
  }
  // …sinon on ferme.
  closeStoryViewer();
}

// ═══ STORY FAÇON INSTAGRAM (2026-11-14) ═══════════════════════════════════
// Sous chaque story, une barre d'actions : « Envoyer un message… », ❤️ et
// partager — plus, champ en main, une rangée de réactions rapides. LOT-49
// (BOB-C09) avait posé la réponse, mais elle QUITTAIT la story et préremplissait
// la conversation ; comme sur Instagram, réponse, réaction et j'aime partent
// maintenant SANS quitter la visionneuse, dans le fil direct avec l'auteur
// (`_envoyerALAuteurStory`) — le seul canal entre deux comptes que la base
// connaît pour une story (aucune table de j'aime de story n'existe : `story_views`
// est en `select_own`). Rien ne part sans un geste : taper « Envoyer », toucher
// une réaction, toucher ❤️.
//   · story d'un COMPTE RÉEL autre que moi, non bloqué : message, réactions, ❤️
//     (le premier j'aime d'une story prévient l'auteur, une seule fois), partager ;
//   · story d'exemple : ❤️ local et partager — aucun message vers un compte
//     qui n'existe pas ;
//   · MA story : « Nouvelle story » et partager ;
//   · compte bloqué : aucune barre.
// Rendu DOM, aucun onclick inline (identifiants d'autrui — règle MSG-02).
var STORY_REACTIONS = ["😂", "😮", "😍", "😢", "👏", "🔥"];
var STORY_COEUR_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.4 2.4h1.8c.8-1.2 2.3-2.4 4.4-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>';
var STORY_BULLE_SVG = '<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3 20.5l1.4-4.9A8.5 8.5 0 1 1 20.5 11.5z"/></svg>';
var STORY_PARTAGE_SVG = '<svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M22 3 9.2 13.6"/><path d="M22 3 15 21l-4.2-7.8L3 9z"/></svg>';

function _storyAimee(id) {
  var l = (state.user && state.user.likedStories) || [];
  return l.indexOf(id) > -1;
}
function _storyExtrait(s) {
  return String((s && (s.text || s.content)) || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

// Écrit `texte` dans la conversation DIRECTE avec l'auteur de la story, sans
// l'ouvrir. Mêmes garde-fous que la messagerie : visiteur → porte de compte,
// compte bloqué → refus, recherche du fil en panne → on ne devine pas (un fil
// existe peut-être, en créer un second le doublerait chez l'autre). Sans fil,
// un BROUILLON local que `_sendTextToSupa` matérialise au premier envoi
// (`_materialiserConv`, LOT-43).
// Rend "envoye" (parti au serveur), "file" (hors ligne : en file, partira au
// retour du réseau) ou false (rien n'est parti) — l'écran ne dit « envoyé »
// que dans le premier cas (relecture audit-passio du 2026-11-14).
async function _envoyerALAuteurStory(s, nom, texte) {
  try {
    if (!s || !s.authorId || !texte) return false;
    if (window.requireAuthentication && !requireAuthentication("message")) return false;
    // AUTH-06 : l'identité qui ÉCRIT est celle du geste, capturée AVANT tout
    // `await` réseau ; `_sendTextToSupa` refuse si le compte a changé entre-temps.
    var moi = (typeof MY_UID !== "undefined") ? MY_UID : null;
    var auteur = s.authorId;
    if (typeof isBlocked === "function" && isBlocked(auteur)) { toast("Compte bloqué — débloque-le pour lui écrire", "warning"); return false; }
    var trouver = function () {
      var l = getConversations().filter(function (x) { return x && !x.isGroup && x.userId === auteur; });
      return l.find(function (x) { return !x._brouillon; }) || l[0] || null;
    };
    var c = trouver();
    // Un BROUILLON local peut être périmé : l'autre a pu ouvrir le fil depuis.
    // Comme `startDirectMessage`, on demande à la base avant de le matérialiser
    // — sinon un second fil naissait chez l'autre (LOT-43).
    if (!c || c._brouillon) {
      var r = (typeof supa !== "undefined" && supa && window._supaReal) ? await _chercherConvDirecte(auteur) : { id: null, absenceProuvee: true };
      if (!r.id && !r.absenceProuvee) { toast("Pas envoyé — vérifie ta connexion et réessaie.", "warning"); return false; }
      var convs = getConversations();
      c = trouver();
      if (c && c._brouillon && r.id) {
        var deja = convs.find(function (x) { return x && x.id === r.id; });
        if (deja) c = deja; else { c.id = r.id; delete c._brouillon; }
      }
      if (!c) {
        var uLoc = (typeof userById === "function" && userById(auteur)) || {};
        c = { id: r.id || ("conv_" + uid()), userId: auteur, userName: nom || s.authorName || "Passionné", userEmoji: s.authorEmoji || uLoc.profileEmoji || "✨", userColor: s.authorColor || uLoc.avatar || "#8b5cf6", userPhoto: uLoc.photoUrl || null, passion: null, unread: 0, lastAt: Date.now(), messages: [], isGroup: false };
        if (!r.id) c._brouillon = true;
        convs.unshift(c);
        conversationsState = convs;
      }
    }
    if (texte.length > MSG_TEXTE_MAX) texte = texte.slice(0, MSG_TEXTE_MAX);
    var msgId = "msg_" + uid();
    if (!c.messages) c.messages = [];
    c.messages.push({ id: msgId, from: "me", text: texte, at: Date.now(), status: "sending", de: _fileProprietaire() });
    c.lastAt = Date.now();
    saveConversations();
    try { renderMessages(); } catch (_r) {}
    var enLigne = !(navigator && navigator.onLine === false) && !!window._supaReal;
    _sendTextToSupa(c.id, msgId, _withSenderMeta(texte), moi);
    return enLigne ? "envoye" : "file";
  } catch (e) {
    try { diagLog("story_envoi " + (e && e.message)); } catch (_) {}
    toast("Pas envoyé — réessaie.", "warning");
    return false;
  }
}

// Une grande icône qui éclot au centre de la story (j'aime, réaction).
function _storyEclosion(contenu) {
  try {
    var carte = document.getElementById("storyCard");
    if (!carte) return;
    var d = document.createElement("div");
    d.className = "story-eclosion";
    d.setAttribute("aria-hidden", "true");
    if (contenu === "coeur") d.innerHTML = STORY_COEUR_SVG; else d.textContent = contenu;
    carte.appendChild(d);
    setTimeout(function () { d.remove(); }, 900);
  } catch (e) {}
}

function storyBasculerJaime(s, nom, reel) {
  if (!s || !s.id || !state.user) return;
  // Sur un compte réel, le j'aime engage le compte : la porte AVANT de basculer
  // (sinon le cœur restait rouge et l'auteur n'était jamais prévenu).
  if (reel && !_storyAimee(s.id) && window.requireAuthentication && !requireAuthentication("message")) return;
  if (!Array.isArray(state.user.likedStories)) state.user.likedStories = [];
  var l = state.user.likedStories;
  var i = l.indexOf(s.id);
  var aime = i < 0;
  if (aime) { l.push(s.id); if (l.length > 600) state.user.likedStories = l.slice(-500); }
  else l.splice(i, 1);
  try { saveState(); } catch (e) {}
  var b = document.getElementById("storyLikeBtn");
  if (b) { b.classList.toggle("aimee", aime); b.setAttribute("aria-pressed", aime ? "true" : "false"); b.setAttribute("aria-label", aime ? "Je n'aime plus" : "J'aime"); }
  if (aime) {
    _storyEclosion("coeur");
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
    try { if (window.tel && tel.action) tel.action("story_like", { reel: !!reel }); } catch (_t) {}
  }
  if (!reel) return;
  // Table `story_likes` présente : le j'aime s'écrit EN BASE (l'auteur le voit
  // dans l'activité de sa story), aucun message. Refus = l'affichage revient.
  if (storyIxPossible(s)) {
    Promise.resolve(supaStoryAimer(s.id, aime)).then(function (r) {
      if (r && r.ok) return;
      if (r && r.absente) { if (aime) _storyPrevenirParMessage(s, nom); return; }
      _storyNoterJaimeLocal(s.id, !aime);
      var bb = document.getElementById("storyLikeBtn");
      if (bb) { bb.classList.toggle("aimee", !aime); bb.setAttribute("aria-pressed", !aime ? "true" : "false"); }
      toast("J'aime non enregistré — réessaie.", "warning");
    });
    return;
  }
  if (aime) _storyPrevenirParMessage(s, nom);
}

function _storyNoterJaimeLocal(id, oui) {
  if (!state.user) return;
  if (!Array.isArray(state.user.likedStories)) state.user.likedStories = [];
  var l = state.user.likedStories, i = l.indexOf(id);
  if (oui && i < 0) l.push(id);
  if (!oui && i > -1) l.splice(i, 1);
  try { saveState(); } catch (e) {}
}

// Repli sans table `story_likes` : l'auteur n'est prévenu qu'au PREMIER j'aime
// d'une story, par un message direct — défaire et refaire ne l'inonde pas.
function _storyPrevenirParMessage(s, nom) {
  if (!Array.isArray(state.user.storyLikesPrevenus)) state.user.storyLikesPrevenus = [];
  if (state.user.storyLikesPrevenus.indexOf(s.id) > -1 || window._storyLikeEnVol === s.id) return;
  window._storyLikeEnVol = s.id;
  var ex = _storyExtrait(s);
  // « Prévenu » n'est noté que si le message est parti (ou en file) : un envoi
  // refusé laisse le prochain j'aime retenter.
  Promise.resolve(_envoyerALAuteurStory(s, nom, "❤️ J'ai aimé ta story" + (ex ? " « " + ex + " »" : ""))).then(function (ok) {
    window._storyLikeEnVol = null;
    if (!ok) return;
    var lp = state.user.storyLikesPrevenus;
    if (lp.indexOf(s.id) < 0) lp.push(s.id);
    if (lp.length > 600) state.user.storyLikesPrevenus = lp.slice(-500);
    try { saveState(); } catch (e) {}
  });
}

function _storyAnnoncerEnvoi(verdict, phrase) {
  if (verdict === "envoye") toast(phrase, "success");
  else if (verdict === "file") toast("Hors ligne — ça partira au retour du réseau", "info");
}

function storyReagir(s, nom, emoji) {
  if (STORY_REACTIONS.indexOf(emoji) < 0) return;
  _storyEclosion(emoji);
  var ex = _storyExtrait(s);
  Promise.resolve(_envoyerALAuteurStory(s, nom, emoji + " Réaction à ta story" + (ex ? " « " + ex + " »" : ""))).then(function (ok) {
    if (ok) _storyAnnoncerEnvoi(ok, "Réaction envoyée à " + (nom || "l'auteur"));
  });
  try { if (window.tel && tel.action) tel.action("story_reaction", {}); } catch (_t) {}
}

function storyPartager(s, nom, mienne) {
  if (!s) return;
  // Pas de `_storyEnPause` : la feuille ouverte suffit à suspendre la lecture
  // (minuteur de playCurrentStory), et sa fermeture la relance d'elle-même.
  var rawUrl = (typeof lienPartageDe === "function") ? lienPartageDe("user", s.authorId) : location.origin + location.pathname + "#user-" + s.authorId;
  var url = rawUrl;
  try { if (window.tel && tel.shareLink) url = tel.shareLink(rawUrl, "profile", s.authorId, navigator.share ? "native" : "clipboard"); } catch (_t) {}
  var vignette = (s.media && s.mediaType !== "video") ? s.media : "";
  ouvrirFeuillePartage({
    quoi: "story", titre: mienne ? "Ma story" : ("Story de " + (nom || "ce profil")), auteur: nom || "", extrait: _storyExtrait(s), vignette: vignette, url: url,
    message: mienne ? "Regarde ma story sur PASSIO" : ("Regarde la story de " + (nom || "ce profil") + " sur PASSIO"),
    voit: "La personne qui reçoit le lien ouvre le profil dans PASSIO, avec ses stories du moment.",
    idEnvoyer: "_storyPartageEnvoyer",
  });
  try { if (window.tel && tel.action) tel.action("story_partage", {}); } catch (_t) {}
}

// ── Feuilles « Commentaires » et « Activité » (2026-11-14) ─────────────────
// Rendu DOM uniquement : nom, texte et photo d'autrui passent par textContent
// et avatarBg/safeUrl — jamais par innerHTML.
function _storyProfilAffiche(id, profs) {
  if (id && id === MY_UID) {
    var cp = (typeof currentProfile === "function" && currentProfile()) || {};
    // Ma photo de PROFIL vit dans `state.user.general.avatarPhoto` (miroir de
    // `profiles.avatar_url`) : `state.user.photoUrl` n'existe pas, et la feuille
    // « J'aime » montrait l'emoji de la passion active à la place de ma photo
    // (signalé par Benjamin le 2026-12-15). Repli sur la ligne serveur résolue.
    var g = (state.user && state.user.general) || {};
    var srv = (profs && profs[id]) || {};
    var maPhoto = g.avatarPhoto || srv.avatar_url || null;
    return { nom: cp.name || g.username || "Moi", emoji: cp.emoji || "✨", couleur: cp.color || "#7c3aed", photo: maPhoto };
  }
  var p = (profs && profs[id]) || {};
  var u = (typeof userById === "function" && userById(id)) || {};
  return { nom: p.username || u.name || "Passionné", emoji: p.emoji || u.profileEmoji || "✨", couleur: p.color || u.avatar || "#8b5cf6", photo: p.avatar_url || u.photoUrl || null };
}
function _storyAvatarEl(pr) {
  var a = document.createElement("div");
  a.className = "avatar sm story-feuille-avatar";
  try { a.style.background = pr.photo && typeof avatarBg === "function" ? avatarBg({ photoUrl: pr.photo, avatar: pr.couleur }) : pr.couleur; } catch (e) { a.style.background = pr.couleur; }
  if (!pr.photo) a.textContent = pr.emoji || "✨";
  return a;
}
function _storyLigneProfil(id, profs, droite) {
  var pr = _storyProfilAffiche(id, profs);
  var ligne = document.createElement("div");
  ligne.className = "story-feuille-ligne";
  ligne.appendChild(_storyAvatarEl(pr));
  var nomEl = document.createElement("button");
  nomEl.type = "button";
  nomEl.className = "story-feuille-nom";
  nomEl.textContent = pr.nom;
  nomEl.addEventListener("click", function () { try { closeModal(); closeStoryViewer({ versAutreEcran: true }); openUserProfile(id); } catch (e) {} });
  ligne.appendChild(nomEl);
  if (droite) ligne.appendChild(droite);
  return ligne;
}

function ouvrirCommentairesStory(s, nom) {
  if (!s) return;
  openModal('<div class="modal-handle"></div><div class="modal-title">Commentaires</div>'
    + '<div id="storyComList" class="story-com-list" aria-live="polite"><div class="story-com-vide">Chargement…</div></div>'
    + '<form id="storyComForm" class="story-com-form"><input id="storyComInput" class="story-com-input" type="text" maxlength="500" autocomplete="off" enterkeyhint="send" aria-label="Ajouter un commentaire" placeholder="Ajoute un commentaire…"><button type="submit" class="btn primary story-com-publier" id="storyComPublier">Publier</button></form>');
  var liste = document.getElementById("storyComList");
  var form = document.getElementById("storyComForm");
  var champ = document.getElementById("storyComInput");
  var bouton = document.getElementById("storyComPublier");
  if (!liste || !form || !champ) return;
  var storyAMoi = s.authorId === MY_UID;
  var commentaires = [];
  var profs = {};
  var peindre = function () {
    if (!document.body.contains(liste)) return;
    liste.innerHTML = "";
    if (!commentaires.length) {
      var vide = document.createElement("div");
      vide.className = "story-com-vide";
      vide.textContent = "Aucun commentaire pour l'instant. Sois le premier !";
      liste.appendChild(vide);
      return;
    }
    commentaires.forEach(function (c) {
      var bloc = document.createElement("div");
      bloc.className = "story-com-row";
      bloc.setAttribute("data-id", String(c.id));
      var pr = _storyProfilAffiche(c.authorId, profs);
      bloc.appendChild(_storyAvatarEl(pr));
      var corps = document.createElement("div");
      corps.className = "story-com-corps";
      var tete = document.createElement("div");
      tete.className = "story-com-tete";
      var n = document.createElement("b"); n.textContent = pr.nom;
      var h = document.createElement("span"); h.className = "story-com-heure"; h.textContent = fmtTime(c.at);
      tete.appendChild(n); tete.appendChild(h);
      var t = document.createElement("div"); t.className = "story-com-texte"; t.textContent = c.text;
      corps.appendChild(tete); corps.appendChild(t);
      bloc.appendChild(corps);
      if (c.authorId === MY_UID || storyAMoi) {
        var del = document.createElement("button");
        del.type = "button"; del.className = "story-com-suppr"; del.setAttribute("aria-label", "Supprimer ce commentaire"); del.textContent = "🗑";
        del.addEventListener("click", function () {
          del.disabled = true;
          Promise.resolve(supaStorySupprimerCommentaire(c.id)).then(function (ok) {
            if (!ok) { del.disabled = false; toast("Suppression impossible — réessaie.", "warning"); return; }
            commentaires = commentaires.filter(function (x) { return x.id !== c.id; });
            peindre();
          });
        });
        bloc.appendChild(del);
      }
      liste.appendChild(bloc);
    });
    liste.scrollTop = liste.scrollHeight;
  };
  Promise.resolve(supaStoryCommentaires(s.id)).then(function (r) {
    if (r && r.absente) {
      try { closeModal(); } catch (e) {}
      var champMsg = document.querySelector("#storyReplyBar .story-reply-input");
      if (champMsg) { toast("Commentaires publics bientôt disponibles — envoie un message à " + (nom || "l'auteur"), "info"); champMsg.focus(); }
      return;
    }
    if (!r || r.erreur) { liste.innerHTML = ""; var e = document.createElement("div"); e.className = "story-com-vide"; e.textContent = "Commentaires indisponibles — vérifie ta connexion."; liste.appendChild(e); return; }
    commentaires = r.liste;
    peindre();
    var ids = commentaires.map(function (c) { return c.authorId; }).filter(function (id) { return id !== MY_UID; });
    if (ids.length && typeof _resolveProfilesByIds === "function") {
      Promise.resolve(_resolveProfilesByIds(ids)).then(function (p) { profs = p || {}; peindre(); }).catch(function () {});
    }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var texte = champ.value.trim();
    if (!texte) { champ.focus(); return; }
    if (window.requireAuthentication && !requireAuthentication("message")) return;
    bouton.disabled = true;
    Promise.resolve(supaStoryCommenter(s.id, texte.slice(0, 500))).then(function (r) {
      bouton.disabled = false;
      if (!r || !r.ok) { toast(r && r.absente ? "Commentaires publics bientôt disponibles" : "Commentaire non publié — réessaie.", "warning"); return; }
      commentaires.push({ id: r.id, authorId: MY_UID, text: texte.slice(0, 500), at: r.at || Date.now() });
      champ.value = "";
      peindre();
      _storyMajPastilleCommentaires(commentaires.length);
      try { if (window.tel && tel.action) tel.action("story_commentaire", {}); } catch (_t) {}
    });
  });
  setTimeout(function () { try { champ.focus(); } catch (e) {} }, 250);
}
function _storyMajPastilleCommentaires(n) {
  var b = document.getElementById("storyCommentBtn");
  if (!b) return;
  var p = b.querySelector(".story-action-badge");
  if (!n) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement("span"); p.className = "story-action-badge"; b.appendChild(p); }
  p.textContent = n > 99 ? "99+" : String(n);
}

function ouvrirActiviteStory(s) {
  if (!s) return;
  openModal('<div class="modal-handle"></div><div class="modal-title">Activité de ta story</div>'
    + '<div id="storyActResume" class="story-act-resume">Chargement…</div>'
    + '<div id="storyActListe" class="story-com-list"></div>'
    + '<button type="button" class="btn secondary block" id="storyActCommentaires">💬 Voir les commentaires</button>');
  var resume = document.getElementById("storyActResume");
  var liste = document.getElementById("storyActListe");
  var voir = document.getElementById("storyActCommentaires");
  if (voir) voir.addEventListener("click", function () { ouvrirCommentairesStory(s, ""); });
  Promise.resolve(supaStoryActivite(s.id)).then(function (a) {
    if (!resume || !document.body.contains(resume)) return;
    if (!a || a.absente || a.erreur) { resume.textContent = a && a.absente ? "L'activité arrive bientôt." : "Activité indisponible — vérifie ta connexion."; return; }
    var aimeurs = new Set(a.jaime);
    resume.textContent = "👁 Vu par " + a.vues.length + "   ·   ❤️ " + a.jaime.length + " j'aime";
    var ids = a.vues.map(function (v) { return v.userId; });
    a.jaime.forEach(function (id) { if (ids.indexOf(id) < 0 && id !== MY_UID) ids.push(id); });
    var peindre = function (profs) {
      liste.innerHTML = "";
      if (!ids.length) { var v = document.createElement("div"); v.className = "story-com-vide"; v.textContent = "Personne ne l'a encore vue."; liste.appendChild(v); return; }
      // Ceux qui ont aimé d'abord (comme Instagram), puis l'ordre des vues.
      ids.slice().sort(function (x, y) { return (aimeurs.has(y) ? 1 : 0) - (aimeurs.has(x) ? 1 : 0); }).forEach(function (id) {
        var coeur = null;
        if (aimeurs.has(id)) { coeur = document.createElement("span"); coeur.className = "story-act-coeur"; coeur.textContent = "❤️"; coeur.setAttribute("aria-label", "a aimé"); }
        liste.appendChild(_storyLigneProfil(id, profs, coeur));
      });
    };
    peindre({});
    if (ids.length && typeof _resolveProfilesByIds === "function") {
      Promise.resolve(_resolveProfilesByIds(ids)).then(function (p) { if (document.body.contains(liste)) peindre(p || {}); }).catch(function () {});
    }
  });
}

function _barreReponseStory(s, nom, reel) {
  try {
    var sv = document.getElementById("storyViewer");
    if (!sv) return;
    ["storyActionsBar", "storyReplyBar", "storyReactions"].forEach(function (id) { var a = document.getElementById(id); if (a) a.remove(); });
    sv.classList.remove("story-ecrit");
    var bloque = typeof isBlocked === "function" && isBlocked(s.authorId);
    if (bloque) return;
    var mienne = !!s.authorId && (s.authorId === MY_UID || s.authorId === "me");
    var barre = document.createElement("div");
    barre.id = "storyActionsBar";
    barre.className = "story-actions-bar";
    ["pointerdown", "click", "touchstart"].forEach(function (t) { barre.addEventListener(t, function (e) { e.stopPropagation(); }); });

    if (reel && !mienne) {
      var form = document.createElement("form");
      form.id = "storyReplyBar";
      form.className = "story-reply-bar";
      var champ = document.createElement("input");
      champ.type = "text";
      champ.maxLength = 500;
      champ.className = "story-reply-input";
      champ.placeholder = "Envoyer un message à " + (nom || "cette personne") + "…";
      champ.setAttribute("aria-label", "Envoyer un message à " + (nom || "cette personne"));
      champ.setAttribute("enterkeyhint", "send");
      champ.setAttribute("autocomplete", "off");
      var envoyer = document.createElement("button");
      envoyer.type = "submit";
      envoyer.className = "story-reply-send";
      envoyer.textContent = "Envoyer";
      form.appendChild(champ);
      form.appendChild(envoyer);
      barre.appendChild(form);

      // Réactions rapides : visibles le champ en main (comme Instagram).
      var rangee = document.createElement("div");
      rangee.id = "storyReactions";
      rangee.className = "story-reactions";
      rangee.setAttribute("role", "group");
      rangee.setAttribute("aria-label", "Réactions rapides");
      STORY_REACTIONS.forEach(function (emo) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "story-reaction-btn";
        b.textContent = emo;
        b.setAttribute("aria-label", "Réagir " + emo);
        // `pointerdown` + preventDefault : le champ garde le focus, la rangée
        // ne disparaît pas avant que le toucher ne soit compté.
        b.addEventListener("pointerdown", function (e) { e.preventDefault(); });
        b.addEventListener("click", function (e) {
          e.preventDefault(); e.stopPropagation();
          storyReagir(s, nom, emo);
          try { champ.blur(); } catch (_) {}
        });
        rangee.appendChild(b);
      });
      ["pointerdown", "click", "touchstart"].forEach(function (t) { rangee.addEventListener(t, function (e) { e.stopPropagation(); }); });
      sv.appendChild(rangee);

      var ecrit = function (oui) { sv.classList.toggle("story-ecrit", !!oui); };
      champ.addEventListener("focus", function () { window._storyEnPause = true; ecrit(true); });
      champ.addEventListener("input", function () { window._storyEnPause = true; form.classList.toggle("a-du-texte", !!champ.value.trim()); });
      champ.addEventListener("blur", function () {
        setTimeout(function () { if (document.activeElement !== champ) { ecrit(false); if (!champ.value.trim()) window._storyEnPause = false; } }, 120);
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var texte = champ.value.trim();
        if (!texte) { champ.focus(); return; }
        var ex = _storyExtrait(s);
        var message = "↩️ Ta story" + (ex ? " « " + ex + " »" : "") + "\n" + texte;
        envoyer.disabled = true;
        Promise.resolve(_envoyerALAuteurStory(s, nom, message)).then(function (ok) {
          envoyer.disabled = false;
          if (!ok) return;
          champ.value = "";
          form.classList.remove("a-du-texte");
          try { champ.blur(); } catch (_) {}
          ecrit(false);
          window._storyEnPause = false;
          _storyAnnoncerEnvoi(ok, "Message envoyé à " + (nom || "l'auteur"));
        });
        try { if (window.tel && tel.action) tel.action("story_reponse", {}); } catch (_t) {}
      });
    } else if (mienne) {
      // « Activité » (comme Instagram) : qui a vu, qui a aimé — ma story RÉELLE seulement.
      if (storyIxPossible(s)) {
        var activite = document.createElement("button");
        activite.type = "button";
        activite.id = "storyActiviteBtn";
        activite.className = "story-activite-btn";
        activite.textContent = "👁 Activité";
        activite.addEventListener("click", function () { ouvrirActiviteStory(s); });
        barre.appendChild(activite);
        Promise.resolve(supaStoryActivite(s.id)).then(function (a) {
          if (!a || !a.vues || !document.body.contains(activite)) return;
          activite.textContent = "👁 " + a.vues.length + (a.jaime.length ? "  ❤️ " + a.jaime.length : "");
          activite.setAttribute("aria-label", "Activité : " + a.vues.length + " vue(s), " + a.jaime.length + " j'aime");
        });
      }
      var nouvelle = document.createElement("button");
      nouvelle.type = "button";
      nouvelle.id = "storyNouvelleBtn";
      nouvelle.className = "story-nouvelle-btn";
      nouvelle.textContent = storyIxPossible(s) ? "＋" : "＋ Nouvelle story";
      nouvelle.setAttribute("aria-label", "Nouvelle story");
      if (storyIxPossible(s)) nouvelle.classList.add("compacte");
      nouvelle.addEventListener("click", function () { closeStoryViewer({ versAutreEcran: true }); try { openStudioAsStory(); } catch (_) {} });
      barre.appendChild(nouvelle);
    } else {
      var espace = document.createElement("div");
      espace.className = "story-actions-espace";
      barre.appendChild(espace);
    }

    // 💬 Commenter : les commentaires PUBLICS de la story (feuille), visibles
    // de tous ceux qui voient la story — table `story_comments`. Tant que la
    // migration n'est pas appliquée, ou sur une story d'exemple : le champ
    // « Envoyer un message » (fil direct de l'auteur).
    if (storyIxPossible(s) || !mienne) {
      var bulle = document.createElement("button");
      bulle.type = "button";
      bulle.id = "storyCommentBtn";
      bulle.className = "story-action-btn story-comment-btn";
      bulle.setAttribute("aria-label", "Commentaires");
      bulle.innerHTML = STORY_BULLE_SVG;
      bulle.addEventListener("click", function () {
        if (storyIxPossible(s)) { ouvrirCommentairesStory(s, nom); return; }
        var champCom = document.querySelector("#storyReplyBar .story-reply-input");
        if (champCom) { champCom.focus(); return; }
        toast("Story d'exemple — commente la story d'un vrai membre", "info");
      });
      barre.appendChild(bulle);
      if (storyIxPossible(s)) {
        Promise.resolve(supaStoryNbCommentaires(s.id)).then(function (n) {
          if (!n || !document.body.contains(bulle)) return;
          var pastille = document.createElement("span");
          pastille.className = "story-action-badge";
          pastille.textContent = n > 99 ? "99+" : String(n);
          bulle.appendChild(pastille);
          bulle.setAttribute("aria-label", "Commentaires (" + n + ")");
        });
      }
    }
    if (!mienne) {
      var coeur = document.createElement("button");
      coeur.type = "button";
      coeur.id = "storyLikeBtn";
      coeur.className = "story-action-btn story-like-btn" + (_storyAimee(s.id) ? " aimee" : "");
      coeur.setAttribute("aria-pressed", _storyAimee(s.id) ? "true" : "false");
      coeur.setAttribute("aria-label", _storyAimee(s.id) ? "Je n'aime plus" : "J'aime");
      coeur.innerHTML = STORY_COEUR_SVG;
      coeur.addEventListener("click", function () { storyBasculerJaime(s, nom, reel && !mienne); });
      barre.appendChild(coeur);
      // Le cœur dit l'état EN BASE (un autre appareil a pu aimer ou défaire).
      if (storyIxPossible(s)) {
        Promise.resolve(supaStoryMesJaime([s.id])).then(function (ids) {
          if (!Array.isArray(ids) || !document.body.contains(coeur)) return;
          var oui = ids.indexOf(String(s.id)) > -1;
          _storyNoterJaimeLocal(s.id, oui);
          coeur.classList.toggle("aimee", oui);
          coeur.setAttribute("aria-pressed", oui ? "true" : "false");
          coeur.setAttribute("aria-label", oui ? "Je n'aime plus" : "J'aime");
        });
      }
    }
    var partage = document.createElement("button");
    partage.type = "button";
    partage.id = "storyShareBtn";
    partage.className = "story-action-btn story-share-btn";
    partage.setAttribute("aria-label", "Partager");
    partage.innerHTML = STORY_PARTAGE_SVG;
    partage.addEventListener("click", function () { storyPartager(s, nom, mienne); });
    barre.appendChild(partage);
    sv.appendChild(barre);
  } catch (e) { try { diagLog("story_barre " + (e && e.message)); } catch (_) {} }
}

// Préchargement de l'image de la story SUIVANTE : l'enchaînement ne montre
// plus un fond vide le temps du téléchargement. Une seule à la fois ; les
// vidéos ne sont pas préchargées (données mobiles).
function _storyPrecharger() {
  try {
    var g = storyGroups[storyGroupIdx];
    var suiv = g && g.stories[storyItemIdx + 1];
    if (!suiv) {
      var gi = _groupeStoryVoisin(storyGroupIdx, +1);
      suiv = gi > -1 && storyGroups[gi] ? storyGroups[gi].stories[0] : null;
    }
    if (!suiv || !suiv.media || suiv.mediaType === "video") return;
    var src = passioMediaProteges.route(String(suiv.media),{type:"stories",id:suiv.id});
    if (window._storyPrecharge === src || /^(javascript|data:text)/i.test(src)) return;
    window._storyPrecharge = src;
    if(passioMediaProteges.local(src))return; // Pas de prefetch prive detache du DOM/client vivant.
    var im = new Image();
    im.decoding = "async";
    im.src = src;
  } catch (e) {}
}

// Passer à l'auteur suivant / précédent d'un geste (balayage horizontal).
function storyGroupeVoisin(sens) {
  clearInterval(storyTimer);
  var gi = _groupeStoryVoisin(storyGroupIdx, sens);
  if (gi < 0) { closeStoryViewer(); return; }
  storyGroupIdx = gi;
  var g = storyGroups[gi];
  var seen = (state.user && state.user.seenStories) || [];
  var ii = sens > 0 && g ? g.stories.findIndex(function (x) { return seen.indexOf(x.id) < 0; }) : 0;
  storyItemIdx = ii < 0 ? 0 : ii;
  playCurrentStory();
}

function closeStoryViewer(options) {
  clearInterval(storyTimer);
  try { _storyMusiqueArreter(); } catch (e) {}
  const sv = $("#storyViewer");
  const etaitOuvert = !!(sv && sv.classList.contains("active"));
  if (sv) sv.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  if (sv) sv.classList.remove("active", "story-ecrit", "story-maintenu");
  try { var _c = document.getElementById("storyCard"); if (_c) { _c.style.transform = ""; _c.style.opacity = ""; } } catch (e) {}
  window._storyEnPause = false;
  window._storyClicIgnore = false;
  renderStories();
  // Reprend l'entrée posée à l'ouverture (cf. releaseOverlayHistory, app-02) :
  // sans cela, chaque story consultée mangeait un appui sur « retour ».
  if (etaitOuvert) {
    releaseOverlayHistory();
    if (!(options && options.versAutreEcran) && window.PassioFirstRun) window.PassioFirstRun.apresLectureStory();
  }
  try { _storyUneApresFermeture(options); } catch (e) {}
}

