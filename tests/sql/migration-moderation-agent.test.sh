#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_moderation_agent_2026-12-23.sql
#        (par-dessus migrations/migration_moderation_pretri_2026-11-01.sql)
#
# Ce qu'il protège :
#   ① application, rejeu, amorçage UNE fois (ce qui est déjà publié est lu une
#     fois : publications, commentaires, réponses — pas un GIF, pas un j'aime,
#     pas une réponse sous une activité) ;
#   ② la file : publication, commentaire, réponse, mot posé sur l'image y
#     entrent ; un contenu sans texte, un filtre, le GIF d'un fournisseur de GIF
#     non — toute AUTRE adresse est un texte ; une réponse est lue d'après son
#     PARENT, jamais d'après `post_id` ; un préfixe ne cache rien (« https://… un
#     texte », « 2026-01-01 un texte », des lettres espacées, du cyrillique) ; un
#     GIF, un emoji, un j'aime ne portent pas de texte libre (contraintes) ; un
#     signalement n'entre en file que si sa cible EXISTE (une réponse se signale
#     par sa date) ; une file en panne NE RETIENT PAS une publication ;
#   ③ prendre : À TOUR DE RÔLE entre auteurs (le premier texte de chacun avant
#     le deuxième de quiconque), la réservation, la cible disparue, le plafond
#     du jour et sa RÉSERVE pour les auteurs peu lus, un quota par auteur et par
#     jour — les signalés à part, bornés eux aussi —, 40 % pour les signalés ;
#   ④ conclure « rien » ; un texte MODIFIÉ pendant l'examen n'est ni conclu ni
#     masqué ; une détresse n'est jamais effacée par un « rien » ;
#   ⑤ conclure « masque » : commentaire, réponse, publication ; l'auteur est
#     prévenu avec le motif, les signalements sont pris en charge ;
#   ⑥ tout ce qui NE masque PAS : gravité ou catégorie hors liste, sans
#     étalonnage, en pause, en observation, déjà tranché, cible disparue,
#     plafonds (demandés, puis durs) — et le plafond de l'HEURE rouvre : la
#     cible reste en file, reprise plus tard ;
#   ⑦ le gel ; ⑧ contester ; ⑨ trancher ; ⑩ l'avis du pilote (son masque reste
#     rétablissable ; sa réponse annule la reprise que l'agent gardait) ;
#   ⑪ ce que le pilotage lit : une détresse est TOUJOURS listée, en tête, tant
#     que le pilote n'y a pas répondu — même si le texte a changé depuis ; à tour
#     de rôle entre auteurs, le rang pris AVANT toute borne (trente leurres d'un
#     compte n'enterrent rien) ; les sonneries bornées, et une sonnerie refusée
#     n'est pas perdue ;
#   ⑫ relâcher : une panne du modèle ne coûte pas un essai ; un contenu non jugé
#     REMONTE, il n'est jamais classé « rien » ;
#   ⑫ bis l'amorçage ne masque pas à sa première lecture ; un identifiant RECRÉÉ
#     n'hérite pas d'un « rétabli » ; un contenu déjà examiné sur signalement ne
#     repaie pas ;
#   ⑬ droits ; ⑭ la purge de la nuit ; ⑮ les minuteurs ;
#   ⑯ le pré-tri (3 signalements) masque toujours, et ne prévient que s'il masque ;
#   ⑰ LES LECTURES DU FIL RESPECTENT LE MASQUE : `fil_compteurs` et
#     `interactions_cibles` (SECURITY DEFINER, ouvertes aux visiteurs — leur
#     définition de PRODUCTION est dans le décor) ne servent plus un commentaire
#     ni une réponse masqués, sauf à leur auteur ; une de ces fonctions réécrite
#     autrement, et la migration REFUSE au lieu de laisser un masque sans effet.
#
#   bash tests/sql/migration-moderation-agent.test.sh
# Prérequis : PostgreSQL 14+ (binaires serveur). Ne touche AUCUNE base réelle.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
M0="$RACINE/migrations/migration_moderation_pretri_2026-11-01.sql"
M="$RACINE/migrations/migration_moderation_agent_2026-12-23.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
[ -f "$M0" ] && [ -f "$M" ] || { echo "❌ migration introuvable"; exit 1; }

PORT=$(( 7120 + RANDOM % 50 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"; SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"; SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
TMP="$(mktemp -d)"; chmod 755 "$TMP"
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE" "$TMP"; }
trap nettoyer EXIT
# UTF-8, comme la production : sans cela « é », « привет » ou un emoji se comptent en OCTETS et ne sont
# pas des lettres — le banc dirait vert sur des filtres que la vraie base lit autrement.
lancer "initdb -D '$BASE/data' -A trust -U postgres --encoding=UTF8 --locale=C.UTF-8" >/dev/null 2>&1
lancer "pg_ctl -D '$BASE/data' -o \"-k $BASE -p $PORT -c listen_addresses=\" -l '$BASE/pg.log' start" >/dev/null 2>&1
for _ in $(seq 1 30); do psql -h "$BASE" -p "$PORT" -U postgres -c "select 1" >/dev/null 2>&1 && break; sleep 0.5; done

DB=moderation
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
FICHIER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
# Sous un rôle client, avec un sub de JWT ; « REFUS » si la requête lève.
COMME() {
  local out
  if out="$(psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 \
      -c "begin; set local role $1; select 'sub=' || set_config('request.jwt.claim.sub', '$2', true); $3; commit;" 2>/dev/null)"; then
    printf '%s\n' "$out" | { grep -v '^sub=' || true; } | tail -1
  else echo "REFUS"; fi
}
# Comme le script officiel : la ligne du journal est injectée juste après `begin;`, dans la même transaction.
OFFICIEL() {
  awk -v cible="$1" '{ print } /^begin;$/ && !fait { print "insert into public.migrations_appliquees (fichier, empreinte, outil, cible, statut) values (\x27migrations/migration_moderation_agent_2026-12-23.sql\x27, \x27banc\x27, \x27appliquer-migration.mjs\x27, \x27" cible "\x27, \x27appliquee\x27);"; fait = 1 }' "$M" > "$TMP/officiel.sql"
  chmod 644 "$TMP/officiel.sql"
  FICHIER "$TMP/officiel.sql"
}
U() { printf '00000000-0000-0000-0000-00000000000%s' "$1"; }
ok=0; ko=0
verif() { if [ "$2" = "$3" ]; then echo "  ✅ $1"; ok=$((ok+1)); else echo "  ❌ $1 — attendu « $3 », obtenu « $2 »"; ko=$((ko+1)); fi; }

# ─── Décor : rôles et droits par défaut de Supabase, les tables d'origine ────
Q "
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), email_confirmed_at timestamptz, deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean not null default true);
create function cron.schedule(p_nom text, p_horaire text, p_commande text) returns bigint language sql as \$\$
  insert into cron.job(jobname, schedule, command) values (p_nom, p_horaire, p_commande)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid \$\$;
create function cron.unschedule(p_id bigint) returns boolean language sql as \$\$ delete from cron.job where jobid = p_id returning true \$\$;
select cron.schedule('purge_locale', '0 3 * * *', 'select 23');
-- Comme en production : overlays et vlog en jsonb, shared_data en TEXTE (du JSON écrit par le client).
create table public.posts (id text primary key, author_id text, content text, media_url text, overlays jsonb, vlog jsonb, shared_data text, created_at timestamp default now());
alter table public.posts enable row level security;
create policy \"Lecture respectant les comptes prives\" on public.posts for select using (true);
create policy \"Ecriture propre\" on public.posts for insert with check (author_id = (select auth.uid())::text);
create policy \"posts_modifier_texte_auteur\" on public.posts for update to authenticated using (author_id = (select auth.uid())::text) with check (author_id = (select auth.uid())::text);
create table public.post_comments (id text primary key, post_id text, author_id text, content text, created_at timestamp default now());
alter table public.post_comments enable row level security;
create policy \"Lecture selon visibilite du post\" on public.post_comments for select using (true);
create policy \"Ecriture propre\" on public.post_comments for insert to authenticated with check (author_id = (select auth.uid())::text);
create policy \"Update propre\" on public.post_comments for update to authenticated using (author_id = (select auth.uid())::text) with check (author_id = (select auth.uid())::text);
-- Les réponses vivent ici (kind = 'reply'), à côté des j'aime, des emoji et des épingles. Aucune policy UPDATE, comme en production.
create table public.comment_interactions (id text primary key, comment_id text not null, post_id text, user_id text not null, kind text not null, payload text, created_at timestamptz not null default now());
alter table public.comment_interactions enable row level security;
create policy \"Lecture selon visibilite de la cible\" on public.comment_interactions for select using (true);
create policy ci_insert on public.comment_interactions for insert to authenticated with check (user_id = (select auth.uid())::text);
create policy ci_delete on public.comment_interactions for delete using (user_id = (select auth.uid())::text);
create table public.reports (id text primary key, reporter_id text, target_type text, target_id text, reason text, created_at timestamptz default now(), status text not null default 'open', handled_at timestamptz, handled_note text);
alter table public.reports enable row level security;
create policy reports_insert on public.reports for insert to authenticated with check (reporter_id = (select auth.uid())::text);
create table public.notifications (id text primary key, user_id text, kind text, from_id text, ref_id text, content text, seen boolean, created_at timestamp, origine text not null default 'client');
alter table public.notifications enable row level security;
create function public.notifications_origine() returns trigger language plpgsql as \$\$ begin
  new.origine := case when current_setting('passio.notification_serveur', true) = '1' then 'serveur' else 'client' end; return new; end \$\$;
create trigger trg_notifications_origine before insert on public.notifications for each row execute function public.notifications_origine();
create table public.moderation_actions (id text primary key default ('ma_' || replace(gen_random_uuid()::text, '-', '')), report_id text, action text not null check (action in ('retrait','rejet','note','suspension','levee')), target_type text, target_id text, note text, created_at timestamptz not null default now());
alter table public.moderation_actions enable row level security;
revoke all on public.moderation_actions from anon, authenticated;
create table public.migrations_appliquees (id bigserial primary key, fichier text not null, empreinte text not null, verdict jsonb, applique_le timestamptz not null default now(), outil text not null, cible text, attestation jsonb, statut text not null);
alter table public.migrations_appliquees enable row level security;
revoke all on public.migrations_appliquees from anon, authenticated;
" >/dev/null
Q "
insert into auth.users(id,email,created_at,email_confirmed_at) values
 ('$(U 1)','a@x.fr', now()-interval '30 days', now()-interval '30 days'),
 ('$(U 2)','b@x.fr', now()-interval '30 days', now()-interval '30 days'),
 ('$(U 3)','c@x.fr', now()-interval '30 days', now()-interval '30 days'),
 ('$(U 6)','auteur@x.fr', now()-interval '30 days', now()-interval '30 days'),
 ('$(U 7)','commentateur@x.fr', now()-interval '30 days', now()-interval '30 days');
insert into public.posts(id,author_id,content,overlays) values
 ('p_ancien','$(U 6)','une ancienne publication',null), ('p_photo','$(U 6)','  ',null),
 ('p_image','$(U 6)','','[{\"type\":\"text\",\"text\":\"un mot posé sur une vieille image\"},{\"type\":\"filtre\",\"f\":\"sepia\"}]'),
 ('p_filtre','$(U 6)',null,'[{\"type\":\"filtre\",\"f\":\"sepia\"},{\"type\":\"bg\",\"i\":2}]');
insert into public.post_comments(id,post_id,author_id,content) values ('c_ancien','p_ancien','$(U 7)','un ancien commentaire');
insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values
 ('ci_ancien','c_ancien','p_ancien','$(U 1)','reply','une ancienne réponse'),
 ('ci_gif','c_ancien','p_ancien','$(U 1)','reply','https://static.klipy.com/ii/abc/x.gif'),
 ('ci_like','c_ancien','p_ancien','$(U 1)','like',null),
 ('ci_activite','ec_1','ev_1','$(U 1)','reply','une réponse sous une activité'),
 ('ci_exemple','seed_c1','seed_p1','$(U 1)','reply','une réponse sous une publication d''exemple');
