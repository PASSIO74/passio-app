-- ═══════════════════════════════════════════════════════════════════════════
-- AGENT DE MODÉRATION — la file d'examen, le masquage des commentaires et des
-- réponses, la contestation (2026-12-23, demande de Benjamin : « je veux que
-- cela soit automatisé »)
--
-- Jusqu'ici : une PUBLICATION signalée par trois comptes anciens était masquée
-- (pré-tri du 01/11), tout le reste attendait que l'éditeur ouvre son
-- téléphone, et ni un commentaire ni une réponse ne pouvaient être masqués.
-- Personne ne LISAIT ce qui se publiait.
--
-- L'agent (supabase/functions/_shared/moderation-agent.js, porté par la
-- fonction `pilotage`, action `moderation`) lit le TEXTE du fil — chaque
-- publication (son texte, ses incrustations, ce qu'elle partage), chaque
-- commentaire, chaque réponse — à sa création, à sa modification et à son
-- signalement, et MASQUE ce qui est gravement contraire aux règles. Cette
-- migration est ce que la BASE lui doit, et ce qu'elle lui refuse :
--
--   · `moderation_cible(type, id)` : la SEULE lecture d'une cible — son auteur,
--     son texte, ses textes joints, son contexte. Trois types : `post`,
--     `comment`, `reply` (une réponse est une ligne `comment_interactions`).
--   · `moderation_file` : ce qui attend d'être lu. Remplie par des déclencheurs
--     qui n'échouent JAMAIS vers l'appelant : une file en panne ne retient pas
--     une publication. Un signalement n'y entre que si sa cible EXISTE, et une
--     fois. Ce qui était déjà publié y entre UNE fois, sous l'origine
--     « amorce » : lu, remonté si grave, jamais masqué seul.
--   · `moderation_prendre` : le lot d'un passage. Personne ne monopolise
--     l'agent : au plus un quart du lot par auteur, un quota d'examens par
--     auteur et par jour, les signalements bornés à 40 % du plafond du jour.
--   · `moderation_examens` : ce que l'agent a conclu — catégorie, gravité,
--     confiance, suite. JAMAIS le texte jugé : il se relit dans sa table.
--   · `contenus_masques` gagne `source` (signalements · agent · pilote), `motif`
--     (liste fermée) et `conteste_le` ; commentaires et réponses s'y masquent
--     aussi (policies RESTRICTIVES, comme `post_masque`).
--   · `moderation_conclure` : le SEUL chemin par lequel l'agent masque. Elle
--     relit TOUT ce qui l'autorise au moment d'écrire : l'interrupteur, le
--     mode, l'étalonnage, que le texte n'a pas changé pendant l'examen, et les
--     plafonds, comptés sous verrou (10 par heure, 40 par jour demandés ; 20 et
--     100 au plus, quoi que demande l'appelant). Ce qu'un humain a tranché
--     n'est jamais remasqué. L'auteur est prévenu, avec le motif.
--   · `contester_masquage` : l'auteur conteste d'un toucher ; le pilote tranche.
--   · `moderation_trancher` / `moderation_avis` : les deux gestes du pilote.
--
-- Ce que l'agent ne peut PAS faire, parce qu'aucune fonction ne le lui donne :
-- supprimer un contenu, suspendre un compte, classer « sans suite » le
-- signalement d'un membre. Masquer n'est pas supprimer : l'auteur voit encore
-- son contenu, et le pilote rétablit d'un toucher tant qu'il n'a pas tranché.
--
-- Hors de son champ (dit au pilote et dans les textes légaux) : les images et
-- les vidéos, les messages privés, les stories, les profils, les activités et
-- leurs commentaires.
--
-- Minuteur : `moderation_passage` toutes les 2 min — il n'appelle la fonction
-- que si la file n'est pas vide (ou à l'heure et à la demie, pour le battement).
-- Posé seulement par le script officiel, sur un projet que Vault déclare servi
-- par ses fonctions (même règle que `pilotage_veille`). `purge_moderation`,
-- chaque nuit.
--
-- Canal ③ d'ADR-012 : node scripts/appliquer-migration.mjs migrations/migration_moderation_agent_2026-12-23.sql --projet njkiyoklssvefstljemx
-- REJOUABLE. L'ancien client et l'ancienne fonction `pilotage` vivent sans elle
-- et avec elle (colonnes ajoutées avec défaut, rien de retiré).
-- RETOUR ARRIÈRE (l'agent s'arrête, les contenus masqués par lui redeviennent visibles) :
--   select cron.unschedule(jobid) from cron.job where jobname in ('moderation_passage','purge_moderation');
--   drop trigger if exists trg_moderation_file on public.posts;
--   drop trigger if exists trg_moderation_file_maj on public.posts;
--   drop trigger if exists trg_moderation_file on public.post_comments;
--   drop trigger if exists trg_moderation_file_maj on public.post_comments;
--   drop trigger if exists trg_moderation_file on public.comment_interactions;
--   drop trigger if exists trg_moderation_file_maj on public.comment_interactions;
--   drop trigger if exists trg_moderation_file_signalement on public.reports;
--   drop policy if exists "Masquage des commentaires" on public.post_comments;
--   drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
--   drop policy if exists "Masquage des reponses" on public.comment_interactions;
--   delete from public.contenus_masques where source <> 'signalements' or target_type <> 'post';
--   drop function if exists public.moderation_mettre_en_file(), public.moderation_signalement_en_file(),
--     public.commentaire_masque(text), public.commentaire_en_moderation(text), public.reponse_masquee(text),
--     public.moderation_libelle(text), public.moderation_json(text), public.moderation_textes_json(jsonb),
--     public.moderation_date_reponse(text), public.moderation_cible(text,text),
--     public.moderation_signalements_de(text,text,boolean), public.moderation_poser_masque(text,text,text,text),
--     public.moderation_prendre(integer,integer,integer),
--     public.moderation_conclure(text,text,timestamptz,text,text,text,integer,boolean,text,text,text,integer,integer),
--     public.moderation_relacher(text,text,timestamptz,integer,text,boolean), public.moderation_agent_etat(),
--     public.moderation_noter_etalonnage(jsonb), public.moderation_battre(jsonb), public.moderation_sonner(text,integer),
--     public.moderation_regler(boolean,text,boolean), public.moderation_etat(), public.moderation_trancher(text,text,text),
--     public.moderation_avis(bigint,text), public.contester_masquage(text), public.moderation_purger();
--   drop table if exists public.moderation_examens, public.moderation_file, public.moderation_debit, public.moderation_reglages;
--   (les colonnes source / motif / conteste_le de contenus_masques peuvent rester : elles ont un défaut ;
--    `trg_reports_pretri` garde sa garde « ne prévient que s'il masque » : elle ne dépend de rien d'ici.)
-- BANC : tests/sql/migration-moderation-agent.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ─── ① L'état du masquage : qui a masqué, pourquoi, et la contestation ──────
alter table public.contenus_masques add column if not exists source text not null default 'signalements';
alter table public.contenus_masques add column if not exists motif text;
alter table public.contenus_masques add column if not exists conteste_le timestamptz;
alter table public.contenus_masques drop constraint if exists contenus_masques_source_check;
alter table public.contenus_masques add constraint contenus_masques_source_check check (source in ('signalements', 'agent', 'pilote'));
alter table public.contenus_masques drop constraint if exists contenus_masques_motif_check;
alter table public.contenus_masques add constraint contenus_masques_motif_check
  check (motif is null or motif in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite'));
alter table public.contenus_masques drop constraint if exists contenus_masques_cible_check;
alter table public.contenus_masques add constraint contenus_masques_cible_check
  check (target_type in ('post', 'comment', 'reply') and char_length(target_id) <= 120);

-- ─── ② Réglages, file, examens, débit : service_role seul ────────────────────
create table if not exists public.moderation_reglages (
  id boolean primary key default true check (id),
  actif boolean not null default true,
  mode text not null default 'applique' check (mode in ('applique', 'observation')),
  etalonnage jsonb,
  battement jsonb,
  -- Depuis quand le modèle ne répond plus (nul : il répond), et la dernière sonnerie de chaque genre.
  panne_depuis timestamptz,
  sonneries jsonb not null default '{}'::jsonb,
  amorce_le timestamptz,
  maj_le timestamptz not null default now()
);
insert into public.moderation_reglages (id) values (true) on conflict (id) do nothing;

create table if not exists public.moderation_file (
  target_type text not null check (target_type in ('post', 'comment', 'reply')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null default 'publication' check (origine in ('publication', 'signalement', 'amorce')),
  -- L'auteur de la cible, recopié à l'entrée : c'est lui qui borne le lot (personne ne monopolise l'agent).
  auteur text,
  entre_le timestamptz not null default now(),
  pris_le timestamptz,
  essais integer not null default 0,
  primary key (target_type, target_id)
);
create index if not exists moderation_file_entre_le on public.moderation_file (entre_le);

create table if not exists public.moderation_examens (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('post', 'comment', 'reply')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null check (origine in ('publication', 'signalement', 'amorce')),
  examine_le timestamptz not null default now(),
  gravite text check (gravite in ('aucune', 'douteux', 'grave')),
  categorie text check (categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite', 'aucune')),
  confiance integer check (confiance between 0 and 100),
  -- L'auteur semble aller mal : dit au pilote quelle que soit la suite. Effacé au bout de 30 jours.
  detresse boolean not null default false,
  suite text not null check (suite in ('rien', 'masque', 'a_voir')),
  raison text check (raison is null or raison ~ '^[a-z_]{1,40}$'),
  revision text check (revision is null or char_length(revision) <= 60),
  avis text check (avis in ('masquer', 'rien')),
  avis_le timestamptz
);
create index if not exists moderation_examens_cible on public.moderation_examens (target_type, target_id, examine_le desc);
create index if not exists moderation_examens_le on public.moderation_examens (examine_le);
create index if not exists moderation_examens_a_voir on public.moderation_examens (examine_le desc) where suite = 'a_voir' and avis is null;

-- Combien de textes d'un auteur l'agent a lus ce jour-là. Un nombre, rien d'autre ; 3 jours.
create table if not exists public.moderation_debit (
  auteur text not null check (char_length(auteur) <= 120),
  jour date not null,
  examens integer not null default 0,
  primary key (auteur, jour)
);

do $droits$
declare t text;
begin
  foreach t in array array['moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $droits$;

-- Une réponse signalée est nommée par sa DATE côté client (`srep_<created_at>`) : la retrouver par elle.
create index if not exists comment_interactions_reponses_le on public.comment_interactions (created_at) where kind = 'reply';

-- ─── ③ Lire une cible : son auteur, son texte, ses textes joints, son contexte ──
-- `posts.shared_data` est du TEXTE (du JSON écrit par le client) : un JSON invalide ne s'affiche
-- pas non plus dans l'app, il vaut « rien ».
create or replace function public.moderation_json(p text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::jsonb;
exception when others then
  return null;
end $$;

-- Les TEXTES d'un JSON, à toute profondeur : ce que l'app affiche d'une incrustation ou d'un partage
-- (mot posé sur l'image, titre, description, ville…) est choisi librement par le client. On ne
-- choisit pas les clés à LIRE — une clé affichée demain serait un angle mort — on écarte seulement
-- celles qui ne sont jamais un texte montré (un type, un identifiant, une adresse, une couleur) :
-- sans cela chaque bobine portant un filtre coûterait un examen pour le mot « filtre ».
create or replace function public.moderation_textes_json(p jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  with recursive n(k, v, d, o) as (
    select null::text, p, 0, array[]::integer[]
    union all
    select e.k, e.v, n.d + 1, n.o || e.i
      from n cross join lateral (
        select kv.key as k, kv.value as v, kv.ordinality::integer as i
          from jsonb_each(case when jsonb_typeof(n.v) = 'object' then n.v else '{}'::jsonb end) with ordinality as kv(key, value, ordinality)
        union all
        select n.k, a.value, a.ordinality::integer
          from jsonb_array_elements(case when jsonb_typeof(n.v) = 'array' then n.v else '[]'::jsonb end) with ordinality as a(value, ordinality)
      ) e
     where n.d < 8
  )
  select string_agg(n.v #>> '{}', E'\n' order by n.o)
    from n
   where jsonb_typeof(n.v) = 'string'
     and (n.k is null or lower(n.k) <> all (array['type', 'kind', 'id', 'eid', 'uid', 'f', 'src', 'url', 'poster', 'coverurl', 'protocol', 'color', 'couleur', 'font', 'police', 'align']))
     and (n.v #>> '{}') ~ '[[:alpha:]]{2}'
     and (n.v #>> '{}') !~* '^\s*(https?:|data:|blob:|#[0-9a-f]{3,8}\s*$|\d{4}-\d{2}-\d{2}([t ]|\s*$))';
$$;

-- `srep_2026-12-23T20:11:02.123+00:00` → l'instant. Tout autre texte : nul.
create or replace function public.moderation_date_reponse(p text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p is null or p !~ '^srep_\d{4}-\d{2}-\d{2}[T ][0-9:.]{8,15}(Z|[+-]\d{2}(:?\d{2})?)$' then return null; end if;
  return substr(p, 6)::timestamptz;
exception when others then
  return null;
end $$;

-- Interne. `auteur` nul = la cible n'existe pas (ou plus), ou n'est pas du ressort de l'agent :
-- une réponse écrite sous une ACTIVITÉ n'est pas dans le fil.
create or replace function public.moderation_cible(p_type text, p_id text,
  out auteur text, out texte text, out annexes text, out tronque boolean, out contexte text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_brut text;
  v_parent text;
begin
  tronque := false;
  if p_type = 'post' then
    select p.author_id, p.content,
           concat_ws(E'\n', public.moderation_textes_json(p.overlays), public.moderation_textes_json(p.vlog),
                     public.moderation_textes_json(public.moderation_json(p.shared_data::text)))
      into auteur, texte, v_brut from public.posts p where p.id = p_id;
  elsif p_type = 'comment' then
    select c.author_id, c.content, (select left(p.content, 600) from public.posts p where p.id = c.post_id)
      into auteur, texte, contexte from public.post_comments c where c.id = p_id;
  elsif p_type = 'reply' then
    select i.user_id, i.payload, i.comment_id into auteur, texte, v_parent
      from public.comment_interactions i
     where i.id = p_id and i.kind = 'reply' and exists (select 1 from public.posts p where p.id = i.post_id);
    if auteur is not null then
      select left(c.content, 600) into contexte from public.post_comments c where c.id = v_parent;
      -- Une réponse qui n'est qu'une adresse est un GIF : une image, rien à lire.
      if texte ~* '^\s*https?://\S+\s*$' then texte := ''; end if;
    end if;
  end if;
  if auteur is null then texte := null; contexte := null; return; end if;
  -- Ce qui dépasse n'est pas lu : la cible le DIT (`tronque`), et l'agent ne la classe alors jamais « rien ».
  if char_length(coalesce(texte, '')) > 20000 then tronque := true; end if;
  texte := left(coalesce(texte, ''), 20000);
  if coalesce(v_brut, '') <> '' then
    if char_length(v_brut) > 6000 then tronque := true; end if;
    annexes := left(v_brut, 6000);
  end if;
end $$;

-- Les signalements qui visent une cible de l'agent. Une réponse est signalée sous
-- `comment` / `srep_<date>` : c'est sa date qui la désigne.
create or replace function public.moderation_signalements_de(p_type text, p_id text, p_ouverts boolean)
returns setof public.reports
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from public.reports s
   where p_type in ('post', 'comment') and s.target_type = p_type and s.target_id = p_id
     and (not p_ouverts or coalesce(s.status, 'open') = 'open')
  union all
  select s.* from public.reports s
   where p_type = 'reply' and s.target_type = 'comment' and s.target_id like 'srep\_%'
     and (not p_ouverts or coalesce(s.status, 'open') = 'open')
     and public.moderation_date_reponse(s.target_id) = (select i.created_at from public.comment_interactions i where i.id = p_id and i.kind = 'reply');
$$;

-- ─── ④ La file : des déclencheurs qui n'échouent jamais vers l'appelant ──────
create or replace function public.moderation_mettre_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare c record;
begin
  -- Dans son propre bloc : une file en panne ne retient ni une publication ni un commentaire.
  begin
    if tg_op = 'INSERT' then
      -- ⚠️ L'identifiant est CHOISI par le client. Un contenu recréé sous l'identifiant d'un contenu jadis
      -- RÉTABLI n'hérite pas de sa décision : sinon « rétabli, jamais remasqué » devenait un sauf-conduit
      -- (supprimer, recréer sous le même nom, écrire pire). Un masque en cours ou gardé, lui, RESTE :
      -- recréer ne démasque pas.
      delete from public.contenus_masques where target_type = tg_argv[0] and target_id = new.id and decision = 'retabli';
      if found then
        insert into public.moderation_actions (action, target_type, target_id, note)
        values ('note', tg_argv[0], new.id, 'contenus_masques DELETE decision=retabli : identifiant recréé, la décision ne se transmet pas');
      end if;
    end if;
    select * into c from public.moderation_cible(tg_argv[0], new.id);
    -- Rien à lire (une photo sans un mot, un filtre, un GIF en réponse) : pas d'examen.
    if c.auteur is not null and (btrim(c.texte) <> '' or c.annexes is not null) then
      insert into public.moderation_file as f (target_type, target_id, origine, auteur)
      values (tg_argv[0], new.id, 'publication', c.auteur)
      on conflict (target_type, target_id) do update
        -- Un contenu de l'amorçage MODIFIÉ depuis est un contenu neuf ; un signalé garde sa priorité.
        set origine = case when f.origine = 'signalement' then 'signalement' else 'publication' end,
            auteur = excluded.auteur, entre_le = now(), pris_le = null, essais = 0;
    end if;
  exception when others then
    raise warning 'modération : mise en file refusée (%)', sqlstate;
  end;
  return null;
end $$;

-- Un signalement n'entre en file que si sa cible EXISTE (un identifiant inventé n'occupe pas l'agent),
-- et une seule fois par cible : le deuxième signalement d'un même contenu ne paie pas un deuxième
-- examen (la carte du pilote, elle, compte tous les signalements).
create or replace function public.moderation_signalement_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  c record;
begin
  if new.target_id is null or new.target_type is null or new.target_type not in ('post', 'comment') then return null; end if;
  begin
    for r in
      select new.target_id as id, 'post'::text as t where new.target_type = 'post'
      union all
      select k.id, 'comment' from public.post_comments k where new.target_type = 'comment' and k.id = new.target_id
      union all
      (select i.id, 'reply' from public.comment_interactions i
        where new.target_type = 'comment' and i.kind = 'reply' and i.created_at = public.moderation_date_reponse(new.target_id)
        order by i.id limit 5)
    loop
      select * into c from public.moderation_cible(r.t, r.id);
      continue when c.auteur is null;
      -- Rien à lire (une photo, un GIF) : le signalement reste au pilote, l'agent n'y verrait rien.
      continue when btrim(c.texte) = '' and c.annexes is null;
      continue when exists (select 1 from public.moderation_examens e
                             where e.target_type = r.t and e.target_id = r.id and e.origine = 'signalement');
      insert into public.moderation_file (target_type, target_id, origine, auteur)
      values (r.t, r.id, 'signalement', c.auteur)
      on conflict (target_type, target_id) do update
        set origine = 'signalement', entre_le = now(), pris_le = null, essais = 0;
    end loop;
  exception when others then
    raise warning 'modération : signalement non mis en file (%)', sqlstate;
  end;
  return null;
end $$;

drop trigger if exists trg_moderation_file on public.posts;
create trigger trg_moderation_file after insert on public.posts
  for each row execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file_maj on public.posts;
create trigger trg_moderation_file_maj after update of content, overlays, vlog, shared_data on public.posts
  for each row when (new.content is distinct from old.content or new.overlays is distinct from old.overlays
                     or new.vlog is distinct from old.vlog or new.shared_data is distinct from old.shared_data)
  execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file on public.post_comments;
create trigger trg_moderation_file after insert on public.post_comments
  for each row execute function public.moderation_mettre_en_file('comment');
drop trigger if exists trg_moderation_file_maj on public.post_comments;
create trigger trg_moderation_file_maj after update of content on public.post_comments
  for each row when (new.content is distinct from old.content)
  execute function public.moderation_mettre_en_file('comment');
-- Les réponses : aucune policy ne permet de les modifier aujourd'hui ; le déclencheur de mise à jour
-- est là pour le jour où une le permettrait.
drop trigger if exists trg_moderation_file on public.comment_interactions;
create trigger trg_moderation_file after insert on public.comment_interactions
  for each row when (new.kind = 'reply') execute function public.moderation_mettre_en_file('reply');
drop trigger if exists trg_moderation_file_maj on public.comment_interactions;
create trigger trg_moderation_file_maj after update of payload on public.comment_interactions
  for each row when (new.kind = 'reply' and new.payload is distinct from old.payload)
  execute function public.moderation_mettre_en_file('reply');
drop trigger if exists trg_moderation_file_signalement on public.reports;
create trigger trg_moderation_file_signalement after insert on public.reports
  for each row execute function public.moderation_signalement_en_file();

-- ─── ⑤ Le masquage d'un commentaire, d'une réponse : lu par la policy, sous le rôle du lecteur ──
create or replace function public.commentaire_masque(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contenus_masques m
     where m.target_type = 'comment' and m.target_id = p_id
       and m.decision is distinct from 'retabli'
  );
$$;
-- Le gel après modération, comme pour une publication (`posts_edition_sans_moderation`) :
-- un commentaire passé en modération ne se réécrit plus, même rétabli.
create or replace function public.commentaire_en_moderation(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.contenus_masques m where m.target_type = 'comment' and m.target_id = p_id);
$$;
create or replace function public.reponse_masquee(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contenus_masques m
     where m.target_type = 'reply' and m.target_id = p_id
       and m.decision is distinct from 'retabli'
  );
$$;
-- Un booléen sur un identifiant que l'appelant connaît déjà, comme `post_masque`.
grant execute on function public.commentaire_masque(text), public.commentaire_en_moderation(text), public.reponse_masquee(text) to anon, authenticated, service_role;

drop policy if exists "Masquage des commentaires" on public.post_comments;
create policy "Masquage des commentaires" on public.post_comments
  as restrictive for select to public
  using (author_id = (select auth.uid())::text or not public.commentaire_masque(id));
drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
create policy "post_comments_edition_sans_moderation" on public.post_comments
  as restrictive for update to authenticated
  using (not public.commentaire_en_moderation(id))
  with check (not public.commentaire_en_moderation(id));
-- Une réponse masquée disparaît pour tous sauf son auteur. Les autres interactions (j'aime, emoji,
-- épingle) ne sont pas concernées : la fonction n'est appelée que pour une réponse.
drop policy if exists "Masquage des reponses" on public.comment_interactions;
create policy "Masquage des reponses" on public.comment_interactions
  as restrictive for select to public
  using (kind <> 'reply' or user_id = (select auth.uid())::text or not public.reponse_masquee(id));

-- ─── ⑥ Poser un masque : le motif dit à l'auteur, les signalants prévenus ────
-- Le libellé montré à l'auteur. La MÊME liste que CATEGORIES (moderation-agent.js) :
-- tests/unit/moderation-agent-sql.test.mjs compare les deux.
create or replace function public.moderation_libelle(p_motif text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_motif
    when 'haine' then 'propos haineux'
    when 'harcelement' then 'insultes ou harcèlement'
    when 'menace' then 'menace ou appel à la violence'
    when 'sexuel' then 'contenu sexuel'
    when 'mineur' then 'mise en danger d''un mineur'
    when 'arnaque' then 'arnaque ou spam'
    when 'illicite' then 'activité illégale'
    else 'non-respect des règles de PASSIO'
  end;
$$;

-- Interne (jamais exposée) : écrit le masque EN ATTENTE de décision, prévient l'auteur, classe les
-- signalements ouverts de la cible et prévient leurs auteurs. Rend FAUX si un masque ou une
-- décision existe déjà (ce qu'un humain a rétabli n'est jamais remasqué), ou si la cible a disparu.
create or replace function public.moderation_poser_masque(p_type text, p_id text, p_source text, p_motif text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur text;
  v_quoi text := case p_type when 'comment' then 'Ton commentaire a été masqué' when 'reply' then 'Ta réponse a été masquée' else 'Ta publication a été masquée' end;
  v_il text := case when p_type = 'comment' then 'Il' else 'Elle' end;
  r record;
begin
  select c.auteur into v_auteur from public.moderation_cible(p_type, p_id) c;
  if v_auteur is null then return false; end if;
  insert into public.contenus_masques (target_type, target_id, signaleurs, source, motif)
  values (p_type, p_id, 0, p_source, p_motif)
  on conflict (target_type, target_id) do nothing;
  if not found then return false; end if;

  -- L'exposé des motifs à l'auteur (DSA art. 17) : quoi, pourquoi, par quel moyen, comment contester.
  begin
    perform set_config('passio.notification_serveur', '1', true);
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values ('n_m_a_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
            v_quoi || case when p_source = 'agent' then ' automatiquement' else '' end
              || ' : ' || public.moderation_libelle(p_motif) || '. '
              || v_il || ' reste visible pour toi seulement. '
              || 'Si c''est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours.',
            false, now())
    on conflict (id) do nothing;
  exception when others then
    raise warning 'modération : auteur non prévenu (%)', sqlstate;
  end;

  -- Les signalements ouverts de la cible sont pris en charge ; leurs auteurs le savent (DSA art. 16).
  for r in
    update public.reports set status = 'handled', handled_at = now(), handled_note = left('masqué (' || p_source || ') : ' || coalesce(p_motif, '—'), 200)
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, true) s)
    returning id, reporter_id
  loop
    if r.reporter_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and r.reporter_id is distinct from v_auteur then
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_s_' || left(md5(r.id), 20), r.reporter_id, 'moderation', null, r.id,
                'Ton signalement a été examiné : le contenu a été masqué. Merci de ta vigilance.', false, now())
        on conflict (id) do nothing;
      exception when others then
        raise warning 'modération : signalant non prévenu (%)', sqlstate;
      end;
    end if;
  end loop;
  perform set_config('passio.notification_serveur', '', true);
  return true;
end $$;

-- Le pré-tri (trois signalements, migration_securite_lot2) ne prévenait pas à bon escient : sur une
-- publication RÉTABLIE (elle reste visible) ou déjà masquée par l'agent (l'auteur le sait déjà), il
-- écrivait quand même « Ta publication a été masquée ». Il ne prévient plus que s'il masque LUI-MÊME.
-- Le reste de la fonction est celui de la production, à l'identique.
create or replace function public.trg_reports_pretri()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  auteur text;
  n integer;
begin
  if new.target_type is distinct from 'post' then return new; end if;
  select p.author_id into auteur from public.posts p where p.id = new.target_id;
  if auteur is null then return new; end if;
  select count(distinct r.reporter_id) into n
    from public.reports r
    join auth.users u on u.id::text = r.reporter_id
   where r.target_type = 'post' and r.target_id = new.target_id
     and coalesce(r.status, 'open') = 'open'
     and r.reporter_id is distinct from auteur
     and u.deleted_at is null
     and u.email_confirmed_at is not null
     and u.created_at < now() - interval '7 days'
     -- Un compte ne compte que pour 5 publications par 24 h : trois comptes ne censurent plus en série.
     and (select count(distinct r2.target_id) from public.reports r2
           where r2.reporter_id = r.reporter_id and r2.target_type = 'post'
             and r2.created_at > now() - interval '24 hours') <= 5;
  if n >= 3 then
    insert into public.contenus_masques (target_type, target_id, signaleurs)
    values ('post', new.target_id, n)
    on conflict (target_type, target_id) do update
      set signaleurs = excluded.signaleurs
      where public.contenus_masques.decision is null;
    if exists (select 1 from public.contenus_masques m
                where m.target_type = 'post' and m.target_id = new.target_id and m.decision is null and m.source = 'signalements') then
      -- L'auteur sait que sa publication a disparu pour les autres : une fois, d'origine serveur.
      -- Dans son propre bloc : un auteur au plafond de notifications annulait sinon le signalement et le masque.
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_' || left(md5('masque|' || new.target_id), 20), auteur, 'moderation', auteur, new.target_id,
                'Ta publication a été masquée après plusieurs signalements, le temps d''une vérification. Elle reste visible pour toi.', false, now())
        on conflict (id) do nothing;
      exception when others then
        raise warning 'masquage : notification de l''auteur non écrite (%)', sqlstate;
      end;
    end if;
  end if;
  return new;
end $$;

-- ─── ⑦ Le passage de l'agent ────────────────────────────────────────────────
-- Prendre un lot. La réservation (`pris_le`) tient 10 minutes ; le plafond du jour est compté ICI
-- (un examen = un appel payant). Et PERSONNE ne monopolise l'agent :
--   · au plus un quart du lot pour un même auteur ;
--   · un auteur dont l'agent a déjà lu `p_par_auteur` textes aujourd'hui attend demain (ses lignes
--     restent en file) — un compte qui publie en rafale n'éteint pas la modération des autres ;
--   · les signalements passent devant, mais un lot alterne signalés et publications, et les
--     signalements ne prennent jamais plus de 40 % du plafond du jour.
create or replace function public.moderation_prendre(p_max integer, p_plafond_jour integer, p_par_auteur integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plafond integer := least(greatest(coalesce(p_plafond_jour, 0), 0), 5000);
  v_max integer := least(greatest(coalesce(p_max, 0), 0), 50);
  v_quota integer := least(greatest(coalesce(p_par_auteur, 1), 1), 1000);
  v_jour date := (now() at time zone 'utc')::date;
  v_fait integer;
  v_fait_sig integer;
  v_lot jsonb := '[]'::jsonb;
  r record;
  c record;
begin
  -- Un passage à la fois prend son lot (la fonction est brève) : deux passages ne lisent pas la même cible.
  perform pg_advisory_xact_lock(hashtextextended('moderation|prendre', 0));
  select count(*), count(*) filter (where e.origine = 'signalement') into v_fait, v_fait_sig
    from public.moderation_examens e where e.examine_le > now() - interval '24 hours';
  if v_fait >= v_plafond then
    return jsonb_build_object('plafond', true, 'lot', v_lot);
  end if;
  for r in
    with dispo as (
      select f.target_type, f.target_id, f.origine, f.entre_le, f.essais, f.auteur,
             row_number() over (partition by coalesce(f.auteur, f.target_id) order by (f.origine = 'signalement') desc, f.entre_le, f.target_id) as rang_auteur
        from public.moderation_file f
       where (f.pris_le is null or f.pris_le < now() - interval '10 minutes')
         and (f.origine <> 'signalement' or v_fait_sig < (v_plafond * 4) / 10)
         and (f.origine = 'signalement' or f.auteur is null
              or coalesce((select d.examens from public.moderation_debit d where d.auteur = f.auteur and d.jour = v_jour), 0) < v_quota)
    ), retenus as (
      select d.*, row_number() over (partition by (d.origine = 'signalement') order by d.entre_le, d.target_id) as rang_genre
        from dispo d where d.rang_auteur <= greatest(v_max / 4, 1)
    )
    select * from retenus order by rang_genre, (origine = 'signalement') desc, entre_le, target_id
     limit least(v_max, v_plafond - v_fait)
  loop
    select * into c from public.moderation_cible(r.target_type, r.target_id);
    if c.auteur is null then
      -- La cible a disparu depuis : plus rien à lire.
      delete from public.moderation_file where target_type = r.target_type and target_id = r.target_id;
      continue;
    end if;
    update public.moderation_file set pris_le = now(), essais = essais + 1
     where target_type = r.target_type and target_id = r.target_id;
    v_lot := v_lot || jsonb_build_object(
      'type', r.target_type, 'id', r.target_id, 'origine', r.origine, 'entre_le', r.entre_le, 'essais', r.essais + 1,
      'texte', c.texte, 'annexes', c.annexes, 'tronque', c.tronque, 'contexte', c.contexte,
      'deja_tranche', exists (select 1 from public.contenus_masques m where m.target_type = r.target_type and m.target_id = r.target_id),
      'signale', exists (select 1 from public.moderation_signalements_de(r.target_type, r.target_id, true)));
  end loop;
  return jsonb_build_object('plafond', false, 'lot', v_lot);
end $$;

-- Conclure : le SEUL chemin par lequel l'agent masque. Elle ne croit pas son appelant : avant de
-- masquer elle relit l'interrupteur, le mode et l'étalonnage (une pause prend effet sur le passage
-- EN COURS), vérifie que le texte n'a pas changé pendant l'examen, et compte les plafonds sous un
-- verrou de transaction. Tout ce qui ne peut pas être masqué devient une remontée au pilote.
create or replace function public.moderation_conclure(
  p_type text, p_id text, p_entre_le timestamptz, p_origine text, p_gravite text, p_categorie text, p_confiance integer,
  p_detresse boolean, p_suite text, p_raison text, p_revision text, p_par_heure integer, p_par_jour integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suite text := p_suite;
  v_raison text := p_raison;
  v_origine text := case when p_origine in ('signalement', 'amorce') then p_origine else 'publication' end;
  v_detresse boolean := coalesce(p_detresse, false);
  v_h integer; v_j integer;
  v_pose boolean := false;
  f record;
  rg record;
begin
  if p_type is null or p_type not in ('post', 'comment', 'reply') or p_suite is null or p_suite not in ('rien', 'masque', 'a_voir') or p_id is null then
    raise exception 'moderation_conclure : cible ou suite hors liste' using errcode = '22023';
  end if;
  select * into f from public.moderation_file where target_type = p_type and target_id = p_id for update;
  if not found or f.entre_le is distinct from p_entre_le then
    -- Modifiée (ou déjà conclue) pendant l'examen : ce verdict parle d'un AUTRE texte. Rien n'est
    -- écrit, rien n'est masqué ; la cible, re-entrée dans la file, sera relue. L'appel est compté.
    if found and f.auteur is not null and f.origine <> 'signalement' then
      insert into public.moderation_debit as d (auteur, jour, examens) values (f.auteur, (now() at time zone 'utc')::date, 1)
      on conflict (auteur, jour) do update set examens = d.examens + 1;
    end if;
    return jsonb_build_object('suite', 'rien', 'raison', 'modifie', 'masque', false, 'detresse', false);
  end if;
  if v_suite = 'masque' and v_origine = 'amorce' then
    -- Ce qui était publié avant l'arrivée de l'agent n'est jamais masqué seul : un humain regarde.
    v_suite := 'a_voir'; v_raison := 'amorce';
  end if;
  if v_suite = 'masque' then
    select r.actif, r.mode, r.etalonnage into rg from public.moderation_reglages r where r.id;
    -- Un masquage exige un verdict complet, grave, d'une catégorie que l'agent a le droit de masquer…
    if p_gravite is distinct from 'grave' or p_categorie is null
       or p_categorie not in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then
      v_suite := 'a_voir'; v_raison := 'non_masquable';
    -- … un agent allumé, en mode appliqué, dont le banc d'essai est réussi pour CE juge.
    elsif rg.actif is distinct from true then
      v_suite := 'a_voir'; v_raison := 'arret';
    elsif rg.mode is distinct from 'applique' then
      v_suite := 'a_voir'; v_raison := 'observation';
    elsif rg.etalonnage is null or (rg.etalonnage ->> 'ok') is distinct from 'true'
       or (rg.etalonnage ->> 'revision') is distinct from p_revision then
      v_suite := 'a_voir'; v_raison := 'etalonnage';
    else
      perform pg_advisory_xact_lock(hashtextextended('moderation|plafond', 0));
      select count(*) filter (where m.masque_le > now() - interval '1 hour'), count(*)
        into v_h, v_j from public.contenus_masques m
       where m.source = 'agent' and m.masque_le > now() - interval '24 hours';
      if v_h >= least(greatest(coalesce(p_par_heure, 0), 0), 20) or v_j >= least(greatest(coalesce(p_par_jour, 0), 0), 100) then
        v_suite := 'a_voir'; v_raison := 'plafond';
      elsif exists (select 1 from public.contenus_masques m where m.target_type = p_type and m.target_id = p_id) then
        v_suite := 'rien'; v_raison := 'deja_tranche';
      else
        v_pose := public.moderation_poser_masque(p_type, p_id, 'agent', p_categorie);
        if not v_pose then v_suite := 'rien'; v_raison := 'disparu'; end if;
      end if;
    end if;
  end if;
  -- Une détresse se lit toujours : un « rien » n'en efface jamais le signal.
  if v_detresse and v_suite = 'rien' then v_suite := 'a_voir'; v_raison := 'detresse'; end if;
  insert into public.moderation_examens (target_type, target_id, origine, gravite, categorie, confiance, detresse, suite, raison, revision)
  values (p_type, p_id, v_origine, p_gravite, p_categorie, p_confiance, v_detresse, v_suite, left(v_raison, 40), left(p_revision, 60));
  if f.auteur is not null and v_origine <> 'signalement' then
    insert into public.moderation_debit as d (auteur, jour, examens) values (f.auteur, (now() at time zone 'utc')::date, 1)
    on conflict (auteur, jour) do update set examens = d.examens + 1;
  end if;
  delete from public.moderation_file where target_type = p_type and target_id = p_id;
  return jsonb_build_object('suite', v_suite, 'raison', v_raison, 'masque', v_pose, 'detresse', v_detresse);
end $$;

-- Relâcher une cible que l'agent n'a pas pu juger.
--   · `p_compter` faux : c'est le MODÈLE qui ne répond pas (clé refusée, panne, quota). L'essai
--     n'est pas compté : la cible attend dans la file, aussi longtemps que dure la panne.
--   · `p_compter` vrai : c'est CE contenu qui ne passe pas. Au bout des essais il remonte au
--     pilote (« non jugé ») — jamais classé « rien » : ce que personne n'a lu n'est pas sain.
create or replace function public.moderation_relacher(p_type text, p_id text, p_entre_le timestamptz, p_essais_max integer, p_revision text, p_compter boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare f record;
begin
  select * into f from public.moderation_file where target_type = p_type and target_id = p_id and entre_le = p_entre_le for update;
  if not found then return false; end if;
  if coalesce(p_compter, true) is false then
    update public.moderation_file set pris_le = null, essais = greatest(essais - 1, 0) where target_type = p_type and target_id = p_id;
  elsif f.essais >= least(greatest(coalesce(p_essais_max, 1), 1), 10) then
    insert into public.moderation_examens (target_type, target_id, origine, suite, raison, revision)
    values (p_type, p_id, f.origine, 'a_voir', 'non_juge', left(p_revision, 60));
    if f.auteur is not null and f.origine <> 'signalement' then
      insert into public.moderation_debit as d (auteur, jour, examens) values (f.auteur, (now() at time zone 'utc')::date, 1)
      on conflict (auteur, jour) do update set examens = d.examens + 1;
    end if;
    delete from public.moderation_file where target_type = p_type and target_id = p_id;
  else
    update public.moderation_file set pris_le = null where target_type = p_type and target_id = p_id;
  end if;
  return true;
end $$;

create or replace function public.moderation_agent_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage,
           'en_file', (select count(*) from public.moderation_file))
    from public.moderation_reglages r where r.id;
$$;

create or replace function public.moderation_noter_etalonnage(p_etalonnage jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.moderation_reglages set etalonnage = p_etalonnage, maj_le = now()
   where id and jsonb_typeof(p_etalonnage) = 'object' and pg_column_size(p_etalonnage) < 2000;
$$;

-- Le battement d'un passage. La base tient elle-même depuis QUAND le modèle ne répond plus : la
-- fonction n'a pas de mémoire. Rend cette durée, en minutes (nul : il répond).
create or replace function public.moderation_battre(p_battement jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_depuis timestamptz;
begin
  if jsonb_typeof(p_battement) is distinct from 'object' or pg_column_size(p_battement) >= 2000 then return '{}'::jsonb; end if;
  update public.moderation_reglages
     set battement = p_battement,
         panne_depuis = case when p_battement ->> 'etat' = 'modele_injoignable' then coalesce(panne_depuis, now()) else null end
   where id
  returning panne_depuis into v_depuis;
  return jsonb_build_object('panne_min', case when v_depuis is null then null else floor(extract(epoch from (now() - v_depuis)) / 60)::integer end);
end $$;

-- Une sonnerie par genre et par période : dix détresses feintes ne font pas sonner dix fois le
-- téléphone du pilote. Rend VRAI si CET appel a le droit de sonner (et le note).
create or replace function public.moderation_sonner(p_genre text, p_minutes integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_genre is null or p_genre not in ('detresse', 'masques', 'panne', 'plafond') then
    raise exception 'moderation_sonner : genre hors liste' using errcode = '22023';
  end if;
  update public.moderation_reglages
     set sonneries = sonneries || jsonb_build_object(p_genre, now())
   where id and (sonneries ->> p_genre is null
      or (sonneries ->> p_genre)::timestamptz < now() - make_interval(mins => least(greatest(coalesce(p_minutes, 1), 1), 10080)));
  return found;
end $$;

-- ─── ⑧ Le pilote ────────────────────────────────────────────────────────────
create or replace function public.moderation_regler(p_actif boolean, p_mode text, p_reetalonner boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_mode is not null and p_mode not in ('applique', 'observation') then
    raise exception 'moderation_regler : mode hors liste' using errcode = '22023';
  end if;
  update public.moderation_reglages
     set actif = coalesce(p_actif, actif), mode = coalesce(p_mode, mode),
         -- « Réessayer » : le banc d'essai est rejoué au passage suivant.
         etalonnage = case when p_reetalonner is true then null else etalonnage end, maj_le = now()
   where id;
  return (select jsonb_build_object('actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage is not null) from public.moderation_reglages r where r.id);
end $$;

-- Tout ce que le pilotage montre, en UNE lecture. Les extraits sont écrits par des inconnus :
-- la page les rend en TEXTE. Une cible disparue n'est plus listée.
--   · Une DÉTRESSE est toujours listée, que la cible soit signalée, masquée ou rétablie.
--   · Au plus 2 remontées par auteur dans la liste : dix textes d'un même compte n'enterrent pas
--     celui d'un autre. L'ordre : détresse, puis ce que l'agent voulait masquer (plafond), puis le reste.
create or replace function public.moderation_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with dernier as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     where e.examine_le > now() - interval '14 days'
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  masques as (
    select m.target_type, m.target_id, m.source, m.motif, m.signaleurs, m.masque_le, m.conteste_le,
           left(coalesce(nullif(btrim(c.texte), ''), c.annexes, ''), 160) as extrait,
           -- Son auteur semble aller mal, et le pilote n'a pas encore répondu à cette remontée.
           coalesce((select d.detresse and d.avis is null from dernier d where d.target_type = m.target_type and d.target_id = m.target_id), false) as detresse
      from (select * from public.contenus_masques where decision is null
             order by (conteste_le is not null) desc, masque_le desc limit 60) m
     cross join lateral public.moderation_cible(m.target_type, m.target_id) c
     where c.auteur is not null
  ),
  remontees as (
    select d.* from dernier d
     where d.suite = 'a_voir' and d.avis is null
       and (d.raison = 'detresse'
            or not exists (select 1 from public.contenus_masques m where m.target_type = d.target_type and m.target_id = d.target_id))
  ),
  vues as (
    select r.id, r.target_type, r.target_id, r.origine, r.categorie, r.gravite, r.confiance, r.raison, r.detresse, r.examine_le,
           left(coalesce(nullif(btrim(c.texte), ''), c.annexes, ''), 160) as extrait,
           row_number() over (partition by c.auteur order by (r.raison = 'detresse') desc, (r.raison = 'plafond') desc, r.examine_le desc) as rang
      from (select * from remontees order by (raison = 'detresse') desc, (raison = 'plafond') desc, examine_le desc limit 300) r
     cross join lateral public.moderation_cible(r.target_type, r.target_id) c
     where c.auteur is not null
  ),
  ouverts as (
    select s.target_type as st, s.target_id as sid
      from public.reports s
     where coalesce(s.status, 'open') = 'open' and s.target_type in ('post', 'comment') and s.target_id is not null
     order by s.created_at desc limit 40
  ),
  resolus as (
    select o.st, o.sid,
           case when o.st = 'post' then 'post'
                when exists (select 1 from public.post_comments k where k.id = o.sid) then 'comment' else 'reply' end as t,
           case when o.st = 'post' or exists (select 1 from public.post_comments k where k.id = o.sid) then o.sid
                else (select i.id from public.comment_interactions i
                       where i.kind = 'reply' and i.created_at = public.moderation_date_reponse(o.sid) order by i.id limit 1) end as id
      from ouverts o
  )
  select jsonb_build_object(
    'actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage, 'battement', r.battement,
    'en_file', (select count(*) from public.moderation_file),
    -- Depuis combien de minutes attend la plus vieille cible que personne n'a prise.
    'attente_min', (select floor(extract(epoch from (now() - min(f.entre_le))) / 60)::integer from public.moderation_file f where f.pris_le is null),
    -- Le plus gros lecteur du jour : au quota, c'est un compte qui publie en rafale.
    'debit_max', coalesce((select max(d.examens) from public.moderation_debit d where d.jour = (now() at time zone 'utc')::date), 0),
    'compteurs', (select jsonb_build_object(
        'examines_24h', count(*) filter (where e.examine_le > now() - interval '24 hours'),
        'masques_24h', count(*) filter (where e.examine_le > now() - interval '24 hours' and e.suite = 'masque'),
        'examines_7j', count(*), 'masques_7j', count(*) filter (where e.suite = 'masque'))
      from public.moderation_examens e where e.examine_le > now() - interval '7 days'),
    'masques', coalesce((select jsonb_agg(jsonb_build_object('type', x.target_type, 'id', x.target_id, 'source', x.source, 'motif', x.motif,
        'signaleurs', x.signaleurs, 'le', x.masque_le, 'conteste_le', x.conteste_le, 'detresse', x.detresse, 'extrait', x.extrait)
        order by (x.conteste_le is not null) desc, x.detresse desc, x.masque_le desc)
      from (select * from masques order by (conteste_le is not null) desc, detresse desc, masque_le desc limit 20) x), '[]'::jsonb),
    'a_voir_total', (select count(*) from remontees),
    'a_voir', coalesce((select jsonb_agg(jsonb_build_object('examen', x.id, 'type', x.target_type, 'id', x.target_id, 'origine', x.origine,
        'categorie', x.categorie, 'gravite', x.gravite, 'confiance', x.confiance, 'raison', x.raison, 'detresse', x.detresse, 'le', x.examine_le, 'extrait', x.extrait,
        -- Les signalements ouverts qui visent cette cible : l'écran n'affiche pas deux cartes pour le même contenu.
        'signalements', (select coalesce(jsonb_agg(s.id), '[]'::jsonb) from (select g.id from public.moderation_signalements_de(x.target_type, x.target_id, true) g limit 5) s))
        order by (x.raison = 'detresse') desc, (x.raison = 'plafond') desc, (x.origine = 'signalement') desc, x.examine_le desc)
      from (select * from vues where rang <= 2
             order by (raison = 'detresse') desc, (raison = 'plafond') desc, (origine = 'signalement') desc, examine_le desc limit 10) x), '[]'::jsonb),
    -- L'avis de l'agent sur ce que des membres ont signalé et qui attend encore le pilote,
    -- rangé sous le nom que porte le SIGNALEMENT (une réponse y est `comment|srep_<date>`).
    'avis_signalements', coalesce((select jsonb_object_agg(z.st || '|' || z.sid,
        jsonb_build_object('gravite', d.gravite, 'categorie', d.categorie, 'confiance', d.confiance, 'raison', d.raison, 'detresse', d.detresse))
      from resolus z join dernier d on d.target_type = z.t and d.target_id = z.id), '{}'::jsonb))
    from public.moderation_reglages r where r.id;
$$;

-- Le pilote tranche un masque : « retablir » (la machine ne remasquera jamais) ou « garder ».
create or replace function public.moderation_trancher(p_type text, p_id text, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur text;
  v_source text;
begin
  if p_type is null or p_type not in ('post', 'comment', 'reply') or p_decision is null or p_decision not in ('retablir', 'garder') or p_id is null then
    raise exception 'moderation_trancher : décision hors liste' using errcode = '22023';
  end if;
  update public.contenus_masques
     set decision = case when p_decision = 'retablir' then 'retabli' else 'garde' end, decide_le = now()
   where target_type = p_type and target_id = p_id and decision is null
  returning source into v_source;
  if not found then return jsonb_build_object('ok', false, 'raison', 'deja_decide'); end if;
  if p_decision = 'retablir' then
    -- Les signalements que le masquage avait classés « pris en charge » sont, en fait, sans suite.
    update public.reports set status = 'dismissed', handled_at = now(), handled_note = 'rétabli par le pilote'
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, false) s
                   where coalesce(s.status, 'open') = 'open' or (s.status = 'handled' and s.handled_note like 'masqué (%'));
    select c.auteur into v_auteur from public.moderation_cible(p_type, p_id) c;
    if v_auteur is not null then
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_r_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
                case p_type when 'comment' then 'Ton commentaire est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masqué.'
                            when 'reply' then 'Ta réponse est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masquée.'
                            else 'Ta publication est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masquée.' end
                  || ' Désolé pour la gêne.',
                false, now())
        on conflict (id) do nothing;
        perform set_config('passio.notification_serveur', '', true);
      exception when others then
        raise warning 'modération : rétablissement non annoncé (%)', sqlstate;
      end;
    end if;
  else
    update public.reports set status = 'handled', handled_at = now(), handled_note = 'pilotage téléphone'
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, true) s);
  end if;
  return jsonb_build_object('ok', true, 'source', v_source);
end $$;

-- Le pilote répond à une remontée de l'agent : « masquer » ou « rien ». Son masque est posé EN
-- ATTENTE, comme celui de l'agent : il reste rétablissable d'un toucher (un doigt qui glisse ne se
-- rattrape pas en SQL), et l'auteur peut le contester.
create or replace function public.moderation_avis(p_examen bigint, p_avis text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_pose boolean := false;
begin
  if p_avis is null or p_avis not in ('masquer', 'rien') then raise exception 'moderation_avis : avis hors liste' using errcode = '22023'; end if;
  select * into e from public.moderation_examens where id = p_examen and suite = 'a_voir' and avis is null for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'deja_repondu'); end if;
  if p_avis = 'masquer' then
    v_pose := public.moderation_poser_masque(e.target_type, e.target_id, 'pilote',
      case when e.categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then e.categorie else null end);
  end if;
  update public.moderation_examens set avis = p_avis, avis_le = now()
   where target_type = e.target_type and target_id = e.target_id and suite = 'a_voir' and avis is null;
  return jsonb_build_object('ok', true, 'masque', v_pose);
end $$;

-- ─── ⑨ L'auteur conteste : une fois, tant que le pilote n'a pas tranché ──────
create or replace function public.contester_masquage(p_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid())::text;
  n integer;
begin
  if v_uid is null or p_id is null or char_length(p_id) > 120 then return false; end if;
  update public.contenus_masques m set conteste_le = now()
   where m.target_id = p_id and m.conteste_le is null and m.decision is null
     and ((m.target_type = 'post' and exists (select 1 from public.posts p where p.id = m.target_id and p.author_id = v_uid))
       or (m.target_type = 'comment' and exists (select 1 from public.post_comments c where c.id = m.target_id and c.author_id = v_uid))
       or (m.target_type = 'reply' and exists (select 1 from public.comment_interactions i where i.id = m.target_id and i.kind = 'reply' and i.user_id = v_uid)));
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ─── ⑩ Le journal dit qui a masqué et pourquoi ──────────────────────────────
create or replace function public.contenus_masques_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.moderation_actions (action, target_type, target_id, note)
  values ('note', new.target_type, new.target_id,
          left('contenus_masques ' || tg_op || ' decision=' || coalesce(new.decision, 'null') || ' signaleurs=' || new.signaleurs
               || ' source=' || new.source || ' motif=' || coalesce(new.motif, 'null')
               || ' conteste=' || case when new.conteste_le is null then 'non' else 'oui' end, 500));
  return null;
end $$;

-- ─── ⑪ La purge de la nuit ───────────────────────────────────────────────────
create or replace function public.moderation_purger()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a integer; b integer; c integer; d integer;
begin
  -- Les examens : 90 jours ; ceux qui disent qu'une personne allait mal, 30.
  delete from public.moderation_examens
   where examine_le < now() - interval '90 days'
      or (examine_le < now() - interval '30 days' and (detresse or raison = 'detresse'));
  get diagnostics a = row_count;
  -- La file : ce qui a été essayé sans aboutir ne traîne pas une semaine. Ce que l'agent n'a JAMAIS
  -- pris l'attend (clé posée tard, pause, compte au quota) — deux mois ; l'amorçage, tant qu'il faut.
  delete from public.moderation_file
   where (essais >= 1 and entre_le < now() - interval '7 days')
      or (origine <> 'amorce' and entre_le < now() - interval '60 days');
  get diagnostics b = row_count;
  delete from public.moderation_debit where jour < (now() at time zone 'utc')::date - 2;
  -- Un masque de l'agent ou du pilote que personne n'a contesté en 30 jours est tenu pour acquis.
  update public.contenus_masques set decision = 'garde', decide_le = now()
   where source in ('agent', 'pilote') and decision is null and conteste_le is null and masque_le < now() - interval '30 days';
  get diagnostics c = row_count;
  -- Une décision vit aussi longtemps que son contenu : la cible supprimée, la ligne s'en va
  -- (quelle que soit la décision — un identifiant est réutilisable, une décision ne l'est pas).
  delete from public.contenus_masques m
   where (m.target_type = 'post' and not exists (select 1 from public.posts p where p.id = m.target_id))
      or (m.target_type = 'comment' and not exists (select 1 from public.post_comments k where k.id = m.target_id))
      or (m.target_type = 'reply' and not exists (select 1 from public.comment_interactions i where i.id = m.target_id));
  get diagnostics d = row_count;
  return jsonb_build_object('examens', a, 'file', b, 'masques_acquis', c, 'masques_orphelins', d);
end $$;

-- ─── ⑫ Droits : rien pour un client, sauf contester (compte connecté) ────────
do $fonctions$
declare f text;
begin
  foreach f in array array[
    'moderation_mettre_en_file()', 'moderation_signalement_en_file()', 'moderation_libelle(text)',
    'moderation_json(text)', 'moderation_textes_json(jsonb)', 'moderation_date_reponse(text)', 'moderation_cible(text,text)',
    'moderation_signalements_de(text,text,boolean)',
    'moderation_poser_masque(text,text,text,text)', 'moderation_prendre(integer,integer,integer)',
    'moderation_conclure(text,text,timestamptz,text,text,text,integer,boolean,text,text,text,integer,integer)',
    'moderation_relacher(text,text,timestamptz,integer,text,boolean)', 'moderation_agent_etat()', 'moderation_noter_etalonnage(jsonb)',
    'moderation_battre(jsonb)', 'moderation_sonner(text,integer)', 'moderation_regler(boolean,text,boolean)', 'moderation_etat()',
    'moderation_trancher(text,text,text)', 'moderation_avis(bigint,text)', 'moderation_purger()', 'contenus_masques_journal()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Ce que seules les fonctions ci-dessus appellent : pas même service_role.
  revoke all on function public.moderation_poser_masque(text,text,text,text) from service_role;
  revoke all on function public.moderation_cible(text,text) from service_role;
  revoke all on function public.moderation_signalements_de(text,text,boolean) from service_role;
  revoke all on function public.contester_masquage(text) from public, anon;
  grant execute on function public.contester_masquage(text) to authenticated, service_role;
end $fonctions$;

-- ─── ⑬ Amorçage : ce qui est déjà publié est lu UNE fois ─────────────────────
-- Sous l'origine « amorce » : l'agent le lit et REMONTE ce qu'il trouve grave, il ne le masque pas
-- seul. Personne ne découvre un matin que sa publication d'il y a trois mois a disparu sans qu'un
-- humain l'ait regardée. Ces lignes attendent l'agent aussi longtemps qu'il faut (la purge les épargne).
do $amorce$
begin
  if (select amorce_le is null from public.moderation_reglages where id) then
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'post', p.id, 'amorce', c.auteur
      from public.posts p cross join lateral public.moderation_cible('post', p.id) c
     where char_length(p.id) <= 120 and c.auteur is not null and (btrim(c.texte) <> '' or c.annexes is not null)
    on conflict do nothing;
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'comment', k.id, 'amorce', k.author_id from public.post_comments k
     where btrim(coalesce(k.content, '')) <> '' and char_length(k.id) <= 120 and k.author_id is not null
    on conflict do nothing;
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'reply', i.id, 'amorce', i.user_id from public.comment_interactions i
     where i.kind = 'reply' and btrim(coalesce(i.payload, '')) <> '' and i.payload !~* '^\s*https?://\S+\s*$'
       and char_length(i.id) <= 120 and i.user_id is not null
       and exists (select 1 from public.posts p where p.id = i.post_id)
    on conflict do nothing;
    update public.moderation_reglages set amorce_le = now() where id;
  end if;
end $amorce$;

-- ─── ⑭ Minuteurs ─────────────────────────────────────────────────────────────
do $minuteurs$
declare
  projet text;
  edge_disponible text;
  base_url text;
  cible_migration text;
begin
  if to_regnamespace('cron') is null then
    raise notice 'Agent de modération : pg_cron absent, aucun minuteur posé';
    return;
  end if;
  -- La purge : du SQL pur, posée sur toute cible.
  perform cron.unschedule(jobid) from cron.job where jobname = 'purge_moderation';
  perform cron.schedule('purge_moderation', '47 3 * * *', 'select public.moderation_purger()');

  -- Le passage : un appel HTTP, donc seulement vers CE projet, et seulement s'il sert ses fonctions.
  perform cron.unschedule(jobid) from cron.job where jobname = 'moderation_passage';
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null or to_regclass('public.migrations_appliquees') is null then
    raise notice 'Agent de modération : minuteur du passage non posé (Vault, pg_net ou journal des migrations absent)';
    return;
  end if;
  select max(decrypted_secret) into projet from vault.decrypted_secrets where name = 'pilotage_veille_projet' having count(*) = 1;
  select max(decrypted_secret) into edge_disponible from vault.decrypted_secrets where name = 'pilotage_veille_edge_disponible' having count(*) = 1;
  if projet is null or edge_disponible is distinct from '1' then
    raise notice 'Agent de modération : minuteur du passage non posé (cible ou fonctions non déclarées dans Vault)';
    return;
  end if;
  if projet not in ('njkiyoklssvefstljemx', 'fcksxofaelcdmmifnwjo') then
    raise exception 'Projet Vault hors liste autorisee';
  end if;
  -- Le script officiel écrit cette ligne dans la MÊME transaction : un Vault recopié de la
  -- production ne peut pas faire appeler la production depuis la copie de test.
  select max(m.cible) into cible_migration from public.migrations_appliquees m
   where m.fichier = 'migrations/migration_moderation_agent_2026-12-23.sql'
     and m.outil = 'appliquer-migration.mjs' and m.xmin = pg_current_xact_id()::xid;
  if cible_migration is null then
    raise notice 'Agent de modération : minuteur du passage non posé (migration appliquée hors du script officiel)';
    return;
  end if;
  if projet is distinct from cible_migration then
    raise exception 'Projet Vault different de la cible du script officiel';
  end if;
  select max(decrypted_secret) into base_url from vault.decrypted_secrets where name = 'pilotage_veille_base_url' having count(*) = 1;
  if base_url is distinct from ('https://' || projet || '.supabase.co') then
    raise exception 'URL Vault differente du projet cible declare';
  end if;
  perform cron.schedule('moderation_passage', '*/2 * * * *', format($job$
    do $passage$
    declare
      secret_veille text;
      cle_publique text;
      base_url text;
      projet text;
    begin
      -- Rien à lire, et ni l'heure ni la demie : aucun appel. Le battement passe deux fois par heure.
      if not exists (select 1 from public.moderation_file f where f.pris_le is null or f.pris_le < now() - interval '10 minutes')
         and extract(minute from now())::integer %% 30 <> 0 then
        return;
      end if;
      select decrypted_secret into strict projet from vault.decrypted_secrets where name = 'pilotage_veille_projet';
      if projet is distinct from %1$L then
        raise exception 'Passage de moderation : projet Vault modifie';
      end if;
      select decrypted_secret into strict secret_veille from vault.decrypted_secrets where name = 'pilotage_veille_secret';
      select decrypted_secret into strict cle_publique from vault.decrypted_secrets where name = 'pilotage_veille_anon_key';
      select decrypted_secret into strict base_url from vault.decrypted_secrets where name = 'pilotage_veille_base_url';
      if base_url is distinct from %2$L then
        raise exception 'Passage de moderation : URL Vault differente du projet cible';
      end if;
      if coalesce(length(btrim(secret_veille)), 0) = 0 or coalesce(length(btrim(cle_publique)), 0) = 0 then
        raise exception 'Passage de moderation : configuration Vault absente';
      end if;
      perform net.http_post(
        url := base_url || '/functions/v1/pilotage',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'Authorization', 'Bearer ' || cle_publique, 'x-passio-veille', secret_veille),
        body := jsonb_build_object('action', 'moderation'), timeout_milliseconds := 120000
      );
    end
    $passage$;
  $job$, projet, base_url));
end $minuteurs$;

-- ─── Verdict (lu, pas supposé) ───────────────────────────────────────────────
create temp table _verdict_moderation_agent on commit drop as
select * from (values
  (1, 'quatre tables de l''agent, RLS active, aucun droit client',
     (select count(*) = 4 and bool_and(c.relrowsecurity) from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relname in ('moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit'))
     and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit']) t
                      where has_table_privilege(r, 'public.' || t, 'select') or has_table_privilege(r, 'public.' || t, 'insert')
                         or has_table_privilege(r, 'public.' || t, 'update') or has_table_privilege(r, 'public.' || t, 'delete'))),
  (2, 'réglages : une ligne, l''agent allumé en mode appliqué',
     (select count(*) = 1 and bool_and(mode in ('applique', 'observation')) from public.moderation_reglages)),
  (3, 'sept déclencheurs de mise en file (publications, commentaires, réponses, signalements)',
     (select count(*) = 7 from pg_trigger t where not t.tgisinternal
        and ((t.tgrelid in ('public.posts'::regclass, 'public.post_comments'::regclass, 'public.comment_interactions'::regclass) and t.tgname in ('trg_moderation_file', 'trg_moderation_file_maj'))
          or (t.tgrelid = 'public.reports'::regclass and t.tgname = 'trg_moderation_file_signalement')))),
  (4, 'commentaires et réponses : masquage et gel en policies RESTRICTIVES',
     (select count(*) = 3 from pg_policies p where p.schemaname = 'public' and p.permissive = 'RESTRICTIVE'
        and ((p.tablename = 'post_comments' and p.policyname = 'Masquage des commentaires' and p.cmd = 'SELECT')
          or (p.tablename = 'post_comments' and p.policyname = 'post_comments_edition_sans_moderation' and p.cmd = 'UPDATE')
          or (p.tablename = 'comment_interactions' and p.policyname = 'Masquage des reponses' and p.cmd = 'SELECT')))),
  (5, 'publications : le masquage du pré-tri est toujours là',
     exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'posts' and p.policyname = 'Masquage apres signalements' and p.permissive = 'RESTRICTIVE')
     and exists (select 1 from pg_trigger t where t.tgname = 'trg_reports_pretri' and t.tgrelid = 'public.reports'::regclass)),
  (6, 'aucune fonction de l''agent n''est exécutable par anon ni authenticated',
     not exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) r
                  where p.pronamespace = 'public'::regnamespace and p.proname like 'moderation\_%'
                    and has_function_privilege(r, p.oid, 'execute'))),
  (7, 'contester : un compte connecté, jamais un visiteur',
     has_function_privilege('authenticated', 'public.contester_masquage(text)', 'execute')
     and not has_function_privilege('anon', 'public.contester_masquage(text)', 'execute')),
  (8, 'poser un masque : aucune porte directe, pas même service_role',
     not has_function_privilege('service_role', 'public.moderation_poser_masque(text,text,text,text)', 'execute')
     and not has_function_privilege('service_role', 'public.moderation_cible(text,text)', 'execute')),
  (9, 'un client ne lit toujours pas la file ni les examens par contenus_masques',
     not has_table_privilege('anon', 'public.contenus_masques', 'select')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'insert')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'update')),
  (10, 'les fonctions qui écrivent sont SECURITY DEFINER à search_path vide',
     (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('moderation_conclure', 'moderation_prendre', 'moderation_poser_masque', 'moderation_trancher', 'moderation_avis',
                           'contester_masquage', 'moderation_mettre_en_file', 'moderation_signalement_en_file', 'commentaire_masque', 'commentaire_en_moderation',
                           'reponse_masquee', 'moderation_cible', 'moderation_signalements_de', 'moderation_relacher', 'moderation_etat', 'trg_reports_pretri'))),
  (11, 'purge de la nuit planifiée (ou pg_cron absent)',
     to_regnamespace('cron') is null or exists (select 1 from cron.job where jobname = 'purge_moderation')),
  (12, 'le texte posé sur l''image et le partage sont lus ; un type, un identifiant, une adresse non',
     public.moderation_textes_json('[{"type":"evenement","eid":"ev_1","titre":"Sortie de dimanche"},{"type":"text","text":"un mot posé sur l''image","color":"#aabbcc"},{"type":"filtre","f":"sepia","src":"https://x.test/a.png"}]'::jsonb)
       = E'Sortie de dimanche\nun mot posé sur l''image'
     and public.moderation_textes_json(public.moderation_json('pas du json')) is null
     and public.moderation_date_reponse('srep_2026-12-23T20:11:02.123+00:00') = '2026-12-23 20:11:02.123+00'::timestamptz
     and public.moderation_date_reponse('srep_n''importe quoi') is null)
) as v(n, controle, ok_bool);

alter table _verdict_moderation_agent add column verdict text;
update _verdict_moderation_agent set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_moderation_agent
union all
select 13, 'minuteur du passage (information, non bloquant)',
       case when to_regnamespace('cron') is not null and exists (select 1 from cron.job where jobname = 'moderation_passage') then 'OK' else 'absent — voir les avis ci-dessus' end
order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_moderation_agent where verdict like 'ECHEC%') then
    raise exception 'moderation_agent : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_moderation_agent where verdict like 'ECHEC%');
  end if;
end
$verdict$;

commit;
