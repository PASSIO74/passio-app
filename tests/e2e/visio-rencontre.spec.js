// ══════════════════════════════════════════════════════════════════════════
// ACTIVITÉS EN VISIO, étape 1 (2026-12-22) — js/visio-rencontre.js
//   ① créer : le lieu cède la place au lien ; la ligne porte city « En visio »,
//      le lien dans `address` SEULEMENT, aucun point, prix 0 ;
//   ② un lien absent, en http ou piégé est refusé sous son champ ;
//   ③ « Sur place » ne change pas ; revenir d'une visio ne garde ni lien ni « En visio » ;
//   ④ filtre Toutes / Sur place / En visio, absent quand il n'y a aucune visio ;
//   ⑤ fiche : demande en attente = pas de lien ; validée = bouton, fermé avant
//      les 15 minutes, ouvert ensuite ; jamais de pointage ni de lien de carte ;
//   ⑥ coupure : plus de création ni de filtre, une visio publiée reste lisible.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";
const AUTRE = "7b1d0e52-2c3f-4a6b-9d8e-1f2a3b4c5d6e";
const LIEN = "https://meet.example.com/abc-defg?pwd=1&x=2";

async function banc(page, { coupe = false, dans = 3 * 86400000, visio = true, valide = true, orga = AUTRE } = {}) {
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.addInitScript(([u, c]) => {
    localStorage.setItem("passio_uid", u);
    if (c) localStorage.setItem("passio_visio", "0");
  }, [MOI, coupe]);
  await bootOnboarded(page, null, 1);
  await page.evaluate(([dans, visio, valide, orga, lien]) => {
    window.__toasts = []; window.toast = (x) => window.__toasts.push(String(x));
    const base = { passion: "musique", emoji: "🎸", desc: "", price: 0, maxAttendees: 15, maybes: [], waitlist: [],
      checkedIn: [], status: "active", organizerId: orga, attendees: [orga, MY_UID], durationH: 1 };
    const date = Date.now() + dans;
    state.seed.events = [
      Object.assign({}, base, { id: "ev_place", title: "Jam au Bistrot", city: "Annecy", lat: 45.9, lng: 6.12, date }),
    ].concat(visio ? [Object.assign({}, base, { id: "ev_visio", title: "Atelier aquarelle", city: "En visio", lat: null, lng: null,
      date, endAt: date + 3600000, fromSupabase: true, address: valide ? lien : "", _accesPrive: valide })] : []);
    state.user.joinedEvents = orga === MY_UID ? [] : ["ev_visio"];
    goTo("irl"); renderIRL();
  }, [dans, visio, valide, orga === MOI ? MOI : orga, LIEN]);
  await page.waitForTimeout(400);
}
const titres = (page) => page.evaluate(() => [...document.querySelectorAll("#eventList .v4a2-titre")].map((n) => n.textContent)
  .filter((t) => /Jam au Bistrot|Atelier aquarelle/.test(t)).sort());

async function formulaire(page) {
  await page.evaluate(() => { window.requireAdmission = async () => true; openCreateEvent(); });
  await page.locator("#evTitle").fill("Initiation à l'aquarelle");
  await page.locator("#evTime").fill("20:00");
}

test("① créer une visio : le lien ne part que dans l'adresse réservée", async ({ page }) => {
  await banc(page);
  await formulaire(page);
  await expect(page.locator("#evCity")).toBeVisible();
  await expect(page.locator("#evVisioLien")).toBeHidden();
  await page.locator('label[for="evFormatVisio"]').click();
  for (const id of ["evCity", "evVenue", "evAddress", "evPostal", "evPlaceSearch", "evPrice"]) await expect(page.locator("#" + id)).toBeHidden();
  await page.locator("#evVisioLien").fill(LIEN);
  await page.evaluate(() => { document.getElementById("evPrice").value = "12"; document.getElementById("evVenue").value = "Oublié"; });
  await page.evaluate(() => submitEvent());
  await expect.poll(() => page.evaluate(() => allEvents().some((e) => e.title === "Initiation à l'aquarelle"))).toBe(true);
  const row = await page.evaluate(() => _eventRow(allEvents().find((e) => e.title === "Initiation à l'aquarelle")));
  expect(row).toMatchObject({ city: "En visio", address: LIEN, venue: null, postal_code: null, lat: null, lng: null, price: 0 });
  const publics = await page.evaluate((r) => { const p = Object.assign({}, r); delete p.address; return JSON.stringify(p); }, row);
  expect(publics, "le lien fuit dans une colonne lisible sans compte").not.toContain("meet.example.com");
});

