// Pastille de l'onglet Messages pour une conversation NOUVELLE (2026-11-30).
//
// LE DÉFAUT. Un message reçu allumait bien la pastille (`unread + 1`), mais une
// conversation qui s'OUVRE sans message — quelqu'un m'ajoute à une discussion,
// ou une activité accepte ma participation et sa discussion de groupe s'ouvre —
// arrivait avec `unread: 0` : l'onglet Messages ne disait rien.
//
// Ce que cette suite exige : une conversation nouvelle compte 1 non-lu tant
// qu'elle n'a pas été ouverte, cette marque survit au rechargement serveur (qui
// la compte 0 faute de message), tombe à l'ouverture, et ne s'allume ni pour la
// discussion de l'activité que je GÈRE ni pour un simple passage.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const pastille = (page) => page.locator('#appNavV2 [data-v2-key="messages"] .nav-msg-badge');

async function viderConvs(page) {
  await page.evaluate(() => { getConversations().length = 0; renderMsgBadge(); });
}

test.describe("Pastille Messages — conversation nouvelle", () => {
  test("une conversation vide qui s'ouvre allume la pastille, l'ouvrir l'éteint", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    await expect(pastille(page)).toHaveCount(0);

    await page.evaluate(() => {
      const c = { id: "conv_nouvelle", userId: "11111111-1111-4111-8111-111111111111", userName: "Autre",
        userEmoji: "✨", userColor: "#7c3aed", unread: 0, lastAt: Date.now(), isGroup: false, messages: [] };
      getConversations().unshift(c);
      signalerNouvelleConversation(c);
    });
    await expect(pastille(page)).toHaveText("1");

    await page.evaluate(() => { goTo("messages"); openConversation("conv_nouvelle"); });
    await expect(pastille(page)).toHaveCount(0);
    expect(await page.evaluate(() => getConversations().find(c => c.id === "conv_nouvelle")._nouvelle)).toBeUndefined();
  });

  test("acceptée dans une activité : la discussion de groupe allume la pastille", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    await page.evaluate(() => {
      _ensureLocalEventConv({ id: "ev_acc", convId: "conv_ev_acc", title: "Sortie vélo",
        organizerId: "22222222-2222-4222-8222-222222222222", attendees: [] }, { signaler: true });
    });
    await expect(pastille(page)).toHaveText("1");
  });

  test("la discussion de l'activité que je gère, ou un miroir sans signal, n'allume rien", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    await page.evaluate(() => {
      _ensureLocalEventConv({ id: "ev_moi", convId: "conv_ev_moi", title: "Mon atelier",
        organizerId: MY_UID, _mine: true, attendees: [] }, { signaler: true });
      _ensureLocalEventConv({ id: "ev_x", convId: "conv_ev_x", title: "Autre",
        organizerId: "33333333-3333-4333-8333-333333333333", attendees: [] });
      renderMsgBadge();
    });
    expect(await page.evaluate(() => _convNonLus())).toBe(0);
    await expect(pastille(page)).toHaveCount(0);
  });

  test("le rechargement serveur (0 message, donc 0 non-lu) ne l'éteint pas", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    await page.evaluate(async () => {
      const c = { id: "conv_srv", userId: "44444444-4444-4444-8444-444444444444", userName: "Autre",
        userEmoji: "✨", userColor: "#7c3aed", unread: 0, lastAt: Date.now(), isGroup: false, messages: [] };
      getConversations().unshift(c);
      signalerNouvelleConversation(c);
      // Le serveur la rend sans message ni non-lu, comme après un redémarrage.
      window.supaLoadMyConversations = async () => [{ ...c, _nouvelle: undefined, unread: 0, messages: [], fromSupabase: true }];
      await _rafraichirConversationsServeur();
      await _rafraichirConversationsServeur({ fusion: true });
    });
    await expect(pastille(page)).toHaveText("1");
  });

  test("un premier message dans une conversation nouvelle compte 1, pas 2", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    const n = await page.evaluate(() => {
      const c = { id: "conv_premier", userId: "55555555-5555-4555-8555-555555555555", userName: "Autre",
        unread: 0, lastAt: Date.now(), isGroup: false, messages: [] };
      getConversations().unshift(c);
      signalerNouvelleConversation(c);
      compterMessageNonLu(c);
      const apres1 = c.unread;
      compterMessageNonLu(c);
      return [apres1, c.unread, c._nouvelle];
    });
    expect(n).toEqual([1, 2, undefined]);
  });

  test("lue sur un autre appareil : le rechargement serveur éteint la marque", async ({ page }) => {
    await bootOnboarded(page);
    await viderConvs(page);
    await page.evaluate(async () => {
      const c = { id: "conv_ailleurs", userId: "66666666-6666-4666-8666-666666666666", userName: "Autre",
        unread: 0, lastAt: Date.now(), isGroup: false, messages: [] };
      getConversations().unshift(c);
      signalerNouvelleConversation(c);
      window.supaLoadMyConversations = async () => [{ id: c.id, userId: c.userId, userName: "Autre", isGroup: false,
        unread: 0, _convLuA: Date.now(), messages: [], lastAt: c.lastAt, fromSupabase: true }];
      await _rafraichirConversationsServeur({ fusion: true });
    });
    await expect(pastille(page)).toHaveCount(0);
  });
});
