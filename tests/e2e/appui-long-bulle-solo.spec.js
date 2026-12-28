// APPUI LONG SUR UNE BULLE DE PASSION = « SEULEMENT CELLE-CI » (2026-11-29)
//
// Demande de Benjamin : avec 25 passions, décocher toutes les autres pour n'en
// garder qu'une est trop long. Un appui long (≥ 500 ms) sur une bulle la
// sélectionne SEULE ; un tap reste une bascule. Trois rails : Fil, mon profil,
// profil visité. Le Fil éteint aussi « Suivis », sinon le geste mentirait.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function poser(page) {
  await bootOnboarded(page, null, 1, {});
  await page.evaluate(() => {
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.supaSavePassionState = async () => {};
    state.supabasePosts = [];
    window._feedExtraPosts = [];
    state.user.profiles = [
      { id: "pp_moto", name: "Benjamin", passion: "moto", emoji: "🏍", color: "#7c3aed", createdAt: 1 },
      { id: "pp_pod", name: "Benjamin", passion: "podcast", emoji: "🎙", color: "#7c3aed", createdAt: 2 },
      { id: "pp_voy", name: "Benjamin", passion: "voyage", emoji: "✈️", color: "#7c3aed", createdAt: 3 },
    ];
    state.user.currentProfileId = "pp_moto";
    state.seed.users = (state.seed.users || []).filter((u) => u.id !== "u_alice");
    state.seed.users.push({
      id: "u_alice", name: "Alice", profileEmoji: "🍳", avatar: "#8b5cf6", passion: "cuisine",
      passions: [{ id: "cuisine", emoji: "🍳" }, { id: "jardinage", emoji: "🌱" }, { id: "moto", emoji: "🏍" }],
    });
    setFeedPassions(["moto", "podcast", "voyage"]);
    state.feedFollowingOn = true;
    saveState();
    window._feedDomSig = null;
    goTo("feed");
    renderFeed();
  });
  await page.waitForTimeout(400);
}

async function appuiLong(page, selecteur, ms = 700) {
  const b = await page.locator(selecteur).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
  await page.waitForTimeout(300);
}

test("Fil : appui long = cette passion seule, « Suivis » éteint ; le relâchement ne rebascule pas", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="podcast"]');
  const vu = await page.evaluate(() => ({
    sel: Array.from(_activeFeedPassions),
    persiste: state.selectedFeedPassions,
    suivis: feedFollowingSelected(),
    actives: Array.from(document.querySelectorAll('#profileStrip .profile-tile[aria-pressed="true"]')).map((t) => t.getAttribute("data-passion-tile")),
  }));
  expect(vu.sel).toEqual(["podcast"]);
  expect(vu.persiste).toEqual(["podcast"]);
  expect(vu.suivis, "« Suivis » ne doit plus nourrir le fil").toBe(false);
  expect(vu.actives).toEqual(["podcast"]);
});

test("Fil : un tap reste une bascule (aucun solo)", async ({ page }) => {
  await poser(page);
  await page.locator('#profileStrip [data-passion-tile="podcast"]').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => Array.from(_activeFeedPassions).sort())).toEqual(["moto", "voyage"]);
  expect(await page.evaluate(() => feedFollowingSelected())).toBe(true);
});

test("Fil : appui long sur « Suivis » = Suivis seul", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="__suivis__"]');
  expect(await page.evaluate(() => Array.from(_activeFeedPassions))).toEqual([]);
  expect(await page.evaluate(() => feedFollowingSelected())).toBe(true);
});

