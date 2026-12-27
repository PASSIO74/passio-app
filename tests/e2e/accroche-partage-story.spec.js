// ACCROCHE D'UNE PUBLICATION ET PARTAGE DANS MA STORY (2026-12-27, remarques de Marc)
//   ① l'accroche écrite au Studio se peint en gras AU-DESSUS du média, une seule fois ;
//   ② elle se corrige par « Modifier le texte » et s'enlève en vidant le champ ;
//   ③ sans accroche, la carte n'a aucun nœud de plus ;
//   ④ « Ajouter à ma story » n'écrit que l'identifiant, et la carte ouvre l'original ;
//   ⑤ original absent du serveur, refus de l'auteur : « Publication indisponible » ;
//   ⑥ exemple, compte privé, repartage, refus : pas de bouton ;
//   ⑦ un contenu hostile reste du texte.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const AUTEUR = "a1b2c3d4-0000-4000-8000-00000000e101";

async function semer(page, champs) {
  await page.evaluate(({ champs, PIXEL, AUTEUR }) => {
    window.requireAuthentication = () => true;
    state.supabasePosts = [Object.assign({
      id: "post_accroche", authorId: AUTEUR, authorName: "Marc Revel", authorEmoji: "⚽", authorColor: "#8b5cf6",
      passion: state.user.profiles[0].passion, mood: "creation", type: "photo", image: PIXEL,
      text: composerAccroche("C'était mieux avant ??", "Aujourd'hui, on parle beaucoup d'argent. ".repeat(8)),
      createdAt: Date.now(), comments: [], likes: 0, fromSupabase: true, overlays: null,
    }, champs || {})];
    window._feedDomSig = null; goTo("feed"); renderFeed();
  }, { champs, PIXEL, AUTEUR });
}
const lireStory = (page) => page.evaluate(() => { const s = state.seed.stories[0]; storyGroups = [{ authorId: s.authorId, stories: [s] }]; openStoryViewerAt(0, 0); });

test("① Studio : l'accroche part avec le texte et se lit au-dessus du média", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => { window.requireAuthentication = () => true; goTo("studio"); });
  await page.locator("#postAccroche").fill("  C'était   mieux avant ??  ");
  await page.locator("#postText").fill("Aujourd'hui, on parle beaucoup d'argent.");
  await page.locator("#postStoryPermis").uncheck();
  await page.locator("#studioPublierBtn").click();
  await expect.poll(() => page.evaluate(() => (state.userPosts[0] || {}).text)).toBe("\u2063C'était mieux avant ??\nAujourd'hui, on parle beaucoup d'argent.");
  expect(await page.evaluate(() => state.userPosts[0].overlays)).toEqual([{ type: "reglage", story: false }]);
  await expect(page.locator("#postAccroche")).toHaveValue("");
});

test("① bis — carte : accroche au-dessus de la photo, aperçu court, puis dépliage sans doublon", async ({ page }) => {
  await bootOnboarded(page); await semer(page);
  const carte = page.locator('#feedList .post[data-postid="post_accroche"]');
  await expect(carte.locator(".post-accroche")).toHaveText("C'était mieux avant ??");
  const y = await carte.evaluate((c) => [".post-header", ".post-accroche", ".post-media-porte", ".post-body"].map((s) => c.querySelector(s).getBoundingClientRect().top));
  expect([...y].sort((a, b) => a - b)).toEqual(y);
  await expect(carte.locator(".post-body")).not.toContainText("mieux avant");
  const lignes = await carte.locator(".post-body").evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  expect(lignes).toBeLessThanOrEqual(3);
  await carte.locator(".post-lire-suite").click();
  await expect(carte.locator(".post-lire-suite")).toHaveCount(0);
  await expect(carte.locator(".post-body")).not.toContainText("mieux avant");
  await page.evaluate(() => openPost("post_accroche"));
  await expect(page.locator("#postDetailContent .post-accroche")).toHaveText("C'était mieux avant ??");
});

test("② l'accroche se corrige et s'enlève ; ③ sans elle, aucun nœud de plus", async ({ page }) => {
  await bootOnboarded(page); await semer(page, { fromSupabase: false });
  await page.evaluate(() => modifierTextePublication("post_accroche"));
  await expect(page.locator("#pubAccrocheEdit")).toHaveValue("C'était mieux avant ??");
  await expect(page.locator("#pubTexteEdit")).not.toHaveValue(/mieux avant/);
  await page.locator("#pubAccrocheEdit").fill("Le foot d'avant");
  await page.locator("#pubTexteEnregistrer").click();
  await expect(page.locator("#feedList .post-accroche")).toHaveText("Le foot d'avant");
  await page.evaluate(() => modifierTextePublication("post_accroche"));
  await page.locator("#pubAccrocheEdit").fill("");
  await page.locator("#pubTexteEnregistrer").click();
  await expect(page.locator('#feedList .post[data-postid="post_accroche"]')).toBeVisible();
  await expect(page.locator("#feedList .post-accroche")).toHaveCount(0);
  expect(await page.evaluate(() => findPostAnywhere("post_accroche").text.charAt(0))).toBe("A");
});

