#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// AUDIT DES TESTS CREUX — un test qui n'exécute jamais le code de production
// ne garde rien, et il ne se signale JAMAIS tout seul.
//
// Vécu le 2026-08-16 : un spec écrit pour garder un correctif du fil RECOPIAIT
// les deux lignes du correctif dans son `page.evaluate` au lieu d'appeler la
// fonction de production. Il passait, et il serait resté vert après retrait de
// la correction. Repéré en relisant, pas en exécutant — d'où ce script.
//
// C'est le pire des pièges de vérification rencontrés : les autres font croire
// à un échec (on cherche, on trouve), celui-ci fait croire à un succès.
//
// MÉTHODE — volontairement grossière, et c'est assumé.
// Pour chaque spec, on relève les identifiants appelés à l'intérieur des
// `page.evaluate` / `waitForFunction` et on les croise avec les fonctions
// réellement définies dans `js/`. Un spec qui n'en touche AUCUNE ne peut, par
// construction, que vérifier ses propres constructions.
//
// Ce que ce script ne prétend PAS faire : mesurer la couverture. Un spec peut
// appeler une fonction de production et rester creux par ailleurs. Il attrape
// le cas franc — celui qui coûte le plus cher parce qu'il est invisible.
//
// Les specs qui pilotent l'UI (clics, remplissage, assertions sur le DOM)
// exercent le code de production sans le nommer : ils sont donc reconnus par
// leurs marqueurs d'interaction, sinon on croulerait sous les faux positifs.
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { sansCommentairesNiChaines } = require("./audit-tests-isolation.js");
const CI = process.argv.includes("--ci");

// ── 1. Les fonctions réellement définies par l'application ──────────────────
const prod = new Set();
for (const f of fs.readdirSync(path.join(ROOT, "js")).filter((x) => x.endsWith(".js"))) {
  const src = fs.readFileSync(path.join(ROOT, "js", f), "utf8");
  for (const m of src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) prod.add(m[1]);
  for (const m of src.matchAll(/^window\.([A-Za-z_$][\w$]*)\s*=/gm)) prod.add(m[1]);
}

