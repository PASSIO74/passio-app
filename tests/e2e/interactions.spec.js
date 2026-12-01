// Suite « systèmes d'interaction » — like / emoji / commentaire sur TOUTES les
// surfaces (fil, post détail, carnet CDV, live CDV, événement IRL, bobine).
//
// Couvre les régressions trouvées lors de l'audit du 2026-07-22, toutes vérifiées
// par clic réel dans le navigateur AVANT correction :
//   · carte carnet CDV : likePost() appelé sans `this` → l'état changeait mais le
//     bouton ne bougeait JAMAIS (le repli renderFeed() repeignait le fil, pas CDV)
//   · carte live épinglée (vue CDV par défaut) : AUCUNE barre d'engagement
//   · like d'un commentaire : patch DOM maison sur le PREMIER [data-commentid] du
//     document → quand le commentaire est rendu deux fois (vue détail sous la
//     modale), c'est la copie CACHÉE qui était repeinte
//   · like d'une bobine : purement cosmétique (pas de compteur, pas de
//     persistance, pas de sync, désynchronisé du fil)
//   · viewer de carnet et fiche événement IRL : ni like ni réaction emoji
//   · compteurs désynchronisés entre une carte et sa fiche ouverte par-dessus
//
// Aucune écriture Supabase : les fonctions de sync sont neutralisées après boot.
const { test, expect } = require("@playwright/test");
const { bootOnboarded, sansDonneesDistantes, lireAction } = require("./app-helper");

// Neutralise, POUR CETTE SUITE SEULEMENT, l'optimisation de peinture
// `.post { content-visibility: auto; contain-intrinsic-size: auto 320px }`
// (styles.css). Elle fait varier la BOÎTE des cartes pendant que Playwright
// prépare un clic : la cible bouge entre le test de stabilité et le geste, d'où
// « element is not stable » pendant 15 s, ou un point qui retombe sur
// l'<article> au lieu du bouton. Ce n'est pas la logique de like — ce que ces
// tests exercent — mais une optimisation de rendu dont ils héritent.
//
// ⚠️ `addInitScript` et non `addStyleTag` : la suite contient un `page.reload()`
// (l. « ma réaction emoji survit à un rechargement »), qui emporterait une
// balise ajoutée après coup. Un script d'initialisation se rejoue à CHAQUE
// navigation. Il survit aussi aux reconstructions du fil : le style vit dans
// `<head>`, que réécrire `#feedList` ne touche pas.
//
// Cette neutralisation n'affaiblit AUCUNE assertion et ne masque pas UI-3A :
// les tests d'ui-v3-passerelle.spec.js exercent le vrai rendu, avec le CSS de
// production, y compris les tailles et le parcours tactile.
async function poserLayoutDeterministe(page) {
  await page.addInitScript(() => {
    var poser = function () {
      if (document.getElementById("__e2e_layout_determin")) return;
      var st = document.createElement("style");
      st.id = "__e2e_layout_determin";
      st.textContent = "#feedList > .post { content-visibility: visible !important;"
        + " contain-intrinsic-size: none !important; }";
      (document.head || document.documentElement).appendChild(st);
    };
    if (document.head) poser();
    else document.addEventListener("DOMContentLoaded", poser, { once: true });
  });
}

async function bootInteractions(page) {
  // AVANT la navigation : `bootOnboarded` fait le `goto`, et un script
  // d'initialisation enregistré après lui ne s'appliquerait qu'au chargement
  // suivant.
  await poserLayoutDeterministe(page);
  // ⚠️ ET C'EST POUR LA MÊME RAISON QUE CELLE-CI EST ICI, pas plus bas. Le stub
  // `window.supaLoadPosts` du `page.evaluate` qui suit arrive APRÈS le `goto` :
  // la requête du boot est déjà partie et, en CI, elle rapporte les vraies
  // publications de production. Elles disputent alors sa place au post semé dans
  // les 20 que `renderFeed` peint, et ce fichier échoue sur des PR qui ne le
  // touchent pas. Détail mesuré dans `app-helper.js`.
  await sansDonneesDistantes(page);
  await bootOnboarded(page);
  await page.evaluate(() => {
    // ⚠️ supaSetPostLike est stubbé à part : il doit répondre { ok:true }, pas
    // `null` — un like dont l'écriture n'est pas confirmée est désormais ANNULÉ.
    window.supaSetPostLike = async () => ({ ok: true, error: null });
    // ⚠️ supaLoadPosts manquait à la liste ci-dessous, et c'était LA cause des
    // flakes de ce fichier (trois tests différents, l. 112/126/142, sur trois
    // exécutions complètes en août 2026). Plusieurs chemins font
    // `state.supabasePosts = posts.concat(extra)` : un chargement différé qui
    // se termine APRÈS seedServerPost remplaçait le tableau en bloc et faisait
    // disparaître le post semé. Le symptôme (« element detached », « not
    // stable ») ressemblait à une course de rendu — c'en était une de DONNÉES.
    // Renvoie [] et non null : les appelants font `.concat()` sur le résultat.
    window.supaLoadPosts = async () => [];
    window.supaLoadEventPosts = async () => [];
    ["supaAddComment", "supaCommentInteract", "supaCommentRemoveLike",
      "supaCommentRemoveReactions", "supaLoadComments", "supaLoadCommentInteractions",
      "supaInsertNotif", "supaSetEventLike", "supaAddEventReaction", "supaRemoveEventReaction",
      "supaLoadEventReactions", "supaLoadEventComments", "supaAddEventComment",
      "supaSetCdvLiveLike", "supaSetStepLike", "supaLoadCdvLiveLikes", "supaReactCdvLive",
      "supaRemoveCdvLiveReaction", "supaAddCdvLiveComment", "supaPublishCdvLive",
      "supaAddCdvLiveStep", "supaRefreshCdvLives", "supaLoadCdvLives",
      "supaTrack"].forEach((fn) => { window[fn] = async () => null; });
    localStorage.removeItem("passio_cdv_lives");
  });
  // Garde anti-course : sous charge (suite complète), des tâches différées du boot
  // pouvaient encore re-rendre un écran APRÈS le début du test et écraser le DOM
  // que l'on venait de mesurer. On attend que les renderers utilisés ici soient
  // tous prêts avant d'agir.
  // ⚠️ `state` est déclaré `let state = null` (app-01) : un `let` de haut niveau
  // ne crée PAS de propriété sur window — tester `window.state` renvoie toujours
  // undefined et le garde n'aurait jamais pu passer. On passe par le binding
  // global via typeof, comme le reste de la suite.
  await page.waitForFunction(
    // ⚠️ ADR-011 §6 : `renderCdvScreen` et `openVlogViewer` sont partis avec le
    // Carnet de voyage. Les laisser ici faisait échouer les 14 tests du fichier
    // — pas sur ce qu'ils mesurent, mais sur ce garde, qui n'atteignait jamais
    // sa condition et expirait à 20 s. Un garde de disponibilité ne doit nommer
    // que les fonctions que les tests utilisent VRAIMENT.
    () => ["renderIRL", "renderFeed", "addEmojiToPost"]
      .every((f) => typeof window[f] === "function")
      && typeof state !== "undefined" && !!state && !!state.onboarded,
    null, { timeout: 20000 }
  );
}

