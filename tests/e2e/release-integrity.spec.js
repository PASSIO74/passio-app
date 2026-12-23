const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");
const { bootOnboarded, sansDonneesDistantes } = require("./app-helper");

// Ces tests visent l'ARTEFACT de production. En suite dev ils sont volontairement
// ignorés ; la CI les relance explicitement avec PASSIO_CIBLE=dist.
//
// ⚠️ ISOLÉE DU PROJET DE PRODUCTION (2026-11-12). Rien de ce que la suite prouve ne
// vient de Supabase : l'identité de build (release.json, HTML, service worker) et le
// garde N+1 se lisent sur le serveur LOCAL de l'artefact ; le bundle différé démarre
// par `bootOnboarded`, déjà isolé ; le drain observe les POST `telemetry_events`, que
// sa propre route sert sur TOUT hôte (une route de PAGE : elle passe avant le projet
// vide, posé au CONTEXTE). Les trois autres démarrages lisaient pourtant la
// PRODUCTION à chaque passage du job « Gates artefact production » : `posts`, `events`
// et le référentiel `passions` — 9 tentatives derrière un proxy local qui refuse et
// compte toute connexion vers `*.supabase.co`, 16 quand les réponses reviennent
// pleines (le référentiel pagine tant que la page vit). Avec `sansDonneesDistantes` :
// zéro, et les quatre cas restent verts. Mesure : docs/journal/capacite-perf-realtime.md.
test.describe("RELEASE-INTEGRITY — contrat de release et transition d'identité", () => {
  test.skip(process.env.PASSIO_CIBLE !== "dist", "contrat vérifiable uniquement sur dist construit");

  test("release.json, HTML et service worker désignent exactement le même build", async ({ page, request }) => {
    await sansDonneesDistantes(page);
    await page.goto("/index.html");

    const embedded = await page.evaluate(() => window.PASSIO_RELEASE || null);
    expect(embedded, "identité de release embarquée dans le HTML").toBeTruthy();
    expect(embedded.schema).toBe(1);
    expect(embedded.buildId).toMatch(/^[a-f0-9]{12}$/);
    expect(embedded.appHash).toMatch(/^[a-f0-9]{10}$/);
    expect(embedded.cssHash).toMatch(/^[a-f0-9]{10}$/);

    const res = await request.get("/release.json", { headers: { "cache-control": "no-cache" } });
    expect(res.ok(), "release.json servi avec l'artefact").toBeTruthy();
    const published = await res.json();
    expect(published).toEqual(embedded);

    const sw = await (await request.get("/sw.js", { headers: { "cache-control": "no-cache" } })).text();
    expect(sw, "le cache SW utilise le même buildId").toContain(`passio-v${embedded.buildId}`);

    // Sur l'artefact que la CI va empreinter, après toutes les minifications.
    // Ce que charge vraiment boot() doit être ce que le worker acceptera,
    // même si la chaîne de livraison a modifié les octets du dépôt.
    const sdk = page.locator('script[src*="vendor/supabase-js-"]');
    await expect(sdk).toHaveCount(1);
    const chemin = await sdk.evaluate(s => new URL(s.src).pathname);
    expect(chemin).toMatch(/^\/js\/vendor\/supabase-js-\d+\.\d+\.\d+\.js$/);
    expect(sw).toContain(`const SDK_CHEMIN = "${chemin}"`);
    const fichier = await request.get(chemin, { maxRedirects: 0 });
    expect(fichier.status()).toBe(200);
    // Même contrat que sdkVerifie() pour ne pas approuver un type refusé par le worker.
    expect(fichier.headers()["content-type"]).toMatch(/^(?:text|application)\/(?:java|ecma)script(?:\s*;|$)/i);
    const empreinte = createHash("sha256").update(await fichier.body()).digest("hex");
    expect(sw, "le SDK servi dans dist correspond à l'empreinte du worker livré").toContain(`const SDK_SHA256 = "${empreinte}"`);
  });

  // ⚠️ CE CAS A CHANGÉ D'OBJET, il n'a pas été supprimé. Il vérifiait que le
  // bundle différé conservait l'accès secondaire aux Carnets de voyage ; la
  // fonctionnalité est retirée (ADR-011 §5). Ce qu'il reste à prouver, et qui
  // vaut autant : dans le bundle différé aussi, un ancien lien `#cdv` mène à un
  // écran valide au lieu de laisser l'application vide.
  test("le bundle différé redirige un ancien lien Carnets de voyage", async ({ page }) => {
    await bootOnboarded(page);

    await page.evaluate(() => openPassionExplorer("voyage"));
    await expect(page.locator("[data-voyage-cdv-entry]")).toHaveCount(0);
    await page.evaluate(() => { if (typeof closeModal === "function") closeModal(); goTo("cdv"); });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() =>
      (document.querySelector(".screen.active") || {}).id)).toBe("screen-feed");
  });

  // Le service worker de PASSIO fait skipWaiting() + clients.claim() : il prend
  // le controle immediatement. Or une requete RE-EMISE par un service worker
  // echappe a page.route(). Ce test perdait donc une course : quand le SW
  // gagnait, /release.json revenait du reseau reel, le buildId etait identique
  // a celui embarque, et le skew n'etait jamais « detecte ». Mesure le
  // 2026-08-22 : rouge trois fois de suite en CI (Chromium 1234), vert en local
  // (Chromium 1194) — une difference de vitesse de prise de controle, pas de
  // comportement produit.
  //
  // On bloque le service worker pour CE test uniquement. L'assertion est
  // inchangee et le test verifie toujours exactement la meme chose : seule
  // l'interception devient deterministe. L'accord service worker / buildId
  // reste couvert par le premier test du fichier, qui garde son SW.
  test.describe("sans service worker", () => {
    test.use({ serviceWorkers: "block" });

    test("un onglet N détecte N+1 sans forcer le rechargement", async ({ page }) => {
      await sansDonneesDistantes(page);
      await page.route("**/release.json*", async (route) => {
        const current = await page.evaluate(() => window.PASSIO_RELEASE).catch(() => null);
        const body = {
          schema: 1,
          buildId: current && current.buildId ? current.buildId.replace(/.$/, current.buildId.endsWith("0") ? "1" : "0") : "ffffffffffff",
          appHash: "aaaaaaaaaa",
          cssHash: "bbbbbbbbbb",
          commit: "future-release",
          builtAt: null,
        };
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      });

      await page.goto("/index.html");
      await page.waitForFunction(() => !!window.PassioReleaseGuard && !!window.PASSIO_RELEASE);
      const beforeHref = page.url();
      const skew = await page.evaluate(() => window.PassioReleaseGuard.check());

      expect(skew.active, "version skew explicitement détecté").toBe(true);
      expect(skew.currentBuildId).not.toBe(skew.latestBuildId);
      expect(page.url(), "aucun reload/navigation forcé").toBe(beforeHref);
    });
  });

  test("le drain attend les POST telemetry_events avant de rendre la main", async ({ page }) => {
    let started = 0;
    let finished = 0;

    // Le démarrage (fil, événements, référentiel) est servi par le projet vide ; la
    // route `telemetry_events` ci-dessous, posée APRÈS sur la page, garde la main
    // sur les POST que le drain attend.
    await sansDonneesDistantes(page);
    await page.addInitScript(() => {
      window.PASSIO_SUPABASE = {
        url: "https://telemetry.test",
        anon: "anon-test-key",
      };
    });

    // ⚠️ TOUT hôte, pas seulement `telemetry.test` (2026-09-11). Depuis que le
    // rideau est levé, `app.js` se charge et app-08 repose `window.PASSIO_SUPABASE`
    // sur l'URL de PRODUCTION : la sonde partait alors pour de vrai dans la table
    // `telemetry_events` de prod, et la route ne voyait plus rien (started = 0).
    // On intercepte le chemin `/rest/v1/telemetry_events` où qu'il parte : ce que
    // le test mesure, c'est que le drain ATTEND les POST — pas leur destination.
    await page.route(/\/rest\/v1\/telemetry_events(\?|$)/, async (route) => {
      started++;
      await new Promise((r) => setTimeout(r, 140));
      finished++;
      await route.fulfill({ status: 201, contentType: "application/json", body: "" });
    });

    await page.goto("/index.html?telemetry=1");
    await page.waitForFunction(() => !!window.tel && !!window.PassioIdentityTransition);

    const result = await page.evaluate(async () => {
      window.tel.track("action", "release_integrity_probe", { status: "ok" });
      return window.PassioIdentityTransition.drain(2500);
    });

    expect(result.ok, `drain terminé sans timeout (${JSON.stringify(result)})`).toBe(true);
    expect(started, "au moins un lot a réellement été envoyé").toBeGreaterThan(0);
    expect(finished, "aucun POST encore actif au retour de drain").toBe(started);
    const state = await page.evaluate(() => window.PassioIdentityTransition.state());
    expect(state.inFlight).toBe(0);
  });
});
