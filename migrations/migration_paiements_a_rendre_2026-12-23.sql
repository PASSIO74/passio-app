-- ═══════════════════════════════════════════════════════════════════════════
-- PAIEMENTS — L'ARGENT D'UNE PLACE QUI N'AURA PAS LIEU SE REND, QUEL QUE SOIT LE CHEMIN (2026-12-23)
--
-- Aujourd'hui, c'est un TÉLÉPHONE qui demande les remboursements : celui de l'organisateur quand il annule,
-- celui du participant s'il pense à toucher « Annuler et être remboursé ». Partout ailleurs, la place est perdue
-- et l'argent reste chez l'organisateur :
--   · il supprime son COMPTE, ou l'app se ferme au milieu des remboursements ;
--   · il RETIRE ou bloque quelqu'un qui a payé, la veille de la sortie ;
--   · la personne se désinscrit par le bouton ordinaire, ou supprime son compte ;
--   · il avance la sortie à ce soir : à moins de 24 h, plus personne ne pouvait se faire rembourser.
--
-- La base le dit donc elle-même, sur chaque place (`event_paiements`) :
-- ① `recours_jusqu_au` : jusqu'à quand la personne peut se faire rembourser SEULE. C'est LA règle du participant,
--    écrite une seule fois : 24 h avant le début. Changer la date ne referme jamais un délai ouvert (une semaine au plus),
--    et en rouvre un dès une heure d'écart avec la dernière date annoncée (`annoncee_le`), le temps de la refuser.
--    REPOUSSÉE : 24 h, jusqu'au nouveau début au plus. AVANCÉE : 24 h, même après le nouveau début — elle a pu la
--    manquer. Une activité annulée se rembourse toujours.
-- ② `a_rendre_le` : depuis quand la place est à rembourser sans que personne ait à le demander. Activité ANNULÉE,
--    ou SUPPRIMÉE avant d'avoir eu lieu ; personne RETIRÉE par l'organisation avant le début, ou partie d'elle-même
--    à temps. Réactivée, ou validée de nouveau avant que l'argent soit parti, la personne retrouve sa place.
-- ③ Une sortie qui a EU LIEU garde ses places : ni la supprimer, ni en retirer quelqu'un ne rend l'argent. Une place
--    payée vaut pour UNE sortie : tenue, elle ne se redate pas à la semaine prochaine ; à venir ou annulée, elle ne se
--    range pas dans le passé, où l'argent resterait sans que personne ait rien vu. Avancée par erreur, sa date se
--    corrige tant que le délai de ① court.
-- ④ `remboursement`, depuis `remboursement_le` : ce que devient un remboursement APRÈS que Stripe l'a accepté.
--      attend     le solde DISPONIBLE de l'organisateur ne le couvre pas (ses encaissements récents n'y sont pas encore) :
--                 il partira dès qu'il le couvre, 45 jours au plus ;
--      echoue     carte fermée, 45 jours passés, ou annulé dans Stripe : l'argent est chez l'organisateur, et rien ne
--                 réessaie tout seul ;
--      autrement  l'organisation dit l'avoir rendu hors de Stripe.
-- ⑤ Un avis dans la cloche à chacune de ces étapes, et quand un changement de date ouvre le remboursement : à la
--    personne et, s'il a quelque chose à faire, à l'organisateur.
--
-- La migration ne REND rien : la fonction Edge `pilotage` (veille, toutes les 5 minutes) rembourse ensuite chez
-- Stripe ce qui est payé et à rendre. Sans elle, la marque attend. Une place pas encore payée est marquée aussi :
-- payée après coup, elle sera rendue.
--
-- Canal ③ d'ADR-012, la copie d'abord. REJOUABLE. ⚠️ Après elle, ne plus rejouer migration_paiements_stripe_2026-12-21.sql :
-- elle remettrait l'ancien `paiement_contexte`, sans la règle ① — plus personne ne pourrait se faire rembourser seul.
-- RETOUR ARRIÈRE :
--   drop trigger if exists trg_paiements_activite_supprimee on public.events;
--   drop trigger if exists trg_paiements_activite_annulee on public.events;
--   drop trigger if exists trg_paiements_activite_deplacee on public.events;
--   drop trigger if exists trg_paiements_place_perdue on rencontres_prive.accords;
--   drop trigger if exists trg_paiements_place_retrouvee on rencontres_prive.accords;
--   drop trigger if exists trg_paiements_avis on public.event_paiements;
--   (le reste peut rester : sans ces déclencheurs, plus rien n'est marqué ni annoncé)
-- BANC : tests/sql/migration-paiements-a-rendre.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.event_paiements') is null then
    raise exception 'prerequis absent : public.event_paiements (migration_paiements_stripe_2026-12-21.sql)';
  end if;
end $$;

-- 1. Ce que la place retient -------------------------------------------------------
alter table public.event_paiements add column if not exists activite_le timestamptz;
alter table public.event_paiements add column if not exists annoncee_le timestamptz;
alter table public.event_paiements add column if not exists recours_jusqu_au timestamptz;
alter table public.event_paiements add column if not exists a_rendre_le timestamptz;
alter table public.event_paiements add column if not exists remboursement text check (remboursement in ('attend', 'echoue', 'autrement'));
alter table public.event_paiements add column if not exists remboursement_le timestamptz;
comment on column public.event_paiements.activite_le is
  'La date de l''activité quand la personne a payé. 2026-12-23.';
comment on column public.event_paiements.annoncee_le is
  'La dernière date annoncée à la personne avec le temps de la refuser ; au départ, celle qu''elle a payée. 2026-12-23.';
comment on column public.event_paiements.recours_jusqu_au is
  'Jusqu''à quand la personne peut se faire rembourser seule : 24 h avant le début, et 24 h pour réagir à un changement de date. Tenu par la base (trg_paiements_date_payee, trg_paiements_activite_deplacee). 2026-12-23.';
comment on column public.event_paiements.a_rendre_le is
  'Depuis quand cette place est à rembourser : activité annulée ou supprimée avant d''avoir eu lieu, personne retirée ou partie à temps. Posée par la base seule (trg_paiements_*, paiements_depart), lue par la veille du pilotage. 2026-12-23.';
comment on column public.event_paiements.remboursement is
  'Ce que devient un remboursement accepté par Stripe : attend (le solde disponible de l''organisateur ne le couvre pas), echoue (l''argent est chez l''organisateur, rien ne réessaie seul), autrement (rendu hors de Stripe, dit par l''organisation). Nul : simplement fait, ou aucun. 2026-12-23.';
comment on column public.event_paiements.remboursement_le is 'Depuis quand `remboursement` vaut ce qu''il vaut. 2026-12-23.';
-- La veille cherche toutes les 5 minutes ; l'index ne porte que ce qu'elle cherche.
create index if not exists event_paiements_a_rendre on public.event_paiements (maj) where a_rendre_le is not null and statut = 'paye';

-- `events.date_at` est un `timestamp` SANS fuseau, écrit en UTC par l'app.
create or replace function public.paiements_date_payee() returns trigger
language plpgsql set search_path = '' as $fn$
begin
  select e.date_at at time zone 'utc' into new.activite_le from public.events e where e.id = new.event_id;
  new.annoncee_le := new.activite_le;
  new.recours_jusqu_au := new.activite_le - interval '24 hours';
  return new;
end $fn$;
drop trigger if exists trg_paiements_date_payee on public.event_paiements;
create trigger trg_paiements_date_payee before insert on public.event_paiements
  for each row execute function public.paiements_date_payee();
update public.event_paiements p set activite_le = e.date_at at time zone 'utc', annoncee_le = e.date_at at time zone 'utc',
       recours_jusqu_au = (e.date_at at time zone 'utc') - interval '24 hours'
  from public.events e where e.id = p.event_id and p.activite_le is null;

-- 2. Les deux questions ---------------------------------------------------------------
-- La personne peut-elle obtenir son remboursement SEULE ? Sans date, oui : il n'y a plus de sortie à attendre.
create or replace function public.paiement_remboursable(p_status text, p_recours timestamptz) returns boolean
language sql stable set search_path = '' as $fn$
  select coalesce(p_status = 'cancelled', false) or coalesce(p_recours >= now(), true);
$fn$;
-- La sortie est-elle encore devant elle ? Ou bien la date vient de changer, et elle n'a pas eu le temps de réagir.
-- Sans date, rien ne dit que la sortie a eu lieu.
create or replace function public.paiement_a_venir(p_date timestamp, p_recours timestamptz) returns boolean
language sql stable set search_path = '' as $fn$
  select coalesce(greatest(p_date at time zone 'utc', p_recours) > now(), true);
$fn$;

-- 3. L'activité est annulée, supprimée, réactivée ------------------------------------------
create or replace function public.paiements_a_rendre() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  if tg_op = 'DELETE' then
    update public.event_paiements p set a_rendre_le = now(), maj = now()
     where p.event_id = old.id and p.statut <> 'rembourse' and p.a_rendre_le is null and p.remboursement is null
       and (old.status = 'cancelled' or public.paiement_a_venir(old.date_at, p.recours_jusqu_au));
  elsif new.status = 'cancelled' then
    update public.event_paiements p set a_rendre_le = now(), maj = now()
     where p.event_id = new.id and p.statut <> 'rembourse' and p.a_rendre_le is null and p.remboursement is null;
  elsif old.status = 'cancelled' then
    -- Seulement ceux qui participent encore (une personne retirée ou partie reste remboursée), et pas si la date est passée
    -- PENDANT l'annulation : cette sortie n'a pas eu lieu. Annulée après coup par erreur, elle, retrouve ses places.
    update public.event_paiements p set a_rendre_le = null, maj = now()
     where p.event_id = new.id and p.statut <> 'rembourse' and p.a_rendre_le is not null
       and not coalesce(new.date_at at time zone 'utc' between p.a_rendre_le and now(), false)
       and exists (select 1 from rencontres_prive.accords v where v.event_id = p.event_id and v.user_id = p.user_id);
  end if;
  return null;
end $fn$;
drop trigger if exists trg_paiements_activite_supprimee on public.events;
create trigger trg_paiements_activite_supprimee after delete on public.events
  for each row execute function public.paiements_a_rendre();
drop trigger if exists trg_paiements_activite_annulee on public.events;
create trigger trg_paiements_activite_annulee after update of status on public.events
  for each row when (old.status is distinct from new.status) execute function public.paiements_a_rendre();

-- 4. L'activité change de date ----------------------------------------------------------------
create or replace function public.paiements_activite_deplacee() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare
  neuve timestamptz := new.date_at at time zone 'utc';
  place public.event_paiements;
  bouge boolean;
  jusqua timestamptz;
begin
  if exists (select 1 from public.event_paiements p where p.event_id = new.id and p.statut = 'paye'
               and (neuve is null or public.paiement_a_venir(old.date_at, p.recours_jusqu_au) <> (neuve > now())
                    or (neuve <= now() and 'cancelled' in (old.status, new.status)))) then
    raise exception 'activite_payee_passee' using errcode = 'P0001',
      hint = 'Des places ont été payées pour cette sortie : tenue, elle ne se redate pas ; à venir ou annulée, elle ne se range pas dans le passé. Crée une nouvelle activité.';
  end if;
  for place in select * from public.event_paiements p where p.event_id = new.id and p.statut <> 'rembourse'
                  and public.paiement_a_venir(old.date_at, p.recours_jusqu_au) for update loop
    -- Deux petits décalages en font un grand ; une correction de dix minutes, elle, ne rouvre pas un ancien report.
    bouge := coalesce(abs(extract(epoch from neuve - place.annoncee_le)) >= 3600, true);
    jusqua := greatest(neuve - interval '24 hours', least(place.recours_jusqu_au, now() + interval '7 days'),
      case when not bouge then null
           when neuve < place.annoncee_le then now() + interval '24 hours'
           else least(now() + interval '24 hours', neuve) end);
    update public.event_paiements p set recours_jusqu_au = jusqua, annoncee_le = case when bouge then neuve else p.annoncee_le end, maj = now()
     where p.id = place.id;
    -- L'app prévient déjà tous les inscrits du changement ; la base dit à qui a payé ce que l'app pourrait taire, et jusqu'à
    -- quand. Une petite correction ne sonne pas, mais l'avis déjà écrit ne garde pas une vieille échéance.
    if place.statut = 'paye' and place.a_rendre_le is null and jusqua > now()
       and (bouge or exists (select 1 from public.notifications n where n.id = 'n_pi_payd_' || place.id)) then
      perform public.paiement_avis('n_pi_payd_' || place.id, place.user_id, place.organisateur_id, new.id,
        'La date de ' || public.paiement_sortie(place.titre) || ' a changé. Si elle ne te convient plus, tu peux te faire rembourser ta place jusqu’au '
        || to_char(jusqua at time zone 'Europe/Paris', 'DD/MM à HH24"h"MI') || '.');
    end if;
  end loop;
  return null;
end $fn$;
drop trigger if exists trg_paiements_activite_deplacee on public.events;
create trigger trg_paiements_activite_deplacee after update of date_at on public.events
  for each row when (old.date_at is distinct from new.date_at) execute function public.paiements_activite_deplacee();

-- 5. La personne perd sa place, ou la retrouve ---------------------------------------------------
-- L'accord (`rencontres_prive.accords`) EST la place : on ne paie qu'avec lui. Il disparaît quand l'organisation
-- retire ou bloque la personne, quand elle se désinscrit, quand elle passe à « peut-être » — un seul endroit à tenir.
create or replace function public.paiements_place_perdue() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare qui text := auth.uid()::text;
begin
  -- Sans personne derrière le geste : une suppression de compte. `paiements_depart` a déjà décidé.
  if qui is null then return null; end if;
  -- L'activité elle-même supprimée n'est plus là : `paiements_a_rendre` s'en charge.
  update public.event_paiements p set a_rendre_le = now(), maj = now()
    from public.events e
   where e.id = old.event_id and p.event_id = old.event_id and p.user_id = old.user_id
     and p.statut <> 'rembourse' and p.a_rendre_le is null and p.remboursement is null
     and case when p.statut <> 'paye' then true   -- une page encore ouverte : payée après coup, elle ne vaudrait plus rien
              when qui = old.user_id then public.paiement_remboursable(e.status, p.recours_jusqu_au)
              else public.paiement_a_venir(e.date_at, p.recours_jusqu_au) end;
  return null;
end $fn$;
drop trigger if exists trg_paiements_place_perdue on rencontres_prive.accords;
create trigger trg_paiements_place_perdue after delete on rencontres_prive.accords
  for each row execute function public.paiements_place_perdue();

-- Validée de nouveau alors que l'argent n'est pas parti : ce qu'elle a payé vaut encore.
create or replace function public.paiements_place_retrouvee() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  update public.event_paiements p set a_rendre_le = null, remboursement = null, remboursement_le = null, maj = now()
    from public.events e
   where e.id = new.event_id and e.status is distinct from 'cancelled'
     and p.event_id = new.event_id and p.user_id = new.user_id and p.statut <> 'rembourse'
     and (p.a_rendre_le is not null or p.remboursement is not null)
     and public.paiement_a_venir(e.date_at, p.recours_jusqu_au);
  return null;
end $fn$;
drop trigger if exists trg_paiements_place_retrouvee on rencontres_prive.accords;
create trigger trg_paiements_place_retrouvee after insert on rencontres_prive.accords
  for each row execute function public.paiements_place_retrouvee();

-- Elle supprime son compte : la même règle, avant que ses participations soient purgées.
create or replace function public.paiements_depart(p_user_id text) returns integer
language sql security definer set search_path = '' as $fn$
  with marquees as (
    update public.event_paiements p set a_rendre_le = now(), maj = now()
      from public.events e
     where p.user_id = p_user_id and p.statut <> 'rembourse' and p.a_rendre_le is null and p.remboursement is null
       and e.id = p.event_id and (p.statut <> 'paye' or public.paiement_remboursable(e.status, p.recours_jusqu_au))
    returning p.statut)
  select count(*)::integer from marquees where statut = 'paye';
$fn$;

-- 6. L'avis dans la cloche --------------------------------------------------------------------------
create or replace function public.paiement_sortie(p_titre text) returns text
language sql stable set search_path = '' as $fn$
  select '« ' || public.passio_echapper_html(left(coalesce(nullif(btrim(p_titre), ''), 'cette sortie'), 80)) || ' »';
$fn$;
-- Une ligne par sujet, réécrite si la suite change (`n_pi_` : réservé au serveur). Hors du débit de l'organisateur : cent
-- places d'un coup ne lui coûtent pas ses autres avis. Un avis qui ne s'écrit pas ne retient jamais l'état de l'argent.
create or replace function public.paiement_avis(p_id text, p_qui text, p_de text, p_activite text, p_texte text) returns void
language plpgsql security definer set search_path = '' as $fn$
declare
  prec_srv text := current_setting('passio.notification_serveur', true);
  prec_dif text := current_setting('passio.diffusion_inscrits', true);
begin
  perform set_config('passio.notification_serveur', '1', true);
  perform set_config('passio.diffusion_inscrits', '1', true);
  begin
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen)
    select p_id, p.id, 'event_update', p_de, p_activite, p_texte, false from public.profiles p where p.id = p_qui
    on conflict (id) do update set content = excluded.content, seen = false, created_at = now();
  exception when others then
    raise warning 'paiement_avis : avis non écrit (%)', left(sqlerrm, 80);
  end;
  perform set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
  perform set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
