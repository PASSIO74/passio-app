// Réouverture d'un compte existant, avec les vrais scripts et un serveur local fictif.
// Le rappel différé d'emoji-misc ne doit pas recharger une seconde fois les données.
const { test, expect } = require("@playwright/test");
const { FauxServeur, ouvrirCompte } = require("./audit-2026-11-parcours-faux-serveur");
const A = "aaaaaaaa-0000-4000-8000-000000000042";

for (const [ancre, lent] of [["", false], ["#messages", false], ["", true]]) {
  test("réouverture du compte sans double initialisation " + (lent ? "restauration lente" : ancre || "du fil"), async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const serveur = new FauxServeur();
      serveur.compte(A, "alice_ouverture");
      serveur.t.posts.push({ id: "ouverture_1", author_id: A, content: "Bonjour", passion_id: "musique",
        created_at: new Date().toISOString(), is_reel: false });
      let stories = 0;
      let retard = false;
      if (lent) {
        const brancher = serveur.brancher.bind(serveur);
        serveur.brancher = async page => {
          await brancher(page);
          await page.route(/supabase\.co\/rest\/v1\/user_state/, async route => {
            if (!retard && route.request().method() === "GET") {
              retard = true;
              // Répondre seulement une fois le rappel secondaire arrivé
              // pendant la restauration, même sur une machine occupée.
              await page.waitForFunction(() => performance.getEntriesByName("passio:restauration-en-cours").length > 0,
                null, { timeout: 5000 }).catch(() => {});
            }
            return route.fallback();
          });
        };
      }
      ctx.on("request", r => {
        if (r.method() === "GET" && new URL(r.url()).pathname === "/rest/v1/stories") stories++;
      });
      const { page } = await ouvrirCompte(ctx, serveur, A, { nom: "alice_ouverture", query: ancre });
      expect(retard).toBe(lent);
      if (lent) expect(await page.evaluate(() => performance.getEntriesByName("passio:restauration-en-cours").length)).toBe(1);
      await page.waitForFunction(() => performance.getEntriesByName("passio:compte-repris").length === 1);
      await expect(page.locator(ancre ? "#screen-messages.active" : "#screen-feed.active")).toHaveCount(1);
      await expect.poll(() => stories).toBeGreaterThan(0);
      expect(stories, "une seule initialisation lit les stories du compte").toBe(1);
      if (!ancre) await expect(page.locator('#feedList [data-postid="ouverture_1"]').first()).toBeVisible();
      const gardes = await page.evaluate(() => {
        const verifie = compteDejaOuvertAuDemarrage;
        const avant = verifie();
        window._finDeSessionEcoutee = false;
        const sansSession = verifie();
        window._finDeSessionEcoutee = true;
        state.tourSeen = false;
        const premiereVisite = verifie();
        state.tourSeen = true;
        localStorage.setItem("passio_uid", "autre");
        const autre = verifie();
        return [avant, sansSession, premiereVisite, autre];
      });
      if (!ancre) expect(gardes).toEqual([true, false, false, false]);
    } finally { await ctx.close(); }
  });
}