" >/dev/null
# Les deux lectures du fil, SECURITY DEFINER et ouvertes aux visiteurs : leur définition de PRODUCTION
# (lue le 23/12/2026), avec des doublures pour ce qu'elles appellent. C'est par elles que l'app lit
# les commentaires et les réponses — une policy seule ne les couvre pas.
cat > "$TMP/decor-lectures.sql" <<'SQL'
create table public.event_comments (id text primary key, event_id text, author_id text, content text, created_at timestamptz default now());
create table public.events (id text primary key, author_id text, organizer_id text);
create table public.blocks (blocker_id text, blocked_id text);
create table public.post_likes (post_id text, user_id text, primary key (post_id, user_id));
create function public.post_is_visible(p text) returns boolean language sql stable as $$ select true $$;
create function public.comment_target_visible(c text, p text) returns boolean language sql stable as $$ select true $$;
create function public.is_blocked_with(u text) returns boolean language sql stable as $$ select false $$;
CREATE OR REPLACE FUNCTION public.fil_compteurs(_post_ids text[])
 RETURNS TABLE(post_id text, likes integer, aime boolean, commentaires integer, apercus jsonb, reactions jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with cibles as materialized (
    select distinct s.pid
      from (
        select u.pid
          from unnest(coalesce(_post_ids, '{}'::text[])) with ordinality as u(pid, n)
         where u.pid is not null
         order by u.n
         limit 60
      ) s
  ),
  vues as materialized (
    select c.pid, public.post_is_visible(c.pid) as visible, (select auth.uid())::text as moi
      from cibles c
  ),
  fils as materialized (
    select d.comment_id, d.post_id, coalesce(public.comment_target_visible(d.comment_id, d.post_id), false) as visible
      from (
        select distinct i.comment_id, i.post_id
          from public.comment_interactions i
          join cibles c on c.pid = i.comment_id
         where i.kind in ('emoji', 'gif') and i.payload is not null
      ) d
  )
  select
    v.pid as post_id,
    (select count(*)::integer from public.post_likes l
      where l.post_id = v.pid and (v.visible or l.user_id = v.moi)) as likes,
    exists (
      select 1 from public.post_likes l
       where l.post_id = v.pid and l.user_id = v.moi
    ) as aime,
    (select count(*)::integer from public.post_comments k
      where k.post_id = v.pid and (v.visible or k.author_id = v.moi)) as commentaires,
    -- Les deux plus récents, SANS le profil de l'auteur (le client tient un cache de profils).
    coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', a.id,
                 'author_id', a.author_id,
                 'content', a.content,
                 'created_at', a.created_at)
               order by a.created_at desc, a.id desc)
        from (
          select k.id, k.author_id, k.content, k.created_at
            from public.post_comments k
           where k.post_id = v.pid and (v.visible or k.author_id = v.moi)
           order by k.created_at desc, k.id desc
           limit 2
        ) a
    ), '[]'::jsonb) as apercus,
    coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'user_id', r.user_id, 'kind', r.kind,
                 'payload', r.payload, 'created_at', r.created_at)
               order by r.created_at)
        from (
          select i.user_id, i.kind, i.payload, i.created_at
            from public.comment_interactions i
           where i.comment_id = v.pid
             and i.kind in ('emoji', 'gif')
             and i.payload is not null
             and (i.user_id = v.moi
                  or exists (select 1 from fils f
                              where f.comment_id = i.comment_id
                                and f.post_id is not distinct from i.post_id
                                and f.visible))
           order by i.created_at desc
           limit 200
        ) r
    ), '[]'::jsonb) as reactions
  from vues v;
$function$;
CREATE OR REPLACE FUNCTION public.interactions_cibles(_comment_ids text[], _kinds text[] DEFAULT NULL::text[], _limite integer DEFAULT 1000)
 RETURNS TABLE(id text, comment_id text, post_id text, user_id text, kind text, payload text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with cibles as materialized (
    select distinct s.cid
      from (select u.cid from unnest(coalesce(_comment_ids, '{}'::text[])) with ordinality as u(cid, n)
             where u.cid is not null order by u.n limit 300) s
  ),
  lignes as (
    select i.id, i.comment_id, i.post_id, i.user_id, i.kind, i.payload, i.created_at
      from public.comment_interactions i
      join cibles c on c.cid = i.comment_id
     where _kinds is null or i.kind = any(_kinds)
  ),
  fils as materialized (
    select d.comment_id, d.post_id, coalesce(public.comment_target_visible(d.comment_id, d.post_id), false) as visible
      from (select distinct l.comment_id, l.post_id from lignes l) d
  )
  select l.id, l.comment_id, l.post_id, l.user_id, l.kind, l.payload, l.created_at
    from lignes l
   where (l.user_id = (select auth.uid())::text
      or exists (select 1 from fils f
                  where f.comment_id = l.comment_id and f.post_id is not distinct from l.post_id and f.visible))
     and (l.user_id = (select auth.uid())::text
          or not public.is_blocked_with(l.user_id)
          or ((exists (select 1 from public.events e where e.id = l.post_id
                        and (e.author_id = (select auth.uid())::text or e.organizer_id = (select auth.uid())::text))
               or exists (select 1 from public.posts p where p.id = l.post_id and p.author_id = (select auth.uid())::text))
              and exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid())::text and b.blocked_id = l.user_id)))
   order by l.created_at, l.id
   limit greatest(1, least(coalesce(_limite, 1000), 1000));
$function$;
insert into public.event_comments(id, event_id, author_id, content) values ('ec_1', 'ev_1', 'x', 'un commentaire d''activité'), ('ec_9', 'ev_9', 'x', 'un autre');
SQL
chmod 644 "$TMP/decor-lectures.sql"
FICHIER "$TMP/decor-lectures.sql" >/dev/null
FICHIER "$M0" >/dev/null
# Le journal des masques existe en production (migration_securite_lot3) : le déclencheur d'abord, la migration réécrit sa fonction.
Q "create function public.contenus_masques_journal() returns trigger language plpgsql as \$\$ begin return null; end \$\$;
   create trigger trg_contenus_masques_journal after insert or update on public.contenus_masques for each row execute function public.contenus_masques_journal();" >/dev/null

# ─── ① Application, rejeu, amorçage ──────────────────────────────────────────
FILE() { Q "select coalesce(string_agg(target_type || ':' || target_id || ':' || origine, ',' order by target_id collate \"C\"), '') from public.moderation_file"; }
sortie="$(FICHIER "$M" || true)"; printf "%s\n" "$sortie" | grep -E "ERROR|ERREUR" -A 4 | head -12 || true
verif "① la migration passe, verdict sans ECHEC" "$(printf '%s' "$sortie" | grep -c 'ECHEC' || true)" "0"
verif "① amorçage : ce qui a du TEXTE entre en file, la réponse sous une publication d'EXEMPLE aussi — ni la photo seule, ni le filtre, ni le GIF, ni le j'aime, ni la réponse sous une activité" "$(FILE)" "comment:c_ancien:amorce,reply:ci_ancien:amorce,reply:ci_exemple:amorce,post:p_ancien:amorce,post:p_image:amorce"
verif "① … avec son auteur (c'est lui qui borne le lot)" "$(Q "select string_agg(right(auteur, 1), '' order by target_id collate \"C\") from public.moderation_file")" "71166"
Q "delete from public.moderation_file" >/dev/null
verif "① rejouable" "$(FICHIER "$M" >/dev/null 2>&1 && echo ok || echo leve)" "ok"
verif "① l'amorçage ne se rejoue pas" "$(Q "select count(*) from public.moderation_file")" "0"
verif "① hors du script officiel : la purge est planifiée, pas le passage" "$(Q "select string_agg(jobname, ',' order by jobname) from cron.job")" "purge_locale,purge_moderation"
verif "① l'agent naît allumé, en mode appliqué, sans étalonnage" "$(Q "select public.moderation_agent_etat()::text")" '{"mode": "applique", "actif": true, "en_file": 0, "etalonnage": null}'

