// ═══════════════════════════════════════════════════════════════════════════
// LES FONCTIONS PASSENT PAR LA COPIE DE TEST AVANT LA PRODUCTION (2026-12-23)
//
// Ce que ce banc tient (scripts/fonctions-copie-d-abord.mjs, job `copie` d'edge-functions.yml) :
//   ① ce qui est en retard sur la copie y part, et TOUT ce qu'elle sert est éprouvé ;
//   ② un refus exige une preuve contre le code, trois fois de suite — et ne retient que SA fonction ;
//   ③ relancé, le run refuse encore : la copie sert déjà le code refusé, il est éprouvé quand même ;
//   ④ une copie en panne, avant, pendant ou après, ne retient jamais rien : c'est dit ;
//   ⑤ une clé qui manque sur la copie n'accuse pas le code : chaque fonction, sans aucun secret, tient son contrat ;
//   ⑥ le script RÉEL, contre une fausse CLI et un faux réseau : la copie, jamais la production ;
//   ⑦ le workflow : la production attend ce job, sans en dépendre.
// ⚠️ Ce fichier tourne AVANT « Déployer » (étape « Verrous ») : ce qui peut retenir la production s'éprouve d'abord.
// ═══════════════════════════════════════════════════════════════════════════
import "./lib/bash-windows.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "./lib/yaml-mini.mjs";
import { decide } from "./lib/expression-github.mjs";
import { passerParLaCopie, lireReponse, raconter, SANS_JWT, COPIE_REF } from "../../scripts/fonctions-copie-d-abord.mjs";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const lire = (f) => fs.readFileSync(path.join(RACINE, f), "utf8").split("\r\n").join("\n");
const WORKFLOW = parse(lire(".github/workflows/edge-functions.yml"));
const SHA = "b".repeat(40), AVANT = "a".repeat(40);
const repond = (options, post, revision = SHA, code = "") => ({ revision, code, vus: [{ quoi: "OPTIONS", statut: options, tenu: options === 200 }, { quoi: "POST sans jeton", statut: post, tenu: post === 401 }] });
const OUVERTE = repond(200, 200), MORTE = repond(503, 503, "", "BOOT_ERROR"), SILENCE = repond(0, 0, ""), PANNE = repond(200, 503);

/** Un monde : ce que la copie sert, ce que la base y porte, et ce que chaque fonction répond, essai après essai. */
function monde({ retard = ["paiements", "pilotage"], aJour = ["ask-ai"], reponses = {}, plan, refusees = [], lenteurMs = 0 } = {}) {
  const journal = { deployees: [], sondes: {}, pauses: 0 };
  let heure = 0;
  const ligne = (etat) => (fonction) => ({ fonction, etat, revision: AVANT });
  return {
    journal,
    lignes: [...retard.map(ligne("a_deployer")), ...aJour.map(ligne("a_jour"))], sha: SHA,
    plan: async (noms) => (plan === undefined ? { deployables: noms, retenues: [], actif: true } : typeof plan === "function" ? plan(noms) : plan),
    maintenant: () => heure,
    deployer: async (f) => { journal.deployees.push(f); heure += lenteurMs; return !refusees.includes(f); },
    sonder: async (f, attendue, actif) => {
      heure += lenteurMs;
      const n = journal.sondes[f] = (journal.sondes[f] || 0) + 1;
      assert.equal(attendue, journal.deployees.includes(f) ? SHA : AVANT, f + " : la révision qu'elle doit servir");
      assert.equal(actif, plan === null ? null : true, "l'état du réglage lu en base accompagne chaque sonde");
      const suite = reponses[f] || [repond(200, 401, attendue)];
      return suite[Math.min(n, suite.length) - 1];
    },
    attendre: async () => { journal.pauses++; },
  };
}
const etats = (r) => Object.fromEntries(r.faits.map((x) => [x.fonction, x.etat]));

