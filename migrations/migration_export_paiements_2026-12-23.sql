-- ═══════════════════════════════════════════════════════════════════════════
-- EXPORT DU COMPTE : LES PLACES PAYÉES, ET LE COMPTE STRIPE DE L'ORGANISATEUR (2026-12-23)
--
-- « Télécharger mes données » rend ce que la personne a fourni ou qui la concerne (RGPD, art. 15 et 20). La liste se
-- déduit de la PURGE du compte — et ces deux tables n'y sont pas : une place payée est une pièce comptable qui survit au
-- compte, et `paiement_comptes` part seule avec le profil. L'export les oubliait donc, en se disant complet.
--
-- Deux paires de plus, en fin de liste, dans `rencontres_prive.export_compte_socle`. La définition EN PLACE est relue et
-- complétée, jamais recopiée d'un fichier. Même liste que `tablesExport()` (_shared/export-compte.js).
--
-- Canal ③ d'ADR-012, la copie d'abord. REJOUABLE. RETOUR ARRIÈRE : rejouer la partie 8 de
-- migration_pages_pro_2026-12-17.sql (la même fonction, sans ces deux paires).
-- BANC : tests/sql/migration-export-paiements.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $m$
declare
  fonction regprocedure := to_regprocedure('rencontres_prive.export_compte_socle(text,integer,bigint)');
  derniere text := $$['profiles', 'id']$$;
  corps text;
begin
  if fonction is null or to_regclass('public.event_paiements') is null or to_regclass('public.paiement_comptes') is null then
    raise exception 'prerequis absent : export_compte_socle, event_paiements ou paiement_comptes';
  end if;
  corps := pg_get_functiondef(fonction);
  if position($$['event_paiements', 'user_id']$$ in corps) = 0 then
    if array_length(string_to_array(corps, derniere), 1) <> 2 then
      raise exception 'export_compte_socle : liste de tables inattendue, rien n''est modifié';
    end if;
    execute replace(corps, derniere, $$['event_paiements', 'user_id'],
    ['paiement_comptes', 'user_id'],
    $$ || derniere);
  end if;
end $m$;

do $v$
declare tables jsonb := rencontres_prive.export_compte_socle('personne') -> 'tables';
begin
  if not (tables ?& array['event_paiements.user_id', 'paiement_comptes.user_id', 'profiles.id']) then
    raise exception 'ECHEC : l''export ne rend pas les paiements';
  end if;
  if has_function_privilege('anon', 'rencontres_prive.export_compte_socle(text,integer,bigint)', 'EXECUTE')
     or has_function_privilege('authenticated', 'rencontres_prive.export_compte_socle(text,integer,bigint)', 'EXECUTE') then
    raise exception 'ECHEC : l''export est ouvert aux comptes';
  end if;
end $v$;

select 'export_paiements' as controle, 'OK' as verdict, 'l''export du compte rend les places payées et le compte Stripe d''organisateur' as detail;

commit;
