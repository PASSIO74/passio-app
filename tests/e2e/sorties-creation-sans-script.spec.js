// Formulaire « Créer / Modifier une activité » et suggestions de lieu — commandes
// SANS script dans le balisage (Action 09 du plan de sécurité, CSP).
//
// `openCreateEvent` et `_evPlaceSuggest` (app-07j) portaient des `onclick`,
// `oninput` et `onchange` dans leur HTML. Ils sont désormais reliés par
// écouteurs posés sur les nœuds de CE rendu, avec des arguments capturés en
// donnée (identifiant d'édition, indice de suggestion).
//
// Ce que la suite garantit, sur données fictives (bootOnboarded isole les
// tables distantes ; géocodage et soumission remplacés par des espions) :
//   ① aucun attribut `on*` dans le formulaire, en création comme en édition ;
//   ② un clic sur « Publier » / « Enregistrer » = UN appel, avec l'identifiant
//      d'édition intact (apostrophe et guillemet compris), même après réouverture ;
//   ③ saisie de lieu, adresse, ville, visibilité, récurrence : un appel chacun ;
//   ④ couverture : la zone ouvre le sélecteur (clic et clavier), retirer la
//      couverture ne le rouvre pas — lot UI-6A0 actif ET coupé ;
//   ⑤ suggestions de lieu : liste dynamique, un appel par clic, indice juste,
//      aucun doublon après un nouveau rendu ;
//   ⑥ passion absente du profil : « Gérer mes passions » répond, une fois.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const ID_SPECIAL = `ev_fx'a"b&<c>`;
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// Espions : les écouteurs lisent les noms globaux AU MOMENT de l'événement.
async function espionner(page, noms) {
  await page.evaluate((noms) => {
    window.__appels = [];
    window.__origines = window.__origines || {};
    noms.forEach((n) => {
      if (!window.__origines[n]) window.__origines[n] = window[n];
      window[n] = function () { window.__appels.push([n].concat([].slice.call(arguments))); };
    });
  }, noms);
}
const appels = (page) => page.evaluate(() => window.__appels.splice(0));

async function banc(page) {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.passioGeocode = async () => null;
    window._geocodeAddress = async () => null;
    window.passioGeoSuggest = async (q) => [
      { name: "Salle Fictive " + q, label: "Salle Fictive", postcode: "74000", city: "Villefictive", lat: 45.9, lng: 6.1 },
      { name: "Bar Imaginaire", label: "Bar Imaginaire", postcode: "74001", city: "Bourg-Test", lat: 45.8, lng: 6.2 },
    ];
    state.userEvents = [];
    state.seed.events = [];
  });
}

async function attributsScript(page) {
  return page.evaluate(() => {
    const ids = ["evCoverPreviewWrap", "evCoverFile", "evCoverRemoveBtn", "evRecurrence", "evPlaceSearch",
      "evPlaceSuggestions", "evAddress", "evPostal", "evCity", "evVisPublique", "evVisPrivee"];
    const noeuds = ids.map((i) => document.getElementById(i)).filter(Boolean);
    const pub = document.querySelector("#modalContent button[data-ev-submit]");
    if (pub) noeuds.push(pub);
    const tous = noeuds.flatMap((n) => [n, ...n.querySelectorAll("*")]);
    return tous.flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n));
  });
}

function evenementFictif(id) {
  return {
    id, title: "Atelier fictif", passion: "musique", emoji: "🎵", date: Date.now() + 3 * 864e5, time: "18:00",
    city: "Villefictive", visibilite: "publique", attendees: [], maybes: [], waitlist: [], checkedIn: [],
  };
}

