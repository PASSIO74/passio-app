-- ═══════════════════════════════════════════════════════════════════════════
-- VRAIS NOMS — FIN DE L'ANONYMAT SUR PASSIO (2026-12-16, décision de Benjamin)
--
-- Principe : sur PASSIO, chaque compte porte le vrai prénom et le vrai nom de
-- la personne. Plus de pseudo affiché.
--
--   · `profiles.first_name` / `profiles.last_name` : prénom et nom déclarés.
--   · `profiles.username` (le nom AFFICHÉ partout) n'est plus choisi par le
--     client : le serveur l'écrit lui-même, « Prénom Nom ». Tant que le compte
--     n'a pas déclaré son vrai nom, il s'affiche « Membre en vérification ».
--   · `profiles.identite_statut` : 'a_completer' → 'declare' (le membre a donné
--     son prénom et son nom) → 'verifie' (pièce d'identité contrôlée, phase 2 ;
--     seul le serveur, sans jeton de membre, peut poser 'verifie'). Un nom
--     vérifié est figé : le client ne peut plus le changer.
--   · Les pseudos des comptes existants sont MASQUÉS, pas détruits : ils sont
--     recopiés dans `pseudos_masques`, table sans aucun droit client (RLS, ni
--     policy ni GRANT). Retour arrière possible (voir en bas).
--   · Les autres tables qui recopient le nom (video_lives, event_comments,
--     cdv_live_comments, step_interactions) le reçoivent par
--     `propager_identite_affichage()`, déclenché désormais sur TOUT changement
--     de `username`, y compris celui que ce trigger pose lui-même (l'ancien
--     `AFTER UPDATE OF username` ne voyait que les colonnes nommées dans la
--     requête, pas celles qu'un trigger BEFORE réécrit).
--   · Pré-remplissage : un compte neuf dont les métadonnées d'inscription
--     portent `first_name`/`last_name` (formulaire PASSIO) ou
--     `given_name`/`family_name` (Google) est déclaré dès sa création.
--
-- Compatible avec l'ANCIEN client : il continue d'envoyer `username`, que le
-- serveur remplace. Aucune colonne n'est retirée.
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- 1. Colonnes ----------------------------------------------------------------
alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists identite_statut text not null default 'a_completer',
  add column if not exists identite_declaree_le timestamptz;

alter table public.profiles drop constraint if exists profiles_identite_statut_forme;
alter table public.profiles add constraint profiles_identite_statut_forme
  check (identite_statut in ('a_completer', 'declare', 'verifie'));

grant select (first_name, last_name, identite_statut) on public.profiles to anon, authenticated;
grant insert (first_name, last_name), update (first_name, last_name) on public.profiles to authenticated;

-- 2. Archive privée des pseudos masqués ------------------------------------
create table if not exists public.pseudos_masques (
  id text primary key references public.profiles(id) on delete cascade,
  username text not null,
  masque_le timestamptz not null default now()
);
alter table public.pseudos_masques enable row level security;
revoke all on public.pseudos_masques from anon, authenticated;
comment on table public.pseudos_masques is
  'Pseudos des comptes créés avant les vrais noms (2026-12-16). Aucun droit client. Supprimée de fait avec le compte (cascade).';

-- 3. Normalisation d'une partie du nom ---------------------------------------
-- Lettres (latin, accents compris), séparées par UN espace, apostrophe ou tiret.
-- 2 à 30 caractères. Vide → NULL. Invalide → exception, ou NULL si p_souple.
create or replace function public.vrai_nom_normaliser(p text, p_souple boolean default false)
returns text language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  if p is null then return null; end if;
  s := btrim(regexp_replace(p, '\s+', ' ', 'g'));
  s := replace(s, '’', '''');
  if s = '' then return null; end if;
  if char_length(s) between 2 and 30
     and s ~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ]+([ ''-][A-Za-zÀ-ÖØ-öø-ÿĀ-ſ]+)*$' then
    -- Tout en minuscules (« benoît ») : majuscule à chaque mot. Le reste est gardé
    -- tel quel (« DUPONT », « McLean », « de La Tour »).
    if s = lower(s) then s := initcap(s); end if;
    return s;
  end if;
  if p_souple then return null; end if;
  raise exception 'vrai_nom_invalide' using errcode = '22023',
    hint = 'Prénom et nom : 2 à 30 lettres, espaces, tirets ou apostrophes.';
end $$;

-- 4. Le serveur écrit le nom affiché -----------------------------------------
create or replace function public.profiles_vrai_nom()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb;
  privilegie boolean := auth.uid() is null;   -- migration, service_role : pas un membre
begin
  -- Création : pré-remplissage depuis les métadonnées du compte.
  if tg_op = 'INSERT' and new.first_name is null and new.last_name is null then
    select u.raw_user_meta_data into meta from auth.users u where u.id::text = new.id;
    if meta is not null then
      new.first_name := public.vrai_nom_normaliser(coalesce(meta->>'first_name', meta->>'given_name'), true);
      new.last_name  := public.vrai_nom_normaliser(coalesce(meta->>'last_name',  meta->>'family_name'), true);
    end if;
  end if;

  new.first_name := public.vrai_nom_normaliser(new.first_name);
  new.last_name  := public.vrai_nom_normaliser(new.last_name);

  -- Le statut n'appartient pas au client.
  if not privilegie then
    if tg_op = 'INSERT' then
      new.identite_statut := 'a_completer';
      new.identite_declaree_le := null;
    else
      if old.identite_statut = 'verifie'
         and (new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name) then
        raise exception 'vrai_nom_verifie_fige' using errcode = '42501';
      end if;
      new.identite_statut := old.identite_statut;
      new.identite_declaree_le := old.identite_declaree_le;
    end if;
  end if;

  if new.first_name is not null and new.last_name is not null then
    if char_length(new.first_name) + 1 + char_length(new.last_name) > 40 then
      if privilegie then
        new.first_name := null; new.last_name := null;
      else
        raise exception 'vrai_nom_trop_long' using errcode = '22001';
      end if;
    end if;
  end if;

  if new.first_name is not null and new.last_name is not null then
    -- Même règle que `profiles_username_forme` : un nom qui contient un mot
    -- réservé (admin, support…) est refusé proprement plutôt que par un 23514.
    if public.passion_plier(new.first_name || ' ' || new.last_name)
       ~ '\m(passio|moderation|moderateur|administrateur|admin|support|securite)\M' then
      if privilegie then
        new.first_name := null; new.last_name := null;
      else
        raise exception 'vrai_nom_invalide' using errcode = '22023',
          hint = 'Ce nom contient un mot réservé.';
      end if;
    end if;
  end if;

  if new.first_name is not null and new.last_name is not null then
    new.username := new.first_name || ' ' || new.last_name;
    if new.identite_statut = 'a_completer' then
      new.identite_statut := 'declare';
      new.identite_declaree_le := now();
    end if;
  elsif new.identite_statut <> 'verifie' then
    new.identite_statut := 'a_completer';
    new.identite_declaree_le := null;
    new.username := 'Membre en vérification';
  end if;
  return new;
end $$;

revoke all on function public.profiles_vrai_nom() from public, anon, authenticated;

drop trigger if exists ac_profiles_vrai_nom on public.profiles;
create trigger ac_profiles_vrai_nom
  before insert or update on public.profiles
  for each row execute function public.profiles_vrai_nom();

-- 5. La propagation voit aussi le nom posé par le serveur --------------------
drop trigger if exists trg_propager_identite on public.profiles;
create trigger trg_propager_identite
  after update on public.profiles
  for each row
  when (old.username is distinct from new.username
        or old.avatar_url is distinct from new.avatar_url
        or old.emoji is distinct from new.emoji)
  execute function public.propager_identite_affichage();

-- 6. Comptes existants -------------------------------------------------------
-- a) Archive des pseudos, AVANT de toucher à quoi que ce soit.
insert into public.pseudos_masques (id, username)
select p.id, p.username from public.profiles p
where p.first_name is null and p.username is not null
on conflict (id) do nothing;

-- b) Comptes Google : le prénom et le nom fournis par Google valent déclaration.
update public.profiles p
   set first_name = public.vrai_nom_normaliser(u.raw_user_meta_data->>'given_name', true),
       last_name  = public.vrai_nom_normaliser(u.raw_user_meta_data->>'family_name', true)
  from auth.users u
 where u.id::text = p.id
   and p.first_name is null
   and public.vrai_nom_normaliser(u.raw_user_meta_data->>'given_name', true) is not null
   and public.vrai_nom_normaliser(u.raw_user_meta_data->>'family_name', true) is not null;

-- c) Tous les autres : pseudo masqué, « Membre en vérification ».
update public.profiles set username = username where first_name is null or last_name is null;

-- 7. Contrôles ---------------------------------------------------------------
select 'Aucun pseudo encore affiché' as controle,
       case when count(*) = 0 then 'OK' else 'ECHEC' end as valeur
  from public.profiles
 where identite_statut = 'a_completer' and username <> 'Membre en vérification'
union all
select 'Pseudos archivés avant masquage',
       case when (select count(*) from public.pseudos_masques) >=
                 (select count(*) from public.profiles where identite_statut = 'a_completer')
            then 'OK' else 'ECHEC' end
union all
select 'Nom affiché = prénom + nom pour les comptes déclarés',
       case when count(*) = 0 then 'OK' else 'ECHEC' end
  from public.profiles
 where identite_statut <> 'a_completer' and username <> first_name || ' ' || last_name
union all
select 'Archive sans aucun droit client',
       case when not exists (
         select 1 from information_schema.table_privileges
          where table_schema = 'public' and table_name = 'pseudos_masques'
            and grantee in ('anon', 'authenticated')) then 'OK' else 'ECHEC' end;

commit;

-- RETOUR ARRIÈRE (à n'exécuter qu'en cas d'abandon de la décision) :
-- begin;
-- drop trigger if exists ac_profiles_vrai_nom on public.profiles;
-- update public.profiles p set username = m.username from public.pseudos_masques m where m.id = p.id;
-- commit;
