// Les sorties de sauvegarde n'entrent pas dans le dépôt PUBLIC, et rien d'autre n'est masqué avec elles.
// Le .gitignore du dépôt est COPIÉ dans un dépôt git neuf, sous un dossier temporaire, avec des chemins
// fictifs ; git y est lancé sans configuration globale ni système (HOME, XDG_CONFIG_HOME et
// core.excludesFile neutralisés) : le verdict ne dépend ni du poste, ni d'un dépôt englobant.
// Aucune sauvegarde, aucune clé, aucun dossier utilisateur n'est lu ; aucun réseau.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const GITIGNORE = fs.readFileSync(path.join(RACINE, ".gitignore"), "utf8");

/** Chemins fictifs qui DOIVENT être ignorés. */
const IGNORES = [
  "sauvegarde/passio-sauvegarde-2026-12-28.tar.gz.age",
  "sauvegarde/rapport.json",
  "passio-sauvegarde-2026-12-28T10-00-00.tar.gz.age",
  "medias-passio-sauvegarde-2026-12-28T10-00-00.tar.gz.age",
  "un/sous/dossier/passio-sauvegarde-2026-12-28.tar.gz.age",
  "un/sous/dossier/medias-passio-sauvegarde-2026-12-28.tar.gz.age",
  // Protections déjà en place, conservées.
  ".passio/sauvegardes/fictif.json",
  ".passio/sauvegardes-chiffrees/fictif.tar.gz.age",
];

/** Témoins ordinaires qui DOIVENT rester visibles. */
const VISIBLES = [
  "scripts/sauvegarde-donnees.js",
  "tests/unit/sauvegarde-verifier.test.mjs",
  "docs/sauvegarde.md",
  "docs/sauvegarde/README.md",
  "un/sous/dossier/sauvegarde/note.md",
  "config/destinataires.age",
  "autre-archive.tar.gz.age",
  "passio-sauvegarde-notes.md",
  "passio-sauvegarde-2026.tar.gz.age.md",
];

function gitDisponible() {
  return spawnSync("git", ["--version"], { encoding: "utf8" }).status === 0;
}

function depotIsole(t) {
  const bac = fs.mkdtempSync(path.join(os.tmpdir(), "passio-gitignore-"));
  t.after(() => fs.rmSync(bac, { recursive: true, force: true }));
  // Git pour Windows ne peut pas ouvrir os.devNull comme fichier de configuration.
  // Un fichier vide hors du dépôt sert aussi de liste d’exclusions vide, sur tous les systèmes.
  const vide = path.join(bac, "vide");
  fs.writeFileSync(vide, "", { flag: "wx" });
  const maison = path.join(bac, "_maison");
  const depot = path.join(bac, "depot");
  fs.mkdirSync(maison);
  fs.mkdirSync(depot);
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("GIT_")) env[k] = v;
  Object.assign(env, {
    HOME: maison,
    XDG_CONFIG_HOME: maison,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: vide,
    GIT_CEILING_DIRECTORIES: bac,
  });
  const git = (...args) => spawnSync("git", ["-c", "core.excludesFile=" + vide, ...args], { cwd: depot, env, encoding: "utf8" });
  const init = git("init", "-q");
  assert.equal(init.status, 0, init.stderr);
  fs.writeFileSync(path.join(depot, ".gitignore"), GITIGNORE);
  for (const p of [...IGNORES, ...VISIBLES]) {
    fs.mkdirSync(path.join(depot, path.dirname(p)), { recursive: true });
    fs.writeFileSync(path.join(depot, p), "");
  }
  return git;
}

test("le .gitignore exclut les sorties de sauvegarde et laisse visibles les témoins ordinaires", (t) => {
  if (!gitDisponible()) return t.skip("git absent de ce banc");
  const git = depotIsole(t);

  for (const p of IGNORES) {
    const r = git("check-ignore", "-q", "--", p);
    assert.equal(r.status, 0, `devrait être ignoré : ${p} ${r.stderr}`);
  }
  const dossier = git("check-ignore", "-q", "--", "sauvegarde");
  assert.equal(dossier.status, 0, "le dossier sauvegarde/ à la racine devrait être ignoré");
  for (const p of VISIBLES) {
    const r = git("check-ignore", "-q", "--", p);
    assert.equal(r.status, 1, `ne devrait pas être ignoré : ${p} ${r.stderr}`);
  }

  // Contre-épreuve par ce que `git add` verrait réellement.
  const autres = git("ls-files", "--others", "--exclude-standard");
  assert.equal(autres.status, 0, autres.stderr);
  const vus = new Set(autres.stdout.split("\n").filter(Boolean));
  for (const p of IGNORES) assert.ok(!vus.has(p), `proposé à l'ajout : ${p}`);
  for (const p of VISIBLES) assert.ok(vus.has(p), `masqué à tort : ${p}`);
});

test("les règles restent étroites : ancrées ou au nom exact, sans motif global sur .age", () => {
  const lignes = GITIGNORE.split(/\r?\n/).map((l) => l.trim());
  for (const r of ["/sauvegarde/", "passio-sauvegarde-*.tar.gz.age", "medias-passio-sauvegarde-*.tar.gz.age"]) {
    assert.ok(lignes.includes(r), `règle absente : ${r}`);
  }
  for (const large of ["*.age", "*.tar.gz.age", "*.tar.gz", "sauvegarde/", "*sauvegarde*"]) {
    assert.ok(!lignes.includes(large), `motif trop large : ${large}`);
  }
});
