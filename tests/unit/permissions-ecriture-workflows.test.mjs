// Aucun nouveau droit d'écriture du GITHUB_TOKEN sans inscription explicite (action 03 de l'audit de sécurité).
//
// LA RÈGLE. Pour chaque tâche de chaque .yml/.yaml de .github/workflows, lu par le lecteur fermé du dépôt
// (scripts/lib/yaml-workflow.js) : la carte `permissions` de la TÂCHE si elle existe, même vide (`{}`), sinon
// celle du WORKFLOW — jamais l'union des deux, comme GitHub. Sont refusés : aucune carte déterminable (le
// GITHUB_TOKEN aurait alors les droits par défaut du dépôt), les formes globales (`write-all`, `read-all`) et
// toute autre forme non-carte, une portée ou une valeur inconnue, et toute portée à `write` qui n'est pas
// inscrite ci-dessous sous fichier + id de tâche + portée. Une lecture explicite passe toujours ; retirer ou
// réduire un droit inscrit passe aussi (une inscription devenue inutile ne rougit pas).
//
// MAINTENANCE. Ajouter un droit d'écriture = l'inscrire dans ECRITURES_AUTORISEES avec sa finalité concrète,
// dans la même PR que le workflow, sous la revue critique habituelle. Les finalités ci-dessous ont été relues
// dans les workflows par l'agent qui a écrit ce test : c'est un inventaire, pas une validation humaine.
// Hors champ : les autres identités (SENTINELLE_TOKEN, jetons d'API…) et les valeurs des secrets, jamais lues.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { lireYaml } = require("../../scripts/lib/yaml-workflow.js");

const RACINE = fileURLToPath(new URL("../..", import.meta.url));
const DOSSIER = path.join(RACINE, ".github", "workflows");

// fichier → id de tâche → portée → finalité concrète.
const ECRITURES_AUTORISEES = {
  "claude-code.yml": {
    claude: {
      contents: "pousser la branche claude/issue-… de l'agent",
      issues: "commenter l'issue d'origine (lien de PR, échec)",
      "pull-requests": "ouvrir la PR de l'agent",
    },
  },
  "deploy.yml": {
    governance: { issues: "écrire sur l'issue d'origine le refus d'un correctif de la Sentinelle (label humain)" },
    "retour-issue": { issues: "commenter « déployé » sur les issues fermées par la PR, ou rouvrir l'issue sentinelle" },
  },
  "digest.yml": { composer: { issues: "publier le digest sur une issue" } },
  "disponibilite.yml": { sonde: { issues: "ouvrir ou clore l'issue d'indisponibilité" } },
  "moderation-alerte.yml": { compter: { issues: "ouvrir l'issue d'alerte de modération" } },
  "robot-visiteur.yml": { veille: { actions: "lancer veille-production.yml (gh workflow run) après un échec du parcours" } },
  "rollback.yml": {
    prepare: { contents: "pousser la branche isolée rollback/<run>" },
    brouillon: { "pull-requests": "ouvrir la PR brouillon de rollback" },
  },
  "securite.yml": { statique: { "security-events": "téléverser le rapport d'analyse statique des workflows" } },
  "sentinelle-autonome.yml": { detecter: { issues: "ouvrir ou mettre à jour les issues d'enquête de la Sentinelle" } },
  "sentinelle-distante.yml": { verdict: { issues: "ouvrir ou clore l'issue d'incident de la sonde distante" } },
  "veille-production.yml": { veiller: { issues: "ouvrir ou mettre à jour les issues de la veille de production" } },
};

// https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions
const PORTEES = new Set([
  "actions", "artifact-metadata", "attestations", "checks", "code-quality", "contents", "copilot-requests",
  "deployments", "discussions", "id-token", "issues", "packages", "pages", "pull-requests", "security-events",
  "statuses", "vulnerability-alerts",
]);
function valeurConnue(portee, valeur) {
  if (valeur === "none") return true;
  if (valeur === "read") return portee !== "id-token" && portee !== "copilot-requests";
  return valeur === "write" && portee !== "vulnerability-alerts";
}

const aCle = (o, k) => o !== null && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
const estCarte = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Les défauts de permissions d'un workflow déjà lu ; [] si conforme. */
function defautsPermissions(fichier, doc, autorises = ECRITURES_AUTORISEES) {
  const jobs = aCle(doc, "jobs") ? doc.jobs : null;
  if (!estCarte(jobs) || Object.keys(jobs).length === 0) return [`${fichier} : aucune tâche lisible`];
  // Une forme globale resterait la valeur par défaut de toute tâche ajoutée ensuite.
  if (aCle(doc, "permissions") && !estCarte(doc.permissions)) return [`${fichier} : permissions globales non détaillées`];
  const defauts = [];
  for (const id of Object.keys(jobs)) {
    const ou = `${fichier} › ${id}`;
    if (!estCarte(jobs[id])) { defauts.push(`${ou} : tâche illisible`); continue; }
    const carte = aCle(jobs[id], "permissions") ? jobs[id].permissions : aCle(doc, "permissions") ? doc.permissions : undefined;
    if (carte === undefined) { defauts.push(`${ou} : permissions implicites`); continue; }
    if (!estCarte(carte)) { defauts.push(`${ou} : forme non-carte refusée « ${String(carte).slice(0, 20)} »`); continue; }
    const inscrit = aCle(autorises, fichier) && aCle(autorises[fichier], id) ? autorises[fichier][id] : null;
    for (const portee of Object.keys(carte)) {
      const valeur = carte[portee];
      if (!PORTEES.has(portee)) defauts.push(`${ou} : portée inconnue « ${portee.slice(0, 30)} »`);
      else if (!valeurConnue(portee, valeur)) defauts.push(`${ou} : valeur inconnue pour ${portee}`);
      else if (valeur === "write" && !aCle(inscrit, portee)) defauts.push(`${ou} : écriture non inscrite ${portee}`);
    }
  }
  return defauts;
}

