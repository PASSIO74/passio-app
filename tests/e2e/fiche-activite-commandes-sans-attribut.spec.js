// ══════════════════════════════════════════════════════════════════════════
// FICHE D'ACTIVITÉ — COMMANDES SANS SCRIPT EN ATTRIBUT (action 09, #1576)
// ──────────────────────────────────────────────────────────────────────────
// `openEventDetails`, `_refreshEventDetailCta`, `_peindreSouvenirStudio` et
// `_loadEventAlbum` (app-07f) ne portent plus d'`onclick`/`onkeypress` : un
// vocabulaire fermé `data-fiche-cmd` est relié au nœud à chaque rendu, sur
// l'activité rendue (fermeture) ou un identifiant lu en texte. On mesure des
// GESTES (clic, Entrée, Espace) : une commande appelée une fois et une seule, y
// compris après un nouveau rendu de la fiche, dont l'album repris tel quel.
// Les commandes métier sont interceptées ; données fictives, aucun réseau,
// aucun compte (`bootOnboarded`).
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const EV = "ev_cmd_fiche_banc";
const PARTICIPANT = 'u_q\'"<b>x</b>';
const POST = 'p_alb\'"<i>1</i>';
const COMMANDES = ["openUserProfile", "shareEvent", "downloadEventIcs", "openEventInvite", "openEventChat",
  "reportEvent", "addEventComment", "openPost", "toggleJoinEventDetail"];

async function banc(page) {
  await bootOnboarded(page);
  await page.evaluate(({ ev, participant, post, commandes }) => {
    window.__appels = [];
    commandes.forEach((nom) => { window[nom] = function () { window.__appels.push([nom].concat(Array.from(arguments))); }; });
    window.supaLoadEventComments = async () => [];
    state.user.eventRsvp = {};
    state.userPosts = (state.userPosts || []).concat([{ id: post, eventId: ev, text: "Souvenir fictif", authorName: "Moi" }]);
    // allEvents() considère toutes les activités de userEvents comme les nôtres.
    // La commande de signalement exige une activité organisée par un tiers.
    state.userEvents = [];
    state.seed.events = [{
      id: ev, title: "Atelier fictif", passion: "musique", emoji: "🎸", city: "Lyon", lat: 45.76, lng: 4.83,
      date: Date.now() + 2 * 864e5, time: "18:00", desc: "", attendees: [participant], maybes: [], waitlist: [],
      checkedIn: [], organizerId: "org_fictif", authorId: "org_fictif", status: "active",
    }];
    openEventDetails(ev);
  }, { ev: EV, participant: PARTICIPANT, post: POST, commandes: COMMANDES });
  await expect(page.locator("#eventAlbum .event-album-cell")).toHaveCount(1);
}

const appels = (page, nom) => page.evaluate((n) => window.__appels.filter((a) => a[0] === n), nom);
const cmd = (page, nom) => page.evaluate((n) => { document.querySelector('#eventDetailContent [data-fiche-cmd="' + n + '"]').click(); }, nom);

