// Politique d'automatisation — LES AUTRES EXÉCUTANTS (séparé de
// politique-autonomie.test.mjs le 2026-11-07).
//
// La politique (`supabase/functions/_shared/politique-autonomie.js`) décrit aussi
// des gestes que la fonction `pilotage` n'exécute pas : l'auto-fusion bornée de
// deploy.yml, la relance d'enquête de sentinelle-autonome.yml, le plafond de la
// Sentinelle (scripts/sentinelle-detecter.mjs), la file des messages du client
// (js/app-04). Ce fichier vérifie que ces exécutants appliquent les bornes que la
// politique déclare, et que chaque « appliquePar » désigne un fichier qui existe.
//
// ⚠️ POURQUOI UN FICHIER À PART. politique-autonomie.test.mjs tourne AVANT
// `supabase functions deploy` (edge-functions.yml) : il éprouve le module que la
// fonction emporte. Ces verrous-ci éprouvent la forme d'AUTRES fichiers, que le
// déploiement d'une fonction ne change pas. Dans la même suite, ils auraient lié
// le déploiement des fonctions à deploy.yml, à sentinelle-autonome.yml et au
// client : un correctif de fonction retenu pour une dérive qu'il ne touche pas.
// Ils tournent dans deploy.yml (tests/unit/*.test.mjs, à chaque PR et sur main)
// et dans npm run verif ; l'écart est déclaré dans edge-functions-verrous.test.mjs.
// Mutation éprouvée : porter la borne ASTRA-34 de deploy.yml de 60 à 80 lignes
// → ⑥ rougit.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { POLITIQUE } from "../../supabase/functions/_shared/politique-autonomie.js";
import { MAX_ENQUETES, RECIDIVE_SEUIL, corpsIssue } from "../../scripts/sentinelle-detecter.mjs";
import { CADENCES_VEILLEURS } from "../../supabase/functions/_shared/autonomie.js";
import { VISITEUR } from "../../scripts/veille-production.mjs";

const R = POLITIQUE.runbooks;

