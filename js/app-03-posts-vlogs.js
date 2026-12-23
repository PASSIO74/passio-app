function closePost() {
  if(typeof _postDetailProjectionSequence==="number")_postDetailProjectionSequence++;
  const page = document.getElementById("postDetailPage");
  const etaitOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (page) page.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  if (page) page.style.display = "none";
  // Reprend l'entrée posée par openPost — sinon elle reste morte sur la pile et
  // avale un appui « retour ». Inerte quand la fermeture VIENT d'un retour.
  if (etaitOuverte && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
  // Ouverte depuis le profil VISITÉ (openPost a fermé sa modale) : on y revient.
  // Une navigation (goTo) ou une suppression remettent la marque à null AVANT.
  const retour = window._postRetourProfil;
  window._postRetourProfil = null;
  if (etaitOuverte && retour && typeof openUserProfile === "function") {
    setTimeout(function () { try { openUserProfile(retour); } catch (e) {} }, 0);
  }
}

function sharePost(id) {
  const post = findPostAnywhere(id);
  if (!post) { toast("Le contenu original n'est plus disponible."); return; }
  const txt = String(post.text || post.caption || "");
  const extrait = txt.length > 100 ? txt.slice(0, 100) + "…" : txt;
  const auteur = post.authorName || "Passionné";
  // Le lien doit OUVRIR la publication, pas la page d'accueil (2026-10-03) :
  // `#post-<id>` est lu par `_ouvrirLienPartage` (app-06).
  const rawUrl = (typeof lienPartagePublication === "function") ? lienPartagePublication(id) : "https://passio-app.netlify.app";
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "post", id, navigator.share ? "native" : "clipboard") : rawUrl;
  // LOT-12 (PAR-C10) : le message NOMME l'auteur — jamais le texte de Léa collé
  // sans son nom, comme si l'expéditeur l'avait écrit. Depuis le 2026-11-14, il
  // ne recopie plus l'extrait : l'aperçu du lien le montre déjà.
  ouvrirFeuillePartage({
    quoi: "publication", titre: "", auteur: auteur, extrait: extrait,
    vignette: post.image || post.photo || post.poster || post.coverPhotoUrl || "",
    url: url,
    message: "Regarde ce qu'a partagé " + auteur + " sur PASSIO 👀",
    idEnvoyer: "_shareOutBtn", idRepublier: "_shareInFeedBtn",
    republier: function () { sharePostInFeed(id); },
  });
}

async function sharePostInFeed(id) {
  const btn = document.getElementById("_shareInFeedBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Partage en cours…"; }

  if (typeof MY_UID === "undefined" || !MY_UID) {
    toast("Connexion requise pour partager ce contenu.");
    closeModal();
    return;
  }

  const post = findPostAnywhere(id);
  if (!post) { toast("Le contenu original n'est plus disponible."); closeModal(); return; }

  try { window.tel && tel.action("share_post", { postId: id }); } catch (e) {}

  const prof = currentProfile();
  const g = state.user.general || {};
  let authorName = g.username || prof?.name || "Moi";

  if (!g.username && typeof supa !== "undefined" && supa && MY_UID) {
    try {
      const { data } = await supa.from("profiles").select("username").eq("id", MY_UID).maybeSingle();
      if (data?.username) { state.user.general.username = data.username; authorName = data.username; }
    } catch(e) {}
  }

  const passion = passionById(post.passion) || { label: post.passion || "", emoji: "✨" };
  const txt = post.text || post.caption || "";

  const newPost = {
    id: "post_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9),
    type: "text",
    authorId: MY_UID,
    authorName: authorName,
    authorEmoji: prof?.emoji || g.emoji || "✨",
    authorColor: prof?.color || g.color || "#8b5cf6",
    // ⚠️ PAS d'escapeHtml : voir la note de `shareReelInFeed` (app-05) — `text`
    // est échappé à l'affichage, l'échapper ici le fait passer deux fois.
    // LOT-10 (PAR-C06) : la carte citée montre l'originale ; le texte stocké reste
    // une phrase sobre, lisible par un client qui n'a pas encore la carte.
    text: "A partagé une publication de " + (post.authorName || "Passionné"),
    // Le repartage est MA publication : il hérite du classement de la source
    // quand celui-ci peut partir, et retombe sur le mien sinon. `posts` est en
    // politique OBLIGATOIRE (ADR-010) — `null` ferait refuser l'envoi.
    passion: passionDeRepartage(post.passion),
    mood: post.mood || "all",
    createdAt: Date.now(),
    timestamp: Date.now(),
    likes: 0,
    comments: [],
    sharedReel: id,
    sharedReelData: {
      id: post.id,
      text: txt,
      authorName: post.authorName || "Passionné",
      authorEmoji: post.authorEmoji || "✨",
      authorColor: post.authorColor || "#8b5cf6",
      passion: post.passion,
      media: (function () { var m = post.image || post.photo || post.poster || post.coverPhotoUrl || ""; return /^data:/.test(String(m)) ? "" : m; })(),
      isReel: !!post.isReel,
    }
  };

  if (!state.userPosts) state.userPosts = [];
  // ⚠️ Refus AVANT la mutation locale — cf. `mePublish` (app-08). Le bouton est
  // rendu à son état initial : le geste a échoué, il doit rester possible.
  if (typeof publicationRefuseeFautePassion === "function"
      && publicationRefuseeFautePassion(newPost.passion)) {
    if (btn) { btn.disabled = false; btn.textContent = "Republier dans mon fil"; }
    closeModal();
    return;
  }
  state.userPosts.push(newPost);
  saveState();

  closeModal();
  setTimeout(() => { goTo("feed"); setTimeout(() => renderFeed(), 100); }, 100);
  toast("Publication partagée avec succès.", "success");

  if (typeof supa !== "undefined" && supa) {
    try {
      const syncPromise = supaPublishPostWithRetry(newPost);
      const timeout = new Promise(resolve => setTimeout(() => resolve(false), 5000));
      const ok = await Promise.race([syncPromise, timeout]);
      if (!ok) console.warn("⚠️ [SHARE] Sync timeout — partagé localement uniquement");
    } catch(e) {
      console.warn("⚠️ [SHARE] Erreur sync:", e.message);
      toast("Impossible de partager ce contenu pour le moment.");
    }
  }
}

// Verrou anti-double-clic : empêche deux likes simultanés sur le même post
const _likePending = new Set();