test("① corps et album : aucun attribut de script, une commande par geste, même après un nouveau rendu", async ({ page }) => {
  await banc(page);
  const restes = await page.evaluate(() => {
    const vus = [];
    document.querySelectorAll("#eventDetailPage [data-fiche-cmd], #eventCommentInput").forEach((n) => {
      Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) vus.push(n.tagName + "." + a.name); });
    });
    return { vus, nb: document.querySelectorAll("#eventDetailContent [data-fiche-cmd]").length };
  });
  await expect(page.locator('#eventDetailContent [data-fiche-cmd="signaler"]')).toHaveCount(1);
  await expect(page.locator('#eventDetailContent [data-fiche-cmd="gerer"]')).toHaveCount(0);
  expect(restes.vus).toEqual([]);
  expect(restes.nb).toBeGreaterThanOrEqual(8);

  for (const [geste, nom] of [["calendrier", "downloadEventIcs"], ["inviter", "openEventInvite"],
    ["discussion", "openEventChat"], ["signaler", "reportEvent"], ["commenter", "addEventComment"], ["partager", "shareEvent"]]) {
    await cmd(page, geste);
    expect(await appels(page, nom), geste).toEqual([[nom, EV]]);
  }

  // Identifiants lus en texte, jamais interprétés.
  await page.locator('#eventDetailContent .event-detail-participant[data-fiche-cmd="profil"]').first().click();
  expect(await appels(page, "openUserProfile")).toEqual([["openUserProfile", PARTICIPANT]]);
  await page.locator("#eventAlbum .event-album-cell").click();
  expect(await appels(page, "openPost")).toEqual([["openPost", POST]]);

  // Clavier : Entrée sur l'organisation (non native, tabulable), Espace sur le partage, Entrée dans le champ.
  const orga = page.locator("#eventDetailContent .event-detail-organizer");
  await expect(orga).toHaveAttribute("tabindex", "0");
  await expect(orga).toHaveAttribute("role", "button");
  await orga.focus();
  await page.keyboard.press("Enter");
  expect((await appels(page, "openUserProfile")).slice(1)).toEqual([["openUserProfile", "org_fictif"]]);
  await page.locator('#eventDetailContent .post-action[data-fiche-cmd="partager"]').focus();
  await page.keyboard.press(" ");
  expect(await appels(page, "shareEvent")).toHaveLength(2);
  await page.locator("#eventCommentInput").press("Enter");
  expect(await appels(page, "addEventComment")).toHaveLength(2);

  // Nouveau rendu (même fiche ouverte) : l'album est repris tel quel et reste relié, sans doublon.
  await page.evaluate((ev) => openEventDetails(ev), EV);
  await expect(page.locator("#eventAlbum .event-album-cell")).toHaveCount(1);
  await page.locator("#eventAlbum .event-album-cell").focus();
  await page.keyboard.press(" ");
  expect(await appels(page, "openPost")).toHaveLength(2);
  await cmd(page, "calendrier");
  expect(await appels(page, "downloadEventIcs")).toHaveLength(2);
  await page.locator("#eventCommentInput").press("Enter");
  expect(await appels(page, "addEventComment")).toHaveLength(3);
});

test("② pied et bandeau souvenir : reliés à chaque mise à jour, une seule entrée par geste", async ({ page }) => {
  await banc(page);
  const pied = await page.evaluate(() => {
    const ev = state.seed.events[0];
    const compte = [];
    for (let i = 0; i < 2; i++) {
      _refreshEventDetailCta(ev, false);
      const b = document.querySelector('#eventDetailCta [data-fiche-cmd="rejoindre"]');
      compte.push({ onclick: b.hasAttribute("onclick"), texte: b.textContent.trim() });
      b.click();
    }
    return { compte, appels: window.__appels.filter((a) => a[0] === "toggleJoinEventDetail") };
  });
  expect(pied.compte).toEqual([{ onclick: false, texte: "+ Rejoindre" }, { onclick: false, texte: "+ Rejoindre" }]);
  expect(pied.appels).toEqual([["toggleJoinEventDetail", EV], ["toggleJoinEventDetail", EV]]);

  await page.evaluate((id) => shareEventExperience(id), EV);
  const bandeau = page.locator("#studioSouvenir");
  await expect(bandeau).toContainText("ira dans l'album");
  // Une seconde peinture remplace le bouton : le nouveau doit être relié.
  await page.evaluate(() => _peindreSouvenirStudio());
  const retirer = bandeau.locator('.studio-souvenir-retirer[data-fiche-cmd="retirer-souvenir"]');
  await expect(retirer).toHaveCount(1);
  expect(await retirer.getAttribute("onclick")).toBeNull();
  await retirer.click();
  await expect(bandeau).toHaveCount(0);
  expect(await page.evaluate(() => window._pendingEventPost)).toBeNull();
});
