// ═══════════════════════════════════════════════════════════════════════════
// PROFIL VISITÉ → « LIRE LA SUITE » (2026-12-02)
// La modale du profil visité est en z-index 10001, la page d'une publication
// en 200 : toucher « Lire la suite » (le texte, la photo) d'une carte du profil
// visité ouvrait la page DERRIÈRE la modale — rien ne bougeait à l'écran
// (capture de Benjamin, publication de Mag ouverte depuis Explorer → « Voir »).
// openPost ferme désormais la modale, et closePost ramène au profil.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("« Lire la suite » sur le profil visité ouvre la publication AU PREMIER PLAN, et le retour ramène au profil", async ({ page }) => {
  await bootOnboarded(page);
  const auteur = await page.evaluate(() => {
    const p = (state.seed.posts || []).find((x) => x && x.authorId && !x.isReel);
    const id = "p_long_visite";
    state.seed.posts.unshift(Object.assign({}, p, {
      id, type: "text", image: null, video: null, audio: null, cover: null,
      text: "Bientôt une année !!! Je n'en reviens pas comme le temps passe vite. ".repeat(6),
      createdAt: Date.now(), comments: [],
    }));
    return p.authorId;
  });
  await page.evaluate((a) => openUserProfile(a, "seed"), auteur);
  const suite = page.locator('#visitedContent [data-postid="p_long_visite"] .post-body span', { hasText: "Lire la suite" });
  await expect(suite).toBeVisible();
  await suite.click();

  // La page est À L'ÉCRAN : c'est elle qui reçoit un point du milieu, pas la modale.
  await expect(page.locator("#postDetailPage")).toBeVisible();
  const auPremierPlan = await page.evaluate(() => {
    const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return !!(e && e.closest("#postDetailPage"));
  });
  expect(auPremierPlan, "la publication n'est plus cachée derrière la modale").toBe(true);
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
  await expect(page.locator("#postDetailContent .post-body")).toContainText("Je n'en reviens pas");

  // ← ramène au profil d'où l'on venait.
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