// Les compteurs publics ne s'abonnent plus aux likes de TOUT le réseau.
// Au plus trois cartes par créneau : `fil_likes_visibles` ne calcule que leurs
// likes. Pendant le déploiement, `fil_compteurs` peut fournir les deux mêmes
// colonnes ; les trois HEAD exacts restent le dernier repli des anciens projets.
// Un échec recule (`reculSurErreur`) et le retour au premier plan ne remet PAS
// ce recul à zéro : seule une lecture réussie le fait.
// ⚠️ LE CRÉNEAU RECULE QUAND RIEN NE BOUGE (2026-09-21) : 15 s tant qu'un
// compteur change, puis ×1,5 par cycle sans changement (15 → 22,5 → 33,75 →
// 50,6 → 60 s, plafond). Même politique que les deux filets
// (`filetProchainPas`, app-02) : ce que la mesure a montré du fil vaut ici —
// la lecture à cadence fixe est un coût d'activité NULLE, proportionnel aux
// onglets ouverts, pas à ce que les gens font. Trois règles :
//   ① un changement de compteur, une erreur (une panne n'est pas un calme), une
//      carte jamais relue (on vient de faire défiler du contenu neuf), mon
//      propre like, le retour au premier plan et la reprise réseau rendent la
//      cadence VIVE (15 s) — l'affichage de MES gestes reste immédiat et local ;
//   ② une page masquée ne lit rien et ne recule pas (elle est arrêtée) ;
//   ③ ×1,5 et non ×2, plafond 60 s : un like d'un autre sur une carte qu'on
//      regarde apparaît en 60 s au pire, 15 s dès que la carte a bougé.
// L'étalement entre utilisateurs (jitter et phase initiale) est inchangé.
const POST_LIKE_REFRESH_MS = 15000;
const POST_LIKE_REFRESH_MAX_MS = 60000;
const POST_LIKE_REFRESH_JITTER_MS = 1500;
const POST_LIKE_REFRESH_INITIAL_JITTER_MS = 15000;
const POST_LIKE_REFRESH_MAX_POSTS = 3;
// PURE — même forme que `filetProchainPas` ; le banc de charge en porte une
// copie ESM et un verrou compare les deux suites (tests/unit/charge-realiste).
function compteursProchainPas(pasActuel, vivant) {
  var pas = Number(pasActuel);
  if (!isFinite(pas) || pas < POST_LIKE_REFRESH_MS) pas = POST_LIKE_REFRESH_MS;
  if (vivant) return POST_LIKE_REFRESH_MS;
  return Math.min(POST_LIKE_REFRESH_MAX_MS, Math.round(pas * 1.5));
}
let _postLikeRefreshPas = POST_LIKE_REFRESH_MS;
let _postLikeRefreshEchecs = 0;   // tours sans lecture réussie, d'affilée (lot 4 du 2026-11-15)
let _postLikeRefreshTimer = null;
let _postLikeRefreshDueAt = 0;
let _postLikeRefreshRunning = false;
let _postLikeRefreshBusy = false;
let _postLikeRefreshEpoch = 0;
let _postLikeRefreshNextAt = 0;
let _postLikeRefreshIdentity = null;
let _postLikeRefreshPhaseIdentity = null;
let _postLikeRefreshObserver = null;
const _postLikeRefreshEntries = new Map();
window._postLikeRefreshStats = { cycles: 0, reads: 0, updated: 0, errors: 0, discarded: 0, initialDelayMs: 0, pasMs: POST_LIKE_REFRESH_MS, cyclesCalmes: 0, changed: 0 };

function _postLikeIdentity() {
  return String(typeof MY_UID === "undefined" ? "" : MY_UID) + ":"
    + (typeof _profileCacheGeneration === "undefined" ? 0 : _profileCacheGeneration);
}
function _postLikeEntry(id) {
  const identity = _postLikeIdentity();
  if (identity !== _postLikeRefreshIdentity) {
    _postLikeRefreshIdentity = identity;
    _postLikeRefreshEntries.clear();
    _postLikeRefreshEpoch++;
  }
  if (!_postLikeRefreshEntries.has(id)) {
    // Une longue session ne conserve pas l'historique de toutes les cartes.
    if (_postLikeRefreshEntries.size >= 300) {
      for (const [key, value] of _postLikeRefreshEntries) {
        if (!value.pending) { _postLikeRefreshEntries.delete(key); break; }
      }
    }
    _postLikeRefreshEntries.set(id, { version: 0, pending: 0, checkedAt: 0 });
  }
  return _postLikeRefreshEntries.get(id);
}
function _postLikeMutationBegin(id) {
  const entry = _postLikeEntry(id);
  if (!entry.pending) entry.confirmedLiked = (state.user.likedPosts || []).includes(id);
  entry.version++;
  entry.pending++;
  entry.intent = (entry.intent || 0) + 1;
  return { identity: _postLikeIdentity(), entry, intent: entry.intent };
}
function _postLikeMutationEnd(id, token) {
  if (!token || token.identity !== _postLikeIdentity() || _postLikeRefreshEntries.get(id) !== token.entry) return;
  token.entry.pending = Math.max(0, token.entry.pending - 1);
  token.entry.version++;
  _postLikeCadenceReveiller();
}
// Reprise VIVE : le pas revient à 15 s et un rendez-vous plus lointain que
// 15–16,5 s est rapproché. Ne touche jamais à un rendez-vous déjà plus proche
// (la phase initiale, un cycle imminent), ni à l'étalement entre utilisateurs.
// Un réveil pendant un tour EN COURS serait écrasé par la fin du tour (qui
// recalcule pas et rendez-vous sur ce que le tour a vu) : on le mémorise, la
// fin du tour le consomme et garde la cadence vive.
var _postLikeReveilDemande = false;
function _postLikeCadenceReveiller() {
  if (_postLikeRefreshBusy) _postLikeReveilDemande = true;
  _postLikeRefreshPas = POST_LIKE_REFRESH_MS;
  window._postLikeRefreshStats.pasMs = _postLikeRefreshPas;
  // Sans tirage : la phase initiale est le seul tirage d'étalement (verrou
  // « chacun leur échéance »), et le prochain tour retire son propre jitter.
  const plafond = Date.now() + POST_LIKE_REFRESH_MS + POST_LIKE_REFRESH_JITTER_MS;
  // Sous recul (D14-01), un réveil ne rapproche pas le rendez-vous : mon geste
  // reste peint localement, la base en panne n'est pas relancée.
  if (_postLikeRefreshNextAt > plafond && !_postLikeRefreshEchecs) _postLikeRefreshNextAt = plafond;
  _postLikeRefreshWake();
}
// Retour au premier plan, retour de bfcache, réseau revenu : on a manqué ce qui
// s'est passé, on relit vite — SAUF sous recul.
// ⚠️ D14-01 (revérification du 2026-11-20) : le recul après échec était remis à
// zéro ici, à chaque retour au premier plan et à chaque retour du réseau. Sous
// une base saturée, basculer d'application suffisait à relancer la lecture au
// rythme le plus vif. Seule une lecture RÉUSSIE remet le compte à zéro (fin de
// `_postLikeRefreshTour`) ; tant qu'il tient, le rendez-vous n'est pas rapproché.
function _postLikeRefreshReprise() {
  if (document.hidden) { _postLikeRefreshWake(); return; } // masquée : le réveil coupe le minuteur
  if (_postLikeRefreshEchecs > 0) { _postLikeRefreshWake(); return; }
  _postLikeCadenceReveiller();
}
function _postLikeCopies(id) {
  return Array.from(new Set(allPostCopies(id).concat(
    (window._feedExtraPosts || []).filter(p => p.id === id),
    (window._visited && window._visited.posts || []).filter(p => p.id === id),
    (typeof reelsState === "undefined" ? [] : reelsState.items || []).filter(p => p.id === id)
  )));
}
// Le chargement complet du fil reste utile, mais sa réponse peut précéder un
// HEAD plus récent ou une intention locale. Il ne doit pas les écraser ensuite.
function _postLikeReadToken(id) {
  const entry = _postLikeEntry(id);
  return { entry, version: entry.version };
}
function _postLikeReconcileLoaded(post, token, likesLusLe) {
  const entry = _postLikeRefreshEntries.get(post.id);
  if (entry && token && (entry !== token.entry || entry.pending || entry.version !== token.version)) {
    const current = _postLikeCopies(post.id)[0];
    if (current) { post.likes = current.likes; post.liked = current.liked; }
  } else if (entry && token && likesLusLe > 0 && (!entry.filLuLe || likesLusLe >= entry.filLuLe)) {
    entry.filLuLe = likesLusLe;
    entry.likesFil = post.likes;
    entry.versionFil = entry.version;
    _postLikeRecopierMesCopies(post.id, post.likes);
  }
  return post;
}
// ⚠️ MES PUBLICATIONS ONT DEUX COPIES — LE COMPTE DE « J'AIME » AUSSI (2026-12-11,
// même défaut que RV-39 pour les réactions, `docs/journal/capacite-perf-realtime.md`).
// `findPostAnywhere` rend ma copie `userPosts`, et c'est elle que lisent la page
// de la publication (`openPost`), la ligne « Aimé par » et mon profil
// (`mesPublicationsConnues`). `supaLoadPosts` n'y recopiait que `commentsTotal` :
// le « j'aime » d'un autre compte n'y arrivait jamais. Vécu par Benjamin : la
// notification « … a aimé ton post » ouvrait une page à 0, alors que la
// ligne était en base. Et `userPosts` voyage dans `user_state` : tous les
// appareils du compte portaient le même 0.
// N'arrive ici que le compte RETENU par `_postLikeReconcileLoaded` : lu par la
// fonction (`likesLusLe`, ni repli ni échec), aucun geste en vol, aucune réponse
// plus vieille que la dernière appliquée. MON `liked` reste local, comme dans
// `_postLikeAppliquerCompte`. Un état déjà juste ne réécrit rien : ce chemin
// tourne à chaque tour du filet.
function _postLikeRecopierMesCopies(id, n) {
  if (!id || !Number.isSafeInteger(n) || n < 0 || !Array.isArray(state.userPosts)) return false;
  let copie = null;
  state.userPosts.forEach(function (u) {
    if (!u || u.id !== id || u.likes === n) return;
    u.likes = n;
    copie = copie || u;
  });
  if (!copie) return false;
  try { saveState(); }
  catch (e) { try { diagLog("likes_mes_copies : sauvegarde " + (e && e.message)); } catch (_e) {} }
  try { _paintPostLike(id, postAimeParMoi(copie), n, null, false); }
  catch (e) { try { diagLog("likes_mes_copies : " + (e && e.message)); } catch (_e) {} }
  return true;
}

