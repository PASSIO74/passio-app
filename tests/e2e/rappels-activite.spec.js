// Rappels d'activité (2026-10-05) — la moitié TÉLÉPHONE.
//
// Le serveur pousse les rappels J-1 et H-2 même appli fermée
// (supabase/functions/_shared/rappels.js, éprouvé par tests/unit/rappels.test.mjs,
// service worker compris). Ce que CETTE suite prouve, dans la page :
//   ① toucher un rappel pendant que l'application est ouverte l'amène sur
//      l'activité — le service worker confie l'identifiant (`OUVRIR_ACTIVITE`)
//      et c'est le routeur `#irl-event-` qui ouvre, jamais un second chemin ;
//   ② même quand le hash désigne DÉJÀ cette activité (aucun `hashchange`) ;
//   ③ un identifiant hors forme ne fait rien ;
//   ④ le rappel de la cloche (dans la page) n'est plus une ligne inerte : le
//      toucher ouvre l'activité ;
//   ⑤–⑧ l'abonnement aux push est PROPOSÉ juste après une inscription confirmée
//      — sans quoi personne n'est abonné et aucun rappel ne part — et jamais
//      hors de ce moment (refus serveur, activité trop proche, permission déjà
//      tranchée, visiteur, « Plus tard » récent, fenêtre ouverte, coupure).
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const EVENT_SEED = "e2"; // « Balade photo », DEMAIN : e1 (aujourd'hui 18 h 30) ne s'ouvre plus une fois terminée (règle du 2026-12-16)

function ficheOuverte(page, timeout = 15000) {
  return page.waitForFunction(() => {
    const el = document.getElementById("eventDetailPage");
    return !!(el && el.style && el.style.display !== "none");
  }, null, { timeout });
}
const ficheVisible = (page) => page.evaluate(() => {
  const el = document.getElementById("eventDetailPage");
  return !!(el && el.style && el.style.display !== "none");
});

/** Ce que fait sw.js au tap quand une fenêtre est ouverte : un message à la page. */
const messageDuServiceWorker = (page, data) => page.evaluate((d) => {
  navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: d }));
}, data);

