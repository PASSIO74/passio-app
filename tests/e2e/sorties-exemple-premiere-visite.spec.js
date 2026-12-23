const { test, expect } = require("@playwright/test");
const { bootVisiteur } = require("./first-run-helper");

async function ouvrirSorties(page, autres = []) {
  await bootVisiteur(page, { sansBienvenue: true });
  await page.evaluate((autres) => {
    goTo("irl");
    clearAllIrlFilters();
    const exemple = {
      ...state.seed.events[0], id: "e1", title: "Atelier aquarelle", passion: "art",
      date: Date.now() + 3 * 86400000, endAt: null, status: "active"
    };
    state.seed.events = [exemple, ...autres.map(ev => ({
      ...exemple, ...ev, date: Date.now() + (ev.jours ?? 3) * 86400000
    }))];
    state.userEvents = [];
    renderIRL();

    // Le SDK et le réseau sont coupés par bootVisiteur. Seule la réponse du
    // catalogue est pilotée ici, via le véritable chargeur de l'application.
    const from = supa.from.bind(supa);
    supa.from = table => {
      if (table !== "events") return from(table);
      const q = { select: () => q, order: () => q, gte: () => q, lt: () => q, limit: () => window.reponseCatalogue };
      return q;
    };
    window._supaReal = true;
  }, autres);
}

async function lireCatalogue(page, reponse) {
  await page.evaluate(async reponse => {
    window.reponseCatalogue = Promise.resolve(reponse);
    await rafraichirEvenements(true);
  }, reponse);
}

// L'avis de la panne reste visible pendant une autre lecture (par exemple
// celle du démarrage différé). Seule cette lecture est retenue par le banc.
async function lectureSousAvis(page) {
  await ouvrirSorties(page);
  await lireCatalogue(page, { data: null, error: { message: "Lecture indisponible" } });
  const bouton = page.locator("#irlAvisLecture").getByRole("button", { name: "Réessayer" });
  await expect(bouton).toBeVisible();
  await page.evaluate(() => {
    const charger = window.supaLoadEvents;
    window.lecturesCatalogue = 0;
    window.supaLoadEvents = (...args) => {
      const retour = charger(...args);
      if (args[0] === null && args[1] === null && args[2] === true) {
        window.lecturesCatalogue++;
        window.retourCatalogue = retour;
        // Pour éprouver aussi la garde de l'appelant, pouvoir retenir une
        // liste complète APRÈS les contrôles de session du chargeur.
        return retour.then(async sorties => {
          if (window.avantFusion) await window.avantFusion;
          return sorties;
        });
      }
      return retour;
    };
    window.reponseCatalogue = new Promise(res => { window.terminerCatalogue = res; });
    window.lectureEnCours = rafraichirEvenements(true);
  });
  return bouton;
}

test("Réessayer pendant la lecture du catalogue ne perd pas le clic et regroupe les appuis", async ({ page }) => {
  const bouton = await lectureSousAvis(page);
  await bouton.click();
  await bouton.click();
  expect(await page.evaluate(() => window.lecturesCatalogue)).toBe(1);
  await page.evaluate(() => {
    window.reponseCatalogue = Promise.resolve({ data: [], error: null });
    window.terminerCatalogue({ data: null, error: { message: "Panne en cours" } });
    return window.lectureEnCours;
  });
  await expect(page.locator("#irlAvisLecture")).toHaveCount(0);
  expect(await page.evaluate(() => window.lecturesCatalogue)).toBe(2);
});

test("en panne persistante, Réessayer s'arrête après la relance et laisse l'avis visible", async ({ page }) => {
  const bouton = await lectureSousAvis(page);
  await bouton.click();
  await bouton.click();
  await page.evaluate(() => {
    window.reponseCatalogue = new Promise(res => { window.terminerRelance = res; });
    window.terminerCatalogue({ data: null, error: { message: "Panne en cours" } });
    return window.lectureEnCours;
  });
  expect(await page.evaluate(() => window.lecturesCatalogue)).toBe(2);
  await page.evaluate(() => {
    // Une troisième lecture, indue, réussirait et ferait disparaître l'avis.
    window.reponseCatalogue = Promise.resolve({ data: [], error: null });
    window.terminerRelance({ data: null, error: { message: "Toujours en panne" } });
  });
  await page.waitForFunction(() => !_evenementsLectureEnVol);
  expect(await page.evaluate(() => window.lecturesCatalogue)).toBe(2);
  await expect(bouton).toBeVisible();
});

test("la déconnexion retire l'avis du compte sans attendre le rechargement", async ({ page }) => {
  await ouvrirSorties(page);
  await page.evaluate(() => { MY_UID = "aaaaaaaa-0000-4000-8000-000000000031"; });
  await lireCatalogue(page, { data: null, error: { message: "Catalogue indisponible" } });
  await expect(page.locator("#irlAvisLecture")).toBeVisible();
  const apres = await page.evaluate(async () => {
    const compte = MY_UID, session = passioParticipation();
    await purgeAccountScopedData();
    // Revenir au même identifiant sans créer de session ici. Seule la purge
    // réelle a pu invalider la précédente pendant l'absence du compte.
    const apresPurge = MY_UID;
    MY_UID = compte;
    const active = session.actuelle();
    MY_UID = apresPurge;
    return { active, avis: !!document.querySelector("#irlAvisLecture") };
  });
  expect(apres).toEqual({ active: false, avis: false });
});

