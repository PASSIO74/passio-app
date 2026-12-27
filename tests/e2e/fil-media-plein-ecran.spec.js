// ═══════════════════════════════════════════════════════════════════════════
// FIL — PHOTOS ET VIDÉOS EN PLEIN ÉCRAN (2026-12-12)
// Demande de Benjamin : « dans le fil, quand on clique sur une photo ou une
// vidéo, je voudrais que ça la mette en plein écran ».
//   ① toucher la photo d'une carte ouvre la visionneuse plein écran (pas la
//      page de la publication) ; Échap la ferme.
//   ② toucher la vidéo ouvre le lecteur plein écran ; le retour système le
//      ferme sans quitter le fil.
//   ③ le bouton « ▶ Lire » de la carte garde son geste (lecture dans le fil).
//   ④ un média sans photo ni vidéo (couverture) ouvre toujours la publication.
//   ⑤ une adresse `javascript:` n'ouvre rien.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function monterCarte(page, champs) {
  await page.evaluate(({ champs }) => {
    const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
    const p = Object.assign(base, { id: "pe_" + champs.type, image: "", video: "", cover: false }, champs);
    window.__ouvertures = [];
    window.openPost = (id) => window.__ouvertures.push(id);
    window.openFeedPost = (id) => window.__ouvertures.push(id);
    const vieux = document.getElementById("pe-boite");
    if (vieux) vieux.remove();
    const box = document.createElement("div");
    box.id = "pe-boite";
    box.style.cssText = "position:fixed;top:0;left:0;width:360px;z-index:50000;background:#fff;";
    // La carte lit le post par identifiant (findPostAnywhere) : on la range dans userPosts.
    state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
    box.innerHTML = renderPostHTML(p);
    _lierCartesFil(box);
    document.body.appendChild(box);
  }, { champs });
}

test("① la photo d'une carte s'ouvre en plein écran, Échap la ferme", async ({ page }) => {
  await bootOnboarded(page);
  await monterCarte(page, { type: "photo", image: PNG });
  await page.locator("#pe-boite .post-media img").click();
  const visionneuse = page.locator("#fullImgViewer");
  await expect(visionneuse).toHaveCount(1);
  await expect(visionneuse.locator("img")).toHaveAttribute("src", PNG);
  expect(await page.evaluate(() => window.__ouvertures.length), "la page de la publication ne s'ouvre pas").toBe(0);
  await page.keyboard.press("Escape");
  await expect(visionneuse).toHaveCount(0);
});

test("② la vidéo s'ouvre dans un lecteur plein écran, le retour le ferme", async ({ page }) => {
  await bootOnboarded(page);
  await monterCarte(page, { type: "video", video: "data:video/mp4;base64,AAAA" });
  // On touche la vidéo, à côté du bouton « ▶ Lire » centré.
  await page.locator("#pe-boite .post-media video").click({ position: { x: 20, y: 20 } });
  const lecteur = page.locator("#fullVideoViewer");
  await expect(lecteur).toHaveCount(1);
  await expect(lecteur.locator("video")).toHaveAttribute("data-video-public-src", "data:video/mp4;base64,AAAA");
  const r = await page.evaluate(() => {
    const box = document.getElementById("fullVideoViewer").getBoundingClientRect();
    return { w: box.width, h: box.height, vw: innerWidth, vh: innerHeight, ouvertures: window.__ouvertures.length };
  });
  expect(r.w).toBe(r.vw);
  expect(r.h).toBe(r.vh);
  expect(r.ouvertures).toBe(0);
  await expect(lecteur.getByRole("button", { name: "Fermer la vidéo" })).toBeVisible();
  await page.goBack();
  await expect(lecteur).toHaveCount(0);
  await expect(page.locator("#screen-feed")).toHaveClass(/active/);
});

test("③ le bouton « ▶ Lire » de la carte lit dans le fil, sans plein écran", async ({ page }) => {
  await bootOnboarded(page);
  await monterCarte(page, { type: "video", video: "data:video/mp4;base64,AAAA" });
  await page.locator("#pe-boite [data-video-public-play]").click();
  await page.waitForTimeout(200);
  await expect(page.locator("#fullVideoViewer")).toHaveCount(0);
  expect(await page.evaluate(() => window.__ouvertures.length)).toBe(0);
});

test("④ une couverture sans photo ni vidéo ouvre toujours la publication", async ({ page }) => {
  await bootOnboarded(page);
  await monterCarte(page, { type: "photo", image: "" });
  const porte = page.locator("#pe-boite .post-media-porte");
  if (await porte.locator("*").count() === 0) test.skip(true, "aucune couverture peinte pour ce post");
  await porte.click();
  expect(await page.evaluate(() => window.__ouvertures)).toEqual(["pe_photo"]);
  await expect(page.locator("#fullImgViewer")).toHaveCount(0);
});

test("④ bis une couverture d'ambiance avec photo de démonstration ouvre la publication", async ({ page }) => {
  await bootOnboarded(page);
  const cle = await page.evaluate(() => Object.keys(COVER_PHOTOS || {})[0] || null);
  test.skip(!cle, "aucune couverture photo connue");
  await monterCarte(page, { type: "photo", image: "", cover: cle });
  await expect(page.locator("#pe-boite .post-cover-photo")).toHaveCount(1);
  await page.locator("#pe-boite .post-media-porte").click();
  expect(await page.evaluate(() => window.__ouvertures)).toEqual(["pe_photo"]);
  await expect(page.locator("#fullImgViewer")).toHaveCount(0);
});

test("⑤ une adresse javascript: n'ouvre aucun lecteur", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => ({
    video: openFullVideo("javascript:alert(1)", 0, null),
    present: !!document.getElementById("fullVideoViewer"),
  }));
  expect(r.video).toBe(false);
  expect(r.present).toBe(false);
});
