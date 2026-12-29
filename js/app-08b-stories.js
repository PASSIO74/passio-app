// ======== STORIES ========
// Identifiant de l'utilisateur courant côté stories (auth Supabase ou "me").
function _myStoryAuthorId() {
  return (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me";
}

// Le dernier bandeau reçu peut survivre à une coupure réseau. Les créations
// locales sans date restent visibles. Les dates Supabase sont en millisecondes.
function _storyEcheance(s) {
  const date = s && s.createdAt;
  if (date == null || date === "") return Infinity;
  const ms = typeof date === "string" && !/^\d+$/.test(date) ? Date.parse(date) : Number(date);
  return Number.isFinite(ms) ? ms + 86400000 : Infinity;
}

// Regroupe state.seed.stories PAR AUTEUR (façon Instagram) : une seule bulle par
// profil, qui contient toutes ses stories. L'ordre des groupes suit l'activité
// la plus récente (les stories sont déjà unshift => plus récentes en tête).
// Dans chaque groupe, on joue de la plus ancienne à la plus récente.
function buildStoryGroups() {
  // ⚠️ LE BLOCAGE S'APPLIQUE ICI, ET NULLE PART AILLEURS POUR LES STORIES.
  // Cette fonction est la source UNIQUE du rail (renderStories) ET du visionneur
  // (openStoryGroup / openStoryViewerAt / playCurrentStory) : filtrer ici couvre
  // les quatre. Avant le 2026-08-30 il n'y avait AUCUN filtre — bloquer quelqu'un
  // laissait sa bulle en tête du fil et son contenu s'ouvrait en plein écran,
  // alors que `isBlocked` (app-02) annonçait en commentaire couvrir les stories
  // et l'appliquait déjà à dix-sept autres endroits. La garantie était écrite,
  // pas tenue.
  const maintenant = Date.now();
  const stories = (state.seed.stories || []).filter(s =>
    s && _storyEcheance(s) > maintenant && !(typeof isBlocked === "function" && isBlocked(s.authorId)));
  const map = new Map();
  const order = [];
  stories.forEach(s => {
    const id = String(s.authorId || "unknown");
    if (!map.has(id)) {
      const u = userById(s.authorId) || {};
      map.set(id, {
        authorId: s.authorId,
        name: s.authorName || u.name || "Passionné",
        emoji: s.authorEmoji || u.profileEmoji || "✨",
        color: s.authorColor || u.avatar || "#8b5cf6",
        stories: [],
      });
      order.push(id);
    }
    map.get(id).stories.push(s);
  });
  const groups = order.map(id => map.get(id));
  groups.forEach(g => g.stories.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)));
  // Instagram : les groupes entièrement vus passent EN FIN de barre (tri stable,
  // l'ordre d'activité est conservé dans chaque partition). `allSeen` est posé
  // sur le groupe pour que renderStories/le viewer n'aient pas à recalculer.
  const seen = (state.user && state.user.seenStories) || [];
  groups.forEach(g => { g.allSeen = g.stories.every(s => seen.includes(s.id)); });
  // Anneau VERT (Instagram) : une story « Amis proches » pas encore vue dans le groupe.
  groups.forEach(g => { g.proches = g.stories.some(s => s && s.audience === "proches" && !seen.includes(s.id)); });
  return groups.filter(g => !g.allSeen).concat(groups.filter(g => g.allSeen));
}

// Miniature de la bulle d'un groupe : la story la plus récente avec un visuel,
// sinon l'emoji du profil.
function _storyBubbleInner(g) {
  const withMedia = g.stories.slice().reverse().find(s => s.media && s.mediaType !== "video");
  if (withMedia) {
    return `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(passioMediaProteges.route(withMedia.media,{type:"stories",id:withMedia.id}))}="${safeUrlAttr(passioMediaProteges.route(withMedia.media,{type:"stories",id:withMedia.id}))}" alt="${escapeHtml(g.name)}" data-story-media="1"/>`;
  }
  const withPhoto = g.stories.slice().reverse().find(s => s.photo);
  if (withPhoto) {
    // `photo` est un identifiant d'exemple : hors de la liste servie par PASSIO, `imageDemo` rend null et l'emoji reste.
    const photoUrl = imageDemo(withPhoto.photo, "mini");
    if (photoUrl) return `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(photoUrl)}="${safeUrlAttr(photoUrl)}" alt="${escapeHtml(g.name)}" data-story-media="1"/>`;
  }
  // `profiles.emoji` est un champ libre d'un autre compte (aucune contrainte en base) :
  // ce retour part tel quel dans le HTML du rail (audit 2026-11-06).
  return escapeHtml(g.emoji || "✨");
}

// Commandes du rail SANS script dans le balisage (CSP) : les bulles portent une
// action fixe (`data-story-action`) et, pour ouvrir un groupe, l'identifiant de
// l'auteur en simple DONNÉE (`data-story-author`, échappé par escapeHtml et relu
// par getAttribute — jamais interpolé dans du code). Un seul écouteur délégué
// par point de montage, la même fonction à chaque rendu : addEventListener la
// déduplique, un rerendu ne double donc jamais un clic. Les bulles des directs
// vidéo (`_vliveChipsHtml`, composant séparé) ne portent pas d'action ici :
// leurs fermetures (`liaisons`) sont posées par `_lierDirectsRail`, au repeint
// seulement (les nœuds conservés gardent leurs écouteurs).
function _clicRailStories(ev) {
  const t = ev.target;
  const cible = t && t.closest ? t.closest("[data-story-action]") : null;
  if (!cible || !this.contains(cible)) return;
  const action = cible.getAttribute("data-story-action");
  if (action === "ajouter") {
    // Le « + » ajoute une story : le clic ne remonte pas jusqu'à la bulle (ni au-delà, comme avant).
    ev.stopPropagation();
    meOpen("story");
  } else if (action === "creer") {
    meOpen("story");
  } else if (action === "ouvrir") {
    openStoryGroup(cible.getAttribute("data-story-author"));
  }
}
// Image de bulle introuvable : on la masque, l'emoji/le fond de la bulle restent.
function _imageBulleIndisponible() { this.style.display = "none"; }
function _lierRailStories(racine, repeint) {
  racine.addEventListener("click", _clicRailStories);
  if (!repeint) return;
  racine.querySelectorAll("img[data-story-media]").forEach(function (img) {
    img.addEventListener("error", _imageBulleIndisponible);
  });
}
// Bulles des directs : une fermeture par bulle, dans l'ordre du HTML. Appelée
// UNIQUEMENT après un repeint (nœuds neufs) — une fermeture n'est pas
// dédupliquée par addEventListener, la reposer sur un nœud conservé doublerait
// le clic.
function _lierDirectsRail(racine, liaisons) {
  const bulles = racine.querySelectorAll("[data-vlive-chip]");
  for (let i = 0; i < bulles.length && i < liaisons.length; i++) liaisons[i].lier(bulles[i]);
}

// Un seul réveil pour le rail, même sans rafraîchissement du fil.
let storyFinRail = null;
let storyEcheancesRail = new Map();
function renderStories() {
  clearTimeout(storyFinRail);
  // Chercher #storiesRowFeed (feed) OU #storiesRow (explorer)
  const row = $("#storiesRowFeed") || $("#storiesRow");
  if (!row) return;
  const maintenant = Date.now();
  const groups = buildStoryGroups();
  const echeances = new Map();
  let prochaine = Infinity;
  groups.forEach(g => g.stories.forEach(s => {
    const fin = _storyEcheance(s);
    if (Number.isFinite(fin)) echeances.set(s.id, fin);
    prochaine = Math.min(prochaine, fin);
  }));
  if (Number.isFinite(prochaine)) {
    storyFinRail = setTimeout(renderStories, Math.min(86400000, Math.max(0, prochaine - Date.now())));
  }
  const myId = String(_myStoryAuthorId());

  // Mon groupe (toutes MES stories) : affiché UNE SEULE fois via la bulle "Ta story".
  // Les autres profils suivent, un par bulle.
  const myGroup = groups.find(g => String(g.authorId) === myId || String(g.authorId) === "me");
  const others = groups.filter(g => g !== myGroup);

  const me = (typeof currentProfile === "function" && currentProfile()) || {};
  const myColor = (myGroup && myGroup.color) || me.color || "#8b5cf6";
  const myEmoji = (myGroup && myGroup.emoji) || me.emoji || "✨";
  const myAvatar = (state.user && state.user.general && state.user.general.avatarPhoto) || me.avatarPhoto || "";
  const myAvatarHtml = myAvatar
    ? `<img loading="lazy" decoding="async" ${passioMediaProteges.attributImage(myAvatar)}="${safeUrlAttr(myAvatar)}" alt="Moi" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" data-story-media="1"/>`
    : escapeHtml(myEmoji);

  let html;
  if (myGroup && myGroup.stories.length) {
    // J'ai déjà des stories : la bulle ouvre MON groupe ; le petit "+" en ajoute une.
    // Anneau dégradé tant que je n'ai pas regardé ma propre story, gris ensuite (Instagram).
    const allSeen = !!myGroup.allSeen;
    html = `
      <div class="story-item" data-story-action="ouvrir" data-story-author="${escapeHtml(String(myGroup.authorId))}" tabindex="0" data-tabulable="1" data-clavier="1" title="Voir ta story">
        <div class="story-ring ${allSeen ? "seen" : ""}${myGroup.proches ? " proches" : ""}">
          <div class="story-inner" style="background:${myColor};">${myAvatarHtml}</div>
        </div>
        <button class="story-add-badge" data-story-action="ajouter" aria-label="Ajouter une story">+</button>
        <div class="story-label">Ta story</div>
      </div>
    `;
  } else {
    // Pas encore de story : bulle de création.
    html = `
      <div class="story-item" data-story-action="creer" tabindex="0" data-tabulable="1" role="button" title="Créer une story">
        <div class="story-ring create">
          <div class="story-inner" style="background:${myColor};">${myAvatarHtml}</div>
        </div>
        <div class="story-label">Ta story</div>
      </div>
    `;
  }

  // Live vidéo : les directs EN COURS, mêlés aux autres bulles de la barre.
  // ⚠️ La bulle « Live » de CRÉATION a été retirée le 2026-08-28, sur demande de
  // Benjamin : lancer un live est une action de création, sa place est dans le
  // « + » central avec les autres formats — pas en tête de la barre des stories,
  // qui montre ce que les gens PUBLIENT. L'entrée vit désormais dans le
  // sélecteur « Créer » → « Plus » → « Live vidéo » (js/ui-v2-shell.js).
  // Ne PAS la remettre ici : ce serait un doublon, et c'est exactement ce qui a
  // été retiré. Les directs réels, eux, restent affichés ci-dessous.
  const liaisonsDirects = [];
  if (typeof _vliveChipsHtml === "function") { try { html += _vliveChipsHtml(liaisonsDirects); } catch (e) { liaisonsDirects.length = 0; } }

  html += others.map(g => {
    const allSeen = !!g.allSeen;
    return `
      <div class="story-item" data-story-action="ouvrir" data-story-author="${escapeHtml(String(g.authorId))}" tabindex="0" data-tabulable="1" role="button">
        <div class="story-ring ${allSeen ? "seen" : ""}${g.proches ? " proches" : ""}">
          <div class="story-inner" style="background: ${_cssColor(g.color)};">${_storyBubbleInner(g)}</div>
        </div>
        <div class="story-label">${escapeHtml(g.name.split(" ")[0])}</div>
      </div>
    `;
  }).join("");

  // Perf : renderStories est rappelée par CHAQUE renderFeed (refresh 60 s,
  // filtres, realtime) — reconstruire des bulles identiques re-décode les
  // avatars (flash visible) et invalide le layout pour rien.
  const repeint = row._lastHtml !== html;
  if (repeint) { row.innerHTML = html; row._lastHtml = html; _lierDirectsRail(row, liaisonsDirects); }
  _lierRailStories(row, repeint);
  const rowFeed = $("#storiesRowFeed");
  if (rowFeed && rowFeed !== row) {
    const repeintFeed = rowFeed._lastHtml !== html;
    if (repeintFeed) { rowFeed.innerHTML = html; rowFeed._lastHtml = html; _lierDirectsRail(rowFeed, liaisonsDirects); }
    _lierRailStories(rowFeed, repeintFeed);
  }
  // Attendre que le rendu débranche les miniatures. Une couverture encore
  // utilisée à la une conserve son image et son autorisation propres.
  storyEcheancesRail.forEach((fin, id) => {
    if (fin <= maintenant && !echeances.has(id)) passioMediaProteges.oublierImagesStory(id, true);
  });
  storyEcheancesRail = echeances;
}

// ======== CRÉATION DE STORY ========
const STORY_BGS = [
  "linear-gradient(135deg,#7c3aed,#a78bfa)",
  "linear-gradient(135deg,#ec4899,#f97316)",
  "linear-gradient(135deg,#0ea5e9,#22d3ee)",
  "linear-gradient(135deg,#10b981,#84cc16)",
  "linear-gradient(135deg,#f43f5e,#fb7185)",
  "linear-gradient(135deg,#1e293b,#475569)",
  // Ajouts du 2026-11-26 — TOUJOURS en fin de liste : une story publiée porte
  // l'INDICE de son fond (overlay `{type:"bg", i}`), réordonner changerait le
  // fond des stories déjà en ligne.
  "linear-gradient(135deg,#f59e0b,#ef4444)",
  "linear-gradient(160deg,#0f172a,#7c3aed)",
  "linear-gradient(135deg,#fde68a,#f472b6)",
  "linear-gradient(135deg,#14b8a6,#6366f1)",
];
let _storyBg = STORY_BGS[0];

