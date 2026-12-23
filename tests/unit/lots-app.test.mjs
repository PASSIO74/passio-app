// ═══════════════════════════════════════════════════════════════════════════
// LES LOTS DE L'APP (2026-12-23) — couper un gros fichier ne change pas un octet de ce que les gens reçoivent
//
// Un lot (`app-08-ui-modals-tour.js`) peut s'écrire en morceaux consécutifs (`app-08a-….js`, `app-08b-….js`).
// Ce que ce banc tient (scripts/lib/sources-app.cjs, scripts/build.js) :
//   ① index.html liste neuf lots, dans l'ordre, et tout fichier `js/app-*` y est ;
//   ② un lot coupé en trois donne EXACTEMENT le même site, page comprise ;
//   ③ un morceau hors de sa place, pas chargé ou sans fin de ligne, un lot absent ou en double : rien ne se construit ;
//   ④ `lireSource` rend le lot recollé, `lotDe` le nom servi d'un morceau.
// Ce qu'il ne voit pas : en développement les morceaux sont des scripts séparés, et un morceau qui se sert AU
// CHARGEMENT d'une fonction déclarée dans le suivant lève. Les suites du navigateur tournent sur ces sources-là.
// ═══════════════════════════════════════════════════════════════════════════
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { LOTS, lotsApp, fichiersApp, lotDe, lireSource } from "../../scripts/lib/sources-app.cjs";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const lire = (f, racine = RACINE) => fs.readFileSync(path.join(racine, f), "utf8");
const bacs = [];
after(() => { for (const b of bacs) fs.rmSync(b, { recursive: true, force: true }); });

