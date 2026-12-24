// ---- NOTIFICATIONS SUPABASE ----
// Emoji d'une notif dérivé de son `kind` (pas de jointure profiles : voir
// supaLoadNotifications).
function _notifEmoji(kind) {
  return ({ like: "❤️", comment: "💬", follow: "➕", follow_request: "🔒", message: "✉️", mention: "📣", reaction: "😊", event_join: "🤝", event_comment: "💬", event_update: "📝", event_cancelled: "🚫", event_reminder: "⏰", event_invite: "💌", event_feedback: "⭐", live_video: "🔴", cdv_live_step: "📍", moderation: "🛡️" })[kind] || "✨";
}

async function supaLoadNotifications() {
  if (!_compteAuthReel()) return [];   // lecture « de moi » : voir supaLoadMyConversations
  try {
    // ⚠️ NE PAS faire `.select("*, profiles!from_id(...)")` : `notifications.from_id`
    // est une simple colonne TEXT SANS FK vers profiles (cf. supabase_tables.sql)
    // → PostgREST renvoie 400 sur l'embed et la requête échoue toujours en prod.
    // (Bug constaté le 2026-06-17 par le test 2 comptes : 0 notif chargée.) On
    // dérive l'emoji du kind ; le nom de l'émetteur est déjà dans `content`.
    // ⚠️ DEUX LECTURES (2026-12-21) : chaque message prévient désormais, et une
    // discussion bavarde remplissait seule les 30 lignes lues — j'aime, abonnements
    // et rappels n'arrivaient plus jusqu'à la cloche. Les messages se lisent à part.
    const lire = (messages) => {
      let q = supa.from("notifications").select("*").eq("user_id", MY_UID);
      q = messages ? q.eq("kind", "message") : q.neq("kind", "message");
      return q.order("created_at", { ascending: false }).limit(messages ? 40 : 30);
    };
    const [autres, messages] = await Promise.all([lire(false), lire(true)]);
    // UNE des deux en échec = rien de lu : `mergeSupaNotifs` remplace les lignes du
    // serveur par ce qu'on lui rend — une moitié ferait disparaître l'autre de la cloche.
    const error = (autres && autres.error) || (messages && messages.error) || null;
    if (error) { console.warn("supaLoadNotifications:", error.message); return []; }
    const data = ((autres && autres.data) || []).concat((messages && messages.data) || []);
    return (data || []).map(r => ({
      id: r.id, kind: r.kind, fromId: r.from_id, refId: r.ref_id,
      text: r.content || "",
      emoji: _notifEmoji(r.kind),
      createdAt: supaTs(r.created_at),
      unread: !r.seen,
      fromSupabase: true,
    }));
  } catch(e) { return []; }
}

// ── Pagination du feed : rendre 20 de plus, et recharger une page serveur si besoin
window._feedRenderLimit = 20;
window._feedExtraPosts = [];

// Insère un post reçu en TEMPS RÉEL. Renvoie true s'il a été ajouté.
// ⚠️ PLUS AUCUN APPELANT TEMPS RÉEL DEPUIS LE 2026-11-09 (« 📴 ») : la liaison
// `posts` INSERT est retirée, les publications arrivent par le filet du fil.
// Gardée comme la porte d'insertion qui SURVIT au rafraîchissement du filet
// (les suites du fil s'en servent pour poser une publication), et pour un
// direct ciblé futur ; elle ne doit pas redevenir un abonnement à TOUS.
//
// Il ne suffit PAS de l'ajouter à `state.supabasePosts` : `startFeedRefreshLoop`
// fait `state.supabasePosts = posts.concat(extra)`, où `posts` est un instantané
// serveur pris AVANT l'arrivée du post et `extra` ne contient que
// `_feedExtraPosts`. Un post arrivé pendant qu'une requête était en vol était
// donc écrasé par la réponse de cette requête : il s'affichait, puis s'effaçait
// jusqu'au cycle suivant. Auto-réparant, donc jamais signalé comme une perte —
// mais visible, et exactement le scintillement qui fait douter de l'app.
//
// `_feedExtraPosts` est fait pour survivre à cet écrasement (il protégeait déjà
// les pages de pagination) et il est dédupliqué par id à chaque rafraîchissement,
// donc l'y ajouter ne peut pas créer de doublon.
//
// ⚠️ Cette fonction existe pour être TESTABLE : tant que la logique vivait dans
// le callback `postgres_changes`, un test ne pouvait que la recopier — et un test
// qui recopie le code qu'il vérifie ne garde rien.
function feedAddRealtimePost(newPost) {
  if (!newPost || !newPost.id) return false;
  // 🪦 Un post supprimé ici ne doit pas rentrer par le temps réel — et surtout
  // pas dans `_feedExtraPosts`, qui est précisément fait pour SURVIVRE aux
  // rafraîchissements : une entrée que le serveur ne renvoie plus y serait
  // réinjectée à chaque cycle, indéfiniment.
  if (typeof postSupprime === "function" && postSupprime(newPost.id)) return false;
  try {
    state.supabasePosts = state.supabasePosts || [];
    if (state.supabasePosts.find(function (p) { return p.id === newPost.id; })) return false;
    state.supabasePosts.unshift(newPost);
    window._feedExtraPosts = (window._feedExtraPosts || []).concat([newPost]);
    return true;
  } catch (e) { return false; }
}
window.feedAddRealtimePost = feedAddRealtimePost;
// Va chercher la page serveur SUIVANTE du fil et l'ajoute au stock. Extraite de
// `loadMoreFeedPosts` le 2026-11-01 pour être partagée avec
// `completerFilAvecLeReel` — le corps est inchangé. Rend le nombre de
// publications NOUVELLES ajoutées.
async function _chargerPageServeurSuivante(loadedCount) {
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  const cacheGeneration = _profileCacheGeneration, generation = _feedRefreshGeneration;
  let ajoutees = 0;
  // Une tête modifiée peut faire repasser sur une page déjà en mémoire.
  // Traverser au plus trois pages sans nouveauté par geste : pas de clic
  // perdu sur un doublon, et pas de balayage sans borne des données.
  for (let tentative = 0; tentative < 3; tentative++) {
    const pagination = _feedPagination && _feedPagination.owner === owner ? _feedPagination : null;
    const stockAvant = (state.supabasePosts || []).slice();
    const more = await supaLoadPosts(pagination ? pagination.offset : loadedCount, null,
      { generation, ...(pagination && pagination.cursor ? { cursor: pagination.cursor } : {}) });
    if (owner !== (typeof MY_UID !== "undefined" ? MY_UID : null)
        || cacheGeneration !== _profileCacheGeneration || generation !== _feedRefreshGeneration) break;
    const known = new Set((state.supabasePosts || []).map(p => p.id));
    const fresh = more.filter(p => !known.has(p.id));
    // Protéger aussi la queue de l'ancienne première page : elle peut
    // sortir des 20 lignes de tête au prochain rafraîchissement.
    const extras = new Map((window._feedExtraPosts || []).map(p => [p.id, p]));
    stockAvant.concat(fresh).forEach(p => extras.set(p.id, p));
    window._feedExtraPosts = Array.from(extras.values());
    state.supabasePosts = (state.supabasePosts || []).concat(fresh);
    ajoutees += fresh.length;
    if (fresh.length || !window._feedServerMayHaveMore || _feedPagination === pagination) break;
  }
  return ajoutees;
}

