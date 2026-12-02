// ═══════════════════════════════════════════════════════════════════════════
// PROFIL VISITÉ → « LIRE LA SUITE » (2026-12-02)
// La modale du profil visité est en z-index 10001, la page d'une publication
// en 200 : toucher « Lire la suite » (le texte, la photo) d'une carte du profil
// visité ouvrait la page DERRIÈRE la modale — rien ne bougeait à l'écran
// (capture de Benjamin, publication de Mag ouverte depuis Explorer → « Voir »).
// openPost ferme désormais la modale, et closePost ramène au profil.
// Puis (Benjamin, même jour) : « Lire la suite » DÉPLIE le texte sur place,
// sans ouvrir la page — c'est toucher le reste de la carte qui l'ouvre.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function poserPostLong(page) {
  return page.evaluate(() => {
    const p = (state.seed.posts || []).find((x) => x && x.authorId && !x.isReel);
    state.seed.posts.unshift(Object.assign({}, p, {
      id: "p_long_visite", type: "text", image: null, video: null, audio: null, cover: null,
      text: "Bientôt une année !!! Je n'en reviens pas comme le temps passe vite. ".repeat(5) + "FIN-DU-TEXTE",
      createdAt: Date.now(), comments: [],
    }));
    return p.authorId;
  });
}
const CORPS = '#visitedContent [data-postid="p_long_visite"] .post-body';

test("« Lire la suite » DÉPLIE le texte sur place : ni page ouverte, ni profil fermé, et le dépli survit au re-rendu", async ({ page }) => {
  await bootOnboarded(page);
  const auteur = await poserPostLong(page);
  await page.evaluate((a) => openUserProfile(a, "seed"), auteur);
  const corps = page.locator(CORPS);
  await expect(corps).not.toContainText("FIN-DU-TEXTE");
  const hAvant = (await corps.boundingBox()).height;
  await corps.locator(".post-lire-suite").click();

  await expect(corps).toContainText("FIN-DU-TEXTE");
  await expect(corps.locator(".post-lire-suite")).toHaveCount(0);
  expect((await corps.boundingBox()).height, "la carte s'est agrandie").toBeGreaterThan(hAvant);
  await expect(page.locator("#postDetailPage")).toBeHidden();
  await expect(page.locator("#modalBackdrop.active #visitedContent")).toBeVisible();

  // Un re-rendu du contenu ne replie pas.
  await page.evaluate(() => _renderVisitedContent());
  await expect(page.locator(CORPS)).toContainText("FIN-DU-TEXTE");
});

test("toucher le TEXTE (hors « Lire la suite ») ouvre la publication AU PREMIER PLAN, et ← ramène au profil", async ({ page }) => {
  await bootOnboarded(page);
  const auteur = await poserPostLong(page);
  await page.evaluate((a) => openUserProfile(a, "seed"), auteur);
  await page.locator(CORPS).click({ position: { x: 10, y: 10 } });

  await expect(page.locator("#postDetailPage")).toBeVisible();
  const auPremierPlan = await page.evaluate(() => {
    const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return !!(e && e.closest("#postDetailPage"));
  });
  expect(auPremierPlan, "la publication n'est plus cachée derrière la modale").toBe(true);
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  await expect(page.locator("#postDetailContent .post-body")).toContainText("FIN-DU-TEXTE");

  await page.locator('#postDetailPage button[aria-label="Fermer la publication"]').click();
  await expect(page.locator("#postDetailPage")).toBeHidden();
  await expect(page.locator("#modalBackdrop.active #visitedContent")).toBeVisible();
});

// Un espion sur `openUserProfile` (appelé par son nom global, dans le
// `setTimeout(…, 0)` de closePost) : déterministe, aucune fenêtre de temps.
async function retoursAuProfil(page, avecGoTo) {
  return page.evaluate(async (nav) => {
    const p = (state.seed.posts || []).find((x) => x && x.authorId && !x.isReel);
    window.__rouvert = 0;
    const o = window.openUserProfile;
    window.openUserProfile = function () { window.__rouvert++; return o.apply(this, arguments); };
    window._postRetourProfil = p.authorId;
    document.getElementById("postDetailPage").style.display = "flex";
    if (nav) goTo("feed"); else closePost();
    await new Promise((r) => setTimeout(() => setTimeout(r, 0), 0));
    return window.__rouvert;
  }, avecGoTo);
}

test("une navigation (goTo) depuis la publication ne rouvre PAS le profil visité", async ({ page }) => {
  await bootOnboarded(page);
  expect(await retoursAuProfil(page, true), "goTo ne ramène pas au profil").toBe(0);
});

test("contrôle positif : fermer la publication (←) rouvre bien le profil — l'espion capte l'appel", async ({ page }) => {
  await bootOnboarded(page);
  expect(await retoursAuProfil(page, false)).toBe(1);
});
