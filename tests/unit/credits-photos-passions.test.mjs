// ══════════════════════════════════════════════════════════════════════════
// CRÉDITS DES PHOTOS DU CATALOGUE — UN CRÉDIT REQUIS N'EST JAMAIS PUBLIÉ VIDE
// (2026-12-05, issue #1209)
// ──────────────────────────────────────────────────────────────────────────
// Les mentions légales promettaient « l'auteur et la licence de chacune » ;
// les 2 009 entrées de data/passions-photos-credits.json avaient ces deux
// champs vides, et « Photographier les aurores » (Mortimer Bay-1.jpg) ne
// montrait qu'un lien. Ce banc refuse :
//   ① une entrée À MOITIÉ remplie (licence sans auteur hors domaine public,
//      auteur sans licence) : elle passerait pour un crédit ;
//   ② un crédit vérifié sous licence Creative Commons sans lien d'acte ;
//   ③ une passion qui hérite d'une photo sans ligne de crédit à reprendre ;
//   ④ le retour du repli « auteur non précisé » et d'une promesse des
//      mentions légales que l'écran ne tient pas.
// Les fonctions éprouvées sont CELLES de l'app (extraites d'app-02), jamais
// une copie.
// ══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const APP02 = fs.readFileSync("js/app-02-state-utils.js", "utf8");
const LEGAL = fs.readFileSync("js/legal-textes.js", "utf8");
const CREDITS = JSON.parse(fs.readFileSync("data/passions-photos-credits.json", "utf8"));

function extraire(nom) {
  const i = APP02.indexOf("\nfunction " + nom + "(");
  assert.ok(i >= 0, nom + " doit exister dans app-02");
  const fin = APP02.indexOf("\n}\n", i + 1);
  assert.ok(fin > i, nom + " : fin introuvable");
  return APP02.slice(i, fin + 3);
}
const F = new Function(
  extraire("_creditPhotoDomainePublic") + extraire("_creditPhotoStatut") + extraire("_creditPhotoLienLicence") +
  "return { statut: _creditPhotoStatut, pd: _creditPhotoDomainePublic, lien: _creditPhotoLienLicence };")();

test("les règles de statut : vérifié, domaine public, à moitié rempli", () => {
  assert.equal(F.statut(["Mortimer Bay-1.jpg", "Tony Cannan", "CC BY-SA 4.0"]), "verifie");
  assert.equal(F.statut(["Mortimer Bay-1.jpg", "", ""]), "non_verifie");
  assert.equal(F.statut(["x.jpg", "", "CC BY 4.0"]), "non_verifie", "une licence BY sans auteur n'est pas un crédit");
  assert.equal(F.statut(["x.jpg", "Quelqu'un", ""]), "non_verifie", "un auteur sans licence n'est pas un crédit");
  assert.equal(F.statut(["x.jpg", "", "Public domain"]), "verifie", "domaine public : le statut suffit");
  assert.equal(F.statut(["x.jpg", "", "CC0"]), "verifie");
  assert.equal(F.statut(["", "A", "CC BY 4.0"]), "non_verifie", "sans fichier, aucune source");
});

test("le lien de l'acte de licence est reconstruit depuis le nom court", () => {
  assert.equal(F.lien("CC BY-SA 4.0"), "https://creativecommons.org/licenses/by-sa/4.0/");
  assert.equal(F.lien("CC BY 2.0 de"), "https://creativecommons.org/licenses/by/2.0/de/");
  assert.equal(F.lien("CC BY-NC-ND 3.0"), "https://creativecommons.org/licenses/by-nc-nd/3.0/");
  assert.equal(F.lien("CC0"), "https://creativecommons.org/publicdomain/zero/1.0/");
  assert.equal(F.lien("GFDL"), null);
});

test("① aucune entrée du catalogue n'est à moitié remplie", () => {
  const photos = CREDITS.photos || {};
  const fautifs = [];
  for (const [id, c] of Object.entries(photos)) {
    assert.ok(Array.isArray(c) && c.length >= 3, id + " : [fichier, auteur, licence]");
    assert.ok(String(c[0] || "").trim(), id + " : fichier source vide");
    const rempli = String(c[1] || "").trim() || String(c[2] || "").trim();
    if (rempli && F.statut(c) !== "verifie") fautifs.push(id);
  }
  assert.deepEqual(fautifs, [], "crédit requis mais incomplet : " + fautifs.slice(0, 20).join(", "));
});

test("② un crédit vérifié sous licence Creative Commons porte un lien d'acte", () => {
  const fautifs = Object.entries(CREDITS.photos || {})
    .filter(([, c]) => F.statut(c) === "verifie" && /^cc/i.test(String(c[2]).trim()) && !F.lien(c[2]))
    .map(([id, c]) => id + " (" + c[2] + ")");
  assert.deepEqual(fautifs, []);
});

test("③ chaque passion héritière renvoie à une ligne de crédit existante", () => {
  const photos = CREDITS.photos || {};
  const orphelins = Object.entries(CREDITS.herite || {}).filter(([, a]) => !photos[a]).map(([id]) => id);
  assert.deepEqual(orphelins, []);
});

test("l'image de « Photographier les aurores » a bien sa ligne de crédit", () => {
  const c = (CREDITS.photos || {})["photo-aurores"];
  assert.ok(c, "photo-aurores doit figurer aux crédits");
  assert.equal(c[0], "Mortimer Bay-1.jpg");
});

test("④ ni repli « auteur non précisé », ni promesse que l'écran ne tient pas", () => {
  assert.doesNotMatch(APP02, /auteur non précisé/);
  assert.doesNotMatch(LEGAL, /L’auteur et la licence de chacune sont indiqués/);
  assert.match(LEGAL, /n’a pas encore été vérifié/);
});
