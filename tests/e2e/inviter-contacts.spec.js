// Inviter ses CONTACTS DU TÉLÉPHONE à une activité (2026-12-17).
//
// Demande de Benjamin : inviter à un événement des gens qui n'ont pas encore
// PASSIO, et les pousser à installer l'app. Le message part du téléphone de la
// personne qui invite : PASSIO ne lit pas le répertoire et ne stocke aucun numéro.
//   ① « Inviter des personnes » montre le bloc « Pas encore sur PASSIO ? » ;
//   ② Android (sélecteur de contacts) : une ligne par contact AVEC numéro, un
//      lien SMS et un lien WhatsApp portant le lien de l'activité et l'appel à
//      installer ; le nom est du texte, jamais du HTML ;
//   ③ sans sélecteur (iPhone, ordinateur) : la feuille de partage du système ;
//   ④ la coupure retire le bloc ;
//   ⑤ numéros : 06… → 33…, +/00 retirés, un texte qui n'est pas un numéro → rien ;
//   ⑥ CRÉATION (Android) : le répertoire s'ouvre DANS le formulaire, avant la
//      publication ; après, la fenêtre a déjà un SMS / WhatsApp par contact.
//      Sans répertoire (iPhone) : « 📱 Mes contacts » change le bouton de
//      publication ; une fois publiée, la fenêtre propose d'abord les contacts,
//      et ce bouton ouvre « Inviter des personnes » ET le carnet, dans le geste ;
//   ⑦ sans l'avoir demandé, le bouton contacts reste proposé, en second.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

async function banc(page) {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.__partages = [];
    navigator.share = (d) => { window.__partages.push(d); return Promise.resolve(); };
    const ev = { id: "ev_ctc", title: "Sortie photo", city: "Annecy", passion: "photographie", organizerId: MY_UID,
      date: Date.now() + 86400000, attendees: [MY_UID], maybes: [], waitlist: [] };
    state.seed.events = [ev];
  });
}

test("① ② Android : les contacts choisis reçoivent un SMS / WhatsApp prérempli", async ({ page }) => {
  await banc(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "contacts", { configurable: true, value: {
      select: async () => [
        { name: ["Léa <b>V</b>"], tel: ["06 12 34 56 78"] },
        { name: ["Sans numéro"], tel: [] },
        { name: [], tel: ["+41 79 123 45 67"] },
      ],
    } });
    openEventInvite("ev_ctc");
  });
  const m = page.locator("#modalContent");
  await expect(m.locator(".modal-title")).toHaveText("Inviter des personnes");
  await expect(m.locator(".ev-invite-contacts")).toContainText("Pas encore sur PASSIO ?");
  await m.locator(".ev-invite-contacts-btn").click();
  const lignes = m.locator(".ev-invite-contact");
  await expect(lignes).toHaveCount(2);
  await expect(lignes.nth(0).locator(".ev-invite-contact-nom")).toHaveText("Léa <b>V</b>");
  expect(await lignes.nth(0).locator("b").count(), "un nom n'est jamais du HTML").toBe(0);
  const sms = await lignes.nth(0).locator("a", { hasText: "SMS" }).getAttribute("href");
  const wa = await lignes.nth(0).locator("a", { hasText: "WhatsApp" }).getAttribute("href");
  expect(sms.startsWith("sms:0612345678?body=")).toBe(true);
  expect(wa.startsWith("https://wa.me/33612345678?text=")).toBe(true);
  const corps = decodeURIComponent(sms.split("?body=")[1]);
  expect(corps).toContain("Sortie photo");
  expect(corps).toContain("Annecy");
  expect(corps).toMatch(/https?:\/\//);
  expect(corps).toContain("Installe PASSIO");
  const wa2 = await lignes.nth(1).locator("a", { hasText: "WhatsApp" }).getAttribute("href");
  expect(wa2.startsWith("https://wa.me/41791234567?text=")).toBe(true);
  await expect(lignes.nth(1).locator(".ev-invite-contact-nom")).toHaveText("+41791234567");
});

test("③ sans sélecteur : la feuille de partage du système", async ({ page }) => {
  await banc(page);
  await page.evaluate(() => {
    try { delete navigator.contacts; } catch (e) {}
    Object.defineProperty(navigator, "contacts", { configurable: true, value: undefined });
    openEventInvite("ev_ctc");
  });
  await page.locator("#modalContent .ev-invite-contacts-btn").click();
  await expect.poll(() => page.evaluate(() => window.__partages.length)).toBe(1);
  const d = await page.evaluate(() => window.__partages[0]);
  expect(d.text).toContain("Sortie photo");
  expect(d.url).toMatch(/https?:\/\//);
});

test("④ coupure : le bloc disparaît, le reste de la fenêtre demeure", async ({ page }) => {
  await banc(page);
  await page.evaluate(() => { localStorage.setItem("passio_invite_contacts_v1", "0"); openEventInvite("ev_ctc"); });
  const m = page.locator("#modalContent");
  await expect(m.locator(".modal-title")).toHaveText("Inviter des personnes");
  await expect(m.locator(".ev-invite-contacts")).toHaveCount(0);
  await expect(m.locator(".event-invite-lien")).toBeVisible();
});

test("⑤ numéros", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => ({
    fr: _numeroWhatsApp("06 12 34 56 78"),
    plus: _numeroWhatsApp("+33 6 12 34 56 78"),
    zero: _numeroWhatsApp("0033612345678"),
    court: _numeroWhatsApp("12"),
    texte: _numeroSms("javascript:alert(1)"),
    sms: _numeroSms("+33 (6) 12-34-56-78"),
  }));
  expect(r).toEqual({ fr: "33612345678", plus: "33612345678", zero: "33612345678", court: "", texte: "", sms: "+33612345678" });
});