// Attend que le fil ait CESSÉ de se re-rendre.
//
// Le garde de bootInteractions vérifie que les renderers EXISTENT ; il ne dit
// rien de ceux qui vont encore s'exécuter. Sous charge (suite complète), une
// tâche différée du boot re-rend le fil APRÈS le retour du helper : le nœud que
// le locator vient de résoudre est alors détaché, et le clic échoue avec
// « element is not stable » ou « element was detached from the DOM ».
//
// Symptôme observé les 15/08 sur trois exécutions complètes : trois tests
// DIFFÉRENTS de ce fichier (l. 112, 126, 142) ont floté à tour de rôle. Ce
// n'était donc pas un bug produit mais la fragilité commune de leur mise en
// place — un flaky qui érode la confiance dans le gate, et un gate auquel on ne
// croit plus finit désactivé.
//
// On attend que le MÊME nœud DOM survive à trois rafraîchissements consécutifs.
// Pas de délai fixe : un délai est toujours trop court sur machine chargée et
// toujours trop long sinon.
async function attendreFilStable(page, id) {
  const sel = `[data-postid="${id}"] [data-action="like"]`;
  try {
    await page.waitForSelector(sel, { timeout: 15000 });
  } catch (e) {
    // Le post était là (le seed l'a vu) et il n'y est plus. Dire LEQUEL des deux
    // a lâché : l'état applicatif, ou seulement son rendu.
    const etat = await page.evaluate(() => ({
      dansEtat: (state.supabasePosts || []).some((p) => p.id === "p_srv_test"),
      nbSupabase: (state.supabasePosts || []).length,
      nbNoeuds: document.querySelectorAll("[data-postid]").length,
    })).catch(() => null);
    throw new Error(`le post semé a DISPARU du fil après y être entré\n`
      + `état : ${etat ? JSON.stringify(etat) : "indisponible"}\n`
      + `(dansEtat=false ⇒ state.supabasePosts a été remplacé ; dansEtat=true ⇒ le rendu l'omet)\n${e.message}`);
  }
  // Compteurs de diagnostic : quand cette attente expire, on veut savoir POURQUOI.
  // « Le nœud a été remplacé 900 fois » et « le nœud a disparu du DOM » appellent
  // des corrections opposées ; sans le chiffre, on choisit à pile ou face.
  await page.evaluate(() => { window.__filRef = null; window.__filRect = null; window.__filStable = 0; window.__filDiag = { sondages: 0, remplacements: 0, absences: 0, deplacements: 0, animations: 0 }; });
  try {
    await page.waitForFunction((s) => {
    const n = document.querySelector(s);
    const d = window.__filDiag; if (d) d.sondages++;
    if (!n) { if (d) d.absences++; window.__filRef = null; window.__filRect = null; window.__filStable = 0; return false; }
    // ⚠️ L'identité du nœud ne suffit PAS : Playwright, lui, exige que l'élément
    // ne BOUGE plus (« element is not stable »), et deux choses le déplacent ici
    // sans le remplacer — l'animation `like-pop` (`transform: scale()`, 0,32 s)
    // et la ligne que la passerelle UI-3A ajoute à la carte APRÈS la peinture.
    // On attend donc la même géométrie, arrondie au pixel, sur des sondages
    // consécutifs : c'est exactement la propriété que le clic suivant réclame.
    //
    // ⚠️ Échantillonner la géométrie NE SUFFIT PAS à couvrir `like-pop`, et c'est
    // le trou par lequel ce fichier a fait rougir la CI (reproduit le 2026-08-28
    // sous `Emulation.setCPUThrottlingRate {rate:30}` : « element is not stable »
    // sur le SECOND clic, puis dépassement du budget de 45 s). Les keyframes
    // `likePopKf` partent de `scale(1)` et y reviennent (styles.css l. 443) : la
    // boîte au repos et la boîte au tout début de l'animation sont IDENTIQUES au
    // pixel près. Sur une machine lente, les trois sondages consécutifs (150 ms)
    // tiennent entièrement dans le début de l'animation de 320 ms et lisent trois
    // fois la même géométrie — on déclare « stable » un bouton qui est en train de
    // grossir. Playwright, qui échantillonne par requestAnimationFrame et non par
    // intervalle, le rattrape ensuite en plein rebond, rejoue son action, et ces
    // secondes-là sortent du budget du test.
    //
    // ⚠️ Et le bouton n'est pas le seul à bouger : mesuré au même moment, TREIZE
    // transitions CSS tournaient sur ses ANCÊTRES — `max-height`, `opacity`,
    // `margin`, `padding` sur `.profile-strip`, `.mood-selector` et
    // `.stories-row`, soit l'en-tête rétractable du fil (`.chrome-collapsed`,
    // styles.css l. 7836-7840, 260 ms). Ces trois blocs sont AU-DESSUS de
    // `#feedList` : tant qu'ils se replient, chaque carte glisse verticalement.
    // Le décalage est inférieur au pixel (top : 407,3 → 407,4 → 407,5 → 407,3),
    // donc l'arrondi au pixel de la version précédente l'effaçait complètement et
    // déclarait « stable » un fil encore en mouvement. Playwright, lui, compare la
    // boîte NON arrondie : il voyait le mouvement, refusait le clic (« element is
    // not stable »), rejouait — et ces secondes-là sortaient du budget de 45 s.
    //
    // On attend donc les deux conditions observables que le clic réclame vraiment :
    // ① plus aucune animation ni transition en cours sur le bouton, sur un de ses
    // ancêtres ou sur un de ses descendants — les seuls nœuds capables de déplacer
    // ou redimensionner sa boîte. Les animations INFINIES sont écartées : elles ne
    // s'arrêtent jamais, donc les attendre serait attendre l'éternité ;
    // ② la géométrie, ARRONDIE AU PIXEL, identique sur des sondages consécutifs.
    //
    // ⚠️ L'arrondi n'est pas une négligence, c'est la contrepartie du point ①.
    // Une première version de ce garde comparait la géométrie EXACTE, au motif que
    // c'est le critère de Playwright. Mesuré : l'attente y expirait, ou n'aboutissait
    // que par chance. La cause a été identifiée, et ce n'est PAS du bruit décoratif :
    // c'est le DÉFAUT PRODUIT décrit en tête du test « l'écriture serveur reçoit
    // l'INTENTION… » (js/app-09-boot-pwa.js l. 1662-1677). Sous CPU ralenti,
    // l'en-tête rétractable du fil se replie et se déplie tout seul deux fois par
    // seconde, indéfiniment ; l'ancrage de défilement de Chrome compense presque
    // exactement, et il reste une oscillation permanente de ±0,5 px sur chaque carte
    // (top : 407,3 → 407,4 → 407,5 → 407,3 ; mesuré : 19 bascules en 10 s à
    // `rate: 35`, 0 bascule sans ralentissement). Exiger l'égalité au bit près, ce
    // serait exiger que ce défaut s'arrête : il ne s'arrête pas, et le test
    // expirerait en accusant le mauvais coupable au lieu de le nommer.
    // L'arrondi absorbe donc cette oscillation, et le point ① couvre le seul cas
    // que l'arrondi masquait : `like-pop`, dont les keyframes partent de `scale(1)`
    // et y reviennent (styles.css l. 443), et dont le début est indistinguable du
    // repos une fois arrondi.
    let anims = [];
    try {
      anims = document.getAnimations().filter((a) => {
        const t = a.effect && a.effect.target;
        if (!t || !t.nodeType) return false;
        if (!(t === n || (t.contains && t.contains(n)) || n.contains(t))) return false;
        if (a.playState !== "running" && a.playState !== "pending") return false;
        try { if (a.effect.getComputedTiming().iterations === Infinity) return false; } catch (e) {}
        return true;
      });
    } catch (e) { anims = []; }
    const anime = n.classList.contains("like-pop") || anims.length > 0;
    if (anime) {
      if (d) d.animations++;
      window.__filRef = null; window.__filRect = null; window.__filStable = 0;
      return false;
    }
    const r = n.getBoundingClientRect();
    const cle = [r.top, r.left, r.width, r.height].map(Math.round).join(":");
    if (window.__filRef === n && window.__filRect === cle) { window.__filStable = (window.__filStable || 0) + 1; }
    else {
      if (d && window.__filRef) { if (window.__filRef === n) d.deplacements++; else d.remplacements++; }
      window.__filRef = n; window.__filRect = cle; window.__filStable = 1;
    }
    return window.__filStable >= 3;
    // ⚠️ polling par INTERVALLE, jamais "raf" : requestAnimationFrame ne se
    // déclenche pas sur une page qui ne compose pas de frames — ce qui est le
    // cas en headless, et plus encore sous charge parallèle. Avec "raf" cette
    // attente expirait alors que le fil était parfaitement stable : le garde
    // ne s'exécutait tout simplement jamais.
  }, sel, { polling: 50, timeout: 15000 });
  } catch (e) {
    const d = await page.evaluate(() => window.__filDiag).catch(() => null);
    throw new Error(`attendreFilStable a expiré sur ${sel}\n`
      + `diagnostic : ${d ? `${d.sondages} sondages, ${d.remplacements} remplacements de nœud, ${d.deplacements} déplacements, ${d.absences} absences, ${d.animations} sondages pendant une animation` : "indisponible"}\n`
      + `(remplacements élevés = le fil se re-rend en boucle ; déplacements élevés = la mise en page bouge encore ; absences élevées = le post n'est plus dans le DOM ; animations élevées = une animation ne se termine jamais sur le bouton)\n${e.message}`);
  }
}

