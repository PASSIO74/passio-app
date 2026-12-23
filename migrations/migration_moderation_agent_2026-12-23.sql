-- ═══════════════════════════════════════════════════════════════════════════
-- AGENT DE MODÉRATION — la file d'examen, le masquage des commentaires, la
-- contestation (2026-12-23, demande de Benjamin : « je veux que cela soit
-- automatisé »)
--
-- Jusqu'ici : une PUBLICATION signalée par trois comptes anciens était masquée
-- (pré-tri du 01/11), tout le reste attendait que l'éditeur ouvre son
-- téléphone, et un commentaire ne pouvait pas être masqué du tout. Personne ne
-- LISAIT ce qui se publiait.
--
-- L'agent (supabase/functions/_shared/moderation-agent.js, porté par la
-- fonction `pilotage`, action `moderation`) lit chaque publication et chaque
-- commentaire à sa création, à sa modification et à chaque signalement, et
-- MASQUE ce qui est gravement contraire aux règles. Cette migration est ce que
-- la BASE lui doit, et ce qu'elle lui refuse :
--
--   · `moderation_file` : ce qui attend d'être lu. Remplie par trois
--     déclencheurs (publications, commentaires, signalements) qui n'échouent
--     JAMAIS vers l'appelant : une file en panne ne retient pas une publication.
--   · `moderation_examens` : ce que l'agent a conclu — catégorie, gravité,
--     confiance, suite. JAMAIS le texte jugé : il se relit dans sa table.
--   · `contenus_masques` gagne `source` (signalements · agent · pilote), `motif`
--     (liste fermée) et `conteste_le` ; les COMMENTAIRES s'y masquent aussi
--     (`commentaire_masque` + policy RESTRICTIVE, comme `post_masque`).
--   · `moderation_conclure` : le SEUL chemin par lequel l'agent masque. Les
--     plafonds y sont comptés sous verrou (10 par heure, 40 par jour demandés ;
--     20 et 100 au plus, quoi que demande l'appelant). Ce qu'un humain a tranché
--     n'est jamais remasqué. L'auteur est prévenu, avec le motif.
--   · `contester_masquage` : l'auteur conteste d'un toucher ; le pilote tranche.
--   · `moderation_trancher` / `moderation_avis` : les deux gestes du pilote.
--
-- Ce que l'agent ne peut PAS faire, parce qu'aucune fonction ne le lui donne :
-- supprimer un contenu, suspendre un compte, classer « sans suite » le
-- signalement d'un membre. Masquer n'est pas supprimer : l'auteur voit encore
-- son contenu, tout se rétablit d'un toucher.
--
-- Minuteur : `moderation_passage` toutes les 2 min — il n'appelle la fonction
-- que si la file n'est pas vide (ou à l'heure et à la demie, pour le battement).
-- Posé seulement par le script officiel, sur un projet que Vault déclare servi
-- par ses fonctions (même règle que `pilotage_veille`). `purge_moderation`,
-- chaque nuit : examens de plus de 90 jours, file de plus de 7 jours.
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
--   drop trigger if exists trg_moderation_file_signalement on public.reports;
--   drop policy if exists "Masquage des commentaires" on public.post_comments;
--   drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
--   delete from public.contenus_masques where source <> 'signalements';
--   drop function if exists public.moderation_mettre_en_file(), public.moderation_signalement_en_file(),
--     public.commentaire_masque(text), public.commentaire_en_moderation(text), public.moderation_libelle(text),
--     public.moderation_poser_masque(text,text,text,text,text), public.moderation_prendre(integer,integer),
--     public.moderation_conclure(text,text,timestamptz,text,text,text,integer,text,text,text,integer,integer),
--     public.moderation_relacher(text,text,timestamptz,integer,text), public.moderation_agent_etat(),
--     public.moderation_noter_etalonnage(jsonb), public.moderation_battre(jsonb), public.moderation_regler(boolean,text),
--     public.moderation_etat(), public.moderation_trancher(text,text,text), public.moderation_avis(bigint,text),
--     public.contester_masquage(text), public.moderation_purger();
--   drop table if exists public.moderation_examens, public.moderation_file, public.moderation_reglages;
--   (les colonnes source / motif / conteste_le de contenus_masques peuvent rester : elles ont un défaut.)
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
  check (motif is null or motif in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite', 'detresse', 'manipulation'));
alter table public.contenus_masques drop constraint if exists contenus_masques_cible_check;
alter table public.contenus_masques add constraint contenus_masques_cible_check
  check (target_type in ('post', 'comment') and char_length(target_id) <= 120);

-- ─── ② Réglages, file, examens : service_role seul ───────────────────────────
create table if not exists public.moderation_reglages (
  id boolean primary key default true check (id),
  actif boolean not null default true,
  mode text not null default 'applique' check (mode in ('applique', 'observation')),
  etalonnage jsonb,
  battement jsonb,
  amorce_le timestamptz,
  maj_le timestamptz not null default now()
);
insert into public.moderation_reglages (id) values (true) on conflict (id) do nothing;

create table if not exists public.moderation_file (
  target_type text not null check (target_type in ('post', 'comment')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null default 'publication' check (origine in ('publication', 'signalement')),
  entre_le timestamptz not null default now(),
  pris_le timestamptz,
  essais integer not null default 0,
  primary key (target_type, target_id)
);
create index if not exists moderation_file_entre_le on public.moderation_file (entre_le);

create table if not exists public.moderation_examens (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null check (origine in ('publication', 'signalement')),
  examine_le timestamptz not null default now(),
  gravite text check (gravite in ('aucune', 'douteux', 'grave')),
  categorie text check (categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite', 'detresse', 'manipulation', 'aucune')),
  confiance integer check (confiance between 0 and 100),
  suite text not null check (suite in ('rien', 'masque', 'a_voir')),
  raison text check (raison is null or raison ~ '^[a-z_]{1,40}$'),
  revision text check (revision is null or char_length(revision) <= 60),
  avis text check (avis in ('masquer', 'rien')),
  avis_le timestamptz
);
create index if not exists moderation_examens_cible on public.moderation_examens (target_type, target_id, examine_le desc);
create index if not exists moderation_examens_le on public.moderation_examens (examine_le);
create index if not exists moderation_examens_a_voir on public.moderation_examens (examine_le desc) where suite = 'a_voir' and avis is null;

do $droits$
declare t text;
begin
  foreach t in array array['moderation_reglages', 'moderation_file', 'moderation_examens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $droits$;

-- ─── ③ La file : trois déclencheurs qui n'échouent jamais vers l'appelant ────
create or replace function public.moderation_mettre_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Dans son propre bloc : une file en panne ne retient ni une publication ni un commentaire.
  begin
    insert into public.moderation_file (target_type, target_id, origine)
    values (tg_argv[0], new.id, 'publication')
    on conflict (target_type, target_id) do update
      set entre_le = now(), pris_le = null, essais = 0;
  exception when others then
    raise warning 'modération : mise en file refusée (%)', sqlstate;
  end;
  return null;
end $$;

create or replace function public.moderation_signalement_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Un commentaire d'ACTIVITÉ (`ec_…`, table event_comments) n'est pas un commentaire de publication.
  if new.target_type not in ('post', 'comment') or new.target_id is null or new.target_id like 'ec\_%' then return null; end if;
  begin
    insert into public.moderation_file (target_type, target_id, origine)
    values (new.target_type, new.target_id, 'signalement')
    on conflict (target_type, target_id) do update
      set origine = 'signalement', entre_le = now(), pris_le = null, essais = 0;
  exception when others then
    raise warning 'modération : signalement non mis en file (%)', sqlstate;
  end;
  return null;
end $$;

drop trigger if exists trg_moderation_file on public.posts;
create trigger trg_moderation_file after insert on public.posts
  for each row when (btrim(coalesce(new.content, '')) <> '')
  execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file_maj on public.posts;
create trigger trg_moderation_file_maj after update of content on public.posts
  for each row when (new.content is distinct from old.content and btrim(coalesce(new.content, '')) <> '')
  execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file on public.post_comments;
create trigger trg_moderation_file after insert on public.post_comments
  for each row when (btrim(coalesce(new.content, '')) <> '')
  execute function public.moderation_mettre_en_file('comment');
drop trigger if exists trg_moderation_file_maj on public.post_comments;
create trigger trg_moderation_file_maj after update of content on public.post_comments
  for each row when (new.content is distinct from old.content and btrim(coalesce(new.content, '')) <> '')
  execute function public.moderation_mettre_en_file('comment');
drop trigger if exists trg_moderation_file_signalement on public.reports;
create trigger trg_moderation_file_signalement after insert on public.reports
  for each row execute function public.moderation_signalement_en_file();

-- ─── ④ Le masquage d'un commentaire : lu par la policy, sous le rôle du lecteur ──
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
-- Un booléen sur un identifiant que l'appelant connaît déjà, comme `post_masque`.
grant execute on function public.commentaire_masque(text), public.commentaire_en_moderation(text) to anon, authenticated, service_role;

drop policy if exists "Masquage des commentaires" on public.post_comments;
create policy "Masquage des commentaires" on public.post_comments
  as restrictive for select to public
  using (author_id = (select auth.uid())::text or not public.commentaire_masque(id));
drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
create policy "post_comments_edition_sans_moderation" on public.post_comments
  as restrictive for update to authenticated
  using (not public.commentaire_en_moderation(id))
  with check (not public.commentaire_en_moderation(id));

-- ─── ⑤ Poser un masque : le motif dit à l'auteur, les signalants prévenus ────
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
    when 'detresse' then 'personne en détresse'
    when 'manipulation' then 'tentative de tromper la modération'
    else 'non-respect des règles de PASSIO'
  end;
$$;

-- Interne (jamais exposée) : écrit le masque, prévient l'auteur, classe les signalements
-- ouverts de la cible et prévient leurs auteurs. Rend FAUX si un masque ou une décision
-- existe déjà (ce qu'un humain a rétabli n'est jamais remasqué), ou si la cible a disparu.
create or replace function public.moderation_poser_masque(p_type text, p_id text, p_source text, p_motif text, p_decision text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur text;
  v_quoi text := case when p_type = 'comment' then 'Ton commentaire' else 'Ta publication' end;
  v_e text := case when p_type = 'comment' then '' else 'e' end;
  r record;
begin
  if p_type = 'post' then select p.author_id into v_auteur from public.posts p where p.id = p_id;
  elsif p_type = 'comment' then select c.author_id into v_auteur from public.post_comments c where c.id = p_id;
  end if;
  if v_auteur is null then return false; end if;
  insert into public.contenus_masques (target_type, target_id, signaleurs, source, motif, decision, decide_le)
  values (p_type, p_id, 0, p_source, p_motif, p_decision, case when p_decision is null then null else now() end)
  on conflict (target_type, target_id) do nothing;
  if not found then return false; end if;

  -- L'exposé des motifs à l'auteur (DSA art. 17) : quoi, pourquoi, par quel moyen, comment contester.
  begin
    perform set_config('passio.notification_serveur', '1', true);
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values ('n_m_a_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
            v_quoi || ' a été masqué' || v_e
              || case when p_source = 'agent' then ' automatiquement' else '' end
              || ' : ' || public.moderation_libelle(p_motif) || '. '
              || case when p_type = 'comment' then 'Il' else 'Elle' end || ' reste visible pour toi seulement. '
              || case when p_decision is null then 'Si c''est une erreur, touche ce message pour contester : une personne relira.'
                      else 'Pour contester, écris à l''équipe depuis « Aide et retour ».' end,
            false, now())
    on conflict (id) do nothing;
  exception when others then
    raise warning 'modération : auteur non prévenu (%)', sqlstate;
  end;

  -- Les signalements ouverts de la cible sont pris en charge ; leurs auteurs le savent (DSA art. 16).
  for r in
    update public.reports set status = 'handled', handled_at = now(), handled_note = left('masqué (' || p_source || ') : ' || coalesce(p_motif, '—'), 200)
     where target_type = p_type and target_id = p_id and coalesce(status, 'open') = 'open'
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

-- ─── ⑥ Le passage de l'agent ────────────────────────────────────────────────
-- Prendre un lot : la réservation (`pris_le`) tient 10 minutes, deux passages ne lisent pas
-- la même cible, et le plafond du jour est compté ICI (un examen = un appel payant).
create or replace function public.moderation_prendre(p_max integer, p_plafond_jour integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fait integer;
  v_lot jsonb := '[]'::jsonb;
  r record;
  v_texte text; v_contexte text; v_auteur text;
begin
  select count(*) into v_fait from public.moderation_examens where examine_le > now() - interval '24 hours';
  if v_fait >= least(greatest(coalesce(p_plafond_jour, 0), 0), 5000) then
    return jsonb_build_object('plafond', true, 'lot', v_lot);
  end if;
  for r in
    select f.target_type, f.target_id, f.origine, f.entre_le, f.essais
      from public.moderation_file f
     where f.pris_le is null or f.pris_le < now() - interval '10 minutes'
     order by (f.origine = 'signalement') desc, f.entre_le
     limit least(greatest(coalesce(p_max, 0), 0), 50, least(greatest(coalesce(p_plafond_jour, 0), 0), 5000) - v_fait)
       for update skip locked
  loop
    v_texte := null; v_contexte := null; v_auteur := null;
    if r.target_type = 'post' then
      select p.content, p.author_id into v_texte, v_auteur from public.posts p where p.id = r.target_id;
    else
      select c.content, c.author_id, (select left(p.content, 600) from public.posts p where p.id = c.post_id)
        into v_texte, v_auteur, v_contexte from public.post_comments c where c.id = r.target_id;
    end if;
    if v_auteur is null then
      -- La cible a disparu depuis : plus rien à lire.
      delete from public.moderation_file where target_type = r.target_type and target_id = r.target_id;
      continue;
    end if;
    update public.moderation_file set pris_le = now(), essais = essais + 1
     where target_type = r.target_type and target_id = r.target_id;
    v_lot := v_lot || jsonb_build_object(
      'type', r.target_type, 'id', r.target_id, 'origine', r.origine, 'entre_le', r.entre_le, 'essais', r.essais + 1,
      'texte', left(coalesce(v_texte, ''), 20000), 'contexte', v_contexte,
      'deja_tranche', exists (select 1 from public.contenus_masques m where m.target_type = r.target_type and m.target_id = r.target_id),
      'signale', exists (select 1 from public.reports s where s.target_type = r.target_type and s.target_id = r.target_id and coalesce(s.status, 'open') = 'open'));
  end loop;
  return jsonb_build_object('plafond', false, 'lot', v_lot);
end $$;

-- Conclure : le SEUL chemin par lequel l'agent masque. Les plafonds sont comptés sous un
-- verrou de transaction ; au-delà, le masquage devient une remontée au pilote.
create or replace function public.moderation_conclure(
  p_type text, p_id text, p_entre_le timestamptz, p_origine text, p_gravite text, p_categorie text, p_confiance integer,
  p_suite text, p_raison text, p_revision text, p_par_heure integer, p_par_jour integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suite text := p_suite;
  v_raison text := p_raison;
  v_h integer; v_j integer;
  v_pose boolean := false;
begin
  if p_type not in ('post', 'comment') or p_suite not in ('rien', 'masque', 'a_voir') or p_id is null then
    raise exception 'moderation_conclure : cible ou suite hors liste' using errcode = '22023';
  end if;
  if v_suite = 'masque' then
    -- Un masquage exige un verdict complet, grave, d'une catégorie que l'agent a le droit de masquer.
    if p_gravite is distinct from 'grave' or p_categorie is null
       or p_categorie not in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then
      v_suite := 'a_voir'; v_raison := 'non_masquable';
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
        v_pose := public.moderation_poser_masque(p_type, p_id, 'agent', p_categorie, null);
        if not v_pose then v_suite := 'rien'; v_raison := 'disparu'; end if;
      end if;
    end if;
  end if;
  insert into public.moderation_examens (target_type, target_id, origine, gravite, categorie, confiance, suite, raison, revision)
  values (p_type, p_id, case when p_origine = 'signalement' then 'signalement' else 'publication' end,
          p_gravite, p_categorie, p_confiance, v_suite, left(v_raison, 40), left(p_revision, 60));
  -- Modifiée pendant l'examen, la cible est RE-entrée dans la file (`entre_le` a changé) : elle y reste.
  delete from public.moderation_file where target_type = p_type and target_id = p_id and entre_le = p_entre_le;
  return jsonb_build_object('suite', v_suite, 'raison', v_raison, 'masque', v_pose);
end $$;

-- Relâcher après une panne du modèle. Au bout des essais : le signalé remonte au pilote
-- (« non jugé »), le reste sort de la file sans bruit — les signalements restent la voie.
create or replace function public.moderation_relacher(p_type text, p_id text, p_entre_le timestamptz, p_essais_max integer, p_revision text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare f record;
begin
  select * into f from public.moderation_file where target_type = p_type and target_id = p_id and entre_le = p_entre_le for update;
  if not found then return false; end if;
  if f.essais >= least(greatest(coalesce(p_essais_max, 1), 1), 10) then
    insert into public.moderation_examens (target_type, target_id, origine, suite, raison, revision)
    values (p_type, p_id, f.origine, case when f.origine = 'signalement' then 'a_voir' else 'rien' end, 'non_juge', left(p_revision, 60));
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

create or replace function public.moderation_battre(p_battement jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.moderation_reglages set battement = p_battement
   where id and jsonb_typeof(p_battement) = 'object' and pg_column_size(p_battement) < 2000;
$$;

-- ─── ⑦ Le pilote ────────────────────────────────────────────────────────────
create or replace function public.moderation_regler(p_actif boolean, p_mode text)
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
     set actif = coalesce(p_actif, actif), mode = coalesce(p_mode, mode), maj_le = now()
   where id;
  return (select jsonb_build_object('actif', r.actif, 'mode', r.mode) from public.moderation_reglages r where r.id);
end $$;

-- Tout ce que le pilotage montre, en UNE lecture. Les extraits sont écrits par des inconnus :
-- la page les rend en TEXTE. Une cible disparue n'est plus listée.
create or replace function public.moderation_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with cibles as (
    select 'post'::text as t, p.id, p.content from public.posts p
     where p.id in (select m.target_id from public.contenus_masques m where m.target_type = 'post' and m.decision is null
                    union select e.target_id from public.moderation_examens e where e.target_type = 'post' and e.suite = 'a_voir' and e.avis is null and e.examine_le > now() - interval '14 days')
    union all
    select 'comment', c.id, c.content from public.post_comments c
     where c.id in (select m.target_id from public.contenus_masques m where m.target_type = 'comment' and m.decision is null
                    union select e.target_id from public.moderation_examens e where e.target_type = 'comment' and e.suite = 'a_voir' and e.avis is null and e.examine_le > now() - interval '14 days')
  ),
  masques as (
    select m.target_type, m.target_id, m.source, m.motif, m.signaleurs, m.masque_le, m.conteste_le, left(coalesce(c.content, ''), 160) as extrait
      from public.contenus_masques m join cibles c on c.t = m.target_type and c.id = m.target_id
     where m.decision is null
     order by (m.conteste_le is not null) desc, m.masque_le desc
     limit 20
  ),
  dernier as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     where e.examine_le > now() - interval '14 days'
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  a_voir as (
    select d.id, d.target_type, d.target_id, d.categorie, d.gravite, d.confiance, d.raison, d.examine_le, left(coalesce(c.content, ''), 160) as extrait
      from dernier d join cibles c on c.t = d.target_type and c.id = d.target_id
     where d.suite = 'a_voir' and d.avis is null
       and not exists (select 1 from public.contenus_masques m where m.target_type = d.target_type and m.target_id = d.target_id)
       -- Signalée et encore ouverte : la carte du signalement porte déjà l'avis de l'agent.
       and not exists (select 1 from public.reports s where s.target_type = d.target_type and s.target_id = d.target_id and coalesce(s.status, 'open') = 'open')
  )
  select jsonb_build_object(
    'actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage, 'battement', r.battement,
    'en_file', (select count(*) from public.moderation_file),
    'compteurs', (select jsonb_build_object(
        'examines_24h', count(*) filter (where e.examine_le > now() - interval '24 hours'),
        'masques_24h', count(*) filter (where e.examine_le > now() - interval '24 hours' and e.suite = 'masque'),
        'examines_7j', count(*), 'masques_7j', count(*) filter (where e.suite = 'masque'))
      from public.moderation_examens e where e.examine_le > now() - interval '7 days'),
    'masques', coalesce((select jsonb_agg(jsonb_build_object('type', x.target_type, 'id', x.target_id, 'source', x.source, 'motif', x.motif,
        'signaleurs', x.signaleurs, 'le', x.masque_le, 'conteste_le', x.conteste_le, 'extrait', x.extrait)
        order by (x.conteste_le is not null) desc, x.masque_le desc) from masques x), '[]'::jsonb),
    'a_voir_total', (select count(*) from a_voir),
    'a_voir', coalesce((select jsonb_agg(jsonb_build_object('examen', x.id, 'type', x.target_type, 'id', x.target_id, 'categorie', x.categorie,
        'gravite', x.gravite, 'confiance', x.confiance, 'raison', x.raison, 'le', x.examine_le, 'extrait', x.extrait)
        order by (x.raison = 'detresse') desc, x.examine_le desc)
      from (select * from a_voir order by (raison = 'detresse') desc, examine_le desc limit 10) x), '[]'::jsonb),
    -- L'avis de l'agent sur ce que des membres ont signalé et qui attend encore le pilote.
    'avis_signalements', coalesce((select jsonb_object_agg(d.target_type || '|' || d.target_id,
        jsonb_build_object('gravite', d.gravite, 'categorie', d.categorie, 'confiance', d.confiance, 'raison', d.raison))
      from dernier d
     where exists (select 1 from public.reports s where s.target_type = d.target_type and s.target_id = d.target_id and coalesce(s.status, 'open') = 'open')), '{}'::jsonb))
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
  if p_type not in ('post', 'comment') or p_decision not in ('retablir', 'garder') or p_id is null then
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
     where target_type = p_type and target_id = p_id
       and (coalesce(status, 'open') = 'open' or (status = 'handled' and handled_note like 'masqué (%'));
    if p_type = 'post' then select p.author_id into v_auteur from public.posts p where p.id = p_id;
    else select c.author_id into v_auteur from public.post_comments c where c.id = p_id; end if;
    if v_auteur is not null then
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_r_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
                case when p_type = 'comment' then 'Ton commentaire est de nouveau visible de tous' else 'Ta publication est de nouveau visible de tous' end
                  || ' : après relecture, rien ne justifiait de l''avoir masqué' || case when p_type = 'comment' then '' else 'e' end || '. Désolé pour la gêne.',
                false, now())
        on conflict (id) do nothing;
        perform set_config('passio.notification_serveur', '', true);
      exception when others then
        raise warning 'modération : rétablissement non annoncé (%)', sqlstate;
      end;
    end if;
  else
    update public.reports set status = 'handled', handled_at = now(), handled_note = 'pilotage téléphone'
     where target_type = p_type and target_id = p_id and coalesce(status, 'open') = 'open';
  end if;
  return jsonb_build_object('ok', true, 'source', v_source);
end $$;

-- Le pilote répond à une remontée de l'agent : « masquer » ou « rien ».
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
  if p_avis not in ('masquer', 'rien') then raise exception 'moderation_avis : avis hors liste' using errcode = '22023'; end if;
  select * into e from public.moderation_examens where id = p_examen and suite = 'a_voir' and avis is null for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'deja_repondu'); end if;
  if p_avis = 'masquer' then
    v_pose := public.moderation_poser_masque(e.target_type, e.target_id, 'pilote',
      case when e.categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then e.categorie else null end, 'garde');
  end if;
  update public.moderation_examens set avis = p_avis, avis_le = now()
   where target_type = e.target_type and target_id = e.target_id and suite = 'a_voir' and avis is null;
  return jsonb_build_object('ok', true, 'masque', v_pose);
end $$;

-- ─── ⑧ L'auteur conteste : une fois, tant que le pilote n'a pas tranché ──────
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
       or (m.target_type = 'comment' and exists (select 1 from public.post_comments c where c.id = m.target_id and c.author_id = v_uid)));
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ─── ⑨ Le journal dit qui a masqué et pourquoi ──────────────────────────────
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

-- ─── ⑩ La purge de la nuit ───────────────────────────────────────────────────
create or replace function public.moderation_purger()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a integer; b integer; c integer; d integer;
begin
  delete from public.moderation_examens where examine_le < now() - interval '90 days';
  get diagnostics a = row_count;
  delete from public.moderation_file where entre_le < now() - interval '7 days';
  get diagnostics b = row_count;
  -- Un masque de l'agent que personne n'a contesté en 30 jours est tenu pour acquis.
  update public.contenus_masques set decision = 'garde', decide_le = now()
   where source = 'agent' and decision is null and conteste_le is null and masque_le < now() - interval '30 days';
  get diagnostics c = row_count;
  -- Un masque en attente dont la cible a été supprimée n'attend plus personne.
  delete from public.contenus_masques m
   where m.decision is null
     and ((m.target_type = 'post' and not exists (select 1 from public.posts p where p.id = m.target_id))
       or (m.target_type = 'comment' and not exists (select 1 from public.post_comments k where k.id = m.target_id)));
  get diagnostics d = row_count;
  return jsonb_build_object('examens', a, 'file', b, 'masques_acquis', c, 'masques_orphelins', d);
end $$;

-- ─── ⑪ Droits : rien pour un client, sauf contester (compte connecté) ────────
do $fonctions$
declare f text;
begin
  foreach f in array array[
    'moderation_mettre_en_file()', 'moderation_signalement_en_file()', 'moderation_libelle(text)',
    'moderation_poser_masque(text,text,text,text,text)', 'moderation_prendre(integer,integer)',
    'moderation_conclure(text,text,timestamptz,text,text,text,integer,text,text,text,integer,integer)',
    'moderation_relacher(text,text,timestamptz,integer,text)', 'moderation_agent_etat()', 'moderation_noter_etalonnage(jsonb)',
    'moderation_battre(jsonb)', 'moderation_regler(boolean,text)', 'moderation_etat()', 'moderation_trancher(text,text,text)',
    'moderation_avis(bigint,text)', 'moderation_purger()', 'contenus_masques_journal()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- `moderation_poser_masque` n'est appelée que par les fonctions ci-dessus : pas même par service_role.
  revoke all on function public.moderation_poser_masque(text,text,text,text,text) from service_role;
  revoke all on function public.contester_masquage(text) from public, anon;
  grant execute on function public.contester_masquage(text) to authenticated, service_role;
end $fonctions$;

-- ─── ⑫ Amorçage : ce qui est déjà publié est lu UNE fois ─────────────────────
do $amorce$
begin
  if (select amorce_le is null from public.moderation_reglages where id) then
    insert into public.moderation_file (target_type, target_id, origine)
    select 'post', p.id, 'publication' from public.posts p where btrim(coalesce(p.content, '')) <> '' and char_length(p.id) <= 120
    on conflict do nothing;
    insert into public.moderation_file (target_type, target_id, origine)
    select 'comment', c.id, 'publication' from public.post_comments c where btrim(coalesce(c.content, '')) <> '' and char_length(c.id) <= 120
    on conflict do nothing;
    update public.moderation_reglages set amorce_le = now() where id;
  end if;
end $amorce$;

-- ─── ⑬ Minuteurs ─────────────────────────────────────────────────────────────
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
  (1, 'trois tables de l''agent, RLS active, aucun droit client',
     (select count(*) = 3 and bool_and(c.relrowsecurity) from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relname in ('moderation_reglages', 'moderation_file', 'moderation_examens'))
     and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['moderation_reglages', 'moderation_file', 'moderation_examens']) t
                      where has_table_privilege(r, 'public.' || t, 'select') or has_table_privilege(r, 'public.' || t, 'insert')
                         or has_table_privilege(r, 'public.' || t, 'update') or has_table_privilege(r, 'public.' || t, 'delete'))),
  (2, 'réglages : une ligne, l''agent allumé en mode appliqué',
     (select count(*) = 1 and bool_and(mode in ('applique', 'observation')) from public.moderation_reglages)),
  (3, 'cinq déclencheurs de mise en file (publications, commentaires, signalements)',
     (select count(*) = 5 from pg_trigger t where not t.tgisinternal
        and ((t.tgrelid in ('public.posts'::regclass, 'public.post_comments'::regclass) and t.tgname in ('trg_moderation_file', 'trg_moderation_file_maj'))
          or (t.tgrelid = 'public.reports'::regclass and t.tgname = 'trg_moderation_file_signalement')))),
  (4, 'commentaires : masquage et gel en policies RESTRICTIVES',
     (select count(*) = 2 from pg_policies p where p.schemaname = 'public' and p.tablename = 'post_comments' and p.permissive = 'RESTRICTIVE'
        and ((p.policyname = 'Masquage des commentaires' and p.cmd = 'SELECT') or (p.policyname = 'post_comments_edition_sans_moderation' and p.cmd = 'UPDATE')))),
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
     not has_function_privilege('service_role', 'public.moderation_poser_masque(text,text,text,text,text)', 'execute')),
  (9, 'un client ne lit toujours pas la file ni les examens par contenus_masques',
     not has_table_privilege('anon', 'public.contenus_masques', 'select')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'insert')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'update')),
  (10, 'les fonctions qui écrivent sont SECURITY DEFINER à search_path vide',
     (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('moderation_conclure', 'moderation_prendre', 'moderation_poser_masque', 'moderation_trancher', 'moderation_avis',
                           'contester_masquage', 'moderation_mettre_en_file', 'moderation_signalement_en_file', 'commentaire_masque', 'commentaire_en_moderation'))),
  (11, 'purge de la nuit planifiée (ou pg_cron absent)',
     to_regnamespace('cron') is null or exists (select 1 from cron.job where jobname = 'purge_moderation'))
) as v(n, controle, ok_bool);

alter table _verdict_moderation_agent add column verdict text;
update _verdict_moderation_agent set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_moderation_agent
union all
select 12, 'minuteur du passage (information, non bloquant)',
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
