// ════════════════════════════════════════════════════════════════════════
// STORIES « AMIS PROCHES » ET « À LA UNE » (lot E, 2026-11-26) — façon Instagram
// Serveur : migrations/migration_stories_proches_une_2026-11-26.sql (banc
// tests/sql/migration-stories-proches-une.test.sh). Fiche :
// docs/lots-ui/32-STORY-CREER-2026-11-26.md, lot E.
//
// DEUX DRAPEAUX, ALLUMÉS le 2026-11-26 après l'application de la migration en
// production (verdict 8/8, état mesuré en base). Les repasser à `false` retire
// les portes de création (bouton, « Mettre à la une », rangée du profil) sans
// toucher aux stories publiées. Une story « proches » refusée par un serveur
// sans la colonne n'est JAMAIS republiée pour tous.
// La confidentialité ne dépend PAS du client : la RLS ferme la lecture, le
// média, les j'aime, vues, commentaires et votes hors de la liste.
// ════════════════════════════════════════════════════════════════════════
var STORY_PROCHES_ACTIF = true;
var STORY_UNE_ACTIF = true;
function storyProchesActif() {
  if (STORY_PROCHES_ACTIF) return true;
  try { return localStorage.getItem("passio_story_proches") === "1"; } catch (e) { return false; }
}
function storyUneActif() {
  if (STORY_UNE_ACTIF) return true;
  try { return localStorage.getItem("passio_story_une") === "1"; } catch (e) { return false; }
}
// Table ou colonne absente (migration pas encore appliquée).
function _storyLotAbsent(err) {
  var c = String((err && err.code) || "");
  return c === "42P01" || c === "PGRST205" || c === "42703" || c === "PGRST204";
}
function _storyLotServeur() {
  return !!(window._supaReal && typeof supa !== "undefined" && supa
    && typeof _uidEstUnCompte === "function" && _uidEstUnCompte() && typeof MY_UID !== "undefined" && MY_UID);
}
var RE_UID_STORY_LOT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Amis proches : la liste (lue et écrite par son propriétaire SEUL) ─────────
// Cache mémoire PAR COMPTE (jamais dans `state`, qui peut appartenir à un autre
// compte que la session).
var _amisProches = { uid: null, ids: null, charge: null };
function chargerAmisProches(forcer) {
  if (!_storyLotServeur()) return Promise.resolve([]);
  if (!forcer && _amisProches.uid === MY_UID && _amisProches.ids) return Promise.resolve(Array.from(_amisProches.ids));
  if (!forcer && _amisProches.uid === MY_UID && _amisProches.charge) return _amisProches.charge;
  var moi = MY_UID;
  _amisProches = { uid: moi, ids: null, charge: null };
  _amisProches.charge = Promise.resolve(supa.from("amis_proches").select("ami_id").limit(1000)).then(function (res) {
    if (_amisProches.uid !== moi) return [];
    if (!res || res.error) { _amisProches.charge = null; return []; }
    _amisProches.ids = new Set((res.data || []).map(function (r) { return String(r.ami_id); }));
    return Array.from(_amisProches.ids);
  }).catch(function () { _amisProches.charge = null; return []; });
  return _amisProches.charge;
}
// Mentions d'une story « proches » : la liste de l'auteur relue au SERVEUR
// (jamais le cache : un retrait fait dans un autre onglet), ou `null` si la
// lecture échoue ou si l'auteur n'est plus le compte courant — jamais un échec
// pris pour « tout le monde ». La règle du compte privé reste celle de
// `_lireDestinatairesMentions`, croisée avec cette liste dans `mePublish`.
async function _lireAmisProchesPourMentions(auteur) {
  if (!_storyLotServeur() || !auteur || String(auteur) !== String(MY_UID)) return null;
  var moi = MY_UID;
  try {
    var res = await supa.from("amis_proches").select("ami_id").eq("owner_id", moi).limit(1000);
    if (moi !== MY_UID || !res || res.error) return null;
    return (res.data || []).map(function (r) { return String(r.ami_id); });
  } catch (e) { return null; }
}
// Ajoute / retire : l'INTENTION part, `{ error }` est lu, l'écran suit le verdict.
async function basculerAmiProche(uid, ajouter) {
  if (!_storyLotServeur() || !RE_UID_STORY_LOT.test(String(uid || "")) || uid === MY_UID) return false;
  var moi = MY_UID;
  try {
    var res = ajouter
      ? await supa.from("amis_proches").insert({ ami_id: String(uid) })
      : await supa.from("amis_proches").delete().eq("owner_id", moi).eq("ami_id", String(uid)).select("ami_id");
    if (moi !== MY_UID) return false;
    var err = res && res.error;
    if (ajouter && err && String(err.code) === "23505") err = null;        // déjà dans la liste
    if (err) {
      toast(_storyLotAbsent(err) ? "Amis proches : bientôt disponible" : "Liste non modifiée — réessaie", "warning");
      return false;
    }
    if (_amisProches.uid === moi && _amisProches.ids) { if (ajouter) _amisProches.ids.add(String(uid)); else _amisProches.ids.delete(String(uid)); }
    return true;
  } catch (e) { toast("Liste non modifiée — réessaie", "warning"); return false; }
}
// Candidats : les comptes que je connais (abonnements, conversations, fil),
// hors exemples et hors comptes bloqués, plus ceux déjà dans la liste.
function _candidatsAmisProches(q) {
  var vus = {}, out = [];
  var ajouter = function (id, nom, emoji, couleur) {
    id = String(id || "");
    if (!RE_UID_STORY_LOT.test(id) || id === MY_UID || vus[id]) return;
    if (typeof isBlocked === "function" && isBlocked(id)) return;
    vus[id] = 1; out.push({ id: id, name: nom || "Passionné", emoji: emoji || "✨", color: couleur || "#8b5cf6" });
  };
  (state.seed.users || []).forEach(function (u) { if (u) ajouter(u.id, u.name, u.profileEmoji, u.avatar); });
  if (_amisProches.ids) _amisProches.ids.forEach(function (id) { ajouter(id, (typeof userById === "function" && userById(id) || {}).name, null, null); });
  q = String(q || "").trim().toLowerCase();
  if (q) out = out.filter(function (u) { return String(u.name).toLowerCase().indexOf(q) > -1; });
  out.sort(function (a, b) {
    var pa = _amisProches.ids && _amisProches.ids.has(a.id) ? 0 : 1, pb = _amisProches.ids && _amisProches.ids.has(b.id) ? 0 : 1;
    return pa !== pb ? pa - pb : String(a.name).localeCompare(String(b.name));
  });
  return out.slice(0, 60);
}
// Feuille « Amis proches » : rendu DOM, jamais d'onclick inline portant
// l'identifiant ou le nom d'un autre compte (règle MSG-02).
async function ouvrirAmisProches() {
  if (!storyProchesActif()) return;
  if (!_storyLotServeur()) { toast("Connecte-toi pour choisir tes amis proches"); return; }
  window._storyEnPause = true;
  openModal('<div class="modal-handle"></div><div class="modal-title">⭐ Amis proches</div>'
    + '<p class="amis-proches-aide">Seules les personnes de cette liste voient tes stories « Amis proches ». Personne d\'autre ne voit la liste.</p>'
    + '<input type="search" class="input" id="amisProchesRecherche" placeholder="Rechercher" autocomplete="off"/>'
    + '<div class="amis-proches-liste" id="amisProchesListe" role="list"><p class="amis-proches-vide">Chargement…</p></div>', "amis_proches");
  await chargerAmisProches(true);
  var champ = document.getElementById("amisProchesRecherche");
  var peindre = function () {
    var liste = document.getElementById("amisProchesListe");
    if (!liste) return;
    var gens = _candidatsAmisProches(champ ? champ.value : "");
    liste.innerHTML = "";
    if (!gens.length) { var v = document.createElement("p"); v.className = "amis-proches-vide"; v.textContent = "Personne à proposer pour l'instant : suis des passionnés ou échange avec eux."; liste.appendChild(v); return; }
    gens.forEach(function (u) {
      var ligne = document.createElement("div"); ligne.className = "amis-proches-ligne"; ligne.setAttribute("role", "listitem");
      var av = document.createElement("span"); av.className = "amis-proches-avatar"; av.style.background = _cssColor(u.color); av.textContent = u.emoji;
      var nom = document.createElement("span"); nom.className = "amis-proches-nom"; nom.textContent = u.name;
      var b = document.createElement("button"); b.type = "button"; b.className = "amis-proches-bascule";
      var dedans = !!(_amisProches.ids && _amisProches.ids.has(u.id));
      var poser = function (oui) { b.classList.toggle("on", oui); b.textContent = oui ? "★ Ajouté" : "Ajouter"; b.setAttribute("aria-pressed", oui ? "true" : "false"); b.setAttribute("aria-label", (oui ? "Retirer " : "Ajouter ") + u.name + (oui ? " des amis proches" : " aux amis proches")); };
      poser(dedans);
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        var veut = !b.classList.contains("on");
        b.disabled = true; poser(veut);                                   // optimiste
        var ok = await basculerAmiProche(u.id, veut);
        b.disabled = false;
        if (!ok) poser(!veut);                                            // échec réel : on annule
      });
      ligne.appendChild(av); ligne.appendChild(nom); ligne.appendChild(b);
      liste.appendChild(ligne);
    });
  };
  if (champ) champ.addEventListener("input", peindre);
  peindre();
}