async function loadMoreFeedPosts() {
  // ⚠️ UN GESTE EXPLICITE N'EST JAMAIS PERDU DERRIÈRE UN CHARGEMENT AUTOMATIQUE
  // (2026-11-01). `completerFilAvecLeReel` partage `_feedPageLoading` : sans
  // cette attente, un « Charger plus » (ou la sentinelle) tombant pendant sa
  // lecture sortait ici sans rien faire. On attend qu'elle finisse, puis le
  // geste suit son cours — deux lectures ne courent jamais en même temps.
  if (_filReelEnVol) { try { await _filReelEnVol; } catch (e) {} }
  if (window._feedPageLoading) return;
  window._feedPageLoading = true;
  const btn = document.getElementById("feedLoadMoreBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Chargement…"; }
  window._feedRenderLimit = (window._feedRenderLimit || 20) + 20;
  try {
    const loadedCount = (state.supabasePosts || []).length;
    // Si on approche de la fin du stock local et que le serveur peut avoir plus → page suivante
    if (window._feedServerMayHaveMore && window._feedRenderLimit >= loadedCount - 10) {
      await _chargerPageServeurSuivante(loadedCount);
    }
  } catch (e) { console.warn("loadMoreFeedPosts:", e); }
  finally { window._feedPageLoading = false; }
  renderFeed();
}

// ── LE RÉEL AVANT LES EXEMPLES : compléter la fenêtre (2026-11-01) ──────────
// `renderFeed` l'appelle quand des EXEMPLES sont peints alors que le serveur a
// peut-être encore des publications réelles plus anciennes. Sans ce geste,
// celles-ci n'arrivaient qu'au bas de la fenêtre (sentinelle du fenêtrage, ou
// bouton « Charger plus ») : après une vingtaine d'exemples, et insérées
// au-dessus de ce qu'on était en train de lire — le contraire exact de « les
// vrais utilisateurs toujours en haut ».
//
// ⚠️ BORNÉ, et c'est ce qui le rend acceptable : `FIL_REEL_PAGES_MAX` pages
// par compte et par session, une seule lecture en vol (`_feedPageLoading`,
// partagé avec « Charger plus »). Sans borne, un compte dont les passions ne
// croisent AUCUNE publication réelle balaierait toute la table, page après
// page, à chaque rendu. La fenêtre (`_feedRenderLimit`) n'est PAS élargie :
// on remplit le stock, on ne peint pas plus de cartes.
// ⚠️ Un échec se JOURNALISE (diagLog) et se tait : le fil reste peint tel quel,
// les exemples font ce pour quoi ils sont là.
const FIL_REEL_PAGES_MAX = 3;
let _filReelPages = { owner: null, n: 0 };
// La lecture automatique EN VOL, attendue par `loadMoreFeedPosts` (cf. son en-tête).
let _filReelEnVol = null;
async function completerFilAvecLeReel() {
  if (window._feedPageLoading || !window._feedServerMayHaveMore) return false;
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  if (_filReelPages.owner !== owner) _filReelPages = { owner: owner, n: 0 };
  if (_filReelPages.n >= FIL_REEL_PAGES_MAX) return false;
  _filReelPages.n++;
  // ⚠️ Le verrou est posé dans la partie SYNCHRONE : entre ce retour et la
  // première lecture, aucun autre chargement ne peut s'intercaler.
  window._feedPageLoading = true;
  const tache = (async function () {
    try {
      return await _chargerPageServeurSuivante((state.supabasePosts || []).length);
    } catch (e) {
      try { diagLog("fil_reel_avant_exemples: " + (e && e.message ? e.message : e)); } catch (_) {}
      return 0;
    } finally { window._feedPageLoading = false; }
  })();
  _filReelEnVol = tache;
  let ajoutees = 0;
  try { ajoutees = await tache; }
  finally { if (_filReelEnVol === tache) _filReelEnVol = null; }
  // Repeindre seulement s'il y a du nouveau, et seulement si le fil est à
  // l'écran (`scheduleFeedRender` sait les deux).
  if (ajoutees > 0 && typeof scheduleFeedRender === "function") scheduleFeedRender();
  return ajoutees > 0;
}

// ===== SYSTÈME DE REFRESH AUTOMATIQUE DU FEED =====
let _feedRefreshInterval = null;
let _feedRefreshTour = null;
let _feedRefreshInFlight = false;
let _feedRefreshGeneration = 0;
let _feedRefreshRelance = false;

// Signature légère du contenu affichable du fil : id + compteurs visibles.
// Sert à savoir si un refresh de fond apporterait un changement VISIBLE —
// sinon on garde le DOM tel quel (zéro re-render, zéro flash d'images).
function _feedPostsSig(posts) {
  try {
    return (posts || []).map(function(p) {
      // Signature = ce qui change l'affichage : le compte affiché (le total
      // serveur, pas la longueur des deux aperçus) et l'aperçu de tête.
      return p.id + ":" + (_feedRevisionsAffichees.get(p) || "") + ":" + (p.likes || 0) + ":" + nbCommentairesPost(p) + ":" + (((p.comments || [])[0] || {}).id || "") + ":" + ((p.reactions || []).length || 0) + signaturePublicationCitee(p);
    }).join("|");
  } catch (e) { return "err" + Date.now(); }
}

// ══════════════════════════════════════════════════════════════════════════
// ⑩ LE FILET DU FIL RECULE QUAND IL NE TROUVE RIEN (2026-09-20)
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ CE MINUTEUR EST LE COÛT `O(connectés)` PERMANENT DU PRODUIT, et c'est le
// poste que le lot du 20/09 a nommé sans y toucher. Il rejoue `supaLoadPosts()`
// toutes les 60 s chez CHAQUE client visible — et un chargement de fil, ce n'est
// pas une requête mais QUATRE : `posts`, puis les lots `post_likes`,
// `post_comments` et `comment_interactions`. Mesuré en production (canal ①,
// 129 jours) : ~235 000 tours de minuteur, chacun ~10,7 ms de base.
//
// ⚠️ AUJOURD'HUI C'EST PEU — environ 3,4 % du CPU de la base — ET C'EST
// EXACTEMENT POURQUOI IL FAUT LE DIRE JUSTE. Ce coût ne dépend PAS de ce que
// les gens font : il ne dépend QUE du nombre d'onglets ouverts. À 2 000
// connectés, ces quatre requêtes par minute et par personne font **133
// requêtes par seconde d'activité NULLE** — à comparer aux ~400 req/s mesurés
// au banc de charge du 14/09. **Un tiers de la capacité mesurée serait
// consommé avant que quiconque ait fait quoi que ce soit.**
//
// ⚠️ C'EST DEVENU LE CHEMIN PRINCIPAL (2026-11-09) : l'abonnement `posts`
// INSERT est retiré (app-08 « 📴 ») — il poussait chaque publication à TOUS les
// connectés. Tant que le fil est à l'écran, ce minuteur reste donc à 60 s pour
// tout le monde (`filetEstLeSeulChemin`) ; ailleurs il recule, et le retour au
// fil le réveille (`goTo`).
//
// Le pas part de 60 s et s'allonge d'un facteur 1,5 à chaque tour où la
// signature du fil N'A PAS bougé, plafonné à 5 minutes. Il retombe à 60 s dès
// qu'il se passe quelque chose : un changement trouvé, le retour de l'onglet à
// l'écran, ou un événement temps réel.
//
// ⚠️ ON PASSE DE `setInterval` À UNE CHAÎNE DE `setTimeout`, parce qu'un
// intervalle ne peut pas changer de pas. Conséquence à ne pas manquer : la
// branche « onglet masqué » doit REARMER, là où le `return` d'avant laissait
// l'intervalle tourner tout seul. Sans ça le filet meurt au premier passage en
// arrière-plan — on aurait remplacé « trop de requêtes » par « plus aucune ».
// ⚠️ Et un onglet masqué n'ACCUMULE PAS de recul : il se rearme au pas
// courant, et le retour à l'écran remet à 60 s. Reculer pendant qu'on ne
// regarde pas, puis servir lentement au retour, serait le pire des deux.
// Les bornes et la règle de recul vivent dans `filetProchainPas` (app-02),
// autorité PARTAGÉE avec le filet des lives : deux copies d'une même politique
// finissent toujours par diverger sur celle qu'on oublie.
let _feedFiletPas = 60000;
let _feedFiletEchecs = 0;   // tours en échec d'affilée (lot 4 du 2026-11-15, `reculSurErreur`)
let _feedFiletSuspendu = false; // tu par `filetsEnRepos` (app-02), en attente du premier geste

