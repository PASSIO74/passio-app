// ============================================================================
// LA PASSION D'UNE PUBLICATION OUVRE SA PAGE (2026-11-30)
// ----------------------------------------------------------------------------
// Demande de Benjamin, capture du fil à l'appui : « je voudrais que l'on puisse
// cliquer et ouvrir la page de la passion sur un post » — la mention
// « 🍷 Vin et spiritueux · 44 min » sous le nom de l'auteur.
//
// Trois bords :
//  ① un clic sur la mention ouvre la page de CETTE passion (openPassionExplorer) ;
//  ② il n'ouvre PAS AUSSI le profil de l'auteur : la mention vit dans
//     `.post-author`, dont le clic ouvre le profil (stopPropagation) ;
//  ③ le texte de la ligne est inchangé (deux suites l'assertent ailleurs), et
//     une publication sans passion ne rend pas une fausse cible cliquable.
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function rendre(page, post) {
  return page.evaluate((post) => {
    let box = document.getElementById("__pcp");
    if (box) box.remove();
    box = document.createElement("div");
    box.id = "__pcp";
    box.innerHTML = renderPostHTML(post);
    document.body.prepend(box);
    window.__appels = [];
    window.openPassionExplorer = function () { window.__appels.push(["passion"].concat([].slice.call(arguments))); };
    window.openUserProfile = function () { window.__appels.push(["profil"].concat([].slice.call(arguments))); };
    const tag = box.querySelector(".post-passion-tag");
    return {
      role: tag && tag.getAttribute("role"),
      texteMeta: box.querySelector(".post-author-meta").textContent.replace(/\s+/g, " ").trim(),
    };
  }, post);
}

const POST = {
  id: "p_pcp", authorId: "u_lea", passion: "cuisine", type: "text",
  text: "Contrôle.", mood: "creation", createdAt: Date.now(), likes: 0, comments: [], _source: "seed",
};

test("① ② un clic sur la passion ouvre SA page, et pas le profil de l'auteur", async ({ page }) => {
  await bootOnboarded(page);
  const vu = await rendre(page, POST);
  expect(vu.role).toBe("button");
  await page.locator("#__pcp .post-passion-tag").click();
  const appels = await page.evaluate(() => window.__appels);
  expect(appels.length, JSON.stringify(appels)).toBe(1);
  expect(appels[0][0]).toBe("passion");
  expect(appels[0][1]).toBe("cuisine");

  // Le reste de l'en-tête ouvre toujours le profil.
  await page.evaluate(() => { window.__appels = []; });
  await page.locator("#__pcp .post-author-name").click();
  const appels2 = await page.evaluate(() => window.__appels);
  expect(appels2.map((a) => a[0])).toEqual(["profil"]);
});

test("① la mention s'active au clavier (Entrée)", async ({ page }) => {
  await bootOnboarded(page);
  await rendre(page, POST);
  await page.locator("#__pcp .post-passion-tag").focus();
  await page.keyboard.press("Enter");
  const appels = await page.evaluate(() => window.__appels);
  expect(appels.map((a) => a[0])).toEqual(["passion"]);
});

test("③ texte inchangé, et pas de cible sans passion", async ({ page }) => {
  await bootOnboarded(page);
  const avec = await rendre(page, POST);
  expect(avec.texteMeta).toMatch(/Cuisine · /);
  const sans = await rendre(page, Object.assign({}, POST, { id: "p_pcp2", passion: "" }));
  expect(sans.role, "aucune page à ouvrir : simple texte").toBeNull();
});

test("la vraie page de la passion s'ouvre depuis la carte", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate((post) => {
    const box = document.createElement("div");
    box.id = "__pcp";
    box.innerHTML = renderPostHTML(post);
    document.body.prepend(box);
  }, POST);
  await page.locator("#__pcp .post-passion-tag").click();
  await expect(page.locator("#modalBackdrop.active")).toBeVisible();
  await expect(page.locator("#modalBackdrop .modal")).toContainText("Cuisine");
});
