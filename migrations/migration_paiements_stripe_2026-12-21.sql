-- ═══════════════════════════════════════════════════════════════════════════
-- PAIEMENTS — LA PLACE D'UNE ACTIVITÉ PAYANTE, PAR STRIPE (2026-12-21)
--
-- Benjamin : « il faut que tu crées et mettes en place dans l'application tout le
-- système monétaire avec Stripe (10 % de commission sur chaque événement) ».
-- Ses choix du même jour : billets seulement · les frais bancaires de Stripe à
-- l'organisateur · remboursement jusqu'à 24 h avant.
--
-- Le modèle (détail : docs/journal/paiements.md) :
--   · le participant paie l'ORGANISATEUR sur le compte Stripe de celui-ci
--     (paiement direct de Stripe Connect), PASSIO prélève 10 % ;
--   · PASSIO ne garde ni solde ni monnaie interne (ADR-009) ;
--   · aucun montant ne vient du client : le prix se lit dans `events.price`.
--
-- Ce que cette migration pose — et RIEN d'autre (aucune table existante n'est
-- modifiée, aucun droit existant ne bouge) :
--   1. `paiement_comptes`  : le compte Stripe d'un organisateur ;
--   2. `event_paiements`   : une ligne par place payée (ou en cours) ;
--   3. `paiement_contexte` : ce que la fonction Edge doit savoir pour décider.
-- Les deux tables n'ont AUCUN droit client : ni `anon` ni `authenticated` ne les
-- lisent ni ne les écrivent. Seule la fonction Edge `paiements` (service_role)
-- y touche — l'état « payé » ne s'écrit que sur un événement signé par Stripe.
--
-- `event_paiements` n'a pas de clé étrangère vers `profiles` ni `events` : une
-- pièce comptable survit au compte et à l'activité (conservation légale).
-- `paiement_comptes`, lui, part avec le compte.
--
-- Retour arrière (tant qu'aucune place n'a été payée) :
--   drop function public.paiement_contexte(text, text);
--   drop table public.event_paiements; drop table public.paiement_comptes;
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- 0. Prérequis ---------------------------------------------------------------
do $$
begin
  if to_regclass('rencontres_prive.accords') is null then
    raise exception 'prerequis absent : rencontres_prive.accords (validation des participants)';
  end if;
  if to_regprocedure('rencontres_prive.bloque(text,text)') is null then
    raise exception 'prerequis absent : rencontres_prive.bloque(text,text)';
  end if;
end $$;

-- 1. Le compte Stripe d'un organisateur --------------------------------------
create table if not exists public.paiement_comptes (
  user_id           text primary key references public.profiles(id) on delete cascade,
  stripe_account_id text not null unique,
  -- `charges_enabled` de Stripe : le compte peut encaisser. Écrit par le webhook
  -- `account.updated` et par la relecture du compte, jamais par le client.
  pret              boolean not null default false,
  dossier_envoye    boolean not null default false,
  cree_le           timestamptz not null default now(),
  maj               timestamptz not null default now()
);
alter table public.paiement_comptes enable row level security;
revoke all on table public.paiement_comptes from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.paiement_comptes to service_role;
comment on table public.paiement_comptes is
  'Compte Stripe (Connect) d''un organisateur. Aucun droit client : lu et écrit par la fonction Edge paiements (service_role). 2026-12-21.';

-- 2. Une place payée ---------------------------------------------------------
create table if not exists public.event_paiements (
  id                    text primary key default ('pay_' || replace(gen_random_uuid()::text, '-', '')),
  event_id              text not null,
  user_id               text not null,
  organisateur_id       text not null,
  stripe_account_id     text not null,
  titre                 text,
  montant_centimes      integer not null check (montant_centimes between 100 and 100000),
  commission_centimes   integer not null check (commission_centimes > 0 and commission_centimes < montant_centimes),
  devise                text not null default 'eur' check (devise = 'eur'),
  statut                text not null default 'en_cours'
                        check (statut in ('en_cours', 'paye', 'rembourse', 'abandonne')),
  stripe_session_id     text unique,
  stripe_session_url    text,
  stripe_payment_intent text,
  session_expire_le     timestamptz,
  cree_le               timestamptz not null default now(),
  paye_le               timestamptz,
  rembourse_le          timestamptz,
  maj                   timestamptz not null default now()
);
-- UNE place vivante par personne et par activité : deux « Payer » simultanés ne
-- font pas deux paiements — le second insert est refusé (23505).
create unique index if not exists event_paiements_une_place
  on public.event_paiements (event_id, user_id) where statut in ('en_cours', 'paye');
