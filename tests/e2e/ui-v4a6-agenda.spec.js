// Lot UI-4A6 — l'AGENDA des activités : quatrième vue de « Rencontrer », et
// l'agenda de la passion en tête de sa page.
//
// Demandé par Benjamin le 2026-12-04 après le retour d'un testeur (« regrouper
// tous les événements en fonction de leur catégorie sur un planning »), deux
// maquettes validées le même jour.
//
// Ce que cette suite prouve, et rien d'autre :
//   ① la case « Agenda » se pose ENTRE Liste et Carte, et sa vue remplace la
//      liste sans la vider ;
//   ② le planning range les activités RÉELLES par passion, tes passions d'abord,
//      et une case, une ligne ou un jour filtrent la liste dessous ;
//   ③ une case libre de tes passions ouvre le formulaire, JOUR DÉJÀ REMPLI ;
//   ④ AUCUN MOTEUR NEUF : participer passe par `setEventRsvp`, « Toutes / Mes
//      passions » par les setters d'app-07, « Je participe » par `data-irlfilter` ;
//      ④ bis et une réponse, par n'importe quelle porte, REPEINT l'agenda ;
//   ⑤ la vue Mois ; ⑥ Liste, Carte, Filtre et Agenda restent EXCLUSIFS ;
//   ⑦ la page d'une passion peint son agenda, masque l'ancien bouton, et mène à
//      l'agenda complet filtré ; ⑦ bis chaque ouverture repart d'un état neuf et
//      garde le profil d'où l'on vient ;
//   ⑧ un exemple reste un exemple ; ⑨ un titre d'activité reste du TEXTE ;
//   ⑩ les deux coupures rendent l'écran d'avant, à la lettre ;
//   ⑪ aucun débordement de 320 à 430 px, cases du commutateur à 44 px.
const { test, expect } = require("@playwright/test");
const { bootOnboarded, serviceWorkersHorsWebkit } = require("./app-helper");

async function boot(page, opts = {}) {
  if (opts.killLocal) {
    await page.addInitScript((k) => localStorage.setItem(k, "0"), opts.killLocal);
  }
  await bootOnboarded(page, opts.errors || null, 1, {});
  await page.evaluate(() => { window.supaLoadPosts = async () => []; });
}

async function ouvrirIrl(page) {
  await page.evaluate(() => goTo("irl"));
  await page.waitForFunction(() => {
    const el = document.getElementById("screen-irl");
    return el && el.classList.contains("active");
  });
  await page.waitForFunction(() => !!document.getElementById("v4a6Onglet"), null, { timeout: 8000 });
}

async function ouvrirAgenda(page) {
  await page.locator("#v4a6Onglet").click();
  await page.waitForFunction(() => document.documentElement.getAttribute("data-v4a6-vue") === "agenda");
  await page.waitForTimeout(150);
}

// Des activités RÉELLES (identifiants longs : jamais « e<N> »), de J+1 à J+5 —
// jamais aujourd'hui, qu'une exécution tardive trouverait déjà terminée.
// `sansExemples` retire les 36 exemples du seed : la suite mesure SES activités.
function semer(page, { sansExemples = true, titreA = "Jam session acoustique", exemple = false } = {}) {
  return page.evaluate(({ sansExemples, titreA, exemple }) => {
    const mienne = _irlMyPassions()[0];
    const autre = ["cuisine", "danse", "photo", "sport"].find((p) => p !== mienne);
    const j = (n, h, m) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); d.setHours(h, m || 0); return d.getTime(); };
    const ev = (id, title, passion, n, h, m, extra) => Object.assign({
      id, title, passion, emoji: "✨", city: "Annecy", lat: 45.9, lng: 6.12, date: j(n, h, m),
      time: String(h).padStart(2, "0") + ":" + String(m || 0).padStart(2, "0"),
      desc: "", attendees: [], maybes: [], waitlist: [], checkedIn: [], organizerId: "quelqu_un", status: "active",
    }, extra || {});
    if (sansExemples) state.seed.events = state.seed.events.filter((e) => !/^e\d+$/.test(String(e.id)));
    state.seed.events = state.seed.events.concat([
      ev("v4a6_reel_1", titreA, mienne, 1, 18, 30),
      ev("v4a6_reel_2", "Scène ouverte", mienne, 3, 20, 0, { maxAttendees: 12 }),
      ev("v4a6_reel_3", "Atelier du dimanche", autre, 2, 14, 0, { price: 5 }),
    ]);
    // Un EXEMPLE garanti (identifiant `e<N>`, le discriminant d'app-07) : la
    // suite ne dépend pas des dates du seed.
    if (exemple) state.seed.events.push(ev("e990601", "Exemple garanti", autre, 4, 10, 0));
    renderIRL();
    const cle = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
    const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
    return {
      mienne, autre,
      labelMienne: passionById(mienne).label, labelAutre: passionById(autre).label,
      cle1: cle(1), cle2: cle(2), cle3: cle(3), iso2: iso(2),
    };
  }, { sansExemples, titreA, exemple });
}

