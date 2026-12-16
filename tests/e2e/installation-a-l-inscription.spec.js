// ═══════════════════════════════════════════════════════════════════════════
// L'INSTALLATION : DÈS LA PREMIÈRE OUVERTURE, PUIS À LA CRÉATION DU COMPTE
// (2026-12-03, rétabli le 2026-12-04).
//
// 2026-12-03, Benjamin : « il y a trop d'info d'un coup à la première
// ouverture » — la landing perd son lien « Installer l'application », le bandeau
// INSTALLER attend un compte, « Compte créé ! » propose l'installation.
// 2026-12-04, Benjamin : « Il faut remettre la possibilité d'installer passio
// dès la première ouverture » — le bandeau repart au chargement, compte ou non.
// L'installation se propose donc :
//   · par le bandeau INSTALLER, en bas du fil, dès la première ouverture
//     (verrous : installer-bandeau.spec.js ⑥ sur iPhone, ④ ci-dessous sur Android) ;
//   · ① sous « ✅ Compte créé ! » (#authInstallTop), seconde porte.
// Ce que cette suite exige : ① la landing (qu'aucun visiteur ne voit) ne parle
// pas d'installation, même avec un prompt natif disponible ; ② le bloc apparaît
// sous « Compte créé ! » et déclenche le prompt ; ③ il n'apparaît pas là où on
// ne sait pas installer, ni après une bascule d'onglet ; ④ sur téléphone, le
// bandeau est là dès la première ouverture, sans compte.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect, devices } = require("@playwright/test");
const { GATE_TOKEN, GATE_KEY } = require("./gate-helper");
const { sansDonneesDistantes } = require("./app-helper");
const { bootVisiteur } = require("./first-run-helper");

async function poserPromptNatif(page) {
  await page.evaluate(() => {
    window.__prompte = 0;
    window._pwaPrompt = { prompt() { window.__prompte++; }, userChoice: Promise.resolve({ outcome: "dismissed" }) };
  });
}

async function ouvrirLanding(page) {
  await sansDonneesDistantes(page);
  await page.addInitScript(([k, t]) => {
    sessionStorage.setItem(k, t);
    localStorage.setItem("passio_first_run_experience_v1", "0");
  }, [GATE_KEY, GATE_TOKEN]);
  await page.goto("/index.html");
  await page.waitForSelector("#landing.active", { timeout: 25000 });
}

async function inscrire(page) {
  await page.getByRole("button", { name: "Créer un compte" }).first().click();
  await page.waitForFunction(() => typeof onbDoAuth === "function" && typeof supa !== "undefined" && !!supa, null, { timeout: 25000 });
  await expect(page.locator("#authTabSignup")).toHaveClass(/active/);
  await page.evaluate(() => {
    supa.auth.signUp = async () => ({ data: { user: { id: "u1", identities: [{ id: "i1" }] }, session: null }, error: null });
  });
  await page.locator("#authPrenom").fill("Camille"); await page.locator("#authNom").fill("Martin");
  await page.locator("#authBirthYear").fill("1995");
  await page.locator("#authEmail").fill("nouvelle@exemple.com");
  await page.locator("#authPassword").fill("motdepasse123");
  await page.locator("#authConsent").click();
  await page.locator("#authSubmitBtn").click();
  await expect(page.locator("#authMsg")).toContainText("Compte créé");
}

test("① la page d'accueil ne propose plus l'installation, même avec un prompt natif", async ({ page }) => {
  await ouvrirLanding(page);
  await poserPromptNatif(page);
  await page.evaluate(() => window.dispatchEvent(new Event("load")));
  await expect(page.locator("#btn-install-app")).toHaveCount(0);
  const textes = await page.locator("#landing").innerText();
  expect(textes).not.toMatch(/install/i);
  await expect(page.locator("#pwa-overlay")).toBeHidden();
});

test("② « Compte créé ! » propose l'installation, et le bouton ouvre le prompt natif", async ({ page }) => {
  await ouvrirLanding(page);
  await poserPromptNatif(page);
  await inscrire(page);
  const bloc = page.locator("#authInstallTop");
  await expect(bloc).toBeVisible();
  await page.locator("#authInstallTopBtn").click();
  await expect.poll(() => page.evaluate(() => window.__prompte)).toBe(1);
  // Une bascule d'onglet retire la proposition : elle n'appartient qu'à ce message.
  await page.locator("#authTabSignup").click();
  await expect(bloc).toBeHidden();
});

test("③ sans moyen d'installer ici, rien n'est proposé sous « Compte créé ! »", async ({ page }) => {
  await ouvrirLanding(page);
  await page.evaluate(() => { window._pwaPrompt = null; });
  await inscrire(page);
  await expect(page.locator("#authInstallTop")).toBeHidden();
});

test.describe("④ téléphone", () => {
  test.use({ userAgent: devices["Pixel 7"].userAgent, hasTouch: true, isMobile: true });

  test("④ première ouverture sans compte : le bandeau INSTALLER est là, sans attendre de compte", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("passio_installer_test", "1"));
    await bootVisiteur(page);
    expect(await page.evaluate(() => window.PassioFirstRun.estVisiteur())).toBe(true);
    await expect(page.locator("#installerBandeau")).toBeVisible({ timeout: 8000 });
    // Le déclenchement « compte connecté » du 2026-12-03 n'existe plus : l'ouverture suffit.
    expect(await page.evaluate(() => typeof window.proposerInstallationCompte)).toBe("undefined");
  });
});
