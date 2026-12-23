// Les GARDES de la remise à niveau de la copie de test (scripts/recaler-copie-test.mjs et
// scripts/lib/recalage-schema.mjs) : la production n'est que lue, la cible ne se choisit pas, rien ne
// part à l'essai. Ce que le SQL produit réellement : tests/sql/recaler-copie-test.test.sh, sur PostgreSQL.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { COPIE_REF, PRODUCTION_REF, SQL_DEFINITIONS, SQL_JOURNAL, SQL_STRUCTURE } from "../../scripts/lib/parite-schema.mjs";
import { archiveAvant, planifierRecalage, sqlEssaisRetires, sqlJournalRecale, transaction } from "../../scripts/lib/recalage-schema.mjs";
import { Refus, attendreCi, canal, ciSurLaCopie, lireJeton, recaler, verifierCible } from "../../scripts/recaler-copie-test.mjs";

const OUTIL = path.resolve("scripts/recaler-copie-test.mjs");
const dossier = () => fs.mkdtempSync(path.join(os.tmpdir(), "recalage-"));
const e = (genre, nom, d, h = "aaaaaaaaaaaa", rang = 0) => ({ genre, nom, rang, d, h });
const droit = (nom, d, h) => e("droit", nom, { sur: "table", q: "public.t", tq: null, col: null, role: "anon", privs: "SELECT", avec: "", ...d }, h);
const BASE = [
  e("table", "public.t", { q: "public.t", k: "r", rls: true, forcee: false, ri: "d", idx: null }), e("colonne", "public.t.id", { t: "public.t", c: "id", typ: "text", nn: true, id: "", gen: "", def: null }),
  e("fonction", "public.f()", { q: "public.f()", k: "f", rend: "integer", def: "CREATE FUNCTION public.f() …" }), e("regle", "public.t · lecture", { t: "public.t", n: "lecture", permissive: "PERMISSIVE", cmd: "SELECT", roles: "public", using: "true", check: null }),
  droit("table public.t → anon", {}),
];
const plan = (...enPlus) => planifierRecalage([...BASE, ...enPlus], BASE).instructions;

/** Une fausse API de gestion : ce qui est demandé, à qui, et sous quelle forme. */
function api({ production = BASE, copie = BASE, journalProduction = [], journalCopie = [], nom = "PASSIO staging", echec = null } = {}) {
  const appels = [];
  let recalee = false;
  const fetchFn = async (url, o) => {
    const ref = /projects\/([a-z0-9]{20})/.exec(url)[1], corps = o.body ? JSON.parse(o.body) : null;
    const genre = !corps ? "nom" : corps.read_only === true ? "lecture" : "ECRITURE";
    appels.push([ref === PRODUCTION_REF ? "production" : ref === COPIE_REF ? "copie" : ref, genre]);
    assert.equal(o.headers.Authorization, "Bearer sbp_factice");
    if (genre === "ECRITURE" && echec) return { ok: false, status: 400, text: async () => echec };
    if (genre === "ECRITURE") recalee = true;
    const rendu = !corps ? { name: nom } : genre === "ECRITURE" ? [] : corps.query === SQL_JOURNAL ? (ref === PRODUCTION_REF ? journalProduction : journalCopie)
      : corps.query === SQL_DEFINITIONS ? (ref === PRODUCTION_REF || recalee ? production : copie) : assert.fail("lecture inattendue");
    return { ok: true, status: 200, text: async () => JSON.stringify(rendu) };
  };
  return { appels, c: canal("sbp_factice", { fetchFn }) };
}