test.describe("Agenda avec le client HTTP local", () => {
  test.use({ serviceWorkers: "block" });
  test("le planning pagine la semaine et la passion choisies au-delà des soixante premières sorties", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    const date = await page.evaluate(() => {
      state.seed.events = [];
      selectIrlGeoCity("Nîmes", 43.84, 4.36);
      setIrlCityIntent("Nîmes");
      irlPassionFilterSet().clear();
      irlPassionFilterSet().add("photo");
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(15, 0, 0, 0);
      return d.toISOString().replace(".000Z", ".000146");
    });
    const sorties = Array.from({ length: 142 }, (_, i) => ({
      id: "sortie_" + String(i).padStart(3, "0"), date_at: date,
      city: i < 80 ? "Lyon" : "Nîmes", passion_id: i === 141 ? "danse" : "photo",
      title: "Sortie photo " + i, status: "active",
    }));
    const lectures = [];
    let refuserSuite = true;
    await page.route("**/__agenda/rest/v1/**", async route => {
      const url = new URL(route.request().url()), p = url.searchParams;
      if (!url.pathname.endsWith("/events")) return route.fulfill({ json: [] });
      if (p.get("limit") !== "61") return route.fulfill({ json: [] });
      const passion = p.get("passion_id"), ville = p.get("city"), bornes = p.getAll("date_at");
      const curseur = (p.get("or") || "").match(/id\.gt\."([^"]+)"/);
      lectures.push({ passion, ville, bornes, ordre: p.get("order"), curseur: p.get("or") });
      if (curseur && refuserSuite) {
        refuserSuite = false;
        return route.fulfill({ status: 400, json: { code: "TEST", message: "Lecture interrompue" } });
      }
      const parVille = ville && new RegExp(ville.slice("imatch.".length), "i");
      const rows = sorties.filter(s => (!parVille || parVille.test(s.city))
        && (!passion || passion === "in.(" + s.passion_id + ")")
        && bornes.every(b => b.startsWith("gte.") ? (date + "Z") >= b.slice(4) : (date + "Z") < b.slice(3))
        && (!curseur || s.id > curseur[1]));
      return route.fulfill({ json: rows.slice(0, 61) });
    });
    await page.route("**/js/vendor/supabase-js-*", route => route.continue());
    await page.addScriptTag({ url: "/js/vendor/supabase-js-2.116.0.js" });
    await page.evaluate(() => {
      supa = window.supabase.createClient(location.origin + "/__agenda", "cle-test-locale", {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      window.supa = supa;
      window._supaReal = true;
    });
    await ouvrirAgenda(page);
    const agenda = page.locator("#v4a6Agenda");
    await expect(agenda).toContainText("Sortie photo 139");
    await expect(agenda).not.toContainText("Sortie photo 140");
    await agenda.getByRole("button", { name: "Charger la suite des activités" }).click();
    await agenda.getByRole("button", { name: "Réessayer le chargement des activités" }).click();
    await expect(agenda).toContainText("Sortie photo 140");
    await expect(agenda).not.toContainText("Sortie photo 141");
    await expect(agenda.locator('[data-v4a6-act="suite"]')).toHaveCount(0);
    expect(lectures[0].passion).toBe("in.(photo)");
    expect(lectures[0].ville).toMatch(/^imatch\./);
    expect(lectures[0].bornes).toHaveLength(2);
    expect(lectures[0].ordre).toBe("date_at.asc,id.asc");
    expect(lectures[1].curseur).toContain(date);
    expect(lectures[1].curseur).toContain('"sortie_139"');
    expect(lectures[2].curseur).toBe(lectures[1].curseur);
    await agenda.getByRole("button", { name: "7 jours plus tard" }).click();
    await expect(agenda).not.toContainText("Sortie photo 140");
    await expect.poll(() => lectures.length).toBe(4);
    expect(lectures[3].bornes).not.toEqual(lectures[0].bornes);
  });

  test("une réponse tardive de la semaine quittée ne rejoint pas le cache du calendrier", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    await page.evaluate(() => {
      state.seed.events = [];
      window.__agendaPages = [];
      const charger = supaLoadEvents;
      supaLoadEvents = (auteur, id, erreurs, page) => {
        if (!page) return charger(auteur, id, erreurs);
        return new Promise(resolve => window.__agendaPages.push({ page, resolve }));
      };
      window._supaReal = true;
    });
    await ouvrirAgenda(page);
    const agenda = page.locator("#v4a6Agenda");
    await expect(agenda.getByRole("status")).toHaveText("Chargement des activités…");
    await agenda.getByRole("button", { name: "7 jours plus tard" }).click();
    await page.evaluate(() => {
      const [ancienne, nouvelle] = window.__agendaPages;
      const ligne = (p, id) => ({ id, title: id, date: Date.parse(p.page.filtre.debut) + 3600000,
        passion: "photo", status: "active", fromSupabase: true, attendees: [] });
      nouvelle.resolve([ligne(nouvelle, "activite_semaine_suivante")]);
      ancienne.resolve([ligne(ancienne, "reponse_perimee")]);
    });
    await expect(agenda).toContainText("activite_semaine_suivante");
    expect(await page.evaluate(() => state.seed.events.some(e => e.id === "reponse_perimee"))).toBe(false);
  });
});