// Reprise au premier geste après le repos : un tour IMMÉDIAT, à la cadence vive.
// Seulement si CE filet s'était tu — sinon il tourne déjà, rien à rattraper.
function _feedFiletReprendre() {
  if (!_feedFiletSuspendu) return;
  _feedFiletSuspendu = false;
  if (!_feedRefreshTour || _feedRefreshInterval === null) return; // boucle arrêtée entre-temps
  _feedFiletPas = filetProchainPas(0, true, false);
  clearTimeout(_feedRefreshInterval);
  _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
}
window.addEventListener("passio:activite-reprise", _feedFiletReprendre);

// Le seul point qui remet le filet à sa cadence vive. Appelé par le retour à
// l'écran et par les gestionnaires temps réel : il vient de se passer quelque
// chose, donc il peut s'en passer une autre.
function feedFiletReveiller(immediat = false) {
  _feedFiletPas = filetProchainPas(0, true, false);
  if (immediat && window._supaReal && !document.hidden && _feedRefreshTour
      && _feedRefreshInterval !== null && !_feedRefreshInFlight) {
    clearTimeout(_feedRefreshInterval);
    _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
  }
}
window.feedFiletReveiller = feedFiletReveiller;

function startFeedRefreshLoop() {
  if (_feedRefreshInterval) return;
  const generation = ++_feedRefreshGeneration;
  _feedFiletPas = filetProchainPas(0, true, false);
  const tour = async () => {
    if (generation !== _feedRefreshGeneration) return;
    // Un stop/start peut survenir pendant la requête du cycle précédent.
    // Son achèvement réveillera le NOUVEAU cycle, au lieu de perdre le seul
    // rendez-vous de celui-ci en sortant sur la garde « en vol ».
    if (_feedRefreshInFlight) { _feedRefreshRelance = true; return; }
    // ONGLET VISIBLE SANS GESTE DEPUIS 15 MIN (2026-11-23, `filetsEnRepos`,
    // app-02) : aucune lecture, et AUCUN réarmement — le minuteur échu reste dans
    // `_feedRefreshInterval` (non nul : la boucle est « en marche », un
    // `startFeedRefreshLoop` n'en crée pas une seconde). La reprise au premier
    // geste relance un tour immédiat (`_feedFiletReprendre`).
    if (!document.hidden && typeof filetsEnRepos === "function" && filetsEnRepos()) {
      _feedFiletSuspendu = true;
      return;
    }
    _feedRefreshInFlight = true;
    let vivant = false, echec = false;
    try {
      if (document.hidden) return;                    // onglet en arrière-plan : pas de requête (batterie/quota)
      if (window._rechargementImminent === true) return; // rechargement décidé : la requête serait coupée
      const feedEl = document.getElementById("screen-feed");
      if (!feedEl || !feedEl.classList.contains("active")) return;
      const degradesAvant = window._filComplementsDegradesSeq || 0;
      const reculAvant = window._filComplementsReculSeq || 0;
      let teteServie = 0;
      const posts = await supaLoadPosts(0, null, { generation, propagerErreur: true, teteServie: seq => { teteServie = seq; } });
      // D14-01 : des compteurs en échec (ou en recul) sont un ÉCHEC du tour, pas
      // un calme ni un succès — le tour suivant recule (`reculSurErreur`).
      if ((window._filComplementsDegradesSeq || 0) !== degradesAvant) echec = true;
      if ((window._filComplementsReculSeq || 0) !== reculAvant) echec = true;
      if (generation !== _feedRefreshGeneration) return;
      // Même si les posts sont identiques, une story peut être arrivée. En cas de
      // surcharge du fil, attendre le prochain tour avant cette lecture secondaire.
      if (!echec) rafraichirBandeauStories().catch(() => console.warn("Actualisation du bandeau des stories indisponible"));
      if (posts && (posts.length > 0 || (teteServie && teteServie === _feedTeteDerniereServie))) {
        const extra = (window._feedExtraPosts || []).filter(p => !posts.some(x => x.id === p.id));
        const avant = state.supabasePosts;
        state.supabasePosts = posts.concat(extra);
        // Re-render UNIQUEMENT si le contenu visible a changé : le rebuild
        // périodique du fil (innerHTML complet) faisait flasher images et
        // stories toutes les 60 s même sans aucune nouveauté.
        const sig = _feedPostsSig(state.supabasePosts);
        const changed = sig !== window._feedRefreshSig || sig !== _feedPostsSig(avant);
        window._feedRefreshSig = sig;
        vivant = changed;
        if (changed && feedEl && feedEl.classList.contains("active")) renderFeed();
      }
    } catch (e) {
      // ⚠️ Une panne n'est PAS un calme : le PAS ne recule pas (le retour de la
      // connexion relit vite, `online` réveille le filet). Mais le PROCHAIN TOUR,
      // lui, recule (lot 4 du 2026-11-15, `reculSurErreur`, app-02) : relancer
      // une base saturée au rythme le plus vif entretenait la surcharge.
      try { diagLog("feed_filet", e && e.message); } catch (_e) {}
      vivant = true;
      echec = true;
    } finally {
      _feedRefreshInFlight = false;
      if (_feedRefreshRelance && _feedRefreshTour && _feedRefreshInterval !== null) {
        _feedRefreshRelance = false;
        clearTimeout(_feedRefreshInterval);
        _feedRefreshInterval = setTimeout(_feedRefreshTour, 0);
      } else if (_feedRefreshInterval !== null && generation === _feedRefreshGeneration) {
        // ⚠️ SANS TEMPS RÉEL, CE FILET N'EST PLUS UN FILET : C'EST LE SEUL
        // CHEMIN. Le recul jusqu'à 5 min (2026-09-20) était justifié par « les
        // publications arrivent par le temps réel » — faux pour un visiteur
        // depuis le 2026-09-20, faux pour TOUT LE MONDE depuis le 2026-11-09
        // (plus de liaison `posts` INSERT). Le laisser reculer figerait le fil
        // cinq minutes. On réutilise le contrat existant — « un signe de vie
        // rend la cadence vive » — plutôt que d'inventer une seconde politique :
        // les bornes restent dans `filetProchainPas`, qui n'est pas touchée.
        // ⚠️ BORNÉ AU FIL À L'ÉCRAN : `filetEstLeSeulChemin` (app-02) — voir
        // son commentaire. Pinné partout, ce filet coûtait 4 req/min par onglet
        // visiteur, ×5 du régime d'avant.
        // ⚠️ LOT 4 DU 2026-11-15 (capacité) : épinglé à 60 s tant que le fil
        // était à l'écran, il refaisait chaque minute, pour chaque onglet
        // (visiteurs compris), la page et l'appel groupé des compteurs. Il
        // recule désormais comme les autres, BORNÉ à 3 min quand il est le seul
        // chemin (`filetBorneSeulChemin`, app-02) ; et un tour en échec espace
        // le suivant (`reculSurErreur`) au lieu de le relancer au plus vif.
        const seulChemin = typeof filetEstLeSeulChemin === "function" && filetEstLeSeulChemin();
        _feedFiletPas = filetProchainPas(_feedFiletPas, vivant, document.hidden);
        _feedFiletPas = filetBorneSeulChemin(_feedFiletPas, seulChemin);
        _feedFiletEchecs = echec ? _feedFiletEchecs + 1 : 0;
        _feedRefreshInterval = setTimeout(tour, delaiDeleste(_feedFiletEchecs
          ? reculSurErreur(_feedFiletPas, _feedFiletEchecs, Math.random())
          : _feedFiletPas));
      }
    }
  };
  _feedRefreshTour = tour;
  _feedRefreshInterval = setTimeout(tour, delaiDeleste(_feedFiletPas));
}