test.describe("Sorties — formulaire de création sans script intégré", () => {
  test("① ② création : aucun attribut de script, un clic = une soumission sans argument, même après réouverture", async ({ page }) => {
    await banc(page);
    for (let fois = 0; fois < 2; fois++) {
      await page.evaluate(() => { goTo("irl"); openCreateEvent(); });
      await expect(page.locator("#evTitle")).toHaveCount(1);
      expect(await attributsScript(page)).toEqual([]);
      await espionner(page, ["submitEvent"]);
      const pub = page.locator("#modalContent button[data-ev-submit]");
      await expect(pub).toHaveCount(1);
      await pub.click();
      expect(await appels(page)).toEqual([["submitEvent"]]);
      await page.evaluate(() => { window.submitEvent = window.__origines.submitEvent; });
    }
  });

  test("② édition : l'identifiant spécial arrive intact, une seule fois", async ({ page }) => {
    await banc(page);
    await page.evaluate(([id, ev]) => {
      state.userEvents = [Object.assign(ev, { id, organizerId: MY_UID, authorId: MY_UID, attendees: [MY_UID] })];
      openCreateEvent(id);
    }, [ID_SPECIAL, evenementFictif(ID_SPECIAL)]);
    await expect(page.locator("#evTitle")).toHaveValue("Atelier fictif");
    await expect(page.locator("#modalContent button[data-ev-submit]")).toContainText("Enregistrer");
    expect(await attributsScript(page)).toEqual([]);
    await espionner(page, ["submitEvent"]);
    await page.locator("#modalContent button[data-ev-submit]").click();
    expect(await appels(page)).toEqual([["submitEvent", ID_SPECIAL]]);
  });

  test("② l'édition d'une activité d'autrui reste refusée", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate((ev) => {
      ev.organizerId = "u_fx_autre"; ev.authorId = "u_fx_autre";
      state.userEvents = [ev];
      window.__toasts = [];
      openCreateEvent(ev.id);
      return { form: !!document.getElementById("evTitle") };
    }, evenementFictif("ev_fx_autrui"));
    expect(r.form, "le formulaire d'édition ne s'ouvre pas").toBe(false);
  });

  test("③ saisie : recherche, adresse, code postal, ville, visibilité, récurrence — un appel chacun", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => { goTo("irl"); openCreateEvent(); });
    await expect(page.locator("#evTitle")).toHaveCount(1);
    await espionner(page, ["_evPlaceSuggest", "_evLieuRetouche", "majChoixVisibilite", "_evSyncRecurrenceUi"]);
    await page.locator("#evPlaceSearch").fill("Lac fictif");
    expect(await appels(page)).toEqual([["_evPlaceSuggest", "Lac fictif"]]);
    for (const id of ["evAddress", "evPostal", "evCity"]) {
      await page.locator("#" + id).fill("x");
      expect(await appels(page), id).toEqual([["_evLieuRetouche"]]);
    }
    await page.locator("#evVisPrivee").check();
    expect(await appels(page)).toEqual([["majChoixVisibilite"]]);
    await page.locator("#evVisPublique").check();
    expect(await appels(page)).toEqual([["majChoixVisibilite"]]);
    await page.locator("#evRecurrence").selectOption({ index: 1 });
    expect(await appels(page)).toEqual([["_evSyncRecurrenceUi"]]);
  });

  test("③ comportement réel : la récurrence montre les occurrences, une ville retapée efface la position", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => { goTo("irl"); openCreateEvent(); });
    await expect(page.locator("#evOccWrap")).toBeHidden();
    await page.locator("#evRecurrence").selectOption({ index: 1 });
    await expect(page.locator("#evOccWrap")).toBeVisible();
    await page.evaluate(() => {
      window._evPickedCoords = { lat: 45.9, lng: 6.1, lieu: _evSignatureLieuSaisi() };
      document.getElementById("evPlacePicked").style.display = "flex";
    });
    await page.locator("#evCity").fill("Autre ville fictive");
    await expect(page.locator("#evPlacePicked")).toBeHidden();
  });

  for (const ui of [true, false]) {
    test(`④ couverture (UI-6A0 ${ui ? "actif" : "coupé"}) : la zone ouvre le sélecteur, « retirer » ne le rouvre pas`, async ({ page }) => {
      await banc(page);
      await page.evaluate((ui) => { window.PASSIO_UI_6A0 = ui ? undefined : false; goTo("irl"); openCreateEvent(); }, ui);
      await expect(page.locator("#evTitle")).toHaveCount(1);
      let selecteurs = 0;
      page.on("filechooser", () => { selecteurs++; });

      await page.locator("#evCoverPreviewWrap").click({ position: { x: 20, y: 20 } });
      await expect.poll(() => selecteurs).toBe(1);

      await page.setInputFiles("#evCoverFile", { name: "fictive.png", mimeType: "image/png", buffer: PIXEL });
      await expect(page.locator("#evCoverRemoveBtn")).toBeVisible();
      await expect.poll(() => page.evaluate(() => (document.getElementById("evCoverData").value || "").slice(0, 11))).toBe("data:image/");

      const avant = selecteurs;
      await page.locator("#evCoverRemoveBtn").click();
      await expect(page.locator("#evCoverRemoveBtn")).toBeHidden();
      await expect(page.locator("#evCoverPreviewImg")).toBeHidden();
      expect(await page.evaluate(() => document.getElementById("evCoverData").value)).toBe("");
      await page.waitForTimeout(300);
      expect(selecteurs, "retirer ne rouvre pas le sélecteur").toBe(avant);
    });
  }

  for (const ui of [true, false]) {
    test(`④ clavier (UI-6A0 ${ui ? "actif" : "coupé"}) : la zone de couverture se tabule et Entrée ouvre UN sélecteur`, async ({ page }) => {
      await banc(page);
      await page.evaluate((ui) => { window.PASSIO_UI_6A0 = ui ? undefined : false; goTo("irl"); openCreateEvent(); }, ui);
      const zone = page.locator("#evCoverPreviewWrap");
      await expect(zone).toHaveAttribute("tabindex", "0");
      // UI-6A0 en fait un bouton ; coupé, la zone reste tabulable comme du temps
      // de son `onclick` (DEV-02 : elle contient un champ, donc `data-clavier`).
      if (ui) await expect(zone).toHaveAttribute("role", "button");
      else await expect(zone).toHaveAttribute("data-clavier", "1");
      let selecteurs = 0;
      page.on("filechooser", () => { selecteurs++; });
      await zone.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => selecteurs).toBe(1);
      await page.waitForTimeout(300);
      expect(selecteurs).toBe(1);
    });
  }

  test("⑤ suggestions de lieu : liste dynamique, un appel par clic, aucun doublon après un nouveau rendu", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => { goTo("irl"); openCreateEvent(); });
    const items = page.locator("#evPlaceSuggestions button.irl-suggest-item");
    await page.locator("#evPlaceSearch").fill("Lac fictif");
    await expect(items).toHaveCount(2);
    expect(await page.evaluate(() => [...document.querySelectorAll("#evPlaceSuggestions, #evPlaceSuggestions *")]
      .flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n)))).toEqual([]);

    await espionner(page, ["_evPlacePick"]);
    await items.nth(1).click();
    expect(await appels(page)).toEqual([["_evPlacePick", 1]]);

    // Nouveau rendu : les anciens boutons sont remplacés, pas de second écouteur.
    await page.locator("#evPlaceSearch").fill("Lac fictif bis");
    await expect(items.first()).toContainText("Lac fictif bis");
    await items.nth(0).click();
    expect(await appels(page)).toEqual([["_evPlacePick", 0]]);

    // Choix réel : le lieu se remplit.
    await page.evaluate(() => { window._evPlacePick = window.__origines._evPlacePick; });
    await items.nth(1).click();
    await expect(page.locator("#evCity")).toHaveValue("Bourg-Test");
    await expect(page.locator("#evPostal")).toHaveValue("74001");
    await expect(page.locator("#evPlaceSuggestions")).toBeHidden();
  });

  test("⑥ passion absente du profil : « Gérer mes passions » répond une fois, sans attribut de script", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => { goTo("irl"); openCreateEvent(null, "passion_fictive_absente"); });
    const bouton = page.locator("#modalContent button[data-ev-gerer-passions]");
    await expect(bouton).toHaveText("Gérer mes passions");
    expect(await bouton.evaluate((b) => [...b.attributes].map((a) => a.name).filter((n) => /^on/i.test(n)))).toEqual([]);
    await expect(page.locator("#evTitle")).toHaveCount(0);
    await espionner(page, ["ouvrirGestionPassions"]);
    await bouton.click();
    expect(await appels(page)).toEqual([["ouvrirGestionPassions"]]);
  });
});