test.describe("UI-4A6 — l'Agenda des activités", () => {
  test.use({ serviceWorkers: serviceWorkersHorsWebkit });

  test("① la case « Agenda » se pose entre Liste et Carte, et sa vue remplace la liste", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await boot(page, { errors });
    await ouvrirIrl(page);

    const barre = await page.evaluate(() => {
      const b = document.getElementById("v4a3Vue");
      return {
        ordre: [...b.children].map((n) => n.getAttribute("data-v4a3-onglet") || n.id),
        colonnes: getComputedStyle(b).gridTemplateColumns.split(" ").length,
        marqueur: b.hasAttribute("data-v4a6"),
      };
    });
    expect(barre.ordre.slice(0, 3)).toEqual(["liste", "v4a6Onglet", "carte"]);
    expect(barre.marqueur).toBe(true);
    expect(barre.colonnes).toBe(barre.ordre.length);
    await expect(page.locator("#v4a6Onglet")).toHaveText("Agenda");
    await expect(page.locator("#v4a6Onglet")).toHaveAttribute("role", "tab");
    // La case s'habille comme sa voisine non sélectionnée (« Carte ») : même
    // contour, même fond, même hauteur — une case de plus, pas un bouton à part.
    const allure = await page.evaluate(() => {
      const st = (el) => { const c = getComputedStyle(el); return { b: c.borderTopWidth, f: c.backgroundColor, c: c.color, h: Math.round(el.getBoundingClientRect().height) }; };
      return {
        carte: st(document.querySelector('[data-v4a3-onglet="carte"]')),
        agenda: st(document.getElementById("v4a6Onglet")),
      };
    });
    expect(allure.agenda).toEqual(allure.carte);

    // Avant le clic : la vue existe (elle se repeint dès l'ouverture) mais
    // n'est pas montrée, et la liste tient l'écran.
    await expect(page.locator("#v4a6Agenda")).toBeHidden();
    await expect(page.locator("#eventList")).toBeVisible();

    await ouvrirAgenda(page);
    await expect(page.locator("#v4a6Agenda")).toBeVisible();
    await expect(page.locator("#eventList")).toBeHidden();
    await expect(page.locator("#eventList")).toHaveCount(1);       // masquée, jamais retirée
    expect(await page.evaluate(() =>
      [...document.querySelectorAll("#v4a3Vue [role=tab]")].filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.id),
    )).toEqual(["v4a6Onglet"]);
    // Le panneau est rangé entre la barre et la liste.
    expect(await page.evaluate(() => {
      const b = document.getElementById("v4a3Vue"), a = document.getElementById("v4a6Agenda"), l = document.getElementById("eventList");
      return !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(a.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING);
    })).toBe(true);

    expect(errors.js, "exceptions JS").toEqual([]);
    expect(errors.console, "erreurs console").toEqual([]);
  });

  test("② le planning range le réel par passion, tes passions d'abord, et filtre la liste", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    const s = await semer(page);
    await ouvrirAgenda(page);

    // « Tes passions » ouvre la grille, la tienne en tête.
    const grille = await page.evaluate(() => {
      const g = document.querySelector("#v4a6Agenda .v4a6-grille");
      return {
        groupes: [...g.querySelectorAll(".v4a6-grp")].map((n) => n.textContent),
        lignes: [...g.querySelectorAll(".v4a6-ligne")].map((n) => n.getAttribute("data-v4a6-pid")),
      };
    });
    expect(grille.groupes[0]).toBe("Tes passions");
    expect(grille.lignes[0]).toBe(s.mienne);
    expect(grille.lignes).toContain(s.autre);

    // La case de J+1 porte l'heure de l'activité.
    const caseJ1 = page.locator(`.v4a6-case[data-v4a6-pid="${s.mienne}"][data-v4a6-jour="${s.cle1}"]`);
    await expect(caseJ1).toHaveText("18h30");
    await expect(caseJ1).toHaveClass(/is-pleine/);

    // La liste dessous : les trois activités, rangées par passion.
    await expect(page.locator("#v4a6Agenda .v4a6-ev")).toHaveCount(3);

    // Une case filtre la liste — et le ✕ la rend entière.
    await caseJ1.click();
    await expect(page.locator("#v4a6Agenda .v4a6-pastille")).toBeVisible();
    await expect(page.locator("#v4a6Agenda .v4a6-ev")).toHaveCount(1);
    await expect(page.locator("#v4a6Agenda .v4a6-ev-titre")).toHaveText("Jam session acoustique");
    await page.locator('#v4a6Agenda [data-v4a6-act="effacer"]').click();
    await expect(page.locator("#v4a6Agenda .v4a6-ev")).toHaveCount(3);

    // Une ligne filtre sur la passion, un jour sur la date.
    await page.locator(`.v4a6-ligne[data-v4a6-pid="${s.autre}"]`).click();
    await expect(page.locator("#v4a6Agenda .v4a6-ev-titre")).toHaveText(["Atelier du dimanche"]);
    await page.locator(`.v4a6-ligne[data-v4a6-pid="${s.autre}"]`).click();
    await page.locator(`.v4a6-jour[data-v4a6-jour="${s.cle3}"]`).click();
    await expect(page.locator("#v4a6Agenda .v4a6-ev-titre")).toHaveText(["Scène ouverte"]);
  });

  test("③ une case libre de tes passions ouvre le formulaire, jour déjà rempli", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await boot(page, { errors });
    await ouvrirIrl(page);
    const s = await semer(page);
    await ouvrirAgenda(page);

    const libre = page.locator(`.v4a6-case.is-libre[data-v4a6-pid="${s.mienne}"][data-v4a6-jour="${s.cle2}"]`);
    await expect(libre).toHaveCount(1);
    // Une passion qui n'est pas la tienne n'a pas de case libre : on ne propose
    // que dans ses passions.
    await expect(page.locator(`.v4a6-case.is-libre[data-v4a6-pid="${s.autre}"]`)).toHaveCount(0);

    await libre.click();
    await expect(page.locator("#modalContent")).toContainText("Rien de prévu ce jour-là");
    await page.locator('#modalContent [data-v4a6-libre="oui"]').click();
    await expect(page.locator("#evDate")).toHaveValue(s.iso2);
    expect(await page.evaluate(() => (document.getElementById("evPassion") || {}).value)).toBe(s.mienne);

    expect(errors.js, "exceptions JS").toEqual([]);
  });

  test("④ aucun moteur neuf : participer, « Toutes / Mes passions » et « Je participe » passent par app-07", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    const s = await semer(page);
    await page.evaluate(() => {
      window._v4a6Rsvp = [];
      window.setEventRsvp = (id, r) => { window._v4a6Rsvp.push([id, r]); return Promise.resolve(); };
    });
    await ouvrirAgenda(page);

    await page.locator('.v4a6-ev:has-text("Scène ouverte") [data-v4a6-act="participer"]').click();
    expect(await page.evaluate(() => window._v4a6Rsvp)).toEqual([["v4a6_reel_2", "going"]]);

    await page.locator('#v4a6Agenda [data-v4a6-act="miennes"]').click();
    await expect.poll(() => page.evaluate(() => irlPassionsMode())).toBe("miennes");
    await expect(page.locator('#v4a6Agenda [data-v4a6-act="miennes"]')).toHaveAttribute("aria-pressed", "true");
    // Le planning ne garde que tes passions.
    await expect(page.locator(`.v4a6-ligne[data-v4a6-pid="${s.autre}"]`)).toHaveCount(0);

    await page.locator('#v4a6Agenda [data-v4a6-act="toutes"]').click();
    await expect.poll(() => page.evaluate(() => irlPassionsMode())).toBe("toutes");

    await page.locator('#v4a6Agenda [data-irlfilter="joined"]').click();
    await expect(page.locator('#v4a6Agenda [data-irlfilter="joined"]')).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => irlFilters.has("joined"))).toBe(true);
    await page.locator('#v4a6Agenda [data-irlfilter="joined"]').click();
    expect(await page.evaluate(() => irlFilters.has("joined"))).toBe(false);
  });

  test("④ bis une réponse, par n'importe quelle porte, repeint le planning et la ligne", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await boot(page, { errors });
    await page.evaluate(() => { window._supaReal = false; });
    await ouvrirIrl(page);
    const s = await semer(page);
    await ouvrirAgenda(page);

    const ligne = page.locator('#v4a6Agenda .v4a6-ev:has-text("Scène ouverte")');
    const caseJ3 = page.locator(`.v4a6-case[data-v4a6-pid="${s.mienne}"][data-v4a6-jour="${s.cle3}"]`);
    await expect(caseJ3).not.toHaveClass(/is-moi/);

    // Le bouton de la ligne : le VRAI `setEventRsvp`, aucun bouchon.
    await ligne.locator('[data-v4a6-act="participer"]').click();
    await expect.poll(() => page.evaluate(() => myRsvp("v4a6_reel_2"))).toBe("going");
    await expect(ligne).toHaveClass(/is-moi/);
    await expect(ligne.locator('[data-v4a6-act="participer"]')).toHaveCount(0);
    await expect(ligne.locator('[data-v4a6-act="reponse"]')).toBeVisible();
    await expect(caseJ3).toHaveClass(/is-moi/);

    // La feuille à trois états : le moteur ne refait PAS la liste, il réécrit le
    // pied d'une carte (`_patchEventCardJoin`) — c'est l'observation qui repeint.
    await ligne.locator('[data-v4a6-act="reponse"]').click();
    await page.locator('#modalContent .rsvp-option:has-text("Peut-être")').click();
    await expect.poll(() => page.evaluate(() => myRsvp("v4a6_reel_2"))).toBe("maybe");
    await expect(ligne).not.toHaveClass(/is-moi/);
    await expect(ligne.locator('[data-v4a6-act="reponse"]')).toContainText("Peut-être");
    await expect(caseJ3).not.toHaveClass(/is-moi/);

    expect(errors.js, "exceptions JS").toEqual([]);
  });

  test("⑤ la vue Mois montre les passions du jour, et la liste du jour choisi", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    const s = await semer(page);
    await ouvrirAgenda(page);

    await page.locator('#v4a6Agenda [data-v4a6-act="mode"][data-v4a6-val="mois"]').click();
    // Le jour de l'activité est peut-être le mois suivant (fin de mois) : on y va.
    const dansCeMois = await page.locator(`.v4a6-mois-c[data-v4a6-jour="${s.cle3}"]`).count();
    if (!dansCeMois) await page.locator('#v4a6Agenda [data-v4a6-act="suiv"]').click();
    const jour = page.locator(`.v4a6-mois-c[data-v4a6-jour="${s.cle3}"]`);
    await expect(jour).toHaveClass(/is-pleine/);
    await jour.click();
    await expect(page.locator("#v4a6Agenda .v4a6-ev-titre")).toHaveText(["Scène ouverte"]);
  });

  test("⑥ Liste, Carte, Filtre et Agenda restent exclusifs", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    await ouvrirAgenda(page);

    // Filtre referme l'agenda…
    await page.locator("#irlToolsBtn").click();
    await page.waitForFunction(() => document.documentElement.getAttribute("data-v4a5-vue") === "filtres");
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-v4a6-vue"))).toBeNull();
    await expect(page.locator("#v4a6Onglet")).toHaveAttribute("aria-selected", "false");
    await expect(page.locator("#v4a6Agenda")).toBeHidden();

    // …et l'agenda referme Filtre.
    await ouvrirAgenda(page);
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-v4a5-vue"))).toBeNull();
    await expect(page.locator("#irlToolsBtn")).toHaveAttribute("aria-selected", "false");

    // Liste rend la liste, et sa sélection.
    await page.locator('[data-v4a3-onglet="liste"]').click();
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute("data-v4a6-vue"))).toBeNull();
    await expect(page.locator('[data-v4a3-onglet="liste"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#eventList")).toBeVisible();

    // Carte aussi.
    await ouvrirAgenda(page);
    await page.locator('[data-v4a3-onglet="carte"]').click();
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute("data-v4a3-vue"))).toBe("carte");
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-v4a6-vue"))).toBeNull();
    await expect(page.locator('[data-v4a3-onglet="carte"]')).toHaveAttribute("aria-selected", "true");
  });

  test("⑦ la page d'une passion peint son agenda et mène à l'agenda complet", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    // Aucune demande de position, ni pour « Près de <ville> », ni en ouvrant
    // l'agenda complet (la passerelle `seeActivities` n'en demande jamais) :
    // on compte les appels sans jamais y répondre.
    await page.addInitScript(() => {
      window.__geoCalls = 0;
      try {
        const g = navigator.geolocation;
        if (g) Object.defineProperty(g, "getCurrentPosition", { configurable: true, value: function () { window.__geoCalls++; } });
      } catch (e) {}
    });
    await boot(page, { errors });
    await ouvrirIrl(page);
    const s = await semer(page);
    await page.evaluate(() => goTo("feed"));

    await page.evaluate((pid) => openPassionExplorer(pid), s.mienne);
    const hote = page.locator("#pexAgenda");
    await expect(hote).toHaveAttribute("data-v4a6-peint", "1");
    // L'ancien bouton « Voir les activités » cède la place — masqué, pas retiré.
    await expect(page.locator("#modalContent .pex-activites")).toHaveCount(1);
    await expect(page.locator("#modalContent .pex-activites")).toBeHidden();
    await expect(hote.locator(".v4a6-bj")).toHaveCount(14);
    await expect(hote.locator(".v4a6-ev-titre")).toHaveText(["Jam session acoustique", "Scène ouverte"]);
    await expect(hote.locator(".v4a6-pex-titre")).toContainText("2 à venir");

    // Un jour de la bande filtre la liste.
    await hote.locator(`.v4a6-bj[data-v4a6-jour="${s.cle3}"]`).click();
    await expect(hote.locator(".v4a6-ev-titre")).toHaveText(["Scène ouverte"]);

    // « Ouvrir l'agenda complet » : Rencontrer, la vue Agenda, filtrée sur la passion.
    await hote.locator('[data-v4a6-act="pex-complet"]').click();
    await page.waitForFunction(() => document.documentElement.getAttribute("data-v4a6-vue") === "agenda");
    expect(await page.evaluate(() => document.getElementById("modalBackdrop").classList.contains("active"))).toBe(false);
    expect(await page.evaluate(() => document.getElementById("screen-irl").classList.contains("active"))).toBe(true);
    expect(await page.evaluate(() => [...irlPassionFilterSet()])).toEqual([s.mienne]);
    await expect(page.locator("#v4a6Agenda .v4a6-ligne")).toHaveCount(1);
    expect(await page.evaluate(() => window.__geoCalls), "aucune demande de position").toBe(0);
    // Témoin : le compteur est bien branché — le geste explicite, lui, la demande.
    await page.evaluate(() => useMyPositionForIrl());
    expect(await page.evaluate(() => window.__geoCalls), "le compteur est branché").toBe(1);

    expect(errors.js, "exceptions JS").toEqual([]);
    expect(errors.console, "erreurs console").toEqual([]);
  });

  test("⑦ bis chaque ouverture repart d'un état neuf, et « Plus tard » garde le retour au profil", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    const s = await semer(page);
    await page.evaluate(() => goTo("feed"));

    // Un jour choisi à une visite ne filtre pas la suivante.
    await page.evaluate((pid) => openPassionExplorer(pid), s.mienne);
    const hote = page.locator("#pexAgenda");
    await hote.locator(`.v4a6-bj[data-v4a6-jour="${s.cle3}"]`).click();
    await expect(hote.locator(".v4a6-ev-titre")).toHaveText(["Scène ouverte"]);
    await page.evaluate(() => closeModal());
    await page.evaluate((pid) => openPassionExplorer(pid), s.mienne);
    await expect(page.locator("#pexAgenda .v4a6-ev-titre")).toHaveText(["Jam session acoustique", "Scène ouverte"]);

    // Ouverte depuis un profil : « Plus tard » sur un jour libre rouvre la page
    // AVEC son lien de retour (`openModal` n'empile pas : elle a été remplacée).
    await page.evaluate((pid) => openPassionExplorer(pid, "u_retour_test"), s.mienne);
    await expect(page.locator("#modalContent .passion-explorer-retour")).toHaveCount(1);
    await page.locator(`#pexAgenda .v4a6-bj[data-v4a6-act="pex-libre"][data-v4a6-jour="${s.cle2}"]`).click();
    await expect(page.locator("#modalContent")).toContainText("Rien de prévu ce jour-là");
    await page.locator('#modalContent [data-v4a6-libre="non"]').click();
    await expect(page.locator("#pexAgenda")).toHaveAttribute("data-v4a6-peint", "1");
    await expect(page.locator("#modalContent .passion-explorer-retour")).toHaveCount(1);
  });

  test("⑧ un exemple reste un exemple : hachuré, compté à part, sans participation", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    await semer(page, { sansExemples: false, exemple: true });
    await ouvrirAgenda(page);

    expect(await page.evaluate(() => _irlEstExemple({ id: "e990601" }))).toBe(true);
    expect(await page.locator("#v4a6Agenda .v4a6-case.is-exemple").count()).toBeGreaterThan(0);
    // Le compte dit le réel, les exemples à part.
    await expect(page.locator(`#v4a6ListeTete small`)).toContainText("3 activités sur ces 7 jours");
    await expect(page.locator(`#v4a6ListeTete small`)).toContainText("exemple");
    // Une ligne d'exemple n'a pas de bouton de participation.
    const lignesExemple = page.locator("#v4a6Agenda .v4a6-ev:has(.v4a6-etat.is-exemple)");
    expect(await lignesExemple.count()).toBeGreaterThan(0);
    await expect(lignesExemple.locator(".v4a6-go")).toHaveCount(0);
    await expect(page.locator('#v4a6Agenda .v4a6-ev:has-text("Exemple garanti") .v4a6-etat.is-exemple')).toHaveText("Exemple");
  });

  test("⑧ bis première visite COUPÉE : un exemple reste un exemple", async ({ page }) => {
    await boot(page, { killLocal: "passio_first_run_experience_v1" });
    await ouvrirIrl(page);
    await semer(page, { exemple: true });
    await ouvrirAgenda(page);
    const ligne = page.locator('#v4a6Agenda .v4a6-ev:has-text("Exemple garanti")');
    await expect(ligne.locator(".v4a6-etat.is-exemple")).toHaveText("Exemple");
    await expect(ligne.locator(".v4a6-go")).toHaveCount(0);
    await expect(ligne).not.toContainText("participant");
  });

  test("⑨ un titre d'activité reste du TEXTE", async ({ page }) => {
    await boot(page);
    let dialogue = false;
    page.on("dialog", (d) => { dialogue = true; d.dismiss(); });
    await ouvrirIrl(page);
    await semer(page, { titreA: '<img src=x onerror="window._v4a6Xss=1">Jam' });
    await ouvrirAgenda(page);
    await page.waitForTimeout(300);
    expect(await page.locator("#v4a6Agenda img").count()).toBe(0);
    expect(await page.evaluate(() => window._v4a6Xss)).toBeUndefined();
    expect(dialogue).toBe(false);
    await expect(page.locator("#v4a6Agenda .v4a6-ev-titre").first()).toContainText("<img");
  });

  test("⑩ kill switch local : l'écran d'avant, à la lettre", async ({ page }) => {
    const errors = { js: [], console: [], network: [] };
    await boot(page, { errors, killLocal: "passio_ui_4a6" });
    await page.evaluate(() => goTo("irl"));
    await page.waitForFunction(() => document.getElementById("screen-irl").classList.contains("active"));
    await page.waitForFunction(() => !!document.getElementById("v4a3Vue"));
    await page.waitForTimeout(400);

    await expect(page.locator("#v4a6Onglet")).toHaveCount(0);
    await expect(page.locator("#v4a6Agenda")).toHaveCount(0);
    const b = await page.evaluate(() => {
      const el = document.getElementById("v4a3Vue");
      return { marqueur: el.hasAttribute("data-v4a6"), enfants: el.children.length, racine: document.documentElement.classList.contains("passio-ui-4a6") };
    });
    expect(b).toEqual({ marqueur: false, enfants: 3, racine: false });
    await expect(page.locator("#eventList")).toBeVisible();

    // La page passion garde son bouton « Voir les activités ».
    const pid = await page.evaluate(() => _irlMyPassions()[0]);
    await page.evaluate((p) => openPassionExplorer(p), pid);
    await expect(page.locator("#pexAgenda")).toHaveCount(1);
    expect(await page.evaluate(() => document.getElementById("pexAgenda").innerHTML)).toBe("");
    await expect(page.locator("#pexAgenda")).not.toHaveAttribute("data-v4a6-peint", "1");
    await expect(page.locator("#modalContent .pex-activites")).toBeVisible();

    expect(errors.js, "exceptions JS").toEqual([]);
  });

  test("⑩ bis coupure en cours de session : la Liste revient, sélection comprise", async ({ page }) => {
    await boot(page);
    await ouvrirIrl(page);
    await ouvrirAgenda(page);

    await page.evaluate(() => { window.PASSIO_UI_4A6 = false; PassioUIV4A6.apply(); });
    await expect(page.locator("#v4a6Onglet")).toHaveCount(0);
    await expect(page.locator("#v4a6Agenda")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-v4a6-vue"))).toBeNull();
    await expect(page.locator("#eventList")).toBeVisible();
    await expect(page.locator('[data-v4a3-onglet="liste"]')).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => document.getElementById("v4a3Vue").hasAttribute("data-v4a6"))).toBe(false);
  });

  for (const largeur of [320, 390, 430]) {
    test(`⑪ ${largeur} px : aucun débordement, cases du commutateur à 44 px`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 844 });
      await boot(page);
      await ouvrirIrl(page);
      await semer(page);
      await ouvrirAgenda(page);

      const m = await page.evaluate(() => {
        const doc = document.documentElement, a = document.getElementById("v4a6Agenda");
        const onglets = [...document.querySelectorAll("#v4a3Vue [role=tab], #v4a3Vue #irlToolsBtn")];
        const tronques = [...a.querySelectorAll(".v4a6-ligne-t, .v4a6-case")]
          .filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className);
        return {
          page: doc.scrollWidth <= doc.clientWidth + 1,
          vue: a.scrollWidth <= a.clientWidth + 1,
          barre: (() => { const b = document.getElementById("v4a3Vue"); return b.scrollWidth <= b.clientWidth + 1; })(),
          hauteurMin: Math.min(...onglets.map((o) => o.getBoundingClientRect().height)),
          tronques,
        };
      });
      expect(m.page, "la page déborde").toBe(true);
      expect(m.vue, "l'agenda déborde").toBe(true);
      expect(m.barre, "le commutateur déborde").toBe(true);
      expect(m.hauteurMin).toBeGreaterThanOrEqual(44);
      expect(m.tronques, "un libellé ou une heure déborde de sa case").toEqual([]);
    });
  }
});
