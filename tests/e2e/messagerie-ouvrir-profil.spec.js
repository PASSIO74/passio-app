const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ hasTouch: true, serviceWorkers: "block" });

async function preparer(page) {
  await page.route(/supabase\.co/, route => route.fulfill({ json: [] }));
  await bootOnboarded(page);
  return page.evaluate(() => {
    const [alice, bruno] = ["Alice", "Bruno"].map((nom, i) => {
      const id = "abcd1234-0000-4000-8000-00000000000" + i;
      cacheRemoteProfile({ id, username: nom, emoji: "🌿" });
      return id;
    });
    const at = Date.now();
    getConversations().push(
      { id: "dm_profil", userId: alice, userName: "Alice", unread: 2, lastAt: at, messages: [] },
      { id: "grp_profil", isGroup: true, groupName: "Randonnée", userIds: [alice, bruno],
        lastAt: at, messages: [{ id: "salut", from: bruno, fromName: "Bruno", text: "Bonjour", at }] }
    );
    saveConversationsNow();
    goTo("messages");
    renderMessages();
    return { alice, bruno };
  });
}

async function verifierProfil(page, id) {
  await expect(page.locator("#modalBackdrop.active #visitedContent")).toBeVisible();
  expect(await page.evaluate(() => window._visited.authorId)).toBe(id);
}

test("toucher la photo ouvre le profil sans lire le fil, toucher l’aperçu ouvre la conversation", async ({ page }) => {
  const { alice } = await preparer(page);
  const carte = page.locator('[data-conv-id="dm_profil"].msg-card');
  await carte.locator(".msg-avatar").tap();
  await verifierProfil(page, alice);
  await expect(page.locator("#conv-fullpage")).not.toHaveClass(/active/);
  await page.evaluate(() => closeModal());
  await expect(carte).toHaveClass(/unread/);
  await carte.locator(".msg-preview").tap();
  await expect(page.locator("#conv-fullpage")).toHaveClass(/active/);
  await page.locator("#convFpHead .conv-fp-name").tap();
  await verifierProfil(page, alice);
  await page.evaluate(() => closeModal());
  await expect(page.locator("#convFpHead")).toContainText("Alice");
});

test("un groupe ouvre son fil et chaque membre ouvre son propre profil", async ({ page }) => {
  const { alice, bruno } = await preparer(page);
  await page.locator('[data-conv-id="grp_profil"] .msg-avatar').tap();
  await page.locator(".conv-sender-name").tap();
  await verifierProfil(page, bruno);
  await page.evaluate(() => closeModal());
  await page.getByRole("button", { name: "Membres du groupe" }).tap();
  await page.locator(".grp-membre").getByText("Alice", { exact: true }).tap();
  await verifierProfil(page, alice);
});
