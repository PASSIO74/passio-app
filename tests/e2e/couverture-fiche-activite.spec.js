// #1227 — couverture de la fiche : géométrie réelle, décodage et repli.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const dimensions = [[360, 640], [390, 844]];
const formats = [[320, 960], [960, 320], [640, 640]];
const base = "https://images.example.test/couverture-1227/";

async function poserActivites(page, activites) {
  await page.evaluate((fixtures) => {
    const events = fixtures.map(({ id, coverUrl }) => ({
      id, title: "Activité test " + id, passion: "musique", emoji: "🎸",
      city: "Annecy", date: Date.now() + 2 * 86400000,
      organizerId: "u_orga_1227", authorId: "u_orga_1227",
      attendees: [], maybes: [], waitlist: [], coverUrl,
      lat: 45.9, lng: 6.12,
    }));
    state.seed.events = events;
    state.userEvents = [];
    goTo("feed");
    document.getElementById("feedList").innerHTML = events.map(ev =>
      carteActiviteFilHTML({ sharedReelData: { kind: "event", id: ev.id } })
    ).join("");
  }, activites);
}

async function verifierCouverture(page, largeur, hauteur) {
  const image = page.locator("#eventDetailCover img.event-detail-cover");
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("naturalWidth", largeur);
  await expect(image).toHaveJSProperty("naturalHeight", hauteur);
  const mesures = await image.evaluate(img => {
    const h = document.getElementById("eventDetailHero").getBoundingClientRect();
    const c = img.parentElement.getBoundingClientRect();
    const i = img.getBoundingClientRect();
    const style = getComputedStyle(img);
    return {
      ecarts: [c, i].flatMap(b => ["x", "y", "width", "height"].map(k => Math.abs(b[k] - h[k]))),
      fit: style.objectFit, position: style.objectPosition,
      hauteur: h.height,
    };
  });
  expect(mesures.hauteur).toBeGreaterThan(0);
  expect(Math.max(...mesures.ecarts), "parent et image couvrent exactement le héros").toBeLessThan(1);
  expect(mesures.fit).toBe("cover");
  expect(mesures.position).toBe("50% 50%");
  await expect(page.locator("#eventDetailHeroTitle .event-detail-title")).toBeVisible();
  await expect(page.locator("#eventDetailHero .event-detail-back").first()).toBeVisible();
  await expect(page.locator("#eventDetailShareBtn")).toBeVisible();
}

for (const [width, height] of dimensions) {
  for (const [w, h] of formats) {
    test(`fiche depuis le fil : ${w}x${h} sur écran ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await bootOnboarded(page);
      const id = "evt_photo_1227";
      const coverUrl = base + w + "x" + h + ".svg";
      await page.route(coverUrl, route => route.fulfill({ contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#667085"/><rect y="25%" width="100%" height="50%" fill="#dc2626"/></svg>` }));
      await poserActivites(page, [{ id, coverUrl }]);
      const carte = page.locator("#feedList .post-activite");
      await expect(carte.locator("img.post-activite-photo")).toHaveJSProperty("naturalWidth", w);
      await carte.click();
      await expect(page.locator("#eventDetailPage")).toBeVisible();
      await verifierCouverture(page, w, h);
      await page.evaluate(id => _refreshEventDetailIfOpen(id), id);
      await verifierCouverture(page, w, h);
    });
  }
}

test("image absente ou en échec : repli ; une ancienne erreur ne masque pas une nouvelle photo", async ({ page }) => {
  await bootOnboarded(page);
  const mauvaise = base + "erreur.svg", bonne = base + "valide.svg";
  await page.route(mauvaise, route => route.fulfill({ status: 404, body: "absent" }));
  await page.route(bonne, route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="960"><rect width="100%" height="100%" fill="red"/></svg>' }));
  await poserActivites(page, [{ id: "evt_erreur_1227", coverUrl: mauvaise }, { id: "evt_absente_1227", coverUrl: null }, { id: "evt_valide_1227", coverUrl: bonne }]);
  await page.evaluate(() => openEventDetails("evt_erreur_1227"));
  await expect(page.locator("#eventDetailCover .event-detail-cover-placeholder")).toBeVisible();
  await page.evaluate(() => openEventDetails("evt_absente_1227"));
  await expect(page.locator("#eventDetailCover .event-detail-cover-placeholder")).toBeVisible();
  await page.evaluate(() => openEventDetails("evt_valide_1227"));
  await verifierCouverture(page, 320, 960);
  await page.evaluate(() => {
    const ancienne = document.querySelector("#eventDetailCover img");
    _refreshEventDetailIfOpen("evt_valide_1227");
    // Un événement asynchrone de l'image détachée ne doit pas vider le nouveau héros.
    ancienne.dispatchEvent(new Event("error"));
  });
  await verifierCouverture(page, 320, 960);
});
