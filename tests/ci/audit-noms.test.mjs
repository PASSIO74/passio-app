// Banc de l'audit des noms (scripts/audit-noms.js). Dans tests/ci et non tests/unit : il lui faut `acorn`,
// installé par `npm ci` dans le job `gates-artefact`, où deploy.yml le lance juste avant l'audit lui-même.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { analyser } = createRequire(import.meta.url)("../../scripts/audit-noms.js");
const lire = (...sources) => { const r = analyser(sources.map((source, i) => ({ nom: "f" + i, source }))); return { inconnus: r.inconnus.map((x) => x.nom), ecrasees: r.ecrasees.map((x) => x.nom) }; };
const PROPRE = { inconnus: [], ecrasees: [] };

test("① une fonction fantôme se voit, où qu'elle soit appelée", () => {
  assert.deepEqual(lire("function a(){ if (x()) return; }").inconnus, ["x"]);
  assert.deepEqual(lire("const o = { f(){ return fantome(1); } };").inconnus, ["fantome"]);
  assert.deepEqual(lire("function a(b = manque()){ return `${autre()}`; }").inconnus, ["manque", "autre"]);
  assert.deepEqual(lire("function a(){ inconnue = 1; }").inconnus, ["inconnue"], "une globale implicite est une faute de frappe");
  assert.deepEqual(lire("function a(){ return; morte(); }").inconnus, ["morte"], "même dans du code mort");
  assert.deepEqual(lire("class A { x = nulle(); static { rien(); } }").inconnus, ["nulle", "rien"]);
});

test("② ce qui existe ne crie pas : autre fichier, window.X, navigateur, paramètre, portée, garde", () => {
  assert.deepEqual(lire("function a(){ b(); C.d; }", "function b(){} const C = {};"), PROPRE);
  assert.deepEqual(lire("function a(){ posee(); }", "window.posee = function(){};"), PROPRE);
  assert.deepEqual(lire("function a({ p, q: [r] }, ...s){ return p + r + s + arguments.length + document.title; }"), PROPRE);
  assert.deepEqual(lire("function a(){ hissee(); { let z = 1; z; } for (const i of [1]) i; try {} catch (e) { e; } function hissee(){} }"), PROPRE);
  assert.deepEqual(lire("function a(){ z; { let z = 1; } }").inconnus, ["z"], "un `let` ne sort pas de son bloc");
  assert.deepEqual(lire("function a(o){ return { cle: 1, [o]: o.prop, m(){} }; }"), PROPRE, "une clé ou une propriété n'est pas un nom");
  assert.deepEqual(lire("if (typeof peutEtre === 'function') peutEtre();"), PROPRE);
  assert.deepEqual(lire("if (window.Turn) Turn.render();"), PROPRE);
  assert.deepEqual(lire("if (typeof x === 'function') x();", "x();").inconnus, ["x"], "la garde d'un fichier ne couvre pas l'autre");
  // Trouvés en relecture : deux faux verts.
  assert.deepEqual(lire("function a(v){ return typeof v; } function b(){ v(); }").inconnus, ["v"], "`typeof` d'une LOCALE ne garde rien");
  assert.deepEqual(lire("function a(){ var self = this; self.x = 1; }", "x();").inconnus, ["x"], "`self` est souvent `this` : il ne déclare pas de globale");
  assert.deepEqual(lire("window.absente();").inconnus, ["absente"], "`window.X()` sans garde est un appel");
  assert.deepEqual(lire("if (window.x) window.x(); window.y?.(); function F(){ return new.target; }"), PROPRE);
});

test("③ une fonction globale écrasée par une valeur se voit (le défaut du bouton « Message »)", () => {
  assert.deepEqual(lire("function origine(id){ origine = id || null; }").ecrasees, ["origine"]);
  assert.deepEqual(lire("function a(){}", "function b(){ a = 3; }").ecrasees, ["a"]);
  assert.deepEqual(lire("function a(){}", "a++; [a] = [1]; for (a of []) ;").ecrasees, ["a", "a", "a"]);
  assert.deepEqual(lire("function a(){}", "function b(a){ a = 3; } function c(){ let a; a = 1; }"), PROPRE, "une locale du même nom n'écrase rien");
  assert.deepEqual(lire("function a(){}", "a = function(){};"), PROPRE, "une enveloppe reste une fonction");
});