function openStoryComposer() {
  _storyBg = STORY_BGS[0];
  const swatches = STORY_BGS.map((bg, i) =>
    `<button class="story-bg-swatch ${i === 0 ? "active" : ""}" data-bg="${escapeHtml(bg)}" style="background:${bg};" aria-label="Fond ${i + 1}"></button>`
  ).join("");
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Créer une story</div>
    <div class="modal-subtitle">Visible 24 h par ta communauté.</div>
    <div class="story-compose-preview" id="storyPreview" style="background:${_storyBg};">
      <div id="storyPreviewText">Ton texte ici…</div>
    </div>
    <div class="story-bg-row">${swatches}</div>
    <textarea class="textarea" id="storyComposeText" maxlength="180" placeholder="Quoi de neuf dans ta passion ?" style="margin-top:10px;min-height:64px;"></textarea>
    <button class="btn primary block" id="storyComposePublier" style="margin-top:12px;">Publier ma story</button>
  `);
  // Action 09 : écouteurs fixes sur les nœuds de cette ouverture, sans
  // gestionnaire dans le balisage ; le fond est relu sur le bouton cliqué.
  document.querySelectorAll("#modalContent > .story-bg-row > .story-bg-swatch").forEach(function (b) {
    b.addEventListener("click", function () { selectStoryBg(b); });
  });
  const champ = document.querySelector("#modalContent > #storyComposeText");
  if (champ) champ.addEventListener("input", function () { _onStoryComposeInput(champ); });
  _lierCommandeModale("#modalContent > #storyComposePublier", function () { publishStoryFromComposer(); });
}

function _onStoryComposeInput(ta) {
  const prev = document.getElementById("storyPreviewText");
  if (prev) prev.textContent = ta.value || "Ton texte ici…";
}

function selectStoryBg(btn) {
  _storyBg = btn.getAttribute("data-bg") || STORY_BGS[0];
  document.querySelectorAll(".story-bg-swatch").forEach(s => s.classList.remove("active"));
  btn.classList.add("active");
  const prev = document.getElementById("storyPreview");
  if (prev) prev.style.background = _storyBg;
}

function publishStoryFromComposer() {
  const ta = document.getElementById("storyComposeText");
  const text = (ta && ta.value || "").trim();
  if (text.length < 1) { toast("Écris quelque chose pour ta story"); return; }
  if (contientInterdit(text)) { toast(MESSAGE_CONTENU_INTERDIT, "warning"); return; }
  const p = (typeof currentProfile === "function" && currentProfile()) || {};
  const story = {
    id: "story_" + uid(),
    authorId: (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : "me",
    authorName: p.name || state.user.name || "Moi",
    authorEmoji: p.emoji || "✨",
    authorColor: p.color || "#8b5cf6",
    text, content: text,
    bg: _storyBg,
    emoji: p.emoji || "✨",
    passion: p.passion || null,
    createdAt: Date.now(),
    fromSupabase: false,
  };
  state.seed.stories = state.seed.stories || [];
  state.seed.stories.unshift(story);
  // Rendre l'auteur résoluble par userById() (pour les rendus qui s'y fient)
  try {
    const meId = story.authorId;
    state.seed.users = (state.seed.users || []).filter(u => u.id !== meId);
    state.seed.users.push({ id: meId, name: story.authorName, profileEmoji: story.authorEmoji, avatar: story.authorColor });
  } catch(e) {}
  saveState();
  closeModal();
  try { renderStories(); } catch(e) {}
  _publierStoryAvecVerdict(story);
}

// ⚠️ « STORY PUBLIÉE » N'EST DIT QUE SI LE SERVEUR L'A ÉCRITE (CONT-06,
// 2026-09-14). Les deux composeurs appelaient `supaPublishStory` sans attendre
// ni lire son verdict, puis annonçaient la publication : un refus (RLS,
// média non uploadé, réseau) laissait une story visible sur cet appareil
// seulement, annoncée comme publiée. Optimiste à l'écran, puis le verdict : un
// échec retire la story locale et le dit. Sans compte réel ou sans SDK, la
// story reste locale et on le dit.
async function _publierStoryAvecVerdict(story) {
  const local = !window._supaReal || typeof supaPublishStory !== "function"
    || !(typeof _uidEstUnCompte === "function" && _uidEstUnCompte());
  if (local) { toast("Story enregistrée sur cet appareil", "success"); return true; }
  let ok = false;
  try { ok = await supaPublishStory(story); } catch (e) { ok = false; }
  if (ok) { toast(story.audience === "proches" ? "Story publiée pour tes amis proches" : "Story publiée", "success"); return true; }
  state.seed.stories = (state.seed.stories || []).filter(function (s) { return s.id !== story.id; });
  saveState();
  try { renderStories(); } catch (e) {}
  toast("⚠️ Story non publiée — réessaie", "warning");
  try { if (typeof diagLog === "function") diagLog("story KO " + story.id); } catch (e) {}
  return false;
}

// ═══════════════════════════════════════════════════════════════════════════
// UNE PUBLICATION DANS MA STORY (2026-12-27, remarque de Marc : « on ne peut pas
// republier cette publication en story »). La story ne porte QUE l'identifiant
// (overlay `{type:"publication", pid}`) : ni texte, ni nom, ni image recopiés.
// Chaque spectateur relit l'original AVEC SES DROITS (RLS) : supprimé, masqué,
// auteur bloqué ou compte privé non suivi → « Publication indisponible ».
// Le refus de l'auteur (`overlays` : `{type:"reglage", story:false}`) est une
// règle d'AFFICHAGE, vérifiée au bouton ET dans le lecteur, pas une barrière serveur.
// ═══════════════════════════════════════════════════════════════════════════
function partageStoryRefuse(p) {
  return !!(p && Array.isArray(p.overlays) && p.overlays.some(function (o) { return o && o.type === "reglage" && o.story === false; }));
}
function publicationPartageableEnStory(p) {
  if (!p || p._source === "seed" || p.type === "vlog" || p.isReel || p.sharedReel || p.sharedReelData) return false;
  if (!ME_ID_STICKER.test(String(p.id || ""))) return false;
  if (typeof postSupprime === "function" && postSupprime(p.id)) return false;
  // Pas encore sur le serveur : les autres n'y verraient rien.
  if (!p.fromSupabase && p.syncStatus !== "synced") return false;
  if (p.authorId === MY_UID) return true;
  return !p.authorPrive && !partageStoryRefuse(p);
}
function ajouterPublicationAMaStory(id) {
  if (window.requireAuthentication && !requireAuthentication("publier")) return false;
  const post = findPostAnywhere(id);
  if (!publicationPartageableEnStory(post)) { closeModal(); toast("Cette publication ne peut pas être partagée en story."); return false; }
  const p = (typeof currentProfile === "function" && currentProfile()) || {};
  const story = {
    id: "story_" + uid(), authorId: MY_UID || "me",
    authorName: p.name || state.user.name || "Moi", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
    text: "A partagé une publication", content: "A partagé une publication", media: null, mediaType: null,
    overlays: [{ type: "publication", pid: String(id), x: 50, y: 50 }, { type: "bg", i: 0 }],
    emoji: p.emoji || "✨", passion: post.passion || null, createdAt: Date.now(), fromSupabase: false,
  };
  state.seed.stories = state.seed.stories || [];
  state.seed.stories.unshift(story);
  saveState();
  closeModal();
  try { renderStories(); } catch (e) {}
  return _publierStoryAvecVerdict(story);
}
async function _storyPublicationPeindre(s) {
  const carte = document.querySelector("#storyOverlays .st-publication");
  if (!carte) return;
  const id = carte.getAttribute("data-pub");
  const lecteur = MY_UID;
  const indisponible = function (libelle) {
    carte.disabled = true;
    carte.removeAttribute("data-attente");
    carte.innerHTML = '<span class="st-pub-etat">' + escapeHtml(libelle || "Publication indisponible") + '</span>';
  };
  let panne = false;
  // La copie en mémoire ne prouve pas que l'original existe encore : on relit.
  if (window._supaReal && typeof supa !== "undefined" && supa) {
    let r = null;
    try { r = await supa.from("posts").select("id").eq("id", id).maybeSingle(); } catch (e) { r = { error: e }; }
    if (!carte.isConnected || lecteur !== MY_UID) return;
    panne = !r || !!r.error;
    if (!panne && !r.data) return indisponible();
    if (!findPostAnywhere(id)) await _lienPartageChercherPost(id);
  }
  try { await passioMediaProteges.projeterHeritageCartes(allPostCopies(id)); } catch (e) {}
  if (!carte.isConnected || lecteur !== MY_UID) return;
  const trouve = findPostAnywhere(id);
  if (!trouve && panne) return indisponible("Impossible de charger la publication");
  if (!trouve || trouve.isReel || trouve.sharedReel || trouve.sharedReelData || citationIndisponible({ sharedReel: id })
      || (partageStoryRefuse(trouve) && trouve.authorId !== s.authorId)) return indisponible();
  const post = passioMediaProteges.contextualiser(trouve, { type: "posts", id: id });
  const cu = userById(post.authorId) || {};
  const nom = post.authorName || cu.name || "Passionné";
  const auteur = { id: post.authorId, name: nom, photoUrl: cu.photoUrl || post.authorAvatar || null,
    profileEmoji: post.authorEmoji || cu.profileEmoji || "✨", avatar: post.authorColor || cu.avatar || "#8b5cf6" };
  const passion = passionById(post.passion) || {};
  const image = post.image || post.photo || post.poster || post.coverPhotoUrl || "";
  const visible = image && !projectionHeritageLecture().candidat(image);
  const t = lireAccroche(post.text || post.caption || "");
  const phrase = t.accroche || (t.reste.length > 120 ? _truncU16Safe(t.reste, 120) + "…" : t.reste);
  carte.innerHTML = '<span class="st-pub-entete"><span class="avatar sm" style="background:' + avatarBg(auteur) + '">' + avatarInner(auteur) + '</span>'
    + '<span class="st-pub-qui"><b>' + escapeHtml(nom) + '</b><span>' + escapeHtml(passion.id ? passion.label : "") + '</span></span></span>'
    + (phrase ? '<span class="' + (t.accroche ? "st-pub-accroche" : "st-pub-texte") + '">' + escapeHtml(masquerInterdits(phrase)) + '</span>' : "")
    + (visible ? '<img class="st-pub-media" ' + passioMediaProteges.attributImage(passioThumb(image, 700)) + '="' + safeUrlAttr(passioThumb(image, 700)) + '" alt="">' : "")
    + '<span class="st-pub-voir">Voir la publication</span>';
  _passioRepliImage(carte.querySelector(":scope > img.st-pub-media"), function (img) { img.remove(); });
  carte.removeAttribute("data-attente");
  carte.disabled = false;
}

// Conservé pour compat : redirige vers l'éditeur média.
function openStudioAsStory() { meOpen("story"); }

// ════════════════════════════════════════════════════════════════════════
// ÉDITEUR MÉDIA façon Instagram — partagé par STORIES et BOBINES.
// Média (photo/vidéo) ou fond dégradé (story) + overlays déplaçables :
// texte, emoji, GIF. Publie en story (24h) ou en bobine (is_reel).
// ════════════════════════════════════════════════════════════════════════
var meState = { mode: "story", media: null, mediaType: null, bg: STORY_BGS[0], bgIdx: 0, overlays: [], dessin: [], filtre: "normal", _seq: 0 };
// État de la caméra live (capture façon Instagram).
var meCam = { stream: null, facing: "user", recorder: null, chunks: [], recording: false, recTimer: null, recStart: 0, holdTimer: null, maxTimer: null, _boundShutter: false };
// Outils de la capture (colonne de gauche + flash), façon appareil photo
// Instagram (2026-11-27). Remis à zéro à chaque ouverture de l'éditeur.
//   boomerang   : story — un toucher = courte vidéo en aller-retour ;
//   mainsLibres : story — un toucher lance la vidéo, un toucher l'arrête ;
//   minuteur    : 0 | 3 | 10 secondes avant le déclenchement ;
//   duree       : bobine — durée maximale (15 | 30 | 60 s) ;
//   flash       : torche si la caméra en a une, sinon l'écran éclaire.
//   prises      : bobine — plusieurs prises à la suite (toucher = filmer, toucher = pause,
//                 « Terminer » = aperçu) ; un seul enregistreur, mis en pause entre deux prises.
var meCap = { boomerang: false, mainsLibres: false, minuteur: 0, duree: 60, flash: false, prises: false, compteTimer: null, compteReste: 0, boomEnCours: false, boomTimer: null, nbBrouillons: 0, brouillonEnCours: false };
var ME_DUREES_BOBINE = [15, 30, 60];
var ME_MINUTEURS = [0, 3, 10];

// LOT-15 (audit UX/UI du 2026-11-10, CRE-C10) : avant « Publier », une ligne dit
// POUR QUI et COMBIEN DE TEMPS — « Visible 24 h par ta communauté · 🎸 Musique ».
// Un compte privé lit « par tes abonnés ». Texte calculé ici, jamais saisi.
function ligneAudience(mode) {
  var prive = !!(state.user && state.user.general && state.user.general.isPrivate);
  var qui = prive ? "tes abonnés" : "ta communauté";
  var prof = (typeof currentProfile === "function") ? currentProfile() : null;
  var p = (prof && prof.passion && typeof passionById === "function") ? passionById(prof.passion) : null;
  var passion = (p && p.label && mode === "story") ? " · " + (p.emoji ? p.emoji + " " : "") + p.label : "";
  return (mode === "story" ? "Visible 24 h par " : "Visible par ") + qui + passion;
}
function peindreLigneAudience(bouton, mode) {
  if (!bouton || !bouton.parentNode) return;
  var id = "ligneAudience_" + (bouton.id || mode);
  var l = document.getElementById(id);
  if (!l) { l = document.createElement("p"); l.id = id; l.className = "ligne-audience"; bouton.parentNode.insertBefore(l, bouton); }
  l.textContent = ligneAudience(mode);
}

function meOpen(mode) {
  // ⚠️ GARDE AVANT TOUT LE RESTE. `mePublish` était gardée, pas `meOpen` — or
  // c'est `meOpen` qui ouvre l'éditeur média en `phase-capture`, donc qui
  // déclenche la demande d'accès CAMÉRA. Mesuré le 2026-09-01 : un visiteur
  // sans compte touchant « Ta story » dans la rangée du Fil se retrouvait dans
  // la capture caméra plein écran, à une tape de l'entrée directe. Deux règles
  // du lot y passaient d'un coup — « aucune demande de permission à l'entrée »
  // et « l'inscription arrive au moment de l'action engageante », publier une
  // story en étant une. Rien à voir avec un écran : `screen-feed` reste actif,
  // seul `#mediaEditor` se pose par-dessus — un contrôle d'écran ne le voit pas.
  if (window.requireAuthentication && !requireAuthentication(mode === "bobine" ? "bobine" : "publier")) return;
  _meMontageDemonter();
  meState = { mode: mode || "story", media: null, mediaType: null, bg: STORY_BGS[0], bgIdx: 0, overlays: [], dessin: [], filtre: "normal", _seq: 0, source: null, montage: null };
  // Une ouverture repart d'un écran LIBRE : un drapeau d'écriture de brouillon resté
  // levé rendrait le geste retour inerte pour toute la session.
  meCap.brouillonEnCours = false;
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  ed.classList.remove("me-video", "me-montage");
  document.getElementById("meMedia").innerHTML = "";
  document.getElementById("meOverlays").innerHTML = "";
  _meDessinRendre();
  // Fond noir pendant la capture (pas le dégradé de l'ancien composer).
  document.getElementById("meCanvas").style.background = "#000";
  // Placeholder gardé masqué : il ne sert que de fallback si la caméra échoue.
  document.getElementById("mePlaceholder").classList.add("hidden");
  // Outils de capture : chaque ouverture repart d'un appareil photo « neutre ».
  _meAnnulerCompte();
  _meBoomerangAbandonner();
  meCam._flashEnCours = false;
  meCap.boomerang = false; meCap.mainsLibres = false; meCap.minuteur = 0; meCap.duree = 60; meCap.flash = false; meCap.prises = false; meCap.boomEnCours = false;
  // Phase capture par défaut (le loader caméra s'affiche le temps de l'init).
  meFermerDessin();
  ed.classList.remove("phase-edit", "me-recording", "me-cam-on", "me-no-cam", "me-fond", "me-texte-ouvert", "me-dessin", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises");
  ed.classList.add("me-vide");
  _meAppliquerMode(mode);
  _meTeReinitialiser();
  // Entrée d'historique : ce panneau recouvre tout, CAMÉRA ALLUMÉE. Sans elle,
  // le geste de retour ne le fermait pas — l'écran changeait dessous et
  // l'objectif restait actif.
  if (!ed.classList.contains("open")) pushOverlayHistory("media", "#media");
  ed.classList.add("open", "phase-capture");
  ed.setAttribute("aria-hidden", "false");
  lockBodyScroll("mediaEditor");
  _meBindShutter();
  _meBrancherGlisseModes();
  _mePeindreFiltres();
  _meMajRail();
  _meMajRetour();
  _meMajModes(true);   // l'éditeur vient d'être affiché : l'onglet actif se centre maintenant
  _meMajBrouillons();
  meStartCamera();
}

// ── MODE (story | bobine) — UNE fonction pour l'ouverture ET pour les onglets ──
// Tout ce qui dépend du mode est posé ici : textes, galerie (une bobine est une
// vidéo), outils du rail, consigne. Changer d'onglet ne rallume PAS la caméra.
function _meAppliquerMode(mode) {
  var isBob = (mode === "bobine");
  meState.mode = isBob ? "bobine" : "story";
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.toggle("me-mode-bobine", isBob); ed.classList.toggle("me-mode-story", !isBob); }
  var phTitle = document.getElementById("mePhTitle"); if (phTitle) phTitle.textContent = isBob
    ? "Ajoute une vidéo pour ta bobine" : "Ajoute une photo ou une vidéo";
  // Bobine = VIDÉO uniquement (galerie filtrée sur les vidéos, pas de photo).
  var mediaInput = document.getElementById("meMediaInput"); if (mediaInput) mediaInput.accept = isBob ? "video/*" : "image/*,video/*";
  var galThumb = document.getElementById("meGalleryThumb"); if (galThumb) galThumb.setAttribute("aria-label", isBob ? "Choisir une vidéo" : "Choisir dans la galerie");
  var gradBtn = document.getElementById("meGradientBtn"); if (gradBtn) gradBtn.style.display = isBob ? "none" : "";
  var title = document.getElementById("meTitle"); if (title) title.textContent = isBob ? "Bobine" : "Story";
  var pub = document.getElementById("mePublishBtn");
  if (pub) pub.textContent = isBob ? "Publier ma bobine" : "Publier ma story";
  try { peindreLigneAudience(pub, isBob ? "bobine" : "story"); } catch (e) {}
  try { _mePeindreBoutonProches(); } catch (e) {}
  // Les outils propres à la story s'éteignent en passant à la bobine.
  if (isBob) { meCap.boomerang = false; meCap.mainsLibres = false; }
  else meCap.prises = false;
  _meMajRail();
  _meMajModes();
  _meMajConsigne();
}

// Onglets du bas : Publier · Story · Bobine · Live. Story et Bobine se changent
// SUR PLACE (même caméra) ; Publier et Live rendent la main aux moteurs
// existants (Studio, direct) — l'éditeur se ferme d'abord, caméra comprise.
function meChoisirMode(m) {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("open") || !ed.classList.contains("phase-capture")) return;
  if (meCam.recording || meCap.compteTimer || meCap.boomEnCours || meCam._flashEnCours) return;   // pas en plein tournage
  // ⚠️ La suite part 80 ms APRÈS la fermeture (même patron que les capsules des
  // bobines) : `meClose()` rend son entrée d'historique par un retour différé, et
  // une navigation posée avant lui laisserait cette entrée orpheline sous l'écran
  // suivant — un geste retour sans effet.
  if (m === "post") {
    meClose();
    setTimeout(function () {
      if (typeof ouvrirStudioPublication !== "function" || !ouvrirStudioPublication()) { try { goTo("studio"); } catch (e) {} }
    }, 80);
    return;
  }
  if (m === "live") {
    if (typeof startVideoLive !== "function") { toast("Le direct n'est pas disponible ici"); return; }
    meClose();
    setTimeout(function () { startVideoLive(); }, 80);
    return;
  }
  if (m !== "story" && m !== "bobine") return;
  if (meState.mode === m) { _meMajModes(); return; }
  _meAppliquerMode(m);
}
function _meMajModes(sansAnimation) {
  var bande = document.getElementById("meModes"); if (!bande) return;
  var actif = null;
  bande.querySelectorAll(".me-mode").forEach(function (b) {
    var oui = b.getAttribute("data-mode") === meState.mode;
    b.classList.toggle("actif", oui);
    b.setAttribute("aria-selected", oui ? "true" : "false");
    if (oui) actif = b;
  });
  // L'onglet actif se place au CENTRE de la bande (comme Instagram).
  if (actif && bande.clientWidth) {
    var cible = actif.offsetLeft - (bande.clientWidth - actif.offsetWidth) / 2;
    try { bande.scrollTo({ left: cible, behavior: sansAnimation ? "auto" : "smooth" }); } catch (e) { bande.scrollLeft = cible; }
  }
}
// Glisser sur la scène (capture seulement) passe de Story à Bobine et retour.
function _meBrancherGlisseModes() {
  if (meCam._boundGlisse) return;
  var c = document.getElementById("meCanvas"); if (!c) return;
  meCam._boundGlisse = true;
  var depart = null;
  c.addEventListener("pointerdown", function (e) {
    var ed = document.getElementById("mediaEditor");
    depart = (ed && ed.classList.contains("phase-capture") && e.isPrimary !== false) ? { x: e.clientX, y: e.clientY, t: Date.now() } : null;
  });
  c.addEventListener("pointerup", function (e) {
    var d = depart; depart = null;
    if (!d) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - d.t > 700) return;
    meChoisirMode(dx < 0 ? "bobine" : "story");
  });
  c.addEventListener("pointercancel", function () { depart = null; });
}

// ── RAIL D'OUTILS (colonne de gauche) ───────────────────────────────────────
function _meBoomerangPossible() {
  return !!(window.MediaRecorder && window.HTMLCanvasElement && HTMLCanvasElement.prototype.captureStream);
}
function _meMajRail() {
  var ed = document.getElementById("mediaEditor");
  document.querySelectorAll("#meRail .me-rail-btn[data-modes]").forEach(function (b) {
    var modes = " " + b.getAttribute("data-modes") + " ";
    var montre = modes.indexOf(" " + meState.mode + " ") !== -1;
    if (b.id === "meBoomBtn" && !_meBoomerangPossible()) montre = false;
    if (b.id === "meBrouillonsBtn" && !(meCap.nbBrouillons > 0)) montre = false;
    b.hidden = !montre;
  });
  var poser = function (id, actif) {
    var b = document.getElementById(id); if (!b) return;
    b.classList.toggle("actif", !!actif); b.setAttribute("aria-pressed", actif ? "true" : "false");
  };
  poser("meBoomBtn", meCap.boomerang);
  poser("meMainsBtn", meCap.mainsLibres);
  poser("mePrisesBtn", meCap.prises);
  var pastB = document.getElementById("meBrouillonsPastille"); if (pastB) pastB.textContent = meCap.nbBrouillons > 0 ? String(meCap.nbBrouillons) : "";
  var btnB = document.getElementById("meBrouillonsBtn"); if (btnB) btnB.setAttribute("aria-label", "Mes brouillons" + (meCap.nbBrouillons > 0 ? " (" + meCap.nbBrouillons + ")" : ""));
  poser("meEffetsBtn", !!(ed && ed.classList.contains("me-filtres-ouverts") && ed.classList.contains("phase-capture")));
  var min = document.getElementById("meMinuteurBtn");
  if (min) {
    min.classList.toggle("actif", meCap.minuteur > 0);
    min.setAttribute("aria-label", meCap.minuteur ? "Minuteur : " + meCap.minuteur + " secondes" : "Minuteur désactivé");
    var past = document.getElementById("meMinuteurPastille"); if (past) past.textContent = meCap.minuteur ? meCap.minuteur + " s" : "";
    var libMin = document.getElementById("meMinuteurLib"); if (libMin) libMin.textContent = meCap.minuteur ? "Minuteur · " + meCap.minuteur + " s" : "Minuteur";
  }
  var dur = document.getElementById("meDureeBtn");
  if (dur) {
    dur.setAttribute("aria-label", "Durée maximale de la bobine : " + meCap.duree + " secondes");
    var ico = document.getElementById("meDureeIco"); if (ico) ico.textContent = String(meCap.duree);
    var libDur = dur.querySelector(".me-rail-lib"); if (libDur) libDur.textContent = "Durée · " + meCap.duree + " s";
  }
  var flash = document.getElementById("meFlashBtn");
  if (flash) {
    flash.classList.toggle("actif", meCap.flash); flash.setAttribute("aria-pressed", meCap.flash ? "true" : "false");
    flash.setAttribute("aria-label", meCap.flash ? "Flash activé" : "Flash désactivé");
  }
  // Choix gardé d'une ouverture à l'autre ; lu UNE fois (sans stockage, il vit en mémoire).
  if (meCap.railReplie == null) {
    meCap.railReplie = false;
    try { meCap.railReplie = localStorage.getItem("passio_me_rail_replie") === "1"; } catch (e) {}
  }
  var replie = !!meCap.railReplie;
  if (ed) ed.classList.toggle("me-rail-replie", replie);
  var plier = document.getElementById("meRailPlier");
  if (plier) { plier.setAttribute("aria-expanded", replie ? "false" : "true"); plier.setAttribute("aria-label", replie ? "Afficher les noms des outils" : "Masquer les noms des outils"); }
}
// La consigne sous le déclencheur dit TOUJOURS ce que fait le prochain toucher.
function _meMajConsigne() {
  var h = document.getElementById("meCaptureHint"); if (!h) return;
  var ed = document.getElementById("mediaEditor");
  var cam = !!(ed && ed.classList.contains("me-cam-on"));
  var t;
  if (meCap.boomEnCours) t = "Création du boomerang…";
  else if (meCap.compteTimer) t = "Touche le bouton pour annuler";
  else if (meCam.recording && meCam.enPause) t = meCap.minuteur
    ? "Appuie · la suite démarre dans " + meCap.minuteur + " s · « Terminer » pour l'aperçu"
    : "Appuie pour filmer la suite · « Terminer » pour l'aperçu";
  else if (meCam.recording && _mePlusieursPrises()) t = "Appuie pour mettre en pause";
  else if (meCam.recording) t = "Appuie pour arrêter";
  else if (!cam) t = meState.mode === "bobine" ? "Appuie pour choisir une vidéo" : "Appuie pour choisir une photo ou une vidéo";
  else if (meCap.minuteur) {
    // Minuteur armé : tout part au relâché, après le décompte (un maintien ne filme pas).
    var quoi = (meState.mode === "bobine" || meCap.mainsLibres) ? "la vidéo démarre" : (meCap.boomerang ? "boomerang" : "photo");
    t = "Appuie · " + quoi + " dans " + meCap.minuteur + " s";
  }
  else if (_mePlusieursPrises()) t = "Appuie pour filmer une prise · appuie encore pour la mettre en pause";
  else if (meState.mode === "bobine") t = "Appuie pour filmer · appuie encore pour arrêter";
  else if (meCap.boomerang) t = "Appuie pour un boomerang";
  else if (meCap.mainsLibres) t = "Appuie pour filmer · appuie encore pour arrêter";
  else t = "Appuie pour une photo · maintiens pour une vidéo";
  h.textContent = t;
}
function meBasculerBoomerang() {
  if (meState.mode !== "story" || meCam.recording || meCap.boomEnCours) return;
  if (!_meBoomerangPossible()) { toast("Boomerang indisponible sur cet appareil"); return; }
  meCap.boomerang = !meCap.boomerang;
  if (meCap.boomerang) meCap.mainsLibres = false;   // un seul sens pour le toucher
  _meMajRail(); _meMajConsigne();
}
function meBasculerMainsLibres() {
  if (meState.mode !== "story" || meCam.recording || meCap.boomEnCours) return;
  meCap.mainsLibres = !meCap.mainsLibres;
  if (meCap.mainsLibres) meCap.boomerang = false;
  _meMajRail(); _meMajConsigne();
}
function meChangerMinuteur() {
  if (meCam.recording || meCap.boomEnCours) return;
  _meAnnulerCompte();
  meCap.minuteur = ME_MINUTEURS[(ME_MINUTEURS.indexOf(meCap.minuteur) + 1) % ME_MINUTEURS.length];
  _meMajRail();   // la pastille du bouton dit la durée : pas de toast par-dessus le déclencheur
  _meMajConsigne();
}
function meChangerDuree() {
  if (meState.mode !== "bobine" || meCam.recording) return;
  meCap.duree = ME_DUREES_BOBINE[(ME_DUREES_BOBINE.indexOf(meCap.duree) + 1) % ME_DUREES_BOBINE.length];
  _meMajRail();   // le rond du bouton porte le nombre de secondes
}
// Effets = la rangée de filtres, repliée par défaut (l'écran de capture reste net).
function meBasculerEffets() {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("phase-capture") || meCam.recording) return;
  _mePeindreFiltres();
  ed.classList.toggle("me-filtres-ouverts");
  _meMajRail();
}
function meBasculerRail() {
  meCap.railReplie = !meCap.railReplie;
  try { localStorage.setItem("passio_me_rail_replie", meCap.railReplie ? "1" : "0"); } catch (e) {}
  _meMajRail();
}