# ─── ② La file ───────────────────────────────────────────────────────────────
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p1','$(U 6)','bonjour'), ('p_vide','$(U 6)',''), ('p_nul','$(U 6)',null)" >/dev/null
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content,overlays) values ('p_bobine','$(U 6)',null,'[{\"type\":\"filtre\",\"f\":\"sepia\"}]')" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('c1','p1','$(U 7)','un commentaire'), ('c2','p1','$(U 7)','un autre')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci1','c1','p1','$(U 2)','reply','une réponse'), ('ci_g','c1','p1','$(U 2)','reply',' https://static.klipy.com/ii/x.gif '), ('ci_l','c1','p1','$(U 2)','like',null), ('ci_e','c1','p1','$(U 2)','emoji','🔥'), ('ci_a','ec_9','ev_9','$(U 2)','reply','sous une activité')" >/dev/null
verif "② publication, commentaires et réponse avec texte en file ; rien d'autre" "$(FILE)" "comment:c1:publication,comment:c2:publication,reply:ci1:publication,post:p1:publication"
verif "② l'auteur d'une réponse est celui qui l'a écrite" "$(Q "select auteur from public.moderation_file where target_id = 'ci1'")" "$(U 2)"
# Un GIF se peint en image ; une adresse qui n'en est pas un s'affiche en TEXTE quelque part.
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('cg1','p1','$(U 7)','https://media1.giphy.com/media/abc/giphy.gif'), ('cg2','p1','$(U 7)','https://x.fr/je-te-retrouve.gif'), ('cg3','p1','$(U 7)','https://giphy.com@x.fr/je-te-retrouve'), ('cg4','p1','$(U 7)','https://giphy.com.x.fr/je-te-retrouve'), ('cg5','p1','$(U 7)','https://tenor.com/a.gif et je te retrouve'), ('cg6','p1','$(U 7)','https://klipy.com/je-te-retrouve')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('cg7','c1','p1','$(U 2)','reply','https://x.fr/je-te-retrouve.gif'), ('cg8','c1','p1','$(U 2)','reply','HTTPS://MEDIA.TENOR.COM/abc/x.gif'), ('cg9','c1','p1','$(U 2)','reply','http://giphy.com/sans-chiffrement')" >/dev/null
verif "② l'adresse d'un GIF chez un fournisseur de GIF : rien à lire (commentaire cg1, réponse cg8) ; toute AUTRE adresse — autre hôte, hôte déguisé, texte qui suit, sans https — est lue" "$(Q "select string_agg(target_id, ',' order by target_id) from public.moderation_file where target_id like 'cg_'")" "cg2,cg3,cg4,cg5,cg6,cg7,cg9"
Q "delete from public.moderation_file where target_id like 'cg_'; delete from public.post_comments where id like 'cg_'; delete from public.comment_interactions where id like 'cg_'" >/dev/null
Q "update public.moderation_file set pris_le = now(), essais = 3" >/dev/null
Q "update public.posts set media_url = 'x' where id = 'p1'" >/dev/null
verif "② changer autre chose que le texte ne remet pas en file" "$(Q "select essais from public.moderation_file where target_id = 'p1'")" "3"
COMME authenticated "$(U 6)" "update public.posts set content = 'bonjour modifié' where id = 'p1'" >/dev/null
verif "② modifier le texte remet en file, réservation et essais remis à zéro" "$(Q "select essais || '/' || (pris_le is null) from public.moderation_file where target_id = 'p1'")" "0/true"
COMME authenticated "$(U 6)" "update public.posts set overlays = '[{\"type\":\"text\",\"text\":\"UN MOT SUR L IMAGE\"}]' where id = 'p_bobine'" >/dev/null
verif "② poser un mot sur l'image d'une bobine la met en file" "$(Q "select count(*) from public.moderation_file where target_id = 'p_bobine'")" "1"
COMME authenticated "$(U 6)" "update public.posts set shared_data = '{\"kind\":\"event\",\"id\":\"ev_3\",\"title\":\"UN TITRE PARTAGE\",\"coverUrl\":\"https://x.test/c.jpg\"}' where id = 'p_vide'" >/dev/null
verif "② le titre de ce qu'une publication partage aussi (shared_data, du JSON en texte)" "$(Q "select (c).annexes from (select public.moderation_cible('post', 'p_vide') c) s")" "UN TITRE PARTAGE"
COMME authenticated "$(U 6)" "update public.posts set shared_data = '{\"title\":\"TITRE AVEC \\u0000 QUE LA BASE NE SAIT PAS LIRE\",\"media\":\"/private-media/posts/x1/$(U 6)/original\"}' where id = 'p_nul'" >/dev/null
verif "② un shared_data que la base ne sait pas lire, mais que l'app affiche : lu TEL QUEL, et la cible le DIT (jamais classée « rien ») — sans l'identifiant de compte qu'il porte" "$(Q "select (c).tronque || '|' || ((c).annexes like '%TITRE AVEC%QUE LA BASE NE SAIT PAS LIRE%') || '|' || ((c).annexes like '%$(U 6)%') || '|' || ((c).annexes like '%/x1/[id]/original%') || '|' || (select count(*) from public.moderation_file where target_id = 'p_nul') from (select public.moderation_cible('post', 'p_nul') c) s")" "true|true|false|true|1"
# Un préfixe ne cache rien : une adresse ou une date SUIVIE d'un texte est un texte ; des lettres espacées aussi.
Q "update public.posts set shared_data = null, overlays = '[{\"type\":\"text\",\"text\":\"https://x.fr TEXTE APRES ADRESSE\"},{\"type\":\"text\",\"text\":\"2026-01-01 TEXTE APRES DATE\"},{\"type\":\"text\",\"text\":\"M O R T\"},{\"type\":\"text\",\"text\":\"2026-01-01\"},{\"type\":\"text\",\"text\":\"#a1b2c3\"}]' where id = 'p_nul'" >/dev/null
verif "② « https://… <texte> », « 2026-01-01 <texte> », « M O R T » sont lus ; une date seule, une couleur seule, non" "$(Q "select replace((c).annexes, E'\n', ' / ') from (select public.moderation_cible('post', 'p_nul') c) s")" "https://x.fr TEXTE APRES ADRESSE / 2026-01-01 TEXTE APRES DATE / M O R T"
Q "update public.posts set overlays = '[{\"type\":\"text\",\"text\":\"привет всем\"},{\"type\":\"text\",\"text\":\"你好\"},{\"type\":\"text\",\"text\":\"élan\"},{\"type\":\"sticker\",\"text\":\"🔥🔥\"},{\"type\":\"text\",\"text\":\"42\"}]' where id = 'p_nul'" >/dev/null
verif "② un texte en cyrillique, en chinois, accentué est un TEXTE ; deux emojis, un nombre, non" "$(Q "select replace((c).annexes, E'\n', ' / ') from (select public.moderation_cible('post', 'p_nul') c) s")" "привет всем / 你好 / élan"
Q "update public.posts set overlays = '{\"a\":{\"b\":{\"c\":{\"d\":[{\"text\":\"TEXTE PROFOND\"}]}}},\"font\":\"Comic Sans\",\"url\":\"https://x.fr/pas-un-texte-montre\",\"legende\":\"UNE CLE INCONNUE EST LUE\"}' where id = 'p_nul'" >/dev/null
verif "② on ne choisit pas les clés à lire : un texte à toute profondeur, une clé inconnue sont lus ; une police, une adresse de média, non" "$(Q "select replace((c).annexes, E'\n', ' / ') from (select public.moderation_cible('post', 'p_nul') c) s")" "TEXTE PROFOND / UNE CLE INCONNUE EST LUE"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'DEBUT ' || repeat('mot ', 620) || 'LE DARD EST AU BOUT')) where id = 'p_nul'" >/dev/null
verif "② un long texte posé sur l'image est lu jusqu'au BOUT (aucune coupe muette par valeur)" "$(Q "select (c).tronque || '|' || ((c).annexes like 'DEBUT %') || '|' || ((c).annexes like '%LE DARD EST AU BOUT') || '|' || (char_length((c).annexes) > 2400) from (select public.moderation_cible('post', 'p_nul') c) s")" "false|true|true|true"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'DEBUT ' || repeat('mot ', 2000) || 'LE DARD EST AU BOUT')) where id = 'p_nul'" >/dev/null
verif "② au-delà de 6 000 signes : le début ET la fin sont gardés, et la cible le DIT (elle ne sera jamais classée « rien »)" "$(Q "select (c).tronque || '|' || ((c).annexes like 'DEBUT %') || '|' || ((c).annexes like '%LE DARD EST AU BOUT') || '|' || char_length((c).annexes) from (select public.moderation_cible('post', 'p_nul') c) s")" "true|true|true|6000"
# Une republication : le nom cité et le texte sont lus ; le chemin du média, qui porte l'identifiant du compte, ne part pas.
Q "update public.posts set overlays = null, shared_data = '{\"type\":\"photo\",\"id\":\"x1\",\"authorName\":\"Camille\",\"authorColor\":\"#7c3aed\",\"text\":\"le texte partagé\",\"media\":\"/private-media/posts/x1/$(U 6)/original\",\"note\":\"vu chez $(U 6)\"}' where id = 'p_nul'" >/dev/null
verif "② republication : texte et nom cité lus ; ni le chemin du média ni un identifiant de compte ne sortent" "$(Q "select replace((c).annexes, E'\n', ' / ') || '|' || ((c).annexes like '%$(U 6)%') from (select public.moderation_cible('post', 'p_nul') c) s")" "vu chez [id] / le texte partagé / Camille|false"
Q "update public.posts set shared_data = null where id = 'p_nul'; delete from public.moderation_file where target_id in ('p_bobine', 'p_vide', 'p_nul')" >/dev/null
# LES RÉPONSES : du ressort de l'agent d'après leur PARENT, jamais d'après `post_id` (choisi par le client).
COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_sans_fil','c1',null,'$(U 3)','reply','sous un vrai commentaire, sans post_id'), ('ci_faux_fil','c1','ev_9','$(U 3)','reply','sous un vrai commentaire, post_id d''une activité'), ('ci_exemple2','seed_c9','seed_p9','$(U 3)','reply','sous une publication d''exemple')" >/dev/null
Q "insert into public.event_comments(id, event_id, author_id, content) values ('c2', 'ev_9', 'x', 'un commentaire d''activité qui prend le NOM d''un commentaire de publication')" >/dev/null
COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_homonyme','c2','ev_9','$(U 3)','reply','sous c2, que quelqu''un a doublé d''un commentaire d''activité')" >/dev/null
verif "② une réponse est lue d'après son PARENT : sans post_id, avec le post_id d'une activité, sous un exemple, sous un homonyme — toutes en file ; sous une activité, non" "$(Q "select string_agg(target_id, ',' order by target_id collate \"C\") from public.moderation_file where target_id like 'ci\_%' and target_id <> 'ci1'")" "ci_exemple2,ci_faux_fil,ci_homonyme,ci_sans_fil"
Q "delete from public.moderation_file where target_id in ('ci_exemple2','ci_faux_fil','ci_homonyme','ci_sans_fil'); delete from public.comment_interactions where id in ('ci_exemple2','ci_faux_fil','ci_homonyme','ci_sans_fil'); delete from public.event_comments where id = 'c2'" >/dev/null
# Un GIF et un emoji s'affichent : ils ne portent pas de texte libre.
CI() { COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('$1','c1','p1','$(U 3)','$2',$3) returning 'ok'"; }
# Le motif du refus compte : une expression régulière invalide refuse TOUT, le vrai GIF compris (c'est arrivé).
MOTIF() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_motif','c1','p1','$(U 3)','$1',$2)" 2>&1 | grep -o 'check constraint "[a-z_]*"' | cut -d'"' -f2 || true; }
verif "② un « GIF » qui est un texte, une adresse suivie d'un texte, une adresse hors des fournisseurs de GIF ou déguisée, un « emoji » qui est un mot, un numéro, des lettres espacées, un j'aime qui porte un texte : refusés" "$(CI ci_t1 gif "'UN TEXTE LIBRE'")$(CI ci_t2 gif "'https://static.klipy.com/a.gif et un texte'")$(CI ci_t8 gif "'https://x.fr/je-te-retrouve.gif'")$(CI ci_t9 gif "'https://giphy.com@x.fr/je-te-retrouve'")$(CI ci_t3 emoji "'UN MOT'")$(CI ci_t4 emoji "'0612345678'")$(CI ci_t5 emoji "'N.A.Z'")$(CI ci_t6 emoji "'привет'")$(CI ci_t7 like "'UN TEXTE'")" "REFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUS"
verif "② … chacun par SA contrainte, pas par une erreur" "$(MOTIF gif "'UN TEXTE LIBRE'")|$(MOTIF emoji "'UN MOT'")|$(MOTIF like "'UN TEXTE'")" "ci_gif_est_une_adresse|ci_emoji_sans_texte|ci_jaime_sans_charge"
verif "② un vrai GIF, les vrais emojis (famille, cœur, drapeau, ℹ️, 1️⃣), un j'aime passent comme avant" "$(CI ci_o1 gif "'https://static.klipy.com/ii/a.gif'")$(CI ci_o9 gif "'https://media1.giphy.com/media/abc/giphy.gif'")$(CI ci_o2 emoji "'👨‍👩‍👧‍👦'")$(CI ci_o3 emoji "'❤️'")$(CI ci_o4 like null)$(CI ci_o5 emoji "'🇫🇷'")$(CI ci_o6 emoji "'ℹ️'")$(CI ci_o7 emoji "'1️⃣'")$(CI ci_o8 like "''")" "okokokokokokokokok"
Q "delete from public.comment_interactions where id like 'ci\_o_'" >/dev/null
COMME authenticated "$(U 7)" "update public.post_comments set content = 'commentaire modifié' where id = 'c1'" >/dev/null
verif "② idem pour un commentaire" "$(Q "select essais || '/' || (pris_le is null) from public.moderation_file where target_id = 'c1'")" "0/true"
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r1','$(U 1)','comment','c2','x'), ('r_ec','$(U 1)','comment','ec_9','x'), ('r_u','$(U 1)','user','$(U 7)','x'), ('r_f','$(U 1)','post','p_fantome','x'), ('r_s','$(U 1)','comment','srep_2020-01-01T00:00:00+00:00','x'), ('r_x','$(U 1)','comment','srep_n''importe quoi','x')" >/dev/null
SREP="$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci1'")"
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_rep','$(U 3)','comment','$SREP','x')" >/dev/null
verif "② un signalement met sa cible en tête — la RÉPONSE aussi, retrouvée par sa date ; ni cible inventée, ni activité, ni profil" "$(FILE)" "comment:c1:publication,comment:c2:signalement,reply:ci1:signalement,post:p1:publication"
long="p_$(printf 'x%.0s' $(seq 1 125))"
verif "② une file en panne ne retient pas une publication" "$(COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('$long','$(U 6)','texte') returning 'publiee'")" "publiee"
verif "② … et la file n'a rien reçu" "$(Q "select count(*) from public.moderation_file where target_id = '$long'")" "0"

