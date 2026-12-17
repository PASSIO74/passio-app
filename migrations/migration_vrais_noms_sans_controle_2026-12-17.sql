-- ═══════════════════════════════════════════════════════════════════════════
-- VRAIS NOMS — PAS DE CONTRÔLE DE FORME POUR L'INSTANT (2026-12-17)
--
-- Benjamin : « nous avons mis l'application obligatoire avec nom et prénom mais
-- pour l'instant enlève le contrôle de vérification, on contrôlera plus tard ».
--
-- Ce qui RESTE (migration_vrais_noms_2026-12-16) :
--   · prénom ET nom obligatoires (sinon « Membre en vérification » + feuille) ;
--   · le serveur écrit seul `username` = « Prénom Nom » (pas de pseudo) ;
--   · le statut d'identité hors de portée du client, nom 'verifie' figé ;
--   · le refus d'un mot réservé (admin, support…), qu'exige `profiles_username_forme`.
--
-- Ce qui PART : la règle de forme (lettres seulement, 2 caractères minimum) et
-- les refus `vrai_nom_invalide` / `vrai_nom_trop_long` qui en découlaient.
-- Les limites techniques s'appliquent désormais EN SILENCE, sans jamais refuser :
--   · caractères de contrôle et `" < > ` \` retirés (le nom est recopié dans du
--     HTML ; `profiles_username_forme` les interdit) ;
--   · 30 caractères par partie, 40 au total (le NOM est coupé).
--
-- Retour arrière : rejouer les sections 3 et 4 de migration_vrais_noms_2026-12-16.sql.
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- 1. Normalisation sans refus ------------------------------------------------
-- `p_souple` est gardé pour la signature (appels existants) : sans effet.
create or replace function public.vrai_nom_normaliser(p text, p_souple boolean default false)
returns text language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  if p is null then return null; end if;
  s := regexp_replace(p, '[[:cntrl:]"<>`\\]', ' ', 'g');
  s := btrim(regexp_replace(s, '\s+', ' ', 'g'));
  s := replace(s, '’', '''');
  s := btrim(left(s, 30));
  if s = '' then return null; end if;
  -- Tout en minuscules (« benoît ») : majuscule à chaque mot. Le reste est gardé
  -- tel quel (« DUPONT », « McLean », « de La Tour »).
  if s = lower(s) then s := initcap(s); end if;
  return s;
end $$;

-- 2. Le serveur écrit le nom affiché (40 caractères : on coupe, on ne refuse plus)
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

  if new.first_name is not null and new.last_name is not null
     and char_length(new.first_name) + 1 + char_length(new.last_name) > 40 then
    -- Le prénom fait 30 au plus : il reste toujours au moins 9 caractères au nom.
    new.last_name := nullif(btrim(left(new.last_name, 40 - char_length(new.first_name) - 1)), '');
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

-- 3. Contrôles ---------------------------------------------------------------
select 'Un nom avec chiffre ou une seule lettre est accepté' as controle,
       case when public.vrai_nom_normaliser('Z0rro') = 'Z0rro'
             and public.vrai_nom_normaliser('X') = 'X' then 'OK' else 'ECHEC' end as valeur
union all
select 'Les caractères dangereux sont retirés sans refus',
       case when public.vrai_nom_normaliser('Léa "<b>"') = 'Léa b' then 'OK' else 'ECHEC' end
union all
select 'Un prénom vide reste vide (le nom reste obligatoire)',
       case when public.vrai_nom_normaliser('   ') is null then 'OK' else 'ECHEC' end
union all
select 'Le trigger est toujours en place',
       case when exists (select 1 from pg_trigger where tgname = 'ac_profiles_vrai_nom'
                          and tgrelid = 'public.profiles'::regclass) then 'OK' else 'ECHEC' end;

commit;