// ── FLASH ──────────────────────────────────────────────────────────────────
// Torche matérielle quand la piste vidéo en propose une (caméra arrière,
// Android) ; sinon c'est l'ÉCRAN qui éclaire (caméra avant, iPhone) : plein
// blanc le temps d'une photo, anneau lumineux pendant une vidéo.
function meBasculerFlash() {
  if (meCam.recording) return;
  meCap.flash = !meCap.flash;
  _meMajRail();
}
function _meTorche(oui) {
  try {
    var piste = meCam.stream && meCam.stream.getVideoTracks && meCam.stream.getVideoTracks()[0];
    var caps = piste && piste.getCapabilities ? piste.getCapabilities() : null;
    if (!piste || !caps || !caps.torch) return Promise.resolve(false);
    // Un pilote qui ne répond jamais ne doit pas retenir la prise : 1 s, puis on fait sans.
    return Promise.race([
      piste.applyConstraints({ advanced: [{ torch: !!oui }] }).then(function () { return true; }, function () { return false; }),
      new Promise(function (res) { setTimeout(function () { res(false); }, 1000); })
    ]);
  } catch (e) { return Promise.resolve(false); }
}

// ── MINUTEUR ───────────────────────────────────────────────────────────────
function _meLancerCompte(secondes, puis) {
  _meAnnulerCompte();
  var el = document.getElementById("meCompte");
  var ed = document.getElementById("mediaEditor");
  meCap.compteReste = secondes;
  if (el) el.textContent = String(secondes);
  if (ed) ed.classList.add("me-compte-actif");
  setTimeout(_meMajConsigne, 0);   // après la pose du minuteur ci-dessous
  meCap.compteTimer = setInterval(function () {
    meCap.compteReste--;
    if (meCap.compteReste > 0) { if (el) el.textContent = String(meCap.compteReste); return; }
    _meAnnulerCompte();
    // L'éditeur a pu être fermé ou la caméra coupée pendant le décompte.
    var e2 = document.getElementById("mediaEditor");
    if (e2 && e2.classList.contains("open") && e2.classList.contains("phase-capture") && e2.classList.contains("me-cam-on")) puis();
  }, 1000);
}
function _meAnnulerCompte() {
  if (meCap.compteTimer) { clearInterval(meCap.compteTimer); meCap.compteTimer = null; }
  meCap.compteReste = 0;
  var el = document.getElementById("meCompte"); if (el) el.textContent = "";
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-compte-actif");
  _meMajConsigne();
}
// Enregistrement « verrouillé » : lancé par un toucher, il continue doigt levé.
function _meVerrouiller(oui) {
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.toggle("me-verrouille", !!oui);
  _meMajConsigne();
}
// Page masquée (appel entrant, changement d'application) : une prise verrouillée
// continuait « dans le vide » — horloge au-delà de la durée choisie, image figée.
// Elle s'arrête sur son aperçu ; un décompte ou un boomerang s'annule.
if (!window._meVeilleArmee) {
  window._meVeilleArmee = true;
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) return;
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("open")) return;
    try {
      if (meCap.compteTimer) _meAnnulerCompte();
      if (meCap.boomEnCours) { _meBoomerangAbandonner(); _meMajConsigne(); }
      if (meCam.recording && _mePlusieursPrises()) { if (!meCam.enPause) _meMettreEnPause(); }
      else if (meCam.recording) meStopRecording();
    } catch (e) { try { if (typeof diagLog === "function") diagLog("editeur en veille: " + ((e && e.message) || e)); } catch (_) {} }
  });
}
// Ce que fait UN toucher du déclencheur, selon le mode et les outils armés.
function _meDeclencher() {
  var action = function () {
    if (meState.mode === "story" && meCap.boomerang) { meCaptureBoomerang(); return; }
    if (meCam.recording && meCam.enPause) { _meReprendrePrise(); if (meCam.recording && !meCam.enPause) _meVerrouiller(true); return; }
    if (meState.mode === "bobine" || meCap.mainsLibres) {
      if (window.MediaRecorder) meStartRecording();
      if (meCam.recording) _meVerrouiller(true);
      else toast("Enregistrement impossible ici — choisis une vidéo dans la galerie");
      return;
    }
    meCapturePhoto();
  };
  if (meCap.minuteur) _meLancerCompte(meCap.minuteur, action); else action();
}

function meClose() {
  var ed = document.getElementById("mediaEditor");
  _meAnnulerCompte();
  _meBoomerangAbandonner();
  meStopRecording(true);
  _meOublierPriseEnFin();
  meStopCamera();
  const _meEtaitOuvert = !!(ed && ed.classList.contains("open"));
  _meTeReinitialiser();
  meFermerDessin();
  _meMusiqueArreter();
  var _pst = document.getElementById("meStickerPanel"); if (_pst) _pst.remove();
  var _pbr = document.getElementById("meBrouillonsPanel"); if (_pbr) _pbr.remove();
  _meMontageDemonter();
  meState.source = null; meState.montage = null;
  if (ed) { ed.classList.remove("open", "phase-edit", "phase-capture", "me-recording", "me-cam-on", "me-fond", "me-texte-ouvert", "me-filtres-ouverts", "me-video", "me-montage", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.setAttribute("aria-hidden", "true"); }
  unlockBodyScroll("mediaEditor");
  if (_meEtaitOuvert && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
  try { var v = document.querySelector("#meMedia video"); if (v) v.pause(); } catch(e) {}
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  var bar = document.getElementById("meEmojiBar"); if (bar) bar.remove();
}
// Bouton du haut : en édition (‹) → revient à la capture ; en capture (✕) → ferme.
// ⚠️ Ce qui a été préparé (photo, vidéo, textes, dessin) ne se jette plus d'un
// seul toucher (2026-11-27) : on DEMANDE avant d'abandonner, comme Instagram.
function meTopBack() {
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("me-texte-ouvert")) { meFermerEditeurTexte(true); return; }
  if (ed && ed.classList.contains("me-montage")) { meFermerMontage(false); return; }
  if (ed && ed.classList.contains("phase-edit")) {
    if (_meADuContenu()) { _meDemanderAbandon(); return; }
    meBackToCapture(); return;
  }
  // En capture : des prises déjà filmées (en cours ou en pause) ne se jettent pas d'un toucher.
  if (ed && meCam.recording && _meTempsFilme() > 500 && typeof ouvrirFeuilleConfirmation === "function") {
    _meAnnulerCompte();   // sous la question, un décompte de reprise ne doit pas relancer la prise
    ouvrirFeuilleConfirmation({
      titre: "Abandonner " + (meState.mode === "bobine" ? "cette bobine" : "cette story") + " ?",
      texte: "Ce que tu as filmé sera perdu.",
      actions: [{ id: "abandonner", libelle: "Abandonner", danger: true, agir: function () { meClose(); } }],
      annuler: "Continuer"
    });
    return;
  }
  meClose();
}
function _meADuContenu() {
  return !!(meState && (meState.media || (meState.overlays && meState.overlays.length) || (meState.dessin && meState.dessin.length)));
}
function _meDemanderAbandon() {
  if (typeof ouvrirFeuilleConfirmation !== "function") { meBackToCapture(); return; }
  var quoi = meState.mode === "bobine" ? "cette bobine" : "cette story";
  var actions = [];
  // « Enregistrer le brouillon » (2026-11-27, comme Instagram) : on retrouve son
  // travail depuis l'écran de capture. Proposé seulement là où le stockage durable existe.
  if (_meBrouillonsPossibles()) actions.push({ id: "brouillon", libelle: "Enregistrer le brouillon", agir: function () {
    var edition = meState;
    meEnregistrerBrouillon().then(function (ok) {
      // L'écriture d'une vidéo prend du temps : l'éditeur a pu être fermé entre-temps
      // (`meBackToCapture` rallumerait alors la caméra d'un éditeur invisible), ou
      // rouvert sur autre chose (`meOpen` repart d'un état neuf).
      var e = document.getElementById("mediaEditor");
      if (ok && meState === edition && e && e.classList.contains("open") && e.classList.contains("phase-edit")) meBackToCapture();
    }).catch(function (err) {
      try { if (typeof diagLog === "function") diagLog("brouillon: " + ((err && err.message) || err)); } catch (e2) {}
      toast("⚠️ Brouillon non enregistré — réessaie", "warning");
    });
  } });
  actions.push({ id: "abandonner", libelle: "Abandonner", danger: true, agir: function () { meBackToCapture(); } });
  ouvrirFeuilleConfirmation({
    titre: "Abandonner " + quoi + " ?",
    texte: actions.length > 1 ? "Enregistre un brouillon pour la reprendre plus tard, ou abandonne : ce que tu as préparé sera perdu." : "Ce que tu as préparé sera perdu.",
    actions: actions,
    annuler: "Continuer la modification"
  });
}

// ── BROUILLONS (story et bobine, 2026-11-27) ─────────────────────────────────
// Un brouillon garde le média (BLOB), les textes, stickers, dessin, filtre et fond
// dans IndexedDB (`idb-store.js`) : il survit au rechargement. Six au plus par
// compte, quatorze jours.
// Stockage : UNE CLÉ PAR BROUILLON + un index de fiches légères. Compter et lister
// ne lisent que l'index ; un média n'est remonté qu'à la reprise de SON brouillon.
// ⚠️ UN BROUILLON APPARTIENT À UN COMPTE (`_fileProprietaire`, règle AUTH-06) et
// part avec lui (`purgeAccountScopedData`, `doDeleteAccount`). PAS DE COMPTE, PAS
// DE BROUILLON : un propriétaire « visiteur » serait le même pour tous les
// visiteurs de l'appareil — le travail de l'un proposé au suivant.
// ⚠️ Écritures : on LIT le verdict de la transaction — un brouillon qu'on croit
// enregistré et qui ne l'est pas, c'est un travail perdu sans le savoir.
var ME_BROUILLONS_MAX = 6;
var ME_BROUILLON_JOURS = 14;
function _meBrouillonCompte() {
  try { return (typeof _fileProprietaire === "function" && _fileProprietaire()) || null; } catch (e) { return null; }
}
function _meBrouillonsPossibles() {
  return typeof idbBrouillonsIndex === "function" && typeof idbBrouillonsModifier === "function"
    && typeof idbBrouillonLire === "function" && !!window.indexedDB && !!_meBrouillonCompte();
}
function _meBrouillonPerime(f) {
  return !(Number(f && f.at) > Date.now() - ME_BROUILLON_JOURS * 86400000);
}
function _meBrouillonValide(f, compte) {
  return !!f && typeof f.id === "string" && !!compte && f.compte === compte
    && (f.mode === "story" || f.mode === "bobine") && !_meBrouillonPerime(f);
}
// Les FICHES des brouillons de CE compte, les plus récentes d'abord (sans média).
// Une lecture impossible rend [] (rien à montrer) — elle ne sert jamais de base à une écriture.
async function meBrouillonsLire() {
  if (!_meBrouillonsPossibles()) return [];
  var compte = _meBrouillonCompte(), index;
  try { index = await idbBrouillonsIndex(); } catch (e) { index = undefined; }
  if (!Array.isArray(index) || _meBrouillonCompte() !== compte) return [];
  // Un brouillon PÉRIMÉ n'est plus montré : il ne doit pas non plus rester sur
  // l'appareil (jusqu'à ~27 Mo chacun, que personne ne pourrait plus supprimer).
  if (index.some(function (f) { return !f || typeof f.id !== "string" || _meBrouillonPerime(f); })) _mePurgerBrouillonsPerimes();
  return index.filter(function (f) { return _meBrouillonValide(f, compte); })
    .sort(function (a, b) { return Number(b.at) - Number(a.at); });
}
// Retire du stockage les brouillons périmés (de tous les comptes) et les fiches illisibles.
function _mePurgerBrouillonsPerimes() {
  if (meCap.purgeBrouillons || typeof idbBrouillonsModifier !== "function") return;
  meCap.purgeBrouillons = true;
  Promise.resolve(idbBrouillonsModifier(function (index) {
    var dehors = index.filter(function (f) { return f && typeof f.id === "string" && _meBrouillonPerime(f); });
    return {
      index: index.filter(function (f) { return f && typeof f.id === "string" && !_meBrouillonPerime(f); }),
      retirer: dehors.map(function (f) { return f.id; })
    };
  })).catch(function () {}).then(function () { meCap.purgeBrouillons = false; });
}
// Le voile qui TIENT l'écran pendant une lecture ou une écriture de brouillon (durée
// inconnue : pas de faux pourcentage). Rend faux si un autre traitement tient déjà
// l'écran — on ne lui retire pas son voile.
function _meVoileBrouillon(texte) {
  if (document.getElementById("meProgressOv")) return false;
  _meShowProgress(texte);
  ["meProgressPct", "meProgressBar"].forEach(function (id) {
    var n = document.getElementById(id); if (!n) return;
    (id === "meProgressBar" && n.parentNode ? n.parentNode : n).remove();
  });
  return true;
}
// Vignette de la liste : une image réduite de ce qui est à l'écran (photo, ou image courante de la vidéo).
function _meBrouillonApercu() {
  try {
    var src = document.querySelector("#meMedia img, #meMedia video");
    if (!src) return null;
    var w = src.videoWidth || src.naturalWidth, h = src.videoHeight || src.naturalHeight;
    if (!w || !h) return null;
    var k = Math.min(1, 220 / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } catch (e) { return null; }
}
async function meEnregistrerBrouillon() {
  if (!_meADuContenu()) return false;
  // Un seul enregistrement à la fois : un second toucher pendant l'écriture d'une
  // vidéo lourde créerait un second brouillon du même travail.
  if (meCap.brouillonEnCours) return false;
  var refus = function (pourquoi) { toast("⚠️ Brouillon non enregistré — " + pourquoi, "warning"); return false; };
  if (!_meBrouillonsPossibles()) return refus(_meBrouillonCompte() ? "indisponible sur cet appareil" : "connecte-toi pour garder un brouillon");
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("me-texte-ouvert")) meFermerEditeurTexte(true);
  var compte = _meBrouillonCompte();
  var edition = meState;   // l'édition qu'on enregistre (`meOpen` en crée une autre)
  var blob = meState.media ? _meDataUrlToBlob(meState.media) : null;
  if (meState.media && !blob) return refus("média illisible");
  // L'écran est TENU pendant l'écriture (une bobine pèse jusqu'à ~27 Mo) : sans
  // voile, on pouvait retoucher l'édition, publier ou fermer pendant qu'un état
  // déjà dépassé s'enregistrait. Un autre traitement tient déjà l'écran : pas maintenant.
  if (!_meVoileBrouillon("Enregistrement du brouillon…")) return false;
  meCap.brouillonEnCours = true;
  var res = null, enr = null;
  try {
    enr = {
      v: 2,
      id: meState.brouillonId || ("br_" + uid()),
      compte: compte,
      mode: meState.mode === "bobine" ? "bobine" : "story",
      mediaType: meState.media ? (meState.mediaType === "video" ? "video" : "photo") : null,
      blob: blob,
      // Copies à plat : ni l'identifiant d'écran d'un élément, ni une référence vivante.
      overlays: meState.overlays.map(function (o) { var c = JSON.parse(JSON.stringify(o)); delete c.id; return c; }),
      dessin: JSON.parse(JSON.stringify(meState.dessin || [])),
      filtre: _storyFiltreId(meState.filtre),
      bgIdx: meState.media ? null : meState.bgIdx,
      at: Date.now()
    };
    var fiche = { id: enr.id, compte: compte, mode: enr.mode, mediaType: enr.mediaType, bgIdx: enr.bgIdx, apercu: _meBrouillonApercu(), at: enr.at };
    // UNE transaction : la fiche, l'enregistrement et le ménage partent ensemble.
    res = await idbBrouillonsModifier(function (index) {
      var autres = index.filter(function (f) { return f && typeof f.id === "string" && f.id !== enr.id; });
      var dehors = {};
      // On ne retire QUE ce qui est périmé, et — au-delà du plafond — MES plus
      // anciens : jamais le brouillon d'un autre compte (sa purge est celle de son compte).
      autres.filter(_meBrouillonPerime).forEach(function (f) { dehors[f.id] = true; });
      var evinces = autres.filter(function (f) { return !dehors[f.id] && f.compte === compte; })
        .sort(function (a, b) { return Number(b.at) - Number(a.at); })
        .slice(ME_BROUILLONS_MAX - 1);
      evinces.forEach(function (f) { dehors[f.id] = true; });
      return {
        index: [fiche].concat(autres.filter(function (f) { return !dehors[f.id]; })),
        poser: [enr],
        retirer: Object.keys(dehors),
        rendu: { evinces: evinces.length }
      };
    });
  } catch (e) {
    // Une erreur de PROGRAMME n'est pas un stockage plein : elle laisse une trace.
    try { if (typeof diagLog === "function") diagLog("brouillon enregistrer: " + ((e && e.message) || e)); } catch (e2) {}
    res = null;
  } finally {
    // Quoi qu'il arrive, l'écran est rendu : un drapeau resté levé rendait le retour
    // inerte et retenait les mises à jour de l'application.
    meCap.brouillonEnCours = false;
    _meHideProgress();
  }
  if (!res || res.ok !== true) {
    return refus(res && res.cause === "quota" ? "plus assez de place sur l'appareil"
      : res && res.cause === "delai" ? "l'appareil n'a pas répondu, réessaie"
      : "stockage de l'appareil indisponible");
  }
  // Le compte a changé PENDANT l'écriture (déconnexion, autre compte) : la purge du
  // compte est passée avant la fin de la transaction — ce brouillon n'a plus de propriétaire ici.
  if (_meBrouillonCompte() !== compte) { meSupprimerBrouillon(enr.id); return false; }
  // Le lien « cette édition = ce brouillon » ne se pose que sur l'édition ENREGISTRÉE :
  // posé sur une autre (éditeur rouvert pendant l'écriture), sa publication
  // supprimerait ce brouillon-ci.
  if (meState === edition) meState.brouillonId = enr.id;
  var evinces = (res.rendu && res.rendu.evinces) || 0;
  toast(evinces ? "Brouillon enregistré — le plus ancien a été retiré (" + ME_BROUILLONS_MAX + " au plus)" : "Brouillon enregistré", "success");
  _meMajBrouillons();
  return true;
}
// Retire un brouillon (fiche + média) par son identifiant. Pas de garde de compte :
// l'identifiant est aléatoire, et la suppression doit aussi pouvoir suivre une
// publication arrivée ou un changement de compte.
async function meSupprimerBrouillon(id) {
  if (!id || typeof idbBrouillonsModifier !== "function") return false;
  var res = null;
  try {
    res = await idbBrouillonsModifier(function (index) {
      return { index: index.filter(function (f) { return f && f.id !== id; }), retirer: [id] };
    });
  } catch (e) {
    try { if (typeof diagLog === "function") diagLog("brouillon supprimer: " + ((e && e.message) || e)); } catch (e2) {}
    res = null;
  }
  _meMajBrouillons();
  return !!(res && res.ok === true);
}
// Le bouton « Brouillons » de la colonne ne se montre que s'il y en a.
function _meMajBrouillons() {
  return meBrouillonsLire().then(function (liste) {
    meCap.nbBrouillons = liste.length;
    _meMajRail();
    return liste;
  }, function () { meCap.nbBrouillons = 0; _meMajRail(); return []; });
}
function meOuvrirBrouillons() {
  var exist = document.getElementById("meBrouillonsPanel"); if (exist) { exist.remove(); return; }
  if (meCam.recording || meCap.compteTimer || meCap.boomEnCours) return;
  var panneau = document.createElement("div");
  panneau.id = "meBrouillonsPanel"; panneau.className = "me-panneau me-panneau-liste me-panneau-brouillons";
  panneau.setAttribute("role", "dialog"); panneau.setAttribute("aria-label", "Mes brouillons");
  var titre = document.createElement("div"); titre.className = "me-tiroir-titre"; titre.textContent = "Brouillons";
  panneau.appendChild(titre);
  var liste = document.createElement("div"); liste.className = "me-brouillons-liste";
  panneau.appendChild(liste);
  document.body.appendChild(panneau);
  var peindre = function (brouillons) {
    liste.textContent = "";
    if (!brouillons.length) {
      var vide = document.createElement("div"); vide.className = "me-sticker-vide"; vide.textContent = "Aucun brouillon.";
      liste.appendChild(vide); return;
    }
    brouillons.forEach(function (b) {
      var ligne = document.createElement("div"); ligne.className = "me-brouillon"; ligne.setAttribute("data-brouillon", b.id);
      var reprendre = document.createElement("button"); reprendre.type = "button"; reprendre.className = "me-brouillon-reprendre";
      var vignette = document.createElement("span"); vignette.className = "me-brouillon-vignette";
      if (typeof b.apercu === "string" && b.apercu.indexOf("data:image/") === 0) {
        var im = document.createElement("img"); im.alt = ""; im.src = b.apercu; vignette.appendChild(im);
      } else {
        vignette.style.background = b.mediaType ? "#111" : (STORY_BGS[Number(b.bgIdx) % STORY_BGS.length] || STORY_BGS[0]);
        vignette.textContent = b.mediaType === "video" ? "🎬" : "Aa";
      }
      var texte = document.createElement("span"); texte.className = "me-brouillon-texte";
      var quoi = document.createElement("b"); quoi.textContent = (b.mode === "bobine" ? "Bobine" : "Story") + (b.mediaType === "video" ? " · vidéo" : b.mediaType === "photo" ? " · photo" : " · texte");
      var quand = document.createElement("span"); quand.textContent = (typeof fmtTime === "function") ? fmtTime(b.at) : "";
      texte.appendChild(quoi); texte.appendChild(quand);
      reprendre.appendChild(vignette); reprendre.appendChild(texte);
      reprendre.setAttribute("aria-label", "Reprendre ce brouillon de " + (b.mode === "bobine" ? "bobine" : "story"));
      reprendre.addEventListener("click", function () { meReprendreBrouillon(b.id); });
      var suppr = document.createElement("button"); suppr.type = "button"; suppr.className = "me-brouillon-suppr";
      suppr.textContent = "✕"; suppr.setAttribute("aria-label", "Supprimer ce brouillon");
      suppr.addEventListener("click", function () {
        var effacer = function () {
          meSupprimerBrouillon(b.id).then(function (ok) {
            if (!ok) { toast("⚠️ Brouillon non supprimé — réessaie", "warning"); return; }
            meBrouillonsLire().then(function (l) { if (l.length) peindre(l); else panneau.remove(); });
          });
        };
        // Un brouillon ne se jette pas d'un toucher : la croix est à 8 px de « Reprendre ».
        if (typeof ouvrirFeuilleConfirmation !== "function") { effacer(); return; }
        ouvrirFeuilleConfirmation({
          titre: "Supprimer ce brouillon ?",
          texte: "Il sera effacé de cet appareil.",
          actions: [{ id: "supprimer", libelle: "Supprimer", danger: true, agir: effacer }],
          annuler: "Garder"
        });
      });
      ligne.appendChild(reprendre); ligne.appendChild(suppr);
      liste.appendChild(ligne);
    });
  };
  meBrouillonsLire().then(peindre);
}
// Reprendre : le brouillon redevient l'édition en cours (il reste enregistré tant
// qu'il n'est ni publié, ni supprimé — un rechargement en route ne le perd pas).
async function meReprendreBrouillon(id) {
  var ed = document.getElementById("mediaEditor");
  // La capture au repos : ni prise, ni décompte, ni boomerang, ni photo au flash en route.
  var auRepos = function () {
    return !!ed && ed.classList.contains("open") && ed.classList.contains("phase-capture")
      && !meCam.recording && !meCap.compteTimer && !meCap.boomEnCours && !meCam._flashEnCours;
  };
  if (!auRepos()) return false;
  var compte = _meBrouillonCompte();
  var fiche = (await meBrouillonsLire()).find(function (x) { return x.id === id; });
  var panneau = document.getElementById("meBrouillonsPanel"); if (panneau) panneau.remove();
  if (!fiche) { toast("Ce brouillon n'existe plus"); _meMajBrouillons(); return false; }
  // L'écran est TENU pendant la lecture du média (une vidéo lourde prend du temps) : un
  // déclencheur touché à ce moment posait un autre média sous le lien de CE brouillon —
  // et sa publication aurait supprimé le brouillon.
  if (!auRepos() || !_meVoileBrouillon("Ouverture du brouillon…")) return false;
  var b, data = null, illisible = false;
  try {
    // L'enregistrement complet (avec son média) n'est lu qu'ICI, pour CE brouillon.
    try { b = await idbBrouillonLire(id); } catch (e) { b = undefined; }
    if (b && b.blob) {
      try { data = await _meReadFile(b.blob); } catch (e) { data = null; }
      if (!data) illisible = true;
    }
  } finally { _meHideProgress(); }
  if (b === undefined || illisible) { toast("⚠️ Brouillon illisible sur cet appareil", "warning"); return false; }
  // Fiche sans enregistrement, ou enregistrement d'un autre compte : rien à reprendre.
  if (!b || b.compte !== compte || _meBrouillonCompte() !== compte) {
    if (!b) meSupprimerBrouillon(id);
    toast("Ce brouillon n'existe plus"); return false;
  }
  // L'éditeur a pu être fermé pendant la lecture (retour système, appel entrant).
  if (!auRepos()) return false;
  var zoneMedia = document.getElementById("meMedia"), zoneOverlays = document.getElementById("meOverlays");
  var toile = document.getElementById("meCanvas"), attente = document.getElementById("mePlaceholder");
  if (!zoneMedia || !zoneOverlays || !toile) return false;
  if (meState.mode !== b.mode) _meAppliquerMode(b.mode);
  meState.overlays = []; meState.dessin = []; meState._seq = 0;
  zoneOverlays.innerHTML = "";
  if (data) {
    meSetMedia(data, b.mediaType === "video" ? "video" : "photo");
    meState.source = null; meState.montage = null;   // ✂️ repartira de la vidéo posée
    meChoisirFiltre(b.filtre || "normal");
  } else {
    // Mode Créer : le fond choisi (un INDICE de STORY_BGS, jamais une chaîne CSS).
    meState.media = null; meState.mediaType = null;
    meState.bgIdx = Number.isInteger(b.bgIdx) ? ((b.bgIdx % STORY_BGS.length) + STORY_BGS.length) % STORY_BGS.length : 0;
    meState.bg = STORY_BGS[meState.bgIdx];
    zoneMedia.innerHTML = "";
    toile.style.background = meState.bg;
    if (attente) attente.classList.add("hidden");
    meEnterEditPhase();
    ed.classList.add("me-fond");
    _meMajBoutonsFond();
  }
  (Array.isArray(b.overlays) ? b.overlays : []).forEach(function (o) { if (o && typeof o === "object") meAddOverlay(JSON.parse(JSON.stringify(o))); });
  document.querySelectorAll("#meOverlays .me-overlay.selected").forEach(function (e) { e.classList.remove("selected"); });
  meState.dessin = JSON.parse(JSON.stringify(Array.isArray(b.dessin) ? b.dessin : []));
  _meDessinRendre();
  _meMajVide();
  meState.brouillonId = b.id;
  toast("Brouillon repris");
  return true;
}
// Geste RETOUR du système (app-02, `closeCurrentOverlay`) : en édition avec du
// contenu, il ne ferme pas tout — il pose la même question que le bouton ‹.
// Rend `true` quand l'éditeur RESTE ouvert (l'appelant repose son entrée d'historique).
function meRetourGarde() {
  var ed = document.getElementById("mediaEditor");
  if (!ed || !ed.classList.contains("open")) return false;
  // Un brouillon en cours d'écriture : l'écran est tenu, le retour ne fait rien.
  if (meCap.brouillonEnCours) return true;
  // Une question déjà à l'écran (« Abandonner ? », « Supprimer ce brouillon ? ») : le
  // retour vaut « Continuer », en capture comme en édition, et il ne fait QUE cela.
  // Placée plus bas, elle laissait le retour arrêter une prise SOUS la feuille.
  if (document.getElementById("feuilleConfirmation") && typeof window._fermerFeuilleConf === "function") { window._fermerFeuilleConf(); return true; }
  // En capture : une prise en cours s'ARRÊTE sur son aperçu (elle n'est pas jetée),
  // un décompte ou un boomerang s'annule. Le retour suivant fermera l'éditeur.
  if (meCam.recording) { meStopRecording(); return true; }
  if (meCap.compteTimer) { _meAnnulerCompte(); return true; }
  if (meCap.boomEnCours) { _meBoomerangAbandonner(); _meMajConsigne(); return true; }
  var brouillons = document.getElementById("meBrouillonsPanel");
  if (brouillons) { brouillons.remove(); return true; }
  if (!ed.classList.contains("phase-edit")) return false;
  // La feuille de finition de la bobine (lot UI-7) : le retour la referme, elle seule.
  var finition = document.getElementById("v7BobineSheet");
  if (finition && !finition.hidden && window.PassioUIV7 && typeof PassioUIV7.closeReelSheet === "function") { PassioUIV7.closeReelSheet(); return true; }
  // Un tiroir ouvert (stickers, emoji, GIF) : le retour le referme, lui seul.
  var tiroir = ["meStickerPanel", "meEmojiBar", "meGifPanel"].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if (tiroir.length) { tiroir.forEach(function (p) { p.remove(); }); _meMusiqueArreterSiLibre(); return true; }
  if (!_meADuContenu()) return false;
  _meDemanderAbandon();
  return true;
}
// Aperçu musical lancé depuis le tiroir puis tiroir fermé sans choisir : il s'arrête.
function _meMusiqueArreterSiLibre() {
  try { if (!meState.overlays.some(function (o) { return o.type === "musique"; })) _meMusiqueArreter(); } catch (e) {}
}
// Les NOMS des outils d'édition s'affichent à l'arrivée, puis s'effacent : il
// ne reste que les ronds, et la story est dégagée (comme Instagram).
var ME_NOMS_OUTILS_MS = 4500;
function _meMontrerNomsOutils() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  clearTimeout(meCam._nomsTimer);
  ed.classList.add("me-noms-outils");
  meCam._nomsTimer = setTimeout(function () { ed.classList.remove("me-noms-outils"); }, ME_NOMS_OUTILS_MS);
}
// Le bouton du haut dit ce qu'il fait : ✕ ferme (capture), ‹ revient à l'appareil photo (édition).
function _meMajRetour() {
  var b = document.getElementById("meBackBtn"), ed = document.getElementById("mediaEditor");
  if (!b || !ed) return;
  var edition = ed.classList.contains("phase-edit");
  b.textContent = edition ? "‹" : "✕";
  b.classList.toggle("me-retour-chevron", edition);
  b.setAttribute("aria-label", edition ? "Revenir à l'appareil photo" : "Fermer");
}
function meBackToCapture() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  _meMontageDemonter();
  meState.media = null; meState.mediaType = null; meState.overlays = []; meState.dessin = []; meState._seq = 0;
  meState.source = null; meState.montage = null; meState.brouillonId = null;
  ed.classList.remove("me-video");
  _meMusiqueArreter();
  meFermerDessin(); _meDessinRendre();
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  document.getElementById("meMedia").innerHTML = "";
  document.getElementById("meOverlays").innerHTML = "";
  document.getElementById("meCanvas").style.background = "#000";
  document.getElementById("mePlaceholder").classList.add("hidden");
  _meTeReinitialiser();
  ed.classList.remove("phase-edit", "me-no-cam", "me-fond", "me-texte-ouvert", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.classList.add("phase-capture", "me-vide");
  meState.filtre = "normal"; _mePeindreFiltres();
  _meAnnulerCompte();
  ["meStickerPanel", "meEmojiBar", "meGifPanel", "meBrouillonsPanel"].forEach(function (id) { var p = document.getElementById(id); if (p) p.remove(); });
  try { if (window.PassioUIV7 && typeof PassioUIV7.closeReelSheet === "function") PassioUIV7.closeReelSheet(); } catch (e) {}
  _meMajRail(); _meMajRetour(); _meMajModes(true); _meMajConsigne();
  _meMajBrouillons();
  meStartCamera();
}
function meEnterEditPhase() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  _meAnnulerCompte();
  _meBoomerangAbandonner();   // un média posé par un autre chemin ne sera pas remplacé par une rafale en vol
  meStopRecording(true);
  meStopCamera();
  // La rangée d'effets ouverte en capture se replie : le filtre choisi RESTE
  // appliqué, et le bouton ✨ de l'édition la rouvre.
  ed.classList.remove("phase-capture", "me-filtres-ouverts", "me-verrouille", "me-boom-capture", "me-flash-plein", "me-flash-anneau", "me-glisse", "me-pause", "me-prises"); ed.classList.add("phase-edit");
  _meMajRetour();
  _meMontrerNomsOutils();
  meState._enteredEditAt = Date.now(); // anti clic-fantôme : bloque une publication immédiate
}
// Absorbe le prochain clic (le « ghost click » émis après un pointerup tactile),
// pour qu'il n'atteigne pas le bouton Publier qui vient d'apparaître sous le doigt.
function _meSwallowNextClick() {
  var t;
  var swallow = function(e) {
    e.stopPropagation(); e.preventDefault();
    document.removeEventListener("click", swallow, true);
    clearTimeout(t);
  };
  document.addEventListener("click", swallow, true);
  t = setTimeout(function() { document.removeEventListener("click", swallow, true); }, 700);
}