test("Fil : un glissé (défilement du rail) n'est pas un appui long", async ({ page }) => {
  await poser(page);
  const b = await page.locator('#profileStrip [data-passion-tile="podcast"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => Array.from(_activeFeedPassions).length)).toBeGreaterThan(1);
});

test("Mon profil : appui long = cette passion seule", async ({ page }) => {
  await poser(page);
  await page.evaluate(() => { state.user.profilePassionIds = ["pp_moto", "pp_pod", "pp_voy"]; saveState(); goTo("profiles"); });
  await page.waitForTimeout(700);
  await appuiLong(page, '#v9ProfilePassions [data-passion-tile="pp_voy"]');
  expect(await page.evaluate(() => state.user.profilePassionIds)).toEqual(["pp_voy"]);
  expect(await page.evaluate(() => state.user.profilePostFilterId)).toBe("pp_voy");
});

test("Profil visité : appui long = cette passion seule", async ({ page }) => {
  await poser(page);
  await page.evaluate(async () => { await openUserProfile("u_alice", "seed"); });
  await page.waitForTimeout(800);
  await page.evaluate(() => { setVisitedPassion("cuisine"); setVisitedPassion("moto"); });
  await page.waitForTimeout(200);
  await appuiLong(page, '#visitedPassions [data-passion-tile="jardinage"]');
  expect(await page.evaluate(() => Array.from(window._visited.passionSel))).toEqual(["jardinage"]);
});

// ── L'aide qui l'annonce (2026-11-29, « une bulle explicative au démarrage
// des nouveaux membres ») : après `feed_auteur`, jamais avec elle, une fois.
test("Aide : après « Compris » sur l'aide du Fil, l'aide de l'appui long prend la suite, une seule fois", async ({ page }) => {
  await poser(page);
  // Laisser partir ce que les rendus du démarrage ont déjà programmé, puis repartir de zéro.
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.querySelectorAll(".passio-hint").forEach((x) => x.remove());
    state.hintsVus = {}; saveState();
    window._feedDomSig = null; renderFeed();
  });
  const aide = page.locator(".passio-hint");
  await expect(aide).toHaveCount(1);
  await expect(aide).toHaveAttribute("data-hint", "feed_auteur");
  await page.click(".passio-hint .passio-hint-ok");
  await expect(aide).toHaveAttribute("data-hint", "bulles_appui_long");
  await expect(aide).toContainText("Reste appuyé sur une bulle");
  await expect(aide).toHaveCount(1);
  await page.click(".passio-hint .passio-hint-ok");
  await expect(aide).toHaveCount(0);
  await page.evaluate(() => { window._feedDomSig = null; renderFeed(); });
  await page.waitForTimeout(900);
  await expect(aide, "vue une fois, elle ne revient pas").toHaveCount(0);
});

test("Aide : pas d'aide de l'appui long avec une seule passion", async ({ page }) => {
  await poser(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.querySelectorAll(".passio-hint").forEach((x) => x.remove());
    state.user.profiles = state.user.profiles.slice(0, 1);
    setFeedPassions(["moto"]);
    state.hintsVus = { feed_auteur: true }; saveState();
    window._feedDomSig = null; renderFeed();
  });
  await page.waitForTimeout(900);
  await expect(page.locator(".passio-hint")).toHaveCount(0);
  expect(await page.evaluate(() => !!(state.hintsVus || {}).bulles_appui_long)).toBe(false);
});

// Contre-revue (P1) : un appui tenu longtemps (1,6 s) ne doit pas laisser passer
// le clic de relâchement — la fenêtre qui l'avale part du RELÂCHEMENT.
test("Appui tenu 1,6 s : le relâchement ne rebascule pas la bulle (Fil et profil)", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="voyage"]', 1600);
  expect(await page.evaluate(() => Array.from(_activeFeedPassions))).toEqual(["voyage"]);
  // Et le tap SUIVANT reste un vrai tap (rien d'avalé en trop).
  await page.locator('#profileStrip [data-passion-tile="moto"]').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => Array.from(_activeFeedPassions).sort())).toEqual(["moto", "voyage"]);

  await page.evaluate(() => { state.user.profilePassionIds = ["pp_moto", "pp_pod"]; saveState(); goTo("profiles"); });
  await page.waitForTimeout(700);
  await appuiLong(page, '#v9ProfilePassions [data-passion-tile="pp_pod"]', 1600);
  expect(await page.evaluate(() => state.user.profilePassionIds)).toEqual(["pp_pod"]);
});

