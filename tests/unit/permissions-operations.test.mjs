import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";
import { decide } from "./lib/expression-github.mjs";
import { parse } from "./lib/yaml-mini.mjs";
import "./lib/bash-windows.mjs";

const lire = nom => parse(fs.readFileSync(new URL("../../.github/workflows/" + nom + ".yml", import.meta.url), "utf8"));
const distante = lire("sentinelle-distante");
const rollback = lire("rollback");
const realtime = lire("controle-realtime");
const clones = job => job.steps.filter(s => /^actions\/checkout@/.test(s.uses));

test("les trois workflows n'accordent aucun droit par défaut et ne conservent aucun identifiant Git", () => {
  for (const workflow of [distante, rollback, realtime]) {
    assert.equal(workflow.permissions, "{}");
    for (const job of Object.values(workflow.jobs)) {
      for (const s of clones(job)) assert.equal(s.with["persist-credentials"], "false");
    }
  }
  assert.deepEqual(realtime.jobs.controler.permissions, { contents: "read" });
  assert.equal(clones(realtime.jobs.controler).length, 1);
});

test("Sentinelle distante : seul le verdict écrit les issues, sans checkout ni secret de staging", () => {
  const { validation, health, verdict } = distante.jobs;
  assert.deepEqual(validation.permissions, { contents: "read" });
  assert.deepEqual(health.permissions, { contents: "read", issues: "read" });
  assert.deepEqual(verdict.permissions, { issues: "write" });
  assert.equal(verdict.needs, "health");
  assert.equal(verdict.steps.length, 1);
  assert.equal(verdict.steps[0].uses, undefined);
  assert.doesNotMatch(JSON.stringify(verdict), /secrets[.\[]/);
  assert.equal(health.outputs.active, "${{ steps.gate.outputs.active }}");
  for (const id of ["audits", "public", "authz"]) {
    assert.ok(health.steps.some(s => s.id === id));
    assert.equal(health.outputs[id], "${{ steps." + id + ".outcome }}");
    assert.equal(verdict.steps[0].env[id.toUpperCase()], "${{ needs.health.outputs." + id + " }}");
  }
  const publier = (event_name, active, ref = "refs/heads/main") => decide(verdict.if, {
    github: { event_name, ref }, etat: { always: true }, needs: { health: { outputs: { active } } }
  });
  assert.match(verdict.if, /always\(\)/);
  assert.equal(publier("schedule", "true"), true);
  assert.equal(publier("workflow_dispatch", "true"), true);
  assert.equal(publier("schedule", "false"), false);
  assert.equal(publier("schedule", ""), true);
  assert.equal(publier("schedule", null), true);
  assert.equal(publier("pull_request", "true"), false);
  assert.equal(publier("workflow_dispatch", "true", "refs/heads/test"), false);
});

test("le verdict ferme un incident résolu et conserve le statut rouge si le canari échoue", () => {
  // Rejouer le bloc réel. Toutes les commandes GitHub sont simulées, aucune requête réseau.
  const bloc = distante.jobs.verdict.steps[0].run.replaceAll("/tmp/sentinelle.md", "/dev/null");
  for (const [resultat, code, action, health = "success", active = "true"] of [
    ["success", 0, "close"], ["failure", 1, "comment"], ["skipped", 1, "comment"],
    ["success", 1, "comment", "cancelled"], ["success", 1, "comment", "failure"],
    ["success", 1, "comment", "success", ""],
  ]) {
    const r = spawnSync("bash", ["-e", "-c", 'gh() { if [ "$2" = list ]; then echo 42; else echo "$2"; fi; }\n' + bloc], {
      encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: "/dev/null", GITHUB_EVENT_NAME: "schedule",
        HEALTH: health, ACTIVE: active, AUDITS: "success", PUBLIC: "success", AUTHZ: resultat },
    });
    assert.equal(r.status, code, r.error?.message || r.stderr);
    assert.equal(r.stdout.trim().split(/\r?\n/).at(-1), action);
  }
});

test("rollback : écrire la branche et ouvrir le brouillon utilisent des droits distincts", () => {
  const { prepare, brouillon } = rollback.jobs;
  assert.deepEqual(prepare.permissions, { contents: "write" });
  assert.deepEqual(brouillon.permissions, { contents: "read", "pull-requests": "write" });
  assert.equal(brouillon.needs, "prepare");
  assert.equal(clones(brouillon).length, 0);
  assert.equal(clones(prepare)[0].with.ref, "main");
  assert.equal(clones(prepare)[0].with["fetch-depth"], "0");
  const revert = prepare.steps.find(s => s.id === "revert");
  assert.match(revert.run, /git merge-base --is-ancestor "\$\{target\}" HEAD/);
  assert.doesNotMatch(revert.run, /git (?:fetch|push)/);
  const push = prepare.steps.at(-1);
  assert.deepEqual(prepare.steps.filter(s => s.env?.GH_TOKEN), [push]);
  assert.equal(push.env.BRANCH, "${{ steps.revert.outputs.branch }}");
  assert.match(push.run, /git -c credential\.helper= -c 'credential\.https:\/\/github\.com\.helper=!gh auth git-credential' push origin "HEAD:refs\/heads\/\$\{BRANCH\}"/);
  const pr = brouillon.steps.at(-1);
  assert.equal(pr.env.BRANCH, "${{ needs.prepare.outputs.branch }}");
  assert.match(pr.run, /gh pr create .*--base main --head "\$\{BRANCH\}" --draft/);
});
