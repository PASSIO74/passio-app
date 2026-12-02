-- ═══════════════════════════════════════════════════════════════════════════
-- UNE DEMANDE EN ATTENTE N'EST PAS UNE PARTICIPATION — côté SERVEUR (2026-11-30)
--
-- Signalé par Benjamin : demande de participation envoyée, pas encore acceptée,
-- et la fiche l'affichait déjà dans « Participants (2 / 10 max) ». Le client
-- (PR #1154) a corrigé la vue DU DEMANDEUR ; restait ce que la base dit aux
-- AUTRES :
--
--   ① `participants_compte` comptait une demande en attente (`rsvp = 'going'`
--      sans ligne dans `rencontres_prive.accords`) comme un « going » — le
--      nombre public affiché par tous. On NE change PAS `going` : il dit les
--      places TENUES (une demande réserve sa place,
--      `event_attendees_capacite_gardee` la compte, et le client en déduit les
--      places restantes). On AJOUTE `confirmes` : les « going » validés par
--      l'organisation, plus l'organisation elle-même (auteur, organisateur,
--      co-organisateur — sa ligne n'a pas d'accord). Le client prend
--      `confirmes` pour le mot « participants » quand la base le rend, et
--      retombe sur l'ancien calcul sinon (ancienne base, lecture en échec).
--      Le type de retour change : DROP puis CREATE, dans la même transaction,
--      droits rétablis à l'identique (authenticated, service_role ; ni anon ni
--      public), puis `notify pgrst` pour le cache de schéma.
--
--   ② la policy `event_attendees_select_lien` rendait à un participant VALIDÉ
--      toutes les lignes « going » de l'activité — demandes en attente
--      comprises : il voyait leur visage parmi les participants. Sa troisième
--      branche exige désormais que la ligne LUE soit validée
--      (`public.participation_validee(event_id, user_id)`). Les deux autres
--      branches sont inchangées : sa propre ligne, et l'organisation qui voit
--      tout (elle valide).
--
--   `participation_validee` (SECURITY DEFINER : `rencontres_prive.accords` est
--   fermé aux clients) ne répond VRAI que si l'appelant a déjà droit à cette
--   liste — lui-même, l'organisation, ou un participant validé de cette
--   activité. À tout autre appelant elle rend FAUX, quel que soit l'état réel :
--   elle n'est pas un oracle sur qui est validé où.
--
--   Assumé (contre-revue du 2026-12-01) : `going − confirmes` dit à tout compte
--   connecté COMBIEN de demandes attendent sur une activité qu'il peut lire —
--   un nombre, jamais une identité. Jusqu'ici seule l'organisation le savait.
--
-- Rien d'autre ne change : capacité, liste d'attente, promotions, discussion de
-- groupe, adresse (`adresses_activites`) lisent leurs propres règles.
--
-- VERROUS : `lock_timeout` 3 s, `statement_timeout` 30 s.
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- ── GARDE : prérequis et empreintes mesurées le 2026-11-30 ──────────────────
do $garde$
declare
  emp text;
begin
  if to_regclass('rencontres_prive.accords') is null
     or to_regprocedure('public.organise_activite(text)') is null
     or to_regprocedure('public.vient_a_activite(text)') is null
     or to_regprocedure('public.is_blocked_with(text)') is null
     or to_regprocedure('public.activite_privee_fermee_pour_moi(text)') is null
     or to_regprocedure('public.participants_compte(text[])') is null then
    raise exception 'participants_confirmes : prérequis absents (validation de l''organisation, activités privées, compteur public)';
  end if;
  -- Deux empreintes acceptées : la production mesurée le 2026-11-30, et CETTE
  -- migration (réapplication). Toute autre version — y compris une version
  -- future qui garderait `confirmes` — est refusée : on ne l'écrase pas sans bruit.
  select md5(replace(p.prosrc, chr(13), '')) into emp from pg_proc p
   where p.oid = 'public.participants_compte(text[])'::regprocedure;
  if emp is distinct from 'e905c28271e23245408452919ce187aa' and emp is distinct from '86d05cbbe3b7f56ac75085656e5af7ac' then
    raise exception 'participants_confirmes : participants_compte a changé depuis la mesure du 2026-11-30 (md5 %) — relire avant de réécrire', emp;
  end if;
end
$garde$;

-- Réapplication : la policy déjà réécrite (elle cite participation_validee) est acceptée.
do $garde_policy$
declare q text;
begin
  select qual into q from pg_policies
   where schemaname = 'public' and tablename = 'event_attendees' and policyname = 'event_attendees_select_lien';
  if q is null then
    raise exception 'participants_confirmes : policy event_attendees_select_lien absente';
  end if;
  if md5(q) <> 'a016379356d53733f9a4110ea2f3e0c6' and position('participation_validee' in q) = 0 then
    raise exception 'participants_confirmes : event_attendees_select_lien a changé depuis la mesure du 2026-11-30 (md5 %) — relire avant de réécrire', md5(q);
  end if;
end
$garde_policy$;

