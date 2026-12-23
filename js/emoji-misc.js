// Liste partagée d'emojis disponibles dans tous les pickers de l'app
window._PASSIO_EMOJI_LIST = [
  // Émotions / visages
  "😂","😍","🥰","😊","😎","🤩","😆","😅","🤣","😭","😤","🤯","😜","😏","🫶",
  // Amour / cœurs
  "❤️","💕","💖","💗","💓","💞","🖤","💛","💚","💙","💜","🤍","🧡",
  // Réactions classiques
  "👍","👎","👏","🙌","💪","🤜","🫡","🤔","💯","🔥","✨","🌟","⭐","🎉","🎊",
  // Nature / objets / fun
  "🌈","🦋","🌸","🍀","🚀","🎵","🎶","🎯","🏆","📸","🌙","☀️","🍕","🍔","🎮",
  // Divers expressifs
  "💀","👀","🫠","🥲","🤌","💅","🫶","🙏","✌️","🤞",
];

// ════════════════════════════════════════════════════════════════
// API GIF — KLIPY depuis le 2026-11-09, Giphy en réserve, liste locale hors ligne.
// Pourquoi : Tenor a fermé son API le 2026-06-30 ; la clé Giphy « beta » plafonne
// à 100 appels par heure pour TOUTE l'app, et sa clé de production est devenue
// payante. KLIPY reprend l'API de Tenor à l'identique (mêmes chemins /v2/search et
// /v2/featured, mêmes `media_formats`) ; sa clé de test plafonne aussi à 100 appels
// par heure, sa clé de production est gratuite, sur demande (partner.klipy.com).
// Les clés sont PUBLIQUES (côté client, comme la clé anon Supabase) : KLIPY exige
// d'ailleurs que l'appel parte du navigateur, jamais d'un serveur relais.
// Exigences de KLIPY (docs.klipy.com/integration-requirements) : le champ de
// recherche affiche « Search KLIPY » (`passioGifPlaceholder`) ; les URL des médias
// restent telles que l'API les rend ; les résultats gardent leur ordre et ne sont
// jamais mêlés à ceux d'un autre fournisseur dans une même grille (la liste locale
// ne sert que quand l'API ne rend RIEN).
// Sans clé, ou si l'API échoue, l'app retombe sur la liste locale — rien ne casse.
// ⚠️ CSP : api.klipy.com (et api.giphy.com, la réserve) dans connect-src
//    (netlify.toml + _headers).
window.PASSIO_GIF_API = {
  provider: "klipy", // "klipy" ou "giphy" (la réserve)
  key: "YB8zOMaLbuuI8hTooVfBViUvkC864dT0rNh1XKzKCdwGe9v4Qbncs7nhc0sMOh12", // clé Web KLIPY « PASSIO-WEB » (publique) gitleaks:allow
};
// Clé Web Giphy (publique), gardée pour repasser en réserve d'un mot :
// { provider: "giphy", key: PASSIO_GIF_CLE_GIPHY }.
var PASSIO_GIF_CLE_GIPHY = "u28ANom3fQTKp1KmOtVXhJcjRTRTXkBE";

// Le texte d'appel du champ de recherche — « Search KLIPY » est une exigence de KLIPY.
function passioGifPlaceholder() {
  var cfg = window.PASSIO_GIF_API || {};
  return cfg.provider === "klipy" && cfg.key ? "Rechercher sur KLIPY" : "Rechercher un GIF…";
}
window.passioGifPlaceholder = passioGifPlaceholder;

// Liste de secours : VIDE depuis le 2026-12-22. Elle portait 26 GIFs pointés en dur chez Giphy, hors
// de leur API et sans la mention « Powered by GIPHY » exigée : la fiche App Store demande d'affirmer
// que l'app a les droits sur ce qu'elle affiche. Sans KLIPY (quota, panne), la grille le dit
// (« Aucun GIF trouvé ») au lieu de montrer des images sans crédit.
var PASSIO_DEFAULT_GIFS = [];