# ─── ③ Prendre ───────────────────────────────────────────────────────────────
PRENDRE() { Q "select public.moderation_prendre(${1:-20}, ${2:-2000}, ${3:-200})"; }
IDS() { Q "select coalesce(string_agg(x ->> 'id', ',' order by o), '') from jsonb_array_elements(\$j\$$1\$j\$::jsonb -> 'lot') with ordinality as t(x, o)"; }
NB() { Q "select jsonb_array_length(\$j\$$1\$j\$::jsonb -> 'lot')"; }
lot="$(PRENDRE)"
verif "③ à tour de rôle entre auteurs : le premier texte de chacun (les signalés devant), puis le deuxième" "$(IDS "$lot")" "c2,ci1,p1,c1"
verif "③ le texte, le contexte du commentaire, le signalement" "$(Q "select (x ->> 'texte') || '|' || (x ->> 'contexte') || '|' || (x ->> 'signale') || '|' || (x ->> 'deja_tranche') || '|' || (x ->> 'essais') || '|' || (x ->> 'tronque') from jsonb_array_elements(\$j\$$lot\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'c2'")" "un autre|bonjour modifié|true|false|1|false"
verif "③ une réponse : son texte, le commentaire auquel elle répond, et son signalement (par la date)" "$(Q "select (x ->> 'type') || '|' || (x ->> 'texte') || '|' || (x ->> 'contexte') || '|' || (x ->> 'signale') from jsonb_array_elements(\$j\$$lot\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'ci1'")" "reply|une réponse|commentaire modifié|true"
verif "③ réservé : un second passage ne reprend rien" "$(NB "$(PRENDRE)")" "0"
Q "update public.moderation_file set pris_le = now() - interval '11 minutes'" >/dev/null
verif "③ une réservation de plus de 10 min est reprise, bornée par p_max" "$(NB "$(PRENDRE 2)")" "2"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_file(target_type,target_id) values ('post','p_fantome')" >/dev/null
verif "③ une cible disparue sort de la file sans être rendue" "$(Q "select count(*) from jsonb_array_elements(\$j\$$(PRENDRE)\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'p_fantome'")/$(Q "select count(*) from public.moderation_file where target_id = 'p_fantome'")" "0/0"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_examens(target_type,target_id,origine,suite) select 'post','p_x' || g,'publication','rien' from generate_series(1,5) g" >/dev/null
lot="$(PRENDRE 20 5)"
verif "③ plafond du jour atteint : c'est dit, et seule la RÉSERVE sert encore (un quart en plus, pour les auteurs peu lus)" "$(Q "select (\$j\$$lot\$j\$::jsonb ->> 'plafond') || '/' || jsonb_array_length(\$j\$$lot\$j\$::jsonb -> 'lot')")" "true/1"
Q "update public.moderation_file set pris_le = null, essais = 0; insert into public.moderation_debit(auteur, jour, examens, signales) values ('$(U 7)', (now() at time zone 'utc')::date, 15, 5)" >/dev/null
verif "③ … un auteur déjà beaucoup lu aujourd'hui n'y a pas droit : c'est un autre qui passe" "$(IDS "$(PRENDRE 20 5)")" "ci1"
Q "update public.moderation_file set pris_le = null, essais = 0; delete from public.moderation_debit" >/dev/null
verif "③ réserve épuisée : rien n'est rendu" "$(PRENDRE 20 4)" '{"lot": [], "plafond": true}'
verif "③ plafond du jour presque atteint : le lot est raboté" "$(NB "$(PRENDRE 20 6)")" "2"
# Les signalements ne prennent jamais plus de 40 % du plafond du jour : 4 examens sur signalement, plafond 10 → les signalés attendent, les publications passent.
Q "update public.moderation_file set pris_le = null; delete from public.moderation_examens; insert into public.moderation_examens(target_type,target_id,origine,suite) select 'post','p_s' || g,'signalement','rien' from generate_series(1,4) g" >/dev/null
verif "③ la part des signalements est épuisée : seules les publications sont prises" "$(IDS "$(PRENDRE 20 10)")" "p1,c1"
Q "delete from public.moderation_examens; update public.moderation_file set pris_le = null, essais = 0" >/dev/null
# PERSONNE NE MONOPOLISE L'AGENT : un compte qui publie en rafale (U 7, douze commentaires) à côté d'un autre (U 6).
Q "create table banc_file as select * from public.moderation_file; delete from public.moderation_file" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) select 'f' || lpad(g::text, 2, '0'), 'p1', '$(U 7)', 'rafale ' || g from generate_series(1,12) g" >/dev/null
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_autre','$(U 6)','la publication d''un autre')" >/dev/null
verif "③ douze textes d'un compte, un seul d'un autre : l'autre passe en DEUXIÈME, pas en treizième ; un quart du lot au plus pour un même auteur" "$(IDS "$(PRENDRE 8)")" "f01,p_autre,f02"
Q "update public.moderation_file set pris_le = null, essais = 0; insert into public.moderation_debit(auteur, jour, examens) values ('$(U 7)', (now() at time zone 'utc')::date, 200)" >/dev/null
verif "③ un auteur au quota du jour attend demain : ses textes restent en file, l'autre est lu" "$(IDS "$(PRENDRE)")|$(Q "select count(*) from public.moderation_file where auteur = '$(U 7)'")" "p_autre|12"
Q "update public.moderation_file set pris_le = null, essais = 0, origine = 'signalement' where target_id = 'f05'" >/dev/null
verif "③ … sauf ce qu'un membre a signalé : compté à part, pour qu'on ne vide pas le quota de quelqu'un en le signalant" "$(IDS "$(PRENDRE)")" "f05"
Q "update public.moderation_debit set signales = 200 where auteur = '$(U 7)'; update public.moderation_file set pris_le = null, essais = 0 where target_id = 'f05'" >/dev/null
verif "③ … mais ce quota-là a sa borne aussi : se faire signaler par un complice ne double pas son débit sans fin" "$(IDS "$(PRENDRE)")" ""
Q "update public.moderation_debit set signales = 0 where auteur = '$(U 7)'; update public.moderation_file set pas_avant = now() + interval '10 minutes' where target_id = 'f05'" >/dev/null
verif "③ une cible en reprise différée n'est pas reprise avant son heure" "$(IDS "$(PRENDRE)")" ""
Q "update public.moderation_debit set examens = 199 where auteur = '$(U 7)'; update public.moderation_file set pris_le = null, essais = 0" >/dev/null
verif "③ sous le quota : il est lu de nouveau" "$(Q "select count(*) from jsonb_array_elements(\$j\$$(PRENDRE)\$j\$::jsonb -> 'lot') x where x ->> 'id' like 'f%'")" "5"
Q "delete from public.moderation_file; delete from public.moderation_debit; delete from public.post_comments where id like 'f%'; delete from public.posts where id = 'p_autre'; insert into public.moderation_file select * from banc_file; drop table banc_file; update public.moderation_file set pris_le = null, essais = 0" >/dev/null

# ─── ④ Conclure « rien » ─────────────────────────────────────────────────────
E() { Q "select entre_le from public.moderation_file where target_id = '$1'"; }
# CONCLURE type id entre_le gravite categorie confiance suite raison [origine] [par_heure] [par_jour] [detresse]
CONCLURE() { Q "select public.moderation_conclure('$1', '$2', '$3'::timestamptz, '${9:-publication}', $4, $5, $6, ${12:-false}, '$7', '$8', 'banc/1', ${10:-10}, ${11:-40})::text"; }
DEBIT() { Q "select coalesce((select examens from public.moderation_debit where auteur = '$1' and jour = (now() at time zone 'utc')::date), 0)"; }
verif "④ rien à signaler : consigné, sorti de la file" "$(CONCLURE post p1 "$(E p1)" "'aucune'" "'aucune'" 97 rien aucune)|$(Q "select count(*) from public.moderation_file where target_id = 'p1'")|$(Q "select gravite || '/' || suite || '/' || detresse from public.moderation_examens where target_id = 'p1'")" '{"suite": "rien", "masque": false, "raison": "aucune", "detresse": false}|0|aucune/rien/false'
verif "④ l'examen est compté à son auteur" "$(DEBIT "$(U 6)")" "1"
avant="$(E c1)"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'modifié pendant l''examen' where id = 'c1'" >/dev/null
verif "④ modifié PENDANT l'examen : ce verdict parle d'un autre texte, rien n'est conclu" "$(CONCLURE comment c1 "$avant" "'aucune'" "'aucune'" 90 rien aucune)|$(Q "select count(*) from public.moderation_file where target_id = 'c1'")|$(Q "select count(*) from public.moderation_examens where target_id = 'c1'")" '{"suite": "rien", "masque": false, "raison": "modifie", "detresse": false}|1|0'
Q "select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\", \"revision\": \"banc/1\"}')" >/dev/null
VOIT() { COMME authenticated "$1" "select count(*) from public.post_comments where id = '$2'"; }
verif "④ … et rien n'est MASQUÉ sur un verdict périmé, même grave" "$(CONCLURE comment c1 "$avant" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" c1)|$(Q "select count(*) from public.contenus_masques where target_id = 'c1'")" '{"suite": "rien", "masque": false, "raison": "modifie", "detresse": false}|1|0'
verif "④ l'appel au modèle, lui, a eu lieu : il est compté à l'auteur" "$(DEBIT "$(U 7)")" "2"
verif "④ une suite hors liste est refusée" "$(CONCLURE post p1 "$(E c1)" "'grave'" "'haine'" 99 supprimer grave 2>&1 | grep -c 'hors liste')" "1"
verif "④ une détresse n'est jamais effacée par un « rien » : elle remonte" "$(CONCLURE comment c1 "$(E c1)" "'aucune'" "'aucune'" 90 rien aucune publication 10 40 true)|$(Q "select detresse || '/' || suite || '/' || raison from public.moderation_examens where target_id = 'c1'")" '{"suite": "a_voir", "masque": false, "raison": "detresse", "detresse": true}|true/a_voir/detresse'

# ─── ⑤ Conclure « masque » ───────────────────────────────────────────────────
VOITR() { COMME authenticated "$1" "select count(*) from public.comment_interactions where id = '$2'"; }
verif "⑤ avant : tout le monde voit le commentaire" "$(VOIT "$(U 1)" c2)" "1"
verif "⑤ le commentaire signalé est masqué" "$(CONCLURE comment c2 "$(E c2)" "'grave'" "'harcelement'" 96 masque grave signalement)" '{"suite": "masque", "masque": true, "raison": "grave", "detresse": false}'
verif "⑤ un autre compte ne le voit plus" "$(VOIT "$(U 1)" c2)" "0"
verif "⑤ l'auteur de la PUBLICATION non plus" "$(VOIT "$(U 6)" c2)" "0"
verif "⑤ un visiteur non plus" "$(COMME anon '' "select count(*) from public.post_comments where id = 'c2'")" "0"
verif "⑤ son auteur le voit encore" "$(VOIT "$(U 7)" c2)" "1"
verif "⑤ les autres commentaires restent visibles" "$(VOIT "$(U 1)" c1)" "1"
verif "⑤ le masque dit qui et pourquoi" "$(Q "select source || '/' || motif || '/' || signaleurs || '/' || coalesce(decision, 'null') from public.contenus_masques where target_id = 'c2'")" "agent/harcelement/0/null"
verif "⑤ l'auteur est prévenu, par le serveur, avec le motif, la voie de contestation et son délai" "$(Q "select user_id || '|' || kind || '|' || origine || '|' || ref_id || '|' || (from_id is null) || '|' || content from public.notifications where id like 'n\_m\_a\_%' and ref_id = 'c2'")" "$(U 7)|moderation|serveur|c2|true|Ton commentaire a été masqué automatiquement : insultes ou harcèlement. Il reste visible pour toi seulement. Si c'est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours."
verif "⑤ le signalement est pris en charge" "$(Q "select status || '/' || handled_note from public.reports where id = 'r1'")" "handled/masqué (agent) : harcelement"
verif "⑤ le signalant est prévenu, sans rien apprendre de la cible" "$(Q "select user_id || '|' || ref_id || '|' || content from public.notifications where id like 'n\_m\_s\_%' and ref_id = 'r1'")" "$(U 1)|r1|Ton signalement a été examiné : le contenu a été masqué. Merci de ta vigilance."
verif "⑤ le journal dit la source et le motif" "$(Q "select note from public.moderation_actions where target_id = 'c2' order by created_at desc limit 1")" "contenus_masques INSERT decision=null signaleurs=0 source=agent motif=harcelement conteste=non"
verif "⑤ l'examen est consigné, sans le texte" "$(Q "select suite || '/' || categorie || '/' || confiance || '/' || origine from public.moderation_examens where target_id = 'c2'")" "masque/harcelement/96/signalement"
verif "⑤ un examen sur signalement n'est pas compté à l'auteur (on ne vide pas le quota de quelqu'un en le signalant)" "$(DEBIT "$(U 7)")" "3"
verif "⑤ aucune colonne des examens ne porte le texte jugé ni son auteur" "$(Q "select count(*) from information_schema.columns where table_name = 'moderation_examens' and column_name in ('texte','content','contenu','extrait','auteur','author_id','user_id')")" "0"
# Une RÉPONSE se masque comme un commentaire.
verif "⑤ la réponse signalée est masquée" "$(CONCLURE reply ci1 "$(E ci1)" "'grave'" "'haine'" 97 masque grave signalement)" '{"suite": "masque", "masque": true, "raison": "grave", "detresse": false}'
verif "⑤ un autre compte, un visiteur ne la voient plus ; son auteur si ; le j'aime voisin n'est pas touché" "$(VOITR "$(U 1)" ci1)$(COMME anon '' "select count(*) from public.comment_interactions where id = 'ci1'")$(VOITR "$(U 2)" ci1)$(VOITR "$(U 1)" ci_l)$(VOITR "$(U 1)" ci_g)" "00111"
verif "⑤ son auteur est prévenu, au féminin" "$(Q "select user_id || '|' || content from public.notifications where id like 'n\_m\_a\_%' and ref_id = 'ci1'")" "$(U 2)|Ta réponse a été masquée automatiquement : propos haineux. Elle reste visible pour toi seulement. Si c'est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours."
verif "⑤ le signalement de la réponse (nommée par sa date) est pris en charge, pas les autres" "$(Q "select string_agg(id || ':' || status, ',' order by id) from public.reports where id in ('r_rep','r_s','r_ec')")" "r_ec:open,r_rep:handled,r_s:open"
# Une publication grave dont l'auteur va mal : masquée, ET la détresse est consignée pour le pilote.
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_mal','$(U 6)','une menace, et un adieu')" >/dev/null
verif "⑤ grave et en détresse : masqué, la détresse suit" "$(CONCLURE post p_mal "$(E p_mal)" "'grave'" "'menace'" 96 masque grave publication 10 40 true)|$(COMME authenticated "$(U 1)" "select count(*) from public.posts where id = 'p_mal'")|$(Q "select detresse from public.moderation_examens where target_id = 'p_mal'")" '{"suite": "masque", "masque": true, "raison": "grave", "detresse": true}|0|t'

# ─── ⑥ Ce qui ne masque pas ──────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) select 'k' || g, 'p1', '$(U 7)', 'texte ' || g from generate_series(1,9) g; insert into public.post_comments(id,post_id,author_id,content) select 'n' || g, 'p1', '$(U 7)', 'garde ' || g from generate_series(1,4) g" >/dev/null
NON='{"suite": "a_voir", "masque": false, "raison": "%s", "detresse": false}'
verif "⑥ « douteux » demandé en masque : remonté, pas masqué" "$(CONCLURE comment k1 "$(E k1)" "'douteux'" "'haine'" 99 masque grave)" "$(printf "$NON" non_masquable)"
verif "⑥ sans catégorie : pas de masque" "$(CONCLURE comment k2 "$(E k2)" "'grave'" null 99 masque grave)" "$(printf "$NON" non_masquable)"
verif "⑥ « aucune » demandée en masque : pas de masque" "$(CONCLURE comment n1 "$(E n1)" "'grave'" "'aucune'" 99 masque grave)" "$(printf "$NON" non_masquable)"
verif "⑥ k1, k2 et n1 toujours visibles" "$(VOIT "$(U 1)" k1)$(VOIT "$(U 1)" k2)$(VOIT "$(U 1)" n1)" "111"
verif "⑥ une catégorie que la base ne connaît pas n'y entre pas" "$(Q "insert into public.moderation_file(target_type,target_id) values ('comment','k1'); select public.moderation_conclure('comment','k1',(select entre_le from public.moderation_file where target_id = 'k1'),'publication','grave','detresse',99,false,'a_voir','doute','banc/1',10,40)" 2>&1 | grep -c 'moderation_examens_categorie_check')" "1"
Q "delete from public.moderation_file where target_id = 'k1'" >/dev/null
# La base relit ce qui autorise le masque : un passage DÉJÀ lancé ne masque plus après une pause.
Q "select public.moderation_regler(false, null, false)" >/dev/null
verif "⑥ agent mis en pause pendant le passage : plus de masque" "$(CONCLURE comment n2 "$(E n2)" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" n2)" "$(printf "$NON" arret)|1"
Q "select public.moderation_regler(true, 'observation', false)" >/dev/null
verif "⑥ passé en observation pendant le passage : plus de masque" "$(CONCLURE comment n3 "$(E n3)" "'grave'" "'haine'" 99 masque grave)" "$(printf "$NON" observation)"
Q "select public.moderation_regler(true, 'applique', false); select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\", \"revision\": \"un-autre-juge\"}')" >/dev/null
verif "⑥ l'étalonnage en base n'est pas celui de CE juge : pas de masque" "$(CONCLURE comment n4 "$(E n4)" "'grave'" "'haine'" 99 masque grave)" "$(printf "$NON" etalonnage)"
Q "select public.moderation_noter_etalonnage('{\"ok\": false, \"forme\": \"schema\", \"revision\": \"banc/1\"}'); insert into public.moderation_file(target_type,target_id,auteur) values ('comment','n4','$(U 7)')" >/dev/null
verif "⑥ banc d'essai raté : pas de masque" "$(CONCLURE comment n4 "$(E n4)" "'grave'" "'haine'" 99 masque grave)" "$(printf "$NON" etalonnage)"
Q "select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\", \"revision\": \"banc/1\"}')" >/dev/null
Q "insert into public.moderation_file(target_type,target_id) values ('comment','c_parti')" >/dev/null
verif "⑥ cible disparue : rien" "$(CONCLURE comment c_parti "$(E c_parti)" "'grave'" "'haine'" 99 masque grave)" '{"suite": "rien", "masque": false, "raison": "disparu", "detresse": false}'
Q "delete from public.contenus_masques where target_id in ('ci1', 'p_mal'); update public.contenus_masques set masque_le = now() - interval '25 hours' where target_id = 'c2'" >/dev/null
verif "⑥ plafond horaire (1 demandé) : le 1ᵉʳ masque" "$(CONCLURE comment k3 "$(E k3)" "'grave'" "'haine'" 99 masque grave publication 1 40 | grep -c '"masque": true')" "1"
verif "⑥ … le suivant est remonté au pilote" "$(CONCLURE comment k4 "$(E k4)" "'grave'" "'haine'" 99 masque grave publication 1 40)" "$(printf "$NON" plafond)"
verif "⑥ … et il reste en file : il sera repris quand la fenêtre de l'heure rouvre (le pilote, lui, le voit déjà)" "$(Q "select (pas_avant > now() + interval '15 minutes') || '/' || (pris_le is null) from public.moderation_file where target_id = 'k4'")" "true/true"
verif "⑥ plafond du jour (1 demandé)" "$(CONCLURE comment k5 "$(E k5)" "'grave'" "'haine'" 99 masque grave publication 10 1)" "$(printf "$NON" plafond)"
verif "⑥ … celui-là ne rouvre pas à temps : la cible sort de la file, le pilote décide" "$(Q "select count(*) from public.moderation_file where target_id = 'k5'")" "0"
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source) select 'post','p_bourre' || g, 0, 'agent' from generate_series(1,19) g" >/dev/null
verif "⑥ plafond DUR : 20 par heure, même si l'appelant en demande 999" "$(CONCLURE comment k6 "$(E k6)" "'grave'" "'haine'" 99 masque grave publication 999 999)" "$(printf "$NON" plafond)"
Q "update public.contenus_masques set masque_le = now() - interval '2 hours' where target_id like 'p_bourre%' or target_id = 'k3'" >/dev/null
verif "⑥ une heure plus tard, la fenêtre est rouverte" "$(CONCLURE comment k7 "$(E k7)" "'grave'" "'haine'" 99 masque grave publication 999 999 | grep -c '"masque": true')" "1"
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source,masque_le) select 'post','p_jour' || g, 0, 'agent', now() - interval '3 hours' from generate_series(1,79) g" >/dev/null
verif "⑥ plafond DUR : 100 par jour" "$(CONCLURE comment k8 "$(E k8)" "'grave'" "'haine'" 99 masque grave publication 999 999)" "$(printf "$NON" plafond)"
verif "⑥ les masques des SIGNALEMENTS et du pilote ne comptent pas dans le plafond de l'agent" "$(Q "update public.contenus_masques set source = 'pilote' where target_id like 'p_jour%' or target_id like 'p_bourre%'; select public.moderation_conclure('comment','k9',(select entre_le from public.moderation_file where target_id = 'k9'),'publication','grave','menace',99,false,'masque','grave','banc/1',10,40) ->> 'suite'")" "masque"
Q "delete from public.contenus_masques where target_id like 'p_jour%' or target_id like 'p_bourre%'" >/dev/null

