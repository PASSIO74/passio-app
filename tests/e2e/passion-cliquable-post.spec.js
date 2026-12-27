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
    _lierCartesFil(box);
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
    _lierCartesFil(box);
    document.body.prepend(box);
  }, POST);
  await page.locator("#__pcp .post-passion-tag").click();
  await expect(page.locator("#modalBackdrop.active")).toBeVisible();
  await expect(page.locator("#modalBackdrop .modal")).toContainText("Cuisine");
});

// ── Suites du 2026-11-30 (« met en place ») ─────────────────────────────────
// ④ Un bouton ne contient pas de bouton (ARIA) : quand la mention est cliquable,
//    `.post-author` devient un conteneur tabulable (`data-clavier`), et Entrée
//    sur lui ouvre toujours le profil. Sans mention cliquable, il reste bouton.
test("④ .post-author n'est plus un bouton qui contient un bouton, et s'active toujours au clavier", async ({ page }) => {
  await bootOnboarded(page);
  await rendre(page, POST);
  const avec = await page.evaluate(() => {
    const a = document.querySelector("#__pcp .post-author");
    return { role: a.getAttribute("role"), clavier: a.getAttribute("data-clavier"), tab: a.getAttribute("tabindex"),
      imbriques: document.querySelectorAll('#__pcp [role="button"] [role="button"]').length };
  });
  expect(avec.role, "plus de role=button sur le conteneur").toBeNull();
  expect(avec.clavier).toBe("1");
  expect(avec.tab).toBe("0");
  expect(avec.imbriques, "aucun bouton dans un bouton").toBe(0);
  await page.locator("#__pcp .post-author").focus();
  await page.keyboard.press("Enter");
  expect((await page.evaluate(() => window.__appels)).map((a) => a[0])).toEqual(["profil"]);

  await rendre(page, Object.assign({}, POST, { id: "p_pcp3", passion: "" }));
  const sans = await page.evaluate(() => document.querySelector("#__pcp .post-author").getAttribute("role"));
  expect(sans, "sans mention cliquable, le conteneur reste un bouton").toBe("button");
});

// ⑤ Le CHEMIN DE RETOUR : `openModal` n'empile pas. Depuis un post du profil
//    visité, la page de la passion doit offrir « ← Retour au profil », et ce
//    lien doit rendre le profil. Depuis le fil, pas de retour inventé.
test("⑤ depuis le profil visité, la page de la passion ramène au profil", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => openUserProfile("u_lea"));
  await expect(page.locator("#modalBackdrop.active #visitedContent")).toBeAttached();
  await page.evaluate((post) => {
    const c = document.getElementById("visitedContent");
    const d = document.createElement("div");
    d.id = "__pcp_v";
    d.innerHTML = renderPostHTML(Object.assign({}, post, { id: "p_pcp_v", authorId: "u_lea" }));
    _lierCartesFil(d);
    c.prepend(d);
  }, POST);
  await page.locator("#__pcp_v .post-passion-tag").click();
  await expect(page.locator("#modalBackdrop .passion-explorer-retour .link")).toBeVisible();
  await expect(page.locator("#modalBackdrop .modal")).toContainText("Cuisine");
  await page.locator("#modalBackdrop .passion-explorer-retour .link").click();
  await expect(page.locator("#modalBackdrop.active #visitedContent")).toBeAttached();
  // Le BON profil : un retour vers un autre compte passerait la ligne au-dessus.
  expect(await page.evaluate(() => window._visited && window._visited.authorId)).toBe("u_lea");
});

test("⑤ bis depuis le fil, la page de la passion n'invente pas de retour", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate((post) => {
    const box = document.createElement("div");
    box.id = "__pcp";
    box.innerHTML = renderPostHTML(post);
    _lierCartesFil(box);
    document.body.prepend(box);
  }, POST);
  await page.locator("#__pcp .post-passion-tag").click();
  await expect(page.locator("#modalBackdrop.active")).toBeVisible();
  await expect(page.locator("#modalBackdrop .passion-explorer-retour")).toHaveCount(0);
});