function stopFeedRefreshLoop() {
  if (_feedRefreshInterval) {
    clearTimeout(_feedRefreshInterval);
    _feedRefreshInterval = null;
  }
  _feedRefreshTour = null;
  _feedRefreshGeneration++;
  _feedRefreshRelance = false;
  _feedFiletSuspendu = false;
}

// Le retour de l'onglet à l'écran rend sa cadence vive au filet : quelqu'un
// regarde, et ce qui est arrivé pendant l'absence doit remonter tout de suite.
document.addEventListener("visibilitychange", function () {
  if (document.hidden) return;
  feedFiletReveiller(true);
});
// Le réseau revient : le recul sur erreur (lot 4 du 2026-11-15) ne doit pas faire
// attendre des minutes une connexion qui vient de se rétablir.
window.addEventListener("online", function () {
  _feedFiletEchecs = 0;
  if (document.hidden) return;
  if (_feedRefreshInFlight && _feedRefreshTour) _feedRefreshRelance = true;
  else feedFiletReveiller(true);
});

// ═══ ANALYTICS LÉGÈRES ═══
// Fire-and-forget : n'attend pas la réponse, n'affiche aucune erreur.
// Instrumentation des actions clés pour DAU, funnel et features populaires.
// Table analytics_events — appliquée en prod (migration_analytics.sql).
//
// ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE — même famille que la porte 18+
// (`admissionCompteReel`, app-07) et que la création de passion (`uidReel`,
// passions-flat.js). `getMyUserId()` fabrique un `u_<aléatoire>` pour TOUT
// visiteur, or la SEULE policy de la table est
//     analytics_insert_own — INSERT — WITH CHECK (user_id = auth.uid()::text)
// Mesuré en production le 2026-09-09 : depuis l'entrée directe sans compte
// (`first_run_experience_v1`, actif par défaut), chaque visiteur anonyme
// déclenchait donc un refus RLS 42501 à chaque `screen_view` — avalé par le
// `.then(…, function(){})`, donc INVISIBLE dans l'app, et remonté en boucle
// comme « problème » par le centre de pilotage. Le refus n'était pas un bug de
// droits : la ligne n'avait aucun droit d'exister.
//
// ⚠️ ON N'ÉCHAPPE PAS AU PROBLÈME EN ENVOYANT `auth.uid()` : sans session, il
// vaut NULL et la policy refuse tout autant. La bonne garde est en amont — un
// visiteur sans compte n'émet simplement rien.
//
// ⚠️ ET UN UUID NE PROUVE PAS QU'UNE SESSION EST VIVANTE — c'est le second
// étage du même défaut, mesuré en production le 2026-09-09 : 271 refus HTTP
// **401** sur `analytics_events`, 6 appareils, TOUS les écrans, 0 utilisateur
// touché. Un 401 (et non un 403) est la signature de PostgREST pour une
// requête dont le jeton est ABSENT ou INVALIDE :
//   ① `localStorage.passio_uid` porte l'uuid d'un compte, mais la session est
//      finie (déconnexion sur un autre appareil, jeton de rafraîchissement
//      révoqué, stockage du SDK vidé) → le SDK part avec la seule clé anon,
//      `auth.uid()` vaut NULL, la policy refuse ;
//   ② l'onglet dort depuis plus d'une heure : le jeton d'accès a expiré et le
//      SDK ne l'a pas encore rafraîchi.
// `window._supaReal` ne dit QUE « le vrai SDK est chargé », jamais « un compte
// est connecté ». On lit donc la session persistée par le SDK — même source et
// même technique que `telemetry.js`, qui a réglé le sien le 2026-08-15 — et on
// n'émet que si elle est UTILISABLE. Un jeton périmé déclenche un
// rafraîchissement et l'événement est ABANDONNÉ : ces analytics sont
// fire-and-forget, mieux vaut perdre un `screen_view` que rejouer une rafale.
var _analyticsDernierNudge = 0;
function _analyticsNudgeRefresh() {
  var now = Date.now();
  if (now - _analyticsDernierNudge < 15000) return;   // anti-rafale
  _analyticsDernierNudge = now;
  // getSession() est dédupliqué par le verrou interne du SDK → aucun double
  // refresh même si son minuteur d'auto-refresh tourne déjà.
  try {
    if (supa && supa.auth && typeof supa.auth.getSession === "function") {
      var p = supa.auth.getSession();
      if (p && typeof p.then === "function") p.then(function() {}, function() {});
    }
  } catch(e) {}
}

// Session d'auth réellement utilisable POUR CETTE IDENTITÉ : jeton présent,
// non expiré, et portant le même compte que la ligne qu'on s'apprête à écrire.
// ── LA SESSION PERSISTÉE PAR LE SDK — UNE SEULE LECTURE POUR TOUS LES VERDICTS ─
// Le jeton `sb-<ref>-auth-token` EST la session pour supabase-js. Trois surfaces
// ont besoin de le lire (analytics, accusés de lecture, abonnement push) et elles
// n'en tirent PAS le même verdict : l'une veut « le jeton est-il frais ? »,
// l'autre « est-ce bien MON compte ? ». Deux questions, une seule lecture — deux
// copies de ce parsing (v1 vs v2, marge d'horloge) finiraient par diverger, et
// c'est la seconde qu'on oublierait de corriger.
// Rend `null` dès que rien n'est lisible : l'appelant décide quoi en faire, et
// aucun appelant ne durcit sur un inconnu.
function _sessionSdkPersistee() {
  try {
    var cfg = window.PASSIO_SUPABASE;
    if (!cfg || !cfg.url) return null;
    var ref = (String(cfg.url).match(/https?:\/\/([^.]+)\./) || [])[1];
    var raw = ref && localStorage.getItem("sb-" + ref + "-auth-token");
    if (!raw) return null;
    var j = JSON.parse(raw);
    var s = (j && j.currentSession) ? j.currentSession : j;   // v1 vs v2
    return (s && s.access_token) ? s : null;
  } catch (e) { return null; }
}
window._sessionSdkPersistee = _sessionSdkPersistee;