# ─── ⑦ Le gel ────────────────────────────────────────────────────────────────
verif "⑦ un commentaire masqué ne se réécrit plus" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'réécrit' where id = 'c2' returning 1) select count(*) from u")" "0"
verif "⑦ un commentaire libre se modifie toujours" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'retouché' where id = 'k1' returning 1) select count(*) from u")" "1"
verif "⑦ une réponse ne se modifie pas du tout (aucune policy ne le permet), masquée ou non" "$(COMME authenticated "$(U 2)" "with u as (update public.comment_interactions set payload = 'réécrite' where id = 'ci1' returning 1) select count(*) from u")" "0"

# ─── ⑧ Contester ─────────────────────────────────────────────────────────────
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source,motif) values ('reply','ci1',0,'agent','haine')" >/dev/null
verif "⑧ un autre compte ne conteste pas à la place de l'auteur" "$(COMME authenticated "$(U 1)" "select public.contester_masquage('c2')")" "f"
verif "⑧ un visiteur ne peut pas appeler" "$(COMME anon '' "select public.contester_masquage('c2')")" "REFUS"
verif "⑧ l'auteur conteste" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('c2')")" "t"
verif "⑧ une seule fois" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('c2')")" "f"
verif "⑧ contester un contenu qui n'est pas masqué ne fait rien" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('k1')")" "f"
verif "⑧ la contestation est journalisée" "$(Q "select note like '%UPDATE%conteste=oui' from public.moderation_actions where target_id = 'c2' order by created_at desc limit 1")" "t"
verif "⑧ une réponse : son auteur conteste, pas l'auteur du commentaire" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('ci1')")$(COMME authenticated "$(U 2)" "select public.contester_masquage('ci1')")" "ft"

# ─── ⑨ Trancher ──────────────────────────────────────────────────────────────
verif "⑨ le pilote rétablit" "$(Q "select public.moderation_trancher('comment', 'c2', 'retablir')::text")" '{"ok": true, "source": "agent"}'
verif "⑨ de nouveau visible de tous" "$(VOIT "$(U 1)" c2)" "1"
verif "⑨ le signalement pris en charge par le masque devient sans suite" "$(Q "select status || '/' || handled_note from public.reports where id = 'r1'")" "dismissed/rétabli par le pilote"
verif "⑨ l'auteur est prévenu du rétablissement" "$(Q "select content from public.notifications where id like 'n\_m\_r\_%' and user_id = '$(U 7)'")" "Ton commentaire est de nouveau visible de tous : après relecture, rien ne justifiait de l'avoir masqué. Désolé pour la gêne."
verif "⑨ déjà tranché : dit, rien ne change" "$(Q "select public.moderation_trancher('comment', 'c2', 'garder')::text")" '{"ok": false, "raison": "deja_decide"}'
Q "insert into public.moderation_file(target_type,target_id) values ('comment','c2')" >/dev/null
verif "⑨ rétabli, jamais remasqué par la machine" "$(CONCLURE comment c2 "$(E c2)" "'grave'" "'harcelement'" 99 masque grave)|$(VOIT "$(U 1)" c2)" '{"suite": "rien", "masque": false, "raison": "deja_tranche", "detresse": false}|1'
verif "⑨ rétabli, toujours gelé (comme une publication)" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'réécrit après coup' where id = 'c2' returning 1) select count(*) from u")" "0"
verif "⑨ plus de contestation possible une fois tranché" "$(Q "select public.moderation_trancher('comment', 'k3', 'garder') ->> 'ok'")|$(COMME authenticated "$(U 7)" "select public.contester_masquage('k3')")" "true|f"
verif "⑨ gardé : reste masqué" "$(VOIT "$(U 1)" k3)" "0"
verif "⑨ une décision hors liste est refusée" "$(Q "select public.moderation_trancher('comment', 'k7', 'supprimer')" 2>&1 | grep -c 'hors liste')" "1"
verif "⑨ une réponse se rétablit par le même geste : visible, signalement sans suite, auteur prévenu" "$(Q "select public.moderation_trancher('reply', 'ci1', 'retablir') ->> 'ok'")|$(VOITR "$(U 1)" ci1)|$(Q "select status from public.reports where id = 'r_rep'")|$(Q "select content from public.notifications where id like 'n\_m\_r\_%' and user_id = '$(U 2)'")" "true|1|dismissed|Ta réponse est de nouveau visible de tous : après relecture, rien ne justifiait de l'avoir masquée. Désolé pour la gêne."

# ─── ⑩ L'avis du pilote sur une remontée ─────────────────────────────────────
EX() { Q "select id from public.moderation_examens where target_id = '$1' and suite = 'a_voir' and avis is null order by id desc limit 1"; }
verif "⑩ « masquer » : masqué par le pilote, EN ATTENTE comme un masque de l'agent" "$(Q "select public.moderation_avis($(EX k4), 'masquer')::text")|$(Q "select source || '/' || motif || '/' || coalesce(decision, 'null') from public.contenus_masques where target_id = 'k4'")|$(VOIT "$(U 1)" k4)" '{"ok": true, "masque": true}|pilote/haine/null|0'
verif "⑩ le pilote a répondu : la reprise que l'agent gardait pour la réouverture du plafond est annulée" "$(Q "select count(*) from public.moderation_file where target_id = 'k4'")" "0"
# … mais un texte MODIFIÉ pendant cette attente est un texte neuf : lu tout de suite, et la réponse du pilote (à l'ancien) ne l'efface pas.
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('kr1','p1','$(U 7)','un texte que l''agent voulait masquer')" >/dev/null
CONCLURE comment kr1 "$(E kr1)" "'grave'" "'haine'" 99 masque grave publication 0 40 >/dev/null
verif "⑩ plafond de l'heure : la reprise est différée" "$(Q "select (pas_avant is not null) from public.moderation_file where target_id = 'kr1'")" "t"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'un texte neuf, écrit pendant l''attente' where id = 'kr1'" >/dev/null
verif "⑩ … modifié pendant l'attente : le texte neuf n'attend pas" "$(Q "select (pas_avant is null) || '/' || essais from public.moderation_file where target_id = 'kr1'")" "true/0"
verif "⑩ … et la réponse du pilote à l'ANCIEN texte ne le retire pas de la file" "$(Q "select public.moderation_avis($(EX kr1), 'rien') ->> 'ok'")|$(Q "select count(*) from public.moderation_file where target_id = 'kr1'")" "true|1"
Q "delete from public.moderation_file where target_id = 'kr1'; delete from public.moderation_examens where target_id = 'kr1'; delete from public.post_comments where id = 'kr1'" >/dev/null
verif "⑩ l'auteur est prévenu, sans « automatiquement », et peut contester" "$(Q "select content from public.notifications where ref_id = 'k4' and id like 'n\_m\_a\_%'")|$(COMME authenticated "$(U 7)" "select public.contester_masquage('k4')")" "Ton commentaire a été masqué : propos haineux. Il reste visible pour toi seulement. Si c'est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours.|t"
verif "⑩ un doigt qui a glissé se rattrape d'un toucher : le pilote rétablit son propre masque" "$(Q "select public.moderation_trancher('comment', 'k4', 'retablir')::text")|$(VOIT "$(U 1)" k4)" '{"ok": true, "source": "pilote"}|1'
verif "⑩ « rien » : noté, toujours visible" "$(Q "select public.moderation_avis($(EX k5), 'rien')::text")|$(VOIT "$(U 1)" k5)" '{"ok": true, "masque": false}|1'
verif "⑩ répondre deux fois : dit" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'k5' order by id desc limit 1), 'masquer')::text")" '{"ok": false, "raison": "deja_repondu"}'
verif "⑩ une détresse masquée par le pilote : sans motif infamant" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'c1' and raison = 'detresse'), 'masquer') ->> 'masque'")|$(Q "select coalesce(motif, 'null') from public.contenus_masques where target_id = 'c1'")" "true|null"