// Pilotage de l'UI : le code de production est exercé par le navigateur, pas
// nommé par le test. Ces marqueurs valent preuve d'exécution réelle.
const UI = /\.(click|fill|press|tap|selectOption|check|hover|dblclick)\s*\(|getByRole|getByText|locator\s*\(|toHaveText|toBeVisible|waitForSelector/;

// Helpers de test qui DÉMARRENT la vraie application : un spec qui les appelle
// exécute tout le boot, même s'il ne nomme ensuite aucune fonction applicative.
// C'est le cas de `cadrage.spec.js`, qui boote puis mesure du CSS calculé — le
// signaler serait un faux positif, et un outil qui crie au loup finit ignoré.
const BOOT = /\b(bootOnboarded|bootInteractions|signupAnonymous|bootVisiteur|poserGateSansPremiereVisite)\s*\(/;
// ⚠️ UN LOCATOR SUR UNE PAGE FABRIQUÉE NE PROUVE RIEN (TCI-05, contre-revue
// Astra, 2026-09-14). `page.setContent("<button>…")` puis `locator("button")`
// satisfaisait le marqueur UI ci-dessus : le gate passait sur un spec qui ne
// touche jamais l'application. Une page réelle, c'est un helper de boot ou un
// `page.goto` — sans l'un des deux, les marqueurs UI ne valent pas preuve.
const PAGE_REELLE = /\bpage\.goto\s*\(|\bgoto\s*\(/;
const PAGE_FABRIQUEE = /\bpage\.setContent\s*\(/;

// Specs dont l'objet n'est PAS l'application en train de tourner, et qui sont
// donc légitimement sans code de production :
//   - un ARTEFACT (build, en-têtes, service worker) ;
//   - une frontière tenue par le SERVEUR (policy RLS, trigger, Edge Function),
//     vérifiée par appels REST bruts. Ces specs-là sont même les plus précieux :
//     ils prouvent que la garantie tient quel que soit le client, y compris un
//     client hostile qui n'exécuterait aucune de nos fonctions. Et une frontière
//     serveur peut se redéployer sans que le dépôt bouge d'une ligne — raison de
//     plus pour la tester depuis l'extérieur.
const ARTEFACTS = new Set([
  "version-skew.spec.js",
  // Partition `prod` / `local` de playwright.config.js (2026-09-02). Il relit la
  // CONFIGURATION et le dossier des specs pour prouver qu'aucune suite créant un
  // compte en production n'a échappé à SUITES_PROD. Il ne pilote pas l'UI et ne
  // le peut pas : ce qu'il garde n'existe que dans un fichier de configuration
  // et dans le workflow de CI. Une suite oubliée là tournerait hors du verrou
  // `passio-e2e-prod` et effacerait les comptes du job prod en plein vol —
  // l'incident du 2026-09-01. Éprouvé par mutation : retirer une entrée de
  // SUITES_PROD le fait rougir en nommant le fichier manquant.
  "projets-playwright.spec.js",
  "user-state-horodatage.spec.js",   // trigger trg_user_state_horodatage (SYNC-CLOCK-012)
  "authz-critical.spec.js",         // la frontière RLS par REST brut : aucune fonction cliente, délibérément (révélé par ASTRA-15, 2026-09-15 — avant, un nom de fonction dans un commentaire le faisait passer)
  "suppression-compte.spec.js",      // Edge Function delete-account (compte + médias)
  // Garde-fou de VOCABULAIRE (ADR-010) : il télécharge les SOURCES réellement
  // servies au navigateur et y cherche des formulations interdites. Il ne pilote
  // pas l'UI, et c'est délibéré — une formulation peut revenir dans une surface
  // qu'aucun test de rendu n'ouvre (tour d'accueil, landing, état vide rare),
  // ce qui est précisément ce qui s'était produit avant ce lot. Vérifier
  // l'artefact servi est donc plus large que piloter un écran, pas plus étroit.
  "adr-010-vocabulaire.spec.js",
  // Parité entre les DEUX chemins de purge des comptes de test : le SQL, source
  // de vérité exécutée par la CLI Supabase liée, et son portage REST, seul
  // utilisable en CI. Le spec compare les deux FICHIERS — tables couvertes,
  // aucune table inventée, et surtout ORDRE identique, que les clés étrangères
  // imposent. Il ne pilote pas l'UI et c'est le but : la dérive qu'il attrape
  // vit dans deux scripts Node, jamais dans le navigateur.
  //
  // ⚠️ Ce n'est pas un test creux au sens de ce script : il n'invente rien, il
  // relit la production. Ce qu'il garde est précisément ce qui a manqué le
  // 2026-09-01 — une purge devenue partielle en silence, qui a laissé les
  // comptes de test s'accumuler en production jusqu'à mettre `main` au rouge.
  "purge-rest-parite.spec.js",

  // Zones sûres iPhone (encoche, barre d'accueil) des panneaux plein écran.
  //
  // ⚠️ Ce spec ne pilote pas l'UI — et c'est la seule façon de mesurer ce qu'il
  // mesure. `env(safe-area-inset-*)` vaut 0 dans un navigateur de bureau, et
  // AUCUNE API de Playwright ne permet de le simuler : `getComputedStyle`
  // rendrait « 14px » exactement pareil avant et après le correctif. Le symptôme
  // — une commande passée sous la barre d'état de l'iPhone — n'est donc pas
  // observable en CI. Ce qui l'est, c'est le CONTRAT DE SOURCE : toute commande
  // ancrée en bord d'écran d'un panneau qui échappe à `.app-shell` doit
  // référencer l'inset correspondant. Le spec relit donc styles.css et
  // index.html, c'est-à-dire les octets réellement servis.
  //
  // Ce qu'il garde : en PWA installée sur iPhone il n'y a NI barre d'adresse NI
  // bouton retour. Une croix de fermeture sous l'encoche enferme le visiteur
  // dans le panneau — ce que le testeur du 2026-09-02 décrivait comme « l'écran
  // se fige ». Éprouvé par mutation.
  "ios-zones-sures.spec.js",

  // « Où toucher ? » du robot visiteur (2026-12-23). Ce spec n'éprouve PAS
  // l'application : il éprouve `reperer`, la fonction de
  // `scripts/robot-visiteur.mjs` qui choisit le point où le robot touche une
  // publication ou une activité. Elle s'exécute dans une page et décide d'après
  // la géométrie réelle du rendu (`elementFromPoint`) — un banc Node ne sait pas
  // la produire, et la vraie application ne montre pas chaque branche à la
  // demande (un texte entièrement couvert par un lien, un identifiant hostile,
  // un voile nommé). D'où le balisage fabriqué, une branche après l'autre.
  // La règle TCI-05 ci-dessus reste vraie : ce balisage ne prouve rien de
  // l'APPLICATION, et rien ici ne le prétend — elle est éprouvée par
  // `robot-visiteur.spec.js`, contre le vrai fil. Éprouvé par mutation (onze
  // défauts réinjectés dans `reperer`, tous vus).
  "robot-visiteur-reperer.spec.js",
]);

// ── 2. Ce que chaque spec touche réellement ─────────────────────────────────
const dir = path.join(ROOT, "tests", "e2e");
const specs = fs.readdirSync(dir).filter((f) => f.endsWith(".spec.js"));
const suspects = [];
let total = 0;

for (const s of specs) {
  // ⚠️ ASTRA-15 (2026-09-15) : un commentaire contenant `page.goto(...)` suffisait
  // au contrôle de « page réelle ». Les motifs se cherchent dans le CODE — sans
  // commentaires ni contenu de chaînes (même épurateur que l'audit d'isolation).
  const src = sansCommentairesNiChaines(fs.readFileSync(path.join(dir, s), "utf8"));
  total++;

  if (ARTEFACTS.has(s)) continue;           // vérifie un artefact, pas l'app en marche
  const vraiePage = BOOT.test(src) || PAGE_REELLE.test(src);
  if (PAGE_FABRIQUEE.test(src) && !vraiePage) { suspects.push({ spec: s, raison: "pilote une page FABRIQUÉE (page.setContent) sans jamais démarrer l'application" }); continue; }
  if (UI.test(src) && vraiePage) continue;  // pilote l'UI d'une page réelle → exerce la production
  if (BOOT.test(src)) continue;             // démarre la vraie app → l'exerce entièrement

  const touchees = new Set();
  for (const m of src.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) if (prod.has(m[1])) touchees.add(m[1]);
  // `state`, `conversationsState`… sont des liaisons de script, pas des fonctions :
  // les manipuler prouve aussi qu'on touche à l'application.
  const etat = /\b(state|conversationsState)\s*[.=[]/.test(src);

  if (!touchees.size && !etat) suspects.push({ spec: s, raison: "n'appelle aucune fonction de production et ne pilote pas l'UI" });
}

// ── 3. Rapport ──────────────────────────────────────────────────────────────
console.log(`Specs analysés : ${total} · fonctions de production recensées : ${prod.size}`);
if (!suspects.length) {
  console.log("OK — aucun spec ne vérifie uniquement ses propres constructions.");
  process.exit(0);
}
console.log(`\n⚠️  ${suspects.length} spec(s) à relire :`);
for (const s of suspects) console.log(`   ${s.spec} — ${s.raison}`);
console.log("\nUn spec listé ici n'est pas forcément creux : il peut vérifier un artefact");
console.log("(build, fichier de configuration) sans exécuter l'app. Le vérifier, puis");
console.log("l'inscrire dans l'allowlist du script si c'est légitime.");
process.exit(CI ? 1 : 0);
