// La copie de test a-t-elle la structure de la production, et quand le dire (scripts/lib/parite-schema.mjs).
// Tout est PUR ici : aucun réseau, aucune base. Le banc sur PostgreSQL : tests/sql/recaler-copie-test.test.sh.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COPIE_REF, GENRE_PRODUCTION_SEULE, GESTE_COPIE, NOMS_MAX, PRODUCTION_REF, SQL_DEFINITIONS, SQL_JOURNAL, SQL_STRUCTURE, TOLERANCE_H,
  annoter, porteStructure, comparerStructures, compterParGenre, indexer, jugerParite, mesurerParite, migrationsEnRetard, noteParite, rapportParite, resumerParite,
} from "../../scripts/lib/parite-schema.mjs";
import { estSelectSeul } from "../../scripts/veille-production.mjs";
import fs from "node:fs";

const l = (genre, nom, h = "aaaaaaaaaaaa") => ({ genre, nom, h });
/** Le minimum d'une structure lisible : `indexer` refuse une lecture qui n'aurait ni table, ni droit… */
const BASE = [l("table", "public.t"), l("colonne", "public.t.id"), l("fonction", "public.f()"), l("regle", "public.t · lecture"), l("droit", "table public.t → anon")];
const NOW = Date.parse("2026-12-22T16:00:00Z");
const ilYa = (h) => new Date(NOW - h * 3600e3).toISOString();
const mig = (fichier, h, empreinte = "e") => ({ fichier, empreinte, le: ilYa(h) });
/** Une comparaison avec UN écart, et les journaux qu'on lui donne. */
const ecart = (extra = {}) => ({ ...comparerStructures([...BASE, l("fonction", "public.neuve()")], BASE), retard: [], avance: [], ...extra });

test("comparer : ce qui manque, ce qui diffère, ce qui est en trop — par son nom", () => {
  // Mutation : comparer les noms sans les empreintes → la fonction changée passe pour égale → rougit.
  const m = comparerStructures([...BASE, l("index", "public.i"), l("colonne", "public.t.n", "111111111111")], [...BASE, l("colonne", "public.t.n", "222222222222"), l("vue", "public.v")]);
  assert.deepEqual(m, { egales: false, compares: 7, manquants: [{ genre: "index", nom: "public.i" }], enTrop: [{ genre: "vue", nom: "public.v" }], differents: [{ genre: "colonne", nom: "public.t.n" }] });
  assert.equal(comparerStructures(BASE, [...BASE].reverse()).egales, true, "l'ordre des lignes n'est pas un écart");
  // Un même nom sous deux genres : deux éléments.
  assert.deepEqual(comparerStructures([...BASE, l("index", "public.t")], BASE).manquants, [{ genre: "index", nom: "public.t" }]);
});

test("une tâche qui appelle un projet ne vit que sur la production : son absence de la copie est normale, sa présence ne l'est pas", () => {
  // Mutation : retirer le `continue` de GENRE_PRODUCTION_SEULE → la copie serait toujours « en retard » → rougit.
  const tache = l(GENRE_PRODUCTION_SEULE, "pilotage_veille");
  assert.equal(comparerStructures([...BASE, tache], BASE).egales, true);
  assert.deepEqual(comparerStructures([...BASE, tache], [...BASE, tache]).enTrop, [{ genre: GENRE_PRODUCTION_SEULE, nom: "pilotage_veille" }]);
});

test("une lecture vide, tronquée ou double LÈVE : ce n'est jamais « aucun écart »", () => {
  for (const rien of [null, undefined, {}, [], "x"]) assert.throws(() => indexer(rien, "copie"), /illisible|incomplète/);
  assert.throws(() => comparerStructures(BASE, BASE.filter((x) => x.genre !== "droit")), /incomplète \(copie de test\) : aucun élément « droit »/);
  assert.throws(() => indexer([...BASE, BASE[0]], "production"), /lu deux fois/);
  assert.throws(() => indexer([...BASE, { genre: "table", nom: "public.x" }], "production"), /ligne illisible/);
});