test("⑥ le correctif autonome : la politique dit ce que deploy.yml et la Sentinelle appliquent", () => {
  const y = fs.readFileSync(".github/workflows/deploy.yml", "utf8");
  const c = R.correctif_sentinelle;
  const borne = /if \[ "\$\{nb_fichiers\}" -gt (\d+) \] \|\| \[ "\$\{nb_lignes\}" -gt (\d+) \]; then/.exec(y);
  assert.ok(borne, "bornes ASTRA-34 introuvables dans deploy.yml");
  assert.equal(Number(borne[1]), c.limites.fichiersMax);
  assert.equal(Number(borne[2]), c.limites.lignesMax);
  const cas = /\n\s+(js\/\*\.js\|[^)]+)\) ;;/.exec(y);
  assert.ok(cas, "périmètre de la Sentinelle introuvable dans deploy.yml");
  assert.deepEqual(cas[1].split("|"), [...c.perimetre]);
  // Les exclusions : chaque motif que deploy.yml écarte (hors le `*)` final), dans l'ordre.
  // Mutation : retirer un instrument de mesure du `case` de deploy.yml, ou de la politique → rougit.
  const branches = [...y.matchAll(/\n\s+(\S[^)\n]*)\) hors_perimetre="\$\{hors_perimetre\}\$\{file\}"\$'\\n' ;;/g)].filter((m) => m[1] !== "*");
  const ecartes = branches.flatMap((m) => m[1].split("|"));
  assert.ok(ecartes.length >= 3, "exclusions du périmètre introuvables dans deploy.yml : " + JSON.stringify(ecartes));
  assert.deepEqual(ecartes, [...c.exclus], "la politique et deploy.yml n'excluent pas les mêmes fichiers du périmètre autonome");
  // … et ils sont écartés AVANT le périmètre : dans un `case`, le premier motif qui correspond gagne, et
  // `js/*.js` recouvre chaque instrument. Mutation : déplacer la ligne des instruments après `js/*.js` → rougit.
  const instruments = c.exclus.filter((f) => /^js\/[^/*]+\.js$/.test(f));
  assert.ok(instruments.length >= 5, "instruments de mesure introuvables dans la politique");
  // (L'ordre se lit sur la POSITION des branches elles-mêmes, pas sur une recherche de texte : un commentaire
  // qui recopierait la ligne plus haut ne doit pas suffire — relevé par la contre-revue du lot.)
  assert.ok(branches.length > 0 && branches.every((m) => m.index < cas.index),
    "toute exclusion doit être écartée AVANT le motif js/*.js du périmètre");
  // Les TROIS listes disent la même chose : le périmètre CRITIQUE (contre-revue exigée, PR humaine comprise)
  // et la consigne donnée à l'agent. Mutation : oublier un instrument dans l'un des trois → rougit.
  const critique = /\n\s+(\.github\/\*\|[^)\n]+)\)\n\s+critical=true ;;/.exec(y);
  assert.ok(critique, "périmètre critique introuvable dans deploy.yml");
  const consigne = corpsIssue({ fenetreHeures: 24 }, { message: "boum", n: 3, comptes: 1, dernier: "x", exemple: null }, { date: "2026-11-20" });
  for (const f of instruments) {
    assert.ok(critique[1].split("|").includes(f), `${f} : exclu du périmètre autonome mais absent du périmètre critique de deploy.yml`);
    assert.ok(consigne.includes("`" + f + "`"), `${f} : exclu du périmètre autonome mais la consigne de l'issue ne le dit pas à l'agent`);
  }
  // La garde ferme le chemin direct, pas tous (docs/SENTINELLE_AUTONOME.md) : la consigne dit donc aussi le principe.
  assert.match(consigne, /JAMAIS la mesure/, "la consigne doit dire qu'un correctif supprime la cause, jamais la mesure");
  assert.equal(c.limites.enquetesMax, MAX_ENQUETES);
  assert.equal(POLITIQUE.limites.enquetesSimultanees, MAX_ENQUETES);
  assert.equal(c.limites.recidiveApres, RECIDIVE_SEUIL);
  assert.equal(POLITIQUE.limites.recidiveVersHumainApres, RECIDIVE_SEUIL);
});

test("⑦ la relance d'enquête et la file des messages : les bornes sont celles de sentinelle-autonome.yml et du client", () => {
  const w = fs.readFileSync(".github/workflows/sentinelle-autonome.yml", "utf8");
  const r = R.relance_enquete.limites;
  assert.match(w, new RegExp(`\\[ "\\$\\{age\\}" -gt ${r.attenteMin * 60} \\] && \\[ "\\$\\{prs\\}" -eq 0 \\]`), "relance après 20 min");
  assert.match(w, new RegExp(`\\[ "\\$\\{age\\}" -gt ${r.versHumainH * 3600} \\]`), "humain après 6 h");
  const app04 = fs.readFileSync("js/app-04-comments-shop.js", "utf8");
  assert.match(app04, new RegExp(`var MSG_ESSAIS_MAX = ${R.reprise_file_messages.limites.essaisMax};`));
});

test("⑧ chaque « appliquePar » désigne un fichier qui existe", () => {
  for (const [id, r] of Object.entries(R)) {
    const f = r.appliquePar.split(" ")[0];
    assert.ok(fs.existsSync(f), `${id} : ${f} n'existe pas`);
  }
});

// Les veilleurs (2026-12-24) : la veille du pilotage relance deux workflows de GitHub. Ce que la
// politique promet d'eux se vérifie dans LEURS fichiers. Mutations éprouvées : retirer
// `workflow_dispatch:` d'un des deux workflows → ⑨ rougit ; retirer son groupe de concurrence → ⑨
// rougit ; porter `VISITEUR.warn` à 6 sans toucher la politique → ⑨ rougit.
test("⑨ cadence des veilleurs : chaque workflow relancé existe, accepte un lancement à la demande et ne tourne jamais deux fois à la fois ; l'escalade déclarée du robot est celle que la veille de production applique", () => {
  for (const [cle, regle] of Object.entries(CADENCES_VEILLEURS)) {
    const chemin = ".github/workflows/" + regle.fichier;
    assert.ok(fs.existsSync(chemin), cle + " : " + chemin + " n'existe pas");
    const w = fs.readFileSync(chemin, "utf8");
    const declencheurs = w.slice(w.indexOf("\non:\n"), w.indexOf("\nconcurrency:\n"));
    assert.ok(w.indexOf("\non:\n") > 0 && w.indexOf("\nconcurrency:\n") > w.indexOf("\non:\n"), cle + " : `on:` puis `concurrency:`");
    assert.match(declencheurs, /\n  workflow_dispatch:\n/, cle + " : sans `workflow_dispatch`, la relance de la veille rendrait 422");
    assert.match(declencheurs, /\n  schedule:\n    - cron: "/, cle + " : le cron de GitHub reste le filet");
    // Une relance qui arrive pendant un passage ATTEND son tour : jamais deux passages à la fois, et
    // jamais un passage en cours interrompu.
    const concurrence = w.slice(w.indexOf("\nconcurrency:\n"), w.indexOf("\npermissions:\n"));
    assert.match(concurrence, /\n  group: /, cle + " : un groupe de concurrence");
    assert.match(concurrence, /\n  cancel-in-progress: false\n/, cle + " : un passage en cours va au bout");
  }
  assert.equal(VISITEUR.workflow + ".yml", CADENCES_VEILLEURS.visiteur.fichier, "le robot relancé est celui que la veille de production surveille");
  assert.ok(VISITEUR.evenements.includes("workflow_dispatch"), "un passage relancé rajeunit le signal `visiteur`");
  assert.match(R.cadence_visiteur.escalade, new RegExp("attention à " + VISITEUR.warn + " h, alerte à " + VISITEUR.alert + " h dans la veille de production \\(signal `visiteur`\\)"));
  // Après un passage cassé, la relance espacée reste SOUS l'attention « robot muet » : l'échec garde sa seule alerte.
  assert.ok(CADENCES_VEILLEURS.visiteur.apresEchecMs + 30 * 60e3 <= VISITEUR.warn * 3600e3);
  // La veille de production n'a PAS d'alarme « muette » (dit tel quel) : ce que l'escalade promet, c'est une
  // carte de l'écran qui montre l'âge de sa dernière exécution — elle existe, sous ce nom.
  assert.match(R.cadence_veille.escalade, /^aucune alarme dédiée : l'écran du pilotage montre l'âge de sa dernière exécution \(carte « Veille de production »\)/);
  const page = fs.readFileSync("pilotage/pilotage.js", "utf8");
  assert.match(page, /const NOMS = \{ sentinelle: "Sentinelle", veille: "Veille de production", /, "la carte « Veille de production » de l'écran");
  assert.match(page, /carte\(NOMS\[k\], mot, "dernière exécution " \+ ilYA\(r\.le\), coul\)/, "elle montre l'âge du dernier passage");
});
