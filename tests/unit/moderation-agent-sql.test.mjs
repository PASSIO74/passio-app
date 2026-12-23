// ═══════════════════════════════════════════════════════════════════════════
// L'AGENT DE MODÉRATION ET SA MIGRATION DISENT LA MÊME CHOSE (2026-12-23).
//
// Les listes fermées vivent à deux endroits : le module que la fonction emporte
// (`_shared/moderation-agent.js`) et la migration (`contraintes CHECK`, plafonds
// durs, libellés montrés à l'auteur). Une catégorie ajoutée d'un seul côté ferait
// refuser l'écriture en base — donc perdre un verdict — sans qu'aucun banc ne le
// voie. Ce banc relit le SQL contre les constantes.
//   ① les catégories, les types, les origines : contraintes, liste masquable, libellés ;
//   ② les plafonds durs de la base couvrent ceux que le module demande, et
//     personne ne monopolise l'agent ;
//   ③ toute raison écrite, par le module ou par la base, passe la contrainte —
//     et toute remontée au pilote a un libellé ;
//   ④ ce que la migration promet de ne PAS donner à l'agent ;
//   ⑤ ce que la base revérifie elle-même au moment de masquer.
// Mutation éprouvée : retirer 'illicite' de la liste masquable de `moderation_conclure` → ① rougit.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CATEGORIES, CATEGORIES_MASQUABLES, GRAVITES, ORIGINES, PLAFONDS, SONNERIES, TYPES, decider, libelleRaison } from "../../supabase/functions/_shared/moderation-agent.js";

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

