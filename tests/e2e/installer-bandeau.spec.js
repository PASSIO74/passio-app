// ═══════════════════════════════════════════════════════════════════════════
// BANDEAU « INSTALLER » — un lien partagé, puis UN bouton (2026-12-01)
//
// Avant ce lot, un visiteur arrivé par un lien partagé entrait directement dans
// le fil : le seul bouton d'installation vivait sur la landing, jamais montrée.
// ① iPhone (Safari) : le bandeau apparaît sur le fil, INSTALLER ouvre le guide
//    en 3 étapes (Apple n'autorise aucune installation par un bouton).
// ② iPhone hors Safari (Chrome iOS) : le guide propose « Ouvrir dans Safari »
//    par `x-safari-https://` — le témoin de ce que ① ne montre pas.
// ③ Android : INSTALLER déclenche la fenêtre NATIVE (`beforeinstallprompt`) et,
//    acceptée, le bandeau disparaît.
// ④ × le range, et il ne revient pas au rechargement.
// ⑤ Ordinateur : aucun bandeau. Coupure `passio_ui_installer="0"` : aucun bandeau.
// ⑥ (2026-12-04) Visiteur SANS compte, à la première ouverture : le bandeau est là,
//    sans aucun geste ni compte, et il ne couvre pas la barre du bas. Benjamin :
//    « Il faut remettre la possibilité d'installer passio dès la première
//    ouverture » — la veille (#1200), il attendait un compte connecté.
//    Tous les cas partent donc d'une première ouverture de visiteur.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect, devices } = require("@playwright/test");
const { bootVisiteur } = require("./first-run-helper");

const IPHONE_SAFARI = devices["iPhone 13"].userAgent;
const IPHONE_CHROME = IPHONE_SAFARI.replace(/Version\/[\d.]+/, "CriOS/120.0.0.0");
const ANDROID_CHROME = devices["Pixel 7"].userAgent;

async function armer(page, extra) {
  await page.addInitScript((x) => {
    localStorage.setItem("passio_installer_test", "1");
    if (x) for (const k of Object.keys(x)) localStorage.setItem(k, x[k]);
  }, extra || null);
}

test.describe("Bandeau INSTALLER — iPhone", () => {
  test.use({ userAgent: IPHONE_SAFARI, hasTouch: true, isMobile: true });

  test("① Safari : bandeau sur le fil, INSTALLER ouvre le guide en 3 étapes", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    const bandeau = page.locator("#installerBandeau");
    await expect(bandeau).toBeVisible({ timeout: 8000 });
    // Enfant de <body>, jamais de #appMain (WebKit fait défiler un fixe avec son conteneur).
    expect(await page.evaluate(() => document.getElementById("installerBandeau").parentElement === document.body)).toBe(true);
    await bandeau.locator(".installer-go").click();
    const guide = page.locator("#installerGuide");
    await expect(guide).toBeVisible();
    await expect(guide.locator("li")).toHaveCount(3);
    await expect(guide).toContainText("Sur l'écran d'accueil");
    await expect(guide.locator(".installer-fleche")).toHaveCount(1);
    await guide.locator(".installer-second").click();
    await expect(guide).toHaveCount(0);
  });

  test("④ × range le bandeau, qui ne revient pas au rechargement", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    const bandeau = page.locator("#installerBandeau");
    await expect(bandeau).toBeVisible({ timeout: 8000 });
    await bandeau.locator(".installer-x").click();
    await expect(bandeau).toHaveCount(0);
    await page.reload();
    // Le départ au chargement (load + 1,2 s) a eu lieu : seul le × le tait.
    await page.waitForFunction(() => document.readyState === "complete" && !!window.PassioInstaller, null, { timeout: 25000 });
    await page.waitForTimeout(2500);
    await expect(page.locator("#installerBandeau")).toHaveCount(0);
    // Témoin : sans la marque du ×, ce même écran le montre — c'est bien le × qui le tait.
    await page.evaluate(() => { localStorage.removeItem("passio_installer_ferme_le"); window.PassioInstaller.montrer(); });
    await expect(page.locator("#installerBandeau")).toBeVisible();
  });

  test("⑥ première ouverture d'un visiteur sans compte : le bandeau est là, au-dessus de la barre du bas", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    // Prémisse vérifiée : un visiteur, aucun compte sur l'appareil, aucun geste fait.
    expect(await page.evaluate(() => window.PassioFirstRun.estVisiteur())).toBe(true);
    const bandeau = page.locator("#installerBandeau");
    await expect(bandeau).toBeVisible({ timeout: 8000 });
    await expect(bandeau.locator(".installer-go")).toHaveText("INSTALLER");
    // Il ne couvre pas la barre du bas (pilule flottante depuis le 2026-12-03).
    const m = await page.evaluate(() => {
      const b = document.getElementById("installerBandeau").getBoundingClientRect();
      const nav = ["appNavV2", "appNav"].map((id) => document.getElementById(id))
        .find((n) => n && n.getBoundingClientRect().height > 0 && getComputedStyle(n).display !== "none");
      return { haut: b.top, bas: b.bottom, nav: nav ? nav.getBoundingClientRect().top : null, vh: innerHeight };
    });
    expect(m.nav).not.toBeNull();
    expect(m.bas).toBeLessThanOrEqual(m.nav);
    expect(m.haut).toBeGreaterThan(m.vh / 2);
  });

  test("⑤ coupure passio_ui_installer=0 : aucun bandeau", async ({ page }) => {
    await armer(page, { passio_ui_installer: "0" });
    await bootVisiteur(page);
    await page.waitForTimeout(2500);
    await expect(page.locator("#installerBandeau")).toHaveCount(0);
  });
});

