const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const ID = "6396ff83-8970-4320-824f-1cc9165f47fb";
const PSEUDO = "Visite hors ligne";

// Compter les GET du profil visité, sans confondre les lectures d'autres comptes au démarrage.
async function simulerProfil(page, { incomplet = false } = {}) {
  const lectures = [];
  const ligne = {
    id: ID, username: PSEUDO, handle: null, emoji: "🎵", color: "#8b5cf6",
    passion_id: null, passions: [{ id: "musique" }, { id: "sport", archived: true }],
    bio: "Essai", avatar_url: null, cover_url: null, is_private: false, rs_links: [],
  };
  await page.route("**/rest/v1/profiles*", async route => {
    const req = route.request();
    const q = new URL(req.url()).searchParams;
    const parId = q.get("id") === "eq." + ID;
    const parPseudo = q.get("username") === "ilike." + PSEUDO;
    if (req.method() !== "GET" || (!parId && !parPseudo && q.get("id") !== "eq." + PSEUDO)) {
      return route.fallback();
    }
    lectures.push(parPseudo ? "pseudo" : parId ? "id" : "id absent");
    const profil = { ...ligne };
    if (incomplet && lectures.length === 1) delete profil.is_private;
    const resultat = parId || parPseudo ? [profil] : [];
    const unique = /vnd\.pgrst\.object/.test(req.headers().accept || "");
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: unique ? (resultat[0] || null) : resultat,
    });
  });
  return { lectures, ligne };
}

test.beforeEach(async ({ page }) => { await bootOnboarded(page); });

test("une lecture par visite, y compris au retour après passage en privé", async ({ page }) => {
  const { lectures, ligne } = await simulerProfil(page);
  await page.evaluate(id => openUserProfile(id), ID);
  expect(lectures).toEqual(["id"]);
  expect(await page.evaluate(() => window._visited.locked)).toBe(false);
  await expect(page.locator('#visitedPassions [data-passion-tile="musique"]')).toHaveCount(1);
  await expect(page.locator('#visitedPassions [data-passion-tile="sport"]')).toHaveCount(0);

  await page.evaluate(() => closeModal());
  ligne.is_private = true;
  await page.evaluate(id => openUserProfile(id), ID);
  expect(lectures).toEqual(["id", "id"]);
  expect(await page.evaluate(() => window._visited.locked)).toBe(true);
  await expect(page.locator("#modalContent [data-prive-titre]")).toHaveText("Ce compte est privé");
});

test("la recherche par pseudo fournit déjà toute la fiche du compte résolu", async ({ page }) => {
  const { lectures, ligne } = await simulerProfil(page);
  ligne.is_private = true;
  await page.evaluate(pseudo => openUserProfile(pseudo), PSEUDO);
  expect(lectures).toEqual(["id absent", "pseudo"]);
  expect(await page.evaluate(() => window._visited)).toMatchObject({ authorId: ID, locked: true });
});

test("une ligne partielle déclenche une lecture complète avant de montrer le contenu", async ({ page }) => {
  const { lectures, ligne } = await simulerProfil(page, { incomplet: true });
  ligne.is_private = true;
  await page.evaluate(id => openUserProfile(id), ID);
  expect(lectures).toEqual(["id", "id"]);
  expect(await page.evaluate(() => window._visited.locked)).toBe(true);
});

test("un lien reste bloqué après résolution du pseudo en identifiant", async ({ page }) => {
  const { lectures } = await simulerProfil(page);
  await page.evaluate(id => { state.user.blocked = [id]; }, ID);
  await page.evaluate(pseudo => openUserProfile(pseudo, "lien"), PSEUDO);
  expect(lectures).toEqual(["id absent", "pseudo"]);
  expect(await page.evaluate(() => window._visited?.authorId)).not.toBe(ID);
  await expect(page.locator("#visitedProfileActions")).toHaveCount(0);
});
