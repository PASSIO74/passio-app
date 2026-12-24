// LOT-50 — Un seul intitulé public, sans compteur. Les comptes internes
// restent utiles à la lecture des réponses et aux mises à jour du fil.
const { test, expect } = require("@playwright/test");
const { lireSource } = require("../../scripts/lib/sources-app.cjs");
const { bootOnboarded } = require("./app-helper");

test("① la page d'une publication titre « Discussion » même avec des réponses", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    const p = state.seed.posts.find((x) => Array.isArray(x.comments) && x.comments.length) || state.seed.posts[0];
    openPost(p.id);
    await new Promise((res) => setTimeout(res, 400));
    const t = document.querySelector(".post-page-intertitre");
    return { titre: t ? t.textContent.trim() : null, n: nbCommentairesPost(p) };
  });
  expect(r.n).toBeGreaterThan(0);
  expect(r.titre).toBe("Discussion");
});

test("② « Discussion » est la seule forme écrite par le code", () => {
  const sources = ["js/app-02-state-utils.js", "js/app-04-comments-shop.js", "js/app-08-ui-modals-tour.js"].map((f) => lireSource(f)).join("\n");
  expect(sources).not.toMatch(/["`]Discussion (?:· |\()/);
  expect(sources).not.toMatch(/Commentaires \(\$\{/);
});
