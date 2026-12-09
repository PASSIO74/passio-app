const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("Modifier mon profil conserve la saisie après un doublon et affiche l’identifiant enregistré", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    MY_UID = "081aaed7-22a9-4bab-9546-9630e01939aa";
    supa = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { handle: "lea.piano" } }) }) }) }) };
    window.supaSaveUserState = async () => {};
    window.supaSavePublicProfile = async (champs, refus) => {
      if (champs.handle === "lea.ski") { refus.code = "23505"; return false; }
      window.__identifiantEnregistre = champs.handle;
      return true;
    };
    openEditMainProfile();
  });
  const champ = page.locator("#editHandle");
  await expect(champ).toHaveValue("lea.piano");
  await page.locator("#editUsername").fill("Léa");
  await champ.fill("@Lea.Ski");
  await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
  await expect(page.locator("#editHandleErreur")).toContainText("déjà pris");
  await expect(champ).toHaveValue("@Lea.Ski");
  await champ.fill("@Lea.Rando");
  await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__identifiantEnregistre)).toBe("lea.rando");
  await expect(page.locator("#mainProfileHandle")).toHaveText("@lea.rando");
});

test("Explorer distingue les homonymes et ouvre le compte choisi", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.supaSearchUsers = async () => [
      { id: "00000000-0000-4000-8000-000000000001", username: "Léa", handle: "lea.rando" },
      { id: "00000000-0000-4000-8000-000000000002", username: "Léa", handle: "lea.rando74" },
    ];
    window.openUserProfile = id => { window.__profilChoisi = id; };
    goTo("explore");
  });
  await page.locator("#explorerSearch").fill("@LEA.RANDO");
  const lignes = page.locator("#exploreSearchResults .profil-identifiant");
  await expect(lignes).toHaveText(["@lea.rando", "@lea.rando74"]);
  await lignes.nth(1).click();
  expect(await page.evaluate(() => window.__profilChoisi)).toBe("00000000-0000-4000-8000-000000000002");
});
