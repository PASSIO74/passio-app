-- Fige la résolution de noms de l’empreinte commerciale et déplace pg_trgm.
-- La migration conserve les droits et les données. Les contrôles
-- comparent les résultats, les index et leur stockage dans la même transaction.
-- Banc sur données fictives dans tests/sql/migration-empreinte-et-trigrammes.test.sh.
--
-- Retour arrière après validation, uniquement si pg_trgm était dans public
-- et si commercial_empreinte n’avait aucun chemin explicite avant le premier passage.
-- Si l’un des réglages était déjà présent, omettre la ligne correspondante.
--| begin;
--| set local lock_timeout = '2s';
--| set local statement_timeout = '20s';
--| alter extension pg_trgm set schema public;
--| alter function public.commercial_empreinte(text) reset search_path;
--| commit;

begin;
-- Les migrations de recherche existantes emploient public, extensions, pg_temp.
-- Ce bloc conserve ce contrat, les signatures et les identifiants des index.
set local lock_timeout = '2s';
set local statement_timeout = '20s';
set local search_path = pg_catalog, pg_temp;

do $passio$
declare
  ext oid;
  origine name;
  cible oid := to_regnamespace('extensions');
  empreinte oid := to_regprocedure('public.commercial_empreinte(text)');
  recherche oid := to_regprocedure('public.rechercher_passions(text,integer)');
  classe oid;
  indexes_avant jsonb;
  indexes_mesures jsonb;
  avant jsonb;
  mesure jsonb;
  essai text;
  operateur oid;
begin
  select e.oid, n.nspname into ext, origine
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm' and e.extrelocatable;
  if cible is null or ext is null or origine not in ('public', 'extensions') then
    raise exception 'Schémas ou capacité de déplacement de pg_trgm à vérifier';
  end if;
  if to_regprocedure('extensions.digest(text,text)') is null or not exists (
    select 1 from pg_proc p join pg_language l on l.oid = p.prolang
     where p.oid = empreinte and p.prokind = 'f' and l.lanname = 'sql'
       and p.provolatile = 'i' and not p.prosecdef and p.prorettype = 'text'::regtype
       and position('extensions.digest' in lower(p.prosrc)) > 0
  ) then
    raise exception 'Contrat commercial_empreinte ou digest inattendu';
  end if;
  if not exists (
    select 1 from pg_proc p cross join lateral unnest(p.proconfig) as c(reglage)
     where p.oid = recherche and not p.prosecdef and p.proretset
       and translate(c.reglage, ' "', '') = 'search_path=public,extensions,pg_temp'
  ) or public.unaccent_immutable('Randonnée') is distinct from 'randonnee' then
    raise exception 'Vérifier le chemin et la normalisation de rechercher_passions';
  end if;

  -- Les rôles de recherche existants doivent garder accès au schéma de destination.
  -- Une absence de droit arrête la transaction, sans attribution automatique.
  if exists (
    select 1 from pg_roles r
     where r.rolname in ('anon', 'authenticated', 'service_role')
       and has_function_privilege(r.oid, recherche, 'EXECUTE')
       and not has_schema_privilege(r.oid, cible, 'USAGE')
  ) then
    raise exception 'USAGE de extensions requis pour les rôles de recherche';
  end if;

  select c.oid into classe from pg_opclass c join pg_extension e on e.extnamespace = c.opcnamespace
    where e.oid = ext and c.opcname = 'gin_trgm_ops';
  select o.oid into operateur from pg_operator o join pg_extension e on e.extnamespace = o.oprnamespace
    where e.oid = ext and o.oprname = '%' and o.oprleft = 'text'::regtype and o.oprright = 'text'::regtype;
  if classe is null or operateur is null then
    raise exception 'Classe GIN ou opérateur de recherche attendu absent';
  end if;

  -- Deux mesures dans le même bloc. Les identifiants ne sont jamais renvoyés.
  for passage in 1..2 loop
    select jsonb_agg(jsonb_build_array(i.indexrelid, c.relfilenode, i.indclass::text) order by i.indexrelid)
      into indexes_mesures
      from pg_index i join pg_class c on c.oid = i.indexrelid
     where classe = any(i.indclass) and i.indisvalid and i.indisready and i.indislive;
    if (select count(distinct a.attname)
          from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
         where i.indrelid = 'public.passions'::regclass
           and a.attname in ('recherche', 'normalized_label') and not a.attisdropped
           and i.indclass[0] = classe and i.indisvalid and i.indisready and i.indislive) <> 2 then
      raise exception 'Deux index trigrammes valides requis sur les passions';
    end if;

    -- Trois caractères au moins pour exercer la branche utilisant % et non le retour anticipé.
    select jsonb_agg(jsonb_build_array(q.mot, r.id, r.score) order by q.mot, r.id, r.score)
      into mesure
      from (values ('Randonnée'), ('randonnee'), ('randonee'), ('jogging')) q(mot)
      left join lateral public.rechercher_passions(q.mot, 10) r on true;
    if passage = 1 then
      avant := mesure;
      indexes_avant := indexes_mesures;
      essai := public.commercial_empreinte('  PASSIO-test  ');
      if essai is distinct from encode(extensions.digest('passio-test', 'sha256'), 'hex') then
        raise exception 'Normalisation commerciale inattendue';
      end if;
      alter function public.commercial_empreinte(text) set search_path = '';
      if origine = 'public' then
        alter extension pg_trgm set schema extensions;
      end if;
    else
      if indexes_mesures is distinct from indexes_avant or mesure is distinct from avant then
        raise exception 'Écart sur les index ou sur le résultat des recherches';
      end if;
    end if;
  end loop;

  if not exists (select 1 from pg_extension where oid = ext and extnamespace = cible)
     or not exists (select 1 from pg_opclass where oid = classe and opcnamespace = cible)
     or not exists (select 1 from pg_operator where oid = operateur and oprnamespace = cible)
     or not exists (select 1 from pg_proc where oid = empreinte and 'search_path=""' = any(proconfig))
     or public.commercial_empreinte('  PASSIO-test  ') is distinct from essai then
    raise exception 'Échec du contrôle final de configuration ou de résultat';
  end if;
end;
$passio$;

-- Tableau de verdict pour appliquer-migration. Tout écart a déjà levé une exception.
select 'Empreinte commerciale avec chemin vide' as controle,
       case when exists (select 1 from pg_proc where oid = 'public.commercial_empreinte(text)'::regprocedure
                          and 'search_path=""' = any(proconfig)) then 'OK' else 'ECHEC' end as valeur
union all
select 'pg_trgm dans extensions',
       case when exists (select 1 from pg_extension where extname = 'pg_trgm'
                          and extnamespace = 'extensions'::regnamespace) then 'OK' else 'ECHEC' end;

commit;
