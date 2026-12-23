// Cadrage bas de l'app — non-régression du bug « la barre d'onglets passe sous
// la barre système du téléphone » (2026-07-22).
//
// Cause d'origine : `.app-shell { height: 100dvh }`. Plusieurs navigateurs
// mobiles résolvent `dvh` avec le GRAND viewport au tout premier paint ; comme
// `body` est en `overflow:hidden`, aucun scroll ni resize ne vient corriger
// ensuite et le shell reste trop haut pour TOUTE la session. La correction
// impose une hauteur mesurée en JS (`--app-vh`, app-09) et porte l'inset de
// safe-area sur `.app-nav` (min-height + padding-bottom).
//
// ⚠️ 2026-12-03 — NAV-PILULE (demande de Benjamin, « comme Instagram ») : sous
// 1024 px la barre n'est plus une bande collée au bas mais une PILULE qui flotte
// à `MARGE` px au-dessus de la barre d'accueil, et le contenu (`#appMain`) descend
// jusqu'au bas de l'écran, sous elle. Ce banc garde le même objet — la barre
// jamais sous la barre système, jamais rognée, rattrapée quand le viewport
// rétrécit — mesuré sur la nouvelle forme.
const { test, expect } = require("@playwright/test");
const { bootOnboarded, serviceWorkersHorsWebkit } = require("./app-helper");

// WebKit : le service worker soustrait la page aux routes (voir app-helper.js).
test.use({ serviceWorkers: serviceWorkersHorsWebkit });

// Écart entre le bas de la pilule et le bas de l'écran (`--nav-pilule-marge`).
const MARGE = 10;

test("les fonds extérieurs ne sont peints que lorsque les marges apparaissent", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootOnboarded(page);
  let imageCoque;
  for (const width of [390, 540, 541, 900, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const fond = await page.evaluate(() => {
      const coque = document.querySelector(".app-shell");
      return {
        largeur: coque.getBoundingClientRect().width,
        couleur: getComputedStyle(coque).backgroundColor,
        image: getComputedStyle(coque).backgroundImage,
        exterieur: [document.documentElement, document.body].map(el => getComputedStyle(el).backgroundImage),
      };
    });
    expect(fond.couleur).toMatch(/^rgb\(/);
    if (imageCoque === undefined) imageCoque = fond.image;
    expect(fond.image).toBe(imageCoque);
    if (width <= 540) {
      expect(fond.largeur).toBe(width);
      expect(fond.exterieur).toEqual(["none", "none"]);
    } else {
      expect(fond.largeur).toBeLessThan(width);
      for (const image of fond.exterieur) expect(image).toContain("radial-gradient");
    }
  }
});

const VIEWPORTS = [
  { name: "iPhone SE", width: 375, height: 667 },
  { name: "Android compact", width: 360, height: 640 },
  { name: "grand mobile", width: 412, height: 915 },
];

for (const vp of VIEWPORTS) {
  test(`${vp.name} : la barre d'onglets tient entièrement dans le viewport`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await bootOnboarded(page);

    const m = await page.evaluate(() => {
      const nav = Array.from(document.querySelectorAll(".app-nav"))
        .find((el) => !el.hidden && getComputedStyle(el).display !== "none");
      const shell = document.querySelector(".app-shell");
      const r = nav.getBoundingClientRect();
      return {
        appVh: document.documentElement.style.getPropertyValue("--app-vh").trim(),
        viewport: window.innerHeight,
        navBas: Math.round(r.bottom),
        navHaut: Math.round(r.top),
        shellBas: Math.round(shell.getBoundingClientRect().bottom),
        contenuBas: Math.round(document.getElementById("appMain").getBoundingClientRect().bottom),
      };
    });

    // --app-vh est bien posé par app-09 et vaut la hauteur visible réelle.
    expect(m.appVh).toBe(m.viewport + "px");
    // Le bas de la barre d'onglets ne dépasse JAMAIS le bas du viewport.
    expect(m.navBas).toBeLessThanOrEqual(m.viewport);
    // ...et elle flotte à sa marge exacte au-dessus du bas.
    expect(m.viewport - m.navBas).toBe(MARGE);
    // Plein écran : le contenu va jusqu'au bas, sous la pilule (pas de bande).
    expect(m.contenuBas).toBe(m.viewport);
    // La barre est entièrement visible, pas rognée par le haut.
    expect(m.navHaut).toBeGreaterThan(0);
    expect(m.shellBas).toBeLessThanOrEqual(m.viewport);
  });
}

