const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

for (const visite of [false, true]) {
  test("Agrandir les deux photos sur " + (visite ? "un profil visité" : "mon profil"), async ({ page }) => {
    await bootOnboarded(page);
    const photos = await page.evaluate(async (visite) => {
      const avatar = location.origin + "/icon-512.png?photo=avatar&original=1";
      const couverture = location.origin + "/icon-512.png?photo=couverture";
      if (visite) {
        window._supaReal = false;
        state.seed.users.push({ id: "u_test_photos", name: "Camille", photoUrl: avatar, coverUrl: couverture });
        await openUserProfile("u_test_photos");
      } else {
        Object.assign(state.user.general, { avatarPhoto: avatar, coverPhoto: couverture });
        goTo("profiles");
        renderMainProfile();
      }
      return [avatar, couverture];
    }, visite);

    const profil = page.locator(visite ? "#modalBackdrop" : "#mainProfileCard");
    for (const [i, nom] of ["photo de profil", "photo de couverture"].entries()) {
      const bouton = profil.getByRole("button", { name: "Agrandir la " + nom });
      await bouton.click(i === 1 ? { position: { x: 32, y: 32 } } : {});
      const image = page.locator("#_fiv_img");
      await expect(image).toHaveAttribute("src", photos[i]);
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(512);
      if (i === 0) await page.keyboard.press("Escape");
      else await page.locator("#_fiv_close").click();
      await expect(image).toHaveCount(0);
      await expect(bouton).toBeVisible();
    }
  });
}
