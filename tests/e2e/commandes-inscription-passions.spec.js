// ══════════════════════════════════════════════════════════════════════════
// INSCRIPTION — CHOIX DES PASSIONS SANS SCRIPT DANS LES ATTRIBUTS
// (CSP, 2026-12-26)
// ──────────────────────────────────────────────────────────────────────────
// La grille historique de l'inscription (`renderPassionGrid`), la rangée
// « Ta passion de départ » (`renderOnbStarter`) et la modale de création
// suspendue (`openCreateCustomPassion`) ne portent plus d'`onclick` : chaque
// rendu pose des écouteurs fixes sur les nœuds qu'il vient de peindre, avec
// l'identifiant tenu EN MÉMOIRE. On mesure des GESTES (clic, touche), jamais
// des appels de fonction : c'est le câblage qu'on vérifie, y compris après
// filtrage et reconstruction (un écouteur doublé basculerait deux fois, donc
// ne basculerait rien).
//
// Convention de `onboarding-passions-v2.spec.js` : on coupe `flat_passions_v1`
// pour observer la grille historique. Données du socle embarqué, réseau
// Supabase coupé par `sansDonneesDistantes`, aucun compte.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { sansDonneesDistantes } = require("./app-helper");
const { GATE_TOKEN, GATE_KEY } = require("./gate-helper");

// Identifiant volontairement hostile : apostrophe, guillemet, chevrons. Il
// doit revenir À L'IDENTIQUE dans `selectedPassions`.
const ID_PIEGE = "custom_l'été\"<b>x";

async function bootEcranPassions(page) {
  await page.addInitScript(([k, t]) => {
    sessionStorage.setItem(k, t);
    sessionStorage.setItem("passio_pwa_dismissed", "1");
    localStorage.setItem("flat_passions_v1", "0");
    window.PASSIO_ONBOARDING_V2 = true;
  }, [GATE_KEY, GATE_TOKEN]);
  await sansDonneesDistantes(page);
  await page.goto("/index.html");
  await page.waitForFunction(() => typeof renderPassionGrid === "function", null, { timeout: 20000 });
  await page.evaluate((idPiege) => {
    window.supaSaveUserState = async () => {};
    window.supaUpsertProfile = async () => {};
    window.supaInit = () => {};
    state.user.customPassions = [{ id: idPiege, emoji: "⭐", label: "L'été \"x\"", color: "#8b5cf6", custom: true }];
    exitLandingAsAuth("signup");
    onbStepIdx = onbSteps.indexOf("passions");
    showOnbStep("passions");
    selectedPassions.length = 0;
    renderPassionGrid();
  }, ID_PIEGE);
  await page.waitForSelector("#passionGrid .passion-tile[data-passion]");
}

// Tout attribut `on…` restant dans les zones de ce lot.
const attributsScript = () => {
  const vus = [];
  document.querySelectorAll("#passionGrid, #passionGrid *, #onbStarter, #onbStarter *").forEach((n) => {
    Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) vus.push(n.tagName + "." + a.name); });
  });
  return vus;
};

const tuile = (page, id) => page.locator(`#passionGrid > .passion-tile[data-passion="${id}"]`);
const selection = (page) => page.evaluate(() => selectedPassions.slice());