test("à l'essai, rien n'est écrit : ni sur la copie, ni ailleurs — les deux fichiers restent sur le poste", async () => {
  // Mutation : retirer le `return` de l'essai → une écriture part → rougit.
  const { appels, c } = api({ copie: BASE.slice(0, 5), production: [...BASE, e("index", "public.i", { q: "public.i", def: "CREATE INDEX i ON public.t (id)" })] });
  const d = dossier(), dits = [];
  const r = await recaler({ c, dossier: d, dire: (x) => dits.push(x) });
  assert.equal(r.code, 3);
  assert.deepEqual([...new Set(appels.map(([, g]) => g))], ["lecture"]);
  assert.match(fs.readFileSync(path.join(d, "plan.sql"), "utf8"), /CREATE INDEX i ON public\.t \(id\);/);
  assert.ok(fs.existsSync(path.join(d, "avant.sql")));
  assert.match(dits.join("\n"), /manque : 1 index[\s\S]*Rien n'a été envoyé/);
});

test("appliqué : une seule écriture, sur la copie, après avoir vérifié son nom ; puis les deux bases sont relues", async () => {
  const { appels, c } = api({ production: [...BASE, e("index", "public.i", { q: "public.i", def: "CREATE INDEX i ON public.t (id)" })] });
  const r = await recaler({ appliquer: true, c, dossier: dossier() });
  assert.equal(r.code, 0);
  assert.deepEqual(appels[0], ["copie", "nom"], "la cible est vérifiée AVANT toute lecture");
  assert.deepEqual(appels.filter(([, g]) => g === "ECRITURE"), [["copie", "ECRITURE"]]);
  assert.deepEqual(appels.slice(-2), [["production", "lecture"], ["copie", "lecture"]], "le verdict vient d'une relecture, pas de la transaction");
  // Une API qui refuse la transaction : une erreur dite, jamais « validée ».
  const dits = [];
  await assert.rejects(recaler({ appliquer: true, dossier: dossier(), dire: (x) => dits.push(x), c: api({ echec: "ERROR: dépendance", production: [...BASE, e("index", "public.i", { q: "public.i", def: "CREATE INDEX i ON public.t (id)" })] }).c }), /400 : ERROR: dépendance/);
  assert.doesNotMatch(dits.join("\n"), /validée/);
  // Déjà à niveau : aucune écriture. À niveau mais journal en retard : seul le journal part.
  const egale = api(); assert.equal((await recaler({ appliquer: true, c: egale.c, dossier: dossier() })).code, 0);
  assert.ok(!egale.appels.some(([, g]) => g === "ECRITURE"));
  const journal = api({ journalProduction: [{ fichier: "migrations/a.sql", empreinte: "b".repeat(64), le: "2026-12-01" }] });
  assert.match((await recaler({ appliquer: true, c: journal.c, dossier: dossier() })).sql, /insert into public\.migrations_appliquees/);
});

test("la cible ne se choisit pas : un projet qui ne s'appelle pas « staging » est refusé, et aucun argument n'en désigne un autre", async () => {
  // Mutation : retirer le contrôle du nom → un staging recréé sous la même référence passerait sans être reconnu → rougit.
  const mauvais = api({ nom: "PASSIO" });
  await assert.rejects(recaler({ appliquer: true, c: mauvais.c, dossier: dossier() }), Refus);
  assert.deepEqual(mauvais.appels, [["copie", "nom"]], "refusé avant de lire quoi que ce soit");
  assert.match(await verifierCible(api().c), /staging/);
  const cli = (args, env = {}) => spawnSync(process.execPath, [OUTIL, ...args], { encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "", SUPABASE_ACCESS_TOKEN: "sbp_factice", ...env } });
  for (const args of [["--projet", PRODUCTION_REF], ["--cible", COPIE_REF, "--appliquer"], ["production"]]) {
    const r = cli(args); assert.equal(r.status, 2, r.stdout); assert.match(r.stdout, /argument inconnu/);
  }
  // Jamais depuis la CI (ADR-012) : elle ne fait que mesurer.
  const ci = cli(["--appliquer"], { GITHUB_ACTIONS: "true" });
  assert.equal(ci.status, 2); assert.match(ci.stdout, /jamais depuis la CI/);
});

