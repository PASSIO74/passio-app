// ═══════════════════════════════════════════════════════════════════════════
// PERF-IOS — phase 1 : l'instrumentation de fluidité existe et dit vrai.
//
// Ce test ne mesure PAS la vitesse de PASSIO : un chiffre relevé dans un
// Chromium headless sans réseau ni données ne dirait rien de l'iPhone. Il
// vérifie que l'APPAREIL DE MESURE est en place et honnête, car c'est lui qui
// servira de juge aux phases suivantes (Feed P0, médias, chemin critique, IRL) :
//
//   ① le module se charge sans erreur et n'expose qu'un seul global ;
//   ② les percentiles sont JUSTES (un p95 faux validerait n'importe quelle
//      optimisation, ou en condamnerait une bonne) ;
//   ③ ce qui n'est pas mesurable sur l'appareil est déclaré non supporté, jamais
//      rapporté à zéro — un zéro se lit « tout va bien » ;
//   ④ la baseline franchit le filtre PII de telemetry.js et arrive au centre de
//      pilotage avec ses p50/p95/p99 intacts ;
//   ⑤ sans télémétrie (opt-out, localhost), la mesure locale continue et RIEN
//      n'est envoyé.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { GATE_TOKEN, GATE_KEY, poserGateSansPremiereVisite } = require("./gate-helper");
const { projetSupabaseVide } = require("./app-helper");
const { readFileSync } = require("node:fs");

async function bancDefilement(page) {
  // Origine locale, vrai filtre de telemetry.js, aucune configuration de base.
  // La file après scrubMeta reste donc consultable même après pagehide.
  await projetSupabaseVide(page);
  await page.route("**/banc-raf.html*", route => route.fulfill({ contentType: "text/html", body: "<main>Fil</main>" }));
  await page.goto("/banc-raf.html?telemetry=1");
  await page.addScriptTag({ content: readFileSync(require.resolve("../../js/telemetry.js"), "utf8") });
  await page.evaluate(() => {
    let ms = 0, numero = 0;
    const file = new Map();
    Object.defineProperty(performance, "now", { value: () => ms });
    window.requestAnimationFrame = (f) => { file.set(++numero, f); return numero; };
    window.cancelAnimationFrame = (id) => file.delete(id);
    window.avancer = (pas) => {
      ms += pas;
      const callbacks = Array.from(file.values());
      file.clear();
      callbacks.forEach(f => f(ms));
      return file.size;
    };
    window.defiler = () => document.dispatchEvent(new Event("scroll"));
    window.geste = (pas, n = 10) => {
      for (let i = 0; i < n; i++) {
        defiler();
        defiler();
        avancer(pas);
      }
    };
    window.releves = () => tel._queue().filter(e => e.action === "ios_scroll_fps");
  });
  await page.addScriptTag({ content: readFileSync(require.resolve("../../js/perf-ios.js"), "utf8") });
}

test("ouverture mobile, la fin du logo accompagne une seule fois la durée de la première carte", async ({ page }) => {
  await bancDefilement(page);
  const lignes = await page.evaluate(async () => {
    // Écarter les éventuelles peintures automatiques de la page du banc.
    PassioPerf.reset();
    const depart = tel._queue().length;
    avancer(196);
    document.body.innerHTML = '<div id="feedList"><article class="post"></article></div>';
    await Promise.resolve(); // L'observateur voit la carte pendant que le logo la couvre.
    avancer(612);
    window.PassioLancement = { mesure: () => ({ debut_ms: 702, fin_ms: performance.now(), fin_src: "transition",
      compte: true, fil_pret: false, extra: "champ privé" }) };
    PassioPerf.snapshot("test");
    PassioPerf.snapshot("doublon");
    return tel._queue().slice(depart).filter(e => e.type === "perf");
  });
  expect(lignes.map(e => e.action)).toEqual(["ios_boot_feed", "ios_stat_boot_feed", "ios_context"]);
  expect(lignes[0].duration_ms).toBe(196);
  expect(lignes[0].meta.fin_ms).toBeUndefined();
  expect(lignes[1]).toMatchObject({ duration_ms: 196, meta: { n: 1, p50: 196,
    debut_ms: 702, fin_ms: 808, fin_src: "transition", compte: true, fil_pret: false } });
  expect(lignes[1].meta.extra).toBeUndefined();
  expect(lignes[2].meta.fin_ms).toBeUndefined();
});

