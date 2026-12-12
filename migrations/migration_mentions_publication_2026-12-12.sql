-- ═══════════════════════════════════════════════════════════════════════════
-- MENTIONS @ DANS LES PUBLICATIONS — `notifier_mentions` apprend le genre
-- 'publication' (2026-12-12)
--
-- `node scripts/appliquer-migration.mjs migrations/migration_mentions_publication_2026-12-12.sql --projet <ref>`
-- (canal ③ d'ADR-012). UNE transaction, REJOUABLE. Le verdict LÈVE si une
-- seule ligne est en ECHEC. AUCUN PRÉREQUIS CLIENT : le client d'avant
-- n'appelle jamais le genre 'publication' ; le client du même jour l'appelle,
-- et tant que cette migration n'est pas appliquée il reçoit « genre inconnu »
-- (22023), le trace (`mentions_serveur_refus`) et n'écrit rien d'autre.
--
-- LA DEMANDE (Benjamin, capture du Studio, 2026-12-12) : « Il faut pouvoir
-- marquer les utilisateurs avec le @ dans les posts ». Le client propose les
-- comptes en tapant « @ », insère « @Nom » et en fait un lien
-- (js/mentions-publications.js). Il reste à PRÉVENIR la personne mentionnée,
-- et depuis ASTRA-24 (2026-09-15) une notification de mention ne s'écrit que
-- par le SERVEUR : `notifier_mentions` ne connaissait que 'commentaire' et
-- 'message'.
--
-- LE GENRE 'publication', calqué sur 'commentaire' :
--   · l'ÉVÉNEMENT : une publication DE L'APPELANT sous `p_ref_id`, publiée
--     dans la journée (`created_at` vient de l'appareil : une publication
--     restée en file hors ligne arrive en retard) ou corrigée il y a moins de
--     10 minutes (`edited_at`, posé par la base — une correction qui ajoute une
--     mention). Sinon P0002, comme les deux autres genres ;
--   · PERSONNE n'est prévenu pour une publication masquée par la modération,
--     un repartage (son texte n'est peint nulle part), ou une publication qui
--     porte ou partage une activité que l'AUTEUR lui-même ne lit pas
--     (`activite_masquee_pour_moi` : privée sans lui, ou en blocage avec son
--     organisation). `event_id` et `shared_data` sont libres à l'écriture :
--     sans cette règle, n'importe qui sondait, par le compte rendu, qui est
--     membre d'une activité privée (relecture indépendante du 2026-12-12) ;
--   · le DESTINATAIRE : la publication le NOMME (`'@' || lower(username)`, la
--     règle du commentaire), il existe, il n'est pas en blocage avec
--     l'appelant — et il pourra OUVRIR la publication, jugé sur ce que
--     l'APPELANT voit déjà, rien d'autre : un compte PRIVÉ ne prévient que ses
--     abonnés acceptés (il lit les siens) ; une activité PRIVÉE portée ou
--     partagée, que les membres qu'il voit — l'organisation (sur la ligne de
--     l'activité) ; s'il organise, les invités et les inscrits ; s'il vient,
--     les participants validés (`participation_validee`, la règle de la liste
--     des participants). La réponse (`notifiees`) et la push de `notify-call`
--     (`sent`) disent, pour un seul destinataire, s'il a été prévenu : une
--     règle qui lirait une liste que l'appelant ne voit pas (invités,
--     inscriptions en attente, blocages entre un tiers et l'organisation) en
--     ferait une sonde (seconde relecture indépendante du 2026-12-12) ;
--   · UNE fois par publication et par compte : un réessai, une correction qui
--     le nomme encore ne refont pas remonter la notification (les deux autres
--     genres gardent leur « remonte à chaque nouvel événement ») ;
--   · le texte : « <nom> t'a mentionné dans une publication » ; origine
--     'serveur' (la push `notify-call` n'accepte que celle-là, ASTRA-24).
-- 'commentaire' et 'message' sont INCHANGÉS, à la ligne près.
--
-- RESTES ASSUMÉS : `created_at` est écrit par l'appareil — la fenêtre d'un
-- jour borne un client honnête, pas un client forgé (qui ne peut de toute
-- façon prévenir qu'une fois chaque compte que sa publication nomme). Un nom
-- n'est pas une identité : deux comptes homonymes nommés sont prévenus tous
-- les deux, comme pour un commentaire ; et le serveur vérifie que le nom
-- APPARAÎT (« @marc » apparaît dans « @Marc Dupont ») — c'est le client qui
-- choisit le plus long nom connu. Le compte rendu (`notifiees`) dit toujours,
-- pour un seul destinataire, s'il a été écarté : c'est le contrat d'ASTRA-24 ;
-- pour ce genre il ne révèle que ce que l'auteur voit déjà (ses abonnés, les
-- membres qu'il voit d'une activité privée) ou un blocage avec lui, comme
-- avant. Contrepartie de cette règle : un compte en blocage avec
-- l'ORGANISATION d'une activité (pas avec l'auteur) reste prévenu, et la
-- publication lui est cachée — une notification sans suite plutôt qu'une
-- sonde des blocages d'un tiers (`participation_validee` : « jamais un
-- oracle »).
--
-- Banc : `tests/sql/migration-mentions-publication.test.sh` (fixture des
-- définitions de production : `tests/sql/fixtures/mentions-publication-prod-2026-12-12.sql`).
--
-- RETOUR ARRIÈRE (éditeur SQL) — GARDÉ (il refuse si l'état en place n'est
-- pas celui que cette migration écrit), rend la définition de production du
-- 2026-12-12, octet pour octet (empreinte e25e1d910ffc058ebeb19aa7a69330f6) :
--| begin;
--| set local lock_timeout = '3s';
--| set local statement_timeout = '30s';
--| do $retour$
--| begin
--|   if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) <> '69168e831f75180e1621703f67dda8a8' then
--|     raise exception 'retour arrière refusé : l''état en place n''est pas celui qu''écrit migration_mentions_publication_2026-12-12.sql';
--|   end if;
--| end
--| $retour$;
--| CREATE OR REPLACE FUNCTION public.notifier_mentions(p_genre text, p_ref_id text, p_mentionnes text[])
--|  RETURNS jsonb
--|  LANGUAGE plpgsql
--|  SECURITY DEFINER
--|  SET search_path TO ''
--| AS $function$
--| declare
--|   moi        text := (auth.uid())::text;
--|   nom        text;
--|   contexte   text;
--|   cible      text;
--|   ids        text[];
--|   notifiees  integer := 0;
--|   ident      text;
--| begin
--|   if moi is null then raise exception 'notifier_mentions : session requise' using errcode = '42501'; end if;
--|   if p_genre not in ('commentaire', 'message') then raise exception 'notifier_mentions : genre inconnu' using errcode = '22023'; end if;
--|   if p_ref_id is null or p_ref_id = '' then raise exception 'notifier_mentions : référence requise' using errcode = '22023'; end if;
--|   ids := array(select distinct x from unnest(coalesce(p_mentionnes, '{}')) x where x is not null and x <> moi);
--|   if coalesce(array_length(ids, 1), 0) > 20 then raise exception 'notifier_mentions : au plus 20 mentions' using errcode = '22023'; end if;
--|
--|   -- L'ÉVÉNEMENT MÉTIER : un commentaire / un message RÉCENT de l'appelant, ici.
--|   if p_genre = 'commentaire' then
--|     if not exists (select 1 from public.post_comments c where c.post_id = p_ref_id and c.author_id = moi and c.created_at > now() - interval '10 minutes') then
--|       raise exception 'notifier_mentions : aucun commentaire récent de l''appelant sur cette publication' using errcode = 'P0002';
--|     end if;
--|     contexte := 'un commentaire';
--|   else
--|     if not exists (select 1 from public.conv_messages m where m.conv_id = p_ref_id and m.from_id = moi and m.created_at > now() - interval '10 minutes') then
--|       raise exception 'notifier_mentions : aucun message récent de l''appelant dans cette conversation' using errcode = 'P0002';
--|     end if;
--|     select case when c.is_group then '« ' || coalesce(nullif(btrim(c.group_name), ''), 'un groupe') || ' »' else 'une conversation' end
--|       into contexte from public.conversations c where c.id = p_ref_id;
--|     contexte := coalesce(contexte, 'une conversation');
--|   end if;
--|
--|   select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
--|   perform set_config('passio.notification_serveur', '1', true);
--|
--|   foreach cible in array ids loop
--|     -- AUTORISÉ ? compte existant, non bloqué (dans les deux sens), membre pour un message.
--|     if not exists (select 1 from public.profiles p where p.id = cible) then continue; end if;
--|     if public.is_blocked_with(cible) then continue; end if;
--|     if p_genre = 'commentaire' and not exists (
--|          select 1 from public.post_comments c join public.profiles p on p.id = cible
--|           where c.post_id = p_ref_id and c.author_id = moi
--|             and c.created_at > now() - interval '10 minutes'
--|             and position('@' || lower(btrim(p.username)) in lower(c.content)) > 0) then
--|       continue;
--|     end if;
--|     if p_genre = 'message' and not exists (select 1 from public.conv_members cm where cm.conv_id = p_ref_id and cm.user_id = cible) then continue; end if;
--|     ident := 'n_m_' || left(md5(p_genre || '|' || p_ref_id || '|' || moi || '|' || cible), 20);
--|     -- ⚠️ ON CONFLICT GARDÉ PAR DESTINATAIRE (sixième contre-revue, 16/09) : la
--|     -- mise à jour ne touche la ligne existante QUE si c'est bien la mention de
--|     -- CE destinataire par CET émetteur. Une ligne préexistante sous cet
--|     -- identifiant qui appartient à quelqu'un d'autre (squat, collision) n'est
--|     -- ni réécrite ni comptée : on écrit alors la mention sous un identifiant
--|     -- neuf, pour que la personne mentionnée la reçoive quand même.
--|     insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
--|     values (ident, cible, 'mention', moi, p_ref_id, coalesce(nom, 'Quelqu''un') || ' t''a mentionné dans ' || contexte, false, now())
--|     on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
--|       where public.notifications.user_id = excluded.user_id and public.notifications.from_id = excluded.from_id and public.notifications.kind = 'mention';
--|     if not found then
--|       insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
--|       values ('n_m_' || left(md5(ident || '|' || clock_timestamp()::text || '|' || random()::text), 20), cible, 'mention', moi, p_ref_id,
--|               coalesce(nom, 'Quelqu''un') || ' t''a mentionné dans ' || contexte, false, now());
--|     end if;
--|     notifiees := notifiees + 1;
--|   end loop;
--|   -- Un COMPTE, jamais la liste : dire qui a été écarté révélerait un blocage.
--|   return jsonb_build_object('demandees', coalesce(array_length(ids, 1), 0), 'notifiees', notifiees);
--| end $function$;
--| comment on function public.notifier_mentions(text, text, text[]) is
--|   'Mentions : le client porte des identifiants de comptes, le serveur vérifie l''événement, autorise chaque destinataire et écrit la ligne (origine serveur). Rend un compte, jamais les écartés (ASTRA-24).';
--| commit;
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- ── Garde : la définition remplacée est celle lue en production le 2026-12-12
-- (empreinte md5 de `prosrc`, CR retirés), ou celle qu'écrit cette migration
-- (rejeu). Tout autre état est une évolution qu'on écraserait.
do $garde$
begin
  if to_regprocedure('public.notifier_mentions(text,text,text[])') is null
     or to_regprocedure('public.is_blocked_with(text)') is null
     or to_regprocedure('public.post_masque(text)') is null
     or to_regprocedure('public.activite_de_partage(text)') is null
     or to_regprocedure('public.activite_masquee_pour_moi(text)') is null
     or to_regprocedure('public.organise_activite(text)') is null
     or to_regprocedure('public.participation_validee(text,text)') is null then
    raise exception 'mentions_publication : une fonction attendue manque (notifier_mentions, is_blocked_with, post_masque, activite_de_partage, activite_masquee_pour_moi, organise_activite ou participation_validee) — relire la production';
  end if;
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure)
       not in ('e25e1d910ffc058ebeb19aa7a69330f6', '69168e831f75180e1621703f67dda8a8') then
    raise exception 'mentions_publication : notifier_mentions n''a pas la définition attendue — relire la production avant de la remplacer';
  end if;
end
$garde$;

-- ── La définition de production, un genre de plus ('publication').
create or replace function public.notifier_mentions(p_genre text, p_ref_id text, p_mentionnes text[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  moi        text := (auth.uid())::text;
  nom        text;
  contexte   text;
  cible      text;
  ids        text[];
  notifiees  integer := 0;
  ident      text;
  pub        record;
  pub_muette boolean := false;
begin
  if moi is null then raise exception 'notifier_mentions : session requise' using errcode = '42501'; end if;
  if p_genre not in ('commentaire', 'message', 'publication') then raise exception 'notifier_mentions : genre inconnu' using errcode = '22023'; end if;
  if p_ref_id is null or p_ref_id = '' then raise exception 'notifier_mentions : référence requise' using errcode = '22023'; end if;
  ids := array(select distinct x from unnest(coalesce(p_mentionnes, '{}')) x where x is not null and x <> moi);
  if coalesce(array_length(ids, 1), 0) > 20 then raise exception 'notifier_mentions : au plus 20 mentions' using errcode = '22023'; end if;

  -- L'ÉVÉNEMENT MÉTIER : un commentaire / un message / une publication RÉCENTS de l'appelant, ici.
  if p_genre = 'commentaire' then
    if not exists (select 1 from public.post_comments c where c.post_id = p_ref_id and c.author_id = moi and c.created_at > now() - interval '10 minutes') then
      raise exception 'notifier_mentions : aucun commentaire récent de l''appelant sur cette publication' using errcode = 'P0002';
    end if;
    contexte := 'un commentaire';
  elsif p_genre = 'publication' then
    -- Une publication DE L'APPELANT, publiée dans la journée (`created_at` vient
    -- de l'appareil : une publication restée en file hors ligne arrive en retard)
    -- ou corrigée il y a moins de 10 minutes (`edited_at`, posé par la base).
    select p.id, p.content, p.event_id, p.shared_data, p.shared_from_post_id into pub
      from public.posts p
     where p.id = p_ref_id and p.author_id = moi
       and (p.created_at > now() - interval '1 day' or p.edited_at > now() - interval '10 minutes');
    if not found then
      raise exception 'notifier_mentions : aucune publication récente de l''appelant sous cette référence' using errcode = 'P0002';
    end if;
    -- Personne : masquée par la modération ; repartage (son texte n'est peint
    -- nulle part) ; ou portant une activité que l'AUTEUR lui-même ne lit pas
    -- (privée sans lui, ou en blocage avec son organisation). `event_id` et
    -- `shared_data` sont libres à l'écriture : sans cette règle, n'importe qui
    -- sondait les membres d'une activité privée (relecture du 2026-12-12).
    pub_muette := public.post_masque(pub.id) or pub.shared_from_post_id is not null
      or public.activite_masquee_pour_moi(pub.event_id)
      or public.activite_masquee_pour_moi(public.activite_de_partage(pub.shared_data));
    contexte := 'une publication';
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
    if p_genre = 'publication' then
      if pub_muette then continue; end if;
      -- La publication NOMME ce compte (la règle du commentaire).
      if not exists (select 1 from public.profiles p where p.id = cible
                       and position('@' || lower(btrim(p.username)) in lower(coalesce(pub.content, ''))) > 0) then
        continue;
      end if;
      -- Il pourra l'OUVRIR — jugé sur ce que l'APPELANT voit DÉJÀ, rien d'autre :
      -- la réponse (`notifiees`), la push de `notify-call` (`sent`) lui disent si
      -- ce compte a été prévenu. Une règle qui lirait une liste qu'il ne voit pas
      -- (invités, inscriptions en attente, blocages entre un tiers et
      -- l'organisation) en ferait une sonde (seconde relecture du 2026-12-12).
      --   · compte privé : ses abonnés acceptés — l'appelant lit les siens ;
      if exists (select 1 from public.profiles pr where pr.id = moi and pr.is_private)
         and not exists (select 1 from public.follows f where f.follower_id = cible and f.following_id = moi and f.status = 'accepted') then
        continue;
      end if;
      --   · activité PRIVÉE portée ou partagée : les membres que l'appelant voit —
      --     l'organisation (sur la ligne de l'activité, qu'il lit) ; s'il organise,
      --     les invités et les inscrits (`event_invites_lecture`,
      --     `event_attendees_select_lien`) ; s'il vient, les participants validés
      --     (`participation_validee`, la règle de la liste des participants).
      --     Une activité PUBLIQUE ne lit rien de plus.
      if exists (select 1 from public.events e
                  where e.id in (pub.event_id, public.activite_de_partage(pub.shared_data))
                    and e.visibilite = 'privee'
                    and not (e.author_id = cible or e.organizer_id = cible
                             or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array' and e.co_organizers ? cible)
                             or (public.organise_activite(e.id)
                                 and (exists (select 1 from public.event_invites i where i.event_id = e.id and i.user_id = cible)
                                      or exists (select 1 from public.event_attendees a where a.event_id = e.id and a.user_id = cible)))
                             or (exists (select 1 from public.event_attendees a where a.event_id = e.id and a.user_id = cible and a.rsvp = 'going')
                                 and public.participation_validee(e.id, cible)))) then
        continue;
      end if;
    end if;
    ident := 'n_m_' || left(md5(p_genre || '|' || p_ref_id || '|' || moi || '|' || cible), 20);
    -- Une publication ne prévient qu'UNE fois chaque compte : un réessai, une
    -- correction qui le nomme encore ne refont pas remonter la notification.
    if p_genre = 'publication' and exists (select 1 from public.notifications n
         where n.id = ident and n.user_id = cible and n.from_id = moi and n.kind = 'mention') then
      continue;
    end if;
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

comment on function public.notifier_mentions(text, text, text[]) is
  'Mentions : le client porte des identifiants de comptes, le serveur vérifie l''événement (un commentaire, un message ou une publication de l''appelant, 2026-12-12), autorise chaque destinataire et écrit la ligne (origine serveur). Rend un compte, jamais les écartés (ASTRA-24).';

revoke all on function public.notifier_mentions(text, text, text[]) from public, anon;
grant execute on function public.notifier_mentions(text, text, text[]) to authenticated, service_role;

-- ── VERDICT ─────────────────────────────────────────────────────────────────
-- Sans session, l'appel est refusé (42501) — mesuré, pas lu dans le source.
create temp table _mp_sans_session (refuse boolean) on commit drop;
do $sans_session$
begin
  perform public.notifier_mentions('publication', 'verdict_sans_session', '{}');
  insert into _mp_sans_session values (false);
exception
  when sqlstate '42501' then insert into _mp_sans_session values (true);
  when others then insert into _mp_sans_session values (false);
end
$sans_session$;

create temp table _verdict_mentions_publication on commit drop as
select * from (values
  (1, '① le genre ''publication'' existe et exige une publication RÉCENTE de l''appelant',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%p_genre not in (''commentaire'', ''message'', ''publication'')%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%where p.id = p_ref_id and p.author_id = moi%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%p.created_at > now() - interval ''1 day'' or p.edited_at > now() - interval ''10 minutes''%'),
  (2, '② ''publication'' : seul un compte que la publication NOMME est prévenu',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%position(''@'' || lower(btrim(p.username)) in lower(coalesce(pub.content, ''''))) > 0%'),
  (3, '③ ''publication'' : compte privé → ses abonnés acceptés ; activité privée → les membres que l''auteur voit déjà, aucune liste qu''il ne lit pas',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%f.follower_id = cible and f.following_id = moi and f.status = ''accepted''%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%e.id in (pub.event_id, public.activite_de_partage(pub.shared_data))%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%or (public.organise_activite(e.id)%and (exists (select 1 from public.event_invites i where i.event_id = e.id and i.user_id = cible)%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%a.user_id = cible and a.rsvp = ''going'')%and public.participation_validee(e.id, cible)%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) not like '%public.blocks b%'),
  (4, '④ ''publication'' : masquée, repartage, activité que l''auteur ne lit pas → personne',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%pub_muette := public.post_masque(pub.id) or pub.shared_from_post_id is not null%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%or public.activite_masquee_pour_moi(pub.event_id)%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%or public.activite_masquee_pour_moi(public.activite_de_partage(pub.shared_data))%'),
  (5, '⑤ ''publication'' : une seule notification par publication et par compte',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%if p_genre = ''publication'' and exists (select 1 from public.notifications n%where n.id = ident and n.user_id = cible and n.from_id = moi and n.kind = ''mention'')%'),
  (6, '⑥ ''commentaire'' et ''message'' inchangés',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%c.post_id = p_ref_id and c.author_id = moi and c.created_at > now() - interval ''10 minutes''%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%position(''@'' || lower(btrim(p.username)) in lower(c.content)) > 0%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%cm.conv_id = p_ref_id and cm.user_id = cible%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%btrim(c.group_name)%'),
  (7, '⑦ origine serveur, blocage, 20 mentions au plus, un compte jamais la liste',
     (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%set_config(''passio.notification_serveur'', ''1'', true)%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%if public.is_blocked_with(cible) then continue; end if;%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%au plus 20 mentions%'
     and (select prosrc from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure) like '%jsonb_build_object(''demandees''%''notifiees'', notifiees)%'
     and exists (select 1 from pg_trigger where tgrelid = 'public.notifications'::regclass and tgname = 'trg_notifications_origine' and not tgisinternal)),
  (8, '⑧ SECURITY DEFINER, search_path vide ; authenticated oui, anon non',
     exists (select 1 from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure
              and prosecdef and proconfig @> array['search_path=""'])
     and has_function_privilege('authenticated', 'public.notifier_mentions(text,text,text[])', 'EXECUTE')
     and not has_function_privilege('anon', 'public.notifier_mentions(text,text,text[])', 'EXECUTE')),
  (9, '⑨ sans session : refusé (42501)',
     coalesce((select refuse from _mp_sans_session limit 1), false))
) as v(n, controle, ok_bool);

alter table _verdict_mentions_publication add column verdict text;
update _verdict_mentions_publication set verdict = case when ok_bool then 'OK' else 'ECHEC' end;
select n, controle, verdict from _verdict_mentions_publication order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_mentions_publication where verdict <> 'OK') then
    raise exception 'mentions_publication : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_mentions_publication where verdict <> 'OK');
  end if;
end
$verdict$;

commit;