test("un essai posé sur la seule copie est NOMMÉ, et refusé s'il est frais : c'est peut-être le travail d'une autre session", async () => {
  const NOW = Date.parse("2026-12-22T16:00:00Z"), essai = (le, fichier = "migrations/diffusion.sql") => ({ fichier, empreinte: "d".repeat(64), le });
  // Frais : refusé, rien n'est écrit. Mutation : retirer le refus → une écriture part → rougit.
  const frais = api({ journalCopie: [essai("2026-12-20T09:00:00Z")] });
  await assert.rejects(recaler({ appliquer: true, c: frais.c, dossier: dossier(), now: NOW }), (x) => x instanceof Refus && /migrations\/diffusion\.sql/.test(x.message) && /--ecraser-essai/.test(x.message));
  assert.ok(!frais.appels.some(([, g]) => g === "ECRITURE"));
  assert.equal((await recaler({ appliquer: true, ecraserEssai: true, c: api({ journalCopie: [essai("2026-12-20T09:00:00Z")] }).c, dossier: dossier(), now: NOW })).code, 0);
  // Ancien : retiré, mais nommé ; le journal de la copie cesse de dire qu'elle le porte.
  const dits = [], ancien = api({ journalCopie: [essai("2026-12-10T09:00:00Z")] });
  const r = await recaler({ appliquer: true, c: ancien.c, dossier: dossier(), now: NOW, dire: (x) => dits.push(x) });
  assert.equal(r.code, 0);
  assert.match(dits.join("\n"), /essais retirés, que la seule copie avait reçus : 1\n {4}2026-12-10 {2}migrations\/diffusion\.sql/);
  assert.match(r.sql, /set statut = 'retire'.*\n where statut in \('applique', 'structure'\) and \(fichier, empreinte\) in \(\('migrations\/diffusion\.sql', 'd{64}'\)\);/);
  assert.deepEqual(sqlEssaisRetires([]), []);
  assert.throws(() => sqlEssaisRetires([{ fichier: "x", empreinte: "') or true --", le: "" }]), /empreinte illisible/);
});

