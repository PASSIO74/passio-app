-- ═════════════════════════════════════════════════════════════════════════════════════════════════
-- IMPRESSIONS ET STATISTIQUES DES PUBLICATIONS, FAÇON LINKEDIN (2026-12-30)
-- Demande de Benjamin : « Nous n'avons plus les likes sur le contenu, par contre rajoute tout le même
-- système que LinkedIn avec les impressions, mets les statistiques, fais pareil. »
--
-- Une transaction, REJOUABLE, tableau de verdict en fin. Aucun prérequis client : le client servi
-- AVANT cette migration n'appelle rien de ce qu'elle crée ; le client qui la suit (js/app-03b-statistiques.js)
-- se tait tant que `enregistrer_vues` n'existe pas (PGRST202 / 404) et s'allume de lui-même ensuite.
--
-- CE QUI CHANGE :
--   ① `post_impressions` (post_id, user_id, jour) : le DÉTAIL — combien de fois un compte a eu une
--      publication à l'écran un jour donné (`n`), et combien de fois il est allé de cette publication
--      au profil de son auteur (`visites_profil`). AUCUN droit client, aucune policy : aucune liste
--      « qui a vu quoi » n'est servie — ni à l'auteur, ni au lecteur, ni à un tiers. Comme LinkedIn :
--      des nombres (et ce que de petits nombres laissent deviner est écrit aux résidus).
--   ② `post_statistiques` (post_id) : les TOTAUX à vie (impressions, personnes touchées). Aucun droit
--      client. C'est eux que lit la ligne « N impressions » sous une publication ; ils survivent à la
--      purge du détail.
--   ③ `profil_vues` (profil_id, user_id, jour) : les vues d'un profil. Aucun droit client.
--   ④ `enregistrer_vues(impressions[], visites[], profils[])` : SEUL chemin d'écriture. Le serveur
--      relit tout : un compte connecté, pas en suppression ; une publication qu'il a le droit de voir
--      (`post_is_visible` : compte privé, blocage, masquage) et qui n'est pas la sienne ; un profil qui
--      n'est pas le sien et avec lequel il n'est pas en blocage. Bornes : 50 publications et 10 profils
--      par appel, 30 appels par minute et par compte (`debit_compter`), 10 par jour et par couple
--      (compte, publication) : un compte seul ajoute au plus 10 affichages par jour à une publication,
--      et une seule « personne touchée ». Les lots s'écrivent dans l'ordre des identifiants : deux
--      comptes qui envoient les mêmes publications dans un ordre différent ne s'interbloquent pas.
--   ⑤ Trois lectures, réservées à l'AUTEUR, qui ne rendent que des nombres :
--        `impressions_de_mes_publications(ids[])` — la ligne sous chacune de mes publications ;
--        `statistiques_publication(id)` — impressions, personnes touchées, commentaires, partages,
--           visites du profil, abonnés gagnés, courbe des 28 derniers jours, et — À PARTIR DE
--           5 PERSONNES touchées seulement — la part d'abonnés et les passions les plus représentées
--           (en dessous, une répartition désignerait presque quelqu'un) ;
--        `statistiques_createur(jours)` — 7, 28 ou 90 jours : impressions, personnes, abonnés, vues du
--           profil, chacune avec la période précédente, la courbe et les publications les plus vues.
--   ⑥ `purger_vues_detail(interval)` + tâche `purge_vues_detail` (chaque jour, 03:47 UTC) : le détail
--      par personne vit 13 mois (durée déjà appliquée à `analytics_events`), les totaux restent.
--
-- CE QUI EST COMPTÉ : une « impression » est un affichage — la carte à l'écran pour moitié au moins,
-- 300 ms, côté client. La publication de l'auteur vue par lui-même ne compte pas. Un visiteur sans
-- compte ne compte pas (aucun droit `anon`).
--
-- RÉSIDUS ASSUMÉS :
--   · DE PETITS NOMBRES LAISSENT DEVINER : `follows` se lit avec sa date, donc « abonnés gagnés : 1 »
--     le jour où un seul compte s'est abonné dit à l'auteur que ce compte est venu par cette
--     publication ; l'auteur d'un compte privé à un seul abonné sait qui est sa « 1 personne
--     touchée » ; relever les passions à 5 puis à 6 personnes donne par différence celles de la
--     sixième (qui sont publiques sur son profil). Inhérent au modèle ; aucune liste n'est servie ;
--   · « abonnés gagnés » est une ATTRIBUTION, pas une preuve : un abonnement compté est celui d'un
--     compte venu sur le profil depuis la publication le même jour (heure de Paris) ;
--   · après la purge du détail (13 mois), un compte qui revoit une vieille publication est recompté
--     dans « personnes touchées » ;
--   · tables NON publiées en temps réel : les chiffres se relisent à l'ouverture ;
--   · le détail n'entre pas dans l'export du compte (comme `story_likes`) : il part avec le profil
--     (clé étrangère, cascade).
--
-- RETOUR ARRIÈRE (éditeur SQL). État d'arrivée : aucune des six fonctions, aucune des trois tables,
-- pas de tâche `purge_vues_detail`. Le client se tait de lui-même.
--| begin;
--| select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'purge_vues_detail';
--| drop function if exists public.statistiques_createur(integer);
--| drop function if exists public.statistiques_publication(text);
--| drop function if exists public.impressions_de_mes_publications(text[]);
--| drop function if exists public.enregistrer_vues(text[], text[], text[]);
--| drop function if exists public.purger_vues_detail(interval);
--| drop table if exists public.profil_vues;
--| drop table if exists public.post_statistiques;
--| drop table if exists public.post_impressions;
--| drop index if exists public.idx_posts_partage;
--| notify pgrst, 'reload schema';
--| commit;
-- ═════════════════════════════════════════════════════════════════════════════════════════════════
begin;

-- ── ① Le détail : jamais lisible par un client ───────────────────────────────────────────────────
create table if not exists public.post_impressions (
  post_id        text not null references public.posts(id) on delete cascade,
  user_id        text not null references public.profiles(id) on delete cascade,
  jour           date not null,
  n              integer not null default 0
                   constraint post_impressions_n_borne check (n between 0 and 10),
  visites_profil integer not null default 0
                   constraint post_impressions_visites_borne check (visites_profil between 0 and 10),
  primary key (post_id, user_id, jour)
);
create index if not exists post_impressions_post_jour_idx on public.post_impressions (post_id, jour);
create index if not exists post_impressions_user_idx on public.post_impressions (user_id);
create index if not exists post_impressions_jour_idx on public.post_impressions (jour);
-- « Partages » d'une publication : sans cet index, chaque ouverture des statistiques balaie `posts`.
create index if not exists idx_posts_partage on public.posts (shared_from_post_id) where shared_from_post_id is not null;
alter table public.post_impressions enable row level security;
revoke all on public.post_impressions from public, anon, authenticated;

-- ── ② Les totaux à vie ───────────────────────────────────────────────────────────────────────────
create table if not exists public.post_statistiques (
  post_id     text primary key references public.posts(id) on delete cascade,
  impressions bigint not null default 0 constraint post_statistiques_impressions_borne check (impressions >= 0),
  personnes   bigint not null default 0 constraint post_statistiques_personnes_borne check (personnes >= 0)
);
alter table public.post_statistiques enable row level security;
revoke all on public.post_statistiques from public, anon, authenticated;

-- ── ③ Les vues de profil ─────────────────────────────────────────────────────────────────────────
create table if not exists public.profil_vues (
  profil_id text not null references public.profiles(id) on delete cascade,
  user_id   text not null references public.profiles(id) on delete cascade,
  jour      date not null,
  n         integer not null default 1 constraint profil_vues_n_borne check (n between 1 and 10),
  primary key (profil_id, user_id, jour)
);
create index if not exists profil_vues_user_idx on public.profil_vues (user_id);
create index if not exists profil_vues_jour_idx on public.profil_vues (jour);
alter table public.profil_vues enable row level security;
revoke all on public.profil_vues from public, anon, authenticated;

-- ── ④ L'écriture : un seul chemin, tout est relu ici ──────────────────────────────────────────────
create or replace function public.enregistrer_vues(
  p_impressions text[] default '{}', p_visites text[] default '{}', p_profils text[] default '{}'
) returns integer
language plpgsql security definer set search_path = '' as $fn$
declare
  moi    text := (select auth.uid())::text;
  auj    date := (pg_catalog.now() at time zone 'Europe/Paris')::date;
  ecrits integer := 0;
  v      integer;
begin
  if moi is null or public.suppression_de_mon_compte() then return 0; end if;
  if coalesce(pg_catalog.cardinality(p_impressions), 0) > 50
     or coalesce(pg_catalog.cardinality(p_visites), 0) > 50
     or coalesce(pg_catalog.cardinality(p_profils), 0) > 10 then
    raise exception 'vues_lot_trop_grand' using errcode = '22023';
  end if;
  perform public.debit_compter('enregistrer_vues', moi, 30);

  with entrees as (
    select e.id, pg_catalog.max(e.vu) as vu, pg_catalog.max(e.visite) as visite
      from (select pg_catalog.unnest(coalesce(p_impressions, '{}'::text[])) as id, 1 as vu, 0 as visite
            union all
            select pg_catalog.unnest(coalesce(p_visites, '{}'::text[])), 0, 1) e
     where e.id is not null
     group by e.id
  ), admis as (
    select p.id,
           -- Le plafond du jour : au-delà, l'affichage ne compte plus (ni au détail, ni au total).
           case when coalesce(t.n, 0) < 10 then e.vu else 0 end as vu,
           case when coalesce(t.visites_profil, 0) < 10 then e.visite else 0 end as visite,
           not exists (select 1 from public.post_impressions d
                        where d.post_id = p.id and d.user_id = moi and d.n > 0) as premiere
      from entrees e
      join public.posts p on p.id = e.id
      left join public.post_impressions t on t.post_id = p.id and t.user_id = moi and t.jour = auj
     where p.author_id <> moi
       and public.post_is_visible(p.id)
  ), detail as (
    insert into public.post_impressions as i (post_id, user_id, jour, n, visites_profil)
    -- ⚠️ `order by` : les verrous se prennent dans le même ordre pour tous les comptes (sinon 40P01
    --    entre deux lots qui partagent des publications, et le lot perdant n'est pas rejoué).
    select a.id, moi, auj, a.vu, a.visite from admis a where a.vu + a.visite > 0 order by a.id
    on conflict (post_id, user_id, jour) do update
      set n = least(i.n + excluded.n, 10),
          visites_profil = least(i.visites_profil + excluded.visites_profil, 10)
    returning 1
  ), total as (
    insert into public.post_statistiques as s (post_id, impressions, personnes)
    select a.id, a.vu, case when a.premiere then 1 else 0 end from admis a where a.vu > 0 order by a.id
    on conflict (post_id) do update
      set impressions = s.impressions + excluded.impressions,
          personnes = s.personnes + excluded.personnes
    returning 1
  )
  -- `total` s'exécute en entier même si rien ne le lit (CTE qui écrit).
  select pg_catalog.count(*) from detail into v;
  ecrits := coalesce(v, 0);

  insert into public.profil_vues as pv (profil_id, user_id, jour, n)
  select pr.id, moi, auj, 1
    from public.profiles pr
   where pr.id = any (coalesce(p_profils, '{}'::text[]))
     and pr.id <> moi
     and not public.is_blocked_with(pr.id)
   order by pr.id
  on conflict (profil_id, user_id, jour) do update set n = pv.n + 1 where pv.n < 10;
  get diagnostics v = row_count;
  return ecrits + coalesce(v, 0);
end $fn$;
revoke all on function public.enregistrer_vues(text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.enregistrer_vues(text[], text[], text[]) to authenticated;

-- ── ⑤ Les lectures : l'auteur, et des nombres ────────────────────────────────────────────────────
create or replace function public.impressions_de_mes_publications(p_post_ids text[])
returns table (post_id text, impressions bigint)
language sql stable security definer set search_path = '' as $fn$
  select p.id, coalesce(s.impressions, 0)::bigint
    from public.posts p
    left join public.post_statistiques s on s.post_id = p.id
   where (select auth.uid()) is not null
     and p.author_id = (select auth.uid())::text
     and p.id = any ((coalesce(p_post_ids, '{}'::text[]))[1:60])
$fn$;
revoke all on function public.impressions_de_mes_publications(text[]) from public, anon, authenticated;
grant execute on function public.impressions_de_mes_publications(text[]) to authenticated;

create or replace function public.statistiques_publication(p_post_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  moi       text := (select auth.uid())::text;
  auj       date := (pg_catalog.now() at time zone 'Europe/Paris')::date;
  seuil     constant integer := 5;
  touchees  bigint;
  passions  jsonb := null;
begin
  if moi is null or p_post_id is null then return null; end if;
  if not exists (select 1 from public.posts p where p.id = p_post_id and p.author_id = moi) then
    return null;
  end if;

  select pg_catalog.count(distinct i.user_id) into touchees
    from public.post_impressions i where i.post_id = p_post_id and i.n > 0;

  -- En dessous du seuil, une répartition par passion désignerait presque une personne : rien.
  if touchees >= seuil then
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', t.passion_id, 'label', t.label, 'emoji', t.emoji, 'personnes', t.n)
             order by t.n desc, t.label)
      into passions
      from (select up.passion_id, pa.label, pa.emoji, pg_catalog.count(distinct up.user_id) as n
              from public.user_passions up
              join public.passions pa on pa.id = up.passion_id
             where up.archived is not true
               and up.user_id in (select i.user_id from public.post_impressions i
                                   where i.post_id = p_post_id and i.n > 0)
             group by up.passion_id, pa.label, pa.emoji
             order by pg_catalog.count(distinct up.user_id) desc, pa.label
             limit 5) t;
  end if;

  return pg_catalog.jsonb_build_object(
    'post_id', p_post_id,
    'impressions', coalesce((select s.impressions from public.post_statistiques s where s.post_id = p_post_id), 0),
    'personnes', coalesce((select s.personnes from public.post_statistiques s where s.post_id = p_post_id), 0),
    'commentaires', (select pg_catalog.count(*) from public.post_comments c
                      where c.post_id = p_post_id and c.author_id <> moi),
    'partages', (select pg_catalog.count(*) from public.posts r
                  where r.shared_from_post_id = p_post_id and r.author_id <> moi),
    'visites_profil', coalesce((select pg_catalog.sum(i.visites_profil) from public.post_impressions i
                                 where i.post_id = p_post_id), 0),
    -- On part des visites (peu nombreuses), pas de tous mes abonnés.
    'abonnes_gagnes', (select pg_catalog.count(distinct i.user_id) from public.post_impressions i
                        join public.follows f on f.follower_id = i.user_id and f.following_id = moi
                                             and f.status = 'accepted'
                                             and (f.created_at at time zone 'Europe/Paris')::date = i.jour
                       where i.post_id = p_post_id and i.visites_profil > 0),
    'personnes_recentes', touchees,
    -- Même seuil que les passions : « 1 personne, 100 % d'abonnés » nommerait presque le seul abonné.
    'abonnes_touches', case when touchees >= seuil then
                         (select pg_catalog.count(distinct i.user_id) from public.post_impressions i
                           where i.post_id = p_post_id and i.n > 0
                             and exists (select 1 from public.follows f
                                          where f.follower_id = i.user_id and f.following_id = moi
                                            and f.status = 'accepted')) end,
    'par_jour', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                   'jour', j.jour, 'impressions', j.n) order by j.jour)
                            from (select i.jour, pg_catalog.sum(i.n) as n
                                    from public.post_impressions i
                                   where i.post_id = p_post_id and i.jour >= auj - 27
                                   group by i.jour) j), '[]'::jsonb),
    'aujourdhui', auj,
    'seuil_audience', seuil,
    'passions', passions);