test("ce que dit une fonction : elle tient, elle casse, elle est muette, ou elle sert une autre version", () => {
  assert.equal(lireReponse(repond(200, 401), SHA), "tient");
  assert.equal(lireReponse(OUVERTE, SHA), "casse", "la porte ne tient plus");
  assert.equal(lireReponse(repond(404, 401), SHA), "casse", "elle sert CE code et ne répond plus à OPTIONS");
  for (const code of ["BOOT_ERROR", "WORKER_ERROR"]) assert.equal(lireReponse(repond(503, 503, "", code), SHA), "casse", code + " : la plateforme accuse le code");
  assert.equal(lireReponse(repond(503, 503, "", "SUPABASE_EDGE_RUNTIME_ERROR"), SHA), "muette", "une autre panne de la plateforme n'accuse personne");
  for (const r of [SILENCE, PANNE, repond(200, 0), repond(500, 401), repond(200, 429), repond(408, 401)]) assert.equal(lireReponse(r, SHA), "muette", JSON.stringify(r));
  assert.equal(lireReponse(repond(200, 200, AVANT), SHA), "avant");
  assert.equal(lireReponse(repond(200, 200, ""), SHA), "avant", "sans révision lisible, on ne sait pas quel code répond : ce n'est pas une preuve contre le nouveau");
});

test("① ce qui est en retard part, et TOUT ce que la copie sert est éprouvé ; servie avec un peu de retard, une fonction est redemandée", async () => {
  const m = monde({ reponses: { pilotage: [repond(200, 401, AVANT), SILENCE, repond(200, 401)] } });
  const r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r)], [[], { "ask-ai": "a_jour", paiements: "eprouvee", pilotage: "eprouvee" }]);
  assert.deepEqual(m.journal, { deployees: ["paiements", "pilotage"], sondes: { "ask-ai": 1, paiements: 1, pilotage: 3 }, pauses: 2 });
  assert.deepEqual(raconter(r), { titre: "La copie de test d'abord", lignes: ["✅ **ask-ai** : déjà sur la copie, éprouvée", "✅ **paiements** : envoyée sur la copie, éprouvée", "✅ **pilotage** : envoyée sur la copie, éprouvée"] });
  // Rien en retard : rien ne part, tout est éprouvé.
  const n = monde({ retard: [], aJour: ["ask-ai", "pilotage"] });
  assert.deepEqual([etats(await passerParLaCopie(n)), n.journal.deployees], [{ "ask-ai": "a_jour", pilotage: "a_jour" }, []]);
});

test("② porte ouverte, ou code qui ne démarre pas : CETTE fonction est refusée, après trois constats ; les autres suivent", async () => {
  for (const [reponse, dit] of [[OUVERTE, "OPTIONS → 200, POST sans jeton → 200"], [MORTE, "OPTIONS → 503, POST sans jeton → 503 (BOOT_ERROR)"]]) {
    const m = monde({ reponses: { paiements: [reponse] } });
    const r = await passerParLaCopie(m);
    assert.deepEqual([r.refusees, etats(r), m.journal.sondes.paiements], [["paiements"], { "ask-ai": "a_jour", paiements: "refusee", pilotage: "eprouvee" }, 3]);
    assert.equal(raconter(r).titre, "La copie de test refuse : paiements");
    assert.equal(raconter(r).lignes[1], "❌ **paiements** : NE TIENT PAS sur la copie — la production garde sa version — " + dit);
  }
  // Un ou deux constats ne condamnent pas : une réponse perdue, puis le contrat tenu.
  for (const suite of [[OUVERTE, OUVERTE, repond(200, 401)], [OUVERTE, SILENCE, OUVERTE, repond(200, 401)]]) {
    assert.deepEqual((await passerParLaCopie(monde({ reponses: { pilotage: suite } }))).refusees, []);
  }
});

test("③ relancé, ou au push suivant : la copie sert DÉJÀ le code refusé, elle n'est plus en retard — il est éprouvé quand même, et refusé encore", async () => {
  const m = monde({ retard: [], aJour: ["ask-ai", "paiements"], reponses: { paiements: [repond(200, 200, AVANT)] } });
  const r = await passerParLaCopie(m);
  assert.deepEqual([m.journal.deployees, r.refusees], [[], ["paiements"]]);
});