end $fn$;
create or replace function public.paiements_avis() returns trigger
language plpgsql security definer set search_path = '' as $fn$
declare sortie text := public.paiement_sortie(new.titre);
begin
  perform public.paiement_avis('n_pi_pay_' || new.id, new.user_id, new.organisateur_id, new.event_id, case new.remboursement
    when 'echoue' then 'Le remboursement de ta place pour ' || sortie || ' n’a pas abouti : l’argent est chez l’organisation. Vois avec elle comment te le rendre.'
    when 'attend' then 'Le remboursement de ta place pour ' || sortie || ' est demandé. L’argent partira dès que le compte Stripe de l’organisation le permettra, et on te préviendra.'
    when 'autrement' then 'L’organisation indique t’avoir remboursé autrement ta place pour ' || sortie || '. Si ce n’est pas le cas, écris-lui.'
    else 'Ta place pour ' || sortie || ' est remboursée en entier. Compte 5 à 10 jours pour voir l’argent sur ton compte.' end);
  if new.remboursement = 'echoue' then
    perform public.paiement_avis('n_pi_payo_' || new.id, new.organisateur_id, new.user_id, new.event_id,
      'Le remboursement d’une place pour ' || sortie || ' n’a pas abouti : l’argent est sur ton compte Stripe. Rends-le à la personne autrement, puis note-le dans « Paiements ».');
  elsif new.remboursement = 'attend' then   -- une seule ligne par activité : une annulation en fait attendre beaucoup
    perform public.paiement_avis('n_pi_paya_' || new.event_id, new.organisateur_id, new.user_id, new.event_id,
      'Des remboursements pour ' || sortie || ' attendent : ton solde Stripe disponible ne les couvre pas encore. Ils partiront avec tes prochains encaissements, ou dès que tu ajoutes de l’argent sur ton compte Stripe.');
  end if;
  return null;