end $fn$;
revoke all on function public.statistiques_publication(text) from public, anon, authenticated;
grant execute on function public.statistiques_publication(text) to authenticated;

create or replace function public.statistiques_createur(p_jours integer default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare
  moi     text := (select auth.uid())::text;
  n       integer := case when p_jours in (7, 28, 90) then p_jours else 7 end;
  auj     date := (pg_catalog.now() at time zone 'Europe/Paris')::date;
  debut   date;
  avant   date;
  t_debut timestamptz;
  t_avant timestamptz;
begin
  if moi is null then return null; end if;
  debut := auj - (n - 1);
  avant := debut - n;
  t_debut := (debut::timestamp) at time zone 'Europe/Paris';
  t_avant := (avant::timestamp) at time zone 'Europe/Paris';

  return pg_catalog.jsonb_build_object(
    'jours', n, 'debut', debut, 'aujourdhui', auj,
    'impressions', coalesce((select pg_catalog.sum(i.n) from public.post_impressions i
                               join public.posts p on p.id = i.post_id
                              where p.author_id = moi and i.jour >= debut), 0),
    'impressions_avant', coalesce((select pg_catalog.sum(i.n) from public.post_impressions i
                                     join public.posts p on p.id = i.post_id
                                    where p.author_id = moi and i.jour >= avant and i.jour < debut), 0),
    'personnes', (select pg_catalog.count(distinct i.user_id) from public.post_impressions i
                    join public.posts p on p.id = i.post_id
                   where p.author_id = moi and i.jour >= debut and i.n > 0),
    'abonnes', (select pg_catalog.count(*) from public.follows f
                 where f.following_id = moi and f.status = 'accepted'),
    'abonnes_nouveaux', (select pg_catalog.count(*) from public.follows f
                          where f.following_id = moi and f.status = 'accepted' and f.created_at >= t_debut),
    'abonnes_nouveaux_avant', (select pg_catalog.count(*) from public.follows f
                                where f.following_id = moi and f.status = 'accepted'
                                  and f.created_at >= t_avant and f.created_at < t_debut),
    'vues_profil', coalesce((select pg_catalog.sum(v.n) from public.profil_vues v
                              where v.profil_id = moi and v.jour >= debut), 0),
    'vues_profil_avant', coalesce((select pg_catalog.sum(v.n) from public.profil_vues v
                                    where v.profil_id = moi and v.jour >= avant and v.jour < debut), 0),
    'visiteurs', (select pg_catalog.count(distinct v.user_id) from public.profil_vues v
                   where v.profil_id = moi and v.jour >= debut),
    'par_jour', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                   'jour', j.jour, 'impressions', j.n) order by j.jour)
                            from (select i.jour, pg_catalog.sum(i.n) as n
                                    from public.post_impressions i
                                    join public.posts p on p.id = i.post_id
                                   where p.author_id = moi and i.jour >= debut
                                   group by i.jour) j), '[]'::jsonb),
    'publications', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                       'post_id', t.id, 'impressions', t.n, 'extrait', t.extrait,
                                       'cree_le', t.created_at, 'media', t.media) order by t.n desc, t.created_at desc)
                                from (select p.id, pg_catalog.sum(i.n) as n,
                                             pg_catalog.left(coalesce(p.content, ''), 140) as extrait,
                                             p.created_at, (p.media_url is not null) as media
                                        from public.post_impressions i
                                        join public.posts p on p.id = i.post_id
                                       where p.author_id = moi and i.jour >= debut and i.n > 0
                                       group by p.id, p.content, p.created_at, p.media_url
                                       order by pg_catalog.sum(i.n) desc, p.created_at desc
                                       limit 5) t), '[]'::jsonb));
