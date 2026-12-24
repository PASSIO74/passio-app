// LE ROBOT VISITEUR, ÉPROUVÉ CONTRE L'APPLICATION (2026-12-23).
//
// `scripts/robot-visiteur.mjs` rejoue le parcours d'un visiteur sans compte
// contre le site servi, et c'est lui qui fait rougir le pilotage quand ce
// parcours casse. Un robot qui se trompe coûte dans les deux sens : muet, il
// laisse un visiteur devant une page cassée ; bavard, il n'est plus lu. Cette
// suite lui fait jouer son parcours contre l'application locale, base routée :
//   · le parcours passe quand l'application va bien, base vide comme base garnie ;
//   · chaque panne qu'on lui INJECTE fait échouer l'étape qui la porte, elle
//     seule, avec le bon motif — le bouton qui meurt au SECOND toucher (le défaut
//     du 22/11), le geste inerte, la lecture en 5xx ou REFUSÉE, le fil qui ne
//     montre que des exemples alors que la base sert des publications, la base qui
//     ne sert plus rien à un visiteur, la page qui ne répond pas ;
//   · le CONTENU d'un membre ne le fait pas rougir (⑱) : une photo sans légende,
//     un texte qui n'est qu'une mention, une image que le stockage ne sert plus.
// Et le robot n'écrit rien : ni la télémétrie de la page, ni la remontée de ses
// erreurs (①, ⑨ et ⑲).
// Le robot navigue lui-même (un appareil vierge, sans état posé) : l'isolation
// est posée ici, avant lui — `sansDonneesDistantes`, puis les routes du cas.
// « Où toucher ? » (`reperer`) est éprouvé à part, branche par branche, sur un
// balisage fabriqué : tests/e2e/robot-visiteur-reperer.spec.js.
const { test, expect } = require("@playwright/test");
const { sansDonneesDistantes } = require("./app-helper");

const robot = () => import("../../scripts/robot-visiteur.mjs");
const vocabulaire = () => import("../../scripts/lib/robot-visiteur-etapes.mjs");

// Des délais courts pour les cas de panne : on attend un ÉCHEC, autant ne pas l'attendre longtemps.
const COURTS = { page: 30000, demarrage: 25000, element: 8000, reel: 3000, geste: 3000, repos: 200 };

const AUTEUR = "11111111-2222-4333-8444-555555555555";
const il_y_a = (minutes) => new Date(Date.now() - minutes * 60000).toISOString().replace("Z", "");
const ligne = (id, minutes, texte) => ({
  id, author_id: AUTEUR, passion_id: "musique", mood: "creation", content: texte, media_url: null,
  created_at: il_y_a(minutes), edited_at: null, is_reel: false, overlays: null, vlog: null,
  shared_from_post_id: null, shared_data: null, event_id: null,
  profiles: { username: "Camille Robert", emoji: "🎸", color: "#7c3aed", avatar_url: null, is_private: false },
});
const PUBLICATIONS = [
  ligne("pr-robot-1", 30, "Répétition du jeudi : le pont du morceau est enfin calé."),
  ligne("pr-robot-2", 90, "Qui vient écouter la maquette samedi ?"),
];
const json = (route, corps, status = 200) => route.fulfill({
  status, contentType: "application/json; charset=utf-8",
  headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", "content-range": Array.isArray(corps) ? `0-${Math.max(0, corps.length - 1)}/${corps.length}` : "*/0" },
  body: JSON.stringify(corps),
});

/** La base sert des publications et le profil de leur auteur. `feuilleter(url)` peut répondre à la place. */
async function baseGarnie(page, feuilleter) {
  await page.route(/\/rest\/v1\/posts\?/, (route) => {
    const req = route.request();
    if (req.method() !== "GET") return route.fallback();
    const url = new URL(req.url());
    const autre = feuilleter && feuilleter(url, route);
    if (autre) return autre;
    const select = url.searchParams.get("select") || "";
    if (select === "id") return json(route, PUBLICATIONS.slice(0, 1).map((p) => ({ id: p.id })));
    if (!/author_id/.test(select) || !/content/.test(select)) return route.fallback();
    if ((url.searchParams.get("author_id") || "").startsWith("eq.") && !url.searchParams.get("author_id").includes(AUTEUR)) return json(route, []);
    return json(route, PUBLICATIONS);
  });
  await page.route(/\/rest\/v1\/profiles\?/, (route) => {
    const req = route.request();
    if (req.method() !== "GET" || !req.url().includes(AUTEUR)) return route.fallback();
    return json(route, [{ id: AUTEUR, username: "Camille Robert", emoji: "🎸", color: "#7c3aed", avatar_url: null, bio: "Guitare et maquettes.", is_private: false, passion_id: "musique", passions: [] }]);
  });
}

