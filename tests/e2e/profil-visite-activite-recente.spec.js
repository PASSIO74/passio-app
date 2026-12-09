// Profil visité — une activité publiée APRÈS l'ouverture de l'app apparaît
// dans l'onglet « Activité » (signalement du 2026-10-23 : « Jerem a créé une
// activité mais elle n'apparaît pas sur son profil dans Activité »).
//
// Cause : `supaLoadEvents()` ne tournait qu'au démarrage, et l'onglet
// « Activité » d'un profil visité ne lisait que ce cache. Romain et Ben, abonnés
// de Jerem, avaient l'app ouverte avant sa publication : l'activité existait
// en base, et chez Jerem, mais pas chez eux tant qu'ils ne relançaient pas.
// Désormais l'ouverture du profil recharge les activités DE CE COMPTE.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

// Le démarrage relit les activités 2 s après `supaInit` (app-08, chargement
// différé). Les faux serveurs ci-dessous ne doivent compter QUE les lectures
// du geste testé : on laisse donc passer celle-là avant de les poser.
async function apresChargementDiffere(page) {
  await page.waitForTimeout(2500);
}

test.describe("Profil visité — activité publiée après le démarrage", () => {
  test.use({ serviceWorkers: "block" });

  test("l'onglet Activité montre l'activité chargée à l'ouverture du profil", async ({ page }) => {
    await bootOnboarded(page);
    await apresChargementDiffere(page);
    const absenteAvant = await page.evaluate(() => {
      window._appelsEvenements = [];
      // `u_lea` est du contenu de démonstration : le profil se résout en local.
      // Le serveur est simulé — aucune requête ne part.
      window._supaReal = true;
      window.supaLoadPosts = async () => [];
      window.supaLoadEvents = async (authorId) => {
        window._appelsEvenements.push(authorId);
        return [{
          id: "ev_publiee_apres_boot", authorId: "u_lea", organizerId: "u_lea",
          title: "Via ferrata tardive", passion: "outdoor-via-ferrata",
          city: "Sixt-Fer-à-Cheval", date: Date.now() + 3 * 86400000,
          attendees: [], maybes: [], waitlist: [], checkedIn: [], status: "active",
        }];
      };
      return !allEvents().some((e) => e.id === "ev_publiee_apres_boot");
    });
    expect(absenteAvant).toBe(true);

    await page.evaluate(() => openUserProfile("u_lea"));
    await expect(page.locator(".modal.modal-fullscreen")).toBeVisible();
    await page.locator('#visitedSections [data-v9-vtab="activite"]').click();
    await expect(page.locator("#visitedEvents")).toContainText("Via ferrata tardive");
    // La lecture est CIBLÉE sur le compte visité, pas la liste globale.
    expect(await page.evaluate(() => window._appelsEvenements)).toEqual(["u_lea"]);
  });

  test("un identifiant qui casserait le filtre PostgREST est refusé sans requête", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(async () => ({
      virgule: await supaLoadEvents("x,author_id.neq.y"),
      parenthese: await supaLoadEvents("x)"),
    }));
    expect(r.virgule).toEqual([]);
    expect(r.parenthese).toEqual([]);
  });

  test("une sortie privée hors passion apparaît pour son auteur et sur invitation, même avant réponse", async ({ page }) => {
    await bootOnboarded(page);
    await apresChargementDiffere(page);
    await page.evaluate(() => {
      MY_UID = "10000000-0000-4000-8000-000000000001";
      state.user.profilePassionIds = [state.user.profiles[0].id];
      const base = { passion: "passion-absente", date: Date.now() + 60000, visibilite: "privee" };
      state.userEvents = [{ ...base, id: "ev_organise", organizerId: MY_UID, title: "Sortie organisée" }];
      const invitation = { ...base, id: "ev_invite", organizerId: "u_lea", title: "Sortie sur invitation" };
      const publique = { ...invitation, visibilite: "publique", id: "ev_publique" };
      state.seed.events = [invitation, publique];
      state.user.eventRsvp = { ev_publique: "going" };
      window._supaReal = true;
      window.supaLoadEvents = async (a, id, erreur, agenda, privees) => privees ? [invitation] : [];
      goTo("profiles");
    });
    await page.locator('[data-v7-tab="activites"]').click();
    const liste = page.locator("#profileEvents");
    await expect(liste.locator('[data-profile-event="ev_organise"]')).toContainText("Tu organises");
    await expect(liste.locator('[data-profile-event="ev_invite"]')).toContainText("Sur invitation");
    await expect(liste.locator('[data-profile-event="ev_publique"]')).toHaveCount(0);
    // L'événement reste en cache après retrait : il faut une lecture autorisée.
    await page.evaluate(() => { window.supaLoadEvents = async () => []; });
    await page.locator('[data-v7-tab="publications"]').click();
    await page.locator('[data-v7-tab="activites"]').click();
    await expect(liste.locator('[data-profile-event="ev_invite"]')).toHaveCount(0);
  });

  test("profil visité filtré : seule une lecture autorisée affiche la sortie privée", async ({ page }) => {
    await bootOnboarded(page);
    await apresChargementDiffere(page);
    await page.evaluate(() => {
      const ev = { id: "ev_privee", title: "Sortie confidentielle", organizerId: "u_lea",
        passion: "passion-absente", visibilite: "privee", date: Date.now() + 60000 };
      state.seed.events = [ev, { ...ev, id: "ev_ancienne_publique", title: "Ancienne copie publique",
        passion: "musique", fromSupabase: true, visibilite: "publique" }];
      window._supaReal = true;
      window.supaLoadPosts = async () => [];
      window.supaLoadEvents = async () => [ev];
    });
    await page.evaluate(() => openUserProfile("u_lea"));
    await page.evaluate(() => { window._visited.passionSel.add("musique"); switchVisitedSection("activite"); });
    await expect(page.locator("#visitedEvents")).toContainText("Sortie confidentielle");
    await expect(page.locator("#visitedEvents")).not.toContainText("Ancienne copie publique");
    await page.evaluate(async () => {
      window.supaLoadEvents = async () => [];
      await openUserProfile("u_lea");
      switchVisitedSection("activite");
    });
    await expect(page.locator("#visitedEvents")).not.toContainText("Sortie confidentielle");
    await expect(page.locator("#visitedEvents")).not.toContainText("Ancienne copie publique");
  });

  test("une sortie à venir reste sur le profil après 60 créations plus récentes déjà passées", async ({ page }) => {
    await bootOnboarded(page);
    await apresChargementDiffere(page);
    const jour = 86400000, maintenant = Date.now();
    const date = decalage => new Date(maintenant + decalage * jour).toISOString();
    const prochaine = { id: "sortie_prevue", author_id: "u_lea", visibilite: "privee",
      title: "Sortie prévue de longue date", created_at: date(-100), date_at: date(20) };
    const lignes = [prochaine, ...Array.from({ length: 60 }, (_, i) => ({
      ...prochaine, id: "ancienne_" + i, title: "Sortie passée", created_at: date(-30), date_at: date(-1 - i),
    }))];
    const auteurs = [];
    await page.route("**/__profil/rest/v1/**", route => {
      const url = new URL(route.request().url()), p = url.searchParams;
      if (!url.pathname.endsWith("/events")) return route.fulfill({ json: [] });
      auteurs.push(p.get("or"));
      const ordre = p.get("order").split(",")[0].split(".");
      const resultats = lignes.filter(e => p.getAll("date_at").every(borne =>
        borne.startsWith("gte.") ? e.date_at >= borne.slice(4) : e.date_at < borne.slice(3)));
      resultats.sort((a, b) => a[ordre[0]].localeCompare(b[ordre[0]]) * (ordre[1] === "asc" ? 1 : -1));
      return route.fulfill({ json: resultats.slice(0, Number(p.get("limit"))) });
    });
    await page.route("**/js/vendor/supabase-js-*", route => route.continue());
    await page.addScriptTag({ url: "/js/vendor/supabase-js-2.116.0.js" });
    await page.evaluate(() => {
      supa = window.supabase.createClient(location.origin + "/__profil", "cle-test-locale", {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      window._supaReal = true;
      window.supaLoadPosts = async () => [];
      return openUserProfile("u_lea");
    });
    await page.locator('#visitedSections [data-v9-vtab="activite"]').click();
    await expect(page.locator("#visitedEvents")).toContainText("Sortie prévue de longue date");
    expect(auteurs).toEqual(Array(2).fill("(author_id.eq.u_lea,organizer_id.eq.u_lea)"));
  });
});

// « Rencontrer » — même défaut, autre écran (2026-10-24) : les activités
// n'étaient lues qu'au démarrage. L'entrée sur l'écran les relit désormais, au
// plus une fois par minute (ce n'est pas un polling).
test.describe("Rencontrer — activité publiée après le démarrage", () => {
  test("l'entrée sur l'écran relit les activités, une seule fois par minute", async ({ page }) => {
    await bootOnboarded(page);
    await apresChargementDiffere(page);
    await page.evaluate(() => {
      window._appelsEvenements = 0;
      window._supaReal = true;
      // La lecture du démarrage vient d'armer la minute de répit : on la
      // lève pour mesurer l'ENTRÉE sur l'écran, et elle seule.
      _evenementsLusA = 0;
      window.supaLoadEvents = async () => {
        window._appelsEvenements++;
        return [{
          id: "ev_rencontrer_apres_boot", authorId: "u_lea", organizerId: "u_lea",
          title: "Sortie publiée en cours de session", passion: "musique",
          // Dans l'heure : à J+2, la carte passait derrière les exemples datés
          // des jours suivants et sortait de la liste affichée (13ᵉ sur 36,
          // mesuré le dimanche 01/11) — le test dépendait du jour de la semaine.
          city: "Annecy", lat: 45.8992, lng: 6.1294, date: Date.now() + 3600000,
          attendees: ["u_lea"], maybes: [], waitlist: [], checkedIn: [], status: "active",
        }];
      };
    });
    await page.evaluate(() => goTo("irl"));
    await expect.poll(() => page.evaluate(() => allEvents().some((e) => e.id === "ev_rencontrer_apres_boot"))).toBe(true);
    await expect(page.locator("#screen-irl")).toContainText("Sortie publiée en cours de session");

    // Aller-retour immédiat : pas de seconde lecture avant la minute.
    await page.evaluate(() => { goTo("feed"); goTo("irl"); });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window._appelsEvenements)).toBe(1);
  });

  test("une relecture identique ne repeint pas l'écran", async ({ page }) => {
    await bootOnboarded(page);
    const r = await page.evaluate(() => {
      const ev = { id: "ev_sig", title: "Identique", date: Date.now() + 86400000, status: "active", attendees: [] };
      return {
        premiere: fusionnerEvenementsServeur([ev]),
        seconde: fusionnerEvenementsServeur([Object.assign({}, ev)]),
        inscrit: fusionnerEvenementsServeur([Object.assign({}, ev, { attendees: ["u_x"] })]),
      };
    });
    expect(r).toEqual({ premiere: true, seconde: false, inscrit: true });
  });
});
