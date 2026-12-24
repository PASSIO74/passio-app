const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("les réactions n’ont plus d’entrée rapide, les réponses écrites restent disponibles", async ({page}) => {
  await bootOnboarded(page);
  const outils = await page.evaluate(() => [typeof addEmojiToPost, typeof addEmojiToComment, typeof _syncReactionEmoji, typeof replyToComment]);
  expect(outils).toEqual(["undefined", "undefined", "undefined", "function"]);
  await page.locator("#feedList .post-echange [data-cmtcount]").first().click();
  await expect(page.locator("#newComment")).toBeEditable();
});
