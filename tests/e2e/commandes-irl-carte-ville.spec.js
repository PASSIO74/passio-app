// Action 09 de l'audit de sécurité (2026-12-27) — Rencontrer : le choix de
// ville, les adresses et les marqueurs de carte sont reliés SANS gestionnaire
// d'événement dans le HTML (js/app-07c-activites-carte.js : les 14 attributs de
// openIrlCitySelector, searchIrlAddressSuggestions et updateIrlMapMarkers).
//
// Navigateur seul, données FICTIVES. Aucune position réelle (géolocalisation
// simulée qui refuse), aucun service : géocodeurs remplacés dans la page, fond
// de carte servi vide. AUCUNE écriture.
//
//   ① sélecteur de ville : position, ville du dictionnaire, commune géocodée au
//      nom ponctué (clic ET Entrée), ville récente, Fermer — un appel par geste,
//      même après plusieurs ouvertures (pas d'écouteur en double).
//   ② carte : marqueur SEUL et marqueur GROUPÉ ouvrent la bonne fiche, y compris
//      après fermeture/réouverture de la bulle et reconstruction des marqueurs ;
//      la suggestion d'adresse garde survol, tabulation et Entrée, et son nom
//      ponctué arrive intact ; Entrée dans le champ et « Chercher » cherchent.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const STYLE_VIDE = JSON.stringify({ version: 8, sources: {}, layers: [] });
const SANS_HTML_ACTIF = "[onclick],[oninput],[onkeydown],[onmouseover],[onmouseout]";
const COMMUNE = "Zzq-l'Abbaye \"Ô\" & <b>";
const ADRESSE = "Allée de l'Ô \"Bis\" <i>";

async function boot(page) {
  await page.route(/tiles\.openfreemap\.org/, (route) => (/styles/.test(route.request().url())
    ? route.fulfill({ status: 200, contentType: "application/json", body: STYLE_VIDE })
    : route.fulfill({ status: 204, body: "" })));
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "geolocation", { configurable: true, get: () => ({
      getCurrentPosition(ok, ko) { setTimeout(() => ko({ code: 1, message: "simulé" }), 5); },
      watchPosition() { return 1; }, clearWatch() {},
    }) });
  });
  await bootOnboarded(page);
  await page.evaluate(([commune, adresse]) => {
    window.supaLoadPosts = async () => [];
    try { localStorage.removeItem("passio_irl_villes_recentes_v1"); } catch (e) {}
    window.passioGeoSuggest = async (q, n, o) => (o && o.communes
      ? [{ city: commune, lat: 45.5, lng: 6.5 }]
      : [{ name: adresse, lat: 45.9, lng: 6.12, city: "Annecy" }]);
    window.passioGeocode = async () => ({ name: "Place fictive", city: "Annecy", lat: 45.9, lng: 6.12 });
    window.__toasts = [];
    const t = window.toast;
    window.toast = function (m) { window.__toasts.push(String(m)); return t.apply(this, arguments); };
    // Espions : la commande déléguée appelle la globale, on compte chaque appel.
    window.__appels = [];
    const espion = (nom, garder) => {
      const orig = window[nom];
      window[nom] = function () { window.__appels.push([nom].concat([].slice.call(arguments))); return garder ? orig.apply(this, arguments) : undefined; };
    };
    espion("selectIrlCity", true); espion("selectIrlGeoCity", true);
    espion("useMyPositionForIrl", false); espion("openEventDetails", false);
    espion("resetToUserLocation", false); espion("geocodeIrlAddress", true);
  }, [COMMUNE, ADRESSE]);
  await page.evaluate(() => goTo("irl"));
  await page.waitForFunction(() => document.getElementById("screen-irl")?.classList.contains("active"));
}
const appels = (page, nom) => page.evaluate((n) => window.__appels.filter((a) => a[0] === n).map((a) => a.slice(1)), nom);
const modaleOuverte = (page) => page.evaluate(() => document.getElementById("modalBackdrop").classList.contains("active"));

const ACT = (id, titre, lat, lng, j, extra = {}) => Object.assign({
  id, title: titre, passion: "musique", emoji: "🎸", city: "Annecy", lat, lng,
  date: Date.now() + j * 86400000, time: "18:00", desc: "", attendees: [], maybes: [],
  waitlist: [], checkedIn: [], organizerId: "quelqu_un", status: "active",
}, extra);