const lire = (fichier, texte) => defautsPermissions(fichier, lireYaml(texte));
const wf = (...lignes) => lignes.join("\n") + "\n";

test("le dépôt : chaque tâche a des permissions déterminables, et chaque écriture est inscrite", () => {
  const fichiers = fs.readdirSync(DOSSIER).filter((f) => /\.ya?ml$/.test(f)).sort();
  assert.ok(fichiers.length > 0, "aucun workflow lu");
  const defauts = fichiers.flatMap((f) => defautsPermissions(f, lireYaml(fs.readFileSync(path.join(DOSSIER, f), "utf8"))));
  assert.deepEqual(defauts, []);
});

test("chaque inscription porte une finalité et une portée connue", () => {
  for (const [f, jobs] of Object.entries(ECRITURES_AUTORISEES))
    for (const [id, portees] of Object.entries(jobs))
      for (const [p, finalite] of Object.entries(portees)) {
        assert.ok(PORTEES.has(p) && valeurConnue(p, "write"), `${f} › ${id} : ${p}`);
        assert.ok(typeof finalite === "string" && finalite.trim().length > 0, `${f} › ${id} › ${p} sans finalité`);
      }
});

test("une nouvelle tâche qui hérite d'une écriture du workflow est refusée", () => {
  const d = lire("digest.yml", wf("on: push", "permissions:", "  issues: write", "jobs:", "  composer:", "    runs-on: x", "  nouvelle:", "    runs-on: x"));
  assert.deepEqual(d, ["digest.yml › nouvelle : écriture non inscrite issues"]);
});

test("un ajout explicite d'écriture sur une tâche inscrite est refusé", () => {
  const d = lire("claude-code.yml", wf("on: push", "jobs:", "  claude:", "    permissions:", "      contents: write", "      actions: write"));
  assert.deepEqual(d, ["claude-code.yml › claude : écriture non inscrite actions"]);
});

test("une dérogation locale vide annule les droits du fichier, sans union", () => {
  assert.deepEqual(lire("n.yml", wf("on: push", "permissions:", "  contents: write", "jobs:", "  x:", "    permissions: {}")), []);
  // La carte de la tâche remplace celle du workflow : l'écriture du fichier ne s'ajoute pas à la lecture locale.
  assert.deepEqual(lire("n.yml", wf("on: push", "permissions:", "  issues: write", "jobs:", "  x:", "    permissions:", "      contents: read")), []);
});

test("les droits implicites sont refusés, y compris dans un nouveau workflow", () => {
  assert.deepEqual(lire("nouveau.yml", wf("on: push", "jobs:", "  x:", "    runs-on: x")), ["nouveau.yml › x : permissions implicites"]);
  assert.deepEqual(lire("nouveau.yml", wf("on: push")), ["nouveau.yml : aucune tâche lisible"]);
});

test("les permissions globales, valeurs et portées inconnues sont refusées", () => {
  for (const g of ["write-all", "read-all"]) {
    assert.equal(lire("n.yml", wf("on: push", `permissions: ${g}`, "jobs:", "  x:", "    permissions: {}")).length, 1, g);
    assert.equal(lire("n.yml", wf("on: push", `permissions: ${g}`, "jobs:", "  x:", "    runs-on: x")).length, 1, g);
    assert.equal(lire("n.yml", wf("on: push", "jobs:", "  x:", `    permissions: ${g}`)).length, 1, g);
  }
  assert.deepEqual(lire("n.yml", wf("on: push", "jobs:", "  x:", "    permissions:", "      issues: admin")), ["n.yml › x : valeur inconnue pour issues"]);
  assert.deepEqual(lire("n.yml", wf("on: push", "jobs:", "  x:", "    permissions:", "      inconnue: read")), ["n.yml › x : portée inconnue « inconnue »"]);
});

test("la lecture des alertes et de la qualité reste possible, les niveaux non pris en charge sont refusés", () => {
  const verifier = ligne => lire("n.yml", wf("on: push", "permissions:", "  " + ligne, "jobs:", "  x:", "    runs-on: x"));
  for (const ligne of ["code-quality: read", "vulnerability-alerts: read", "copilot-requests: none", "id-token: none"]) {
    assert.deepEqual(verifier(ligne), [], ligne);
  }
  for (const ligne of ["id-token: read", "copilot-requests: read", "vulnerability-alerts: write"]) {
    assert.deepEqual(verifier(ligne), [`n.yml › x : valeur inconnue pour ${ligne.split(":")[0]}`]);
  }
});

test("une réduction d'un droit inscrit reste possible", () => {
  assert.deepEqual(lire("claude-code.yml", wf("on: push", "jobs:", "  claude:", "    permissions:", "      contents: write", "      issues: read")), []);
  assert.deepEqual(lire("rollback.yml", wf("on: push", "permissions: {}", "jobs:", "  prepare:", "    runs-on: x")), []);
});

test("une nouvelle tâche à droits de lecture explicites est acceptée", () => {
  assert.deepEqual(lire("nouveau.yaml", wf("on: push", "permissions:", "  contents: read", "jobs:", "  a:", "    runs-on: x", "  b:", "    permissions:", "      issues: read", "      pull-requests: none")), []);
});