// Rend le fil non vide : sans passion sélectionnée, le fil est vide PAR DESIGN.
async function showFeed(page) {
  const id = await page.evaluate(() => {
    const posts = allFeedPosts().filter((p) => p.type !== "vlog");
    _activeFeedPassions.add(posts[0].passion);
    window._feedDomSig = null;
    renderFeed();
    return document.querySelector("#feedList [data-postid]").getAttribute("data-postid");
  });
  await attendreFilStable(page, id);
  return id;
}

// Injecte dans le fil un post « qui existe en base » (fromSupabase) et arme une
// session Supabase factice : c'est la SEULE configuration où likePost écrit côté
// serveur (le contenu de démo, lui, n'écrit rien). `writeResult` = réponse de
// l'écriture. En mode `manual`, elle ne répond QUE sur appel de __releaseWrite() :
// c'est le seul moyen fiable d'observer l'état optimiste avant la réponse — un
// délai en millisecondes rend le test instable dès que la machine est chargée.
async function seedServerPost(page, { writeResult = { ok: true, error: null }, manual = false } = {}) {
  return page.evaluate(([res, isManual]) => {
    const passion = allFeedPosts().filter((p) => p.type !== "vlog")[0].passion;
    // ⚠️ LE FIXTURE EST LE SEUL POST SERVEUR, et c'est le point de la ligne
    // ci-dessous. Le stub de `supaLoadPosts` n'est posé qu'APRÈS `bootOnboarded`
    // (qui attend 2,5 s) : la première requête du démarrage a donc déjà ramené
    // le contenu RÉEL de la production, et il grossit de jour en jour.
    //
    // Ce que ça cassait, mesuré en CI le 2026-09-01 :
    // `{"dansEtat":true,"nbPosts":35,"nbNoeuds":20}` — le post semé était bien
    // dans l'état, mais le fil n'en peignait que 20. `renderFeed` peint en DEUX
    // temps (les `FAST` = 20 premières cartes tout de suite, le reste dans un
    // `requestIdleCallback` annulé par tout nouveau rendu) : au-delà de 20 posts,
    // le fixture tombait dans le second lot et pouvait n'arriver jamais.
    // `seedServerPostStable` échouait alors sur « le post semé n'a jamais atteint
    // le fil », trois tests d'affilée, sur `main` comme sur les branches.
    //
    // Vider le tableau rend la suite indépendante du contenu de production, ce
    // que le commentaire de `bootInteractions` réclamait déjà un cran plus haut
    // (« un chargement différé qui se termine APRÈS seedServerPost remplaçait le
    // tableau en bloc »). Aucune assertion n'y perd : ces tests observent le
    // comportement du like sur UN post serveur, jamais le voisinage.
    // Idempotent : le seed peut être rejoué (cf. seedServerPostStable), et deux
    // exemplaires du même post fausseraient tous les compteurs.
    state.supabasePosts = [];
    // ⚠️ ET LE SOCLE DE DÉMONSTRATION AVEC, pour la même raison exactement
    // (2026-09-02). Le raisonnement ci-dessus visait les publications de
    // PRODUCTION, alors le dernier concurrent restant était le socle local — et
    // il a fini par gagner : à 389 publications, le fixture (4 j'aime, donc
    // sous le plafond d'engagement) est repassé au-delà du 20e rang, et la
    // suite est retombée sur le MÊME message, `dansEtat: true` compris.
    // Un fil que le test prétend mesurer, il doit le posséder — quelle que soit
    // la provenance de ce qui le remplit.
    // ⚠️ APRÈS le calcul de `passion` ci-dessus, qui lit justement ce socle.
    // ⚠️ Les QUATRE tableaux : `_feedExtraPosts` survit aux écrasements de
    // `supabasePosts`, c'est précisément son rôle.
    state.seed.posts = [];
    state.userPosts = [];
    window._feedExtraPosts = [];
    state.supabasePosts.unshift({
      id: "p_srv_test", authorId: "u_autre", authorName: "Autre", authorEmoji: "✨",
      passion, mood: "all", type: "text", text: "post serveur", createdAt: Date.now(),
      likes: 4, liked: false, comments: [], fromSupabase: true,
    });
    // Le post semé est enregistré là où l'application range les posts qui doivent
    // SURVIVRE au remplacement en bloc `state.supabasePosts = posts.concat(extra)`
    // (app-02 l. 2952, app-08 l. 1645 et 5328, app-09 l. 271). C'est exactement ce
    // que fait `feedAddRealtimePost` pour un post reçu en direct : le fixture se
    // comporte donc comme un vrai post arrivé hors requête, au lieu d'attendre en
    // espérant qu'aucune requête ne soit encore en vol. Dédupliqué par id : le
    // seed peut être rejoué, et deux exemplaires fausseraient tous les compteurs.
    window._feedExtraPosts = (window._feedExtraPosts || []).filter((p) => p.id !== "p_srv_test");
    window._feedExtraPosts.push(state.supabasePosts[0]);
    _activeFeedPassions.add(passion);
    window._feedDomSig = null;
    renderFeed();
    // `supa` et `MY_UID` sont des liaisons de script (let) : on les affecte
    // directement, `window.X = …` ne les toucherait pas (cf. le piège `state`).
    supa = {}; MY_UID = "u_moi";
    window.__likeCalls = [];
    window.supaSetPostLike = function (postId, want) {
      window.__likeCalls.push({ postId, want });
      if (!isManual) return Promise.resolve(res);
      return new Promise((r) => { window.__releaseWrite = function () { r(res); }; });
    };
    return "p_srv_test";
  }, [writeResult, manual]);
}