// Le compteur du fil ne vaut que pour ce compte et cette version de la carte.
// Une autre copie (profil, détail…) qui affiche encore un ancien total doit
// pouvoir être corrigée par la lecture dédiée, même dans les 15 secondes.
function _postLikeFilFraisJusqua(id, entry, maintenant) {
  const age = maintenant - entry.filLuLe;
  if (entry.versionFil !== entry.version || !(age >= 0 && age < POST_LIKE_REFRESH_MS)) return 0;
  const copies = _postLikeCopies(id);
  return copies.length && copies.every(post => post.likes === entry.likesFil)
    ? entry.filLuLe + POST_LIKE_REFRESH_MS : 0;
}

// La géométrie seule compterait aussi le fil CACHÉ sous une fiche/modale.
// On intersecte les scrollports, puis vérifie que la carte reçoit réellement
// un point de l'écran. Même chemin pour fil, profil, détail et bobines.
function _postLikeCardVisible(card) {
  if (!card || !card.isConnected || !card.getClientRects().length) return false;
  const rect = card.getBoundingClientRect();
  let left = Math.max(0, rect.left), top = Math.max(0, rect.top);
  let right = Math.min(window.innerWidth, rect.right), bottom = Math.min(window.innerHeight, rect.bottom);
  for (let node = card; node && node.nodeType === 1; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return false;
    if (node !== card) {
      const clip = node.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { left = Math.max(left, clip.left); right = Math.min(right, clip.right); }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
    }
  }
  if (right - left < 2 || bottom - top < 2) return false;
  return [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(function (point) {
    const hit = document.elementFromPoint(left + (right - left) * point[0], top + (bottom - top) * point[1]);
    return hit && card.contains(hit);
  });
}
// ⚠️ UNE PUBLICATION À MOI ABSENTE DU FIL (2026-12-11). Sa seule copie serveur
// est dans la relecture de MES publications (`rapatrierMesPublications`, app-06),
// `window._mesPublicationsServeur` : elle prouve que la publication existe en base,
// et sa carte (page de la publication, mon profil) entre donc dans les compteurs
// relus à l'écran — le compte lu s'écrit sur ma copie `userPosts`, qui est dans
// `_postLikeCopies`. Elle n'y entre PAS elle-même : cette relecture n'a lieu qu'au
// démarrage, et son `liked` périmé serait réadopté par `postAimeParMoi` (un
// j'aime retiré depuis un autre appareil se rallumerait). Contre-revue de la PR.
function _maPublicationRelue(id) {
  return (window._mesPublicationsServeur || []).find(function (p) { return p && p.id === id && p.fromSupabase; }) || null;
}
function _postLikeVisibleIds() {
  if (document.hidden || window._rechargementImminent === true) return [];
  // Les visiteurs n'avaient déjà aucun CDC : leur ajouter ces HEAD coûterait
  // sans rien économiser. Même autorité et même repli que supaSubscribe.
  if (typeof connexionTempsReelAutorisee === "function" && !connexionTempsReelAutorisee()) return [];
  const ids = new Set();
  document.querySelectorAll('.post[data-postid], .reel-item[data-post-id]').forEach(function (card) {
    const id = card.getAttribute("data-postid") || card.getAttribute("data-post-id");
    const copies = id ? _postLikeCopies(id) : [];
    const post = copies.find(p => p.fromSupabase) || (copies.length ? _maPublicationRelue(id) : null);
    if (!post || (typeof isBlocked === "function" && isBlocked(post.authorId))) return;
    if (card.closest("#visitedContent") && window._visited && window._visited.locked) return;
    if (!(typeof postSupprime === "function" && postSupprime(id)) && _postLikeCardVisible(card)) ids.add(id);
  });
  return Array.from(ids);
}
function _postLikeRefreshInitialPhase() {
  const identity = _postLikeIdentity();
  if (_postLikeRefreshPhaseIdentity === identity || !window._supaReal || navigator.onLine === false
      || typeof supa === "undefined" || !supa || !_postLikeVisibleIds().length) return;
  // Déphaser aussi les personnes qui ouvrent ensemble. Tirer UNE échéance à
  // l'admission : ni scroll, ni retour visible, ni stop/start ne la retirent
  // ou la repoussent. Le compte suivant reçoit sa propre phase.
  _postLikeRefreshPhaseIdentity = identity;
  const delay = Math.max(200, Math.floor(Math.random() * POST_LIKE_REFRESH_INITIAL_JITTER_MS));
  _postLikeRefreshNextAt = Date.now() + delay;
  window._postLikeRefreshStats.initialDelayMs = delay;
}
function _postLikeRefreshWake() {
  if (!_postLikeRefreshRunning) return;
  if (document.hidden) {
    _postLikeRefreshEpoch++;
    clearTimeout(_postLikeRefreshTimer);
    _postLikeRefreshTimer = null;
    return;
  }
  _postLikeRefreshInitialPhase();
  if (_postLikeRefreshBusy) return;
  const delay = Math.max(200, _postLikeRefreshNextAt - Date.now());
  // Les animations/modifications du DOM ne repoussent jamais un rendez-vous
  // déjà plus proche : un défilement continu ne doit pas affamer le compteur.
  if (_postLikeRefreshTimer !== null && _postLikeRefreshDueAt <= Date.now() + delay) return;
  clearTimeout(_postLikeRefreshTimer);
  _postLikeRefreshTimer = null;
  _postLikeRefreshDueAt = Date.now() + delay;
  _postLikeRefreshTimer = setTimeout(_postLikeRefreshTour, delay);
}
const POST_LIKE_RPC_ABSENTE = "_filLikesVisiblesAbsente";
function _postLikeGroupeDisponible() {
  return typeof supa !== "undefined" && !!supa && typeof supa.rpc === "function"
    && (!_memoRpcAbsenteActif(POST_LIKE_RPC_ABSENTE) || !_filCompteursMemoAbsence());
}
// Un seul délai pour le tour, y compris la première détection d'un ancien
// serveur. Le mémo d'absence du petit RPC est indépendant de celui du fil.
async function _postLikeLireGroupe(ids) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let utiliseRpcFil = false;
  try {
    // POST, jamais GET : un identifiant peut porter une virgule (même règle que le fil).
    let reponse;
    if (!_memoRpcAbsenteActif(POST_LIKE_RPC_ABSENTE)) {
      let query = supa.rpc("fil_likes_visibles", { _post_ids: ids });
      if (typeof query.abortSignal === "function") query = query.abortSignal(controller.signal);
      reponse = await query;
      // Un refus, une panne ou un quota ne déclenchent pas de seconde lecture.
      if (reponse.error && reponse.status !== 429 && !(reponse.status >= 500)
          && _erreurFonctionAbsente(reponse.error)) {
        _memoRpcAbsentePoser(POST_LIKE_RPC_ABSENTE);
        reponse = null;
      }
    }
    if (!reponse) {
      if (_filCompteursMemoAbsence()) return { absente: true };
      if (_filCompteursEnRecul()) return { reprendreA: _filCompteursProchainEssai };
      utiliseRpcFil = true;
      const query = supa.rpc("fil_compteurs", { _post_ids: ids }).select("post_id,likes");
      reponse = await query.abortSignal(controller.signal);
      if (reponse.error && reponse.status !== 429 && !(reponse.status >= 500)
          && (_erreurFonctionAbsente(reponse.error) || !_filCompteursErreurPassagere(reponse.error, reponse.status))) {
        _filCompteursNoterAbsence();
        return { absente: true };
      }
    }
    const { data, error } = reponse;
    if (error || !Array.isArray(data)) {
      if (utiliseRpcFil) _postLikeNoterEchecPartage();
      return { error: true };
    }
    if (utiliseRpcFil) _filCompteursNoterSucces();
    const voulus = new Set(ids), counts = new Map();
    data.forEach(function (row) {
      if (!row || typeof row.post_id !== "string" || !voulus.has(row.post_id)) return;
      counts.set(row.post_id, Number.isSafeInteger(row.likes) && row.likes >= 0 ? row.likes : null);
    });
    return { counts };
  } catch (e) {
    if (utiliseRpcFil) _postLikeNoterEchecPartage();
    try { if (typeof diagLog === "function") diagLog("compteurs cartes : " + (e && e.message)); } catch (_) {}
    return { error: true };
  } finally {
    clearTimeout(timeout);
  }
}
function _postLikeNoterEchecPartage() {
  try { if (typeof _filCompteursNoterEchec === "function") _filCompteursNoterEchec("compteurs des cartes"); } catch (e) {}
}
// Applique un compte lu à toutes les copies, si rien ne l'a périmé pendant la
// lecture. Rend vrai si une copie a changé (cadence vive).
function _postLikeAppliquerCompte(id, entry, version, count, identity, epoch) {
  if (!_postLikeRefreshRunning || identity !== _postLikeIdentity() || epoch !== _postLikeRefreshEpoch
      || _postLikeRefreshEntries.get(id) !== entry || entry.pending || entry.version !== version
      || !_postLikeVisibleIds().includes(id)) {
    window._postLikeRefreshStats.discarded++;
    return false;
  }
  const copies = _postLikeCopies(id);
  let change = false;
  if (copies.some(function (post) { return post.likes !== count; })) { change = true; window._postLikeRefreshStats.changed++; }
  copies.forEach(function (post) { post.likes = count; }); // MON liked reste local
  entry.version++;
  const post = copies[0];
  if (post) _paintPostLike(id, !!post.liked || (state.user.likedPosts || []).includes(id), count, null, false);
  window._postLikeRefreshStats.updated++;
  return change;
}
async function _postLikeRefreshTour() {
  _postLikeRefreshTimer = null;
  if (!_postLikeRefreshRunning || _postLikeRefreshBusy || document.hidden) return;
  // Visible sans geste depuis 15 min (`filetsEnRepos`, app-02, 2026-11-23) :
  // aucune lecture, aucun réarmement. Une mutation du DOM peut encore réveiller
  // ce tour — il ressort ici, sans requête. Le premier geste rattrape
  // (`_postLikeRefreshReprendre`).
  if (typeof filetsEnRepos === "function" && filetsEnRepos()) {
    _postLikeRefreshSuspendu = true;
    window._postLikeRefreshStats.repos = (window._postLikeRefreshStats.repos || 0) + 1;
    return;
  }
  _postLikeRefreshInitialPhase();
  if (Date.now() < _postLikeRefreshNextAt) { _postLikeRefreshWake(); return; }
  _postLikeRefreshBusy = true;
  _postLikeReveilDemande = false;
  let queried = false;
  let attendreFraicheur = false;
  try {
    if (!window._supaReal || navigator.onLine === false || typeof supa === "undefined" || !supa) return;
    const ids = _postLikeVisibleIds();
    const maintenant = Date.now();
    let prochaineExpiration = Infinity;
    const candidates = ids.map(id => ({ id, entry: _postLikeEntry(id) }))
      .filter(({ id, entry }) => {
        if (entry.pending) return false;
        const expiration = _postLikeFilFraisJusqua(id, entry, maintenant);
        if (!expiration) return true;
        prochaineExpiration = Math.min(prochaineExpiration, expiration);
        return false;
      })
      .sort((a, b) => a.entry.checkedAt - b.entry.checkedAt)
      .slice(0, POST_LIKE_REFRESH_MAX_POSTS);
    if (!candidates.length) {
      if (Number.isFinite(prochaineExpiration)) {
        _postLikeRefreshNextAt = prochaineExpiration;
        attendreFraicheur = true;
      }
      return;
    }
    queried = true;
    const identity = _postLikeIdentity(), epoch = _postLikeRefreshEpoch;
    const debutTour = Date.now(), jitter = Math.floor(Math.random() * POST_LIKE_REFRESH_JITTER_MS);
    _postLikeRefreshNextAt = debutTour + delaiDeleste(_postLikeRefreshPas) + jitter;
    window._postLikeRefreshStats.cycles++;
    // Une carte jamais relue = du contenu neuf sous les yeux : cadence vive.
    let vivant = candidates.some(item => !item.entry.checkedAt);
    let lus = 0, echoues = 0;
    // Un appel groupé : visibilité contrôlée une fois par publication, même
    // sur une carte populaire. Les HEAD servent aux anciens projets seulement.
    let groupe = _postLikeGroupeDisponible();
    if (groupe) {
      const lot = candidates.filter(item => !item.entry.pending);
      const versions = new Map(lot.map(item => [item.id, item.entry.version]));
      const res = lot.length ? await _postLikeLireGroupe(lot.map(item => item.id)) : { counts: new Map() };
      // Seul l'ancien RPC est aussi utilisé par le fil. Respecter son échéance
      // sans déplacer la rotation des cartes ni compter une lecture ou un échec.
      if (res.reprendreA) {
        _postLikeRefreshNextAt = res.reprendreA;
        window._postLikeRefreshStats.reculPartage = (window._postLikeRefreshStats.reculPartage || 0) + 1;
        return;
      }
      lot.forEach(item => { item.entry.checkedAt = Date.now(); }); // rotation, même sur erreur
      window._postLikeRefreshStats.reads += lot.length;
      window._postLikeRefreshStats.groupes = (window._postLikeRefreshStats.groupes || 0) + 1;
      if (res.absente) {
        groupe = false; // fonction absente : le chemin HEAD ci-dessous, pour ce tour
        lot.forEach(item => { item.entry.checkedAt = 0; });
        window._postLikeRefreshStats.reads -= lot.length; // le chemin HEAD les compte
      } else if (res.error) {
        window._postLikeRefreshStats.errors++;
        vivant = true; // une erreur n'est pas une absence de changement
        echoues++;
      } else {
        for (const { id, entry } of lot) {
          if (!res.counts.has(id)) continue; // non rendue (invisible, retirée) : rien de prouvé
          const count = res.counts.get(id);
          if (count === null) { window._postLikeRefreshStats.errors++; vivant = true; echoues++; continue; }
          lus++;
          const change = _postLikeAppliquerCompte(id, entry, versions.get(id), count, identity, epoch);
          if (change) vivant = true;
        }
      }
    }
    for (const { id, entry } of (groupe ? [] : candidates)) {
      if (!_postLikeRefreshRunning || navigator.onLine === false || identity !== _postLikeIdentity() || epoch !== _postLikeRefreshEpoch || !_postLikeVisibleIds().includes(id)) break;
      if (entry.pending) continue;
      const version = entry.version;
      entry.checkedAt = Date.now(); // rotation, même sur erreur : pas de famine des autres cartes
      window._postLikeRefreshStats.reads++;
      let result;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        let query = supa.from("post_likes").select("post_id", { count: "exact", head: true }).eq("post_id", id);
        if (typeof query.abortSignal === "function") query = query.abortSignal(controller.signal);
        result = await query;
      } catch (e) { result = { error: e }; }
      finally { clearTimeout(timeout); }
      // Un zéro est un résultat ; NULL, un refus ou une réponse périmée n'en est pas un.
      if (!result || result.error || !Number.isSafeInteger(result.count) || result.count < 0) {
        window._postLikeRefreshStats.errors++;
        vivant = true; // une erreur n'est pas une absence de changement
        echoues++;
        // Lot 4 du 2026-11-15 : une lecture en échec arrête le tour — sous panne,
        // relire les deux autres cartes tout de suite, c'est trois échecs au lieu d'un.
        break;
      }
      lus++;
      if (_postLikeAppliquerCompte(id, entry, version, result.count, identity, epoch)) vivant = true;
    }
    // Le pas du PROCHAIN créneau se décide sur ce que ce tour a vu ; le
    // rendez-vous posé en tête de tour est recalé avec le même jitter. Un
    // réveil arrivé pendant le tour (mon like, retour au premier plan) compte
    // comme du vivant : la règle « mon action rend la cadence vive » tient
    // aussi quand elle tombe au milieu d'un tour.
    if (_postLikeReveilDemande) { vivant = true; _postLikeReveilDemande = false; }
    _postLikeRefreshPas = compteursProchainPas(_postLikeRefreshPas, vivant);
    window._postLikeRefreshStats.pasMs = _postLikeRefreshPas;
    if (!vivant) window._postLikeRefreshStats.cyclesCalmes++;
    // ⚠️ LOT 4 DU 2026-11-15 (capacité) : SOUS PANNE, LE TOUR SUIVANT RECULE.
    // Le PAS reste vif (une panne n'est pas un calme : au retour, on relit vite),
    // mais un tour sans aucune lecture réussie espace le suivant de
    // `reculSurErreur` (app-02) — ×2 par tour en échec d'affilée, gigue ±20 %,
    // plafond 10 min — au lieu de marteler à 15 s une base qui répond 503.
    if (echoues) _postLikeRefreshEchecs++;
    else if (lus) _postLikeRefreshEchecs = 0;
    window._postLikeRefreshStats.echecsConsecutifs = _postLikeRefreshEchecs;
    _postLikeRefreshNextAt = debutTour + (_postLikeRefreshEchecs
      ? delaiDeleste(reculSurErreur(POST_LIKE_REFRESH_MS, _postLikeRefreshEchecs, Math.random()))
      : delaiDeleste(_postLikeRefreshPas) + jitter);
  } finally {
    _postLikeRefreshBusy = false;
    if (_postLikeRefreshRunning && !document.hidden) {
      const delay = Math.max(200, _postLikeRefreshNextAt - Date.now(), queried || attendreFraicheur ? 0 : delaiDeleste(POST_LIKE_REFRESH_MS));
      _postLikeRefreshDueAt = Date.now() + delay;
      _postLikeRefreshTimer = setTimeout(_postLikeRefreshTour, delay);
    }
  }
}
function startPostLikeRefresh() {
  if (_postLikeRefreshRunning) { _postLikeRefreshWake(); return; }
  _postLikeRefreshRunning = true;
  _postLikeRefreshEpoch++;
  if (!_postLikeRefreshObserver) {
    _postLikeRefreshObserver = new MutationObserver(_postLikeRefreshWake);
    _postLikeRefreshObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    document.addEventListener("scroll", _postLikeRefreshWake, { capture: true, passive: true });
    document.addEventListener("visibilitychange", _postLikeRefreshReprise);
    window.addEventListener("pageshow", _postLikeRefreshReprise);
    window.addEventListener("resize", _postLikeRefreshWake, { passive: true });
    // ⚠️ LA FIN D'UNE RÉVÉLATION CHANGE LA VISIBILITÉ SANS MUTER LE DOM
    // (2026-11-09). `#postDetailPage` entre par `fadeIn` (opacité 0 → 1, 200 ms) :
    // le tour réveillé par son ouverture le jugeait invisible, puis attendait le
    // créneau suivant (15 s) — rien ne le réveillait à la fin de l'animation.
    // Ça ne se voyait pas : la boucle MutationObserver ↔ setTimeout(0) du
    // composer (ui-v6, ~470 réveils/s) relançait un tour toutes les 200 ms. Elle
    // est corrigée ; la fin d'animation ou de transition réveille désormais
    // elle-même (verrou : capacite-likes-visibles, « détail, profil et Bobines »).
    document.addEventListener("animationend", _postLikeRefreshWake, { capture: true, passive: true });
    document.addEventListener("transitionend", _postLikeRefreshWake, { capture: true, passive: true });
    window.addEventListener("online", _postLikeRefreshReprise);
  }
  _postLikeRefreshWake();
}
// Reprise au premier geste après le repos : un tour tout de suite, cadence vive
// — sauf sous recul d'erreur (D14-01) : une base en panne n'est pas relancée.
let _postLikeRefreshSuspendu = false;
function _postLikeRefreshReprendre() {
  if (!_postLikeRefreshSuspendu) return;
  _postLikeRefreshSuspendu = false;
  if (!_postLikeRefreshRunning) return;
  _postLikeRefreshPas = POST_LIKE_REFRESH_MS;
  window._postLikeRefreshStats.pasMs = _postLikeRefreshPas;
  if (!_postLikeRefreshEchecs) _postLikeRefreshNextAt = Date.now();
  clearTimeout(_postLikeRefreshTimer);
  _postLikeRefreshTimer = null;
  _postLikeRefreshWake();
}
window.addEventListener("passio:activite-reprise", _postLikeRefreshReprendre);

