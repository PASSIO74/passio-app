-- PostgreSQL LOCAL JETABLE, base vide nommée passio_test_participants_confirmes.
-- Lancé par tests/sql/migration-participants-confirmes.test.sh.
-- Socle : les définitions de PRODUCTION mesurées le 2026-11-30 (même texte, donc
-- même empreinte : la garde de la migration doit les reconnaître).
\set ON_ERROR_STOP on
do $$ begin
 if current_database() <> 'passio_test_participants_confirmes' or to_regclass('public.events') is not null
   or coalesce(inet_server_addr()::text,'127.0.0.1') not in ('127.0.0.1','::1') then
   raise exception 'base locale vide passio_test_participants_confirmes requise';
 end if;
end $$;
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,public to authenticated,anon,service_role;
create table public.events(id text primary key,author_id text,organizer_id text,co_organizers jsonb default '[]',
  status text default 'active', visibilite text default 'publique');
create table public.event_attendees(event_id text references public.events on delete cascade,user_id text,
  rsvp text default 'going',checked_in_at timestamp,primary key(event_id,user_id));
create table public.blocks(blocker_id text,blocked_id text,primary key(blocker_id,blocked_id));
create schema rencontres_prive;
create table rencontres_prive.accords(event_id text,user_id text,primary key(event_id,user_id));
alter table rencontres_prive.accords enable row level security;
create function public.is_blocked_with(u text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.blocks where (blocker_id=auth.uid()::text and blocked_id=u) or (blocked_id=auth.uid()::text and blocker_id=u))$$;
create function public.organise_activite(p_event_id text) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (e.author_id = (select auth.uid())::text
        or e.organizer_id = (select auth.uid())::text
        or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
            and e.co_organizers ? (select auth.uid())::text))
  );
$$;
create function public.activite_privee_fermee_pour_moi(p_event_id text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.events e where e.id = p_event_id and e.visibilite = 'privee'
    and not exists(select 1 from public.event_attendees a where a.event_id = e.id and a.user_id = auth.uid()::text)
    and coalesce(e.author_id, '') <> coalesce(auth.uid()::text, ''))
$$;
create function public.activite_masquee_pour_moi(p_event_id text) returns boolean language sql stable security definer set search_path='' as $$
  select false
$$;
create function rencontres_prive.bloque(p_event text, p_user text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.events e join public.blocks b
    on (b.blocker_id = p_user and (b.blocked_id = e.author_id or b.blocked_id = e.organizer_id))
    or (b.blocked_id = p_user and (b.blocker_id = e.author_id or b.blocker_id = e.organizer_id))
    where e.id = p_event)
$$;
create function public.vient_a_activite(p_event_id text) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not rencontres_prive.bloque(p_event_id, auth.uid()::text)
    and exists(select 1 from public.event_attendees a
      join rencontres_prive.accords v using(event_id,user_id)
      join public.events e on e.id = a.event_id
      where a.event_id = p_event_id and a.user_id = auth.uid()::text
        and a.rsvp = 'going' and e.status = 'active')
$$;
-- Définition de production, au caractère près (empreinte e905c282…).
create function public.participants_compte(p_event_ids text[])
returns table(event_id text, going integer, maybe integer, waitlist integer, checked_in integer)
language sql stable security definer set search_path = '' as $f$
  select a.event_id,
    count(*) filter (where coalesce(a.rsvp, 'going') not in ('maybe','waitlist','declined'))::int,
    count(*) filter (where a.rsvp = 'maybe')::int,
    count(*) filter (where a.rsvp = 'waitlist')::int,
    count(*) filter (where a.checked_in_at is not null)::int
  from public.event_attendees a where auth.uid() is not null
    and a.event_id = any(p_event_ids[1:200])
    and not public.activite_privee_fermee_pour_moi(a.event_id)
  group by a.event_id
$f$;
revoke all on function public.participants_compte(text[]) from public, anon;
grant execute on function public.participants_compte(text[]) to authenticated, service_role;
do $$ begin
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.participants_compte(text[])'::regprocedure)
     <> 'e905c28271e23245408452919ce187aa' then raise exception 'socle : participants_compte ne reproduit pas la production'; end if;