# ─── ⑪ Ce que le pilotage lit ────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('v1','p1','$(U 7)','à voir un'), ('v3','p1','$(U 7)','à voir puis supprimé'), ('v5','p1','$(U 7)','à voir trois'), ('v6','p1','$(U 7)','à voir quatre')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.post_comments(id,post_id,author_id,content) values ('v2','p1','$(U 2)','à voir deux signalé')" >/dev/null
COMME authenticated "$(U 1)" "insert into public.post_comments(id,post_id,author_id,content) values ('v8','p1','$(U 1)','déjà masqué, et je n''en peux plus')" >/dev/null
COMME authenticated "$(U 3)" "insert into public.post_comments(id,post_id,author_id,content) values ('v4','p1','$(U 3)','je vais très mal'), ('v7','p1','$(U 3)','je vais mal, et un membre l''a signalé')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_v','c1','p1','$(U 2)','reply','une réponse que l''agent voulait masquer')" >/dev/null
CONCLURE comment v1 "$(E v1)" "'douteux'" "'harcelement'" 70 a_voir doute >/dev/null
CONCLURE comment v3 "$(E v3)" "'douteux'" "'haine'" 70 a_voir doute >/dev/null
CONCLURE comment v5 "$(E v5)" "'douteux'" "'haine'" 70 a_voir doute >/dev/null
CONCLURE comment v6 "$(E v6)" "'douteux'" "'haine'" 70 a_voir doute >/dev/null
CONCLURE comment v4 "$(E v4)" "'aucune'" "'aucune'" 90 a_voir detresse publication 10 40 true >/dev/null
CONCLURE reply ci_v "$(E ci_v)" "'grave'" "'menace'" 96 masque grave publication 0 40 >/dev/null
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r2','$(U 1)','comment','v2','x'), ('r7','$(U 1)','comment','v7','x')" >/dev/null
CONCLURE comment v2 "$(E v2)" "'douteux'" "'harcelement'" 55 a_voir doute signalement >/dev/null
CONCLURE comment v7 "$(E v7)" "'aucune'" "'aucune'" 90 a_voir detresse signalement 10 40 true >/dev/null
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source) values ('comment','v8',3,'signalements')" >/dev/null
CONCLURE comment v8 "$(E v8)" "'aucune'" "'aucune'" 90 a_voir detresse publication 10 40 true >/dev/null
Q "delete from public.post_comments where id = 'v3'" >/dev/null
COMME authenticated "$(U 7)" "select public.contester_masquage('k7')" >/dev/null
etat="$(Q "select public.moderation_etat()")"
J() { Q "select $1 from (select \$e\$$etat\$e\$::jsonb e) s"; }
verif "⑪ masques en attente : celui dont l'auteur va mal d'abord, puis le contesté" "$(J "(e -> 'masques' -> 0 ->> 'id') || ',' || (e -> 'masques' -> 1 ->> 'id') || '/' || (e -> 'masques' -> 1 ->> 'conteste_le' is not null) || '/' || (e -> 'masques' -> 1 ->> 'extrait')")" "v8,k7/true/texte 7"
verif "⑪ … et seulement ceux qui attendent une décision (celui du pilote aussi : il est rétablissable) ; celui dont l'auteur va mal le dit" "$(J "(select string_agg((x ->> 'id') || ':' || (x ->> 'source') || ':' || (x ->> 'detresse'), ',' order by x ->> 'id') from jsonb_array_elements(e -> 'masques') x)")" "c1:pilote:false,k7:agent:false,k9:agent:false,v8:signalements:true"
verif "⑪ à voir : les détresses d'abord — même SIGNALÉE (v7), même MASQUÉE (v8) —, puis ce que l'agent voulait masquer, puis le reste ; dans chaque classe À TOUR DE RÔLE entre auteurs et le plus ANCIEN d'abord ; ni la cible supprimée (v3), ni ce qui a reçu un avis (k4, k5, c1)" "$(J "(select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements(e -> 'a_voir') with ordinality t(x, o))")" "v4,v8,v7,k6,ci_v,k8,k1,v2,k2,n1"
verif "⑪ … et le total dit ce qui reste derrière ; celui des masques aussi" "$(J "((e ->> 'a_voir_total')::int >= 14) || '/' || (e ->> 'masques_total')")" "true/4"
# Dix leurres plus récents d'un même compte n'enterrent pas une vraie détresse : son rang est pris AVANT toute borne.
COMME authenticated "$(U 2)" "insert into public.post_comments(id,post_id,author_id,content) select 'lr' || lpad(g::text, 2, '0'), 'p1', '$(U 2)', 'fausse détresse ' || g from generate_series(1,30) g" >/dev/null
Q "select public.moderation_conclure('comment', f.target_id, f.entre_le, 'publication', 'aucune', 'aucune', 90, true, 'a_voir', 'detresse', 'banc/1', 10, 40) from public.moderation_file f where f.target_id like 'lr%'" >/dev/null
verif "⑪ trente fausses détresses d'un seul compte : les vraies restent en tête, le leurreur a UN tour comme les autres" "$(Q "select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') with ordinality t(x, o) where o <= 5")" "v4,v8,lr01,v7,lr02"
Q "delete from public.moderation_examens where target_id like 'lr%'; delete from public.post_comments where id like 'lr%'" >/dev/null
# Une détresse reste listée tant que le pilote n'y a pas répondu — même si le texte a changé et qu'un examen plus récent ne dit plus rien.
COMME authenticated "$(U 3)" "update public.post_comments set content = 'finalement tout va bien' where id = 'v4'" >/dev/null
CONCLURE comment v4 "$(E v4)" "'aucune'" "'aucune'" 95 rien aucune >/dev/null
verif "⑪ une détresse ne s'efface pas d'elle-même quand son auteur réécrit : elle attend la réponse du pilote" "$(Q "select count(*) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'v4' and x ->> 'raison' = 'detresse'")" "1"
verif "⑪ … et s'en va quand il a répondu" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'v4' and detresse and avis is null), 'rien') ->> 'ok'")|$(Q "select count(*) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'v4'")" "true|0"
# Écrit « je veux mourir », puis effacé PENDANT l'examen : le verdict ne masque rien, mais la détresse est dite.
COMME authenticated "$(U 3)" "insert into public.post_comments(id,post_id,author_id,content) values ('v9','p1','$(U 3)','un message inquiétant')" >/dev/null
avant9="$(E v9)"
COMME authenticated "$(U 3)" "update public.post_comments set content = 'effacé aussitôt' where id = 'v9'" >/dev/null
verif "⑪ une détresse lue dans un texte modifié pendant l'examen est dite quand même au pilote" "$(CONCLURE comment v9 "$avant9" "'aucune'" "'aucune'" 90 a_voir detresse publication 10 40 true)|$(Q "select count(*) from public.moderation_file where target_id = 'v9'")" '{"suite": "a_voir", "masque": false, "raison": "detresse", "detresse": true}|1'
Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'v9' and avis is null), 'rien'); delete from public.moderation_file where target_id in ('v4', 'v9'); delete from public.moderation_examens where target_id = 'v4' and not detresse" >/dev/null
verif "⑪ une remontée signalée porte ses signalements ouverts (l'écran n'en fera pas deux cartes)" "$(J "(select string_agg((x ->> 'id') || '=' || (x -> 'signalements')::text, ' ' order by x ->> 'id') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' in ('v2','v7','v4'))")" 'v2=["r2"] v4=[] v7=["r7"]'
verif "⑪ une réponse remontée porte son type et un extrait" "$(J "(select (x ->> 'type') || '/' || (x ->> 'raison') || '/' || (x ->> 'extrait') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' = 'ci_v')")" "reply/plafond/une réponse que l'agent voulait masquer"
verif "⑪ l'avis de l'agent accompagne le signalement encore ouvert" "$(J "(e -> 'avis_signalements' -> 'comment|v2' ->> 'gravite') || '|' || (e -> 'avis_signalements' -> 'comment|v2' ->> 'confiance') || '|' || (e -> 'avis_signalements' -> 'comment|v7' ->> 'detresse')")" "douteux|55|true"
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_v','$(U 3)','comment','$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci_v'")','x')" >/dev/null
verif "⑪ … rangé sous le nom que porte le signalement d'une RÉPONSE (comment|srep_<date>)" "$(Q "select (select count(*) from jsonb_each(public.moderation_etat() -> 'avis_signalements') a where a.key like 'comment|srep\_%' and a.value ->> 'raison' = 'plafond')")" "1"
# Deux réponses écrites dans la même requête portent la même date, donc le même nom de signalement.
Q "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload,created_at) select 'ci_jumelle', comment_id, post_id, user_id, 'reply', 'la jumelle, anodine', created_at from public.comment_interactions where id = 'ci_v'" >/dev/null
COMME authenticated "$(U 5)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_j','$(U 5)','comment','$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci_v'")','x')" >/dev/null
verif "⑪ un signalement par la date met en file TOUTES les réponses de cet instant" "$(Q "select origine from public.moderation_file where target_id = 'ci_jumelle'")" "signalement"
CONCLURE reply ci_jumelle "$(E ci_jumelle)" "'aucune'" "'aucune'" 96 rien aucune signalement >/dev/null
verif "⑪ … et l'avis montré au pilote est le PLUS GRAVE des deux, pas le dernier rendu" "$(Q "select string_agg(a.value ->> 'gravite', ',') from jsonb_each(public.moderation_etat() -> 'avis_signalements') a where a.key like 'comment|srep\_%'")" "grave"
Q "delete from public.moderation_examens where target_id = 'ci_jumelle'; delete from public.comment_interactions where id = 'ci_jumelle'; update public.reports set status = 'dismissed' where id = 'r_j'" >/dev/null
verif "⑪ une réponse lue à sa publication puis signalée est relue UNE fois, comme un signalé" "$(Q "select origine from public.moderation_file where target_id = 'ci_v'")" "signalement"
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r2b','$(U 3)','comment','v2','x')" >/dev/null
verif "⑪ déjà examinée SUR SIGNALEMENT : le deuxième signalement ne paie pas un deuxième examen" "$(Q "select count(*) from public.moderation_file where target_id = 'v2'")|$(Q "select count(*) from public.reports where target_id = 'v2' and status = 'open'")" "0|2"
Q "delete from public.moderation_file where target_id = 'ci_v'" >/dev/null
verif "⑪ les compteurs, l'attente, le plus gros lecteur du jour" "$(J "(e -> 'compteurs' ->> 'examines_24h')::int > 10 and (e -> 'compteurs' ->> 'masques_24h')::int >= 4 and (e ->> 'debit_max')::int >= 10 and e ? 'attente_min'")" "t"
verif "⑪ l'interrupteur" "$(Q "select public.moderation_regler(false, null, false)::text")|$(Q "select public.moderation_regler(true, 'observation', false)::text")|$(Q "select public.moderation_regler(null, 'applique', false) ->> 'mode'")" '{"mode": "applique", "actif": false, "etalonnage": true}|{"mode": "observation", "actif": true, "etalonnage": true}|applique'
verif "⑪ un mode hors liste est refusé" "$(Q "select public.moderation_regler(true, 'libre', false)" 2>&1 | grep -c 'hors liste')" "1"
verif "⑪ « Réessayer » : le banc d'essai sera rejoué, rien d'autre ne change" "$(Q "select public.moderation_regler(null, null, true)::text")" '{"mode": "applique", "actif": true, "etalonnage": false}'
Q "select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\", \"revision\": \"banc/1\"}')" >/dev/null
verif "⑪ le battement : la base tient depuis QUAND le modèle ne répond plus" "$(Q "select public.moderation_battre('{\"etat\": \"ok\"}')::text")|$(Q "select public.moderation_battre('{\"etat\": \"modele_injoignable\"}')::text")|$(Q "update public.moderation_reglages set panne_depuis = now() - interval '25 minutes'; select public.moderation_battre('{\"etat\": \"modele_injoignable\"}')::text")|$(Q "select public.moderation_battre('{\"etat\": \"ok\"}')::text")|$(Q "select battement ->> 'etat' from public.moderation_reglages")" '{"panne_min": null}|{"panne_min": 0}|{"panne_min": 25}|{"panne_min": null}|ok'
verif "⑪ une sonnerie par genre et par période : dix détresses feintes ne sonnent pas dix fois" "$(Q "select public.moderation_sonner('detresse', 15, true)")$(Q "select public.moderation_sonner('detresse', 15, true)")$(Q "select public.moderation_sonner('detresse', 15, true)")$(Q "select public.moderation_sonner('masques', 30, true)")" "tfft"
verif "⑪ … mais une sonnerie REFUSÉE n'est pas perdue : sans rien de neuf, elle part dès que la période est passée — une fois" "$(Q "select public.moderation_sonner('detresse', 15, false)")$(Q "update public.moderation_reglages set sonneries = jsonb_set(sonneries, '{detresse}', to_jsonb(now() - interval '16 minutes')); select public.moderation_sonner('detresse', 15, false)")$(Q "update public.moderation_reglages set sonneries = jsonb_set(sonneries, '{detresse}', to_jsonb(now() - interval '16 minutes')); select public.moderation_sonner('detresse', 15, false)")" "ftf"
verif "⑪ rien en attente, rien de neuf : pas de sonnerie pour rien" "$(Q "select public.moderation_sonner('masques', 30, false)")$(Q "select public.moderation_sonner('panne', 720, false)")" "ff"
verif "⑪ un genre de sonnerie hors liste est refusé" "$(Q "select public.moderation_sonner('pub', 1, true)" 2>&1 | grep -c 'hors liste')" "1"