// Contre-revue (P2) : une fermeture qui DÉGAGE l'écran (feuille, navigation)
// n'enchaîne pas l'aide suivante — seul « Compris » le fait.
test("Aide : fermer l'aide du Fil sans « Compris » n'enchaîne rien", async ({ page }) => {
  await poser(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.querySelectorAll(".passio-hint").forEach((x) => x.remove());
    state.hintsVus = {}; saveState();
    window._feedDomSig = null; renderFeed();
  });
  await expect(page.locator(".passio-hint")).toHaveAttribute("data-hint", "feed_auteur");
  await page.evaluate(() => fermerHint());
  await page.waitForTimeout(1000);
  await expect(page.locator(".passio-hint")).toHaveCount(0);
  // Ni par-dessus une modale ouverte.
  await page.evaluate(() => { openModal("<p>modale</p>"); });
  expect(await page.evaluate(() => montrerAideBullesAppuiLong())).toBe(false);
});

// ── LE FOCUS SE DÉFAIT (2026-11-29, retour de Benjamin : « il faut tout recocher
// après ; on pourrait pas juste désélectionner la passion focus et revenir à la
// normale ? »). Toucher la bulle focus — ou y rester appuyé — rétablit la
// sélection d'avant ; un appui long sur une autre bulle déplace le focus et
// garde la même mémoire ; un tap ailleurs fait sortir du focus.
const selFil = (page) => page.evaluate(() => ({ p: Array.from(_activeFeedPassions).sort(), s: feedFollowingSelected() }));

test("Focus Fil : toucher la bulle focus rétablit toutes les passions ET « Suivis »", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="podcast"]');
  expect(await selFil(page)).toEqual({ p: ["podcast"], s: false });
  await page.locator('#profileStrip [data-passion-tile="podcast"]').click();
  await page.waitForTimeout(300);
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast", "voyage"], s: true });
});

test("Focus Fil : un second appui long sur la bulle focus rétablit aussi", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast", "voyage"], s: true });
});

test("Focus Fil : déplacer le focus garde la mémoire d'origine ; survit au rechargement", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  await appuiLong(page, '#profileStrip [data-passion-tile="voyage"]');
  expect(await selFil(page)).toEqual({ p: ["voyage"], s: false });
  await page.reload();
  await page.waitForFunction(() => typeof toggleProfileFilter === "function" && typeof _activeFeedPassions !== "undefined", null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  // La mémoire vient du stockage : même geste que le tap (le gestionnaire de la bulle).
  await page.evaluate(() => toggleProfileFilter("voyage"));
  await page.waitForTimeout(300);
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast", "voyage"], s: true });
});

test("Focus Fil : un tap sur une AUTRE bulle sort du focus (bascule ordinaire, pas de retour)", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  await page.locator('#profileStrip [data-passion-tile="podcast"]').click();
  await page.waitForTimeout(300);
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast"], s: false });
  // Plus de focus : toucher Moto la décoche, simplement.
  await page.locator('#profileStrip [data-passion-tile="moto"]').click();
  await page.waitForTimeout(300);
  expect(await selFil(page)).toEqual({ p: ["podcast"], s: false });
});

test("Focus Fil : « Suivis » en focus, le toucher rétablit", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="__suivis__"]');
  expect(await selFil(page)).toEqual({ p: [], s: true });
  await page.locator('#profileStrip [data-passion-tile="__suivis__"]').click();
  await page.waitForTimeout(300);
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast", "voyage"], s: true });
});

test("Focus mon profil : toucher la bulle focus rétablit la sélection d'avant", async ({ page }) => {
  await poser(page);
  await page.evaluate(() => { state.user.profilePassionIds = ["pp_moto", "pp_pod", "pp_voy"]; saveState(); goTo("profiles"); });
  await page.waitForTimeout(700);
  await appuiLong(page, '#v9ProfilePassions [data-passion-tile="pp_pod"]');
  expect(await page.evaluate(() => state.user.profilePassionIds)).toEqual(["pp_pod"]);
  await page.locator('#v9ProfilePassions [data-passion-tile="pp_pod"]').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => state.user.profilePassionIds.slice().sort())).toEqual(["pp_moto", "pp_pod", "pp_voy"]);
});