end $$;
alter table public.event_attendees enable row level security;
create policy event_attendees_select_lien on public.event_attendees for select to authenticated using (
  user_id = (select auth.uid())::text or public.organise_activite(event_id)
  or (rsvp = 'going' and public.vient_a_activite(event_id) and not public.is_blocked_with(user_id)));
create policy event_attendees_lecture_hors_blocage on public.event_attendees as restrictive for select to authenticated
  using (user_id = (select auth.uid())::text or not public.activite_masquee_pour_moi(event_id));
grant select on public.event_attendees, public.events to authenticated;
do $$ begin
  if (select md5(qual) from pg_policies where policyname = 'event_attendees_select_lien')
     <> 'a016379356d53733f9a4110ea2f3e0c6' then raise exception 'socle : la policy ne reproduit pas la production (%)',
       (select qual from pg_policies where policyname = 'event_attendees_select_lien'); end if;
end $$;

-- Données : O organise, V validé, P en attente (demande), M « peut-être », W liste d'attente.
\set O '11111111-1111-4111-8111-111111111111'
\set V '22222222-2222-4222-8222-222222222222'
\set P '33333333-3333-4333-8333-333333333333'
\set X '44444444-4444-4444-8444-444444444444'
\set M '55555555-5555-4555-8555-555555555555'
\set W '66666666-6666-4666-8666-666666666666'
\set C '77777777-7777-4777-8777-777777777777'
insert into public.events(id,author_id,organizer_id,co_organizers) values ('e1', :'O', :'O', jsonb_build_array(:'C'::text));
insert into public.event_attendees(event_id,user_id,rsvp) values
  ('e1', :'O', 'going'), ('e1', :'V', 'going'), ('e1', :'P', 'going'), ('e1', :'M', 'maybe'), ('e1', :'W', 'waitlist'), ('e1', :'C', 'going');
insert into rencontres_prive.accords values ('e1', :'V');

-- AVANT : V (validé) lit la demande de P — le défaut corrigé.
set role authenticated;
select set_config('request.jwt.claim.sub', :'V', false);
do $$ begin
  if not exists (select 1 from public.event_attendees where user_id = '33333333-3333-4333-8333-333333333333') then
    raise exception 'socle : le défaut n''est pas reproduit (V ne voit pas P avant migration)'; end if;
end $$;
reset role;

-- MIGRATION, deux fois (rejouable).
\ir ../../migrations/migration_participants_confirmes_2026-11-30.sql
\ir ../../migrations/migration_participants_confirmes_2026-11-30.sql

-- ① Compteur : going garde les places tenues (O, V, P, C = 4), confirmes = O, V, C.
set role authenticated;
select set_config('request.jwt.claim.sub', :'X', false);
do $$ declare r record; begin
  select * into r from public.participants_compte(array['e1']);
  if r.going <> 4 or r.confirmes <> 3 or r.maybe <> 1 or r.waitlist <> 1 then
    raise exception 'compteur : going % confirmes % maybe % waitlist %', r.going, r.confirmes, r.maybe, r.waitlist; end if;
end $$;

-- ② Liste vue par V (validé) : O, V, C — plus P.
select set_config('request.jwt.claim.sub', :'V', false);
do $$ declare vus text; begin
  select string_agg(user_id, ',' order by user_id) into vus from public.event_attendees where event_id = 'e1';
  if vus is distinct from '11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222,77777777-7777-4777-8777-777777777777' then
    raise exception 'V (validé) lit %', vus; end if;
end $$;
-- La demande de P n'est pas validée pour V, et la fonction ne ment pas sur V.
do $$ begin
  if public.participation_validee('e1', '33333333-3333-4333-8333-333333333333') then raise exception 'P vu validé'; end if;
  if not public.participation_validee('e1', '22222222-2222-4222-8222-222222222222') then raise exception 'V pas validé'; end if;
end $$;