create index if not exists event_paiements_par_activite on public.event_paiements (event_id, statut);
create index if not exists event_paiements_par_intention on public.event_paiements (stripe_payment_intent)
  where stripe_payment_intent is not null;
alter table public.event_paiements enable row level security;
-- `service_role` compris : sur Supabase, les droits par défaut du schéma lui donnent TOUT sur une
-- table neuve. Une pièce comptable ne se supprime pas — on retire, puis on rend lire, créer, modifier.
revoke all on table public.event_paiements from public, anon, authenticated, service_role;
grant select, insert, update on table public.event_paiements to service_role;
comment on table public.event_paiements is
  'Place payée d''une activité (Stripe Connect, paiement direct, commission PASSIO 10 %). Aucun droit client ; « paye » ne s''écrit que sur un webhook Stripe signé. Pièce comptable : pas de suppression, pas de cascade. 2026-12-21.';

-- 3. Ce que la fonction Edge doit savoir pour décider ------------------------
-- UN appel, UNE lecture cohérente : l'activité, le rôle de la personne, sa
-- participation VALIDÉE (les accords vivent dans un schéma que PostgREST
-- n'expose pas), le compte Stripe de l'organisateur, la place déjà payée.
-- Réservée à service_role : elle prend l'identité en paramètre.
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
                                             'stripe_account_id', p.stripe_account_id)
                     from public.event_paiements p
                    where p.event_id = e.id and p.user_id = p_user_id and p.statut in ('en_cours', 'paye'))
    )
    from public.events e where e.id = p_event_id
  ), jsonb_build_object('existe', false));
$$;
revoke all on function public.paiement_contexte(text, text) from public, anon, authenticated;
grant execute on function public.paiement_contexte(text, text) to service_role;

-- 4. Contrôles ---------------------------------------------------------------
select 'Les deux tables existent, RLS activée' as controle,
       case when (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                   where n.nspname = 'public' and c.relname in ('paiement_comptes', 'event_paiements')
                     and c.relrowsecurity) = 2 then 'OK' else 'ECHEC' end as valeur
union all
select 'Aucun droit client sur les tables',
       case when not exists (select 1 from information_schema.role_table_grants
                              where table_schema = 'public' and table_name in ('paiement_comptes', 'event_paiements')
                                and grantee in ('anon', 'authenticated', 'PUBLIC')) then 'OK' else 'ECHEC' end
union all
select 'Aucune policy (seul service_role passe)',
       case when not exists (select 1 from pg_policies where schemaname = 'public'
                              and tablename in ('paiement_comptes', 'event_paiements')) then 'OK' else 'ECHEC' end
union all
select 'paiement_contexte fermée aux clients',
       case when not has_function_privilege('anon', 'public.paiement_contexte(text,text)', 'execute')
             and not has_function_privilege('authenticated', 'public.paiement_contexte(text,text)', 'execute')
             and has_function_privilege('service_role', 'public.paiement_contexte(text,text)', 'execute')
            then 'OK' else 'ECHEC' end
union all
select 'Une activité inconnue ne rend rien',
       case when public.paiement_contexte('__aucune__', '__personne__') = jsonb_build_object('existe', false)
            then 'OK' else 'ECHEC' end
union all
select 'Une place payée ne se supprime pas, même en service_role',
       case when not has_table_privilege('service_role', 'public.event_paiements', 'delete')
             and not has_table_privilege('service_role', 'public.event_paiements', 'truncate')
             and has_table_privilege('service_role', 'public.event_paiements', 'select, insert, update')
            then 'OK' else 'ECHEC' end
union all
select 'Une seule place vivante par personne et par activité',
       case when exists (select 1 from pg_indexes where schemaname = 'public'
                          and indexname = 'event_paiements_une_place' and indexdef ilike '%unique%') then 'OK' else 'ECHEC' end;

commit;