test("Focus profil visité : toucher la bulle focus rétablit la sélection d'avant", async ({ page }) => {
  await poser(page);
  await page.evaluate(async () => { await openUserProfile("u_alice", "seed"); });
  await page.waitForTimeout(800);
  await page.evaluate(() => { setVisitedPassion("cuisine"); setVisitedPassion("moto"); });
  await appuiLong(page, '#visitedPassions [data-passion-tile="jardinage"]');
  expect(await page.evaluate(() => Array.from(window._visited.passionSel))).toEqual(["jardinage"]);
  await page.locator('#visitedPassions [data-passion-tile="jardinage"]').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => Array.from(window._visited.passionSel).sort())).toEqual(["cuisine", "moto"]);
});

test("Focus : la mémoire reste sur l'appareil — jamais envoyée au serveur", async ({ page }) => {
  await poser(page);
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  await page.evaluate(() => { state.user.profilePassionFocus = { id: "pp_moto", avant: ["pp_moto", "pp_pod"] }; });
  const r = await page.evaluate(() => {
    const s = _syncableState();
    return { local: !!state.feedFocus, envoyeFil: "feedFocus" in s, envoyeProfil: !!(s.user && "profilePassionFocus" in s.user), vivant: !!state.user.profilePassionFocus };
  });
  expect(r).toEqual({ local: true, envoyeFil: false, envoyeProfil: false, vivant: true });
});

// ── LES MOODS DU FIL SUIVENT LA MÊME RÈGLE (2026-12-28). Benjamin : « sur la
// sélection des moods, fais comme la sélection des profils passion : quand on
// reste appuyé sur un mood ça le sélectionne, et quand on appuie dessus ça
// revient comme avant ». Rien de coché DIT « tous » : y revenir est un vrai retour.
const mood = (cle) => '#feedIntentSelector [data-intent="' + cle + '"]';
const selMoods = (page) => page.evaluate(() => {
  const allumes = Array.from(document.querySelectorAll('#feedIntentSelector .feed-intent-btn[aria-pressed="true"]'))
    .map((b) => b.getAttribute("data-intent")).sort();
  const etat = feedIntentsSelected().slice().sort();
  // L'écran et l'état disent la même chose, sinon on rend les deux.
  return JSON.stringify(allumes) === JSON.stringify(etat) ? etat : { etat, allumes };
});
// L'aide de l'appui long se pose SUR la rangée des moods : déjà comprise ici,
// sinon le geste tomberait sur elle.
async function poserMoods(page) {
  await poser(page);
  await page.evaluate(() => {
    state.hintsVus = { feed_auteur: true, bulles_appui_long: true }; saveState();
    fermerHint();
  });
}
async function toucher(page, selecteur) {
  await page.locator(selecteur).click();
  await page.waitForTimeout(300);
}

test("Moods : appui long = ce mood seul, passions intactes ; le toucher rétablit la sélection d'avant", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("create"));
  await toucher(page, mood("meet"));
  await appuiLong(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["learn"]);
  await expect(page.locator("#toastStack .toast").last()).toHaveText("Seulement « Conseils » · touche-le pour revenir");
  expect(await selFil(page), "un mood ne touche ni aux passions ni à « Suivis »")
    .toEqual({ p: ["moto", "podcast", "voyage"], s: true });
  await toucher(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["create", "meet"]);
  await expect(page.locator("#toastStack .toast").last()).toHaveText("Sélection rétablie");
  // Le retour est consommé : le toucher suivant est une bascule ordinaire.
  await toucher(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["create", "learn", "meet"]);
});

test("Moods : rien de coché, appui long puis toucher = retour à tout le fil", async ({ page }) => {
  await poserMoods(page);
  const cartes = () => page.evaluate(() => Array.from(document.querySelectorAll("#feedList .post[data-postid]")).map((c) => c.getAttribute("data-postid")));
  const avant = await cartes();
  await appuiLong(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["learn"]);
  expect(await cartes(), "le fil suit le mood").not.toEqual(avant);
  await toucher(page, mood("learn"));
  expect(await selMoods(page)).toEqual([]);
  expect(await cartes()).toEqual(avant);
});

