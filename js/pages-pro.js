// ══════════════════════════════════════════════════════════════════════════
// PASSIO — PAGES PRO : CLUBS, ASSOCIATIONS, ENTREPRISES, ARTISTES (2026-12-17)
// ──────────────────────────────────────────────────────────────────────────
// Décision de Benjamin : vrai prénom + vrai nom obligatoires pour chaque compte
// (2026-12-16), sans pénaliser les pros. « Mettre le nom des pros / clubs en
// principal et les nom et prénom dessous. »
//
//   · Un COMPTE reste une personne. Une PAGE est une entité (club, asso,
//     entreprise, indépendant, artiste), gérée par au moins une personne réelle.
//   · La page affiche son nom en principal, « Géré par Prénom Nom » dessous.
//   · Une publication « en tant que » page reste écrite par la personne
//     (`posts.author_id`) : la carte affiche « Nom de la page » puis
//     « Club · via Prénom N. » — on sait toujours quel humain a écrit.
//
// Le serveur tranche tout (migration_pages_pro_2026-12-17.sql) : création par
// `creer_page` (identité déclarée, 5 pages max), nom contrôlé (jamais celui d'une
// autre personne), attribution refusée si l'auteur n'est pas membre de la page.
//
// ⚠️ LA CARTE N'EST PAS RÉÉCRITE PAR CE MODULE AU RENDU : `renderPostHTML` reste
// intact. Les cartes `.post[data-postid]` sont DÉCORÉES après coup (observateur
// de mutations) à partir d'un cache d'attributions lu par lots. Une base sans la
// migration, une lecture en panne : la carte reste celle de la personne — on ne
// perd jamais une publication, au pire on perd l'étiquette de la page.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_PAGES_PRO === false
//   localStorage.passio_pages_pro === "0"
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var TYPES = {
    club:        { label: "Club",                 emoji: "⚽" },
    association: { label: "Association",          emoji: "🤝" },
    entreprise:  { label: "Entreprise · commerce", emoji: "🏪" },
    independant: { label: "Pro indépendant",      emoji: "💼" },
    artiste:     { label: "Artiste · créateur",   emoji: "🎨" },
  };
  var LOT_ATTRIBUTIONS = 40;           // identifiants par lecture groupée (URL bornée)
  var PUBLICATIONS_PAGE = 20;          // publications montrées sur une page
  var MES_PAGES_FRAIS_MS = 60 * 1000;  // relecture de mes pages au plus toutes les minutes
  var PAGES_MAX = 5;                   // même plafond que `creer_page`
  var ID_POST_RE = /^[A-Za-z0-9_:.+-]{1,120}$/;

  var pages = Object.create(null);         // id → ligne `pages`
  var attributions = Object.create(null);  // postId → pageId | null (null = lu, aucune page)
  var enAttente = new Set();
  var minuteur = null;
  var mesPages = { owner: null, lues: 0, liste: [] };   // [{ page, role }]
  var mesPagesEnVol = null;

  function actif() {
    try { if (window.PASSIO_PAGES_PRO === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_pages_pro") === "0") return false; } catch (e) {}
    return true;
  }
  function fail(etape, e) {
    try { if (typeof diagLog === "function") diagLog("pages_pro " + etape, e && e.message); } catch (x) {}
  }
  function echapper(s) {
    if (typeof escapeHtml === "function") return escapeHtml(s);
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m];
    });
  }
  function base() {
    return !!(window._supaReal && typeof supa !== "undefined" && supa && typeof supa.from === "function");
  }
  function moi() {
    try { return (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : null; } catch (e) { return null; }
  }
  // Une lecture « de moi » n'a lieu que pour un COMPTE (jamais un visiteur `u_…`).
  function estCompte() {
    try { return typeof _uidEstUnCompte === "function" ? !!_uidEstUnCompte() : false; } catch (e) { return false; }
  }
  function dire(msg, type) {
    try { if (typeof toast === "function") toast(msg, type || "info"); } catch (e) {}
  }
  function typeDe(page) { return TYPES[page && page.type] || { label: "Page", emoji: "🏷️" }; }
  // « Benjamin Ladame » → « Benjamin L. » ; un nom d'un seul mot reste entier.
  function nomCourt(nom) {
    var mots = String(nom || "").trim().split(/\s+/).filter(Boolean);
    if (mots.length < 2 || nom === "Membre en vérification") return String(nom || "").trim();
    return mots[0] + " " + mots[mots.length - 1].charAt(0).toUpperCase() + ".";
  }
  function retenirPage(p) {
    if (p && p.id) pages[p.id] = Object.assign({}, pages[p.id] || {}, p);
    return p && p.id ? pages[p.id] : null;
  }
  // Message lisible d'un refus du serveur (le `hint` de la migration d'abord).
  function motifRefus(err) {
    var m = String((err && (err.message || "")) || "");
    var indice = err && err.hint ? String(err.hint) : "";
    if (/identite_requise/.test(m)) return "Renseigne d'abord ton vrai prénom et ton vrai nom.";
    if (/pages_plafond/.test(m)) return "Tu gères déjà " + PAGES_MAX + " pages : c'est le maximum.";
    if (/page_nom_personne/.test(m)) return "Ce nom est celui d'une personne inscrite : choisis le nom de ton club, ton entreprise ou ton activité.";
    if (/page_nom_invalide/.test(m)) return indice || "Ce nom de page n'est pas accepté.";
    if (/connexion_requise|JWT|401/.test(m)) return "Connecte-toi pour gérer une page.";
    return "La page n'a pas pu être enregistrée. Réessaie dans un instant.";
  }

  // ── Mes pages ──────────────────────────────────────────────────────────
  function mesPagesValides() {
    return mesPages.owner === moi() ? mesPages.liste : [];
  }
  function chargerMesPages(force) {
    if (!actif() || !base() || !estCompte()) return Promise.resolve([]);
    var owner = moi();
    if (!force && mesPages.owner === owner && Date.now() - mesPages.lues < MES_PAGES_FRAIS_MS) return Promise.resolve(mesPages.liste);
    if (mesPagesEnVol && mesPagesEnVol.owner === owner && !force) return mesPagesEnVol.promesse;
    var promesse = Promise.resolve().then(function () {
      return supa.from("page_membres")
        .select("role, pages(id, handle, nom, type, categorie, bio, emoji, couleur, verification)")
        .eq("user_id", owner);
    }).then(function (r) {
      if (moi() !== owner) return [];
      if (r.error) { fail("mes_pages", r.error); return mesPagesValides(); }
      var liste = (r.data || []).filter(function (l) { return l && l.pages && l.pages.id; })
        .map(function (l) { return { page: retenirPage(l.pages), role: l.role }; })
        .sort(function (a, b) { return String(a.page.nom).localeCompare(String(b.page.nom), "fr"); });
      mesPages = { owner: owner, lues: Date.now(), liste: liste };
      peindreStudio();
      return liste;
    }).catch(function (e) { fail("mes_pages", e); return mesPagesValides(); })
      .then(function (x) { mesPagesEnVol = null; return x; });
    mesPagesEnVol = { owner: owner, promesse: promesse };
    return promesse;
  }
  function estMaPage(pageId) {
    return mesPagesValides().some(function (m) { return m.page.id === pageId; });
  }
  function monRole(pageId) {
    var m = mesPagesValides().find(function (x) { return x.page.id === pageId; });
    return m ? m.role : null;
  }

  // ── Studio : « Publier au nom de » ──────────────────────────────────────
  function peindreStudio() {
    var champ = document.getElementById("fieldPublierEnTantQue");
    var sel = document.getElementById("postPublierEnTantQue");
    if (!champ || !sel) return;
    var liste = actif() ? mesPagesValides() : [];
    if (!liste.length) {
      champ.hidden = true;
      sel.innerHTML = "";
      if (actif()) chargerMesPages(false);
      return;
    }
    var avant = sel.value;
    var nomMoi = "";
    try { nomMoi = (state.user && state.user.general && state.user.general.username) || state.user.name || ""; } catch (e) {}
    sel.innerHTML = "";
    var o = document.createElement("option");
    o.value = "";
    o.textContent = "Moi" + (nomMoi ? " — " + nomMoi : "");
    sel.appendChild(o);
    liste.forEach(function (m) {
      var op = document.createElement("option");
      op.value = m.page.id;
      op.textContent = (m.page.emoji || typeDe(m.page).emoji) + " " + m.page.nom;
      sel.appendChild(op);
    });
    sel.value = liste.some(function (m) { return m.page.id === avant; }) ? avant : "";
    champ.hidden = false;
    chargerMesPages(false);
  }

  // Appelée par `publishPost` (app-06) juste après la construction du post.
  function preparerPublication(post) {
    if (!actif() || !post || !post.id) return;
    var sel = document.getElementById("postPublierEnTantQue");
    var champ = document.getElementById("fieldPublierEnTantQue");
    var choix = sel && champ && !champ.hidden ? sel.value : "";
    if (!choix || !estMaPage(choix) || post.isReel) return;
    post.pageId = choix;
    attributions[post.id] = choix;
  }

  // Appelée par `_pubDone` (app-08) quand la publication est EN BASE.
  function apresPublication(post) {
    if (!actif() || !post || !post.pageId || !base()) return Promise.resolve(false);
    var pageId = post.pageId, postId = post.id;
    return Promise.resolve().then(function () {
      return supa.from("publications_pages").insert([{ post_id: postId, page_id: pageId }]);
    }).then(function (r) {
      // 23505 : déjà associée (rejeu de la file) — c'est un succès.
      if (!r.error || String(r.error.code) === "23505") { attributions[postId] = pageId; return true; }
      fail("attribution", r.error);
      attributions[postId] = null;
      try { (typeof allPostCopies === "function" ? allPostCopies(postId) : []).forEach(function (p) { delete p.pageId; }); } catch (e) {}
      retirerDecoration(postId);
      dire("Publiée sous ton nom : la page n'a pas pu être associée.", "warning");
      return false;
    }).catch(function (e) { fail("attribution", e); return false; });
  }

  // ── Attributions : lecture groupée ─────────────────────────────────────────
  // Seules les publications RÉELLES (lues du serveur) sont demandées : une carte
  // d'exemple ou de démonstration ne coûte aucune requête.
  function estPublicationServeur(postId) {
    try {
      var p = typeof findPostAnywhere === "function" ? findPostAnywhere(postId) : null;
      return !!(p && (p.fromSupabase === true || p._source === "supabase"));
    } catch (e) { return false; }
  }
  function demander(postId) {
    if (!postId || attributions[postId] !== undefined || !ID_POST_RE.test(postId)) return;
    if (!estPublicationServeur(postId)) return;
    enAttente.add(postId);
    if (!minuteur) minuteur = setTimeout(lireAttributions, 60);
  }
  function lireAttributions() {
    minuteur = null;
    if (!enAttente.size) return;
    if (!actif() || !base()) { enAttente.clear(); return; }
    var ids = Array.from(enAttente).slice(0, LOT_ATTRIBUTIONS);
    ids.forEach(function (id) { enAttente.delete(id); });
    if (enAttente.size) minuteur = setTimeout(lireAttributions, 60);
    Promise.resolve().then(function () {
      return supa.from("publications_pages")
        .select("post_id, page_id, pages(id, handle, nom, type, categorie, emoji, couleur, verification)")
        .in("post_id", ids);
    }).then(function (r) {
      if (r.error) {
        fail("attributions", r.error);
        // Table absente (migration pas encore en base) : on ne redemande pas.
        if (/PGRST205|42P01|Could not find the table/.test(String(r.error.code || "") + " " + String(r.error.message || ""))) {
          ids.forEach(function (id) { attributions[id] = null; });
        }
        return;
      }
      var trouvees = Object.create(null);
      (r.data || []).forEach(function (l) {
        if (l && l.post_id && l.pages && l.pages.id) { retenirPage(l.pages); trouvees[l.post_id] = l.pages.id; }
      });
      ids.forEach(function (id) { attributions[id] = trouvees[id] || null; });
      ids.forEach(function (id) { if (trouvees[id]) decorerPost(id); });
    }).catch(function (e) { fail("attributions", e); });
  }

  // ── Décoration des cartes ────────────────────────────────────────────────
  function pageDuPost(postId) {
    var a = attributions[postId];
    if (a) return pages[a] || null;
    // Ma publication en attente d'envoi : la page choisie vit sur le post.
    try {
      var p = typeof findPostAnywhere === "function" ? findPostAnywhere(postId) : null;
      if (p && p.pageId && pages[p.pageId] && estMaPage(p.pageId)) return pages[p.pageId];
    } catch (e) {}
    return null;
  }
  function decorerCarte(carte) {
    if (!carte || !carte.getAttribute) return;
    var postId = carte.getAttribute("data-postid");
    if (!postId) return;
    var page = pageDuPost(postId);
    if (!page) { if (attributions[postId] === undefined) demander(postId); return; }
    if (carte.getAttribute("data-page") === page.id) return;
    var tete = carte.querySelector(".post-header");
    var nomEl = tete && tete.querySelector(".post-author-name");
    var auteurEl = tete && tete.querySelector(".post-author");
    var avatarEl = tete && tete.querySelector(".avatar");
    if (!nomEl || !auteurEl) return;
    var texte = nomEl.textContent || "";
    var partage = / a partagé$/.test(texte);
    var personne = texte.replace(/ a partagé$/, "").trim();
    var t = typeDe(page);

    nomEl.textContent = page.nom + (partage ? " a partagé" : "");
    if (page.verification === "verifiee") {
      var badge = document.createElement("span");
      badge.className = "page-pro-badge";
      badge.title = "Page vérifiée";
      badge.setAttribute("aria-label", "Page vérifiée");
      badge.textContent = "✔";
      nomEl.appendChild(badge);
    }
    var via = auteurEl.querySelector(".post-page-via") || document.createElement("div");
    via.className = "post-page-via";
    via.textContent = t.label + (personne ? " · via " + nomCourt(personne) : "");
    if (!via.parentNode) nomEl.insertAdjacentElement("afterend", via);

    var ouvrir = function (ev) {
      if (ev) { ev.stopPropagation(); ev.preventDefault(); }
      ouvrirPage(page.id);
    };
    [auteurEl, avatarEl].forEach(function (el) {
      if (!el) return;
      el.removeAttribute("onclick");
      el.onclick = ouvrir;
      el.setAttribute("aria-label", "Page " + page.nom);
    });
    if (avatarEl) {
      avatarEl.style.background = /^#[0-9a-fA-F]{6}$/.test(page.couleur || "") ? page.couleur : "#7c3aed";
      avatarEl.textContent = page.emoji || t.emoji;
    }
    carte.setAttribute("data-page", page.id);
  }
  function decorerPost(postId) {
    try {
      document.querySelectorAll('.post[data-postid="' + CSS.escape(postId) + '"]').forEach(decorerCarte);
    } catch (e) { fail("decorer", e); }
  }
  // Retour à la carte de la personne : le prochain rendu la repeint telle quelle.
  function retirerDecoration(postId) {
    try {
      var cartes = document.querySelectorAll('.post[data-postid="' + CSS.escape(postId) + '"][data-page]');
      if (!cartes.length) return;
      try { window._feedDomSig = null; } catch (e) {}
      if (typeof renderFeed === "function") renderFeed();
    } catch (e) { fail("retirer", e); }
  }
  function balayer(racine) {
    if (!actif()) return;
    try {
      if (racine.matches && racine.matches(".post[data-postid]")) decorerCarte(racine);
      if (racine.querySelectorAll) racine.querySelectorAll(".post[data-postid]").forEach(decorerCarte);
    } catch (e) { fail("balayer", e); }
  }
  var aBalayer = [];
  var balayagePrevu = false;
  function observer() {
    if (typeof MutationObserver !== "function" || !document.body) return;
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
        lot.forEach(function (n) { if (n.isConnected) balayer(n); });
      }, 0);
    }).observe(document.body, { childList: true, subtree: true });
    balayer(document.body);
  }

  // ── La page ──────────────────────────────────────────────────────────────
  function lirePage(pageId) {
    return Promise.all([
      supa.from("pages").select("id, handle, nom, type, categorie, bio, emoji, couleur, verification").eq("id", pageId).maybeSingle(),
      supa.from("page_membres").select("user_id, role, affiche, profiles(username, emoji, color, avatar_url)").eq("page_id", pageId),
    ]);
  }
  function ouvrirPage(pageId) {
    if (!actif() || !pageId || typeof openModal !== "function") return;
    var connue = pages[pageId];
    openModal('<div class="page-pro" data-page-ouverte="' + echapper(pageId) + '"><div class="modal-title page-pro-nom">'
      + echapper(connue ? connue.nom : "Page") + '</div><div class="page-pro-chargement">Chargement…</div></div>', "page_pro");
    try { var m = document.querySelector(".modal"); if (m) m.classList.add("modal-fullscreen"); } catch (e) {}
    if (!base()) { peindrePage(connue, [], null); return; }
    lirePage(pageId).then(function (res) {
      var rp = res[0], rm = res[1];
      if (!pageEncoreOuverte(pageId)) return;
      if (rp.error || !rp.data) {
        if (rp.error) fail("page", rp.error);
        var boite = document.querySelector('[data-page-ouverte="' + CSS.escape(pageId) + '"]');
        if (boite) boite.innerHTML = '<div class="modal-title">Page introuvable</div><div class="modal-subtitle">Elle a peut-être été supprimée.</div>';
        return;
      }
      var page = retenirPage(rp.data);
      var membres = rm.error ? [] : (rm.data || []);
      if (rm.error) fail("page_membres", rm.error);
      membres.forEach(function (m) {
        try { if (m.profiles && m.user_id) cacheRemoteProfile({ id: m.user_id, username: m.profiles.username, emoji: m.profiles.emoji, color: m.profiles.color, avatar_url: m.profiles.avatar_url }); } catch (e) {}
      });
      peindrePage(page, membres);
      chargerPublications(page.id);
    }).catch(function (e) { fail("page", e); });
  }
  function pageEncoreOuverte(pageId) {
    try { return !!document.querySelector('#modalBackdrop.active [data-page-ouverte="' + CSS.escape(pageId) + '"]'); } catch (e) { return false; }
  }
  function peindrePage(page, membres) {
    if (!page) return;
    var boite = document.querySelector('[data-page-ouverte="' + CSS.escape(page.id) + '"]');
    if (!boite) return;
    var t = typeDe(page);
    var affiches = (membres || []).filter(function (m) { return m.affiche !== false && m.profiles; })
      .sort(function (a, b) { return (a.role === "proprietaire" ? 0 : 1) - (b.role === "proprietaire" ? 0 : 1); });
    var role = monRole(page.id);
    boite.innerHTML =
      '<div class="page-pro-tete">'
      + '<div class="page-pro-avatar" aria-hidden="true"></div>'
      + '<div class="modal-title page-pro-nom"></div>'
      + '<div class="page-pro-type"></div>'
      + '<div class="page-pro-gerants"></div>'
      + '</div>'
      + '<p class="page-pro-bio"></p>'
      + '<div class="page-pro-actions"></div>'
      + '<div class="section-title page-pro-titre-pubs">Publications</div>'
      + '<div class="page-pro-publications"><div class="page-pro-vide">Chargement…</div></div>';
    var av = boite.querySelector(".page-pro-avatar");
    av.style.background = /^#[0-9a-fA-F]{6}$/.test(page.couleur || "") ? page.couleur : "#7c3aed";
    av.textContent = page.emoji || t.emoji;
    var nom = boite.querySelector(".page-pro-nom");
    nom.textContent = page.nom;
    if (page.verification === "verifiee") {
      var b = document.createElement("span"); b.className = "page-pro-badge"; b.title = "Page vérifiée"; b.textContent = "✔"; nom.appendChild(b);
    }
    boite.querySelector(".page-pro-type").textContent = [t.label, "@" + page.handle, page.categorie].filter(Boolean).join(" · ");
    var g = boite.querySelector(".page-pro-gerants");
    if (affiches.length) {
      g.appendChild(document.createTextNode("Géré par "));
      var premier = affiches[0];
      var lien = document.createElement("button");
      lien.type = "button";
      lien.className = "page-pro-gerant";
      lien.textContent = premier.profiles.username || "un membre";
      lien.addEventListener("click", function (ev) {
        ev.stopPropagation();
        try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
        try { openUserProfile(premier.user_id, "supabase"); } catch (e) { fail("gerant", e); }
      });
      g.appendChild(lien);
      if (affiches.length > 1) g.appendChild(document.createTextNode(" et " + (affiches.length - 1) + " autre" + (affiches.length > 2 ? "s" : "")));
    } else {
      g.textContent = "Gérée par un membre de PASSIO";
    }
    var bio = boite.querySelector(".page-pro-bio");
    if (page.bio) bio.textContent = page.bio; else bio.remove();
    var actions = boite.querySelector(".page-pro-actions");
    if (role === "proprietaire" || role === "admin") {
      actions.appendChild(bouton("Modifier la page", "btn ghost", function () { ouvrirFormulaire(page); }));
      if (role === "proprietaire") actions.appendChild(bouton("Supprimer", "btn ghost page-pro-danger", function () { confirmerSuppression(page); }));
    } else {
      actions.remove();
    }
  }
  function bouton(texte, classe, action) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = classe;
    b.textContent = texte;
    b.addEventListener("click", function (ev) { ev.stopPropagation(); action(); });
    return b;
  }
  function chargerPublications(pageId) {
    Promise.resolve().then(function () {
      return supa.from("publications_pages").select("post_id").eq("page_id", pageId)
        .order("cree_le", { ascending: false }).limit(PUBLICATIONS_PAGE);
    }).then(function (r) {
      if (r.error) throw r.error;
      var ids = (r.data || []).map(function (l) { return l.post_id; }).filter(Boolean);
      ids.forEach(function (id) { attributions[id] = pageId; });
      if (!ids.length || typeof supaLoadPosts !== "function") return [];
      return supaLoadPosts(0, null, { pageIds: ids });
    }).then(function (posts) {
      if (!pageEncoreOuverte(pageId)) return;
      var zone = document.querySelector('[data-page-ouverte="' + CSS.escape(pageId) + '"] .page-pro-publications');
      if (!zone) return;
      posts = (posts || []).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      // Les cartes de la page agissent comme celles du fil (j'aime, commentaires) :
      // la publication doit être trouvable par `findPostAnywhere`.
      posts.forEach(function (p) { try { if (typeof feedAddRealtimePost === "function") feedAddRealtimePost(p); } catch (e) {} });
      if (!posts.length) { zone.innerHTML = '<div class="page-pro-vide">Aucune publication pour l\'instant.</div>'; return; }
      zone.innerHTML = posts.map(function (p) {
        try { return renderPostHTML(p); } catch (e) { fail("carte", e); return ""; }
      }).join("");
      balayer(zone);
      if (typeof _lierGestesCommentaires === "function") _lierGestesCommentaires(zone);
    }).catch(function (e) {
      fail("publications", e);
      var zone = document.querySelector('[data-page-ouverte="' + CSS.escape(pageId) + '"] .page-pro-publications');
      if (zone) zone.innerHTML = '<div class="page-pro-vide">Les publications n\'ont pas pu être chargées.</div>';
    });
  }

  // ── Mes pages, créer, modifier, supprimer ───────────────────────────────────
  function ouvrirMesPages() {
    if (!actif() || typeof openModal !== "function") return;
    if (window.requireAuthentication && !requireAuthentication("gérer une page pro")) return;
    openModal('<div class="page-pro-mes"><div class="modal-title">Mes Pages pro</div>'
      + '<div class="modal-subtitle">Ton club, ton association, ton entreprise ou ton activité d\'artiste : '
      + 'son nom s\'affiche en principal, et le tien dessous (« Géré par… »). Tu publies en son nom depuis le Studio.</div>'
      + '<div class="page-pro-liste"><div class="page-pro-vide">Chargement…</div></div></div>', "pages_pro");
    chargerMesPages(true).then(peindreMesPages);
  }
  function peindreMesPages() {
    var zone = document.querySelector("#modalBackdrop.active .page-pro-liste");
    if (!zone) return;
    var liste = mesPagesValides();
    zone.innerHTML = "";
    liste.forEach(function (m) {
      var ligne = document.createElement("button");
      ligne.type = "button";
      ligne.className = "page-pro-ligne";
      var av = document.createElement("span");
      av.className = "page-pro-avatar petit";
      av.style.background = /^#[0-9a-fA-F]{6}$/.test(m.page.couleur || "") ? m.page.couleur : "#7c3aed";
      av.textContent = m.page.emoji || typeDe(m.page).emoji;
      var txt = document.createElement("span");
      txt.className = "page-pro-ligne-texte";
      var n = document.createElement("strong"); n.textContent = m.page.nom;
      var s = document.createElement("small"); s.textContent = typeDe(m.page).label + " · @" + m.page.handle;
      txt.appendChild(n); txt.appendChild(s);
      ligne.appendChild(av); ligne.appendChild(txt);
      ligne.addEventListener("click", function () { ouvrirPage(m.page.id); });
      zone.appendChild(ligne);
    });
    var proprietaire = liste.filter(function (m) { return m.role === "proprietaire"; }).length;
    if (proprietaire < PAGES_MAX) {
      zone.appendChild(bouton("＋ Créer une Page pro", "btn primary block", function () { ouvrirFormulaire(null); }));
    } else {
      var info = document.createElement("div"); info.className = "page-pro-vide";
      info.textContent = "Tu gères " + PAGES_MAX + " pages : c'est le maximum.";
      zone.appendChild(info);
    }
  }
  function ouvrirFormulaire(page) {
    if (typeof openModal !== "function") return;
    var options = Object.keys(TYPES).map(function (k) {
      return '<option value="' + k + '"' + (page && page.type === k ? " selected" : "") + ">" + echapper(TYPES[k].emoji + " " + TYPES[k].label) + "</option>";
    }).join("");
    openModal('<div class="page-pro-form">'
      + '<div class="modal-title">' + (page ? "Modifier la page" : "Créer une Page pro") + '</div>'
      + (page ? "" : '<div class="modal-subtitle">Le nom de ta structure s\'affiche en principal. Ton vrai nom reste visible dessous : « Géré par… ».</div>')
      + '<label class="field"><span>Type</span><select class="input" id="pageProType">' + options + '</select></label>'
      + '<label class="field"><span>Nom de la page</span><input class="input" id="pageProNom" maxlength="50" autocomplete="organization" placeholder="ex. FC Annecy Vétérans"></label>'
      + '<label class="field"><span>Catégorie <small>(facultatif)</small></span><input class="input" id="pageProCategorie" maxlength="40" placeholder="ex. Football, Boulangerie, Photographe"></label>'
      + '<label class="field"><span>Présentation <small>(facultatif)</small></span><textarea class="input" id="pageProBio" maxlength="300" rows="3"></textarea></label>'
      + '<label class="field"><span>Emoji</span><input class="input" id="pageProEmoji" maxlength="8" placeholder="🏷️"></label>'
      + '<button type="button" class="btn primary block" id="pageProValider">' + (page ? "Enregistrer" : "Créer la page") + '</button>'
      + '</div>', "pages_pro_form");
    var champ = function (id) { return document.getElementById(id); };
    if (page) {
      champ("pageProNom").value = page.nom || "";
      champ("pageProCategorie").value = page.categorie || "";
      champ("pageProBio").value = page.bio || "";
      champ("pageProEmoji").value = page.emoji || "";
    }
    var btn = champ("pageProValider");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var valeurs = {
        type: champ("pageProType").value,
        nom: String(champ("pageProNom").value || "").replace(/\s+/g, " ").trim(),
        categorie: String(champ("pageProCategorie").value || "").trim(),
        bio: String(champ("pageProBio").value || "").trim(),
        emoji: String(champ("pageProEmoji").value || "").trim(),
      };
      if (valeurs.nom.length < 2) { dire("Donne un nom à ta page (2 caractères au moins).", "warning"); return; }
      if (!base()) { dire("Connexion indisponible : réessaie dans un instant.", "warning"); return; }
      btn.disabled = true;
      enregistrer(page, valeurs).then(function (ok) { if (!ok) btn.disabled = false; });
    });
  }
  function enregistrer(page, v) {
    var appel = page
      ? supa.from("pages").update({ nom: v.nom, type: v.type, categorie: v.categorie || null, bio: v.bio || null, emoji: v.emoji || "🏷️" })
          .eq("id", page.id).select("id, handle, nom, type, categorie, bio, emoji, couleur, verification")
      : supa.rpc("creer_page", { p_nom: v.nom, p_type: v.type, p_categorie: v.categorie || null, p_bio: v.bio || null, p_emoji: v.emoji || null });
    return Promise.resolve(appel).then(function (r) {
      if (r.error) {
        fail(page ? "modifier" : "creer", r.error);
        dire(motifRefus(r.error), "warning");
        if (/identite_requise/.test(String(r.error.message || "")) && typeof ouvrirVraiNom === "function") {
          try { ouvrirVraiNom(false); } catch (e) {}
        }
        return false;
      }
      var ligne = Array.isArray(r.data) ? r.data[0] : r.data;
      // UPDATE à 0 ligne = la RLS a refusé (on n'est pas responsable de la page).
      if (!ligne || !ligne.id) { dire("Tu ne peux pas modifier cette page.", "warning"); return false; }
      retenirPage(ligne);
      dire(page ? "Page enregistrée" : "Page créée : tu peux publier en son nom depuis le Studio", "success");
      return chargerMesPages(true).then(function () { ouvrirPage(ligne.id); return true; });
    }).catch(function (e) { fail("enregistrer", e); dire(motifRefus(e), "warning"); return false; });
  }
  function confirmerSuppression(page) {
    if (typeof openModal !== "function") return;
    openModal('<div class="page-pro-suppr"><div class="modal-title">Supprimer « ' + echapper(page.nom) + ' » ?</div>'
      + '<div class="modal-subtitle">La page disparaît. Ses publications restent les tiennes et s\'afficheront sous ton nom.</div>'
      + '<div class="page-pro-actions"></div></div>', "pages_pro_suppr");
    var zone = document.querySelector("#modalBackdrop.active .page-pro-suppr .page-pro-actions");
    if (!zone) return;
    zone.appendChild(bouton("Annuler", "btn ghost", function () { ouvrirPage(page.id); }));
    zone.appendChild(bouton("Supprimer la page", "btn primary page-pro-danger", function () {
      Promise.resolve(supa.from("pages").delete().eq("id", page.id).select("id")).then(function (r) {
        if (r.error || !r.data || !r.data.length) { fail("supprimer", r.error); dire("La page n'a pas pu être supprimée.", "warning"); return; }
        Object.keys(attributions).forEach(function (k) { if (attributions[k] === page.id) attributions[k] = null; });
        delete pages[page.id];
        dire("Page supprimée", "success");
        try { window._feedDomSig = null; if (typeof renderFeed === "function") renderFeed(); } catch (e) {}
        chargerMesPages(true).then(function () { ouvrirMesPages(); });
      }).catch(function (e) { fail("supprimer", e); dire("La page n'a pas pu être supprimée.", "warning"); });
    }));
  }

  window.PassioPages = {
    actif: actif,
    ouvrirMesPages: ouvrirMesPages,
    ouvrirPage: ouvrirPage,
    peindreStudio: peindreStudio,
    preparerPublication: preparerPublication,
    apresPublication: apresPublication,
    chargerMesPages: chargerMesPages,
    nomCourt: nomCourt,
    // Pour les suites : injecter ce que la base aurait rendu.
    _retenir: function (page, postIds, role) {
      var p = retenirPage(page);
      (postIds || []).forEach(function (id) { attributions[id] = p ? p.id : null; });
      if (role && p) {
        var liste = mesPagesValides().filter(function (m) { return m.page.id !== p.id; });
        liste.push({ page: p, role: role });
        mesPages = { owner: moi(), lues: Date.now(), liste: liste };
      }
      return p;
    },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observer);
  else observer();
})();