/**
 * Variante stabilisée : à utiliser dès qu'on va CLIQUER sur le post semé.
 *
 * La course, mesurée et non supposée. Le seed injecte le post dans
 * `state.supabasePosts`, puis neutralise `supa`. Entre les deux, une requête du
 * boot encore EN VOL se résout et **remplace** le tableau : le post semé
 * disparaît du fil. Diagnostic relevé sous charge le 2026-08-16 —
 * `{"dansEtat":false,"nbSupabase":54}`, soit exactement le nombre de posts de la
 * table de production. C'est bien la requête du boot qui écrase le fixture.
 *
 * Le remède attaque la cause : on attend que cette requête ait ATTERRI avant de
 * semer. Après elle, plus personne ne remplace le tableau. Le réessai reste en
 * second rideau pour les cas non couverts.
 *
 * ⚠️ LE DIAGNOSTIC A DEUX BRANCHES, et seule la première était documentée ici.
 * `dansEtat: false` = la requête du boot a REMPLACÉ le tableau (le cas ci-dessus).
 * `dansEtat: true` = le post est bien en mémoire et le RENDU ne le montre pas —
 * il a perdu le classement face aux vraies publications, `renderFeed` ne peignant
 * que les 20 premières. Mesuré le 2026-09-01 : à 34 publications de production
 * engageantes, le post semé tombe 43e. C'est cette seconde branche que
 * `sansDonneesDistantes` ferme, en interdisant le chargement AVANT la
 * navigation — le seul moment où il est encore interceptable.
 *
 * Rien de tout cela ne masque un défaut produit : injecter un post à la main
 * dans une structure que l'application possède et reconstruit est une
 * construction de TEST. Un vrai post arrive PAR cette requête, jamais à côté.
 */
