// Rail des stories — commandes SANS script dans le balisage (CSP).
//
// Les bulles du rail portaient `onclick="openStoryGroup('…')"`, un `onclick`
// sur le « + » et des `onerror` sur leurs images : autant d'attributs de script
// qu'une politique CSP stricte refuse. Elles portent désormais une action fixe
// (`data-story-action`) et l'identifiant de l'auteur en DONNÉE
// (`data-story-author`), lus par UN écouteur délégué par point de montage.
//
// Ce que la suite garantit, sur données fictives (bootOnboarded isole les
// tables distantes) : aucun attribut `on*` dans les bulles ; un clic = un seul
// appel, avant et après un rerendu identique ou changé ; le « + » n'ouvre pas
// le groupe et ne remonte pas ; un identifiant spécial arrive intact ; le
// clavier active la bulle ; une image en échec est masquée ; le second point
// de montage (`#storiesRow`) répond de la même façon.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const SPECIAL = `x'y"z&<b>\\u`;

async function preparer(page, { avecMaStory = true } = {}) {
  await page.evaluate(({ special, avecMaStory }) => {
    window.__appels = [];
    window.openStoryGroup = (id) => { window.__appels.push(["ouvrir", id]); };
    window.meOpen = (quoi) => { window.__appels.push(["meOpen", quoi]); };
    window.__docClics = 0;
    if (!window.__docEcoute) {
      window.__docEcoute = true;
      document.addEventListener("click", (e) => {
        if (e.target && e.target.closest && e.target.closest("#storiesRowFeed, #storiesRow")) window.__docClics++;
      });
    }
    const maintenant = Date.now();
    const stories = [
      { id: "fx-special", authorId: special, authorName: "Spéciale Test", createdAt: maintenant - 2000 },
      { id: "fx-media", authorId: "fx-media-auteur", authorName: "Image Test", media: "https://exemple.invalid/absente.png", mediaType: "image", createdAt: maintenant - 3000 },
    ];
    if (avecMaStory) stories.unshift({ id: "fx-moi", authorId: _myStoryAuthorId(), authorName: "Moi", createdAt: maintenant - 1000 });
    state.seed.stories = stories;
    state.user.seenStories = [];
    const row = document.getElementById("storiesRowFeed");
    if (row) row._lastHtml = null;
    renderStories();
  }, { special: SPECIAL, avecMaStory });
}

const appels = (page) => page.evaluate(() => window.__appels.splice(0));

test.describe("Rail des stories sans script dans les attributs", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("https://exemple.invalid/**", (route) => route.abort());
  });

  test("aucun attribut de script dans les bulles, l'échappement tient", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    const r = await page.evaluate(() => {
      const els = [...document.querySelectorAll("#storiesRowFeed [data-story-action], #storiesRowFeed [data-story-action] *")];
      return {
        n: document.querySelectorAll("#storiesRowFeed [data-story-action]").length,
        scripts: els.flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)),
        auteurs: [...document.querySelectorAll("#storiesRowFeed [data-story-author]")].map((e) => e.getAttribute("data-story-author")),
        injectes: document.querySelectorAll("#storiesRowFeed b").length,
      };
    });
    expect(r.n).toBeGreaterThanOrEqual(4); // ma bulle, son « + », la spéciale, l'image
    expect(r.scripts).toEqual([]);
    expect(r.auteurs).toContain(SPECIAL);
    expect(r.injectes).toBe(0);
  });

  test("ma story, son « + », et un groupe tiers à identifiant spécial : un appel chacun", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    const monId = await page.evaluate(() => String(_myStoryAuthorId()));

    await page.locator('#storiesRowFeed .story-item[title="Voir ta story"] .story-label').click();
    expect(await appels(page)).toEqual([["ouvrir", monId]]);

    const avant = await page.evaluate(() => window.__docClics);
    await page.locator("#storiesRowFeed .story-add-badge").click();
    expect(await appels(page)).toEqual([["meOpen", "story"]]);
    expect(await page.evaluate(() => window.__docClics)).toBe(avant); // pas de propagation

    const speciale = page.locator("#storiesRowFeed .story-item").filter({ hasText: "Spéciale" });
    await speciale.click();
    expect(await appels(page)).toEqual([["ouvrir", SPECIAL]]);

    // Rerendu identique puis changé : toujours un seul appel.
    await page.evaluate(() => renderStories());
    await speciale.click();
    expect(await appels(page)).toEqual([["ouvrir", SPECIAL]]);
    await page.evaluate(() => {
      state.seed.stories.push({ id: "fx-neuve", authorId: "fx-neuf", authorName: "Neuve Test", createdAt: Date.now() - 5000 });
      renderStories();
    });
    await speciale.click();
    expect(await appels(page)).toEqual([["ouvrir", SPECIAL]]);
    await page.locator("#storiesRowFeed .story-add-badge").click();
    expect(await appels(page)).toEqual([["meOpen", "story"]]);

    // Clavier : Entrée sur la bulle focalisée.
    await speciale.focus();
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual([["ouvrir", SPECIAL]]);
    await expect(speciale).toHaveAttribute("role", "button");
  });

  test("sans story : la bulle de création ouvre le composeur, au clic et au clavier", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page, { avecMaStory: false });
    const creer = page.locator('#storiesRowFeed .story-item[title="Créer une story"]');
    await creer.click();
    expect(await appels(page)).toEqual([["meOpen", "story"]]);
    await creer.focus();
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual([["meOpen", "story"]]);
  });

  test("une image de bulle en échec est masquée", async ({ page }) => {
    await bootOnboarded(page);
    await preparer(page);
    const img = page.locator("#storiesRowFeed .story-item").filter({ hasText: "Image" }).locator("img");
    await expect(img).toHaveCount(1);
    await expect.poll(() => img.evaluate((e) => e.style.display)).toBe("none");
  });

  test("second point de montage (#storiesRow) : mêmes commandes", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate(() => {
      const feed = document.getElementById("storiesRowFeed");
      const autre = document.createElement("div");
      autre.id = "storiesRow";
      autre.className = "stories-row";
      (feed ? feed.parentNode : document.body).appendChild(autre);
      if (feed) feed.remove();
    });
    await preparer(page);
    const speciale = page.locator("#storiesRow .story-item").filter({ hasText: "Spéciale" });
    await speciale.click();
    expect(await appels(page)).toEqual([["ouvrir", SPECIAL]]);
    await page.locator("#storiesRow .story-add-badge").click();
    expect(await appels(page)).toEqual([["meOpen", "story"]]);
  });
});
