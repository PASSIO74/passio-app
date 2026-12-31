// LES LARGEURS DE `styles.css` QUE LA FENÊTRE ÉTROITE D'UN ORDINATEUR RÉÉCRIT (2026-12-30).
//
// Sur un ordinateur dont la fenêtre fait moins de 1024 px, `js/ordinateur-colonnes.js`
// garde la disposition du site en RÉÉCRIVANT, dans la feuille chargée, trois textes de
// requête — et ces trois-là seulement :
//     (min-width: 1024px)   « ordinateur »            → la condition tombe
//     (max-width: 1023px)   « téléphone et tablette » → la règle s'éteint
//     (max-width: 599px)    « téléphone, plein écran » → la règle s'éteint
// Tout le reste suit la largeur RÉELLE de la fenêtre. Une règle écrite avec un seuil
// voisin (`max-width: 1024px`, `min-width: 1025px`, `max-width: 600px`, `width >= 1024px`,
// `64em`…) ne serait donc pas reconnue : dans une fenêtre d'ordinateur de 800 px, une
// règle « téléphone » resterait en vigueur sous l'en-tête du site, sans une erreur.
// Ce banc lit la feuille et le module (aucun navigateur) :
//   ① les trois textes existent dans la feuille, sous la forme que le module reconnaît ;
//   ② toute largeur de la feuille s'écrit `(min-width: Npx)` ou `(max-width: Npx)`, jamais
//      niée (`not`) ;
//   ③ entre 500 et 1100 px, un seuil appartient à une liste FERMÉE — en ajouter un,
//      c'est avoir regardé l'écran dans une fenêtre d'ordinateur de cette largeur ;
//   ④ une règle de la fenêtre étroite (`.passio-pc-etroit`) ne vit jamais sous l'un des
//      deux textes « téléphone » : elle s'éteindrait elle-même ;
//   ⑤ la transposition du module, cas par cas (la fonction est lue dans le fichier).
// Fiche : docs/lots-ui/45-ORDINATEUR-COLONNES-2026-12-30.md — verrou navigateur :
// tests/e2e/ordinateur-colonnes.spec.js (⑮ à ㉒).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FEUILLE = fs.readFileSync(path.join(RACINE, "styles.css"), "utf8");
const MODULE = fs.readFileSync(path.join(RACINE, "js", "ordinateur-colonnes.js"), "utf8");
const FICHE = "docs/lots-ui/45-ORDINATEUR-COLONNES-2026-12-30.md";

// Les seuils de largeur connus entre 500 et 1100 px. Les trois premiers sont ceux que le
// module réécrit ; les autres disent « quand il y a la place » et suivent la fenêtre.
const REECRITS = ["min-width:1024", "max-width:1023", "max-width:599"];
const CONNUS = REECRITS.concat([
  "min-width:600", "min-width:900",                       // feuille de confirmation ; cadre, halos, fiche d'activité
  "max-width:520", "max-width:540",                       // visionneuse de story ; fond de page
  "max-width:559", "max-width:619", "max-width:719",      // la fenêtre étroite d'un ordinateur
  "max-width:759", "max-width:799", "max-width:899",
]);

