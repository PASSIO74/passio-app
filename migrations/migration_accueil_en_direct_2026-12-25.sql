-- ════════════════════════════════════════════════════════════════════════
-- ACCUEIL PAR QR — L'ORGANISATION VOIT CHAQUE SCAN EN DIRECT (2026-12-25)
--
-- Demande de Benjamin, après les essais du réveillon : sur le téléphone qui
-- montre le QR, une icône verte quand la personne est validée, rouge quand
-- elle n'est pas invitée ou qu'il n'y a plus de place.
--
-- `node scripts/appliquer-migration.mjs migrations/migration_accueil_en_direct_2026-12-25.sql --projet <ref>`
-- UNE transaction, REJOUABLE, sans prérequis client (sans elle, l'écran du QR
-- reste celui d'avant).
--
-- LE MANQUE : une arrivée laissait une trace (`event_attendees.checked_in_at`),
-- un REFUS n'en laissait aucune : seul le téléphone qui scannait le savait.
--
-- CE QUI CHANGE, et rien d'autre :
--   · `pointage_essais` (déjà UNE ligne par personne et par activité, lue par
--     personne côté client, effacée sous 24 h par `purge_debit_ecritures`)
--     retient le dernier verdict qui n'est pas une arrivée : `verdict`,
--     `complet`, `verdict_le`. Seulement APRÈS le bon code : sans être devant
--     le QR, on n'écrit rien sur l'écran de l'organisation.
--   · `pointer_par_code` : mêmes entrées, mêmes verdicts rendus, même ordre des
--     contrôles. Elle note en plus le refus, et l'efface à l'arrivée.
--   · `accueil_direct(p_event_id)` : le nombre sur place et les 30 derniers
--     passages, pour l'organisation seule (`organise_activite`).
--
-- Retour arrière :
--| begin;
--| drop function if exists public.accueil_direct(text);
--| -- puis rejouer le bloc pointer_par_code de migration_rencontrer_serveur_2026-11-27.sql
--| alter table public.pointage_essais drop column if exists verdict, drop column if exists complet, drop column if exists verdict_le;
--| commit;
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

do $garde$
declare emp text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into emp from pg_proc p
   where p.oid = to_regprocedure('public.pointer_par_code(text,text)');
  if emp is null or to_regprocedure('public.organise_activite(text)') is null
     or to_regclass('public.pointage_essais') is null or to_regclass('rencontres_prive.accords') is null then
    raise exception 'accueil_direct : un objet attendu est absent';
  end if;
  if emp <> '72ea92116cb82459f14f30d27723b06f'
     and position('verdict_le' in pg_get_functiondef('public.pointer_par_code(text,text)'::regprocedure)) = 0 then
    raise exception 'accueil_direct : pointer_par_code a changé depuis la mesure du 2026-12-25 (md5 %) — relire avant de réécrire', emp;
  end if;
end
$garde$;

alter table public.pointage_essais
  add column if not exists verdict text,
  add column if not exists complet boolean,
  add column if not exists verdict_le timestamptz;

create or replace function public.pointer_par_code(p_event_id text, p_code text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  moi text := (auth.uid())::text;
  ev record;
  secret_att text;
  ligne record;
  n integer;
  refus text;   -- ce que la personne lit (liste fermée, inchangée)
  motif text;   -- ce que l'organisation lit
begin
  if auth.uid() is null then return 'non_connecte'; end if;
  select id, status, date_at, end_at, max_attendees into ev from public.events where id = p_event_id;
  if not found then return 'introuvable'; end if;
  insert into public.pointage_essais as e (event_id, user_id, essais) values (p_event_id, moi, 1)
  on conflict (event_id, user_id) do update
    set essais = case when e.fenetre < now() - interval '10 minutes' then 1 else e.essais + 1 end,
        fenetre = case when e.fenetre < now() - interval '10 minutes' then now() else e.fenetre end
  returning essais into n;
  if n > 10 then return 'trop_d_essais'; end if;
  select secret into secret_att from public.event_checkin_secrets where event_id = p_event_id;
  if secret_att is null or upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')) <> secret_att then return 'code_incorrect'; end if;

  if ev.status = 'cancelled' then
    refus := 'annulee';
  elsif now() < ev.date_at - interval '1 hour' or now() > coalesce(ev.end_at, ev.date_at + interval '3 hours') then
    refus := 'hors_fenetre';
  else
    select rsvp, checked_in_at into ligne from public.event_attendees where event_id = p_event_id and user_id = moi;
    if not found then refus := 'non_inscrit';
    elsif ligne.checked_in_at is not null then refus := 'deja_pointe';
    elsif ligne.rsvp = 'waitlist' then refus := 'liste_attente';
    elsif ligne.rsvp = 'declined' then refus := 'liste_attente'; motif := 'ne_vient_pas';
    end if;
  end if;
  if refus is not null then
    update public.pointage_essais
       set verdict = coalesce(motif, refus), verdict_le = clock_timestamp(),
           complet = ev.max_attendees is not null and ev.max_attendees <= (
             select count(*) from public.event_attendees a where a.event_id = p_event_id and a.rsvp = 'going')
     where event_id = p_event_id and user_id = moi;
    return refus;
  end if;

  -- Le code remis sur place est la preuve : la garde de pointage le reconnaît
  -- par ce réglage, posé autour de CETTE écriture seulement.
  perform set_config('passio.pointage_par_code', '1', true);
  update public.event_attendees set checked_in_at = now() where event_id = p_event_id and user_id = moi;
  perform set_config('passio.pointage_par_code', '', true);
  update public.pointage_essais set verdict = null, complet = null, verdict_le = null
   where event_id = p_event_id and user_id = moi;
  if ligne.rsvp = 'maybe' then
    -- Un « peut-être » présent devient inscrit si une place reste (le trigger de
    -- capacité tranche) ; sinon il reste pointé en « peut-être ».
    begin
      update public.event_attendees set rsvp = 'going' where event_id = p_event_id and user_id = moi;
    exception when others then null;
    end;
  end if;
  return 'ok';
end
$$;
revoke all on function public.pointer_par_code(text, text) from public, anon;
grant execute on function public.pointer_par_code(text, text) to authenticated, service_role;

-- Une ligne par personne : son dernier passage. `etat` : 'ok' (arrivée d'une
-- participation validée, ou déjà pointée), 'a_valider' (arrivée par le code
-- alors que la demande attend encore l'organisation), 'refuse'.
create or replace function public.accueil_direct(p_event_id text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(public.organise_activite(p_event_id), false) then
    raise exception 'reserve_organisation' using errcode = '42501';
  end if;
  return (
    with arrivees as (
      select a.user_id, a.checked_in_at at time zone 'UTC' as le,
             case when a.user_id is not distinct from e.author_id or a.user_id is not distinct from e.organizer_id
                    or exists (select 1 from rencontres_prive.accords v
                                where v.event_id = a.event_id and v.user_id = a.user_id)
                  then 'ok' else 'a_valider' end as etat
        from public.event_attendees a join public.events e on e.id = a.event_id
       where a.event_id = p_event_id and a.checked_in_at is not null
    ), passages as (
      select r.user_id, r.etat, 'arrivee'::text as motif, false as complet, r.le from arrivees r
       where not exists (select 1 from public.pointage_essais s
                          where s.event_id = p_event_id and s.user_id = r.user_id and s.verdict_le > r.le)
      union all
      select s.user_id, case when s.verdict = 'deja_pointe' then coalesce(r.etat, 'ok') else 'refuse' end,
             s.verdict, coalesce(s.complet, false), s.verdict_le
        from public.pointage_essais s left join arrivees r on r.user_id = s.user_id
       where s.event_id = p_event_id and s.verdict is not null and (r.le is null or s.verdict_le > r.le)
    ), derniers as (
      select x.user_id, x.etat, x.motif, x.complet, x.le, p.username
        from passages x left join public.profiles p on p.id = x.user_id
       order by x.le desc, x.user_id limit 30
    )
    select jsonb_build_object(
      'maintenant', clock_timestamp(),
      'sur_place', (select count(*) from arrivees),
      'passages', coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', d.user_id, 'nom', d.username, 'etat', d.etat, 'motif', d.motif, 'complet', d.complet, 'le', d.le)
        order by d.le desc, d.user_id) from derniers d), '[]'::jsonb))
  );
end
$$;
revoke all on function public.accueil_direct(text) from public, anon;
grant execute on function public.accueil_direct(text) to authenticated, service_role;

-- Verdict.
do $v$
begin
  if has_function_privilege('anon', 'public.accueil_direct(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.pointer_par_code(text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.accueil_direct(text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.pointer_par_code(text,text)', 'EXECUTE') then
    raise exception 'ECHEC : droits d''exécution inattendus';
  end if;
  if has_table_privilege('authenticated', 'public.pointage_essais', 'SELECT')
     or has_table_privilege('anon', 'public.pointage_essais', 'SELECT') then
    raise exception 'ECHEC : un client lit pointage_essais';
  end if;
end
$v$;
select 'accueil : les refus sont notés après le bon code' as controle,
  case when position('verdict_le = clock_timestamp()' in pg_get_functiondef('public.pointer_par_code(text,text)'::regprocedure)) > 0
        and (select count(*) from pg_attribute where attrelid = 'public.pointage_essais'::regclass
              and attname in ('verdict', 'complet', 'verdict_le') and not attisdropped) = 3
       then 'OK' else 'ECHEC' end as valeur
union all
select 'accueil : lecture réservée à l''organisation',
  case when position('organise_activite' in pg_get_functiondef('public.accueil_direct(text)'::regprocedure)) > 0
        and not has_function_privilege('anon', 'public.accueil_direct(text)', 'EXECUTE') then 'OK' else 'ECHEC' end;

commit;
