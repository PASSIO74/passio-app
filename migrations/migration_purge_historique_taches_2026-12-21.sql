-- ═══════════════════════════════════════════════════════════════════════════
-- PURGE PLANIFIÉE DE L'HISTORIQUE DES TÂCHES pg_cron (2026-12-21)
--
-- `cron.job_run_details` reçoit une ligne par exécution de tâche, et rien ne la
-- purgeait (relevé le 2026-11-07 : 13 Mo — docs/AUTONOMIE_EXPLOITATION.md, § 8).
-- Mesuré le 2026-12-21 par le canal ① : 39 303 lignes depuis le 2026-06-23,
-- 75 Mo sur les 189 Mo de la base — la plus grosse table du projet —, environ
-- 650 lignes de plus par jour (la veille, toutes les 5 min, recopie sa commande
-- à chaque exécution). La veille de production (`scripts/veille-production.mjs`)
-- y lit à chaque passage le dernier statut de la purge courte ; la table n'a
-- d'autre index que sa clé primaire.
--
-- `purger_historique_taches(interval)` retire les exécutions plus vieilles que
-- l'intervalle, SAUF la dernière de chaque tâche : une tâche rare ou arrêtée
-- garde son dernier statut, que ce lecteur attend. Elle refuse un
-- intervalle de moins de 2 jours. Rétention planifiée : 7 jours.
-- La première purge est faite ICI, dans la transaction (34 543 lignes sur
-- 39 303 au 21/12) : pg_cron ne valide pas une commande à sa planification, et
-- une tâche qui échouerait chaque nuit ne se lirait… que dans cette table. Le
-- verdict mesure donc l'effet, pas la promesse.
-- `planifier_purge_historique_taches()` (service_role seul) pose ou repose la
-- tâche : rejouable.
--
-- ⚠️ La place n'est pas rendue au disque (un DELETE ne rétrécit pas le fichier) :
-- elle est réutilisée, la table cesse de grossir.
--
-- Canal ③ d'ADR-012 : `npm run migration:appliquer -- migrations/migration_purge_historique_taches_2026-12-21.sql`
-- REJOUABLE. RETOUR ARRIÈRE :
--   select cron.unschedule('purge_historique_taches');
--   drop function if exists public.planifier_purge_historique_taches();
--   drop function if exists public.purger_historique_taches(interval);
--   (les lignes purgées ne reviennent pas : ce sont des comptes rendus d'exécution)
-- BANC : tests/sql/migration-purge-historique-taches.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- Le nombre de tâches qui ont un historique, AVANT : le verdict exige le même APRÈS.
create temporary table _taches_avant on commit drop as
  select count(distinct d.jobid)::int as n from cron.job_run_details d;

create or replace function public.purger_historique_taches(p_retention interval)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if p_retention is null or p_retention < interval '2 days' then
    raise exception 'rétention < 2 jours refusée';
  end if;
  delete from cron.job_run_details d
   where coalesce(d.end_time, d.start_time) < now() - p_retention
     and d.runid not in (select max(x.runid) from cron.job_run_details x group by x.jobid);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.purger_historique_taches(interval) from public, anon, authenticated;
grant execute on function public.purger_historique_taches(interval) to service_role;

create or replace function public.planifier_purge_historique_taches()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'purge_historique_taches';
  perform cron.schedule('purge_historique_taches', '13 3 * * *',
    $q$select public.purger_historique_taches(interval '7 days')$q$);
  return 'purge_historique_taches : chaque jour à 03:13 UTC, rétention 7 jours';
end $$;
revoke execute on function public.planifier_purge_historique_taches() from public, anon, authenticated;
grant execute on function public.planifier_purge_historique_taches() to service_role;

select public.planifier_purge_historique_taches() as planification;

-- La première purge, tout de suite : la commande planifiée est éprouvée sur la cible.
select public.purger_historique_taches(interval '7 days') as lignes_purgees;

-- ── VERDICT ────────────────────────────────────────────────────────────────
do $v$
begin
  if (select count(*) from cron.job where jobname = 'purge_historique_taches') <> 1 then
    raise exception 'ECHEC : la tâche purge_historique_taches n''est pas planifiée une fois';
  end if;
  if (select command from cron.job where jobname = 'purge_historique_taches') not like '%purger_historique_taches(interval ''7 days'')%' then
    raise exception 'ECHEC : la tâche n''appelle pas purger_historique_taches(7 jours)';
  end if;
  if not (select j.active from cron.job j where j.jobname = 'purge_historique_taches') then
    raise exception 'ECHEC : la tâche purge_historique_taches est désactivée';
  end if;
  if has_function_privilege('anon', 'public.purger_historique_taches(interval)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.purger_historique_taches(interval)', 'EXECUTE')
     or has_function_privilege('anon', 'public.planifier_purge_historique_taches()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.planifier_purge_historique_taches()', 'EXECUTE') then
    raise exception 'ECHEC : un client peut purger ou replanifier';
  end if;
  -- L'effet, mesuré : plus rien de plus de 7 jours, hormis la dernière exécution de chaque tâche…
  if exists (
    select 1 from cron.job_run_details d
     where coalesce(d.end_time, d.start_time) < now() - interval '7 days'
       and d.runid not in (select max(x.runid) from cron.job_run_details x group by x.jobid)
  ) then
    raise exception 'ECHEC : il reste des exécutions de plus de 7 jours — la purge n''a rien retiré';
  end if;
  -- … et aucune tâche n'a perdu tout son historique. « < » et non « <> » : une tâche qui écrit sa
  -- PREMIÈRE exécution pendant cette transaction fait monter le compte, elle n'a rien perdu.
  if (select count(distinct d.jobid) from cron.job_run_details d) < (select n from _taches_avant) then
    raise exception 'ECHEC : une tâche a perdu sa dernière exécution';
  end if;
end
$v$;

select 'purge_historique_taches' as controle, 'OK' as verdict,
       'planifiée chaque jour à 03:13 UTC, rétention 7 jours, dernière exécution de chaque tâche gardée ; '
       || (select count(*) from cron.job_run_details) || ' ligne(s) restante(s) ; purge et planification réservées à service_role' as detail;

commit;
