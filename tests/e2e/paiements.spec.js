// ============================================================================
// PAIEMENTS (2026-12-21) — js/paiements.js
// ----------------------------------------------------------------------------
// Demande de Benjamin : « crée et mets en place dans l'application tout le
// système monétaire avec Stripe (10 % de commission sur chaque événement) ».
// Le serveur décide de tout (fonction Edge `paiements`, bancs
// tests/unit/paiements*.test.mjs) ; cette suite prouve que le client le SERT,
// la fonction étant ici une doublure qui note ce qu'on lui demande :
//  ① paiements éteints au serveur : la fiche est celle d'avant, sans relance
//  ② inscrit et validé : « Payer ma place · 15 € » ; le geste n'envoie QUE
//     l'activité (aucun montant) et part vers l'adresse Stripe rendue
//  ③ une adresse qui n'est pas chez Stripe n'est jamais suivie
//  ④ place payée : « ✓ Place payée » ; « Annuler et être remboursé » rembourse
//     PUIS rend la place — jamais l'inverse ; un refus ne rend pas la place
//  ⑤ l'organisation sans compte Stripe : « Activer les paiements » ; avec compte :
//     ce qui lui revient par place, et ses paiements (rembourser une personne)
//  ⑥ annuler l'activité rembourse tout le monde ; une activité gratuite ne
//     demande rien au serveur
//  ⑦ les coupures `passio_paiements="0"` et `PASSIO_PAIEMENTS=false`
//  ⑧ la fonction pas encore déployée (404) : rien à l'écran, plus de demande
//  ⑨ retour de Stripe (`?paiement=ok|annule|compte`) : l'adresse est nettoyée,
//     la fiche rouverte, et « payé » n'est dit que quand le SERVEUR le dit
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "11111111-1111-4111-8111-111111111111";
const ORGA = "22222222-2222-4222-8222-222222222222";
const EV = "ev_paye_1";

