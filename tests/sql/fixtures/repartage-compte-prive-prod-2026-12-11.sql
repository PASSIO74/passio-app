-- ═══════════════════════════════════════════════════════════════════════════
-- FIXTURE — définitions de PRODUCTION mesurées le 2026-12-11 (canal ①,
-- `pg_get_functiondef` + droits EXECUTE), recopiées à l'octet. Le banc
-- `tests/sql/migration-repartage-compte-prive.test.sh` vérifie l'empreinte
-- md5 de `prosrc` (sans CR) des trois portes contre celle de la production :
--   publication_masquee_pour_moi      f38e08ced4130449c721daccf89f6d8c
--   publication_privee_pour_visiteur  e143fcb3e4a74a6975b0378289dd1d59
--   post_is_visible                   e11c546d027e91a98519e646244b3085
-- Ordre alphabétique : se charge avec `check_function_bodies = off`.
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.abonne_accepte_non_bloque(_auteur text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when auth.uid() is null or _auteur is null then false
    else exists (
      select 1 from public.follows f
      where f.follower_id = (auth.uid())::text
        and f.following_id = _auteur
        and f.status = 'accepted'
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = _auteur and b.blocked_id = (auth.uid())::text)
         or (b.blocker_id = (auth.uid())::text and b.blocked_id = _auteur)
    )
  end
$function$;

CREATE OR REPLACE FUNCTION public.activite_de_partage(p_shared_data text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  select case
    when p_shared_data is null or p_shared_data !~ '"kind"\s*:\s*"event"' then null
    else substring(p_shared_data from '"id"\s*:\s*"([^"\\]{1,200})"')
  end
$function$;

CREATE OR REPLACE FUNCTION public.activite_masquee_pour_moi(p_event_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_event_id is not null and (
    exists (
      select 1 from public.events e
       where e.id = p_event_id
         and e.author_id is distinct from (select auth.uid())::text
         and e.organizer_id is distinct from (select auth.uid())::text
         and (public.is_blocked_with(e.author_id)
              or (e.organizer_id is not null and e.organizer_id is distinct from e.author_id
                  and public.is_blocked_with(e.organizer_id)))
    )
    or public.activite_privee_fermee_pour_moi(p_event_id)
  )
$function$;

CREATE OR REPLACE FUNCTION public.activite_privee_fermee_pour_moi(p_event_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_event_id is not null and exists (
    select 1 from public.events e
     where e.id = p_event_id
       and e.visibilite = 'privee'
       and not coalesce((select auth.uid()) is not null and (
             e.author_id = (select auth.uid())::text
          or e.organizer_id = (select auth.uid())::text
          or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
              and e.co_organizers ? (select auth.uid())::text)
          or exists (select 1 from public.event_invites i
                      where i.event_id = e.id and i.user_id = (select auth.uid())::text)
          or exists (select 1 from public.event_attendees a
                      where a.event_id = e.id and a.user_id = (select auth.uid())::text)
       ), false)
  )
$function$;

CREATE OR REPLACE FUNCTION public.est_identifiant_exemple(_id text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  -- Le contenu de DÉMONSTRATION que le client fabrique et qu'aucune table ne porte :
  -- `buildSeed()` (app-01) et `getSeedReelPostsWithComments()` (app-05). Publications
  -- p<n>, pm|pp|pv<n>, pn_<thème>_<n>, pac_<thème>, p_ev_<thème>, p_ev<n>_e<n> ;
  -- bobines reel_seed_<thème>_<n> ; activités e<n>. Liste FERMÉE et ancrée :
  -- tests/unit/identifiants-exemple.test.mjs la confronte à buildSeed() et aux
  -- générateurs du contenu réel. Un exemple nouveau qui n'y entre pas a ses
  -- commentaires lisibles par leur seul auteur — le test le dit avant la mise en ligne.
  select coalesce(_id ~ '^(p[0-9]+|p[mpv][0-9]+|pn_[a-z0-9]+_[0-9]+|pac_[a-z]+|p_ev_[a-z]+|p_ev[0-9]+_e[0-9]+|reel_seed_[a-z0-9_]+|e[0-9]+)$', false)
$function$;

CREATE OR REPLACE FUNCTION public.is_blocked_with(_other text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR _other IS NULL
      OR _other = (auth.uid())::text
      THEN FALSE
    ELSE EXISTS (
      SELECT 1
        FROM public.blocks b
       WHERE (b.blocker_id = (auth.uid())::text AND b.blocked_id = _other)
          OR (b.blocker_id = _other AND b.blocked_id = (auth.uid())::text)
    )
  END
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

CREATE OR REPLACE FUNCTION public.publication_masquee_pour_moi(p_post_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                  )))
       )
  )
$function$;

CREATE OR REPLACE FUNCTION public.publication_privee_pour_visiteur(p_post_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
       )
  )
$function$;

-- Droits EXECUTE de production (mesurés le 2026-12-11).
revoke all on all functions in schema public from public;
grant execute on function public.abonne_accepte_non_bloque(text) to anon, authenticated, service_role;
grant execute on function public.activite_de_partage(text) to authenticated, service_role;
grant execute on function public.activite_masquee_pour_moi(text) to authenticated, service_role;
grant execute on function public.activite_privee_fermee_pour_moi(text) to authenticated, service_role;
grant execute on function public.est_identifiant_exemple(text) to service_role;
grant execute on function public.is_blocked_with(text) to authenticated, service_role;
grant execute on function public.post_is_visible(text) to anon, authenticated, service_role;
grant execute on function public.post_masque(text) to anon, authenticated, service_role;
grant execute on function public.publication_masquee_pour_moi(text) to authenticated, service_role;
grant execute on function public.publication_privee_pour_visiteur(text) to anon, authenticated, service_role;