test.describe("Bandeau INSTALLER — iPhone hors Safari", () => {
  test.use({ userAgent: IPHONE_CHROME, hasTouch: true, isMobile: true });

  test("② Chrome iOS : « Ouvrir dans Safari » vise x-safari-https://", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await page.locator("#installerBandeau .installer-go").click({ timeout: 8000 });
    const guide = page.locator("#installerGuide");
    await expect(guide.locator(".installer-principal")).toContainText("Ouvrir dans Safari");
    // Le schéma est inconnu de Chromium : on lit l'adresse que le bouton vise.
    const vise = await page.evaluate(() => window.PassioInstaller._lienSafari());
    expect(vise).toMatch(/^x-safari-https:\/\/[^/]+\/index\.html/);
  });
});

test.describe("Bandeau INSTALLER — Android", () => {
  test.use({ userAgent: ANDROID_CHROME, hasTouch: true, isMobile: true });

  test("③ INSTALLER déclenche la fenêtre native, acceptée → bandeau retiré", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await expect(page.locator("#installerBandeau")).toBeVisible({ timeout: 8000 });
    await page.evaluate(() => {
      window.__prompts = 0;
      window._pwaPrompt = { prompt() { window.__prompts++; }, userChoice: Promise.resolve({ outcome: "accepted" }) };
    });
    await page.locator("#installerBandeau .installer-go").click();
    await expect(page.locator("#installerBandeau")).toHaveCount(0);
    expect(await page.evaluate(() => window.__prompts)).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem("passio_pwa_installed"))).toBe("1");
  });

  test("③ter Instagram/Facebook (WebView) : le même lien part dans Chrome", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page, { query: "?plk=abc" });
    const intent = await page.evaluate(() => window.PassioInstaller._intentChrome());
    expect(intent).toMatch(/^intent:\/\/[^#]+\/index\.html\?plk=abc#Intent;scheme=https;package=com\.android\.chrome;/);
  });

  test("③bis sans proposition du navigateur : le guide du menu ⋮", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await page.locator("#installerBandeau .installer-go").click({ timeout: 8000 });
    await expect(page.locator("#installerGuide")).toContainText("Installer l'application", { timeout: 6000 });
  });
});

test("⑤ ordinateur : aucun bandeau", async ({ page }) => {
  await armer(page);
  await bootVisiteur(page);
  await page.waitForTimeout(2500);
  await expect(page.locator("#installerBandeau")).toHaveCount(0);
});
