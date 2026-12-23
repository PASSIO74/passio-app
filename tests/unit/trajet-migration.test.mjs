// ═══════════════════════════════════════════════════════════════════════════
// LA COPIE DE TEST D'ABORD, LA PRODUCTION ENSUITE (2026-12-22)
//
// Le trajet réel (`suivreTrajet`) contre une fausse API qui note chaque appel : ce
// qui part, vers quelle base, dans quel ordre — et surtout ce qui ne part PAS.
// Le même trajet sur deux vraies bases : tests/sql/trajet-migration.test.sh.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { COPIE_REF, PRODUCTION_REF } from "../../scripts/lib/parite-schema.mjs";
import { choisirTrajet, lignesRouges, suivreTrajet, tachesNommees } from "../../scripts/lib/trajet-migration.mjs";
const BAR = createRequire(import.meta.url)("../../scripts/lib/barriere-migration.js");

const SQL = "begin;\ncreate table public.t (i int);\nselect 'la table existe' as controle, 'OK' as valeur;\ncommit;\n";
const FICHIER = "migrations/m.sql";
const VERT = [{ controle: "la table existe", valeur: "OK" }];
const ROUGE = [{ controle: "la table existe", valeur: "ECHEC" }, { controle: "ses droits", valeur: "OK" }];
const refus = (statut, texte = "relation inconnue") => Object.assign(new Error(texte), { statut });
const STRUCTURE = ["table", "colonne", "fonction", "regle", "droit"].map((genre) => ({ genre, nom: "public.t", h: "1" }));

/** Deux projets joués : `envoi` est ce que rend (ou lève) la migration, `deja` la dernière ligne de journal, `taches` les tâches qui appellent un projet. */
function banc({ copie = {}, production = {} } = {}) {
  const appels = [], dit = [];
  const cotes = { [COPIE_REF]: { envoi: VERT, taches: [], ...copie }, [PRODUCTION_REF]: { envoi: VERT, taches: [], ...production } };
  const requeter = async (ref, sql, { lecture = false } = {}) => {
    const c = cotes[ref];
    const sorte = /^with ns as/.test(sql) ? "structure" : /^select fichier, empreinte, applique_le/.test(sql) ? "journaux" : /^select fichier, empreinte, statut/.test(sql) ? "deja"
      : /^select jobname, cron\.unschedule/.test(sql) ? "retrait" : /^update public\.migrations_appliquees/.test(sql) ? "verdict" : /^create table if not exists public\.migrations_appliquees|^alter table public\.migrations_appliquees/.test(sql) ? "journal" : "migration";
    appels.push({ ou: ref === COPIE_REF ? "copie" : "production", sorte, sql, lecture });
    const rendre = (x) => { if (x instanceof Error) throw x; return x; };
    if (sorte === "migration") return rendre(c.envoi);
    if (sorte === "journal") return rendre(c.journal || []);
    if (sorte === "deja") return rendre(c.deja ? [c.deja] : []);
    if (sorte === "retrait") { const vues = rendre(c.taches).filter((t) => sql.includes(`'${t}'`)); c.taches = c.taches.filter((t) => !vues.includes(t)); return vues.map((jobname) => ({ jobname, retiree: true })); }
    if (sorte === "structure") return rendre(c.structure || STRUCTURE);
    return [];
  };
  return { appels, dit, requeter, ecritures: () => appels.filter((a) => !a.lecture && a.sorte !== "journal" && a.sorte !== "verdict").map((a) => a.ou + " " + a.sorte),
    jouer: async ({ ref = PRODUCTION_REF, sql = SQL, sansCopie = null, attestation = { pr: "#1" } } = {}) => ({ code: await suivreTrajet({ trajet: choisirTrajet({ ref, sql, sansCopie }), sql, fichier: FICHIER, attestation, requeter, dire: (x) => dit.push(x) }), texte: dit.join("\n") }) };
}