test("un schéma resté sur la seule copie part EN DERNIER, ses déclencheurs d'abord, sans toucher à ses droits une fois parti", () => {
  const s = (genre, nom, d) => e(genre, nom, d);
  const essai = [
    s("schema", "essai", { q: "essai" }), s("table", "essai.vagues", { q: "essai.vagues", k: "r", rls: false, forcee: false, ri: "d", idx: null }),
    s("colonne", "essai.vagues.cle", { t: "essai.vagues", c: "cle", typ: "text", nn: true, id: "", gen: "", def: "essai.cle()" }), s("fonction", "essai.cle()", { q: "essai.cle()", k: "f", rend: "text", def: "CREATE FUNCTION essai.cle() …" }),
    s("declencheur", "public.t · t_essai", { t: "public.t", n: "t_essai", etat: "O", def: "CREATE TRIGGER t_essai …" }), s("sequence", "de essai.vagues.id", { q: null, tq: "essai.vagues", col: "id", lien: "a" }),
    droit("schéma essai → anon", { sur: "schéma", q: "essai", privs: "" }), droit("défaut postgres r essai → service_role", { sur: "défaut", q: "r", tq: "essai", role: "service_role" }), droit("table essai.vagues → anon", { q: "essai.vagues" }),
  ];
  const p = planifierRecalage(BASE, [...BASE, ...essai]);
  // Mutation : `drop schema` avant ses tables, ou un `revoke` sur ce qui n'existe plus → la transaction entière échouerait → rougit.
  assert.deepEqual(p.instructions, ["drop trigger t_essai on public.t", "alter table essai.vagues alter column cle drop default", "drop function essai.cle()", "alter table essai.vagues drop column cle", "drop table essai.vagues", "drop schema essai"].filter((x) => p.instructions.includes(x) || !/drop column/.test(x)));
  // Ce que l'outil ne sait pas réécrire se DIT dans l'archive, sans empêcher le reste.
  assert.match(archiveAvant(p.retires), /-- sequence de essai\.vagues\.id\n-- écart que l'outil ne sait pas rendre : séquence serial/);
  assert.match(archiveAvant(p.retires), /create schema essai;/);
  assert.deepEqual(plan(s("schema", "neuf", { q: "neuf" })), ["create schema neuf"]);
});

test("le canal : une lecture se dit lecture, et rien d'autre que les requêtes connues ne se lit", async () => {
  const { c, appels } = api();
  assert.throws(() => c.lire(PRODUCTION_REF, "delete from public.profiles"), Refus);
  assert.throws(() => c.lire(PRODUCTION_REF, "select * from auth.users"), Refus);
  await c.lire(PRODUCTION_REF, SQL_DEFINITIONS); await c.lire(PRODUCTION_REF, SQL_JOURNAL);
  assert.deepEqual(appels, [["production", "lecture"], ["production", "lecture"]], "`read_only` : la base elle-même refuserait une écriture");
  assert.deepEqual(Object.keys(c).sort(), ["ecrireSurLaCopie", "lire", "nommer"], "aucun geste qui prendrait une cible en argument pour écrire");
  assert.ok(SQL_STRUCTURE.startsWith("with ns as"), "prémisse du contrôle des lectures");
});

test("le jeton : le personnel de la CLI, jamais une clé de service, et jamais imprimé", () => {
  const maison = dossier(); fs.mkdirSync(path.join(maison, ".supabase")); fs.writeFileSync(path.join(maison, ".supabase", "access-token"), "sbp_du_poste\n");
  assert.equal(lireJeton({}, maison), "sbp_du_poste");
  assert.equal(lireJeton({ SUPABASE_ACCESS_TOKEN: " sbp_de_la_variable " }, maison), "sbp_de_la_variable");
  assert.throws(() => lireJeton({}, dossier()), /supabase login/);
  assert.throws(() => lireJeton({ SUPABASE_ACCESS_TOKEN: "eyJhbGciOi.secret" }, maison), (x) => x instanceof Refus && !/eyJ/.test(x.message));
});

test("la CI joue sur la copie : on attend ; `gh` muet : on le dit et on continue", async () => {
  const gh = (jobs) => (a) => JSON.stringify(/\/jobs/.test(a[1]) ? { jobs } : { workflow_runs: [{ id: 1 }] });
  assert.equal(ciSurLaCopie(gh([{ name: "Suites production (comptes réels)", status: "in_progress" }])), true);
  assert.equal(ciSurLaCopie(gh([{ name: "Suites production (comptes réels)", status: "queued" }, { name: "Suites navigateur (1/6)", status: "in_progress" }])), false);
  assert.equal(ciSurLaCopie(() => JSON.stringify({})), false);
  const dits = [];
  let restants = 2;
  assert.equal(await attendreCi((x) => dits.push(x), { occupee: () => restants-- > 0, pause: 1 }), true);
  assert.equal(dits.length, 1, "l'attente s'annonce une fois : " + dits.join(" | "));
  assert.equal(await attendreCi(() => {}, { occupee: () => false }), false);
  assert.equal(await attendreCi((x) => dits.push(x), { occupee: () => { throw new Error("gh absent"); } }), false);
  assert.match(dits.at(-1), /état de la CI non lu/);
  await assert.rejects(attendreCi(() => {}, { occupee: () => true, pause: 1, essais: 3 }), Refus);
  // Rien ne s'écrit avant la fin de l'attente ; et s'il a fallu attendre, le plan est REFAIT sur ce que les bases
  // portent alors. Mutation : appliquer le plan d'avant l'attente → les relectures disparaissent → rougit.
  for (const [attendu, lectures] of [[true, 10], [false, 6]]) {
    const { appels, c } = api({ production: [...BASE, e("index", "public.i", { q: "public.i", def: "CREATE INDEX i ON public.t (id)" })] });
    let ecrits = null;
    const r = await recaler({ appliquer: true, attendre: true, c, dossier: dossier(), attendreCiFn: async () => { ecrits = appels.filter(([, g]) => g === "ECRITURE").length; return attendu; } });
    assert.deepEqual([r.code, ecrits, appels.filter(([, g]) => g === "ECRITURE").length, appels.filter(([, g]) => g === "lecture").length], [0, 0, 1, lectures], "attendu : " + attendu);
  }
  // Le nom du job attendu est celui du workflow. Mutation : renommer le job sans l'outil → rougit.
  assert.match(fs.readFileSync(".github/workflows/deploy.yml", "utf8"), /^ {4}name: Suites production \(comptes réels\)$/m);
});

test("la transaction : tout ou rien, bornée, et refusée par une base qui porte la veille du pilotage", () => {
  const t = transaction(["select 1"]).split(";\n\n");
  assert.equal(t[0], "begin"); assert.equal(t.at(-1).trim(), "commit;");
  assert.ok(t.findIndex((x) => /pilotage_veille/.test(x)) < t.indexOf("select 1"), "la garde passe avant la première instruction");
  assert.ok(t.some((x) => /lock_timeout/.test(x)) && t.some((x) => /statement_timeout/.test(x)));
});

test("jamais de cascade, et un écart que l'outil ne sait pas rendre LÈVE au lieu d'être tu", () => {
  for (const f of ["scripts/lib/recalage-schema.mjs", "scripts/recaler-copie-test.mjs"]) assert.doesNotMatch(fs.readFileSync(f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, ""), /\bcascade\b/i, f);
  const leve = (genre, nom, d) => assert.throws(() => plan(e(genre, nom, d)), /ne sait pas rendre/, nom);
  leve("table", "public.parts", { q: "public.parts", k: "p", rls: false, forcee: false, ri: "d" });
  leve("sequence", "de public.t.n", { lien: "a", tq: "public.t", col: "n" });
  leve("colonne", "public.t.calc", { t: "public.t", c: "calc", typ: "text", nn: false, id: "", gen: "v", def: "1" });
  leve("diffusion", "public.t", { t: "public.t", cols: "id", filtre: "(id = 1)" });
  leve("type", "public.d", { q: "public.d", k: "d", base: "text", valeurs: null });
  leve("declencheur", "public.t · d", { t: "public.t", n: "d", etat: "X", def: "CREATE TRIGGER d …" });
  for (const genre of ["extension", "seau", "tache_externe"]) assert.throws(() => planifierRecalage(BASE, [...BASE, e(genre, "x", {})]), /ne sait pas rendre/, genre);
  // Une colonne d'identité ou calculée qui change ne se modifie pas sur place.
  const col = (d) => e("colonne", "public.t.n", { t: "public.t", c: "n", typ: "bigint", nn: false, id: "", gen: "", def: null, ...d }, JSON.stringify(d));
  assert.throws(() => planifierRecalage([...BASE, col({ id: "a" })], [...BASE, col({ id: "d" })]), /ne sait pas rendre/);
});

test("un droit de table reposé emporte ceux de colonne : ils sont reposés aussi, même inchangés", () => {
  // `revoke all on table` retire les droits de colonne du rôle : `events.address` n'est privée que par eux.
  // Mutation : retirer la boucle `tablesReposees` → la colonne perd son droit → rougit.
  const colonne = droit("colonne public.t.id → anon", { sur: "colonne", col: "id", privs: "UPDATE" });
  const production = [...BASE.slice(0, 4), droit("table public.t → anon", { privs: "DELETE" }, "bbbbbbbbbbbb"), colonne];
  assert.deepEqual(planifierRecalage(production, [...BASE, colonne]).instructions, [
    'revoke all on table public.t from "anon"', 'grant DELETE on table public.t to "anon"', 'revoke all (id) on table public.t from "anon"', 'grant UPDATE (id) on table public.t to "anon"']);
});

test("l'identité de réplication suit son index : recréé, elle est reposée sur une table qui, elle, n'a pas changé", () => {
  // Sans elle, une table diffusée refuse toute modification (« does not have a replica identity »).
  // Mutation : retirer la boucle `refaitsIci` → rougit.
  const t = e("table", "public.r", { q: "public.r", k: "r", rls: true, forcee: false, ri: "i", idx: "r_rid_key" });
  const cl = (def) => e("contrainte", "public.r · r_rid_key", { t: "public.r", n: "r_rid_key", type: "u", def }, def);
  const p = planifierRecalage([...BASE, t, cl("UNIQUE NULLS NOT DISTINCT (rid)")], [...BASE, t, cl("UNIQUE (rid)")]).instructions;
  assert.deepEqual(p, ["alter table public.r drop constraint r_rid_key", "alter table public.r add constraint r_rid_key UNIQUE NULLS NOT DISTINCT (rid)", "alter table public.r replica identity using index r_rid_key"]);
  // Une autre contrainte de la même table n'y touche pas.
  const autre = (h) => e("contrainte", "public.r · c", { t: "public.r", n: "c", type: "c", def: "CHECK (" + h + ")" }, h);
  assert.ok(!planifierRecalage([...BASE, t, autre("a")], [...BASE, t, autre("b")]).instructions.some((x) => /replica identity/.test(x)));
});

test("une réponse perdue n'est pas un refus : on ne dit pas « rien n'a changé » quand on ne le sait pas", async () => {
  // Mutation : `incertain: false` → le compte rendu affirmerait que la copie est intacte → rougit.
  const essayer = async (reponse) => {
    const c = { ...api({ production: [...BASE, e("index", "public.i", { t: "public.t", n: "i", q: "public.i", def: "CREATE INDEX i ON public.t (id)" })] }).c };
    const vrai = canal("sbp_factice", { fetchFn: reponse });
    return recaler({ appliquer: true, c: { ...c, ecrireSurLaCopie: vrai.ecrireSurLaCopie }, dossier: dossier() }).then(() => null, (x) => x);
  };
  assert.equal((await essayer(async () => ({ ok: false, status: 400, text: async () => "ERROR: refusé" }))).incertain, false);
  assert.equal((await essayer(async () => ({ ok: false, status: 504, text: async () => "gateway timeout" }))).incertain, true);
  assert.equal((await essayer(async () => { throw new TypeError("fetch failed"); })).incertain, true);
});

test("une apostrophe ou un délimiteur dans une donnée ne sort pas de sa chaîne", () => {
  const [tache] = plan(e("tache", "l'essai", { n: "l'essai", quand: "0 * * * *", active: true, commande: "select 'a' $recalage0$" }));
  assert.match(tache, /^do \$recalage1\$ begin perform cron\.schedule\('l''essai', '0 \* \* \* \*', 'select ''a'' \$recalage0\$'\); end \$recalage1\$$/);
  // Le statut n'est pas `applique` : ses données n'ont pas été rejouées. Mutation : remettre le défaut de la colonne → rougit.
  const [journal] = sqlJournalRecale([{ fichier: "migrations/l'une.sql", empreinte: "a".repeat(64), le: "2026-12-01" }], { cible: COPIE_REF });
  assert.ok(journal.includes("'migrations/l''une.sql'") && journal.includes(`'${COPIE_REF}', 'structure', jsonb_build_object('recalage', true`), journal);
  assert.match(journal, /j\.statut in \('applique', 'structure'\)\)$/, "une migration retirée comme essai puis reçue par la production se réinscrit");
  assert.throws(() => sqlJournalRecale([{ fichier: "x", empreinte: "'); drop table t; --", le: "" }], { cible: COPIE_REF }), /empreinte illisible/);
  assert.deepEqual(sqlJournalRecale([], { cible: COPIE_REF }), []);
});