// `reponses` : action → corps rendu, ou { refus: "code", status } pour un refus du serveur.
async function banc(page, { reponses = {}, prix = 15, organise = false, rsvp = "going", avant = null, query = "" } = {}) {
  await page.route(/^https:\/\/(checkout|connect|dashboard|accounts)\.stripe\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>stripe</title>" }));
  if (avant) await page.addInitScript(avant);
  await bootOnboarded(page, null, 1, query ? { query } : {});
  await page.evaluate(({ moi, orga, ev, prix, organise, rsvp, reponses }) => {
    ["supaLoadEvents", "supaLoadMyRsvps", "supaLoadEventCommentCounts", "supaLoadEventComments", "supaLoadEventReactions",
      "supaLireAdresses", "supaLoadEventRatings", "supaLoadEventRetours",
    ].forEach((fn) => { if (typeof window[fn] === "function") window[fn] = async () => null; });
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.__rsvp = [];
    window.supaLeaveEvent = async (id) => { window.__rsvp.push("quitter:" + id); return true; };
    window.supaCancelEvent = async (id, c) => { window.__rsvp.push("annuler:" + id + ":" + c); return true; };
    window.supaPrevenirInscrits = async () => ({ total: 0, prevenues: 0 });
    MY_UID = moi;
    window._supaReal = true;
    window.__appels = [];
    window.__reponses = reponses;
    Object.defineProperty(supa, "functions", { configurable: true, value: { invoke: async (nom, opts) => {
      const corps = (opts && opts.body) || {};
      window.__appels.push(Object.assign({ fonction: nom }, corps));
      const r = window.__reponses[corps.action + (corps.eventId ? "" : ":service")] ?? window.__reponses[corps.action];
      if (r === undefined) return { data: null, error: { context: { status: 500, json: async () => ({ error: "base_indisponible" }) } } };
      if (r && r.refus) return { data: null, error: { context: { status: r.status || 409, json: async () => ({ error: r.refus }) } } };
      return { data: typeof r === "function" ? await r(corps) : r, error: null };
    } } });
    const sortie = {
      id: ev, title: "Sortie vélo au lac", desc: "Tour du lac.", emoji: "🚴", passion: "cuisine", city: "Annecy",
      date: Date.now() + 5 * 24 * 3600 * 1000, price: prix, eventType: "Sortie", status: "active",
      authorId: organise ? moi : orga, organizerId: organise ? moi : orga, organizerName: "Orga Banc",
      attendees: rsvp === "going" ? [moi] : [], maybes: [], waitlist: [], coOrganizers: [], fromSupabase: true, _source: "supabase",
    };
    state.userEvents = [];
    state.seed.events = [sortie];
    if (rsvp && typeof _setMyRsvpLocal === "function") _setMyRsvpLocal(ev, rsvp);
    if (window.PassioPaiements) PassioPaiements._oublierTout();
  }, { moi: MOI, orga: ORGA, ev: EV, prix, organise, rsvp, reponses });
}
const ouvrir = (page) => page.evaluate((ev) => { openEventDetails(ev); }, EV);
const appels = (page, action) => page.evaluate((a) => window.__appels.filter((x) => !a || x.action === a), action || null);
const bloc = (page) => page.locator("#eventDetailPage .event-detail-info-card [data-paiement]");

test.describe("Paiements Stripe", () => {
  test("① paiements éteints au serveur : la fiche est celle d'avant, et le serveur n'est pas redemandé", async ({ page }) => {
    await banc(page, { reponses: { etat: { actif: false, payable: false } } });
    await ouvrir(page);
    await expect(page.locator("#eventDetailPage .event-detail-info-card")).toBeVisible();
    await expect.poll(async () => (await appels(page, "etat")).length).toBe(1);
    await expect(bloc(page)).toHaveCount(0);
    // Re-rendue, fermée, rouverte : toujours une seule demande (mémoire de cinq minutes).
    await ouvrir(page);
    await page.evaluate(() => { PassioPaiements.decorer(); });
    await page.waitForTimeout(300);
    expect((await appels(page, "etat")).length).toBe(1);
    await expect(bloc(page)).toHaveCount(0);
  });

  test("② inscrit et validé : « Payer ma place · 15 € » n'envoie que l'activité, puis part chez Stripe", async ({ page }) => {
    await banc(page, { reponses: {
      etat: { actif: true, payable: true, centimes: 1500, maPlace: null, peutPayer: true },
      payer: { url: "https://checkout.stripe.com/c/pay/cs_test_banc" },
    } });
    await ouvrir(page);
    const b = bloc(page);
    await expect(b).toHaveAttribute("data-paiement", "a-payer");
    await expect(b.locator("button")).toHaveText("Payer ma place · 15\u00a0€");
    await expect(b).toContainText("Remboursable en entier jusqu'à 24 h avant le début");
    // La fiche re-rendue garde son bloc, sans redemander le serveur.
    await ouvrir(page);
    await expect(bloc(page).locator("button")).toHaveText("Payer ma place · 15\u00a0€");
    expect((await appels(page, "etat")).length).toBe(1);
    // Le serveur est retenu le temps de lire ce que l'app lui a envoyé : après, la page est partie.
    await page.evaluate(() => {
      window.__reponses.payer = () => new Promise((ok) => { window.__lacher = () => ok({ url: "https://checkout.stripe.com/c/pay/cs_test_banc" }); });
    });
    await bloc(page).locator("button").click();
    await expect.poll(async () => (await appels(page, "payer"))[0]).toEqual({ fonction: "paiements", action: "payer", eventId: EV });
    await expect(bloc(page).locator("button")).toBeDisabled();
    await Promise.all([page.waitForURL("https://checkout.stripe.com/c/pay/cs_test_banc"), page.evaluate(() => { window.__lacher(); })]);
  });

  test("③ une adresse qui n'est pas chez Stripe n'est jamais suivie ; un refus du serveur est dit, le bouton revient", async ({ page }) => {
    await banc(page, { reponses: {
      etat: { actif: true, payable: true, centimes: 1500, maPlace: null, peutPayer: true },
      payer: { url: "https://checkout.stripe.com.exemple.test/c/pay/x" },
    } });
    await ouvrir(page);
    const adresse = page.url();
    await bloc(page).locator("button").click();
    await expect(page.locator(".toast").last()).toContainText("Paiement indisponible");
    expect(page.url()).toBe(adresse);
    await page.evaluate(() => { window.__reponses.payer = { refus: "participation_requise" }; });
    await expect(bloc(page).locator("button")).toBeEnabled();
    await bloc(page).locator("button").click();
    await expect(page.locator(".toast").last()).toContainText("aura validé ta participation");
    expect(page.url()).toBe(adresse);
  });

  test("④ place payée : rembourser PUIS rendre la place ; un remboursement refusé ne rend pas la place", async ({ page }) => {
    await banc(page, { reponses: {
      etat: { actif: true, payable: true, centimes: 1500, maPlace: "paye", peutPayer: false, remboursable: true },
      rembourser: { refus: "delai_depasse" },
    } });
    await ouvrir(page);
    const b = bloc(page);
    await expect(b).toHaveAttribute("data-paiement", "payee");
    await expect(b).toContainText("✓ Place payée");
    await b.getByRole("button", { name: "Annuler et être remboursé" }).click();
    await page.getByRole("button", { name: "Annuler ma place" }).click();
    await expect(page.locator(".toast").last()).toContainText("seul l'organisateur peut te rembourser");
    expect(await page.evaluate(() => window.__rsvp)).toEqual([]);
    expect(await page.evaluate((ev) => myRsvp(ev), EV)).toBe("going");
    // Accepté : la place est rendue APRÈS le remboursement.
    await page.evaluate(() => {
      window.__reponses.rembourser = { ok: true };
      window.__reponses.etat = { actif: true, payable: true };
    });
    await bloc(page).getByRole("button", { name: "Annuler et être remboursé" }).click();
    await page.getByRole("button", { name: "Annuler ma place" }).click();
    await expect.poll(() => page.evaluate(() => window.__rsvp)).toEqual(["quitter:" + EV]);
    const ordre = (await appels(page)).map((a) => a.action);
    expect(ordre.filter((a) => a === "rembourser").length).toBe(2);
    // Désinscrit : il reste seulement la mention du paiement en ligne, sans bouton.
    await expect(bloc(page)).toHaveAttribute("data-paiement", "a-payer");
    await expect(bloc(page)).toContainText("une fois ta participation validée");
    await expect(bloc(page).locator("button")).toHaveCount(0);
    // Passé le délai, plus de bouton : c'est dit.
    await page.evaluate(() => {
      window.__reponses.etat = { actif: true, payable: true, centimes: 1500, maPlace: "paye", peutPayer: false, remboursable: false };
      PassioPaiements._oublierTout();
    });
    await ouvrir(page);
    await expect(bloc(page)).toContainText("seul l'organisateur peut te rembourser");
    await expect(bloc(page).locator("button")).toHaveCount(0);
  });

  test("⑤ l'organisation : activer ses paiements, lire ce qui lui revient, rembourser une personne", async ({ page }) => {
    await banc(page, { organise: true, rsvp: null, reponses: {
      etat: { actif: true, payable: false, organise: true, comptePret: false, repartition: { prix: 1500, commission: 150, organisateur: 1350 } },
      "etat:service": { actif: true, taux: 0.1, compte: { existe: false, pret: false } },
      compte_lien: { url: "https://accounts.stripe.com/r/acct_banc#alu_test_banc" },
    } });
    await ouvrir(page);
    await expect(bloc(page)).toHaveAttribute("data-paiement", "organisation");
    await expect(bloc(page)).toContainText("PASSIO prélève 10 %");
    // Compte prêt : la répartition et les paiements.
    await page.evaluate(() => {
      window.__reponses.etat = { actif: true, payable: true, organise: true, comptePret: true, repartition: { prix: 1500, commission: 150, organisateur: 1350 } };
      window.__reponses.recettes = { comptePret: true, total: 3000, commission: 300, places: [
        { userId: "33333333-3333-4333-8333-333333333333", nom: 'Léa <img src=x onerror="window.__xss=1">', statut: "paye", centimes: 1500 },
        { userId: "44444444-4444-4444-8444-444444444444", nom: "Tom Banc", statut: "rembourse", centimes: 1500 } ] };
      window.__reponses.rembourser_place = { ok: true };
      PassioPaiements._oublierTout();
    });
    await ouvrir(page);
    await expect(bloc(page)).toContainText("Tu reçois 13,50\u00a0€ par place (15\u00a0€ moins 10 % pour PASSIO : 1,50\u00a0€)");
    await bloc(page).getByRole("button", { name: "Voir les paiements" }).click();
    await expect(page.locator("#paiementRecettesTete")).toHaveText("1 place payée · 30\u00a0€ encaissés, dont 3\u00a0€ pour PASSIO");
    // Le nom d'un autre compte est du TEXTE.
    await expect(page.locator("#paiementRecettesListe")).toContainText('Léa <img src=x onerror="window.__xss=1">');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await page.locator("#paiementRecettesListe").getByRole("button", { name: "Rembourser" }).click();
    await expect.poll(async () => (await appels(page, "rembourser_place"))[0]).toEqual(
      { fonction: "paiements", action: "rembourser_place", eventId: EV, userId: "33333333-3333-4333-8333-333333333333" });
    // « Gérer l'activité » porte le bouton « Paiements ».
    await page.evaluate((ev) => { closeModal(); openEventManage(ev); }, EV);
    await expect(page.locator(".ev-gerer-groupe [data-paiement='gestion']")).toHaveText("Paiements");
    // Sans compte : « Activer les paiements » part chez Stripe.
    await page.evaluate(() => {
      closeModal();
      window.__reponses.etat = { actif: true, payable: false, organise: true, comptePret: false, repartition: { prix: 1500, commission: 150, organisateur: 1350 } };
      PassioPaiements._oublierTout();
    });
    await ouvrir(page);
    const depart = page.waitForURL("https://accounts.stripe.com/r/acct_banc#alu_test_banc");
    await bloc(page).getByRole("button", { name: "Activer les paiements" }).click();
    await depart;
  });

  test("⑥ annuler l'activité rembourse tout le monde, lot après lot ; une activité gratuite ne demande rien", async ({ page }) => {
    let lots = 0;
    await banc(page, { organise: true, rsvp: null, reponses: {
      etat: { actif: true, payable: true, organise: true, comptePret: true, repartition: { prix: 1500, commission: 150, organisateur: 1350 } },
    } });
    await page.evaluate(() => {
      let n = 0;
      window.__reponses.rembourser_tous = () => (++n === 1 ? { ok: true, rembourses: 25, echecs: 0, reste: true } : { ok: true, rembourses: 3, echecs: 0, reste: false });
    });
    const r = await page.evaluate((ev) => PassioPaiements.apresAnnulation(ev), EV);
    expect(r).toEqual({ bloque: false });
    lots = (await appels(page, "rembourser_tous")).length;
    expect(lots).toBe(2);
    await expect(page.locator(".toast").last()).toContainText("Les places payées sont remboursées");
    // Un remboursement qui n'aboutit pas : dit, et la suppression est retenue.
    await page.evaluate(() => { window.__reponses.rembourser_tous = { ok: false, rembourses: 1, echecs: 2, reste: false }; });
    expect(await page.evaluate((ev) => PassioPaiements.apresAnnulation(ev), EV)).toEqual({ bloque: true });
    await expect(page.locator(".toast").last()).toContainText("2 remboursements n'ont pas abouti");
    // Gratuite : aucun appel.
    await page.evaluate((ev) => { _findCanonicalEvent(ev).price = 0; window.__appels = []; }, EV);
    expect(await page.evaluate((ev) => PassioPaiements.apresAnnulation(ev), EV)).toEqual({ bloque: false });
    await ouvrir(page);
    await page.waitForTimeout(300);
    expect(await appels(page)).toEqual([]);
    await expect(bloc(page)).toHaveCount(0);
  });

  test("⑦ les coupures : `passio_paiements=\"0\"` et `PASSIO_PAIEMENTS=false` éteignent tout, sans un appel", async ({ page }) => {
    await banc(page, {
      avant: () => { try { localStorage.setItem("passio_paiements", "0"); } catch (e) {} },
      reponses: { etat: { actif: true, payable: true, centimes: 1500, maPlace: null, peutPayer: true } },
    });
    await ouvrir(page);
    await page.evaluate(() => { PassioPaiements.decorer(); });
    await page.waitForTimeout(300);
    expect(await appels(page)).toEqual([]);
    await expect(bloc(page)).toHaveCount(0);
    await page.evaluate(() => { localStorage.removeItem("passio_paiements"); window.PASSIO_PAIEMENTS = false; PassioPaiements.decorer(); });
    await page.waitForTimeout(200);
    expect(await appels(page)).toEqual([]);
    // L'application iPhone n'affiche aucun paiement tant que PASSIO n'encaisse pas (2026-12-22)…
    await page.evaluate(() => { window.PASSIO_PAIEMENTS = undefined; window.PASSIO_IOS = { apple: true }; PassioPaiements.decorer(); });
    await page.waitForTimeout(300);
    await expect(bloc(page)).toHaveCount(0);
    expect(await appels(page)).toEqual([]);
    // … mais une annulation y rembourse toujours : c'est l'écran qui se tait, pas le serveur.
    await page.evaluate((ev) => PassioPaiements.apresAnnulation(ev), EV);
    expect((await appels(page)).map((a) => a.action || (a.body && a.body.action))).toContain("rembourser_tous");
    await page.evaluate(() => { delete window.PASSIO_IOS; });
    await page.evaluate(() => { window.PASSIO_PAIEMENTS = undefined; PassioPaiements.decorer(); });
    await expect(bloc(page).locator("button")).toHaveText("Payer ma place · 15\u00a0€");
  });

  test("⑨ retour de Stripe : adresse nettoyée, fiche rouverte, « payé » dit seulement quand le serveur le dit", async ({ page }) => {
    // Le serveur ne sait pas encore (le webhook arrive juste après) : l'app relit, sans rien affirmer.
    await banc(page, { query: "?paiement=ok&ev=" + EV + "&autre=1", reponses: {
      etat: { actif: true, payable: true, centimes: 1500, maPlace: "en_cours", peutPayer: true },
    } });
    await expect.poll(() => page.url()).not.toContain("paiement=");
    expect(page.url()).toContain("autre=1");
    expect(page.url()).not.toContain("ev=");
    await expect(page.locator("#eventDetailPage .event-detail-info-card")).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await appels(page, "etat")).length).toBeGreaterThan(0);
    expect(await page.evaluate(() => Array.from(document.querySelectorAll(".toast")).some((t) => /place est payée/.test(t.textContent)))).toBe(false);
    await page.evaluate(() => { window.__reponses.etat = { actif: true, payable: true, centimes: 1500, maPlace: "paye", peutPayer: false, remboursable: true }; });
    await expect(page.locator(".toast").filter({ hasText: "Paiement reçu — ta place est payée" })).toBeVisible({ timeout: 15000 });
    await expect(bloc(page)).toHaveAttribute("data-paiement", "payee");
    // Rien n'a été ÉCRIT par le retour : seulement des lectures.
    expect((await appels(page)).every((a) => a.action === "etat")).toBe(true);
  });

  test("⑨ retour de Stripe : paiement abandonné, et inscription d'organisateur terminée ou non", async ({ page }) => {
    await banc(page, { query: "?paiement=annule&ev=" + EV, reponses: { etat: { actif: true, payable: true, centimes: 1500, maPlace: null, peutPayer: true } } });
    await expect(page.locator(".toast").filter({ hasText: "Paiement annulé — ta place n'est pas payée" })).toBeVisible({ timeout: 15000 });
    await expect(bloc(page).locator("button")).toHaveText("Payer ma place · 15\u00a0€");
    expect(page.url()).not.toContain("paiement=");
    await banc(page, { query: "?paiement=compte", organise: true, rsvp: null, reponses: { compte: { existe: true, pret: true, dossier: true, relu: true } } });
    await expect(page.locator(".toast").filter({ hasText: "Paiements activés" })).toBeVisible({ timeout: 15000 });
    await banc(page, { query: "?paiement=compte&reprise=1", organise: true, rsvp: null, reponses: { compte: { existe: true, pret: false, dossier: false, relu: true } } });
    await expect(page.locator(".toast").filter({ hasText: "n'est pas terminée" })).toBeVisible({ timeout: 15000 });
    expect(page.url()).not.toContain("reprise=");
    // Une valeur inconnue n'est pas un retour de Stripe : rien n'est demandé.
    await banc(page, { query: "?paiement=gratuit&ev=" + EV, prix: 0, reponses: {} });
    await page.waitForTimeout(800);
    expect(await appels(page)).toEqual([]);
  });

  test("⑧ la fonction pas encore déployée (404) : rien à l'écran, et l'appareil ne redemande plus", async ({ page }) => {
    await banc(page, { reponses: { etat: { refus: "introuvable", status: 404 } } });
    await ouvrir(page);
    await expect.poll(async () => (await appels(page)).length).toBe(1);
    await expect(bloc(page)).toHaveCount(0);
    await page.evaluate(() => { PassioPaiements._oublierTout(); });
    await ouvrir(page);
    await page.evaluate(() => { PassioPaiements.decorer(); });
    await page.waitForTimeout(300);
    expect((await appels(page)).length).toBe(1);
    expect(Number(await page.evaluate(() => localStorage.getItem("passio_paiements_absente")))).toBeGreaterThan(Date.now());
  });
});
