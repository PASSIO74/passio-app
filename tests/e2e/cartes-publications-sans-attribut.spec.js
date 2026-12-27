// Les mêmes cartes apparaissent sur le fil, les profils et les pages de passion.
// Toutes les lectures sont locales. Aucun geste n'enregistre de donnée.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const POST = {
  id: 'p_étude"\\<&>', authorId: "u_exemple", authorName: "Atelier test", passion: "musique",
  _source: "seed", text: "Une répétition", type: "text", createdAt: 123000, comments: [],
};
const SORTIE = 'a\'"<&\\fin';
const commandes = "[onclick], [onload], [onerror]";

test.beforeEach(async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    const politique = document.createElement("meta");
    politique.httpEquiv = "Content-Security-Policy";
    politique.content = "script-src-attr 'none'";
    document.head.appendChild(politique);
    window.__gestes = [];
    for (const fn of ["openComments", "openEventDetails", "openUserProfile", "sharePost",
      "openPassionExplorer", "_contexteDepuisPublication", "enregistrerVraiNom", "quitterVraiNom"]) {
      window[fn] = (...args) => window.__gestes.push([fn, ...args]);
    }
  });
});

const appels = page => page.evaluate(() => window.__gestes);

test("une fiche, deux portes de discussion et un seul geste par commande", async ({ page }) => {
  await page.evaluate(async p => {
    state.seed.posts.unshift(p);
    await openPost(p.id);
    _lierCartesFil(document.getElementById("postDetailContent"));
    window.__gestes = [];
  }, POST);
  const fiche = page.locator("#postDetailContent");
  await expect(fiche.locator(".post")).toHaveAttribute("data-postid", POST.id);
  await expect(fiche.locator(commandes)).toHaveCount(0);
  await fiche.locator(".post-header .avatar").press("Enter");
  await fiche.locator(".post-author").press("Space");
  await fiche.locator(".post-passion-tag").press("Enter");
  await fiche.locator("[data-cmtcount]").click();
  await fiche.locator(".post-page-ecrire").press("Enter");
  await fiche.getByRole("button", { name: "Partager", exact: true }).click();
  expect(await appels(page)).toEqual([
    ["openUserProfile", POST.authorId, "seed"], ["openUserProfile", POST.authorId, "seed"],
    ["openPassionExplorer", POST.passion, "", "Musique"],
    ["openComments", POST.id], ["openComments", POST.id], ["sharePost", POST.id],
  ]);
});

test("une citation ouvre l’original, sa sortie ouvre seulement l’activité", async ({ page }) => {
  const cible = await page.evaluate(({ post, sortie }) => {
    const original = { ...post, sharedReelData: { kind: "event", id: sortie, title: "Sortie à deux", city: "Annecy" } };
    const citation = { ...post, id: "p_citation", sharedReel: original.id, sharedReelData: { authorName: "A" } };
    state.seed.posts.unshift(original, citation);
    const zone = document.createElement("section");
    zone.id = "bancCitation";
    zone.innerHTML = renderPostHTML(citation);
    document.body.prepend(zone);
    _lierCartesFil(zone);
    _lierCartesFil(zone);
    window.openPost = window.openFeedPost = id => window.__gestes.push(["ouvrir", id]);
    return zone.querySelector(".post-citee").dataset.citee;
  }, { post: POST, sortie: SORTIE });
  expect(cible).toBe(POST.id);
  const carte = page.locator("#bancCitation .post-citee");
  await expect(carte.locator(commandes)).toHaveCount(0);
  await expect(carte).not.toHaveAttribute("onclick", /.+/);
  await carte.locator(".post-citee-entete").press("Enter");
  await carte.press("Space");
  await carte.locator(".post-activite").press("Enter");
  await carte.locator(".post-activite-titre").click();
  expect(await appels(page)).toEqual([
    ["ouvrir", POST.id], ["ouvrir", POST.id],
    ["openEventDetails", SORTIE], ["openEventDetails", SORTIE],
  ]);
});

test("les quatre replis de média ne s’appliquent qu’aux cartes liées", async ({ page }) => {
  const r = await page.evaluate(({ post, sortie }) => {
    const photo = location.origin + "/img/passions/art-ceramique.webp";
    const original = { ...post, type: "photo", image: photo };
    const zone = document.createElement("section");
    zone.innerHTML = [original, { ...post, id: "audio", type: "audio", audio: "data:audio/wav;base64,AA==" },
      { ...post, id: "sortie", sharedReelData: { id: sortie, kind: "event", title: "Sortie", coverUrl: photo } },
      { ...post, id: "couverture", type: "photo", cover: "skate" },
      { ...post, id: "citation", sharedReel: "p_absente", sharedReelData: { media: photo } },
    ].map(renderPostHTML).join("");
    const autre = zone.cloneNode(true);
    _lierCartesFil(zone);
    _lierCartesFil(zone);
    const attributs = zone.querySelectorAll("[data-carte-media][onerror], [data-carte-media][onload]").length;
    for (const cible of [zone, autre]) {
      for (const media of cible.querySelectorAll("[data-carte-media]")) media.dispatchEvent(new Event("error"));
      cible.querySelector("[data-cmtcount]").click();
    }
    return {
      attributs, replis: zone.querySelectorAll('.post-image-indisponible[role="img"][aria-label="Image indisponible"]').length,
      audio: zone.querySelector("audio").getAttribute("aria-label"),
      sortie: zone.querySelectorAll(".post-activite-photo").length,
      couverture: zone.querySelector(".post-cover-img").style.display,
      intacts: autre.querySelectorAll("[data-carte-media]").length,
      autreSortie: autre.querySelectorAll(".post-activite-photo").length,
    };
  }, { post: POST, sortie: SORTIE });
  expect(r).toEqual({ attributs: 0, replis: 2, audio: "Audio indisponible", sortie: 0,
    couverture: "none", intacts: 5, autreSortie: 1 });
  expect(await appels(page)).toEqual([["openComments", POST.id]]);
});

test("le vrai nom garde son mode à chaque ouverture et réserve la sortie au mode obligatoire", async ({ page }) => {
  const modale = page.locator("#modalContent");
  await page.evaluate(() => ouvrirVraiNom(false));
  await expect(modale.locator(".vrai-nom-btn")).toHaveCount(1);
  await expect(modale.locator(".modal-close")).toHaveCount(1);
  await modale.locator(".vrai-nom-btn").press("Enter");
  await page.evaluate(() => ouvrirVraiNom(true));
  await expect(modale.locator(".modal-close, .vrai-nom-btn[onclick]")).toHaveCount(0);
  await modale.getByRole("button", { name: "Enregistrer mon vrai nom" }).click();
  await modale.getByRole("button", { name: "Me déconnecter" }).press("Space");
  expect(await appels(page)).toEqual([
    ["enregistrerVraiNom", false], ["enregistrerVraiNom", true], ["quitterVraiNom"],
  ]);
});
