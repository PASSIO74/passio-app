// Le corps du banc tests/sql/trajet-migration.test.sh : le trajet RÉEL (`suivreTrajet`) contre une fausse
// API de gestion dont chaque projet est une base PostgreSQL jetable (deux-projets.mjs).
//   node tests/sql/trajet-migration-runner.mjs <hôte ou socket> <port> <dossier de travail>
import { COPIE_REF, PRODUCTION_REF, SQL_STRUCTURE } from "../../scripts/lib/parite-schema.mjs";
import { choisirTrajet, suivreTrajet } from "../../scripts/lib/trajet-migration.mjs";
import { CHEMIN, COMMUN, PLATEFORME, compteur, ouvrir } from "./deux-projets.mjs";

const { psql, lire } = ouvrir(process.argv.slice(2));
const { verifier, finir } = compteur();
const BASES = { [PRODUCTION_REF]: "banc_production", [COPIE_REF]: "banc_copie" };

// Les deux au même niveau le jour du banc ; chacune a ses lignes, et la production un pseudo trop long.
for (const base of Object.values(BASES)) { psql("postgres", `create database ${base};`); psql(base, PLATEFORME + COMMUN); }
psql("banc_production", "insert into public.profiles values ('r1', 'Marie-Antoinette', 'bonjour'), ('r2', 'Paul', 'salut'); insert into public.events (id, auteur, titre) values ('sortie', 'r1', 'Vrai titre');");
psql("banc_copie", "insert into public.profiles values ('e2e', 'Essai', null);");

/** L'API : une lecture ne peut rien écrire ; un envoi rend les lignes de son dernier SELECT ; un refus de la base est un 400. */
let perdre = null;
async function requeter(ref, sql, { lecture = false } = {}) {
  const base = BASES[ref];
  try {
    if (lecture) return lire(base, sql);
    const [tete, ...lignes] = psql(base, CHEMIN + sql, ["--csv"]).trim().split("\n").filter(Boolean);
    if (perdre === ref && /^\s*begin/im.test(sql)) { perdre = null; throw new Error("fetch failed"); }
    return lignes.map((l) => Object.fromEntries(l.split(",").map((v, i) => [tete.split(",")[i], v])));
  } catch (e) { throw e.stderr === undefined ? e : Object.assign(new Error(String(e.stderr).slice(0, 500)), { statut: 400 }); }
}
async function appliquer(nom, sql, { ref = PRODUCTION_REF, sansCopie = null } = {}) {
  const dit = [];
  const code = await suivreTrajet({ trajet: choisirTrajet({ ref, sql, sansCopie }), sql, fichier: `migrations/${nom}.sql`, attestation: { pr: "#1" }, requeter, dire: (x) => dit.push(x) });
  return { code, texte: dit.join("\n") };
}
const empreintes = (base) => psql(base, `${CHEMIN}select md5(string_agg(genre || nom || h, '|' order by genre, nom)) from (${SQL_STRUCTURE}) z;`).trim();
const journal = (base) => lire(base, "select fichier, cible, attestation->>'copie' as copie, jsonb_array_length(verdict) as controles from public.migrations_appliquees order by id");
const migration = (corps, controles) => `-- une migration du banc\nbegin;\n${corps}\n${controles.map(([quoi, test], i) => `${i ? "union all " : ""}select '${quoi.replace(/'/g, "''")}' as controle, case when ${test} then 'OK' else 'ECHEC' end as valeur`).join("\n")};\ncommit;\n`;

