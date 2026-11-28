-- ═══════════════════════════════════════════════════════════════════════════
-- RETOUR ARRIÈRE de migration_rencontrer_diffusion_2026-11-28.sql
--
-- `npm run migration:appliquer -- migrations/migration_rencontrer_diffusion_retour_2026-11-28.sql --projet <ref>`
-- Rend les TROIS définitions de production relues le 2026-11-28 (corps à
-- l'identique, empreintes vérifiées par le verdict), retire le déclencheur de
-- rediffusion et la fonction `notifier_message_conversation`. Le client en
-- ligne reçoit alors PGRST202 et retombe sur sa boucle bornée : aucun prérequis.
-- Les lignes déjà écrites par la fonction restent (des notifications ordinaires).
-- REJOUABLE ; refuse une définition qui n'est ni celle de la migration, ni
-- celle d'avant.
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $garde$
declare
  r record;
  emp text;
begin
  for r in select * from (values
    ('public.prevenir_inscrits_activite(text,text,text,text)', '81899efd53cbcd6b31380d8225408783', 'c28160e3b1e000d131116783b6c80a2f'),
    ('public.promouvoir_attente(text,text)', '3edef536245e92950486226daf712c01', '2e380624e09cdc9da24eb3f571b347fc'),
    ('rencontres_prive.promouvoir_file(text)', 'affca795754a90f195a1122442f8b0d1', '5cb06bcd662950d0163e7d2cc5994ccf')
  ) as v(sig, avant, apres) loop
    if to_regprocedure(r.sig) is null then
      raise exception 'retour rencontrer_diffusion : % absente', r.sig;
    end if;
    select md5(replace(p.prosrc, chr(13), '')) into emp from pg_proc p where p.oid = to_regprocedure(r.sig);
    if emp is distinct from r.avant and emp is distinct from r.apres then
      raise exception 'retour rencontrer_diffusion : % n''est ni celle de la migration ni celle d''avant (md5 %) — relire', r.sig, emp;
    end if;
  end loop;
end
$garde$;

drop trigger if exists trg_rediffuser_notification on public.notifications;
drop function if exists public.notifier_message_conversation(text, text);

CREATE OR REPLACE FUNCTION public.prevenir_inscrits_activite(p_event_id text, p_genre text, p_cle text, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- PASSIO prevenir-inscrits v4
declare
  moi       text := (auth.uid())::text;
  ev        record;
  nom       text;
  texte     text;
  msg       text := nullif(btrim(coalesce(p_message, '')), '');
  ids       text[];
  idents    text[];
  partis    integer := 0;
  couverts  integer := 0;
  heure     integer := 0;
  reactivee timestamptz;
  prec_srv  text := pg_catalog.current_setting('passio.notification_serveur', true);
  prec_dif  text := pg_catalog.current_setting('passio.diffusion_inscrits', true);
begin
  if moi is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  if public.suppression_de_mon_compte() then return jsonb_build_object('ok', false, 'motif', 'compte_en_suppression'); end if;
  if p_genre is null or p_genre not in ('event_cancelled', 'event_update') then
    return jsonb_build_object('ok', false, 'motif', 'genre_inconnu');
  end if;
  if p_cle is null or p_cle !~ '^[A-Za-z0-9_-]{8,64}$' then
    return jsonb_build_object('ok', false, 'motif', 'cle_invalide');
  end if;
  if p_genre = 'event_cancelled' and msg is not null then
    return jsonb_build_object('ok', false, 'motif', 'message_hors_genre');
  end if;
  select e.id, e.status, e.date_at, e.end_at, e.created_at, e.reactivee_le into ev from public.events e where e.id = p_event_id;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  reactivee := ev.reactivee_le;
  -- L'organisation a UNE définition (R24) : auteur, organisateur, co-organisateur.
  if not coalesce(public.organise_activite(p_event_id), false) then
    return jsonb_build_object('ok', false, 'motif', 'non_autorise');
  end if;
  if p_genre = 'event_cancelled' then
    -- « Annulée » ne se dit que d'une activité annulée EN BASE.
    if ev.status is distinct from 'cancelled' then return jsonb_build_object('ok', false, 'motif', 'pas_annulee'); end if;
  else
    -- Comme la modification d'une activité (`events_admission_gardee`) : l'admission est requise.
    if not coalesce(public.adult_access_allowed(), false) then
      return jsonb_build_object('ok', false, 'motif', 'admission_requise');
    end if;
    -- Les inscrits d'une activité ne deviennent pas une liste de diffusion permanente (red team, D) :
    -- une date est exigée ; la fin (date que l'organisation réécrit) ne doit pas dater de plus de
    -- 2 jours ; et la CRÉATION (posée par le serveur, figée ensuite) de plus de 18 mois — une série
    -- mensuelle de 12 dates ou un festival annoncé longtemps à l'avance se modifient encore.
    if ev.date_at is null then return jsonb_build_object('ok', false, 'motif', 'activite_sans_date'); end if;
    if coalesce(ev.end_at, ev.date_at + interval '3 hours') < pg_catalog.now() - interval '2 days' then
      return jsonb_build_object('ok', false, 'motif', 'activite_terminee');
    end if;
    if ev.created_at is null or ev.created_at < pg_catalog.now() - interval '18 months' then
      return jsonb_build_object('ok', false, 'motif', 'activite_trop_ancienne');
    end if;
  end if;

  -- Le texte est DÉRIVÉ : le nom du profil, puis une phrase fixe, ou le message de l'organisation,
  -- borné AVANT échappement à 200, et refusé si, échappé, il dépasse la borne de la table (600).
  select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
  texte := public.passio_echapper_html(coalesce(nom, 'Quelqu''un')) || ' ' || case
    when p_genre = 'event_cancelled' then 'a annulé un événement auquel tu participais'
    when msg is null then 'a modifié un événement auquel tu participes'
    else public.passio_echapper_html(left(msg, 200))
  end;
  if char_length(texte) > 600 then return jsonb_build_object('ok', false, 'motif', 'message_trop_long'); end if;

  -- 3 diffusions par heure, par activité et par genre (fenêtre glissante de 60 minutes). La lecture
  -- et le débit se font SOUS VERROU (red team, A) : sans lui, N appels parallèles lisaient tous
  -- « 2 » et passaient tous. Le verrou tient jusqu'à la fin de la transaction de l'appel.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('prevenir|' || p_event_id || '|' || p_genre));
  select coalesce(sum(d.n), 0) into heure from public.debit_ecritures d
   where d.table_nom = 'prevenir_activite' and d.source = p_event_id || '|' || p_genre
     and d.minute > pg_catalog.date_trunc('minute', pg_catalog.now()) - interval '60 minutes';
  if heure >= 3 then return jsonb_build_object('ok', false, 'motif', 'debit_activite'); end if;

  -- Destinataires : venants, « peut-être », liste d'attente ; jamais l'appelant ni un blocage.
  -- Un compte en suppression est compté à part (aucune ligne : il n'a plus de cloche).
  select coalesce(array_agg(a.user_id order by a.user_id) filter (where c.user_id is null), '{}'),
         count(*) filter (where c.user_id is not null)
    into ids, partis
    from public.event_attendees a
    left join public.comptes_en_suppression c on c.user_id = a.user_id and c.statut in ('en_cours', 'purgee', 'supprimee')
   where a.event_id = p_event_id and a.rsvp in ('going', 'maybe', 'waitlist')
     and a.user_id is distinct from moi and not public.is_blocked_with(a.user_id);
  -- Une annulation : UNE par personne et par activité (sans la clé). Une mise à jour : par geste.
  select coalesce(array_agg('n_pi_' || left(md5(case when p_genre = 'event_cancelled'
                                                     then p_event_id || '|' || p_genre || '|' || t.u
                                                     else p_event_id || '|' || p_genre || '|' || p_cle || '|' || t.u end), 20)
                            order by t.o), '{}')
    into idents from unnest(ids) with ordinality as t(u, o);

  -- Débits : la diffusion compte pour l'activité et pour le compte (par minute, plafond du jour
  -- compris) ; les LIGNES comptent dans un budget du jour, par compte.
  begin
    perform public.debit_compter('prevenir_activite', p_event_id || '|' || p_genre, 1000);
    perform public.debit_compter('prevenir_inscrits', moi, 20);
    if cardinality(ids) > 0 then
      perform public.debit_jour_compter('notifications_diffusion', moi, cardinality(ids)::bigint,
        case when public.compte_recent(moi) then 1500 else 6000 end);
    end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('ok', false, 'motif', 'debit');
  end;

  if cardinality(ids) > 0 then
    begin
      perform pg_catalog.set_config('passio.notification_serveur', '1', true);
      perform pg_catalog.set_config('passio.diffusion_inscrits', '1', true);
      insert into public.notifications as n (id, user_id, kind, from_id, ref_id, content, seen)
      select t.i, t.u, p_genre, moi, p_event_id, texte, false from unnest(idents, ids) as t(i, u)
      -- Une ligne déjà là n'est reprise QUE pour une annulation, et seulement si l'activité a été
      -- RÉACTIVÉE depuis (date tenue par le serveur, red team B) : elle redevient non lue, au nom de
      -- qui annule cette fois (co-organisation, red team C). Jamais la ligne d'une autre personne,
      -- d'un autre genre, d'une autre activité, ni une ligne d'origine client.
      on conflict (id) do update set content = excluded.content, from_id = excluded.from_id, seen = false, created_at = pg_catalog.now()
        where n.user_id = excluded.user_id and n.kind = excluded.kind and n.ref_id = excluded.ref_id and n.origine = 'serveur'
          and excluded.kind = 'event_cancelled' and reactivee is not null and reactivee > n.created_at;
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
    exception when others then
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
      raise warning 'prevenir_inscrits_activite : diffusion non écrite (%)', sqlstate;
      return jsonb_build_object('ok', false, 'motif', 'echec_ecriture', 'destinataires', cardinality(ids) + partis);
    end;
    -- Prévenue = une ligne serveur de CE genre, pour CETTE activité, à CETTE personne, sous son
    -- identifiant — écrite maintenant ou déjà là (rejeu, annulation déjà diffusée).
    select count(*) into couverts from unnest(idents, ids) as t(i, u)
      join public.notifications n on n.id = t.i and n.user_id = t.u and n.kind = p_genre
                                  and n.ref_id = p_event_id and n.origine = 'serveur';
  end if;
  -- Un COMPTE, jamais la liste. Un compte en suppression est compté comme prévenu (aucune ligne :
  -- il n'a plus de cloche) — l'écart d'une unité révélerait sa suppression (ASTRA-25).
  return jsonb_build_object('ok', true, 'destinataires', cardinality(ids) + partis, 'prevenues', couverts + partis);
end
$function$;

CREATE OR REPLACE FUNCTION public.promouvoir_attente(p_event_id text, p_user_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  moi      text := (auth.uid())::text;
  ev       record;
  inscrits integer;
  cible    text;
  nb       integer;
  orga     boolean;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  -- Verrou de l'activité : deux promotions (ou une promotion et une inscription)
  -- concurrentes se suivent, la seconde compte APRÈS la première.
  select id, status, max_attendees, date_at, end_at, author_id, title
    into ev from public.events where id = p_event_id for update;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  if ev.status = 'cancelled' then return jsonb_build_object('ok', false, 'motif', 'annulee'); end if;
  if coalesce(ev.end_at, ev.date_at + interval '3 hours') < now() then return jsonb_build_object('ok', false, 'motif', 'passee'); end if;
  if ev.max_attendees is null then return jsonb_build_object('ok', false, 'motif', 'sans_capacite'); end if;

  -- L'ORGANISATION A UNE DÉFINITION (R24, 2026-11-03) : auteur, organisateur
  -- (`organizer_id`) ou co-organisateur — celle de la liste des participants et
  -- de la discussion d'activité (C-04), lue sous le verrou ci-dessus. La
  -- comparaison qu'on faisait ici oubliait `organizer_id`, et laissait passer
  -- n'importe qui sur une activité sans auteur (`moi <> null` n'est jamais vrai).
  orga := coalesce(public.organise_activite(p_event_id), false);

  if p_user_id is not null then
    -- Promotion CHOISIE : réservée à l'organisation.
    if not orga then
      return jsonb_build_object('ok', false, 'motif', 'non_autorise');
    end if;
    cible := p_user_id;
  end if;

  select count(*) into inscrits from public.event_attendees a
    where a.event_id = p_event_id and a.rsvp = 'going';
  if inscrits >= ev.max_attendees then return jsonb_build_object('ok', false, 'motif', 'complete'); end if;

  if cible is null then
    -- Premier arrivé, premier servi.
    select a.user_id into cible from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'waitlist'
      order by a.created_at asc, a.user_id asc limit 1;
    if cible is null then return jsonb_build_object('ok', false, 'motif', 'personne_en_attente'); end if;
  end if;

  begin
    update public.event_attendees set rsvp = 'going'
      where event_id = p_event_id and user_id = cible and rsvp = 'waitlist';
    get diagnostics nb = row_count;
  exception when others then
    -- Capacité tranchée par le trigger entre-temps, compte en suppression,
    -- admission : le refus est un verdict, pas une erreur.
    return jsonb_build_object('ok', false, 'motif', 'refuse', 'detail', left(sqlerrm, 80));
  end;
  if nb = 0 then return jsonb_build_object('ok', false, 'motif', 'pas_en_attente'); end if;

  -- Notification d'origine serveur, identifiant déterministe (rejeu sans doublon).
  -- ⚠️ `n_pa_` n'est PAS réservé au serveur : un compte peut pré-insérer cet
  -- identifiant à SON nom (policy client : `from_id = auth.uid()` seulement) —
  -- le piège de la 6ᵉ contre-revue du 16/09 sur `n_m_`. Le `on conflict` ne
  -- met donc à jour que la ligne du VRAI destinataire ; sinon on ré-insère sous
  -- un identifiant neuf (revue indépendante du 2026-11-02, point 3e).
  perform set_config('passio.notification_serveur', '1', true);
  begin
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values ('n_pa_' || left(p_event_id, 12) || '_' || left(cible, 8), cible, 'event_update', ev.author_id, p_event_id,
            'Une place s''est libérée pour « ' || left(coalesce(ev.title, 'une activité'), 60) || ' » : tu es inscrit·e !',
            false, now())
    on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
      where public.notifications.user_id = excluded.user_id and public.notifications.kind = 'event_update';
    if not found then
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
      values ('n_pa_' || left(md5(p_event_id || '|' || cible || '|' || clock_timestamp()::text), 20), cible, 'event_update', ev.author_id, p_event_id,
              'Une place s''est libérée pour « ' || left(coalesce(ev.title, 'une activité'), 60) || ' » : tu es inscrit·e !',
              false, now());
    end if;
  exception when others then
    raise warning 'promouvoir_attente : notification non écrite (%) — la promotion est conservée', sqlerrm;
  end;
  -- QUI a été promu ne se dit qu'à l'organisation, ou à la personne promue
  -- (R24, 2026-11-03). La promotion automatique est ouverte à tout compte
  -- connecté — celui qui libère une place n'a plus de lien avec l'activité une
  -- fois parti (C-04) — et rendre le nom à n'importe quel appelant lui livrait,
  -- un appel à la fois et sans s'inscrire, qui vient. Les autres apprennent que
  -- la place est donnée, pas à qui.
  if orga or cible = moi then
    return jsonb_build_object('ok', true, 'user_id', cible);
  end if;
  return jsonb_build_object('ok', true);
end
$function$;

CREATE OR REPLACE FUNCTION rencontres_prive.promouvoir_file(p_event_id text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ev        record;
  libres    integer;
  cible     text;
  essayes   text[] := '{}';
  nb        integer;
  promus    integer := 0;
  precedent text;
begin
  -- Le verrou de `promouvoir_attente` et de la garde de capacité : deux
  -- promotions (la base, puis l'appel client) se suivent, la seconde compte
  -- APRÈS la première — jamais deux personnes pour une place.
  select id, status, max_attendees, date_at, end_at, author_id, title
    into ev from public.events where id = p_event_id for update;
  if not found or ev.status is distinct from 'active' or ev.max_attendees is null
     or coalesce(ev.end_at, ev.date_at + interval '3 hours') < now() then
    return 0;
  end if;
  loop
    select ev.max_attendees - count(*) into libres from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'going';
    exit when libres <= 0;
    -- Premier arrivé, premier servi — en sautant qui vient d'être refusé.
    cible := null;
    select a.user_id into cible from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'waitlist' and not (a.user_id = any(essayes))
      order by a.created_at asc, a.user_id asc limit 1;
    exit when cible is null;
    essayes := essayes || cible;
    exit when cardinality(essayes) > 20;
    nb := 0;
    begin
      -- Sous les déclencheurs de la SESSION, comme `promouvoir_attente` :
      -- capacité, plafond du jour, verrou de paire, compte en suppression.
      update public.event_attendees set rsvp = 'going'
        where event_id = p_event_id and user_id = cible and rsvp = 'waitlist';
      get diagnostics nb = row_count;
    exception when others then
      raise warning 'promouvoir_file(%) : % sautée (%)', p_event_id, left(cible, 8), left(sqlerrm, 80);
      nb := 0;
    end;
    continue when nb = 0;
    promus := promus + 1;
    -- Même identifiant que `promouvoir_attente` (rejeu sans doublon, et le
    -- client le reconnaît) ; texte JUSTE : la personne promue reste à valider.
    precedent := current_setting('passio.notification_serveur', true);
    perform set_config('passio.notification_serveur', '1', true);
    begin
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
      values ('n_pa_' || left(p_event_id, 12) || '_' || left(cible, 8), cible, 'event_update', ev.author_id, p_event_id,
              'Une place s''est libérée pour « ' || public.passio_echapper_html(left(coalesce(ev.title, 'une activité'), 60))
              || ' ». L’organisation doit valider ta participation pour la confirmer.',
              false, now())
      on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
        where public.notifications.user_id = excluded.user_id and public.notifications.kind = 'event_update';
      if not found then
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_pa_' || left(md5(p_event_id || '|' || cible || '|' || clock_timestamp()::text), 20), cible, 'event_update',
                ev.author_id, p_event_id,
                'Une place s''est libérée pour « ' || public.passio_echapper_html(left(coalesce(ev.title, 'une activité'), 60))
                || ' ». L’organisation doit valider ta participation pour la confirmer.',
                false, now());
      end if;
    exception when others then
      raise warning 'promouvoir_file : notification non écrite (%) — la promotion est conservée', sqlerrm;
    end;
    perform set_config('passio.notification_serveur', coalesce(precedent, ''), true);
  end loop;
  return promus;
end
$function$;

create temp table _verdict_retour_rencontrer_diffusion on commit drop as
select * from (values
  (1, 'les trois définitions rendues à celles de production (empreintes du 2026-11-28)',
     (select string_agg(md5(replace(p.prosrc, chr(13), '')), '|' order by v.o) from (values
        (1, 'public.prevenir_inscrits_activite(text,text,text,text)'), (2, 'public.promouvoir_attente(text,text)'),
        (3, 'rencontres_prive.promouvoir_file(text)')) v(o, s) join pg_proc p on p.oid = to_regprocedure(v.s))
     = '81899efd53cbcd6b31380d8225408783|3edef536245e92950486226daf712c01|affca795754a90f195a1122442f8b0d1'),
  (2, 'trg_rediffuser_notification retiré, trg_diffuser_notification (AFTER INSERT) en place',
     not exists (select 1 from pg_trigger t where t.tgrelid = 'public.notifications'::regclass and t.tgname = 'trg_rediffuser_notification')
     and exists (select 1 from pg_trigger t where t.tgrelid = 'public.notifications'::regclass
                  and t.tgname = 'trg_diffuser_notification' and t.tgenabled = 'O')),
  (3, 'notifier_message_conversation retirée',
     to_regprocedure('public.notifier_message_conversation(text,text)') is null)
) as v(n, controle, ok_bool);

alter table _verdict_retour_rencontrer_diffusion add column verdict text;
update _verdict_retour_rencontrer_diffusion set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_retour_rencontrer_diffusion order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_retour_rencontrer_diffusion where verdict like 'ECHEC%') then
    raise exception 'retour rencontrer_diffusion : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_retour_rencontrer_diffusion where verdict like 'ECHEC%');
  end if;
end
$verdict$;

commit;