end $fn$;
drop trigger if exists trg_paiements_avis on public.event_paiements;
create trigger trg_paiements_avis after update of statut, remboursement on public.event_paiements
  for each row when ((new.statut = 'rembourse' and old.statut <> 'rembourse')
                  or (new.remboursement is distinct from old.remboursement and (new.statut = 'rembourse' or new.remboursement = 'echoue')))
  execute function public.paiements_avis();

-- 7. Ce que la fonction Edge lit ------------------------------------------------------------------------
-- Celle du 21/12, plus ce que la place retient : la fonction ne recalcule aucune règle.
create or replace function public.paiement_contexte(p_event_id text, p_user_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'existe', true,
      'titre', e.title,
      'prix', e.price,
      'date_at', e.date_at,
      'status', e.status,
      'organisateur_id', e.author_id,
      'organise', (e.author_id = p_user_id or e.organizer_id = p_user_id
                   or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
                       and e.co_organizers ? p_user_id)),
      'inscrit', exists (select 1 from public.event_attendees a
                          where a.event_id = e.id and a.user_id = p_user_id and a.rsvp = 'going'),
      'valide', (exists (select 1 from rencontres_prive.accords v
                          where v.event_id = e.id and v.user_id = p_user_id)
                 and not rencontres_prive.bloque(e.id, p_user_id)),
      'compte', (select jsonb_build_object('stripe_account_id', c.stripe_account_id, 'pret', c.pret)
                   from public.paiement_comptes c where c.user_id = e.author_id),
      'paiement', (select jsonb_build_object('id', p.id, 'statut', p.statut, 'montant_centimes', p.montant_centimes,
                                             'stripe_session_id', p.stripe_session_id, 'stripe_session_url', p.stripe_session_url,
                                             'session_expire_le', p.session_expire_le, 'stripe_payment_intent', p.stripe_payment_intent,
                                             'stripe_account_id', p.stripe_account_id,
                                             'remboursable', public.paiement_remboursable(e.status, p.recours_jusqu_au),
                                             'recours_jusqu_au', p.recours_jusqu_au,
                                             'deplacee', coalesce(abs(extract(epoch from (e.date_at at time zone 'utc') - p.activite_le)) >= 3600, false),
                                             'a_rendre_le', p.a_rendre_le, 'remboursement', p.remboursement)
                     from public.event_paiements p
                    where p.event_id = e.id and p.user_id = p_user_id and p.statut in ('en_cours', 'paye'))
    )
    from public.events e where e.id = p_event_id
  ), jsonb_build_object('existe', false));