test("④ une copie en panne ne retient jamais rien, et c'est dit", async () => {
  // Avant : sa base ne répond pas (la nuit du 22 au 23/12). Rien n'est envoyé à l'aveugle ; ce qu'elle sert s'éprouve quand même.
  let m = monde({ plan: null });
  let r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r), m.journal.deployees], [[], { "ask-ai": "a_jour", paiements: "non_eprouvee", pilotage: "non_eprouvee" }, []]);
  assert.equal(raconter(r).lignes[0], "⚠️ **paiements** : pas éprouvée sur la copie ; la production n'attend pas — la base de la copie ne répond pas");
  // Pendant : la CLI refuse une fonction ; l'autre part et est éprouvée.
  m = monde({ refusees: ["paiements"] });
  r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r), m.journal.sondes.paiements], [[], { "ask-ai": "a_jour", paiements: "non_eprouvee", pilotage: "eprouvee" }, undefined]);
  // À moitié en panne : OPTIONS répond, POST tombe en 5xx ou n'aboutit pas. On ne sait pas à qui est la faute.
  for (const panne of [PANNE, repond(200, 0), SILENCE]) {
    r = await passerParLaCopie(monde({ reponses: { paiements: [panne] } }));
    assert.deepEqual([r.refusees, etats(r).paiements, etats(r).pilotage], [[], "non_eprouvee", "eprouvee"], JSON.stringify(panne));
  }
  // Après : plus rien ne répond. Trois essais pour la première, un seul pour les suivantes.
  m = monde({ aJour: ["ask-ai", "commercial"], reponses: Object.fromEntries(["ask-ai", "commercial", "paiements", "pilotage"].map((f) => [f, [SILENCE]])) });
  r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, m.journal.sondes, m.journal.pauses], [[], { "ask-ai": 3, commercial: 1, paiements: 1, pilotage: 1 }, 2]);
  // Une fonction muette au milieu d'une copie qui répond : une autre le prouve, et les suivantes retrouvent leurs essais.
  m = monde({ reponses: { "ask-ai": [SILENCE], pilotage: [SILENCE, repond(200, 401)] } });
  r = await passerParLaCopie(m);
  assert.deepEqual([etats(r), m.journal.sondes], [{ "ask-ai": "non_eprouvee", paiements: "eprouvee", pilotage: "eprouvee" }, { "ask-ai": 3, paiements: 1, pilotage: 2 }]);
  // Une copie qui traîne : passé le temps imparti, le reste n'est pas éprouvé — et n'accuse personne.
  m = monde({ lenteurMs: 6 * 60 * 1000, aJour: [], retard: ["commercial", "paiements", "pilotage"] });
  r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r)], [[], { commercial: "non_eprouvee", paiements: "non_eprouvee", pilotage: "non_eprouvee" }]);
  assert.ok(r.faits.every((x) => /trop lente/.test(x.detail)));
  assert.deepEqual([m.journal.deployees, m.journal.sondes], [["commercial", "paiements"], {}], "au-delà de dix minutes, plus un envoi, plus une question");
  m = monde({ lenteurMs: 4 * 60 * 1000, aJour: [], retard: ["paiements"], reponses: { paiements: [OUVERTE] } });
  r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r), m.journal.sondes], [[], { paiements: "non_eprouvee" }, { paiements: 2 }], "deux constats sur trois ne condamnent pas");
  // Un objet manque sur la copie : cette fonction n'y part pas, les autres si.
  m = monde({ plan: (noms) => ({ deployables: noms.filter((x) => x !== "paiements"), retenues: ["paiements"], actif: true }) });
  r = await passerParLaCopie(m);
  assert.deepEqual([r.refusees, etats(r), m.journal.deployees], [[], { "ask-ai": "a_jour", paiements: "non_eprouvee", pilotage: "eprouvee" }, ["pilotage"]]);
  // La copie garde l'ancienne version (déploiement sans effet) : rien n'accuse le nouveau code.
  r = await passerParLaCopie(monde({ reponses: { pilotage: [repond(200, 401, AVANT)] } }));
  assert.deepEqual([r.refusees, etats(r).pilotage], [[], "non_eprouvee"]);
});

