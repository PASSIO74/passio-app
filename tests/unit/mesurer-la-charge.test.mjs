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
import { attendreCopie, bilan, mesurer, paliersPartages, sonderCi } from "../../scripts/mesurer-la-charge.mjs";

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

test("② la veille doit retrouver la copie libre, avant le prévol puis avant les paliers", async () => {
  const etats = [true, false];
  assert.equal((await attendreCopie(() => etats.shift(), () => {}, 1)).occupee, false);
  assert.equal(etats.length, 0);
  for (const vues of [[null], [false, null]]) {
    const attendus = vues.length - 1, appels = [];
    await assert.rejects(mesurer("fictif", "25", {
      sonde: () => vues.shift(), dire() {}, lancerBanc(args) { appels.push(args); return 0; },
    }), /Veille CI indisponible/);
    assert.equal(appels.length, attendus);
    if (attendus) assert.equal(appels[0][0], "--prevol");
  }
});

test("② un ancien bilan ou une sortie anormale ne valide pas le passage", async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "charge-bilan-"));
  const nom = path.join(dossier, "passage");
  let appels = 0;
  const banc = {
    dire() {}, sonde: () => false, lancerBanc: async (args) => {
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
