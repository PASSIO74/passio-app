// Du fil à la discussion, aucune réaction instantanée.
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
    () => ["renderIRL", "renderFeed", "openComments"]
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
  const sel = `[data-postid="${id}"] [data-cmtcount]`;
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

test.describe("Interactions — discussion", () => {
  test("la carte et la discussion n’exposent aucune réaction rapide", async ({ page }) => {
    await bootInteractions(page);
    const id = await showFeed(page);
    const carte = page.locator('#feedList [data-postid="' + id + '"]').first();
    await expect(carte.locator("[data-action=like], [data-postchip], [data-likers], [data-cmtlike]")).toHaveCount(0);
    await carte.locator("[data-cmtcount]").click();
    await expect(page.locator("#newComment")).toBeVisible();
    await expect(page.locator("#commentsBox [data-cmtlike], #commentsBox [aria-label=Réagir]")).toHaveCount(0);
  });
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
  });});