console.log("① un changement de structure : la copie, puis la production, et les deux au même niveau");
const presences = migration(`
create table if not exists public.presences (id bigint generated always as identity primary key, event_id text not null references public.events (id) on delete cascade, membre text not null);
alter table public.presences enable row level security;
drop policy if exists presences_lecture on public.presences; create policy presences_lecture on public.presences for select to authenticated using (membre = current_user);
revoke all on public.presences from anon, authenticated; grant select on public.presences to authenticated;
do $$ begin perform cron.schedule('purge_presences', '7 3 * * *', 'delete from public.presences where false'); perform cron.schedule('relance', '*/5 * * * *', 'select net.http_post(url := ''https://exemple.supabase.co/functions/v1/relance'')'); end $$;`,
  [["la table est fermée aux visiteurs", "not has_table_privilege('anon', 'public.presences', 'select')"], ["la relance est planifiée", "exists (select 1 from cron.job where jobname = 'relance')"]]);
const un = await appliquer("presences", presences);
verifier("code 0", un.code, 0); if (un.code) console.log(un.texte);
verifier("même structure des deux côtés, dit à l'écran", [/🪞 copie de test : même structure/.test(un.texte), empreintes("banc_copie") === psql("banc_production", `${CHEMIN}select md5(string_agg(genre || nom || h, '|' order by genre, nom)) from (${SQL_STRUCTURE}) z where genre <> 'tache_externe';`).trim()], [true, true]);
verifier("chaque base a sa ligne de journal, son verdict et son rôle", [journal("banc_copie"), journal("banc_production")],
  [[{ fichier: "migrations/presences.sql", cible: COPIE_REF, copie: "répétition avant la production", controles: 2 }], [{ fichier: "migrations/presences.sql", cible: PRODUCTION_REF, copie: "passée d'abord", controles: 2 }]]);
verifier("la tâche qui appelle un projet ne reste que sur la production, l'autre vit sur les deux", ["banc_copie", "banc_production"].map((b) => psql(b, "select string_agg(jobname, ' ' order by jobname) from cron.job;").trim()), ["purge purge_presences", "purge purge_presences relance"]);
const seule = await appliquer("rappel", migration("do $$ begin perform cron.schedule('rappel', '0 9 * * *', 'select net.http_post(url := ''https://exemple.supabase.co/functions/v1/rappel'')'); end $$;", [["le rappel est planifié", "exists (select 1 from cron.job where jobname = 'rappel')"]]), { ref: COPIE_REF });
verifier("la copie visée seule ne la garde pas non plus, et la production n'a rien reçu", [seule.code, ...["banc_copie", "banc_production"].map((b) => psql(b, "select count(*) from cron.job where jobname = 'rappel';").trim())], [0, "0", "0"]);
verifier("les lignes de chacune sont restées les siennes", ["banc_copie", "banc_production"].map((b) => psql(b, "select string_agg(id, ' ' order by id) from public.profiles;").trim()), ["e2e", "r1 r2"]);

console.log("② la copie refuse : la production ne bouge pas d'un octet");
const avant = [empreintes("banc_production"), journal("banc_production").length];
psql("banc_copie", "alter table public.events rename column adresse to lieu;");
const adresse = migration("alter table public.events alter column adresse set default 'à préciser';", [["le défaut est posé", "true"]]);
const deux = await appliquer("adresse", adresse);
verifier("code 2, et la raison de la base", [deux.code, /column "adresse"[^\n]*does not exist/.test(deux.texte)], [2, true]);
verifier("on dit que la copie a du retard, et le geste", /2 écarts[\s\S]*Remettre-copie-de-test/.test(deux.texte), true);
verifier("la production n'a rien reçu, pas même une ligne de journal", [empreintes("banc_production"), journal("banc_production").length], avant);
verifier("la copie non plus : sa transaction est annulée", journal("banc_copie").filter((l) => l.fichier === "migrations/adresse.sql"), []);
psql("banc_copie", "alter table public.events rename column lieu to adresse;");
verifier("la copie remise à niveau, la même relance passe", (await appliquer("adresse", adresse)).code, 0);

