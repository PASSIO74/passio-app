-- Les visiteurs lisent les pages et les membres affichés. Seules les règles
-- UPDATE et DELETE de pages utilisent ces deux contrôles de gestion.
-- Garder est_membre_page pour la lecture de page_membres.
-- Banc sur données fictives dans tests/sql/migration-droits-gestion-pages.test.sh.
--
-- Retour arrière pour les bases où les deux droits étaient accordés à anon
-- avant le premier passage (migration_pages_pro_2026-12-17.sql).
--| begin;
--| set local lock_timeout = '2s';
--| grant execute on function public.est_responsable_page(text) to anon;
--| grant execute on function public.est_proprietaire_page(text) to anon;
--| commit;

begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
set local search_path = pg_catalog, pg_temp;

-- Refuser une évolution des règles qui aurait rendu un de ces appels
-- nécessaire à une lecture ou à un autre rôle.
do $pages$
begin
  if exists (
    select 1
      from pg_depend d
      join pg_policy p on d.classid = 'pg_policy'::regclass and p.oid = d.objid
     where d.refclassid = 'pg_proc'::regclass
       and d.refobjid in ('public.est_responsable_page(text)'::regprocedure,
                          'public.est_proprietaire_page(text)'::regprocedure)
       and (p.polrelid <> 'public.pages'::regclass
            or p.polcmd not in ('w', 'd')
            or p.polroles <> array['authenticated'::regrole::oid])
  ) then
    raise exception 'Dépendance inattendue des contrôles de gestion des pages';
  end if;
end;
$pages$;

revoke execute on function public.est_responsable_page(text) from anon;
revoke execute on function public.est_proprietaire_page(text) from anon;

-- Vérifier les droits effectifs, y compris ceux hérités de PUBLIC.
-- Un échec annule les deux retraits dans la même transaction.
do $pages$
begin
  if has_function_privilege('anon', 'public.est_responsable_page(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.est_proprietaire_page(text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.est_responsable_page(text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.est_proprietaire_page(text)', 'EXECUTE')
     or not has_function_privilege('anon', 'public.est_membre_page(text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.est_membre_page(text)', 'EXECUTE') then
    raise exception 'Droits effectifs inattendus sur les fonctions des pages';
  end if;
end;
$pages$;

select 'Droits de gestion des pages réservés aux membres parmi les rôles clients' as controle,
       case when not has_function_privilege('anon', 'public.est_responsable_page(text)', 'EXECUTE')
             and not has_function_privilege('anon', 'public.est_proprietaire_page(text)', 'EXECUTE')
            then 'OK' else 'ECHEC' end as valeur;

commit;