test.describe("Rappels d'activité — le tap ouvre l'activité", () => {
  test("① OUVRIR_ACTIVITE ouvre la fiche de l'activité", async ({ page }) => {
    await bootOnboarded(page);
    expect(await ficheVisible(page)).toBe(false);
    await messageDuServiceWorker(page, { type: "OUVRIR_ACTIVITE", id: EVENT_SEED });
    await ficheOuverte(page);
    const texte = await page.evaluate(() => document.getElementById("eventDetailPage").textContent);
    expect(texte).toContain("Balade photo");
  });

  test("② le hash désigne déjà l'activité : elle s'ouvre quand même", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate((id) => { history.replaceState(null, "", "#irl-event-" + id); }, EVENT_SEED);
    expect(await ficheVisible(page)).toBe(false);
    await messageDuServiceWorker(page, { type: "OUVRIR_ACTIVITE", id: EVENT_SEED });
    await ficheOuverte(page);
  });

  test("③ un identifiant hors forme, ou un autre message, ne fait rien", async ({ page }) => {
    await bootOnboarded(page);
    const avant = await page.evaluate(() => location.hash);
    await messageDuServiceWorker(page, { type: "OUVRIR_ACTIVITE", id: "e1\"><img src=x>" });
    await messageDuServiceWorker(page, { type: "OUVRIR_ACTIVITE", id: "" });
    await messageDuServiceWorker(page, { type: "AUTRE_CHOSE", id: EVENT_SEED });
    await page.waitForTimeout(1500);
    expect(await ficheVisible(page)).toBe(false);
    expect(await page.evaluate(() => location.hash)).toBe(avant);
  });

  test("④ le rappel de la cloche se touche et ouvre l'activité", async ({ page }) => {
    await bootOnboarded(page);
    await page.evaluate((id) => {
      localStorage.removeItem("passio_event_reminded");
      const ev = state.seed.events.find((e) => e.id === id);
      ev.date = Date.now() + 90 * 60e3;
      ev.status = "active";
      state.user.joinedEvents = [id];
      state.notifications = [];
      _checkEventReminders();
    }, EVENT_SEED);
    const n = await page.evaluate(() => state.notifications[0] && {
      kind: state.notifications[0].kind, refId: state.notifications[0].refId, text: state.notifications[0].text });
    expect(n, "un rappel est posé dans la cloche").toBeTruthy();
    expect(n.kind).toBe("event_reminder");
    expect(n.refId).toBe(EVENT_SEED);
    expect(n.text).toMatch(/^Rappel : <b>Balade photo/);

    await page.evaluate(() => openNotifications());
    await page.locator(".notif-row").first().click();
    await ficheOuverte(page);
  });

  test("④bis un rappel par activité : une activité absente au démarrage ne fait pas re-sonner la cloche", async ({ page }) => {
    // Le défaut du 2026-11-26 : sept « Rappel : Test 2 events » en trois jours.
    // Au démarrage, l'activité du serveur n'est pas encore relue ; la purge
    // effaçait alors la marque, et le démarrage suivant reposait le rappel.
    await bootOnboarded(page);
    const r = await page.evaluate((id) => {
      localStorage.removeItem("passio_event_reminded");
      const ev = state.seed.events.find((e) => e.id === id);
      ev.date = Date.now() + 3 * 86400e3;   // palier J-7
      ev.status = "active";
      state.user.joinedEvents = [id];
      // Deux anciens doublons déjà dans la cloche : ils doivent se replier en un.
      state.notifications = [
        { id: "x1", kind: "event_reminder", refId: id, text: "Rappel : <b>Jam</b>", createdAt: Date.now() - 6e4, unread: true, emoji: "⏰", fromId: "me", html: true },
        { id: "x2", kind: "event_reminder", refId: id, text: "Rappel : <b>Jam</b>", createdAt: Date.now() - 864e5, unread: false, emoji: "⏰", fromId: "me", html: true },
        { id: "autre", kind: "local", text: "autre", createdAt: Date.now() - 1e5, unread: false, emoji: "✨", fromId: "me" },
      ];
      const compte = () => state.notifications.filter((n) => n.kind === "event_reminder" && n.refId === id).length;
      const sauve = state.seed.events;
      _checkEventReminders();                       // 1ᵉʳ démarrage : activité connue
      const apres1 = compte();
      state.seed.events = sauve.filter((e) => e.id !== id);
      _checkEventReminders();                       // 2ᵉ : activité pas encore relue
      state.seed.events = sauve;
      _checkEventReminders();                       // 3ᵉ : de nouveau connue
      _checkEventReminders();
      const apres3 = compte();
      ev.date = Date.now() + 90 * 60e3;             // palier H-2 : remplace le précédent
      _checkEventReminders();
      _checkEventReminders();
      const palierH2 = state.notifications.find((n) => n.kind === "event_reminder").palier;
      ev.date = Date.now() + 20 * 3600e3;           // reportée : la veille sonne de nouveau
      _checkEventReminders();
      const report = state.notifications.find((n) => n.kind === "event_reminder");
      return { apres1, apres3, apresH2: compte(), apresReport: compte(),
        palierReport: report && report.palier, palierH2,
        autre: state.notifications.some((n) => n.id === "autre") };
    }, EVENT_SEED);
    expect(r.apres1, "les doublons se replient en un").toBe(1);
    expect(r.apres3, "l'activité absente un temps n'est pas re-rappelée").toBe(1);
    expect(r.apresH2, "le palier suivant remplace le précédent").toBe(1);
    expect(r.palierH2).toBe("h2");
    expect(r.palierReport, "une activité reportée est rappelée pour sa nouvelle date").toBe("d1");
    expect(r.apresReport).toBe(1);
    expect(r.autre, "les autres notifications restent").toBe(true);
  });

  test("⑤ inscription CONFIRMÉE : la proposition s'ouvre, « Activer » demande la permission puis abonne", async ({ page }) => {
    await bancInscription(page, { permission: "default" });
    await page.evaluate((id) => setEventRsvp(id, "going"), EVENT_SEED);
    // 2026-11-27 (ergonomie d) : un BANDEAU non bloquant, plus une feuille sur la fiche.
    await expect(page.locator("#bandeauRappels #_rappelsOuiBtn")).toBeVisible();
    await expect(page.locator("#modalBackdrop.active")).toHaveCount(0);
    const sous = await page.locator("#bandeauRappels .bandeau-rappels-sous").textContent();
    expect(sous).toContain("la veille et 2 h avant");
    expect(sous).toContain("Balade photo");
    await page.locator("#_rappelsOuiBtn").click();
    await page.waitForFunction(() => window.__abonnements === 1);
    const r = await page.evaluate(() => ({ demandes: window.__demandes, tel: window.__telCap.map((t) => t.name),
      memo: !!localStorage.getItem("passio_rappels_proposes_v1") }));
    expect(r.demandes).toBe(1);
    expect(r.tel).toEqual(expect.arrayContaining(["rappels_proposes", "rappels_actives"]));
    expect(r.memo).toBe(true);
  });

  test("⑥ refus serveur : rien n'est proposé (l'inscription n'existe pas)", async ({ page }) => {
    await bancInscription(page, { permission: "default", rsvpOk: false });
    await page.evaluate((id) => setEventRsvp(id, "going"), EVENT_SEED);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => !!document.querySelector("#_rappelsOuiBtn"))).toBe(false);
  });

  test("⑦ le verdict se tait hors du bon moment ; permission déjà accordée → abonnement SILENCIEUX", async ({ page }) => {
    await bancInscription(page, { permission: "default" });
    const v = await page.evaluate((id) => {
      const ev = _findCanonicalEvent(id);
      const n = Date.now();
      const out = {};
      out.proposer = _rappelsVerdict(ev, n);
      out.tropTard = _rappelsVerdict({ ...ev, date: n + 90 * 60e3 }, n);
      localStorage.setItem("passio_rappels_proposes_v1", String(n - 3 * 864e5));
      out.repos = _rappelsVerdict(ev, n);
      localStorage.setItem("passio_rappels_proposes_v1", String(n - 15 * 864e5));
      out.reposFini = _rappelsVerdict(ev, n);
      openModal("<div>autre fenêtre</div>");
      out.fenetre = _rappelsVerdict(ev, n);
      closeModal();
      window._uidEstUnCompte = () => false;
      out.visiteur = _rappelsVerdict(ev, n);
      window._uidEstUnCompte = () => true;
      window.__notif.permission = "denied";
      out.refuse = _rappelsVerdict(ev, n);
      localStorage.setItem("passio_rappels_push_v1", "0");
      out.coupe = _rappelsVerdict(ev, n);
      localStorage.removeItem("passio_rappels_push_v1");
      window.__notif.permission = "granted";
      out.abonner = proposerRappelsActivite(ev);
      return out;
    }, EVENT_SEED);
    expect(v).toEqual({ proposer: "proposer", tropTard: "trop_tard", repos: "repos", reposFini: "proposer",
      fenetre: "fenetre_ouverte", visiteur: "sans_compte", refuse: "refuse", coupe: "coupe", abonner: "abonner" });
    expect(await page.evaluate(() => window.__abonnements)).toBe(1);
    expect(await page.evaluate(() => !!document.querySelector("#_rappelsOuiBtn"))).toBe(false);
  });

  test("⑧ « Plus tard » ferme sans rien demander, et la proposition se tait 14 jours", async ({ page }) => {
    await bancInscription(page, { permission: "default" });
    await page.evaluate((id) => setEventRsvp(id, "going"), EVENT_SEED);
    await page.locator("#bandeauRappels").getByText("Plus tard").click();
    await expect(page.locator("#bandeauRappels")).toHaveCount(0);
    const r = await page.evaluate((id) => ({ demandes: window.__demandes,
      ensuite: _rappelsVerdict(_findCanonicalEvent(id), Date.now()) }), EVENT_SEED);
    expect(r.demandes).toBe(0);
    expect(r.ensuite).toBe("repos");
  });
});

