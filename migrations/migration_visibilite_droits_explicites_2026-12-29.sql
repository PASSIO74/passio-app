-- ═══════════════════════════════════════════════════════════════════════════
-- LES TROIS PRÉDICATS DE VISIBILITÉ NE S'EXÉCUTENT PLUS PAR DROIT UNIVERSEL
-- (2026-12-29 — action 02 de l'audit de sécurité)
--
-- `comment_target_visible(text)`, `post_is_visible(text)` et `post_masque(text)`
-- sont SECURITY DEFINER et portaient encore le droit d'exécution donné à PUBLIC :
-- tout rôle de la base, présent ou à venir, les appelait. Les rôles qui en ont
-- l'usage ont chacun leur droit NOMMÉ (`anon`, `authenticated`, `service_role`) ;
-- le droit universel n'ajoutait que les autres.
--
-- Un seul autre rôle évalue ces prédicats : `pg_read_all_data`. Il ne contourne
-- pas la RLS, et les policies de lecture de `post_comments`, `post_likes` et
-- `posts` valent pour tous les rôles (TO public). Il reçoit donc, AVANT le retrait,
-- un droit explicite sur `post_is_visible` (sans lui, ses lectures de
-- `post_comments` et `post_likes`, qui passent aujourd'hui, échoueraient en 42501)
-- et sur `post_masque`. ⚠️ Ce second droit ne rend PAS `posts` lisible sous ce
-- rôle : mesuré en production le 2026-12-29, cette lecture échoue déjà, avant
-- comme après, sur un autre prédicat (`abonne_accepte_non_bloque`). Il est donné
-- pour ne pas y ajouter un second refus, et pour porter les mêmes droits que la
-- copie de test. `comment_target_visible` n'est lue que par des policies réservées
-- à `anon` et `authenticated` : rien à lui donner.
--
-- ORIGINE : même retrait que la paire « préproduction seule » de Codex (PR #1614,
-- appliquée à la copie de test le 2026-12-29), avec les mêmes gardes — définition
-- relue à l'empreinte, donneur, dépendances — mais SANS cible écrite dans le
-- fichier ni lien au journal : celle-ci voyage par le trajet ordinaire de l'outil
-- (la copie d'abord, la production ensuite). Sur la copie, où le retrait est déjà
-- fait, elle ne change RIEN et son verdict est vert ; sur la production, elle
-- l'applique. Après elle, les deux bases portent les mêmes droits.
--
-- ELLE REFUSE DE PARTIR, sans rien changer, si : une des trois définitions n'est
-- pas celle relue ; un droit a été accordé par un autre rôle que le propriétaire
-- ou est transmissible ; les bénéficiaires ne sont ni l'état d'avant, ni l'état
-- d'après, ou le sont à moitié (une sur trois) ; une policy inconnue dépend d'un
-- des prédicats.
--
-- Canal ③ d'ADR-012 :
--   npm run migration:appliquer -- migrations/migration_visibilite_droits_explicites_2026-12-29.sql --projet <ref>
-- REJOUABLE. RETOUR ARRIÈRE : migration_visibilite_droits_explicites_retour_2026-12-29.sql
-- BANC : tests/sql/migration-visibilite-droits-explicites.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';
set local search_path = pg_catalog, pg_temp;

do $visibilite$
declare
  nommes constant oid[] := array['anon'::regrole::oid, 'authenticated'::regrole::oid, 'service_role'::regrole::oid];
  lecteur constant oid := 'pg_read_all_data'::regrole::oid;
  c record;
  presents oid[];
  attendus oid[];
  donneur_ok boolean;
  dependances integer;
  politiques integer;
  conformes boolean;
  universels integer;
  explicites integer;
  etape integer;
begin
  if not exists (select from pg_roles where oid = lecteur and not rolcanlogin and not rolsuper and not rolbypassrls) then
    raise exception 'visibilite_droits_explicites : pg_read_all_data n''est pas le rôle attendu';
  end if;
  -- Étape 0 : l'état trouvé (et le changement s'il y a lieu). Étape 1 : l'état laissé.
  for etape in 0..1 loop
    universels := 0;
    explicites := 0;
    for c in select * from (values
      ('public.comment_target_visible(text)'::regprocedure, 'cid', 2, 2, array['public.comment_likes'::regclass], false,
       'f6897e33044862c1b264512fc73fcae2ac6926e92fcec32bf1b7210725069ad4', 'search_path=public'),
      ('public.post_is_visible(text)'::regprocedure, 'pid', 6, 5, array['public.post_comments'::regclass, 'public.post_likes'::regclass], true,
       '305b03c1405dee962286ce6228da43432a49336a32847672c503e0f4aeef2dbb', 'search_path=public'),
      ('public.post_masque(text)'::regprocedure, 'p_id', 1, 1, array['public.posts'::regclass], true,
       'f963e89bf65f4eb17e0e35e9675a2ce9d651026ec20145e4cf40918d39d95de2', 'search_path=""')
    ) as cible(fonction, argument, liens, regles, tables, lecture, empreinte, chemin)
    loop
      -- La définition relue, à l'empreinte (fins de ligne neutralisées).
      if not exists (
        select from pg_proc p where p.oid = c.fonction and p.prokind = 'f' and p.prosecdef
          and p.provolatile = 's' and p.prorettype = 'boolean'::regtype and not p.proretset
          and p.proargnames = array[c.argument] and p.pronargdefaults = 0 and p.proconfig = array[c.chemin]
          and encode(sha256(convert_to(replace(p.prosrc, chr(13), ''), 'UTF8')), 'hex') = c.empreinte
      ) then
        raise exception 'visibilite_droits_explicites : % n''a pas la définition relue — relire avant de toucher à ses droits', c.fonction;
      end if;
      -- Les bénéficiaires hors propriétaire ; chaque droit donné par le propriétaire, non transmissible.
      select array_agg(a.grantee), bool_and(a.grantor = p.proowner and not a.is_grantable)
        into presents, donneur_ok
        from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where p.oid = c.fonction and a.grantee <> p.proowner and a.privilege_type = 'EXECUTE';
      if donneur_ok is not true then
        raise exception 'visibilite_droits_explicites : droits absents, transmissibles ou donnés par un autre rôle sur %', c.fonction;
      end if;
      attendus := case when c.lecture then array_append(nommes, lecteur) else nommes end;
      if cardinality(presents) = 4 and array_append(nommes, 0::oid) <@ presents then
        universels := universels + 1;       -- l'état d'avant : PUBLIC + les trois rôles nommés
      elsif cardinality(presents) = cardinality(attendus) and attendus <@ presents then
        explicites := explicites + 1;       -- l'état d'après
      else
        raise exception 'visibilite_droits_explicites : bénéficiaires inattendus sur %', c.fonction;
      end if;
      -- Seules les policies connues dépendent du prédicat (UPDATE de post_comments compte deux liens).
      select count(*), count(distinct r.oid),
             bool_and(r.polrelid = any(c.tables)
                      and r.polroles <@ array[0::oid, 'anon'::regrole::oid, 'authenticated'::regrole::oid])
        into dependances, politiques, conformes
        from pg_depend d join pg_policy r on d.classid = 'pg_policy'::regclass and r.oid = d.objid
       where d.refclassid = 'pg_proc'::regclass and d.refobjid = c.fonction;
      if exists (select from pg_depend d where d.refclassid = 'pg_proc'::regclass
                 and d.refobjid = c.fonction and d.classid <> 'pg_policy'::regclass)
         or dependances <> c.liens or politiques <> c.regles or conformes is not true then
        raise exception 'visibilite_droits_explicites : dépendances inattendues pour %', c.fonction;
      end if;
    end loop;
    if etape = 0 then
      if not (universels = 3 or explicites = 3) then
        raise exception 'visibilite_droits_explicites : état à moitié fait (% universels, % explicites) — rien n''est changé', universels, explicites;
      end if;
      if universels = 3 then
        grant execute on function public.post_is_visible(text), public.post_masque(text) to pg_read_all_data;
        revoke execute on function public.comment_target_visible(text), public.post_is_visible(text), public.post_masque(text) from public;
      end if;
    elsif explicites <> 3 then
      raise exception 'visibilite_droits_explicites : l''état laissé n''est pas celui attendu — transaction annulée';
    end if;
  end loop;
end
$visibilite$;

-- VERDICT : l'état EN BASE après le bloc, relu sans rien supposer de ce qu'il a fait.
with f(fonction, lecture) as (values
  ('public.comment_target_visible(text)'::regprocedure, false),
  ('public.post_is_visible(text)'::regprocedure, true),
  ('public.post_masque(text)'::regprocedure, true)
), d as (
  select f.fonction, f.lecture,
         exists (select from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as universel,
         has_function_privilege('anon', p.oid, 'EXECUTE')
           and has_function_privilege('authenticated', p.oid, 'EXECUTE')
           and has_function_privilege('service_role', p.oid, 'EXECUTE') as roles_nommes,
         has_function_privilege('pg_read_all_data', p.oid, 'EXECUTE') as lecteur,
         exists (select from aclexplode(p.proacl) a where a.grantee = 'pg_read_all_data'::regrole
                   and a.privilege_type = 'EXECUTE' and not a.is_grantable) as lecteur_nomme,
         (select count(*) from aclexplode(p.proacl) a where a.grantee <> p.proowner and a.privilege_type = 'EXECUTE') as beneficiaires
    from f join pg_proc p on p.oid = f.fonction
)
select 'PUBLIC n''exécute plus aucun des trois prédicats' as controle,
       case when (select count(*) = 3 and not bool_or(universel) from d) then 'OK' else 'ECHEC' end as valeur
union all
select 'anon, authenticated et service_role exécutent toujours les trois',
       case when (select count(*) = 3 and bool_and(roles_nommes) from d) then 'OK' else 'ECHEC' end
union all
select 'pg_read_all_data exécute post_is_visible et post_masque, par un droit à son nom',
       case when (select count(*) = 2 and bool_and(lecteur and lecteur_nomme) from d where lecture) then 'OK' else 'ECHEC' end
union all
select 'pg_read_all_data n''exécute pas comment_target_visible',
       case when (select count(*) = 1 and not bool_or(lecteur or lecteur_nomme) from d where not lecture) then 'OK' else 'ECHEC' end
union all
select 'aucun autre bénéficiaire (3, 4 et 4 droits)',
       case when (select count(*) = 3 and bool_and(beneficiaires = case when lecture then 4 else 3 end) from d) then 'OK' else 'ECHEC' end;

commit;
