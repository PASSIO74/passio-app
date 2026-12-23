// MESURER LA CHARGE D'UN DOUBLE-CLIC (2026-12-23) — ce que le lanceur dit, et ce qu'il ne doit pas confondre.
//   ① seuls les paliers réussis sous surveillance complète sont retenus ;
//   ② la CI est vérifiée avant chaque lancement et surveillée pendant les paliers ;
//   ③ le lanceur extrait tout ce que l'outil importe : sorti du dépôt, il démarre.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { attendreCopie, bilan, historiqueCopie, mesurer, paliersPartages, sonderCi } from "../../scripts/mesurer-la-charge.mjs";

const palier = (taille, ok, p95 = 120, motifs = []) => ({ taille, page: 20, dureeMuraleMs: 90_020,
  http: { p50Ms: 78, p95Ms: p95, erreurs: ok ? 0 : 3, tentatives: 1044 }, verdict: { ok, motifs } });
const phase = (nom, taille, t) => ({ phase: nom, palier: taille, page: 20, date: new Date(t).toISOString() });
const T = Date.parse("2026-12-23T21:00:00Z"), MIN = 60000;

test("① le bilan : ce qui tient, ce qui lâche et pourquoi, en français", () => {
  const r = { date: "2026-12-23T21:00:00.000Z", paliers: [palier(25, true), palier(50, true), palier(100, false, 2270, ["P95_HTTP_SUP_1000_MS", "MOTIF_NEUF"])], nettoyage: { ok: true } };
  const t = bilan(r, { 25: false, 50: false, 100: false });
  assert.match(t, /^Mesure de charge du 2026-12-23 à 21:00 \(UTC\), sur la copie de test/);
  assert.match(t, / 25 personnes — réussi \(90,02 s\)\n {7}Réponses HTTP au 95ᵉ centile en 0,12 s, médiane de 0,08 s, 0 erreur\(s\) sur 1044/);
  assert.match(t, / 100 personnes — seuils non atteints .*\n .*2,27 s, .*\n .*les réponses dépassent une seconde, MOTIF_NEUF/);
  assert.match(t, /Essais réussis sans concurrence CI observée à 25 et 50 personnes\./);
  assert.match(t, /Le banc signale un nettoyage réussi\./);
  assert.match(bilan(r), /Aucun palier retenu/);
  // Rien de mesuré, ou une copie laissée sale : dit, jamais tu.
  const rate = bilan({ date: r.date, paliers: [], erreur: "CLES_STAGING_MANQUANTES", nettoyage: { ok: false } });
  assert.match(rate, /Aucun palier mesuré\.[\s\S]*Arrêt avant la fin — CLES_STAGING_MANQUANTES\n⚠️ Nettoyage incomplet/);
});

const vue = (minute, occupee = false) => ({ quand: T + minute * MIN, occupee });
const phases = (taille, minute) => [phase("mesure", taille, T + minute * MIN),
  phase("fin_mesure", taille, T + minute * MIN + 90_100)];

test("② la CI sur la copie pendant un palier : ce palier-là est à refaire, les autres non", () => {
  const rapport = { date: new Date(T).toISOString(), paliers: [palier(25, true), palier(50, true), palier(100, true)],
    phases: [...phases(25, 0.1), ...phases(50, 5.1), ...phases(100, 8.1)], nettoyage: { ok: true } };
  const vues = Array.from({ length: 11 }, (_, i) => vue(i));
  assert.deepEqual(paliersPartages(rapport, vues), { 25: false, 50: false, 100: false });
  vues[1] = vue(1, true);
  vues[9] = vue(9, null);
  const etats = paliersPartages(rapport, vues);
  assert.deepEqual(etats, { 25: true, 50: false, 100: null });
  const texte = bilan(rapport, etats);
  assert.match(texte, /25 personnes — à refaire, CI active ou en attente/);
  assert.match(texte, /100 personnes — à refaire, veille CI incomplète/);
  assert.match(texte, /Essais réussis sans concurrence CI observée à 50 personnes\./);
  assert.doesNotMatch(texte, /(?:25|100) personnes — réussi|Tenu sans faiblir/);
  // Une CI vue juste après peut avoir gêné la fin du palier.
  vues[7] = vue(7, true);
  assert.match(bilan(rapport, paliersPartages(rapport, vues)), /Aucun palier retenu/);
});

