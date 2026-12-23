// MESURER LA CHARGE D'UN DOUBLE-CLIC (2026-12-23) — ce que le lanceur dit, et ce qu'il ne doit pas confondre.
//   ① le bilan se lit sans être du métier, et dit « ne tient plus » quand un palier lâche ;
//   ② une mesure pendant laquelle la CI se servait aussi de la copie est signalée — y compris quand elle arrive
//      entre deux regards ;
//   ③ le lanceur extrait tout ce que l'outil importe : sorti du dépôt, il démarre.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { bilan, paliersPartages } from "../../scripts/mesurer-la-charge.mjs";

const palier = (taille, ok, p95 = 120, motifs = []) => ({ taille, http: { p50Ms: 78, p95Ms: p95, erreurs: ok ? 0 : 3, tentatives: 1044 }, verdict: { ok, motifs } });
const phase = (nom, taille, t) => ({ phase: nom, palier: taille, date: new Date(t).toISOString() });
const T = Date.parse("2026-12-23T21:00:00Z"), MIN = 60000;

test("① le bilan : ce qui tient, ce qui lâche et pourquoi, en français", () => {
  const r = { date: "2026-12-23T21:00:00.000Z", paliers: [palier(25, true), palier(50, true), palier(100, false, 2270, ["P95_HTTP_SUP_1000_MS", "MOTIF_NEUF"])], nettoyage: { ok: true } };
  const t = bilan(r);
  assert.match(t, /^Mesure de charge du 2026-12-23 à 21:00 \(UTC\), sur la copie de test/);
  assert.match(t, / 25 personnes : tient\n {7}95 % des réponses en moins de 0,12 s \(la moitié : 0,08 s\), 0 erreur\(s\) sur 1044/);
  assert.match(t, / 100 personnes : NE TIENT PLUS\n {7}95 % des réponses en moins de 2,27 s .*\n {7}ce qui a lâché : les réponses dépassent une seconde, MOTIF_NEUF/);
  assert.match(t, /Tenu sans faiblir : 50 personnes à la fois\.\nLa copie a été rendue propre\./);
  // Rien de mesuré, ou une copie laissée sale : dit, jamais tu.
  const rate = bilan({ date: r.date, paliers: [], erreur: "CLES_STAGING_MANQUANTES", nettoyage: { ok: false } });
  assert.match(rate, /Aucun palier mesuré\.[\s\S]*Arrêtée avant la fin : CLES_STAGING_MANQUANTES\n⚠️ La copie n'a pas été entièrement nettoyée/);
});

test("② la CI sur la copie pendant un palier : ce palier-là est à refaire, les autres non", () => {
  const rapport = { phases: [phase("mesure", 25, T), phase("fin_mesure", 25, T + 90e3), phase("mesure", 50, T + 5 * MIN), phase("fin_mesure", 50, T + 5 * MIN + 90e3)] };
  const vue = (minute, occupee) => ({ quand: T + minute * MIN, occupee });
  assert.deepEqual(paliersPartages(rapport, [vue(-1, false), vue(0.5, false), vue(2, false), vue(4, false), vue(7, false)]), {});
  assert.deepEqual(paliersPartages(rapport, [vue(-1, false), vue(1, true), vue(2, false), vue(4, false), vue(7, false)]), { 25: true });
  // Arrivée entre deux regards : vue juste après la mesure, elle a pu en gêner la fin.
  assert.deepEqual(paliersPartages(rapport, [vue(-1, false), vue(2, false), vue(4, false), vue(7, true)]), { 50: true });
  assert.deepEqual(paliersPartages({}, []), {});
  assert.match(bilan({ date: "2026-12-23T21:00:00.000Z", paliers: [palier(25, true)], nettoyage: { ok: true } }, { 25: true }), /25 personnes : tient — la CI s'en servait aussi : à refaire/);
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