test("ce qui est retiré est archivé avec de quoi le recréer", () => {
  const essai = e("fonction", "public.essai()", { q: "public.essai()", k: "f", rend: "void", def: "CREATE FUNCTION public.essai() …" });
  const p = planifierRecalage(BASE, [...BASE, essai]);
  assert.deepEqual(p.instructions, ["drop function public.essai()"]);
  assert.equal(archiveAvant(p.retires), "-- fonction public.essai()\nCREATE FUNCTION public.essai() …;\n");
});

test("le double-clic extrait l'outil avec TOUT ce qu'il importe, sans dossier de travail git ni accent", () => {
  // 22/12 : le deuxième double-clic a échoué, « missing but already registered worktree » — le dossier avait changé de place.
  const ps1 = fs.readFileSync("scripts/Remettre-copie-de-test.ps1", "utf8"), code = ps1.replace(/^\s*#.*$/gm, "");
  assert.doesNotMatch(code, /worktree|checkout|\bpull\b|reset|stash/, "ni le dépôt, ni ce qui y est en cours, ne bougent");
  for (const f of ["scripts/Remettre-copie-de-test.ps1", "scripts/Remettre-copie-de-test.cmd"]) assert.match(fs.readFileSync(f, "utf8"), /^[\x00-\x7F]*$/, f + " : PowerShell 5.1 lit un .ps1 sans BOM en ANSI");
  // Mutation : importer dans l'outil un fichier hors de scripts/lib → il manquerait sur le poste → rougit.
  const chemins = /archive --format=zip -o \S+ \$ref (.+)$/m.exec(code)[1].trim().split(" ");
  const vus = new Set(), pile = ["scripts/recaler-copie-test.mjs"];
  while (pile.length) {
    const f = pile.pop();
    if (vus.has(f)) continue;
    vus.add(f);
    assert.ok(chemins.some((c) => f === c || f.startsWith(c + "/")), f + " n'est pas dans l'archive : " + chemins.join(" "));
    for (const [, cible] of fs.readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) pile.push(path.posix.join(path.posix.dirname(f), cible));
  }
  assert.ok(vus.size > 3, "la fermeture des imports est bien suivie : " + [...vus].join(", "));
  // « Fini » demande un compte rendu NEUF : un outil qui n'aurait rien exécuté sort aussi en 0.
  assert.match(code, /\$code -eq 0\) -and \(Test-Path \$rapport\) -and \(\(Get-Item \$rapport\)\.LastWriteTime -ge \$debut\)/);
  assert.match(code, /--appliquer --attendre-ci --rapport "\$rapport"/);
  // Un `fetch` raté laisserait tourner l'outil et les migrations d'avant : on s'arrête.
  assert.match(code, /fetch origin main\nif \(\$LASTEXITCODE -ne 0\) \{ Arreter /);
});

test("lancé depuis un dossier lié, l'outil s'exécute quand même, et range ses traces à côté du compte rendu", () => {
  // Mutation : comparer les chemins sans les résoudre → rien ne s'exécute, code 0 → rougit.
  const d = dossier(), lien = path.join(d, "lien");
  fs.symlinkSync(path.resolve("scripts"), lien, process.platform === "win32" ? "junction" : "dir");   // un lien ordinaire exige l'administrateur sous Windows
  const r = spawnSync(process.execPath, [path.join(lien, "recaler-copie-test.mjs"), "--rapport", path.join(d, "compte-rendu.txt"), "--inconnu"], { encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "" } });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(fs.readFileSync(path.join(d, "compte-rendu.txt"), "utf8"), /argument inconnu : --inconnu[\s\S]*Code de sortie : 2/);
  assert.match(fs.readFileSync("scripts/recaler-copie-test.mjs", "utf8"), /dossier: join\(rapport \? dirname\(resolve\(rapport\)\)/);
});
