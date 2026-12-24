// Pages publiques à adresse fixe (2026-12-19) — scripts/generer-pages-publiques.js.
// Les stores exigent une adresse web pour la politique de confidentialité et pour
// la suppression de compte. Ces pages recopient js/legal-textes.js, seule source.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PAGES, chargerTextes, construire, ecrire } = require("../../scripts/generer-pages-publiques.js");
const racine = path.resolve(import.meta.dirname, "..", "..");
const textes = chargerTextes(racine);
const pages = Object.fromEntries(construire(racine).map((p) => [p.dossier, p.html]));

test("① les six pages attendues par les stores existent", () => {
  assert.deepEqual(PAGES.map((p) => p.dossier),
    ["confidentialite", "conditions", "mentions-legales", "suppression-compte", "aide", "protection-des-mineurs"]);
});

test("② chaque texte légal est celui de js/legal-textes.js, à l'octet près", () => {
  assert.ok(pages["confidentialite"].includes(textes.passioTextePolitique()));
  assert.ok(pages["conditions"].includes(textes.passioTexteCGU()));
  assert.ok(pages["mentions-legales"].includes(textes.passioTexteMentionsLegales()));
});

test("③ la page de suppression donne les deux chemins et l'adresse de l'éditeur, jamais une durée recopiée", () => {
  const html = pages["suppression-compte"];
  assert.ok(html.includes("Supprimer mon compte"), "le bouton est nommé comme dans l'application");
  assert.ok(html.includes("mailto:" + textes.PASSIO_EDITEUR.email), "la demande sans l'application");
  assert.ok(html.includes('href="/confidentialite/"'), "les durées renvoient à la politique");
  assert.doesNotMatch(html.replace(/sous un mois/g, ""), /\d+\s*(jours|mois)/, "aucune durée de conservation recopiée");
});

test("③ bis la page de protection des mineurs dit ce que Google Play exige : l'interdit, l'app, le contact, le signalement", () => {
  const html = pages["protection-des-mineurs"];
  for (const attendu of ["CSAE", "CSAM", "PASSIO", "Benjamin LADAME", "Signaler", "internet-signalement.gouv.fr"]) assert.ok(html.includes(attendu), attendu);
  assert.ok(html.includes("mailto:" + textes.PASSIO_EDITEUR.email));
});

test("④ pages statiques : aucun script, une langue, un titre, des liens entre elles", () => {
  for (const p of PAGES) {
    const html = pages[p.dossier];
    assert.doesNotMatch(html, /<script/i, p.dossier);
    assert.match(html, /<html lang="fr">/, p.dossier);
    assert.match(html, /<title>PASSIO — [^<]+<\/title>/, p.dossier);
    for (const autre of PAGES) if (autre !== p) assert.ok(html.includes('href="/' + autre.dossier + '/"'), p.dossier + " → " + autre.dossier);
  }
});

test("⑤ le build les écrit : <sortie>/<page>/index.html", () => {
  const sortie = fs.mkdtempSync(path.join(os.tmpdir(), "pages-publiques-"));
  try {
    assert.equal(ecrire(racine, sortie), PAGES.length);
    for (const p of PAGES) assert.equal(fs.readFileSync(path.join(sortie, p.dossier, "index.html"), "utf8"), pages[p.dossier]);
    const build = fs.readFileSync(path.join(racine, "scripts", "build.js"), "utf8");
    assert.ok(fs.existsSync(path.join(racine, "scripts", "generer-pages-publiques.js")), "le générateur est à côté de build.js");
    assert.match(build, /require\("\.\/generer-pages-publiques\.js"\)\.ecrire\(root, path\.dirname\(outPath\)\)/);
  } finally { fs.rmSync(sortie, { recursive: true, force: true }); }
});