end $fn$;
revoke all on function public.statistiques_createur(integer) from public, anon, authenticated;
grant execute on function public.statistiques_createur(integer) to authenticated;

-- ── ⑥ La purge du détail (les totaux restent) ────────────────────────────────────────────────────
create or replace function public.purger_vues_detail(p_retention interval default interval '13 months')
returns integer
language plpgsql security definer set search_path = '' as $fn$
declare
  limite date := ((pg_catalog.now() at time zone 'Europe/Paris') - p_retention)::date;
  a integer; b integer;
begin
  if p_retention is null or p_retention < interval '30 days' then
    raise exception 'retention trop courte' using errcode = '22023';
  end if;
  delete from public.post_impressions where jour < limite;
  get diagnostics a = row_count;
  delete from public.profil_vues where jour < limite;
  get diagnostics b = row_count;
  return a + b;
end $fn$;
revoke all on function public.purger_vues_detail(interval) from public, anon, authenticated;
grant execute on function public.purger_vues_detail(interval) to service_role;

-- Planifiée là où pg_cron existe (la production et sa copie) ; un PostgreSQL de banc n'en a pas.
-- Le verdict relit ce que ce bloc a constaté (`passio.purge_vues`, portée de la transaction).
do $c$ begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'purge_vues_detail';
    perform cron.schedule('purge_vues_detail', '47 3 * * *',
      $q$select public.purger_vues_detail(interval '13 months')$q$);
    if (select pg_catalog.count(*) from cron.job j
         where j.jobname = 'purge_vues_detail' and j.schedule = '47 3 * * *'
           and j.command = 'select public.purger_vues_detail(interval ''13 months'')') = 1 then
      perform pg_catalog.set_config('passio.purge_vues', 'planifiee', true);
    else
      perform pg_catalog.set_config('passio.purge_vues', 'absente', true);
    end if;
  else
    perform pg_catalog.set_config('passio.purge_vues', 'sans_cron', true);
  end if;
