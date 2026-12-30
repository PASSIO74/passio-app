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
const sourcesScripts = politique.match(/(?:^|; *)script-src ([^;]+);/)[1].split(/\s+/).filter(s => s !== "'unsafe-inline'");
// Action 09 de l'audit de sécurité : la balise de l'accueil compilé se termine par
// ce suffixe exact, juste après la dernière empreinte. Ces essais précèdent le
// changement de scripts/build.js (traité à part, après les essais de #1587) : ils
// sont ROUGES sur la politique actuelle et verts une fois la politique modifiée.
const SUFFIXE_ATTRIBUTS = "; script-src-attr 'none';";

// Le vrai artefact : dist/ en passe artefact, sinon un build jetable du test.
function artefactLocal(infos) {
  if (process.env.PASSIO_CIBLE === "dist") return path.join(racine, "dist/index.html");
  const artefact = infos.outputPath("site/index.html");
  execFileSync(process.execPath, ["scripts/build.js", artefact], { cwd: racine, timeout: 120000 });
  return artefact;
}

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
  const artefact = artefactLocal(infos);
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
  // réutiliser la lecture de balises du build. Les 49 scripts restent bloqués
  // ici par la politique HTTP indépendante de cette seule page de mesure.
  const conforme = await page.evaluate(async ([sources, SUFFIXE_ATTRIBUTS]) => {
    const metas = document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]');
    const scripts = [...document.scripts];
    if (metas.length !== 1 || metas[0].parentNode !== document.head || !scripts.length) return false;
    if (scripts.some(s => s.attributes.length || !(metas[0].compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING))) return false;
    const sommes = await Promise.all(scripts.map(async s => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.textContent));
      return "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'";
    }));
    return metas[0].content === "script-src-elem " + [...sources, ...sommes].join(" ") + SUFFIXE_ATTRIBUTS;
  }, [sourcesScripts, SUFFIXE_ATTRIBUTS]);
  expect(conforme).toBe(true);

  // La migration peut réduire ces deux plafonds jusqu'à zéro.
  // 49 depuis le 2026-12-30 : `js/ordinateur-colonnes.js` (un `<script src="js/…">`
  // de plus dans index.html, que le build intègre et empreinte comme les autres —
  // même nombre que `attendus` dans scripts/build.js). Il ne monte qu'avec un
  // module nommé ici, jamais « pour faire passer ».
  expect(mesures.scriptsIntegres).toBeLessThanOrEqual(49);
  expect(mesures.attributsEvenement).toBe(0);
  await expect.poll(() => page.evaluate(() =>
    window.scriptsIntegresBloques
  )).toBe(mesures.scriptsIntegres);
});

// Preuve fonctionnelle : le vrai artefact, servi SANS en-tête de politique, sur
// l'origine fictive. Seule la balise de la page s'applique : un attribut
// d'événement inoffensif est refusé (violation script-src-attr sur le bouton même),
// un écouteur JS ordinaire fonctionne, et les scripts empreintés s'exécutent.
test("site principal : la balise refuse les attributs d'événement, les écouteurs JS marchent", async ({ page }, infos) => {
  test.setTimeout(150000);
  const artefact = artefactLocal(infos);
  const dossier = path.dirname(artefact);
  // Aucune sortie réseau : seule l'origine fictive répond, depuis l'artefact ;
  // tout le reste est refusé par les routes du contexte (beforeEach).
  const sorties = [];
  page.on("requestfinished", r => {
    if (/^(?:https?|wss?):/i.test(r.url()) && !r.url().startsWith(origine + "/")) sorties.push(r.url());
  });
  await page.route(origine + "/**", route => {
    const chemin = decodeURIComponent(new URL(route.request().url()).pathname);
    if (chemin === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", path: artefact });
    const fichier = path.resolve(dossier, "." + chemin);
    if (fichier.startsWith(dossier + path.sep) && fs.existsSync(fichier) && fs.statSync(fichier).isFile()) {
      return route.fulfill({ path: fichier });
    }
    return route.abort();
  });
  const reponse = await page.goto(origine + "/");
  // Pas de faux positif dû à un en-tête de test restrictif : aucun n'est envoyé,
  // la balise est l'unique politique, et ses scripts empreintés ont tourné.
  expect(reponse.headers()["content-security-policy"]).toBeUndefined();
  expect(reponse.headers()["content-security-policy-report-only"]).toBeUndefined();
  const meta = await page.evaluate(() => [...document.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]')].map(m => m.content));
  expect(meta).toHaveLength(1);
  expect(meta[0].startsWith("script-src-elem " + sourcesScripts.join(" ") + " 'sha256-")).toBe(true);
  expect(meta[0].endsWith("'" + SUFFIXE_ATTRIBUTS)).toBe(true);
  expect(await page.evaluate(() => typeof window.__gateReady)).toBe("object");

  await page.evaluate(() => {
    window.attributExecute = false;
    window.ecouteurExecute = false;
    window.violationsBouton = [];
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.id = "temoinAttributCSP";
    bouton.setAttribute("onclick", "window.attributExecute = true");
    bouton.addEventListener("click", () => { window.ecouteurExecute = true; });
    // La violation d'un attribut d'événement vise l'élément lui-même : une
    // violation venue d'ailleurs (rendu de l'app, réseau) n'est pas comptée.
    bouton.addEventListener("securitypolicyviolation", e => {
      window.violationsBouton.push({ directive: e.effectiveDirective, bloque: e.blockedURI, disposition: e.disposition });
    });
    document.body.append(bouton);
    bouton.click();
  });
  await expect.poll(() => page.evaluate(() => window.violationsBouton)).toContainEqual(
    { directive: "script-src-attr", bloque: "inline", disposition: "enforce" });
  expect(await page.evaluate(() => window.controlesCSP)).toContain("script-src-attr");
  expect(await page.evaluate(() => window.ecouteurExecute)).toBe(true);
  expect(await page.evaluate(() => window.attributExecute)).toBe(false);
  expect(sorties).toEqual([]);
});