// Rangée « Publier ma story | ⭐ Amis proches | ✎ » (story, compte réel). UNE
// rangée, pas trois lignes : `.me-bottom` ne doit pas grandir, sinon il passe
// sous la barre d'outils et « Publier » ne reçoit plus le toucher (vécu au banc).
function _mePeindreBoutonProches() {
  var pub = document.getElementById("mePublishBtn");
  if (!pub) return;
  var ligne = document.getElementById("mePublierLigne");
  var voulu = !!(meState && meState.mode === "story" && storyProchesActif() && _storyLotServeur());
  if (!voulu) {
    if (ligne) { ligne.parentNode.insertBefore(pub, ligne); ligne.remove(); }
    return;
  }
  if (!ligne) {
    ligne = document.createElement("div");
    ligne.id = "mePublierLigne"; ligne.className = "me-publier-ligne";
    pub.parentNode.insertBefore(ligne, pub);
    ligne.appendChild(pub);
    var proches = document.createElement("button");
    proches.type = "button"; proches.id = "mePublishProchesBtn"; proches.className = "btn me-publier-proches";
    proches.textContent = "⭐ Amis proches";
    proches.setAttribute("aria-label", "Publier pour mes amis proches seulement");
    proches.addEventListener("click", function () { mePublishProches(); });
    ligne.appendChild(proches);
    var liste = document.createElement("button");
    liste.type = "button"; liste.id = "meAmisProchesLien"; liste.className = "me-amis-proches-lien";
    liste.textContent = "✎";
    liste.setAttribute("aria-label", "Modifier ma liste d'amis proches");
    liste.addEventListener("click", function () { ouvrirAmisProches(); });
    ligne.appendChild(liste);
  }
  chargerAmisProches();
}
async function mePublishProches() {
  if (!storyProchesActif() || !_storyLotServeur()) return;
  var ids = await chargerAmisProches();
  if (!ids.length) { toast("Ajoute d'abord des amis proches"); ouvrirAmisProches(); return; }
  meState._audience = "proches";
  try { await mePublish(); } finally { if (meState) meState._audience = null; }
}