function stopPostLikeRefresh() {
  _postLikeRefreshSuspendu = false;
  _postLikeRefreshRunning = false;
  _postLikeRefreshEpoch++;
  clearTimeout(_postLikeRefreshTimer);
  _postLikeRefreshTimer = null;
}

// Micro-interactions de like (façon Instagram/Facebook).
// Petit « pop » du bouton au like.
function _likePop(el) {
  if (!el) return;
  try { el.classList.remove("like-pop"); void el.offsetWidth; el.classList.add("like-pop"); } catch (e) {}
  setTimeout(function () { try { el.classList.remove("like-pop"); } catch (e) {} }, 360);
}
// Gros cœur qui « éclot » au centre d'un conteneur média (double-tap pour liker).
function _heartBurst(container) {
  if (!container) return;
  try {
    if (getComputedStyle(container).position === "static") container.style.position = "relative";
    var h = document.createElement("div");
    h.className = "heart-burst"; h.textContent = "❤️";
    container.appendChild(h);
    setTimeout(function () { try { h.remove(); } catch (e) {} }, 860);
  } catch (e) {}
}
// Double-tap sur le média d'un post (vue détail) = LIKE (jamais unlike, comme IG)
// + éclosion du cœur. Met à jour le bouton ❤️ en place avec un pop.
function _dblLikeDetail(postId, ev) {
  var cont = ev && (ev.currentTarget || ev.target);
  _heartBurst(cont && cont.classList && cont.classList.contains("dbl-like") ? cont : (cont && cont.closest ? cont.closest(".dbl-like") : cont));
  if (!(state.user.likedPosts || []).includes(postId)) {
    var btn = document.querySelector("#postDetailContent .post-actions .post-action");
    if (typeof likePostDetail === "function") likePostDetail(postId, btn);
    _likePop(btn);
  }
}

