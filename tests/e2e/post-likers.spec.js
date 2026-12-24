const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("un ancien post populaire ne révèle aucun nom ni compteur et peut être partagé", async ({page}) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    const p = state.seed.posts[0];
    p.likes = 8077; p.liked = true; state.user.likedPosts = [p.id];
    openPost(p.id);
  });
  const detail = page.locator("#postDetailContent");
  await expect(detail.locator("[data-likers], [data-action=like], [data-n], .post-aime-par")).toHaveCount(0);
  await expect(detail).not.toContainText("8077");
  await expect(detail.getByRole("button", { name: "Partager", exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => typeof openPostLikers)).toBe("undefined");
});