async function jouer(page, baseURL, options = {}) {
  const { parcourir } = await robot();
  const { verdictRobot } = await vocabulaire();
  const r = await parcourir(page, { url: baseURL + (options.chemin || "/index.html"), ...(options.delais ? { delais: options.delais } : {}), ...(options.exigerPublications ? { exigerPublications: true } : {}), ...(options.journal ? { journal: options.journal } : {}) });
  const compteRendu = { version: 1, etapes: [{ id: "robot", ok: true, motif: null }, ...r.etapes], notes: r.notes, mesures: r.mesures };
  return { ...r, verdict: verdictRobot(compteRendu), parId: Object.fromEntries(r.etapes.map((e) => [e.id, e])) };
}

test.describe("le robot visiteur", () => {
  test.describe.configure({ timeout: 150000 });

  test("① base vide : le parcours passe sur les exemples, le robot le NOTE au lieu de crier — et il ne laisse RIEN derrière lui", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const ecritures = ecrituresVersLaBase(page);
    const r = await jouer(page, baseURL);
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    expect(r.verdict.ok).toBe(true);
    expect(r.etapes.map((e) => e.id)).toEqual(["demarrage", "fil", "publication", "profil", "inscription", "rencontrer", "navigation"]);
    expect(r.notes).toContain("base_sans_publication");
    expect(r.mesures.publicationsReelles).toBe(0);
    expect(r.mesures.activites).toBeGreaterThan(0);
    expect(r.mesures.erreursPage).toBe(0);
    // Prémisse : ce navigateur s'annonce bien comme un robot (hors audience).
    expect(r.notes).not.toContain("non_robot");
    // Et il a fini là où un visiteur finit : dans le fil, sans fenêtre ouverte.
    expect(await page.locator("#screen-feed.active").count()).toBe(1);
    expect(await page.locator("#modalBackdrop.active").count()).toBe(0);
    // LECTURE SEULE, mesurée des deux côtés : l'état de l'appareil (deux « Répondre » touchés, aucun
    // enregistré ; pas de compte, personne de suivi) et le réseau (aucune écriture vers la base).
    const traces = await page.evaluate(() => ({ aimes: (state.user.likedPosts || []).length, compte: state.onboarded === true, suivis: (state.user.following || []).length }));
    expect(traces).toEqual({ aimes: 0, compte: false, suivis: 0 });
    expect(ecritures).toEqual([]);
  });

  test("② base garnie : le fil montre les VRAIES publications, et c'est leur auteur que le robot ouvre", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await baseGarnie(page);
    const profils = [];
    // La lecture de LA fiche (`id=eq.<auteur>`) : celle que fait l'ouverture d'un profil, pas les lectures groupées du fil.
    page.on("request", (q) => { if (q.method() === "GET" && /\/rest\/v1\/profiles\?/.test(q.url()) && q.url().includes("id=eq." + AUTEUR)) profils.push(q.url()); });
    const r = await jouer(page, baseURL);
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    expect(r.verdict.ok).toBe(true);
    expect(r.mesures.publicationsReelles).toBe(2);
    expect(r.notes).not.toContain("base_sans_publication");
    // Le profil ouvert (deux fois) est celui de l'auteur réel : sa fiche a été demandée à la base.
    expect(profils.length).toBeGreaterThan(0);
  });

  // ── Les pannes INJECTÉES : chacune doit faire échouer SON étape, avec SON motif ──────────────
  const causes = (r) => r.verdict.causes;
  const autresOk = (r, sauf) => r.etapes.filter((e) => !sauf.includes(e.id) && !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`);

  test("③ le défaut du 22/11 — un profil s'ouvre au premier toucher et MEURT au second : « profil » échoue, elle seule, sur l'erreur de code", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "openUserProfile", (vrai) => {
      let appels = 0;
      return function () {
        // Le bouton « Message » du 22/11 : une fonction écrasée par sa propre valeur au premier passage.
        if (++appels >= 2) throw new TypeError("_convOrigineProfil is not a function");
        return vrai.apply(this, arguments);
      };
    });
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["profil"]);
    expect(r.parId.profil.motif).toBe("erreur_page");
    expect(r.parId.profil.detail).toContain("_convOrigineProfil is not a function");
    // Les étapes d'après ont été jouées, sur une page rechargée : le verdict de chacune est le sien.
    expect(autresOk(r, ["profil"])).toEqual([]);
    expect(r.verdict.ok).toBe(false);
  });

  test("④ un geste INERTE — « Répondre » ne répond plus : « inscription » échoue sur le geste, sans erreur de code", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "openComments", () => function () {});
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["inscription"]);
    expect(r.parId.inscription.motif).toBe("inerte");
    expect(r.mesures.erreursPage).toBe(0);
    expect(autresOk(r, ["inscription"])).toEqual([]);
  });

  test("⑤ la base répond 500 aux lectures du fil : le démarrage le relève, « fil » dit que le visiteur ne lit plus rien — et le parcours continue", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await page.route(/\/rest\/v1\/posts\?/, (route) => (route.request().method() === "GET" ? json(route, { message: "panne" }, 500) : route.fallback()));
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(expect.arrayContaining(["demarrage", "fil"]));
    expect(r.parId.demarrage.motif).toBe("reponse_5xx");
    expect(r.parId.fil.motif).toBe("lecture");
    expect(r.mesures.lectures5xx).toBeGreaterThan(0);
    // Une lecture en panne ne fait pas tomber l'écran : aucune étape n'échoue sur un geste ou un
    // affichage, et celles qui ne lisent aucune publication restent vertes.
    expect(r.etapes.filter((e) => !e.ok).map((e) => e.motif).filter((m) => m !== "reponse_5xx" && m !== "lecture")).toEqual([]);
    expect(r.parId.publication.ok).toBe(true);
    expect(r.parId.inscription.ok).toBe(true);
    expect(r.parId.navigation.ok).toBe(true);
    // Rien de ce que le robot rapporte ne porte la requête (identifiants, filtres) : le chemin seul.
    for (const e of r.etapes) expect(e.detail).not.toMatch(/select=|\?|eq\./);
  });

  test("⑥ le fil ne montre que des EXEMPLES alors que la base sert des publications : « fil » échoue, au lieu de prendre les exemples pour du contenu", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    // La base répond à la question du robot (« un visiteur lit-il une publication ? ») mais la page du fil revient vide.
    await baseGarnie(page, (url, route) => (/author_id/.test(url.searchParams.get("select") || "") ? json(route, []) : null));
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["fil"]);
    expect(r.parId.fil.motif).toBe("exemples_seuls");
    expect(autresOk(r, ["fil"])).toEqual([]);
  });

  test("⑦ la page ne répond pas : « demarrage » échoue, les autres étapes ne sont PAS jouées — et ne passent pas pour des causes", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const r = await jouer(page, baseURL, { delais: COURTS, chemin: "/page-absente.html" });
    expect(causes(r)).toEqual(["demarrage"]);
    expect(r.parId.demarrage.motif).toBe("page_http");
    expect(r.etapes.slice(1).map((e) => e.motif)).toEqual(["non_jouee", "non_jouee", "non_jouee", "non_jouee", "non_jouee", "non_jouee"]);
    expect(r.verdict.ok).toBe(false);
  });

  test("⑪ le site répond 503 AVEC une page d'excuse : une page qui s'affiche n'est pas un site qui démarre — « demarrage » échoue sur la réponse, sans attendre l'application", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await page.route(/\/maintenance\.html$/, (route) => route.fulfill({ status: 503, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>PASSIO</title><body><div id='screen-feed' class='active'>Maintenance</div></body>" }));
    const debut = Date.now();
    const r = await jouer(page, baseURL, { delais: COURTS, chemin: "/maintenance.html" });
    expect(causes(r)).toEqual(["demarrage"]);
    expect(r.parId.demarrage.motif).toBe("page_http");
    expect(r.parId.demarrage.detail).toBe("réponse 503");
    // La page d'excuse porte même un faux « écran du fil » : c'est la RÉPONSE qui tranche, tout de suite.
    expect(Date.now() - debut).toBeLessThan(10000);
  });

  test("⑧ la fiche d'un profil répond 500 : « profil » échoue sur la lecture, même si une fenêtre s'est ouverte", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await baseGarnie(page);
    // La lecture de LA fiche (`id=eq.<auteur>`), pas les lectures groupées du fil.
    await page.route(/\/rest\/v1\/profiles\?/, (route) => (route.request().method() === "GET" && route.request().url().includes("id=eq." + AUTEUR) ? json(route, { message: "panne" }, 500) : route.fallback()));
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([expect.stringMatching(/^profil:reponse_5xx:/)]);
    expect(causes(r)).toEqual(["profil"]);
    expect(r.parId.profil.motif).toBe("reponse_5xx");
    expect(r.parId.profil.detail).toMatch(/^GET base \/rest\/v1\/profiles → 500$/);
  });

  test("⑩ un onglet MUET — « Rencontrer » ne mène plus nulle part : « rencontrer » échoue sur le geste, même si rien d'autre ne casse ensuite", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "goTo", (vrai) => function (ecran) {
      if (ecran === "irl") return undefined;
      return vrai.apply(this, arguments);
    });
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["rencontrer"]);
    expect(r.parId.rencontrer.motif).toBe("inerte");
    expect(r.parId.rencontrer.detail).toContain("« Rencontrer » : rien ne s'est passé après le toucher");
    expect(r.mesures.erreursPage).toBe(0);
    expect(autresOk(r, ["rencontrer"])).toEqual([]);
  });

  test("⑫ un site TROP LENT échoue au lieu de laisser le job courir jusqu'à son annulation : passé le délai du passage, l'étape suivante porte l'échec", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    // Un délai d'une milliseconde : le démarrage est joué quoi qu'il arrive, l'étape d'après constate le dépassement.
    const r = await jouer(page, baseURL, { delais: { ...COURTS, passage: 1 } });
    expect(r.parId.demarrage.ok).toBe(true);
    expect(causes(r)).toEqual(["fil"]);
    expect(r.parId.fil.motif).toBe("lent");
    expect(r.etapes.slice(2).map((e) => e.motif)).toEqual(["non_jouee", "non_jouee", "non_jouee", "non_jouee", "non_jouee"]);
    expect(r.verdict.ok).toBe(false);
  });

  test("⑨ la télémétrie de la page TOURNE et ne part pas : ses envois sont retenus dans la page — le robot n'écrit pas une ligne en base", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const ecritures = ecrituresVersLaBase(page);
    // `?telemetry=1` : en local la mesure est coupée par défaut ; ici on l'allume, comme elle l'est en production.
    const r = await jouer(page, baseURL, { chemin: "/index.html?telemetry=1" });
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    // Prémisse : la mesure a bien tourné — sans elle, « rien n'est parti » ne prouverait rien.
    expect(await page.evaluate(() => localStorage.getItem("passio_telemetry"))).toBe("1");
    expect(r.mesures.lotsTelemetrieRetenus).toBeGreaterThan(0);
    expect(r.mesures.ecrituresParties).toBe(0);
    expect(r.notes).not.toContain("ecriture_partie");
    expect(ecritures).toEqual([]);
  });

  // ── Seconde relecture (23/12) : chaque geste est fait DEUX fois, et chacune des deux compte ──
  const meurtAuSecondAppel = (vrai) => {
    let appels = 0;
    return function () {
      if (++appels >= 2) throw new TypeError("secondAppel is not a function");
      return vrai.apply(this, arguments);
    };
  };

  test("⑬ une publication ouvre sa fiche au premier toucher et MEURT au second : « publication » échoue, elle seule", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "openFeedPost", meurtAuSecondAppel);
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["publication"]);
    expect(r.parId.publication.motif).toBe("erreur_page");
    expect(r.parId.publication.detail).toContain("secondAppel is not a function");
    expect(autresOk(r, ["publication"])).toEqual([]);
  });

  test("⑭ une activité ouvre sa fiche au premier toucher et MEURT au second : « rencontrer » échoue, elle seule", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "openEventDetails", meurtAuSecondAppel);
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["rencontrer"]);
    expect(r.parId.rencontrer.motif).toBe("erreur_page");
    expect(r.parId.rencontrer.detail).toContain("secondAppel is not a function");
    // Prémisse : il y avait bien une activité à ouvrir — sans elle, l'étape n'aurait rien touché.
    expect(r.notes).not.toContain("sans_activite");
    expect(autresOk(r, ["rencontrer"])).toEqual([]);
  });

  test("⑮ « Répondre » répond une fois, puis plus : la porte du compte ne se rouvre pas — « inscription » échoue sur le SECOND geste", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "openComments", (vrai) => {
      let appels = 0;
      return function () { return ++appels >= 2 ? undefined : vrai.apply(this, arguments); };
    });
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(causes(r)).toEqual(["inscription"]);
    expect(r.parId.inscription.motif).toBe("inerte");
    expect(r.parId.inscription.detail).toContain("second « Répondre » sans compte");
    expect(r.mesures.erreursPage).toBe(0);
    expect(autresOk(r, ["inscription"])).toEqual([]);
  });

  test("⑯ la base REFUSE les activités au visiteur (403, le refus d'un GRANT) : une lecture refusée est une panne, même si l'écran se remplit d'exemples — et le détail ne porte que le chemin", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const refusees = [];
    await page.route(/\/rest\/v1\/events\?/, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      refusees.push(route.request().url());
      return json(route, { code: "42501", details: null, hint: null, message: "permission denied for table events" }, 403);
    });
    const r = await jouer(page, baseURL, { delais: COURTS });
    // Prémisse : l'application a bien demandé les activités, et la base les a refusées.
    expect(refusees.length).toBeGreaterThan(0);
    expect(r.verdict.ok).toBe(false);
    expect(r.mesures.lecturesRefusees).toBeGreaterThan(0);
    const echecs = r.etapes.filter((e) => !e.ok);
    expect(echecs.length).toBeGreaterThan(0);
    // Aucune étape n'échoue pour une autre raison : ni geste, ni affichage, ni erreur de code.
    expect(echecs.map((e) => e.motif).filter((m) => m !== "refus")).toEqual([]);
    for (const e of echecs) expect(e.detail).toBe("GET base /rest/v1/events → 403");
    // Les exemples sont toujours là : sans ce motif, « Rencontrer » aurait passé pour saine.
    expect(r.mesures.activites).toBeGreaterThan(0);
    expect(r.mesures.erreursPage).toBe(0);
  });

  test("㉕ le client est en ligne AVANT la migration (une fonction que la base ne connaît pas encore : 404, et l'application retombe sur ses lectures d'avant) : ce n'est PAS une panne — le robot le note", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await baseGarnie(page);
    const inconnues = [];
    await page.route(/\/rest\/v1\/rpc\/fil_compteurs/, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      inconnues.push(route.request().url());
      return json(route, { code: "PGRST202", details: "Searched for the function public.fil_compteurs with parameter _post_ids", hint: null, message: "Could not find the function public.fil_compteurs(_post_ids) in the schema cache" }, 404);
    });
    const r = await jouer(page, baseURL);
    // Prémisse : la page a bien appelé la fonction, et la base a bien répondu « inconnue ».
    expect(inconnues.length).toBeGreaterThan(0);
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    expect(r.verdict.ok).toBe(true);
    expect(r.mesures.lecturesInconnues).toBeGreaterThan(0);
    expect(r.mesures.lecturesRefusees).toBe(0);
    expect(r.notes).toContain("base_en_retard");
    // Le journal du passage dit QUELLE lecture : le nom de la fonction, écrit par l'application — sans la requête.
    expect(r.inconnues).toEqual(["POST base /rest/v1/rpc/fil_compteurs → 404"]);
  });

  test("⑰ en production, « la base ne sert plus AUCUNE publication à un visiteur » est une panne (200, zéro ligne : une règle d'accès retirée) — pas une note", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const r = await jouer(page, baseURL, { delais: COURTS, exigerPublications: true });
    expect(causes(r)).toEqual(["fil"]);
    expect(r.parId.fil.motif).toBe("sans_publication");
    expect(r.notes).not.toContain("base_sans_publication");
    // Les gestes, eux, se font sur les exemples : chacun garde son propre verdict.
    expect(autresOk(r, ["fil"])).toEqual([]);
  });

  test("⑱ le CONTENU d'un membre ne fait pas rougir le robot : le repartage d'une bobine, une photo sans légende, un texte fait de mentions, une image que le stockage ne sert plus — il trouve où toucher, et la fiche s'ouvre", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const STOCKAGE = "https://njkiyoklssvefstljemx.supabase.co/storage/v1/object/public/";
    // Une photo publiée avant les médias protégés : la page demande sa référence à la base, qui n'en rend aucune.
    // (`media_projeter_heritage` est ouverte au visiteur en production — migration du 2026-11-18 ; le projet
    // vide des suites ne connaît que deux fonctions, d'où cette route.)
    const projections = [];
    await page.route(/\/rest\/v1\/rpc\/media_projeter_heritage/, (route) => { projections.push(route.request().method()); return route.request().method() === "POST" ? json(route, []) : route.fallback(); });
    // L'avatar de l'auteur : un fichier que le stockage ne sert plus.
    const AVATAR = STOCKAGE + "content/avatars/" + AUTEUR + "/robot-avatar-retire.jpg";
    const perdues = [];
    await page.route(/robot-avatar-retire\.jpg/, (route) => { perdues.push(route.request().url()); return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"statusCode":"404","error":"not_found","message":"Object not found"}' }); });
    const signe = (l) => ({ ...l, profiles: { ...l.profiles, avatar_url: AVATAR } });
    // Les TROIS vraies publications du fil sont des pièges :
    //  · le repartage d'une bobine — sa carte n'a pas de texte à elle, seulement la carte CITÉE, dont le toucher
    //    ouvre la bobine dans son lecteur (jamais la fiche) ;
    //  · une photo sans légende — rien à toucher ;
    //  · un texte fait de deux mentions — son milieu ouvre un profil, pas la fiche.
    const bobine = signe({ ...ligne("pr-robot-bobine", 60, "La légende de la bobine d'origine, assez longue pour qu'on la touche."), is_reel: true, media_url: STOCKAGE + "content/posts/" + AUTEUR + "/robot-bobine.mp4" });
    const pieges = [
      signe({ ...ligne("pr-robot-repartage", 1, ""), shared_from_post_id: "pr-robot-bobine", shared_data: { type: "bobine", isReel: true, authorName: "Camille Robert", text: bobine.content } }),
      signe({ ...ligne("pr-robot-photo", 5, ""), media_url: STOCKAGE + "content/posts/" + AUTEUR + "/robot-photo.jpg" }),
      signe(ligne("pr-robot-mention", 10, "@Camille Robert @Camille Robert")),
    ];
    await baseGarnie(page, (url, route) => {
      const select = url.searchParams.get("select") || "";
      if (!/author_id/.test(select) || !/content/.test(select) || (url.searchParams.get("author_id") || "").startsWith("eq.")) return null;
      // L'original cité n'est pas dans la page du fil : l'application le relit par son identifiant.
      if ((url.searchParams.get("id") || "").startsWith("in.")) return json(route, [bobine]);
      return json(route, pieges);
    });
    const ouvertes = [];
    await saboter(page, "openFeedPost", (vrai) => function (id) { (window.__ouvertes = window.__ouvertes || []).push(String(id)); return vrai.apply(this, arguments); });
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    expect(r.verdict.ok).toBe(true);
    expect(r.mesures.publicationsReelles).toBe(3);
    // Prémisses : les pièges étaient bien à l'écran, tels qu'un visiteur les voit — le repartage AVANT les autres,
    // avec le texte de la bobine dans sa carte citée ; le texte de la photo sans aucune hauteur ; et le MILIEU du
    // texte aux deux mentions sur une mention (y toucher ouvre un profil).
    const vu = await page.evaluate(() => {
      const de = (id) => document.querySelector('#feedList .post[data-postid="' + id + '"]');
      const corps = (id) => { const c = de(id) && de(id).querySelector(".post-body"); return c ? Math.round(c.getBoundingClientRect().height) : -1; };
      const ordre = [...document.querySelectorAll("#feedList .post[data-postid]")].map((p) => p.getAttribute("data-postid")).filter((id) => id.startsWith("pr-robot-"));
      const cite = de("pr-robot-repartage") && de("pr-robot-repartage").querySelector('.post-citee[data-bobine="1"] .post-body');
      const m = de("pr-robot-mention") && de("pr-robot-mention").querySelector(".post-body");
      let milieu = null;
      if (m) {
        m.scrollIntoView({ block: "center" });
        const b = m.getBoundingClientRect();
        const touche = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        milieu = !!(touche && touche.closest(".post-mention"));
      }
      return { ordre, texteCite: cite ? Math.round(cite.getBoundingClientRect().height) : -1, corpsARepartage: de("pr-robot-repartage") ? de("pr-robot-repartage").querySelectorAll(".post-body").length : -1,
        photo: !!de("pr-robot-photo"), corpsPhoto: corps("pr-robot-photo"), mentions: m ? m.querySelectorAll(".post-mention").length : 0, milieu, ouvertes: window.__ouvertes || [] };
    });
    // (L'ouverture du profil de l'auteur a ajouté ses autres publications au fil, APRÈS : elles n'y étaient pas quand le robot a choisi.)
    expect(vu.ordre.slice(0, 3)).toEqual(["pr-robot-repartage", "pr-robot-photo", "pr-robot-mention"]);
    // Le repartage n'a QU'UN texte, celui de la carte citée — c'est lui que l'ancien robot touchait.
    expect(vu.corpsARepartage).toBe(1);
    expect(vu.texteCite).toBeGreaterThan(10);
    expect(vu.photo).toBe(true);
    expect(vu.corpsPhoto).toBeLessThanOrEqual(0);
    expect(vu.mentions).toBe(2);
    expect(vu.milieu).toBe(true);
    expect(projections).toContain("POST");
    expect(perdues.length).toBeGreaterThan(0);
    // La fiche ouverte, deux fois, est celle de la VRAIE publication dont le texte se touche encore : le robot a
    // trouvé le point libre à côté des mentions — il n'a ni touché la photo, ni renoncé pour un exemple.
    ouvertes.push(...vu.ouvertes);
    expect(ouvertes).toEqual(["pr-robot-mention", "pr-robot-mention"]);
    // Une image absente du stockage n'est ni un refus de lecture ni une panne.
    expect(r.mesures.lecturesRefusees).toBe(0);
  });

  test("⑲ la page remonte ses ERREURS d'elle-même (`client_errors`) : le robot retient aussi cet envoi — une panne du site ne lui fait pas écrire en base — et il NOTE un refus de la politique de sécurité", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const ecritures = ecrituresVersLaBase(page);
    await saboter(page, "openUserProfile", (vrai) => {
      let appels = 0;
      return function () {
        if (++appels >= 2) throw new TypeError("profilCasse is not a function");
        return vrai.apply(this, arguments);
      };
    });
    // Un refus de la politique de sécurité (CSP), simulé : le robot écoute l'événement, il ne lit pas la page.
    await page.addInitScript(() => window.addEventListener("load", () => document.dispatchEvent(new Event("securitypolicyviolation"))));
    // `?monitoring=1` : en local la remontée d'erreurs est coupée ; ici on l'allume, comme elle l'est en production.
    const r = await jouer(page, baseURL, { delais: COURTS, chemin: "/index.html?monitoring=1" });
    expect(causes(r)).toEqual(["profil"]);
    expect(r.parId.profil.motif).toBe("erreur_page");
    // Prémisse : la page a bien voulu remonter son erreur — sans cela, « rien n'est parti » ne prouverait rien.
    expect(r.mesures.erreursRetenues).toBeGreaterThan(0);
    expect(r.mesures.ecrituresParties).toBe(0);
    expect(r.notes).not.toContain("ecriture_partie");
    expect(ecritures).toEqual([]);
    expect(r.mesures.refusCsp).toBeGreaterThan(0);
    expect(r.notes).toContain("refus_csp");
  });

  test("⑳ une erreur de code levée APRÈS le dernier geste (un minuteur) n'échappe pas au robot : le verdict de « navigation » était vert, il se retourne", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const verdicts = [];
    let lancee = false;
    const r = await jouer(page, baseURL, {
      // Une seconde d'attente après le dernier verdict (deux fois `repos`) : l'erreur a le temps d'arriver, même sur une machine lente.
      delais: { ...COURTS, repos: 500 },
      journal: (e) => {
        verdicts.push(`${e.id}:${e.ok ? "ok" : e.motif}`);
        // Le verdict de la dernière étape vient de tomber, vert : c'est MAINTENANT que la page lève son erreur.
        if (e.id === "navigation" && e.ok && !lancee) {
          lancee = true;
          page.evaluate(() => { setTimeout(() => { throw new TypeError("minuteurTardif is not a function"); }, 0); }).catch(() => {});
        }
      },
    });
    // Prémisse : l'étape avait bien réussi AVANT l'erreur — c'est une erreur tardive, pas une étape cassée.
    expect(lancee).toBe(true);
    expect(verdicts.filter((v) => v.startsWith("navigation:"))).toEqual(["navigation:ok", "navigation:erreur_page"]);
    expect(causes(r)).toEqual(["navigation"]);
    expect(r.parId.navigation.motif).toBe("erreur_page");
    expect(r.parId.navigation.detail).toContain("minuteurTardif is not a function");
    expect(autresOk(r, ["navigation"])).toEqual([]);
  });

  test("㉖ la page se FIGE (une boucle sans fin dans son code) : le robot ne l'attend pas jusqu'à l'annulation du job — l'étape en cours échoue (« figée »), les suivantes ne sont pas jouées", async ({ page, baseURL }) => {
    test.setTimeout(60000);
    await sansDonneesDistantes(page);
    let gelee = false;
    const debut = Date.now();
    const r = await jouer(page, baseURL, {
      // Huit secondes de patience pour une lecture de la page (`element`) : assez pour une page lente en CI, pas pour une page figée.
      delais: COURTS,
      journal: (e) => {
        // « fil » vient de réussir : la page entre dans une boucle sans fin, AVANT que le robot ne lise où toucher.
        if (e.id === "fil" && e.ok && !gelee) {
          gelee = true;
          page.evaluate(() => { for (;;) { /* figée */ } }).catch(() => {});
        }
      },
    });
    expect(gelee).toBe(true);
    expect(causes(r)).toEqual(["publication"]);
    expect(r.parId.publication.motif).toBe("fige");
    expect(r.etapes.map((e) => `${e.id}:${e.ok ? "ok" : e.motif}`)).toEqual(["demarrage:ok", "fil:ok", "publication:fige", "profil:non_jouee", "inscription:non_jouee", "rencontrer:non_jouee", "navigation:non_jouee"]);
    // Une seule attente (huit secondes), pas une par étape : cinq étapes restaient à jouer.
    expect(Date.now() - debut).toBeLessThan(35000);
  });

  test("㉗ la base ne RÉPOND plus à la question du robot (« un visiteur lit-il une publication ? ») : il n'attend pas sans fin — « fil » échoue sur la lecture, et le parcours continue", async ({ page, baseURL }) => {
    test.setTimeout(90000);
    await sansDonneesDistantes(page);
    // La lecture d'UN identifiant, celle que fait le robot, ne reçoit jamais de réponse ; le fil, lui, se charge (vide).
    const muettes = [];
    await page.route(/\/rest\/v1\/posts\?/, (route) => {
      const url = new URL(route.request().url());
      if (route.request().method() !== "GET" || url.searchParams.get("select") !== "id") return route.fallback();
      muettes.push(url.search);
      return new Promise(() => {});
    });
    const debut = Date.now();
    // `page` : la patience du robot pour un chargement ET pour sa propre lecture de la base. Dix secondes ici : assez
    // pour qu'un chargement lent en CI ne passe pas pour une panne (le même délai borne `goto`), et loin des trente
    // secondes au bout desquelles le client de l'application abandonne de lui-même — c'est la borne du ROBOT qu'on lit.
    const r = await jouer(page, baseURL, { delais: { ...COURTS, page: 10000 } });
    expect(muettes.length).toBeGreaterThan(0);
    expect(causes(r)).toEqual(["fil"]);
    expect(r.parId.fil.motif).toBe("lecture");
    expect(r.parId.fil.detail).toBe("un visiteur ne peut pas lire les publications : aucune réponse de la base dans le délai");
    // Ce n'est pas une page figée : les étapes suivantes sont jouées, sur les exemples.
    expect(autresOk(r, ["fil"])).toEqual([]);
    expect(Date.now() - debut).toBeLessThan(60000);
  });

  // ── Où toucher : ce qui RECOUVRE le fil un instant n'est pas une absence ──────────────────────
  test("㉑ après un rechargement, le fil est peint SOUS l'écran de lancement pendant deux secondes : le robot attend qu'il se lève au lieu de conclure qu'il n'y a rien à toucher", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    // L'écran de lancement de la production attend les vraies publications (jusqu'à 2,5 s) ; en local il se
    // lève en 340 ms. On le fait durer : `pret` et `contenu` n'agissent que deux secondes plus tard.
    await page.addInitScript(() => {
      const t = setInterval(() => {
        const L = window.PassioLancement;
        if (!L || L.__lent) return;
        const pret = L.pret, contenu = L.contenu;
        L.pret = function () { setTimeout(() => pret.call(L), 2000); };
        L.contenu = function () { setTimeout(() => contenu.call(L), 2000); };
        L.__lent = true;
        clearInterval(t);
      }, 5);
    });
    // « fil » casse (la base ne sert aucune publication) : la page est rechargée, et l'étape suivante —
    // « publication » — doit trouver un point LIBRE où toucher. Tant que l'écran de lancement couvre le fil,
    // il n'y en a aucun.
    const r = await jouer(page, baseURL, { delais: COURTS, exigerPublications: true });
    // Prémisse : l'écran de lancement a bien duré (le démarrage l'attend).
    expect(r.parId.demarrage.ms).toBeGreaterThan(2000);
    expect(causes(r)).toEqual(["fil"]);
    // Après le rechargement, la publication a été ouverte deux fois : elle n'est ni « non jouée » ni cassée.
    expect(r.parId.publication.ok).toBe(true);
    expect(autresOk(r, ["fil"])).toEqual([]);
  });

  /** Un voile transparent sur toute la page, posé au toucher de « Parcourir le fil », retiré `ms` plus tard. */
  const voiler = (page, ms) => page.addInitScript((duree) => {
    document.addEventListener("click", (e) => {
      if (!e.target || !e.target.closest || !e.target.closest(".fr-welcome-parcourir") || document.getElementById("voileDuTest")) return;
      const voile = document.createElement("div");
      voile.id = "voileDuTest";
      voile.className = "voile <du> test";
      voile.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:transparent";
      document.body.appendChild(voile);
      setTimeout(() => voile.remove(), duree);
    }, true);
  }, ms);

  test("㉒ un voile passe sur le fil moins d'une seconde (une bulle, une transition) : le robot relit, trouve où toucher, et le parcours passe", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await voiler(page, 700);
    const r = await jouer(page, baseURL, { delais: COURTS });
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    expect(r.verdict.ok).toBe(true);
  });

  test("㉓ le fil reste recouvert : « publication » n'est PAS jouée, le robot nomme ce qui recouvre — et c'est LUI la cause (il n'a pas pu jouer), pas une étape du site", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    // Six secondes, et les délais ordinaires du robot : ses trois lectures tombent sous le voile même sur une
    // machine lente, et le toucher de l'étape suivante (huit secondes de patience) attend qu'il parte.
    await voiler(page, 6000);
    const r = await jouer(page, baseURL);
    expect(r.parId.publication.motif).toBe("non_jouee");
    // Le balisage de l'application seulement — balise, identifiant, première classe —, sans un caractère de plus
    // (la classe du voile est « voile <du> test » : ni l'espace ni les chevrons ne passent).
    expect(r.parId.publication.detail).toMatch(/^le fil ne montre rien où faire ce geste \(\d+ publication\(s\) lue\(s\), recouvert par div#voileDuTest\.voile\)$/);
    expect(r.verdict.causes).toEqual(["robot"]);
    expect(r.verdict.ok).toBe(false);
    // Le voile parti, les étapes suivantes se jouent : aucune n'est accusée.
    expect(autresOk(r, ["publication"])).toEqual([]);
  });
});

/**
 * Tout ce qui part vers la base et qui n'est pas une lecture : ni GET/HEAD/OPTIONS, ni l'appel d'une
 * fonction (`/rest/v1/rpc/`, des lectures pour un visiteur). La télémétrie COMPTE : le robot la retient.
 */
function ecrituresVersLaBase(page) {
  const vues = [];
  page.on("request", (q) => {
    const m = q.method();
    if (m === "GET" || m === "HEAD" || m === "OPTIONS") return;
    let u;
    try { u = new URL(q.url()); } catch (e) { return; }
    if (!/(^|\.)supabase\.co$/.test(u.host)) return;
    if (u.pathname.startsWith("/rest/v1/rpc/")) return;
    vues.push(m + " " + u.pathname);
  });
  return vues;
}

/**
 * Remplace une fonction globale de l'application, dès qu'elle existe, à CHAQUE chargement de la page
 * (le robot recharge après une étape en échec). `fabrique(vraie)` rend la remplaçante.
 */
async function saboter(page, nom, fabrique) {
  await page.addInitScript(([n, source]) => {
    const poser = () => {
      const vraie = window[n];
      if (typeof vraie !== "function" || vraie.__sabotee) return false;
      const fausse = (0, eval)("(" + source + ")")(vraie);
      fausse.__sabotee = true;
      window[n] = fausse;
      return true;
    };
    const t = setInterval(() => { if (poser()) clearInterval(t); }, 20);
    document.addEventListener("DOMContentLoaded", () => { if (poser()) clearInterval(t); });
  }, [nom, fabrique.toString()]);
}
