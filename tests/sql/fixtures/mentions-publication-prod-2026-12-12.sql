-- ═══════════════════════════════════════════════════════════════════════════
-- DÉFINITIONS DE PRODUCTION lues le 2026-12-12 (pg_get_functiondef, canal ①),
-- pour le banc tests/sql/migration-mentions-publication.test.sh. Empreintes
-- (md5 de `prosrc`, CR retirés) vérifiées par le banc :
--   notifier_mentions(text, text, text[])     e25e1d910ffc058ebeb19aa7a69330f6
--   is_blocked_with(text)                     25b7ca8e81031951cb241316f7cfdd64
--   post_masque(text)                         be243eac44c940255ffe18e77c37162f
--   activite_de_partage(text)                 d170b6d880e77cc5882d43c491240a3d
--   activite_masquee_pour_moi(text)           02a2d18279a547ca6fee389b57ffdf35
--   activite_privee_fermee_pour_moi(text)     da1c6bec324db6ea577f463505e630e1
--   notifications_origine()                   883171b001c35710c95436285b376e1d
--   organise_activite(text)                   144cba40ebaa14f326ca8193530840b6
--   vient_a_activite(text)                    0b469ca7a65b756b61ddb5f5ff2c295d
--   participation_validee(text, text)         40a45085b3af82a9f5aae9155e8ef6dc
--   rencontres_prive.bloque(text, text)       52e65ee14d31883c87ed21c525dca0ba
-- Recopiées à l'octet : ne pas les reformater.
-- ═══════════════════════════════════════════════════════════════════════════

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

CREATE OR REPLACE FUNCTION public.notifications_origine()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.origine := case when current_setting('passio.notification_serveur', true) = '1' then 'serveur' else 'client' end;
  if new.origine = 'client' and auth.uid() is not null then
    new.push_le := null;
    -- Le plafond de `trg_rate_limit` est par émetteur : une cible se noie sous 60 lignes par minute.
    if (select count(*) from public.notifications n
         where n.from_id = new.from_id and n.user_id = new.user_id
           and n.created_at > now() - interval '1 minute') >= 10 then
      raise exception 'rate limit: max 10 notifications/minute vers un même compte' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.notifier_mentions(p_genre text, p_ref_id text, p_mentionnes text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  moi        text := (auth.uid())::text;
  nom        text;
  contexte   text;
  cible      text;
  ids        text[];
  notifiees  integer := 0;
  ident      text;
begin
  if moi is null then raise exception 'notifier_mentions : session requise' using errcode = '42501'; end if;
  if p_genre not in ('commentaire', 'message') then raise exception 'notifier_mentions : genre inconnu' using errcode = '22023'; end if;
  if p_ref_id is null or p_ref_id = '' then raise exception 'notifier_mentions : référence requise' using errcode = '22023'; end if;
  ids := array(select distinct x from unnest(coalesce(p_mentionnes, '{}')) x where x is not null and x <> moi);
  if coalesce(array_length(ids, 1), 0) > 20 then raise exception 'notifier_mentions : au plus 20 mentions' using errcode = '22023'; end if;

  -- L'ÉVÉNEMENT MÉTIER : un commentaire / un message RÉCENT de l'appelant, ici.
  if p_genre = 'commentaire' then
    if not exists (select 1 from public.post_comments c where c.post_id = p_ref_id and c.author_id = moi and c.created_at > now() - interval '10 minutes') then
      raise exception 'notifier_mentions : aucun commentaire récent de l''appelant sur cette publication' using errcode = 'P0002';
    end if;
    contexte := 'un commentaire';
  else
    if not exists (select 1 from public.conv_messages m where m.conv_id = p_ref_id and m.from_id = moi and m.created_at > now() - interval '10 minutes') then
      raise exception 'notifier_mentions : aucun message récent de l''appelant dans cette conversation' using errcode = 'P0002';
    end if;
    select case when c.is_group then '« ' || coalesce(nullif(btrim(c.group_name), ''), 'un groupe') || ' »' else 'une conversation' end
      into contexte from public.conversations c where c.id = p_ref_id;
    contexte := coalesce(contexte, 'une conversation');
  end if;

  select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
  perform set_config('passio.notification_serveur', '1', true);

  foreach cible in array ids loop
    -- AUTORISÉ ? compte existant, non bloqué (dans les deux sens), membre pour un message.
    if not exists (select 1 from public.profiles p where p.id = cible) then continue; end if;
    if public.is_blocked_with(cible) then continue; end if;
    if p_genre = 'commentaire' and not exists (
         select 1 from public.post_comments c join public.profiles p on p.id = cible
          where c.post_id = p_ref_id and c.author_id = moi
            and c.created_at > now() - interval '10 minutes'
            and position('@' || lower(btrim(p.username)) in lower(c.content)) > 0) then
      continue;
    end if;
    if p_genre = 'message' and not exists (select 1 from public.conv_members cm where cm.conv_id = p_ref_id and cm.user_id = cible) then continue; end if;
    ident := 'n_m_' || left(md5(p_genre || '|' || p_ref_id || '|' || moi || '|' || cible), 20);
    -- ⚠️ ON CONFLICT GARDÉ PAR DESTINATAIRE (sixième contre-revue, 16/09) : la
    -- mise à jour ne touche la ligne existante QUE si c'est bien la mention de
    -- CE destinataire par CET émetteur. Une ligne préexistante sous cet
    -- identifiant qui appartient à quelqu'un d'autre (squat, collision) n'est
    -- ni réécrite ni comptée : on écrit alors la mention sous un identifiant
    -- neuf, pour que la personne mentionnée la reçoive quand même.
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values (ident, cible, 'mention', moi, p_ref_id, coalesce(nom, 'Quelqu''un') || ' t''a mentionné dans ' || contexte, false, now())
    on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
      where public.notifications.user_id = excluded.user_id and public.notifications.from_id = excluded.from_id and public.notifications.kind = 'mention';
    if not found then
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
      values ('n_m_' || left(md5(ident || '|' || clock_timestamp()::text || '|' || random()::text), 20), cible, 'mention', moi, p_ref_id,
              coalesce(nom, 'Quelqu''un') || ' t''a mentionné dans ' || contexte, false, now());
    end if;
    notifiees := notifiees + 1;
  end loop;
  -- Un COMPTE, jamais la liste : dire qui a été écarté révélerait un blocage.
  return jsonb_build_object('demandees', coalesce(array_length(ids, 1), 0), 'notifiees', notifiees);
end $function$;

CREATE OR REPLACE FUNCTION public.organise_activite(p_event_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (e.author_id = (select auth.uid())::text
        or e.organizer_id = (select auth.uid())::text
        or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
            and e.co_organizers ? (select auth.uid())::text))
  );