// ⚠️ UN UUID DE LA BONNE FORME PEUT ÊTRE CELUI DU MAUVAIS COMPTE, et c'est le
// SECOND étage de la famille ouverte par #367. `_compteAuthReel()` ne regarde
// que la FORME de `MY_UID` ; les policies, elles, comparent à `auth.uid()`.
// Mesuré en production : `push_subscriptions` → 403 × 17 (dernier le 2026-09-13
// à 05:51) et `conv_reads` → 403 × 2 (05:29), **avec un compte identifié**. Un
// 403 et non un 401 est le discriminant : le jeton est joint et valide, donc ce
// n'est pas la session qui manque — c'est l'identité écrite qui n'est pas la
// sienne (appareil repris par un autre compte, `passio_uid` survivant).
// ⚠️ ON NE RÉPOND `true` QUE SUR UNE DIVERGENCE PROUVÉE : session illisible,
// absente ou sans `user.id` → `false`, l'écriture part comme avant. Durcir sur
// un inconnu casserait des écritures légitimes pour une cause supposée.
function _identiteDivergeDeLaSession(uid) {
  try {
    var s = _sessionSdkPersistee();
    var suid = s && s.user && s.user.id;
    return !!(suid && uid && String(suid) !== String(uid));
  } catch (e) { return false; }
}
window._identiteDivergeDeLaSession = _identiteDivergeDeLaSession;

function _analyticsSessionUtilisable(uid) {
  try {
    var s = _sessionSdkPersistee();
    if (!s) return false;                          // ① aucune session : on n'émet rien
    var expMs = (typeof s.expires_at === "number") ? s.expires_at * 1000 : 0;
    if (expMs && Date.now() >= expMs - 10000) {     // ② marge d'horloge 10 s
      _analyticsNudgeRefresh();
      return false;
    }
    var suid = (s.user && s.user.id) || null;
    // Identité divergente = ligne refusée à coup sûr (WITH CHECK user_id =
    // auth.uid()). Un id illisible ne bloque pas : on ne durcit pas au-delà
    // de ce qu'on sait.
    return !suid || suid === uid;
  } catch(e) { return false; }
}

// ⚠️ LE SDK NE LÈVE PAS SUR UN REFUS : `.then(onFulfilled)` reçoit
// `{ data, error }`. L'ancien `.then(function(){}, function(){})` ne regardait
// donc RIEN — le refus était deux fois invisible. On lit `{ error }` et on se
// TAIT dix minutes après un refus : sans ce coupe-circuit, une cause qui
// survit à la garde (règle serveur changée, horloge fausse) reproduit la même
// rafale de 271 lignes dans le centre de pilotage.
function supaTrack(event, properties) {
  try {
    if (!window._supaReal) return;
    // L'opposition à la mesure d'usage vaut aussi pour `analytics_events` (audit 2026-11-06).
    if (typeof _mesureUsageActive === "function" && !_mesureUsageActive()) return;
    if (window._analyticsMuetJusqua && Date.now() < window._analyticsMuetJusqua) return;
    var uid = (typeof MY_UID === "string" && MY_UID) ? MY_UID : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) return;
    if (!_analyticsSessionUtilisable(uid)) return;
    var payload = { user_id: uid, event: String(event), properties: properties || {} };
    supa.from("analytics_events").insert(payload).then(function(res) {
      if (res && res.error) {
        window._analyticsMuetJusqua = Date.now() + 600000;   // 10 min de silence
        try { if (typeof diagLog === "function") diagLog("analytics refus: " + (res.error.message || res.error.code || "?")); } catch(_) {}
      }
    }, function() {
      window._analyticsMuetJusqua = Date.now() + 600000;
    });
  } catch(e) {}
}

async function supaMarkNotifSeen(notifId) {
  // UPDATE ciblé (pas upsert) : l'upsert refaisait un INSERT/ON CONFLICT qui
  // pouvait échouer silencieusement → `seen` jamais persisté → notifs qui
  // réapparaissent. La policy RLS « Update propre » autorise l'UPDATE du
  // destinataire. (filtre user_id pour rester dans le périmètre RLS.)
  try { await supa.from("notifications").update({ seen: true }).eq("id", notifId).eq("user_id", MY_UID); } catch(e) {}
}

// Marque plusieurs notifs comme lues en UN seul appel réseau.
async function supaMarkNotifsSeen(ids) {
  if (!ids || !ids.length) return;
  try { await supa.from("notifications").update({ seen: true }).in("id", ids).eq("user_id", MY_UID); } catch(e) {}
}

document.addEventListener("click", function(e) {
  if (!e.target.closest(".msg-search-wrap")) {
    var r = document.getElementById("msgUserResults");
    if (r) r.style.display = "none";
  }
});

// ---- INIT COMPL\u00c8TE ----
async function lireProfilOuverture() {
  if (!_compteAuthReel()) return null;
  return supa.from("profiles")
    .select("username,emoji,color,avatar_url,passion_id,bio").eq("id", MY_UID).maybeSingle();
}

function preparerReouverture() {
  const uid = MY_UID, etat = state, client = supa;
  function courante() {
    // Seule une bascule d'identité ou une purge interrompt le travail en
    // cours. Un verrou d'écriture temporaire ne doit pas geler le fil.
    if (MY_UID !== uid || state !== etat || _accountPurged || _identiteDivergeDeLaSession(uid)) return false;
    try { return localStorage.getItem("passio_uid") === uid; } catch (e) { return true; }
  }
  function reutilisable() {
    try {
      return window._supaReal && supa === client && _compteAuthReel() &&
        courante() && _uidProprietaireEtat === uid &&
        !localStorage.getItem(CLE_RESTAURATION_REQUISE) && _peutPousserEtat();
    } catch (e) { return false; }
  }
  if (!reutilisable()) return null;
  // Un échec anticipé se rejoue au point habituel, sans rejet non observé.
  return { courante, reutilisable, etatLu: false,
    profil: lireProfilOuverture().catch(() => null), page: anticiperPremierePage() };
}

