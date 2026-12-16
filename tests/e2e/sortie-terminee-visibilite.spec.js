// 2026-12-16 (Benjamin) : « un événement terminé ne doit être visible que par
// les personnes qui ont été présentes, dans leur profil ». Présent =
// l'organisation, qui a pointé, ou qui avait répondu « je viens ».
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test("activité terminée : seulement dans le profil de ceux qui y étaient", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const r = await page.evaluate(() => {
    const passe = Date.now() - 5 * 86400000;
    const ev = (id, extra) => Object.assign({ id, title: id, passion: "musique", city: "Annecy",
      date: passe, attendees: [], organizerId: "u_autre" }, extra || {});
    state.seed.events = (state.seed.events || []).concat([
      ev("ev_present"), ev("ev_pointe"), ev("ev_peutetre"), ev("ev_absent"),
      ev("ev_venir", { date: Date.now() + 5 * 86400000 }),
    ]);
    state.user.eventRsvp = Object.assign({}, state.user.eventRsvp, { ev_present: "going", ev_pointe: "maybe", ev_peutetre: "maybe", ev_venir: "maybe" });
    state.user.checkedInEvents = ["ev_pointe"];
    const mesIds = _myProfileEvents(9999).map(e => e.id);
    const visite = _visitedEvents("u_autre", []).map(e => e.id);
    return {
      mesIds, visite,
      fil: ["ev_present", "ev_absent", "ev_venir"].map(id => postHorsDuFilSortie({ id: "p_" + id, eventId: id, createdAt: Date.now() - 9 * 86400000 })),
    };
  });
  expect(r.mesIds).toEqual(expect.arrayContaining(["ev_present", "ev_pointe", "ev_venir"]));
  expect(r.mesIds).not.toContain("ev_peutetre");
  expect(r.mesIds).not.toContain("ev_absent");
  expect(r.visite).not.toContain("ev_absent");
  expect(r.visite).not.toContain("ev_peutetre");
  // Le fil : toute publication d'une sortie terminée part, l'annonce à venir reste.
  expect(r.fil).toEqual([true, true, false]);

  // Une fiche terminée où je n'étais pas ne s'ouvre d'aucune porte.
  await page.evaluate(() => openEventDetails("ev_absent"));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window._openEventDetailId)).not.toBe("ev_absent");
});

test("souvenir de sortie : ni dans les publications de mon profil, ni dans celles d'un profil visité", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const r = await page.evaluate(() => {
    const debut = Date.now() - 2 * 86400000;
    state.seed.events = (state.seed.events || []).concat([{ id: "ev_souv", title: "Souv", passion: "musique",
      city: "Annecy", date: debut, attendees: [], organizerId: "u_autre" }]);
    return {
      local: estSouvenirSortie({ id: "p1", souvenirSortie: true }),
      serveur: estSouvenirSortie({ id: "p2", eventId: "ev_souv", createdAt: debut + 3600000 }),
      annonce: estSouvenirSortie({ id: "p3", eventId: "ev_souv", createdAt: debut - 86400000 }),
      libre: estSouvenirSortie({ id: "p4", createdAt: Date.now() }),
    };
  });
  expect(r).toEqual({ local: true, serveur: true, annonce: false, libre: false });

  // Mon profil : le souvenir publié n'est ni listé ni compté.
  await page.evaluate(() => {
    state.userPosts.unshift({ id: "p_souv_moi", authorId: MY_UID, text: "Souvenir du soir", eventId: "ev_souv",
      souvenirSortie: true, passion: "musique", type: "text", createdAt: Date.now(), likes: 0, comments: [] });
    goTo("profiles");
    renderProfileContent();
  });
  await page.waitForTimeout(300);
  await expect(page.locator('#myPosts :text("Souvenir du soir")')).toHaveCount(0);
});


// 2026-12-16 (Benjamin, capture à l'appui) : « elle apparaît encore quelques
// secondes ». Le fil se peignait AVANT que la sortie ne soit lue : un souvenir
// d'une sortie encore inconnue passait le filtre, puis disparaissait. Il est
// désormais tenu hors du fil le temps d'une lecture ciblée.
test("souvenir d'une sortie pas encore lue : jamais peint, même un instant", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const pendant = await page.evaluate(() => {
    const debut = Date.now() - 6 * 86400000;
    window.__lues = [];
    window.__lecture = new Promise(res => { window.__liberer = res; });
    window.__souvenir = { id: "p_tard", eventId: "ev_tard", createdAt: debut + 3600000 };
    window.__orphelin = { id: "p_orph", eventId: "ev_disparue", createdAt: Date.now() };
    window._supaReal = true;
    supaLoadEvents = async function (auteur, id) {
      window.__lues.push(id);
      await window.__lecture;
      if (id === "ev_tard") return [{ id: "ev_tard", title: "Tard", passion: "musique", city: "Annecy",
        date: debut, attendees: [], organizerId: "u_autre" }];
      return [];
    };
    return [postHorsDuFilSortie(window.__souvenir), postHorsDuFilSortie(window.__orphelin)];
  });
  // Pendant la lecture : les deux sont tenus hors du fil.
  expect(pendant).toEqual([true, true]);
  await page.evaluate(() => window.__liberer());
  // Après : le souvenir reste dehors, l'orphelin (sortie introuvable) revient.
  await expect.poll(() => page.evaluate(() =>
    [postHorsDuFilSortie(window.__souvenir), postHorsDuFilSortie(window.__orphelin)]), { timeout: 10000 })
    .toEqual([true, false]);
  expect(await page.evaluate(() => window.__lues.slice().sort())).toEqual(["ev_disparue", "ev_tard"]);
});

test("sortie du fil : une lecture en échec rend la publication, sans verdict définitif", async ({ page }) => {
  await bootOnboarded(page, null, 1);
  const pendant = await page.evaluate(() => {
    window.__n = 0;
    window._supaReal = true;
    supaLoadEvents = async function () { window.__n++; throw new Error("réseau coupé"); };
    window.__post = { id: "p_ech", eventId: "ev_echec", createdAt: Date.now() };
    return postHorsDuFilSortie(window.__post);
  });
  expect(pendant).toBe(true);
  // L'échec rend la publication (on ne masque jamais sur une absence)…
  await expect.poll(() => page.evaluate(() => postHorsDuFilSortie(window.__post)), { timeout: 10000 }).toBe(false);
  // …et une nouvelle session de compte repart de zéro : la sortie se relit.
  const relu = await page.evaluate(() => { MY_UID = "u_autre_compte"; return postHorsDuFilSortie(window.__post); });
  expect(relu).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__n), { timeout: 10000 }).toBe(2);
});