end $c$;

notify pgrst, 'reload schema';

-- ── TABLEAU DE VERDICT ───────────────────────────────────────────────────────────────────────────
select 'trois tables : RLS active, aucune policy, aucun droit client' as controle,
       case when (select pg_catalog.bool_and(c.relrowsecurity) from pg_catalog.pg_class c
                   where c.oid in ('public.post_impressions'::regclass, 'public.post_statistiques'::regclass,
                                   'public.profil_vues'::regclass))
             and not exists (select 1 from pg_catalog.pg_policies
                              where schemaname = 'public'
                                and tablename in ('post_impressions', 'post_statistiques', 'profil_vues'))
             and not exists (select 1 from pg_catalog.unnest(array['anon', 'authenticated']) r(nom_role),
                                           pg_catalog.unnest(array['post_impressions', 'post_statistiques', 'profil_vues']) t(nom),
                                           pg_catalog.unnest(array['select', 'insert', 'update', 'delete']) d(droit)
                              where pg_catalog.has_table_privilege(r.nom_role, 'public.' || t.nom, d.droit))
            then 'OK' else 'ECHEC' end as valeur
union all select 'écriture et lectures : authenticated seulement, jamais anon',
       case when not exists (
              select 1 from pg_catalog.unnest(array[
                'public.enregistrer_vues(text[], text[], text[])', 'public.impressions_de_mes_publications(text[])',
                'public.statistiques_publication(text)', 'public.statistiques_createur(integer)']) f(sig)
               where pg_catalog.has_function_privilege('anon', f.sig, 'execute')
                  or not pg_catalog.has_function_privilege('authenticated', f.sig, 'execute'))
            then 'OK' else 'ECHEC' end