// Recherche de GIFs (tendances si query vide) → Promise<string[]> d'URLs.
// Cache mémoire 10 min par requête pour économiser le quota.
var _gifCache = {};
// Quota épuisé (429 — la clé de test KLIPY donne 100 appels par heure à TOUTE
// l'app) ou panne réseau : plus d'appel pendant une minute (le cache reste servi).
// Sans cette pause, chaque frappe dans le champ de recherche rappelait l'API pour
// un refus de plus.
var GIF_PAUSE_QUOTA_MS = 60 * 1000;
var _gifPauseJusqua = 0;
function passioFetchGifs(query, limit) {
  limit = limit || 24;
  var q = (query || "").trim();
  var cfg = window.PASSIO_GIF_API || {};
  if (!cfg.key) return Promise.resolve(PASSIO_DEFAULT_GIFS.slice(0, limit));
  var cacheKey = cfg.provider + ":" + q.toLowerCase() + ":" + limit;
  var hit = _gifCache[cacheKey];
  if (hit && Date.now() - hit.at < 600000) return Promise.resolve(hit.urls);
  // La pause APRÈS le cache : des résultats déjà reçus restent servis pendant la minute.
  if (Date.now() < _gifPauseJusqua) return Promise.resolve(PASSIO_DEFAULT_GIFS.slice(0, limit));
  var url;
  if (cfg.provider === "giphy") {
    url = q
      ? "https://api.giphy.com/v1/gifs/search?api_key=" + encodeURIComponent(cfg.key) + "&q=" + encodeURIComponent(q) + "&limit=" + limit + "&rating=pg-13&lang=fr"
      : "https://api.giphy.com/v1/gifs/trending?api_key=" + encodeURIComponent(cfg.key) + "&limit=" + limit + "&rating=pg-13";
  } else {
    // KLIPY : l'API de Tenor, à l'identique, sur api.klipy.com.
    var commun = "key=" + encodeURIComponent(cfg.key) + "&limit=" + limit + "&media_filter=tinygif,gif&locale=fr_FR&country=FR&contentfilter=medium";
    url = q
      ? "https://api.klipy.com/v2/search?" + commun + "&q=" + encodeURIComponent(q)
      : "https://api.klipy.com/v2/featured?" + commun;
  }
  return fetch(url)
    // Un 429 SANS en-tête CORS ne se lit pas : le navigateur le rend comme une panne
    // réseau. Une panne réseau arme donc la même pause (une minute de liste locale
    // hors ligne ne coûte rien).
    .catch(function (e) { _gifPauseJusqua = Date.now() + GIF_PAUSE_QUOTA_MS; throw e; })
    .then(function (r) {
      if (r.status === 429) _gifPauseJusqua = Date.now() + GIF_PAUSE_QUOTA_MS;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (data) {
      var urls;
      if (cfg.provider === "giphy") {
        urls = (data.data || []).map(function (g) {
          var i = g.images && (g.images.fixed_height || g.images.original);
          return i && i.url;
        }).filter(Boolean);
      } else {
        urls = (data.results || []).map(function (g) {
          var mf = g.media_formats || {};
          return (mf.tinygif || mf.gif || {}).url;
        }).filter(Boolean);
      }
      if (!urls.length) return PASSIO_DEFAULT_GIFS.slice(0, limit);
      _gifCache[cacheKey] = { at: Date.now(), urls: urls };
      return urls;
    })
    .catch(function (e) {
      try { if (typeof diagLog === "function") diagLog("GIF " + cfg.provider + " indisponible : " + (e && e.message)); } catch (_e) {}
      return PASSIO_DEFAULT_GIFS.slice(0, limit);
    });
}
window.passioFetchGifs = passioFetchGifs;

// Panneau GIF générique : recherche + grille, rempli via passioFetchGifs.
// opts = { id, onPick(url), position (css fixe), cols, cell, keepOpenFor (id de bouton) }
function passioGifPanel(opts) {
  var old = document.getElementById(opts.id);
  if (old) { old.remove(); return null; } // toggle : 2e clic = fermer
  var cols = opts.cols || 4, cell = opts.cell || 90;
  // Le panneau tient dans l'écran. Quatre colonnes de 90 px font 406 px avec les
  // marges : sur un téléphone de 390 px, la première colonne et le début de
  // « Rechercher sur KLIPY » sortaient de l'écran par la gauche (mesuré le
  // 2026-11-09). Moins de colonnes quand l'écran est étroit ; la position est
  // ramenée dans l'écran après l'ajout (plus bas).
  var largeurVue = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 390;
  cols = Math.max(2, Math.min(cols, Math.floor((largeurVue - 2 * 8 - 22 + 8) / (cell + 8))));
  var panel = document.createElement("div");
  panel.id = opts.id;
  var _z = opts.z || 10000; // surclassable : un composeur ouvert depuis un modal (10001) doit passer au-dessus
  panel.style.cssText = "position:fixed;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;padding:10px;z-index:" + _z + ";box-shadow:0 4px 16px rgba(0,0,0,0.25);" + (opts.position || "bottom:120px;right:20px;");
  var search = document.createElement("input");
  search.type = "search";
  search.placeholder = passioGifPlaceholder();
  search.setAttribute("aria-label", "Rechercher un GIF");
  search.style.cssText = "width:100%;box-sizing:border-box;margin-bottom:8px;padding:8px 12px;border-radius:10px;border:1.5px solid var(--border);background:var(--bg-deep);color:var(--text);font-size:16px;outline:none;";
  var grid = document.createElement("div");
  grid.style.cssText = "display:grid;grid-template-columns:repeat(" + cols + "," + cell + "px);gap:8px;max-height:340px;overflow-y:auto;";
  panel.appendChild(search);
  panel.appendChild(grid);

  function fill(urls) {
    grid.innerHTML = "";
    if (!urls || !urls.length) {
      var empty = document.createElement("div");
      empty.style.cssText = "grid-column:1/-1;padding:18px;text-align:center;color:var(--muted);font-size:13px;";
      empty.textContent = "Aucun GIF trouvé";
      grid.appendChild(empty);
      return;
    }
    urls.forEach(function (gifUrl) {
      var cellEl = document.createElement("div");
      cellEl.style.cssText = "width:" + cell + "px;height:" + cell + "px;background:var(--bg-soft);border-radius:6px;overflow:hidden;cursor:pointer;border:1px solid var(--border);transition:border-color 0.15s;";
      var img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.src = gifUrl;
      img.alt = "GIF";
      img.style.cssText = "width:100%;height:100%;object-fit:cover;";
      cellEl.appendChild(img);
      cellEl.onmouseover = function () { this.style.borderColor = "var(--accent)"; };
      cellEl.onmouseout = function () { this.style.borderColor = "var(--border)"; };
      cellEl.onclick = function (evt) {
        evt.stopPropagation();
        evt.preventDefault();
        opts.onPick(gifUrl);
        panel.remove();
      };
      grid.appendChild(cellEl);
    });
  }
  passioFetchGifs("").then(fill);
  var _deb = null;
  search.oninput = function () {
    clearTimeout(_deb);
    var q = search.value;
    _deb = setTimeout(function () { passioFetchGifs(q).then(fill); }, 350);
  };
  search.onclick = function (e) { e.stopPropagation(); };

  document.body.appendChild(panel);
  _ramenerDansLEcran(panel);
  setTimeout(function () {
    var closeListener = function (e) {
      if (!panel.contains(e.target) && (!opts.keepOpenFor || e.target.id !== opts.keepOpenFor)) {
        panel.remove();
        document.removeEventListener("click", closeListener);
      }
    };
    document.addEventListener("click", closeListener);
  }, 50);
  return panel;
}
window.passioGifPanel = passioGifPanel;

// Garde-fou de position : quelle que soit la position demandée (`right:20px`, un
// `left` calculé depuis un bouton, un centrage par `translateX(-50%)`), un panneau
// flottant reste à 8 px des bords. Le panneau des commentaires calculait sa gauche
// avec `innerWidth - 420` : négative sur tout téléphone.
function _ramenerDansLEcran(panel) {
  try {
    var r = panel.getBoundingClientRect();
    var marge = 8;
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    if (r.left < marge || r.right > vw - marge) {
      panel.style.left = Math.max(marge, Math.min(r.left, vw - marge - r.width)) + "px";
      panel.style.right = "auto";
      panel.style.transform = "none";
    }
    if (r.top < marge || r.bottom > vh - marge) {
      panel.style.top = Math.max(marge, Math.min(r.top, vh - marge - r.height)) + "px";
      panel.style.bottom = "auto";
    }
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("✗ panneau GIF hors écran : " + (e && e.message)); } catch (_e) {}
  }
}
// ════════════════════════════════════════════════════════════════

window.toggleEmojiPanel = function() {
  var p = document.getElementById("convEmojiPanel");
  if(!p) return;
  p.classList.toggle("open");
  // LOT-37 (MSG-C70) : la grille d'emojis se remplit à l'ouverture si elle est vide.
  var grilleEmoji = document.getElementById("emojiGrid");
  if (p.classList.contains("open") && grilleEmoji && !grilleEmoji.querySelector(".emoji-item")
      && typeof _populateEmojiGrid === "function") _populateEmojiGrid();
  // Remplissage (lazy) de la grille GIF à la première ouverture — via l'API si clé.
  if (p.classList.contains("open") && !p._gifFilled) {
    p._gifFilled = true;
    var champ = document.getElementById("gifSearchInput");
    if (champ) champ.placeholder = passioGifPlaceholder();
    if (window._fillEmojiGifGrid) window._fillEmojiGifGrid("");
  }
};

window.switchEmojiTab = function(t,b) {
  // LOT-37 (MSG-C70) : l'onglet actif suit la couleur d'accent (plus de #7c3aed
  // en dur) et l'annonce (aria-selected).
  document.querySelectorAll("#emojiTopBar .emoji-onglet").forEach(function (x) {
    var actif = x === b;
    x.classList.toggle("actif", actif);
    x.setAttribute("aria-selected", actif ? "true" : "false");
  });
  var e = document.getElementById("emojiTabContent");
  var g = document.getElementById("gifTabContent");
  if(t==="emoji") {
    e.style.display="flex";
    g.style.display="none";
  } else {
    e.style.display="none";
    g.style.display="flex";
  }
};