test.describe("Inscription — passions reliées sans attribut JavaScript", () => {
  test("rendu réel : aucune commande en attribut, tuiles tabulables, clic = une bascule", async ({ page }) => {
    await bootEcranPassions(page);
    expect(await page.evaluate(attributsScript)).toEqual([]);

    const premiere = await page.evaluate(() => allPassions()[0].id);
    const t = tuile(page, premiere);
    await expect(t).toHaveAttribute("role", "button");
    await expect(t).toHaveAttribute("tabindex", "0");

    await t.click();
    expect(await selection(page)).toEqual([premiere]);
    await expect(tuile(page, premiere)).toHaveClass(/selected/);
    // La grille a été reconstruite : la nouvelle tuile reste reliée, une fois.
    await tuile(page, premiere).click();
    expect(await selection(page)).toEqual([]);
    await expect(tuile(page, premiere)).not.toHaveClass(/selected/);

    // L'identifiant hostile revient intact, sans passer par une chaîne JS.
    await page.locator("#passionGrid > .passion-tile.passion-custom").click();
    expect(await selection(page)).toEqual([ID_PIEGE]);
    expect(await page.evaluate(attributsScript)).toEqual([]);
  });

  test("filtre puis reconstruction : la bonne passion, une seule fois", async ({ page }) => {
    await bootEcranPassions(page);
    const cible = await page.evaluate(() => allPassions()[2]);
    await expect(page.locator("#onbPassionSearch")).toBeVisible();
    await page.fill("#onbPassionSearch", cible.label.slice(0, 4));
    await expect(tuile(page, cible.id)).toHaveCount(1);
    expect(await page.locator("#passionGrid > .passion-tile").count())
      .toBeLessThan(await page.evaluate(() => allPassions().length));

    await tuile(page, cible.id).click();
    expect(await selection(page)).toEqual([cible.id]);

    await page.fill("#onbPassionSearch", "");
    await expect(tuile(page, cible.id)).toHaveClass(/selected/);
    const autre = await page.evaluate(() => allPassions()[0].id);
    await tuile(page, autre).click();
    expect(await selection(page)).toEqual([cible.id, autre]);
    expect(await page.evaluate(attributsScript)).toEqual([]);
  });

  test("clavier : Entrée puis Espace basculent chacune exactement une fois", async ({ page }) => {
    await bootEcranPassions(page);
    const id = await page.evaluate(() => allPassions()[1].id);
    await tuile(page, id).focus();
    await page.keyboard.press("Enter");
    expect(await selection(page)).toEqual([id]);
    await tuile(page, id).focus();
    await page.keyboard.press(" ");
    expect(await selection(page)).toEqual([]);
  });

  test("passion de départ : la puce désigne la bonne passion, au clic et au clavier", async ({ page }) => {
    await bootEcranPassions(page);
    const ids = await page.evaluate(() => allPassions().slice(0, 3).map((p) => p.id));
    for (const id of ids) await tuile(page, id).click();
    expect(await selection(page)).toEqual(ids);
    expect(await page.evaluate(attributsScript)).toEqual([]);

    const puce = (id) => page.locator(`#onbStarter button.onb-starter-chip[data-passion-depart="${id}"]`);
    await puce(ids[2]).click();
    expect(await selection(page)).toEqual([ids[2], ids[0], ids[1]]);
    await expect(puce(ids[2])).toHaveAttribute("aria-pressed", "true");

    await puce(ids[1]).focus();
    await page.keyboard.press("Enter");
    expect(await selection(page)).toEqual([ids[1], ids[2], ids[0]]);
    await expect(puce(ids[1])).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(attributsScript)).toEqual([]);
  });

  test("création suspendue : pas de tuile, la modale se ferme par son bouton", async ({ page }) => {
    await bootEcranPassions(page);
    await expect(page.locator("#passionGrid .passion-tile-create")).toHaveCount(0);
    await page.evaluate(() => openCreateCustomPassion());
    await expect(page.locator("#modalBackdrop.active")).toHaveCount(1);
    // Aucun formulaire de création : la suspension tient.
    await expect(page.locator("#modalContent #customPassionName")).toHaveCount(0);
    const attrs = await page.evaluate(() => {
      const vus = [];
      document.querySelectorAll("#modalContent *").forEach((n) => {
        Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) vus.push(n.tagName + "." + a.name); });
      });
      return vus;
    });
    expect(attrs).toEqual([]);
    await page.locator('#modalContent [data-passion-suspendue-ok="1"]').click();
    await expect(page.locator("#modalBackdrop.active")).toHaveCount(0);
  });
});