union all select 'purge : service_role seulement',
       case when not pg_catalog.has_function_privilege('anon', 'public.purger_vues_detail(interval)', 'execute')
             and not pg_catalog.has_function_privilege('authenticated', 'public.purger_vues_detail(interval)', 'execute')
             and pg_catalog.has_function_privilege('service_role', 'public.purger_vues_detail(interval)', 'execute')
            then 'OK' else 'ECHEC' end
union all select 'les cinq fonctions : SECURITY DEFINER, search_path vide',
       case when (select pg_catalog.count(*) from pg_catalog.pg_proc p
                   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public'
                    and p.proname in ('enregistrer_vues', 'impressions_de_mes_publications',
                                      'statistiques_publication', 'statistiques_createur', 'purger_vues_detail')
                    and p.prosecdef
                    and exists (select 1 from pg_catalog.unnest(p.proconfig) c(v) where c.v in ('search_path=', 'search_path=""'))) = 5
            then 'OK' else 'ECHEC' end
union all select 'tables neuves hors publication temps réel',
       case when not exists (select 1 from pg_catalog.pg_publication_tables
                              where pubname = 'supabase_realtime'
                                and tablename in ('post_impressions', 'post_statistiques', 'profil_vues'))
            then 'OK' else 'ECHEC' end
union all select 'purge planifiée chaque jour (ou pg_cron absent : PostgreSQL de banc)',
       case when pg_catalog.current_setting('passio.purge_vues', true) in ('planifiee', 'sans_cron')
            then 'OK' else 'ECHEC' end;

commit;