// LOT-37 (audit UX/UI du 2026-11-10, MSG-C70) : une boucle remplissait ici la
// grille en découpant la chaîne d'emojis par UNITÉ UTF-16 — elle ne pouvait
// produire que des demi-caractères (« � », 327 cellules de 12 px) dès qu'elle
// passait après le remplissage correct d'app-09 (une ouverture sur deux selon la
// vitesse de chargement). Elle est retirée : _populateEmojiGrid (app-09) est la
// SEULE à remplir la grille, rappelée à l'ouverture si elle est vide.

// Grille GIF du panneau emoji — remplie en LAZY à la première ouverture
// (toggleEmojiPanel) via passioFetchGifs : API si clé, sinon liste locale.
// 🔧 PERF : plus aucun GIF chargé au boot (avant : 26 requêtes Giphy à vide).
window._fillEmojiGifGrid = function(query) {
  var gifGrid = document.getElementById("gifGrid");
  if (!gifGrid) return;
  passioFetchGifs(query || "", 26).then(function(urls) {
    gifGrid.innerHTML = "";
    if (!urls || !urls.length) {
      var vide = document.createElement("div");
      vide.style.cssText = "grid-column:1/-1;padding:18px;text-align:center;color:var(--muted);font-size:13px;";
      vide.textContent = "Aucun GIF trouvé";
      gifGrid.appendChild(vide);
      // Une panne ne doit pas laisser la grille vide pour toute la session : la prochaine ouverture redemande.
      var panneau = document.getElementById("convEmojiPanel");
      if (panneau) panneau._gifFilled = false;
      return;
    }
    urls.forEach(function(url) {
      var d = document.createElement("div");
      d.style.cssText = "width:100%;height:120px;border-radius:8px;overflow:hidden;cursor:pointer;";
      var img = document.createElement("img");
      img.loading = "lazy"; // 🔧 PERF : ne charge que les GIFs visibles
      img.src = url;
      img.style.cssText = "width:100%;height:100%;object-fit:cover;";
      // LOT-40 (audit UX/UI du 2026-11-10, MSG-C71) : effleurer une vignette en
      // faisant défiler ENVOYAIT le GIF, sans étape. Il est montré d'abord ;
      // « Envoyer » le fait partir, « Annuler » rouvre le panneau pour en choisir
      // un autre. (Avant, l'envoi refermait le panneau puis le basculait : il se
      // rouvrait aussitôt.)
      img.alt = "GIF";
      img.onclick = function() {
        var envoyer = function () { if (window._sendGif) window._sendGif(url); };
        if (typeof _closeEmojiPanel === "function") _closeEmojiPanel();
        if (typeof _apercuPhotoAvantEnvoi !== "function") { envoyer(); return; }
        _apercuPhotoAvantEnvoi(url, envoyer, function () {
          // Après la fin du clic : rouvert pendant, l'écouteur « clic en dehors »
          // (même événement, remonté au document) le refermait aussitôt.
          setTimeout(function () {
            var p = document.getElementById("convEmojiPanel");
            if (p && !p.classList.contains("open")) window.toggleEmojiPanel();
          }, 0);
        }, "Envoyer ce GIF ?", "GIF à envoyer");
      };
      d.appendChild(img);
      gifGrid.appendChild(d);
    });
  });
};

// ASSIGNATION: _sendGif vers window._sendGif (utilise la version avec diags ci-dessus)
window._sendGif = _sendGif;

// Click outside to close
document.addEventListener("click", function(e) {
  // Fermer emoji panel
  var p = document.getElementById("convEmojiPanel");
  var b = document.getElementById("btnEmoji");
  if(p && p.classList.contains("open") && !p.contains(e.target) && (!b || !b.contains(e.target))) {
    p.classList.remove("open");
  }

  // Fermer attach menu
  var m = document.getElementById("convAttachMenu");
  var a = document.getElementById("btnAttach");
  if(m && m.classList.contains("open") && !m.contains(e.target) && (!a || !a.contains(e.target))) {
    m.classList.remove("open");
    a?.classList.remove("active");
  }
});

// ===== FONCTIONS COMMENTAIRES =====
function likeComment(postId, commentId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  _diag("❤️ likeComment(" + postId + ", " + commentId + ")");
  var thread = (typeof _findCommentThread === "function") ? _findCommentThread(postId) : null;
  if (!thread && typeof findPostAnywhere === "function") { var _p = findPostAnywhere(postId); if (_p) thread = { comments: _p.comments || [], save: function(){ try{saveState();}catch(e){} } }; }
  if (!thread) { _diag("❌ Thread not found"); return false; }
  var comment = thread.comments.find(c => c.id === commentId);
  if (!comment) { _diag("❌ Comment not found"); return false; }
  // Initialiser les propriétés manquantes
  if (!comment.likes) comment.likes = 0;
  if (!comment.likedBy) comment.likedBy = [];
  if (!comment.replies) comment.replies = [];
  if (!comment.emojis) comment.emojis = [];

  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : (state.user?.id || "me");
  var already = comment.likedBy.indexOf(meId) > -1;
  if (already) {
    comment.likedBy = comment.likedBy.filter(function(x){ return x !== meId; });
    comment.likes = Math.max(0, (comment.likes || 1) - 1);
    if (typeof supaCommentRemoveLike === "function") supaCommentRemoveLike(commentId);
  } else {
    comment.likes = (comment.likes || 0) + 1;
    comment.likedBy.push(meId);
    var _ecrit = (typeof supaCommentInteract === "function") ? supaCommentInteract(commentId, postId, "like", "") : false;
    // Notifie l'auteur du commentaire (interaction cross-compte) — au verdict de
    // l'écriture, jamais avant (SRV-02 : la base exige le j'aime réel).
    if (comment.authorId && comment.authorId !== meId && comment.fromSupabase && typeof notifierApresEcriture === "function") {
      notifierApresEcriture(_ecrit, comment.authorId, "like", postId, "a aimé ton commentaire");
    }
  }
  _diag("✅ Like toggle: " + comment.likes + " likes");
  if (typeof thread.save === "function") thread.save(); else saveState();

  // Update visuel du like — via le patch CENTRAL `_patchCmtLike`, qui cible TOUS
  // les exemplaires du bouton ([data-cmtlike], querySelectorAll). L'ancien patch
  // maison prenait le PREMIER [data-commentid] du document : quand le même
  // commentaire est rendu deux fois (vue détail du post EN DESSOUS + modale de
  // discussion, viewer de carnet, fiche événement…), il repeignait la copie
  // cachée et le bouton réellement visible restait figé → « le like ne marche
  // pas » alors que le modèle était bien à jour.
  if (typeof _patchCmtLike === "function") {
    if (!_patchCmtLike(postId, commentId, !already) && typeof _refreshCommentThreadUI === "function") {
      _refreshCommentThreadUI(postId);
    }
  }
  return false;
}

