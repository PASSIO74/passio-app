// Job isolé `relancer-ci-sentinelle` (plan de remédiation D-2, 2026-12-02).
// Il détient SENTINELLE_TOKEN : il ne doit RIEN exécuter du dépôt (pas de checkout,
// pas de node/npm, pas d'action tierce), ne tourner que pour une réparation de la
// Sentinelle (trois marques) dont la PR a été ouverte, et n'agir que sur CETTE PR
// (numéro + commit publiés par le job `claude`) — revue adverse du 2026-12-02 : une
// recherche par nom de branche prenait la PR d'un fork du même nom.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const wf = fs.readFileSync(".github/workflows/claude-code.yml", "utf8");
const debut = wf.indexOf("\n  relancer-ci-sentinelle:");
// Dernier job du fichier : son bloc va jusqu'à la fin (vérifié ci-dessous).
const job = wf.slice(debut);
const script = job.slice(job.indexOf("run: |\n") + 7).split("\n").map((l) => l.slice(10)).join("\n");

test("le job existe, dépend de `claude`, n'a aucune permission GITHUB_TOKEN et ferme le fichier", () => {
  assert.ok(debut > 0, "job absent");
  assert.match(job, /needs: claude\n/);
  assert.match(job, /permissions: \{\}/);
  assert.doesNotMatch(job.slice(30), /\n  [a-z][\w-]*:\n/, "aucun job après lui");
});

test("il n'exécute rien du dépôt : ni checkout, ni action, ni node/npm/script, ni git", () => {
  assert.doesNotMatch(job, /uses:/);
  assert.doesNotMatch(script, /\b(node|npm|npx|bash|sh|source)\s+[\w./-]/);
  assert.doesNotMatch(script, /(^|\s)git\s/m);
});

test("trois marques de la Sentinelle, une PR ouverte et l'interrupteur sont exigés", () => {
  const cond = job.slice(job.indexOf("if: |"), job.indexOf("runs-on:"));
  for (const m of ["needs.claude.outputs.pr_ouverte == 'true'", "vars.SENTINELLE_AUTOFUSION != '0'", "contains(github.event.issue.labels.*.name, 'sentinelle')", "startsWith(github.event.issue.title, '[SENTINELLE]')", "author_association == 'OWNER'", "github.event_name == 'issues'"]) {
    assert.ok(cond.includes(m), "condition manquante : " + m);
  }
});

test("ancrage : jamais de recherche par branche, fusion liée au commit publié", () => {
  assert.doesNotMatch(script, /gh pr list/);
  assert.match(script, /isCrossRepository/);
  assert.match(script, /--auto --squash --match-head-commit "\$\{SHA\}"/);
  assert.match(job, /GH_TOKEN: \$\{\{ secrets\.SENTINELLE_TOKEN \}\}/);
  assert.match(wf, /pr_numero: \$\{\{ steps\.publier\.outputs\.pr_numero \}\}\n      sha_publie: \$\{\{ steps\.publier\.outputs\.sha_publie \}\}/);
  assert.match(wf, /echo "pr_numero=\$\{url_pr##\*\/\}" >> "\$GITHUB_OUTPUT"/);
});

// ── Le script EXÉCUTÉ, avec un faux `gh` qui journalise ses appels ──
const SHA = "a".repeat(40);
function jouer(fiche, { reopenEchoue = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relance-"));
  const journal = path.join(dir, "appels.log");
  fs.writeFileSync(path.join(dir, "gh"), `#!/usr/bin/env bash
echo "$*" >> "${journal.split(path.sep).join("/")}"
case "$1 $2" in
  "pr view") printf '%s\n' "${fiche}" ;;
  "pr reopen") ${reopenEchoue ? "exit 1" : "exit 0"} ;;
esac
exit 0
`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "sleep"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "s.sh"), script);
  const r = spawnSync("bash", [path.join(dir, "s.sh").split(path.sep).join("/")], {
    env: { ...process.env, PATH: dir.split(path.sep).join("/") + path.delimiter + process.env.PATH, GH_TOKEN: "x", DEPOT: "o/r", ATTENDUE: "claude/issue-12-345", PR: "77", SHA, NUMERO: "12", GITHUB_STEP_SUMMARY: path.join(dir, "resume.md") },
    encoding: "utf8",
  });
  const appels = fs.existsSync(journal) ? fs.readFileSync(journal, "utf8") : "";
  return { code: r.status, appels, sortie: r.stdout + r.stderr };
}
const bonne = ["false", "claude/issue-12-345", SHA, "main", "app/github-actions", "OPEN"].join("\t");

test("exécuté : la bonne PR est rouverte puis sa fusion armée sur le commit publié", (t) => {
  if (spawnSync("bash", ["-c", "true"]).status !== 0) return t.skip("bash absent");
  const r = jouer(bonne);
  assert.equal(r.code, 0, r.sortie);
  assert.match(r.appels, /pr close 77/);
  assert.match(r.appels, /pr reopen 77/);
  assert.match(r.appels, new RegExp("pr merge 77 --repo o/r --auto --squash --match-head-commit " + SHA));
});

test("exécuté : PR d'un fork, autre commit ou autre auteur = refus AVANT toute fermeture", (t) => {
  if (spawnSync("bash", ["-c", "true"]).status !== 0) return t.skip("bash absent");
  for (const f of [
    bonne.replace(/^false/, "true"),
    bonne.replace(SHA, "b".repeat(40)),
    bonne.replace("app/github-actions", "attaquant"),
    bonne.replace("claude/issue-12-345", "claude/issue-12-999"),
  ]) {
    const r = jouer(f);
    assert.equal(r.code, 1, f);
    assert.doesNotMatch(r.appels, /pr (close|reopen|merge)/, f);
  }
});

test("exécuté : une réouverture impossible est DITE sur l'issue, jamais laissée en silence", (t) => {
  if (spawnSync("bash", ["-c", "true"]).status !== 0) return t.skip("bash absent");
  const r = jouer(bonne, { reopenEchoue: true });
  assert.equal(r.code, 1);
  assert.equal((r.appels.match(/pr reopen 77/g) || []).length, 3);
  assert.match(r.appels, /issue comment 12/);
  assert.doesNotMatch(r.appels, /pr merge/);
});
