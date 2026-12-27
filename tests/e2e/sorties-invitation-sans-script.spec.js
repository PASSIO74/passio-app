// Sorties — choix d'invitation et de participation SANS script dans le balisage.
//
// Action 09 de l'audit de sécurité : la fenêtre « Inviter des personnes »
// (recherche, liens privés ou publics, contacts du téléphone, Inviter / Annuler
// sur la liste redessinée), la fenêtre « Coller une invitation », les deux
// confirmations de la feuille de réponse et les deux boutons du bandeau de
// rappels portaient des `onclick` / `oninput`. Ils sont désormais reliés par
// écouteur, avec des identifiants en DONNÉE inerte.
//
// Données fictives uniquement (bootOnboarded isole les tables distantes) ; les
// fonctions d'action sont REMPLACÉES par des enregistreurs : aucune invitation,
// aucune réponse, aucune notification ne part.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const EV = `ev'x"y&<b>\\u`;
const AMI = `u'1"<i>&\\z`;
const AMI2 = "aaaaaaaa-2222-4aaa-8aaa-aaaaaaaaaa02";

const scriptsDans = (page, sel) => page.evaluate((s) => {
  const racine = document.querySelector(s);
  if (!racine) return ["<absent>"];
  return [racine, ...racine.querySelectorAll("*")]
    .flatMap((e) => [...e.attributes].map((a) => a.name))
    .filter((n) => /^on/i.test(n));
}, sel);

async function ouvrirInvite(page, { prive = false } = {}) {
  await page.evaluate(({ ev, ami, ami2, prive }) => {
    window.__appels = [];
    const note = (nom) => function () { window.__appels.push([nom, ...arguments]); };
    window.inviteToEvent = function (e, u, btn) { window.__appels.push(["inviter", e, u, !!(btn && btn.getAttribute && btn.getAttribute("data-invite-action") === "inviter")]); };
    window.annulerInviteEvent = note("annuler");
    window._inviterParLienPrive = note("lienPrive");
    window._inviterParLien = note("lienPublic");
    window.inviterContactsTelephone = note("contacts");
    window._gererInvitesPrives = () => prive;
    window._renderInvitesPrives = () => {};
    state.seed.users.push({ id: ami, name: "Zoé Fictive", distant: true });
    state.seed.users.push({ id: ami2, name: "Marc Exemple", distant: true });
    state.user.following = [ami, ami2];
    state.user.eventInvitesSent = {};
    window._invitesEnAttente = {};
    state.seed.events = [{ id: ev, title: "Jam fictive", passion: "musique", organizerId: MY_UID, date: Date.now() + 86400000, attendees: [MY_UID], maybes: [], waitlist: [] }];
    openEventInvite(ev);
  }, { ev: EV, ami: AMI, ami2: AMI2, prive });
}
const appels = (page) => page.evaluate(() => window.__appels.splice(0));