/** Une copie du dépôt, juste ce que la construction lit. */
function copie() {
  const bac = fs.mkdtempSync(path.join(os.tmpdir(), "lots-app-"));
  bacs.push(bac);
  for (const e of fs.readdirSync(RACINE)) {
    if ([".git", "node_modules", "dist", "tests", "docs", "dashboard", "migrations", "test-results", "playwright-report"].includes(e)) continue;
    fs.cpSync(path.join(RACINE, e), path.join(bac, e), { recursive: true });
  }
  fs.symlinkSync(path.join(RACINE, "node_modules"), path.join(bac, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  return bac;
}
/** Coupe un lot en `n` morceaux, aux titres `// =====` ou `// ----` de la première colonne, vers des parts égales. */
function couper(bac, nom, n) {
  const [seul, ...autres] = fichiersApp(nom, bac), balise = (f) => `<script src="${f}"></script>`;
  const texte = [seul, ...autres].map((f) => lire(f, bac)).join("");
  const tetes = [...texte.matchAll(/\n(?=\/\/ (?:={5,}|-{4,}) )/g)].map((m) => m.index + 1);
  const debuts = [0], pas = texte.length / n;
  for (let i = 1; i < n; i++) debuts.push(tetes.find((t) => t > Math.max(debuts[i - 1], pas * i)));
  assert.ok(debuts.every((d) => d !== undefined), "assez de titres pour couper " + nom);
  const noms = debuts.map((_, i) => `js/${nom.slice(0, 6)}${"abcdefgh"[i]}-essai.js`);
  noms.forEach((f, i) => fs.writeFileSync(path.join(bac, f), texte.slice(debuts[i], debuts[i + 1])));
  for (const f of [seul, ...autres]) if (!noms.includes(f)) fs.rmSync(path.join(bac, f));
  const page = path.join(bac, "index.html"), html = lire("index.html", bac), bloc = [seul, ...autres].map(balise).join("\n");
  assert.equal(html.split(bloc).length, 2, "les balises du lot se suivent");
  fs.writeFileSync(page, html.replace(bloc, noms.map(balise).join("\n")));
  return noms;
}
function construire(bac) {
  const r = spawnSync(process.execPath, ["scripts/build.js", path.join(bac, "sortie/index.html")], { cwd: bac, encoding: "utf8", env: { ...process.env, COMMIT_REF: "", GITHUB_SHA: "" } });
  return { ok: r.status === 0, dit: r.stdout + r.stderr };
}
function empreintes(dossier, sous = "") {
  return Object.fromEntries(fs.readdirSync(path.join(dossier, sous), { withFileTypes: true }).flatMap((e) => {
    const f = path.posix.join(sous, e.name);
    return e.isDirectory() ? Object.entries(empreintes(dossier, f)) : [[f, fs.readFileSync(path.join(dossier, f)).toString("base64")]];
  }));
}

test("① index.html liste neuf lots dans l'ordre, et aucun fichier js/app-* n'est oublié", () => {
  assert.deepEqual(lotsApp().map((l) => l.nom), LOTS);
  const presents = fs.readdirSync(path.join(RACINE, "js")).filter((f) => /^app-0\d/.test(f)).map((f) => "js/" + f).sort();
  assert.deepEqual([...fichiersApp()].sort(), presents, "un morceau écrit mais pas chargé, ou l'inverse");
  for (const { nom, fichiers } of lotsApp()) assert.deepEqual(fichiers, [...fichiers].sort(), nom + " : les morceaux se rangent dans leur ordre (les bancs SQL lisent app-08*.js)");
});

test("② un lot coupé en trois donne exactement le même site : scripts, page, buildId", () => {
  const avant = copie(), apres = copie();
  const morceaux = ["app-02-state-utils.js", "app-08-ui-modals-tour.js"].map((nom) => couper(apres, nom, 3));
  assert.deepEqual(morceaux.map((m) => m.length), [3, 3]);
  for (const b of [avant, apres]) { const r = construire(b); assert.ok(r.ok, r.dit); }
  const a = empreintes(path.join(avant, "sortie")), b = empreintes(path.join(apres, "sortie"));
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort());
  assert.deepEqual(Object.keys(a).filter((f) => a[f] !== b[f]), [], "octet pour octet");
  assert.ok(Object.keys(a).includes("app/app-08-ui-modals-tour.js"), "le nom servi est celui d'avant");
});

test("③ un morceau hors de sa place, pas chargé ou sans fin de ligne, un lot en double ou absent : rien ne se construit", () => {
  for (const [quoi, changer] of [
    ["dans le désordre", (h) => h.replace('<script src="js/app-03', '<script src="js/app-99').replace(/<script src="js\/app-04[^"]*"><\/script>/, (x) => x + "\n" + '<script src="js/app-03-posts-vlogs.js"></script>')],
    ["un lot absent", (h) => h.replace(/<script src="js\/app-05[^"]*"><\/script>\n/, "")],
    ["un lot en deux endroits", (h) => h.replace("<!-- BUILD:APP-END -->", '<script src="js/app-02z-oubli.js"></script>\n<!-- BUILD:APP-END -->')],
  ]) {
    const html = changer(lire("index.html"));
    assert.throws(() => lotsApp(RACINE, html), /9 lots attendus dans l'ordre/, quoi);
  }
  const bac = copie();
  fs.writeFileSync(path.join(bac, "index.html"), lire("index.html").replace(/<script src="js\/app-05[^"]*"><\/script>\n/, ""));
  const r = construire(bac);
  assert.equal(r.ok, false);
  assert.match(r.dit, /9 lots attendus/);
  // Une balise d'une autre forme ne se lit pas : la construction réussissait, et la production perdait ce morceau.
  const defer = copie(), [, deuxieme] = couper(defer, "app-08-ui-modals-tour.js", 3);
  fs.writeFileSync(path.join(defer, "index.html"), lire("index.html", defer).replace(`<script src="${deuxieme}">`, `<script defer src="${deuxieme}">`));
  const perdu = construire(defer);
  assert.equal(perdu.ok, false);
  assert.match(perdu.dit, /écrit dans js\/, pas chargé : app-08b-essai\.js/);
  // Sans retour à la ligne final, le commentaire qui finit un morceau avalerait la première ligne du suivant.
  const autre = copie(), [premier] = couper(autre, "app-02-state-utils.js", 2);
  fs.appendFileSync(path.join(autre, premier), "// fin");
  const refus = construire(autre);
  assert.equal(refus.ok, false);
  assert.match(refus.dit, /js\/app-02a-essai\.js : il manque le retour à la ligne final/);
  assert.throws(() => lireSource("js/app-02-state-utils.js", autre), /il manque le retour/);
});

test("④ lireSource recolle le lot, lit les autres fichiers tels quels ; lotDe nomme le script servi", () => {
  const bac = copie(), entier = lireSource("js/app-07-ia-explore-irl.js");
  const noms = couper(bac, "app-07-ia-explore-irl.js", 3);
  assert.equal(lireSource("js/app-07-ia-explore-irl.js", bac), entier);
  assert.deepEqual(noms.map(lotDe), Array(3).fill("app-07-ia-explore-irl.js"));
  assert.equal(lotDe("js/telemetry.js"), "telemetry.js");
  assert.equal(lireSource("package.json"), lire("package.json"));
  assert.throws(() => fichiersApp("app-10-inconnu.js"), /lot inconnu/);
});