async function seedServerPostStable(page, opts) {
  const sel = `[data-postid="p_srv_test"] [data-action="like"]`;
  let id = null;

  // Sans réseau (ou si la requête échoue), le tableau reste vide : on n'attend
  // pas indéfiniment, on sème quand même. L'échec de cette attente n'est pas
  // l'échec du test.
  //
  // ⚠️ « supabasePosts non vide » n'est PAS une condition atteignable quand aucun
  // client Supabase réel n'a pu être construit : le SDK vient d'un CDN, donc sans
  // réseau `_supaReal` reste faux, aucune requête ne part, le tableau ne se
  // remplit jamais et cette attente brûlait ses 8 000 ms ENTIÈRES à chaque appel —
  // un tiers du budget de 45 s du test, dépensé à attendre un événement qui ne
  // peut pas se produire. On attend donc la vraie condition : « la requête du boot
  // a atterri, OU il n'y a jamais eu de requête ». Avec réseau (la CI), le sens est
  // inchangé — `_supaReal` est vrai et on attend bien les posts.
  await page.waitForFunction(() => (state.supabasePosts || []).length > 0 || !window._supaReal,
    null, { polling: 50, timeout: 8000 }).catch(() => {});
  for (let essai = 1; essai <= 4; essai++) {
    id = await seedServerPost(page, opts);
    try {
      await page.waitForSelector(sel, { timeout: 4000 });
      break;
    } catch (e) {
      if (essai === 4) {
        const etat = await page.evaluate(() => ({
          dansEtat: (state.supabasePosts || []).some((p) => p.id === "p_srv_test"),
          nbPosts: (state.supabasePosts || []).length,
          nbNoeuds: document.querySelectorAll("[data-postid]").length,
        })).catch(() => null);
        throw new Error(`le post semé n'a jamais atteint le fil après 4 tentatives\n`
          + `état : ${etat ? JSON.stringify(etat) : "indisponible"}\n`
          + `(dansEtat=false ⇒ une requête du boot a remplacé state.supabasePosts ; `
          + `dansEtat=true ⇒ le rendu ne l'affiche pas)`);
      }
    }
  }
  await attendreFilStable(page, id);
  return id;
}