-- P (en attente) : sa seule ligne.
select set_config('request.jwt.claim.sub', :'P', false);
do $$ declare vus text; begin
  select string_agg(user_id, ',') into vus from public.event_attendees where event_id = 'e1';
  if vus is distinct from '33333333-3333-4333-8333-333333333333' then raise exception 'P lit %', vus; end if;
end $$;

-- O (organisation) : tout, demande comprise (elle valide).
select set_config('request.jwt.claim.sub', :'O', false);
do $$ begin
  if (select count(*) from public.event_attendees where event_id = 'e1') <> 6 then raise exception 'O ne lit pas tout'; end if;
end $$;

-- X (étranger) : rien, et la fonction n'est pas un oracle (FAUX même pour V, validé).
select set_config('request.jwt.claim.sub', :'X', false);
do $$ begin
  if exists (select 1 from public.event_attendees where event_id = 'e1') then raise exception 'X lit des lignes'; end if;
  if public.participation_validee('e1', '22222222-2222-4222-8222-222222222222') then raise exception 'oracle : X apprend que V est validé'; end if;
end $$;

-- L'organisation valide P : V la voit, le compteur suit.
reset role;
insert into rencontres_prive.accords values ('e1', :'P');
set role authenticated;
select set_config('request.jwt.claim.sub', :'V', false);
do $$ declare r record; begin
  if not exists (select 1 from public.event_attendees where user_id = '33333333-3333-4333-8333-333333333333') then
    raise exception 'P validée reste invisible pour V'; end if;
  select * into r from public.participants_compte(array['e1']);
  if r.going <> 4 or r.confirmes <> 4 then raise exception 'après validation : going % confirmes %', r.going, r.confirmes; end if;
end $$;

-- Blocage entre deux validés (contre-revue P1) : V et B2 validés, B2 bloque V.
-- V ne lit pas la ligne de B2 (policy) ET la fonction ne le lui dit pas.
reset role;
insert into public.event_attendees(event_id,user_id,rsvp) values ('e1', '88888888-8888-4888-8888-888888888888', 'going');
insert into rencontres_prive.accords values ('e1', '88888888-8888-4888-8888-888888888888');
insert into public.blocks values ('88888888-8888-4888-8888-888888888888', :'V');
set role authenticated;
select set_config('request.jwt.claim.sub', :'V', false);
do $$ begin
  if exists (select 1 from public.event_attendees where user_id = '88888888-8888-4888-8888-888888888888') then
    raise exception 'V lit la ligne de qui l''a bloqué'; end if;
  if public.participation_validee('e1', '88888888-8888-4888-8888-888888888888') then
    raise exception 'oracle : V apprend que qui l''a bloqué viendra'; end if;
end $$;
-- Blocage avec l'ORGANISATION : la ligne n'est plus confirmée (ni comptée, ni montrée).
reset role;
delete from public.blocks;
insert into public.blocks values (:'O', '88888888-8888-4888-8888-888888888888');
set role authenticated;
select set_config('request.jwt.claim.sub', :'V', false);
do $$ declare r record; begin
  if exists (select 1 from public.event_attendees where user_id = '88888888-8888-4888-8888-888888888888') then
    raise exception 'V lit un participant bloqué par l''organisation'; end if;
  select * into r from public.participants_compte(array['e1']);
  if r.going <> 5 or r.confirmes <> 4 then raise exception 'blocage orga : going % confirmes %', r.going, r.confirmes; end if;
end $$;
reset role;
delete from public.blocks;
delete from public.event_attendees where user_id = '88888888-8888-4888-8888-888888888888';

-- anon : ni compteur ni fonction.
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.participants_compte(text[])', 'execute')
     or has_function_privilege('anon', 'public.participation_validee(text,text)', 'execute') then
    raise exception 'anon exécute une fonction réservée'; end if;
end $$;
do $$ begin
  -- L'empreinte que la garde de rejeu accepte doit être celle que la migration écrit.
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.participants_compte(text[])'::regprocedure)
     <> '86d05cbbe3b7f56ac75085656e5af7ac' then raise exception 'garde de rejeu : empreinte de la nouvelle définition changée'; end if;
end $$;
select 'OK : participants_confirmes — compteur, liste, oracle, rejouable' as resultat;
