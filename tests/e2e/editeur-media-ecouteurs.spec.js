// ═══════════════════════════════════════════════════════════════════════════
// POLITIQUE DE SCRIPTS — BOUTONS FIXES DE L'ÉDITEUR DE MÉDIAS (issue #1448)
// Les quatre boutons ✕ (#meBackBtn), Flash (#meFlashBtn), « …ou un fond coloré »
// (#meGradientBtn) et « Créer » (#meBgBtn) n'ont plus d'attribut onclick dans
// index.html : js/app-08b-stories.js leur pose un écouteur UNE fois au chargement.
// Verrous : aucun onclick ; chaque clic appelle la même fonction, UNE seule fois
// (pas d'écouteur doublé), avec le même effet — et c'est encore vrai à la
// réouverture de l'éditeur.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

const BOUTONS = ["#meBackBtn", "#meFlashBtn", "#meGradientBtn", "#meBgBtn"];

async function ouvrir(page) {
  await page.evaluate(() => meOpen("story"));
  await expect(page.locator("#mediaEditor")).toHaveClass(/\bopen\b/);
  await expect(page.locator("#mediaEditor")).toHaveClass(/me-no-cam/);
}
async function fermer(page) {
  await page.evaluate(() => meClose());
  await expect(page.locator("#mediaEditor")).not.toHaveClass(/\bopen\b/);
}
const appels = (page) => page.evaluate(() => Object.assign({}, window.__appels));

test("les quatre boutons de l'éditeur marchent sans onclick, y compris à la réouverture", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.requireAuthentication = () => true;
    // Pas de caméra dans le banc : la capture tombe sur son repli.
    try { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("banc")); } catch (e) {}
    window.__appels = { meTopBack: 0, meBasculerFlash: 0, meCycleBg: 0 };
    for (const nom of Object.keys(window.__appels)) {
      const orig = window[nom];
      window[nom] = function () { window.__appels[nom]++; return orig.apply(this, arguments); };
    }
  });
  for (const sel of BOUTONS) expect(await page.locator(sel).getAttribute("onclick"), sel).toBeNull();

  for (let tour = 1; tour <= 2; tour++) {
    const base = 2 * (tour - 1); // deux fonds colorés par tour
    // Flash (masqué sans caméra) : l'écouteur bascule l'état comme avant.
    await ouvrir(page);
    for (const sel of BOUTONS) expect(await page.locator(sel).getAttribute("onclick"), sel).toBeNull();
    expect(await page.evaluate(() => meCap.flash)).toBe(false);
    await page.locator("#meFlashBtn").dispatchEvent("click");
    expect(await page.evaluate(() => meCap.flash), "tour " + tour).toBe(true);
    expect((await appels(page)).meBasculerFlash).toBe(tour);

    // « Créer » (rail) : vrai toucher → fond coloré et écriture.
    await page.locator("#meBgBtn").click();
    await expect(page.locator("#mediaEditor")).toHaveClass(/me-fond/);
    expect((await appels(page)).meCycleBg).toBe(base + 1);
    await fermer(page);

    // « …ou un fond coloré » (repli sans caméra) : même effet.
    await ouvrir(page);
    await page.locator("#meGradientBtn").dispatchEvent("click");
    await expect(page.locator("#mediaEditor")).toHaveClass(/me-fond/);
    expect((await appels(page)).meCycleBg).toBe(base + 2);
    await fermer(page);

    // ✕ en capture : vrai toucher → l'éditeur se ferme.
    await ouvrir(page);
    await page.locator("#meBackBtn").click();
    await expect(page.locator("#mediaEditor")).not.toHaveClass(/\bopen\b/);
    expect((await appels(page)).meTopBack).toBe(tour);
    expect((await appels(page)).meCycleBg).toBe(base + 2);
  }
});