test("les requêtes : des SELECT seuls, un nom et une empreinte pour la CI — jamais une définition, le dépôt est public", () => {
  for (const q of [SQL_STRUCTURE, SQL_DEFINITIONS, SQL_JOURNAL]) assert.equal(estSelectSeul(q), true, q.slice(0, 60));
  // Mutation : ajouter `d` aux colonnes de SQL_STRUCTURE → une commande planifiée (adresse, clé) sortirait dans un journal public → rougit.
  const finale = SQL_STRUCTURE.slice(SQL_STRUCTURE.lastIndexOf(") select "));
  assert.match(finale, /^\) select genre, nom, substr\(md5\(.*\), 1, 12\) as h from objets order by genre, nom$/);
  // Même sur le poste, la définition d'une tâche qui appelle la production ne sort pas.
  assert.ok(SQL_DEFINITIONS.includes("case when genre <> 'tache_externe' then d end as d"));
  assert.equal(SQL_DEFINITIONS.slice(SQL_DEFINITIONS.lastIndexOf(", substr(md5(")), SQL_STRUCTURE.slice(SQL_STRUCTURE.lastIndexOf(", substr(md5(")), "la même empreinte des deux côtés");
  assert.notEqual(COPIE_REF, PRODUCTION_REF);
});

test("nos schémas se déduisent, ils ne se listent pas : un schéma resté sur la seule copie se voit, et le déclencheur qu'il accroche à une de nos tables aussi", () => {
  // Le 22/12, la comparaison portait sur les trois schémas de la production : le quatrième, `diffusion_privee`, était
  // invisible, et son déclencheur a fait échouer toute modification d'activité sur la copie « à niveau ».
  // Mutation : revenir à `nspname in ('public', 'rencontres_prive', …)` → rougit.
  const ns = SQL_STRUCTURE.slice(0, SQL_STRUCTURE.indexOf("), roles as ("));
  assert.match(ns, /nspname not in \('auth', 'cron', 'extensions', .*'storage', .*'vault'\)/);
  assert.doesNotMatch(ns, /rencontres_prive|passio_realtime_budget|nspname in \(/);
  assert.match(ns, /pg_get_userbyid\(nspowner\) !~ '\^supabase_'/, "un schéma neuf de la plateforme n'est pas à nous");
  // Mutation : remettre `join ns on ns.oid = p.pronamespace` seul → le déclencheur d'une de nos tables vers ailleurs disparaît → rougit.
  assert.match(SQL_STRUCTURE, /where not t\.tgisinternal and \(tn\.oid in \(select oid from ns\) or p\.pronamespace in \(select oid from ns\)\)/);
  assert.match(SQL_STRUCTURE, /select 'schema', ns\.sch, 0/);
  assert.match(SQL_STRUCTURE, /select 'type', ns\.sch/);
});

test("journaux : par fichier ET empreinte, de la plus ancienne à la plus récente, sans doublon", () => {
  const production = [mig("b.sql", 10), mig("a.sql", 50), mig("a.sql", 40, "corrigée"), mig("a.sql", 30)];
  assert.deepEqual(migrationsEnRetard(production, [mig("b.sql", 9)]).map((x) => [x.fichier, x.empreinte]), [["a.sql", "e"], ["a.sql", "corrigée"]]);
  assert.deepEqual(migrationsEnRetard(production, production), []);
  assert.throws(() => migrationsEnRetard(null, []), /journal illisible/);
});

test("quand prévenir : une migration en route se tait trois jours ; au-delà, ou sans explication, la copie a décroché", () => {
  const etat = (m) => jugerParite(m, NOW).etat;
  assert.equal(etat({ ...ecart(), egales: true }), "egale", "même structure : le retard du journal ne compte pas");
  assert.equal(etat(ecart({ retard: [mig("a.sql", 5)] })), "en_route");
  // La borne : trois jours pile se taisent encore, une minute de plus prévient. Mutation : `<=` → `<` → rougit.
  assert.equal(etat(ecart({ retard: [mig("a.sql", TOLERANCE_H)] })), "en_route");
  assert.equal(etat(ecart({ retard: [mig("a.sql", TOLERANCE_H + 1 / 60)] })), "decrochee");
  // Mutation : juger la DERNIÈRE migration au lieu de la plus ancienne → un flux continu cacherait le décrochage → rougit.
  const longue = jugerParite(ecart({ retard: [mig("a.sql", 26 * 24), mig("b.sql", 1)] }), NOW);
  assert.deepEqual([longue.etat, longue.depuis], ["decrochee", ilYa(26 * 24)]);
  // Essayée sur la copie d'abord : fraîche, elle explique l'écart ; vieille, elle n'excuse plus rien.
  // Mutation : `m.avance.some(recente)` → `m.avance.length` → un essai abandonné tairait tout → rougit.
  assert.equal(etat(ecart({ avance: [mig("essai.sql", 5)] })), "en_route");
  assert.equal(etat(ecart({ avance: [mig("essai.sql", 40 * 24)] })), "decrochee");
  assert.equal(etat(ecart()), "decrochee", "aucun journal ne l'explique : une base modifiée à la main");
  // Des journaux non lus, ou une date illisible, ne valent pas « récent ».
  assert.equal(etat(ecart({ retard: null, avance: null })), "inconnu");
  assert.equal(etat(ecart({ retard: [{ fichier: "a.sql", empreinte: "e", le: "hier" }] })), "decrochee");
});

test("une migration de données seules ne date pas un écart : une purge vieille d'un mois ne fait pas sonner le premier écart normal", async () => {
  // Mutation : retirer `.filter(compte)` de jugerParite → « décrochée depuis un mois » une heure après une migration → rougit.
  const purge = { ...mig("migrations/purge.sql", 30 * 24), structure: false };
  assert.equal(jugerParite(ecart({ retard: [purge, mig("migrations/neuve.sql", 1)] }), NOW).etat, "en_route");
  assert.equal(jugerParite(ecart({ retard: [purge] }), NOW).etat, "decrochee", "elle n'explique pas non plus un écart de structure");
  assert.match(resumerParite(ecart({ retard: [purge, mig("a.sql", 26 * 24)] }), NOW).texte, /1 migration de retard/, "ni ne se compte");
  // Inconnue (fichier introuvable) : elle compte. Dans le doute, on prévient.
  assert.equal(jugerParite(ecart({ retard: [{ ...purge, structure: null }] }), NOW).depuis, purge.le);
  const [a, b, c, d] = await annoter(["migrations/purge.sql", "migrations/table.sql", "migrations/absente.sql", "../secret.sql"].map((fichier) => ({ fichier })), async (f) => {
    if (f.includes("absente")) throw new Error("ENOENT");
    assert.ok(!f.includes(".."), "rien hors de migrations/ n'est lu");
    return f.includes("table") ? "begin; alter table public.t add column x int; commit;" : "-- create table : non\nbegin; delete from public.t; /* drop */ commit;";
  });
  assert.deepEqual([a, b, c, d].map((x) => x.structure), [false, true, null, null]);
  // Sur les vrais fichiers : un message, une purge et les lots de passions ; rien d'autre qu'on aurait pris pour des données.
  const lire = (f) => fs.readFileSync("migrations/" + f, "utf8");
  // Les deux dernières passent par des tables temporaires (`on commit drop`) : mutation, ne pas les retirer → rougit.
  for (const f of ["message_vrais_noms_2026-12-16.sql", "purge_discussion_activite_orpheline_2026-11-28.sql", "delta_passions_2026-09-10.sql", "migration_menage_publications_test_2026-11-12.sql", "migration_conv_members_reparation_2026-11-03.sql"]) assert.equal(porteStructure(lire(f)), false, f);
  for (const [sql, attendu] of [["drop table if exists v;", false], ["drop table if exists v; drop table public.vraie;", true], ["drop table v, public.vraie;", true], ["drop table public.vraie, v;", true]]) {
    assert.equal(porteStructure("create temp table v (x int) on commit drop; " + sql), attendu, sql);
  }
  for (const f of ["migration_vrais_noms_2026-12-16.sql", "migration_purge_historique_taches_2026-12-21.sql"]) assert.equal(porteStructure(lire(f)), true, f);
  assert.equal(porteStructure("insert into storage.buckets values ('x')"), true, "un seau est comparé comme une structure");
  // Un ordre construit à l'exécution peut tout écrire : il passe par la copie d'abord (23/12, l'export des paiements).
  assert.equal(porteStructure("do $$ begin execute replace(pg_get_functiondef('f()'::regprocedure), 'a', 'b'); end $$;"), true);
});

test("la ligne : un verdict et des comptages, aucun nom d'élément", () => {
  assert.equal(resumerParite({ ...ecart(), egales: true, compares: 3358 }, NOW).texte, "copie de test : même structure que la production (3358 éléments comparés)");
  assert.equal(resumerParite(ecart({ retard: [mig("a.sql", 5)] }), NOW).texte, "copie de test : 1 écart, une migration est en route (tolérance 3 j)");
  const r = resumerParite(ecart({ retard: [mig("a.sql", 26 * 24), mig("b.sql", 1)] }), NOW);
  assert.equal(r.texte, "copie de test : 1 écart avec la production, 2 migrations de retard depuis le 2026-11-26 — sur le poste, double-cliquer Remettre-copie-de-test (docs/STAGING.md)");
  assert.match(resumerParite(ecart(), NOW).texte, /1 écart avec la production, qu'aucune migration n'explique — sur le poste/);
  assert.match(resumerParite(ecart({ retard: null }), NOW).texte, /journaux des migrations illisibles/);
  for (const m of [ecart(), ecart({ retard: [mig("a.sql", 999)] })]) assert.doesNotMatch(resumerParite(m, NOW).texte, /neuve/);
});

test("la note : le geste d'abord, puis l'écart nommé et borné ; aucune note tant que la copie n'a pas décroché", () => {
  for (const m of [{ ...ecart(), egales: true }, ecart({ retard: [mig("a.sql", 5)] }), ecart({ retard: null, avance: null })]) assert.equal(noteParite(m, NOW), null);
  const n = noteParite(ecart({ retard: [mig("a.sql", 26 * 24)] }), NOW);
  assert.equal(n.titre, "[COPIE DE TEST] 1 écart avec la production depuis le 2026-11-26");
  assert.ok(n.corps.indexOf(GESTE_COPIE + ".cmd") < n.corps.indexOf("## L'écart"), "le geste avant le détail");
  assert.match(n.corps, /^manque · fonction · public\.neuve\(\)$/m);
  assert.match(n.corps, /- Manque à la copie : 1 fonction/);
  assert.match(n.corps, /1 migration de retard, la plus ancienne du 2026-11-26/);
  assert.match(noteParite(ecart(), NOW).titre, /^\[COPIE DE TEST\] 1 écart avec la production$/);
  assert.match(noteParite(ecart(), NOW).corps, /Aucune migration de la production ne l'explique/);
  assert.doesNotMatch(noteParite(ecart(), NOW).corps, /essai/);
  // ⚠️ La note est PUBLIQUE : ce que la seule copie porte (un chantier pas poussé, un correctif de sécurité essayé
  // avant la production) se compte sans être nommé. Mutation : remettre `enTrop` ou les fichiers d'essai → rougit.
  const essaye = comparerStructures(BASE, [...BASE, l("fonction", "public.correctif_secret()"), l("schema", "chantier")]);
  const avecEssai = noteParite({ ...essaye, retard: [], avance: [mig("migrations/correctif_secret.sql", 12 * 24), mig("migrations/autre.sql", 900)] }, NOW);
  assert.match(avecEssai.corps, /- En trop sur la copie : 1 fonction, 1 schéma/);
  assert.match(avecEssai.corps, /- 2 essais sur la seule copie, dont la remise à niveau retirera la structure/);
  assert.doesNotMatch(avecEssai.titre + avecEssai.corps, /secret|chantier|autre\.sql|```/);
  // Bornée : au-delà de NOMS_MAX, on compte. Un accent grave dans un nom ne ferme pas le bloc.
  const beaucoup = comparerStructures([...BASE, l("fonction", "public.`piège`\nx"), ...Array.from({ length: NOMS_MAX + 4 }, (_, i) => l("index", "public.i" + i))], BASE);
  const corps = noteParite({ ...beaucoup, retard: [], avance: [] }, NOW).corps;
  const bloc = corps.split("```");
  assert.equal(bloc.length, 3, "un seul bloc de code, ouvert et fermé");
  assert.equal(bloc[1].trim().split("\n").length, NOMS_MAX + 1);
  assert.match(bloc[1], /… et 5 de plus : node scripts\/parite-copie-test\.mjs/);
});

test("mesurer : quatre lectures, deux par projet ; un journal illisible ne retire rien à la comparaison ; une structure illisible, si", async () => {
  const lectures = [];
  const lire = (reponses) => async (ref, sql) => {
    const quoi = (ref === PRODUCTION_REF ? "production" : ref === COPIE_REF ? "copie" : ref) + (sql === SQL_STRUCTURE ? " structure" : sql === SQL_JOURNAL ? " journal" : " ?");
    lectures.push(quoi);
    const r = reponses[quoi]; if (r instanceof Error) throw r; return r;
  };
  const bonnes = { "production structure": [...BASE, l("vue", "public.v")], "copie structure": BASE, "production journal": [mig("a.sql", 5)], "copie journal": [mig("essai.sql", 9)] };
  const m = await mesurerParite(lire(bonnes));
  assert.deepEqual(lectures, ["production structure", "copie structure", "production journal", "copie journal"]);
  assert.deepEqual([m.manquants, m.retard.map((x) => x.fichier), m.avance.map((x) => x.fichier)], [[{ genre: "vue", nom: "public.v" }], ["a.sql"], ["essai.sql"]]);
  const sansJournal = await mesurerParite(lire({ ...bonnes, "copie journal": new Error("HTTP 500") }));
  assert.deepEqual([sansJournal.manquants.length, sansJournal.retard, sansJournal.avance], [1, null, null]);
  await assert.rejects(mesurerParite(lire({ ...bonnes, "copie structure": new Error("HTTP 401") })), /401/);
  await assert.rejects(mesurerParite(lire({ ...bonnes, "copie structure": [] })), /incomplète/);
});

test("les comptages et le rapport du poste se lisent", () => {
  assert.equal(compterParGenre([{ genre: "droit" }, { genre: "droit" }], [{ genre: "regle" }]), "2 droits, 1 règle d'accès");
  assert.equal(compterParGenre([{ genre: "inconnu" }]), "1 inconnu");
  assert.match(rapportParite({ ...ecart(), egales: true, compares: 12, retard: [] }), /^✅ même structure : 12 éléments comparés, aucun écart\.$/);
  assert.match(rapportParite(ecart({ retard: [mig("a.sql", 26 * 24)] })), /manque à la copie : 1 fonction\n {2}fonction {2}public\.neuve\(\)\n\nmigrations reçues par la production et absentes du journal de la copie : 1\n {2}2026-11-26 {2}a\.sql/);
  assert.match(rapportParite(ecart({ avance: [mig("essai.sql", 12 * 24)] })), /essais, reçus par la seule copie : 1\n {2}2026-12-10 {2}essai\.sql/);
});