$function$;

CREATE OR REPLACE FUNCTION public.participation_validee(p_event_id text, p_user_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and p_event_id is not null and p_user_id is not null
    -- L'appelant a déjà droit à la liste : lui-même, l'organisation, ou un
    -- participant validé. Sinon FAUX — jamais un oracle.
    and (p_user_id = auth.uid()::text
         or public.organise_activite(p_event_id)
         or public.vient_a_activite(p_event_id))
    -- Le blocage entre comptes (contre-revue du 2026-12-01, P1) : sans lui, un
    -- validé apprenait que la personne qui l'a bloqué VIENDRA — ce que la
    -- policy et `amis_qui_y_vont` cachent. FAUX pour soi-même.
    and not public.is_blocked_with(p_user_id)
    -- Un blocage avec l'organisation retire de la rencontre (comme
    -- `vient_a_activite`), même si l'accord n'a pas encore été défait.
    and not rencontres_prive.bloque(p_event_id, p_user_id)
    and (exists (select 1 from rencontres_prive.accords v
                  where v.event_id = p_event_id and v.user_id = p_user_id)
         or exists (select 1 from public.events e
                     where e.id = p_event_id
                       and (e.author_id = p_user_id or e.organizer_id = p_user_id
                            or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
                                and e.co_organizers ? p_user_id))))
$function$;

CREATE OR REPLACE FUNCTION public.vient_a_activite(p_event_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and not rencontres_prive.bloque(p_event_id, auth.uid()::text)
    and exists(select 1 from public.event_attendees a
      join rencontres_prive.accords v using(event_id,user_id)
      join public.events e on e.id = a.event_id
      where a.event_id = p_event_id and a.user_id = auth.uid()::text
        and a.rsvp = 'going' and e.status = 'active')
$function$;

CREATE OR REPLACE FUNCTION rencontres_prive.bloque(p_event text, p_user text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.events e join public.blocks b
    on (b.blocker_id = p_user and (b.blocked_id = e.author_id or b.blocked_id = e.organizer_id))
    or (b.blocked_id = p_user and (b.blocker_id = e.author_id or b.blocker_id = e.organizer_id))
    where e.id = p_event)
$function$;