test("par où passe un changement : la production toujours après la copie, sauf les lignes seules et une raison donnée", () => {
  assert.deepEqual(choisirTrajet({ ref: PRODUCTION_REF, sql: SQL }).etapes, [COPIE_REF, PRODUCTION_REF]);
  assert.deepEqual(choisirTrajet({ ref: COPIE_REF, sql: SQL }).etapes, [COPIE_REF], "visée seule, la copie ne mène pas à la production");
  assert.deepEqual(choisirTrajet({ ref: "abcdefghijklmnopqrst", sql: SQL }).etapes, ["abcdefghijklmnopqrst"]);
  const lignes = choisirTrajet({ ref: PRODUCTION_REF, sql: "begin; update public.posts set titre = 'x'; commit;" });
  assert.deepEqual([lignes.etapes, lignes.copie], [[PRODUCTION_REF], "données seules"]);
  assert.match(lignes.dit, /ne touche que des lignes/);
  const saute = choisirTrajet({ ref: PRODUCTION_REF, sql: SQL, sansCopie: "la copie ne répond plus" });
  assert.deepEqual([saute.etapes, saute.copie], [[PRODUCTION_REF], "sautée : la copie ne répond plus"]);
  // Une raison, ou rien : ni vide, ni l'option suivante prise pour une raison.
  for (const sansCopie of ["", "   ", "vite", "--sans-attestation"]) assert.throws(() => choisirTrajet({ ref: PRODUCTION_REF, sql: SQL, sansCopie }), (e) => e.code === "sans_copie_sans_raison", JSON.stringify(sansCopie));
  assert.throws(() => choisirTrajet({ ref: COPIE_REF, sql: SQL, sansCopie: "la copie ne répond plus" }), (e) => e.code === "sans_copie_hors_production");
});

test("les vrais fichiers : une réparation de lignes va droit à la production, une migration de structure passe par la copie", () => {
  const etapes = (f) => choisirTrajet({ ref: PRODUCTION_REF, sql: fs.readFileSync("migrations/" + f, "utf8") }).etapes.length;
  // Les deux que la copie aurait refusées sur les 82 dernières : elles visent des comptes et des publications réels.
  for (const f of ["message_vrais_noms_2026-12-16.sql", "migration_menage_publications_test_2026-11-12.sql"]) assert.equal(etapes(f), 1, f);
  for (const f of ["migration_notifications_iphone_2026-12-22.sql", "migration_notifier_chaque_message_2026-12-21.sql", "migration_purge_historique_taches_2026-12-21.sql", "migration_direction_commerciale_2026-12-13.sql", "migration_notifier_chaque_message_retour_2026-12-21.sql"]) assert.equal(etapes(f), 2, f);
});