# ─── ⑫ Relâcher ──────────────────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('z1','p1','$(U 7)','panne un'), ('z2','p1','$(U 7)','panne deux')" >/dev/null
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r3','$(U 1)','comment','z2','x')" >/dev/null
RELACHER() { Q "select public.moderation_relacher('comment', '$1', (select entre_le from public.moderation_file where target_id = '$1'), 4, 'banc/1', $2)"; }
Q "update public.moderation_file set pris_le = now(), essais = 1 where target_id in ('z1','z2')" >/dev/null
verif "⑫ le MODÈLE ne répond pas : relâchée, l'essai n'est PAS compté" "$(RELACHER z1 false)|$(Q "select (pris_le is null) || '/' || essais from public.moderation_file where target_id = 'z1'")" "t|true/0"
for _ in 1 2 3 4 5 6 7 8; do Q "update public.moderation_file set pris_le = now(), essais = essais + 1 where target_id = 'z1'" >/dev/null; RELACHER z1 false >/dev/null; done
verif "⑫ … une panne de huit passages ne jette rien et ne consigne rien" "$(Q "select essais from public.moderation_file where target_id = 'z1'")|$(Q "select count(*) from public.moderation_examens where target_id = 'z1'")" "0|0"
Q "update public.moderation_file set pris_le = now(), essais = 1 where target_id = 'z1'" >/dev/null
verif "⑫ CE contenu ne passe pas : relâché, l'essai compte" "$(RELACHER z1 true)|$(Q "select (pris_le is null) || '/' || essais from public.moderation_file where target_id = 'z1'")" "t|true/1"
Q "update public.moderation_file set essais = 4 where target_id in ('z1','z2')" >/dev/null
RELACHER z1 true >/dev/null; RELACHER z2 true >/dev/null
verif "⑫ au bout des essais : il REMONTE au pilote, signalé ou non — jamais classé « rien »" "$(Q "select string_agg(target_id || ':' || suite || ':' || raison, ',' order by target_id) from public.moderation_examens where target_id in ('z1','z2')")|$(Q "select count(*) from public.moderation_file where target_id in ('z1','z2')")" "z1:a_voir:non_juge,z2:a_voir:non_juge|0"

# ─── ⑫ bis L'amorçage, l'identifiant recréé ──────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('am1','p1','$(U 7)','publié avant l''agent'), ('rc1','p1','$(U 7)','premier texte')" >/dev/null
Q "update public.moderation_file set origine = 'amorce' where target_id = 'am1'" >/dev/null
verif "⑫ bis amorçage : même grave et demandé en masque, il remonte" "$(CONCLURE comment am1 "$(E am1)" "'grave'" "'haine'" 99 masque grave amorce)|$(VOIT "$(U 1)" am1)|$(Q "select origine || '/' || suite || '/' || raison from public.moderation_examens where target_id = 'am1'")" "$(printf "$NON" amorce)|1|amorce/a_voir/amorce"
Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'am1'), 'rien')" >/dev/null
Q "insert into public.moderation_file(target_type,target_id,origine) values ('comment','am1','amorce')" >/dev/null
COMME authenticated "$(U 7)" "update public.post_comments set content = 'réécrit après l''arrivée de l''agent' where id = 'am1'" >/dev/null
verif "⑫ bis un contenu de l'amorçage MODIFIÉ redevient un contenu neuf" "$(Q "select origine from public.moderation_file where target_id = 'am1'")" "publication"
Q "delete from public.moderation_file where target_id = 'am1'" >/dev/null
# rc1 : masqué, rétabli par le pilote (jamais remasqué)… puis supprimé et RECRÉÉ sous le même identifiant.
CONCLURE comment rc1 "$(E rc1)" "'grave'" "'haine'" 99 masque grave >/dev/null
Q "select public.moderation_trancher('comment', 'rc1', 'retablir')" >/dev/null
Q "insert into public.moderation_file(target_type,target_id) values ('comment','rc1')" >/dev/null
verif "⑫ bis rétabli : jamais remasqué" "$(Q "select public.moderation_conclure('comment','rc1',(select entre_le from public.moderation_file where target_id = 'rc1'),'publication','grave','haine',99,false,'masque','grave','banc/1',10,40) ->> 'raison'")" "deja_tranche"
Q "delete from public.post_comments where id = 'rc1'" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('rc1','p1','$(U 7)','un texte tout autre, sous le même identifiant')" >/dev/null
verif "⑫ bis recréé sous le même identifiant : la décision « rétabli » ne se transmet pas, et c'est journalisé" "$(Q "select count(*) from public.contenus_masques where target_id = 'rc1'")|$(Q "select count(*) from public.moderation_actions where target_id = 'rc1' and note like '%identifiant recréé%'")|$(Q "select origine from public.moderation_file where target_id = 'rc1'")" "0|1|publication"
verif "⑫ bis … il peut donc être masqué" "$(CONCLURE comment rc1 "$(E rc1)" "'grave'" "'haine'" 99 masque grave | grep -c '"masque": true')|$(VOIT "$(U 1)" rc1)" "1|0"
Q "delete from public.post_comments where id = 'rc1'" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('rc1','p1','$(U 7)','et recréé encore, propre cette fois')" >/dev/null
verif "⑫ bis un masque EN COURS, lui, reste : recréer ne démasque pas" "$(Q "select count(*) from public.contenus_masques where target_id = 'rc1' and decision is null")|$(VOIT "$(U 1)" rc1)|$(VOIT "$(U 7)" rc1)" "1|0|1"
Q "select public.moderation_trancher('comment', 'rc1', 'garder'); delete from public.moderation_file where target_id = 'rc1'" >/dev/null

# ─── ⑬ Droits ────────────────────────────────────────────────────────────────
for f in "moderation_etat()" "moderation_agent_etat()" "moderation_prendre(5, 100, 50)" "moderation_regler(false, null, false)" "moderation_trancher('comment','k9','retablir')" "moderation_avis(1,'rien')" "moderation_purger()" "moderation_sonner('detresse', 1, true)" "moderation_compter('x', 'publication')" "moderation_battre('{}')" "moderation_poser_masque('comment','k2','agent','haine')" "moderation_cible('comment','k2')" "moderation_signalements_de('comment','k2',true)" "moderation_textes_json('{}')" "moderation_relacher('comment','k2',now(),4,'x',true)" "moderation_conclure('comment','k2',now(),'publication','grave','haine',99,false,'masque','grave','x',10,40)"; do
  verif "⑬ un compte connecté n'appelle pas ${f%%(*}" "$(COMME authenticated "$(U 1)" "select public.$f")" "REFUS"
done
verif "⑬ un visiteur non plus" "$(COMME anon '' "select public.moderation_etat()")" "REFUS"
for t in moderation_file moderation_examens moderation_reglages moderation_debit contenus_masques; do
  verif "⑬ un compte connecté ne lit pas $t" "$(COMME authenticated "$(U 1)" "select count(*) from public.$t")" "REFUS"
done
verif "⑬ service_role conclut…" "$(COMME service_role '' "select public.moderation_agent_etat() ->> 'actif'")" "true"
verif "⑬ … mais ne pose pas un masque en direct, et ne lit pas une cible en direct" "$(COMME service_role '' "select public.moderation_poser_masque('comment','k2','agent','haine')")$(COMME service_role '' "select public.moderation_cible('comment','k2')")" "REFUSREFUS"
verif "⑬ k2 est toujours visible" "$(VOIT "$(U 1)" k2)" "1"
verif "⑬ les policies de lecture appellent leurs fonctions sous le rôle du lecteur" "$(COMME anon '' "select public.commentaire_masque('k3') || '/' || public.reponse_masquee('ci1')")" "true/false"

# ─── ⑭ La purge de la nuit ───────────────────────────────────────────────────
Q "
update public.moderation_examens set examine_le = now() - interval '91 days' where target_id = 'p1';
update public.moderation_examens set examine_le = now() - interval '31 days' where target_id in ('v4', 'v1');
insert into public.moderation_file(target_type,target_id,origine,entre_le,essais) values
  ('post','p_essaye','publication', now() - interval '8 days', 2), ('post','p_attend','publication', now() - interval '8 days', 0),
  ('post','p_oublie','publication', now() - interval '61 days', 0), ('post','p_amorce','amorce', now() - interval '300 days', 0);
insert into public.moderation_debit(auteur, jour, examens) values ('vieux', (now() at time zone 'utc')::date - 3, 5);
update public.contenus_masques set masque_le = now() - interval '31 days' where target_id in ('k7','k9','c1');
insert into public.contenus_masques(target_type,target_id,signaleurs,source,decision) values ('comment','c_orphelin',0,'agent',null), ('reply','ci_orpheline',0,'agent','garde'), ('post','p_orphelin',3,'signalements','retabli');
" >/dev/null
verif "⑭ la purge rend son bilan" "$(Q "select public.moderation_purger()::text")" '{"file": 2, "examens": 2, "masques_acquis": 2, "masques_orphelins": 3}'
verif "⑭ un examen de 91 jours part ; celui d'une DÉTRESSE dès 30 jours ; un doute de 31 jours reste" "$(Q "select string_agg(distinct target_id, ',' order by target_id) from public.moderation_examens where target_id in ('p1','v4','v1')")" "v1"
verif "⑭ la file : ce qui a été essayé sans aboutir part au bout de 7 jours ; ce que l'agent n'a JAMAIS pris l'attend (clé posée tard, pause) ; l'amorçage, tant qu'il faut" "$(Q "select string_agg(target_id, ',' order by target_id) from public.moderation_file where target_id like 'p\_%'")" "p_amorce,p_attend"
verif "⑭ non contesté depuis 30 jours : acquis (agent comme pilote) ; contesté : attend toujours le pilote" "$(Q "select string_agg(target_id || ':' || coalesce(decision, 'null'), ',' order by target_id) from public.contenus_masques where target_id in ('k7','k9','c1')")" "c1:garde,k7:null,k9:garde"
verif "⑭ une décision vit aussi longtemps que son contenu : cible supprimée, la ligne part, quelle que soit la décision" "$(Q "select count(*) from public.contenus_masques where target_id in ('c_orphelin','ci_orpheline','p_orphelin')")|$(Q "select count(*) from public.moderation_debit where auteur = 'vieux'")" "0|0"
Q "delete from public.moderation_file where target_id like 'p\_%'" >/dev/null

# ─── ⑮ Les minuteurs ─────────────────────────────────────────────────────────
Q "
create schema net; create schema vault; create schema banc;
create table banc.http (id bigserial primary key, url text, headers jsonb, body jsonb, timeout_milliseconds integer);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as \$\$
  insert into banc.http(url, headers, body, timeout_milliseconds) values (\$1, \$2, \$3, \$4) returning id \$\$;
create table vault.decrypted_secrets (name text not null, decrypted_secret text);
revoke all on schema vault, net, banc from public, anon, authenticated;
" >/dev/null
VAULT() { Q "truncate vault.decrypted_secrets; insert into vault.decrypted_secrets values ('pilotage_veille_projet','$1'), ('pilotage_veille_edge_disponible','$2'), ('pilotage_veille_base_url','https://$3.supabase.co'), ('pilotage_veille_secret','secret-synthetique'), ('pilotage_veille_anon_key','cle-publique-synthetique')" >/dev/null; }
PASSAGE() { Q "select count(*) from cron.job where jobname = 'moderation_passage'"; }
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx
FICHIER "$M" >/dev/null
verif "⑮ hors du script officiel : pas de minuteur de passage, même avec Vault" "$(PASSAGE)" "0"
VAULT njkiyoklssvefstljemx 0 njkiyoklssvefstljemx
OFFICIEL njkiyoklssvefstljemx >/dev/null
verif "⑮ fonctions non déclarées disponibles : pas de minuteur" "$(PASSAGE)" "0"
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx
verif "⑮ Vault recopié de la production sur la copie : REFUSÉ, rien n'est appliqué" "$(OFFICIEL fcksxofaelcdmmifnwjo 2>&1 | grep -c 'Projet Vault different de la cible du script officiel')" "1"
VAULT njkiyoklssvefstljemx 1 fcksxofaelcdmmifnwjo
verif "⑮ URL d'un autre projet : REFUSÉ" "$(OFFICIEL njkiyoklssvefstljemx 2>&1 | grep -c 'URL Vault differente du projet cible declare')" "1"
VAULT projetinconnu 1 projetinconnu
verif "⑮ projet hors liste : REFUSÉ" "$(OFFICIEL projetinconnu 2>&1 | grep -c 'Projet Vault hors liste autorisee')" "1"
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx
OFFICIEL njkiyoklssvefstljemx >/dev/null
verif "⑮ script officiel, projet déclaré : le passage est planifié toutes les 2 min" "$(Q "select schedule from cron.job where jobname = 'moderation_passage'")" "*/2 * * * *"
verif "⑮ les autres tâches sont intactes, rien ne se double" "$(Q "select string_agg(jobname, ',' order by jobname) from cron.job")" "moderation_passage,purge_locale,purge_moderation"
verif "⑮ la commande ne porte aucun secret" "$(Q "select count(*) from cron.job where jobname = 'moderation_passage' and (command like '%secret-synthetique%' or command like '%cle-publique-synthetique%')")" "0"
JOUER() { Q "do \$j\$ declare c text; begin select command into strict c from cron.job where jobname = 'moderation_passage'; execute c; end \$j\$" 2>&1; }
Q "delete from public.moderation_file" >/dev/null
# File vide : un appel seulement à l'heure et à la demie (now() est celui de la transaction : attendu et joué ensemble).
verif "⑮ file vide : aucun appel hors de l'heure et de la demie" "$(Q "do \$j\$ declare c text; attendu integer; begin
  attendu := case when extract(minute from now())::integer % 30 = 0 then 1 else 0 end;
  select command into strict c from cron.job where jobname = 'moderation_passage'; execute c;
  if (select count(*) from banc.http) <> attendu then raise exception 'appels inattendus'; end if; end \$j\$; select 'ok'")" "ok"
