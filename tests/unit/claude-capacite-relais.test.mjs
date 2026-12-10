// #1232 : éprouve le diagnostic RÉEL, jamais une copie, sans réseau ni compte.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "./lib/yaml-mini.mjs";
import "./lib/bash-windows.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workflow = parse(fs.readFileSync(path.join(racine, ".github/workflows/claude-code.yml"), "utf8"));
const diagnostic = workflow.jobs.claude.steps.find(s => s.id === "diagnostic");
const echec = workflow.jobs.claude.steps.find(s => s.name === "Signaler l'échec sur l'issue");
const extrait = /node <<'NODE'\n([\s\S]*?)\nNODE/.exec(diagnostic.run);
assert.ok(extrait, "script Node réel présent");
const code = extrait[1];
const marker = "<!-- passio:claude-capacite:v1 QUOTA_EPUISE -->";
const envMinimal = Object.fromEntries(["PATH", "SystemRoot", "WINDIR", "HOME", "TEMP", "TMP"].filter(k => process.env[k]).map(k => [k, process.env[k]]));
function bac(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "passio-capacite-"));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function jouer(events, outcome, ndjson = false) {
  return bac(dir => {
    const trace = path.join(dir, "trace.json"), out = path.join(dir, "out");
    fs.writeFileSync(trace, ndjson ? events.map(x => JSON.stringify(x)).join("\n") : JSON.stringify(events));
    fs.writeFileSync(out, "");
    const r = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", env: { ...envMinimal, EXECUTION_FILE: trace, GITHUB_OUTPUT: out, CLAUDE_OUTCOME: outcome, CANARI_PROPRIETAIRE: "" }, timeout: 5000 });
    assert.equal(r.status, 0, r.stderr);
    return { sortie: fs.readFileSync(out, "utf8"), logs: r.stdout + r.stderr };
  });
}
const resultat = {
  "type": "result",
  "subtype": "success",
  "is_error": true,
  "num_turns": 1,
  "result": "You've hit your weekly limit resets 1am (UTC)",
  "permission_denials": []
};
const cas = [
  [
    "message observé",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've hit your weekly limit resets 1am (UTC)",
      "permission_denials": []
    },
    "failure",
    true
  ],
  [
    "limite journalière",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've reached your daily limit.",
      "permission_denials": []
    },
    "failure",
    true
  ],
  [
    "apostrophe typographique",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You’ve hit your weekly limit — resets 1am (UTC)",
      "permission_denials": []
    },
    "failure",
    true
  ],
  [
    "succès qui cite la limite",
    {
      "type": "result",
      "subtype": "success",
      "is_error": false,
      "num_turns": 1,
      "result": "You've hit your weekly limit resets 1am (UTC)",
      "permission_denials": []
    },
    "success",
    false
  ],
  [
    "succès de l’action",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've hit your weekly limit resets 1am (UTC)",
      "permission_denials": []
    },
    "success",
    false
  ],
  [
    "action annulée",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've hit your weekly limit resets 1am (UTC)",
      "permission_denials": []
    },
    "cancelled",
    false
  ],
  [
    "erreur de code",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "The quota check failed in the application",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "quota dans une citation",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "The log said: You've hit your weekly limit resets 1am (UTC)",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "HTTP 429 générique",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "HTTP 429 Too many requests",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "authentification",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "Unauthorized (401)",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "texte hostile multiligne",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've hit your weekly limit\n::error::secret-fixture",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "texte long",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You've hit your weekly limit resets 1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "permission_denials": []
    },
    "failure",
    false
  ],
  [
    "pas de trace terminale",
    {
      "type": "system",
      "subtype": "init",
      "result": "You've hit your weekly limit resets 1am (UTC)"
    },
    "failure",
    false
  ],
  [
    "limite sans heure",
    {
      "type": "result",
      "subtype": "success",
      "is_error": true,
      "num_turns": 1,
      "result": "You have reached your usage limit",
      "permission_denials": []
    },
    "failure",
    true
  ]
];
for (const [nom, event, outcome, attendu] of cas) test(nom, () => {
  const r = jouer([event], outcome);
  assert.equal(r.sortie, attendu ? "capacite=QUOTA_EPUISE\n" : "");
  assert.equal(r.logs.includes("Capacité Claude : QUOTA_EPUISE"), attendu);
  assert.ok(!r.logs.includes("secret-fixture"));
  assert.ok(!r.logs.includes(resultat.result));
});
test("JSONL et dernier résultat terminal uniquement", () => {
  assert.equal(jouer([{ type: "system", subtype: "init" }, resultat], "failure", true).sortie, "capacite=QUOTA_EPUISE\n");
  assert.equal(jouer([resultat, { ...resultat, result: "Erreur inconnue" }], "failure").sortie, "");
});
test("liaison réelle avec le statut de la marche Claude et la sortie du diagnostic", () => {
  assert.equal(diagnostic.env.CLAUDE_OUTCOME, '${{ steps.claude.outcome }}');
  assert.equal(echec.env.CAPACITE_CLAUDE, '${{ steps.diagnostic.outputs.capacite }}');
});
for (const [nom, valeur, attendu] of [["quota", "QUOTA_EPUISE", true], ["absent", "", false], ["entrée hostile", "QUOTA_EPUISE\n@claude secret-fixture", false]]) test("commentaire : " + nom, () => bac(dir => {
  const temp = dir.replaceAll("\\", "/");
  const r = spawnSync("bash", ["--noprofile", "--norc", "-c", "gh() { return 0; }\n" + echec.run], { encoding: "utf8", env: { ...envMinimal, RUNNER_TEMP: temp, MODE_AUTH: "TEST", MODELE: "TEST", AUTH_REELLE: "TEST", ATTENDUE: "test", EVENEMENT: "issues", LIEN: "https://example.test/run/1", NUMERO: "1", DEPOT: "o/r", CAPACITE_CLAUDE: valeur }, timeout: 5000 });
  assert.equal(r.status, 0, r.stderr);
  const corps = fs.readFileSync(path.join(dir, "echec.md"), "utf8");
  assert.equal(corps.includes(marker), attendu);
  assert.ok(!corps.includes("secret-fixture"));
  assert.ok(!corps.includes("@claude"));
}));
