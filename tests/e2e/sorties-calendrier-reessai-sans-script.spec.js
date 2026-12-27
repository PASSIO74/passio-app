// Sorties — dates du calendrier et « Réessayer » SANS script dans le balisage (CSP).
//
// Les jours du calendrier portaient `onclick="irlCalPick(<ts>)"` et l'avis
// d'échec de lecture `onclick="reessayerLectureSorties()"`. Ils portent
// désormais une DONNÉE inerte (`data-irl-cal-ts`, `data-irl-reessayer`) et sont
// reliés par un écouteur à chaque rendu. Données fictives, navigateur seul
// (bootOnboarded isole les tables distantes), aucune écriture.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });

async function boot(page) {
  await page.route(/tiles\.openfreemap\.org/, (route) => route.fulfill({ status: 204, body: "" }));
  await bootOnboarded(page);
  await page.evaluate(() => { window.supaLoadPosts = async () => []; });
  await page.evaluate(() => goTo("irl"));
  await page.waitForFunction(() => document.getElementById("screen-irl")?.classList.contains("active"));
}

test.describe("Sorties sans script dans les attributs", () => {
  test("calendrier : aucun on*, un appui = un appel, après rerendu, jour désactivé inerte, clavier", async ({ page }) => {
    await boot(page);
    // Le volet de dates appartient à la vue Filtres. Ouvrir seulement le
    // panneau historique laisse les boutons hors écran, sans focus clavier.
    await page.locator("#irlToolsBtn").click();
    await expect(page.locator("html")).toHaveAttribute("data-v4a5-vue", "filtres");
    await page.locator("#v4a5DateBtn").click();
    await expect(page.locator("#irlPaneDate")).toBeVisible();
    const info = await page.evaluate(() => {
      window.__appels = [];
      window.irlCalPick = (ts) => { window.__appels.push(ts); };
      irlShowPast = false;
      _renderIrlInlineCal();
      _renderIrlInlineCal(); // deux rendus : toujours un seul écouteur par bouton
      const grid = document.getElementById("irlCalGrid");
      const boutons = [...grid.querySelectorAll("button")];
      const actif = boutons.find((b) => !b.disabled);
      const mort = boutons.find((b) => b.disabled);
      return {
        scripts: boutons.flatMap((b) => [...b.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)),
        sansDonnee: boutons.filter((b) => !/^\d+$/.test(b.getAttribute("data-irl-cal-ts") || "")).length,
        actifTs: actif ? Number(actif.getAttribute("data-irl-cal-ts")) : null,
        mortTs: mort ? mort.getAttribute("data-irl-cal-ts") : null,
      };
    });
    expect(info.scripts).toEqual([]);
    expect(info.sansDonnee).toBe(0);
    expect(info.actifTs).not.toBeNull();

    const actif = page.locator(`#irlCalGrid button[data-irl-cal-ts="${info.actifTs}"]`);
    await actif.click();
    expect(await page.evaluate(() => window.__appels.splice(0))).toEqual([info.actifTs]);

    // Rerendu : le nouveau bouton répond, une seule fois.
    await page.evaluate(() => _renderIrlInlineCal());
    await actif.click();
    expect(await page.evaluate(() => window.__appels.splice(0))).toEqual([info.actifTs]);

    // Clavier : bouton natif, Entrée l'active.
    await actif.focus();
    await expect(actif).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.__appels.splice(0))).toEqual([info.actifTs]);

    // Un jour passé reste désactivé et inerte (absent le 1ᵉʳ du mois).
    if (info.mortTs) {
      const mort = page.locator(`#irlCalGrid button[data-irl-cal-ts="${info.mortTs}"]`);
      await expect(mort).toBeDisabled();
      await mort.evaluate((b) => b.click());
      expect(await page.evaluate(() => window.__appels.splice(0))).toEqual([]);
    }
  });

  test("avis d'échec : aucun on*, « Réessayer » = un appel, sans doublon après reposes", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      window.__appels = 0;
      const lire = window.supaLoadEvents;
      window.supaLoadEvents = async (...args) => {
        if (args[0] === null && args[1] === null && args[2] === true) {
          throw new Error("Lecture fictive indisponible");
        }
        return lire(...args);
      };
      const reessayer = window.reessayerLectureSorties;
      window.reessayerLectureSorties = () => {
        window.__appels++;
        return reessayer();
      };
    });
    const poser = async () => {
      // Installer la panne AVANT d’attendre la fin de la lecture initiale.
      // Ainsi, même un démarrage différé ne peut plus effacer l’avis.
      await expect.poll(() => page.evaluate(() => _evenementsLectureEnVol)).toBe(false);
      await page.evaluate(() => rafraichirEvenements(true));
      await expect(page.locator("#irlAvisLecture")).toBeVisible();
      await page.evaluate(() => {
        avisLectureSortiesEchec();
        avisLectureSortiesEchec(); // déjà posé : ni second avis, ni second écouteur
      });
    };
    await poser();
    const avis = page.locator("#irlAvisLecture");
    await expect(avis).toHaveCount(1);
    const scripts = await avis.evaluate((el) => [el, ...el.querySelectorAll("*")]
      .flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)));
    expect(scripts).toEqual([]);
    const bouton = avis.getByRole("button", { name: "Réessayer" });
    await bouton.click();
    expect(await page.evaluate(() => window.__appels)).toBe(1);

    // Retiré puis reposé : le nouvel avis est relié, une seule fois.
    await page.evaluate(() => retirerAvisLectureSorties());
    await expect(avis).toHaveCount(0);
    await poser();
    await expect(avis).toHaveCount(1);
    await bouton.click();
    expect(await page.evaluate(() => window.__appels)).toBe(2);
  });
});