for (const cas of [
  { nom: "succès sans changement", succes: true },
  { nom: "appel forcé sans clic", sansClic: true },
  { nom: "départ de l'écran", quitter: true },
  { nom: "changement de compte", autreCompte: true },
  { nom: "remplacement de la session", allerRetour: true },
  { nom: "retour tardif de l'ancienne session", allerRetour: true, sortieTardive: true },
]) {
  test("aucune relecture inutile du catalogue après " + cas.nom, async ({ page }) => {
    const bouton = await lectureSousAvis(page);
    if (cas.sansClic) await page.evaluate(() => rafraichirEvenements(true));
    else await bouton.click();
    await page.evaluate(async cas => {
      if (cas.quitter) goTo("feed");
      window.reponseCatalogue = Promise.resolve({ data: [], error: null });
      if (cas.sortieTardive) {
        window.avantFusion = new Promise(res => { window.livrerCatalogue = res; });
        window.terminerCatalogue({ data: [{ id: "ev-ancienne-session", title: "Atelier",
          date_at: new Date(Date.now() + 86400000).toISOString() }], error: null });
        await window.retourCatalogue;
      }
      if (cas.autreCompte || cas.allerRetour) {
        const precedent = MY_UID;
        MY_UID = "autre_compte";
        passioParticipation();
        if (cas.allerRetour) {
          MY_UID = precedent;
          passioParticipation();
        }
      }
      if (cas.sortieTardive) window.livrerCatalogue();
      else if (cas.succes) window.terminerCatalogue({ data: [], error: null });
      else window.terminerCatalogue({ data: null, error: { message: "Panne en cours" } });
      await window.lectureEnCours;
    }, cas);
    expect(await page.evaluate(() => window.lecturesCatalogue)).toBe(1);
    if (cas.sansClic) await expect(bouton).toBeVisible();
    else if (!cas.quitter) await expect(page.locator("#irlAvisLecture")).toHaveCount(0);
    if (cas.sortieTardive) {
      expect(await page.evaluate(async () => (await window.retourCatalogue).map(ev => ev.id))).toEqual(["ev-ancienne-session"]);
      expect(await page.evaluate(() => state.seed.events.some(ev => ev.id === "ev-ancienne-session"))).toBe(false);
      expect(await page.evaluate(() => lectureListeSortiesConfirmee())).toBe(false);
    }
  });
}

test("la recherche qui ne garde que des exemples peut révéler une vraie sortie", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ouvrirSorties(page, [{ id: "sortie_locale", title: "Balade du dimanche" }]);
  await lireCatalogue(page, { data: [], error: null });
  const avis = page.locator("#irlAvisExemples");
  await expect(avis).toHaveCount(0);
  await page.locator("#v4a0Search").fill("aquarelle");
  await expect(avis).toBeVisible();
  await expect(avis.getByRole("button")).toHaveCount(1);
  await expect(page.locator("#eventList > :first-child")).toHaveAttribute("id", "irlAvisExemples");
  await avis.getByRole("button", { name: "Voir les autres sorties" }).click();
  await expect(page.locator("#v4a0Search")).toHaveValue("");
  await expect(page.locator("#eventList .event-card").first()).toHaveAttribute("data-evid", "sortie_locale");
  await expect(avis).toHaveCount(0);
});

test("seule une lecture réussie présente les exemples et la proposition passe par le compte invité", async ({ page, context }) => {
  await ouvrirSorties(page, [{ id: "passee", title: "Ancienne balade", jours: -3 }]);
  const avis = page.locator("#irlAvisExemples");
  await expect(page.locator('#eventList [data-evid="e1"]')).toBeVisible();
  await expect(avis).toHaveCount(0);
  await page.evaluate(() => {
    window.reponseCatalogue = new Promise(res => { window.terminerCatalogue = res; });
    window.lectureEnCours = rafraichirEvenements(true);
  });
  await expect(avis).toHaveCount(0);
  await page.evaluate(() => {
    window.terminerCatalogue({ data: [], error: null });
    return window.lectureEnCours;
  });
  await expect(avis).toBeVisible();
  await lireCatalogue(page, { data: null, error: { message: "Lecture indisponible" } });
  await expect(avis).toHaveCount(0);
  await lireCatalogue(page, { data: [], error: null });
  await expect(avis.getByRole("button")).toHaveCount(1);
  await avis.getByRole("button", { name: "Proposer une sortie" }).click();
  await expect(page.locator(".fr-gate-title")).toHaveText("Crée ton compte pour proposer une activité");
  await page.getByRole("button", { name: "Continuer à explorer" }).click();
  await page.evaluate(() => {
    window.reponseCatalogue = new Promise(res => { window.terminerCatalogue = res; });
    window.lectureEnCours = rafraichirEvenements(true);
  });
  await context.setOffline(true);
  await expect(avis).toHaveCount(0);
  await context.setOffline(false);
  await page.evaluate(() => {
    window.reponseCatalogue = Promise.resolve({ data: [], error: null });
    window.terminerCatalogue({ data: null, error: { message: "Connexion interrompue" } });
    return window.lectureEnCours;
  });
  await expect(avis).toBeVisible();
});
