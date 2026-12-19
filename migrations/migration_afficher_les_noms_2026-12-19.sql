-- ═══════════════════════════════════════════════════════════════════════════
-- PLUS DE « MEMBRE EN VÉRIFICATION » : ON AFFICHE LES NOMS (2026-12-19)
--
-- Benjamin : « Ne mets pas Membre en vérification, pour l'instant on affiche
-- tout et plus tard nous mettrons les vérifications ».
--
-- Un compte sans prénom + nom déclarés s'affiche désormais, dans l'ordre :
--   1. sous le nom public qu'il avait choisi (archive `pseudos_masques`) ;
--   2. à défaut, sous le nom de son compte (Google ou inscription) ;
--   3. à défaut, sous la partie du nom déjà donnée ;
--   4. à défaut, « Nouveau membre ».
-- Jamais une adresse e-mail, jamais un mot réservé (admin, support…).
--
-- Ce qui NE CHANGE PAS : prénom et nom restent demandés (statut `a_completer`,
-- feuille de l'app) ; le client n'écrit toujours pas `username` ; un nom
-- 'verifie' reste figé ; l'archive reste sans droit client et n'est pas vidée.
-- `profiles_vrai_nom` est celle du 2026-12-17, à UNE ligne près.
--
-- Retour arrière : rejouer la section 2 de
-- migration_vrais_noms_sans_controle_2026-12-17.sql, puis
--   update public.profiles set username = username where identite_statut = 'a_completer';
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- 1. Le nom affiché en attendant --------------------------------------------
create or replace function public.nom_affiche_provisoire(p_id text, p_prenom text, p_nom text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  pseudo text;
  meta jsonb;
  candidat text;
  s text;
begin
  select m.username into pseudo from public.pseudos_masques m where m.id = p_id;
  select u.raw_user_meta_data into meta from auth.users u where u.id::text = p_id;
  foreach candidat in array array[
    pseudo, meta->>'full_name', meta->>'name', meta->>'display_name', p_prenom, p_nom
  ] loop
    continue when candidat is null;
    -- Caractères invisibles ou de sens d'écriture, contrôle, et ceux que
    -- `profiles_username_forme` interdit.
    s := regexp_replace(candidat, '[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]', '', 'g');
    s := regexp_replace(s, '[[:cntrl:]"<>`\\]', ' ', 'g');
    s := btrim(left(btrim(regexp_replace(s, '\s+', ' ', 'g')), 40));
    continue when s = '' or s ~ '[@＠]' or s = 'Membre en vérification';
    continue when public.passion_plier(s)
      ~ '\m(passio|moderation|moderateur|administrateur|admin|support|securite)\M';
    return s;
  end loop;
  return 'Nouveau membre';
end $$;

-- Lit l'archive et les comptes : appelée par le trigger seul, jamais par un client.
revoke all on function public.nom_affiche_provisoire(text, text, text) from public, anon, authenticated;

-- 2. Le serveur écrit le nom affiché ------------------------------------------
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
    new.username := public.nom_affiche_provisoire(new.id, new.first_name, new.last_name);
  end if;
  return new;
end $$;

revoke all on function public.profiles_vrai_nom() from public, anon, authenticated;

-- 3. Comptes existants : le trigger recalcule leur nom (et le propage) --------
update public.profiles set username = username where identite_statut = 'a_completer';

-- 4. Contrôles ---------------------------------------------------------------
select 'Plus aucun « Membre en vérification »' as controle,
       case when not exists (select 1 from public.profiles where username = 'Membre en vérification')
            then 'OK' else 'ECHEC' end as valeur
union all
select 'Aucune adresse e-mail affichée pour un compte à compléter',
       case when not exists (select 1 from public.profiles
                              where identite_statut = 'a_completer' and username ~ '[@＠]')
            then 'OK' else 'ECHEC' end
union all
select 'Un compte déclaré garde « Prénom Nom »',
       case when not exists (select 1 from public.profiles
                              where identite_statut <> 'a_completer'
                                and username is distinct from first_name || ' ' || last_name)
            then 'OK' else 'ECHEC' end
union all
select 'La lecture de l''archive reste hors de portée du client',
       case when has_function_privilege('anon', 'public.nom_affiche_provisoire(text,text,text)', 'execute')
              or has_function_privilege('authenticated', 'public.nom_affiche_provisoire(text,text,text)', 'execute')
            then 'ECHEC' else 'OK' end
union all
select 'Le trigger est toujours en place',
       case when exists (select 1 from pg_trigger where tgname = 'ac_profiles_vrai_nom'
                          and tgrelid = 'public.profiles'::regclass) then 'OK' else 'ECHEC' end;

commit;