-- ── LA LIGNE LUE EST-ELLE UNE PARTICIPATION VALIDÉE ? ───────────────────────
create or replace function public.participation_validee(p_event_id text, p_user_id text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and p_event_id is not null and p_user_id is not null
    -- L'appelant a déjà droit à la liste : lui-même, l'organisation, ou un
    -- participant validé. Sinon FAUX — jamais un oracle.
    and (p_user_id = auth.uid()::text
         or public.organise_activite(p_event_id)
         or public.vient_a_activite(p_event_id))
    -- Le blocage entre comptes (contre-revue du 2026-12-01, P1) : sans lui, un
    -- validé apprenait que la personne qui l'a bloqué VIENDRA — ce que la
    -- policy et `amis_qui_y_vont` cachent. FAUX pour soi-même.
    and not public.is_blocked_with(p_user_id)
    -- Un blocage avec l'organisation retire de la rencontre (comme
    -- `vient_a_activite`), même si l'accord n'a pas encore été défait.
    and not rencontres_prive.bloque(p_event_id, p_user_id)
    and (exists (select 1 from rencontres_prive.accords v
                  where v.event_id = p_event_id and v.user_id = p_user_id)
         or exists (select 1 from public.events e
                     where e.id = p_event_id
                       and (e.author_id = p_user_id or e.organizer_id = p_user_id
                            or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
                                and e.co_organizers ? p_user_id))))
$$;
revoke all on function public.participation_validee(text, text) from public, anon;
grant execute on function public.participation_validee(text, text) to authenticated, service_role;

-- ── ① COMPTEUR PUBLIC : `confirmes` à côté de `going` ───────────────────────
drop function if exists public.participants_compte(text[]);
create function public.participants_compte(p_event_ids text[])
returns table (event_id text, going integer, maybe integer, waitlist integer, checked_in integer, confirmes integer)
language sql stable security definer set search_path = ''
as $$
  select a.event_id,
    count(*) filter (where coalesce(a.rsvp, 'going') not in ('maybe','waitlist','declined'))::int,
    count(*) filter (where a.rsvp = 'maybe')::int,
    count(*) filter (where a.rsvp = 'waitlist')::int,
    count(*) filter (where a.checked_in_at is not null)::int,
    count(*) filter (where coalesce(a.rsvp, 'going') not in ('maybe','waitlist','declined')
      and not rencontres_prive.bloque(a.event_id, a.user_id)
      and (exists (select 1 from rencontres_prive.accords v
                    where v.event_id = a.event_id and v.user_id = a.user_id)
           or exists (select 1 from public.events e
                       where e.id = a.event_id
                         and (e.author_id = a.user_id or e.organizer_id = a.user_id
                              or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
                                  and e.co_organizers ? a.user_id)))))::int
  from public.event_attendees a where auth.uid() is not null
    and a.event_id = any(p_event_ids[1:200])
    and not public.activite_privee_fermee_pour_moi(a.event_id)
  group by a.event_id
$$;
revoke all on function public.participants_compte(text[]) from public, anon;
grant execute on function public.participants_compte(text[]) to authenticated, service_role;

-- ── ② LISTE : un participant validé ne lit plus les demandes en attente ─────
drop policy if exists event_attendees_select_lien on public.event_attendees;
create policy event_attendees_select_lien on public.event_attendees for select to authenticated using (
  user_id = (select auth.uid())::text
  or public.organise_activite(event_id)
  or (rsvp = 'going' and public.vient_a_activite(event_id) and not public.is_blocked_with(user_id)
      and public.participation_validee(event_id, user_id))
);

notify pgrst, 'reload schema';

-- ── VERDICT ─────────────────────────────────────────────────────────────────
create temp table _verdict_participants_confirmes on commit drop as
select * from (values
  (1, 'participation_validee : SECURITY DEFINER, search_path figé, comptes connectés seulement',
     exists (select 1 from pg_proc where oid = 'public.participation_validee(text,text)'::regprocedure
              and prosecdef and proconfig @> array['search_path=""'])
     and has_function_privilege('authenticated', 'public.participation_validee(text,text)', 'execute')
     and not has_function_privilege('anon', 'public.participation_validee(text,text)', 'execute')),
  (2, 'participants_compte : rend confirmes, garde la privée fermée, comptes connectés seulement',
     exists (select 1 from pg_proc where oid = 'public.participants_compte(text[])'::regprocedure
              and prosecdef and proconfig @> array['search_path=""'])
     and pg_get_function_result('public.participants_compte(text[])'::regprocedure) like '%confirmes integer%'
     and pg_get_functiondef('public.participants_compte(text[])'::regprocedure) like '%activite_privee_fermee_pour_moi%'
     and pg_get_functiondef('public.participants_compte(text[])'::regprocedure) like '%rencontres_prive.accords%'
     and has_function_privilege('authenticated', 'public.participants_compte(text[])', 'execute')
     and has_function_privilege('service_role', 'public.participants_compte(text[])', 'execute')
     and not has_function_privilege('anon', 'public.participants_compte(text[])', 'execute')),
  (3, 'event_attendees_select_lien : la branche des co-participants exige une ligne validée',
     exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'event_attendees'
              and policyname = 'event_attendees_select_lien' and permissive = 'PERMISSIVE'
              and qual like '%participation_validee%' and qual like '%organise_activite%'
              and qual like '%vient_a_activite%' and qual like '%is_blocked_with%')),
  (4, 'event_attendees : la restriction de blocage est toujours là',
     exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'event_attendees'
              and policyname = 'event_attendees_lecture_hors_blocage' and permissive = 'RESTRICTIVE'))
) as v(n, controle, ok_bool);

alter table _verdict_participants_confirmes add column verdict text;
update _verdict_participants_confirmes set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_participants_confirmes order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_participants_confirmes where verdict like 'ECHEC%') then
    raise exception 'participants_confirmes : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_participants_confirmes where verdict like 'ECHEC%');
  end if;
end
$verdict$;

commit;