test("① les catégories, les types, les origines : mêmes listes des deux côtés", () => {
  const toutes = Object.keys(CATEGORIES);
  const sansAucune = toutes.filter((c) => c !== "aucune");
  assert.deepEqual(sansAucune, [...CATEGORIES_MASQUABLES]);
  assert.deepEqual(liste(/contenus_masques_motif_check\s+check \(motif is null or motif in \(([^)]+)\)/.exec(SQL)[1]), sansAucune);
  assert.deepEqual(liste(/contenus_masques_cible_check\s+check \(target_type in \(([^)]+)\)/.exec(SQL)[1]), TYPES);
  assert.deepEqual(liste(/categorie text check \(categorie in \(([^)]+)\)/.exec(SQL)[1]), toutes);
  assert.deepEqual(liste(/gravite text check \(gravite in \(([^)]+)\)/.exec(SQL)[1]), GRAVITES);
  for (const t of ["moderation_file", "moderation_examens"]) {
    const table = SQL.slice(SQL.indexOf("create table if not exists public." + t));
    assert.deepEqual(liste(/target_type text not null check \(target_type in \(([^)]+)\)/.exec(table)[1]), TYPES, t);
    assert.deepEqual(liste(/origine text not null (?:default 'publication' )?check \(origine in \(([^)]+)\)/.exec(table)[1]), ORIGINES, t);
  }
  for (const f of ["moderation_conclure", "moderation_trancher"]) assert.deepEqual(liste(/p_type not in \(([^)]+)\)/.exec(corps(f))[1]), TYPES, f);
  // Ce que la base accepte de masquer pour l'agent, et pour l'avis du pilote : la liste du module.
  assert.deepEqual(liste(/p_categorie not in \(([^)]+)\)/.exec(corps("moderation_conclure"))[1]), CATEGORIES_MASQUABLES);
  assert.deepEqual(liste(/e\.categorie in \(([^)]+)\)/.exec(corps("moderation_avis"))[1]), CATEGORIES_MASQUABLES);
  // Les libellés montrés à l'auteur sont ceux du module.
  const libelles = Object.fromEntries([...corps("moderation_libelle").matchAll(/when '([a-z_]+)' then '((?:[^']|'')+)'/g)].map((m) => [m[1], m[2].replaceAll("''", "'")]));
  assert.deepEqual(libelles, Object.fromEntries(sansAucune.map((c) => [c, CATEGORIES[c]])));
  // Les genres de sonnerie.
  assert.deepEqual(liste(/p_genre not in \(([^)]+)\)/.exec(corps("moderation_sonner"))[1]).sort(), Object.keys(SONNERIES).sort());
  // Ce que la base lit d'une cible ne dépasse pas ce que le module envoie au modèle.
  const cible = corps("moderation_cible");
  assert.deepEqual([...cible.matchAll(/left\(coalesce\(texte, ''\), (\d+)\)/g)].map((m) => Number(m[1])), [PLAFONDS.texteMax]);
  // Les textes joints : le début ET la fin (ce qu'on veut cacher se met au bout), et pas un signe de plus que ce que le module envoie.
  const bouts = /left\(v_brut, (\d+)\) \|\| E'\\n\[…\]\\n' \|\| right\(v_brut, (\d+)\)/.exec(cible);
  assert.ok(bouts, "début et fin gardés");
  assert.equal(Number(bouts[1]) + "\n[…]\n".length + Number(bouts[2]), PLAFONDS.annexesMax);
  assert.ok([...cible.matchAll(/left\([pc]\.content, (\d+)\)/g)].every((m) => Number(m[1]) === PLAFONDS.contexteMax));
  assert.match(cible, /char_length\(coalesce\(texte, ''\)\) > 20000 then tronque := true/, "ce qui dépasse est DIT");
  assert.match(cible, new RegExp("char_length\\(v_brut\\) > " + PLAFONDS.annexesMax + " then\\s+tronque := true"));
  // Un GIF n'est « rien à lire » que sous la forme étroite ; la même liste d'hôtes borne le genre « gif ».
  const hotes = /\(\(\[a-z0-9-\]\+\\\.\)\*\(giphy\|tenor\)\\\.com\|static\[0-9\]\*\\\.klipy\\\.com\)/;
  assert.match(corps("moderation_est_gif"), hotes);
  assert.match(/constraint ci_gif_est_une_adresse\s+check \(([^;]+);/.exec(SQL)[1], hotes, "la contrainte du genre « gif » et la règle de l'agent nomment les mêmes fournisseurs");
  assert.ok(!/\{\d+,\d{3,}\}/.test(SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n")), "aucun compteur {n,m} au-delà de 255 dans une expression régulière : PostgreSQL refuse l'expression entière");
});

test("② les plafonds durs de la base couvrent ce que le module demande, et personne ne monopolise l'agent", () => {
  const c = corps("moderation_conclure");
  const durHeure = Number(/coalesce\(p_par_heure, 0\), 0\), (\d+)\)/.exec(c)[1]), durJour = Number(/coalesce\(p_par_jour, 0\), 0\), (\d+)\)/.exec(c)[1]);
  assert.deepEqual([durHeure, durJour], [20, 100]);
  assert.ok(PLAFONDS.masquagesParHeure <= durHeure && PLAFONDS.masquagesParJour <= durJour);
  assert.match(c, /pg_advisory_xact_lock\(hashtextextended\('moderation\|plafond', 0\)\)/, "les plafonds sont comptés sous verrou");
  assert.match(c, /where m\.source = 'agent'/, "seuls les masques de l'agent comptent");
  const p = corps("moderation_prendre");
  assert.ok(PLAFONDS.examensParPassage <= Number(/coalesce\(p_max, 0\), 0\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParJour <= Number(/coalesce\(p_plafond_jour, 0\), 0\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParAuteurJour <= Number(/coalesce\(p_par_auteur, 1\), 1\), (\d+)\)/.exec(p)[1]));
  assert.ok(PLAFONDS.examensParAuteurJour * 5 <= PLAFONDS.examensParJour, "cinq comptes en rafale n'épuisent pas le plafond du jour");
  assert.match(p, /pg_advisory_xact_lock\(hashtextextended\('moderation\|prendre', 0\)\)/, "un passage à la fois prend son lot");
  assert.match(p, /partition by coalesce\(f\.auteur, f\.target_id\)/, "le lot est borné PAR AUTEUR");
  assert.match(p, /d\.rang_auteur <= greatest\(v_max \/ 4, 1\)/, "au plus un quart du lot pour un même auteur");
  assert.match(p, /left join public\.moderation_debit d on d\.auteur = f\.auteur and d\.jour = v_jour/);
  assert.match(p, /f\.origine <> 'signalement' and coalesce\(d\.examens, 0\) < v_quota/, "un auteur au quota attend demain");
  assert.match(p, /f\.origine = 'signalement' and coalesce\(d\.signales, 0\) < v_quota/, "ses contenus SIGNALÉS se comptent à part — bornés eux aussi : se faire signaler ne double pas son débit sans fin");
  assert.match(p, /order by d\.rang_auteur, \(d\.origine = 'signalement'\) desc, d\.entre_le, d\.target_id/, "à tour de rôle entre auteurs : le premier texte de chacun avant le deuxième de quiconque");
  assert.match(p, /v_reserve := v_plafond \+ v_plafond \/ 4;/);
  assert.match(p, /v_fait < v_plafond or coalesce\(d\.examens, 0\) \+ coalesce\(d\.signales, 0\) < 20/, "plafond du jour atteint : la réserve ne sert que les auteurs peu lus");
  assert.match(p, /f\.pas_avant is null or f\.pas_avant <= now\(\)/, "une reprise différée n'est pas reprise avant son heure");
  assert.match(p, /f\.origine <> 'signalement' or v_fait_sig < \(v_plafond \* 4\) \/ 10/, "les signalements ne prennent jamais plus de 40 % du plafond du jour");
  assert.ok(PLAFONDS.essaisMax <= 10, "la base borne les essais à 10");
  assert.match(SQL, /cron\.schedule\('moderation_passage', '\*\/2 \* \* \* \*'/);
});

