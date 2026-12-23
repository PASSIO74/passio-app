// Deux projets Supabase joués sur deux bases PostgreSQL jetables : une production, et sa copie de test.
// Partagé par les bancs `recaler-copie-test` (la remise à niveau) et `trajet-migration` (un changement
// passe par la copie, puis par la production). Aucune adresse, aucun jeton réels.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const CHEMIN = `set search_path = "$user", public, extensions;\n`;

/** `psql` et `lire` sur le serveur jetable ; `options` va à psql (`--csv`). */
export function ouvrir([hote, port, dossier]) {
  const psql = (base, sql, options = ["-At"]) => {
    const f = path.join(dossier, "requete.sql"); fs.writeFileSync(f, sql);
    return execFileSync("psql", ["-h", hote, "-p", port, "-U", "postgres", "-d", base, "-X", "-q", ...options, "-v", "ON_ERROR_STOP=1", "-f", f], { encoding: "utf8", maxBuffer: 1 << 27, stdio: ["ignore", "pipe", "pipe"] });
  };
  return { dossier, psql, lire: (base, sql) => JSON.parse(psql(base, `${CHEMIN}select coalesce(json_agg(z), '[]') from (${sql}) z;`)) };
}

/** Un compteur de contrôles, et le code de sortie du banc. */
export function compteur() {
  let ok = 0, ko = 0;
  return {
    verifier: (quoi, obtenu, attendu) => {
      if (JSON.stringify(obtenu) === JSON.stringify(attendu)) { ok++; console.log("  ✅ " + quoi); }
      else { ko++; console.log(`  ❌ ${quoi}\n     attendu : ${JSON.stringify(attendu)}\n     obtenu  : ${JSON.stringify(obtenu)}`); }
    },
    finir: () => { console.log(`\n${ok} réussis, ${ko} en échec`); process.exitCode = ko ? 1 : 0; },
  };
}

/** Ce que Supabase apporte, en doublure : rôles, tâches, seaux, messages, diffusion. */
export const PLATEFORME = `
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
export const COMMUN = `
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