// Repeint TOUS les boutons ❤️ d'un post, RETROUVÉS dans le DOM au moment de
// l'appel — jamais via une référence mémorisée. ⚠️ Ne JAMAIS garder un nœud à
// travers un `await` : entre le clic et la réponse serveur, le fil peut être
// reconstruit (post reçu en realtime, retour sur l'écran) ; le bouton d'origine
// est alors détaché et le repeindre revient à peindre un fantôme, invisible pour
// l'utilisateur. Renvoie le nombre de boutons effectivement repeints.
function _paintPostLike(id, liked, count, el, pop) {
  var done = [];
  function paint(n) {
    if (!n || done.indexOf(n) > -1) return;
    done.push(n);
    peindreLikePost(n, liked, count);
    if (liked && pop) _likePop(n);
  }
  // Fil et toute surface qui rend une carte de post.
  document.querySelectorAll('[data-postid="' + id + '"] [data-action="like"]').forEach(paint);
  // Cartes carnet CDV, viewer de carnet… (le même post peut être visible sur
  // plusieurs surfaces à la fois).
  document.querySelectorAll('[data-postlike="' + id + '"]').forEach(paint);
  // Vue détail : son ❤️ ne porte aucun attribut, mais sa barre d'actions contient
  // la pastille data-postchip et le like en est la PREMIÈRE action (même
  // convention que _dblLikeDetail). Garde : on ne repeint que si le contenu a
  // bien la forme d'un compteur de like.
  document.querySelectorAll('[data-postchip="' + id + '"]').forEach(function (chip) {
    var bar = chip.closest ? chip.closest(".post-actions") : null;
    var first = bar ? bar.querySelector(".post-action") : null;
    // LOT-8 (FIL-C02) : le j'aime n'a plus d'emoji ; il se reconnaît à
    // `aria-pressed`, que seul lui porte dans la barre.
    if (first && first.hasAttribute("aria-pressed")) paint(first);
  });
  if (el && el.isConnected) paint(el);
  // Bobines : structure différente (icône + label séparé), pas de innerHTML.
  document.querySelectorAll('[data-reellike="' + id + '"]').forEach(function (n) {
    n.classList.toggle("liked", liked);
    var lab = n.querySelector(".reel-action-label");
    if (lab) lab.textContent = count;
    done.push(n);
  });
  // Ligne « Aimé par … » sous la barre (app-02) : même nombre, même état.
  if (typeof peindreAimePar === "function") peindreAimePar(id, liked, count);
  return done.length;
}

