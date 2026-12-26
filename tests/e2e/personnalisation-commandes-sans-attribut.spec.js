// ══════════════════════════════════════════════════════════════════════════
// PANNEAU « Qu'est-ce qui te passionne ? » — COMMANDES SANS SCRIPT DANS LES
// ATTRIBUTS (CSP, 2026-12-26)
// ──────────────────────────────────────────────────────────────────────────
// Les commandes du panneau de personnalisation (`js/first-run.js`) ne portent
// plus d'`oninput`/`onclick` : `lierPanneau()` pose des écouteurs fixes sur les
// nœuds de l'ouverture courante, avec délégation sur `#frGrid` et
// `#frSpecsContenu`. On mesure des GESTES (clic, frappe), jamais des appels de
// fonction : c'est le câblage qu'on vérifie, y compris après reconstruction de
// la grille et après réouverture (un écouteur doublé basculerait deux fois,
// donc ne basculerait rien). Données fictives du socle, réseau Supabase coupé.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootVisiteur } = require("./first-run-helper");

async function ouvrir(page) {
  await page.evaluate(() => PassioFirstRun.ouvrirPersonnalisation("test"));
  await page.waitForSelector("#frGrid .fr-tile", { timeout: 10000 });
}

// Tout attribut `on…` restant dans le panneau (le × commun d'`openModal` est
// hors champ de ce lot et n'est pas compté).
const attributsScript = () => {
  const noeuds = document.querySelectorAll(
    "#frSearch, #frGrid, #frGrid *, #frSpecs, #frSpecs *, .fr-panel-footer, .fr-panel-footer *"
  );
  const vus = [];
  noeuds.forEach((n) => {
    Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) vus.push(n.tagName + "." + a.name); });
  });
  return vus;
};

const tuile = (page, id) => page.locator(`#frGrid .fr-tile[data-fr-passion="${id}"]`);

test.describe("Panneau de personnalisation — commandes reliées sans attribut JavaScript", () => {
  test("sélection, désélection, spécialités, recherche et validation au geste", async ({ page }) => {
    await bootVisiteur(page);
    await ouvrir(page);
    expect(await page.evaluate(attributsScript)).toEqual([]);

    const valider = page.locator("#frValider");
    // Sélection puis désélection d'une tuile.
    await tuile(page, "musique").click();
    await expect(tuile(page, "musique")).toHaveAttribute("aria-pressed", "true");
    await expect(valider).toBeEnabled();
    await expect(valider).toHaveText("Voir mon fil (1)");
    await tuile(page, "musique").click();
    await expect(tuile(page, "musique")).toHaveAttribute("aria-pressed", "false");
    await expect(valider).toBeDisabled();
    await expect(valider).toHaveText("Choisis au moins une passion");

    // Spécialité : la tuile repeinte reste reliée (délégation).
    await tuile(page, "musique").click();
    await page.getByText("Préciser mes goûts", { exact: true }).click();
    const guitare = page.locator('#frSpecs [data-fr-spec="musique-guitare"]');
    await expect(guitare).toBeVisible();
    await guitare.click();
    await expect(guitare).toHaveAttribute("aria-pressed", "true");
    await expect(valider).toHaveText("Voir mon fil (2)");
    await guitare.click();
    await expect(guitare).toHaveAttribute("aria-pressed", "false");
    await expect(valider).toHaveText("Voir mon fil (1)");
    await guitare.click();
    expect(await page.evaluate(attributsScript)).toEqual([]);

    // Recherche : la frappe seule (événement `input`) filtre la grille.
    await page.fill("#frSearch", "gaming");
    await expect(tuile(page, "jeuxvideo")).toHaveCount(1);
    await tuile(page, "jeuxvideo").click();
    await expect(tuile(page, "jeuxvideo")).toHaveAttribute("aria-pressed", "true");
    await page.fill("#frSearch", "");
    await expect(page.locator("#frGrid .fr-tile-more")).toHaveCount(1);

    // « Voir toutes les passions » déplie la grille.
    const avant = await page.locator("#frGrid .fr-tile").count();
    await page.locator("#frGrid .fr-tile-more").click();
    await expect(page.locator("#frGrid .fr-tile-more")).toHaveCount(0);
    expect(await page.locator("#frGrid .fr-tile").count()).toBeGreaterThanOrEqual(avant);
    expect(await page.evaluate(attributsScript)).toEqual([]);

    // Validation au clic.
    await valider.click();
    await expect(page.locator("#modalBackdrop.active #frGrid")).toHaveCount(0);
    const prefs = await page.evaluate(() => PassioFirstRun.prefs());
    expect(prefs.passions).toEqual(expect.arrayContaining(["musique", "jeuxvideo"]));
    expect(prefs.specialites).toContain("musique-guitare");
  });

  test("réouverture : un clic bascule exactement une fois", async ({ page }) => {
    await bootVisiteur(page);
    // Trois ouvertures, dont une par-dessus le panneau déjà ouvert.
    await ouvrir(page);
    await page.evaluate(() => closeModal());
    await ouvrir(page);
    await ouvrir(page);
    expect(await page.evaluate(attributsScript)).toEqual([]);

    await tuile(page, "moto").click();
    await expect(tuile(page, "moto")).toHaveAttribute("aria-pressed", "true");
    await tuile(page, "moto").click();
    await expect(tuile(page, "moto")).toHaveAttribute("aria-pressed", "false");

    // Une frappe = un filtrage, une tuile trouvée = une bascule.
    await page.fill("#frSearch", "gaming");
    await tuile(page, "jeuxvideo").click();
    await expect(tuile(page, "jeuxvideo")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#frValider").click();
    const retenues = await page.evaluate(() => PassioFirstRun.prefs().passions);
    expect(retenues).toContain("jeuxvideo");
    expect(retenues).not.toContain("moto");

    // Après validation, le panneau rouvert garde le choix et reste relié.
    await ouvrir(page);
    await expect(tuile(page, "moto")).toHaveAttribute("aria-pressed", "false");
    await tuile(page, "moto").click();
    await expect(tuile(page, "moto")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#frValider")).toHaveText("Voir mon fil (" + (retenues.length + 1) + ")");
  });
});