test("ouverture absente ou invalide, la carte conserve sa durée sans mesure inventée", async ({ page }) => {
  await bancDefilement(page);
  const lignes = await page.evaluate(() => {
    for (const valeur of [null, { debut_ms: 450, fin_ms: 300, compte: true, fil_pret: false, fin_src: "transition" },
      { debut_ms: 180, fin_ms: 300, compte: "invalide", fil_pret: false, fin_src: "transition" }]) {
      window.PassioLancement = { mesure: () => valeur };
      PassioPerf.record("boot_feed", 123);
      PassioPerf.snapshot("test");
    }
    return tel._queue().filter(e => e.action === "ios_stat_boot_feed");
  });
  expect(lignes).toHaveLength(3);
  for (const e of lignes) {
    expect(e.duration_ms).toBe(123);
    for (const cle of ["debut_ms", "fin_ms", "fin_src", "compte", "fil_pret"]) expect(e.meta[cle]).toBeUndefined();
  }
});

test("défilement mesuré sans les trames immobiles ni le temps passé en arrière-plan", async ({ page }) => {
  await bancDefilement(page);
  const r = await page.evaluate(() => {
    geste(60);
    avancer(60);
    const repos = avancer(70);
    geste(45);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("scroll"));
    const cache = avancer(30000);
    Object.defineProperty(document, "hidden", { value: false });
    geste(50);
    window.dispatchEvent(new Event("pagehide"));
    return { repos, cache, fin: avancer(150), lente: PassioPerf.stats("frame_ms").mx,
      depart: PassioPerf.stats("scroll_start_ms").mx,
      version: tel._queue().find(e => e.action === "ios_stat_scroll_fps")?.meta.mesure,
      mesures: releves().map(({ duration_ms, meta: m }) => [duration_ms, m.dur_ms, m.jank_geste, m.jank_n, m.mesure]) };
  });
  expect(r).toEqual({ repos: 0, cache: 0, fin: 0, version: 2, depart: 60,
    mesures: [[17, 540, 9, 9, 2], [22, 405, 0, 9, 2], [20, 450, 0, 9, 2]], lente: 60 });
});

test("la saccade de 200 ms compte une fois, que le mouvement précède ou suive la trame", async ({ page }) => {
  await bancDefilement(page);
  const r = await page.evaluate(() => {
    for (const avant of [true, false]) {
      geste(20, 11);
      if (avant) { defiler(); defiler(); }
      avancer(200);
      if (!avant) { defiler(); defiler(); }
      avancer(16);
      avancer(120);
      avancer(16);
    }
    // Deux images seulement mais un intervalle complet. L'ancien minimum
    // de six images éliminait précisément les gestes les plus lents.
    geste(0, 1);
    geste(600, 1);
    window.dispatchEvent(new Event("pagehide"));
    return releves().map(({ duration_ms, meta: m }) => [duration_ms, m.dur_ms, m.frames, m.jank_geste, m.jank_n]);
  });
  expect(r).toEqual([[28, 400, 12, 1, 1], [28, 400, 12, 1, 2], [2, 600, 2, 1, 3]]);
});

test("les gestes brefs sont groupés sans leurs pauses et le dernier lot part à la sortie", async ({ page }) => {
  await bancDefilement(page);
  const r = await page.evaluate(() => {
    for (let i = 0; i < 4; i++) {
      geste(20, 6);
      avancer(200); // aucun mouvement ne vient confirmer cette trame lente
      avancer(16);
      avancer(1000);
    }
    geste(25, 6);
    window.dispatchEvent(new Event("pagehide"));
    return { fin: avancer(1000), mesures: releves().map(({ duration_ms, meta: m }) =>
      [duration_ms, m.dur_ms, m.gestes, m.jank_lot ?? m.jank_geste, m.jank_n]) };
  });
  expect(r).toEqual({ fin: 0, mesures: [[50, 400, 4, 0, 0], [40, 125, 1, 0, 0]] });
});

