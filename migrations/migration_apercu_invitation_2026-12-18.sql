-- ═══════════════════════════════════════════════════════════════════════════
-- APERÇU D'UNE INVITATION PRIVÉE, SANS COMPTE (2026-12-18)
--
-- Benjamin : « quand on crée et envoie un événement, il faut que ça ouvre
-- direct la page de l'événement, même si la personne n'a pas l'app ».
--
-- `rejoindre_par_code` exige un compte : un visiteur qui ouvrait `#ic-<id>.<code>`
-- ne voyait donc RIEN de l'activité. `apercu_invitation_activite` rend, à qui
-- présente le BON code (deux `gen_random_uuid` : ni devinable, ni
-- énumérable), de quoi décider de venir : titre, date, ville, lieu, description,
-- photo, prix, prénom de l'organisation.
--
-- CE QU'ELLE NE REND PAS : l'adresse exacte, le contact, le lien externe, les
-- coordonnées, les identifiants de compte, la liste ou le nombre des inscrits.
-- Elle n'écrit rien (STABLE) et n'inscrit personne. Tout refus rend `null`,
-- sans motif. Renouveler le lien, annuler l'activité ou la rendre publique
-- ferme l'aperçu. Aucune policy, aucun droit de table ne change.
--
-- RETOUR ARRIÈRE : drop function public.apercu_invitation_activite(text, text);
-- (le client retombe alors sur une page d'invitation sans détails).
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $garde$
begin
  if to_regclass('public.event_codes_invitation') is null or to_regclass('public.event_invites_retires') is null then
    raise exception 'apercu_invitation : event_codes_invitation ou event_invites_retires absente (migrations activites_privees suite et retraits)';
  end if;
end
$garde$;

create or replace function public.apercu_invitation_activite(p_event_id text, p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'titre', e.title,
    'emoji', e.emoji,
    'debut', e.date_at,
    'fin', e.end_at,
    'ville', e.city,
    'lieu', e.venue,
    'description', left(e.description, 1500),
    'photo', e.cover_url,
    'prix', e.price,
    'organisateur', (select p.first_name from public.profiles p where p.id = coalesce(e.organizer_id, e.author_id)))
  from public.events e
  join public.event_codes_invitation k on k.event_id = e.id
  where p_code ~ '^[0-9a-f]{64}$'
    and e.id = p_event_id
    and k.code = p_code
    and e.visibilite = 'privee'
    and e.status = 'active'
    -- Un compte retiré par l'organisation ne revoit pas l'aperçu une fois
    -- connecté. Sans compte, le lien est un secret au porteur : le renouveler.
    and not exists (select 1 from public.event_invites_retires r
                     where r.event_id = e.id and r.user_id = (auth.uid())::text);
$$;
revoke all on function public.apercu_invitation_activite(text, text) from public;
grant execute on function public.apercu_invitation_activite(text, text) to anon, authenticated, service_role;

create temp table _verdict_apercu_invitation on commit drop as
select * from (values
  (1, 'SECURITY DEFINER, search_path figé, lecture seule',
     exists (select 1 from pg_proc where oid = 'public.apercu_invitation_activite(text,text)'::regprocedure
              and prosecdef and provolatile = 's' and proconfig @> array['search_path=""'])),
  (2, 'exige le code, une activité privée et active',
     pg_get_functiondef('public.apercu_invitation_activite(text,text)'::regprocedure) like '%k.code = p_code%'
     and pg_get_functiondef('public.apercu_invitation_activite(text,text)'::regprocedure) like '%e.visibilite = ''privee''%'
     and pg_get_functiondef('public.apercu_invitation_activite(text,text)'::regprocedure) like '%e.status = ''active''%'),
  (3, 'ni adresse, ni contact, ni lien externe',
     pg_get_functiondef('public.apercu_invitation_activite(text,text)'::regprocedure) !~ 'address|contact|external_link'),
  (4, 'la table des codes reste fermée aux clients',
     not has_table_privilege('anon', 'public.event_codes_invitation', 'select')
     and not has_table_privilege('authenticated', 'public.event_codes_invitation', 'select'))
) as v(n, controle, ok_bool);

alter table _verdict_apercu_invitation add column verdict text;
update _verdict_apercu_invitation set verdict = case when ok_bool then 'OK' else 'ECHEC' end;
select n, controle, verdict from _verdict_apercu_invitation order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_apercu_invitation where verdict <> 'OK') then
    raise exception 'apercu_invitation : verdict en ECHEC — rien n''est validé';
  end if;
end
$verdict$;

commit;
