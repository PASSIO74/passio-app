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
//     du 22/11), le geste inerte, la lecture en 5xx, le fil qui ne montre que des
//     exemples alors que la base sert des publications, la page qui ne répond pas.
// Et le robot n'écrit rien, pas même la télémétrie de la page (① et ⑨).
// Le robot navigue lui-même (un appareil vierge, sans état posé) : l'isolation
// est posée ici, avant lui — `sansDonneesDistantes`, puis les routes du cas.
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
  const r = await parcourir(page, { url: baseURL + (options.chemin || "/index.html"), ...(options.delais ? { delais: options.delais } : {}) });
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
    // LECTURE SEULE, mesurée des deux côtés : l'état de l'appareil (deux « J'aime » touchés, aucun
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

  test("④ un geste INERTE — « J'aime » ne répond plus : « inscription » échoue sur le geste, sans erreur de code", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    await saboter(page, "likePost", () => function () {});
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

  test("⑨ la télémétrie de la page TOURNE et ne part pas : ses envois sont retenus dans la page — le robot n'écrit pas une ligne en base", async ({ page, baseURL }) => {
    await sansDonneesDistantes(page);
    const ecritures = ecrituresVersLaBase(page);
    // `?telemetry=1` : en local la mesure est coupée par défaut ; ici on l'allume, comme elle l'est en production.
    const r = await jouer(page, baseURL, { chemin: "/index.html?telemetry=1" });
    expect(r.etapes.filter((e) => !e.ok).map((e) => `${e.id}:${e.motif}:${e.detail}`)).toEqual([]);
    // Prémisse : la mesure a bien tourné — sans elle, « rien n'est parti » ne prouverait rien.
    expect(await page.evaluate(() => localStorage.getItem("passio_telemetry"))).toBe("1");
    expect(r.mesures.lotsTelemetrieRetenus).toBeGreaterThan(0);
    expect(r.mesures.lotsTelemetriePartis).toBe(0);
    expect(r.notes).not.toContain("telemetrie_partie");
    expect(ecritures).toEqual([]);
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