// ---- Caméra live ----
async function meStartCamera() {
  if (meState.mode !== "bobine" && meState.mode !== "story") return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { _meNoCamera(); return; }
  // ⚠️ `getUserMedia` rend la main APRÈS un délai (permission, matériel). Entre
  // temps la personne a pu fermer l'éditeur, toucher « Publier » ou « Créer », ou
  // rechanger de caméra : sans ce jeton, le flux arrivé en retard restait allumé,
  // éditeur fermé (relecture du 2026-11-27).
  var jetonCam = meCam._jetonCam = (meCam._jetonCam || 0) + 1;
  try {
    meStopCamera();
    var stream = await navigator.mediaDevices.getUserMedia({
      // 1080p : qualité « niveau Instagram » pour photos ET vidéos (le poids
      // reste maîtrisé par le bitrate plafonné de meStartRecording). Micro
      // TRAITÉ mono (anti-écho/bruit/gain — le stéréo désactive l'anti-écho).
      video: { facingMode: meCam.facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: 48000 }
    });
    var edCam = document.getElementById("mediaEditor");
    if (jetonCam !== meCam._jetonCam || !edCam || !edCam.classList.contains("open") || !edCam.classList.contains("phase-capture")) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      return;
    }
    meCam.stream = stream;
    var v = document.getElementById("meCamVideo");
    if (!v) { meStopCamera(); _meNoCamera(); return; }
    v.srcObject = stream; v.muted = true;
    v.style.transform = (meCam.facing === "user") ? "scaleX(-1)" : "none";
    var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.remove("me-no-cam"); ed.classList.add("me-cam-on"); }
    _meMajConsigne();
    try { await v.play(); } catch(e) {}
  } catch(e) { if (jetonCam === meCam._jetonCam) _meNoCamera(); }
}
function meStopCamera() {
  try { if (meCam.stream) meCam.stream.getTracks().forEach(function(t) { t.stop(); }); } catch(e) {}
  meCam.stream = null;
  var v = document.getElementById("meCamVideo"); if (v) { try { v.srcObject = null; } catch(e) {} }
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-cam-on");
}
function _meNoCamera() {
  // Pas d'accès caméra → on masque le loader et on retombe sur le placeholder galerie/fond.
  var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.remove("me-cam-on"); ed.classList.add("me-no-cam"); }
  var ph = document.getElementById("mePlaceholder"); if (ph) ph.classList.remove("hidden");
  _meMajConsigne();
}
function meFlipCamera() {
  if (meCam.recording || meCap.boomEnCours) return;   // changer de caméra couperait la prise
  if (!meCam.stream) { meStartCamera(); return; }
  meCam.facing = (meCam.facing === "user") ? "environment" : "user";
  meStartCamera();
}

// Capture photo : on dessine l'image de la vidéo dans un canvas.
function meCapturePhoto() {
  // Une bobine est une vidéo : pas de capture photo.
  if (meState.mode === "bobine") { toast("Une bobine est une vidéo : appuie pour filmer"); return; }
  var v = document.getElementById("meCamVideo");
  if (!v || !v.videoWidth) { mePickMedia(); return; }
  // Flash : la torche s'allume (ou l'écran passe au blanc) un court instant
  // AVANT la prise, le temps que l'exposition de la caméra s'y fasse.
  if (meCap.flash && !meCam._flashEnCours) {
    meCam._flashEnCours = true;
    var edF = document.getElementById("mediaEditor");
    _meTorche(true).then(function (torche) {
      if (!torche && edF) edF.classList.add("me-flash-plein");
      setTimeout(function () {
        try {
          // Éditeur fermé ou caméra coupée pendant l'éclair : on ne prend rien
          // (sans image, `meCapturePhoto` ouvrirait la galerie — après coup).
          if (edF && edF.classList.contains("open") && edF.classList.contains("phase-capture") && edF.classList.contains("me-cam-on")) meCapturePhoto();
        } finally {
          meCam._flashEnCours = false;
          if (torche) _meTorche(false);
          if (edF) edF.classList.remove("me-flash-plein");
        }
      }, torche ? 380 : 240);
    });
    return;
  }
  try {
    var c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    var ctx = c.getContext("2d");
    if (meCam.facing === "user") { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    var url = c.toDataURL("image/jpeg", 0.88);
    meSetMedia(url, "photo");
  } catch(e) { toast("Impossible de prendre la photo"); }
}

// Meilleur format d'ENREGISTREMENT vidéo : mp4/H.264 D'ABORD — c'est le seul
// format lisible PARTOUT (iPhone/Safari compris). Un webm (VP8/VP9) filmé sur
// Android/desktop était INVISIBLE pour les testeurs iOS. webm reste le repli
// pour les navigateurs sans encodeur H.264 (Chrome récent sait faire du mp4).
function _passioBestVideoMime() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  var prefs = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (var i = 0; i < prefs.length; i++) {
    try { if (MediaRecorder.isTypeSupported(prefs[i])) return prefs[i]; } catch (e) {}
  }
  return "";
}