test("Moods : un second appui long rétablit ; déplacer le focus garde la mémoire, même après rechargement", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("create"));
  await toucher(page, mood("meet"));
  await appuiLong(page, mood("create"));
  expect(await selMoods(page)).toEqual(["create"]);
  await appuiLong(page, mood("create"));
  expect(await selMoods(page)).toEqual(["create", "meet"]);
  await appuiLong(page, mood("learn"));
  await appuiLong(page, mood("discover"));
  expect(await selMoods(page)).toEqual(["discover"]);
  await page.reload();
  await page.waitForFunction(() => typeof setFeedIntent === "function" && !!document.querySelector('#feedIntentSelector [aria-pressed="true"]'), null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  expect(await selMoods(page)).toEqual(["discover"]);
  await page.evaluate(() => setFeedIntent("discover"));
  expect(await selMoods(page)).toEqual(["create", "meet"]);
});

test("Moods : toucher un AUTRE mood sort du focus ; « Voir tout mon fil » décoche tout", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("create"));
  await toucher(page, mood("meet"));
  await appuiLong(page, mood("learn"));
  await toucher(page, mood("discover"));
  expect(await selMoods(page)).toEqual(["discover", "learn"]);
  await toucher(page, mood("learn"));
  expect(await selMoods(page), "plus de focus : le toucher décoche, simplement").toEqual(["discover"]);
  await appuiLong(page, mood("learn"));
  await page.evaluate(() => setFeedIntent("for_you"));
  expect(await selMoods(page)).toEqual([]);
});

// Un retour qui ne change rien se lirait comme une panne : un mood DÉJÀ seul ne
// mémorise pas sa propre sélection, le retoucher le décoche.
test("Moods : appui long sur un mood déjà seul, puis toucher = tout le fil (jamais un toucher sans effet)", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("learn"));
  await appuiLong(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["learn"]);
  await toucher(page, mood("learn"));
  expect(await selMoods(page)).toEqual([]);
  // Même chose quand on revient au mood de départ en déplaçant le focus.
  await toucher(page, mood("meet"));
  await appuiLong(page, mood("create"));
  await appuiLong(page, mood("meet"));
  expect(await selMoods(page)).toEqual(["meet"]);
  await toucher(page, mood("meet"));
  expect(await selMoods(page)).toEqual([]);
});

test("Moods : un glissé n'est pas un appui long ; un appui tenu 1,6 s ne rebascule pas au relâchement", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("create"));
  const b = await page.locator(mood("learn")).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 14, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(700);
  expect(await selMoods(page), "rien ne se pose pendant un glissé").toEqual(["create"]);
  await page.mouse.move(b.x + b.width / 2, b.y + 300);
  await page.mouse.up();
  await appuiLong(page, mood("learn"), 1600);
  expect(await selMoods(page)).toEqual(["learn"]);
});

test("Moods et passions : deux focus indépendants, et la mémoire du mood reste sur l'appareil", async ({ page }) => {
  await poserMoods(page);
  await toucher(page, mood("create"));
  await toucher(page, mood("meet"));
  await appuiLong(page, '#profileStrip [data-passion-tile="moto"]');
  await appuiLong(page, mood("learn"));
  expect(await selFil(page)).toEqual({ p: ["moto"], s: false });
  expect(await selMoods(page)).toEqual(["learn"]);
  expect(await page.evaluate(() => ({ local: !!state.feedIntentFocus, envoye: "feedIntentFocus" in _syncableState() })))
    .toEqual({ local: true, envoye: false });
  await toucher(page, '#profileStrip [data-passion-tile="moto"]');
  expect(await selFil(page)).toEqual({ p: ["moto", "podcast", "voyage"], s: true });
  expect(await selMoods(page), "défaire le focus de la passion ne défait pas celui du mood").toEqual(["learn"]);
  await toucher(page, mood("learn"));
  expect(await selMoods(page)).toEqual(["create", "meet"]);
});