// ── ⑤ Sans aucun secret, le contrat tient ───────────────────────────────────
// La copie n'a pas toutes les clés de la production (Stripe, IA, push). Une fonction qui en aurait besoin pour
// DÉMARRER, ou pour refuser un inconnu, y rendrait BOOT_ERROR : lu « le code est cassé », ce serait une clé absente.
test("⑤ sans aucun secret, chaque fonction démarre et tient son contrat public : une clé absente de la copie n'accuse pas le code", async () => {
  const { chargerFonction, requete } = await import("./lib/executer-fonction.mjs");
  const dossiers = fs.readdirSync(path.join(RACINE, "supabase/functions"), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name).sort();
  assert.deepEqual(dossiers, TOUTES);
  const fourni = { SUPABASE_URL: "https://banc.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" };   // ce que Supabase donne à toute fonction
  // Sans jeton, Auth ne reconnaît personne ; toute autre demande (la base, une push…) avant d'avoir refusé l'inconnu lève.
  const interdit = new Proxy({}, { get: (_, nom) => { throw new Error("demandé avant d'avoir refusé l'inconnu : " + String(nom)); } });
  const createClient = () => new Proxy({ auth: { getUser: async () => ({ data: { user: null }, error: { message: "sans jeton" } }) } }, { get: (o, nom) => o[nom] || interdit[nom] });
  for (const f of dossiers) {
    const source = lire(`supabase/functions/${f}/index.ts`), modules = {};
    for (const [, origine] of source.matchAll(/^import\s+[^;]+?\s+from\s+"([^"]+)";/gm)) {
      modules[origine] = origine.startsWith("../_shared/") ? await import(pathToFileURL(path.join(RACINE, "supabase/functions", f, origine)).href) : { createClient, default: interdit };
    }
    const gestionnaire = await chargerFonction(source, { modules, env: (n) => fourni[n] });
    const statut = async (corps, options) => (await gestionnaire(requete(`https://banc.supabase.co/functions/v1/${f}`, corps, { jeton: null, ...options }))).status;
    const attendu = f === "private-media" ? [405, 405] : [200, 401];
    assert.deepEqual([await statut(null, { methode: "OPTIONS" }), await statut({})], attendu, f);
    if (f === "paiements") {
      const w = await gestionnaire(new Request("https://banc.supabase.co/functions/v1/paiements", { method: "POST", headers: { "Stripe-Signature": "t=1,v1=00" }, body: "{}" }));
      assert.equal(w.status, 400, "un message Stripe mal signé est refusé par la fonction, sans secret posé");
    }
  }
});