test("② un mauvais lien est refusé sous son champ", async ({ page }) => {
  await banc(page);
  await formulaire(page);
  await page.locator('label[for="evFormatVisio"]').click();
  for (const mauvais of ["", "http://zoom.us/j/1", "javascript:alert(1)", "https://zoom.us@ailleurs.example/j/1", "coucou"]) {
    await page.evaluate((v) => { document.getElementById("evVisioLien").value = v; }, mauvais);
    await page.evaluate(() => submitEvent());
    await expect(page.locator('[data-ev-erreur="evVisioLien"]'), mauvais).toHaveCount(1);
  }
  expect(await page.evaluate(() => allEvents().some((e) => e.title === "Initiation à l'aquarelle"))).toBe(false);
});

test("③ repasser « Sur place » demande une vraie ville et oublie le lien", async ({ page }) => {
  await banc(page, { orga: MOI });
  await page.evaluate(() => { window.requireAdmission = async () => true; openCreateEvent("ev_visio"); });
  await expect(page.locator("#evFormatVisio")).toBeChecked();
  await expect(page.locator("#evVisioLien")).toHaveValue(LIEN);
  await page.locator('label[for="evFormatIrl"]').click();
  await expect(page.locator("#evCity")).toHaveValue("");
  await expect(page.locator("#evAddress")).toHaveValue("");
  await page.evaluate(() => submitEvent("ev_visio"));
  await expect(page.locator('[data-ev-erreur="evCity"]')).toHaveCount(1);
});

test("④ le filtre sépare sur place et visio", async ({ page }) => {
  await banc(page);
  const f = (v) => page.locator(`#visioFiltre [data-visio-format="${v}"]`);
  await expect(f("")).toHaveAttribute("aria-pressed", "true");
  expect(await titres(page)).toEqual(["Atelier aquarelle", "Jam au Bistrot"]);
  await f("visio").click();
  await expect.poll(() => titres(page)).toEqual(["Atelier aquarelle"]);
  await f("irl").click();
  await expect.poll(() => titres(page)).toEqual(["Jam au Bistrot"]);
  await page.evaluate(() => clearAllIrlFilters());
  await expect.poll(() => titres(page)).toEqual(["Atelier aquarelle", "Jam au Bistrot"]);
  await page.evaluate(() => { irlCityIntent = "annecy"; renderIRL(); });
  await expect.poll(() => titres(page), "une visio se rejoint depuis toutes les villes").toEqual(["Atelier aquarelle", "Jam au Bistrot"]);
});

test("④ bis aucune visio : pas de filtre", async ({ page }) => {
  await banc(page, { visio: false });
  await expect(page.locator("#visioFiltre")).toHaveCount(0);
});

test("⑤ demande en attente : aucun lien", async ({ page }) => {
  await banc(page, { valide: false });
  await page.evaluate(() => openEventDetails("ev_visio"));
  await expect(page.locator("#eventDetailContent")).toContainText("Le lien s'affiche ici après validation");
  await expect(page.locator("[data-visio-rejoindre]")).toHaveCount(0);
});

for (const [nom, dans, ouvert] of [["trop tôt", 3600000, false], ["dix minutes avant", 600000, true]]) {
  test(`⑤ participant validé, ${nom}`, async ({ page }) => {
    await banc(page, { dans });
    await page.evaluate(() => openEventDetails("ev_visio"));
    const b = page.locator("#eventDetailCta [data-visio-rejoindre]");
    await expect(b).toHaveCount(1);
    await expect(b).toHaveAttribute("href", LIEN);
    await expect(b).toHaveAttribute("rel", "noopener noreferrer");
    const laisse = await b.evaluate((a) => {
      let passe = null;
      window.addEventListener("click", (e) => { passe = !e.defaultPrevented; e.preventDefault(); }, { once: true });
      // La fiche arrête la propagation : on lit le verdict de l'événement lui-même.
      const e = new MouseEvent("click", { bubbles: true, cancelable: true });
      const h = a.href; a.removeAttribute("target"); a.setAttribute("href", "#visio-test");
      const r = a.dispatchEvent(e); a.href = h;
      return passe === null ? r : passe;
    });
    expect(laisse).toBe(ouvert);
    expect(await page.evaluate(() => window.__toasts.some((t) => /La visio ouvre/.test(t)))).toBe(!ouvert);
    await expect(page.locator("#eventDetailPage")).not.toContainText("Je suis arrivé");
    await expect(page.locator('#eventDetailContent a[href*="maps.google"]')).toHaveCount(0);
  });
}

test("⑥ coupé : ni création ni filtre, la visio publiée reste lisible", async ({ page }) => {
  await banc(page, { coupe: true });
  await expect(page.locator("#visioFiltre")).toHaveCount(0);
  await page.evaluate(() => openEventDetails("ev_visio"));
  await expect(page.locator("#eventDetailCta [data-visio-rejoindre]")).toHaveCount(1);
  await page.evaluate(() => openCreateEvent());
  await expect(page.locator("#evFormatVisio")).toHaveCount(0);
  await expect(page.locator("#evCity")).toBeVisible();
});