// ═══ « J'AIME » — QUI A AIMÉ UNE PUBLICATION (2026-12-03) ═══════════════════
// Ouvert par la ligne « Aimé par … » (`contenuAimePar`, app-02), comme Instagram :
// avatar, nom (vers le profil), bouton Suivre ; moi d'abord, puis les comptes que
// je suis, puis les autres. Lecture `post_likes` par PAGES (clé `user_id`, ordre
// stable), jamais la table entière : une publication à 3 000 j'aime ne télécharge
// pas 3 000 lignes à l'ouverture. Aucune migration : la RLS de lecture
// (« Lecture selon visibilite du post ») laisse déjà voir les j'aime d'une
// publication à qui peut voir la publication — ni plus, ni moins.
// Rendu DOM seulement : nom et photo d'un AUTRE compte passent par textContent
// et `_storyAvatarEl` (app-08), jamais par un `onclick` inline (règle MSG-02).
var LIKERS_PAGE = 50;
var _likersJeton = 0;
function openPostLikers(postId) {
  // La publication peut n'être que dans `window._feedExtraPosts` (tout juste
  // publiée, reçue en direct) : la liste se lit sur son identifiant, on ne sort
  // pas — sinon « Aimé par N » serait un bouton mort.
  if (!postId) return;
  var post = findPostAnywhere(postId)
    || (window._feedExtraPosts || []).find(function (x) { return x && x.id === postId; }) || {};
  var jeton = ++_likersJeton;
  openModal('<div class="modal-handle"></div><div class="modal-title">J\'aime</div>'
    + '<div id="likersListe" class="story-com-list likers-liste" aria-live="polite"><div class="story-com-vide">Chargement…</div></div>'
    + '<button type="button" class="btn secondary block" id="likersPlus" hidden>Voir plus</button>');
  var liste = document.getElementById("likersListe");
  var plus = document.getElementById("likersPlus");
  if (!liste) return;
  var moi = (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : "";
  var ids = [];          // ordre d'affichage
  var profs = {};
  var decalage = 0;      // lignes LUES (bloqués compris), pour la page suivante
  var noms = {};
  var actif = function () { return jeton === _likersJeton && document.body.contains(liste); };
  try { if (window.tel && tel.action) tel.action("post_likers_ouverts", { n: Number(post.likes) || 0 }); } catch (_t) {}

  liste.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest(".likers-suivre") : null;
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    var uid = b.getAttribute("data-follow-uid") || "";
    if (uid && typeof toggleFollowUser === "function") toggleFollowUser(uid, noms[uid] || "ce compte");
  });

  var rang = function (id) {
    if (id === moi) return 0;
    return (typeof etatSuivi === "function" && etatSuivi(id) === "suivi") ? 1 : 2;
  };
  var peindre = function () {
    if (!actif()) return;
    liste.innerHTML = "";
    if (!ids.length) {
      var vide = document.createElement("div");
      vide.className = "story-com-vide";
      vide.textContent = "Personne n'a encore aimé cette publication.";
      liste.appendChild(vide);
      return;
    }
    ids.slice().sort(function (a, b) { return rang(a) - rang(b); }).forEach(function (id) {
      var droite = null;
      var pr = _storyProfilAffiche(id, profs);
      noms[id] = pr.nom;
      if (id !== moi && !(typeof estPersonneExemple === "function" && estPersonneExemple(id))) {
        // Mêmes attributs que les autres surfaces de suivi (`attrsBoutonSuivi` :
        // aria-pressed, infobulle, état d'attente) ; aucun `onclick` (MSG-02).
        var boite = document.createElement("span");
        boite.innerHTML = '<button type="button" class="btn ghost likers-suivre" data-follow-uid="' + escapeHtml(id) + '"'
          + attrsBoutonSuivi(id) + '>' + escapeHtml(libelleBoutonSuivi(id)) + '</button>';
        droite = boite.firstChild;
      }
      // Ligne construite ici et non par `_storyLigneProfil` : celle-là ferme AUSSI
      // le lecteur de stories (repeint des stories, historique) au toucher du nom.
      var ligne = document.createElement("div");
      ligne.className = "story-feuille-ligne likers-ligne";
      ligne.appendChild(_storyAvatarEl(pr));
      var nomEl = document.createElement("button");
      nomEl.type = "button";
      nomEl.className = "story-feuille-nom";
      nomEl.textContent = pr.nom;
      nomEl.addEventListener("click", function () { try { closeModal(); openUserProfile(id); } catch (e) {} });
      ligne.appendChild(nomEl);
      if (droite) ligne.appendChild(droite);
      liste.appendChild(ligne);
    });
  };
  var echec = function (msg) {
    if (!actif()) return;
    if (!ids.length) {
      liste.innerHTML = "";
      var v = document.createElement("div");
      v.className = "story-com-vide";
      v.textContent = msg;
      liste.appendChild(v);
    } else { try { toast(msg); } catch (_) {} }
  };
  var lot = async function () {
    if (typeof supa === "undefined" || !supa) { echec("Liste indisponible pour le moment."); return; }
    if (plus) plus.disabled = true;
    var r;
    try {
      // LIKERS_PAGE + 1 lignes demandées : la dernière prouve qu'il en reste.
      r = await supa.from("post_likes").select("user_id").eq("post_id", String(postId))
        .order("user_id", { ascending: true }).range(decalage, decalage + LIKERS_PAGE);
    } catch (e) { r = { error: e }; }
    if (!actif()) return;
    if (plus) plus.disabled = false;
    if (!r || r.error) {
      try { diagLog("post_likers: " + ((r && r.error && r.error.message) || "?")); } catch (_) {}
      echec("Impossible de charger les j'aime — vérifie ta connexion.");
      return;
    }
    var lignes = r.data || [];
    var encore = lignes.length > LIKERS_PAGE;
    lignes = lignes.slice(0, LIKERS_PAGE);
    decalage += lignes.length;
    var neufs = [];
    lignes.forEach(function (l) {
      var id = l && l.user_id ? String(l.user_id) : "";
      if (!id || ids.indexOf(id) > -1 || (typeof isBlocked === "function" && isBlocked(id))) return;
      ids.push(id); neufs.push(id);
    });
    if (plus) plus.hidden = !encore;
    peindre();
    if (neufs.length && typeof _resolveProfilesByIds === "function") {
      try {
        var p = await _resolveProfilesByIds(neufs);
        if (!actif()) return;
        Object.keys(p || {}).forEach(function (k) { profs[k] = p[k]; });
        peindre();
      } catch (_) {}
    }
  };
  if (plus) plus.addEventListener("click", function () { lot(); });
  lot();
}