async function supaInit(ouverture) {
  try { if (window.PassioLancement) PassioLancement.attendre(); } catch (e) {}
  try {
    // \ud83d\udd27 FIX CRITIQUE: Le Promise.all() lancait 7 requ\u00eates Supabase en parall\u00e8le
    // \u2192 Le client Supabase se cassait apr\u00e8s la premi\u00e8re requ\u00eate
    // SOLUTION: Charger seulement les posts, puis attendre


    // 0. SYNC CROSS-APPAREIL : restaure l'\u00e9tat du compte si le serveur en a un
    // plus r\u00e9cent (couvre le chemin onAuthStateChange/SIGNED_IN apr\u00e8s le boot).
    try {
      if (ouverture && !ouverture.courante()) return;
      if (ouverture && !ouverture.reutilisable()) ouverture.etatLu = false;
      if (!ouverture?.etatLu && typeof supaLoadUserState === "function") {
        const restored = await supaLoadUserState();
        if (ouverture && !ouverture.courante()) return;
        if (restored) { try { renderEverything(); } catch(e) {} }
      }
      // Rejeu d'une sauvegarde restée en file (coupée au dernier passage en arrière-plan).
      try { if (typeof _flushPendingUserState === "function") _flushPendingUserState(); } catch(e) {}
    } catch(e) {}

    // Canari conversation → IRL : rend la déclaration prudente disponible au
    // verdict serveur, y compris lorsque ce compte est la cible de la future
    // proposition. Best-effort et uniquement quand le flag est actif.
    try {
      if (typeof irlProposalEnabled === "function" && irlProposalEnabled()
          && typeof irlProposalDeclareBirthYear === "function") irlProposalDeclareBirthYear();
    } catch(e) {}

    // 0bis. PROFIL STABLE PAR COMPTE/EMAIL : la ligne `profiles` (cl\u00e9 = uid du
    // compte mail) fait FOI. \u00c0 chaque connexion, l'appareil ADOPTE le nom/emoji/
    // couleur/photo du serveur au lieu de republier le nom local \u2014 sinon le nom
    // d\u00e9rivait d'un appareil \u00e0 l'autre (profil local diff\u00e9rent \u2192 \u00e9crasement).
    // Le nom ne change QUE via \u00ab Modifier le profil \u00bb (saveMainProfile, explicite).
    // S'il n'y a pas encore de profil serveur (compte neuf), on publie le local
    // (cr\u00e9ation de la ligne \u2192 d\u00e9couvrable dans la recherche + FK conversations).
    // ⚠️ SEULEMENT POUR UN COMPTE (2026-10-11). Un visiteur n'a pas de ligne
    // `profiles` : cette lecture rendait toujours un 200 vide — c'est la création
    // juste en dessous qu'un lot précédent avait gardée, pas la lecture. Or elle
    // est ATTENDUE avant `supaLoadPosts()` : chaque visiteur payait un aller-retour
    // de plus avant de voir le fil (3 890 lectures de visiteur en 24 h, journaux
    // de production). Sauter le bloc entier ne perd rien : sans compte, la
    // branche « créer » et le repli du `catch` ne partaient déjà pas.
    if (_compteAuthReel()) { try {
      let reponse = ouverture?.etatLu ? await ouverture.profil : null;
      if (ouverture && !ouverture.courante()) return;
      if (!reponse?.data || reponse.error || !ouverture?.reutilisable()) reponse = await lireProfilOuverture();
      if (ouverture && !ouverture.courante()) return;
      const { data: srv } = reponse;
      // ⚠️ `srv` non nul PROUVE que la ligne existe, et cette preuve ne dépend NI
      // du pseudo qu'elle porte NI de l'existence d'un profil local : la marque
      // se pose donc AVANT la branche d'adoption ci-dessous, qui exige les deux.
      // Sans elle, un compte dont le `username` est vide — ou dont le profil
      // local n'est pas encore construit — repassait par `supaEnsureProfileExists`,
      // donc par un INSERT refusé en 409, à CHAQUE session (défaut relevé par la
      // sentinelle le 2026-09-09).
      if (srv) { try { _marquerProfilAssure(MY_UID); } catch (e) {} }
      const cp = (typeof currentProfile === "function") ? currentProfile() : null;
      if (srv && srv.username && cp) {
        // Adopte le NOM/AVATAR du serveur (identit\u00e9 publique partag\u00e9e).
        // \u26a0\ufe0f Ne PAS \u00e9craser cp.passion (passion_id = 1\u02b3\u1d49 passion pour retrocompat)
        // car le profil actif a SA PROPRE passion choisie par l'utilisateur \u2014 la
        // remplacer par la passion principale causait un "reset" apparent des profils.
        cp.name = srv.username;
        if (!cp.emoji && srv.emoji) cp.emoji = srv.emoji;
        if (!cp.color && srv.color) cp.color = srv.color;
        // cp.passion intentionnellement NON modifi\u00e9 ici
        state.user.general = state.user.general || {};
        state.user.general.username = srv.username;
        if (srv.avatar_url) state.user.general.avatarPhoto = srv.avatar_url;
        if (!state.user.name) state.user.name = srv.username;
        try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile({ id: MY_UID, username: srv.username, emoji: srv.emoji, color: srv.color, avatar_url: srv.avatar_url, passion_id: srv.passion_id }); } catch(e) {}
        try { saveState(); } catch(e) {}
        try { if (typeof renderTopbar === "function") renderTopbar(); } catch(e) {}
        // À la réouverture, ne pas peindre un onglet masqué ni lui faire
        // charger ses stories et abonnés avant le fil. L'identité et la barre
        // sont déjà à jour. goTo("profiles") appelle renderProfilesScreen(),
        // qui commence par ce même rendu, y compris pour un lien direct.
        try {
          if (typeof renderMainProfile === "function" &&
              (!ouverture?.etatLu || document.querySelector("#screen-profiles.active"))) renderMainProfile();
        } catch(e) {}
      } else if (_compteAuthReel()) {
        // Pas de profil serveur encore \u2192 publier le profil local (cr\u00e9ation).
        // ⚠️ ET SEULEMENT POUR UN COMPTE. Mesuré en production : 104 × POST
        // /rest/v1/profiles → 401 sur 101 sessions et **0 uuid d'auth**, dernier
        // refus le 2026-09-13 à 07:16 — à la même minute que les 401 de
        // `user_state` que #367 a fermés, et pour la même cause : `getMyUserId()`
        // fabrique un `u_<aléatoire>` pour tout visiteur. Le SELECT juste au-dessus
        // n'est PAS un défaut (une lecture sans compte rend 200 vide) ; c'est cette
        // création-ci qui frappait une porte fermée exprès, à chaque démarrage.
        await supaEnsureProfileExists();
      }
    } catch(e) {
      if (ouverture && !ouverture.courante()) return;
      if (_compteAuthReel()) { try { await supaEnsureProfileExists(); } catch(_e) {} }
    } }

    if (ouverture && !ouverture.courante()) return;

    // 1. CHARGER LES POSTS au d\u00e9marrage
    console.log("\ud83d\udce5 [INIT] Chargement des posts Supabase");
    // Les stories EN MÊME TEMPS (2026-12-20) : parties 2 s plus tard, elles remplaçaient
    // sous les yeux la rangée de démonstration. Un échec garde l'affichage courant.
    // Les publications partent en PREMIER (visiteur-sans-lectures-compte.spec.js).
    const postsAuDepart = supaLoadPosts(0, null, { ouverture });
    const storiesAuDepart = rafraichirBandeauStories().catch(() => console.warn("Actualisation du bandeau des stories indisponible"));
    const initPosts = await postsAuDepart;
    if (ouverture && !ouverture.courante()) return;
    console.log(`\u2705 [INIT] ${initPosts.length} posts charg\u00e9s`);
    if (initPosts.length > 0 || window._feedServerMayHaveMore) {
      state.supabasePosts = initPosts;
      renderFeed();
    }
    // Le fil est le vrai : l'écran de lancement peut se lever (js/ecran-lancement.js).
    storiesAuDepart.then(() => { if (window.PassioLancement) PassioLancement.contenu(); });

    // 1bis. MES PUBLICATIONS, relues dans `posts` (2026-11-14) : le profil ne
    // dépend plus d'une copie locale que la synchronisation peut perdre, et une
    // passion où j'ai publié après l'avoir archivée revient (app-06).
    if (_compteAuthReel() && typeof rapatrierMesPublications === "function") {
      rapatrierMesPublications().catch(function () {});
    }

    // 2. D\u00c9MARRER LE REFRESH AUTOMATIQUE DU FEED
    // Cela garantit que les posts d'autres utilisateurs apparaissent en temps quasi-r\u00e9el
    startFeedRefreshLoop();
    startPostLikeRefresh();

    // 3. Les autres requ\u00eates peuvent attendre (moins critiques)
    setTimeout(() => {
      // Fusionner (au lieu de remplacer) : on garde les événements démo locaux
      // pour ne pas vider l'écran IRL en beta quand la prod a peu d'events ; et
      // repeindre « Rencontrer » s'il est déjà affiché. Tout est dans
      // `rafraichirEvenements`, qui sert aussi les relectures en cours de session.
      // Au DÉMARRAGE seulement : mes activités récentes sans carte dans le fil la
      // reçoivent (app-07) — les relectures suivantes n'ont pas à le refaire.
      if (typeof rafraichirEvenements === "function") rafraichirEvenements(true, function (e) {
        if (typeof rattraperActivitesAuFil === "function") rattraperActivitesAuFil(e).catch(function () {});
        // Les activités du serveur sont là : le rappel juge sur la liste complète.
        if (typeof _checkEventReminders === "function") _checkEventReminders();
      });
      // \ud83d\udd27 FIX 2026-06-17 : les notifications Supabase n'\u00e9taient charg\u00e9es que dans
      // le code mort apr\u00e8s le `return;` plus bas \u2192 la cloche n'affichait JAMAIS
      // les notifs re\u00e7ues d'autres comptes. On les charge ici (chemin vivant).
      if (typeof supaLoadNotifications === "function")
        supaLoadNotifications().then(ns => { if (ns && ns.length) mergeSupaNotifs(ns); }).catch(e => {});
      // CDV Lives : fusionner les voyages en direct des autres comptes, puis
      // honorer un éventuel lien partagé #cdv-live-<id> / #carnet-<id>.
      if (typeof supaRefreshCdvLives === "function") {
        const _p = supaRefreshCdvLives();
        if (_p && _p.then) _p.then(function () { if (typeof _openCdvDeepLink === "function") _openCdvDeepLink(); });
      }
      // Lives vidéo actifs → bulles 🔴 de la barre des stories.
      if (typeof supaRefreshVideoLives === "function") supaRefreshVideoLives();
      // Photos PARTAGÉES des passions posées en base (créateurs, éditeurs) — app-02.
      // 3 s PLUS TARD : rien ne les attend (le catalogue s'affiche sans elles), et
      // elles ne doivent pas disputer le réseau aux lectures du démarrage.
      if (typeof chargerPhotosPassions === "function") setTimeout(function () { chargerPhotosPassions().catch(function () {}); }, 3000);
      // Rappels in-app des événements rejoints : cadence J-7 / J-1 / H-2.
      if (typeof _checkEventReminders === "function") _checkEventReminders();
      // Badges déjà acquis marqués « vus » SANS notification au premier boot :
      // un compte existant ne doit pas recevoir 6 annonces d'un coup pour des
      // jalons franchis il y a des mois. Les suivants seront annoncés en direct.
      if (typeof _seedBadgesSeen === "function") _seedBadgesSeen();
      // RSVP (je viens / peut-être / liste d'attente) + check-ins : rechargés
      // depuis le serveur pour être cohérents d'un appareil à l'autre.
      if (typeof supaLoadMyRsvps === "function") {
        const sessionRsvp = passioParticipation();
        supaLoadMyRsvps().then(async function(map) {
          const sure = await _sessionEstMoi();
          if (!sessionRsvp.actuelle() || !_fusionnerRsvpServeur(map, sure)) return;
          saveState();
          if (typeof actualiserProchaineSortie === "function") actualiserProchaineSortie();
          try {
            var s = document.getElementById("screen-irl");
            if (s && s.classList.contains("active") && typeof renderIRL === "function") renderIRL();
          } catch(_) {}
        }).catch(function(){});
      }
      // Digest hebdo « ça se passe près de toi » (dédup par semaine ISO). Laissé
      // en dernier : il a besoin des événements Supabase déjà fusionnés.
      if (typeof _irlWeeklyDigest === "function") setTimeout(_irlWeeklyDigest, 4000);
      // Liste de blocage (modération) : fusion avec le cache local.
      if (typeof supaLoadBlocks === "function")
        supaLoadBlocks().then(async bl => {
          if (_fusionnerBlocagesServeur(bl, await _sessionEstMoi())) {   // ETAT-08 : la base fait foi
            try { saveState(); } catch(e) {}
            try { if (typeof renderFeed === "function") renderFeed(); } catch(e) {}
          }
        }).catch(e => {});
      // Stories vues : fusion cross-appareil (anneaux Instagram synchronisés).
      if (typeof supaLoadStoryViews === "function")
        supaLoadStoryViews().then(ids => {
          if (ids && ids.length) {
            state.user.seenStories = [...new Set([...(state.user.seenStories || []), ...ids])];
            try { saveState(); } catch(e) {}
            try { if (typeof renderStories === "function") renderStories(); } catch(e) {}
          }
        }).catch(e => {});
      // Follows : restaure depuis Supabase (le code mort après return; ne s'exécutait jamais).
      if (typeof supaLoadFollowing === "function")
        supaLoadFollowing().then(async ids => {
          if (_fusionnerSuivisServeur(ids, await _sessionEstMoi())) { try { saveState(); } catch(e) {} }   // ETAT-08 : la base fait foi
          // LOT-6 (audit UX/UI du 2026-11-10, REC-C01) : un écran ouvert AVANT cette
          // lecture disait « Suivre » sur des personnes déjà suivies — et l'appui
          // désabonnait. Les boutons visibles sont repeints dès que l'état arrive
          // (abonnements ET demandes en attente, posées par supaLoadFollowing).
          try { if (typeof repeindreBoutonsSuiviVisibles === "function") repeindreBoutonsSuiviVisibles(); } catch (e) {}
        }).catch(e => {});
    }, 2000);

    // 4. CONVERSATIONS + REALTIME \u2014 \ud83d\udd27 FIX CRITIQUE 2026-06-12 : ces deux blocs
    // \u00e9taient dans le code mort apr\u00e8s le `return` ci-dessous depuis le "FIX Promise.all"
    // \u2192 l'app ne chargeait JAMAIS les conversations Supabase et ne s'abonnait JAMAIS
    // au realtime global : le destinataire ne recevait rien tant qu'il n'ouvrait pas
    // lui-m\u00eame la conversation (qu'il ne voyait pas non plus dans sa liste).
    try {
      await _rafraichirConversationsServeur();
    } catch(e) { window._convNetLoaded = true; console.warn("supaInit conversations:", e); }
    try { supaSubscribe(); } catch(e) { console.warn("supaSubscribe:", e); }
    // Renvoie les messages rest\u00e9s en file d'attente (\u00e9chec/hors-ligne) d'une session pr\u00e9c\u00e9dente.
    try { if (typeof _flushOutbox === "function") setTimeout(_flushOutbox, 1500); } catch(e) {}
    // Sauvegarder imm\u00e9diatement avant fermeture de page (flush le debounce)
    window.addEventListener("beforeunload", saveConversationsNow, { once: false });
    // Flush le state-sync au passage en arri\u00e8re-plan / fermeture \u2192 \u00e9vite de perdre les
    // follows et autres changements locaux non encore envoy\u00e9s \u00e0 Supabase (user_state).
    // \u26a0\ufe0f On utilise pagehide + visibilitychange(hidden) et un POST keepalive (beacon),
    // PAS un appel SDK sur beforeunload : sur mobile la page est gel\u00e9e/d\u00e9charg\u00e9e pendant
    // que la requ\u00eate SDK est en vol \u2192 socket tu\u00e9e \u2192 \u00ab Failed to fetch \u00bb / HTTP 0, l'\u00e9tat
    // \u00e9tait perdu en silence. Le beacon survit au d\u00e9chargement ; un \u00e9chec r\u00e9siduel est
    // rejou\u00e9 au boot par _flushPendingUserState.
    var _beaconUserState = function() {
      try { if (typeof supaSaveUserStateBeacon === "function") supaSaveUserStateBeacon(); } catch (e) {}
    };
    window.addEventListener("pagehide", _beaconUserState, { once: false });
    document.addEventListener("visibilitychange", function() {
      if (document.visibilityState === "hidden") _beaconUserState();
    }, { once: false });

    console.log("\u2705 [INIT] Initialisation Supabase compl\u00e8te");
    window._supaInitTerminee = true; // lu par les bancs : la chaîne de démarrage ne lit plus rien
    return;
    if (supaPosts.length) {
      // Sync les posts likés depuis Supabase
      const likedFromSupa = supaPosts.filter(p => p.liked).map(p => p.id);
      if (likedFromSupa.length) {
        state.user.likedPosts = [...new Set([...(state.user.likedPosts || []), ...likedFromSupa])];
      }
      // Dédupliquer : les posts Supabase remplacent les locaux avec le même id
      const supaIds = new Set(supaPosts.map(p => p.id));
      const localOnly = (state.seed.posts || []).filter(p => !supaIds.has(p.id));
      state.seed.posts = [...supaPosts, ...localOnly];
    }
    if (supaStories.length) {
      const supaStoryIds = new Set(supaStories.map(s => s.id));
      const localStories = (state.seed.stories || []).filter(s => !supaStoryIds.has(s.id));
      state.seed.stories = [...supaStories, ...localStories];
    }
    if (supaEvents.length) {
      const supaEvIds = new Set(supaEvents.map(e => e.id));
      const localEvents = (state.seed.events || []).filter(e => !supaEvIds.has(e.id));
      state.seed.events = [...supaEvents, ...localEvents];
    }
    // Fusionne les notifications (priorit\u00e9 Supabase si fromSupabase)
    if (supaNotifs.length) {
      const localOnly = (state.notifications || []).filter(n => !n.fromSupabase);
      state.notifications = [...supaNotifs, ...localOnly].slice(0, 50);
    }
    // Fusionne les follows
    if (supaFollowing.length) {
      state.user.following = [...new Set([...(state.user.following || []), ...supaFollowing])];
    }
    // Fusionne les events rejoints
    if (supaJoined.length) {
      state.user.joinedEvents = [...new Set([...(state.user.joinedEvents || []), ...supaJoined])];
    }
    // Fusionne + déduplique les conversations Supabase
    if (supaConvs && supaConvs.length) {
      const localConvs = getConversations();
      const supaConvIds = new Set(supaConvs.map(c => c.id));
      const localOnly = localConvs.filter(c => !supaConvIds.has(c.id) && !SEED_CONVERSATIONS.find(s => s.id === c.id));
      const merged = [...supaConvs, ...localOnly];
      conversationsState = deduplicateConversations(merged);
      _primeProfileCache(conversationsState); // pré-remplir cache → 0 requête lors de la réception
      saveConversations();
    } else {
      conversationsState = deduplicateConversations(getConversations());
      _primeProfileCache(conversationsState);
      saveConversations();
    }
    saveState();
    try { renderEverything(); } catch(e) { console.warn("supaInit render error:", e); }
    try { supaSubscribe(); } catch(e) {}
    // Sauvegarder immédiatement avant fermeture de page (flush le debounce)
    window.addEventListener("beforeunload", saveConversationsNow, { once: false });
  } catch(e) { console.warn("supaInit error:", e); }
}