// Enregistrement vidéo (maintien du déclencheur).
// Attente maximale de la fin d'une prise arrêtée (voir `meStartRecording`).
var ME_FIN_PRISE_MAX_MS = 5000;
function _mePriseEnFin() {
  return !!meCam._finAttendueA && Date.now() - meCam._finAttendueA < ME_FIN_PRISE_MAX_MS;
}
// L'éditeur se ferme, ou revient à une capture neuve : la fin d'une prise encore
// attendue ne doit plus poser son aperçu (sur un éditeur fermé, ou sur la capture).
function _meOublierPriseEnFin() {
  if (meCam.recorder) meCam.recorder._jete = true;
  meCam._finAttendueA = 0;
}
function meStartRecording() {
  if (!meCam.stream || !window.MediaRecorder || meCam.recording) return;
  // ⚠️ UNE PRISE QUI FINIT N'EST PAS ÉCRASÉE PAR LA SUIVANTE. Entre `stop()` et la fin
  // réelle de l'enregistreur (`onstop`), `meCam.recording` est déjà faux : un second
  // toucher (double toucher pour arrêter, « Terminer » puis le déclencheur) lançait
  // un NOUVEL enregistreur et la prise qui finissait était perdue. Tant que son aperçu
  // est attendu, on ne filme pas ; l'attente est bornée (un `onstop` qui ne viendrait
  // jamais ne condamne pas la caméra).
  if (_mePriseEnFin()) return;
  meCam._finAttendueA = 0;
  var mime = _passioBestVideoMime();
  // Bitrate plafonné : sans ça le navigateur enregistre à 5-8 Mbps → une
  // vidéo de 60 s pèse 40+ Mo et sature le Storage (1 Go en gratuit).
  // 3,5 Mbps vidéo (1080p30 H.264 net) + 128 kbps audio → 60 s ≈ 27 Mo,
  // dans le budget du timeout d'upload proportionnel (~5 s/Mo, cap 3 min).
  var recOpts = { videoBitsPerSecond: 3500000, audioBitsPerSecond: 128000 };
  if (mime) recOpts.mimeType = mime;
  try { meCam.recorder = new MediaRecorder(meCam.stream, recOpts); }
  catch(e) {
    try { meCam.recorder = mime ? new MediaRecorder(meCam.stream, { mimeType: mime }) : new MediaRecorder(meCam.stream); }
    catch(e2) { return; }
  }
  // ⚠️ UN ENREGISTREUR NE PARLE QUE POUR LUI. Ses morceaux et sa fin sont liés à SON
  // instance, et « jeté » (`_jete`, posé par un arrêt silencieux) est SON drapeau :
  // un drapeau commun (`meCam._silent`) restait levé quand l'enregistreur était déjà
  // inactif, et avalait la prise suivante ; la fin tardive d'une prise jetée versait
  // son dernier morceau dans la suivante.
  var rec = meCam.recorder, morceaux = [];
  rec._jete = false;
  rec.ondataavailable = function(ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
  rec.onstop = function () { _meOnRecordingStop(rec, morceaux); };
  try { rec.start(); } catch(e) { return; }
  meCam.chunks = morceaux;
  meCam.recording = true; meCam.recStart = Date.now();
  // Temps RÉELLEMENT filmé : cumul des prises terminées + prise en cours (les pauses
  // d'une bobine en plusieurs prises ne comptent pas).
  meCam.recCumul = 0; meCam.segStart = meCam.recStart; meCam.enPause = false; meCam.nbPrises = 1; meCam.recDuree = null;
  var ed = document.getElementById("mediaEditor"); if (ed) { ed.classList.add("me-recording"); ed.classList.toggle("me-prises", _mePlusieursPrises()); }
  if (meCap.flash) _meTorche(true).then(function (torche) { if (!torche && ed && meCam.recording) ed.classList.add("me-flash-anneau"); });
  _meMajConsigne();
  meCam.recTimer = setInterval(_meUpdateRecTime, 200);
  meCam.maxTimer = setTimeout(function() { meStopRecording(); }, _meDureeMaxMs());
}
// Durée maximale d'une prise : celle choisie pour la bobine (15 / 30 / 60 s), 60 s en story.
function _meDureeMaxMs() {
  return (meState.mode === "bobine" ? (meCap.duree || 60) : 60) * 1000;
}
// Temps réellement filmé (ms), pauses exclues.
function _meTempsFilme() {
  return (meCam.recCumul || 0) + (meCam.recording && !meCam.enPause ? Date.now() - (meCam.segStart || meCam.recStart) : 0);
}

// ── PLUSIEURS PRISES (bobine, 2026-11-27) ────────────────────────────────────
// Comme Instagram : on filme, on s'arrête, on reprend ailleurs, puis « Terminer ».
// UN SEUL MediaRecorder, mis en `pause()` entre deux prises : le fichier produit ne
// contient que ce qui a été filmé, sans montage ni assemblage après coup. Entre deux
// prises on ne change ni de caméra ni de mode (l'enregistreur est lié au flux).
function _mePlusieursPrises() { return meState.mode === "bobine" && !!meCap.prises; }
function meBasculerPrises() {
  if (meState.mode !== "bobine" || meCam.recording || meCap.boomEnCours) return;
  meCap.prises = !meCap.prises;
  _meMajRail(); _meMajConsigne();
}
// Une pause ne dure pas indéfiniment : la caméra reste allumée, et une mise à jour
// de l'application attend la fin de l'enregistrement (pwa-detect.js). Passé ce
// délai, les prises filmées vont à leur aperçu — elles ne sont pas jetées.
var ME_PAUSE_MAX_MS = 180000;
function _meMettreEnPause() {
  if (!meCam.recording || meCam.enPause || !meCam.recorder) return;
  // Durée presque atteinte : il ne resterait rien à filmer — l'aperçu, pas une pause
  // dont le toucher suivant ne pourrait que terminer.
  if (_meDureeMaxMs() - _meTempsFilme() < 400) { meStopRecording(); return; }
  // Navigateur sans pause() : la prise se termine (aperçu), elle n'est pas perdue.
  try { meCam.recorder.pause(); } catch (e) { meStopRecording(); return; }
  meCam.recCumul = _meTempsFilme();
  meCam.enPause = true;
  clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer);
  clearTimeout(meCam.pauseTimer);
  meCam.pauseTimer = setTimeout(function () {
    if (!meCam.recording || !meCam.enPause) return;
    _meAnnulerCompte();
    var f = document.getElementById("feuilleConfirmation");
    if (f && typeof window._fermerFeuilleConf === "function") window._fermerFeuilleConf();
    toast("Pause trop longue — voici l'aperçu de tes prises");
    meStopRecording();
  }, ME_PAUSE_MAX_MS);
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.remove("me-recording", "me-verrouille", "me-flash-anneau"); ed.classList.add("me-pause"); }
  if (meCap.flash) _meTorche(false);
  _meUpdateRecTime();
  _meMajConsigne();
}
function _meReprendrePrise() {
  if (!meCam.recording || !meCam.enPause || !meCam.recorder) return;
  var reste = _meDureeMaxMs() - (meCam.recCumul || 0);
  if (reste < 400) { meStopRecording(); return; }   // durée atteinte : l'aperçu
  try { meCam.recorder.resume(); } catch (e) { meStopRecording(); return; }
  clearTimeout(meCam.pauseTimer);
  meCam.enPause = false; meCam.segStart = Date.now(); meCam.nbPrises = (meCam.nbPrises || 1) + 1;
  var ed = document.getElementById("mediaEditor");
  if (ed) { ed.classList.remove("me-pause"); ed.classList.add("me-recording"); }
  if (meCap.flash) _meTorche(true).then(function (torche) { if (!torche && ed && meCam.recording && !meCam.enPause) ed.classList.add("me-flash-anneau"); });
  meCam.recTimer = setInterval(_meUpdateRecTime, 200);
  meCam.maxTimer = setTimeout(function () { meStopRecording(); }, reste);
  _meMajConsigne();
}
// « Terminer » : l'aperçu de ce qui a été filmé.
function mePrisesTerminer() {
  if (!meCam.recording) return;
  _meAnnulerCompte();   // minuteur armé : le décompte d'une reprise ne survit pas à « Terminer »
  meStopRecording();
}
// « Refaire » : on jette les prises — après l'avoir demandé.
function mePrisesRecommencer() {
  if (!meCam.recording) return;
  _meAnnulerCompte();
  var jeter = function () { _meAnnulerCompte(); meStopRecording(true); _meMajRail(); _meMajConsigne(); };
  if (typeof ouvrirFeuilleConfirmation !== "function") { jeter(); return; }
  ouvrirFeuilleConfirmation({
    titre: "Refaire la bobine ?",
    texte: "Les prises déjà filmées seront perdues.",
    actions: [{ id: "recommencer", libelle: "Refaire", danger: true, agir: jeter }],
    annuler: "Garder mes prises"
  });
}
function meStopRecording(silent) {
  clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer); clearTimeout(meCam.pauseTimer);
  if (!meCam.recording) return;
  meCam.recDuree = _meTempsFilme();   // AVANT de baisser le drapeau : la durée exclut les pauses
  meCam.recording = false; meCam.enPause = false;
  // Un décompte armé pour une REPRISE (minuteur + plusieurs prises) ne survit pas à
  // l'arrêt : arrivé à zéro, il relançait un enregistreur sous l'aperçu ou sous la question.
  _meAnnulerCompte();
  if (!silent) _mediaEnPreparation();
  var rec = meCam.recorder, actif = false;
  try { actif = !!rec && rec.state !== "inactive"; } catch (e) {}
  if (rec) rec._jete = !!silent;
  // Fin NON silencieuse d'un enregistreur encore actif : son aperçu arrive (`onstop`).
  meCam._finAttendueA = (!silent && actif) ? Date.now() : 0;
  try { if (actif) rec.stop(); } catch(e) { meCam._finAttendueA = 0; }
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-recording", "me-verrouille", "me-flash-anneau", "me-pause", "me-prises");
  if (meCap.flash) _meTorche(false);
  var sh = document.getElementById("meShutter"); if (sh) sh.style.setProperty("--p", 0);
  _meMajConsigne();
}
function _meUpdateRecTime() {
  var elapsed = _meTempsFilme();
  var el = document.getElementById("meRecTime");
  if (el) {
    var s = Math.floor(elapsed / 1000);
    var texte = Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
    // En pause entre deux prises : le badge dit aussi combien de prises sont dans la boîte.
    if (meCam.enPause) texte += " · " + (meCam.nbPrises || 1) + (meCam.nbPrises > 1 ? " prises" : " prise");
    el.textContent = texte;
  }
  // Anneau de progression (0→100 % sur la durée maximale de la prise).
  var sh = document.getElementById("meShutter");
  if (sh) sh.style.setProperty("--p", Math.min(100, (elapsed / _meDureeMaxMs()) * 100));
}
function _meOnRecordingStop(rec, morceaux) {
  // Prise JETÉE (« Refaire », fermeture, média posé par un autre chemin) : rien à montrer.
  if (rec && rec._jete) return;
  // La fin d'un enregistreur REMPLACÉ ne regarde plus personne (ne se produit qu'au-delà
  // de `ME_FIN_PRISE_MAX_MS` : on le note, on ne pose pas son aperçu sous la prise en cours).
  if (rec && rec !== meCam.recorder) { try { if (typeof diagLog === "function") diagLog("capture: fin tardive d'un enregistreur remplacé"); } catch (e) {} return; }
  meCam._finAttendueA = 0;
  morceaux = morceaux || meCam.chunks || [];
  // ⚠️ L'ENREGISTREUR S'EST ARRÊTÉ TOUT SEUL (piste coupée par le système, caméra
  // reprise par une autre application — surtout pendant une pause) : personne n'a
  // appelé `meStopRecording`. Sans ce bloc l'écran restait « en pause » sur un
  // enregistreur mort, et « Terminer » n'aboutissait à rien. On range l'état comme
  // le ferait un arrêt, et ce qui a été filmé part à son aperçu.
  if (meCam.recording) {
    clearTimeout(meCam.maxTimer); clearInterval(meCam.recTimer); clearTimeout(meCam.pauseTimer);
    meCam.recDuree = _meTempsFilme();
    meCam.recording = false; meCam.enPause = false;
    _meAnnulerCompte();
    _mediaEnPreparation();
    var edA = document.getElementById("mediaEditor"); if (edA) edA.classList.remove("me-recording", "me-verrouille", "me-flash-anneau", "me-pause", "me-prises");
    if (meCap.flash) _meTorche(false);
    var shA = document.getElementById("meShutter"); if (shA) shA.style.setProperty("--p", 0);
    _meMajConsigne();
  }
  // Durée RÉELLEMENT filmée (les pauses entre deux prises ne comptent pas).
  var dur = (meCam.recDuree != null) ? meCam.recDuree : (Date.now() - meCam.recStart);
  var hasData = morceaux.length > 0;
  if (meState.mode === "bobine") {
    // Prise trop brève (deux touchers coup sur coup) : rien à montrer, on le dit.
    if (dur < 500) { toast("Vidéo trop courte — appuie pour filmer, appuie encore pour arrêter"); return; }
    if (!hasData) { toast("Enregistrement impossible — réessaie ou choisis une vidéo dans la galerie"); return; }
  } else if (meCap.mainsLibres) {
    // Mains libres : c'est une VIDÉO qu'on voulait — jamais une photo de repli.
    if (dur < 500 || !hasData) { toast("Vidéo trop courte — appuie pour filmer, appuie encore pour arrêter"); return; }
  } else if (dur < 700 || !hasData) { meCapturePhoto(); return; } // story : appui bref → photo
  // ⚠️ Type SANS paramètres codecs : « video/mp4;codecs=avc1…,mp4a… » contient
  // une VIRGULE, or une data URL est coupée à la première virgule (RFC 2397) →
  // le readAsDataURL produisait une URL invalide (aperçu noir + upload cassé
  // dès qu'il y avait une piste audio). On garde juste « video/mp4 »/« video/webm ».
  var recType = ((morceaux[0] && morceaux[0].type) || "video/webm").split(";")[0];
  var blob = new Blob(morceaux, { type: recType });
  if (!blob.size) {
    if (meState.mode === "bobine") toast("Enregistrement vide — réessaie");
    else meCapturePhoto();
    return;
  }
  // Toujours afficher l'aperçu (phase édition) avant publication.
  var r = new FileReader();
  // La SOURCE est gardée pour ✂️ (durée mesurée : MediaRecorder annonce souvent
  // une durée infinie).
  r.onload = function() { meSetMedia(r.result, "video"); meState.source = { blob: blob, duree: dur / 1000, origine: "camera" }; meState.montage = null; };
  r.onerror = function() { toast("Impossible de lire la vidéo"); };
  r.readAsDataURL(blob);
}

// Déclencheur (2026-11-27, façon Instagram) :
//  • Story        : toucher = photo, maintien = vidéo (relâcher l'arrête).
//  • Bobine       : toucher = filmer, toucher encore = arrêter ; maintenir filme
//                   aussi, et relâcher arrête. Avant, il fallait MAINTENIR le
//                   doigt pendant toute la bobine (jusqu'à 60 s).
//  • Mains libres : la story se filme comme une bobine (toucher / toucher).
//  • Boomerang    : toucher = courte vidéo en aller-retour.
//  • Minuteur     : le toucher lance le décompte ; un second toucher l'annule.
function _meBindShutter() {
  if (meCam._boundShutter) return;
  var sh = document.getElementById("meShutter"); if (!sh) return;
  meCam._boundShutter = true;
  var held = false, appuiA = 0, arretAuRelache = false, pauseAuRelache = false, ignorer = false, appuiEnCours = false;
  function toucherFilme() { return meState.mode === "bobine" || meCap.mainsLibres; }
  sh.addEventListener("pointerdown", function(e) {
    e.preventDefault();
    ignorer = false; held = false; arretAuRelache = false; pauseAuRelache = false; appuiA = Date.now();
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("me-cam-on")) { ignorer = true; mePickMedia(); return; }
    // Décompte en cours : ce toucher l'annule, rien d'autre.
    if (meCap.compteTimer) { ignorer = true; _meAnnulerCompte(); return; }
    // Boomerang en cours, ou photo au flash déjà partie : ce toucher ne déclenche rien de plus.
    if (meCap.boomEnCours || meCam._flashEnCours) { ignorer = true; return; }
    // Une prise vient d'être arrêtée : son aperçu arrive — ce toucher (le second d'un
    // double toucher) ne relance rien, et n'annonce pas un enregistrement « impossible ».
    if (_mePriseEnFin()) { ignorer = true; return; }
    appuiEnCours = true;
    try { sh.setPointerCapture(e.pointerId); } catch(_) {}
    // Plusieurs prises : en pause, ce toucher REPREND (le relâché décide : bref = la
    // prise continue, maintien = pause au relâché) ; en cours, il met en pause.
    if (meCam.recording && _mePlusieursPrises()) {
      if (meCam.enPause) {
        if (meCap.minuteur) return;            // minuteur : la reprise part au relâché, après le décompte
        held = true; _meReprendrePrise();
      } else pauseAuRelache = true;
      return;
    }
    // Prise verrouillée (lancée par un toucher) : celui-ci l'arrête, au relâché.
    if (meCam.recording) { arretAuRelache = true; return; }
    // Boomerang ou minuteur : tout part au relâché.
    if (meCap.minuteur || (meState.mode === "story" && meCap.boomerang)) return;
    if (toucherFilme()) {
      // Pas de MediaRecorder (vieux navigateur) → repli galerie vidéo.
      if (!window.MediaRecorder) { ignorer = true; try { sh.releasePointerCapture(e.pointerId); } catch(_) {} mePickMedia(); return; }
      held = true;
      meStartRecording();   // filme dès l'appui : le relâché décide (toucher = verrouille, maintien = arrête)
      if (!meCam.recording) { ignorer = true; held = false; toast("Enregistrement impossible ici — choisis une vidéo dans la galerie"); }
      return;
    }
    meCam.holdTimer = setTimeout(function() { held = true; meStartRecording(); }, 320);
  });
  function end(e) {
    if (e) { e.preventDefault(); try { sh.releasePointerCapture(e.pointerId); } catch(_) {} }
    clearTimeout(meCam.holdTimer);
    if (ignorer) { ignorer = false; appuiEnCours = false; return; }
    if (!appuiEnCours) return;   // relâché sans appui sur le déclencheur : rien à conclure
    appuiEnCours = false;
    var ed = document.getElementById("mediaEditor");
    if (!ed || !ed.classList.contains("me-cam-on")) return;
    var annule = !!(e && e.type === "pointercancel");
    // « Bref » va jusqu'à 500 ms, la durée minimale d'une prise : un toucher un peu
    // lent verrouille la prise au lieu de l'arrêter sur une vidéo trop courte.
    var bref = (Date.now() - appuiA) < 500;
    if (pauseAuRelache) {
      pauseAuRelache = false;
      if (meCam.recording && !meCam.enPause) _meMettreEnPause();
      return;
    }
    if (arretAuRelache) {
      arretAuRelache = false;
      if (meCam.recording) { _meSwallowNextClick(); meStopRecording(); }
      return;
    }
    if (meCam.recording && _mePlusieursPrises()) {
      // En pause ici = minuteur armé : la reprise part après le décompte.
      if (meCam.enPause) { held = false; if (!annule) _meDeclencher(); return; }
      // Toucher bref : la prise continue, doigt levé. Maintien : pause au relâché.
      var tenuP = held; held = false;
      if (tenuP && bref && !annule) { _meVerrouiller(true); return; }
      _meMettreEnPause();
      return;
    }
    if (meCam.recording) {
      // Toucher bref là où « toucher = filmer » : la prise continue, doigt levé.
      if (held && bref && !annule && toucherFilme()) { held = false; _meVerrouiller(true); return; }
      held = false;
      _meSwallowNextClick(); meStopRecording();
      return;
    }
    var etaitTenu = held; held = false;
    // pointercancel = geste interrompu par le système : on ne déclenche rien.
    if (annule || etaitTenu) return;
    _meSwallowNextClick();
    _meDeclencher();
  }
  sh.addEventListener("pointerup", end);
  // pointercancel = relâché/interrompu → on arrête aussi (avec touch-action:none il
  // ne se déclenche normalement plus en plein enregistrement).
  sh.addEventListener("pointercancel", end);
}