test("un viewport qui rétrécit après le chargement est rattrapé", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await bootOnboarded(page);

  // Simule l'apparition de la barre système / d'une barre d'URL après le boot.
  await page.setViewportSize({ width: 375, height: 640 });

  // Le rattrapage passe par requestAnimationFrame : sous la charge de la CI,
  // WebKit le sert parfois au-delà de 300 ms. Attendre le RÉSULTAT (3 s au
  // plus), pas une durée fixe — le déploiement du 13/10 a sauté sur cette
  // seule horloge, le même arbre étant vert sur sa PR. Jamais rattrapé = rouge.
  const mesure = () => page.evaluate(() => {
    const nav = Array.from(document.querySelectorAll(".app-nav"))
      .find((el) => !el.hidden && getComputedStyle(el).display !== "none");
    const r = nav.getBoundingClientRect();
    const vv = window.visualViewport;
    return {
      viewport: window.innerHeight, navBas: Math.round(r.bottom),
      // Diagnostic seul (imprimé si l'attente échoue) : quelle hauteur n'a pas suivi.
      appVh: document.documentElement.style.getPropertyValue("--app-vh").trim(),
      coqueBas: Math.round(document.querySelector(".app-shell").getBoundingClientRect().bottom),
      vvH: vv ? Math.round(vv.height) : null, vvEchelle: vv ? vv.scale : null,
      largeur: window.innerWidth, largeurDoc: document.documentElement.scrollWidth,
    };
  });
  // La condition porte AUSSI sur le viewport : l'état d'AVANT (812, barre à
  // 812) la satisfaisait déjà, et l'attente devenait nulle (contre-revue du
  // 2026-10-16). Et la barre doit rester COLLÉE en bas, pas seulement au-dessus.
  // L'attente rend les MESURES tant qu'elle n'est pas satisfaite : un échec dit
  // quelle hauteur n'a pas suivi au lieu d'un « false » muet.
  await expect.poll(async () => { const m = await mesure(); return m.viewport === 640 && m.navBas <= m.viewport ? "rattrapé" : JSON.stringify(m); }, { timeout: 3000 }).toBe("rattrapé");
  const m = await mesure();
  expect(m.viewport).toBe(640);
  expect(m.navBas).toBeLessThanOrEqual(m.viewport);
  expect(m.viewport - m.navBas, "un shell qui rétrécit trop éloigne la pilule du bas").toBe(MARGE);
});

test("la safe-area du bas SOULÈVE la pilule et le bas du contenu, sans rogner les icônes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await bootOnboarded(page);

  // env(safe-area-inset-bottom) n'est pas injectable en test : la feuille le
  // fait passer par `--nav-pilule-inset`, qu'on force ici à 48 px (barre
  // d'accueil d'un iPhone, large).
  const mesurer = () => page.evaluate(() => {
    const nav = document.getElementById("appNavV2");
    const r = nav.getBoundingClientRect();
    const cta = nav.querySelector('[data-v2-action="create"]').getBoundingClientRect();
    const main = document.getElementById("appMain");
    return {
      hauteur: Math.round(r.height),
      navBas: Math.round(r.bottom),
      basBoutonCentral: Math.round(cta.bottom),
      reserveFin: Math.round(parseFloat(getComputedStyle(main, "::after").height)),
      viewport: window.innerHeight,
    };
  });
  const sans = await mesurer();
  await page.evaluate(() => document.documentElement.style.setProperty("--nav-pilule-inset", "48px"));
  const avec = await mesurer();
  await page.evaluate(() => document.documentElement.style.removeProperty("--nav-pilule-inset"));

  expect(sans.hauteur).toBe(62); // hauteur de la pilule (`--nav-pilule-h`)
  // L'inset ne rogne rien : la pilule garde sa hauteur entière…
  expect(avec.hauteur).toBe(sans.hauteur);
  // …et monte d'autant, ses boutons au-dessus de la barre d'accueil.
  expect(avec.navBas).toBe(sans.navBas - 48);
  expect(avec.basBoutonCentral).toBeLessThanOrEqual(avec.viewport - 48);
  // La fin du contenu reste lisible au-dessus d'elle : la réserve suit l'inset.
  expect(sans.reserveFin).toBe(62 + MARGE);
  expect(avec.reserveFin).toBe(62 + MARGE + 48);
});