test("② aucun vert sans deux bornes, phases cohérentes et surveillance continue", () => {
  const [debut, fin] = phases(25, 0.1);
  const mesure = { phases: [debut, fin] };
  const controles = [vue(0), vue(1), vue(2)];
  for (const vues of [[], [vue(0), vue(1)], [vue(1), vue(2)], [vue(0), vue(2)], [vue(0, null), vue(1), vue(2)],
    [vue(0), vue(1), vue(2, null)], [vue(0), { quand: T + MIN }, vue(2)],
    [{ ...vue(0), fin: T + 10_000 }, vue(1), vue(2)]]) {
    assert.deepEqual(paliersPartages(mesure, vues), { 25: null });
  }
  for (const suite of [[], [debut, fin], [{ ...fin, date: "?" }], [{ ...fin, palier: 50 }],
    [{ ...fin, page: 60 }], [{ ...fin, phase: "nettoyage" }], [fin, debut, fin]]) {
    assert.deepEqual(paliersPartages({ phases: [debut, ...suite] }, controles), { 25: null });
  }
  assert.deepEqual(paliersPartages(mesure, [vue(0, true), vue(1), vue(2)]), { 25: true });
  for (const modification of [{ page: 60 }, { dureeMuraleMs: 91_000 }, { dureeMuraleMs: undefined }]) {
    const r = { ...mesure, paliers: [{ ...palier(25, true), ...modification }] };
    assert.deepEqual(paliersPartages(r, controles), { 25: null });
  }
  assert.deepEqual(paliersPartages({}, []), {});
});

test("② les deux tâches sur la copie comptent, même en attente. Un retour incomplet de gh ne libère rien", () => {
  const reponse = (champ, lignes) => JSON.stringify({ total_count: lignes.length, [champ]: lignes });
  const simuler = (fichier, statut, jobs) => sonderCi(route => {
    if (route.includes("/123/jobs?")) return reponse("jobs", jobs);
    const actif = route.includes("?status=" + statut + "&");
    return reponse("workflow_runs", actif ? [{ id: 123, path: ".github/workflows/" + fichier }] : []);
  });
  for (const [fichier, name] of [["deploy.yml", "Suites production (comptes réels)"], ["sentinelle-distante.yml", "Santé distante PASSIO"]]) {
    assert.ok(fs.readFileSync(".github/workflows/" + fichier, "utf8").includes("name: " + name));
    for (const status of ["in_progress", "pending", "queued", "waiting", "requested"]) {
      assert.equal(simuler(fichier, "in_progress", [{ name, status }]), true);
      if (status !== "in_progress") assert.equal(simuler(fichier, status, []), true);
    }
    assert.equal(simuler(fichier, "in_progress", []), true);
    assert.equal(simuler(fichier, "in_progress", [{ name, status: "completed" }, { name: "Lint", status: "in_progress" }]), false);
  }
  assert.equal(simuler("autre.yml", "queued", []), false);
  assert.equal(sonderCi(() => { throw new Error("gh absent"); }), null);
  for (const json of ["?", "{}", '{"total_count":1,"workflow_runs":[]}', '{"total_count":1,"workflow_runs":[{}]}']) {
    assert.equal(sonderCi(() => json), null);
  }
});

// Réponses de catalogue entièrement synthétiques, sans lancer gh.
const iso = secondes => new Date(T + secondes * 1000).toISOString();
const tache = (debut, fin, tentative = 1) => ({
  name: "Santé distante PASSIO", status: "completed", conclusion: "success",
  run_attempt: tentative, started_at: iso(debut), completed_at: iso(fin),
});
function historiqueSimule(jobs, { totalJobs = jobs.length, totalRuns = 1, run = {} } = {}) {
  const execution = { id: 123, path: ".github/workflows/sentinelle-distante.yml",
    created_at: iso(2), updated_at: iso(116), status: "completed", ...run };
  return historiqueCopie(T, T + 2 * MIN, route => {
    if (route.endsWith("/workflows/deploy.yml/runs?per_page=100"))
      return JSON.stringify({ total_count: 0, workflow_runs: [] });
    if (route.endsWith("/workflows/sentinelle-distante.yml/runs?per_page=100"))
      return JSON.stringify({ total_count: totalRuns, workflow_runs: [execution] });
    if (route.endsWith("/runs/123/jobs?filter=all&per_page=100"))
      return JSON.stringify({ total_count: totalJobs, jobs });
    throw new Error("Lecture inattendue");
  });
}