// ── BOOMERANG ──────────────────────────────────────────────────────────────
// Une rafale d'images de la caméra (~1 s), rejouée en aller-retour et encodée
// en une courte vidéo par le MÊME couple canvas + MediaRecorder que la
// compression vidéo (`passioCompressVideo`). Le résultat suit ensuite le chemin
// d'une vidéo de story ordinaire (aperçu, outils, publication).
// ⚠️ Cadencé par `setInterval`, JAMAIS par requestAnimationFrame (règle maison :
// une page qui ne compose pas de frames ne le déclencherait pas).
var ME_BOOM = { images: 16, intervalle: 70, boucles: 3, ips: 22, cote: 720, delaiMax: 20000 };
function _meBoomerangAbandonner() {
  if (meCap.boomTimer) { clearInterval(meCap.boomTimer); meCap.boomTimer = null; }
  meCap.boomJeton = (meCap.boomJeton || 0) + 1;   // un encodage en vol ne posera plus rien
  // … et il s'arrête pour de bon (sans effet s'il a déjà conclu).
  if (meCap.boomArreter) { var _arret = meCap.boomArreter; meCap.boomArreter = null; try { _arret(); } catch (e) {} }
  meCap.boomEnCours = false;
  var ed = document.getElementById("mediaEditor"); if (ed) ed.classList.remove("me-boom-capture");
  var sh = document.getElementById("meShutter"); if (sh) sh.style.setProperty("--p", 0);
}
function meCaptureBoomerang() {
  if (meCap.boomEnCours) return;
  var v = document.getElementById("meCamVideo");
  if (!v || !v.videoWidth || !_meBoomerangPossible()) { toast("Boomerang indisponible sur cet appareil"); return; }
  var ed = document.getElementById("mediaEditor"), sh = document.getElementById("meShutter");
  var echelle = Math.min(1, ME_BOOM.cote / Math.max(v.videoWidth, v.videoHeight));
  // Dimensions PAIRES (H.264), comme le compresseur vidéo.
  var w = Math.max(2, Math.round(v.videoWidth * echelle / 2) * 2), h = Math.max(2, Math.round(v.videoHeight * echelle / 2) * 2);
  var miroir = meCam.facing === "user";   // ce qu'on voit est ce qu'on obtient (comme la photo)
  var images = [];
  meCap.boomEnCours = true;
  var jeton = meCap.boomJeton = (meCap.boomJeton || 0) + 1;
  if (ed) ed.classList.add("me-boom-capture");
  _meMajConsigne();
  var finir = function (message) {
    if (jeton !== meCap.boomJeton) return false;   // abandonné entre-temps (fermeture, retour)
    _meBoomerangAbandonner();
    _meMajConsigne();
    if (message) toast(message);
    return true;
  };
  meCap.boomTimer = setInterval(function () {
    try {
      var c = document.createElement("canvas"); c.width = w; c.height = h;
      var x = c.getContext("2d");
      if (miroir) { x.translate(w, 0); x.scale(-1, 1); }
      x.drawImage(v, 0, 0, w, h);
      images.push(c);
    } catch (e) { finir("Boomerang impossible — réessaie"); return; }
    // Première moitié de l'anneau : la rafale ; seconde moitié : l'encodage.
    if (sh) sh.style.setProperty("--p", Math.round(images.length / ME_BOOM.images * 50));
    if (images.length < ME_BOOM.images) return;
    clearInterval(meCap.boomTimer); meCap.boomTimer = null;
    _meBoomerangEncoder(images, w, h, function (part) { if (sh && jeton === meCap.boomJeton) sh.style.setProperty("--p", 50 + Math.round(part * 50)); })
      .then(function (dataUrl) {
              if (!finir()) return;
              meSetMedia(dataUrl, "video");
              // ✂️ Montage : pas de source caméra pour un boomerang — il se coupe depuis la vidéo posée.
              meState.source = null; meState.montage = null;
            },
            function (e) {
              try { if (typeof diagLog === "function") diagLog("boomerang KO: " + ((e && e.message) || e)); } catch (_) {}
              finir("Boomerang impossible sur cet appareil — filme une vidéo à la place");
            });
  }, ME_BOOM.intervalle);
}
function _meBoomerangEncoder(images, w, h, surProgres) {
  return new Promise(function (resolve, reject) {
    var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext("2d");
    try { ctx.drawImage(images[0], 0, 0); } catch (e) { reject(e); return; }
    var flux, rec, morceaux = [], minuteur = null, garde = null, regle = false;
    function conclure(ok, v) {
      if (regle) return; regle = true;
      clearInterval(minuteur); clearTimeout(garde);
      try { flux.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {}
      if (ok) resolve(v); else reject(v);
    }
    try {
      flux = canvas.captureStream(30);
      var mime = (typeof _passioBestVideoMime === "function") ? _passioBestVideoMime() : "";
      var opts = { videoBitsPerSecond: 2500000 };
      if (mime) opts.mimeType = mime;
      rec = new MediaRecorder(flux, opts);
    } catch (e) { reject(e); return; }
    // Aller puis retour (sans doubler les deux bouts), répété.
    var cycle = images.concat(images.slice(1, -1).reverse());
    var ordre = [];
    for (var b = 0; b < ME_BOOM.boucles; b++) ordre = ordre.concat(cycle);
    var i = 0;
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
    rec.onerror = function (ev) { conclure(false, (ev && ev.error) || new Error("boomerang-encodeur")); };
    rec.onstop = function () {
      // Type SANS paramètres codecs (virgule interdite dans une data URL — cf. _meOnRecordingStop).
      var type = ((morceaux[0] && morceaux[0].type) || "video/webm").split(";")[0];
      var blob = new Blob(morceaux, { type: type });
      if (!blob.size) { conclure(false, new Error("boomerang-vide")); return; }
      var r = new FileReader();
      r.onload = function () { conclure(true, r.result); };
      r.onerror = function () { conclure(false, r.error || new Error("boomerang-lecture")); };
      r.readAsDataURL(blob);
    };
    try { rec.start(); } catch (e) { conclure(false, e); return; }
    meCap.boomArreter = function () { try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} conclure(false, new Error("boomerang-abandonne")); };
    // Un encodeur qui ne conclut jamais ne doit pas laisser l'écran en attente.
    garde = setTimeout(function () { try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} conclure(false, new Error("boomerang-sans-verdict")); }, ME_BOOM.delaiMax);
    minuteur = setInterval(function () {
      if (i >= ordre.length) {
        clearInterval(minuteur);
        try { if (rec.state !== "inactive") rec.stop(); } catch (e) { conclure(false, e); }
        return;
      }
      try { ctx.drawImage(ordre[i], 0, 0); } catch (e) {}
      i++;
      if (surProgres) { try { surProgres(i / ordre.length); } catch (_) {} }
    }, Math.round(1000 / ME_BOOM.ips));
  });
}

function mePickMedia() { var i = document.getElementById("meMediaInput"); if (i) i.click(); }
// MODE « CRÉER » façon Instagram (2026-11-26). Le bouton « Aa » de la capture
// remplissait l'écran d'un dégradé et s'arrêtait là : aucune consigne, aucun
// curseur, il fallait trouver « Aa » tout en bas puis remplir une feuille.
// Désormais : fond coloré ET clavier ouvert d'un seul toucher, on écrit
// directement sur la story ; le fond se change depuis l'éditeur ou la barre.
// ⚠️ `focus()` doit partir DANS le geste (clic) : iOS n'ouvre pas le clavier
// sur un focus différé.
function meCycleBg() {
  if (meState.mode === "bobine") return;
  var ed = document.getElementById("mediaEditor");
  if (ed && ed.classList.contains("phase-edit") && ed.classList.contains("me-fond")) { meChangerFond(); return; }
  _meMontageDemonter();
  meState.media = null; meState.mediaType = null; meState.source = null; meState.montage = null;
  if (ed) ed.classList.remove("me-video");
  _meRemoveVideoControls();
  _meRevokePreviewUrl();
  document.getElementById("meMedia").innerHTML = "";
  meState.bg = STORY_BGS[meState.bgIdx] || STORY_BGS[0];
  meChoisirFiltre("normal");
  document.getElementById("meCanvas").style.background = meState.bg;
  document.getElementById("mePlaceholder").classList.add("hidden");
  meEnterEditPhase();
  if (ed) ed.classList.add("me-fond");
  _meMajVide(); _meMajBoutonsFond();
  meOuvrirEditeurTexte(null);
}
// Fond suivant (mode Créer uniquement).
function meChangerFond() {
  if (meState.mode === "bobine" || meState.media) return;
  meState.bgIdx = (meState.bgIdx + 1) % STORY_BGS.length;
  meState.bg = STORY_BGS[meState.bgIdx];
  var c = document.getElementById("meCanvas"); if (c) c.style.background = meState.bg;
  _meMajBoutonsFond();
  // Le focus reste dans le champ si l'éditeur est ouvert (le clavier ne retombe pas).
  var champ = document.getElementById("meTeChamp");
  var ed = document.getElementById("mediaEditor");
  if (champ && ed && ed.classList.contains("me-texte-ouvert")) { try { champ.focus(); } catch (e) {} }
}
function _meMajBoutonsFond() {
  var suivant = STORY_BGS[(meState.bgIdx + 1) % STORY_BGS.length];
  ["meFondBtn", "meTeFond"].forEach(function (id) { var b = document.getElementById(id); if (b) { b.style.background = suivant; b.style.setProperty("--me-fond-suivant", suivant); } });
}
function _meMajVide() {
  var ed = document.getElementById("mediaEditor"); if (!ed) return;
  ed.classList.toggle("me-vide", !meState.overlays.length && !(meState.dessin && meState.dessin.length));
}
function _meReadFile(file) {
  return new Promise(function(res, rej) { var r = new FileReader(); r.onload = function() { res(r.result); }; r.onerror = function() { rej(r.error); }; r.readAsDataURL(file); });
}

// ── Overlay de progression (compression vidéo) ──
// LOT-15 (CRE-C18) : `surAnnuler` pose un bouton « Annuler » — la préparation
// d'une vidéo lourde pouvait durer 90 s sans aucune commande.
function _meShowProgress(label, surAnnuler) {
  _meHideProgress();
  var d = document.createElement("div");
  d.id = "meProgressOv";
  d.style.cssText = "position:fixed;inset:0;z-index:5200;background:rgba(0,0,0,0.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;padding:24px;text-align:center;";
  d.innerHTML = '<div style="font-weight:800;font-size:15px;">' + escapeHtml(label || "Traitement…") + '</div>'
    + '<div style="width:min(260px,70vw);height:8px;border-radius:999px;background:rgba(255,255,255,0.2);overflow:hidden;"><div id="meProgressBar" style="height:100%;width:0%;background:var(--accent);transition:width 120ms linear;"></div></div>'
    + '<div id="meProgressPct" style="font-size:12px;color:rgba(255,255,255,0.7);">0 %</div>';
  if (typeof surAnnuler === "function") {
    var b = document.createElement("button");
    b.type = "button"; b.id = "meProgressAnnuler"; b.className = "btn ghost"; b.textContent = "Annuler";
    b.style.cssText = "min-height:44px;min-width:120px;color:#fff;border-color:rgba(255,255,255,0.6);";
    b.addEventListener("click", function () { surAnnuler(); });
    d.appendChild(b);
  }
  document.body.appendChild(d);
}
function _meUpdateProgress(p) {
  var bar = document.getElementById("meProgressBar");
  var pct = document.getElementById("meProgressPct");
  var v = Math.max(0, Math.min(100, Math.round((p || 0) * 100)));
  if (pct && pct.textContent === v + " %") return;
  if (bar) bar.style.width = v + "%";
  if (pct) pct.textContent = v + " %";
}
// iOS : la lecture sonore exige un toucher. Un bouton DANS l'overlay de
// progression ; `relancer` est appelé dans le gestionnaire de clic (le geste).
function _meDemanderToucher(relancer) {
  var d = document.getElementById("meProgressOv");
  if (!d) return false;
  var b = document.getElementById("meProgressToucher");
  if (b) b.remove();
  b = document.createElement("button");
  b.type = "button"; b.id = "meProgressToucher"; b.className = "btn primary";
  b.textContent = "Toucher pour préparer la vidéo";
  b.style.cssText = "min-height:48px;min-width:220px;font-weight:800;";
  b.addEventListener("click", function () { b.remove(); relancer(); });
  var annuler = document.getElementById("meProgressAnnuler");
  if (annuler) d.insertBefore(b, annuler); else d.appendChild(b);
  return true;
}
function _meHideProgress() { var d = document.getElementById("meProgressOv"); if (d) d.remove(); }

// Le son peut aller au bout alors que le MP4 prolonge sa dernière image
// pendant des dizaines de secondes. Vérifier les horodatages des images du
// résultat encodé, avant de le proposer à la publication.
function verifierImagesEncodees(blob, duree, signal, apercu) {
  return new Promise(function (resolve, reject) {
    var lecteur = document.createElement("video");
    var url = URL.createObjectURL(blob);
    var derniere = null, rappel, termine = false;
    var tolerance = Math.min(2, duree / 2);
    function finir(ok) {
      if (termine) return;
      termine = true;
      clearTimeout(delai);
      signal.removeEventListener("abort", interrompre);
      if (rappel !== undefined) lecteur.cancelVideoFrameCallback(rappel);
      lecteur.onerror = lecteur.onended = null;
      lecteur.pause();
      lecteur.removeAttribute("src");
      lecteur.load();
      lecteur.remove();
      URL.revokeObjectURL(url);
      if (ok) resolve(); else reject(new Error("video-images-incompletes"));
    }
    function interrompre() { finir(false); }
    function image(_maintenant, meta) {
      if (meta.mediaTime - (derniere || 0) > 2) { interrompre(); return; }
      derniere = meta.mediaTime;
      rappel = lecteur.requestVideoFrameCallback(image);
    }
    var delai = setTimeout(interrompre, duree * 1000 + 5000);
    signal.addEventListener("abort", interrompre);
    if (signal.aborted || !lecteur.requestVideoFrameCallback) { interrompre(); return; }
    lecteur.muted = lecteur.playsInline = true;
    if (apercu && apercu.isConnected) {
      lecteur.style.cssText = apercu.style.cssText;
      lecteur.setAttribute("aria-hidden", "true");
      apercu.replaceWith(lecteur);
    }
    lecteur.onerror = interrompre;
    lecteur.onended = function () {
      var fin = lecteur.currentTime;
      finir(derniere !== null && Math.abs(fin - duree) <= 1 && derniere >= Math.max(duree, fin) - tolerance);
    };
    lecteur.src = url;
    lecteur.playbackRate = Math.min(4, Math.max(1, duree / 5));
    rappel = lecteur.requestVideoFrameCallback(image);
    lecteur.play().catch(interrompre);
  });
}

// Compresse/ré-encode une vidéo côté client (canvas + MediaRecorder), avec
// dimensions réduites et débit cible : l'encodeur ne garantit pas ce débit.
// Rejette si le navigateur ne supporte pas ; le routage WebAudio préserve le son.
// `ctl` (4ᵉ argument, facultatif) : pilotage de l'appelant — dureeMax, surCoupe,
// surDemarrage, demanderGeste, abandon. Séparé de `opts` (profil d'encodage).
function passioCompressVideo(file, opts, onProgress, ctl) {
  opts = opts || {}; ctl = ctl || {};
  var maxDim = opts.maxDim || 720, bitrate = opts.bitrate || 1200000;
  return new Promise(function(resolve, reject) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { reject(new Error("unsupported")); return; }
    var url = URL.createObjectURL(file);
    var actx = null; // AudioContext du routage audio (fermé au cleanup)
    function cleanup() {
      video.onerror = video.onended = video.ontimeupdate = video.onloadedmetadata = null;
      video.remove();
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
      URL.revokeObjectURL(url);
      if (actx) { var a = actx; actx = null; a.close().catch(function () {}); }
    }
    var video = document.createElement("video");
    video.playsInline = true; video.preload = "auto"; video.src = url; video.volume = 0;
    var progression = document.getElementById("meProgressOv");
    if (progression) {
      // Garder le décodeur source visible pendant la recapture sur mobile.
      video.style.cssText = "width:min(260px,70vw);height:min(24vh,180px);object-fit:contain;pointer-events:none;";
      video.setAttribute("aria-hidden", "true");
      progression.prepend(video);
    }
    video.onerror = function() { cleanup(); reject(new Error("video load failed")); };
    video.onloadedmetadata = function() {
      var dur = video.duration;
      // Une vidéo FILMÉE dans l'app (MediaRecorder) annonce souvent une durée
      // infinie : l'appelant qui la connaît (durée d'enregistrement) la passe.
      if (!isFinite(dur) || dur <= 0) dur = Number(ctl.dureeConnue) || NaN;
      if (!isFinite(dur) || dur <= 0) { cleanup(); reject(new Error("bad duration")); return; }
      // ⚠️ UNE VIDÉO LONGUE SE COUPE, ELLE NE SE REFUSE PLUS (2026-11-22). La
      // garde `dur > 65 → reject("too long")` faisait de TOUTE vidéo de
      // galerie de plus d'une minute un refus — mesuré : une testeuse iPhone,
      // vidéo de 34 Mo, refusée deux fois de suite. On encode les
      // VIDEO_DUREE_MAX premières secondes (comme une story ailleurs).
      // MONTAGE (2026-11-26) : `ctl.debut` / `ctl.fin` (secondes) choisissent le
      // passage encodé — c'est le ✂️ de l'éditeur ; la borne VIDEO_DUREE_MAX
      // s'applique au PASSAGE, pas à la vidéo source.
      var durMax = ctl.dureeMax || 60;
      var debut = Math.max(0, Math.min(Number(ctl.debut) || 0, dur - 0.2));
      // Sur un WebM sans index, un seek peut avancer l'horloge avant que la
      // première image du passage soit décodée. Amorcer la lecture en amont.
      var amorce = Math.max(0, debut - 1);
      var fin = (Number(ctl.fin) > debut) ? Math.min(Number(ctl.fin), dur) : dur;
      var coupee = (fin - debut) > durMax + 0.5;
      if (coupee) fin = debut + durMax;
      var durEff = fin - debut;
      var arretA = (fin < dur - 0.05) ? fin : 0;   // 0 : jusqu'à la fin naturelle
      var sansSon = !!ctl.sansSon;                 // « Son d'origine » coupé au montage
      var scale = Math.min(1, maxDim / Math.max(video.videoWidth || maxDim, video.videoHeight || maxDim));
      // H.264 attend des dimensions paires : 1920×1080 ramené à 720 donnerait
      // sinon 720×405, refusé par certains encodeurs matériels.
      var w = Math.max(2, Math.round((video.videoWidth || maxDim) * scale / 2) * 2);
      var h = Math.max(2, Math.round((video.videoHeight || maxDim) * scale / 2) * 2);
      var canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext("2d");
      var cstream, pisteCanvas, pisteAudio;
      // AUDIO GARANTI : l'élément est routé via WebAudio vers un
      // MediaStreamDestination dont la piste est ajoutée à l'enregistrement.
      // createMediaElementSource DÉTOURNE la sortie de l'élément vers le graphe
      // (rien n'est joué sur les haut-parleurs pendant l'optimisation), et comme
      // le gain de l'élément s'applique au graphe, il faut volume=1 non-muet.
      // L'ancien video.captureStream() perdait le son (piste absente avant play
      // sur certains navigateurs, ou muette à cause de volume=0).
      // Sans son (montage) : aucune piste audio, élément muet — iOS lit alors
      // sans exiger de toucher.
      if (sansSon) { video.muted = true; }
      else try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          actx = new AC();
          var srcNode = actx.createMediaElementSource(video);
          video.muted = false; video.volume = 1;
          try { actx.resume(); } catch (e) {}
        }
      } catch (e) { actx = null; }
      if (!actx && !sansSon) {
        // Repli historique (pas d'AudioContext — quasi inexistant en pratique).
        try {
          var vstream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
          pisteAudio = vstream && vstream.getAudioTracks && vstream.getAudioTracks()[0];
        } catch (e) {}
      }
      // mp4/H.264 en priorité (lisible sur iPhone) — même logique que meStartRecording.
      var mime = (typeof _passioBestVideoMime === "function") ? _passioBestVideoMime() : "";
      var recOpts = { videoBitsPerSecond: bitrate, audioBitsPerSecond: 96000 };
      if (mime) recOpts.mimeType = mime;
      var rec;
      var chunks = [], raf = 0, imageDessinee = -1;
      var verification = new AbortController();
      async function terminerEncodage() {
        cancelAnimationFrame(raf);
        cstream.getTracks().forEach(function (piste) { piste.stop(); });
        if (abandonne) return;
        // Type sans paramètres codecs (virgule interdite dans une data URL — cf. _meOnRecordingStop).
        var blob = new Blob(chunks, { type: ((chunks[0] && chunks[0].type) || "video/webm").split(";")[0] });
        var statut = progression && progression.querySelector("#meProgressPct");
        if (statut) statut.textContent = "Vérification des images…";
        try { await verifierImagesEncodees(blob, durEff, verification.signal, video); }
        catch (e) { cleanup(); reject(e); return; }
        var r = new FileReader();
        r.onload = function() { cleanup(); if (coupee && ctl.surCoupe) { try { ctl.surCoupe(durMax); } catch (_) {} } resolve(r.result); };
        r.onerror = function() { cleanup(); reject(r.error); };
        r.readAsDataURL(blob);
      }
      function dessinerImage() {
        if (!pisteCanvas || !rec || rec.state !== "recording" || video.readyState < 2) return;
        // Une horloge audio qui avance ne crée pas une nouvelle image.
        var qualite = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality();
        var image = qualite && qualite.totalVideoFrames - qualite.droppedVideoFrames;
        if (image > 0 && image === imageDessinee) return;
        try {
          ctx.drawImage(video, 0, 0, w, h);
          if (pisteCanvas && pisteCanvas.requestFrame) pisteCanvas.requestFrame();
          imageDessinee = image;
        } catch (e) { echec(e); }
      }
      function draw() {
        dessinerImage();
        if (abandonne) return;
        if (onProgress) onProgress(Math.max(0, Math.min(1, (video.currentTime - debut) / durEff)));
        if (finDePassage()) return;
        if (!video.ended) raf = requestAnimationFrame(draw);
      }
      function finDePassage() {
        if (!rec || !arretA || video.currentTime < arretA || rec.state === "inactive") return false;
        video.pause(); rec.stop(); return true;
      }
      video.ontimeupdate = function () { if (!finDePassage()) dessinerImage(); };
      video.onended = function() { try { if (rec.state !== "inactive") rec.stop(); } catch (e) {} };
      // ⚠️ iOS REFUSE `play()` D'UN ÉLÉMENT SONORE HORS D'UN TOUCHER
      // (NotAllowedError, mesuré le 2026-11-22 : 4 refus de suite sur une vidéo
      // de 41 Mo, trop lourde pour le repli brut). Le `change` du sélecteur de
      // fichier, suivi d'`await`, n'est plus un geste. Au lieu de rejeter, on
      // demande UN toucher (`ctl.demanderGeste`) et on relance DANS ce geste —
      // muter la vidéo aurait publié une vidéo sans son.
      // Abandon posé par `echec` : un `seeked` (ou son délai de 4 s) qui arrive
      // APRÈS l'annulation ne doit pas démarrer un encodage fantôme.
      var abandonne = false;
      function lancer() {
        if (abandonne) return Promise.resolve();
        try { if (actx && actx.state === "suspended") actx.resume(); } catch (_) {}
        var p = video.play();
        if (!p || !p.then) { attendreDebut(); return Promise.resolve(); }
        return p.then(attendreDebut);
      }
      var demarre = false;
      function attendreDebut() {
        if (abandonne || demarre) return;
        if (video.currentTime < debut) { raf = requestAnimationFrame(attendreDebut); return; }
        if (debut && video.currentTime > debut + 0.25) { echec(new Error("seek impossible")); return; }
        demarrer();
      }
      function demarrer() {
        if (demarre || abandonne) return; demarre = true;
        try {
          // La piste commence sur une image décodée, après la recherche du
          // passage et l'éventuel geste iOS. Leur attente ne doit pas devenir
          // une première image fixe en avance sur la piste sonore.
          // Si la source respecte déjà le profil mobile, conserver sa piste
          // d'images et son horloge native. Le montage et le débit cible
          // s'appliquent toujours dans MediaRecorder.
          if (w === video.videoWidth && h === video.videoHeight && video.captureStream) {
            try {
              var direct = video.captureStream();
              var piste = direct.getVideoTracks()[0];
              var cadence = piste && piste.getSettings().frameRate;
              if (piste && cadence > 0 && cadence <= 30) cstream = new MediaStream([piste]);
              direct.getTracks().forEach(function (t) { if (!cstream || t !== piste) t.stop(); });
            } catch (_) { /* capture native indisponible : passer par le canevas */ }
          }
          if (!cstream) {
            ctx.drawImage(video, 0, 0, w, h);
            cstream = canvas.captureStream(30);
            pisteCanvas = cstream.getVideoTracks()[0];
          }
          if (actx && srcNode) {
            // Ouvrir les deux pistes au même instant : la piste WebAudio
            // n'accumule ni le délai de play() ni l'amorce du montage.
            var dest = actx.createMediaStreamDestination();
            srcNode.connect(dest); // aucune sortie vers les haut-parleurs
            pisteAudio = dest.stream.getAudioTracks()[0];
          }
          if (pisteAudio) cstream.addTrack(pisteAudio);
          rec = new MediaRecorder(cstream, recOpts);
          rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
          rec.onstop = terminerEncodage;
          rec.onerror = function (ev) { echec(ev.error || new Error("video-encodage")); };
          rec.start();
        } catch (e) { if (cstream) cstream.getTracks().forEach(function (piste) { piste.stop(); }); echec(e); return; }
        if (ctl.surDemarrage) { try { ctl.surDemarrage(durEff); } catch (_) {} }
        draw();
      }
      function echec(e) { abandonne = true; try { video.pause(); } catch (_) {} try { if (rec.state !== "inactive") rec.stop(); } catch (_) {} cleanup(); reject(e); }
      // L'appelant qui renonce (annulation, expiration) LIBÈRE tout : sinon
      // l'AudioContext survit, et iOS en plafonne le nombre — la vidéo suivante
      // partirait sans son.
      if (ctl.abandon) ctl.abandon(function () { cancelAnimationFrame(raf); verification.abort(); echec(new Error("abandon")); });
      // Début du passage (montage) : on se place AVANT de lire. Un appareil qui
      // ne sait pas s'y placer (vidéo filmée sans index) refuse le montage —
      // jamais un passage encodé depuis 0 s présenté comme celui choisi.
      function seDeplacer() {
        if (amorce < 0.05) return Promise.resolve();
        return new Promise(function (res, rej) {
          var fini = false;
          var conclure = function () {
            if (fini) return; fini = true;
            video.removeEventListener("seeked", conclure);
            if (Math.abs(video.currentTime - amorce) > 0.75) rej(new Error("seek impossible")); else res();
          };
          video.addEventListener("seeked", conclure);
          setTimeout(conclure, 4000);
          try { video.currentTime = amorce; } catch (e) { conclure(); }
        });
      }
      seDeplacer().then(lancer).catch(function(e) {
        if (e && e.name === "NotAllowedError" && typeof ctl.demanderGeste === "function") {
          ctl.demanderGeste(function () { lancer().catch(echec); });
        } else echec(e);
      });
    };
  });
}

