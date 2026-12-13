// 2026-12-01 (Benjamin) : « pouvoir cliquer sur abonnés et abonnements sur les
// profils pour voir qui y a ». Les deux compteurs d'un profil VISITÉ ouvrent la
// liste de CE compte (pas la mienne), et un profil ouvert depuis cette liste y ramène.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function brancherFollows(page) {
  await page.evaluate(() => {
    window.__requetes = [];
    const rel = { abonnes: [{ follower_id: "u_hugo" }], abonnements: [{ following_id: "u_lea" }] };
    function builder(table) {
      const filtres = {};
      const b = {
        select() { return b; }, limit() { return b; }, in() { return b; },
        eq(col, val) { filtres[col] = val; return b; },
        then(res, rej) {
          window.__requetes.push({ table, filtres: { ...filtres } });
          let data = [];
          if (table === "follows") data = filtres.following_id ? rel.abonnes : rel.abonnements;
          if (table === "profiles") data = [{ id: "u_hugo", username: "Hugo" }, { id: "u_lea", username: "Léa" }];
          return Promise.resolve({ data, error: null, count: data.length }).then(res, rej);
        },
      };
      return b;
    }
    window.supa = { from: builder };
    try { supa = window.supa; } catch (e) {}
  });
}

test("① les compteurs d'un profil visité ouvrent SES listes, avec retour", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => openUserProfile("u_clara"));
  await page.waitForTimeout(400);
  await brancherFollows(page);
  const m = page.locator("#modalContent");
  await m.locator(".main-profile-stat.stat-liste").nth(0).click();
  await expect(m.locator(".modal-title")).toHaveText("Abonnés");
  await expect(m.locator(".personne-ligne")).toHaveText(/Hugo/);
  const req = await page.evaluate(() => window.__requetes.find((r) => r.table === "follows"));
  expect(req.filtres.following_id, "la liste de CE compte, pas la mienne").toBe("u_clara");

  await m.locator(".personne-ligne").first().click();
  await page.waitForTimeout(300);
  await brancherFollows(page);
  await expect(m.locator(".profil-retour-liste")).toHaveText("← Abonnés");
  await m.locator(".profil-retour-liste").click();
  await expect(m.locator(".modal-title")).toHaveText("Abonnés");
  const reqs = await page.evaluate(() => window.__requetes.filter((r) => r.table === "follows"));
  expect(reqs[reqs.length - 1].filtres.following_id, "le retour rouvre la liste de u_clara").toBe("u_clara");

  await m.locator(".personnes-retour-profil").click();
  await page.waitForTimeout(400);
  await brancherFollows(page);
  await m.locator(".main-profile-stat.stat-liste").nth(1).click();
  await expect(m.locator(".modal-title")).toHaveText("Abonnements");
  await expect(m.locator(".personne-ligne")).toHaveText(/Léa/);
});

test("② un compte privé que je ne suis pas ne montre pas sa liste", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(async () => {
    await openFollowersList("u_clara");
  });
  await page.evaluate(() => { window._visited = { authorId: "u_prive", locked: true }; return openFollowingList("u_prive"); });
  await expect(page.locator("#peopleListBody")).toContainText("Ce compte est privé");
});