test("② une tâche commencée et terminée entre deux sondes rend le palier partagé", () => {
  const mesure = { phases: phases(25, 0.1) }, controles = [vue(0), vue(1), vue(2)];
  const historique = historiqueSimule([tache(15, 23)]);
  assert.deepEqual(historique, [{ debut: T + 14_000, fin: T + 24_000 }]);
  assert.deepEqual(paliersPartages(mesure, controles, historique), { 25: true });
  assert.deepEqual(paliersPartages(mesure, controles, null), { 25: null });
  assert.deepEqual(paliersPartages(mesure, [vue(0), vue(1, true), vue(2)], null), { 25: true });
  // La précision à la seconde impose d’inclure la marge au début de la mesure.
  assert.deepEqual(paliersPartages(mesure, controles, historiqueSimule([tache(3, 5)])), { 25: true });
  assert.deepEqual(paliersPartages(mesure, controles, historiqueSimule([tache(3, 4)])), { 25: false });
});

test("② une relance hors du palier n'efface pas les tentatives précédentes", () => {
  const historique = historiqueSimule([
    { ...tache(8, 9), name: "Validation sans secrets" },
    { ...tache(15, 23), conclusion: "failure" },
    { ...tache(35, 44, 2), conclusion: "cancelled" },
    tache(110, 115, 3),
    { ...tache(12, 14), conclusion: "skipped", started_at: null, completed_at: null },
  ]);
  assert.deepEqual(historique, [
    { debut: T + 14_000, fin: T + 24_000 }, { debut: T + 34_000, fin: T + 45_000 },
    { debut: T + 109_000, fin: T + 116_000 },
  ]);
  assert.deepEqual(paliersPartages({ phases: phases(25, 0.1) }, [vue(0), vue(1), vue(2)], historique), { 25: true });
  const enCours = { ...tache(65, 110), status: "in_progress", completed_at: null, conclusion: null };
  assert.deepEqual(historiqueSimule([enCours], { run: { status: "in_progress" } }), [{ debut: T + 64_000, fin: Infinity }]);
});

test("② l'absence de réponse, une page tronquée ou des horaires incohérents ne prouvent pas que la copie était libre", () => {
  assert.equal(historiqueCopie(T, T + MIN, () => { throw new Error("indisponible"); }), null);
  assert.equal(historiqueCopie(T, T + MIN, () => "{}"), null);
  assert.equal(historiqueSimule([tache(18, 19)], { totalRuns: 2 }), null);
  assert.equal(historiqueSimule([tache(18, 19)], { totalJobs: 2 }), null);
  assert.equal(historiqueSimule([tache(45, 37)]), null);
  assert.equal(historiqueSimule([{ ...tache(1, 2), started_at: null }]), null);
  assert.equal(historiqueSimule([]), null);
  assert.deepEqual(historiqueSimule([{ ...tache(1, 2), conclusion: "skipped" }]), []);
});

test("② seule une exécution annulée et terminée sans aucun job libère la copie", () => {
  const run = { status: "completed", conclusion: "cancelled" };
  assert.deepEqual(historiqueSimule([], { run }), []);
  assert.equal(historiqueSimule([], { run: { ...run, status: "queued" } }), null);
  assert.equal(historiqueSimule([], { run: { ...run, conclusion: "success" } }), null);
  assert.equal(historiqueSimule([], { run, totalJobs: 1 }), null);
  assert.equal(historiqueSimule([{ ...tache(3, 5), name: "Lint" }], { run }), null);
  assert.deepEqual(historiqueSimule([tache(3, 5)], { run }), [{ debut: T + 2000, fin: T + 6000 }]);
});

test("② la veille doit retrouver la copie libre, avant le prévol puis avant les paliers", async () => {
  const etats = [true, false];
  assert.equal((await attendreCopie(() => etats.shift(), () => {}, 1)).occupee, false);
  assert.equal(etats.length, 0);
  for (const vues of [[null], [false, null]]) {
    const attendus = vues.length - 1, appels = [];
    await assert.rejects(mesurer("fictif", "25", {
      sonde: () => vues.shift(), historique: () => [], dire() {}, lancerBanc(args) { appels.push(args); return 0; },
    }), /Veille CI indisponible/);
    assert.equal(appels.length, attendus);
    if (attendus) assert.equal(appels[0][0], "--prevol");
  }
});