async function bancCreation(page) {
  await bootOnboarded(page);
  await page.evaluate(() => {
    ["supaUpdateEvent", "supaJoinEvent", "supaLeaveEvent", "supaSetEventRsvp", "supaLoadEvents",
      "supaLoadMyRsvps", "supaLoadEventCommentCounts", "supaCreateEventConversation",
      "supaJoinEventConversation", "supaLeaveEventConversation",
    ].forEach((fn) => { window[fn] = async () => null; });
    window.supaPublishEvent = async () => true;
    window.passioGeocode = async () => null;
    window._geocodeAddress = async () => null;
    window._supaReal = true;
    window.__selections = 0;
    Object.defineProperty(navigator, "contacts", { configurable: true, value: {
      select: async () => { window.__selections++; return [{ name: ["Maman"], tel: ["0612345678"] }]; },
    } });
    state.userEvents = [];
    state.seed.events = [];
    goTo("irl");
    renderIRL();
    openCreateEvent();
    document.getElementById("evTitle").value = "Rando au lac";
    document.getElementById("evTime").value = "18:00";
    document.getElementById("evCity").value = "Annecy";
  });
}

test("⑥ création (Android) : les contacts se choisissent dans le répertoire AVANT la publication", async ({ page }) => {
  await bancCreation(page);
  const btn = page.locator("#evInviteBandeau .ev-invite-contacts-creation");
  await expect(btn).toHaveText("📱 Choisir dans mes contacts");
  await btn.click();
  expect(await page.evaluate(() => window.__selections), "le répertoire s'ouvre dans le formulaire").toBe(1);
  const chip = page.locator("#evInviteBandeau .ev-invite-chip-contact");
  await expect(chip).toHaveCount(1);
  await expect(chip.locator(".ev-invite-chip-nom")).toHaveText("Maman");
  await expect(btn).toHaveText("📱 Ajouter d'autres contacts");
  await expect(page.locator('#modalContent button[onclick^="submitEvent"]')).toHaveText("Publier et inviter 1 personne");
  // Un second choix du même numéro ne crée pas de doublon.
  await btn.click();
  await expect(chip).toHaveCount(1);
  await page.evaluate(() => submitEvent());
  await expect(page.locator("#modalBackdrop.active .modal-title")).toHaveText("Inviter des personnes");
  await expect(page.locator("#modalContent .ev-invite-contact")).toHaveCount(1);
  expect(await page.evaluate(() => window.__selections), "pas de second passage par le répertoire").toBe(2);
  const sms = await page.locator("#modalContent .ev-invite-contact a", { hasText: "SMS" }).getAttribute("href");
  expect(sms.startsWith("sms:0612345678?body=")).toBe(true);
  expect(decodeURIComponent(sms)).toContain("Rando au lac");
});

test("⑥b création : une pastille de contact se retire", async ({ page }) => {
  await bancCreation(page);
  await page.locator("#evInviteBandeau .ev-invite-contacts-creation").click();
  await page.locator("#evInviteBandeau .ev-invite-chip-contact .ev-invite-chip-x").click();
  await expect(page.locator("#evInviteBandeau .ev-invite-chip-contact")).toHaveCount(0);
  await expect(page.locator('#modalContent button[onclick^="submitEvent"]')).not.toContainText("inviter");
});

test("⑥c création sans répertoire (iPhone) : « Mes contacts » reste proposé après la publication", async ({ page }) => {
  await bancCreation(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "contacts", { configurable: true, value: undefined });
    _inviteRepeindre(window._evInviteCtx);
  });
  const btn = page.locator("#evInviteBandeau .ev-invite-contacts-creation");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#modalContent button[onclick^="submitEvent"]')).toHaveText("Publier et inviter mes contacts");
  await page.evaluate(() => submitEvent());
  await expect(page.locator("#modalBackdrop.active .modal-title")).toContainText("Ton activité est en ligne");
  await expect(page.locator("#modalContent .btn.primary").first()).toHaveAttribute("id", "_inviteEvContacts");
});

test("⑦ création sans contacts demandés : le bouton contacts reste proposé, en second", async ({ page }) => {
  await bancCreation(page);
  await page.evaluate(() => submitEvent());
  await expect(page.locator("#modalBackdrop.active .modal-title")).toContainText("Ton activité est en ligne");
  await expect(page.locator("#modalContent .btn.primary").first()).toHaveAttribute("id", "_inviteEvBtn");
  await expect(page.locator("#_inviteEvContacts")).toBeVisible();
});
