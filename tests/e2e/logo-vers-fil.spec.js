// ═══════════════════════════════════════════════════════════════════════════
// Logo de l'en-tête → le fil (demande de Benjamin, 2026-12-16).
//   Le logo PASSIO en haut à gauche menait au profil ; il ramène désormais au
//   fil, d'où que l'on vienne. Le profil reste dans la barre du bas.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("le logo de l'en-tête ramène au fil depuis un autre écran", async ({ page }) => {
  await bootOnboarded(page);
  const logo = page.locator(".app-topbar .topbar-left");
  await expect(logo).toHaveAttribute("aria-label", "Revenir au fil");
  for (const depart of ["profiles", "explore", "irl"]) {
    await page.evaluate((s) => goTo(s), depart);
    await expect(page.locator("#screen-" + depart)).toHaveClass(/\bactive\b/);
    await logo.click();
    await expect(page.locator("#screen-feed"), "depuis " + depart).toHaveClass(/\bactive\b/);
  }
});