// ===== NOUVELLES FONCTIONNALITÉS =====

// Recherche IRL. ⚠️ Avant, elle se contentait de masquer des cartes en CSS : la
// carte Leaflet, le compteur de résultats et l'état vide continuaient de compter
// les événements invisibles, et chercher un LIEU ou une DESCRIPTION ne marchait
// pas. Elle passe désormais par le pipeline de filtres commun (irlSearchQuery),
// débouncée pour ne pas re-rendre à chaque frappe.
function filterIrlByCity() {
  var q = ((document.getElementById("irlCitySearch") || {}).value || "").trim().toLowerCase();
  clearTimeout(window._irlSearchT);
  window._irlSearchT = setTimeout(function () {
    if (typeof irlSearchQuery === "undefined") return;
    if (irlSearchQuery === q) return;
    irlSearchQuery = q;
    var empty = document.getElementById("irlSearchEmpty");
    if (empty) empty.style.display = "none"; // l'état vide est géré par _irlEmptyStateHtml
    if (typeof renderIRL === "function") renderIRL();
  }, 220);
}

// Historique IA
function getAiHistory() {
  try { return JSON.parse(localStorage.getItem("passio_ai_history")||"[]"); } catch(e) { return []; }
}
function saveAiHistory(q) {
  var h = getAiHistory().filter(function(x){ return x !== q; });
  h.unshift(q); h = h.slice(0,5);
  localStorage.setItem("passio_ai_history", JSON.stringify(h));
}
function clearAiHistory() { localStorage.removeItem("passio_ai_history"); }
function renderAiHistory() {
  var box = document.getElementById("aiHistoryBox");
  if (!box) return;
  var h = getAiHistory();
  if (!h.length) { box.style.display = "none"; return; }
  box.style.display = "block";
  box.innerHTML = "";
  var title = document.createElement("div");
  title.style.cssText = "font-size:11px;font-weight:800;color:var(--muted);margin-bottom:8px;text-transform:uppercase;";
  title.textContent = "Recherches récentes";
  box.appendChild(title);
  var row = document.createElement("div");
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;";
  h.forEach(function(q) {
    var btn = document.createElement("button");
    btn.className = "pill";
    btn.style.cssText = "padding:6px 10px;font-size:12px;cursor:pointer;";
    btn.textContent = q;
    btn.onclick = function(){ sendAIQuery(q); };
    row.appendChild(btn);
  });
  var clearBtn = document.createElement("button");
  clearBtn.style.cssText = "font-size:10px;color:var(--muted);background:none;border:none;cursor:pointer;padding:6px;";
  clearBtn.textContent = "Effacer";
  clearBtn.onclick = function(){ clearAiHistory(); renderAiHistory(); };
  row.appendChild(clearBtn);
  box.appendChild(row);
}