// Applique (ou révoque) MON like dans l'état local. Isolé de l'écriture réseau :
// l'annulation rejoue exactement l'inverse, en delta (et non par restauration
// d'un instantané, qui écraserait un like reçu d'autrui entre-temps).
// ⚠️ post.liked ET state.user.likedPosts doivent rester en phase : le fil rend
// depuis likedPosts, patchPostLikeDom (echo realtime) depuis post.liked.
function _applyLikeLocally(id, liked) {
  var post = findPostAnywhere(id);
  var list = state.user.likedPosts || (state.user.likedPosts = []);
  var at = list.indexOf(id);
  if (liked && at === -1) list.push(id);
  if (!liked && at > -1) list.splice(at, 1);
  // ⚠️ TOUTES les copies, pas seulement celle que findPostAnywhere renvoie. Un post
  // publié existe à la fois dans userPosts et dans supabasePosts ; le fil affiche
  // la copie SERVEUR alors que findPostAnywhere rend la copie LOCALE. On incrémentait
  // donc un compteur invisible : le cœur passait rouge, le nombre ne bougeait pas.
  var copies = _postLikeCopies(id);
  copies.forEach(function (p) {
    p.liked = liked;
    p.likes = Math.max(0, (p.likes || 0) + (liked ? 1 : -1));
  });
  saveState();
  return post;
}

// Écrit MON like en base, dans le sens VOULU par l'utilisateur. Renvoie { ok, error }.
//
// ⚠️ Remplace l'ancien supaToggleLike (app-08, supprimé), qui relisait post_likes pour
// DÉDUIRE le sens de l'écriture : dès que l'état local et la base divergeaient
// (like perdu hors-ligne, action faite depuis un autre appareil), le clic écrivait
// l'INVERSE de ce que l'utilisateur voyait — sans la moindre erreur. Et comme le
// hook fetch tague la PREMIÈRE requête du flow, le centre de pilotage affichait
// « écriture serveur confirmée » alors que c'était la LECTURE qui était taguée.
// Ici : une seule requête, l'écriture, et la confirmation est explicite.
//
// Deuxième correctif : le SDK Supabase ne LÈVE PAS sur un refus RLS, il renvoie
// { error }. Sans lire ce champ, un ❤️ rejeté restait allumé jusqu'au prochain
// chargement, où il disparaissait sans explication.
//
// Idempotent : post_likes a pour clé primaire (post_id, user_id) → ré-aimer un
// post déjà aimé renvoie 23505, l'état voulu est atteint, c'est un succès ; un
// delete qui ne touche aucune ligne l'est aussi.
async function supaSetPostLike(postId, want, cid) {
  var out = { ok: false, error: null };
  try {
    if (typeof supa === "undefined" || !supa || typeof MY_UID === "undefined" || !MY_UID) {
      out.error = { message: "session absente" };
    } else if (want) {
      var ins = await supa.from("post_likes").insert({ post_id: postId, user_id: MY_UID });
      var dup = ins && ins.error && String(ins.error.code) === "23505";
      out = { ok: !!(!ins || !ins.error || dup), error: (ins && ins.error) || null };
    } else {
      // ⚠️ « Zéro ligne supprimée » n'est un succès idempotent que si la ligne était
      // DÉJÀ absente. Sous RLS, ça peut aussi vouloir dire « ligne présente mais
      // invisible à la policy DELETE » : le like restait alors en base et
      // réapparaissait au rechargement, sans que rien ne l'ait signalé. On demande
      // donc les lignes supprimées et on vérifie qu'il n'en restait pas une.
      var del = await supa.from("post_likes").delete()
        .eq("post_id", postId).eq("user_id", MY_UID).select("post_id");
      if (del && del.error) {
        out = { ok: false, error: del.error };
      } else if (del && Array.isArray(del.data) && del.data.length === 0) {
        // Rien supprimé : la ligne existait-elle ? Si oui, la policy l'a filtrée.
        var chk = await supa.from("post_likes").select("post_id")
          .eq("post_id", postId).eq("user_id", MY_UID).maybeSingle();
        var restante = !!(chk && chk.data);
        out = restante
          ? { ok: false, error: { message: "like non retiré (policy DELETE)" } }
          : { ok: true, error: null };
      } else {
        out = { ok: true, error: null };
      }
    }
  } catch (e) { out = { ok: false, error: e }; }
  // Confirmation EXPLICITE de l'enregistrement pour le traçage : le contrat ne
  // peut plus prendre une lecture (ni une notification) pour une écriture.
  try {
    if (window.tel && cid) {
      tel.step(cid, "saved", out.ok ? "ok" : "error",
        out.ok ? null : { detail: String((out.error && out.error.message) || out.error || "").slice(0, 120) });
      tel.flowEnd(cid, out.ok ? "ok" : "error");
    }
  } catch (e) {}
  return out;
}