test.describe("Rencontrer — commandes sans script dans le HTML", () => {
  test("① sélecteur de ville : chaque commande répond une fois, noms ponctués intacts, clavier conservé", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => openIrlCitySelector());
    await expect(page.locator("#irlCitySearchInput")).toBeVisible();
    expect(await page.locator(`#modalContent :is(${SANS_HTML_ACTIF})`).count()).toBe(0);

    // « Utiliser ma position » au clavier (bouton natif, tabulable). On laisse
    // d'abord passer le focus différé (100 ms) que le sélecteur pose sur le champ.
    await expect(page.locator("#irlCitySearchInput")).toBeFocused();
    await page.locator(".irl-ville-pos").focus();
    await page.keyboard.press("Enter");
    expect(await appels(page, "useMyPositionForIrl")).toEqual([[]]);

    // Commune géocodée au nom ponctué : Entrée choisit le premier résultat.
    await page.locator("#irlCitySearchInput").fill("zzq");
    const commune = page.locator("#irlCityRemote button");
    await expect(commune).toHaveCount(1, { timeout: 10000 });
    await expect(commune).toHaveText(COMMUNE);
    expect(await commune.getAttribute("data-irl-nom")).toBe(COMMUNE);
    await page.locator("#irlCitySearchInput").press("Enter");
    expect(await appels(page, "selectIrlGeoCity")).toEqual([[COMMUNE, 45.5, 6.5]]);
    expect(await modaleOuverte(page)).toBe(false);

    // Deux ouvertures de suite, puis la ville RÉCENTE : un seul appel.
    await page.evaluate(() => { openIrlCitySelector(); openIrlCitySelector(); });
    const chip = page.locator("#irlCityRecents .irl-ville-chip", { hasText: COMMUNE });
    await expect(chip).toHaveCount(1);
    await chip.click();
    expect(await appels(page, "selectIrlGeoCity")).toEqual([[COMMUNE, 45.5, 6.5], [COMMUNE, 45.5, 6.5]]);

    // Ville du dictionnaire, au clic.
    await page.evaluate(() => openIrlCitySelector());
    await page.locator("#irlCitySearchInput").fill("lyon");
    await page.locator("#irlCitiesGrid button[data-localcity]", { hasText: /^Lyon$/ }).click();
    const villes = await appels(page, "selectIrlCity");
    expect(villes.length).toBe(1);
    expect(villes[0][1]).toBe("Lyon");
    expect(villes[0][0]).toBeTruthy();

    // « Fermer ».
    await page.evaluate(() => openIrlCitySelector());
    await page.locator('#modalContent [data-irl-ville-cmd="fermer"]').click();
    expect(await modaleOuverte(page)).toBe(false);
    expect(await appels(page, "useMyPositionForIrl")).toEqual([[]]);
  });

  test("② carte : marqueurs seul et groupé, bulles recréées, suggestion d'adresse au survol et au clavier", async ({ page }) => {
    await boot(page);
    const supporte = await page.evaluate(() => !!(window.passioMapSupported && window.passioMapSupported()));
    test.skip(!supporte, "WebGL indisponible : la carte ne se construit pas");
    const ID_A = "ev_a'1", ID_B = "ev_b\"2", ID_C = "ev_c'\"<x>";
    await page.evaluate((evs) => { state.seed.events = evs; state.userEvents = []; window._irlMapSig = null; renderIRL(); }, [
      ACT(ID_A, "Jam fictive", 45.92, 6.15, 1),
      ACT(ID_B, "Atelier fictif", 45.92, 6.15, 2),
      ACT(ID_C, "Scène fictive", 45.86, 6.08, 3, { emoji: "🎤" }),
    ]);
    await page.locator('[data-v4a3-onglet="carte"]').click();
    await page.waitForFunction(() => typeof irlMap !== "undefined" && !!irlMap, null, { timeout: 30000 });
    // Sur le petit écran, la bulle d’adresse peut dépasser la carte repliée.
    // Agrandir par le bouton de la carte pour viser la suggestion au pointeur.
    await page.locator("#irlMapExpandBtn").click();
    await expect(page.locator("#irlMapWrap")).toHaveClass(/\bfullscreen\b/);
    await page.evaluate(() => selectIrlCity("annecy", "Annecy"));
    await page.waitForFunction(() => document.querySelectorAll("#irlMap .passio-marker").length > 1, null, { timeout: 15000 });
    await pause(400);
    const ouvrirBulle = (texte) => page.evaluate((texte) => {
      irlMap.closePopup();
      const mk = irlMap._markers.find((m) => (m.getElement().textContent || "").includes(texte));
      if (!mk) throw new Error("marqueur introuvable : " + texte);
      if (!mk.getPopup().isOpen()) mk.togglePopup();
    }, texte);
    const cliquer = (sel) => page.locator(sel).first().evaluate((b) => b.click());

    // Marqueur GROUPÉ : chaque ligne ouvre SA fiche ; bulle refermée puis rouverte.
    await ouvrirBulle("2");
    const lignes = page.locator('.maplibregl-popup [data-irl-marqueur="groupe"]');
    await expect(lignes).toHaveCount(2);
    expect(await page.locator(`.maplibregl-popup :is(${SANS_HTML_ACTIF})`).count()).toBe(0);
    await lignes.nth(1).evaluate((b) => b.click());
    await ouvrirBulle("2");
    await lignes.nth(0).evaluate((b) => b.click());
    // Marqueur SEUL, puis après reconstruction des marqueurs (signature changée).
    await ouvrirBulle("🎤");
    await expect(page.locator('.maplibregl-popup [data-irl-marqueur="seul"]')).toHaveText("Voir l'activité");
    await cliquer('.maplibregl-popup [data-irl-marqueur="seul"]');
    await page.evaluate((id) => { state.seed.events.find((e) => e.id === id).title = "Scène fictive déplacée"; updateIrlMapMarkers(); }, ID_C);
    await ouvrirBulle("🎤");
    await cliquer('.maplibregl-popup [data-irl-marqueur="seul"]');
    const fiches = (await appels(page, "openEventDetails")).map((a) => a[0]);
    expect(fiches.slice(2)).toEqual([ID_C, ID_C]);
    expect(fiches.slice(0, 2).sort()).toEqual([ID_A, ID_B].sort());

    // Épingle : « Ma position actuelle », puis la suggestion d'adresse.
    await ouvrirBulle("📍");
    expect(await page.locator(`.maplibregl-popup :is(${SANS_HTML_ACTIF})`).count()).toBe(0);
    await cliquer('.maplibregl-popup [data-irl-carte-cmd="ma-position"]');
    expect(await appels(page, "resetToUserLocation")).toEqual([[]]);
    await page.locator("#irlAddressInput").fill("allée");
    const sugg = page.locator('#irlAddressSuggestions [data-irl-carte-cmd="adresse"]');
    await expect(sugg).toHaveCount(1, { timeout: 5000 });
    await expect(sugg).toHaveAttribute("role", "button");
    await expect(sugg).toHaveAttribute("tabindex", "0");
    expect(await sugg.getAttribute("data-irl-nom")).toBe(ADRESSE);
    // Le raccourci CSS « background » peut se lire « none » pour un fond
    // transparent. Vérifier la couleur affichée à la fin de chaque transition.
    await sugg.hover();
    await expect(sugg).toHaveCSS("background-color", "rgb(245, 245, 245)");
    await page.mouse.move(2, 2);
    await expect(sugg).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await sugg.focus();
    await expect(sugg).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => irlSelectedCity && irlSelectedCity.name)).toBe(ADRESSE);
    expect(await page.evaluate(() => irlSelectedCity.coords)).toEqual([45.9, 6.12]);
    await expect.poll(() => page.evaluate(() => window.__toasts.join(" | "))).toContain("Autour de " + ADRESSE);

    // Entrée dans le champ, puis « Chercher » : une recherche chacun.
    await pause(300);
    await ouvrirBulle("📍");
    await page.locator("#irlAddressInput").fill("place fictive");
    await page.locator("#irlAddressInput").press("Enter");
    await expect.poll(async () => (await appels(page, "geocodeIrlAddress")).length).toBe(1);
    await pause(300);
    await ouvrirBulle("📍");
    await page.locator("#irlAddressInput").fill("place fictive");
    await cliquer('.maplibregl-popup [data-irl-carte-cmd="chercher"]');
    await expect.poll(async () => (await appels(page, "geocodeIrlAddress")).length).toBe(2);
  });

  test("③ ville récente : Espace garde sa cible pendant le focus différé", async ({ page }) => {
    await page.clock.install();
    await boot(page);
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate(() => {
      _memoriserIrlVille("Nantes", 47.22, -1.55);
      openIrlCitySelector();
    });

    // Du titre vers la recherche, la position puis la première ville récente.
    const nantes = page.locator("#irlCityRecents button", { hasText: /^Nantes$/ });
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    await expect(nantes).toBeFocused();
    await page.keyboard.down("Space");
    await page.clock.runFor(100);
    const focusConserve = await nantes.evaluate((b) => document.activeElement === b);
    await page.keyboard.up("Space");
    expect(focusConserve).toBe(true);
    expect(await appels(page, "selectIrlGeoCity")).toEqual([["Nantes", 47.22, -1.55]]);
    expect(await modaleOuverte(page)).toBe(false);
  });

  test("④ ville : aucun focus tardif sur un sélecteur fermé ou remplacé", async ({ page }) => {
    await page.clock.install();
    await boot(page);
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const ouvrir = () => page.evaluate(() => {
      openIrlCitySelector();
      // Compter aussi les tentatives sur un champ retiré du document.
      const champ = document.getElementById("irlCitySearchInput");
      const focus = champ.focus.bind(champ);
      window.__focusAncien = 0;
      champ.focus = (...args) => { window.__focusAncien++; return focus(...args); };
    });

    await ouvrir();
    await page.evaluate(() => openIrlCitySelector());
    await page.clock.runFor(100);
    expect(await page.evaluate(() => window.__focusAncien)).toBe(0);
    await expect(page.locator("#irlCitySearchInput")).toBeFocused();

    await ouvrir();
    await page.keyboard.press("Escape");
    expect(await modaleOuverte(page)).toBe(false);
    await page.clock.runFor(100);
    expect(await page.evaluate(() => window.__focusAncien)).toBe(0);
  });
});
