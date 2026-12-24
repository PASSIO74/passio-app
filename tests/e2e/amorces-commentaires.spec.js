const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const { bootVisiteur } = require("./first-run-helper");

test.use({ serviceWorkers: "block", viewport: { width: 320, height: 568 }, hasTouch: true });

async function ouvrirFil(page, mood) {
  await bootOnboarded(page);
  return page.evaluate((intention) => {
    const p = state.seed.posts.find(item => !item.isReel);
    p.mood = intention;
    p.comments = [];
    window._cmtThreadLoadedAt = { [p.id]: Date.now() };
    openComments(p.id);
    return p.id;
  }, mood);
}

test("fil • compléter un conseil avant envoi, sans perdre les mentions", async ({ page }) => {
  const id = await ouvrirFil(page, "learn");
  const boutons = page.locator("#modalContent .cmt-amorces button");
  const champ = page.locator("#newComment");
  const envoyer = page.locator("#modalContent .cmt-publier");
  await expect(boutons).toHaveText(["Je te conseille…", "J’ai testé…"]);
  await boutons.last().tap();
  await expect(champ).toBeFocused();
  await expect(champ).toHaveValue("J’ai testé ");
  await expect(envoyer).toBeDisabled();
  await champ.press("Control+Enter");
  expect(await page.evaluate(p => findPostAnywhere(p).comments.length, id)).toBe(0);
  await page.evaluate(() => state.seed.users.push({ id: "amorce-test", name: "LivAmorce" }));
  await page.keyboard.insertText("avec @LivA");
  await page.locator("#mention-box .mention-row").filter({ hasText: "LivAmorce" }).click();
  await expect(champ).toHaveValue("J’ai testé avec @LivAmorce ");
  await expect(envoyer).toBeEnabled();
  await envoyer.click();
  expect(await page.evaluate(p => findPostAnywhere(p).comments.map(c => c.text), id)).toEqual(["J’ai testé avec @LivAmorce"]);
  await expect(champ).toHaveValue("");
  await expect(boutons.first()).toBeVisible();
});

test("fil • le texte libre reste prioritaire même si une amorce reçoit un second toucher", async ({ page }) => {
  await ouvrirFil(page, "creation");
  const boutons = page.locator("#modalContent .cmt-amorces button");
  const champ = page.locator("#newComment");
  await expect(boutons).toHaveText(["De mon côté…", "Tu as essayé…"]);
  await champ.fill("Mon brouillon");
  await expect(boutons.first()).toBeHidden();
  await boutons.first().evaluate(b => b.click());
  await expect(champ).toHaveValue("Mon brouillon");
  await champ.fill("");
  await boutons.first().press("Enter");
  await expect(champ).toHaveValue("De mon côté, ");
  await expect(champ).toBeFocused();
});

test("bobines • une disponibilité à compléter, un seul groupe de boutons et aucun envoi prédéfini", async ({ page }) => {
  await bootOnboarded(page);
  const id = await page.evaluate(() => {
    const p = state.seed.posts.find(item => item.isReel);
    p.mood = "irl";
    p.comments = [];
    openReelById(p.id);
    openReelComments(p.id);
    return p.id;
  });
  const boutons = page.locator("#reelCommentsPanel .cmt-amorces button");
  const champ = page.locator("#reelCommentInput");
  await expect(boutons).toHaveText(["Je suis dispo…", "On pourrait…"]);
  await boutons.first().tap();
  await expect(champ).toHaveValue("Je suis dispo ");
  await expect(champ).toBeFocused();
  await expect(page.locator(".reel-comments-send")).toBeDisabled();
  expect(await page.evaluate(p => { submitReelComment(); return findPostAnywhere(p).comments.length; }, id)).toBe(0);
  await page.keyboard.insertText("samedi");
  await page.locator(".reel-comments-send").tap();
  expect(await page.evaluate(p => findPostAnywhere(p).comments.map(c => c.text), id)).toEqual(["Je suis dispo samedi"]);
  await page.evaluate(p => { findPostAnywhere(p).mood = "all"; openReelComments(p); }, id);
  await expect(boutons).toHaveText(["Ça me rappelle…", "Je me demande…"]);
  await champ.fill("Mon message");
  await page.evaluate(p => openReelComments(p), id);
  await expect(champ).toHaveValue("Mon message");
  await expect(boutons.last()).toBeHidden();
});

test("visiteur • lecture libre sans boutons de saisie suggérée", async ({ page }) => {
  await bootVisiteur(page, { sansBienvenue: true });
  await page.evaluate(() => { openComments(state.seed.posts[0].id); });
  await expect(page.locator("#modalBackdrop.active #commentsBox")).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer un compte pour répondre" })).toBeVisible();
  await expect(page.locator(".cmt-amorces")).toHaveCount(0);
  await page.evaluate(() => { closeModal(); openReels(); openReelComments(reelsState.items[0].id); });
  await expect(page.locator("#reelCommentsPanel")).toHaveClass(/open/);
  await expect(page.locator(".cmt-amorces")).toHaveCount(0);
});
