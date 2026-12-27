// ═══════════════════════════════════════════════════════════════════════════
// PUBLIER DANS UNE PASSION ABSENTE DE SON PROFIL (2026-12-27)
// Benjamin : « il faut pouvoir partager du contenu même si on n'a pas la
// passion dans son profil ». Revirement sur la règle du 2026-11-14.
//   ① du bouton « Changer » à la carte dans le Fil, sans rien ajouter au profil ;
//      la publication suivante repart d'une passion du profil ;
//   ② la destination survit à un aller-retour d'écran et au brouillon ;
//   ③ un compte sans aucune passion peut publier ;
//   ④ une passion archivée se choisit exprès ; un sélecteur périmé reste refusé ;
//   ⑤ la bobine a la même liberté ;
//   ⑥ au-delà de la fenêtre « je viens de publier », le Fil redevient le sien.
//   ⑦ une destination abandonnée ne s'impose pas à la suite.
// Compte de démonstration local : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function choisir(page, id, frappe) {
  await page.locator(".v6-passio .v6-lien").first().click();
  await page.waitForFunction(() => window.PassioPassions && PassioPassions.pret(), null, { timeout: 15000 });
  await page.locator("#modalContent .psel-input").fill(frappe);
  await page.locator(`#modalContent .psel-item[data-psel-id="${id}"]`).click();
  await expect(page.locator("#modalContent .psel-note")).toContainText("pas dans ton profil");
  await page.locator('#modalContent [data-psel="valider"]').click();
  await expect(page.locator("#modalContent .psel-input")).toBeHidden();
  await expect(page.locator("#postPassion")).toHaveValue(id);
}

test("① on publie hors de son profil, la carte est dans le Fil, le profil ne bouge pas", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const avant = await page.evaluate(() => ({ p: passionsPossedeesIds(), actif: state.user.currentProfileId, fil: [..._activeFeedPassions] }));
  expect(avant.p).not.toContain("cuisine");
  await page.evaluate(() => goTo("studio"));
  await choisir(page, "cuisine", "cuisine");
  await expect(page.locator("[data-v6-passio]")).toContainText("Cuisine");
  await page.locator("#postText").fill("Ma tarte hors profil");
  await page.locator("#studioPublierBtn").click();
  await expect(page.locator("#feedList")).toContainText("Ma tarte hors profil", { timeout: 10000 });
  const apres = await page.evaluate(() => {
    goTo("studio");
    return {
      p: passionsPossedeesIds(), actif: state.user.currentProfileId, fil: [..._activeFeedPassions],
      post: state.userPosts.find((x) => /hors profil/.test(x.text)).passion,
      suivante: document.getElementById("postPassion").value,
    };
  });
  expect(apres.post).toBe("cuisine");
  expect({ p: apres.p, actif: apres.actif, fil: apres.fil }).toEqual(avant);
  expect(avant.p).toContain(apres.suivante);
});

test("② la destination survit à un aller-retour d'écran, et revient avec le brouillon", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  await page.evaluate(() => goTo("studio"));
  await choisir(page, "cuisine", "cuisine");
  await page.locator("#postText").fill("Brouillon de cuisine");
  await page.waitForTimeout(900);
  await page.evaluate(() => { goTo("feed"); goTo("studio"); });
  await expect(page.locator("#postPassion")).toHaveValue("cuisine");
  await expect(page.locator("[data-v6-passio]")).toContainText("Cuisine");
  await page.evaluate(() => {
    definirPassionStudioHorsProfil(null);
    document.getElementById("postText").value = "";
    goTo("feed"); goTo("studio");
  });
  await expect(page.locator("#postPassion")).not.toHaveValue("cuisine");
  await page.locator("#studioBrouillon").getByRole("button", { name: "Reprendre", exact: true }).click();
  await expect(page.locator("#postPassion")).toHaveValue("cuisine");
  await expect(page.locator("#postText")).toHaveValue("Brouillon de cuisine");
  await expect(page.locator("#studioBrouillon")).toHaveCount(0);
});

test("③ un compte sans aucune passion peut publier", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  await page.evaluate(() => { state.user.profiles.forEach((p) => { p._parDefaut = true; }); goTo("studio"); });
  await choisir(page, "cuisine", "cuisine");
  await page.locator("#postText").fill("Sans passion au profil");
  await page.locator("#studioPublierBtn").click();
  await page.waitForFunction(() => state.userPosts.some((p) => p.text === "Sans passion au profil"));
  const r = await page.evaluate(() => ({
    passion: state.userPosts.find((p) => p.text === "Sans passion au profil").passion, possedees: passionsPossedeesIds(),
  }));
  expect(r).toEqual({ passion: "cuisine", possedees: [] });
});

