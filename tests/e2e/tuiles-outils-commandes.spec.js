// Les identifiants restent des données, même après un second passage de liaison.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => { await bootOnboarded(page); });

test("les trois rails conservent leurs arguments, la désélection et le clavier", async ({ page }) => {
  const nom = 'Café & photo "bleue" d’hiver <3';
  await page.evaluate((valeur) => {
    const rail = document.createElement("div");
    rail.id = "essai-tuiles";
    const noms = ["feedPassion", "profilePassion", "visitedPassion", "profilePassion", "inconnue"];
    rail.innerHTML = noms.map((action, i) => passionTileHTML({
      action, arg: i === 3 ? null : valeur, label: valeur
    })).join("");
    document.body.appendChild(rail);
    window.appelsTuiles = [];
    window.toggleProfileFilter = v => window.appelsTuiles.push(["fil", v]);
    window.setProfilePassion = v => window.appelsTuiles.push(["profil", v]);
    window.setVisitedPassion = v => window.appelsTuiles.push(["visite", v]);
    lierTuilesPassion(rail);
    lierTuilesPassion(rail);
    for (const i of [0, 1, 4]) rail.children[i].querySelector(".profile-tile-avatar").click();
  }, nom);
  const tuiles = page.locator("#essai-tuiles > .profile-tile");
  await expect(tuiles).toHaveCount(5);
  await expect(page.locator("#essai-tuiles [onclick], #essai-tuiles [onerror]")).toHaveCount(0);
  await expect(tuiles.nth(4)).not.toHaveAttribute("data-tuile-action", /.+/);
  await tuiles.nth(2).focus();
  await page.keyboard.press("Enter");
  await tuiles.nth(3).focus();
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => window.appelsTuiles)).toEqual([
    ["fil", nom], ["profil", nom], ["visite", nom], ["profil", null]
  ]);
});

test("seuls les deux outils prévus sont reliés, même après reconstruction", async ({ page }) => {
  const resultat = await page.evaluate(() => {
    const hote = document.createElement("div");
    const appels = [];
    window.openIrlCitySelector = () => appels.push("ville");
    window.openIrlFiltersPanel = () => appels.push("filtres");
    document.body.appendChild(hote);
    const config = { sections: [{ title: "Test", items: [
      { label: "Ville", action: "ville" }, { label: "Filtres", action: "filtres" },
      { label: "Autre", action: "inconnue", onClick: "openIrlCitySelector()" }
    ] }] };
    for (let i = 0; i < 2; i++) {
      ContextualTools.renderInto(hote, config);
      for (const b of hote.querySelectorAll("button.ctx-item")) b.click();
    }
    return { appels, total: hote.querySelectorAll("button.ctx-item").length,
      actions: hote.querySelectorAll("[data-ctx-action]").length, inline: !!hote.querySelector("[onclick]") };
  });
  expect(resultat).toEqual({ appels: ["ville", "filtres", "ville", "filtres"], total: 3, actions: 2, inline: false });
});

test("le menu agit une seule fois sur la bonne carte et reste inerte hors de son en-tête", async ({ page }) => {
  const appels = await page.evaluate(() => {
    const racine = document.createElement("div");
    const clics = [];
    window.openPostOptions = id => clics.push(["moi", id]);
    window.openPostOptionsAutrui = id => clics.push(["autre", id]);
    racine.innerHTML = ["auteur", "autrui"].map((type, i) =>
      '<div class="post" data-postid="publication &amp; ' + i + '"><div class="post-header">' +
      '<button class="post-menu-btn" data-options-post="' + type + '"><span>Menu</span></button></div>' +
      '<button class="post-menu-btn" data-options-post="autrui"><span>Ailleurs</span></button></div>'
    ).join("");
    racine.addEventListener("click", () => clics.push(["ailleurs"]));
    _lierOptionsPost(racine);
    _lierOptionsPost(racine);
    racine.querySelectorAll("span").forEach(s => s.click());
    return clics;
  });
  expect(appels).toEqual([["moi", "publication & 0"], ["ailleurs"], ["autre", "publication & 1"], ["ailleurs"]]);
});