// Composeur de RÉPONSE — MÊME barre que les commentaires : champ texte + bouton
// 😊 (panneau emoji/GIF unifié `cmtComposerEmoji`, avec validation avant partage)
// + bouton Envoyer. La réponse est poussée dans le modèle puis le fil est re-rendu
// par le renderer unifié (`_renderCommentsList`) → réponses IDENTIQUES partout
// (fil / IRL / CDV), GIF de réponse rendu en image, pastille de réactions incluse.
function replyToComment(postId, commentId, authorName, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  if (window.PassioFirstRun && PassioFirstRun.estVisiteur() && findPostAnywhere(postId)) {
    PassioFirstRun.allerInscription("commenter", postId);
    return false;
  }
  document.querySelectorAll(".comment-reply-input").forEach(function(n){ n.remove(); });

  var inputId = "reply-input-" + commentId;
  var arg = postId + "|" + commentId;
  var wrap = document.createElement("div");
  wrap.className = "comment-reply-input";
  wrap.style.cssText = "margin-top:10px;display:flex;gap:6px;align-items:center;padding:8px;background:var(--bg-soft);border-radius:10px;border:1.5px solid var(--accent);animation:fadeIn 0.3s ease;";
  wrap.innerHTML =
    '<button type="button" class="cmt-tool-btn" title="Emoji & GIF" aria-label="Ajouter un emoji ou un GIF" style="background:none;border:none;font-size:18px;cursor:pointer;padding:2px 4px;line-height:1;" '
      + 'onclick="cmtComposerEmoji(\'' + escapeJsArg(inputId) + '\',event,\'_submitReply\',\'' + escapeJsArg(arg) + '\')">😊</button>'
    + '<input id="' + escapeHtml(inputId) + '" type="text" class="reply-field" aria-label="Répondre à ' + escapeHtml(authorName) + '" placeholder="Répondre à ' + escapeHtml(authorName) + '…" '
      + 'style="flex:1;min-width:0;padding:8px 12px;border:1px solid var(--border);border-radius:12px;font-size:16px;box-sizing:border-box;background:var(--bg-card);color:var(--text);" '
      + 'onkeypress="if(event.key===\'Enter\'){event.preventDefault();_submitReply(\'' + escapeJsArg(arg) + '\');}" />'
    + '<button type="button" title="Envoyer" aria-label="Envoyer la réponse" '
      + 'style="width:44px;height:44px;border-radius:10px;background:var(--accent);color:#fff;border:none;cursor:pointer;font-weight:bold;flex-shrink:0;" '
      + 'onclick="_submitReply(\'' + escapeJsArg(arg) + '\')">✓</button>';

  // Ancre le champ au commentaire RÉELLEMENT cliqué : le même commentaire peut
  // être rendu deux fois (aperçu du fil SOUS la modale + fil de discussion) et
  // querySelector('[data-commentid]') renvoie la 1re copie du document — souvent
  // celle cachée derrière la modale → le champ de réponse s'ouvrait invisible
  // (« répondre ne marche pas »). event.target.closest('.comment') cible la bonne.
  var commentElement = null;
  if (event && event.target && event.target.closest) commentElement = event.target.closest('.comment[data-commentid="' + commentId + '"]');
  if (!commentElement) commentElement = document.querySelector('[data-commentid="' + commentId + '"]');
  var commentBody = commentElement && commentElement.querySelector(".comment-body");
  if (commentBody) {
    var commentActions = commentBody.querySelector(".comment-actions");
    if (commentActions) commentActions.parentNode.insertBefore(wrap, commentActions.nextSibling);
    else commentBody.appendChild(wrap);
    var f = document.getElementById(inputId);
    if (f) f.focus();
    setTimeout(function(){ try { wrap.scrollIntoView({ behavior: "smooth", block: "center" }); } catch(e){} }, 100);
  }
  return false;
}

// Envoi d'une réponse (appelé par le bouton ✓, la touche Entrée et le panneau
// GIF validé). arg = "postId|commentId".
function _submitReply(arg) {
  var parts = String(arg || "").split("|");
  var postId = parts[0], commentId = parts[1];
  var inp = document.getElementById("reply-input-" + commentId);
  if (!inp) return false;
  var text = (inp.value || "").trim();
  if (!text) return false;
  if (typeof contientInterdit === "function" && contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return false; }
  var thread = (typeof _findCommentThread === "function") ? _findCommentThread(postId) : null;
  if (!thread && typeof findPostAnywhere === "function") { var _p = findPostAnywhere(postId); if (_p) thread = { comments: _p.comments || [], save: function(){ try{saveState();}catch(e){} } }; }
  if (!thread) return false;
  var comment = thread.comments.find(function(c){ return c.id === commentId; });
  if (!comment) return false;
  if (!Array.isArray(comment.replies)) comment.replies = [];
  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : (state.user?.id || "me");
  var _rid = "reply_" + Date.now();
  comment.replies.push({ id: _rid, authorId: meId, text: text, createdAt: Date.now() });
  if (typeof thread.save === "function") thread.save(); else saveState();
  // Sync Supabase via la FILE D'ATTENTE (#14) : envoi + réessai auto, statut sur la réponse.
  // La notification VOYAGE AVEC l'envoi (SRV-02) : la file la pose à la
  // confirmation de la réponse, qui peut venir bien plus tard (hors ligne).
  var _notifRep = (comment.authorId && comment.authorId !== meId && comment.fromSupabase)
    ? { to: comment.authorId, kind: "comment", text: "a répondu à ton commentaire" } : null;
  if (typeof _enqueueCommentSync === "function") _enqueueCommentSync({ type: "reply", threadId: postId, parentId: commentId, nodeId: _rid, text: text, notif: _notifRep });
  else if (typeof supaCommentInteract === "function") {
    var _ecritRep = supaCommentInteract(commentId, postId, "reply", text);
    if (_notifRep && typeof notifierApresEcriture === "function") notifierApresEcriture(_ecritRep, _notifRep.to, _notifRep.kind, postId, _notifRep.text);
  }
  if (typeof _notifyCommentMentions === "function") _notifyCommentMentions(postId, text);
  var w = inp.closest(".comment-reply-input"); if (w) w.remove();
  // Déplie automatiquement les réponses pour que la nouvelle soit visible.
  window._repliesExpanded = window._repliesExpanded || {}; window._repliesExpanded[commentId] = true;
  // Re-render unifié → la réponse s'affiche exactement comme partout ailleurs.
  if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(postId);
  return false;
}

