// ═══════════════════════════════════════════════════════════════════════════
// L'AGENT DE MODÉRATION ET SA MIGRATION DISENT LA MÊME CHOSE (2026-12-23).
//
// Les listes fermées vivent à deux endroits : le module que la fonction emporte
// (`_shared/moderation-agent.js`) et la migration (`contraintes CHECK`, plafonds
// durs, libellés montrés à l'auteur). Une catégorie ajoutée d'un seul côté ferait
// refuser l'écriture en base — donc perdre un verdict — sans qu'aucun banc ne le
// voie. Ce banc relit le SQL contre les constantes.
//   ① les catégories : contraintes, liste masquable, libellés ;
//   ② les plafonds durs de la base couvrent ceux que le module demande ;
//   ③ les raisons écrites par le module passent la contrainte de la base ;
//   ④ ce que la migration promet de ne PAS donner à l'agent.
// Mutation éprouvée : retirer 'illicite' de la liste masquable de `moderation_conclure` → ① rougit.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATEGORIES, CATEGORIES_MASQUABLES, GRAVITES, PLAFONDS, TYPES, decider } from "../../supabase/functions/_shared/moderation-agent.js";

const SQL = fs.readFileSync("migrations/migration_moderation_agent_2026-12-23.sql", "utf8").split("\r\n").join("\n");
const AGENT = fs.readFileSync("supabase/functions/_shared/moderation-agent.js", "utf8");
const liste = (texte) => [...texte.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
const corps = (nom) => {
  const d = SQL.indexOf("create or replace function public." + nom + "(");
  assert.ok(d > 0, nom + " est dans la migration");
  // La fin la plus proche : `end $$;` (plpgsql) ou `$$;` seul sur sa ligne (sql).
  const fins = [SQL.indexOf("\nend $$;", d), SQL.indexOf("\n$$;", d)].filter((i) => i > 0);
  return SQL.slice(d, Math.min(...fins));
};

test("① les catégories : mêmes listes des deux côtés", () => {
  const toutes = Object.keys(CATEGORIES);
  const sansAucune = toutes.filter((c) => c !== "aucune");
  assert.deepEqual(liste(/contenus_masques_motif_check\s+check \(motif is null or motif in \(([^)]+)\)/.exec(SQL)[1]), sansAucune);
  assert.deepEqual(liste(/categorie text check \(categorie in \(([^)]+)\)/.exec(SQL)[1]), toutes);
  assert.deepEqual(liste(/gravite text check \(gravite in \(([^)]+)\)/.exec(SQL)[1]), GRAVITES);
  for (const t of ["moderation_file", "moderation_examens"]) {
    const table = SQL.slice(SQL.indexOf("create table if not exists public." + t));
    assert.deepEqual(liste(/target_type text not null check \(target_type in \(([^)]+)\)/.exec(table)[1]), TYPES, t);
  }
  // Ce que la base accepte de masquer pour l'agent, et pour l'avis du pilote : la liste du module.
  assert.deepEqual(liste(/p_categorie not in \(([^)]+)\)/.exec(corps("moderation_conclure"))[1]), CATEGORIES_MASQUABLES);
  assert.deepEqual(liste(/e\.categorie in \(([^)]+)\)/.exec(corps("moderation_avis"))[1]), CATEGORIES_MASQUABLES);
  // Les libellés montrés à l'auteur sont ceux du module.
  const libelles = Object.fromEntries([...corps("moderation_libelle").matchAll(/when '([a-z_]+)' then '((?:[^']|'')+)'/g)].map((m) => [m[1], m[2].replaceAll("''", "'")]));
  assert.deepEqual(libelles, Object.fromEntries(sansAucune.map((c) => [c, CATEGORIES[c]])));
});

test("② les plafonds durs de la base couvrent ce que le module demande", () => {
  const c = corps("moderation_conclure");
  const durHeure = Number(/coalesce\(p_par_heure, 0\), 0\), (\d+)\)/.exec(c)[1]), durJour = Number(/coalesce\(p_par_jour, 0\), 0\), (\d+)\)/.exec(c)[1]);
  assert.deepEqual([durHeure, durJour], [20, 100]);
  assert.ok(PLAFONDS.masquagesParHeure <= durHeure && PLAFONDS.masquagesParJour <= durJour);
  assert.match(c, /pg_advisory_xact_lock\(hashtextextended\('moderation\|plafond', 0\)\)/, "les plafonds sont comptés sous verrou");
  assert.match(c, /where m\.source = 'agent'/, "seuls les masques de l'agent comptent");
  const p = corps("moderation_prendre");
  assert.ok(PLAFONDS.examensParPassage <= Number(/coalesce\(p_max, 0\), 0\), (\d+),/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParJour <= Number(/coalesce\(p_plafond_jour, 0\), 0\), (\d+)\)/.exec(p)[1]));
  assert.match(p, /for update skip locked/);
  assert.ok(PLAFONDS.essaisMax <= 10, "la base borne les essais à 10");
  assert.match(SQL, /cron\.schedule\('moderation_passage', '\*\/2 \* \* \* \*'/);
});

test("③ toute raison que le module peut écrire passe la contrainte de la base", () => {
  const re = new RegExp(/raison ~ '([^']+)'/.exec(SQL)[1]);
  const raisons = new Set([...AGENT.matchAll(/raison: "([a-z_]+)"/g)].map((m) => m[1]));
  for (const c of Object.keys(CATEGORIES)) for (const g of GRAVITES) for (const n of [0, 60, 85, 100]) {
    for (const ctx of [{ autorise: true, mode: "applique", etalonne: true }, { autorise: false }, { autorise: true, mode: "observation" }, { autorise: true, mode: "applique", etalonne: false }, { autorise: true, mode: "applique", etalonne: true, dejaTranche: true }]) {
      raisons.add(decider({ categorie: c, gravite: g, confiance: n }, ctx).raison);
    }
  }
  assert.ok(raisons.size >= 15, [...raisons].join(","));
  for (const r of raisons) assert.match(r, re, r);
});

test("④ ce que la migration ne donne PAS à l'agent", () => {
  const code = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  assert.ok(!/delete from public\.(posts|post_comments|profiles)\b/.test(code), "aucune suppression de contenu");
  assert.ok(!/auth\.users|banned_until|ban_duration/.test(code), "aucune suspension de compte");
  assert.ok(!/status = 'dismissed'[^;]*\n?[^;]*where[^;]*;/.test(corps("moderation_conclure")) && !corps("moderation_poser_masque").includes("'dismissed'"), "l'agent ne classe jamais un signalement sans suite");
  assert.ok(code.includes("'dismissed'") && corps("moderation_trancher").includes("'dismissed'"), "seul le pilote le fait (moderation_trancher)");
  assert.match(code, /revoke all on function public\.moderation_poser_masque\(text,text,text,text,text\) from service_role/);
  // Les trois déclencheurs de file n'échouent jamais vers l'appelant.
  for (const f of ["moderation_mettre_en_file", "moderation_signalement_en_file"]) assert.match(corps(f), /exception when others then\s+raise warning/, f);
  // La table des examens ne garde pas le texte jugé.
  const examens = SQL.slice(SQL.indexOf("create table if not exists public.moderation_examens"), SQL.indexOf("create index if not exists moderation_examens_cible"));
  assert.ok(!/\b(texte|content|contenu|extrait)\b/.test(examens));
});