test("④ Ajouter à ma story : l'identifiant seul, une carte lisible, qui ouvre l'original", async ({ page }) => {
  await bootOnboarded(page); await semer(page);
  await page.evaluate(() => { window._supaReal = false; sharePost("post_accroche"); });
  await page.locator("#_partageMaStory").click();
  const s = await page.evaluate(() => state.seed.stories[0]);
  expect(s.overlays[0]).toEqual({ type: "publication", pid: "post_accroche", x: 50, y: 50 });
  expect(JSON.stringify(s)).not.toMatch(/mieux avant|Marc/);
  await lireStory(page);
  const carte = page.locator("#storyOverlays .st-publication");
  await expect(carte).toContainText("Marc Revel");
  await expect(carte.locator(".st-pub-accroche")).toHaveText("C'était mieux avant ??");
  await expect(carte.locator("img.st-pub-media")).toHaveCount(1);
  await carte.click();
  await expect(page.locator("#storyViewer")).not.toHaveClass(/active/);
  await expect(page.locator("#postDetailContent .post-accroche")).toBeVisible();
});

test("⑤ original absent du serveur ou refus de l'auteur : indisponible", async ({ page }) => {
  await bootOnboarded(page); await semer(page);
  await page.evaluate(() => { window._supaReal = false; ajouterPublicationAMaStory("post_accroche"); });
  await page.evaluate(() => {
    const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: null, error: null }) };
    window.__supaAvant = supa; supa = { from: () => b, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window._supaReal = true;
  });
  await lireStory(page);
  await expect(page.locator("#storyOverlays .st-publication")).toHaveText("Publication indisponible");
  await expect(page.locator("#storyOverlays .st-publication")).toBeDisabled();
  await page.evaluate(() => { window._supaReal = false; supa = window.__supaAvant; closeStoryViewer(); findPostAnywhere("post_accroche").overlays = [{ type: "reglage", story: false }]; });
  await lireStory(page);
  await expect(page.locator("#storyOverlays .st-publication")).toHaveText("Publication indisponible");
});

test("⑥ pas de bouton pour ce qui ne se partage pas", async ({ page }) => {
  await bootOnboarded(page);
  for (const champs of [{ fromSupabase: false }, { authorPrive: true }, { sharedReel: "post_autre" }, { overlays: [{ type: "reglage", story: false }] }]) {
    await semer(page, champs);
    await page.evaluate(() => sharePost("post_accroche"));
    await expect(page.locator("#_partageCopier")).toBeVisible();
    await expect(page.locator("#_partageMaStory")).toHaveCount(0);
    await page.evaluate(() => closeModal());
  }
});

test("⑦ un contenu hostile reste du texte, un identifiant forgé ne peint rien", async ({ page }) => {
  await bootOnboarded(page);
  await semer(page, { text: "\u2063<img src=x onerror=window.__xss=1>\nsuite", authorName: '<b onclick="1">Nom</b>' });
  await expect(page.locator("#feedList .post-accroche")).toHaveText("<img src=x onerror=window.__xss=1>");
  await page.evaluate(() => { window._supaReal = false; ajouterPublicationAMaStory("post_accroche"); });
  await lireStory(page);
  await expect(page.locator(".st-pub-accroche")).toHaveText("<img src=x onerror=window.__xss=1>");
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.evaluate(() => _storyOverlaysHtml([{ type: "publication", pid: '"><img src=x>' }], { story: true }))).toBe("");
});

test("⑧ une mention résolue après coup ne répète pas l'accroche et garde l'aperçu court", async ({ page }) => {
  await bootOnboarded(page);
  await semer(page, { text: "\u2063Mon accroche\nMerci @Zoe Martin pour hier. " + "On remet ça bientôt. ".repeat(15) });
  const corps = page.locator('#feedList .post[data-postid="post_accroche"] .post-body');
  const avant = (await corps.textContent()).length;
  await page.evaluate(() => { document.querySelector('#feedList .post[data-postid="post_accroche"] .post-body').firstChild.textContent = "@à repeindre "; PassioMentions.repeindre(); });
  await expect(corps).toContainText("Merci @Zoe Martin");
  await expect(corps).not.toContainText("Mon accroche");
  expect((await corps.textContent()).length).toBe(avant);
});

test("⑨ l'accroche n'écrase pas un brouillon proposé, et ne part pas avec un souvenir", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => { window.requireAuthentication = () => true; goTo("studio"); });
  await page.locator("#postText").fill("Mon ancien texte");
  await page.evaluate(() => { enregistrerBrouillonStudio(); document.getElementById("postText").value = ""; proposerBrouillonStudio(); });
  await page.locator("#postAccroche").fill("Titre");
  expect(await page.evaluate(() => { enregistrerBrouillonStudio(); return lireBrouillonStudio().text; })).toBe("Mon ancien texte");
  await page.evaluate(() => shareEventExperience(allEvents()[0].id));
  await expect(page.locator("#postAccroche")).toHaveValue("");
});

test("⑩ story : le temps ne court pas pendant le chargement ; une panne se dit comme telle", async ({ page }) => {
  await bootOnboarded(page); await semer(page);
  await page.evaluate(() => { window._supaReal = false; ajouterPublicationAMaStory("post_accroche"); });
  await page.evaluate(() => {
    state.supabasePosts = [];
    const b = { select: () => b, eq: () => b, maybeSingle: () => new Promise((ok) => { window.__repondre = () => ok({ data: null, error: { message: "Failed to fetch" } }); }) };
    supa = { from: () => b, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window._lienPartageChercherPost = async () => {};
    window._supaReal = true;
  });
  await lireStory(page);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => parseFloat(document.getElementById("sp-0").style.width) || 0)).toBe(0);
  await page.evaluate(() => window.__repondre());
  await expect(page.locator("#storyOverlays .st-publication")).toHaveText("Impossible de charger la publication");
});
