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