test.describe("Interactions — like d'un post", () => {
  test("fil : le bouton ❤️ bascule dans les deux sens et persiste au re-rendu", async ({ page }) => {
    await bootInteractions(page);
    const id = await showFeed(page);
    const btn = page.locator(`[data-postid="${id}"] [data-action="like"]`);

    const before = await page.evaluate((i) => findPostAnywhere(i).likes || 0, id);
    await btn.click();
    await expect.poll(() => lireAction(btn)).toMatch(new RegExp(`❤️\\s*${before + 1}`));
    expect(await page.evaluate((i) => state.user.likedPosts.includes(i), id)).toBe(true);

    // Le compteur survit à un re-rendu complet du fil.
    await page.evaluate(() => { window._feedDomSig = null; renderFeed(); });
    await expect.poll(() => lireAction(page.locator(`[data-postid="${id}"] [data-action="like"]`))).toMatch(new RegExp(`❤️\\s*${before + 1}`));
  });

  test("écriture serveur refusée : le ❤️ optimiste est ANNULÉ (bouton + état)", async ({ page }) => {
    await bootInteractions(page);
    const id = await seedServerPostStable(page, { writeResult: { ok: false, error: { message: "RLS", code: "42501" } }, manual: true });
    const btn = page.locator(`[data-postid="${id}"] [data-action="like"]`);

    await btn.click();
    await expect.poll(() => lireAction(btn)).toMatch(/❤️\s*5/);   // optimiste : immédiat, sans attendre le réseau
    await page.evaluate(() => window.__releaseWrite());
    await expect.poll(() => lireAction(btn)).toMatch(/🤍\s*4/);   // puis annulé quand le serveur refuse
    expect(await page.evaluate(() => state.user.likedPosts.includes("p_srv_test"))).toBe(false);
    expect(await page.evaluate(() => findPostAnywhere("p_srv_test").likes)).toBe(4);
    expect(await page.evaluate(() => findPostAnywhere("p_srv_test").liked)).toBe(false);
  });

  test("fil reconstruit pendant l'attente : l'annulation touche le bouton VISIBLE", async ({ page }) => {
    // Le cœur du bug rapporté : garder la référence du bouton à travers l'attente
    // réseau. Si le fil est reconstruit entre le clic et la réponse, ce nœud est
    // détaché — le repeindre ne se voit nulle part.
    await bootInteractions(page);
    const id = await seedServerPostStable(page, { writeResult: { ok: false, error: { message: "réseau" } }, manual: true });
    await page.locator(`[data-postid="${id}"] [data-action="like"]`).click();
    await expect.poll(() => lireAction(page.locator(`[data-postid="${id}"] [data-action="like"]`))).toMatch(/❤️\s*5/);

    // Reconstruction complète du fil pendant que l'écriture est en vol : le bouton
    // cliqué est détaché, seul un nœud retrouvé APRÈS coup peut encore être vu.
    await page.evaluate(() => { window._feedDomSig = null; renderFeed(); });
    await page.evaluate(() => window.__releaseWrite());
    await expect.poll(() => lireAction(page.locator(`[data-postid="${id}"] [data-action="like"]`))).toMatch(/🤍\s*4/);
  });

  test("l'écriture serveur reçoit l'INTENTION de l'utilisateur, jamais son inverse", async ({ page }) => {
    // L'ancien supaToggleLike relisait post_likes pour déduire le sens : dès que
    // la base et l'état local divergeaient, le clic écrivait l'inverse de ce que
    // l'utilisateur voyait.
    //
    // ⚠️ DÉFAUT PRODUIT CONNU, NON CORRIGÉ ICI — js/app-09-boot-pwa.js l. 1662-1677.
    // Ce test a fait rougir `main` au hasard ; l'enquête du 2026-08-28 (CDP
    // `Emulation.setCPUThrottlingRate`, qui reproduit le runner chargé) a montré
    // qu'il ne s'agissait jamais d'une assertion fausse mais TOUJOURS d'un
    // dépassement du budget de 45 s, sur un `locator.click` bloqué en boucle par
    // « element is not stable ». La cause est en dehors de ce test :
    //
    //   l'en-tête rétractable du fil compare `dy = main.scrollTop - lastY` sans
    //   distinguer un défilement de l'UTILISATEUR d'un défilement que le repli
    //   vient lui-même de provoquer. Replier retire ~190 px AU-DESSUS de la zone
    //   visible ; l'ancrage de défilement de Chrome (`overflow-anchor: auto`,
    //   vérifié) rend ces 190 px en baissant `scrollTop` ; l'événement suivant lit
    //   `dy ≈ -190 < -4` et DÉPLIE ; déplier remet 190 px, l'ancrage remonte
    //   `scrollTop`, `dy ≈ +190 > 4` avec `y > 140` → REPLIE. Et ainsi de suite.
    //
    // Mesuré sur la carte du fil, sans le moindre geste : 19 bascules de
    // `.chrome-collapsed` en 10 s à `rate: 35` (≈ 2/s, régulières jusqu'au bout,
    // amplitude résiduelle 0,92 px après compensation) contre 0 bascule en 599
    // frames sans ralentissement. Le garde `ticking` (requestAnimationFrame) avale
    // le rebond dans la même frame tant que les frames sont fréquentes : c'est
    // pour cela que le défaut est INVISIBLE sur machine rapide et permanent dès
    // qu'elle rame. Coût réel : l'en-tête du fil qui clignote tout seul et du CPU
    // brûlé en continu, sur l'appareil déjà le plus chargé.
    //
    // ✅ CORRIGÉ DEPUIS, le 2026-08-29, mais PAS ici : la bascule elle-même a été
    // RETIRÉE (les passions, les moods et les stories restent affichés en
    // permanence — cf. la fin de `js/app-09-boot-pwa.js` et
    // `tests/e2e/entete-fil-permanent.spec.js`), donc plus aucune transition de
    // hauteur ne tourne au-dessus du fil pendant le défilement. Le garde de
    // stabilité ci-dessous reste utile pour `like-pop` et n'a pas bougé.
    //
    // Ce lot-ci ne touchait qu'au test, et ne masquait rien : rien dans ce
    // fichier ne neutralise `.chrome-collapsed`. Ce qui y est
    // corrigé, c'est ce qui relevait du test — une attente sur une condition
    // inatteignable hors ligne (cf. seedServerPostStable) et un garde de stabilité
    // aveugle à `like-pop` (cf. attendreFilStable).
    //
    // ⚠️ `test.slow()` triple le budget, il n'endort rien : le test continue de
    // n'attendre que des conditions observables et finit aussi vite que la machine
    // le permet. C'est la seule réponse honnête tant que le défaut ci-dessus force
    // Playwright à rejouer ses clics — un budget calibré sur une machine au repos
    // n'est pas une assertion, c'est un pari sur la charge du runner.
    test.slow();
    await bootInteractions(page);
    const id = await seedServerPostStable(page);
    const btn = page.locator(`[data-postid="${id}"] [data-action="like"]`);

    await btn.click();
    await expect.poll(() => lireAction(btn)).toMatch(/❤️\s*5/);
    // Lève le verrou anti-double-clic explicitement : l'attendre en temps réel
    // (800 ms) rend le test instable dès que la machine est chargée, et ce n'est
    // pas le verrou qu'on teste ici mais le SENS de l'écriture.
    await page.evaluate(() => _likePending.clear());
    // Le premier clic a repeint le bouton : le nœud a pu être remplacé. On
    // attend qu'il se soit re-stabilisé avant le second clic, sinon celui-ci
    // part sur un nœud en train d'être détaché (« element is not stable »).
    await attendreFilStable(page, id);
    await btn.click();
    await expect.poll(() => lireAction(btn)).toMatch(/🤍\s*4/);
    expect(await page.evaluate(() => window.__likeCalls)).toEqual([
      { postId: id, want: true }, { postId: id, want: false },
    ]);
  });

  test("contenu de démo : aucune écriture serveur (elle partirait en orphelin)", async ({ page }) => {
    await bootInteractions(page);
    // ⚠️ On choisit EXPLICITEMENT un post de démo (présent dans state.seed.posts),
    // au lieu de prendre le premier post rendu : le classement du fil peut placer
    // un post utilisateur en tête, et l'écriture serveur est alors parfaitement
    // légitime — le test échouait alors sans qu'aucun code soit en cause.
    const id = await page.evaluate(() => {
      const demo = (state.seed.posts || []).find((p) => p.type !== "vlog");
      _activeFeedPassions.add(demo.passion);
      window._feedDomSig = null;
      renderFeed();
      return demo.id;
    });
    await expect(page.locator(`[data-postid="${id}"]`)).toHaveCount(1);
    await page.evaluate(() => {
      supa = {}; MY_UID = "u_moi";
      window.__likeCalls = [];
      window.supaSetPostLike = function (postId, want) {
        window.__likeCalls.push({ postId, want });
        return Promise.resolve({ ok: true, error: null });
      };
    });
    await page.locator(`[data-postid="${id}"] [data-action="like"]`).click();
    await expect.poll(() => lireAction(page.locator(`[data-postid="${id}"] [data-action="like"]`))).toMatch(/❤️/);
    expect(await page.evaluate(() => window.__likeCalls)).toEqual([]);
  });

  // ⚠️ TROIS CAS « carnet / CDV » ONT ÉTÉ RETIRÉS avec la fonctionnalité
  // (ADR-011 §5) : la carte de carnet, son viewer plein écran et la pastille
  // de réaction qu'ils portaient n'existent plus. Les mêmes garanties — le
  // bouton VISIBLE suit l'état, la pastille se met à jour en place — restent
  // vérifiées sur le fil, la fiche d'activité et la bobine, dans ce fichier.

  // (idem — cas retiré avec la fonctionnalité, cf. ci-dessus.)

  // (idem — cas retiré avec la fonctionnalité, cf. ci-dessus.)
});

