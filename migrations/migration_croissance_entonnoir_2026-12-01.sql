-- ═══════════════════════════════════════════════════════════════════════════
-- CROISSANCE · L'ENTONNOIR D'INSCRIPTION SURVIT À LA PURGE (2026-12-01)
--
-- Demande de Benjamin : « parcours d'inscription ». Mesuré le 01/12 au canal ①
-- (lecture seule) : 13 comptes en 90 jours, 12 confirmés, délai médian de
-- confirmation < 1 minute — la confirmation n'est PAS le maillon faible. Mais
-- entre l'arrivée (130 visites-appareil-jour en 30 jours) et la création du
-- compte, rien n'est lisible : les signaux existent dans `telemetry_events`
-- (first_run_started, guest_passions_saved, guest_signup_started,
-- auth_submitted, signup_refused, signup_pending_confirmation) mais la classe
-- courte part à 3 jours, et 3 jours ne contenaient qu'UN nouveau visiteur.
-- Aucun maillon ne peut donc être désigné, ni aucun correctif jugé.
--
-- Ce lot ne change QUE `agreger_croissance(date)` : il ajoute à
-- `croissance_jour` une mesure par étape du parcours, UN APPAREIL PAR JOUR
-- (même clé que `visite`). Le client ajoute deux signaux (même lot) :
-- `welcome_shown` (carte de bienvenue posée) et `auth_google_started`.
--
--   premiere_visite        first_run_started            valeur : deep (0/1)
--   bienvenue_vue          welcome_shown                valeur : known (0/1)
--   passions_choisies      guest_passions_saved         valeur : from
--   formulaire_inscription guest_signup_started         valeur : ctx
--   inscription_envoyee    auth_submitted (kind=signup) valeur : email
--   depart_google          auth_google_started          valeur : kind
--   inscription_refusee    signup_refused               valeur : rc
--   inscription_attente    signup_pending_confirmation  valeur : ?
--
-- Les valeurs passent par la même réduction [a-z0-9_.-]{1,40} que les autres :
-- rien d'arbitraire n'entre. Public seulement (`meta.trafic` nul, env ≠
-- development), comme le reste de la fonction. Tout le reste de la fonction est
-- RECOPIÉ À L'IDENTIQUE de la définition lue en production le 2026-12-01
-- (pg_get_functiondef), pas des fichiers de migrations.
--
-- Aucune table, aucun droit, aucune planification ne change : la fonction
-- garde son propriétaire, `security definer`, `search_path = ''` et ses GRANT
-- (CREATE OR REPLACE conserve l'ACL). Le prochain passage horaire de
-- `agreger_croissance` réécrit les jours encore présents en télémétrie brute ;
-- les jours déjà purgés ne gagnent rien (absence de preuve, pas zéro).
--
-- Canal ③ d'ADR-012 : `npm run migration:appliquer -- migrations/migration_croissance_entonnoir_2026-12-01.sql`
-- REJOUABLE. RETOUR ARRIÈRE : réappliquer la définition de
-- migrations/migration_croissance_2026-11-01.sql (bloc `agreger_croissance`) ;
-- les lignes des nouvelles mesures peuvent rester (aucun lecteur ne les exige)
-- ou partir : delete from public.croissance_jour where mesure in (…huit mesures…);
-- BANC : tests/sql/migration-croissance-entonnoir.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ── GARDE : l'état du 2026-11-01 doit être là ──
do $g$ begin
  if to_regclass('public.croissance_jour') is null
     or to_regclass('public.activite_jour') is null
     or to_regprocedure('public.agreger_croissance(date)') is null then
    raise exception 'croissance_jour / activite_jour / agreger_croissance absents : appliquer d''abord migration_croissance_2026-11-01.sql'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
end $g$;

create or replace function public.agreger_croissance(p_jour date)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  debut timestamptz := (p_jour::timestamp at time zone 'UTC');
  fin timestamptz := (p_jour::timestamp at time zone 'UTC') + interval '1 day';
  n integer;
begin
  if p_jour is null then return 0; end if;

  insert into public.activite_jour (jour, uid)
  select distinct p_jour, t.auth_uid
    from public.telemetry_events t
   where t.received_at >= debut and t.received_at < fin
     and t.auth_uid is not null
     and coalesce(t.env, '') <> 'development'
     and (t.meta ->> 'trafic') is null
     -- Un compte qui EXISTE encore (clé étrangère) : la télémétrie d'un compte
     -- supprimé depuis ferait échouer l'agrégation de toute la journée.
     and exists (select 1 from auth.users u where u.id = t.auth_uid
                  and lower(coalesce(u.email, '')) not like '%@passio-e2e.test'
                  and lower(coalesce(u.email, '')) <> 'passioadmin@gmail.com')
  on conflict do nothing;

  delete from public.croissance_jour where jour = p_jour;
  -- Une ligne par (mesure, valeur). `cle` dédoublonne : un appareil par
  -- visite, un lien par création, un (lien, appareil) par ouverture, un
  -- appareil par étape de l'entonnoir d'inscription. Les valeurs sont réduites
  -- à [a-z0-9_.-] : rien d'arbitraire n'entre ici.
  insert into public.croissance_jour (jour, mesure, valeur, n)
  select p_jour, x.mesure, x.valeur, count(distinct x.cle)::integer
    from (
      select m.mesure,
             coalesce(nullif(left(regexp_replace(lower(coalesce(m.valeur, '')), '[^a-z0-9_.-]', '', 'g'), 40), ''), '?') as valeur,
             m.cle
        from public.telemetry_events t
        cross join lateral (values
          (case when t.type = 'session' and t.action = 'start' then 'visite' end,
           coalesce(t.meta ->> 'src', t.meta ->> 'referrer'), coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'link_create' then 'lien_cree' end,
           t.meta ->> 'link_kind', coalesce(t.correlation_id, t.id::text)),
          (case when t.action = 'link_share' then 'lien_partage' end,
           t.meta ->> 'link_channel', coalesce(t.correlation_id, t.id::text) || ':' || coalesce(t.meta ->> 'link_channel', '')),
          (case when t.action = 'link_open' then 'lien_ouvert' end,
           t.meta ->> 'referrer', coalesce(t.correlation_id, '') || ':' || coalesce(t.device_id, t.id::text)),
          (case when t.action = 'link_signup' then 'inscription_lien' end,
           t.meta ->> 'voie', coalesce(t.correlation_id, '') || ':' || coalesce(t.device_id, t.id::text)),
          (case when t.action = 'acq_signup' then 'inscription' end,
           t.meta ->> 'src', coalesce(t.device_id, t.id::text)),
          (case when t.action = 'acq_signup' and (t.meta ->> 'camp') is not null then 'campagne' end,
           t.meta ->> 'camp', coalesce(t.device_id, t.id::text)),
          -- ── Entonnoir d'inscription (2026-12-01) : un appareil par étape et par jour ──
          (case when t.action = 'first_run_started' then 'premiere_visite' end,
           t.meta ->> 'deep', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'welcome_shown' then 'bienvenue_vue' end,
           t.meta ->> 'known', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'guest_passions_saved' then 'passions_choisies' end,
           t.meta ->> 'from', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'guest_signup_started' then 'formulaire_inscription' end,
           t.meta ->> 'ctx', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'auth_submitted' and (t.meta ->> 'kind') = 'signup' then 'inscription_envoyee' end,
           'email', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'auth_google_started' then 'depart_google' end,
           t.meta ->> 'kind', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'signup_refused' then 'inscription_refusee' end,
           t.meta ->> 'rc', coalesce(t.device_id, t.session_id, t.id::text)),
          (case when t.action = 'signup_pending_confirmation' then 'inscription_attente' end,
           null, coalesce(t.device_id, t.session_id, t.id::text))
        ) as m (mesure, valeur, cle)
       where t.received_at >= debut and t.received_at < fin
         and coalesce(t.env, '') <> 'development'
         and (t.meta ->> 'trafic') is null
         and (t.type in ('session', 'link')
              or t.action in ('acq_signup', 'first_run_started', 'welcome_shown', 'guest_passions_saved',
                              'guest_signup_started', 'auth_submitted', 'auth_google_started',
                              'signup_refused', 'signup_pending_confirmation'))
         and m.mesure is not null
    ) x
   group by x.mesure, x.valeur;
  get diagnostics n = row_count;
  return n;
end $function$;

-- ── Verdict (fermé sur échec) ──
create temporary table passio_ce_verdict (n int, bloquant boolean, controle text, valeur text) on commit drop;
insert into passio_ce_verdict
select 1, true, 'agreger_croissance porte les huit mesures de l''entonnoir',
       case when (select count(*) from unnest(array['premiere_visite','bienvenue_vue','passions_choisies','formulaire_inscription',
                                                     'inscription_envoyee','depart_google','inscription_refusee','inscription_attente']) m
                   where position(m in (select prosrc from pg_proc where oid = 'public.agreger_croissance(date)'::regprocedure)) > 0) = 8
            then 'OK' else 'ECHEC' end
union all select 2, true, 'security definer et search_path vide conservés',
       case when (select prosecdef and coalesce(array_to_string(proconfig, ','), '') like '%search_path=""%'
                    from pg_proc where oid = 'public.agreger_croissance(date)'::regprocedure)
            then 'OK' else 'ECHEC' end
union all select 3, true, 'ni anon ni authenticated n''exécutent agreger_croissance',
       case when not has_function_privilege('anon', 'public.agreger_croissance(date)', 'EXECUTE')
             and not has_function_privilege('authenticated', 'public.agreger_croissance(date)', 'EXECUTE')
            then 'OK' else 'ECHEC' end;

do $$
declare numeros text; details text;
begin
  select string_agg(c.n::text, ',' order by c.n), string_agg(c.n || '. ' || c.controle || ' → ' || coalesce(c.valeur, 'NULL'), ' ; ' order by c.n)
    into numeros, details
    from passio_ce_verdict c where c.bloquant and c.valeur is distinct from 'OK';
  if numeros is not null then
    raise exception 'entonnoir de croissance : contrôle en échec — RIEN n''est appliqué. Lignes : %', numeros
      using errcode = 'object_not_in_prerequisite_state', detail = details;
  end if;
end $$;

-- Rejoue les jours encore présents en télémétrie brute (rejouable : chaque jour est réécrit entier).
insert into passio_ce_verdict
select 4, false, 'information — lignes réécrites pour J-2, J-1 et aujourd''hui',
       (public.agreger_croissance(((now() at time zone 'UTC')::date) - 2)
      + public.agreger_croissance(((now() at time zone 'UTC')::date) - 1)
      + public.agreger_croissance((now() at time zone 'UTC')::date))::text;

select controle, valeur from passio_ce_verdict order by n;

commit;
