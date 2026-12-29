-- ═══════════════════════════════════════════════════════════════════════════
-- FIXTURE — les trois prédicats de visibilité, définitions de PRODUCTION
-- relevées le 2026-12-29 par le canal ① (`pg_get_functiondef`), à l'octet.
-- Empreintes SHA-256 du corps (fins de ligne neutralisées), celles que la
-- migration exige :
--   comment_target_visible(text)  f6897e33044862c1b264512fc73fcae2ac6926e92fcec32bf1b7210725069ad4
--   post_is_visible(text)         305b03c1405dee962286ce6228da43432a49336a32847672c503e0f4aeef2dbb
--   post_masque(text)             f963e89bf65f4eb17e0e35e9675a2ce9d651026ec20145e4cf40918d39d95de2
-- À charger avec `set check_function_bodies = off` (comme pg_dump).
-- NE PAS REFORMATER : un espace changé change l'empreinte, et le banc le dit.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.comment_target_visible(cid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- La CIBLE seule, pour une interaction sans fil (`post_id` nul : aucune ligne aujourd'hui,
  -- le client le pose toujours). Avec un fil, comment_target_visible(cid, pid) décide.
  select case
    when cid is null then false
    when exists (select 1 from posts where id = cid)
      then public.post_is_visible(cid)
    when exists (select 1 from post_comments where id = cid)
      then public.post_is_visible((select post_id from post_comments where id = cid limit 1))
    -- Un commentaire d'activité : public, sauf pour un compte en blocage avec l'activité (BLOC-ACT, 2026-11-22).
    when exists (select 1 from event_comments where id = cid)
      then not public.activite_masquee_pour_moi((select event_id from event_comments where id = cid limit 1))
    -- Un exemple reste public ; une cible supprimée ou inconnue, personne (R31 : rendait VRAI).
    else public.est_identifiant_exemple(cid)
  end
$function$;

CREATE OR REPLACE FUNCTION public.post_is_visible(pid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when pid is null then false
    -- Pas de ligne posts : PUBLIC seulement pour un identifiant d'EXEMPLE (le contenu de
    -- démonstration du client n'est dans aucune table). Une publication SUPPRIMÉE, ou un
    -- identifiant inconnu, n'est visible par personne (R31, 2026-11-04 : rendait VRAI).
    when not exists (select 1 from posts where id = pid) then public.est_identifiant_exemple(pid)
    else exists (
      select 1 from posts p
      where p.id = pid and (
        p.author_id = (select auth.uid())::text
        -- Même règle que la policy restrictive de `posts` : masquée, une publication ne se lit plus
        -- par ses commentaires ni par ses « j'aime », sauf pour son auteur.
        or (not public.post_masque(p.id) and (
              not exists (select 1 from profiles pr where pr.id = p.author_id and pr.is_private)
              or public.abonne_accepte_non_bloque(p.author_id))
            -- Ni en blocage avec moi, ni portant ou citant ce qui l'est (BLOC-ACT bis, 2026-11-22).
            and not public.publication_masquee_pour_moi(p.id)
            -- Sans compte : ni portant ni citant une activité PRIVÉE (2026-11-27).
            and not ((select auth.uid()) is null and public.publication_privee_pour_visiteur(p.id)))
      )
    )
  end
$function$;

CREATE OR REPLACE FUNCTION public.post_masque(p_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.contenus_masques m
     where m.target_type = 'post' and m.target_id = p_id
       and m.decision is distinct from 'retabli'
  );
$function$;