test("④ une passion archivée se choisit exprès ; un sélecteur périmé reste refusé", async ({ page }) => {
  await bootOnboarded(page, null, 3);
  const r = await page.evaluate(() => {
    goTo("studio");
    const sel = document.getElementById("postPassion");
    sel.value = "sport";
    state.user.profiles.find((p) => p.passion === "sport").archived = true;
    document.getElementById("postText").value = "Périmé";
    publishPost();
    const perime = state.userPosts.some((p) => p.text === "Périmé");
    publierSurPassion("sport");
    document.getElementById("postText").value = "Exprès";
    publishPost();
    const post = state.userPosts.find((p) => p.text === "Exprès");
    return { perime, expres: post && post.passion, archivee: state.user.profiles.find((p) => p.passion === "sport").archived };
  });
  expect(r).toEqual({ perime: false, expres: "sport", archivee: true });
});

test("⑤ la bobine se range aussi dans une passion hors profil", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const r = await page.evaluate(async () => {
    meOpen("bobine"); meSetMedia("data:video/webm;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAA", "video");
    // mePublish ignore un envoi dans les 700 ms qui suivent l'entrée en édition.
    await new Promise((f) => setTimeout(f, 900));
    PassioUIV7.openReelSheet();
    const sel = document.getElementById("v7BobinePassion");
    let cfg = null;
    const vrai = PassionSearchSelector.ouvrir;
    PassionSearchSelector.ouvrir = (c) => { cfg = c; };
    document.getElementById("v7BobinePassionChoisir").click();
    PassionSearchSelector.ouvrir = vrai;
    cfg.onValider(["cuisine"]);
    const valeur = sel.value;
    document.getElementById("v7BobinePublier").click();
    for (let i = 0; i < 50 && !state.userPosts.some((p) => p.isReel); i++) await new Promise((f) => setTimeout(f, 100));
    const b = state.userPosts.find((p) => p.isReel);
    return { valeur, passion: b && b.passion, possedees: passionsPossedeesIds() };
  });
  expect(r.valeur).toBe("cuisine");
  expect(r.passion).toBe("cuisine");
  expect(r.possedees).not.toContain("cuisine");
});

test("⑥ passé le délai, la publication hors profil quitte mon Fil et reste sur mon profil", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  await page.evaluate(() => {
    const p = (id, h) => ({ id, authorId: MY_UID || "me", passion: "cuisine", mood: "all", type: "text", text: id, createdAt: Date.now() - h * 3600000, likes: 0, comments: [] });
    state.userPosts.unshift(p("recette_fraiche", 0.1), p("recette_ancienne", 30));
    goTo("feed"); window._feedDomSig = null; renderFeed();
  });
  await expect(page.locator("#feedList")).toContainText("recette_fraiche");
  await expect(page.locator("#feedList")).not.toContainText("recette_ancienne");
  await page.evaluate(() => goTo("profiles"));
  await expect(page.locator("#myPosts")).toContainText("recette_ancienne");
});

test("⑦ une destination hors profil abandonnée ne s'impose pas à la publication suivante", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  await page.evaluate(() => goTo("studio"));
  const propre = await page.locator("#postPassion").inputValue();
  // Un titre seul est une publication en cours : la destination tient.
  await choisir(page, "cuisine", "cuisine");
  await page.evaluate(() => { document.getElementById("postAccroche").value = "Mon titre"; goTo("feed"); ouvrirStudioPublication(); });
  await expect(page.locator("#postPassion")).toHaveValue("cuisine");
  await page.evaluate(() => { document.getElementById("postAccroche").value = ""; });
  // Rien d'écrit : « Créer → Publication » repart du profil.
  await choisir(page, "cuisine", "cuisine");
  await page.evaluate(() => { goTo("feed"); ouvrirStudioPublication(); });
  await expect(page.locator("#postPassion")).toHaveValue(propre);
  // Choisie APRÈS le texte : le brouillon la retient.
  await page.locator("#postText").fill("Texte avant passion");
  await page.waitForTimeout(900);
  await choisir(page, "cuisine", "cuisine");
  expect(await page.evaluate(() => lireBrouillonStudio().passion)).toBe("cuisine");
  // Reprendre un brouillon du profil oublie la destination hors profil d'avant.
  await page.evaluate((p) => {
    const d = lireBrouillonStudio(); d.passion = p;
    localStorage.setItem(BROUILLON_STUDIO_KEY, JSON.stringify(d));
    document.getElementById("postText").value = "";
    publierSurPassion("cuisine");
    reprendreBrouillonStudio();
    goTo("feed"); goTo("studio");
  }, propre);
  await expect(page.locator("#postPassion")).toHaveValue(propre);
  await expect(page.locator("#postText")).toHaveValue("Texte avant passion");
});