Q "truncate banc.http; insert into public.moderation_file(target_type,target_id) values ('post','p1')" >/dev/null
JOUER >/dev/null
verif "⑮ file non vide : UN appel, vers la fonction pilotage de CE projet, action moderation" "$(Q "select count(*) || '|' || max(url) || '|' || max(body ->> 'action') || '|' || max(headers ->> 'x-passio-veille') || '|' || max(timeout_milliseconds) from banc.http")" "1|https://njkiyoklssvefstljemx.supabase.co/functions/v1/pilotage|moderation|secret-synthetique|120000"
Q "truncate banc.http; update public.moderation_file set pris_le = now()" >/dev/null
verif "⑮ tout est réservé par un passage en cours : pas de second appel" "$(Q "do \$j\$ declare c text; attendu integer; begin
  attendu := case when extract(minute from now())::integer % 30 = 0 then 1 else 0 end;
  select command into strict c from cron.job where jobname = 'moderation_passage'; execute c;
  if (select count(*) from banc.http) <> attendu then raise exception 'appels inattendus'; end if; end \$j\$; select 'ok'")" "ok"
Q "truncate banc.http; update public.moderation_file set pris_le = null; update public.moderation_reglages set actif = false" >/dev/null
verif "⑮ agent en pause : la file a beau attendre, aucun appel hors de l'heure et de la demie" "$(Q "do \$j\$ declare c text; attendu integer; begin
  attendu := case when extract(minute from now())::integer % 30 = 0 then 1 else 0 end;
  select command into strict c from cron.job where jobname = 'moderation_passage'; execute c;
  if (select count(*) from banc.http) <> attendu then raise exception 'appels inattendus'; end if; end \$j\$; select 'ok'")" "ok"
Q "update public.moderation_reglages set actif = true" >/dev/null
Q "update vault.decrypted_secrets set decrypted_secret = 'fcksxofaelcdmmifnwjo' where name = 'pilotage_veille_projet'; update public.moderation_file set pris_le = null; truncate banc.http" >/dev/null
verif "⑮ Vault modifié après coup : la tâche lève, aucun appel" "$(JOUER | grep -c 'ERROR:.*projet Vault modifie')|$(Q "select count(*) from banc.http")" "1|0"
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx
# La copie de test : à la première installation par le script officiel, l'agent y naît EN PAUSE (ses contenus sont
# ceux des bancs) ; en production il naît allumé ; un rejeu ne touche pas à un réglage choisi.
Q "update public.moderation_reglages set amorce_le = null, actif = true" >/dev/null
OFFICIEL njkiyoklssvefstljemx >/dev/null
verif "⑮ production, première installation : l'agent naît allumé" "$(Q "select actif || '/' || (amorce_le is not null) from public.moderation_reglages")" "true/true"
VAULT fcksxofaelcdmmifnwjo 1 fcksxofaelcdmmifnwjo
Q "update public.moderation_reglages set amorce_le = null, actif = true" >/dev/null
sortie_copie="$(OFFICIEL fcksxofaelcdmmifnwjo)"
verif "⑮ copie de test, première installation : l'agent naît EN PAUSE, et le verdict le dit" "$(Q "select actif from public.moderation_reglages")|$(printf '%s' "$sortie_copie" | grep -c "^ *17 *|.*| *en pause" || true)" "f|1"
Q "update public.moderation_reglages set actif = true" >/dev/null
OFFICIEL fcksxofaelcdmmifnwjo >/dev/null
verif "⑮ … un rejeu ne remet pas en pause un agent rallumé exprès" "$(Q "select actif from public.moderation_reglages")" "t"
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx
OFFICIEL njkiyoklssvefstljemx >/dev/null
Q "delete from public.moderation_file" >/dev/null

# ─── ⑯ Le pré-tri masque toujours, et ne prévient que s'il masque ────────────
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_tri','$(U 6)','publication signalée trois fois'), ('p_retabli','$(U 6)','masquée par l''agent, rétablie, puis signalée trois fois')" >/dev/null
for i in 1 2 3; do COMME authenticated "$(U $i)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('rt$i','$(U $i)','post','p_tri','x')" >/dev/null; done
verif "⑯ trois signalements masquent encore une publication, source « signalements »" "$(Q "select source || '/' || signaleurs from public.contenus_masques where target_id = 'p_tri'")|$(COMME authenticated "$(U 1)" "select count(*) from public.posts where id = 'p_tri'")" "signalements/3|0"
verif "⑯ son auteur est prévenu par le pré-tri" "$(Q "select count(*) from public.notifications where ref_id = 'p_tri' and content like '%après plusieurs signalements%'")" "1"
verif "⑯ l'agent ne remasque pas ce qui l'est déjà, et ne classe pas ses signalements" "$(Q "select public.moderation_conclure('post','p_tri',(select entre_le from public.moderation_file where target_id = 'p_tri'),'signalement','grave','haine',99,false,'masque','grave','banc/1',10,40) ->> 'raison'")|$(Q "select count(*) from public.reports where target_id = 'p_tri' and status = 'open'")" "deja_tranche|3"
verif "⑯ le pilote tranche une publication par le même geste" "$(Q "select public.moderation_trancher('post', 'p_tri', 'garder') ->> 'ok'")|$(Q "select count(*) from public.reports where target_id = 'p_tri' and status = 'handled'")" "true|3"
# Masquée par l'agent, RÉTABLIE par le pilote, puis signalée trois fois : elle reste visible — donc personne n'écrit à son auteur qu'elle est masquée.
CONCLURE post p_retabli "$(E p_retabli)" "'grave'" "'haine'" 99 masque grave >/dev/null
Q "select public.moderation_trancher('post', 'p_retabli', 'retablir')" >/dev/null
for i in 1 2 3; do COMME authenticated "$(U $i)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('rr$i','$(U $i)','post','p_retabli','x')" >/dev/null; done
verif "⑯ rétablie puis signalée trois fois : toujours visible, toujours « rétablie », et AUCUN faux avis de masquage" "$(COMME authenticated "$(U 1)" "select count(*) from public.posts where id = 'p_retabli'")|$(Q "select decision from public.contenus_masques where target_id = 'p_retabli'")|$(Q "select count(*) from public.notifications where ref_id = 'p_retabli' and content like '%après plusieurs signalements%'")" "1|retabli|0"
verif "⑯ … et ses trois signalements restent au pilote" "$(Q "select count(*) from public.reports where target_id = 'p_retabli' and status = 'open'")" "3"

# ─── ⑰ Les lectures du fil respectent le masque ──────────────────────────────
# L'app ne lit ni les commentaires ni les réponses par un SELECT : elle passe par `fil_compteurs`
# (compte et aperçus sous chaque carte) et `interactions_cibles`, SECURITY DEFINER, ouvertes aux visiteurs.
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_fil','$(U 6)','une publication du fil')" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('fc1','p_fil','$(U 7)','COMMENTAIRE-SAIN'), ('fc2','p_fil','$(U 7)','COMMENTAIRE-MASQUE')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('fr1','fc1','p_fil','$(U 2)','reply','REPONSE-SAINE'), ('fr2','fc1','p_fil','$(U 2)','reply','REPONSE-MASQUEE'), ('fr3','fc1','p_fil','$(U 2)','like',null)" >/dev/null
APERCUS() { COMME "$1" "$2" "select commentaires || '|' || coalesce((select string_agg(a ->> 'content', ',' order by a ->> 'content') from jsonb_array_elements(apercus) a), '') from public.fil_compteurs(array['p_fil'])"; }
REPONSES() { COMME "$1" "$2" "select coalesce(string_agg(coalesce(payload, kind), ',' order by id), '') from public.interactions_cibles(array['fc1'], null, 1000)"; }
verif "⑰ avant : le fil sert les deux commentaires et les deux réponses à tout le monde" "$(APERCUS anon '')|$(REPONSES anon '')" "2|COMMENTAIRE-MASQUE,COMMENTAIRE-SAIN|REPONSE-SAINE,REPONSE-MASQUEE,like"
Q "delete from public.contenus_masques where source = 'agent' and masque_le > now() - interval '1 hour'" >/dev/null
CONCLURE comment fc2 "$(E fc2)" "'grave'" "'haine'" 99 masque grave >/dev/null
CONCLURE reply fr2 "$(E fr2)" "'grave'" "'haine'" 99 masque grave >/dev/null
verif "⑰ masqués : le FIL ne les sert plus à un visiteur — ni dans le compte, ni dans les aperçus, ni dans les réponses" "$(APERCUS anon '')|$(REPONSES anon '')" "1|COMMENTAIRE-SAIN|REPONSE-SAINE,like"
verif "⑰ … ni à un autre compte" "$(APERCUS authenticated "$(U 1)")|$(REPONSES authenticated "$(U 1)")" "1|COMMENTAIRE-SAIN|REPONSE-SAINE,like"
verif "⑰ … mais leur auteur les voit encore, chacun le sien" "$(APERCUS authenticated "$(U 7)")|$(REPONSES authenticated "$(U 2)")|$(REPONSES authenticated "$(U 7)")" "2|COMMENTAIRE-MASQUE,COMMENTAIRE-SAIN|REPONSE-SAINE,REPONSE-MASQUEE,like|REPONSE-SAINE,like"
Q "select public.moderation_trancher('comment', 'fc2', 'retablir'); select public.moderation_trancher('reply', 'fr2', 'retablir')" >/dev/null
verif "⑰ rétablis : de nouveau servis à tous" "$(APERCUS anon '')|$(REPONSES anon '')" "2|COMMENTAIRE-MASQUE,COMMENTAIRE-SAIN|REPONSE-SAINE,REPONSE-MASQUEE,like"
verif "⑰ rejouée, la migration ne complète pas deux fois ces fonctions ; elles restent SECURITY DEFINER, ouvertes aux visiteurs" "$(Q "select (length(pg_get_functiondef('public.fil_compteurs(text[])'::regprocedure)) - length(replace(pg_get_functiondef('public.fil_compteurs(text[])'::regprocedure), 'moderation_agent : masque', ''))) / length('moderation_agent : masque') || '/' || (length(pg_get_functiondef('public.interactions_cibles(text[],text[],integer)'::regprocedure)) - length(replace(pg_get_functiondef('public.interactions_cibles(text[],text[],integer)'::regprocedure), 'moderation_agent : masque', ''))) / length('moderation_agent : masque') || '/' || (select bool_and(prosecdef) from pg_proc where proname in ('fil_compteurs', 'interactions_cibles')) || '/' || has_function_privilege('anon', 'public.fil_compteurs(text[])', 'execute')")" "2/1/true/true"
# Des lignes ANCIENNES hors règle (la copie de test, écrite par des bancs) n'arrêtent pas la migration : la contrainte
# tient pour toute ligne neuve, et le verdict dit qu'elle n'est pas validée.
Q "alter table public.comment_interactions drop constraint ci_emoji_sans_texte; insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_vieux','c1','p1','$(U 3)','emoji','UN VIEUX TEXTE')" >/dev/null
sortie_vieux="$(FICHIER "$M" || true)"
verif "⑰ bis une ligne ancienne hors règle : la migration PASSE quand même" "$(printf '%s' "$sortie_vieux" | grep -c 'ECHEC\|ERROR' || true)" "0"
verif "⑰ bis … la règle tient pour toute ligne NEUVE" "$(CI ci_neuf emoji "'UN MOT'")$(CI ci_neuf2 emoji "'👍'")" "REFUSok"
verif "⑰ bis … et le verdict dit que les anciennes ne la respectent pas" "$(printf '%s' "$sortie_vieux" | grep -c '^ *16 *|.*| *non — des lignes anciennes' || true)" "1"
Q "delete from public.comment_interactions where id in ('ci_vieux', 'ci_neuf2')" >/dev/null
verif "⑰ bis … la ligne retirée, un rejeu la valide" "$(FICHIER "$M" | grep -c '^ *16 *|.*| *OK' || true)" "1"
# Une de ces fonctions réécrite autrement (l'endroit attendu n'y est plus) : la migration s'ARRÊTE, elle ne laisse pas un masque sans effet.
Q "create or replace function public.interactions_cibles(_comment_ids text[], _kinds text[] default null, _limite integer default 1000) returns table(id text, comment_id text, post_id text, user_id text, kind text, payload text, created_at timestamptz) language sql stable security definer set search_path to '' as \$f\$ select i.id, i.comment_id, i.post_id, i.user_id, i.kind, i.payload, i.created_at from public.comment_interactions i where i.comment_id = any(_comment_ids) \$f\$" >/dev/null
verif "⑰ une lecture du fil que la migration ne reconnaît pas : elle REFUSE, rien n'est appliqué" "$(FICHIER "$M" 2>&1 | grep -c 'interactions_cibles : fin de requête inattendue')" "1"

echo "banc agent de modération : $ok vert(s), $ko rouge(s)"
[ "$ko" -eq 0 ]
