-- Restriction des droits de visibilité. Préproduction seule, par le lanceur du dépôt.
-- Le rôle de lecture conserve uniquement ses deux exécutions requises.
-- Le fichier de retour doit être revu séparément avant cette opération.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
set local search_path = pg_catalog, pg_temp;

do $visibilite$
declare
  rubrique constant text := 'migrations/migration_visibilite_restriction_preprod_2026-12-29.sql';
  cible_test constant text := 'fcksxofaelcdmmifnwjo';
  entree public.migrations_appliquees%rowtype;
  derniere public.migrations_appliquees%rowtype;
  suite boolean;
  conforme boolean;
  nommes constant oid[] := array['anon'::regrole::oid, 'authenticated'::regrole::oid, 'service_role'::regrole::oid];
  lecteur constant oid := 'pg_read_all_data'::regrole::oid;
  c record;
  presents oid[];
  attendus oid[];
  donneur_ok boolean;
  dependances integer;
  politiques integer;
  conformes boolean;
  globaux integer;
  restreints integer;
  etape integer;
begin
  -- L'outil du dépôt insère la ligne dans cette même transaction avant le bloc.
  -- Un appel nu, une cible différente ou une revue multi-cible sont exclus.
  lock table public.migrations_appliquees in share row exclusive mode nowait;
  select * into entree from public.migrations_appliquees order by id desc limit 1;
  if (exists (select 1 from public.migrations_appliquees j where j.id=entree.id and j.xmin::text::bigint = txid_current() % 4294967296)
      and entree.fichier = rubrique and entree.cible = cible_test
      and entree.statut = 'applique' and entree.outil = 'appliquer-migration.mjs'
      and entree.attestation->>'fichier' = rubrique
      and entree.attestation->>'empreinte' = entree.empreinte
      and entree.attestation->'cibles' = jsonb_build_array(cible_test)) is not true then
    raise exception 'Journal ou cible non conforme';
  end if;
  select * into derniere from public.migrations_appliquees where id < entree.id order by id desc limit 1;
  suite := (derniere.fichier = 'migrations/migration_visibilite_restriction_preprod_2026-12-29.sql'
    and derniere.statut = 'applique' and derniere.cible = cible_test
    and derniere.outil = 'appliquer-migration.mjs'
    and derniere.attestation->'cibles' = jsonb_build_array(cible_test)
    and derniere.attestation->>'empreinte' = derniere.empreinte
    and derniere.empreinte = entree.empreinte) is true;
  if not exists (select from pg_roles where oid = lecteur and not rolcanlogin and not rolsuper and not rolbypassrls) then
    raise exception 'Rôle technique inattendu';
  end if;
  for etape in 0..1 loop
    globaux := 0;
    restreints := 0;
    for c in select * from (values
      ('public.comment_target_visible(text)'::regprocedure, 'cid', 2, 2, array['public.comment_likes'::regclass], false,
       'f6897e33044862c1b264512fc73fcae2ac6926e92fcec32bf1b7210725069ad4', 'search_path=public'),
      ('public.post_is_visible(text)'::regprocedure, 'pid', 6, 5, array['public.post_comments'::regclass, 'public.post_likes'::regclass], true,
       '305b03c1405dee962286ce6228da43432a49336a32847672c503e0f4aeef2dbb', 'search_path=public'),
      ('public.post_masque(text)'::regprocedure, 'p_id', 1, 1, array['public.posts'::regclass], true,
       'f963e89bf65f4eb17e0e35e9675a2ce9d651026ec20145e4cf40918d39d95de2', 'search_path=""')
    ) as cible(fonction, argument, liens, regles, tables, lecture, empreinte, chemin)
    loop
      if not exists (
        select from pg_proc p where p.oid = c.fonction and p.prokind = 'f' and p.prosecdef
          and p.provolatile = 's' and p.prorettype = 'boolean'::regtype and not p.proretset
          and p.proargnames = array[c.argument] and p.pronargdefaults = 0 and p.proconfig = array[c.chemin]
          and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex') = c.empreinte
      ) then
        raise exception 'Définition inattendue de %', c.fonction;
      end if;
      select array_agg(a.grantee), bool_and(a.grantor=p.proowner and not a.is_grantable)
        into presents, donneur_ok
        from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where p.oid=c.fonction and a.grantee<>p.proowner and a.privilege_type='EXECUTE';
      if donneur_ok is not true then
        raise exception 'Droits absents, transmissibles ou accordés par un autre rôle sur %',c.fonction;
      end if;
      attendus := case when c.lecture then array_append(nommes, lecteur) else nommes end;
      if cardinality(presents)=4 and array_append(nommes,0::oid) <@ presents then
        globaux := globaux+1;
      elsif cardinality(presents)=cardinality(attendus) and attendus <@ presents then
        restreints := restreints+1;
      else
        raise exception 'Attribution inattendue sur %',c.fonction;
      end if;
      if c.lecture and not has_function_privilege(lecteur,c.fonction,'EXECUTE') then
        raise exception 'Absence du droit de lecture initial sur %',c.fonction;
      end if;
      -- UPDATE de post_comments comporte deux liens, USING et WITH CHECK.
      select count(*), count(distinct r.oid),
             bool_and(r.polrelid = any(c.tables)
                      and r.polroles <@ array[0::oid, 'anon'::regrole::oid, 'authenticated'::regrole::oid])
        into dependances, politiques, conformes
        from pg_depend d join pg_policy r on d.classid = 'pg_policy'::regclass and r.oid = d.objid
       where d.refclassid = 'pg_proc'::regclass and d.refobjid = c.fonction;
      if exists (select from pg_depend d where d.refclassid='pg_proc'::regclass
                 and d.refobjid=c.fonction and d.classid <> 'pg_policy'::regclass)
         or dependances <> c.liens or politiques <> c.regles or conformes is not true then
        raise exception 'Dépendances de visibilité inattendues pour %', c.fonction;
      end if;
    end loop;
    if etape = 0 then
      if not (globaux=3 or restreints=3) then
        raise exception 'Attributions partielles, opération annulée';
      end if;
      if restreints=3 and not suite then
        raise exception 'État restreint sans provenance prouvée';
      end if;
      if globaux=3 then
        grant execute on function public.post_is_visible(text), public.post_masque(text) to pg_read_all_data;
        revoke execute on function public.comment_target_visible(text), public.post_is_visible(text), public.post_masque(text) from public;
      end if;
    elsif restreints<>3 then
      raise exception 'Échec du contrôle final, transaction annulée';
    end if;
  end loop;
  select count(*)=3 and bool_and(
           has_function_privilege('anon',p.oid,'EXECUTE')
           and has_function_privilege('authenticated',p.oid,'EXECUTE')
           and has_function_privilege('service_role',p.oid,'EXECUTE')
           and not exists(select from aclexplode(p.proacl) a where a.grantee=0 and a.privilege_type='EXECUTE')
           and (select count(*) from aclexplode(p.proacl) a
                  where a.grantee='pg_read_all_data'::regrole and not a.is_grantable and a.privilege_type='EXECUTE')
                = case when p.oid='public.comment_target_visible(text)'::regprocedure then 0 else 1 end
         ) into conforme
    from pg_proc p where p.oid in ('public.comment_target_visible(text)'::regprocedure,
      'public.post_is_visible(text)'::regprocedure, 'public.post_masque(text)'::regprocedure);
  if conforme is not true then
    raise exception 'Échec du verdict, transaction annulée';
  end if;
end;
$visibilite$;
select 'Restriction des droits de visibilité' as controle, 'OK' as valeur;
commit;