test.describe("Interactions — like d'un commentaire", () => {
  test("le bouton VISIBLE se met à jour même quand le commentaire est rendu deux fois", async ({ page }) => {
    await bootInteractions(page);
    const id = await showFeed(page);

    // openPost rend le commentaire une 1re fois, openComments une 2e par-dessus :
    // c'est la configuration exacte qui cassait le patch DOM.
    const cid = await page.evaluate(async (i) => {
      openPost(i);
      await openComments(i);
      document.getElementById("newComment").value = "commentaire de test";
      submitComment(i);
      return findPostAnywhere(i).comments.find((c) => c.text === "commentaire de test").id;
    }, id);

    // Attend que les DEUX rendus soient posés (c'est la condition du bug).
    await expect(page.locator(`[data-cmtlike="${cid}"]`)).toHaveCount(2);

    const visible = page.locator(`#commentsBox [data-cmtlike="${cid}"]`);
    await expect(visible).toHaveText(/🤍\s*0/);
    await visible.click();
    await expect(visible).toHaveText(/❤️\s*1/);
    // Le cœur est rouge dès un j'aime (2026-11-30) : « aimé par MOI » se lit à la classe.
    await expect(visible).toHaveClass(/\bliked\b/);

    // TOUTES les copies suivent (sinon rouvrir l'autre vue afficherait l'ancien état).
    const all = await page.locator(`[data-cmtlike="${cid}"]`).allTextContents();
    expect(all.every((t) => /❤️\s*1/.test(t))).toBe(true);

    // Et le toggle inverse fonctionne.
    await visible.click();
    await expect(visible).toHaveText(/🤍\s*0/);
    await expect(visible).not.toHaveClass(/\bliked\b/);
  });

  // Régression 2026-08-09 : dans l'APERÇU du fil (2 commentaires sous la carte),
  // le bouton like du commentaire n'avait pas de [data-cmtlike] → le patch central
  // _patchCmtLike ne le repeignait jamais et l'état « aimé » était calculé sans
  // MY_UID → le like semblait « ne pas fonctionner » sur cette surface.
  test("aperçu du fil : liker un commentaire met à jour le bouton visible", async ({ page }) => {
    await bootInteractions(page);
    const id = await showFeed(page);
    const cid = await page.evaluate((i) => {
      const p = findPostAnywhere(i);
      p.comments = p.comments || [];
      p.comments.unshift({ id: "c_prev_1", authorId: "u_autre", authorName: "Alice", text: "coucou", createdAt: Date.now(), likes: 0, likedBy: [] });
      window._feedDomSig = null; renderFeed();
      return "c_prev_1";
    }, id);

    const like = page.locator(`#feedList [data-postid="${id}"] .comment[data-commentid="${cid}"] [data-cmtlike="${cid}"]`);
    // LOT-30 (FIL-C26) : l'aperçu n'écrit plus « 0 » — non aimé = « 🤍 » seul.
    await expect(like).toHaveText(/^\s*🤍\s*$/);
    await like.click();
    expect(await page.evaluate((i) => findPostAnywhere(i).comments.find(c => c.id === "c_prev_1").likes, id)).toBe(1);
    await expect(like).toHaveText(/❤️\s*1/);
    // L'état survit à un re-rendu du fil (calcul « aimé » sur toutes mes identités).
    await page.evaluate(() => { window._feedDomSig = null; renderFeed(); });
    await expect(page.locator(`#feedList [data-postid="${id}"] [data-cmtlike="${cid}"]`)).toHaveText(/❤️\s*1/);
    // Le cœur rouge ne dit plus « aimé par moi » (rouge dès un j'aime) : la classe, si.
    await expect(page.locator(`#feedList [data-postid="${id}"] [data-cmtlike="${cid}"]`)).toHaveClass(/\bliked\b/);
  });

  // Régression 2026-08-09 : « répondre » depuis la modale insérait le champ dans
  // la 1re copie [data-commentid] du document — souvent l'aperçu du fil CACHÉ sous
  // la modale → le champ s'ouvrait invisible (« répondre ne marche pas »).
  test("répondre depuis la modale ouvre le champ dans la copie visible", async ({ page }) => {
    await bootInteractions(page);
    const id = await showFeed(page);
    const cid = await page.evaluate(async (i) => {
      const p = findPostAnywhere(i);
      p.comments = p.comments || [];
      p.comments.unshift({ id: "c_rep_1", authorId: "u_autre", authorName: "Alice", text: "salut", createdAt: Date.now(), likes: 0, likedBy: [] });
      window._feedDomSig = null; renderFeed();
      await openComments(i);
      return "c_rep_1";
    }, id);

    await expect(page.locator(`[data-commentid="${cid}"]`)).toHaveCount(2); // aperçu + modale
    await page.locator(`#commentsBox [data-commentid="${cid}"] .comment-action[title="Répondre"]`).click();
    // Le champ apparaît DANS la modale (copie cliquée), pas dans l'aperçu caché.
    await expect(page.locator(`#commentsBox [data-commentid="${cid}"] .comment-reply-input`)).toHaveCount(1);
    await expect(page.locator(`#feedList [data-commentid="${cid}"] .comment-reply-input`)).toHaveCount(0);
  });
});