// Une inscription qui « réussit » sans écrire en production : le serveur est
// remplacé par un verdict (`rsvpOk`), la permission de notification par un faux
// objet piloté par le test, et l'abonnement push par un compteur.
async function bancInscription(page, { permission, rsvpOk = true }) {
  await bootOnboarded(page);
  await page.evaluate(({ id, permission, rsvpOk }) => {
    ["supaJoinEvent", "supaLeaveEvent", "supaLoadEvents", "supaLoadMyRsvps", "supaInsertNotif",
      "supaCreateEventConversation", "supaJoinEventConversation", "supaLeaveEventConversation",
    ].forEach((fn) => { window[fn] = async () => null; });
    window.supaSetEventRsvp = async () => rsvpOk;
    window._supaReal = true;
    window.requireAuthentication = () => true;
    window.requireAdmission = async () => true;
    if (window.PassioFirstRun) window.PassioFirstRun.participationPossible = () => true;
    window._uidEstUnCompte = () => true;
    window.__demandes = 0;
    window.__abonnements = 0;
    window.__notif = { permission, requestPermission: async () => { window.__demandes++; window.__notif.permission = "granted"; return "granted"; } };
    Object.defineProperty(window, "Notification", { configurable: true, get: () => window.__notif });
    // L'abonnement rend son verdict depuis le 2026-11-27 (sujet 139) : réussi ici.
    window.ensureCallPushSubscription = async () => { window.__abonnements++; return true; };
    window.__telCap = [];
    window.tel = window.tel || {};
    window.tel.action = (name, meta) => { window.__telCap.push({ name, meta }); };
    localStorage.removeItem("passio_rappels_proposes_v1");
    const ev = state.seed.events.find((e) => e.id === id);
    ev.date = Date.now() + 5 * 3600e3;
    ev.status = "active";
    ev.maxAttendees = null;
    ev.attendees = []; ev.maybes = []; ev.waitlist = [];
    try { closeModal(); } catch (e) {}
  }, { id: EVENT_SEED, permission, rsvpOk });
}