test("③ toute raison écrite passe la contrainte de la base, et toute remontée au pilote a un libellé", () => {
  const re = new RegExp(/raison ~ '([^']+)'/.exec(SQL)[1]);
  const duModule = new Set([...AGENT.matchAll(/raison: "([a-z_]+)"/g)].map((m) => m[1]));
  const remontees = new Set(["refus_modele"]);
  const B = [false, true];
  for (const c of Object.keys(CATEGORIES)) for (const g of GRAVITES) for (const n of [0, 60, 85, 100]) for (const detresse of B) for (const manipulation of B) {
    for (const ctx of [{ autorise: true, mode: "applique", etalonne: true }, { autorise: true, mode: "applique", etalonne: true, origine: "amorce" }, { autorise: false }, { autorise: true, mode: "observation" },
      { autorise: true, mode: "applique", etalonne: false }, { autorise: true, mode: "applique", etalonne: true, dejaTranche: true }, { autorise: true, mode: "applique", etalonne: true, tronque: true }, { origine: "signalement" }]) {
      const d = decider({ categorie: c, gravite: g, confiance: n, detresse, manipulation }, ctx);
      duModule.add(d.raison);
      if (d.suite === "a_voir") remontees.add(d.raison);
    }
  }
  remontees.add(decider(null, {}).raison);
  // Ce que la BASE écrit elle-même.
  const deLaBase = new Set([...(corps("moderation_conclure") + corps("moderation_relacher")).matchAll(/v_raison := '([a-z_]+)'|'a_voir', '(?!raison')([a-z_]+)'|'raison', '([a-z_]+)'/g)].map((m) => m[1] || m[2] || m[3]));
  assert.deepEqual([...deLaBase].sort(), ["amorce", "arret", "deja_tranche", "detresse", "disparu", "etalonnage", "modifie", "non_juge", "non_masquable", "observation", "plafond"]);
  for (const r of ["amorce", "arret", "detresse", "etalonnage", "non_juge", "non_masquable", "observation", "plafond"]) remontees.add(r);
  assert.ok(duModule.size >= 15, [...duModule].join(","));
  for (const r of new Set([...duModule, ...deLaBase])) assert.match(r, re, r);
  for (const r of remontees) assert.ok(libelleRaison(r), "une remontée « " + r + " » sans libellé laisserait le pilote sans explication");
});

test("④ ce que la migration ne donne PAS à l'agent", () => {
  const code = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
  assert.ok(!/delete from public\.(posts|post_comments|comment_interactions|profiles)\b/.test(code), "aucune suppression de contenu");
  assert.ok(!/(update|delete from|insert into) auth\.users|banned_until|ban_duration/.test(code), "aucune suspension de compte");
  assert.ok(!corps("moderation_conclure").includes("'dismissed'") && !corps("moderation_poser_masque").includes("'dismissed'") && !corps("moderation_relacher").includes("'dismissed'"), "l'agent ne classe jamais un signalement sans suite");
  assert.ok(corps("moderation_trancher").includes("'dismissed'"), "seul le pilote le fait (moderation_trancher)");
  for (const f of ["moderation_poser_masque(text,text,text,text)", "moderation_cible(text,text)", "moderation_signalements_de(text,text,boolean)"]) {
    assert.ok(code.includes("revoke all on function public." + f + " from service_role"), f + " : pas même service_role");
  }
  // Les déclencheurs de file n'échouent jamais vers l'appelant.
  for (const f of ["moderation_mettre_en_file", "moderation_signalement_en_file"]) assert.match(corps(f), /exception when others then\s+raise warning/, f);
  // Les tables de l'agent ne gardent ni le texte jugé, ni l'auteur à côté d'un verdict.
  const examens = SQL.slice(SQL.indexOf("create table if not exists public.moderation_examens"), SQL.indexOf("create index if not exists moderation_examens_cible"));
  assert.ok(!/\b(texte|content|contenu|extrait|auteur|author_id|user_id)\b/.test(examens.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n")));
  const debit = SQL.slice(SQL.indexOf("create table if not exists public.moderation_debit"), SQL.indexOf("do $droits$"));
  assert.ok(!/\b(categorie|gravite|suite|raison|detresse)\b/.test(debit), "le débit d'un auteur est un nombre, jamais un verdict");
  // Ce que personne n'a lu n'est jamais classé « rien ».
  assert.ok(!/'rien'/.test(corps("moderation_relacher")), "un contenu non jugé remonte, il n'est pas blanchi");
  // Un signalement n'entre en file que si sa cible existe, et une fois.
  const s = corps("moderation_signalement_en_file");
  assert.match(s, /continue when c\.auteur is null;/);
  assert.match(s, /e\.origine = 'signalement'\);/);
  // Le pré-tri ne prévient l'auteur que s'il masque LUI-MÊME.
  assert.match(corps("trg_reports_pretri"), /m\.decision is null and m\.source = 'signalements'\) then/);
});

test("⑤ au moment de masquer, la base ne croit pas son appelant", () => {
  const c = corps("moderation_conclure");
  const avant = (a, b) => c.indexOf(a) > 0 && c.indexOf(a) < c.indexOf(b);
  const POSE = "public.moderation_poser_masque(p_type, p_id, 'agent', p_categorie)";
  assert.ok(c.includes(POSE));
  // Le texte n'a pas changé pendant l'examen : la ligne de file est verrouillée et comparée AVANT tout.
  assert.match(c, /from public\.moderation_file where target_type = p_type and target_id = p_id for update;\s+v_en_file := found;\s+if not v_en_file or f\.entre_le is distinct from p_entre_le then/);
  assert.ok(avant("f.entre_le is distinct from p_entre_le", POSE));
  // L'amorçage, l'interrupteur, le mode, l'étalonnage de CE juge : relus en base, dans cet ordre, avant le masque.
  for (const garde of ["v_origine = 'amorce'", "rg.actif is distinct from true", "rg.mode is distinct from 'applique'", "(rg.etalonnage ->> 'ok') is distinct from 'true'", "(rg.etalonnage ->> 'revision') is distinct from p_revision",
    "pg_advisory_xact_lock", "exists (select 1 from public.contenus_masques m where m.target_type = p_type and m.target_id = p_id)"]) {
    assert.ok(avant(garde, POSE), garde);
  }
  // Une détresse n'est jamais effacée par un « rien » de la base.
  assert.match(c, /if v_detresse and v_suite = 'rien' then v_suite := 'a_voir'; v_raison := 'detresse'; end if;/);
  // Le pilote qui masque pose un masque EN ATTENTE : rétablissable d'un toucher, contestable.
  assert.ok(!/'garde'/.test(corps("moderation_avis")) && !/decision/.test(corps("moderation_poser_masque").split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n").replace("on conflict (target_type, target_id) do nothing", "")));
});