// La feuille sans ses commentaires ni ses chaînes (ils citent des requêtes).
function nue(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
}
// Chaque bloc `@media` : son prélude, son corps (accolades appariées), sa ligne.
function blocsMedia(css) {
  const blocs = [];
  const re = /@media\b([^{;]*)\{/g;
  let m;
  while ((m = re.exec(css))) {
    let i = re.lastIndex, profondeur = 1;
    while (i < css.length && profondeur) { const c = css[i++]; if (c === "{") profondeur++; else if (c === "}") profondeur--; }
    blocs.push({ prelude: m[1].trim().replace(/\s+/g, " "), corps: css.slice(re.lastIndex, i - 1), ligne: css.slice(0, m.index).split("\n").length });
  }
  return blocs;
}
const BLOCS = blocsMedia(nue(FEUILLE));
const serre = (t) => t.replace(/\s+/g, "").toLowerCase();

test("① les trois textes que le module réécrit existent dans la feuille, sous cette forme", () => {
  assert.ok(BLOCS.length > 80, "la feuille n'a pas été lue (" + BLOCS.length + " blocs @media)");
  for (const texte of ["(min-width:1024px)", "(max-width:1023px)", "(max-width:599px)"]) {
    const n = BLOCS.filter((b) => serre(b.prelude).split("and").includes(texte)).length;
    assert.ok(n >= 1, "aucune requête ne porte " + texte + " : le module de la fenêtre étroite ne réécrirait plus rien de ce genre");
  }
  // Et le module les nomme tous les trois, sans espace (c'est ainsi qu'il compare).
  for (const texte of ["(max-width:1023px)", "(max-width:599px)", "(min-width:1024px)"]) {
    assert.ok(MODULE.includes('"' + texte + '"'), "js/ordinateur-colonnes.js ne nomme plus " + texte);
  }
});

test("② une largeur s'écrit `(min-width: Npx)` ou `(max-width: Npx)`, rien d'autre", () => {
  const autres = [];
  for (const b of BLOCS) {
    const p = serre(b.prelude);
    if (!/width/.test(p)) continue;
    // On retire les formes connues ; s'il reste « width », c'est une autre écriture
    // (`width >= 1024px`, `min-width: 64em`, `min-device-width`…).
    const reste = p.replace(/\((?:min|max)-width:\d+px\)/g, "");
    if (/width/.test(reste)) autres.push("ligne " + b.ligne + " : @media " + b.prelude);
  }
  assert.deepEqual(autres, [], "Largeur écrite autrement que `(min|max)-width: Npx` — le module de la fenêtre étroite d'un ordinateur ne la reconnaîtrait pas (" + FICHE + ").");
  // Ni niée : `not screen and (max-width: 599px)` deviendrait `not all` — éteinte, alors
  // que la requête, niée, devrait justement s'appliquer dans la fenêtre étroite.
  const niees = BLOCS.filter((b) => /width/.test(b.prelude) && /(^|[\s,(])not\b/i.test(b.prelude)).map((b) => "ligne " + b.ligne + " : @media " + b.prelude);
  assert.deepEqual(niees, [], "Requête de largeur NIÉE (`not`) : la réécriture de js/ordinateur-colonnes.js ne sait pas la transposer (" + FICHE + ").");
});

test("③ entre 500 et 1100 px, un seuil de largeur appartient à la liste connue", () => {
  const inconnus = [];
  for (const b of BLOCS) {
    const re = /\((min|max)-width:(\d+)px\)/g;
    const p = serre(b.prelude);
    let m;
    while ((m = re.exec(p))) {
      const n = Number(m[2]);
      if (n < 500 || n > 1100) continue;
      if (!CONNUS.includes(m[1] + "-width:" + n)) inconnus.push("ligne " + b.ligne + " : @media " + b.prelude);
    }
  }
  assert.deepEqual(inconnus, [],
    "Nouveau seuil de largeur entre 500 et 1100 px. Dans la fenêtre étroite d'un ordinateur, js/ordinateur-colonnes.js ne réécrit que " +
    "(min-width: 1024px), (max-width: 1023px) et (max-width: 599px). Si la règle dit « ordinateur » ou « téléphone », l'écrire avec l'un de ces " +
    "trois textes ; si elle dit « quand il y a la place », regarder l'écran dans une fenêtre d'ordinateur de cette largeur (cas ⑯ de " +
    "tests/e2e/ordinateur-colonnes.spec.js), puis ajouter le seuil à CONNUS, ici. Fiche : " + FICHE + ".");
});

test("④ une règle de la fenêtre étroite ne vit jamais sous un texte « téléphone »", () => {
  const eteintes = BLOCS.filter((b) => {
    const termes = serre(b.prelude).split(",").some((r) => r.split("and").some((t) => t === "(max-width:1023px)" || t === "(max-width:599px)"));
    return termes && /\.passio-pc-etroit\b/.test(b.corps);
  }).map((b) => "ligne " + b.ligne + " : @media " + b.prelude);
  assert.deepEqual(eteintes, [], "Dans la fenêtre étroite, ces requêtes deviennent `not all` : une règle `.passio-pc-etroit` écrite dessous ne s'applique jamais. Seuils permis : 899, 799, 759, 719, 619, 559 px.");
  // La fenêtre étroite a bien ses règles, hors de ces requêtes.
  assert.ok(/\.passio-pc-etroit\b/.test(nue(FEUILLE)), "aucune règle `.passio-pc-etroit` dans la feuille");
});

test("⑤ la transposition du module, cas par cas", () => {
  const source = (nom) => {
    const m = MODULE.match(new RegExp("\\n  function " + nom + "\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n"));
    assert.ok(m, "fonction " + nom + " introuvable dans js/ordinateur-colonnes.js");
    return m[0];
  };
  const transposer = new Function(source("sansEspace") + source("transposer") + "\nreturn transposer;")();
  const cas = [
    ["(min-width: 1024px)", "all"],
    ["(min-width:1024px)", "all"],
    ["(max-width: 1023px)", "not all"],
    ["(max-width: 599px)", "not all"],
    ["(MAX-WIDTH: 599PX)", "not all"],
    ["(min-width: 1024px) and (pointer: coarse)", "(pointer: coarse)"],
    ["(min-width: 1024px) and (max-width: 1199px)", "(max-width: 1199px)"],
    ["screen and (min-width: 1024px)", "screen"],
    ["(orientation: portrait) and (max-width: 1023px)", "not all"],
    ["(min-width: 1024px), (max-width: 599px)", "all, not all"],
    ["(min-width: 1024px), print", "all, print"],
    // Ce que la fenêtre étroite laisse à la largeur réelle : aucun changement (null).
    ["(min-width: 1200px)", null],
    ["(max-width: 899px)", null],
    ["(min-width: 900px)", null],
    ["(min-width: 600px)", null],
    ["(max-width: 480px)", null],
    ["(pointer: coarse)", null],
    ["(prefers-reduced-motion: reduce)", null],
    ["(max-width: 1023.98px)", null],
    // Déjà transposé : la seconde passe ne change plus rien (une feuille relue reste telle quelle).
    ["all", null],
    ["not all", null],
  ];
  for (const [entree, attendu] of cas) {
    assert.equal(transposer(entree), attendu, "transposer(" + JSON.stringify(entree) + ")");
  }
});