// ── Lecteur : anneau vert, pastille « Amis proches » ─────────────────────────
function _storyEstProches(s) { return !!(s && s.audience === "proches"); }
function _storyPastilleProches(s) {
  var hdr = document.querySelector("#storyViewer .story-viewer-header");
  var old = document.getElementById("storyProchesPastille"); if (old) old.remove();
  if (!hdr || !_storyEstProches(s)) return;
  var p = document.createElement("span");
  p.id = "storyProchesPastille"; p.className = "story-proches-pastille"; p.textContent = "⭐ Amis proches";
  hdr.insertBefore(p, hdr.querySelector(".story-more-btn, .story-viewer-close"));
}

// ── À la une ─────────────────────────────────────────────────────────────────
// Cache par compte affiché, 60 s : `renderMainProfile` est rappelée souvent.
var _storiesUneCache = {};
function _storyLigneVersStory(r, profs) {
  var p = (profs && profs[r.author_id]) || {};
  return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6",
    passion: r.passion_id, content: r.content || "", text: r.content || "", emoji: r.emoji || "✨",
    media: r.media_url || null, mediaType: r.media_type || null, createdAt: supaTs(r.created_at),
    overlays: r.overlays || null, audience: r.audience === "proches" ? "proches" : "tous", fromSupabase: true };
}
async function chargerStoriesUne(uid, forcer) {
  var lecture = passioMediaProteges.capture();
  uid = String(uid || "");
  if (!storyUneActif() || !RE_UID_STORY_LOT.test(uid) || !window._supaReal || typeof supa === "undefined" || !supa) return [];
  var c = _storiesUneCache[uid];
  if (!forcer && c && (Date.now() - c.t) < 60000) return c.groupes;
  try {
    var r1 = await supa.from("stories_une").select("story_id,groupe,created_at").eq("owner_id", uid).order("created_at", { ascending: true }).limit(500);
    if (r1.error) { if (!_storyLotAbsent(r1.error)) console.warn("stories à la une :", r1.error.message); return []; }
    var lignes = r1.data || [];
    var ids = Array.from(new Set(lignes.map(function (l) { return String(l.story_id); })));
    var stories = {};
    if (ids.length) {
      var r2 = await supa.from("stories").select("*").in("id", ids).eq("author_id", uid);
      if (r2.error) return [];
      var profs = (typeof _resolveProfilesByIds === "function") ? await _resolveProfilesByIds([uid]) : {};
      (r2.data || []).forEach(function (r) { stories[r.id] = _storyLigneVersStory(r, profs); });
    }
    var ordre = [], parGroupe = {};
    lignes.forEach(function (l) {
      var s = stories[l.story_id]; if (!s) return;                    // story non lisible par moi
      var g = String(l.groupe || "").slice(0, 24);
      if (!parGroupe[g]) { parGroupe[g] = []; ordre.push(g); }
      parGroupe[g].push(s);
    });
    var groupes = ordre.map(function (g) {
      var st = parGroupe[g].slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      return { titre: g, stories: st };
    });
    if (!passioMediaProteges.courant(lecture)) return [];
    _storiesUneCache[uid] = { t: Date.now(), groupes: groupes };
    return groupes;
  } catch (e) { return []; }
}
// Rangée de bulles sous la bio : UNIQUEMENT les groupes qui existent, sur mon
// profil comme sur un profil visité. Sans groupe, la rangée n'existe pas.
// ⚠️ La bulle « + Nouveau » de mon profil est RETIRÉE (2026-11-27, Benjamin :
// « enlève l'onglet nouveau ») : seule sur sa rangée, elle prenait une bande
// entière du profil de tout compte sans story à la une. La porte de création
// reste le « ⋯ » de MA story → « Mettre à la une » (`_storyActionsUne`).
async function peindreStoriesUne(hote, uid) {
  if (!hote) return;
  if (!storyUneActif()) { hote.hidden = true; hote.innerHTML = ""; return; }
  var vue = passioMediaProteges.capture();
  var groupes = await chargerStoriesUne(uid);
  if (!passioMediaProteges.courant(vue)) return;
  if (!hote.isConnected) return;
  hote.innerHTML = "";
  if (!groupes.length) { hote.hidden = true; return; }
  hote.hidden = false;
  groupes.forEach(function (g) {
    var b = document.createElement("button"); b.type = "button"; b.className = "une-bulle";
    var cercle = document.createElement("span"); cercle.className = "une-cercle";
    var couv = g.stories[g.stories.length - 1];
    cercle.style.background = _storyFondCss(couv);
    var img = couv && couv.media && couv.mediaType !== "video";
    // Action 09 : repli d'image par écouteur (helper app-08a), sans `onerror`.
    if (img) cercle.innerHTML = '<img loading="lazy" decoding="async" ' + passioMediaProteges.attributImage(passioMediaProteges.route(couv.media, { type: "stories", id: couv.id })) + '="' + safeUrlAttr(passioMediaProteges.route(couv.media, { type: "stories", id: couv.id })) + '" alt=""/>';
    else cercle.textContent = (couv && couv.emoji) || "✨";
    if (img) _passioRepliImage(cercle.querySelector(":scope > img"), function (el) { el.style.display = "none"; });
    var t = document.createElement("span"); t.className = "une-titre"; t.textContent = g.titre;
    b.appendChild(cercle); b.appendChild(t);
    b.setAttribute("aria-label", "Voir « " + g.titre + " »");
    b.addEventListener("click", function () { ouvrirStoriesUne(uid, g.titre); });
    hote.appendChild(b);
  });
}
// Ouvre un groupe « à la une » dans le lecteur. Depuis le profil d'un AUTRE
// compte (modale, au-dessus du lecteur), on ferme la modale et on y revient à
// la fermeture du lecteur.
async function ouvrirStoriesUne(uid, titre) {
  var vue = passioMediaProteges.capture();
  var groupes = await chargerStoriesUne(uid);
  if (!passioMediaProteges.courant(vue)) return;
  var g = groupes.find(function (x) { return x.titre === titre; });
  if (!g || !g.stories.length) { toast("Cette story n'est plus disponible"); return; }
  var s0 = g.stories[0];
  var retour = null;
  var bd = document.getElementById("modalBackdrop");
  if (bd && bd.classList.contains("active")) { retour = String(uid); closeModal(); }
  storyGroups = [{ authorId: s0.authorId, name: s0.authorName, emoji: s0.authorEmoji, color: s0.authorColor, stories: g.stories.slice(), une: g.titre, retourProfil: retour }];
  openStoryViewerAt(0, 0);
}
// Fermeture du lecteur : revenir au profil visité d'où l'on avait ouvert la une.
function _storyUneApresFermeture(options) {
  var g = storyGroups && storyGroups[0];
  var retour = g && g.une && g.retourProfil;
  if (!retour) return;
  g.retourProfil = null;
  if (options && options.versAutreEcran) return;
  setTimeout(function () { try { openUserProfile(retour); } catch (e) {} }, 0);
}
// Feuille « Mettre à la une » : groupes existants + titre neuf.
async function choisirGroupeUne(storyId) {
  if (!storyUneActif() || !_storyLotServeur()) return;
  var s = (state.seed.stories || []).find(function (x) { return x && x.id === storyId; })
    || ((storyGroups[storyGroupIdx] || {}).stories || []).find(function (x) { return x && x.id === storyId; });
  if (!s || !s.fromSupabase || (s.authorId !== MY_UID)) { toast("Seule une story publiée peut aller à la une"); return; }
  window._storyEnPause = true;
  var vue = passioMediaProteges.capture();
  var groupes = await chargerStoriesUne(MY_UID, true);
  if (!passioMediaProteges.courant(vue)) return;
  openModal('<div class="modal-handle"></div><div class="modal-title">Mettre à la une</div>'
    + '<div class="une-choix" id="uneChoixGroupes"></div>'
    + '<label class="une-nouveau-titre">Nouveau groupe<input type="text" class="input" id="uneNouveauTitre" maxlength="24" placeholder="Ex. Voyages" autocomplete="off"/></label>'
    + '<button type="button" class="btn primary block" id="uneCreerBtn">Ajouter</button>', "stories_une");
  var zone = document.getElementById("uneChoixGroupes");
  groupes.forEach(function (g) {
    var b = document.createElement("button"); b.type = "button"; b.className = "btn ghost une-groupe-btn";
    var deja = g.stories.some(function (x) { return x.id === storyId; });
    b.textContent = (deja ? "✓ " : "") + g.titre; b.disabled = deja;
    b.addEventListener("click", function () { epinglerStory(storyId, g.titre); });
    zone.appendChild(b);
  });
  var go = document.getElementById("uneCreerBtn");
  if (go) go.addEventListener("click", function () {
    var champ = document.getElementById("uneNouveauTitre");
    var titre = String(champ && champ.value || "").replace(/[\u0000-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").trim().slice(0, 24);
    if (!titre) { toast("Donne un titre au groupe"); return; }
    epinglerStory(storyId, titre);
  });
}
async function epinglerStory(storyId, titre) {
  if (!_storyLotServeur()) return false;
  var moi = MY_UID;
  try {
    var res = await supa.from("stories_une").insert({ story_id: String(storyId), groupe: String(titre) });
    if (moi !== MY_UID) return false;
    var err = res && res.error;
    if (err && String(err.code) !== "23505") {
      toast(_storyLotAbsent(err) ? "À la une : bientôt disponible" : (String(err.code) === "P0001" ? "Limite atteinte pour la une" : "Non ajoutée — réessaie"), "warning");
      return false;
    }
    delete _storiesUneCache[moi];
    closeModal();
    window._storyEnPause = false;
    toast("Ajoutée à « " + titre + " »", "success");
    try { _rafraichirUneProfil(); } catch (e) {}
    return true;
  } catch (e) { toast("Non ajoutée — réessaie", "warning"); return false; }
}
async function retirerDeLaUne(storyId, titre) {
  if (!_storyLotServeur()) return false;
  var moi = MY_UID;
  try {
    var res = await supa.from("stories_une").delete().eq("owner_id", moi).eq("story_id", String(storyId)).eq("groupe", String(titre)).select("story_id");
    if (res.error || !res.data || !res.data.length) { toast("Non retirée — réessaie", "warning"); window._storyEnPause = false; return false; }
    delete _storiesUneCache[moi];
    var g = storyGroups[storyGroupIdx];
    if (g && g.une === titre) {
      g.stories = g.stories.filter(function (x) { return x.id !== storyId; });
      if (storyItemIdx >= g.stories.length) storyItemIdx = Math.max(0, g.stories.length - 1);
    }
    window._storyEnPause = false;
    toast("Retirée de « " + titre + " »", "success");
    if (g && g.une === titre && g.stories.length) playCurrentStory(); else closeStoryViewer();
    try { _rafraichirUneProfil(); } catch (e) {}
    return true;
  } catch (e) { toast("Non retirée — réessaie", "warning"); window._storyEnPause = false; return false; }
}
function _rafraichirUneProfil() {
  var hote = document.getElementById("mainStoriesUne");
  if (hote && typeof MY_UID !== "undefined" && MY_UID) peindreStoriesUne(hote, MY_UID);
}
// Actions du « ⋯ » de MA story : la une (ajouter, ou retirer quand on lit un groupe).
function _storyActionsUne(s) {
  if (!storyUneActif() || !_storyLotServeur() || !s || !s.fromSupabase || s.authorId !== MY_UID) return [];
  var g = storyGroups[storyGroupIdx];
  var acts = [{ id: "une", libelle: "⭐ Mettre à la une", agir: function () { choisirGroupeUne(s.id); } }];
  if (g && g.une) acts.unshift({ id: "une_retirer", libelle: "Retirer de « " + g.une + " »", agir: function () { retirerDeLaUne(s.id, g.une); } });
  return acts;
}

