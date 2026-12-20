// ═══════════════════════════════════════════════════════════════════════════
// BANDEAU « INSTALLER » — un lien partagé, puis UN bouton (2026-12-01)
//
// Avant ce lot, un visiteur arrivé par un lien partagé entrait directement dans
// le fil : le seul bouton d'installation vivait sur la landing, jamais montrée.
// ① iPhone (Safari) : le bandeau apparaît sur le fil, INSTALLER ouvre le guide
//    en 3 étapes (Apple n'autorise aucune installation par un bouton).
// ② iPhone, chaque navigateur a SON chemin (2026-12-20) : Chrome, Edge, Firefox
//    installent eux-mêmes depuis iOS 16.4 ; une appli (Instagram) ou un iOS plus
//    ancien passe par Safari ; Safari 26 range Partager sous « ··· ».
// ⑦ Paramètres → « Installer l'app » : la porte reste ouverte après le ×.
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

// Version figée : celle de Playwright avance, et Safari 26 a un autre guide (②quater).
const IPHONE_SAFARI = devices["iPhone 13"].userAgent.replace(/Version\/[\d.]+/, "Version/18.5");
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

const IOS = (v) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)`;
const FIN = "Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = `${IOS("26_1")} CriOS/143.0.0.0 ${FIN}`;
const IPHONE_INSTAGRAM = `${IOS("18_5")} Mobile/15E148 Instagram 380.0.0.0 (iPhone15,2; iOS 18_5; fr_FR)`;
const IPHONE_SAFARI_26 = `${IOS("18_7")} Version/26.1 ${FIN}`;

test.describe("Bandeau INSTALLER — iPhone, Chrome", () => {
  test.use({ userAgent: IPHONE_CHROME, hasTouch: true, isMobile: true });

  test("② Chrome iOS : installe lui-même, Safari n'est que le repli", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await page.locator("#installerBandeau .installer-go").click({ timeout: 8000 });
    const guide = page.locator("#installerGuide");
    await expect(guide.locator("li").first()).toContainText("dans la barre d'adresse");
    await expect(guide).toContainText("Sur l'écran d'accueil");
    await expect(guide).toContainText("Tu as déjà un compte");
    await expect(guide.locator(".installer-principal")).toHaveCount(0);
    await expect(guide.locator(".installer-secours").first()).toContainText("Ouvrir dans Safari");
    // Le schéma est inconnu de Chromium : on lit l'adresse que le bouton vise.
    const vise = await page.evaluate(() => window.PassioInstaller._lienSafari());
    expect(vise).toMatch(/^x-safari-https:\/\/[^/]+\/index\.html/);
  });

  test("②bis le chemin de chaque navigateur, sur des signatures d'iPhone", async ({ page }) => {
    await bootVisiteur(page);
    const cas = [
      [IPHONE_SAFARI_26, "safari26"],
      [`${IOS("18_5")} Version/18.5 ${FIN}`, "safari"],
      [`${IOS("15_8")} Version/15.6 ${FIN}`, "safari"],
      [IPHONE_CHROME, "chrome"],
      [`${IOS("16_4")} CriOS/115.0.0.0 ${FIN}`, "chrome"],
      [`${IOS("16_3")} CriOS/115.0.0.0 ${FIN}`, "safari-requis"],
      [`${IOS("15_8")} CriOS/120.0.0.0 ${FIN}`, "safari-requis"],
      [`${IOS("18_5")} Version/18.0 EdgiOS/140.0.0.0 ${FIN}`, "edge"],
      [`${IOS("18_5")} FxiOS/145.0 ${FIN}`, "firefox"],
      [`${IOS("18_5")} GSA/390.0.0 ${FIN}`, "safari-requis"],
      [IPHONE_INSTAGRAM, "safari-requis"],
      [`${IOS("18_5")} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`, "safari-requis"],
      [`${IOS("18_5")} Mobile/15E148`, "safari-requis"],
    ];
    const lus = await page.evaluate((uas) => uas.map((u) => window.PassioInstaller._cheminIPhone(u)), cas.map((c) => c[0]));
    expect(lus).toEqual(cas.map((c) => c[1]));
  });

  test("⑦ Paramètres → « Installer l'app » reste là après le × du bandeau", async ({ page }) => {
    await armer(page, { passio_installer_ferme_le: String(Date.now()) });
    await bootVisiteur(page);
    await page.locator("#topbarParametres").click();
    const entree = page.locator("#settingsInstaller");
    await expect(entree).toBeVisible();
    await entree.click();
    await expect(page.locator("#installerGuide li")).toHaveCount(3);
    await expect(page.locator("#devPanel")).not.toHaveClass(/active/);
  });
});

test.describe("Bandeau INSTALLER — iPhone, Instagram", () => {
  test.use({ userAgent: IPHONE_INSTAGRAM, hasTouch: true, isMobile: true });

  test("②ter appli : « Ouvrir dans Safari », et le lien se copie si rien ne s'ouvre", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t) => { window.__copie = t; return Promise.resolve(); } } });
    });
    await page.locator("#installerBandeau .installer-go").click({ timeout: 8000 });
    const guide = page.locator("#installerGuide");
    await expect(guide.locator(".installer-principal")).toContainText("Ouvrir dans Safari");
    await guide.locator(".installer-secours").click();
    await expect(guide.locator(".installer-secours")).toContainText("Lien copié");
    expect(await page.evaluate(() => window.__copie === location.href)).toBe(true);
  });
});

test.describe("Bandeau INSTALLER — iPhone, Safari 26", () => {
  test.use({ userAgent: IPHONE_SAFARI_26, hasTouch: true, isMobile: true, viewport: { width: 375, height: 560 } });

  test("②quater Partager est sous « ··· », et le guide tient sur un petit écran", async ({ page }) => {
    await armer(page);
    await bootVisiteur(page);
    await page.locator("#installerBandeau .installer-go").click({ timeout: 8000 });
    const guide = page.locator("#installerGuide");
    await expect(guide.locator("li").first()).toContainText("···");
    await expect(guide.locator(".installer-fleche")).toHaveCount(0);
    const haut = await guide.locator("h3").evaluate((h) => h.getBoundingClientRect().top);
    expect(haut).toBeGreaterThanOrEqual(0);
    await guide.locator(".installer-second").click();
    await expect(guide).toHaveCount(0);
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
  await page.locator("#topbarParametres").click();
  await expect(page.locator("#settingsInstaller")).toBeHidden();
});
