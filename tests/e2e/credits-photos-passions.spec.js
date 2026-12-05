// ══════════════════════════════════════════════════════════════════════════
// CRÉDITS PHOTOS DU CATALOGUE DES PASSIONS (2026-12-05, issue #1209)
// ──────────────────────────────────────────────────────────────────────────
// Constat : Paramètres → Support → Mentions légales → Crédits photos montrait,
// pour « Photographier les aurores » (Mortimer Bay-1.jpg), un simple lien
// « source », alors que les mentions annonçaient auteur et licence. L'écran
// dit désormais ce qu'il sait :
//   ① parcours MOBILE au geste, sur les données RÉELLES du dépôt : la ligne
//      des aurores existe, renvoie à sa page source et se déclare « en cours de
//      vérification » tant que l'étape `licences` n'a rien rapporté ;
//   ② un crédit VÉRIFIÉ (fixture) : auteur, licence AVEC son lien, source,
//      modification ;
//   ③ un cas HÉRITÉ : la passion héritière est nommée sous la photo dont elle
//      reprend l'image, sans ligne de crédit en double ;
//   ④ un cas SANS métadonnées vérifiées (licence sans auteur) : jamais publié
//      comme un crédit, jamais « auteur non précisé ».
// ⚠️ La fixture de ② reprend le crédit donné par la spécification (Tony
// Cannan, CC BY-SA 4.0) : elle éprouve le RENDU, elle ne vérifie pas Commons.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function servirCredits(page, donnees) {
  await page.route("**/data/passions-photos-credits.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(donnees) }));
}

async function ouvrirCredits(page) {
  await page.evaluate(() => openCreditsPhotosPassions());
  await expect(page.locator(".modal-backdrop.active .modal-title")).toContainText("Crédits photos");
  await expect(page.locator("#creditsPhotosPassions .credit-photo").first()).toBeAttached();
}

test("① mobile : Paramètres → Support → Mentions légales → Crédits photos, au geste", async ({ page }) => {
  const errors = { js: [], console: [], network: [] };
  await bootOnboarded(page, errors);
  const vue = page.viewportSize();
  expect(vue && vue.width, "parcours mesuré sur un écran de téléphone").toBeLessThanOrEqual(430);

  await page.locator(".hamburger").click();
  await expect(page.locator("#devPanel")).toHaveClass(/active/);
  const mentions = page.getByRole("button", { name: "Mentions légales" });
  if (!(await mentions.isVisible())) await page.locator(".settings-section-header", { hasText: "Support" }).click();
  await expect(mentions).toBeVisible();
  await mentions.click();

  const modale = page.locator(".modal-backdrop.active .modal");
  await expect(modale.locator(".modal-title")).toContainText("Mentions légales");
  // Le texte ne promet que ce que l'écran affiche.
  await expect(modale).toContainText("n’a pas encore été vérifié");
  await expect(modale).not.toContainText("L’auteur et la licence de chacune sont indiqués");

  await modale.getByRole("button", { name: "Crédits photos" }).click();
  await expect(page.locator(".modal-backdrop.active .modal-title")).toContainText("Crédits photos");

  const aurores = page.locator('#creditsPhotosPassions [data-credit-photo="photo-aurores"]');
  await expect(aurores).toBeAttached();
  await aurores.scrollIntoViewIfNeeded();
  await expect(aurores).toBeVisible();
  await expect(aurores).toContainText("Photographier les aurores");
  await expect(aurores.locator('a[href*="commons.wikimedia.org"]')).toHaveAttribute("href", /commons\.wikimedia\.org\/wiki\/File:Mortimer_Bay-1\.jpg$/);
  // Rien n'est publié comme un crédit sans avoir été vérifié.
  const statut = await aurores.getAttribute("data-statut");
  if (statut === "verifie") {
    await expect(aurores).toContainText("Photo :");
    await expect(aurores).toContainText("Licence");
  } else {
    await expect(aurores).toContainText("crédit en cours de vérification");
  }
  await expect(page.locator("#creditsPhotosPassions")).not.toContainText("auteur non précisé");
  await expect(page.locator(".credits-photos-compte")).toContainText("au crédit vérifié");

  // Retour aux mentions légales.
  await page.locator(".modal-backdrop.active .modal").getByRole("button", { name: "Retour" }).click();
  await expect(page.locator(".modal-backdrop.active .modal-title")).toContainText("Mentions légales");

  expect(errors.js).toEqual([]);
});

test("② « Photographier les aurores » vérifiée : auteur, licence et son lien, source, modification", async ({ page }) => {
  await bootOnboarded(page);
  await servirCredits(page, { v: 1, source: "Wikimedia Commons",
    photos: { "photo-aurores": ["Mortimer Bay-1.jpg", "Tony Cannan", "CC BY-SA 4.0"] }, herite: {} });
  await ouvrirCredits(page);
  const l = page.locator('[data-credit-photo="photo-aurores"]');
  await expect(l).toHaveAttribute("data-statut", "verifie");
  await expect(l).toContainText("Photographier les aurores");
  await expect(l).toContainText("Photo : Tony Cannan");
  await expect(l.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by-sa/4.0/");
  await expect(l.getByRole("link", { name: /source/ })).toHaveAttribute("href", /File:Mortimer_Bay-1\.jpg$/);
  await expect(l).toContainText("recadrée au carré et réduite par PASSIO");
  await expect(page.locator(".credits-photos-compte")).toContainText("1 photo au crédit vérifié · 0 ");
});

test("③ héritage : la passion héritière est nommée sous la photo source, sans doublon", async ({ page }) => {
  await bootOnboarded(page);
  await servirCredits(page, { v: 1, source: "Wikimedia Commons",
    photos: { "actu-presse": ["2011 newspapers Tehran 6030393078.jpg", "", ""] },
    herite: { "actu-abonnement-presse": "actu-presse", "orpheline-x": "absente" } });
  await ouvrirCredits(page);
  await expect(page.locator("#creditsPhotosPassions .credit-photo")).toHaveCount(1);
  await expect(page.locator('[data-credit-photo="actu-abonnement-presse"]')).toHaveCount(0);
  const source = page.locator('[data-credit-photo="actu-presse"]');
  await expect(source.locator(".credit-photo-aussi")).toContainText(/S'abonner à un média|actu-abonnement-presse/);
  await expect(source.locator(".credit-photo-aussi")).not.toContainText("orpheline-x");
});

test("④ sans métadonnées vérifiées : déclaré « en cours de vérification », jamais un crédit vide", async ({ page }) => {
  await bootOnboarded(page);
  await servirCredits(page, { v: 1, source: "Wikimedia Commons",
    photos: { "photo-nuit": ["Night photo.jpg", "", "CC BY 4.0"], "photo-aurores": ["Mortimer Bay-1.jpg", "", ""] }, herite: {} });
  await ouvrirCredits(page);
  for (const id of ["photo-nuit", "photo-aurores"]) {
    const l = page.locator('[data-credit-photo="' + id + '"]');
    await expect(l).toHaveAttribute("data-statut", "non_verifie");
    await expect(l).toContainText("crédit en cours de vérification");
    await expect(l.getByRole("link", { name: "page source" })).toBeVisible();
    await expect(l).not.toContainText("Photo :");
  }
  await expect(page.locator('[data-credit-photo="photo-nuit"]')).not.toContainText("CC BY 4.0");
  await expect(page.locator("#creditsPhotosPassions")).not.toContainText("auteur non précisé");
  await expect(page.locator(".credits-photos-compte")).toContainText("0 photo au crédit vérifié · 2 ");
});