// Photo dans conversations
function attachMsgPhoto(input) {
  var file = input.files && input.files[0];
  if (!file) return;
  var fullpage = document.getElementById("conv-fullpage");
  if (!fullpage) return;
  var cid = fullpage.getAttribute("data-conv-id");
  if (!cid) return;
  var convs = getConversations();
  var conv = convs.find(function(c){ return c.id === cid; });
  if (!conv) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    if (!conv.messages) conv.messages = [];
    var msgId = "msg_" + uid();
    conv.messages.push({ id: msgId, from:"me", text:"", img: e.target.result, at: Date.now() });
    conv.lastAt = Date.now();
    saveConversations();
    var displayName = fullpage.getAttribute("data-display-name") || conv.userName || "Conversation";
    renderConvFpThread(conv, displayName);
    renderMessages();
  };
  reader.readAsDataURL(file);
  input.value = "";
}

// Profil chips dans feed
// toggleProfileFilter et selectAllProfiles définis plus haut


function exitLandingAsAuth(mode) {
  document.getElementById("landing").classList.remove("active");
  state.landingSeen = true;
  saveState();
  document.getElementById("onboarding").classList.add("active");
  onbStepIdx = 0;
  showOnbStep(onbSteps[0]);
  // Pré-sélectionner l'onglet souhaité
  setTimeout(function() { switchAuthTab(mode); }, 50);
}
