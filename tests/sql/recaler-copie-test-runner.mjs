// Le corps du banc tests/sql/recaler-copie-test.test.sh : l'outil RÉEL (`recaler`) contre une fausse
// API de gestion dont chaque projet est une base PostgreSQL jetable. Aucune adresse, aucun jeton réels.
//   node tests/sql/recaler-copie-test-runner.mjs <hôte ou socket> <port> <dossier de travail>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { COPIE_REF, PRODUCTION_REF, SQL_DEFINITIONS, SQL_STRUCTURE } from "../../scripts/lib/parite-schema.mjs";
import { canal, recaler } from "../../scripts/recaler-copie-test.mjs";

const [hote, port, dossier] = process.argv.slice(2);
const psql = (base, sql) => {
  const f = path.join(dossier, "requete.sql"); fs.writeFileSync(f, sql);
  return execFileSync("psql", ["-h", hote, "-p", port, "-U", "postgres", "-d", base, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-f", f], { encoding: "utf8", maxBuffer: 1 << 27, stdio: ["ignore", "pipe", "pipe"] });
};
const CHEMIN = `set search_path = "$user", public, extensions;\n`;
const lire = (base, sql) => JSON.parse(psql(base, `${CHEMIN}select coalesce(json_agg(z), '[]') from (${sql}) z;`));

// ── Les deux projets ─────────────────────────────────────────────────────────
/** Ce que Supabase apporte, en doublure : rôles, tâches, seaux, messages, diffusion. */
const PLATEFORME = `
do $$ declare r text; begin foreach r in array array['anon', 'authenticated', 'service_role'] loop
  if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if; end loop; end $$;
create schema extensions; create schema cron; create schema storage; create schema realtime;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean not null default true);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (job_name, schedule, command) returning jobid $$;
create function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$;
create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
create table realtime.messages (id uuid primary key default gen_random_uuid(), topic text);
create publication supabase_realtime;
create table public.access_policies (key text primary key, enabled boolean not null default false);
create table public.migrations_appliquees (id bigserial primary key, fichier text not null, empreinte text not null, outil text not null, cible text not null, verdict jsonb, statut text not null default 'applique', applique_le timestamptz not null default now());
grant usage on schema public to anon, authenticated, service_role;
`;
/** Ce que les deux projets avaient en commun le jour où la copie a été faite. */
const COMMUN = `
create table public.profiles (id text primary key, username text not null, bio text);
create table public.events (id text primary key, auteur text not null references public.profiles (id) on delete cascade, titre text not null, adresse text, places integer not null default 10, statut text default 'ouvert',
  constraint statut_connu check (statut in ('ouvert', 'clos')));
create function public.compter(p_id text) returns integer language sql stable as $$ select 1 $$;
create function public.mon_role() returns text language sql stable as $$ select 'membre'::text $$;
create function public.toucher() returns trigger language plpgsql as $$ begin return new; end $$;
create view public.events_ouverts with (security_invoker = true) as select id, titre from public.events where statut = 'ouvert';
create index events_statut_idx on public.events (statut);
create trigger t_events before update on public.events for each row execute function public.toucher();
alter table public.profiles enable row level security; alter table public.events enable row level security;
create policy profils_lecture on public.profiles for select using (true);
create policy events_lecture on public.events for select to authenticated using (statut = 'ouvert');
grant select on public.profiles to anon, authenticated; grant update (bio) on public.profiles to authenticated; grant select, insert, update on public.events to authenticated;
grant all on public.profiles, public.events to service_role; grant execute on function public.mon_role() to authenticated;
insert into storage.buckets values ('content', 'content', true, 1000, array['image/webp']);
insert into public.access_policies values ('irl_adult_only', true), ('essai', true);
select cron.schedule('purge', '0 3 * * *', 'delete from public.profiles where false');
create table public.recus (rid uuid not null default gen_random_uuid(), qui text, constraint recus_rid_key unique (rid)); alter table public.recus replica identity using index recus_rid_key;
alter publication supabase_realtime add table public.events, public.recus;
`;
/** Ce que la production a reçu depuis, et que la copie n'a pas. */
const EN_PLUS_SUR_LA_PRODUCTION = `
create schema rencontres_prive; grant usage on schema rencontres_prive to service_role;
alter default privileges for role postgres in schema public revoke execute on functions from public;
alter default privileges for role postgres in schema public grant select on tables to service_role;
create table public.inscriptions (id bigint generated always as identity primary key, event_id text not null references public.events (id) on delete cascade, membre text not null, "Rang d'arrivée" smallint, cle text generated always as (event_id || ':' || membre) stored,
  constraint rang_borne check ("Rang d'arrivée" between 1 and 40 and "Rang d'arrivée" <> 13), unique (event_id, membre));
create table rencontres_prive.salles (id uuid primary key default gen_random_uuid(), code text not null);
create sequence public.numeros start 100 increment 5 cache 3;
create index inscriptions_membre_idx on public.inscriptions (membre) where membre <> '';
create function public.suis_inscrit(p_event text) returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from public.inscriptions i where i.event_id = p_event and i.membre = current_user) $$;
revoke all on function public.suis_inscrit(text) from public, anon; grant execute on function public.suis_inscrit(text) to authenticated;
create function public.lignes_de(p public.inscriptions) returns setof public.inscriptions language sql as $$ select p $$;
create procedure public.ranger() language plpgsql as $$ begin null; end $$;
alter table public.inscriptions enable row level security; alter table public.inscriptions force row level security; alter table public.inscriptions replica identity full;
create policy "Inscription : la mienne" on public.inscriptions for select to authenticated using (public.suis_inscrit(event_id));
create policy inscriptions_bornees on public.inscriptions as restrictive for insert to authenticated, anon with check (membre <> 'l''intrus');
create trigger t_inscriptions after insert or update of membre on public.inscriptions for each row when (new.membre is not null) execute function public.toucher();
alter table public.inscriptions disable trigger t_inscriptions;
revoke all on public.inscriptions from anon, authenticated; grant insert, delete on public.inscriptions to authenticated; grant select (id, event_id) on public.inscriptions to authenticated;
grant select on sequence public.numeros to authenticated;
alter publication supabase_realtime add table public.inscriptions;
create type public.humeur as enum ('calme', 'l''élan');
alter table public.recus drop constraint recus_rid_key, add constraint recus_rid_key unique nulls not distinct (rid); alter table public.recus replica identity using index recus_rid_key;
alter table public.recus add column b text, add column c text, add column humeur public.humeur default 'calme';
alter table public.events add column lieu text not null default 'à préciser', add column debut timestamptz;
alter table public.events alter column places type bigint, alter column places set default 20, alter column statut set not null, alter column titre drop not null;
alter table public.events drop constraint statut_connu, add constraint statut_connu check (statut in ('ouvert', 'clos', 'annule'));
revoke select on public.events from authenticated; grant select (id, auteur, titre, places, statut, lieu) on public.events to authenticated; grant update (titre) on public.events to authenticated with grant option;
create or replace function public.compter(p_id text) returns integer language sql stable as '\r\n select count(*)::integer from public.events where auteur = p_id\r\n';
drop function public.mon_role(); create function public.mon_role() returns jsonb language sql stable as $$ select '{"role": "membre"}'::jsonb $$;
revoke all on function public.mon_role() from public, anon; grant execute on function public.mon_role() to authenticated;
grant delete on public.profiles to authenticated;
drop view public.events_ouverts; create view public.events_ouverts with (security_invoker = true) as select id, titre, lieu from public.events where statut = 'ouvert'; grant select on public.events_ouverts to anon;
drop index public.events_statut_idx; create index events_statut_idx on public.events (statut, places desc);
drop trigger t_events on public.events; create trigger t_events after update of titre on public.events for each row execute function public.toucher();
drop policy events_lecture on public.events; create policy events_lecture on public.events for select to anon, authenticated using (statut <> 'annule');
create policy medias_lecture on storage.objects for select to authenticated using (bucket_id = 'content');
update storage.buckets set file_size_limit = 2000, public = false; insert into storage.buckets values ('prive', 'prive', false, null, null);
insert into public.access_policies values ('messages_filtres', false); delete from public.access_policies where key = 'essai'; update public.access_policies set enabled = false where key = 'irl_adult_only';
update cron.job set schedule = '15 3 * * *', command = 'delete from public.profiles where id = ''l''''ancien''' where jobname = 'purge'; select cron.schedule('agreger', '0 * * * *', 'select $x$ une apostrophe '' et un $recalage0$ $x$');
select cron.schedule('pilotage_veille', '*/5 * * * *', 'select net.http_post(url := ''https://exemple.supabase.co/functions/v1/pilotage'')');
insert into public.migrations_appliquees (fichier, empreinte, outil, cible, applique_le) values ('migrations/ancienne.sql', repeat('a', 64), 'banc', 'production', '2026-11-20'), ('migrations/l''inscription.sql', repeat('b', 64), 'banc', 'production', '2026-11-26'), ('migrations/les_noms.sql', repeat('c', 64), 'banc', 'production', '2026-12-16');
`;
/** Ce que la copie a gagné toute seule, et les lignes que les tests y laissent. */
const DERIVE_DE_LA_COPIE = `
alter table public.events add column brouillon text; grant select (brouillon) on public.events to authenticated;
create function public.essai(p_id text, p_n integer) returns void language sql as $$ select $$;
create index events_titre_idx on public.events (titre); create sequence public.orpheline;
create policy essai_lecture on public.profiles for update to authenticated using (true);
create trigger t_essai before insert on public.profiles for each row execute function public.toucher();
create table public.essais (id integer primary key); create view public.essais_vus as select id from public.essais; alter publication supabase_realtime add table public.essais;
alter table public.profiles add constraint bio_courte check (length(bio) < 500);
select cron.schedule('essai', '* * * * *', 'select 1');
insert into public.profiles values ('p1', 'Camille', 'bonjour'), ('p2', 'Léo', null), ('p3', 'Inès', null);
insert into public.recus (qui) values ('p1');
insert into public.events (id, auteur, titre, adresse, places) select 'e' || i, 'p' || i, 'Sortie ' || i, 'chez ' || i, i from generate_series(1, 3) i;
insert into public.migrations_appliquees (fichier, empreinte, outil, cible) values ('migrations/ancienne.sql', repeat('a', 64), 'banc', 'copie');
-- Un chantier essayé sur la seule copie, dans SON schéma, accroché à une de nos tables (le cas du 22/12) : son
-- déclencheur lit une colonne que la production n'a pas.
create schema essai_prive; alter default privileges for role postgres in schema essai_prive grant select on tables to service_role;
create function essai_prive.cle() returns text language sql as $$ select 'k' $$;
create type essai_prive.etat as enum ('attente'); alter table public.recus add column c text;
create table essai_prive.vagues (id bigserial primary key, etat essai_prive.etat, cle text not null default essai_prive.cle(), event_id text references public.events (id) on delete cascade);
create function essai_prive.apres_sortie() returns trigger language plpgsql as $$ begin if new.brouillon is not null then insert into essai_prive.vagues (event_id) values (new.id); end if; return null; end $$;
create trigger t_vagues after update on public.events for each row execute function essai_prive.apres_sortie();
insert into public.migrations_appliquees (fichier, empreinte, outil, cible, applique_le) values ('migrations/essai.sql', repeat('d', 64), 'banc', 'copie', now() - interval '12 days');
`;

// ── La fausse API de gestion ─────────────────────────────────────────────────
const BASES = { [PRODUCTION_REF]: ["banc_production", "PASSIO"], [COPIE_REF]: ["banc_copie", "PASSIO staging"] };
const ecritures = [];
async function fetchFn(url, options) {
  const [, ref, requete] = /\/projects\/([a-z0-9]{20})(\/database\/query)?$/.exec(String(url));
  const [base, name] = BASES[ref];
  const rendre = (status, corps) => ({ ok: status < 300, status, text: async () => JSON.stringify(corps) });
  if (!requete) return rendre(200, { id: ref, name });
  const { query, read_only } = JSON.parse(options.body);
  if (!read_only) ecritures.push(ref);
  try { return read_only ? rendre(200, lire(base, query)) : (psql(base, CHEMIN + query), rendre(201, [])); } catch (e) { return rendre(400, { message: String(e.stderr || e).slice(0, 600) }); }
}
const c = canal("sbp_factice", { fetchFn });

let ok = 0, ko = 0;
const verifier = (quoi, obtenu, attendu) => {
  if (JSON.stringify(obtenu) === JSON.stringify(attendu)) { ok++; console.log("  ✅ " + quoi); }
  else { ko++; console.log(`  ❌ ${quoi}\n     attendu : ${JSON.stringify(attendu)}\n     obtenu  : ${JSON.stringify(obtenu)}`); }
};
const essayer = async (options) => {
  const lignes = [];
  try { return { ...(await recaler({ c, dossier: path.join(dossier, "sortie"), dire: (x) => lignes.push(x), ...options })), lignes }; } catch (e) { return { erreur: String(e.message), lignes }; }
};
const empreintes = (base) => psql(base, `${CHEMIN}select md5(string_agg(genre || nom || h, '|' order by genre, nom)) from (${SQL_STRUCTURE}) z;`).trim();
const lignesDesMembres = () => psql("banc_copie", "select (select string_agg(id || username || coalesce(bio, '-'), '|' order by id) from public.profiles), (select string_agg(id || auteur || titre || adresse || places || statut, '|' order by id) from public.events);").trim();

for (const [base, sql] of [["banc_production", COMMUN + EN_PLUS_SUR_LA_PRODUCTION], ["banc_copie", COMMUN + DERIVE_DE_LA_COPIE]]) { psql("postgres", `create database ${base};`); psql(base, PLATEFORME + sql); }
const [productionAvant, copieAvant, membresAvant] = [empreintes("banc_production"), empreintes("banc_copie"), lignesDesMembres()];

console.log("① à blanc : tout est dit, rien n'est envoyé");
const blanc = await essayer({});
verifier("code 3 : il y a des écarts", blanc.code, 3);
verifier("chaque genre d'écart du banc est vu", [...new Set([...blanc.ecarts.manquants, ...blanc.ecarts.differents, ...blanc.ecarts.enTrop].map((x) => x.genre))].sort(),
  ["colonne", "contrainte", "declencheur", "diffusion", "droit", "fonction", "index", "reglage", "regle", "schema", "seau", "sequence", "table", "tache", "type", "vue"]);
verifier("aucune écriture", ecritures, []);
verifier("la copie n'a pas bougé", empreintes("banc_copie"), copieAvant);

console.log("② appliqué : la copie a la structure de la production, et garde ses lignes");
const fait = await essayer({ appliquer: true });
verifier("code 0", [fait.code, fait.erreur], [0, undefined]);
if (fait.ecarts && !fait.ecarts.egales) console.log(fait.lignes.join("\n"));
verifier("une seule écriture, sur la copie", ecritures, [COPIE_REF]);
verifier("la production n'a pas bougé", empreintes("banc_production"), productionAvant);
verifier("les lignes de la copie sont intactes", lignesDesMembres(), membresAvant);
verifier("modifier une activité marche : plus rien de l'essai n'y est accroché", psql("banc_copie", "update public.events set titre = titre where id = 'e1' returning id;").trim(), "e1");
verifier("une table diffusée dont l'index d'identité a été recréé se modifie encore", psql("banc_copie", "update public.recus set qui = 'p2', humeur = 'l''élan' where qui = 'p1' returning qui || ' ' || humeur;").trim(), "p2 l'élan");
verifier("une ligne neuve prend les défauts de la production", psql("banc_copie", "insert into public.events (id, auteur, titre) values ('e9', 'p1', 'Neuve') returning places || ' ' || lieu || ' ' || statut;").trim(), "20 à préciser ouvert");
verifier("l'adresse d'une activité n'est pas lisible par un membre, son titre oui",
  psql("banc_copie", "select has_column_privilege('authenticated', 'public.events', 'adresse', 'select') || ' ' || has_column_privilege('authenticated', 'public.events', 'titre', 'select');").trim(), "false true");
verifier("un droit de colonne que rien n'a changé survit au droit de table qui change",
  psql("banc_copie", "select has_column_privilege('authenticated', 'public.profiles', 'bio', 'update') || ' ' || has_column_privilege('authenticated', 'public.profiles', 'username', 'update');").trim(), "true false");
verifier("la tâche qui appelle la production n'est pas recopiée", psql("banc_copie", "select string_agg(jobname, ' ' order by jobname) from cron.job;").trim(), "agreger purge");
verifier("le journal dit ce que la remise à niveau a apporté", lire("banc_copie", "select fichier, outil, cible, verdict->>'recalage' as recalage from public.migrations_appliquees where outil <> 'banc' and statut = 'structure' order by fichier"),
  ["migrations/l'inscription.sql", "migrations/les_noms.sql"].map((fichier) => ({ fichier, outil: "recaler-copie-test.mjs", cible: COPIE_REF, recalage: "true" })));
verifier("et que l'essai est retiré", lire("banc_copie", "select fichier, verdict->>'retire_par' as par from public.migrations_appliquees where statut = 'retire'"), [{ fichier: "migrations/essai.sql", par: "recaler-copie-test.mjs" }]);
const archive = fs.readFileSync(path.join(dossier, "sortie", "avant.sql"), "utf8");
verifier("ce qui est retiré est archivé d'abord", ["FUNCTION public.essai(p_id text, p_n integer)", "add column brouillon text", "events_titre_idx", "create policy essai_lecture", "create schema essai_prive", "FUNCTION essai_prive.apres_sortie()"].filter((x) => !archive.includes(x)), []);

console.log("③ rejoué : rien à faire");
const rejeu = await essayer({ appliquer: true });
verifier("code 0, sans écriture", [rejeu.code, ecritures.length, rejeu.lignes.at(-1)], [0, 1, "✅ déjà au même niveau : rien à faire."]);

console.log("④ la même transaction, envoyée par erreur à la production, est refusée par la base");
let refus = ""; try { psql("banc_production", fs.readFileSync(path.join(dossier, "sortie", "plan.sql"), "utf8")); } catch (e) { refus = String(e.stderr); }
verifier("refusée", /c'est la production, rien n'est appliqué/.test(refus), true);
verifier("la production n'a pas bougé", empreintes("banc_production"), productionAvant);

console.log("⑤ un retrait dont dépend ce que l'outil ne regarde pas (ici, un schéma de la plateforme) échoue, et tout avec lui : jamais de cascade");
psql("banc_copie", "alter table public.events add column temporaire text; create view storage.vue as select temporaire from public.events; drop function public.lignes_de(public.inscriptions);");
const avantEchec = empreintes("banc_copie");
const echec = await essayer({ appliquer: true });
verifier("l'échec nomme la dépendance", /storage\.vue/.test(echec.erreur || "") && !/validée/.test(echec.lignes.join()), true);
verifier("rien n'est à moitié fait", empreintes("banc_copie"), avantEchec);

console.log(`\n${ok} réussis, ${ko} en échec`);
process.exitCode = ko ? 1 : 0;