test("tout vert : la copie, puis la production, chacune avec sa ligne de journal, puis les deux comparées", async () => {
  const b = banc();
  const { code, texte } = await b.jouer();
  assert.equal(code, 0, texte);
  assert.deepEqual(b.ecritures(), ["copie migration", "production migration"]);
  const [c, p] = b.appels.filter((a) => a.sorte === "migration");
  assert.ok(c.sql.includes(`'${COPIE_REF}'`) && c.sql.includes('"copie":"répétition avant la production"'), c.sql);
  assert.ok(p.sql.includes(`'${PRODUCTION_REF}'`) && p.sql.includes('"copie":"passée d\'\'abord"') && p.sql.includes('"pr":"#1"'), p.sql);
  assert.match(texte, /1\/2 · copie de test[\s\S]*la copie de test l'accepte[\s\S]*2\/2 · production[\s\S]*appliquée et journalisée[\s\S]*🪞 copie de test : même structure que la production/);
  assert.ok(b.appels.filter((a) => a.sorte === "structure" || a.sorte === "deja").every((a) => a.lecture), "la comparaison et le journal se lisent en lecture seule");
});

test("la copie dit non, de quelque façon que ce soit : LA PRODUCTION NE REÇOIT RIEN", async () => {
  const cas = [
    ["elle refuse", { envoi: refus(400, "column \"x\" does not exist") }, /l'API a refusé \(400\) : column "x" does not exist/],
    ["un contrôle y est rouge", { envoi: ROUGE }, /1 ligne\(s\) en ECHEC/],
    ["elle ne rend aucun verdict", { envoi: [] }, /aucune ligne de verdict/],
    ["sa réponse se perd (coupure)", { envoi: new Error("fetch failed") }, /la réponse s'est perdue/],
    ["sa réponse se perd (504)", { envoi: refus(504, "upstream timeout") }, /la réponse s'est perdue/],
    ["son journal ne se prépare pas", { journal: refus(403, "interdit") }, /n'a pas pu être préparé/],
  ];
  // Un BOM devant le `begin;` (un `Set-Content` de PowerShell) : l'outil ne sait pas y glisser la ligne du journal. Rien ne part, nulle part, et on ne parle pas de réponse perdue.
  const bom = banc(); const illisible = await bom.jouer({ sql: "\uFEFF" + SQL });
  assert.equal(illisible.code, 2); assert.deepEqual(bom.appels.filter((a) => !a.lecture), []); assert.match(illisible.texte, /RIEN n'a été envoyé/); assert.doesNotMatch(illisible.texte, /PEUT-ÊTRE|perdue/);
  assert.equal((await banc().jouer({ sql: "\uFEFF" + SQL, sansCopie: "la copie ne répond plus" })).code, 2, "droit à la production : rien reçu, pas « peut-être »");
  for (const [quoi, copie, motif] of cas) {
    const b = banc({ copie });
    const { code, texte } = await b.jouer();
    assert.equal(code, 2, quoi);
    assert.deepEqual(b.appels.filter((a) => a.ou === "production" && !a.lecture), [], quoi + " : aucune écriture en production, pas même son journal");
    assert.match(texte, motif, quoi); assert.match(texte, /LA PRODUCTION N'A RIEN REÇU/, quoi); assert.doesNotMatch(texte, /2\/2/, quoi);
  }
});

test("quand la copie refuse, on dit si c'est elle qui a du retard ou si le refus vient de la migration", async () => {
  const pareil = await banc({ copie: { envoi: refus(400) } }).jouer();
  assert.match(pareil.texte, /même structure \(5 éléments comparés\) : le refus vient sans doute de la migration/);
  const retard = await banc({ copie: { envoi: refus(400), structure: STRUCTURE.map((l) => (l.genre === "table" ? { ...l, h: "2" } : l)) } }).jouer();
  assert.match(retard.texte, /1 écart[\s\S]*double-cliquer Remettre-copie-de-test, puis relancer/);
  const jeton = await banc({ copie: { journal: refus(401, "Unauthorized") } }).jouer();
  assert.match(jeton.texte, /supabase login/); assert.doesNotMatch(jeton.texte, /--sans-copie/, "un jeton périmé n'est pas une raison de sauter la copie");
});

test("relancer : un contenu que la copie vient de recevoir, vert, n'y est pas rejoué ; tout autre cas l'est", async () => {
  const deja = (plus) => ({ deja: { fichier: FICHIER, empreinte: BAR.empreinte(SQL), statut: "applique", le: "2026-12-22T18:12:37.1Z", verdict: VERT, ...plus } });
  const vert = banc({ copie: deja() });
  const r = await vert.jouer();
  assert.deepEqual([r.code, vert.ecritures()], [0, ["production migration"]]);
  assert.match(r.texte, /Déjà passée ici le 2026-12-22 18:12 UTC/);
  // La question posée au journal : la DERNIÈRE ligne, quelle qu'elle soit. Un retour arrière passé depuis l'est aussi.
  assert.match(vert.appels.find((a) => a.sorte === "deja").sql, /from public\.migrations_appliquees order by id desc limit 1$/);
  for (const [quoi, plus] of [["rouge", { verdict: ROUGE }], ["verdict absent", { verdict: null }], ["verdict vide", { verdict: [] }], ["structure recopiée", { statut: "structure", verdict: { recalage: true } }],
    ["essai retiré", { statut: "retire" }], ["un autre contenu de ce fichier", { empreinte: "0".repeat(64) }], ["ce contenu sous un autre nom", { fichier: "migrations/autre.sql" }], ["son retour arrière est passé depuis", { fichier: "migrations/m_retour.sql", empreinte: "1".repeat(64) }]]) {
    const b = banc({ copie: deja(plus) }); await b.jouer();
    assert.deepEqual(b.ecritures(), ["copie migration", "production migration"], quoi);
  }
  const encore = banc({ copie: { ...deja({ verdict: ROUGE }), envoi: ROUGE } });
  assert.equal((await encore.jouer()).code, 2); assert.deepEqual(encore.ecritures(), ["copie migration"], "un rouge relancé reste un rouge");
});

test("la production dit non après la copie : le code et le message ne mentent pas sur son état", async () => {
  const refusee = await banc({ production: { envoi: refus(400, "check violée") } }).jouer();
  assert.equal(refusee.code, 2); assert.match(refusee.texte, /La copie de test, elle, l'a reçue/); assert.doesNotMatch(refusee.texte, /appliquée et journalisée/);
  const perdue = await banc({ production: { envoi: refus(502, "bad gateway") } }).jouer();
  assert.equal(perdue.code, 1); assert.match(perdue.texte, new RegExp(`${PRODUCTION_REF} a PEUT-ÊTRE reçu[\\s\\S]*--journal --projet ${PRODUCTION_REF}`)); assert.doesNotMatch(perdue.texte, /n'a pas été validée/);
  const rouge = await banc({ production: { envoi: ROUGE } }).jouer();
  assert.equal(rouge.code, 1); assert.match(rouge.texte, /la transaction a pourtant été validée/);
});

test("une tâche qui appelle un projet ne reste jamais sur la copie, à quelque passage que ce soit", async () => {
  const sql = SQL.replace("select 'la", "select cron.schedule('relance', '*/5 * * * *', 'select net.http_post(url := ''x'')');\nselect 'la");
  // La copie porte aussi la tâche d'un essai, que cette migration ne nomme pas : elle n'est pas à nous.
  const copie = (plus) => ({ taches: ["essai_en_cours", "relance"], ...plus });
  const b = banc({ copie: copie(), production: { taches: ["relance"] } });
  const { code, texte } = await b.jouer({ sql });
  assert.equal(code, 0);
  assert.deepEqual(b.ecritures(), ["copie migration", "copie retrait", "production migration"], "jamais sur la production");
  assert.match(b.appels.find((a) => a.sorte === "retrait").sql, /where jobname in \('relance'\) and command ~\* '\(net\[\.\]http/, "seulement celles que la migration nomme, et qui appellent un projet");
  assert.match(texte, /« relance » retirée de la copie/); assert.doesNotMatch(texte, /essai_en_cours/);
  const passages = {
    "ses contrôles sont rouges": [{ envoi: ROUGE }, {}], "sa réponse s'est perdue": [{ envoi: new Error("fetch failed") }, {}], "la copie visée seule": [{}, { ref: COPIE_REF }],
    "déjà passée, le premier retrait avait échoué": [{ deja: { fichier: FICHIER, empreinte: BAR.empreinte(sql), statut: "applique", le: "2026-12-22", verdict: VERT } }, {}],
  };
  for (const [quoi, [plus, options]] of Object.entries(passages)) { const x = banc({ copie: copie(plus) }); await x.jouer({ sql, ...options }); assert.ok(x.ecritures().includes("copie retrait"), quoi); }
  const aveugle = banc({ copie: { taches: refus(500, "indisponible") } });
  assert.match((await aveugle.jouer({ sql })).texte, /tâches planifiées de la copie non vérifiées/, "un retrait impossible se dit");
  for (const [x, attendu] of [[banc({ copie: { envoi: refus(400) } }), sql], [banc(), SQL]]) { await x.jouer({ sql: attendu }); assert.ok(!x.ecritures().includes("copie retrait"), "rien de posé, rien à retirer"); }
  assert.deepEqual(tachesNommees("-- select cron.schedule('dite', …)\nselect cron.schedule(\n  'l''une', 'x', 'y'); perform cron.schedule(job_name := 'deux', 'x'); select cron.unschedule('trois');"), ["l'une", "deux"]);
});

test("les autres trajets ne touchent qu'une base, et le journal de la production dit pourquoi", async () => {
  const saute = banc(); const r = await saute.jouer({ sansCopie: "retour arrière urgent" });
  assert.equal(r.code, 0); assert.ok(saute.appels.every((a) => a.ou === "production"));
  assert.ok(saute.appels.find((a) => a.sorte === "migration").sql.includes('"copie":"sautée : retour arrière urgent"'));
  const lignes = banc(); await lignes.jouer({ sql: "begin;\nupdate public.t set i = 1;\nselect 'x' as c, 'OK' as valeur;\ncommit;\n" });
  assert.ok(lignes.appels.every((a) => a.ou === "production")); assert.ok(lignes.appels.find((a) => a.sorte === "migration").sql.includes('"copie":"données seules"'));
  const copie = banc(); await copie.jouer({ ref: COPIE_REF });
  assert.ok(copie.appels.every((a) => a.ou === "copie"), "viser la copie seule n'a jamais touché la production"); assert.ok(!copie.appels.find((a) => a.sorte === "migration").sql.includes('"copie"'));
});

test("le rouge se lit dans la colonne de verdict, jamais dans le libellé du contrôle", () => {
  assert.equal(lignesRouges([{ controle: "statut contraint (en_cours, echec)", valeur: "OK" }]).length, 0);
  assert.equal(lignesRouges([{ quoi: "x", verdict: "Anomalie : 3" }, { quoi: "echec", verdict: "ok" }]).length, 1);
  assert.equal(lignesRouges([{ valeur: "ECHEC — 42501", detail: "OK" }]).length, 1, "`valeur` prime sur la dernière colonne");
});

test("l'outil : la barrière de la production d'abord, un seul chemin d'envoi, et une option mal donnée refuse", () => {
  const source = fs.readFileSync("scripts/appliquer-migration.mjs", "utf8").replace(/^\s*\/\/.*$/gm, "");
  const ordre = ["verifierAttestation(", "verifierPreuveRevue(", "verifierPrerequisClient(", "if (verifierSeulement)", "suivreTrajet({"].map((x) => source.indexOf(x));
  assert.ok(ordre.every((x, i) => x > (i ? ordre[i - 1] : -1)), "la copie ne reçoit rien tant que la barrière de la production n'est pas franchie : " + ordre);
  assert.equal(source.split("database/query").length - 1, 1, "un seul endroit parle à l'API de gestion"); assert.ok(!source.includes("sqlAvecJournal"), "aucun envoi à côté du trajet");
  const run = (args) => { try { return { code: 0, out: execFileSync(process.execPath, ["scripts/appliquer-migration.mjs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GITHUB_ACTIONS: "", SUPABASE_ACCESS_TOKEN: "" } }) }; } catch (e) { return { code: e.status, out: String(e.stdout || "") + String(e.stderr || "") }; } };
  const f = "migrations/migration_notifications_iphone_2026-12-22.sql";
  for (const args of [[f, "--verifier", "--projet", PRODUCTION_REF, "--sans-copie"], [f, "--verifier", "--sans-copie", "--projet", PRODUCTION_REF]]) {
    const r = run(args); assert.equal(r.code, 2, r.out); assert.match(r.out, /demande une raison/);
  }
  // La raison n'est pas prise pour le fichier : c'est bien la cible qui est refusée.
  const r = run(["--sans-copie", "la copie ne répond plus", f, "--verifier", "--projet", COPIE_REF]); assert.equal(r.code, 2); assert.match(r.out, /ne vaut que pour la production/);
});