// ⚠️ UNE SEULE AUTORITÉ POUR PRÉPARER UNE VIDÉO À L'ENVOI — LES TROIS PORTES
// PASSENT PAR ICI : `meOnMedia` (éditeur média), `#videoInput` (Studio, app-06)
// et `handleAttachFile` (pièce jointe de messagerie, app-09).
// ⚠️ LA PREMIÈRE RÉDACTION DISAIT « LES DEUX PORTES », ET C'ÉTAIT FAUX : la
// troisième, la messagerie, n'avait AUCUNE borne de taille (son contrôle de
// 40 Mo est image-seulement). Relevé par `audit-passio` le jour même. Un lot qui
// se réclame de « corriger une surface, c'est corriger une surface » et qui en
// oublie une troisième est exactement ce que la règle décrit. Mesuré le 2026-09-19 : 9 vidéos pesaient 68 Mo, soit 85 % de
// TOUT le Storage, la plus grosse à 24 Mo — parce que `passioCompressVideo`
// n'avait QU'UN appelant (`meOnMedia`) et que la porte du Studio (`#videoInput`,
// app-06) lisait le fichier BRUT jusqu'à 30 Mo. Les images, elles, passent par
// `passioCompressImage` depuis toujours : la discipline existait, elle n'avait
// jamais atteint la vidéo. Famille « corriger une surface, c'est corriger une
// surface » — d'où UNE FONCTION, et non une copie des trois seuils dans la
// seconde porte : posés deux fois, ils divergent sur celui qu'on oublie.
// Rend une data URL, ou LÈVE une erreur portant `motifUtilisateur` — le message
// EXACT à afficher. L'appelant ne re-décide rien (même contrat que
// `nomCompteValide` / `motDePasseVerdict`).
var VIDEO_COMPRESSER_AU_DELA = 2 * 1024 * 1024;   // au-delà : profil mobile 720p
var VIDEO_BRUT_MAX = 25 * 1024 * 1024;            // repli brut si la compression échoue
var VIDEO_PLAFOND_DUR = 150 * 1024 * 1024;        // garde-fou mémoire absolu
var VIDEO_COMPRESSION_DELAI_MAX = 90000;          // au-delà : la compression n'a pas de verdict
var VIDEO_DUREE_MAX = 60;                         // secondes encodées ; au-delà la vidéo est COUPÉE

function _erreurVideo(motif) {
  var e = new Error("video-refusee");
  e.motifUtilisateur = motif;
  return e;
}

function tailleVideoPreparee(dataUrl) {
  var debut = dataUrl.indexOf(",") + 1;
  var remplissage = /==$/.test(dataUrl) ? 2 : (/=$/.test(dataUrl) ? 1 : 0);
  return Math.max(0, Math.floor((dataUrl.length - debut) * 3 / 4) - remplissage);
}

function retourVideoPreparee(file, dataUrl, issue) {
  // Une mesure par préparation, jamais une par frame ni URL/nom de fichier.
  // Ce sont les octets réellement produits ; le débit cible n'est pas un gain.
  try { if (window.tel && tel.action) tel.action("video_preparee", {
    entree_octets: file.size, sortie_octets: tailleVideoPreparee(dataUrl), issue: issue
  }); } catch (e) {}
  return dataUrl;
}

async function passioVideoPourEnvoi(file, montage) {
  var mo = Math.round((file.size || 0) / 1048576);
  // Un webm n'est pas lisible sur iPhone : si le navigateur sait encoder en mp4,
  // on CONVERTIT même un petit fichier (le ré-encodage sert alors de transcodage
  // universel, pas seulement de compression).
  var _isWebm = /webm/i.test(file.type || file.name || "");
  var _canMp4 = (typeof _passioBestVideoMime === "function") && _passioBestVideoMime().indexOf("video/mp4") === 0;
  var transcodageRequis = _isWebm && _canMp4;
  // MONTAGE (✂️ de l'éditeur, 2026-11-26) : `montage` = { debut, fin, sansSon,
  // dureeConnue }. Un passage choisi ou un son coupé IMPOSE l'encodage : ni le
  // raccourci « petit fichier », ni l'original « plus léger », ni le repli brut
  // ne peuvent rendre la vidéo entière à la place du passage choisi.
  var avecMontage = !!(montage && ((Number(montage.debut) > 0.05) || Number(montage.fin) > 0 || montage.sansSon));
  if (file.size <= VIDEO_COMPRESSER_AU_DELA && !transcodageRequis && !avecMontage) return retourVideoPreparee(file, await _meReadFile(file), "original");
  if (file.size > VIDEO_PLAFOND_DUR) {
    throw _erreurVideo("Vidéo trop lourde (" + mo + " Mo). Filme directement dans l'app, ou choisis une vidéo plus légère.");
  }
  try {
    if (typeof passioCompressVideo !== "function") throw new Error("unsupported");
    var _annuler;
    var _annulation = new Promise(function (_r, rej) { _annuler = function () { var e = _erreurVideo("Préparation annulée."); e.annulee = true; rej(e); }; });
    _meShowProgress(avecMontage ? "Montage de la vidéo…" : "Optimisation de la vidéo…", function () { _annuler(); });
    // ⚠️ `passioCompressVideo` PEUT NE JAMAIS SE RÉGLER, et l'overlay ne se
    // retire que sur une sortie. Sa boucle de dessin est un `requestAnimationFrame`
    // et elle ne conclut que sur `video.onended` : une page passée en arrière-plan
    // pendant l'encodage (geste banal sur une vidéo d'une minute) suspend la
    // lecture, `onended` ne part jamais, `rec.stop()` non plus — la promesse reste
    // EN VOL. C'est l'invariant maison « jamais de rendu cadencé sur rAF : une
    // page qui ne compose pas de frames ne le déclenche pas », vu par son autre
    // bout. Conséquence : `#meProgressOv` (position:fixed, inset:0, z-index 5200,
    // sans croix et sans Échap) reste posé — l'application est MORTE jusqu'au
    // rechargement. Le mode d'échec préexistait à l'éditeur média ; ce lot l'a
    // branché sur le Studio ET la messagerie, donc il a TRIPLÉ sa surface sans
    // appliquer le patron `Promise.race` que le même lot cite ailleurs
    // (`_referentielEnCours`, passions-flat.js). L'expiration retombe dans le
    // `catch` ci-dessous : repli brut sous 25 Mo, sinon refus NOMMÉ.
    var _minuteur, _expirer, _abandonner = null, _coupeA = 0;
    // Le minuteur ne compte que le TRAVAIL : il se suspend pendant qu'on attend
    // le toucher (iOS) et se ré-arme au démarrage réel, à la durée encodée
    // + marge — un délai fixe de 90 s coupait une vidéo de 60 s sur un
    // téléphone lent.
    function _armer(ms) { clearTimeout(_minuteur); _minuteur = setTimeout(_expirer, ms); }
    var dataUrl = await Promise.race([
      passioCompressVideo(file, { maxDim: 720, bitrate: 1200000 }, _meUpdateProgress, {
        dureeMax: VIDEO_DUREE_MAX,
        debut: avecMontage ? Number(montage.debut) || 0 : 0,
        fin: avecMontage ? Number(montage.fin) || 0 : 0,
        sansSon: !!(avecMontage && montage.sansSon),
        dureeConnue: montage ? Number(montage.dureeConnue) || 0 : 0,
        surCoupe: function (s) { _coupeA = s; },
        surDemarrage: function (d) { _armer(Math.max(VIDEO_COMPRESSION_DELAI_MAX, Math.round(d * 1000) + 45000)); },
        abandon: function (f) { _abandonner = f; },
        demanderGeste: function (relancer) {
          if (_meDemanderToucher(function () { _armer(VIDEO_COMPRESSION_DELAI_MAX); relancer(); })) clearTimeout(_minuteur);
          else _expirer();
        }
      }),
      new Promise(function (_r, rej) {
        _expirer = function () { rej(new Error("compression-sans-verdict")); };
        _armer(VIDEO_COMPRESSION_DELAI_MAX);
      }),
      _annulation
    ]);
    clearTimeout(_minuteur);
    if (!dataUrl || dataUrl.length < 1000) throw new Error("empty result");
    // Réencoder une source déjà efficace peut la grossir. Garder l'original,
    // sauf conversion WebM→MP4 nécessaire à la compatibilité iPhone.
    if (avecMontage) return retourVideoPreparee(file, dataUrl, "montage");
    if (_coupeA) { try { toast("Vidéo coupée aux " + _coupeA + " premières secondes"); } catch (_) {} }
    else if (!transcodageRequis && tailleVideoPreparee(dataUrl) >= file.size) {
      return retourVideoPreparee(file, await _meReadFile(file), "original_plus_petit");
    }
    return retourVideoPreparee(file, dataUrl, transcodageRequis ? "transcodage" : "compression");
  } catch (e) {
    // Compression indisponible (vieux navigateur, codec absent) mais taille
    // encore uploadable : on garde la vidéo brute plutôt que de refuser — le
    // délai d'upload est proportionnel à la taille.
    // ⚠️ ON TRACE AVANT DE REPLIER. Ce `catch` attrape aussi bien un codec
    // absent qu'une `ReferenceError` dans `passioCompressVideo` : sans trace, une
    // régression du compresseur ferait retomber TOUT le monde sur l'envoi brut —
    // c'est-à-dire sur le défaut même que ce lot ferme — et le seul symptôme
    // serait la courbe de Storage qui remonte des semaines plus tard. Ni la
    // Sentinelle ni le pilotage ne verraient rien. Famille du bug `diagLog`.
    // Annulée par la personne : ni repli brut, ni trace d'incident.
    if (e && e.annulee) throw e;
    try { if (typeof diagLog === "function") diagLog("video_compression_repli: " + ((e && e.message) || e)); } catch (_) {}
    try { if (window.tel && tel.error) tel.error(e, { action: "video_compression_repli", severity: "warn", meta: { mo: mo } }); } catch (_) {}
    // Un MONTAGE n'a pas de repli brut : la vidéo entière n'est pas le passage choisi.
    // Une préparation sans verdict, c'est le plus souvent l'app passée en
    // arrière-plan (la lecture s'y suspend) : on le dit, l'appareil sait encoder.
    if (e && e.message === "video-images-incompletes" && (avecMontage || file.size > VIDEO_BRUT_MAX)) {
      throw _erreurVideo("La préparation n’a pas conservé les images jusqu’au bout. Garde PASSIO au premier plan et réessaie.");
    }
    if (avecMontage) throw _erreurVideo((e && e.message === "compression-sans-verdict")
      ? "Montage interrompu — garde l'app ouverte pendant la préparation, puis réessaie."
      : "Montage impossible sur cet appareil — ta vidéo n'a pas été modifiée.");
    if (file.size <= VIDEO_BRUT_MAX) return retourVideoPreparee(file, await _meReadFile(file), "repli");
    // Une vidéo longue n'est plus un motif de refus (coupée à VIDEO_DUREE_MAX,
    // 2026-11-22) : ici, c'est l'appareil qui n'a pas su l'encoder.
    throw _erreurVideo("Vidéo impossible à optimiser sur cet appareil (" + mo + " Mo). Réessaie avec une vidéo de moins d'une minute, ou filme directement dans l'app.");
  } finally {
    clearTimeout(_minuteur);
    // Annulée ou expirée : le compresseur encore en vol libère son AudioContext
    // (sans effet s'il a déjà conclu : `echec` sur une promesse réglée).
    if (_abandonner && !dataUrl) { try { _abandonner(); } catch (_) {} }
    // ⚠️ UN SEUL POINT DE RETRAIT. Il était appelé sur les deux branches, ce qui
    // laissait une troisième sortie découverte : un `return`/`throw` ajouté plus
    // tard dans le `try`. Un overlay plein écran qui survit à sa cause n'est pas
    // un défaut d'affichage, c'est une application verrouillée.
    _meHideProgress();
  }
}