test.describe("Sorties : invitation et participation sans script dans le HTML", () => {
  test("fenêtre publique : aucun on*, lien et contacts appelés une fois, avec l'identifiant intact", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirInvite(page);
    const m = page.locator("#modalContent");
    await expect(m.locator(".modal-title")).toHaveText("Inviter des personnes");
    expect(await scriptsDans(page, "#modalContent")).toEqual([]);
    await expect(m.locator(".event-invite-lien")).toHaveText("Envoyer le lien à quelqu'un d'autre");
    await expect(m.locator(".ev-lien-renouveler")).toHaveCount(0);
    await m.locator(".event-invite-lien").click();
    expect(await appels(page)).toEqual([["lienPublic", EV]]);
    await m.locator(".ev-invite-contacts-btn").click();
    expect(await appels(page)).toEqual([["contacts", EV]]);
    // Clavier : un bouton natif s'active à Entrée et à Espace.
    await m.locator(".event-invite-lien").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    expect(await appels(page)).toEqual([["lienPublic", EV], ["lienPublic", EV]]);
  });

  test("fenêtre privée : copier et renouveler gardent leur distinction", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirInvite(page, { prive: true });
    const m = page.locator("#modalContent");
    expect(await scriptsDans(page, "#modalContent")).toEqual([]);
    await expect(m.locator(".event-invite-lien")).toHaveText("🔒 Copier le lien d'invitation privé");
    await m.locator(".event-invite-lien").click();
    await m.locator(".ev-lien-renouveler").click();
    expect(await appels(page)).toEqual([["lienPrive", EV, false], ["lienPrive", EV, true]]);
  });

  test("liste redessinée : Inviter / Annuler une seule fois, bouton transmis, recherche vivante", async ({ page }) => {
    await bootOnboarded(page);
    await ouvrirInvite(page);
    const m = page.locator("#modalContent");
    const zoe = m.locator(".event-invite-row", { hasText: "Zoé Fictive" }).locator(".event-invite-btn");
    await expect(zoe).toHaveText("Inviter");
    // Plusieurs redessins : l'écouteur délégué ne se double pas.
    await page.evaluate(() => { _renderEventInviteList(); _renderEventInviteList(); });
    expect(await scriptsDans(page, "#eventInviteList")).toEqual([]);
    await zoe.click();
    expect(await appels(page)).toEqual([["inviter", EV, AMI, true]]);
    // État « en attente » peint par la liste : Annuler porte les mêmes données.
    await page.evaluate(([ev, ami]) => {
      window._invitesEnAttente[ev] = { [ami]: 1 };
      _renderEventInviteList();
    }, [EV, AMI]);
    const annuler = m.locator(".event-invite-row", { hasText: "Zoé Fictive" }).locator(".event-invite-btn");
    await expect(annuler).toHaveText("Annuler");
    expect(await scriptsDans(page, "#eventInviteList")).toEqual([]);
    await annuler.click();
    expect(await appels(page)).toEqual([["annuler", EV, AMI]]);
    await page.evaluate(() => { window._invitesEnAttente = {}; _renderEventInviteList(); });
    // Recherche : la saisie redessine la liste filtrée.
    await m.locator("#eventInviteSearch").fill("marc");
    await expect(m.locator(".event-invite-row")).toHaveCount(1);
    await expect(m.locator(".event-invite-row")).toContainText("Marc Exemple");
    await m.locator("#eventInviteSearch").fill("");
    await expect(m.locator(".event-invite-row")).toHaveCount(2);
    // Une seconde ouverture ne relie pas deux fois.
    await page.evaluate((ev) => openEventInvite(ev), EV);
    await m.locator(".event-invite-lien").click();
    expect(await appels(page)).toEqual([["lienPublic", EV]]);
  });

  test("coller une invitation : le bouton valide une fois, sans script", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate(() => {
      window.__appels = [];
      window.validerInvitationCollee = function () { window.__appels.push(["valider"]); };
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText() { return null; } } });
      collerInvitation();
    });
    expect(await scriptsDans(page, "#modalContent")).toEqual([]);
    await page.locator("#invitationColleeOk").click();
    expect(await appels(page)).toEqual([["valider"]]);
  });

  test("feuille de réponse : fermer PUIS répondre, valeurs d'une liste fermée", async ({ page }) => {
    await bootOnboarded(page);
    const ouvrir = () => page.evaluate((ev) => {
      window.__appels = [];
      window.setEventRsvp = function (id, v) {
        window.__appels.push(["rsvp", id, v, document.getElementById("modalBackdrop").classList.contains("active")]);
      };
      state.userEvents = [{ id: ev, title: "Jam fictive", passion: "musique", date: Date.now() + 2 * 86400000, attendees: [], maybes: [], waitlist: [], checkedIn: [], organizerId: "a1b2c3d4-0000-4000-8000-00000000c901", status: "active", maxAttendees: 10 }];
      window.myRsvp = () => "maybe";
      openEventRsvpSheet(ev);
    }, EV);
    await ouvrir();
    expect(await scriptsDans(page, "#modalContent")).toEqual([]);
    await expect(page.locator(".rsvp-option")).toHaveCount(3);
    await page.locator(".rsvp-option").first().click();
    expect(await appels(page)).toEqual([["rsvp", EV, "going", false]]);
    await ouvrir();
    await page.locator("#modalContent button", { hasText: "Retirer ma réponse" }).click();
    expect(await appels(page)).toEqual([["rsvp", EV, null, false]]);
    await ouvrir();
    await page.locator(".rsvp-option", { hasText: "Je ne peux pas" }).focus();
    await page.keyboard.press("Enter");
    expect(await appels(page)).toEqual([["rsvp", EV, "declined", false]]);
  });

  test("bandeau de rappels : Activer et Plus tard, une fois chacun, sans script", async ({ page }) => {
    await bootOnboarded(page);
    const ouvrir = () => page.evaluate(() => {
      window.__appels = [];
      window.activerRappelsActivite = function () { window.__appels.push(["activer"]); return Promise.resolve(false); };
      window.reporterRappelsActivite = function () { window.__appels.push(["plusTard"]); };
      _ouvrirBandeauRappels({ id: "ev_fx_rappel", title: "Jam <b>fictive</b>" });
    });
    await ouvrir();
    expect(await scriptsDans(page, "#bandeauRappels")).toEqual([]);
    await expect(page.locator("#bandeauRappels .bandeau-rappels-sous b")).toHaveText("Jam <b>fictive</b>");
    await page.locator("#_rappelsOuiBtn").click();
    expect(await appels(page)).toEqual([["activer"]]);
    await ouvrir();
    await page.locator('#bandeauRappels [data-rappels="plus-tard"]').click();
    expect(await appels(page)).toEqual([["plusTard"]]);
    await page.evaluate(() => _fermerBandeauRappels());
  });
});