test.describe("Interactions — événement IRL", () => {
  test("la fiche événement expose un like ET une réaction emoji", async ({ page }) => {
    await bootInteractions(page);
    await page.evaluate(() => { goTo("irl"); renderIRL(); });
    const evId = await page.locator("#screen-irl [data-evlike]").first().getAttribute("data-evlike");

    await page.evaluate((i) => openEventDetails(i), evId);
    // Avant : la fiche ne permettait QUE de commenter.
    await expect(page.locator(`#eventDetailPage [data-evlike="${evId}"]`)).toHaveCount(1);
    await expect(page.locator("#eventDetailPage .post-action[onclick*=showEmojiPickerForEvent]")).toHaveCount(1);
  });

  test("le compteur de like reste synchronisé entre la carte et la fiche", async ({ page }) => {
    await bootInteractions(page);
    await page.evaluate(() => { goTo("irl"); renderIRL(); });
    const evId = await page.locator("#screen-irl [data-evlike]").first().getAttribute("data-evlike");

    await page.evaluate((i) => openEventDetails(i), evId);
    await page.locator(`#eventDetailPage [data-evlike="${evId}"]`).click();

    const detail = (await page.locator(`#eventDetailPage [data-evlike="${evId}"]`).textContent()).trim();
    const card = (await page.locator(`#screen-irl [data-evlike="${evId}"]`).textContent()).trim();
    expect(detail).toBe(card);
    expect(await page.evaluate((i) => state.user.likedEvents.includes(i), evId)).toBe(true);
  });

  test("une réaction emoji remplace la précédente puis se retire au second tap", async ({ page }) => {
    await bootInteractions(page);
    await page.evaluate(() => { goTo("irl"); renderIRL(); });
    const evId = await page.locator("#screen-irl [data-evlike]").first().getAttribute("data-evlike");

    await page.evaluate((i) => applyEventEmojiReaction(i, ["🔥"]), evId);
    expect(await page.evaluate((i) => state.user.eventReactions[i], evId)).toBe("🔥");

    // Une seule réaction par personne : 🎉 REMPLACE 🔥.
    await page.evaluate((i) => applyEventEmojiReaction(i, ["🎉"]), evId);
    expect(await page.evaluate((i) => state.user.eventReactions[i], evId)).toBe("🎉");

    // Re-tap du même emoji = retrait.
    await page.evaluate((i) => applyEventEmojiReaction(i, ["🎉"]), evId);
    expect(await page.evaluate((i) => state.user.eventReactions[i], evId)).toBeFalsy();
  });

  test("ma réaction emoji survit à un rechargement (événement de démo)", async ({ page }) => {
    await bootInteractions(page);
    await page.evaluate(() => { goTo("irl"); renderIRL(); });
    const evId = await page.locator("#screen-irl [data-evlike]").first().getAttribute("data-evlike");
    await page.evaluate((i) => applyEventEmojiReaction(i, ["🔥"]), evId);

    await page.reload();
    await page.waitForFunction(() => typeof renderIRL === "function" && state && state.onboarded);
    await page.evaluate(() => { goTo("irl"); renderIRL(); });

    // Les compteurs de démo sont régénérés à chaque chargement : ma réaction
    // (elle, persistée) doit être REJOUÉE par-dessus, sinon elle disparaît.
    expect(await page.evaluate((i) => state.user.eventReactions[i], evId)).toBe("🔥");
    expect(await page.evaluate((i) => (window._eventLikes[i].emojiCounts || {})["🔥"] > 0, evId)).toBe(true);
  });
});

// ⚠️ LE CAS « live CDV » A ÉTÉ RETIRÉ avec le Carnet de voyage (ADR-011 §6).
// Ce qu'il garantissait — la carte de live épinglée porte bien une barre
// like / commentaire / emoji, défaut ② de l'en-tête de ce fichier — n'a plus de
// surface : `saveCdvLives`, `renderCdvScreen` et `.cdv-live-pinned` n'existent
// plus. Les cinq autres surfaces d'engagement (fil, post détail, événement IRL,
// commentaire, bobine) restent couvertes ci-dessus et ci-dessous ; c'est la
// FONCTIONNALITÉ qui disparaît, pas la garantie.

test.describe("Interactions — bobine", () => {
  test("le like d'une bobine est un VRAI like : compteur, persistance et parité avec le fil", async ({ page }) => {
    await bootInteractions(page);
    // Le seed de test ne contient pas de bobine : on en crée une (isReel + média,
    // les deux conditions retenues par buildReels).
    const reelId = await page.evaluate(() => {
      const id = "reel_test_1";
      state.userPosts.unshift({
        id, authorId: MY_UID || "me", authorName: "Audit QA", isReel: true,
        type: "video", passion: "musique", mood: "all", text: "Bobine de test",
        media: "https://example.test/v.mp4", image: "https://example.test/v.mp4",
        likes: 4, comments: [], createdAt: Date.now(),
      });
      saveState();
      return buildReels().some((r) => r.id === id) ? id : null;
    });
    expect(reelId, "la bobine de test doit être visible dans buildReels()").toBe("reel_test_1");

    const before = await page.evaluate((i) => findPostAnywhere(i).likes || 0, reelId);
    await page.evaluate((i) => { goTo("explore"); if (typeof openReels === "function") openReels(); toggleReelLike(i, document.querySelector(`[data-reellike="${i}"]`)); }, reelId);

    // Avant : aucun compteur n'existait et rien n'était persisté.
    expect(await page.evaluate((i) => findPostAnywhere(i).likes, reelId)).toBe(before + 1);
    expect(await page.evaluate((i) => state.user.likedPosts.includes(i), reelId)).toBe(true);
    await expect(page.locator(`[data-reellike="${reelId}"] .reel-action-label`)).toHaveText(String(before + 1));

    // Parité avec le fil : le même contenu ne peut pas être « aimé » d'un côté et
    // « non aimé » de l'autre.
    const likedInFeed = await page.evaluate((i) => {
      const p = findPostAnywhere(i);
      return (state.user.likedPosts || []).includes(p.id);
    }, reelId);
    expect(likedInFeed).toBe(true);
  });
});