$$;

-- 8. Réservé au serveur ------------------------------------------------------------------------------------
revoke all on function public.paiements_date_payee(), public.paiements_a_rendre(), public.paiements_activite_deplacee(),
  public.paiements_place_perdue(), public.paiements_place_retrouvee(), public.paiements_avis(),
  public.paiement_avis(text, text, text, text, text), public.paiement_sortie(text),
  public.paiement_remboursable(text, timestamptz), public.paiement_a_venir(timestamp, timestamptz),
  public.paiements_depart(text), public.paiement_contexte(text, text) from public, anon, authenticated;
grant execute on function public.paiements_depart(text), public.paiement_contexte(text, text) to service_role;

-- 9. Contrôles ------------------------------------------------------------------------------------------------
do $v$
declare f text; maintenant timestamp := now() at time zone 'utc';
begin
  if (select count(*) from pg_attribute where attrelid = 'public.event_paiements'::regclass
       and attname in ('activite_le', 'annoncee_le', 'recours_jusqu_au', 'a_rendre_le', 'remboursement', 'remboursement_le') and not attisdropped) <> 6 then
    raise exception 'ECHEC : ce que la place retient n''est pas posé';
  end if;
  if (select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'D' and (tgrelid, tgname) in (
       ('public.events'::regclass, 'trg_paiements_activite_supprimee'), ('public.events'::regclass, 'trg_paiements_activite_annulee'),
       ('public.events'::regclass, 'trg_paiements_activite_deplacee'), ('rencontres_prive.accords'::regclass, 'trg_paiements_place_perdue'),
       ('rencontres_prive.accords'::regclass, 'trg_paiements_place_retrouvee'), ('public.event_paiements'::regclass, 'trg_paiements_date_payee'),
       ('public.event_paiements'::regclass, 'trg_paiements_avis'))) <> 7 then
    raise exception 'ECHEC : il manque un déclencheur';
  end if;
  foreach f in array array['paiements_date_payee()', 'paiements_a_rendre()', 'paiements_activite_deplacee()', 'paiements_place_perdue()',
                           'paiements_place_retrouvee()', 'paiements_avis()', 'paiement_avis(text, text, text, text, text)',
                           'paiement_sortie(text)', 'paiement_remboursable(text, timestamptz)',
                           'paiement_a_venir(timestamp, timestamptz)', 'paiements_depart(text)', 'paiement_contexte(text, text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'EXECUTE') or has_function_privilege('authenticated', 'public.' || f, 'EXECUTE') then
      raise exception 'ECHEC : % n''est pas réservée au serveur', f;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.paiements_depart(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.paiement_contexte(text, text)', 'EXECUTE') then
    raise exception 'ECHEC : le serveur ne peut plus lire une place';
  end if;
  if has_table_privilege('anon', 'public.event_paiements', 'SELECT') or has_table_privilege('authenticated', 'public.event_paiements', 'SELECT') then
    raise exception 'ECHEC : un client lit les paiements';
  end if;
  if not public.paiement_remboursable('active', now()) or public.paiement_remboursable('active', now() - interval '1 second')
     or not public.paiement_remboursable('cancelled', now() - interval '3 days')
     or not public.paiement_a_venir(maintenant + interval '1 hour', now() - interval '23 hours')
     or public.paiement_a_venir(maintenant - interval '1 hour', now() - interval '25 hours')
     or not public.paiement_a_venir(maintenant - interval '1 hour', now() + interval '5 hours') then
    raise exception 'ECHEC : la règle du remboursement ne dit pas juste';
  end if;
end
$v$;

select 'paiements_a_rendre' as controle, 'OK' as verdict,
       'une place payée qui n''aura pas lieu est marquée « à rendre », quel que soit le chemin' as detail;

commit;
