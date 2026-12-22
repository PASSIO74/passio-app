// ══════════════════════════════════════════════════════════════════════════
// LA STORY DE LA RENCONTRE  (2026-12-16 — « faire venir du monde »)
// ──────────────────────────────────────────────────────────────────────────
// Benjamin : « Quand je crée un événement il faut pouvoir le partager où on
// veut, en story par exemple ! S'il reste 4 places et que je veux faire la
// promotion pour faire venir du monde, il faut pouvoir le montrer et le
// partager où on veut. »
//
// Une activité donne, en un toucher, une IMAGE au format story (1080 × 1920,
// 9:16 — Instagram, WhatsApp Statut, Facebook, Snapchat, TikTok) : passion,
// titre, date, lieu, prix, un BADGE qui dit les places qui restent
// (« 🔥 Plus que 4 places ! ») et un QR code + le lien qui ouvrent l'activité.
// Depuis la fenêtre :
//   · « Partager en story »   → feuille de partage du téléphone (image seule :
//                               avec un texte, Instagram disparaît de la liste
//                               sur plusieurs Android) ;
//   · « Ma story PASSIO »     → l'éditeur de story s'ouvre avec l'image ET le
//                               sticker 📍 Activité (un toucher ouvre la fiche) ;
//   · « Enregistrer l'image » → pour la poster plus tard, n'importe où ;
//   · « Copier le lien »      → à coller dans le sticker « Lien » d'Instagram ;
//   · « Envoyer le message »  → texte de promo (places comprises) + lien.
//
// Portes : le bouton « Partager en story » de la feuille de partage d'une
// activité (`shareEvent`, app-07 → `ouvrirFeuillePartage`, app-02), pour TOUT
// le monde ; et, pour l'organisateur, « 📣 Faire la promo en story » dans la
// fiche, juste AVANT le QR d'accueil (`data-orga-qr`) — l'affiche A4 garde sa
// place juste après (verrou `affiche-rencontre.spec.js` ①).
//
// ⚠️ L'IMAGE EST UN DESSIN, PAS DU HTML : titre, lieu, passion viennent de
// l'organisateur — ils sont dessinés sur un canevas, jamais injectés dans le
// DOM (seul le titre touche la page, par `escapeHtml`).
// ⚠️ LE PRIX PASSE PAR `fmtEventPrice` (ADR-009).
// ⚠️ « INCONNU » N'EST PAS « ZÉRO » : sans compte, la base ne rend pas le
// nombre d'inscrits (`_inscritsInconnus`, app-07) — on ne dessine alors AUCUN
// badge de places plutôt qu'un « 12 places restantes » inventé.
// ⚠️ LA PHOTO DE COUVERTURE est un média d'un autre domaine : chargée en
// `crossOrigin`, et si le canevas est « teinté » (export refusé), l'image est
// redessinée SANS photo — jamais d'échec à cause d'un fond.
// ⚠️ LE PARTAGE PART DU CLIC : le lien suivi est créé à l'ouverture
// (`tel.linkCreate`), le partage n'est compté (`tel.linkShare`) qu'au toucher
// d'un bouton qui partage vraiment.
//
// Coupures : `window.PASSIO_STORY_RENCONTRE = false` ou
// `localStorage.passio_story_rencontre = "0"` — boutons retirés, rien d'autre
// ne change. Verrou : `tests/e2e/story-rencontre.spec.js`.
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var VERSION = "story_rencontre_v1";
  var LARGEUR = 1080, HAUTEUR = 1920;
  var MARGE = 90;
  var VIOLET = "#6D32F4", VIOLET_SOMBRE = "#1d0b47", CORAIL = "#f97316";
  var POLICE = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  var ID_STICKER = /^[A-Za-z0-9_-]{1,80}$/;

  function actif() {
    try { if (window.PASSIO_STORY_RENCONTRE === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_story_rencontre") === "0") return false; } catch (e) {}
    return true;
  }

  // Tout échec est audible, et strictement TECHNIQUE (ni titre, ni lieu).
  function fail(ou, err) {
    var msg = "story rencontre (" + ou + ") : " + ((err && err.message) || err || "?");
    if (window.console && console.error) console.error("[story-rencontre] " + ou + " :", err);
    try { if (typeof diagLog === "function") diagLog(msg); } catch (e) {}
    try {
      if (window.tel && window.tel.error) {
        window.tel.error(err instanceof Error ? err : new Error(msg),
          { action: "story_rencontre", meta: { v: VERSION, step: String(ou) } });
      }
    } catch (e) {}
  }

  function trouver(id) {
    try {
      var ev = (typeof _findCanonicalEvent === "function") ? _findCanonicalEvent(id) : null;
      if (!ev && typeof allEvents === "function") {
        ev = allEvents().find(function (e) { return e && e.id === id; }) || null;
      }
      return ev || null;
    } catch (e) { fail("trouver", e); return null; }
  }

  // ── Les places ─────────────────────────────────────────────────────────
  // { n, texte, court } ou null quand il n'y a rien d'honnête à dire
  // (places illimitées, nombre d'inscrits inconnu, activité passée/annulée).
  function places(ev) {
    try {
      if (!ev || !(Number(ev.maxAttendees) > 0)) return null;
      if (ev.status === "cancelled") return null;
      // Une activité PASSÉE n'a plus de places à vendre (contre-revue PR #1273).
      var quand = Number(ev.date);
      if (isFinite(quand) && quand > 0 && quand < Date.now()) return null;
      if (typeof _inscritsInconnus === "function" && _inscritsInconnus(ev)) return null;
      var n = (typeof _eventSpotsLeft === "function") ? _eventSpotsLeft(ev) : null;
      if (n === null || n === undefined || !isFinite(n)) return null;
      if (n <= 0) return { n: 0, texte: "Complet · liste d'attente", court: "C'est complet, mais la liste d'attente est ouverte" };
      if (n === 1) return { n: 1, texte: "🔥 Dernière place !", court: "🔥 Dernière place !" };
      if (n <= 10) return { n: n, texte: "🔥 Plus que " + n + " places !", court: "🔥 Plus que " + n + " places !" };
      return { n: n, texte: n + " places disponibles", court: n + " places disponibles" };
    } catch (e) { fail("places", e); return null; }
  }

  // Le message de promo, places comprises — lu aussi par `shareEvent` (app-07).
  function messagePromo(ev) {
    if (!ev) return "";
    var p = places(ev);
    var d = texteDate(ev);
    var lieu = window.PassioVisio ? PassioVisio.lieuPhrase(ev) : (ev.city ? " à " + ev.city : "");
    var tete = p && p.n > 0 && p.n <= 10 ? p.court + " " : "";
    return tete + (ev.title || "Une activité") + (d ? ", " + d.toLowerCase() : "") + lieu
      + ". Inscris-toi sur PASSIO 👇";
  }

  // ── Le lien (QR + texte) ───────────────────────────────────────────────
  function qrAccepte(texte) {
    try { qrEncode(texte); return true; }
    catch (e) {
      if (!/trop long/i.test(String((e && e.message) || ""))) fail("qrEncode", e);
      return false;
    }
  }
  function compacter(u) {
    try { return (typeof compacterLienPartage === "function") ? compacterLienPartage(u) : u; } catch (e) { return u; }
  }
  // { url (suivie, à diffuser), base (sans suivi, écrite en clair), lien (id de suivi|null), qr (url|null) }
  function lienStory(ev) {
    var brut = (typeof lienPartageDe === "function")
      ? lienPartageDe("event", ev.id)
      : location.origin + location.pathname + "#irl-event-" + encodeURIComponent(ev.id);
    var base = brut.replace(/([?&])inv=[^&#]*&?/, "$1").replace(/[?&](#|$)/, "$1");
    var lk = null, url = brut;
    try {
      if (window.tel && typeof tel.linkCreate === "function" && typeof tel.tagUrl === "function") {
        lk = tel.linkCreate("event", ev.id);
        url = tel.tagUrl(brut, lk);
      }
    } catch (e) { fail("linkCreate", e); lk = null; url = brut; }
    url = compacter(url);
    var qr = null;
    if (typeof qrEncode === "function") {
      var cands = [url, compacter(base)];
      for (var i = 0; i < cands.length; i++) if (qrAccepte(cands[i])) { qr = cands[i]; break; }
    }
    return { url: url, base: base, lien: lk, qr: qr };
  }

  // ── Les textes ─────────────────────────────────────────────────────────
  function majuscule(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function texteDate(ev) {
    try {
      var d = new Date(Number(ev.date) || ev.date);
      if (!isFinite(d.getTime())) return "";
      var jour = majuscule(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
      var heure = "";
      try { heure = (typeof _eventTimeLabel === "function") ? _eventTimeLabel(ev) : ""; } catch (e) { heure = ""; }
      if (!heure && typeof fmtEventDate === "function") heure = fmtEventDate(ev.date).time || "";
      return jour + (heure ? " · " + heure : "");
    } catch (e) { fail("date", e); return ""; }
  }
  function textePassion(ev) {
    try {
      var p = (ev.passion && typeof passionById === "function") ? passionById(ev.passion) : null;
      var connue = !!(p && p.id);
      var emoji = (connue && p.emoji) || ev.emoji || "";
      return (emoji ? emoji + " " : "") + ((connue && p.label) || "Rencontre");
    } catch (e) { return "Rencontre"; }
  }
  function texteLieu(ev) {
    return [ev.venue, ev.city].map(function (x) { return String(x || "").trim(); }).filter(Boolean).join(" · ");
  }
  function textePrix(ev) {
    return (typeof fmtEventPrice === "function") ? fmtEventPrice(ev.price) : "Gratuit";
  }

  // Lignes qui tiennent dans `largeur`, au plus `max`, « … » si ça déborde ;
  // un mot plus long que la ligne est coupé.
  function lignes(ctx, texte, largeur, max) {
    var mots = String(texte || "").split(/\s+/).filter(Boolean);
    var tient = function (s) { return ctx.measureText(s).width <= largeur; };
    var out = [], cur = "", i = 0, reste = false;
    while (i < mots.length) {
      var essai = cur ? cur + " " + mots[i] : mots[i];
      if (tient(essai)) { cur = essai; i++; continue; }
      if (cur) { out.push(cur); cur = ""; if (out.length >= max) { reste = true; break; } continue; }
      var mot = mots[i], k = mot.length - 1;
      while (k > 1 && !tient(mot.slice(0, k))) k--;
      if (k < 1) k = 1;
      out.push(mot.slice(0, k)); mots[i] = mot.slice(k); if (!mots[i]) i++;
      if (out.length >= max) { reste = i < mots.length; break; }
    }
    if (cur) { if (out.length < max) out.push(cur); else reste = true; }
    if (reste && out.length) {
      var der = out[out.length - 1];
      while (der.length > 1 && !tient(der + "…")) der = der.slice(0, -1);
      out[out.length - 1] = der.replace(/\s+$/, "") + "…";
    }
    return out;
  }
  function arrondi(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  // ── La photo de couverture (facultative) ───────────────────────────────
  function chargerCouverture(ev) {
    return new Promise(function (ok) {
      try {
        var brute = ev && typeof ev.coverUrl === "string" ? ev.coverUrl : "";
        if (!/^https?:/.test(brute)) { ok(null); return; }
        var url = (typeof urlMediaDirecte === "function") ? urlMediaDirecte(brute) : brute;
        // Un média PROTÉGÉ (seau privé, lu par `data-pj`) ne se dessine pas : fond uni.
        try {
          if (window.passioMediaProteges && typeof passioMediaProteges.attributImage === "function"
            && passioMediaProteges.attributImage(url) !== "src") { ok(null); return; }
        } catch (e) {}
        var img = new Image(), fini = false;
        var sortir = function (v) { if (!fini) { fini = true; ok(v); } };
        img.crossOrigin = "anonymous";
        img.onload = function () { sortir(img.naturalWidth ? img : null); };
        img.onerror = function () { sortir(null); };
        setTimeout(function () { sortir(null); }, 3500);
        img.src = url;
      } catch (e) { fail("couverture", e); ok(null); }
    });
  }

  // ── Le dessin ──────────────────────────────────────────────────────────
  var _geometrie = null;
  function dessiner(ev, lien, photo) {
    var c = document.createElement("canvas");
    c.width = LARGEUR; c.height = HAUTEUR;
    var ctx = c.getContext("2d");
    if (!ctx) throw new Error("canevas 2D indisponible");
    ctx.textBaseline = "alphabetic";

    // Fond : dégradé violet ; la photo par-dessus, voilée pour la lisibilité.
    var g = ctx.createLinearGradient(0, 0, LARGEUR * 0.4, HAUTEUR);
    g.addColorStop(0, VIOLET); g.addColorStop(0.55, "#3b1597"); g.addColorStop(1, VIOLET_SOMBRE);
    ctx.fillStyle = g; ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    if (photo) {
      var ech = Math.max(LARGEUR / photo.naturalWidth, HAUTEUR / photo.naturalHeight);
      var w = photo.naturalWidth * ech, h = photo.naturalHeight * ech;
      ctx.drawImage(photo, (LARGEUR - w) / 2, (HAUTEUR - h) / 2, w, h);
      var voile = ctx.createLinearGradient(0, 0, 0, HAUTEUR);
      voile.addColorStop(0, "rgba(29,11,71,0.55)"); voile.addColorStop(0.45, "rgba(29,11,71,0.72)");
      voile.addColorStop(1, "rgba(18,6,45,0.94)");
      ctx.fillStyle = voile; ctx.fillRect(0, 0, LARGEUR, HAUTEUR);
    }
    var largeurTexte = LARGEUR - 2 * MARGE;

    // En-tête (sous la zone de l'interface d'Instagram, ~200 px).
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 60px " + POLICE;
    ctx.fillText("PASSIO", MARGE, 250);
    ctx.font = "600 42px " + POLICE;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillText(lignes(ctx, textePassion(ev), largeurTexte, 1)[0] || "", MARGE, 322);

    var y = 520;
    // Le badge des places.
    var p = places(ev);
    if (p) {
      ctx.font = "800 60px " + POLICE;
      var tb = lignes(ctx, p.texte, largeurTexte - 80, 1)[0] || p.texte;
      var lb = ctx.measureText(tb).width + 80, hb = 112;
      ctx.fillStyle = p.n === 0 ? "rgba(255,255,255,0.18)" : CORAIL;
      arrondi(ctx, MARGE, y, lb, hb, hb / 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tb, MARGE + 40, y + 78);
      y += hb + 120;
    } else {
      y += 60;
    }

    // Le titre.
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 92px " + POLICE;
    var titre = lignes(ctx, ev.title || "Rencontre", largeurTexte, 3);
    titre.forEach(function (l, i) { ctx.fillText(l, MARGE, y + i * 104); });
    y += (titre.length - 1) * 104 + 110;

    // Détails.
    ctx.font = "700 50px " + POLICE;
    var d = texteDate(ev);
    if (d) { ctx.fillText(lignes(ctx, d, largeurTexte, 1)[0], MARGE, y); y += 80; }
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "500 44px " + POLICE;
    var lieu = texteLieu(ev);
    if (lieu) { ctx.fillText(lignes(ctx, "📍 " + lieu, largeurTexte, 1)[0], MARGE, y); y += 74; }
    ctx.font = "600 44px " + POLICE;
    ctx.fillText(lignes(ctx, "🎟️ " + textePrix(ev), largeurTexte, 1)[0], MARGE, y);

    // La carte d'inscription, en bas (au-dessus de la barre « Envoyer » d'Instagram).
    var cx = MARGE, cw = LARGEUR - 2 * MARGE, ch = 330, cy = HAUTEUR - 250 - ch;
    ctx.fillStyle = "#ffffff";
    arrondi(ctx, cx, cy, cw, ch, 44); ctx.fill();
    var tx = cx + 50, tw = cw - 100;
    _geometrie = null;
    if (lien.qr) {
      var q = qrEncode(lien.qr);
      var zone = q.size + 8;
      var cellule = Math.max(3, Math.floor((ch - 50) / zone));
      var cote = cellule * zone;
      var qx = cx + 25, qy = cy + Math.round((ch - cote) / 2);
      _geometrie = { url: lien.qr, qx: qx, qy: qy, cellule: cellule, taille: q.size };
      ctx.fillStyle = "#000000";
      for (var r = 0; r < q.size; r++) {
        for (var k = 0; k < q.size; k++) {
          if (q.modules[r][k]) ctx.fillRect(qx + (k + 4) * cellule, qy + (r + 4) * cellule, cellule, cellule);
        }
      }
      tx = qx + cote + 20; tw = cx + cw - 40 - tx;
    }
    ctx.fillStyle = VIOLET;
    ctx.font = "800 50px " + POLICE;
    var appel = p && p.n === 0 ? "Liste d'attente" : "Inscris-toi !";
    ctx.fillText(lignes(ctx, appel, tw, 1)[0], tx, cy + 120);
    ctx.fillStyle = "#4b4362";
    ctx.font = "500 32px " + POLICE;
    var aide = lignes(ctx, lien.qr ? "Scanne le code ou touche le lien" : "Touche le lien", tw, 2);
    aide.forEach(function (l, i) { ctx.fillText(l, tx, cy + 178 + i * 42); });
    ctx.fillStyle = "#1b1530";
    ctx.font = "600 28px " + POLICE;
    var clair = String(lien.base || "").replace(/^https?:\/\//, "");
    ctx.fillText(lignes(ctx, clair, tw, 1)[0] || "", tx, cy + 178 + aide.length * 42 + 30);
    return c;
  }

  function enBlob(c, type, q) {
    return new Promise(function (ok, ko) {
      try { c.toBlob(function (b) { b ? ok(b) : ko(new Error("image vide")); }, type, q); }
      catch (e) { ko(e); }
    });
  }

  // Dessine, avec la photo si possible ; un canevas teinté (SecurityError)
  // repart SANS photo — l'image est rendue quoi qu'il arrive.
  async function produire(ev, lien) {
    var photo = await chargerCouverture(ev);
    var c = dessiner(ev, lien, photo);
    try { return { canvas: c, blob: await enBlob(c, "image/png") }; }
    catch (e) {
      if (!photo) throw e;
      c = dessiner(ev, lien, null);
      return { canvas: c, blob: await enBlob(c, "image/png") };
    }
  }

  function nomFichier(ev) {
    var s = String(ev.title || "activite").toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    return "story-passio-" + (s || "activite") + ".png";
  }

  function signaler(lien, canal) {
    try { if (lien && window.tel && typeof tel.linkShare === "function") tel.linkShare(lien, canal); }
    catch (e) { fail("linkShare", e); }
  }

  function quandSticker(ev) {
    try { if (typeof _meQuandEvenement === "function") return String(_meQuandEvenement(ev) || "").slice(0, 40); } catch (e) {}
    return texteDate(ev).slice(0, 40);
  }

  // Ouvre l'éditeur de story PASSIO avec l'image et le sticker 📍 Activité.
  function versMaStory(ev, canvas, lien) {
    try {
      if (typeof meOpen !== "function" || typeof meSetMedia !== "function") throw new Error("éditeur de story absent");
      var donnees = canvas.toDataURL("image/jpeg", 0.88);
      try { closeModal(); } catch (e) {}
      meOpen("story");
      var ed = document.getElementById("mediaEditor");
      if (!ed || !ed.classList.contains("open")) {
        // Visiteur : la porte d'inscription a normalement pris la main ; sinon, on le dit.
        if (!document.querySelector(".modal.open, .modal-overlay.open, #authModal.open") && typeof toast === "function")
          toast("Connecte-toi pour publier dans ta story PASSIO.");
        return false;
      }
      meSetMedia(donnees, "photo");
      if (ID_STICKER.test(String(ev.id || "")) && typeof meAddOverlay === "function") {
        meAddOverlay({ type: "evenement", eid: String(ev.id), titre: String(ev.title || "Activité").slice(0, 80),
          quand: quandSticker(ev), x: 50, y: 22 });
      }
      signaler(lien.lien, "story_passio");
      return true;
    } catch (e) {
      fail("ma_story", e);
      if (typeof toast === "function") toast("La story n'a pas pu s'ouvrir — enregistre l'image et publie-la depuis Story.", "warning");
      return false;
    }
  }

  // ── La fenêtre ─────────────────────────────────────────────────────────
  var _urlObjet = null;
  function libererApercu() {
    if (_urlObjet) { try { URL.revokeObjectURL(_urlObjet); } catch (e) {} _urlObjet = null; }
  }

  async function ouvrir(id) {
    if (!actif()) return false;
    try {
      var ev = trouver(id);
      if (!ev) { if (typeof toast === "function") toast("Activité introuvable."); return false; }
      var lien = lienStory(ev);
      var r = await produire(ev, lien);
      libererApercu();
      _urlObjet = URL.createObjectURL(r.blob);
      var fichier = null;
      try { fichier = new File([r.blob], nomFichier(ev), { type: "image/png" }); } catch (e) { fichier = null; }
      var peutPartager = false;
      try { peutPartager = !!(fichier && navigator.share && navigator.canShare && navigator.canShare({ files: [fichier] })); }
      catch (e) { peutPartager = false; }
      var p = places(ev);

      openModal('<div class="modal-handle"></div>'
        + '<div class="modal-title">📣 Faire la promo</div>'
        + '<div class="story-rencontre-sous">' + escapeHtml(ev.title || "")
        + (p ? ' · <b>' + escapeHtml(p.texte) + '</b>' : "") + '</div>'
        + '<img class="story-rencontre-apercu" id="storyRencontreApercu" alt="Image story de l\'activité" src="'
        + escapeHtml(_urlObjet) + '"/>'
        + '<div class="story-rencontre-aide">Partage-la en story sur Instagram, WhatsApp, Facebook… '
        + 'Sur Instagram, ajoute le sticker « Lien » et colle le lien : on s\'inscrit en un toucher.</div>'
        + (peutPartager
          ? '<button type="button" class="btn primary block story-rencontre-btn" id="storyRencontrePartager" data-tel="story_rencontre_partager">Partager en story</button>'
          : "")
        + '<button type="button" class="btn ' + (peutPartager ? "secondary" : "primary") + ' block story-rencontre-btn" id="storyRencontreMaStory" data-tel="story_rencontre_passio">Publier dans ma story PASSIO</button>'
        + '<div class="story-rencontre-rangee">'
        +   '<a class="btn secondary story-rencontre-btn" id="storyRencontreEnregistrer" data-tel="story_rencontre_enregistrer" href="'
        +     escapeHtml(_urlObjet) + '" download="' + escapeHtml(nomFichier(ev)) + '">Enregistrer</a>'
        +   '<button type="button" class="btn secondary story-rencontre-btn" id="storyRencontreCopier" data-tel="story_rencontre_copier">Copier le lien</button>'
        + '</div>'
        + '<button type="button" class="btn ghost block story-rencontre-btn" id="storyRencontreMessage" data-tel="story_rencontre_message">Envoyer le message de promo</button>');

      var brancher = function (bid, fn) { var b = document.getElementById(bid); if (b) b.addEventListener("click", fn); };
      // ⚠️ SYNCHRONE dans le clic : sur iOS un `await` avant `navigator.share` consomme l'activation.
      brancher("storyRencontrePartager", function () {
        try {
          navigator.share({ files: [fichier], title: ev.title || "Activité PASSIO" })
            .then(function () { signaler(lien.lien, "story_image"); })
            .catch(function (e) { if (!e || e.name !== "AbortError") { fail("share", e); if (typeof toast === "function") toast("Partage impossible ici — enregistre l'image.", "warning"); } });
        } catch (e) { fail("share", e); }
      });
      brancher("storyRencontreMaStory", function () { versMaStory(ev, r.canvas, lien); });
      brancher("storyRencontreEnregistrer", function () { signaler(lien.lien, "story_enregistrer"); });
      brancher("storyRencontreCopier", function () {
        var fini = function () { signaler(lien.lien, "story_copie"); if (typeof toast === "function") toast("Lien copié — colle-le dans le sticker « Lien »"); };
        var repli = function () { if (typeof montrerLienACopier === "function") montrerLienACopier(lien.url); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(lien.url)).then(fini, repli);
          else repli();
        } catch (e) { repli(); }
      });
      brancher("storyRencontreMessage", function () {
        if (typeof partagerOuCopier === "function") {
          partagerOuCopier({ title: ev.title || "PASSIO", text: messagePromo(ev), url: lien.url }, "Message et lien copiés");
          signaler(lien.lien, "story_message");
        }
      });
      return true;
    } catch (e) {
      fail("ouvrir", e);
      if (typeof toast === "function") toast("L'image n'a pas pu être créée — réessaie dans un instant.", "warning");
      return false;
    }
  }

  // ── La porte de l'organisateur, dans la fiche ──────────────────────────
  // Posée juste AVANT le QR d'accueil (`data-orga-qr`, présent pour qui gère
  // l'activité, à venir et non annulée). La fiche est repeinte en entier :
  // on repose après chaque repeinte, sans doublon (cherché dans TOUTE la fiche).
  function poser() {
    if (!actif()) return;
    try {
      var portes = document.querySelectorAll("#eventDetailContent [data-orga-qr]");
      var poses = document.querySelectorAll("#eventDetailContent [data-story-rencontre]");
      var dejaPose = function (id) {
        for (var j = 0; j < poses.length; j++) if (poses[j].getAttribute("data-story-rencontre") === id) return true;
        return false;
      };
      for (var i = 0; i < portes.length; i++) {
        var b = portes[i], id = b.getAttribute("data-orga-qr") || "";
        if (dejaPose(id)) continue;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn primary block story-rencontre-porte";
        btn.setAttribute("data-story-rencontre", id);
        btn.setAttribute("data-tel", "story_rencontre_ouvrir");
        btn.textContent = "📣 Faire la promo en story";
        b.parentNode.insertBefore(btn, b);
      }
    } catch (e) { fail("poser", e); }
  }
  function retirer() {
    try {
      var bs = document.querySelectorAll("[data-story-rencontre]");
      for (var i = 0; i < bs.length; i++) bs[i].remove();
    } catch (e) { fail("retirer", e); }
  }
  function onDocumentClick(e) {
    if (!e.target || !e.target.closest) return;
    var b = e.target.closest("[data-story-rencontre]");
    if (!b) return;
    e.preventDefault();
    if (!actif()) { retirer(); return; }
    ouvrir(b.getAttribute("data-story-rencontre"));
  }

  var observateur = null, planifie = false, ecoute = false, essais = 0;
  function planifier() {
    if (planifie) return;
    planifie = true;
    setTimeout(function () { planifie = false; if (actif()) poser(); else retirer(); }, 0);
  }
  function boot() {
    if (!ecoute) { document.addEventListener("click", onDocumentClick, true); ecoute = true; }
    if (observateur) return;
    var cible = document.getElementById("eventDetailContent");
    if (!cible) { if (essais++ < 40) setTimeout(boot, 250); return; }
    try {
      observateur = new MutationObserver(planifier);
      observateur.observe(cible, { childList: true });
      planifier();
    } catch (e) { fail("observer", e); }
  }

  window.PassioStoryRencontre = {
    version: VERSION,
    actif: actif,
    ouvrir: ouvrir,
    poser: poser,
    places: places,
    messagePromo: messagePromo,
    // Exposés pour le banc.
    _lien: function (id) { var ev = trouver(id); return ev ? lienStory(ev) : null; },
    _geometrie: function () { return _geometrie; },
  };

  window.addEventListener("passio:app-ready", function () { essais = 0; boot(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