test("une pause ou un changement d’écran sépare les lots et un défilement lent exclut les intervalles immobiles", async ({ page }) => {
  await bancDefilement(page);
  const mesures = await page.evaluate(() => {
    geste(20, 6);
    avancer(200);
    avancer(16);
    avancer(60000);
    geste(25, 6);
    history.replaceState(null, "", "#messages");
    geste(20, 1);
    for (let i = 0; i < 20; i++) {
      avancer(20); // le contenu ne bouge qu'une trame sur deux
      geste(20, 1);
    }
    window.dispatchEvent(new Event("pagehide"));
    return releves().map(({ duration_ms, meta: m }) => [duration_ms, m.dur_ms, m.gestes]);
  });
  expect(mesures).toEqual([[50, 100, 1], [40, 125, 1], [50, 400, 1]]);
});

test("les derniers gestes partent en keepalive au masquage et à la fermeture même sans photo", async ({ page }) => {
  await bancDefilement(page);
  const durees = await page.evaluate(async () => {
    const sorties = [];
    window.delestageFacteur = () => 2; // la photo de sortie est suspendue
    window.PASSIO_SUPABASE = { url: location.origin, anon: "factice" };
    window.fetch = async (url, opts) => {
      if (url.endsWith("/rest/v1/telemetry_events") && opts.keepalive) {
        for (const e of JSON.parse(opts.body)) {
          if (e.action === "ios_scroll_fps") sorties.push(e.meta.dur_ms);
        }
      }
      return new Response("[]", { status: 201 });
    };
    geste(20, 6);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise(resolve => setTimeout(resolve, 0));
    const auMasquage = sorties.slice();
    Object.defineProperty(document, "hidden", { value: false });
    geste(25, 6);
    window.dispatchEvent(new Event("pagehide"));
    return [auMasquage, sorties];
  });
  expect(durees).toEqual([[100], [100, 125]]);
});

test("le plafond glissant du détail conserve les gestes isolés et toutes les mesures locales", async ({ page }) => {
  await bancDefilement(page);
  const r = await page.evaluate(() => {
    const lots = [];
    for (const facteur of [1, 2, 4]) {
      window.delestageFacteur = () => facteur;
      avancer(60000);
      const avant = releves().length;
      // Vingt gestes de 400 ms et un dernier bref. Franchir une frontière
      // de minute civile ne doit pas rendre le budget disponible deux fois.
      avancer(55000);
      for (let i = 0; i < 20; i++) {
        geste(20, 21);
        for (let k = 0; k < 7; k++) avancer(20);
      }
      geste(20, 6);
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      PassioPerf.snapshot("plafond");
      const stat = tel._queue().filter(e => e.action === "ios_stat_scroll_fps").pop();
      lots.push([releves().length - avant, PassioPerf.stats("scroll_fps").n, stat.meta.n]);
    }
    // Après expiration, même le premier geste bref sous délestage est admis.
    avancer(60000);
    geste(25, 6);
    window.dispatchEvent(new Event("pagehide"));
    return { lots, lignes: releves().length, fin: releves().pop().meta.dur_ms };
  });
  expect(r).toEqual({ lots: [[12, 21, 21], [6, 42, 42], [3, 63, 63]], lignes: 22, fin: 125 });
});

test("une trame non annulable ne redémarre jamais une deuxième boucle au retour", async ({ page }) => {
  await bancDefilement(page);
  const boucles = await page.evaluate(() => {
    const compte = [];
    for (const annuler of [undefined, () => { throw new Error("annulation impossible"); }]) {
      window.cancelAnimationFrame = annuler;
      geste(20, 6);
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      // Reprendre avant que le navigateur n'ait exécuté l'ancien rappel.
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      defiler();
      // Après les 100 ms sans trame, laisser passer la vérification d'un
      // éventuel mouvement tardif. Aucun rappel ne doit subsister ensuite.
      compte.push(avancer(20), avancer(20), avancer(100), avancer(16));
    }
    return compte;
  });
  expect(boucles).toEqual([1, 1, 1, 0, 1, 1, 1, 0]);
});