function toggleCommentReplies(commentId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  _diag("📂 toggleCommentReplies(" + commentId + ")");
  // Cible le commentaire RÉELLEMENT cliqué : le fil peut être rendu deux fois
  // (détail SOUS la modale + modale) → l'ID `replies-<id>` est dupliqué et
  // getElementById renvoie la 1re copie (souvent cachée) → « voir les réponses »
  // dépliait la mauvaise. On cherche d'abord dans le commentaire cliqué.
  var scope = (event && event.target && event.target.closest) ? event.target.closest('.comment[data-commentid="' + commentId + '"]') : null;
  var repliesDiv = (scope && scope.querySelector('#replies-' + CSS.escape(commentId))) || document.getElementById("replies-" + commentId);
  var btn = (scope && scope.querySelector('.comment-reply-count')) || document.querySelector('[data-commentid="' + commentId + '"] .comment-reply-count');
  if (repliesDiv) {
    var isHidden = repliesDiv.style.display === "none" || repliesDiv.style.display === "";
    repliesDiv.style.display = isHidden ? "block" : "none";
    // Mémorise l'état pour qu'il survive aux re-renders (façon IG/FB).
    window._repliesExpanded = window._repliesExpanded || {};
    window._repliesExpanded[commentId] = isHidden;
    if (btn) {
      var count = repliesDiv.querySelectorAll(".comment-reply").length;
      // L'aperçu de la carte du fil garde son libellé « ▼ N réponses ».
      var replie = btn.hasAttribute("data-apercu-lien") && typeof _libelleApercuReponses === "function"
        ? _libelleApercuReponses(count)
        : "⌵ Voir " + count + " réponse" + (count > 1 ? "s" : "");
      btn.textContent = isHidden ? "▲ Masquer les réponses" : replie;
      if (btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", isHidden ? "true" : "false");
    }
    _diag("✅ Replies toggled");
  }
  return false;
}

function toggleCommentEmojis(commentId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  _diag("😊 toggleCommentEmojis(" + commentId + ")");
  var emojisDiv = document.getElementById("emojis-" + commentId);
  if (emojisDiv) {
    emojisDiv.style.display = emojisDiv.style.display === "none" ? "block" : "none";
    _diag("✅ Emojis toggled");
  }
  return false;
}

function showGifPickerForMessage() {
  // Panneau générique branché sur l'API GIF (recherche incluse, fallback local)
  passioGifPanel({
    id: "gif-panel-msg",
    position: "bottom:120px;right:20px;",
    keepOpenFor: "btnGif",
    onPick: function(gifUrl) {
      // FIX 2026-06-15 : envoyer le GIF comme média (m.gif) via _sendGif, et NON
      // coller l'URL dans le champ texte (sinon il partait en texte brut, l'URL
      // s'affichait au lieu du GIF animé).
      if (window._sendGif) {
        window._sendGif(gifUrl);
      } else {
        var input = document.getElementById("convFpInput");
        if (input) { input.value = gifUrl; input.focus(); autoResizeTextarea(input); }
      }
    }
  });
}

function showGifPickerForComment(postId, commentId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  console.log("🎬 showGifPickerForComment:", postId, commentId);

  // Fermer les anciens panels
  var oldPanel = document.getElementById("gif-panel-" + commentId);
  if (oldPanel) oldPanel.remove();

  // Position : près du bouton GIF du commentaire si dispo, sinon centré
  var position = "left:50%;top:25%;transform:translateX(-50%);";
  var gifBtn = event?.target;
  if (gifBtn && gifBtn.classList && gifBtn.classList.contains("comment-action")) {
    var rect = gifBtn.getBoundingClientRect();
    position = "left:" + Math.min(rect.left + 30, window.innerWidth - 420) + "px;top:" + Math.max(rect.top - 10, 10) + "px;";
  }
  passioGifPanel({
    id: "gif-panel-" + commentId,
    position: position,
    z: 100002, // au-dessus du modal (10001) qui contient la liste de commentaires
    onPick: function(gifUrl) { addGifToComment(postId, commentId, gifUrl); }
  });
  return false;
}

// Réagir à un commentaire : panneau segmenté unifié (😊 Emoji | 🎬 GIF), même
// présentation que partout. Tap emoji = réaction appliquée ; pick GIF = réaction GIF.
function showEmojiPickerForComment(postId, commentId, event) {
  if (typeof emojiReactPanel === "function") {
    return emojiReactPanel(event,
      function(e){ addEmojiToComment(postId, commentId, e); },
      function(url){ addGifToComment(postId, commentId, url); });
  }
  return false;
}

// Un GIF sur un commentaire = une RÉPONSE (image inline), PAS une réaction du
// compteur. On l'ajoute comme réponse normale (texte = URL → rendue en image par
// _commentBodyHtml), synchronisée comme une réponse (kind "reply"). Plusieurs GIF
// possibles (c'est un commentaire, pas une réaction limitée à 1/personne).
function addGifToComment(postId, commentId, gifUrl) {
  console.log("🎬 addGifToComment → réponse:", postId, commentId);
  var found = (typeof _findCommentNode === "function") ? _findCommentNode(postId, commentId) : null;
  var thread = found && found.thread;
  var comment = found && found.node;
  if (!comment) return false;
  if (!Array.isArray(comment.replies)) comment.replies = [];
  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : (state.user && state.user.id) || "me";
  comment.replies.push({ id: "reply_" + Date.now(), authorId: meId, text: gifUrl, createdAt: Date.now() });
  if (typeof thread.save === "function") thread.save(); else saveState();
  var _ecritGif = (typeof supaCommentInteract === "function") ? supaCommentInteract(commentId, postId, "reply", gifUrl) : false;
  if (comment.authorId && comment.authorId !== meId && comment.fromSupabase && typeof notifierApresEcriture === "function") {
    notifierApresEcriture(_ecritGif, comment.authorId, "comment", postId, "a répondu avec un GIF");
  }
  window._repliesExpanded = window._repliesExpanded || {}; window._repliesExpanded[commentId] = true;
  // Nouvelle réponse = la liste change → refresh (scroll préservé via _setThreadHtml).
  if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(postId);
  if (typeof toast === "function") toast("GIF ajouté en commentaire 🎬");
  return false;
}

// Réagir à un POST du fil : même panneau segmenté unifié (😊 Emoji | 🎬 GIF).
function showEmojiPickerForPost(postId, event) {
  if (typeof emojiReactPanel === "function") {
    return emojiReactPanel(event,
      function(e){ addEmojiToPost(postId, e); },
      function(url){ addGifToPost(postId, url); });
  }
  return false;
}

// Réagir à un ÉVÉNEMENT IRL : même panneau segmenté unifié (😊 Emoji | 🎬 GIF).
// Tap emoji = réaction (❤️ → like, géré par applyEventEmojiReaction) ; pick GIF = réaction GIF.
function showEmojiPickerForEvent(eventId, event) {
  if (typeof emojiReactPanel === "function") {
    return emojiReactPanel(event,
      // Le toast d'une réaction emoji part au VERDICT de la base (`_setEventReaction`,
      // sujet 148, 2026-11-27) : émis ici d'office, il annonçait aussi un refus.
      function(e){ if (typeof applyEventEmojiReaction === "function") applyEventEmojiReaction(eventId, [e]); if (e === "❤️" && typeof toast === "function") toast("Réaction envoyée " + e); },
      // Le toast du GIF part au verdict de l'écriture (`_gifCommentaireActivite`,
      // sujet 151) : celui d'ici s'ajoutait au sien, même sur un refus.
      function(url){ if (typeof applyEventGifReaction === "function") applyEventGifReaction(eventId, url); });
  }
  return false;
}

// ════════════════════════════════════════════════════════════════════════
// UNE SEULE RÉACTION PAR PERSONNE (emoji OU gif) — commune au fil, aux carnets
// CDV et aux commentaires/réponses. Tape un nouvel emoji → il REMPLACE le
// précédent ; re-tape le MÊME → il est retiré (toggle off). `arr` = post.reactions
// ou comment.replies (les vraies réponses texte, sans type de réaction, sont
// laissées intactes). Retourne { removedSame } : true = on a juste retiré (rien à
// (ré)insérer ni notifier côté serveur).
function _applyOneReaction(arr, text, type) {
  var meIds = [(typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : null, (state.user && state.user.id), "me"].filter(Boolean);
  // UNE seule réaction EMOJI par personne. Les GIF ne sont plus des réactions (ils
  // deviennent des commentaires/réponses) → on ne les touche PAS ici.
  var isMine = function (r) { return r && meIds.indexOf(r.authorId) > -1 && r.type === "emoji_reaction"; };
  var mine = arr.filter(isMine);
  var toggleOff = mine.length === 1 && mine[0].text === text;
  // Retirer MON emoji existant → un seul par personne.
  for (var i = arr.length - 1; i >= 0; i--) { if (isMine(arr[i])) arr.splice(i, 1); }
  if (toggleOff) return { removedSame: true };
  arr.push({
    id: type.replace("_reaction", "") + "_" + Math.random().toString(36).substr(2, 9),
    authorId: meIds[0] || "me",
    text: text,
    type: type,
    createdAt: Date.now()
  });
  return { removedSame: false };
}

// ── Synchroniser UNE réaction emoji : la suppression AVANT l'insertion ──────
// « Une réaction par personne » s'écrit en deux requêtes : effacer MES
// réactions emoji sur la cible, puis insérer la nouvelle. Elles partaient EN
// MÊME TEMPS (suppression jamais attendue) : quand le serveur traitait la
// suppression APRÈS l'insertion, il effaçait la réaction qu'on venait de poser
// — elle disparaissait chez tout le monde, au rechargement comme en temps réel,
// sans une erreur nulle part. Trouvé par `multi-comptes.spec.js` (interactions
// sur un post), rouge 2 fois sur 4 sur le staging le 2026-10-10.
// Une FILE PAR CIBLE, et pas seulement « attendre la suppression » : deux
// réactions tapées vite (😍 puis 🔥) croiseraient sinon l'insertion de la
// première avec la suppression de la seconde, et laisseraient DEUX réactions
// du même compte — le défaut que la suppression existe pour empêcher.
// `emoji` vide = retrait seul (re-tap sur la même réaction).
var _fileReactions = {};
function _syncReactionEmoji(cible, postId, emoji) {
  var precedente = _fileReactions[cible] || Promise.resolve();
  var geste = precedente.then(function () {
    return (typeof supaCommentRemoveReactions === "function") ? supaCommentRemoveReactions(cible) : null;
  }).then(function () {
    if (emoji && typeof supaCommentInteract === "function") return supaCommentInteract(cible, postId, "emoji", emoji);
  }).catch(function (e) {
    try { if (typeof diagLog === "function") diagLog("réaction emoji : " + (e && e.message)); } catch (_) {}
  });
  _fileReactions[cible] = geste;
  geste.then(function () { if (_fileReactions[cible] === geste) delete _fileReactions[cible]; });
  return geste;
}

function addEmojiToPost(postId, emoji) {
  console.log("✨ addEmojiToPost:", postId, emoji);
  var post = findPostAnywhere(postId);
  if (!post) return false;
  // post.reactions peut être un OBJET (réactions agrégées de bobines/messages) →
  // le forcer en tableau, sinon .push/.splice plantait et l'emoji « ne marchait pas ».
  if (!Array.isArray(post.reactions)) post.reactions = [];

  var res = _applyOneReaction(post.reactions, emoji, "emoji_reaction");
  // Sync Supabase (convention : comment_id === post_id ⇒ réaction portée par le
  // POST lui-même). On efface d'abord MES réactions (journal append-only) puis on
  // (ré)insère la nouvelle — sauf toggle off. Chargée par supaLoadPosts, propagée
  // par realtime:comment_interactions.
  var _geste = _syncReactionEmoji(postId, postId, res.removedSame ? "" : emoji);
  if (!res.removedSame) _notifyPostReaction(post, emoji, _geste);

  if (typeof saveState === "function") saveState();
  updatePostReactionsUI(postId);
  return false;
}

// Notifie l'auteur du post d'une réaction reçue (cross-compte uniquement), au
// verdict de l'insertion de la réaction : `ecriture` est la file de
// `_syncReactionEmoji`, qui rend le booléen de `supaCommentInteract` (SRV-02).
function _notifyPostReaction(post, face, ecriture) {
  try {
    var me = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
    if (post && post.authorId && post.authorId !== me && post.fromSupabase && typeof notifierApresEcriture === "function") {
      notifierApresEcriture(ecriture, post.authorId, "like", post.id, "a réagi " + face + " à ton post");
    }
  } catch(e) {}
}

function showGifPickerForPost(postId, event) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  console.log("🎬 showGifPickerForPost:", postId);

  var oldPanel = document.getElementById("gif-panel-post-" + postId);
  if (oldPanel) oldPanel.remove();

  // Position : près du bouton réaction du post si dispo, sinon centré
  var position = "left:50%;top:25%;transform:translateX(-50%);";
  var gifBtn = event?.target;
  if (gifBtn && gifBtn.classList && gifBtn.classList.contains("post-action")) {
    var rect = gifBtn.getBoundingClientRect();
    position = "left:" + Math.min(rect.left + 30, window.innerWidth - 420) + "px;top:" + Math.max(rect.top - 10, 10) + "px;";
  }
  passioGifPanel({
    id: "gif-panel-post-" + postId,
    position: position,
    onPick: function(gifUrl) { addGifToPost(postId, gifUrl); }
  });
  return false;
}

// Poste un GIF comme COMMENTAIRE (jamais comme réaction/compteur) sur un fil
// quelconque : post du fil, événement IRL ou live CDV. Le GIF = un commentaire
// dont le texte est l'URL, rendu en image par _commentBodyHtml. Sync selon le
// contexte (post_comments / event_comments / cdv_live_comments).
function _postGifComment(threadId, gifUrl) {
  var thread = (typeof _findCommentThread === "function") ? _findCommentThread(threadId) : null;
  if (!thread) return false;
  if (!Array.isArray(thread.comments)) thread.comments = [];
  var meId = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : (state.user && state.user.id) || "me";
  var p = (typeof currentProfile === "function") ? currentProfile() : null;
  var nm = (p && p.name) || (state.user && state.user.name) || "Moi";
  var kind = thread.kind;
  // Une ACTIVITÉ passe par le chemin commun des commentaires d'activité (app-07,
  // 2026-11-27, sujet 151) : porte invité, verdict lu (retrait sur refus, vrai
  // identifiant sinon — plus de doublon à la relecture), notification de
  // l'organisation, un seul toast, au succès.
  if (kind === "event" && typeof _gifCommentaireActivite === "function") return _gifCommentaireActivite(threadId, gifUrl);
  // ⚠️ Le préfixe « lc_local_ » servait aux commentaires de live CDV : ce genre
  // de fil n'existe plus (ADR-011 §5).
  var cid = (kind === "event" ? "ec_local_" : "c_") + (typeof uid === "function" ? uid() : Date.now());
  thread.comments.unshift({
    id: cid, authorId: meId, authorName: nm, author: nm,
    authorEmoji: (p && p.emoji) || "✨",
    text: gifUrl, content: gifUrl, createdAt: Date.now(), at: Date.now(),
    _pending: kind !== "event"
  });
  if (typeof thread.save === "function") thread.save();
  // Même chemin que `submitComment` : la FILE (réessai, statut « Envoi… »,
  // confirmation qui fait entrer la ligne dans le total exact du fil). Le tir
  // sans confirmation laissait le GIF « local » pour toujours : compté deux
  // fois au tour suivant du filet (contre-revue).
  // Notifie l'auteur du fil (cross-compte) — au verdict de l'écriture, ou à la
  // confirmation par la file (SRV-02 : la base exige le commentaire réel).
  var _notifGif = (thread.targetUserId && thread.targetUserId !== meId && thread.fromSupabase)
    ? { to: thread.targetUserId, kind: "comment", text: "a commenté avec un GIF" } : null;
  var _apres = function (ecriture) {
    if (_notifGif && typeof notifierApresEcriture === "function") notifierApresEcriture(ecriture, _notifGif.to, _notifGif.kind, threadId, _notifGif.text);
  };
  try {
    if (kind === "event" && typeof supaAddEventComment === "function") _apres(supaAddEventComment(threadId, gifUrl));
    else if (typeof MY_UID !== "undefined" && MY_UID && typeof _enqueueCommentSync === "function") _enqueueCommentSync({ type: "post_comment", threadId: threadId, commentId: cid, nodeId: cid, text: gifUrl, notif: _notifGif });
    else if (typeof supaAddComment === "function" && typeof MY_UID !== "undefined" && MY_UID) {
      var _ecritCmt = Promise.resolve(supaAddComment(threadId, gifUrl, cid));
      _ecritCmt.then(function (ok) { if (ok && typeof _commentaireConfirme === "function") _commentaireConfirme(threadId, cid); }).catch(function () {});
      _apres(_ecritCmt);
    }
  } catch (e) {}
  if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(threadId);
  if (kind === "event" && typeof _patchEventCommentsInline === "function") { try { _patchEventCommentsInline(threadId); } catch (e) {} }
  // Met à jour le compteur 💬 sur la carte du fil — patch EN PLACE (l'ancien
  // renderFeed() reconstruisait tout le fil = lag à chaque GIF posté).
  if (kind === "post" && typeof _patchPostCommentCount === "function") {
    try { _patchPostCommentCount(threadId); } catch (e) {}
  }
  if (typeof toast === "function") toast("GIF ajouté en commentaire 🎬");
  return false;
}

function addGifToPost(postId, gifUrl) {
  console.log("🎬 addGifToPost → commentaire:", postId);
  return _postGifComment(postId, gifUrl);
}

// Met à jour EN PLACE la pastille « 😍 N » du post (fil + détail + carte carnet),
// même présentation que les réactions de commentaire. Patch ciblé (pas de re-render).
function updatePostReactionsUI(postId) {
  if (typeof _postReactChipHtml !== "function") return;
  // `CSS.escape` : `posts.id` est un texte choisi par son auteur — un guillemet
  // faisait lever le sélecteur (E-08 ; appelé aussi par le retrait en direct, R37).
  document.querySelectorAll('[data-postchip="' + CSS.escape(String(postId)) + '"]').forEach(function(h){
    h.innerHTML = _postReactChipHtml(postId);
  });
}

function addEmojiToComment(postId, commentId, emoji) {
  console.log("✨ addEmojiToComment:", postId, commentId, emoji);
  // commentId peut désigner un commentaire OU une réponse (_findCommentNode gère les deux).
  var found = (typeof _findCommentNode === "function") ? _findCommentNode(postId, commentId) : null;
  var thread = found && found.thread;
  var comment = found && found.node;
  if (!comment) return false;

  // UNE réaction par personne : le nouvel emoji remplace le précédent (re-tap =
  // toggle off). Les vraies réponses texte de node.replies restent intactes.
  if (!Array.isArray(comment.replies)) comment.replies = [];
  var res = _applyOneReaction(comment.replies, emoji, "emoji_reaction");
  if (typeof thread.save === "function") thread.save(); else saveState();
  // Sync Supabase → la réaction emoji apparaît chez tous les comptes (efface mes
  // réactions précédentes d'abord, sauf toggle off).
  _syncReactionEmoji(commentId, postId, res.removedSame ? "" : emoji);
  console.log("✅ Emoji reaction added + synced:", emoji);

  // Patch EN PLACE la pastille « 😍 N » (fluidité : pas de rebuild du fil → scroll
  // et composeur de réponse ouvert préservés). Fallback refresh si non visible.
  if (typeof _patchCmtReact !== "function" || !_patchCmtReact(postId, commentId)) {
    if (typeof _refreshCommentThreadUI === "function") _refreshCommentThreadUI(postId);
  }
  return false;
}

// À la réouverture d'un compte, boot() a déjà rendu les écrans et lancé
// supaInit() dans le même tour de boucle que _ecouterFinDeSession().
// Ce dernier est propre au chemin « session retrouvée ». Un uid local
// seul ne suffit pas. Dans le doute, conserver l'initialisation habituelle.
function compteDejaOuvertAuDemarrage() {
  try {
    return !!(window._finDeSessionEcoutee && window._supaReal && window._etatCompteCharge &&
      state && state.onboarded && state.tourSeen && !_accountPurged && _compteAuthReel() &&
      _uidProprietaireEtat === MY_UID && localStorage.getItem("passio_uid") === MY_UID &&
      _peutPousserEtat() && document.body.classList.contains("screen-feed-active"));
  } catch (e) { return false; }
}

// ⚡ INITIALISATION PRINCIPALE - Attendre boot() puis lancer initApp()
console.log("🚀 Démarrage PASSIO...");
setTimeout(function() {
  // ✅ IMPORTANT: Assurer que MY_UID est défini
  // Si boot() n'a pas chargé depuis Supabase, utiliser localStorage
  if (!window.MY_UID || window.MY_UID === 'undefined') {
    window.MY_UID = localStorage.getItem("passio_uid") || ("u_" + Math.random().toString(36).slice(2,10));
    if (!localStorage.getItem("passio_uid")) {
      localStorage.setItem("passio_uid", window.MY_UID);
    }
    console.log("✅ MY_UID assigné: " + window.MY_UID);
  }

  // boot() doit s'être exécutée pour charger l'app, donc attendre 500ms
  setTimeout(async function() {
    console.log("📱 MY_UID=" + window.MY_UID);
    // Un retour avec une restauration encore en vol ne doit pas déclencher
    // une autre restauration. Ne retenir que ce rappel secondaire, jamais
    // boot(), et conserver sa voie de secours si le réseau ne répond plus.
    let rappelPerime = false;
    if (typeof _demarragePassio !== "undefined" && !window._finDeSessionEcoutee &&
        window._supaReal && typeof state !== "undefined" && state && state.onboarded && state.tourSeen &&
        typeof _compteAuthReel === "function" && _compteAuthReel()) {
      const lecteur = MY_UID;
      const etat = state;
      let borne;
      try { performance.mark("passio:restauration-en-cours"); } catch (e) {}
      try {
        await Promise.race([_demarragePassio, new Promise(resolve => { borne = setTimeout(resolve, 2500); })]);
      } catch (e) {} finally { clearTimeout(borne); }
      rappelPerime = MY_UID !== lecteur || state !== etat || (typeof _accountPurged !== "undefined" && _accountPurged);
    }
    // ⚠️ FIX CRITIQUE 2026-06-12 : initApp() SEULEMENT si l'onboarding est déjà fait.
    // Sinon, pour un NOUVEL utilisateur, initApp → launchTourSafe retirait de force
    // la landing et l'onboarding en plein parcours d'inscription (écran âge/prénom
    // écrasé par le tour ~1,4 s après le chargement). Le parcours nouveau venu est
    // géré par boot() (landing) puis onbFinish() (renderEverything + tour + supaInit).
    var _onboarded = false;
    try { _onboarded = !!(state && state.onboarded); } catch (e) {}
    if (rappelPerime || !_onboarded) {
      console.log("⏭ initApp() ignoré : onboarding en cours (géré par boot/onbFinish)");
    } else if (compteDejaOuvertAuDemarrage()) {
      // L'ancre reste à appliquer (ex. #messages). Ne pas repeindre
      // le fil ni remplacer les lectures et abonnements en cours.
      try { ouvrirEcranDeLAncre(); } catch (e) {}
      try { performance.mark("passio:compte-repris"); } catch (e) {}
    } else if (typeof initApp === "function") {
      console.log("📱 Appel initApp()");
      try {
        initApp();
      } catch(err) {
        console.error("❌ ERREUR initApp:", err);
      }
    } else {
      console.error("❌ initApp() n'existe pas!");
    }

    // ✅ ACTIVER AUTO-REFRESH du feed (toutes les 10 secondes)
    setTimeout(function() {
      console.log("✅ Activation auto-refresh du feed");
      if (typeof startAutoRefresh === "function") {
        startAutoRefresh();
      }
    }, 1000);

  }, 500);
}, 100);

// Les outils de diagnostic exposés sur `window` (`showAdvancedDiagnostic`, `advancedDiagnostic`) sont retirés
// (audit de sécurité du 06/11, C-08) : ils montraient l'état interne et interrogeaient Supabase depuis la console.

// 🔄 FONCTION AUTO-REFRESH - Recharger les posts automatiquement toutes les 10 sec
window._autoRefreshInterval = null;
window.startAutoRefresh = function() {
  // DÉSACTIVÉ (2026-06-29) : doublon de startFeedRefreshLoop() (app-08) qui fait
  // déjà le fallback 60s + realtime. Les deux tournaient en parallèle → 2 requêtes
  // réseau/min + 2 renderFeed (celui-ci re-rendait MÊME écran feed inactif).
  // startFeedRefreshLoop reste la source unique (vérifie l'écran actif, écrit dans
  // state.supabasePosts = source canonique de findPostAnywhere).
  return;
  // eslint-disable-next-line no-unreachable
  if (window._autoRefreshInterval) return;  // Déjà actif
  console.log("🔄 Auto-refresh fallback ACTIVÉ (toutes les 60s, realtime actif par ailleurs)");
  window._autoRefreshInterval = setInterval(function() {
    supaLoadPosts().then(function(posts) {
      if (posts && posts.length > 0) {
        // Comparer avec les posts actuels
        const currentCount = (state.seed.posts || []).length;
        const newCount = posts.length;
        if (newCount !== currentCount) {
          console.log(`🔄 Feed mis à jour: ${currentCount} → ${newCount} posts`);
          const extra2 = (window._feedExtraPosts || []).filter(p => !posts.some(x => x.id === p.id));
          state.seed.posts = posts.concat(extra2);
          renderFeed();
        }
      }
    }).catch(function(err) {
      console.warn("⚠️ Auto-refresh erreur:", err.message);
    });
  }, 60000);  // Fallback 60s — les mises à jour instantanées passent par le canal realtime:posts
};

window.stopAutoRefresh = function() {
  if (window._autoRefreshInterval) {
    clearInterval(window._autoRefreshInterval);
    window._autoRefreshInterval = null;
    console.log("⏹️ Auto-refresh DÉSACTIVÉ");
  }
};

// 🔄 FONCTION FORCE REFRESH - Recharger les posts depuis Supabase MAINTENANT
window.forceRefreshFeed = function() {
  console.log("🔄 FORCE REFRESH: Chargement des posts depuis Supabase...");
  supaLoadPosts().then(function(posts) {
    if (posts && posts.length > 0) {
      const oldCount = (state.seed.posts || []).length;
      state.seed.posts = posts;
      console.log(`✅ Posts mis à jour: ${oldCount} → ${posts.length}`);
      renderFeed();
      toast(`Fil rafraîchi (${posts.length} publications)`, "success");
    } else {
      console.warn("❌ Aucun post retourné");
      toast("Aucune publication trouvée", "error");
    }
  }).catch(function(err) {
    console.error("❌ Erreur refresh:", err);
    toast("❌ Erreur: " + err.message, "error");
  });
};

// 🔧 DIAGNOSTIC PANEL - DÉSACTIVÉ (Mode normal)
// (Le diagnostic visible a été supprimé de l'interface)
console.log("✅ Mode normal - diagnostic panel désactivé");

// ✅ INITIALISATION MOODS MULTI-SELECT - EVENT DELEGATION
console.log("🎨 INITIALISATION MOODS GLOBALE");
setTimeout(function() {
  try {
    // 1. Setup event delegation (unique, robuste, fluide)
    setupMoodDelegation();

    // 2. Mettre à jour l'UI initiale
    updateMoodButtonsUI();

    console.log("🎨 MOOD INIT TERMINÉE");
  } catch(err) {
    console.error("❌ ERREUR MOOD INIT:", err.message);
  }
}, 200);

// 🔧 BOUTONS TEST SUPABASE - DÉSACTIVÉS
// (Les boutons de diagnostic ont été supprimés - app en mode normal)
console.log("✅ Mode normal - diagnostic buttons désactivés");

// 🔨 Fermer tous les diagnostics ouverts
setTimeout(() => {
  const diagnosticModal = document.getElementById("__advanced_diag_modal");
  const testModal = document.querySelector("[style*='rgba(0,0,0,0.5)']");
  if (diagnosticModal) diagnosticModal.remove();
  if (testModal && testModal !== diagnosticModal) testModal.remove();
  console.log("✅ Diagnostics fermés");
}, 100);

// INITIALISATION BOUTON DIAGNOSTIC 🔧 - Caché par défaut
setTimeout(function() {
  var diagBtn = document.createElement("button");
  diagBtn.id = "__diag_btn";
  diagBtn.textContent = "🔧";
  diagBtn.style.cssText = "position:fixed;top:20px;right:20px;width:40px;height:40px;border-radius:50%;background:#666;border:none;color:#fff;font-size:18px;cursor:pointer;z-index:99999;box-shadow:0 2px 8px rgba(0,0,0,0.3);transition:background 0.2s;display:none;";
  diagBtn.title = "Appuie sur Ctrl+Shift+D pour activer/désactiver";
  diagBtn.onclick = toggleDiagPanel;
  diagBtn.onmouseover = function() { if(!window._DEBUG_MODE) this.style.background = "#777"; };
  diagBtn.onmouseout = function() { if(!window._DEBUG_MODE) this.style.background = "#666"; };
  document.body.appendChild(diagBtn);

  // Raccourci clavier: Ctrl+Shift+D pour afficher/masquer le bouton diagnostic
  document.addEventListener("keydown", function(e) {
    if (e.ctrlKey && e.shiftKey && e.code === "KeyD") {
      e.preventDefault();
      var btn = document.getElementById("__diag_btn");
      if (btn) {
        var isVisible = btn.style.display !== "none";
        btn.style.display = isVisible ? "none" : "flex";
        if (!isVisible) {
          window._DEBUG_MODE = true;
          btn.style.background = "#ec4899";
          btn.style.borderColor = "#ec4899";
        }
      }
    }
  });
}, 500);
