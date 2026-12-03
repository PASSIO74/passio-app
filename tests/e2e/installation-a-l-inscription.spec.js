// ═══════════════════════════════════════════════════════════════════════════
// L'INSTALLATION SE PROPOSE À LA CRÉATION DU COMPTE, PAS À LA PREMIÈRE OUVERTURE
// (2026-12-03).
//
// Benjamin : « il y a trop d'info d'un coup à la première ouverture ». La page
// d'accueil portait un lien « Installer l'application » sous « Créer un compte »
// et « Se connecter ». Il est retiré ; l'installation se propose :
//   ① sous « ✅ Compte créé ! » (#authInstallTop) ;
//   ② une fois, à la première session d'un compte neuf (Google compris).
// Ce que cette suite exige : ① le landing ne parle plus d'installation, même
// avec un prompt natif disponible ; ② le bloc apparaît sous « Compte créé ! »
// et déclenche le prompt ; ③ il n'apparaît pas là où on ne sait pas installer,
// ni après une bascule d'onglet ; ④ la proposition d'un compte neuf s'ouvre
// une fois, jamais pour un compte ancien.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { GATE_TOKEN, GATE_KEY } = require("./gate-helper");
const { sansDonneesDistantes, bootOnboarded } = require("./app-helper");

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
  await page.locator("#authName").fill("Camille");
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
  expect(await page.evaluate(() => localStorage.getItem("passio_pwa_proposee"))).toBe("1");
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
  expect(await page.evaluate(() => localStorage.getItem("passio_pwa_proposee"))).toBeNull();
});

test("④ compte neuf : une proposition unique une fois l'app à l'écran ; compte ancien : rien", async ({ page }) => {
  await bootOnboarded(page);
  await poserPromptNatif(page);
  const ancien = await page.evaluate(() => proposerInstallationNouveauCompte({ user: { id: "a", created_at: new Date(Date.now() - 2 * 3600e3).toISOString() } }));
  expect(ancien).toBe(false);
  const neuf = await page.evaluate(() => proposerInstallationNouveauCompte({ user: { id: "n", created_at: new Date().toISOString() } }));
  expect(neuf).toBe(true);
  const ov = page.locator("#pwa-overlay");
  await expect(ov).toBeVisible({ timeout: 10000 });
  await expect(ov).toContainText("Ton compte est prêt");
  await ov.getByRole("button", { name: /Installer PASSIO/ }).click();
  await expect.poll(() => page.evaluate(() => window.__prompte)).toBe(1);
  // Déjà proposée sur cet appareil : plus jamais.
  expect(await page.evaluate(() => proposerInstallationNouveauCompte({ user: { id: "n2", created_at: new Date().toISOString() } }))).toBe(false);
});
