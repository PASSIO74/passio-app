const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("la reprise de la page garde le filet du fil sans minuterie de popularité", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => {
    window.dispatchEvent(new Event("pageshow"));
    return [typeof startFeedRefreshLoop, typeof _postLikeRefreshTimer, typeof _postLikeRefreshObserver];
  });
  expect(r).toEqual(["function", "undefined", "undefined"]);
  await expect(page.locator("#feedList [data-cmtcount]").first()).toHaveText("Répondre");
});
