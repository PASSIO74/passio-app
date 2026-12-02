-- ═══════════════════════════════════════════════════════════════════════════
-- CROISSANCE · L'ENTONNOIR D'INSCRIPTION SURVIT À LA PURGE (2026-12-01)
--
-- Demande de Benjamin : « parcours d'inscription ». Mesuré le 01/12 au canal ①
-- (lecture seule) : 13 comptes en 90 jours, 12 confirmés, délai médian de
-- confirmation < 1 minute — la confirmation n'est PAS le maillon faible. Mais
-- entre l'arrivée (130 visites-appareil-jour en 30 jours) et la création du
-- compte, rien n'est lisible : les signaux existent dans `telemetry_events`
-- (first_run_started, guest_passions_saved, guest_signup_started,
-- auth_submitted, signup_refused, signup_pending_confirmation) mais ce sont des
-- `action` de la classe COURTE : `purge_telemetrie_breve` (:52) les retire au
-- bout de 26 h, et 3 jours de télémétrie ne contenaient qu'UN nouveau visiteur.
-- Aucun maillon ne peut donc être désigné, ni aucun correctif jugé.
--
-- Ce lot change DEUX fonctions, rien d'autre :
--   ① `telemetrie_protegee(...)` : les huit actions de l'entonnoir entrent dans
--      la classe PROTÉGÉE, comme `acq_signup`. ⚠️ SANS ÇA, L'AGRÉGAT SE VIDE
--      (contre-revue du 2026-12-01, P0) : `agreger_croissance` réécrit le jour
--      ENTIER, et `purge_telemetrie_breve` le ré-agrège chaque heure pendant
--      qu'elle en retire les lignes ; au bout de ~50 h, le jour retombait à zéro.
--      Protégées, elles vivent 3 jours comme `session`/`link`, et la purge des
--      paliers ne ré-agrège jamais un jour après en avoir retiré les lignes.
--      Volume : une poignée d'événements par nouveau visiteur ; au palier 2 du
--      délestage, elles continuent d'être écrites (voulu : c'est l'acquisition).
--   ② `agreger_croissance(date)` : une mesure par étape du parcours, UN
--      APPAREIL PAR JOUR (même clé que `visite`). Le client ajoute deux signaux :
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
-- Aucune table, aucun droit, aucune planification ne change : les deux
-- fonctions gardent propriétaire, `search_path = ''` et GRANT (CREATE OR
-- REPLACE conserve l'ACL) ; `telemetrie_protegee` reste IMMUTABLE (aucun index
-- ne l'utilise, vérifié en prod le 01/12). Le prochain passage horaire de
-- `agreger_croissance` réécrit les jours encore présents en télémétrie brute ;
-- les jours déjà purgés ne gagnent rien (absence de preuve, pas zéro).
--
-- Canal ③ d'ADR-012 : `npm run migration:appliquer -- migrations/migration_croissance_entonnoir_2026-12-01.sql`
-- REJOUABLE. RETOUR ARRIÈRE : réappliquer la définition de
-- migrations/migration_croissance_2026-11-01.sql (bloc `agreger_croissance`) et
-- celle de `telemetrie_protegee` de migrations/migration_telemetrie_classes_2026-11-21.sql ;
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
     or to_regprocedure('public.agreger_croissance(date)') is null
     or to_regprocedure('public.telemetrie_protegee(text,text,text,text,integer,text)') is null then
    raise exception 'croissance_jour / activite_jour / agreger_croissance / telemetrie_protegee absents : appliquer d''abord migration_croissance_2026-11-01.sql et migration_telemetrie_classes_2026-11-21.sql'
      using errcode = 'object_not_in_prerequisite_state';
  end if;
end $g$;

-- ── ① La classe protégée : recopiée de la définition LUE EN PROD le 2026-12-01,
--    seule la dernière liste d'actions s'allonge des huit signaux de l'entonnoir. ──
create or replace function public.telemetrie_protegee(p_type text, p_action text, p_status text, p_severity text, p_http integer, p_correlation text)
 returns boolean
 language sql
 immutable
 set search_path to ''
as $function$
  select coalesce(p_type, '') in ('error', 'connectivity', 'flow', 'link', 'rt_recv', 'push', 'release', 'session')
      or coalesce(p_correlation, '') <> ''
      or coalesce(p_status, '') = 'error'
      or coalesce(p_http, 0) >= 400
      or coalesce(p_severity, '') in ('warn', 'warning', 'error', 'fatal', 'critical')
      or coalesce(p_action, '') in ('acq_signup', 'sentinel_observation_canary',
                                    'first_run_started', 'welcome_shown', 'guest_passions_saved',
                                    'guest_signup_started', 'auth_submitted', 'auth_google_started',
                                    'signup_refused', 'signup_pending_confirmation')
$function$;

-- ── ② L'agrégation ──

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
            then 'OK' else 'ECHEC' end
union all select 4, true, 'les huit actions de l''entonnoir sont protégées de la purge courte, une action ordinaire non',
       case when (select bool_and(public.telemetrie_protegee('action', a, null, null, null, null))
                    from unnest(array['first_run_started','welcome_shown','guest_passions_saved','guest_signup_started',
                                      'auth_submitted','auth_google_started','signup_refused','signup_pending_confirmation']) a)
             and not public.telemetrie_protegee('action', 'ui_open', null, null, null, null)
             and public.telemetrie_protegee('action', 'acq_signup', null, null, null, null)
             and public.telemetrie_protegee('session', 'start', null, null, null, null)
            then 'OK' else 'ECHEC' end
union all select 5, true, 'telemetrie_protegee reste fermée aux clients',
       case when not has_function_privilege('anon', 'public.telemetrie_protegee(text,text,text,text,integer,text)', 'EXECUTE')
             and not has_function_privilege('authenticated', 'public.telemetrie_protegee(text,text,text,text,integer,text)', 'EXECUTE')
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
select 6, false, 'information — lignes réécrites pour J-2, J-1 et aujourd''hui',
       (public.agreger_croissance(((now() at time zone 'UTC')::date) - 2)
      + public.agreger_croissance(((now() at time zone 'UTC')::date) - 1)
      + public.agreger_croissance((now() at time zone 'UTC')::date))::text;

select controle, valeur from passio_ce_verdict order by n;

commit;
