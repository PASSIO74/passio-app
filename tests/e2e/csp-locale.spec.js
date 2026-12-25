// Le navigateur reçoit les fichiers du disque via une origine fictive.
// Les scripts du site principal sont bloqués uniquement sur la copie de mesure.
const { test, expect } = require("@playwright/test");
const { projetSupabaseVide } = require("./app-helper");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const racine = path.resolve(__dirname, "../..");
const lire = nom => fs.readFileSync(path.join(racine, nom), "utf8");
const origine = "https://passio.test";
const politique = lire("_headers").match(/^ +Content-Security-Policy: (.+)$/m)[1].trim();

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ context, page }) => {
  await projetSupabaseVide(page);
  await context.route("**/*", route => route.abort());
  await context.routeWebSocket("**/*", ws => ws.close());
  await page.addInitScript(() => {
    window.controlesCSP = [];
    window.scriptsIntegresBloques = 0;
    document.addEventListener("securitypolicyviolation", e => {
      window.controlesCSP.push(e.effectiveDirective);
      if (e.effectiveDirective === "script-src-elem" && e.blockedURI === "inline") {
        window.scriptsIntegresBloques++;
      }
    });
  });
});

test("pilotage : les scripts locaux démarrent, les scripts intégrés sont refusés", async ({ page }) => {
  expect(politique).toMatch(/(?:^|; )base-uri 'none'(?:;|$)/);
  expect(lire("netlify.toml")).toContain('Content-Security-Policy = "' + politique + '"');
  const pagePilote = lire("pilotage/index.html");
  const position = pagePilote.indexOf('http-equiv="Content-Security-Policy"');
  expect(position).toBeGreaterThan(0);
  expect(position).toBeLessThan(pagePilote.search(/<(?:script|link|base)\b/i));
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.name));
  await page.route(origine + "/**", route => {
    const chemin = new URL(route.request().url()).pathname;
    if (chemin === "/pilotage/") return route.fulfill({
      contentType: "text/html; charset=utf-8", body: pagePilote,
      headers: { "Content-Security-Policy": politique },
    });
    if (/^\/(?:pilotage\/(?:pilotage\.(?:js|css)|config\.js|manifest\.webmanifest|icons\/pilot[.\w-]+)|js\/vendor\/supabase-js-[\d.]+\.js)$/.test(chemin)) {
      return route.fulfill({ path: path.join(racine, chemin) });
    }
    return route.abort();
  });
  await page.goto(origine + "/pilotage/");
  await expect(page.locator("#cxGoogle")).toBeVisible();
  expect(erreurs).toEqual([]);
  expect(await page.evaluate(() => window.controlesCSP)).toEqual([]);
  // Témoin inoffensif pour vérifier que la politique est effectivement appliquée.
  await page.evaluate(() => {
    const s = document.createElement("script");
    s.textContent = "window.temoinCSP = true";
    document.head.append(s);
  });
  await expect.poll(() => page.evaluate(() => window.controlesCSP)).toContain("script-src-elem");
  expect(await page.evaluate(() => window.temoinCSP)).toBeUndefined();
});

test("site principal : mesurer localement les scripts et attributs intégrés du build", async ({ page }, infos) => {
  test.setTimeout(150000);
  const artefact = process.env.PASSIO_CIBLE === "dist"
    ? path.join(racine, "dist/index.html") : infos.outputPath("site/index.html");
  if (process.env.PASSIO_CIBLE !== "dist") {
    execFileSync(process.execPath, ["scripts/build.js", artefact], { cwd: racine, timeout: 120000 });
  }
  // Interdire les ressources sur cette seule copie. Ne transmettre aucun rapport.
  await page.route(origine + "/", route => route.fulfill({
    contentType: "text/html; charset=utf-8", path: artefact,
    headers: { "Content-Security-Policy": "default-src 'none'; script-src 'none'; base-uri 'none'" },
  }));
  await page.goto(origine + "/");
  const mesures = await page.evaluate(() => ({
    scriptsIntegres: document.querySelectorAll("script:not([src])").length,
    attributsEvenement: [...document.querySelectorAll("*")].reduce((n, el) =>
      n + el.getAttributeNames().filter(nom => /^on[a-z]+$/.test(nom)).length, 0),
    bases: document.querySelectorAll("base").length,
  }));
  console.log("Mesure CSP locale du HTML initial", JSON.stringify(mesures));
  expect(mesures.bases).toBe(0);
  // Comparer les textes que le navigateur a réellement analysés, sans
  // réutiliser la lecture de balises du build. Les 48 scripts restent bloqués
  // ici par la politique HTTP indépendante de cette seule page de mesure.
  const conforme = await page.evaluate(async (sources) => {
    const metas = document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]');
    const scripts = [...document.scripts];
    if (metas.length !== 1 || metas[0].parentNode !== document.head || !scripts.length) return false;
    if (scripts.some(s => s.attributes.length || !(metas[0].compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING))) return false;
    const sommes = await Promise.all(scripts.map(async s => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.textContent));
      return "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'";
    }));
    return metas[0].content === "script-src-elem " + [...sources, ...sommes].join(" ") + ";";
  }, politique.match(/(?:^|; *)script-src ([^;]+);/)[1].split(/\s+/).filter(s => s !== "'unsafe-inline'"));
  expect(conforme).toBe(true);

  // La migration peut réduire ces deux plafonds jusqu'à zéro.
  expect(mesures.scriptsIntegres).toBeLessThanOrEqual(48);
  expect(mesures.attributsEvenement).toBeLessThanOrEqual(192);
  await expect.poll(() => page.evaluate(() =>
    window.scriptsIntegresBloques
  )).toBe(mesures.scriptsIntegres);
});