test("la photo de sortie survit à une erreur de fermeture du défilement", async ({ page }) => {
  await bancDefilement(page);
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  const phase = await page.evaluate(() => {
    PassioPerf.record("test_sortie", 42);
    window.cancelAnimationFrame = () => { throw new Error("annulation impossible"); };
    geste(20, 6);
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { value: false });
    geste(20, 6);
    window.dispatchEvent(new Event("pagehide"));
    return tel._queue().find(e => e.action === "ios_stat_test_sortie")?.meta.phase;
  });
  expect(phase).toBe("exit");
  expect(erreurs).toEqual([]);
});

// Intercepte les lots de télémétrie AVANT la base : il n'existe qu'une seule
// base Supabase, et `?telemetry=1` y déposerait sinon des lignes de test.
// Répondre 201 plutôt qu'échouer (un refus relancerait la file de reprise).
async function interceptePayloads(page) {
  const lignes = [];
  await page.route("**/rest/v1/telemetry_events*", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      try { lignes.push(...JSON.parse(req.postData() || "[]")); } catch (e) { /* payload illisible */ }
    }
    await route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
  });
  return lignes;
}

test.describe("PERF-IOS — instrumentation phase 1", () => {
  test.beforeEach(async ({ page }) => {
    // Le projet Supabase VIDE (2026-11-09) : seule la télémétrie est routée
    // ici ; le reste du démarrage partait en production.
    await projetSupabaseVide(page);
    await poserGateSansPremiereVisite(page);
  });

  test("le module se charge, sans erreur JS et sans global parasite", async ({ page }) => {
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto("/index.html");
    await page.waitForSelector("#landing.active", { timeout: 30000 });

    const api = await page.evaluate(() => {
      const p = window.PassioPerf;
      if (!p) return null;
      return Object.keys(p).sort();
    });
    expect(api, "window.PassioPerf doit exister").not.toBeNull();
    for (const f of ["record", "stats", "mark", "measure", "journey", "report", "snapshot", "baseline"]) {
      expect(api, `PassioPerf.${f} manquant`).toContain(f);
    }

    // Le fichier est un IIFE : aucune fonction top-level ne doit fuir sur window
    // (`audit:globals` couvre les js/app-*.js, pas ce chemin-ci).
    const fuites = await page.evaluate(() =>
      ["record", "stats", "journey", "snapshot", "domContext", "observe", "whenIdle", "frameTick"]
        .filter((n) => typeof window[n] !== "undefined"));
    expect(fuites, "globals fuités par perf-ios.js : " + fuites.join(", ")).toHaveLength(0);

    const fatal = erreurs.filter((m) => !/Failed to fetch|NetworkError|load failed/i.test(m));
    expect(fatal, "Erreurs JS : " + fatal.join(" | ")).toHaveLength(0);
  });

  test("les percentiles sont exacts (p50/p95/p99 sur une série connue)", async ({ page }) => {
    await page.goto("/index.html");
    await page.waitForSelector("#landing.active", { timeout: 30000 });

    const s = await page.evaluate(() => {
      const p = window.PassioPerf;
      for (let i = 1; i <= 100; i++) p.record("_t_verif", i);
      return p.stats("_t_verif");
    });
    // Série 1..100 : le p95 est 95, pas « à peu près 95 ». Une erreur d'indice
    // d'une seule position se paie en décisions d'optimisation.
    expect(s).toMatchObject({ n: 100, mn: 1, p50: 50, p95: 95, p99: 99, mx: 100 });

    // Anneau borné : 300 échantillons ne doivent pas faire grossir la mémoire du
    // mesureur (qui fausserait ce qu'il mesure).
    const borne = await page.evaluate(() => {
      const p = window.PassioPerf;
      for (let i = 0; i < 300; i++) p.record("_t_borne", i);
      return p.stats("_t_borne").n;
    });
    expect(borne).toBeLessThanOrEqual(120);

    // Une métrique jamais alimentée renvoie null — surtout pas un zéro.
    const vide = await page.evaluate(() => window.PassioPerf.stats("_t_jamais"));
    expect(vide, "une métrique non mesurée doit être absente, jamais à 0").toBeNull();
  });

  test("le rapport déclare ce que l'appareil ne sait pas mesurer", async ({ page }) => {
    await page.goto("/index.html");
    await page.waitForSelector("#landing.active", { timeout: 30000 });
    const r = await page.evaluate(() => window.PassioPerf.report());

    expect(r.phase).toBe("perf-ios-1");
    expect(typeof r.support.longtask, "le support doit être un booléen explicite").toBe("boolean");
    expect(typeof r.support.event_timing).toBe("boolean");
    expect(typeof r.support.mark).toBe("boolean");
    expect(typeof r.context.dom_nodes).toBe("number");
    console.log("[perf-ios] support =", JSON.stringify(r.support), "contexte =", JSON.stringify(r.context));

    // La navigation doit être instrumentée dès que goTo existe (le fil, les
    // onglets et le parcours Feed → IRL en dépendent entièrement).
    await page.waitForFunction(() => typeof window.goTo === "function" && window.goTo.__perf === true,
      null, { timeout: 15000 });
  });

  test("la baseline atteint le centre de pilotage avec ses percentiles", async ({ page }) => {
    test.setTimeout(90000);
    const lignes = await interceptePayloads(page);
    await page.goto("/index.html?telemetry=1");
    await page.waitForSelector("#landing.active", { timeout: 30000 });

    await page.evaluate(() => {
      const p = window.PassioPerf;
      for (let i = 1; i <= 20; i++) p.record("tap_like", i * 10);
      p.snapshot("test");
    });
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.PassioTelemetry && window.PassioTelemetry.flush && window.PassioTelemetry.flush());
    await page.waitForTimeout(2000);

    const perfs = lignes.filter((l) => l.type === "perf" && String(l.action || "").indexOf("ios_") === 0);
    console.log(`[perf-ios] ${lignes.length} ligne(s), dont ${perfs.length} événement(s) perf ios_`);
    expect(perfs.length, "la baseline doit être publiée").toBeGreaterThan(0);

    const stat = perfs.find((p) => p.action === "ios_stat_tap_like");
    expect(stat, "la statistique par action doit être publiée").toBeTruthy();
    expect(stat.duration_ms, "duration_ms porte le p95").toBe(190);
    // Les percentiles voyagent dans `meta` : ils doivent franchir scrubMeta
    // (liste noire de clés + primitives seules). Un renommage malheureux les
    // ferait disparaître en silence et le dashboard afficherait un p95 orphelin.
    expect(stat.meta.p50).toBe(100);
    expect(stat.meta.p99).toBe(200);
    expect(stat.meta.n).toBe(20);
    expect(stat.meta.phase).toBe("test");

    const ctx = perfs.find((p) => p.action === "ios_context");
    expect(ctx, "le contexte (DOM, mémoire, supports) doit être publié").toBeTruthy();
    expect(typeof ctx.meta.dom_nodes, "le volume DOM est la métrique de référence de la phase 2").toBe("number");
    expect(ctx.meta.dom_nodes).toBeGreaterThan(0);
  });

  test("sans télémétrie, la mesure locale continue et rien n'est envoyé", async ({ page }) => {
    const lignes = await interceptePayloads(page);
    // `?telemetry=0` = opt-out durable, le cas d'un utilisateur qui a refusé.
    await page.goto("/index.html?telemetry=0");
    await page.waitForSelector("#landing.active", { timeout: 30000 });

    const s = await page.evaluate(() => {
      const p = window.PassioPerf;
      p.record("_t_local", 42);
      p.snapshot("optout");
      return p.stats("_t_local");
    });
    expect(s.n, "la mesure locale doit rester disponible pour un diagnostic").toBe(1);
    await page.waitForTimeout(3000);
    expect(lignes, "aucun envoi ne doit avoir lieu après un opt-out").toHaveLength(0);
  });
});