console.log("③ un contrôle rouge sur la copie : arrêt, et une relance ne le fait pas oublier");
const bio = migration("alter table public.profiles add column if not exists ville text;", [["aucun profil sans biographie", "not exists (select 1 from public.profiles where bio is null)"]]);
const colonnes = () => psql("banc_production", "select count(*) from information_schema.columns where table_name = 'profiles' and column_name = 'ville';").trim();
verifier("code 2, deux fois de suite", [(await appliquer("ville", bio)).code, (await appliquer("ville", bio)).code, colonnes()], [2, 2, "0"]);
const saute = await appliquer("ville", bio, { sansCopie: "ce contrôle lit des lignes que la copie n'a pas" });
verifier("la copie sautée, la production la reçoit et son journal dit pourquoi", [saute.code, colonnes(), journal("banc_production").at(-1).copie], [0, "1", "sautée : ce contrôle lit des lignes que la copie n'a pas"]);

console.log("④ la production refuse après la copie : relancée, la migration n'est pas rejouée sur la copie");
const court = migration("alter table public.profiles add constraint pseudo_court check (length(username) < 12);", [["la règle est posée", "exists (select 1 from pg_constraint where conname = 'pseudo_court')"]]);
const refusee = await appliquer("pseudo_court", court);
verifier("code 2, la copie l'a, la production non", [refusee.code, ...["banc_copie", "banc_production"].map((b) => psql(b, "select count(*) from pg_constraint where conname = 'pseudo_court';").trim())], [2, "1", "0"]);
psql("banc_production", "update public.profiles set username = 'Marie' where id = 'r1';");
const relance = await appliquer("pseudo_court", court);
verifier("relancée, elle passe sans repasser par la copie (rejouée, elle y échouerait)", [relance.code, /Déjà passée ici/.test(relance.texte), journal("banc_copie").filter((l) => l.fichier === "migrations/pseudo_court.sql").length], [0, true, 1]);

console.log("⑤ une réparation de lignes va droit à la production");
const copieAvant = journal("banc_copie").length;
const titre = await appliquer("titre", migration("update public.events set titre = 'Titre corrigé' where id = 'sortie';", [["une ligne corrigée", "exists (select 1 from public.events where titre = 'Titre corrigé')"]]));
verifier("code 0, la copie n'a rien reçu", [titre.code, journal("banc_copie").length, journal("banc_production").at(-1).copie], [0, copieAvant, "données seules"]);

console.log("⑥ la réponse de la copie se perd : la production attend");
const indexe = migration("create index if not exists profils_ville_idx on public.profiles (username);", [["l'index existe", "to_regclass('public.profils_ville_idx') is not null"]]);
perdre = COPIE_REF;
const perdue = await appliquer("index", indexe);
verifier("code 2, dit, et la production n'a pas l'index", [perdue.code, /PEUT-ÊTRE/.test(perdue.texte), psql("banc_production", "select coalesce(to_regclass('public.profils_ville_idx')::text, 'absent');").trim()], [2, true, "absent"]);
verifier("relancée, elle passe", [(await appliquer("index", indexe)).code, psql("banc_production", "select to_regclass('public.profils_ville_idx');").trim()], [0, "profils_ville_idx"]);

console.log("⑦ appliquée, défaite, réappliquée : la copie suit jusqu'au bout");
const pose = migration("create index if not exists sorties_auteur_idx on public.events (auteur);", [["index présent", "to_regclass('public.sorties_auteur_idx') is not null"]]);
const defait = migration("drop index if exists public.sorties_auteur_idx;", [["index retiré", "to_regclass('public.sorties_auteur_idx') is null"]]);
verifier("trois fois code 0", [(await appliquer("auteur", pose)).code, (await appliquer("auteur_retour", defait)).code, (await appliquer("auteur", pose)).code], [0, 0, 0]);
verifier("l'index est revenu des deux côtés", ["banc_copie", "banc_production"].map((b) => psql(b, "select to_regclass('public.sorties_auteur_idx');").trim()), ["sorties_auteur_idx", "sorties_auteur_idx"]);

finir();