// ── ⑥ Le script réel ────────────────────────────────────────────────────────
// Un dépôt jetable, une fausse CLI `supabase`, et un réseau remplacé par un fichier préchargé : la copie sert ce que
// la fausse CLI y a « envoyé », avec les pannes que le banc demande. Toute adresse hors de la copie LÈVE.
function jouerScript({ scenario = {}, sansFonctions = false, passages = 1 }) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "copie-d-abord-banc-"));
  try {
    const depot = path.join(base, "depot"), etat = path.join(base, "etat"), bin = path.join(base, "bin");
    for (const d of [path.join(etat, "servies"), bin]) fs.mkdirSync(d, { recursive: true });
    for (const f of ["supabase/functions", "scripts/fonctions-copie-d-abord.mjs", "scripts/fonctions-a-deployer.mjs", "scripts/verifier-prerequis-fonctions.mjs", "scripts/fumee-private-media.mjs", "scripts/lib/lecteur-imports.mjs",
      ".passio/deploiement/prerequis-fonctions.json", ".github/workflows/edge-functions.yml"]) fs.cpSync(path.join(RACINE, f), path.join(depot, f), { recursive: true });
    const git = (...a) => { const r = spawnSync("git", ["-c", "user.name=banc", "-c", "user.email=banc@passio.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=", ...a], { cwd: depot, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
    git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-q", "-m", "A");
    const A = git("rev-parse", "HEAD");
    fs.appendFileSync(path.join(depot, "supabase/functions/_shared/paiements.js"), "\n// banc\n");
    fs.appendFileSync(path.join(depot, "supabase/functions/_shared/medias-proteges.js"), "\n// banc\n");
    git("add", "-A"); git("commit", "-q", "-m", "B");
    const B = git("rev-parse", "HEAD");
    for (const f of TOUTES) fs.writeFileSync(path.join(etat, "servies", f), A);
    if (sansFonctions) fs.rmSync(path.join(depot, "supabase"), { recursive: true });
    // Les pauses entre deux essais, que ce banc n'attend pas.
    const presse = path.join(depot, "scripts/fonctions-copie-d-abord.mjs"), texte = fs.readFileSync(presse, "utf8");
    assert.ok(texte.includes("PAUSE_MS = 5000"));
    fs.writeFileSync(presse, texte.replace("PAUSE_MS = 5000", "PAUSE_MS = 1"));
    fs.writeFileSync(path.join(etat, "scenario.json"), JSON.stringify({ absents: [], reglage: true, ...scenario }));
    fs.writeFileSync(path.join(bin, "supabase"), ["#!/usr/bin/env bash", 'echo "$*" >> "$PASSIO_FAUX_MONDE/cli.log"',
      'sed -n \'s/^export const REVISION = "\\(.*\\)";$/\\1/p\' supabase/functions/_shared/revision.js > "$PASSIO_FAUX_MONDE/servies/$3"'].join("\n") + "\n");
    fs.chmodSync(path.join(bin, "supabase"), 0o755);
    const joues = [];
    for (let i = 0; i < passages; i++) {
      const resume = path.join(base, `resume-${i}.md`), sorties = path.join(base, `sorties-${i}.txt`);
      fs.writeFileSync(resume, ""); fs.writeFileSync(sorties, "");
      for (const f of ["cli.log", "reseau.log"]) fs.rmSync(path.join(etat, f), { force: true });
      const r = spawnSync(process.execPath, ["scripts/fonctions-copie-d-abord.mjs"], { cwd: depot, encoding: "utf8", timeout: 120000, env: {
        PATH: [bin, path.dirname(process.execPath), process.env.PATH].join(path.delimiter), HOME: base, USERPROFILE: base, ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        GITHUB_ACTIONS: "true", GITHUB_SHA: B, GITHUB_STEP_SUMMARY: resume, GITHUB_OUTPUT: sorties, SUPABASE_ACCESS_TOKEN: "jeton-synthetique", PASSIO_FAUX_MONDE: etat,
        NODE_OPTIONS: "--import=" + pathToFileURL(path.join(RACINE, "tests/unit/lib/faux-monde-fonctions.mjs")).href } });
      const lignes = (f) => { try { return fs.readFileSync(path.join(etat, f), "utf8").split("\n").filter(Boolean); } catch { return []; } };
      joues.push({ code: r.status, sortie: r.stdout + r.stderr, cli: lignes("cli.log"), reseau: lignes("reseau.log"), resume: fs.readFileSync(resume, "utf8"), rendu: fs.readFileSync(sorties, "utf8") });
      git("checkout", "-q", "--", ".");   // le runner jette son espace de travail
      fs.writeFileSync(presse, texte.replace("PAUSE_MS = 5000", "PAUSE_MS = 1"));
    }
    return passages === 1 ? joues[0] : joues;
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
}
const TOUTES = ["ask-ai", "commercial", "delete-account", "export-account", "notify-call", "paiements", "pilotage", "private-media"];

test("⑥ le script réel : les deux fonctions en retard partent, chacune avec son drapeau, les huit sont éprouvées ; la production n'est jamais nommée", () => {
  const r = jouerScript({});
  assert.equal(r.code, 0, r.sortie);
  assert.deepEqual(r.cli, [`functions deploy paiements --project-ref ${COPIE_REF} --yes --no-verify-jwt`, `functions deploy private-media --project-ref ${COPIE_REF} --yes --no-verify-jwt`]);
  assert.match(r.resume, /^## La copie de test d'abord\n\n- ✅ \*\*ask-ai\*\* : déjà sur la copie, éprouvée\n/);
  for (const f of ["paiements", "private-media"]) assert.ok(r.resume.includes(`- ✅ **${f}** : envoyée sur la copie, éprouvée\n`), f);
  assert.equal(r.resume.match(/éprouvée$/gm).length, 8);
  assert.equal(r.rendu, "refusees=\n");
  assert.doesNotMatch(r.sortie + r.cli.join() + r.reseau.join(), /njkiyoklssvefstljemx/);
  assert.doesNotMatch(r.sortie, /::(error|warning)/);
});

test("⑥ le script réel : un refus se lit sur la page du run, se rend au job suivant, et RESTE un refus au run relancé", () => {
  // Le courtier des médias dit « fermé » quand la base dit « ouvert » : il répond, et ne tient pas son contrat.
  for (const [scenario, f, dit] of [
    [{ reponses: { "ask-ai": { statut: 200, methode: "POST" } } }, "ask-ai", /OPTIONS → 200, POST sans jeton → 200/],   // un inconnu entre ; et la copie la servait déjà
    [{ courtierDit: false }, "private-media", /OPTIONS → 405, GET \/capabilities → 200/],
    [{ reponses: { paiements: { statut: 503, code: "BOOT_ERROR" } } }, "paiements", /OPTIONS → 503, POST sans jeton → 503, message Stripe mal signé → 503 \(BOOT_ERROR\)/],
    [{ reponses: { paiements: { statut: 401, methode: "POST" } } }, "paiements", /message Stripe mal signé → 401/],   // la passerelle exige un jeton à Stripe
  ]) {
    const [un, deux] = jouerScript({ scenario, passages: 2 });
    for (const r of [un, deux]) {
      assert.equal(r.code, 1, r.sortie);
      assert.equal(r.rendu, `refusees=${f}\n`);
      assert.match(r.sortie, new RegExp(`^::error title=La copie refuse — ${f}::${f} : .*La production garde sa version\\.$`, "m"));
      assert.match(r.sortie, dit);
      assert.match(r.resume, new RegExp(`^## La copie de test refuse : ${f}\\n`));
    }
    assert.equal(un.cli.length, 2);
    assert.deepEqual(deux.cli.filter((l) => !l.includes(" " + f + " ")), [], "relancé, il ne redéploie rien d'autre");
  }
});

test("⑥ le script réel : une copie illisible, un courtier sans base, un accident d'ici — dit, jamais un refus", () => {
  let r = jouerScript({ scenario: { cibleIllisible: true } });
  assert.deepEqual([r.code, r.cli, r.rendu], [0, [], "refusees=\n"], r.sortie);
  assert.match(r.sortie, /^::warning title=Copie de test — paiements::paiements : la base de la copie ne répond pas/m);
  assert.doesNotMatch(r.sortie, /::error/, "le vérificateur des prérequis ne crie pas à la place de ce script");
  // Le courtier répond 503 : sa base est muette. Il vient de partir, il porte la bonne révision, et rien ne l'accuse.
  r = jouerScript({ scenario: { courtierEnPanne: true } });
  assert.deepEqual([r.code, r.rendu], [0, "refusees=\n"], r.sortie);
  assert.match(r.sortie, /^::warning title=Copie de test — private-media::private-media : OPTIONS → 405, GET \/capabilities → 503$/m);
  // Un accident du script lui-même (ici, plus de fonctions à lire) se voit, et ne retient rien.
  r = jouerScript({ sansFonctions: true });
  assert.deepEqual([r.code, r.rendu], [0, ""], r.sortie);
  assert.match(r.sortie, /^::warning title=Copie de test::le passage par la copie n'a pas pu se faire : /m);
  assert.match(r.resume, /⚠️ le passage par la copie n'a pas pu se faire/);
});

// ── ⑦ Le workflow ───────────────────────────────────────────────────────────
const attend = (job) => String(job.needs).match(/[\w-]+/g);
test("⑦ la production attend la copie sans en dépendre : rouge, sautée ou tombée, elle ne retient que ce qu'elle nomme", () => {
  const { copie, deployer } = WORKFLOW.jobs;
  assert.deepEqual(attend(deployer), ["valider", "copie"]);
  assert.deepEqual(attend(copie), ["valider"], "les verrous d'abord : ce job porte le jeton");
  const part = (valider, ref = "refs/heads/main", annule = false) => decide(String(deployer.if).replace(/^\$\{\{|\}\}$/g, "").trim(), { github: { ref }, needs: { valider: { result: valider } }, etat: { cancelled: annule } });
  assert.deepEqual([part("success"), part("failure"), part("skipped"), part("success", "refs/heads/essai"), part("success", "refs/heads/main", true)], [true, false, false, false, false]);
  assert.match(String(deployer.if), /cancelled\(\)/, "sans fonction d'état, GitHub ajoute success() : une copie rouge sauterait TOUTE la production");
  assert.doesNotMatch(String(deployer.if), /needs\.copie/, "son verdict passe par ses sorties, pas par sa couleur");
});

test("⑦ le job de la copie : sur un push de main seulement, le jeton à sa seule étape, les mêmes outils que la production", () => {
  const { copie, deployer } = WORKFLOW.jobs;
  const joue = (evenement, ref = "refs/heads/main") => decide(copie.if, { github: { event_name: evenement, ref } });
  assert.deepEqual([joue("push"), joue("workflow_dispatch"), joue("push", "refs/heads/essai")], [true, false, false]);
  const [etape, ...autres] = copie.steps.filter((s) => s.run);
  assert.equal(autres.length, 0);
  assert.deepEqual([etape.run.trim(), etape.if], ["node scripts/fonctions-copie-d-abord.mjs", undefined]);
  assert.deepEqual(copie.outputs, { refusees: "${{ steps." + etape.id + ".outputs.refusees }}" });
  // Le jeton ne va qu'à cette étape, et l'historique est cloné : sans lui, « le doute déploie » tout, à chaque push.
  assert.deepEqual(copie.steps.filter((s) => /secrets\./.test(JSON.stringify(s))), [etape]);
  const clone = copie.steps.find((s) => /^actions\/checkout@/.test(s.uses));
  assert.deepEqual([String(clone.with["fetch-depth"]), String(clone.with["persist-credentials"])], ["0", "false"]);
  // La même CLI et le même Node que le job de production : ce qui passe ici est ce qui partira.
  const outil = (job, nom) => { const s = job.steps.find((x) => String(x.uses).startsWith(nom)); return [s.uses, JSON.stringify(s.with)]; };
  for (const nom of ["supabase/setup-cli@", "actions/setup-node@", "actions/checkout@"]) assert.equal(outil(copie, nom)[0], outil(deployer, nom)[0], nom);
  for (const nom of ["supabase/setup-cli@", "actions/setup-node@"]) assert.equal(outil(copie, nom)[1], outil(deployer, nom)[1], nom);
});

test("⑦ les fonctions sans vérification de jeton à la passerelle sont les mêmes que pour la production", () => {
  const deployer = WORKFLOW.jobs.deployer.steps.find((s) => s.name === "Déployer").run;
  const branche = /if (\[ "\$f" = [^\n]*); then/.exec(deployer.split("── déploiement")[1])[1];
  assert.deepEqual([...branche.matchAll(/"\$f" = "([a-z-]+)"/g)].map((m) => m[1]).sort(), [...SANS_JWT].sort());
});