async function meOnMedia(ev) {
  var file = ev.target.files && ev.target.files[0]; ev.target.value = "";
  if (!file) return;
  var isVideo = (file.type || "").indexOf("video/") === 0;
  if (!isVideo && (file.type || "").indexOf("image/") !== 0) { toast("Photo ou vidéo uniquement"); return; }
  // Une bobine est une vidéo : on refuse les photos même via la galerie.
  if (meState.mode === "bobine" && !isVideo) { toast("Une bobine est une vidéo — choisis une vidéo"); return; }
  try {
    var dataUrl;
    // Seuils, transcodage webm→mp4 et repli brut : `passioVideoPourEnvoi`, la
    // seule autorité, partagée avec la porte du Studio (#videoInput, app-06).
    if (isVideo) {
      // ✂️ Une vidéo de galerie plus longue que la durée maximale : on CHOISIT
      // le passage avant d'encoder (il était coupé d'office à ses 60 premières
      // secondes). Durée illisible : chemin historique, coupe au début.
      var duree = await _meDureeFichier(file);
      // Appareil sans encodeur, ou fichier au-delà du garde-fou mémoire : le
      // montage n'aboutirait pas — chemin historique (coupe au début, repli brut).
      var peutMonter = !!(window.MediaRecorder && window.HTMLCanvasElement && HTMLCanvasElement.prototype.captureStream) && file.size <= VIDEO_PLAFOND_DUR;
      if (peutMonter && duree > VIDEO_DUREE_MAX + 0.5) {
        meOuvrirMontage({ importation: true, source: { blob: file, duree: duree, origine: "fichier" } });
        return;
      }
      dataUrl = await passioVideoPourEnvoi(file);
      meSetMedia(dataUrl, "video");
      meState.source = { blob: file, duree: duree, origine: "fichier" };
      meState.montage = null;
      return;
    } else {
      try { dataUrl = await window.passioCompressImage(file, 1280, 0.85); } catch (e) { dataUrl = await _meReadFile(file); }
    }
    meSetMedia(dataUrl, isVideo ? "video" : "photo");
  } catch (e) {
    _meHideProgress();
    toast((e && e.motifUtilisateur) || "Impossible de charger ce média");
  }
}
function meSetMedia(dataUrl, type) {
  meState.media = dataUrl; meState.mediaType = type;
  // ✂️ n'existe que pour une vidéo ; une photo n'a ni source vidéo ni montage.
  if (type !== "video") { meState.source = null; meState.montage = null; }
  try { var _edM = document.getElementById("mediaEditor"); if (_edM) { _edM.classList.remove("me-fond"); _edM.classList.toggle("me-video", type === "video"); } } catch (e) {}
  _meRemoveVideoControls(); // nettoie d'éventuels contrôles de la vidéo précédente
  _meRevokePreviewUrl();    // libère l'éventuel blob: de l'aperçu précédent
  var box = document.getElementById("meMedia");
  if (type === "video") {
    // ⚠️ Un <video src="data:video/…;base64,…"> ne se lit PAS de façon fiable
    // (Chrome n'autoplay/ne seek pas une grosse data URI → cadre noir figé).
    // On lit donc l'aperçu depuis un blob: URL, tout en gardant meState.media
    // en base64 pour la publication/l'upload.
    var blob = _meDataUrlToBlob(dataUrl);
    var src = blob ? (meState._previewUrl = URL.createObjectURL(blob)) : dataUrl;
    // ⚠️ Élément construit en DOM (PAS innerHTML) : l'attribut `muted` posé par le
    // parseur HTML n'est pas toujours répercuté sur la propriété → la vidéo est
    // traitée comme sonore → autoplay refusé → aperçu figé/noir (iOS surtout).
    box.innerHTML = "";
    var vid = document.createElement("video");
    vid.muted = true; vid.defaultMuted = true; vid.loop = true; vid.autoplay = true;
    vid.preload = "auto"; vid.playsInline = true;
    vid.setAttribute("muted", ""); vid.setAttribute("playsinline", ""); vid.setAttribute("webkit-playsinline", "");
    if(!passioMediaProteges.poserVideo(vid,src))vid.src=src;
    box.appendChild(vid);
    // iOS ne peint pas la 1ʳᵉ image tant que la lecture n'a pas démarré → on
    // force un micro-seek pour afficher une vraie image au lieu d'un cadre noir.
    vid.addEventListener("loadedmetadata", function() { try { if (vid.currentTime === 0) vid.currentTime = 0.01; } catch (_) {} }, { once: true });
    _meTryPlayPreview(vid);
    _meSetupVideoPreviewControls(vid);
  } else {
    box.innerHTML = '<img ' + passioMediaProteges.attributImage(dataUrl) + '="' + safeUrlAttr(dataUrl) + '" alt=""/>';
  }
  document.getElementById("mePlaceholder").classList.add("hidden");
  meEnterEditPhase();
}
// Convertit une data URL base64 en Blob (pour un aperçu vidéo via blob: URL).
function _meDataUrlToBlob(dataUrl) {
  try {
    // Repère « ;base64, » (PAS la première virgule : un mime avec codecs vidéo+audio
    // « …avc1,mp4a… » contient une virgule et cassait le découpage).
    var mi = dataUrl.indexOf(";base64,");
    if (mi === -1) return null;
    var b64 = dataUrl.slice(mi + 8);
    var mime = (dataUrl.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream";
    var bin = atob(b64), len = bin.length, arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch (e) { return null; }
}
// Libère le blob: URL de l'aperçu courant (évite les fuites mémoire).
function _meRevokePreviewUrl() {
  if (meState._previewUrl) { try { URL.revokeObjectURL(meState._previewUrl); } catch (_) {} meState._previewUrl = null; }
}

// Lance la lecture de l'aperçu ; si l'autoplay est refusé malgré muted (politiques
// mobiles), affiche un grand ▶ tappable — le tap est un geste utilisateur, donc
// play() est alors autorisé. Sans ça : aperçu figé « impossible à prévisualiser ».
function _meTryPlayPreview(video) {
  if (!video) return;
  var p;
  try { p = video.play(); } catch (_) {}
  if (!p || !p.catch) return;
  p.catch(function() {
    video.muted = true;
    var p2; try { p2 = video.play(); } catch (_) {}
    if (p2 && p2.catch) p2.catch(function() {
      var canvas = document.getElementById("meCanvas"); if (!canvas || document.getElementById("mePlayOverlay")) return;
      var btn = document.createElement("button");
      btn.type = "button"; btn.id = "mePlayOverlay"; btn.className = "me-play-overlay";
      btn.setAttribute("aria-label", "Lire la vidéo"); btn.textContent = "▶";
      btn.onclick = function(e) { e.stopPropagation(); try { video.play(); } catch (_) {} btn.remove(); };
      canvas.appendChild(btn);
    });
  });
}

// Contrôles de prévisualisation pour la vidéo en phase édition : l'utilisateur
// peut RELIRE sa bobine (lecture/pause + son) avant de la valider/publier. Posés
// dans #meCanvas au-dessus de la couche d'overlays (qui sinon intercepterait les
// clics). Non capturés dans le média publié (publication = meState.media + overlays).
function _meRemoveVideoControls() {
  var c = document.getElementById("mePreviewCtrls"); if (c) c.remove();
  var o = document.getElementById("mePlayOverlay"); if (o) o.remove();
}
function _meSetupVideoPreviewControls(video) {
  if (!video) return;
  var canvas = document.getElementById("meCanvas"); if (!canvas) return;
  var bar = document.createElement("div");
  bar.id = "mePreviewCtrls"; bar.className = "me-preview-ctrls";
  var soundBtn = document.createElement("button");
  soundBtn.type = "button"; soundBtn.className = "me-prev-btn"; soundBtn.setAttribute("aria-label", "Activer le son");
  var playBtn = document.createElement("button");
  playBtn.type = "button"; playBtn.className = "me-prev-btn"; playBtn.setAttribute("aria-label", "Lecture / pause");
  function syncPlay() { playBtn.textContent = video.paused ? "▶" : "⏸"; }
  function syncSound() { soundBtn.textContent = video.muted ? "🔇" : "🔊"; }
  playBtn.onclick = function(e) { e.stopPropagation(); if (video.paused) { try { video.play(); } catch(_){} } else { video.pause(); } };
  soundBtn.onclick = function(e) { e.stopPropagation(); video.muted = !video.muted; if (!video.muted && video.paused) { try { video.play(); } catch(_){} } syncSound(); };
  video.addEventListener("play", syncPlay);
  video.addEventListener("pause", syncPlay);
  bar.appendChild(soundBtn); bar.appendChild(playBtn);
  canvas.appendChild(bar);
  syncPlay(); syncSound();
}

// Les commandes natives fixes sont déjà présentes quand le lot se charge.
// Lier chaque nœud une seule fois, même si le panneau le déplace ensuite.
// Les appels restent synchrones et résolvent les fonctions au moment du geste.
(function () {
  function lier(id, action, type) {
    var bouton = document.getElementById(id);
    if (!bouton || bouton.dataset.commandeFixe === "1") return;
    bouton.dataset.commandeFixe = "1";
    bouton.addEventListener(type || "click", action);
  }

  // Les options imbriquées ferment les réglages sans basculer leur section.
  function option(id, ouvrir) {
    lier(id, function (e) {
      e.stopPropagation();
      toggleDevPanel();
      ouvrir();
    });
  }

  // Éditeur de média
  lier("meBackBtn", function () { meTopBack(); });
  lier("meFlashBtn", function () { meBasculerFlash(); });
  lier("meGradientBtn", function () { meCycleBg(); });
  lier("meBgBtn", function () { meCycleBg(); });
  lier("meImporterAccueilBtn", function () { mePickMedia(); });
  lier("meBoomBtn", function () { meBasculerBoomerang(); });
  lier("meDureeBtn", function () { meChangerDuree(); });
  lier("mePrisesBtn", function () { meBasculerPrises(); });
  lier("meEffetsBtn", function () { meBasculerEffets(); });
  lier("meMainsBtn", function () { meBasculerMainsLibres(); });
  lier("meMinuteurBtn", function () { meChangerMinuteur(); });
  lier("meBrouillonsBtn", function () { meOuvrirBrouillons(); });
  lier("meRailPlier", function () { meBasculerRail(); });
  lier("meGalleryThumb", function () { mePickMedia(); });
  lier("mePrisesRecommencerBtn", function () { mePrisesRecommencer(); });
  lier("mePrisesTerminerBtn", function () { mePrisesTerminer(); });
  lier("meFlipBtn", function () { meFlipCamera(); });
  lier("meChoixPostBtn", function () { meChoisirMode('post'); });
  lier("meChoixStoryBtn", function () { meChoisirMode('story'); });
  lier("meChoixBobineBtn", function () { meChoisirMode('bobine'); });
  lier("meChoixLiveBtn", function () { meChoisirMode('live'); });
  lier("meFondBtn", function () { meChangerFond(); });
  lier("meAjouterTexteBtn", function () { meAddText(); });
  lier("meChoixStickersBtn", function () { meOuvrirStickers(); });
  lier("meChoixFiltresBtn", function () { meBasculerFiltres(); });
  lier("meOutilDessinBtn", function () { meOuvrirDessin(); });
  lier("meMontageBtn", function () { meOuvrirMontage(); });
  lier("meImporterOutilBtn", function () { mePickMedia(); });
  lier("mePublishBtn", function () { mePublish(); });
  lier("meMediaInput", function (e) { meOnMedia(e); }, "change");
  lier("meTeFond", function () { meChangerFond(); });
  lier("meTeStyle", function () { meTeBasculerStyle(); });
  lier("meTeAlign", function () { meTeBasculerAlign(); });
  lier("meTeOk", function () { meFermerEditeurTexte(true); });
  lier("meDsAnnulerBtn", function () { meDessinAnnuler(); });
  lier("meDsEpaisseurBtn", function () { meDessinEpaisseur(); });
  lier("meDsGommeBtn", function () { meDessinGomme(); });
  lier("meDsEffacerBtn", function () { meDessinToutEffacer(); });
  lier("meDessinOk", function () { meFermerDessin(); });
  lier("meMtAnnuler", function () { meFermerMontage(false); });
  lier("meMtSon", function () { meMontageBasculerSon(); });
  lier("meMtOk", function () { meFermerMontage(true); });

  // Réglages
  lier("settingsFermerBtn", function () { fermerParametres(); });
  option("settingsInstaller", function () { PassioInstaller.installer(); });
  option("settingsProfilsBtn", function () { goTo('profiles'); });
  option("settingsModifierProfilBtn", function () { openEditMainProfile(); });
  option("settingsChangePassword", function () { openChangePassword(); });
  option("settingsLierApple", function () { lierCompteApple(); });
  option("settingsAuthSwitch", function () { openAccountSwitch(); });
  option("settingsDeleteAccount", function () { openDeleteAccountConfirm(); });
  option("settingsLangue", function () { ouvrirChoixLangue(); });
  option("settingsApparenceBtn", function () { openConfigurator(); });
  option("settingsNotificationsBtn", function () { openNotifSettings(); });
  option("settingsPriveBtn", function () { openPrivacySettings(); });
  option("settingsBlocagesBtn", function () { openBlockedList(); });
  option("settingsContenusBtn", function () { openContentSettings(); });
  option("settingsPersonnalisationBtn", function () { PassioFirstRun.ouvrirPersonnalisation('options'); });
  option("frReperesBtn", function () { PassioFirstRun.relancerTour(); });
  option("settingsAideBtn", function () { feedbackModal(); });
  option("settingsLimitesBtn", function () { openLimitesPilote(); });
  option("settingsConfidentialiteBtn", function () { openPrivacyPolicy(); });
  option("settingsConditionsBtn", function () { openTermsOfService(); });
  option("settingsMentionsBtn", function () { openLegalNotice(); });
  option("settingsAProposBtn", function () { openAbout(); });
  option("settingsPartagerBtn", function () { shareBeta(); });
  lier("settingsPresentationBtn", function (e) { e.stopPropagation(); showPitchLanding(); });
  lier("settingsVisiteBtn", function (e) { e.stopPropagation(); startTour(); });
  lier("settingsPassionsIllimitees", function (e) { e.stopPropagation(); basculerPassionsIllimitees(); });
  lier("settingsLogout", function () { toggleDevPanel(); openLogoutConfirm(); });

  // Rencontres
  lier("irlProposerBtn", function () { openCreateEvent(); });
  lier("irlToolsBtn", function (e) { ContextualTools.open('irl', e.currentTarget); });
  lier("irlCollerInvitation", function () { collerInvitation(); });
  lier("irlMapCollapseBtn", function () { toggleIrlMapPeek(); });
  lier("irlMapExpandBtn", function () { toggleIrlMapFullscreen(); });
  lier("irlFtabDate", function () { setIrlFilterTab('date'); });
  lier("irlFtabDist", function () { setIrlFilterTab('distance'); });
  lier("irlFtabTime", function () { setIrlFilterTab('time'); });
  lier("irlCalPrev", function () { irlCalNavMonth(-1); });
  lier("irlCalSuivantBtn", function () { irlCalNavMonth(1); });
  lier("irlDateClearBtn", function () { clearIrlDateFilter(); });
  lier("irlDistanceRange", function (e) { setIrlDistanceFromRange(e.currentTarget.value); }, "input");
  lier("irlDistClearBtn", function () { clearIrlDistanceFilter(); });
  lier("irlMatinBtn", function () { irlSetQuick(6, 12); });
  lier("irlApresMidiBtn", function () { irlSetQuick(12, 18); });
  lier("irlSoirBtn", function () { irlSetQuick(18, 23); });
  lier("irlHeureLibreBtn", function () { clearIrlTimeFilter(); });
  lier("irlStartHour", function () { irlUpdateTime(); }, "change");
  lier("irlEndHour", function () { irlUpdateTime(); }, "change");
  lier("irlTimeClearBtn", function () { clearIrlTimeFilter(); });
  lier("irlFiltersResetBtn", function () { clearAllIrlFilters(); });
  lier("irlFiltersDoneBtn", function () { closeIrlFiltersPanel(); });
  lier("irlCitySearch", function () { filterIrlByCity(); }, "input");

  // Bobines
  lier("reelsFermerBtn", function () { closeReels(); });
  lier("reelFermerCommentairesBtn", function () { closeReelComments(); });
  lier("reelCommentInput", function () { autoResizeReelCommentInput(); }, "input");
  lier("reelEnvoyerCommentaireBtn", function () { submitReelComment(); });
  lier("reelsPrevBtn", function () { prevReel(); });
  lier("reelsNextBtn", function () { nextReel(); });
  lier("reelsQuitterPauseBtn", function () { closeReels(); });
  lier("reelsReprendreBtn", function () { resumeReels(); });

  // Navigation et accueil
  lier("landingCreerCompteBtn", function () { exitLandingAsAuth('signup'); });
  lier("landingConnexionBtn", function () { exitLandingAsAuth('signin'); });
  lier("storyViewerFermerBtn", function () { closeStoryViewer(); });

  // Profil : passions et onglets (le bouton reste le second argument)
  lier("fermerPassionManager", function () { closePassionManager(); });
  lier("aidePassionManager", function () { openPassionsAide(); });
  lier("profileTabPosts", function (e) { switchProfileTab('posts', e.currentTarget); });
  lier("profileTabPhotos", function (e) { switchProfileTab('photos', e.currentTarget); });
  lier("profileTabVideos", function (e) { switchProfileTab('videos', e.currentTarget); });
  lier("profileTabBobines", function (e) { switchProfileTab('bobines', e.currentTarget); });
  lier("profileTabAudio", function (e) { switchProfileTab('audio', e.currentTarget); });

  // Studio
  lier("postPassion", function () { onStudioPassionChange(); }, "change");
  lier("studioPassionBtn", function () { ouvrirRecherchePassionStudio(); });

  // Messages
  lier("convGlobalSearch", function (e) { _globalMsgSearch(e.currentTarget.value); }, "input");
  lier("convGlobalSearchClear", function () { _effacerRechercheMessages(); });

  // Panneaux
  lier("offlineBannerFermerBtn", function () { document.getElementById('offlineBanner').style.display = 'none'; });
  lier("postDetailFermerBtn", function () { closePost(); });
  lier("eventDetailRetourBtn", function () { closeEventDetail(); });
  lier("tourQuitterBtn", function () { endTour(); });
  lier("tourNextBtn", function () { tourNext(); });
  lier("convSettingsRetourBtn", function () { closeConvSettings(); });
  lier("convFilesRetourBtn", function () { closeConvFiles(); });
  lier("btnAttach", function () { toggleAttachMenu(); });
  lier("btnEmoji", function () { toggleEmojiPanel(); });

  // Stories
  lier("storyZonePrecedente", function () { storyTap('prev'); });
  lier("storyZoneSuivante", function () { storyTap('next'); });

  // Connexion et inscription
  lier("authTabSignin", function () { switchAuthTab('signin'); });
  lier("authTabSignup", function () { switchAuthTab('signup'); });
  lier("authResendTopBtn", function () { onbResendConfirmation(); });
  lier("authInstallTopBtn", function () { installerDepuisInscription(); });
  lier("authCguLink", function (e) { e.preventDefault(); e.stopPropagation(); openTermsOfService(); });
  lier("authPrivacyLink", function (e) { e.preventDefault(); e.stopPropagation(); openPrivacyPolicy(); });
  lier("authGoogleBtn", function () { onbGoogleAuth(); });
  lier("authAppleBtn", function () { onbAppleAuth(); });
  lier("authHandle", function () { erreurIdentifiantInscription(''); }, "input");
  lier("authPassword", function () { majAideMotDePasse(); }, "input");
  lier("authAfficherMotDePasse", function (e) { togglePwd('authPassword', e.currentTarget); });
  lier("authPwdSuggest", function () { authProposerMotDePasse(); });
  lier("authSubmitBtn", function () { onbDoAuth(); });
  lier("authForgotLink", function () { onbForgotPassword(); });
  lier("authResendLink", function () { onbResendConfirmation(); });
  lier("onbAgeRetourBtn", function () { onbPrev(); });
  lier("onbAgeValiderBtn", function () { onbValidateAge(); });
  lier("onbNomRetourBtn", function () { onbPrev(); });
  lier("onbNomValiderBtn", function () { onbValidateName(); });
  lier("onbPassionSearch", function () { renderPassionGrid(); }, "input");
  lier("onbPassionsRetourBtn", function () { onbPrev(); });
  lier("onbPassionsValiderBtn", function () { onbFinish(); });

  // Barre haute et réglages
  lier("topbarFil", function () { goTo('feed'); });
  lier("topbarExplorer", function () { goTo('explore'); });
  lier("topbarMessages", function () { goTo('messages'); });
  lier("topbarNotifications", function () { openNotifications(); });
  lier("topbarParametres", function () { toggleDevPanel(); });
  lier("devPanelFond", function () { fermerParametres(); });
  lier("settingsCompte", function (e) { toggleSettingsSection(e.currentTarget); });
  lier("settingsPersonnalisation", function (e) { toggleSettingsSection(e.currentTarget); });
  lier("settingsSupport", function (e) { toggleSettingsSection(e.currentTarget); });
  lier("settingsDemo", function (e) { toggleSettingsSection(e.currentTarget); });

  // Profil
  lier("coverPhotoInput", function (e) { changeCoverPhoto(e); }, "change");
  lier("profilMenuBtn", function (e) { openMainProfileMenu(e); });
  // Le rendu du profil remplace cette action dès qu’une photo est disponible.
  var avatar = document.getElementById("mainProfileAvatar");
  if (avatar && !avatar.onclick) avatar.onclick = function () { document.getElementById("avatarPhotoInput").click(); };
  lier("avatarPhotoInput", function (e) { changeAvatarPhoto(e); }, "change");
  lier("mainProfileBio", function () { openEditMainProfile(); });
  lier("profilStatPublications", function () { openMyPostsTab(); });
  lier("profilStatAbonnes", function () { openFollowersList(); });
  lier("profilStatPassions", function () { ouvrirGestionPassions(); });
  lier("profilStatAbonnements", function () { openFollowingList(); });
  lier("nouveauProfilLien", function () { openCreateProfile(); });

  // Publication
  lier("recBtn", function () { toggleRecording(); });
  lier("audioFileBtn", function () { document.getElementById('audioInput').click(); });
  lier("studioPublierBtn", function () { publishPost(); });

  // Recherche et rencontres
  // Trois événements distincts sur le même champ.
  var recherche = document.getElementById("explorerSearch");
  if (recherche && recherche.dataset.commandeFixe !== "1") {
    recherche.dataset.commandeFixe = "1";
    recherche.addEventListener("input", function () { filterExplore(); });
    recherche.addEventListener("keypress", function (e) { if (e.key === "Enter") filterExplore(); });
    recherche.addEventListener("focus", function () { exRouvrirResultats(); });
  }

  // Recherche et rencontres

  // Recherche et rencontres
  lier("explorerClear", function () { exEffacerRecherche(); });
  lier("explorerValiderBtn", function () { filterExplore(); });
  lier("irlFiltresFond", function () { closeIrlFiltersPanel(); });

  // Messagerie et fenêtres
  lier("messagesNouveauBtn", function () { openNewMessage(); });
  lier("messagesGroupeBtn", function () { openCreateGroup(); });
  lier("modalBackdrop", function (e) { closeModalOnBackdrop(e); });
  lier("voixAnnulerBtn", function () { cancelVoiceRecord(); });
  lier("joindreImageBtn", function (e) {
    if (e.target !== document.getElementById("attachImageFile")) triggerAttach('image');
  });
  lier("attachImageFile", function (e) { handleAttachFile(e.currentTarget, 'media'); }, "change");
  lier("joindreDocBtn", function (e) {
    if (e.target !== document.getElementById("attachDocFile")) triggerAttach('doc');
  });
  lier("attachDocFile", function (e) { handleAttachFile(e.currentTarget, 'doc'); }, "change");
  lier("joindreAudioBtn", function (e) {
    if (e.target !== document.getElementById("attachAudioFile")) triggerAttach('audio');
  });
  lier("attachAudioFile", function (e) { handleAttachFile(e.currentTarget, 'audio'); }, "change");
  lier("joindreLieuBtn", function () { shareLocation(); });
  lier("joindreFichiersBtn", function () { openConvFiles(); });
  lier("convFpInput", function (e) { onConvInputTyping(); autoResizeTextarea(e.currentTarget); }, "input");
})();
