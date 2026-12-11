-- ═══════════════════════════════════════════════════════════════════════════
-- REPARTAGE D'UNE PUBLICATION D'UN COMPTE PRIVÉ — LU PAR SES SEULS ABONNÉS
-- (2026-12-11)
--
-- `npm run migration:appliquer -- migrations/migration_repartage_compte_prive_2026-12-11.sql --projet <ref>`
-- (canal ③ d'ADR-012). UNE transaction, REJOUABLE. Le verdict LÈVE si une
-- seule ligne est en ECHEC. AUCUN PRÉREQUIS CLIENT : le client du même jour
-- retire déjà de son fil un repartage dont il ne reçoit pas l'original, et
-- l'ancien client ne fait que recevoir moins de lignes.
--
-- LE DÉFAUT (capture envoyée par Benjamin le 2026-12-11) : dans le fil d'un
-- compte, « Ben - fondateur a partagé » suivi d'une carte vide « Publication
-- indisponible ». Ben avait republié la photo d'un compte PRIVÉ. La RLS cache
-- bien l'ORIGINAL aux non-abonnés, mais pas le REPARTAGE : il part à tous ceux
-- qui lisent Ben, visiteurs compris, avec dans `shared_data` la légende et le
-- pseudo de l'original recopiés au moment du partage (`sharePostInFeed`,
-- app-03). L'écran les cachait ; l'API les servait.
--
-- LE REMÈDE (décision de Benjamin : « il ne faut même pas afficher dans le fil
-- le post pour les gens qui ne suivent pas la personne ») : un repartage d'une
-- publication d'un compte privé se lit aux conditions de cet original. Les
-- deux portes que la RLS de `posts` et `post_is_visible` appliquent DÉJÀ aux
-- repartages (blocage, activité privée) prennent une règle de plus :
--   · `publication_masquee_pour_moi` (connecté) : l'original est d'un compte
--     PRIVÉ dont l'appelant n'est ni l'auteur ni un abonné accepté non bloqué ;
--   · `publication_privee_pour_visiteur` (sans compte) : l'original est d'un
--     compte PRIVÉ.
-- Par elles, la règle vaut pour la publication, ses commentaires, ses
-- « j'aime », ses réactions, ses compteurs (`fil_compteurs`,
-- `interactions_cibles`) et son canal temps réel (`fil_temps_reel_visible`).
-- L'auteur du repartage le lit toujours (`author_id = auth.uid()` en tête des
-- policies), l'auteur de l'original aussi. Un compte qui DEVIENT privé après
-- coup : même règle, évaluée à chaque lecture. Republier reste possible : le
-- repartage n'atteint que des personnes qui voient déjà l'original.
--
-- RESTES ASSUMÉS : appelées seules en RPC, les deux fonctions disent, pour un
-- identifiant qu'on connaît déjà, que c'est un repartage d'un compte privé
-- qu'on ne suit pas — ni l'auteur, ni le contenu (elles disaient déjà le
-- blocage). Un repartage de repartage n'est jugé qu'au premier niveau, comme
-- le blocage (aucun en base le 2026-12-11). L'original MASQUÉ par la modération
-- n'entre pas dans cette règle (le client du même jour retire le repartage).
--
-- Banc : `tests/sql/migration-repartage-compte-prive.test.sh` (fixture des
-- définitions de production : `tests/sql/fixtures/repartage-compte-prive-prod-2026-12-11.sql`).
--
-- RETOUR ARRIÈRE (éditeur SQL) — GARDÉ (il refuse si l'état en place n'est
-- pas celui que cette migration écrit), rend les définitions de production du
-- 2026-12-11, octet pour octet :
--| begin;
--| set local lock_timeout = '3s';
--| set local statement_timeout = '30s';
--| do $retour$
--| begin
--|   if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.publication_masquee_pour_moi(text)'::regprocedure) <> '425243545b597accb9fa5d25633a4ab9'
--|      or (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.publication_privee_pour_visiteur(text)'::regprocedure) <> '61a08f8c097ceb81c29490a2a26075bf' then
--|     raise exception 'retour arrière refusé : l''état en place n''est pas celui qu''écrit migration_repartage_compte_prive_2026-12-11.sql';
--|   end if;
--| end
--| $retour$;
--| create or replace function public.publication_masquee_pour_moi(p_post_id text)
--| returns boolean
--| language sql stable security definer set search_path to ''
--| as $function$
--|   select (select auth.uid()) is not null and p_post_id is not null and exists (
--|     select 1 from public.posts p
--|      where p.id = p_post_id
--|        and p.author_id is distinct from (select auth.uid())::text
--|        and (
--|          public.is_blocked_with(p.author_id)
--|          or (p.event_id is not null and public.activite_masquee_pour_moi(p.event_id))
--|          or (p.shared_data is not null and public.activite_masquee_pour_moi(public.activite_de_partage(p.shared_data)))
--|          or (p.shared_from_post_id is not null and exists (
--|                select 1 from public.posts c
--|                 where c.id = p.shared_from_post_id
--|                   and c.author_id is distinct from (select auth.uid())::text
--|                   and (
--|                     public.is_blocked_with(c.author_id)
--|                     or (c.event_id is not null and public.activite_masquee_pour_moi(c.event_id))
--|                     or (c.shared_data is not null and public.activite_masquee_pour_moi(public.activite_de_partage(c.shared_data)))
--|                   )))
--|        )
--|   )
--| $function$;
--| comment on function public.publication_masquee_pour_moi(text) is
--|   'La publication (son auteur, l''activité qu''elle porte, ou la publication qu''elle cite) est-elle en blocage avec l''appelant ? FAUX sans compte et pour son auteur. Ne dit rien que post_auteur_bloque / is_blocked_with ne disent déjà (BLOC-ACT bis, 2026-11-22).';
--| create or replace function public.publication_privee_pour_visiteur(p_post_id text)
--| returns boolean
--| language sql stable security definer set search_path to ''
--| as $function$
--|   select p_post_id is not null and exists (
--|     select 1 from public.posts p
--|      where p.id = p_post_id
--|        and (
--|          exists (select 1 from public.events e
--|                   where e.visibilite = 'privee'
--|                     and e.id in (p.event_id, public.activite_de_partage(p.shared_data)))
--|          or (p.shared_from_post_id is not null and exists (
--|                select 1 from public.posts c join public.events e
--|                  on e.visibilite = 'privee' and e.id in (c.event_id, public.activite_de_partage(c.shared_data))
--|                 where c.id = p.shared_from_post_id))
--|        )
--|   )
--| $function$;
--| comment on function public.publication_privee_pour_visiteur(text) is null;
--| commit;
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- ── Garde : les définitions remplacées sont celles lues en production le
-- 2026-12-11 (empreinte md5 de `prosrc`, CR retirés), ou celles qu'écrit cette
-- migration (rejeu). Tout autre état est une évolution qu'on écraserait.
do $garde$
begin
  if to_regprocedure('public.publication_masquee_pour_moi(text)') is null
     or to_regprocedure('public.publication_privee_pour_visiteur(text)') is null
     or to_regprocedure('public.abonne_accepte_non_bloque(text)') is null then
    raise exception 'repartage_compte_prive : une fonction attendue manque (publication_masquee_pour_moi, publication_privee_pour_visiteur ou abonne_accepte_non_bloque) — relire la production';
  end if;
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.publication_masquee_pour_moi(text)'::regprocedure)
       not in ('f38e08ced4130449c721daccf89f6d8c', '425243545b597accb9fa5d25633a4ab9') then
    raise exception 'repartage_compte_prive : publication_masquee_pour_moi n''a pas la définition attendue — relire la production avant de la remplacer';
  end if;
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.publication_privee_pour_visiteur(text)'::regprocedure)
       not in ('e143fcb3e4a74a6975b0378289dd1d59', '61a08f8c097ceb81c29490a2a26075bf') then
    raise exception 'repartage_compte_prive : publication_privee_pour_visiteur n''a pas la définition attendue — relire la production avant de la remplacer';
  end if;
end
$garde$;

-- ── Connecté : la définition de production, une règle de plus (dernière ligne du bloc cité).
create or replace function public.publication_masquee_pour_moi(p_post_id text)
returns boolean
language sql stable security definer set search_path to ''
as $function$
  select (select auth.uid()) is not null and p_post_id is not null and exists (
    select 1 from public.posts p
     where p.id = p_post_id
       and p.author_id is distinct from (select auth.uid())::text
       and (
         public.is_blocked_with(p.author_id)
         or (p.event_id is not null and public.activite_masquee_pour_moi(p.event_id))
         or (p.shared_data is not null and public.activite_masquee_pour_moi(public.activite_de_partage(p.shared_data)))
         or (p.shared_from_post_id is not null and exists (
               select 1 from public.posts c
                where c.id = p.shared_from_post_id
                  and c.author_id is distinct from (select auth.uid())::text
                  and (
                    public.is_blocked_with(c.author_id)
                    or (c.event_id is not null and public.activite_masquee_pour_moi(c.event_id))
                    or (c.shared_data is not null and public.activite_masquee_pour_moi(public.activite_de_partage(c.shared_data)))
                    -- Original d'un compte PRIVÉ : seuls ses abonnés acceptés lisent le repartage (2026-12-11).
                    or (exists (select 1 from public.profiles pr where pr.id = c.author_id and pr.is_private)
                        and not public.abonne_accepte_non_bloque(c.author_id))
                  )))
       )
  )
$function$;

comment on function public.publication_masquee_pour_moi(text) is
  'La publication (son auteur, l''activité qu''elle porte, ou la publication qu''elle cite) est-elle masquée pour l''appelant : blocage, activité privée fermée, ou repartage d''une publication d''un compte PRIVÉ dont il n''est pas un abonné accepté (2026-12-11) ? FAUX sans compte et pour son auteur.';

revoke execute on function public.publication_masquee_pour_moi(text) from public, anon;
grant execute on function public.publication_masquee_pour_moi(text) to authenticated, service_role;

-- ── Sans compte : la définition de production, une règle de plus (dernier bloc).
create or replace function public.publication_privee_pour_visiteur(p_post_id text)
returns boolean
language sql stable security definer set search_path to ''
as $function$
  select p_post_id is not null and exists (
    select 1 from public.posts p
     where p.id = p_post_id
       and (
         exists (select 1 from public.events e
                  where e.visibilite = 'privee'
                    and e.id in (p.event_id, public.activite_de_partage(p.shared_data)))
         or (p.shared_from_post_id is not null and exists (
               select 1 from public.posts c join public.events e
                 on e.visibilite = 'privee' and e.id in (c.event_id, public.activite_de_partage(c.shared_data))
                where c.id = p.shared_from_post_id))
         -- Repartage d'une publication d'un compte PRIVÉ : jamais sans compte (2026-12-11).
         or (p.shared_from_post_id is not null and exists (
               select 1 from public.posts c join public.profiles pr
                 on pr.id = c.author_id and pr.is_private
                where c.id = p.shared_from_post_id))
       )
  )
$function$;

comment on function public.publication_privee_pour_visiteur(text) is
  'Sans compte, la publication est-elle hors de portée : elle porte ou cite une activité PRIVÉE (2026-11-27), ou elle republie une publication d''un compte PRIVÉ (2026-12-11) ?';

revoke all on function public.publication_privee_pour_visiteur(text) from public;
grant execute on function public.publication_privee_pour_visiteur(text) to anon, authenticated, service_role;

-- ── VERDICT ─────────────────────────────────────────────────────────────────
create temp table _verdict_repartage_compte_prive on commit drop as
select * from (values
  (1, '① publication_masquee_pour_moi : le repartage d''un compte privé se lit par ses seuls abonnés acceptés',
     pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%where pr.id = c.author_id and pr.is_private)%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%and not public.abonne_accepte_non_bloque(c.author_id))%'),
  (2, '② publication_masquee_pour_moi : blocage et activités inchangés, FAUX sans compte et pour l''auteur',
     pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%(select auth.uid()) is not null and p_post_id is not null%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%p.author_id is distinct from (select auth.uid())::text%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%c.author_id is distinct from (select auth.uid())::text%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%public.is_blocked_with(p.author_id)%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%public.is_blocked_with(c.author_id)%'
     and pg_get_functiondef('public.publication_masquee_pour_moi(text)'::regprocedure) like '%public.activite_masquee_pour_moi(public.activite_de_partage(c.shared_data))%'),
  (3, '③ publication_masquee_pour_moi : SECURITY DEFINER, search_path vide ; authenticated oui, anon non',
     exists (select 1 from pg_proc where oid = 'public.publication_masquee_pour_moi(text)'::regprocedure
              and prosecdef and proconfig @> array['search_path=""'])
     and has_function_privilege('authenticated', 'public.publication_masquee_pour_moi(text)', 'EXECUTE')
     and not has_function_privilege('anon', 'public.publication_masquee_pour_moi(text)', 'EXECUTE')),
  (4, '④ publication_privee_pour_visiteur : un visiteur ne lit aucun repartage d''un compte privé',
     pg_get_functiondef('public.publication_privee_pour_visiteur(text)'::regprocedure) like '%join public.profiles pr%on pr.id = c.author_id and pr.is_private%'),
  (5, '⑤ publication_privee_pour_visiteur : activités privées inchangées',
     pg_get_functiondef('public.publication_privee_pour_visiteur(text)'::regprocedure) like '%e.id in (p.event_id, public.activite_de_partage(p.shared_data))%'
     and pg_get_functiondef('public.publication_privee_pour_visiteur(text)'::regprocedure) like '%e.id in (c.event_id, public.activite_de_partage(c.shared_data))%'),
  (6, '⑥ publication_privee_pour_visiteur : SECURITY DEFINER, search_path vide ; anon oui',
     exists (select 1 from pg_proc where oid = 'public.publication_privee_pour_visiteur(text)'::regprocedure
              and prosecdef and proconfig @> array['search_path=""'])
     and has_function_privilege('anon', 'public.publication_privee_pour_visiteur(text)', 'EXECUTE')),
  (7, '⑦ posts et post_is_visible appellent toujours les deux portes',
     exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts'
              and policyname = 'posts_lecture_hors_blocage' and permissive = 'RESTRICTIVE'
              and qual like '%publication_masquee_pour_moi(id)%')
     and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts'
              and policyname = 'posts_privee_lecture_anon' and permissive = 'RESTRICTIVE'
              and qual like '%publication_privee_pour_visiteur(id)%')
     and pg_get_functiondef('public.post_is_visible(text)'::regprocedure) like '%and not public.publication_masquee_pour_moi(p.id)%'
     and pg_get_functiondef('public.post_is_visible(text)'::regprocedure) like '%public.publication_privee_pour_visiteur(p.id)%'),
  (8, '⑧ sans compte, publication_masquee_pour_moi rend FAUX',
     not public.publication_masquee_pour_moi(coalesce((select id from public.posts where shared_from_post_id is not null limit 1), 'x')))
) as v(n, controle, ok_bool);

alter table _verdict_repartage_compte_prive add column verdict text;
update _verdict_repartage_compte_prive set verdict = case when ok_bool then 'OK' else 'ECHEC' end;
select n, controle, verdict from _verdict_repartage_compte_prive order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_repartage_compte_prive where verdict <> 'OK') then
    raise exception 'repartage_compte_prive : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_repartage_compte_prive where verdict <> 'OK');
  end if;
end
$verdict$;

commit;