for (const historique of [[], null]) {
  test("② mesure entièrement simulée avec un historique " + (historique ? "vide" : "indisponible"), async t => {
    t.mock.timers.enable({ apis: ["Date", "setInterval"], now: T });
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "charge-simulee-"));
    const nom = path.join(dossier, "passage");
    const appels = [], bornes = [];
    try {
      const r = await mesurer(nom, "25", {
        dire() {}, sonde: () => false,
        historique(debut, fin) { bornes.push([debut, fin]); return historique; },
        lancerBanc(args) {
          appels.push(args[0]);
          if (args[0] === "--prevol") return 0;
          t.mock.timers.tick(MIN);
          t.mock.timers.tick(MIN);
          t.mock.timers.tick(5000);
          fs.writeFileSync(nom + ".json", JSON.stringify({ date: iso(0), paliers: [palier(25, true)],
            phases: phases(25, 0.1), nettoyage: { ok: true } }));
          return 0;
        },
      });
      assert.deepEqual(appels, ["--prevol", "--paliers"]);
      assert.deepEqual(bornes, [[T, T + 125_000]]);
      assert.equal(r.incomplet, historique === null);
      assert.match(r.texte, historique ? /Essais réussis sans concurrence CI observée à 25 personnes/ : /veille CI incomplète[\s\S]*Aucun palier retenu/);
    } finally {
      if (fs.existsSync(nom + ".json")) fs.unlinkSync(nom + ".json");
      fs.rmdirSync(dossier);
    }
  });
}

test("② rapport absent après un retour normal du banc, le manifeste reste à vérifier", async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "charge-absente-"));
  try {
    await assert.rejects(mesurer(path.join(dossier, "absent"), "25", {
      dire() {}, sonde: () => false, historique: () => [], lancerBanc: () => 0,
    }), /Rapport absent ou illisible.*manifest\.json/);
  } finally { fs.rmdirSync(dossier); }
});

test("② un ancien bilan ou une sortie anormale ne valide pas le passage", async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "charge-bilan-"));
  const nom = path.join(dossier, "passage");
  let appels = 0;
  const banc = {
    dire() {}, sonde: () => false, historique: () => [], lancerBanc: async (args) => {
      appels++;
      if (args[0] === "--prevol") return 0;
      fs.writeFileSync(nom + ".json", JSON.stringify({ date: new Date().toISOString(),
        paliers: [palier(25, true)], phases: [], nettoyage: { ok: true } }));
      return 1;
    },
  };
  try {
    const r = await mesurer(nom, "25", banc);
    assert.equal(r.incomplet, true);
    assert.match(r.texte, /sans confirmer la fin du passage/);
    await assert.rejects(mesurer(nom, "25", banc), /bilan existe déjà/);
    assert.equal(appels, 2);
  } finally {
    if (fs.existsSync(nom + ".json")) fs.unlinkSync(nom + ".json");
    fs.rmdirSync(dossier);
  }
});

test("③ le lanceur : sans accent (PowerShell de Windows), dernière version en ligne, et tout ce que l'outil importe est extrait", () => {
  const ps1 = fs.readFileSync("scripts/Mesurer-la-charge.ps1", "utf8");
  for (const f of ["scripts/Mesurer-la-charge.ps1", "scripts/Mesurer-la-charge.cmd"]) assert.match(fs.readFileSync(f, "utf8"), /^[\x00-\x7f]*$/, f + " : ASCII seulement");
  const archive = /archive --format=zip -o "\$tmp\/outil\.zip" origin\/main ([^\n]+)/.exec(ps1)[1].trim().split(" ");
  assert.deepEqual(archive, ["scripts", "js/fil-cartes.js"]);
  assert.doesNotMatch(ps1, /njkiyoklssvefstljemx|worktree/, "jamais la production, jamais de dossier de travail git");
  // Le vrai outil, sorti du dépôt avec ces seuls fichiers : il se charge, et refuse de partir sans dossier.
  const ailleurs = fs.mkdtempSync(path.join(os.tmpdir(), "charge-extrait-"));
  try {
    for (const f of archive) fs.cpSync(f, path.join(ailleurs, f), { recursive: true });
    const r = spawnSync(process.execPath, [path.join(ailleurs, "scripts/mesurer-la-charge.mjs")], { encoding: "utf8", cwd: ailleurs });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /❌ --dossier <où écrire> est obligatoire/);
    const plan = JSON.parse(execFileSync(process.execPath, [path.join(ailleurs, "scripts/charge-realiste.mjs"), "--projet", "fcksxofaelcdmmifnwjo", "--paliers", "25,50,100,200", "--pages", "20", "--duree", "90"], { encoding: "utf8", cwd: ailleurs }));
    assert.deepEqual([plan.plan, plan.paliers, plan.pages], [true, [25, 50, 100, 200], [20]], "les options du lanceur sont lisibles par le banc de charge, sans réseau");
  } finally { fs.rmSync(ailleurs, { recursive: true, force: true }); }
});