function likePost(id, skipRender = false, el = null) {
  // Mode invité (première visite) : cette action engage le compte. Le gate
  // EXPLIQUE l'action puis propose la création de compte ; il ne rejoue jamais
  // l'action après coup. Rend `true` — donc inerte — hors mode invité.
  if (window.requireAuthentication && !requireAuthentication("aimer")) return;
  const post = findPostAnywhere(id);
  // Clics sans effet : ils étaient avalés en silence — l'utilisateur voyait un
  // bouton qui ne réagit pas, et le centre de pilotage ne voyait RIEN (pas même
  // un « clic mort », puisqu'on sortait avant d'ouvrir la chaîne de validation).
  if (!post) {
    try { window.tel && tel.action("like_ignored", { postId: id, reason: "post_introuvable" }); } catch (e) {}
    toast("Ce contenu n'est plus disponible.");
    return;
  }
  // Le délai anti-double-clic appartient au lecteur, comme le verdict de l'écriture.
  const pendingKey = _postLikeIdentity() + ":" + id;
  if (_likePending.has(pendingKey)) {
    try { window.tel && tel.action("like_ignored", { postId: id, reason: "anti_double_clic" }); } catch (e) {}
    return;
  }
  _likePending.add(pendingKey);
  setTimeout(() => _likePending.delete(pendingKey), 800);

  // FIL-C03 : l'état VU à l'écran (une copie serveur « aimé » compte), sinon un
  // toucher sur un cœur rouge renvoyait un second j'aime.
  const liked = typeof postAimeParMoi === "function" ? postAimeParMoi(post) : state.user.likedPosts.includes(id);
  const want = !liked;                       // état VOULU par l'utilisateur
  // Pas d'écriture serveur pour le contenu de DÉMO : ses identifiants (p48,
  // pac_yoga, reel_seed_*) n'existent dans aucune table, la ligne écrite n'est
  // donc jamais recomptée nulle part — 28 des 66 likes de la prod étaient de ces
  // orphelins (le like partait en base et disparaissait au rechargement). Les
  // posts locaux non encore synchronisés gardent leur écriture : la publication
  // conserve l'identifiant local, la ligne redevient valide une fois le post
  // envoyé. Ouvrir une chaîne de validation pour un post de démo produirait en
  // plus un faux « clic mort » au pilotage.
  const isDemoPost = !post.fromSupabase && (state.seed.posts || []).some(p => p.id === id);
  const willWrite = typeof supa !== "undefined" && supa
    && typeof MY_UID !== "undefined" && MY_UID && !isDemoPost;

  try { window.tel && tel.action(want ? "like_post" : "unlike_post", { postId: id }); } catch (e) {}
  var _cid = null;
  if (willWrite) {
    try { if (window.tel && tel.flowStart) _cid = tel.flowStart(want ? "like_post" : "unlike_post", { postId: id }); } catch (e) {}
  }

  // Mise à jour optimiste : l'affichage ne dépend JAMAIS du réseau.
  const refreshMutation = willWrite ? _postLikeMutationBegin(id) : null;
  _applyLikeLocally(id, want);
  if (want) {
    try { supaTrack("like_post", { passion: post.passion }); } catch(_) {}
  }
  // Repeint en place plutôt que reconstruire le fil (perte de scroll, panels
  // ouverts, saisies en cours). Repli sur renderFeed() si aucun bouton n'a été
  // trouvé dans le DOM.
  const painted = _paintPostLike(id, want, post.likes || 0, el, true);
  if (!painted && !skipRender) renderFeed();

  if (!willWrite) return;

  // Écriture serveur : on envoie l'INTENTION, on ne la re-déduit pas de la base.
  // Deux intentions espacées de >800 ms restent possibles pendant un réseau
  // lent. On conserve leur ordre en base et n'annule jamais une intention plus
  // récente en recevant l'échec de l'ancienne.
  const write = Promise.resolve(refreshMutation.entry.writeTail).catch(function () {}).then(function () {
    if (refreshMutation.identity !== _postLikeIdentity()) return { ok: false };
    return supaSetPostLike(id, want, _cid);
  });
  refreshMutation.entry.writeTail = write;
  write.catch(function (error) { return { ok: false, error }; }).then(function (res) {
    if (refreshMutation.identity !== _postLikeIdentity()
        || _postLikeRefreshEntries.get(id) !== refreshMutation.entry) return;
    if (res && res.ok) refreshMutation.entry.confirmedLiked = want;
    if (refreshMutation.intent !== refreshMutation.entry.intent) return;
    if (res && res.ok) {
      if (want && post.fromSupabase && post.authorId && post.authorId !== MY_UID) {
        supaInsertNotif(post.authorId, "like", id, "a aimé ton post");
      }
      return;
    }
    // Échec RÉEL de l'écriture → on annule l'affichage optimiste. Laisser un ❤️
    // qui n'existe pas en base, c'est le faire disparaître au prochain
    // chargement, sans que personne ne comprenne pourquoi.
    const confirmed = refreshMutation.entry.confirmedLiked;
    const p2 = (state.user.likedPosts || []).includes(id) === confirmed
      ? findPostAnywhere(id) : _applyLikeLocally(id, confirmed);
    _paintPostLike(id, confirmed, p2 ? (p2.likes || 0) : 0, null, false);
    toast(want ? "Ton j'aime n'a pas pu être enregistré." : "Le retrait du j'aime n'a pas pu être enregistré.");
  }).finally(function () { _postLikeMutationEnd(id, refreshMutation); });
}

// ===== DOC VIEWER — SUPPRIMÉ (ADR-009) =====
// Les deux documents « Passia expliqué » et la visionneuse qui les affichait ne
// s'ouvraient que depuis l'onglet Crypto du Wallet, lui-même retiré. Ils
// décrivaient un système qui n'existe plus.

// ══════════════════════════════════════════════════════════════════════════
// CARNET DE VOYAGE — FONCTIONNALITÉ RETIRÉE (refonte multi-passion, §6)
// ──────────────────────────────────────────────────────────────────────────
// Tout le moteur « Carnet de voyage » vivait ici, de la ligne 366 à la fin du
// fichier : éditeur de carnet, viewer plein écran, CDV Live et ses étapes,
// commentaires et réactions d'étape, « Mes lieux », passeport de voyage,
// statistiques, géocodage, liens profonds `#cdv-live-<id>` et `#carnet-<id>`.
// Environ 4 500 lignes, retirées d'un bloc — leur seule porte d'entrée était
// l'écran CDV, lui-même supprimé.
//
// ⚠️ AUCUNE DONNÉE N'EST DÉTRUITE, et c'est délibéré : les carnets déjà écrits
// restent dans `localStorage["passio_cdv_lives"]`, dans les publications de
// type `vlog` (locales comme distantes) et dans les tables `cdv_*` de la base.
// Aucune migration destructive n'accompagne ce retrait ; si la fonctionnalité
// revient, elle retrouvera ce qui a été produit.
//
// ⚠️ CE QUI RESTE, et pourquoi. `_kmBetween` (distance entre deux points) est
// gardée ci-dessous : `app-07` s'en sert pour trier les activités IRL par
// proximité. Elle n'a rien de spécifique au voyage — c'est de la géométrie.
// La retirer avec le reste aurait cassé le tri « le plus proche » de l'écran
// Rencontrer, sans qu'aucune erreur ne le dise (l'appel est gardé par un
// `typeof`, donc la distance serait simplement retombée à 0 partout).
// ══════════════════════════════════════════════════════════════════════════

function _kmBetween(a, b) {
  if (!a || !b) return 0;
  var R = 6371, rad = Math.PI / 180;
  var dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  var la1 = a[0] * rad, la2 = b[0] * rad;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(la1) * Math.cos(la2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
