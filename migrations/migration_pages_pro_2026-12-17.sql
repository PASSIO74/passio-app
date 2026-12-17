-- ═══════════════════════════════════════════════════════════════════════════
-- PAGES PRO — CLUBS, ASSOCIATIONS, ENTREPRISES, ARTISTES (2026-12-17)
--
-- Décision de Benjamin : les vrais noms sont obligatoires pour chaque COMPTE
-- (migration du 2026-12-16), et les pros ne doivent pas être pénalisés. Un club
-- ne parle pas en nom propre : il parle par une PAGE.
--
--   · Un compte = toujours une personne, prénom et nom. Rien ne change.
--   · Une page (`pages`) = une entité. Son NOM est affiché en principal. Elle
--     n'existe pas sans au moins un compte réel derrière elle (`page_membres`,
--     rôle 'proprietaire'), affiché « Géré par Prénom Nom ».
--   · Une publication faite « en tant que » page reste écrite par la PERSONNE
--     (`posts.author_id` inchangé, toutes les règles de `posts` s'appliquent) ;
--     `publications_pages` dit seulement au nom de quelle page. La carte affiche
--     « Nom de la page · via Prénom N. » : on sait toujours quel humain a écrit.
--
-- RÈGLES SERVEUR (le client ne fait que les afficher) :
--   · créer une page : `creer_page()` seulement — identité déclarée exigée
--     ('declare' ou 'verifie'), 5 pages au plus par personne ;
--   · le nom d'une page : 2 à 50 caractères, ni lien, ni balise, ni mot réservé,
--     et JAMAIS le nom d'une autre personne inscrite (on ne recrée pas un pseudo
--     anonyme, ni l'identité de quelqu'un d'autre) ;
--   · `verification` n'appartient qu'au serveur (phase 2 : SIRET / RNA) ;
--   · une page sans propriétaire disparaît (suppression de compte comprise),
--     ses attributions avec elle — les publications restent celles de la personne.
--
-- Aucune table n'est publiée en temps réel. Aucune colonne existante n'est
-- touchée : l'ancien client continue de fonctionner tel quel.
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- 1. Tables -------------------------------------------------------------------
create table if not exists public.pages (
  id text primary key default ('pg_' || replace(gen_random_uuid()::text, '-', '')),
  handle text not null unique,
  nom text not null,
  type text not null,
  categorie text,
  bio text,
  emoji text not null default '🏷️',
  couleur text not null default '#7c3aed',
  verification text not null default 'non_verifiee',
  cree_le timestamptz not null default now(),
  constraint pages_type_forme check (type in ('club', 'association', 'entreprise', 'independant', 'artiste')),
  constraint pages_nom_longueur check (char_length(nom) between 2 and 50),
  constraint pages_handle_forme check (handle ~ '^[a-z0-9]{3,30}$'),
  constraint pages_categorie_longueur check (categorie is null or char_length(categorie) <= 40),
  constraint pages_bio_longueur check (bio is null or char_length(bio) <= 300),
  constraint pages_emoji_longueur check (char_length(emoji) between 1 and 8),
  constraint pages_couleur_forme check (couleur ~ '^#[0-9a-fA-F]{6}$'),
  constraint pages_verification_forme check (verification in ('non_verifiee', 'verifiee'))
);

create table if not exists public.page_membres (
  page_id text not null references public.pages(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  role text not null default 'proprietaire',
  affiche boolean not null default true,
  ajoute_le timestamptz not null default now(),
  primary key (page_id, user_id),
  constraint page_membres_role_forme check (role in ('proprietaire', 'admin', 'editeur'))
);
create index if not exists page_membres_user_idx on public.page_membres (user_id);

create table if not exists public.publications_pages (
  post_id text primary key references public.posts(id) on delete cascade,
  page_id text not null references public.pages(id) on delete cascade,
  cree_le timestamptz not null default now()
);
create index if not exists publications_pages_page_idx on public.publications_pages (page_id, cree_le desc);

-- 2. Appartenance (SECURITY DEFINER : lue depuis les policies sans récursion) --
create or replace function public.est_membre_page(p_page text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.page_membres m
     where m.page_id = p_page and m.user_id = (auth.uid())::text)
$$;

create or replace function public.est_responsable_page(p_page text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.page_membres m
     where m.page_id = p_page and m.user_id = (auth.uid())::text
       and m.role in ('proprietaire', 'admin'))
$$;

create or replace function public.est_proprietaire_page(p_page text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.page_membres m
     where m.page_id = p_page and m.user_id = (auth.uid())::text and m.role = 'proprietaire')
$$;

revoke all on function public.est_membre_page(text) from public;
revoke all on function public.est_responsable_page(text) from public;
revoke all on function public.est_proprietaire_page(text) from public;
grant execute on function public.est_membre_page(text) to anon, authenticated;
grant execute on function public.est_responsable_page(text) to anon, authenticated;
grant execute on function public.est_proprietaire_page(text) to anon, authenticated;

-- 3. Le nom d'une page, et ce que le client ne choisit pas -------------------
create or replace function public.pages_valider()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  membre boolean := auth.uid() is not null;   -- un membre, pas la migration ni le service
  plie text;
begin
  new.nom := btrim(regexp_replace(coalesce(new.nom, ''), '\s+', ' ', 'g'));
  new.nom := replace(new.nom, '’', '''');
  if char_length(new.nom) < 2 or char_length(new.nom) > 50 then
    raise exception 'page_nom_invalide' using errcode = '22023', hint = 'Le nom de la page fait 2 à 50 caractères.';
  end if;
  if new.nom ~ '[<>{}\\]' or new.nom ~* '(https?://|www\.)' or new.nom ~ '[[:cntrl:]]' then
    raise exception 'page_nom_invalide' using errcode = '22023', hint = 'Le nom de la page ne peut contenir ni lien ni caractère spécial.';
  end if;
  plie := public.passion_plier(new.nom);
  if plie = '' then
    raise exception 'page_nom_invalide' using errcode = '22023', hint = 'Le nom de la page doit contenir des lettres ou des chiffres.';
  end if;
  if plie ~ '\m(passio|moderation|moderateur|administrateur|admin|support|securite)\M' then
    raise exception 'page_nom_invalide' using errcode = '22023', hint = 'Ce nom contient un mot réservé.';
  end if;
  -- Jamais le nom d'une AUTRE personne inscrite : une page n'est pas un moyen de
  -- parler sous l'identité de quelqu'un. Son propre nom reste permis (un
  -- indépendant qui exerce sous son nom), comme celui d'un membre de la page.
  if exists (
       select 1 from public.profiles pr
        where pr.identite_statut <> 'a_completer'
          and public.passion_plier(pr.username) = plie
          and (auth.uid() is null or pr.id <> (auth.uid())::text)
          and not exists (select 1 from public.page_membres m where m.page_id = new.id and m.user_id = pr.id)) then
    raise exception 'page_nom_personne' using errcode = '22023', hint = 'Ce nom est celui d''une personne inscrite.';
  end if;

  new.categorie := nullif(btrim(coalesce(new.categorie, '')), '');
  new.bio := nullif(btrim(coalesce(new.bio, '')), '');

  if membre then
    if tg_op = 'INSERT' then
      new.verification := 'non_verifiee';
      new.cree_le := now();
    else
      new.id := old.id;
      new.handle := old.handle;
      new.verification := old.verification;
      new.cree_le := old.cree_le;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.pages_valider() from public, anon, authenticated;

drop trigger if exists ac_pages_valider on public.pages;
create trigger ac_pages_valider
  before insert or update on public.pages
  for each row execute function public.pages_valider();

-- 4. Une page sans propriétaire n'existe pas ---------------------------------
-- (suppression du compte du propriétaire, par la purge ou par la cascade de
-- `profiles` : la page part, ses attributions avec elle.)
create or replace function public.pages_sans_proprietaire()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.pages p
   where p.id in (select distinct o.page_id from anciennes o)
     and not exists (select 1 from public.page_membres m where m.page_id = p.id and m.role = 'proprietaire');
  return null;
end $$;
revoke all on function public.pages_sans_proprietaire() from public, anon, authenticated;

drop trigger if exists trg_pages_sans_proprietaire on public.page_membres;
create trigger trg_pages_sans_proprietaire
  after delete on public.page_membres
  referencing old table as anciennes
  for each statement execute function public.pages_sans_proprietaire();

-- Barrière de suppression de compte (migration du 2026-09-15) : un compte en
-- cours de suppression n'écrit plus rien, ici non plus.
drop trigger if exists zz_barriere_suppression on public.page_membres;
create trigger zz_barriere_suppression
  before insert or update on public.page_membres
  for each row execute function public.refuser_ecriture_compte_en_suppression('user_id');

-- 5. Une attribution « en tant que page » : l'auteur du post, membre de la page
create or replace function public.publications_pages_valider()
returns trigger language plpgsql security definer set search_path = '' as $$
declare auteur text;
begin
  select p.author_id into auteur from public.posts p where p.id = new.post_id;
  if auteur is null then
    raise exception 'publication_introuvable' using errcode = '23503';
  end if;
  if not exists (select 1 from public.page_membres m where m.page_id = new.page_id and m.user_id = auteur) then
    raise exception 'new row violates row-level security policy for table "publications_pages"' using errcode = '42501';
  end if;
  new.cree_le := now();
  return new;
end $$;
revoke all on function public.publications_pages_valider() from public, anon, authenticated;

drop trigger if exists ac_publications_pages_valider on public.publications_pages;
create trigger ac_publications_pages_valider
  before insert on public.publications_pages
  for each row execute function public.publications_pages_valider();

-- 6. RLS et droits -------------------------------------------------------------
alter table public.pages enable row level security;
alter table public.page_membres enable row level security;
alter table public.publications_pages enable row level security;

revoke all on public.pages from anon, authenticated;
revoke all on public.page_membres from anon, authenticated;
revoke all on public.publications_pages from anon, authenticated;

grant select on public.pages to anon, authenticated;
grant update (nom, type, categorie, bio, emoji, couleur) on public.pages to authenticated;
grant delete on public.pages to authenticated;
grant select on public.page_membres to anon, authenticated;
grant select on public.publications_pages to anon, authenticated;
grant insert (post_id, page_id), delete on public.publications_pages to authenticated;

drop policy if exists pages_lecture on public.pages;
create policy pages_lecture on public.pages for select to anon, authenticated using (true);
drop policy if exists pages_modification_responsable on public.pages;
create policy pages_modification_responsable on public.pages for update to authenticated
  using ((select public.est_responsable_page(id)))
  with check ((select public.est_responsable_page(id)) and not (select public.suppression_de_mon_compte()));
drop policy if exists pages_suppression_proprietaire on public.pages;
create policy pages_suppression_proprietaire on public.pages for delete to authenticated
  using ((select public.est_proprietaire_page(id)));

-- « Géré par » : les membres affichés sont publics ; les autres ne se voient
-- qu'entre membres de la page.
drop policy if exists page_membres_lecture on public.page_membres;
create policy page_membres_lecture on public.page_membres for select to anon, authenticated
  using (affiche or (select public.est_membre_page(page_id)));

-- Une attribution se lit si sa PUBLICATION se lit (la RLS de `posts`
-- s'applique dans la sous-requête : compte privé, blocage, masquage).
drop policy if exists publications_pages_lecture on public.publications_pages;
create policy publications_pages_lecture on public.publications_pages for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
drop policy if exists publications_pages_ecriture_auteur on public.publications_pages;
create policy publications_pages_ecriture_auteur on public.publications_pages for insert to authenticated
  with check (
    exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select (auth.uid())::text))
    and (select public.est_membre_page(page_id))
    and not (select public.suppression_de_mon_compte()));
drop policy if exists publications_pages_suppression_auteur on public.publications_pages;
create policy publications_pages_suppression_auteur on public.publications_pages for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select (auth.uid())::text)));

-- 7. Créer une page : la SEULE porte ---------------------------------------------
create or replace function public.creer_page(
  p_nom text, p_type text, p_categorie text default null, p_bio text default null, p_emoji text default null)
returns public.pages language plpgsql security definer set search_path = '' as $$
declare
  moi text := (auth.uid())::text;
  statut text;
  base text;
  candidat text;
  essai int := 0;
  ligne public.pages;
begin
  if moi is null then
    raise exception 'connexion_requise' using errcode = '42501';
  end if;
  if public.suppression_de_mon_compte() then
    raise exception 'new row violates row-level security policy for table "pages"' using errcode = '42501';
  end if;
  select pr.identite_statut into statut from public.profiles pr where pr.id = moi;
  if statut is null or statut not in ('declare', 'verifie') then
    raise exception 'identite_requise' using errcode = '42501',
      hint = 'Renseigne ton vrai prénom et ton vrai nom avant de créer une page.';
  end if;
  if (select count(*) from public.page_membres m where m.user_id = moi and m.role = 'proprietaire') >= 5 then
    raise exception 'pages_plafond' using errcode = '54000', hint = '5 pages au plus par personne.';
  end if;

  base := left(regexp_replace(public.passion_plier(coalesce(p_nom, '')), '[^a-z0-9]+', '', 'g'), 24);
  if char_length(base) < 3 then base := 'page' || base; end if;
  candidat := base;
  while exists (select 1 from public.pages pg where pg.handle = candidat) loop
    essai := essai + 1;
    if essai > 20 then
      raise exception 'page_handle_indisponible' using errcode = '23505';
    end if;
    candidat := base || (100 + floor(random() * 9900))::int::text;
  end loop;

  insert into public.pages (handle, nom, type, categorie, bio, emoji)
  values (candidat, p_nom, p_type, p_categorie, p_bio, coalesce(nullif(btrim(coalesce(p_emoji, '')), ''), '🏷️'))
  returning * into ligne;

  insert into public.page_membres (page_id, user_id, role, affiche)
  values (ligne.id, moi, 'proprietaire', true);

  return ligne;
end $$;
revoke all on function public.creer_page(text, text, text, text, text) from public, anon;
grant execute on function public.creer_page(text, text, text, text, text) to authenticated;

-- 8. Export du compte : l'appartenance aux pages part dans le dossier -----------
-- Corps de production relevé le 2026-12-17 (canal ①), à l'identique, plus UNE
-- paire : ['page_membres', 'user_id'] (même liste que `TABLES_COMPTE`, purge-compte.js,
-- et que la copie de `migration_export_instantane_2026-09-15.sql`).
create or replace function rencontres_prive.export_compte_socle(p_uid text, p_plafond integer default 5000, p_verrou bigint default null::bigint)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  paires   text[][] := array[
    ['posts', 'author_id'],
    ['post_likes', 'user_id'],
    ['post_comments', 'author_id'],
    ['post_collaborators', 'user_id'],
    ['comment_interactions', 'user_id'],
    ['comment_likes', 'user_id'],
    ['stories', 'author_id'],
    ['story_views', 'user_id'],
    ['events', 'author_id'],
    ['event_attendees', 'user_id'],
    ['event_comments', 'author_id'],
    ['event_reactions', 'user_id'],
    ['conv_messages', 'from_id'],
    ['conv_members', 'user_id'],
    ['conv_reads', 'user_id'],
    ['call_invites', 'from_id'],
    ['call_invites', 'to_id'],
    ['notifications', 'user_id'],
    ['follows', 'follower_id'],
    ['blocks', 'blocker_id'],
    ['push_subscriptions', 'user_id'],
    ['user_state', 'user_id'],
    ['user_safety', 'user_id'],
    ['user_passions', 'user_id'],
    ['passion_quotas', 'user_id'],
    ['passion_requests', 'user_id'],
    ['step_interactions', 'user_id'],
    ['video_lives', 'author_id'],
    ['page_membres', 'user_id'],
    ['cdv_lives', 'author_id'],
    ['cdv_live_steps', 'author_id'],
    ['cdv_live_comments', 'author_id'],
    ['cdv_live_reactions', 'user_id'],
    ['cdv_live_followers', 'user_id'],
    ['cdv_live_collaborators', 'user_id'],
    ['profiles', 'id']
  ];
  i         integer;
  t         text;
  c         text;
  a_created boolean;
  a_id      boolean;
  ordre     text;
  lignes    jsonb;
  attendu   bigint;
  tables    jsonb := '{}'::jsonb;
  absentes  text[] := '{}';
  plafond   integer := greatest(coalesce(p_plafond, 5000), 1);
begin
  if p_uid is null or p_uid = '' then raise exception 'export_compte_instantane : uid obligatoire'; end if;
  for i in 1 .. array_length(paires, 1) loop
    t := paires[i][1]; c := paires[i][2];
    if to_regclass('public.' || t) is null then
      absentes := absentes || (t || '.' || c);
      continue;
    end if;
    if not exists (select 1 from pg_attribute where attrelid = to_regclass('public.' || t) and attname = c and not attisdropped) then
      absentes := absentes || (t || '.' || c);
      continue;
    end if;
    a_created := exists (select 1 from pg_attribute where attrelid = to_regclass('public.' || t) and attname = 'created_at' and not attisdropped);
    a_id      := exists (select 1 from pg_attribute where attrelid = to_regclass('public.' || t) and attname = 'id' and not attisdropped);
    ordre := case when a_created and a_id then 'created_at, id' when a_id then 'id' when a_created then 'created_at' else null end;
    -- Le compte et les lignes viennent du MÊME snapshot : ils ne peuvent pas
    -- diverger. `attendu` est rendu quand même, pour que le client le confronte.
    execute format('select count(*) from public.%I where %I::text = $1', t, c) into attendu using p_uid;
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from (select * from public.%I where %I::text = $1 %s limit $2) x',
      t, c, case when ordre is null then '' else 'order by ' || ordre end)
      into lignes using p_uid, plafond;
    tables := tables || jsonb_build_object(t || '.' || c, jsonb_build_object(
      'lignes', lignes,
      'attendu', attendu,
      'tronque', attendu > plafond,
      'ordre', ordre,
      'ordre_total', a_id));
    -- La prise du banc : après la PREMIÈRE table lue, on attend le verrou. Le
    -- snapshot, lui, est déjà pris depuis le début de l'ordre appelant.
    if p_verrou is not null and i = 1 then perform pg_advisory_xact_lock(p_verrou); end if;
  end loop;
  return jsonb_build_object(
    'instantane', pg_current_snapshot()::text,
    'prise_le', now(),
    'plafond', plafond,
    'tables', tables,
    'absentes', absentes);
end $function$;
revoke all on function rencontres_prive.export_compte_socle(text, integer, bigint) from public, anon, authenticated;

-- 9. Contrôles ----------------------------------------------------------------
select 'RLS active sur les trois tables' as controle,
       case when (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                   where n.nspname = 'public' and c.relname in ('pages', 'page_membres', 'publications_pages')
                     and c.relrowsecurity) = 3 then 'OK' else 'ECHEC' end as valeur
union all
select 'Aucune écriture client directe dans page_membres',
       case when not has_table_privilege('authenticated', 'public.page_membres', 'INSERT')
             and not has_table_privilege('authenticated', 'public.page_membres', 'UPDATE')
             and not has_table_privilege('authenticated', 'public.page_membres', 'DELETE')
             and not has_table_privilege('anon', 'public.page_membres', 'INSERT') then 'OK' else 'ECHEC' end
union all
select 'Pages : création par creer_page seulement, vérification hors client',
       case when not has_table_privilege('authenticated', 'public.pages', 'INSERT')
             and not has_column_privilege('authenticated', 'public.pages', 'verification', 'UPDATE')
             and not has_column_privilege('authenticated', 'public.pages', 'handle', 'UPDATE')
             and not has_function_privilege('anon', 'public.creer_page(text, text, text, text, text)', 'EXECUTE')
            then 'OK' else 'ECHEC' end
union all
select 'Aucune des trois tables publiée en temps réel',
       case when not exists (select 1 from pg_publication_tables
                              where schemaname = 'public' and tablename in ('pages', 'page_membres', 'publications_pages'))
            then 'OK' else 'ECHEC' end
union all
select 'Barrière de suppression posée sur page_membres',
       case when exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                          where c.relname = 'page_membres' and t.tgname = 'zz_barriere_suppression' and not t.tgisinternal)
            then 'OK' else 'ECHEC' end
union all
select 'Export du compte : page_membres dans le socle, fonction fermée aux clients',
       case when position('[''page_membres'', ''user_id'']' in
                   pg_get_functiondef('rencontres_prive.export_compte_socle(text,integer,bigint)'::regprocedure)) > 0
             and not has_function_privilege('authenticated', 'rencontres_prive.export_compte_socle(text,integer,bigint)', 'EXECUTE')
             and not has_function_privilege('anon', 'rencontres_prive.export_compte_socle(text,integer,bigint)', 'EXECUTE')
            then 'OK' else 'ECHEC' end;

commit;

-- RETOUR ARRIÈRE (abandon de la fonctionnalité) — les publications restent celles
-- de leurs auteurs, seules les attributions partent :
-- begin;
-- drop function if exists public.creer_page(text, text, text, text, text);
-- drop table if exists public.publications_pages, public.page_membres, public.pages cascade;
-- drop function if exists public.pages_valider(), public.pages_sans_proprietaire(), public.publications_pages_valider(),
--   public.est_membre_page(text), public.est_responsable_page(text), public.est_proprietaire_page(text);
-- commit;
