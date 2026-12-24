const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("aucune lecture isolée ni écriture de likes au défilement et au retour au premier plan", async ({page}) => {
  const appels=[];
  page.on("request",r=>{if(/post_likes|fil_likes_visibles/.test(r.url()))appels.push(r.method());});
  await bootOnboarded(page);
  await expect(page.locator("#feedList [data-cmtcount]").first()).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    renderFeed();
  });
  await expect(page.locator("#feedList [data-action=like]")).toHaveCount(0);
  expect(await page.evaluate(()=>[typeof startPostLikeRefresh,typeof _postLikeRefreshTour,typeof supaSetPostLike])).toEqual(["undefined","undefined","undefined"]);
  expect(appels).toEqual([]);
});
