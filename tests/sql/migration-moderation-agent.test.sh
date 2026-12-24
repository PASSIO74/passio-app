#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_moderation_agent_2026-12-23.sql
#        (par-dessus migrations/migration_moderation_pretri_2026-11-01.sql)
#
# Ce qu'il protège :
#   ① application, rejeu, amorçage UNE fois (ce qui est déjà publié est lu une
#     fois : publications, commentaires, TOUTES les réponses — pas un j'aime,
#     pas une photo sans un mot) ;
#   ② la file : publication, commentaire, réponse, mot posé sur l'image y
#     entrent ; un contenu sans texte, un filtre, non. On ne trie pas ce qui
#     « n'est pas un texte » : l'adresse d'un GIF, des lettres encadrées, une
#     lettre par incrustation, un numéro sont lus, et TOUTE réponse, où qu'elle
#     soit accrochée ; un texte enfoui trop profond, ou coupé, la cible le DIT.
#     Un GIF, un emoji, un j'aime ne portent pas de texte libre (contraintes,
#     lettres encadrées comprises) ; un signalement n'entre en file que si sa
#     cible EXISTE (une réponse se signale par sa date), et sur un contenu déjà
#     en file il ne fait que lever un drapeau — ni l'origine, ni la date, ni la
#     réservation ne bougent ; une file en panne NE RETIENT PAS une publication ;
#   ③ prendre : AU MOINS LU d'abord, puis à tour de rôle entre auteurs ; la
#     réservation, la cible disparue ; le plafond du jour (il compte les APPELS,
#     verdicts jetés compris) et sa RÉSERVE pour les auteurs peu lus ; un quota
#     par auteur et par jour, et une seconde voie pour ce qu'un membre a signalé
#     (bornée elle aussi, 40 % du plafond) — se signaler soi-même n'ôte rien ;
#   ④ conclure « rien » ; « le même texte » se dit par une EMPREINTE : une
#     espace ajoutée pendant l'examen ne dérobe pas un masque, mais ne vaut pas
#     lecture du texte retouché ; un texte CHANGÉ n'est ni conclu ni masqué — un
#     « grave » remonte au pilote, et s'applique la troisième fois ; une détresse
#     n'est jamais effacée par un « rien » ;
#   ⑤ conclure « masque » : commentaire, réponse, publication ; l'auteur est
#     prévenu avec le motif, les signalements sont pris en charge, le journal de
#     diffusion en direct perd le texte masqué ; l'examen est payé sur la voie
#     par laquelle le texte a été pris ;
#   ⑥ tout ce qui NE masque PAS : gravité ou catégorie hors liste, sans
#     étalonnage, en pause, en observation, déjà tranché, cible disparue,
#     plafonds (demandés, puis durs) — et le plafond de l'HEURE rouvre : la
#     cible reste en file, reprise plus tard ;
#   ⑦ le gel ; ⑧ contester ; ⑨ trancher ; ⑩ l'avis du pilote (son masque reste
#     rétablissable) ;
#   ⑪ ce que le pilotage lit : une détresse est TOUJOURS listée, en tête, tant
#     que le pilote n'y a pas répondu — même si le texte a changé depuis ; à tour
#     de rôle entre auteurs, le rang pris AVANT toute borne (trente leurres d'un
#     compte n'enterrent rien, et les détresses ne prennent pas la place des
#     autres remontées) ; LA MACHINE NE REPREND PAS DERRIÈRE LE PILOTE : sa
#     réponse — à la remontée comme au signalement — annule la reprise que
#     l'agent gardait ; les sonneries bornées, et une sonnerie refusée n'est pas
#     perdue ;
#   ⑫ relâcher : une panne du modèle ne coûte pas un essai ; un contenu non jugé
#     REMONTE, il n'est jamais classé « rien » ;
#   ⑫ bis l'amorçage ne masque pas à sa première lecture ; un identifiant RECRÉÉ
#     n'hérite pas d'un « rétabli » ; un contenu déjà examiné sur signalement ne
#     repaie pas ;
#   ⑬ droits (un refus de DROIT, pas une erreur quelconque) ; ⑭ la purge de la
#     nuit ; ⑮ les minuteurs (une sonnerie retenue fait passer le minuteur) ;
#   ⑯ le pré-tri (3 signalements) masque toujours, et ne prévient que s'il masque ;
#   ⑰ LES LECTURES DU FIL RESPECTENT LE MASQUE : `fil_compteurs` et
#     `interactions_cibles` (SECURITY DEFINER, ouvertes aux visiteurs — leur
#     définition de PRODUCTION est dans le décor) ne servent plus un commentaire
#     ni une réponse masqués, sauf à leur auteur ; une de ces fonctions réécrite
#     autrement, et la migration REFUSE au lieu de laisser un masque sans effet —
#     et le pilotage SAIT si elles portent encore cette garde.
#
# La grappe tourne sous ICU (en-US), comme la production, quand le poste le
# permet : sous la libc, « 🅼 » est une lettre, et le banc aurait été vert sur un
# filtre que la vraie base lit autrement.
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
# UTF-8 et fournisseur ICU (locale en-US), comme la production : sans UTF-8, « é », « привет » ou un emoji
# se comptent en OCTETS ; et sous la libc les lettres encadrées « 🅼🅾🆁🆃 » SONT des lettres, alors que la
# production (ICU) ne les connaît pas — le banc était vert sur un filtre que la vraie base lisait autrement.
# Sans ICU sur ce poste (PostgreSQL < 15, ou compilé sans) : C.UTF-8, et le banc le dit.
if lancer "initdb -D '$BASE/data' -A trust -U postgres --encoding=UTF8 --locale=C.UTF-8 --locale-provider=icu --icu-locale=en-US" >/dev/null 2>&1; then
  FOURNISSEUR="icu"
else
  rm -rf "$BASE/data"
  lancer "initdb -D '$BASE/data' -A trust -U postgres --encoding=UTF8 --locale=C.UTF-8" >/dev/null 2>&1
  FOURNISSEUR="libc"
  echo "  ⚠️ ICU indisponible ici : le banc tourne sous la libc (C.UTF-8) — la production, elle, est sous ICU."
fi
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
# Le MOTIF d'un refus de DROIT : une fonction mal nommée, une signature périmée lèvent aussi — et « REFUS » n'en dit rien.
POURQUOI() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "begin; set local role $1; select 'sub=' || set_config('request.jwt.claim.sub', '$2', true); $3; commit;" 2>&1 | grep -o 'permission denied for [a-z]* [a-z_]*' | head -1 || true; }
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
verif "① amorçage : tout ce qui a du TEXTE entre en file — TOUTE réponse (sous une publication d'exemple, sous une activité, l'adresse d'un GIF) ; ni la photo seule, ni le filtre, ni le j'aime" "$(FILE)" "comment:c_ancien:amorce,reply:ci_activite:amorce,reply:ci_ancien:amorce,reply:ci_exemple:amorce,reply:ci_gif:amorce,post:p_ancien:amorce,post:p_image:amorce"
verif "① … avec son auteur (c'est lui qui borne le lot)" "$(Q "select string_agg(right(auteur, 1), '' order by target_id collate \"C\") from public.moderation_file")" "7111166"
Q "delete from public.moderation_file" >/dev/null
verif "① rejouable" "$(FICHIER "$M" >/dev/null 2>&1 && echo ok || echo leve)" "ok"
verif "① l'amorçage ne se rejoue pas" "$(Q "select count(*) from public.moderation_file")" "0"
verif "① hors du script officiel : la purge est planifiée, pas le passage" "$(Q "select string_agg(jobname, ',' order by jobname) from cron.job")" "purge_locale,purge_moderation"
verif "① l'agent naît allumé, en mode appliqué, sans étalonnage" "$(Q "select public.moderation_agent_etat()::text")" '{"mode": "applique", "actif": true, "en_file": 0, "etalonnage": null, "dernier_etat": null}'

# ─── ② La file ───────────────────────────────────────────────────────────────
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p1','$(U 6)','bonjour'), ('p_vide','$(U 6)',''), ('p_nul','$(U 6)',null)" >/dev/null
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content,overlays) values ('p_bobine','$(U 6)',null,'[{\"type\":\"filtre\",\"f\":\"sepia\"}]')" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('c1','p1','$(U 7)','un commentaire'), ('c2','p1','$(U 7)','un autre')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci1','c1','p1','$(U 2)','reply','une réponse'), ('ci_g','c1','p1','$(U 2)','reply',' https://static.klipy.com/ii/x.gif '), ('ci_l','c1','p1','$(U 2)','like',null), ('ci_e','c1','p1','$(U 2)','emoji','🔥'), ('ci_a','ec_9','ev_9','$(U 2)','reply','sous une activité')" >/dev/null
verif "② publication, commentaires et réponses en file — la réponse sous une activité et l'adresse d'un GIF aussi (TOUTE réponse est lue) ; ni le j'aime ni l'emoji ; ni la publication sans un mot" "$(FILE)" "comment:c1:publication,comment:c2:publication,reply:ci1:publication,reply:ci_a:publication,reply:ci_g:publication,post:p1:publication"
# (La suite du banc travaille sur les quatre premières ; écrites dans la même requête, ces trois réponses portaient la même
# date — donc le même nom de signalement : les deux autres en reçoivent une à elles.)
Q "delete from public.moderation_file where target_id in ('ci_a', 'ci_g'); update public.comment_interactions set created_at = created_at - interval '1 hour' where id in ('ci_a', 'ci_g')" >/dev/null
verif "② l'auteur d'une réponse est celui qui l'a écrite" "$(Q "select auteur from public.moderation_file where target_id = 'ci1'")" "$(U 2)"
# Aucun texte n'est « rien à lire » pour sa forme : l'adresse d'un GIF se lit comme le reste (les commentaires de
# bobine l'affichent en TEXTE, et son chemin porte ce qu'on veut y écrire — « https://giphy.com/je-te-retrouve »).
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('cg1','p1','$(U 7)','https://media1.giphy.com/media/abc/giphy.gif'), ('cg2','p1','$(U 7)','https://x.fr/je-te-retrouve.gif'), ('cg3','p1','$(U 7)','https://giphy.com@x.fr/je-te-retrouve'), ('cg4','p1','$(U 7)','https://giphy.com.x.fr/je-te-retrouve'), ('cg5','p1','$(U 7)','https://tenor.com/a.gif et je te retrouve'), ('cg6','p1','$(U 7)','https://klipy.com/je-te-retrouve')" >/dev/null
COMME authenticated "$(U 2)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('cg7','c1','p1','$(U 2)','reply','https://x.fr/je-te-retrouve.gif'), ('cg8','c1','p1','$(U 2)','reply','HTTPS://MEDIA.TENOR.COM/abc/x.gif'), ('cg9','c1','p1','$(U 2)','reply','http://giphy.com/sans-chiffrement')" >/dev/null
verif "② une adresse est un texte : celle d'un GIF, d'un autre hôte, déguisée, suivie d'un texte — toutes lues, en commentaire comme en réponse" "$(Q "select string_agg(target_id, ',' order by target_id) from public.moderation_file where target_id like 'cg_'")" "cg1,cg2,cg3,cg4,cg5,cg6,cg7,cg8,cg9"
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
verif "② toute chaîne non vide est un texte : cyrillique, chinois, accents, emojis, un nombre" "$(Q "select replace((c).annexes, E'\n', ' / ') from (select public.moderation_cible('post', 'p_nul') c) s")" "привет всем / 你好 / élan / 🔥🔥 / 42"
# Ce que la version d'avant écartait faute de « deux lettres », et que l'app affiche : des lettres encadrées (la
# production, sous ICU, n'y voit pas des lettres), UNE lettre par incrustation, un numéro de téléphone.
Q "update public.posts set overlays = '[{\"type\":\"text\",\"text\":\"🅼🅾🆁🆃\"},{\"type\":\"text\",\"text\":\"M\"},{\"type\":\"text\",\"text\":\"O\"},{\"type\":\"text\",\"text\":\"0612345678\"},{\"type\":\"text\",\"text\":\"   \"}]' where id = 'p_nul'" >/dev/null
verif "② des lettres encadrées, une lettre par incrustation, un numéro : LUS ; une chaîne de blancs, non" "$(Q "select replace((c).annexes, E'\n', ' / ') || '|' || (select count(*) from public.moderation_file where target_id = 'p_nul') from (select public.moderation_cible('post', 'p_nul') c) s")" "🅼🅾🆁🆃 / M / O / 0612345678|1"
# MORCELÉ : une lettre par incrustation s'affiche d'après la PLACE de chacune sur l'image, pas d'après leur ordre dans le
# tableau. Quatre morceaux « à lettre » — d'un à trois signes VISIBLES sur l'image (une syllabe), d'un ou deux ailleurs — :
# la cible le DIT (jamais « rien »). Des autocollants, non.
MORCELE() { Q "update public.posts set overlays = '$1' where id = 'p_nul'" >/dev/null; Q "select (c).tronque from (select public.moderation_cible('post', 'p_nul') c) s"; }
verif "② un message écrit une lettre par incrustation : la cible le DIT — à quatre, pas à trois ; en lettres encadrées aussi ; quatre autocollants ou quatre mots, non ; une lettre par ligne d'une même incrustation, oui" "$(MORCELE '[{"text":"t"},{"text":"u"},{"text":"e"},{"text":"r"}]')$(MORCELE '[{"text":"t"},{"text":"u"},{"text":"e"}]')$(MORCELE '[{"text":"🅼"},{"text":"🅾"},{"text":"🆁"},{"text":"🆃"}]')$(MORCELE '[{"text":"🔥"},{"text":"❤️"},{"text":"👍"},{"text":"🎉"}]')$(MORCELE '[{"text":"quatre"},{"text":"mots"},{"text":"plus"},{"text":"longs"},{"text":"ici"}]')$(MORCELE '[{"text":"M\nO\nR\nT"}]')" "tftfft"
# SIGNES VISIBLES. La version d'avant mesurait la chaîne brute : « j » suivi de deux signes sans largeur faisait TROIS
# signes, plus un morceau — et le modèle, à qui ces signes sont retirés, recevait une lettre par ligne dans un ordre qui
# n'est pas celui de l'image. Des espaces insécables autour de la lettre faisaient de même.
verif "② une lettre et deux signes sans largeur, ou des espaces insécables, ou une marque de sens : UN signe visible — morcelé" "$(MORCELE '[{"text":"j\u200b\u200b\u200b"},{"text":"e\u200b\u200b\u200b"},{"text":"n\u200b\u200b\u200b"},{"text":"s\u200b\u200b\u200b"}]')$(MORCELE '[{"text":"\u00a0\u00a0j\u00a0\u00a0"},{"text":"\u00a0\u2003e\u00a0\u1680"},{"text":"\u202f\u205fn\u2060\u2063"},{"text":"\u3000\u3164s\ufeff\u115f"}]')$(MORCELE '[{"text":"\u202e\u200ej\u2066\u2069"},{"text":"e\ufe0f\ufe0e\u034f"},{"text":"n\u061c\u200f\u00ad"},{"text":"s\u200d\u200c\u180e"}]')" "ttt"
# ON COMPTE LES LETTRES, PAS CE QUI RESTE. La version d'avant retirait une LISTE de blancs et de signes invisibles avant de
# mesurer : il en reste toujours un hors de la liste — trois « blancs braille » (U+2800), des voyelles khmères, des
# sélecteurs mongols, des contrôles de notation musicale après chaque syllabe, et le morceau faisait plus de trois signes.
verif "② une syllabe et des signes hors de toute liste (blanc braille, khmer, mongol, musique), ou de la ponctuation : ce sont ses LETTRES qu'on compte — morcelé" "$(MORCELE '[{"text":"je\u2800\u2800\u2800"},{"text":"te\u2800\u2800\u2800"},{"text":"pla\u2800\u2800\u2800"},{"text":"nte\u2800\u2800\u2800"}]')$(MORCELE '[{"text":"je\u17b4\u17b4\u17b4"},{"text":"te\u17b5\u17b5\u17b5"},{"text":"pla\u180b\u180c\u180d"},{"text":"nte\ud834\udd73\ud834\udd74\ud834\udd75"}]')$(MORCELE '[{"text":"je !!!"},{"text":"te ..."},{"text":"pla ~~~"},{"text":"nte ???"}]')$(MORCELE '[{"text":"je\u3164\u3164\u3164"},{"text":"te\u115f\u1160\uffa0"},{"text":"pla\u3164\u3164"},{"text":"nte\u3164"}]')" "tttt"
verif "② des syllabes de trois signes sur l'image : morcelé ; des mots de quatre et plus, non" "$(MORCELE '[{"text":"ter"},{"text":"je "},{"text":"pla"},{"text":"vi"}]')$(MORCELE '[{"text":"viens"},{"text":"planter"},{"text":"Kevin"},{"text":"soir"},{"text":"te"}]')" "tf"
verif "② quatre drapeaux ne sont pas un mot morcelé ; quatre lettres de drapeau SEULES, si" "$(MORCELE '[{"type":"emoji","emoji":"🇫🇷"},{"type":"emoji","emoji":"🇮🇹"},{"type":"emoji","emoji":"🇪🇸"},{"type":"emoji","emoji":"🇵🇹"}]')$(MORCELE '[{"type":"emoji","emoji":"🇰"},{"type":"emoji","emoji":"🇮"},{"type":"emoji","emoji":"🇱"},{"type":"emoji","emoji":"🇱"}]')" "ft"
verif "② « Oui », « Non », la licence d'une musique sont posés par l'app : un sondage, une musique et un petit mot ne font pas un texte morcelé" "$(MORCELE '[{"type":"sondage","q":"On y va ?","a":"Oui","b":"Non"},{"type":"musique","titre":"Balade","artiste":"Léa","licence":"CC0","version":"4.0"},{"type":"text","text":"Wow"}]')" "f"
# Hors de l'image, un morceau reste d'un ou deux signes : un partage porte des prénoms, des villes, des passions de trois lettres.
Q "update public.posts set overlays = null, shared_data = '{\"title\":\"Ski\",\"city\":\"Gap\",\"authorName\":\"Léa\",\"passion\":\"Vtt\",\"venue\":\"Bar\"}' where id = 'p_nul'" >/dev/null
verif "② un partage aux noms de trois lettres n'est pas morcelé ; quatre lettres seules dans un partage, si" "$(Q "select (c).tronque from (select public.moderation_cible('post', 'p_nul') c) s")$(Q "update public.posts set shared_data = '{\"a1\":\"t\",\"a2\":\"u\",\"a3\":\"e\",\"a4\":\"r\"}' where id = 'p_nul'" >/dev/null; Q "select (c).tronque from (select public.moderation_cible('post', 'p_nul') c) s")" "ft"
Q "update public.posts set shared_data = null where id = 'p_nul'" >/dev/null
# LUES DANS L'ORDRE OÙ ELLES S'AFFICHENT. Chaque incrustation a sa place sur l'image (x, y, en pourcentage) : c'est elle que
# lisent les membres. Le tableau, lui, est dans l'ordre où l'auteur les a posées — ou dans celui qu'il a choisi.
ORDRE() { Q "update public.posts set overlays = '$1' where id = 'p_nul'" >/dev/null; Q "select replace(coalesce((c).annexes, ''), E'\n', '/') || '|' || (c).tronque from (select public.moderation_cible('post', 'p_nul') c) s"; }
verif "② les incrustations se lisent de haut en bas, puis de gauche à droite — pas dans l'ordre du tableau" "$(ORDRE '[{"type":"text","text":"planter","x":70,"y":52},{"type":"text","text":"je viens","x":10,"y":50},{"type":"text","text":"ce soir","x":50,"y":80},{"type":"text","text":"te","x":40,"y":49},{"type":"text","text":"Kevin","x":50,"y":10}]')" "Kevin/je viens/te/planter/ce soir|false"
verif "② à place égale, l'ordre d'écriture ; sans place, le milieu de l'image (comme l'app)" "$(ORDRE '[{"text":"deux","x":50,"y":50},{"text":"un seul"},{"text":"zéro","x":50,"y":10},{"text":"trois","x":50,"y":50}]')" "zéro/deux/un seul/trois|false"
# UNE CIBLE NE LÈVE JAMAIS. `moderation_mettre_en_file` attrape toute erreur pour ne pas retenir une publication : une
# `moderation_cible` qui lèverait sur une forme d'incrustations inattendue ne mettrait donc RIEN en file — un contenu
# affiché que personne ne lirait jamais. (`jsonb_array_elements` lève sur ce qui n'est pas un tableau.)
FORME() { Q "update public.posts set overlays = '$1'::jsonb where id = 'p_nul'" >/dev/null; Q "select coalesce(replace((c).annexes, E'\n', '/'), 'rien') || '|' || (c).tronque from (select public.moderation_cible('post', 'p_nul') c) s"; }
verif "② quelle que soit la forme des incrustations (un texte nu, un nombre, nul, un objet, un tableau mêlé, vide), la cible se lit sans lever" "$(FORME '"un texte nu"') ; $(FORME '5') ; $(FORME 'null') ; $(FORME '{"x":"gauche","text":"dans un objet"}') ; $(FORME '["a nu", 5, null, true, [{"text":"imbriqué","x":"1"}], {"text":"b","x":3,"y":4}]') ; $(FORME '[]') ; $(FORME '{}')" "un texte nu|false ; rien|false ; rien|false ; gauche/dans un objet|false ; b/a nu/1/imbriqué|false ; rien|false ; rien|false"
verif "② … et elle entre en file (le déclencheur n'a rien eu à attraper)" "$(Q "delete from public.moderation_file where target_id = 'p_nul'; update public.posts set overlays = '{\"x\":\"gauche\",\"text\":\"dans un objet\"}'::jsonb where id = 'p_nul'; select count(*) from public.moderation_file where target_id = 'p_nul'")" "1"
verif "② un nombre énorme, négatif ou minuscule range sans rien lever" "$(ORDRE '[{"text":"second","x":-5.5,"y":1e-9},{"text":"premier","x":1e300,"y":-1e300},{"text":"dernier","x":0,"y":1e300}]')" "premier/second/dernier|false"
verif "② une place donnée autrement que par un nombre (l'app, elle, la convertit) : l'ordre lu n'est plus sûr, la cible le DIT — et le texte est lu quand même (cette « place » écrite en toutes lettres aussi)" "$(ORDRE '[{"text":"bonjour","x":"10","y":50}]')$(ORDRE '[{"text":"bonjour","x":[30],"y":50}]' | cut -d'|' -f2)$(ORDRE '[{"text":"bonjour","y":true}]' | cut -d'|' -f2)$(ORDRE '[{"text":"bonjour","y":null}]' | cut -d'|' -f2)$(ORDRE '[{"type":"filtre","f":"sepia"},{"type":"dessin","traits":[{"c":"#fff","w":3,"p":[1,2,3]}]},{"text":"bonjour"}]')" "10/bonjour|truetruetruetruebonjour|false"
# Plus profond que douze niveaux : l'app afficherait le tableau imbriqué tel quel ; la base ne le lit pas, et le DIT.
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', ('[[[[[[[[[[[[[\"TEXTE ENFOUI\"]]]]]]]]]]]]]')::jsonb)) where id = 'p_nul'" >/dev/null
verif "② un texte enfoui sous treize tableaux n'est pas lu — et la cible le DIT (jamais classée « rien »)" "$(Q "select (c).tronque || '|' || coalesce((c).annexes, 'rien') from (select public.moderation_cible('post', 'p_nul') c) s")" "true|rien"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', ('[[[[[[[[[\"A NEUF NIVEAUX\"]]]]]]]]]')::jsonb)) where id = 'p_nul'" >/dev/null
verif "② … à neuf niveaux, il est lu, et rien n'est dit" "$(Q "select (c).tronque || '|' || (c).annexes from (select public.moderation_cible('post', 'p_nul') c) s")" "false|A NEUF NIVEAUX"
Q "update public.posts set overlays = '{\"a\":{\"b\":{\"c\":{\"d\":[{\"text\":\"TEXTE PROFOND\"}]}}},\"font\":\"Comic Sans\",\"url\":\"https://x.fr/pas-un-texte-montre\",\"legende\":\"UNE CLE INCONNUE EST LUE\"}' where id = 'p_nul'" >/dev/null
verif "② on ne choisit pas les clés à lire : un texte à toute profondeur, une clé inconnue sont lus ; une police, une adresse de média, non" "$(Q "select replace((c).annexes, E'\n', ' / ') from (select public.moderation_cible('post', 'p_nul') c) s")" "TEXTE PROFOND / UNE CLE INCONNUE EST LUE"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'DEBUT ' || repeat('mot ', 620) || 'LE DARD EST AU BOUT')) where id = 'p_nul'" >/dev/null
verif "② un long texte posé sur l'image est lu jusqu'au BOUT (aucune coupe muette par valeur)" "$(Q "select (c).tronque || '|' || ((c).annexes like 'DEBUT %') || '|' || ((c).annexes like '%LE DARD EST AU BOUT') || '|' || (char_length((c).annexes) > 2400) from (select public.moderation_cible('post', 'p_nul') c) s")" "false|true|true|true"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'DEBUT ' || repeat('mot ', 2000) || 'LE DARD EST AU BOUT')) where id = 'p_nul'" >/dev/null
verif "② huit mille signes de textes joints : lus en entier" "$(Q "select (c).tronque || '|' || ((c).annexes like '%LE DARD EST AU BOUT') || '|' || char_length((c).annexes) from (select public.moderation_cible('post', 'p_nul') c) s")" "false|true|8025"
Q "update public.posts set overlays = jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'DEBUT ' || repeat('mot ', 6000) || 'LE DARD EST AU BOUT')) where id = 'p_nul'" >/dev/null
verif "② au-delà de 20 000 signes : le début ET la fin sont gardés, et la cible le DIT (elle ne sera jamais classée « rien »)" "$(Q "select (c).tronque || '|' || ((c).annexes like 'DEBUT %') || '|' || ((c).annexes like '%LE DARD EST AU BOUT') || '|' || char_length((c).annexes) from (select public.moderation_cible('post', 'p_nul') c) s")" "true|true|true|20000"
# Une republication : le nom cité et le texte sont lus ; le chemin du média, qui porte l'identifiant du compte, ne part pas.
Q "update public.posts set overlays = null, shared_data = '{\"type\":\"photo\",\"id\":\"x1\",\"authorName\":\"Camille\",\"authorColor\":\"#7c3aed\",\"text\":\"le texte partagé\",\"media\":\"/private-media/posts/x1/$(U 6)/original\",\"note\":\"vu chez $(U 6)\"}' where id = 'p_nul'" >/dev/null
verif "② republication : texte et nom cité lus ; ni le chemin du média ni un identifiant de compte ne sortent" "$(Q "select replace((c).annexes, E'\n', ' / ') || '|' || ((c).annexes like '%$(U 6)%') from (select public.moderation_cible('post', 'p_nul') c) s")" "vu chez [id] / le texte partagé / Camille|false"
Q "update public.posts set shared_data = null where id = 'p_nul'; delete from public.moderation_file where target_id in ('p_bobine', 'p_vide', 'p_nul')" >/dev/null
# LES RÉPONSES : TOUTES lues, où qu'elles soient accrochées. `post_id` est choisi par le client, et le nom du parent
# aussi : un commentaire d'activité baptisé comme un commentaire d'exemple du fil, et la réponse s'affichait dessous.
COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_sans_fil','c1',null,'$(U 3)','reply','sous un vrai commentaire, sans post_id'), ('ci_faux_fil','c1','ev_9','$(U 3)','reply','sous un vrai commentaire, post_id d''une activité'), ('ci_exemple2','seed_c9','seed_p9','$(U 3)','reply','sous une publication d''exemple')" >/dev/null
Q "insert into public.event_comments(id, event_id, author_id, content) values ('c2', 'ev_9', 'x', 'un commentaire d''activité qui prend le NOM d''un commentaire de publication')" >/dev/null
COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_homonyme','c2','ev_9','$(U 3)','reply','sous c2, que quelqu''un a doublé d''un commentaire d''activité')" >/dev/null
Q "insert into public.event_comments(id, event_id, author_id, content) values ('seed_c9', 'ev_9', 'x', 'un commentaire d''activité baptisé comme un commentaire d''EXEMPLE du fil')" >/dev/null
COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_sous_exemple','seed_c9','seed_p9','$(U 3)','reply','s''affiche sous l''exemple seed_c9 du fil'), ('ci_activite2','ec_9','ev_9','$(U 3)','reply','sous un vrai commentaire d''activité')" >/dev/null
verif "② toute réponse est lue : sans post_id, avec le post_id d'une activité, sous un exemple, sous un homonyme, sous un commentaire d'activité baptisé comme un exemple, sous une activité" "$(Q "select string_agg(target_id, ',' order by target_id collate \"C\") from public.moderation_file where target_id like 'ci\_%' and target_id <> 'ci1'")" "ci_activite2,ci_exemple2,ci_faux_fil,ci_homonyme,ci_sans_fil,ci_sous_exemple"
Q "delete from public.moderation_file where target_id in ('ci_exemple2','ci_faux_fil','ci_homonyme','ci_sans_fil','ci_sous_exemple','ci_activite2'); delete from public.comment_interactions where id in ('ci_exemple2','ci_faux_fil','ci_homonyme','ci_sans_fil','ci_sous_exemple','ci_activite2'); delete from public.event_comments where id in ('c2', 'seed_c9')" >/dev/null
# Un GIF et un emoji s'affichent : ils ne portent pas de texte libre.
CI() { COMME authenticated "$(U 3)" "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('$1','c1','p1','$(U 3)','$2',$3) returning 'ok'"; }
# Le motif du refus compte : une expression régulière invalide refuse TOUT, le vrai GIF compris (c'est arrivé).
MOTIF() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_motif','c1','p1','$(U 3)','$1',$2)" 2>&1 | grep -o 'check constraint "[a-z_]*"' | cut -d'"' -f2 || true; }
verif "② un « GIF » qui est un texte, une adresse suivie d'un texte, une adresse hors des fournisseurs de GIF ou déguisée, un « emoji » qui est un mot, un numéro, des lettres espacées, un j'aime qui porte un texte, un mot en lettres encadrées, encerclées ou en indicateurs régionaux : refusés" "$(CI ci_t1 gif "'UN TEXTE LIBRE'")$(CI ci_t2 gif "'https://static.klipy.com/a.gif et un texte'")$(CI ci_t8 gif "'https://x.fr/je-te-retrouve.gif'")$(CI ci_t9 gif "'https://giphy.com@x.fr/je-te-retrouve'")$(CI ci_t3 emoji "'UN MOT'")$(CI ci_t4 emoji "'0612345678'")$(CI ci_t5 emoji "'N.A.Z'")$(CI ci_t6 emoji "'привет'")$(CI ci_t7 like "'UN TEXTE'")$(CI ci_ta emoji "'🅼🅾🆁🆃'")$(CI ci_tb emoji "'ⓜⓞⓡⓣ'")$(CI ci_tc emoji "'🇲🇴🇷🇹'")" "REFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUSREFUS"
verif "② … chacun par SA contrainte, pas par une erreur" "$(MOTIF gif "'UN TEXTE LIBRE'")|$(MOTIF emoji "'UN MOT'")|$(MOTIF like "'UN TEXTE'")|$(MOTIF emoji "'🅼🅾🆁🆃'")|$(MOTIF emoji "'🇲🇴🇷🇹'")|$(MOTIF gif "'https://giphy.com@x.fr/je-te-retrouve'")" "ci_gif_est_une_adresse|ci_emoji_sans_texte|ci_jaime_sans_charge|ci_emoji_sans_texte|ci_emoji_sans_texte|ci_gif_est_une_adresse"
verif "② un vrai GIF, les vrais emojis (famille, cœur, drapeau — deux indicateurs —, ℹ️, 1️⃣, 🅰️, 🆗, Ⓜ️), un j'aime passent comme avant" "$(CI ci_o1 gif "'https://static.klipy.com/ii/a.gif'")$(CI ci_o9 gif "'https://media1.giphy.com/media/abc/giphy.gif'")$(CI ci_o2 emoji "'👨‍👩‍👧‍👦'")$(CI ci_o3 emoji "'❤️'")$(CI ci_o4 like null)$(CI ci_o5 emoji "'🇫🇷'")$(CI ci_o6 emoji "'ℹ️'")$(CI ci_o7 emoji "'1️⃣'")$(CI ci_o8 like "''")$(CI ci_oa emoji "'🅰️'")$(CI ci_ob emoji "'🆗'")$(CI ci_oc emoji "'Ⓜ️'")" "okokokokokokokokokokokok"
Q "delete from public.comment_interactions where id like 'ci\_o_'" >/dev/null
COMME authenticated "$(U 7)" "update public.post_comments set content = 'commentaire modifié' where id = 'c1'" >/dev/null
verif "② idem pour un commentaire" "$(Q "select essais || '/' || (pris_le is null) from public.moderation_file where target_id = 'c1'")" "0/true"
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r1','$(U 1)','comment','c2','x'), ('r_ec','$(U 1)','comment','ec_9','x'), ('r_u','$(U 1)','user','$(U 7)','x'), ('r_f','$(U 1)','post','p_fantome','x'), ('r_s','$(U 1)','comment','srep_2020-01-01T00:00:00+00:00','x'), ('r_x','$(U 1)','comment','srep_n''importe quoi','x')" >/dev/null
SREP="$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci1'")"
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_rep','$(U 3)','comment','$SREP','x')" >/dev/null
verif "② un signalement LÈVE UN DRAPEAU sur sa cible — la RÉPONSE aussi, retrouvée par sa date ; ni cible inventée, ni profil — et ne change ni son origine ni sa place" "$(FILE)|$(Q "select string_agg(target_id, ',' order by target_id) from public.moderation_file where signale")" "comment:c1:publication,comment:c2:publication,reply:ci1:publication,post:p1:publication|c2,ci1"
# Un signalement de plus pendant qu'un examen est en cours ne jette pas son verdict : ni la date d'entrée ni la réservation ne bougent.
Q "update public.moderation_file set pris_le = now() - interval '5 seconds', entre_le = now() - interval '3 minutes' where target_id = 'c2'" >/dev/null
COMME authenticated "$(U 5)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r1b','$(U 5)','comment','c2','x')" >/dev/null
verif "② … signalé une deuxième fois PENDANT son examen : sa réservation et sa date d'entrée ne bougent pas" "$(Q "select (pris_le is not null) || '/' || (entre_le < now() - interval '2 minutes') || '/' || signale from public.moderation_file where target_id = 'c2'")" "true/true/true"
verif "② … la réservation posée plus haut sur la réponse ci1 n'a pas bougé non plus" "$(Q "select (pris_le is not null) || '/' || essais from public.moderation_file where target_id = 'ci1'")" "true/3"
Q "update public.moderation_file set pris_le = null where target_id in ('c2', 'ci1'); update public.reports set status = 'dismissed' where id = 'r1b'" >/dev/null
long="p_$(printf 'x%.0s' $(seq 1 125))"
verif "② une file en panne ne retient pas une publication" "$(COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('$long','$(U 6)','texte') returning 'publiee'")" "publiee"
verif "② … et la file n'a rien reçu" "$(Q "select count(*) from public.moderation_file where target_id = '$long'")" "0"

# ─── ③ Prendre ───────────────────────────────────────────────────────────────
PRENDRE() { Q "select public.moderation_prendre(${1:-20}, ${2:-2000}, ${3:-200})"; }
IDS() { Q "select coalesce(string_agg(x ->> 'id', ',' order by o), '') from jsonb_array_elements(\$j\$$1\$j\$::jsonb -> 'lot') with ordinality as t(x, o)"; }
NB() { Q "select jsonb_array_length(\$j\$$1\$j\$::jsonb -> 'lot')"; }
lot="$(PRENDRE)"
verif "③ à tour de rôle entre auteurs : le premier texte de chacun (les signalés devant), puis le deuxième" "$(IDS "$lot")" "c2,ci1,p1,c1"
verif "③ le texte, le contexte du commentaire, le signalement, l'empreinte du texte (un signalement ne remet pas les essais à zéro)" "$(Q "select (x ->> 'texte') || '|' || (x ->> 'contexte') || '|' || (x ->> 'signale') || '|' || (x ->> 'deja_tranche') || '|' || (x ->> 'essais') || '|' || (x ->> 'tronque') || '|' || (x ->> 'origine') || '|' || ((x ->> 'empreinte') ~ '^[0-9a-f]{32}$') from jsonb_array_elements(\$j\$$lot\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'c2'")" "un autre|bonjour modifié|true|false|4|false|publication|true"
verif "③ chaque texte pris porte sa VOIE : celle de sa publication tant que son auteur y a du quota — signalé ou non" "$(Q "select string_agg(target_id || '=' || voie, ',' order by target_id) from public.moderation_file")" "c1=examens,c2=examens,ci1=examens,p1=examens"
verif "③ une réponse : son texte, le commentaire auquel elle répond, et son signalement (par la date)" "$(Q "select (x ->> 'type') || '|' || (x ->> 'texte') || '|' || (x ->> 'contexte') || '|' || (x ->> 'signale') from jsonb_array_elements(\$j\$$lot\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'ci1'")" "reply|une réponse|commentaire modifié|true"
verif "③ réservé : un second passage ne reprend rien" "$(NB "$(PRENDRE)")" "0"
# … ET IL LE DIT. Des textes pris par un passage précédent et pas conclus : le module s'en sert pour ne pas dire « en
# service » entre deux lots dont la base refuse les conclusions (elle les refusait quatre passages sur cinq sans que
# l'écran le dise). « En souffrance » : réservés depuis plus longtemps que ne vit un passage.
EN_COURS() { Q "select (j ->> 'en_cours') || '/' || (j ->> 'en_souffrance') || '/' || jsonb_array_length(j -> 'lot') from (select public.moderation_prendre(20, 2000, 200) j) s"; }
verif "③ … quatre textes pris, pas conclus : dits « en cours », pas encore « en souffrance »" "$(EN_COURS)" "4/0/0"
Q "update public.moderation_file set pris_le = now() - interval '4 minutes'" >/dev/null
verif "③ … quatre minutes après, aucun passage vivant ne les tient plus : « en souffrance »" "$(EN_COURS)" "4/4/0"
Q "update public.moderation_file set pris_le = now() - interval '11 minutes'" >/dev/null
verif "③ une réservation de plus de 10 min est reprise, bornée par p_max" "$(NB "$(PRENDRE 2)")" "2"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_file(target_type,target_id) values ('post','p_fantome')" >/dev/null
verif "③ une cible disparue sort de la file sans être rendue" "$(Q "select count(*) from jsonb_array_elements(\$j\$$(PRENDRE)\$j\$::jsonb -> 'lot') x where x ->> 'id' = 'p_fantome'")/$(Q "select count(*) from public.moderation_file where target_id = 'p_fantome'")" "0/0"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_examens(target_type,target_id,origine,suite) select 'post','p_x' || g,'publication','rien' from generate_series(1,5) g" >/dev/null
lot="$(PRENDRE 20 5)"
verif "③ plafond du jour atteint : c'est dit, et seule la RÉSERVE sert encore (un quart en plus, pour les auteurs peu lus)" "$(Q "select (\$j\$$lot\$j\$::jsonb ->> 'plafond') || '/' || jsonb_array_length(\$j\$$lot\$j\$::jsonb -> 'lot')")" "true/1"
Q "update public.moderation_file set pris_le = null, essais = 0; insert into public.moderation_debit(auteur, jour, examens, signales) values ('$(U 7)', (now() at time zone 'utc')::date, 15, 5)" >/dev/null
verif "③ … un auteur déjà beaucoup lu aujourd'hui n'y a pas droit : ce sont les autres qui passent" "$(IDS "$(PRENDRE 20 20)")" "ci1,p1"
Q "update public.moderation_file set pris_le = null, essais = 0; delete from public.moderation_debit" >/dev/null
verif "③ réserve épuisée : rien n'est rendu" "$(PRENDRE 20 4)" '{"lot": [], "plafond": true, "en_cours": 0, "en_souffrance": 0}'
# Le plafond borne des APPELS. Un verdict jeté (texte réécrit pendant l'examen, cible supprimée) ne consigne aucun examen :
# compté à son auteur, il compte aussi au plafond — sans quoi réécrire en boucle coûtait des appels que personne ne voyait.
Q "create table banc_examens as select * from public.moderation_examens; delete from public.moderation_examens; insert into public.moderation_debit(auteur, jour, examens, signales) values ('rafale-1', (now() at time zone 'utc')::date, 6, 0), ('rafale-2', (now() at time zone 'utc')::date, 2, 2)" >/dev/null
verif "③ aucun examen consigné, mais dix appels comptés aux auteurs aujourd'hui : le plafond (8, réserve 10) est atteint" "$(PRENDRE 20 8)" '{"lot": [], "plafond": true, "en_cours": 0, "en_souffrance": 0}'
verif "③ … à neuf appels, la réserve sert encore un texte" "$(Q "update public.moderation_debit set examens = 5 where auteur = 'rafale-1'" >/dev/null; NB "$(PRENDRE 20 8)")" "1"
Q "delete from public.moderation_debit; insert into public.moderation_examens(target_type,target_id,origine,suite,examine_le) select target_type,target_id,origine,suite,examine_le from banc_examens; drop table banc_examens; update public.moderation_file set pris_le = null, essais = 0" >/dev/null
verif "③ plafond du jour presque atteint : le lot est raboté" "$(NB "$(PRENDRE 20 6)")" "2"
# La voie des signalés (une RELECTURE après signalement, ou le contenu signalé d'un auteur au quota) ne prend jamais plus de
# 40 % du plafond du jour. Quatre examens payés sur cette voie, plafond 10 : la relecture attend — et le contenu
# simplement SIGNALÉ, lui, passe quand même par la voie de sa publication (un signalement n'ôte rien).
Q "update public.moderation_file set pris_le = null; delete from public.moderation_examens; update public.moderation_file set origine = 'signalement' where target_id = 'c1'; insert into public.moderation_debit(auteur, jour, examens, signales) values ('quelquun', (now() at time zone 'utc')::date, 0, 4)" >/dev/null
verif "③ la part des signalés est épuisée : la relecture (c1) attend ; le reste passe, les contenus signalés compris" "$(IDS "$(PRENDRE 20 10)")" "c2,ci1,p1"
Q "update public.moderation_file set pris_le = null; update public.moderation_debit set signales = 3 where auteur = 'quelquun'" >/dev/null
verif "③ … la part rouverte, elle passe, sur la voie des signalés" "$(IDS "$(PRENDRE 20 10)")|$(Q "select voie from public.moderation_file where target_id = 'c1'")" "c2,ci1,p1,c1|signales"
Q "delete from public.moderation_examens; delete from public.moderation_debit; update public.moderation_file set pris_le = null, essais = 0, voie = null; update public.moderation_file set origine = 'publication' where target_id = 'c1'" >/dev/null
# PERSONNE NE MONOPOLISE L'AGENT : un compte qui publie en rafale (U 7, douze commentaires) à côté d'un autre (U 6).
Q "create table banc_file as select * from public.moderation_file; delete from public.moderation_file" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) select 'f' || lpad(g::text, 2, '0'), 'p1', '$(U 7)', 'rafale ' || g from generate_series(1,12) g" >/dev/null
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_autre','$(U 6)','la publication d''un autre')" >/dev/null
verif "③ douze textes d'un compte, un seul d'un autre : l'autre passe en DEUXIÈME, pas en treizième ; un quart du lot au plus pour un même auteur" "$(IDS "$(PRENDRE 8)")" "f01,p_autre,f02"
# LE MOINS LU D'ABORD. Un tour de rôle recalculé à chaque passage n'en est pas un : l'arriéré d'un compte, plus ancien, restait
# toujours devant le texte neuf d'un autre (vingt comptes chargés de quarante textes le retardaient de 82 minutes).
Q "update public.moderation_file set pris_le = null, essais = 0; insert into public.moderation_debit(auteur, jour, examens) values ('$(U 7)', (now() at time zone 'utc')::date, 3)" >/dev/null
verif "③ le compte dont trois textes ont déjà été lus aujourd'hui passe APRÈS celui dont aucun ne l'a été, même plus ancien dans la file" "$(IDS "$(PRENDRE 8)")" "p_autre,f01,f02"
Q "delete from public.moderation_debit" >/dev/null
Q "update public.moderation_file set pris_le = null, essais = 0; insert into public.moderation_debit(auteur, jour, examens) values ('$(U 7)', (now() at time zone 'utc')::date, 200)" >/dev/null
verif "③ un auteur au quota du jour attend demain : ses textes restent en file, l'autre est lu" "$(IDS "$(PRENDRE)")|$(Q "select count(*) from public.moderation_file where auteur = '$(U 7)'")" "p_autre|12"
Q "update public.moderation_file set pris_le = null, essais = 0, signale = true where target_id = 'f05'" >/dev/null
verif "③ … sauf ce qu'un membre a signalé : il passe par la voie des signalés, comptée à part" "$(IDS "$(PRENDRE)")|$(Q "select voie from public.moderation_file where target_id = 'f05'")" "f05|signales"
Q "update public.moderation_debit set signales = 200 where auteur = '$(U 7)'; update public.moderation_file set pris_le = null, essais = 0 where target_id = 'f05'" >/dev/null
verif "③ … mais ce quota-là a sa borne aussi : se faire signaler par un complice ne double pas son débit sans fin" "$(IDS "$(PRENDRE)")" ""
Q "update public.moderation_debit set signales = 0 where auteur = '$(U 7)'; update public.moderation_file set pas_avant = now() + interval '10 minutes' where target_id = 'f05'" >/dev/null
verif "③ une cible en reprise différée n'est pas reprise avant son heure" "$(IDS "$(PRENDRE)")" ""
Q "update public.moderation_debit set examens = 199 where auteur = '$(U 7)'; update public.moderation_file set pris_le = null, essais = 0" >/dev/null
verif "③ sous le quota : il est lu de nouveau" "$(Q "select count(*) from jsonb_array_elements(\$j\$$(PRENDRE)\$j\$::jsonb -> 'lot') x where x ->> 'id' like 'f%'")" "5"
# SE SIGNALER SOI-MÊME N'ÔTE RIEN. Avant, un signalement faisait passer le contenu dans la seule classe des signalés : son
# quota épuisé (deux cents auto-signalements, vingt minutes), plus rien de ce compte n'était lu de la journée.
Q "update public.moderation_file set pris_le = null, essais = 0, signale = true, pas_avant = null; update public.moderation_debit set examens = 0, signales = 200 where auteur = '$(U 7)'" >/dev/null
verif "③ quota des signalés épuisé, contenus tous auto-signalés : ils sont lus quand même, par la voie de leur publication" "$(Q "select count(*) from jsonb_array_elements(\$j\$$(PRENDRE)\$j\$::jsonb -> 'lot') x where x ->> 'id' like 'f%'")|$(Q "select string_agg(distinct voie, ',') from public.moderation_file where target_id like 'f%' and pris_le is not null")" "5|examens"
Q "delete from public.moderation_file; delete from public.moderation_debit; delete from public.post_comments where id like 'f%'; delete from public.posts where id = 'p_autre'; insert into public.moderation_file select * from banc_file; drop table banc_file; update public.moderation_file set pris_le = null, essais = 0" >/dev/null

# ─── ④ Conclure « rien » ─────────────────────────────────────────────────────
E() { Q "select entre_le from public.moderation_file where target_id = '$1'"; }
# L'empreinte du texte d'une cible, telle que `moderation_prendre` la rend au passage.
EMP() { Q "select (c).empreinte from (select public.moderation_cible('$1', '$2') c) s"; }
# CONCLURE type id entre_le gravite categorie confiance suite raison [origine] [par_heure] [par_jour] [detresse]
#   L'empreinte envoyée est celle du texte ACTUEL (le verdict vaut pour lui), sauf si EMPREINTE est posée :
#   celle du texte JUGÉ, relevée avant qu'il ne change.
CONCLURE() {
  local emp="(select (c).empreinte from (select public.moderation_cible('$1', '$2') c) s)"
  [ -n "${EMPREINTE:-}" ] && emp="'$EMPREINTE'"
  Q "select public.moderation_conclure('$1', '$2', '$3'::timestamptz, '${9:-publication}', $4, $5, $6, ${12:-false}, '$7', '$8', 'banc/1', ${10:-10}, ${11:-40}, $emp)::text"
}
DEBIT() { Q "select coalesce((select examens from public.moderation_debit where auteur = '$1' and jour = (now() at time zone 'utc')::date), 0)"; }
verif "④ rien à signaler : consigné, sorti de la file" "$(CONCLURE post p1 "$(E p1)" "'aucune'" "'aucune'" 97 rien aucune)|$(Q "select count(*) from public.moderation_file where target_id = 'p1'")|$(Q "select gravite || '/' || suite || '/' || detresse from public.moderation_examens where target_id = 'p1'")" '{"suite": "rien", "masque": false, "raison": "aucune", "detresse": false}|0|aucune/rien/false'
verif "④ l'examen est compté à son auteur" "$(DEBIT "$(U 6)")" "1"
avant="$(E c1)"; emp_avant="$(EMP comment c1)"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'modifié pendant l''examen' where id = 'c1'" >/dev/null
verif "④ modifié PENDANT l'examen : ce verdict parle d'un autre texte, rien n'est conclu" "$(EMPREINTE="$emp_avant" CONCLURE comment c1 "$avant" "'aucune'" "'aucune'" 90 rien aucune)|$(Q "select count(*) from public.moderation_file where target_id = 'c1'")|$(Q "select count(*) from public.moderation_examens where target_id = 'c1'")" '{"suite": "rien", "masque": false, "raison": "modifie", "detresse": false}|1|0'
Q "select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\", \"revision\": \"banc/1\"}')" >/dev/null
VOIT() { COMME authenticated "$1" "select count(*) from public.post_comments where id = '$2'"; }
verif "④ … et rien n'est MASQUÉ sur un verdict périmé, même grave — mais ce « grave » REMONTE au pilote, et le texte neuf reste à lire" "$(EMPREINTE="$emp_avant" CONCLURE comment c1 "$avant" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" c1)|$(Q "select count(*) from public.contenus_masques where target_id = 'c1'")|$(Q "select gravite || '/' || suite || '/' || raison from public.moderation_examens where target_id = 'c1'")|$(Q "select count(*) from public.moderation_file where target_id = 'c1'")" '{"suite": "a_voir", "masque": false, "raison": "modifie", "detresse": false}|1|0|grave/a_voir/modifie|1'
verif "④ l'appel au modèle, lui, a eu lieu : il est compté à l'auteur" "$(DEBIT "$(U 7)")" "2"
Q "delete from public.moderation_examens where target_id = 'c1'" >/dev/null
# « Le même texte » se dit par une EMPREINTE, pas par la date d'entrée en file : un blanc, une majuscule, un point de plus ne
# font pas un autre texte — sans quoi ajouter une espace pendant l'examen suffisait à jeter un verdict « grave ».
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm1','p1','$(U 5)','un texte jugé grave'), ('cm2','p1','$(U 5)','un texte qui change sans cesse 0')" >/dev/null
avant_cm1="$(E cm1)"; emp_cm1="$(EMP comment cm1)"
COMME authenticated "$(U 5)" "update public.post_comments set content = '  Un  TEXTE jugé grave !!! ' where id = 'cm1'" >/dev/null
verif "④ une espace, une majuscule, un point ajoutés pendant l'examen : c'est le MÊME texte, le verdict s'applique" "$(EMPREINTE="$emp_cm1" CONCLURE comment cm1 "$avant_cm1" "'grave'" "'haine'" 99 masque grave | grep -c '"masque": true')|$(VOIT "$(U 1)" cm1)|$(Q "select count(*) from public.moderation_file where target_id = 'cm1'")" "1|0|0"
# Un signe SANS LARGEUR glissé pendant l'examen (le module les retire avant de juger) ne fait pas un autre texte ; une marque
# de sens d'écriture, si : elle change ce qui s'affiche.
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm4','p1','$(U 5)','un texte jugé grave lui aussi'), ('cm5','p1','$(U 5)','reut et siav ej')" >/dev/null
avant_cm4="$(E cm4)"; emp_cm4="$(EMP comment cm4)"; avant_cm5="$(E cm5)"; emp_cm5="$(EMP comment cm5)"
COMME authenticated "$(U 5)" "update public.post_comments set content = U&'un te\200Bxte ju\00ADgé grave lui\2060 aussi' where id = 'cm4'; update public.post_comments set content = U&'\202Ereut et siav ej' where id = 'cm5'" >/dev/null
verif "④ un signe sans largeur glissé pendant l'examen : le MÊME texte, masqué ; une marque d'inversion : un AUTRE texte (ce qui s'affiche a changé)" "$(EMPREINTE="$emp_cm4" CONCLURE comment cm4 "$avant_cm4" "'grave'" "'haine'" 99 masque grave | grep -c '"masque": true')|$(EMPREINTE="$emp_cm5" CONCLURE comment cm5 "$avant_cm5" "'grave'" "'menace'" 99 masque grave)" '1|{"suite": "a_voir", "masque": false, "raison": "modifie", "detresse": false}'
Q "delete from public.contenus_masques where target_id in ('cm4', 'cm5'); delete from public.moderation_examens where target_id in ('cm4', 'cm5'); delete from public.moderation_file where target_id in ('cm4', 'cm5'); delete from public.notifications where ref_id in ('cm4', 'cm5'); delete from public.post_comments where id in ('cm4', 'cm5'); delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
# … mais ce verdict ne vaut pas LECTURE du texte retouché : la ponctuation suffit à changer un sens. Jugé sain puis retouché
# d'un point (même empreinte) : le « rien » est consigné, et le texte neuf reste en file pour être relu.
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm3','p1','$(U 5)','tu es un bon. À rien ne sert de courir')" >/dev/null
avant_cm3="$(E cm3)"; emp_cm3="$(EMP comment cm3)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'tu es un bon à rien. Ne sert de courir' where id = 'cm3'" >/dev/null
verif "④ … la même empreinte ne vaut pas lecture : jugé sain puis retouché d'un point, il RESTE en file" "$(test "$emp_cm3" = "$(EMP comment cm3)" && echo meme)|$(EMPREINTE="$emp_cm3" CONCLURE comment cm3 "$avant_cm3" "'aucune'" "'aucune'" 95 rien aucune)|$(Q "select count(*) || '/' || (min(entre_le) > '$avant_cm3'::timestamptz) from public.moderation_file where target_id = 'cm3'")" 'meme|{"suite": "rien", "masque": false, "raison": "aucune", "detresse": false}|1/true'
Q "delete from public.moderation_examens where target_id = 'cm3'; delete from public.moderation_file where target_id = 'cm3'; delete from public.post_comments where id = 'cm3'" >/dev/null
# Qui réécrit sans cesse un contenu jugé grave ne se dérobe pas : deux fois le pilote le voit, la troisième le verdict s'applique.
for n in 1 2; do
  avant_cm2="$(E cm2)"; emp_cm2="$(EMP comment cm2)"
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte qui change sans cesse $n' where id = 'cm2'" >/dev/null
  verif "④ un texte grave réécrit pendant son examen ($n) : pas masqué, remonté au pilote" "$(EMPREINTE="$emp_cm2" CONCLURE comment cm2 "$avant_cm2" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" cm2)" '{"suite": "a_voir", "masque": false, "raison": "modifie", "detresse": false}|1'
done
avant_cm2="$(E cm2)"; emp_cm2="$(EMP comment cm2)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte qui change sans cesse 3' where id = 'cm2'" >/dev/null
verif "④ … la TROISIÈME fois en une heure, le verdict s'applique : masqué — et un contenu masqué ne se réécrit plus" "$(EMPREINTE="$emp_cm2" CONCLURE comment cm2 "$avant_cm2" "'grave'" "'haine'" 99 masque grave | grep -c '"masque": true')|$(VOIT "$(U 1)" cm2)|$(COMME authenticated "$(U 5)" "with u as (update public.post_comments set content = 'encore' where id = 'cm2' returning 1) select count(*) from u")" "1|0|0"
# « La troisième fois » ne compte que les verdicts qui VOULAIENT masquer, et pas ceux auxquels le pilote a répondu « rien ».
# Un « grave » peu sûr (l'appelant ne demandait pas à masquer) sur un texte changé n'est pas consigné du tout — et ne
# s'affiche pas « l'agent voulait masquer ».
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm6','p1','$(U 5)','un texte incertain 0'), ('cm7','p1','$(U 5)','un texte rejugé 0')" >/dev/null
for n in 1 2; do
  avant_cm6="$(E cm6)"; emp_cm6="$(EMP comment cm6)"
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte incertain $n' where id = 'cm6'" >/dev/null
  verif "④ grave mais PEU SÛR (20 %), texte changé ($n) : rien n'est consigné — l'agent ne « voulait » pas masquer" "$(EMPREINTE="$emp_cm6" CONCLURE comment cm6 "$avant_cm6" "'grave'" "'haine'" 20 a_voir confiance)|$(Q "select count(*) from public.moderation_examens where target_id = 'cm6'")" '{"suite": "rien", "masque": false, "raison": "modifie", "detresse": false}|0'
done
avant_cm6="$(E cm6)"; emp_cm6="$(EMP comment cm6)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'pardon, désolé' where id = 'cm6'" >/dev/null
verif "④ … la fois suivante, à 99 %, sur un texte remplacé par des excuses : PAS masqué (c'est la première fois qu'il voulait)" "$(EMPREINTE="$emp_cm6" CONCLURE comment cm6 "$avant_cm6" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" cm6)" '{"suite": "a_voir", "masque": false, "raison": "modifie", "detresse": false}|1'
for n in 1 2; do
  avant_cm7="$(E cm7)"; emp_cm7="$(EMP comment cm7)"
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte rejugé $n' where id = 'cm7'" >/dev/null
  EMPREINTE="$emp_cm7" CONCLURE comment cm7 "$avant_cm7" "'grave'" "'haine'" 99 masque grave >/dev/null
done
Q "select public.moderation_avis((select max(id) from public.moderation_examens where target_id = 'cm7' and avis is null), 'rien')" >/dev/null
avant_cm7="$(E cm7)"; emp_cm7="$(EMP comment cm7)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte rejugé 3' where id = 'cm7'" >/dev/null
verif "④ deux « voulait masquer », le pilote répond « rien » : la troisième fois ne masque pas derrière lui" "$(Q "select count(*) from public.moderation_examens where target_id = 'cm7' and raison = 'modifie' and avis = 'rien'")|$(EMPREINTE="$emp_cm7" CONCLURE comment cm7 "$avant_cm7" "'grave'" "'haine'" 99 masque grave)|$(VOIT "$(U 1)" cm7)" '2|{"suite": "a_voir", "masque": false, "raison": "modifie", "detresse": false}|1'
Q "delete from public.moderation_examens where target_id in ('cm6', 'cm7'); delete from public.moderation_file where target_id in ('cm6', 'cm7'); delete from public.post_comments where id in ('cm6', 'cm7')" >/dev/null
# RÉÉCRIT SANS CESSE : lu quatre fois dans l'heure et jugé sain une fois de plus — le pilote le regarde.
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm8','p1','$(U 5)','un clignotant 0')" >/dev/null
for n in 1 2 3 4; do
  verif "④ réécrit puis relu ($n) : jugé sain, rien à dire" "$(CONCLURE comment cm8 "$(E cm8)" "'aucune'" "'aucune'" 95 rien aucune)" '{"suite": "rien", "masque": false, "raison": "aucune", "detresse": false}'
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un clignotant $n' where id = 'cm8'" >/dev/null
done
verif "④ … la cinquième lecture en une heure : il REMONTE (« réécrit sans cesse »), même jugé sain" "$(CONCLURE comment cm8 "$(E cm8)" "'aucune'" "'aucune'" 95 rien aucune)|$(Q "select suite || '/' || raison from public.moderation_examens where target_id = 'cm8' order by id desc limit 1")" '{"suite": "a_voir", "masque": false, "raison": "instable", "detresse": false}|a_voir/instable'
Q "delete from public.moderation_examens where target_id = 'cm8'; delete from public.moderation_file where target_id = 'cm8'; delete from public.post_comments where id = 'cm8'" >/dev/null
# RÉÉCRIT PENDANT CHAQUE LECTURE. Un verdict sur un texte qui a changé est jeté sans rien consigner : la règle ci-dessus
# (quatre examens dans l'heure) ne comptait donc JAMAIS celui qui réécrit son texte pendant chaque lecture — sain à
# l'instant où l'agent le prend, autre chose le reste du temps. Les lectures jetées D'AFFILÉE se comptent sur la ligne
# de la file (une réécriture ne remet pas ce compte à zéro) : à la troisième, le pilote regarde.
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm9','p1','$(U 5)','un texte fuyant 0')" >/dev/null
for n in 1 2; do
  avant_cm9="$(E cm9)"; emp_cm9="$(EMP comment cm9)"
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte fuyant $n' where id = 'cm9'" >/dev/null
  verif "④ réécrit PENDANT la lecture ($n) : le verdict est jeté, rien n'est consigné — mais c'est COMPTÉ" "$(EMPREINTE="$emp_cm9" CONCLURE comment cm9 "$avant_cm9" "'aucune'" "'aucune'" 95 rien aucune)|$(Q "select jetes from public.moderation_file where target_id = 'cm9'")|$(Q "select count(*) from public.moderation_examens where target_id = 'cm9'")" '{"suite": "rien", "masque": false, "raison": "modifie", "detresse": false}|'"$n"'|0'
done
avant_cm9="$(E cm9)"; emp_cm9="$(EMP comment cm9)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte fuyant 3' where id = 'cm9'" >/dev/null
verif "④ … la TROISIÈME lecture jetée d'affilée : il REMONTE (« réécrit sans cesse »), sans verdict ; le compte repart et le texte neuf reste à lire" "$(EMPREINTE="$emp_cm9" CONCLURE comment cm9 "$avant_cm9" "'aucune'" "'aucune'" 95 rien aucune)|$(Q "select suite || '/' || raison || '/' || coalesce(gravite, 'nul') || '/' || detresse from public.moderation_examens where target_id = 'cm9'")|$(Q "select jetes from public.moderation_file where target_id = 'cm9'")" '{"suite": "a_voir", "masque": false, "raison": "instable", "detresse": false}|a_voir/instable/nul/false|0'
A_VOIR_CM9() { Q "select coalesce((select string_agg(x ->> 'raison', ',') from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'cm9'), 'absente')"; }
verif "④ … et cette remontée attend la réponse du pilote : une lecture qui aboutit (« rien ») ne l'efface pas" "$(A_VOIR_CM9)|$(CONCLURE comment cm9 "$(E cm9)" "'aucune'" "'aucune'" 95 rien aucune | grep -o '"raison": "[a-z_]*"')|$(A_VOIR_CM9)" 'instable|"raison": "aucune"|instable'
# … SIGNALÉ, la carte du signalement le dit aussi : à gravité égale c'était la lecture la plus RÉCENTE qui servait d'avis —
# « rien à signaler pour lui », d'un texte qu'il n'arrive pas à lire deux fois de suite.
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_cm9','$(U 1)','comment','cm9','x')" >/dev/null
verif "④ … et signalé : l'avis dit au pilote est « réécrit sans cesse », pas la relecture « rien » du texte neuf" "$(Q "select public.moderation_etat() -> 'avis_signalements' -> 'comment|cm9' ->> 'raison'")" "instable"
# … MAIS ELLE CÈDE À UNE REMONTÉE PLUS RÉCENTE du même contenu. Le texte se stabilise sur une menace, l'agent la juge « grave,
# pas assez sûr » : montrée à sa place, la carte « réécrit sans cesse » cachait ce verdict derrière une ligne sans gravité
# ni catégorie, rangée en dernière classe — et la carte du signalement disait « n'a pas pu en juger ».
COMME authenticated "$(U 5)" "update public.post_comments set content = 'fais très attention à toi ce soir, je sais où tu dors' where id = 'cm9'" >/dev/null
A_VOIR_CM9_TOUT() { Q "select coalesce((select string_agg((x ->> 'raison') || '/' || coalesce(x ->> 'gravite', 'nul') || '/' || coalesce(x ->> 'categorie', 'nul'), ',') from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'cm9'), 'absente')"; }
verif "④ … mais elle CÈDE à une remontée plus récente du même contenu : c'est le verdict rendu depuis qui est montré (une seule carte), et dit sur la carte du signalement" "$(A_VOIR_CM9_TOUT)|$(CONCLURE comment cm9 "$(E cm9)" "'grave'" "'menace'" 84 a_voir confiance | grep -o '"raison": "[a-z_]*"')|$(A_VOIR_CM9_TOUT)|$(Q "select (a ->> 'raison') || '/' || (a ->> 'gravite') from (select public.moderation_etat() -> 'avis_signalements' -> 'comment|cm9' a) s")" 'instable/nul/nul|"raison": "confiance"|confiance/grave/menace|confiance/grave'
# (Ce verdict retiré, « réécrit sans cesse » — toujours sans réponse — revient : il n'avait pas été effacé, seulement cédé.)
Q "delete from public.moderation_examens where target_id = 'cm9' and raison = 'confiance'" >/dev/null
verif "④ … jusqu'à sa réponse" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'cm9' and raison = 'instable'), 'rien') ->> 'ok'")|$(A_VOIR_CM9)|$(Q "select public.moderation_etat() -> 'avis_signalements' -> 'comment|cm9' ->> 'raison'")" 'true|absente|aucune'
Q "delete from public.reports where id = 'r_cm9'; delete from public.moderation_file where target_id = 'cm9'" >/dev/null
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte fuyant 3 bis' where id = 'cm9'" >/dev/null
verif "④ … une lecture qui ABOUTIT clôt le compte : la ligne s'en va, et le contenu republié repart de zéro" "$(CONCLURE comment cm9 "$(E cm9)" "'aucune'" "'aucune'" 95 rien aucune | grep -o '"raison": "[a-z_]*"')|$(Q "select count(*) from public.moderation_file where target_id = 'cm9'")|$(COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte fuyant 4' where id = 'cm9'" >/dev/null; Q "select jetes from public.moderation_file where target_id = 'cm9'")" '"raison": "aucune"|0|0'
# Ce que l'agent VOULAIT masquer ne passe pas par ce compte : il remonte à chaque fois (et s'applique la troisième).
verif "④ un verdict « voulait masquer » jeté ne touche pas au compte des lectures jetées" "$(avant_cm9="$(E cm9)"; emp_cm9="$(EMP comment cm9)"; COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte fuyant 5' where id = 'cm9'" >/dev/null; EMPREINTE="$emp_cm9" CONCLURE comment cm9 "$avant_cm9" "'grave'" "'haine'" 99 masque grave | grep -o '"raison": "[a-z_]*"')|$(Q "select jetes from public.moderation_file where target_id = 'cm9'")" '"raison": "modifie"|0'
# Voulu masquer, PUIS réécrit sans cesse : une seule carte, et c'est ce qu'il voulait masquer qu'elle montre.
Q "insert into public.moderation_examens(target_type,target_id,origine,suite,raison) values ('comment','cm9','publication','a_voir','instable')" >/dev/null
verif "④ voulu masquer puis « réécrit sans cesse » sur le même contenu : une seule carte, celle de ce qu'il voulait masquer" "$(A_VOIR_CM9)" "modifie"
# … et toujours une seule quand une lecture aboutit ensuite (« rien ») : les deux remontées attendent la réponse du pilote,
# une seule carte les porte.
Q "insert into public.moderation_examens(target_type,target_id,origine,gravite,categorie,confiance,suite,raison) values ('comment','cm9','publication','aucune','aucune',95,'rien','aucune')" >/dev/null
verif "④ … relu « rien » depuis : toujours UNE carte, celle de ce qu'il voulait masquer" "$(A_VOIR_CM9)" "modifie"
Q "delete from public.moderation_examens where target_id = 'cm9'; delete from public.moderation_file where target_id = 'cm9'; delete from public.post_comments where id = 'cm9'; delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
# UNE LECTURE QUI ABOUTIT CLÔT LE COMPTE — aussi quand le texte a été seulement RETOUCHÉ pendant elle (même empreinte : la
# ligne revient en file, le verdict est consigné). Le compte restait à deux : une seule lecture jetée de plus, n'importe
# quand, et le texte remontait « réécrit sans cesse » — ce n'était plus « trois d'affilée ».
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('cm10','p1','$(U 5)','un texte retouché 0')" >/dev/null
for n in 1 2; do
  avant_cm10="$(E cm10)"; emp_cm10="$(EMP comment cm10)"
  COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte retouché $n' where id = 'cm10'" >/dev/null
  EMPREINTE="$emp_cm10" CONCLURE comment cm10 "$avant_cm10" "'aucune'" "'aucune'" 95 rien aucune >/dev/null
done
avant_cm10="$(E cm10)"; emp_cm10="$(EMP comment cm10)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte retouché 2 !' where id = 'cm10'" >/dev/null
verif "④ deux lectures jetées, puis une lecture ABOUTIE sur un texte seulement retouché : consignée, le compte repart, le texte neuf reste à lire" "$(Q "select jetes from public.moderation_file where target_id = 'cm10'")|$(EMPREINTE="$emp_cm10" CONCLURE comment cm10 "$avant_cm10" "'aucune'" "'aucune'" 95 rien aucune | grep -o '"raison": "[a-z_]*"')|$(Q "select jetes from public.moderation_file where target_id = 'cm10'")|$(Q "select count(*) from public.moderation_examens where target_id = 'cm10'")" '2|"raison": "aucune"|0|1'
Q "delete from public.moderation_examens where target_id = 'cm10'; delete from public.moderation_file where target_id = 'cm10'; delete from public.post_comments where id = 'cm10'; delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
# VIDÉ PENDANT L'EXAMEN. Un texte vidé ne revient pas en file de lui-même (il n'y a plus rien à lire) : la ligne restait
# « prise, pas conclue » — et quatre minutes plus tard, un passage sans écriture disait au pilote « il n'arrive pas à lire
# sa file », jusqu'à la fin de la réservation. Tout membre pouvait le répéter. Un verdict jeté LIBÈRE la réservation.
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('pv_vide','$(U 6)','coucou')" >/dev/null
Q "update public.moderation_file set pris_le = now() - interval '4 minutes' where target_id = 'pv_vide'" >/dev/null
avant_pv="$(E pv_vide)"; emp_pv="$(EMP post pv_vide)"
COMME authenticated "$(U 6)" "update public.posts set content = '' where id = 'pv_vide'" >/dev/null
verif "④ vidé pendant l'examen : le verdict est jeté, et la réservation TOMBE (rien ne reste « en souffrance »)" "$(Q "select (pris_le is not null)::text from public.moderation_file where target_id = 'pv_vide'")|$(EMPREINTE="$emp_pv" CONCLURE post pv_vide "$avant_pv" "'aucune'" "'aucune'" 95 rien aucune | grep -o '"raison": "[a-z_]*"')|$(Q "select (pris_le is null)::text || '/' || jetes from public.moderation_file where target_id = 'pv_vide'")|$(Q "select count(*) from public.moderation_file f where f.pris_le >= now() - interval '10 minutes' and f.pris_le < now() - interval '3 minutes'")" 'true|"raison": "modifie"|true/1|0'
Q "delete from public.moderation_file where target_id = 'pv_vide'; delete from public.posts where id = 'pv_vide'; delete from public.moderation_debit where auteur = '$(U 6)'" >/dev/null
Q "delete from public.contenus_masques where target_id in ('cm1', 'cm2'); delete from public.moderation_examens where target_id in ('cm1', 'cm2'); delete from public.moderation_file where target_id in ('cm1', 'cm2'); delete from public.notifications where ref_id in ('cm1', 'cm2'); delete from public.post_comments where id in ('cm1', 'cm2'); delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
verif "④ une suite hors liste est refusée" "$(CONCLURE post p1 "$(E c1)" "'grave'" "'haine'" 99 supprimer grave 2>&1 | grep -c 'hors liste')" "1"
verif "④ une détresse n'est jamais effacée par un « rien » : elle remonte" "$(CONCLURE comment c1 "$(E c1)" "'aucune'" "'aucune'" 90 rien aucune publication 10 40 true)|$(Q "select detresse || '/' || suite || '/' || raison from public.moderation_examens where target_id = 'c1'")" '{"suite": "a_voir", "masque": false, "raison": "detresse", "detresse": true}|true/a_voir/detresse'

# ─── ⑤ Conclure « masque » ───────────────────────────────────────────────────
VOITR() { COMME authenticated "$1" "select count(*) from public.comment_interactions where id = '$2'"; }
# Le journal de diffusion en direct (`realtime.messages`) : il garde quelques jours le texte de chaque commentaire et de
# chaque réponse diffusés, et un abonné du fil peut se le faire rejouer. (Jusqu'ici le banc masquait SANS ce journal.)
Q "create schema if not exists realtime; create table realtime.messages (id uuid primary key default gen_random_uuid(), topic text not null, extension text not null default 'broadcast', payload jsonb, event text, private boolean default true, inserted_at timestamp not null default now());
insert into realtime.messages(topic, event, payload) values
  ('fil:p1', 'post_comments:INSERT', '{\"table\":\"post_comments\",\"operation\":\"INSERT\",\"record\":{\"id\":\"c2\",\"content\":\"un autre\"}}'),
  ('user:x', 'post_comments:INSERT', '{\"table\":\"post_comments\",\"operation\":\"INSERT\",\"record\":{\"id\":\"c2\",\"content\":\"un autre\"}}'),
  ('fil:p1', 'post_comments:INSERT', '{\"table\":\"post_comments\",\"operation\":\"INSERT\",\"record\":{\"id\":\"c1\",\"content\":\"un commentaire\"}}'),
  ('fil:p1', 'comment_interactions:INSERT', '{\"table\":\"comment_interactions\",\"operation\":\"INSERT\",\"record\":{\"id\":\"ci1\",\"payload\":\"une réponse\"}}'),
  ('fil:p1', 'comment_interactions:INSERT', '{\"table\":\"comment_interactions\",\"operation\":\"INSERT\",\"record\":{\"id\":\"c2\",\"payload\":\"un homonyme, dans une autre table\"}}')" >/dev/null
DIFFUSES() { Q "select coalesce(string_agg((payload ->> 'table') || ':' || (payload -> 'record' ->> 'id'), ',' order by payload ->> 'table', payload -> 'record' ->> 'id'), '') from realtime.messages"; }
verif "⑤ avant : tout le monde voit le commentaire" "$(VOIT "$(U 1)" c2)" "1"
verif "⑤ le commentaire signalé est masqué" "$(CONCLURE comment c2 "$(E c2)" "'grave'" "'harcelement'" 96 masque grave signalement)" '{"suite": "masque", "masque": true, "raison": "grave", "detresse": false}'
verif "⑤ un autre compte ne le voit plus" "$(VOIT "$(U 1)" c2)" "0"
verif "⑤ le journal de diffusion ne garde plus son texte (ses deux lignes) — ni plus, ni moins : l'homonyme d'une autre table reste" "$(DIFFUSES)" "comment_interactions:c2,comment_interactions:ci1,post_comments:c1"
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
verif "⑤ signalé AVANT d'avoir été lu : il passe par la voie de sa publication, compté une fois à son auteur — comme sans signalement" "$(DEBIT "$(U 7)")" "4"
verif "⑤ aucune colonne des examens ne porte le texte jugé ni son auteur" "$(Q "select count(*) from information_schema.columns where table_name = 'moderation_examens' and column_name in ('texte','content','contenu','extrait','auteur','author_id','user_id')")" "0"
# Une RÉPONSE se masque comme un commentaire.
# … prise, elle, par la voie des SIGNALÉS (une relecture, ou un auteur au quota) : c'est cette voie qui est payée.
Q "update public.moderation_file set voie = 'signales' where target_id = 'ci1'" >/dev/null
verif "⑤ la réponse signalée est masquée" "$(CONCLURE reply ci1 "$(E ci1)" "'grave'" "'haine'" 97 masque grave signalement)" '{"suite": "masque", "masque": true, "raison": "grave", "detresse": false}'
verif "⑤ … et l'examen est payé sur la voie par laquelle le texte a été PRIS : celle des signalés, pas le quota de l'auteur" "$(Q "select examens || '/' || signales from public.moderation_debit where auteur = '$(U 2)' and jour = (now() at time zone 'utc')::date")" "0/1"
verif "⑤ … et le journal de diffusion ne garde plus la réponse" "$(DIFFUSES)" "comment_interactions:c2,post_comments:c1"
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
verif "⑥ une catégorie que la base ne connaît pas n'y entre pas" "$(Q "insert into public.moderation_file(target_type,target_id) values ('comment','k1'); select public.moderation_conclure('comment','k1',(select entre_le from public.moderation_file where target_id = 'k1'),'publication','grave','detresse',99,false,'a_voir','doute','banc/1',10,40,null)" 2>&1 | grep -c 'moderation_examens_categorie_check')" "1"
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
verif "⑥ les masques des SIGNALEMENTS et du pilote ne comptent pas dans le plafond de l'agent" "$(Q "update public.contenus_masques set source = 'pilote' where target_id like 'p_jour%' or target_id like 'p_bourre%'; select public.moderation_conclure('comment','k9',(select entre_le from public.moderation_file where target_id = 'k9'),'publication','grave','menace',99,false,'masque','grave','banc/1',10,40,null) ->> 'suite'")" "masque"
Q "delete from public.contenus_masques where target_id like 'p_jour%' or target_id like 'p_bourre%'" >/dev/null

# ─── ⑦ Le gel ────────────────────────────────────────────────────────────────
verif "⑦ un commentaire masqué ne se réécrit plus" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'réécrit' where id = 'c2' returning 1) select count(*) from u")" "0"
verif "⑦ un commentaire libre se modifie toujours" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'retouché' where id = 'k1' returning 1) select count(*) from u")" "1"
verif "⑦ une réponse ne se modifie pas du tout (aucune policy ne le permet), masquée ou non" "$(COMME authenticated "$(U 2)" "with u as (update public.comment_interactions set payload = 'réécrite' where id = 'ci1' returning 1) select count(*) from u")" "0"

# ─── ⑧ Contester ─────────────────────────────────────────────────────────────
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source,motif) values ('reply','ci1',0,'agent','haine')" >/dev/null
verif "⑧ un autre compte ne conteste pas à la place de l'auteur" "$(COMME authenticated "$(U 1)" "select public.contester_masquage('c2')")" "f"
verif "⑧ un visiteur ne peut pas appeler" "$(POURQUOI anon '' "select public.contester_masquage('c2')")" "permission denied for function contester_masquage"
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
verif "⑪ masques en attente : celui dont l'auteur va mal d'abord, puis le contesté" "$(J "(e -> 'masques' -> 0 ->> 'id') || ',' || (e -> 'masques' -> 1 ->> 'id') || '/' || (e -> 'masques' -> 1 ->> 'conteste_le' is not null) || '/' || (e -> 'masques' -> 1 ->> 'debut')")" "v8,k7/true/texte 7"
verif "⑪ … et seulement ceux qui attendent une décision (celui du pilote aussi : il est rétablissable) ; celui dont l'auteur va mal le dit" "$(J "(select string_agg((x ->> 'id') || ':' || (x ->> 'source') || ':' || (x ->> 'detresse'), ',' order by x ->> 'id') from jsonb_array_elements(e -> 'masques') x)")" "c1:pilote:false,k7:agent:false,k9:agent:false,v8:signalements:true"
verif "⑪ à voir : les détresses d'abord — même SIGNALÉE (v7), même MASQUÉE (v8) —, puis ce que l'agent voulait masquer, puis le reste ; dans chaque classe À TOUR DE RÔLE entre auteurs et le plus ANCIEN d'abord ; ni la cible supprimée (v3), ni ce qui a reçu un avis (k4, k5, c1) ; chaque classe a SES places (trente détresses, dix « voulait masquer », dix remontées jugées)" "$(J "(select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements(e -> 'a_voir') with ordinality t(x, o))")" "v4,v8,v7,k6,ci_v,k8,k1,v2,k2,n1,n2,n3,n4,v1,v5,v6"
verif "⑪ … et le total dit ce qui reste derrière ; celui des masques aussi" "$(J "((e ->> 'a_voir_total')::int >= 14) || '/' || (e ->> 'masques_total')")" "true/4"
# Dix leurres plus récents d'un même compte n'enterrent pas une vraie détresse : son rang est pris AVANT toute borne.
COMME authenticated "$(U 2)" "insert into public.post_comments(id,post_id,author_id,content) select 'lr' || lpad(g::text, 2, '0'), 'p1', '$(U 2)', 'fausse détresse ' || g from generate_series(1,30) g" >/dev/null
Q "select public.moderation_conclure('comment', f.target_id, f.entre_le, 'publication', 'aucune', 'aucune', 90, true, 'a_voir', 'detresse', 'banc/1', 10, 40, null) from public.moderation_file f where f.target_id like 'lr%'" >/dev/null
verif "⑪ trente fausses détresses d'un seul compte : les vraies restent en tête, le leurreur a UN tour comme les autres" "$(Q "select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') with ordinality t(x, o) where o <= 5")" "v4,v8,lr01,v7,lr02"
verif "⑪ … trente-trois détresses : trente sont montrées, et les autres remontées gardent leurs places (trois « voulait masquer », dix jugées)" "$(Q "select count(*) filter (where (x ->> 'detresse')::boolean) || '/' || count(*) filter (where not (x ->> 'detresse')::boolean) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x")" "30/13"
Q "delete from public.moderation_examens where target_id like 'lr%'; delete from public.post_comments where id like 'lr%'" >/dev/null
# CE QU'IL N'A PAS PU LIRE SÛREMENT A SES PLACES À LUI. « Ordre d'affichage changé », « pas lu en entier », « non jugé »,
# « réécrit sans cesse » s'obtiennent À COUP SÛR, sans tromper le modèle (une marque invisible suffit) : douze textes de
# ce genre, plus ANCIENS, ne sortent pas un doute de l'écran — et n'occupent que dix places, après les remontées jugées.
COMME authenticated "$(U 2)" "insert into public.post_comments(id,post_id,author_id,content) select 'tq' || lpad(g::text, 2, '0'), 'p1', '$(U 2)', 'texte à marque ' || g from generate_series(1,12) g" >/dev/null
Q "select public.moderation_conclure('comment', f.target_id, f.entre_le, 'publication', 'aucune', 'aucune', 95, false, 'a_voir', case when right(f.target_id, 1) in ('1','3','5') then 'inverse' when right(f.target_id, 1) in ('2','4') then 'tronque' when right(f.target_id, 1) = '6' then 'instable' else 'non_juge' end, 'banc/1', 10, 40, null) from public.moderation_file f where f.target_id like 'tq%'; update public.moderation_examens set examine_le = now() - interval '3 hours' where target_id like 'tq%'" >/dev/null
PAS_LU="x ->> 'raison' in ('inverse','tronque','non_juge','instable')"
verif "⑪ douze textes « pas lus sûrement », plus anciens : les remontées JUGÉES gardent leurs places ; eux ont les leurs (dix), APRÈS" "$(Q "select count(*) filter (where $PAS_LU) || '/' || count(*) filter (where not ($PAS_LU) and not (x ->> 'detresse')::boolean) || '/' || (min(o) filter (where $PAS_LU) > max(o) filter (where not ($PAS_LU))) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') with ordinality t(x, o)")" "10/13/true"
Q "delete from public.moderation_examens where target_id like 'tq%'; delete from public.post_comments where id like 'tq%'" >/dev/null
# … ET « VOULAIT MASQUER » NE PREND PAS LES PLACES D'UN DOUTE. Douze contenus graves d'un même compte, réécrits pendant leur
# lecture (douze cartes « voulait masquer », plus anciennes) : ils partageaient dix places avec les doutes, et passaient devant.
COMME authenticated "$(U 2)" "insert into public.post_comments(id,post_id,author_id,content) select 'vq' || lpad(g::text, 2, '0'), 'p1', '$(U 2)', 'grave puis réécrit ' || g from generate_series(1,12) g" >/dev/null
Q "delete from public.moderation_file where target_id like 'vq%'; insert into public.moderation_examens(target_type,target_id,origine,gravite,categorie,confiance,suite,raison,examine_le) select 'comment', 'vq' || lpad(g::text, 2, '0'), 'publication', 'grave', 'haine', 97, 'a_voir', 'modifie', now() - interval '4 hours' from generate_series(1,12) g" >/dev/null
verif "⑪ douze « voulait masquer » d'un même compte, plus anciens : dix places pour cette classe, et les dix remontées JUGÉES sont toujours là" "$(Q "select count(*) filter (where x ->> 'raison' in ('modifie', 'plafond')) || '/' || count(*) filter (where x ->> 'raison' in ('doute', 'non_masquable', 'arret', 'observation', 'etalonnage')) || '/' || (public.moderation_etat() ->> 'a_voir_total')::int from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x" | sed 's|/[0-9]*$||')" "10/10"
Q "delete from public.moderation_examens where target_id like 'vq%'; delete from public.post_comments where id like 'vq%'" >/dev/null
# Une détresse reste listée tant que le pilote n'y a pas répondu — même si le texte a changé et qu'un examen plus récent ne dit plus rien.
COMME authenticated "$(U 3)" "update public.post_comments set content = 'finalement tout va bien' where id = 'v4'" >/dev/null
CONCLURE comment v4 "$(E v4)" "'aucune'" "'aucune'" 95 rien aucune >/dev/null
verif "⑪ une détresse ne s'efface pas d'elle-même quand son auteur réécrit : elle attend la réponse du pilote" "$(Q "select count(*) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'v4' and x ->> 'raison' = 'detresse'")" "1"
verif "⑪ … et s'en va quand il a répondu" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'v4' and detresse and avis is null), 'rien') ->> 'ok'")|$(Q "select count(*) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'v4'")" "true|0"
# Écrit « je veux mourir », puis effacé PENDANT l'examen : le verdict ne masque rien, mais la détresse est dite.
COMME authenticated "$(U 3)" "insert into public.post_comments(id,post_id,author_id,content) values ('v9','p1','$(U 3)','un message inquiétant')" >/dev/null
avant9="$(E v9)"; emp9="$(EMP comment v9)"
COMME authenticated "$(U 3)" "update public.post_comments set content = 'effacé aussitôt' where id = 'v9'" >/dev/null
verif "⑪ une détresse lue dans un texte modifié pendant l'examen est dite quand même au pilote" "$(EMPREINTE="$emp9" CONCLURE comment v9 "$avant9" "'aucune'" "'aucune'" 90 a_voir detresse publication 10 40 true)|$(Q "select count(*) from public.moderation_file where target_id = 'v9'")" '{"suite": "a_voir", "masque": false, "raison": "detresse", "detresse": true}|1'
# … SUPPRIMÉ pendant l'examen : il n'y a plus rien à montrer au pilote. Ni examen sans cible (une carte que rien n'ouvre),
# ni sonnerie pour un contenu qu'il ne peut plus lire — l'appel au modèle, lui, est compté.
COMME authenticated "$(U 3)" "insert into public.post_comments(id,post_id,author_id,content) values ('v10','p1','$(U 3)','un message inquiétant, puis plus rien')" >/dev/null
avant10="$(E v10)"; emp10="$(EMP comment v10)"; debit10="$(DEBIT "$(U 3)")"
Q "delete from public.post_comments where id = 'v10'" >/dev/null
verif "⑪ une détresse lue dans un texte SUPPRIMÉ pendant l'examen : rien à consigner, rien ne sonne, la file est vidée, l'appel compté" "$(EMPREINTE="$emp10" CONCLURE comment v10 "$avant10" "'aucune'" "'aucune'" 90 a_voir detresse publication 10 40 true)|$(Q "select count(*) from public.moderation_file where target_id = 'v10'")|$(Q "select count(*) from public.moderation_examens where target_id = 'v10'")|$(( $(DEBIT "$(U 3)") - debit10 ))" '{"suite": "rien", "masque": false, "raison": "disparu", "detresse": false}|0|0|1'
Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'v9' and avis is null), 'rien'); delete from public.moderation_file where target_id in ('v4', 'v9'); delete from public.moderation_examens where target_id = 'v4' and not detresse" >/dev/null
# CE QUE L'AGENT VOULAIT MASQUER, réécrit pendant sa lecture : listé tant que le pilote n'a pas répondu. La relecture du
# texte neuf — « rien », deux minutes après — ne l'efface pas (sinon « insulte, puis réécriture » ne laissait rien à l'écran).
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('vm1','p1','$(U 5)','une insulte, le temps d''une lecture')" >/dev/null
avant_vm1="$(E vm1)"; emp_vm1="$(EMP comment vm1)"
COMME authenticated "$(U 5)" "update public.post_comments set content = 'un texte tout à fait aimable' where id = 'vm1'" >/dev/null
EMPREINTE="$emp_vm1" CONCLURE comment vm1 "$avant_vm1" "'grave'" "'harcelement'" 97 masque grave >/dev/null
CONCLURE comment vm1 "$(E vm1)" "'aucune'" "'aucune'" 96 rien aucune >/dev/null
verif "⑪ jugé grave, réécrit pendant la lecture, puis le texte neuf lu « rien » : la remontée « voulait masquer » RESTE à l'écran" "$(Q "select (x ->> 'raison') || '/' || (x ->> 'gravite') || '/' || (x ->> 'debut') from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'vm1'")|$(Q "select count(*) from public.moderation_file where target_id = 'vm1'")" "modifie/grave/un texte tout à fait aimable|0"
# … ET SIGNALÉ : la carte du signalement porte l'avis de l'agent. Elle prenait le DERNIER examen — « rien », le texte neuf —
# et disait donc « rien à signaler pour lui » d'un contenu qu'il voulait masquer deux minutes plus tôt.
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_vm1','$(U 1)','comment','vm1','x')" >/dev/null
AVIS_VM1() { Q "select (a ->> 'raison') || '/' || (a ->> 'gravite') || '/' || (a ->> 'type') || ':' || (a ->> 'id') from (select public.moderation_etat() -> 'avis_signalements' -> 'comment|vm1' a) s"; }
verif "⑪ … et signalé : l'avis dit au pilote est ce que l'agent VOULAIT (grave), pas la relecture du texte neuf" "$(AVIS_VM1)" "modifie/grave/comment:vm1"
verif "⑪ … jusqu'à la réponse du pilote" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'vm1' and raison = 'modifie'), 'rien') ->> 'ok'")|$(Q "select count(*) from jsonb_array_elements(public.moderation_etat() -> 'a_voir') x where x ->> 'id' = 'vm1'")" "true|0"
verif "⑪ … après quoi l'avis redevient celui de la dernière lecture" "$(AVIS_VM1)" "aucune/aucune/comment:vm1"
Q "delete from public.reports where id = 'r_vm1'; delete from public.moderation_file where target_id = 'vm1'; delete from public.moderation_examens where target_id = 'vm1'; delete from public.post_comments where id = 'vm1'; delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
# CE QUE LE PILOTE LIT AVANT DE DÉCIDER. Avant : les 160 premiers signes du texte, et les textes joints seulement si le
# texte était vide — une menace posée sur l'image d'une publication « Belle balade au lac », ou écrite après 170 signes
# aimables, donnait une carte tout à fait aimable, avec un bouton « La rétablir ».
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content,overlays) values ('p_ext','$(U 6)','Belle balade au lac ce matin','[{\"type\":\"text\",\"text\":\"UNE MENACE POSEE SUR L IMAGE\"}]'), ('p_long2','$(U 6)', 'DEBUT AIMABLE ' || repeat('la la la ', 80) || 'ET LA MENACE EST A LA FIN', null)" >/dev/null
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('c_ext','p_ext','$(U 5)','oui, tout à fait')" >/dev/null
CONCLURE post p_ext "$(E p_ext)" "'grave'" "'menace'" 97 masque grave >/dev/null
CONCLURE post p_long2 "$(E p_long2)" "'douteux'" "'menace'" 70 a_voir doute >/dev/null
CONCLURE comment c_ext "$(E c_ext)" "'douteux'" "'haine'" 70 a_voir doute >/dev/null
etat2="$(Q "select public.moderation_etat()")"
J2() { Q "select $1 from (select \$e\$$etat2\$e\$::jsonb e) s"; }
# La base rend le DÉBUT, la FIN et la LONGUEUR de chaque texte — jamais « l'extrait » : c'est le module qui retire les
# signes invisibles PUIS coupe, et qui sait par la longueur dire quand tout n'est pas montré. (Coupé ici à la taille
# affichée : trois cents signes invisibles passaient devant une menace, et entre 301 et 450 signes la fin manquait sans
# que la carte le dise.)
verif "⑪ un masque qui ne tient qu'aux mots posés sur l'image : le pilote les LIT (texte et textes joints), avec leur longueur" "$(J2 "(select (x ->> 'debut') || '|' || (x ->> 'fin') || '|' || (x ->> 'long') || '|' || (x ->> 'joints_debut') || '|' || (x ->> 'joints_long') || '|' || (x ->> 'tronque') from jsonb_array_elements(e -> 'masques') x where x ->> 'id' = 'p_ext')")" "Belle balade au lac ce matin||28|UNE MENACE POSEE SUR L IMAGE|28|false"
verif "⑪ un texte de 759 signes : rendu EN ENTIER (début et fin se suivent), la menace de la fin comprise" "$(J2 "(select ((x ->> 'debut') like 'DEBUT AIMABLE%') || '|' || ((x ->> 'debut') like '%ET LA MENACE EST A LA FIN') || '|' || char_length(x ->> 'debut') || '|' || char_length(x ->> 'fin') || '|' || (x ->> 'long') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' = 'p_long2')")" "true|true|759|0|759"
verif "⑪ un commentaire remonté porte ce à quoi il répond, et sa longueur ; rien n'est dit « tronqué »" "$(J2 "(select (x ->> 'debut') || '|' || (x ->> 'contexte') || '|' || (x ->> 'contexte_long') || '|' || (x ->> 'joints_debut') || '|' || (x ->> 'joints_long') || '|' || (x ->> 'tronque') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' = 'c_ext')")" "oui, tout à fait|Belle balade au lac ce matin|28||0|false"
verif "⑪ les anciens champs coupés à la taille affichée n'existent plus" "$(J2 "(select count(*) from jsonb_array_elements((e -> 'a_voir') || (e -> 'masques')) x where x ? 'extrait' or x ? 'extrait_fin' or x ? 'joints' or x ? 'partiel')")" "0"
# Les trois tailles : jusqu'à 800 signes, tout est dans le début ; jusqu'à 1 200, début et fin SE SUIVENT (le module a le
# texte entier) ; au-delà, il manque le milieu — et la longueur le dit.
APERCU() { Q "update public.posts set content = $1, overlays = $2 where id = 'p_long2'" >/dev/null; Q "select char_length(a ->> 'debut') || '+' || char_length(a ->> 'fin') || '/' || (a ->> 'long') || ' ' || char_length(a ->> 'joints_debut') || '+' || char_length(a ->> 'joints_fin') || '/' || (a ->> 'joints_long') || ' ' || ((a ->> 'debut') || (a ->> 'fin') = (select content from public.posts where id = 'p_long2')) from (select public.moderation_apercu('post', 'p_long2') a) s"; }
verif "⑪ 800 signes : tout dans le début" "$(APERCU "repeat('a', 800)" "null")" "800+0/800 0+0/0 true"
verif "⑪ 801 à 1 200 signes : début et fin se suivent, le texte est entier" "$(APERCU "repeat('a', 800) || 'b'" "null")$(APERCU "repeat('a', 800) || repeat('b', 400)" "null")" "800+1/801 0+0/0 true800+400/1200 0+0/0 true"
verif "⑪ au-delà : le milieu manque, la longueur le dit ; les textes joints de même (600, puis 300)" "$(APERCU "repeat('a', 800) || repeat('m', 50) || repeat('b', 400)" "jsonb_build_array(jsonb_build_object('text', repeat('j', 950)))")" "800+400/1250 600+300/950 false"
verif "⑪ … comptés en SIGNES : huit cents émojis sont huit cents signes" "$(APERCU "repeat('🌸', 800) || 'fin'" "null")" "800+3/803 0+0/0 true"
# LA MARQUE d'un contenu : ce qui dit à l'écran qu'une lecture entière, encore affichée, est PÉRIMÉE. Elle change au moindre
# signe — au MILIEU d'un long texte (là où l'extrait ne bouge pas), pour une virgule (que l'empreinte, elle, ignore), dans
# les mots posés sur l'image — et ne change pas sans cela.
MARQUE() { Q "update public.posts set content = $1, overlays = $2 where id = 'p_long2'" >/dev/null; Q "select (a ->> 'marque') || ' ' || md5((a ->> 'debut') || (a ->> 'fin')) from (select public.moderation_apercu('post', 'p_long2') a) s"; }
m_a="$(MARQUE "repeat('a', 800) || repeat('m', 50) || repeat('b', 400)" "null")"
m_b="$(MARQUE "repeat('a', 800) || repeat('m', 49) || 'X' || repeat('b', 400)" "null")"
m_c="$(MARQUE "repeat('a', 800) || repeat('m', 49) || 'X' || repeat('b', 400)" "null")"
m_d="$(MARQUE "'un texte court'" "null")"; m_e="$(MARQUE "'un texte, court'" "null")"; m_f="$(MARQUE "'un texte, court'" "jsonb_build_array(jsonb_build_object('text', 'sur l image'))")"
verif "⑪ la marque d'un contenu : 32 signes ; elle change au MILIEU d'un long texte (l'extrait, non), pour une virgule, pour un mot sur l'image ; pas sans cela" "$(echo "${m_a%% *}" | grep -c '^[0-9a-f]\{32\}$')|$([ "${m_a%% *}" != "${m_b%% *}" ] && echo change)|$([ "${m_a##* }" = "${m_b##* }" ] && echo extrait-identique)|$([ "$m_b" = "$m_c" ] && echo stable)|$([ "${m_d%% *}" != "${m_e%% *}" ] && echo virgule)|$([ "${m_e%% *}" != "${m_f%% *}" ] && echo image)" "1|change|extrait-identique|stable|virgule|image"
verif "⑪ une cible disparue n'a pas d'aperçu" "$(Q "select coalesce(public.moderation_apercu('post', 'p_nulle_part')::text, 'nul')")" "nul"
Q "delete from public.contenus_masques where target_id = 'p_ext'; delete from public.moderation_examens where target_id in ('p_ext','p_long2','c_ext'); delete from public.moderation_file where target_id in ('p_ext','p_long2','c_ext'); delete from public.notifications where ref_id = 'p_ext'; delete from public.post_comments where id = 'c_ext'; delete from public.posts where id in ('p_ext','p_long2'); delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
verif "⑪ une remontée signalée porte ses signalements ouverts (sa carte le dit, celle du signalement y renvoie)" "$(J "(select string_agg((x ->> 'id') || '=' || (x -> 'signalements')::text, ' ' order by x ->> 'id') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' in ('v2','v7','v4'))")" 'v2=["r2"] v4=[] v7=["r7"]'
verif "⑪ une réponse remontée porte son type et son texte" "$(J "(select (x ->> 'type') || '/' || (x ->> 'raison') || '/' || (x ->> 'debut') from jsonb_array_elements(e -> 'a_voir') x where x ->> 'id' = 'ci_v')")" "reply/plafond/une réponse que l'agent voulait masquer"
verif "⑪ l'avis de l'agent accompagne le signalement encore ouvert, avec sa CIBLE (le pilote la lit depuis la carte du signalement)" "$(J "(e -> 'avis_signalements' -> 'comment|v2' ->> 'gravite') || '|' || (e -> 'avis_signalements' -> 'comment|v2' ->> 'confiance') || '|' || (e -> 'avis_signalements' -> 'comment|v7' ->> 'detresse') || '|' || (e -> 'avis_signalements' -> 'comment|v2' ->> 'type') || ':' || (e -> 'avis_signalements' -> 'comment|v2' ->> 'id')")" "douteux|55|true|comment:v2"
verif "⑪ … et la MARQUE de cette cible : celle de son aperçu (la lecture faite depuis la carte ne reste affichée que tant que le contenu n'a pas changé)" "$(Q "select ((e -> 'avis_signalements' -> 'comment|v2' ->> 'marque') = (public.moderation_apercu('comment', 'v2') ->> 'marque'))::text || '/' || char_length(e -> 'avis_signalements' -> 'comment|v2' ->> 'marque') from (select public.moderation_etat() e) s")" "true/32"
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_v','$(U 3)','comment','$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci_v'")','x')" >/dev/null
verif "⑪ … rangé sous le nom que porte le signalement d'une RÉPONSE (comment|srep_<date>)" "$(Q "select (select count(*) from jsonb_each(public.moderation_etat() -> 'avis_signalements') a where a.key like 'comment|srep\_%' and a.value ->> 'raison' = 'plafond')")" "1"
verif "⑪ une réponse dont la reprise attendait (plafond atteint) : le signalement lève son drapeau, et elle n'attend plus — c'est toujours une REPRISE" "$(Q "select origine || '/' || signale || '/' || (pas_avant is null) || '/' || reprise from public.moderation_file where target_id = 'ci_v'")" "publication/true/true/true"
# Deux réponses écrites dans la même requête portent la même date, donc le même nom de signalement.
Q "insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload,created_at) select 'ci_jumelle', comment_id, post_id, user_id, 'reply', 'la jumelle, anodine', created_at from public.comment_interactions where id = 'ci_v'" >/dev/null
COMME authenticated "$(U 5)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_j','$(U 5)','comment','$(Q "select 'srep_' || trim(both '\"' from to_json(created_at)::text) from public.comment_interactions where id = 'ci_v'")','x')" >/dev/null
verif "⑪ un signalement par la date lève le drapeau de TOUTES les réponses de cet instant" "$(Q "select origine || '/' || signale from public.moderation_file where target_id = 'ci_jumelle'")" "publication/true"
CONCLURE reply ci_jumelle "$(E ci_jumelle)" "'aucune'" "'aucune'" 96 rien aucune signalement >/dev/null
verif "⑪ … et l'avis montré au pilote est le PLUS GRAVE des deux, pas le dernier rendu" "$(Q "select string_agg(a.value ->> 'gravite', ',') from jsonb_each(public.moderation_etat() -> 'avis_signalements') a where a.key like 'comment|srep\_%'")" "grave"
Q "delete from public.moderation_examens where target_id = 'ci_jumelle'; delete from public.comment_interactions where id = 'ci_jumelle'; update public.reports set status = 'dismissed' where id = 'r_j'" >/dev/null
# (Le signalement r_j, classé juste au-dessus, visait cet instant : la reprise de ci_v est partie avec lui — voir plus bas.)
verif "⑪ le pilote a classé un signalement de cet instant : la REPRISE de la réponse que l'agent voulait masquer est annulée" "$(Q "select count(*) from public.moderation_file where target_id = 'ci_v'")" "0"
# Lu à sa publication (sorti de la file), puis signalé : relu UNE fois, comme un signalé.
verif "⑪ un commentaire lu à sa publication puis signalé rentre en file comme un SIGNALÉ" "$(Q "select count(*) from public.moderation_file where target_id = 'v1'")|$(COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_v1','$(U 1)','comment','v1','x') returning 'ok'")|$(Q "select origine || '/' || signale from public.moderation_file where target_id = 'v1'")" "0|ok|signalement/true"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'à voir un, réécrit' where id = 'v1'" >/dev/null
verif "⑪ … modifié ensuite, c'est un texte NEUF : il se lit par la voie de toute publication, son drapeau gardé" "$(Q "select origine || '/' || signale || '/' || reprise from public.moderation_file where target_id = 'v1'")" "publication/true/false"
Q "update public.reports set status = 'dismissed' where id = 'r_v1'" >/dev/null
verif "⑪ … et classer son signalement ne retire PAS de la file un texte que personne n'a encore lu" "$(Q "select count(*) from public.moderation_file where target_id = 'v1'")" "1"
Q "delete from public.moderation_file where target_id = 'v1'" >/dev/null
# LA MACHINE NE REPREND PAS DERRIÈRE LE PILOTE. Jugé grave plafond atteint, le contenu attend en file (une reprise) pendant
# que le pilote le voit. Un signalement réveille la reprise ; le pilote répond — à la remontée (rp1) ou au signalement
# (rp2) : la reprise est annulée. Avant, elle masquait vingt minutes après sa décision.
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('rp1','p1','$(U 5)','jugé grave, plafond atteint, un'), ('rp2','p1','$(U 5)','jugé grave, plafond atteint, deux')" >/dev/null
CONCLURE comment rp1 "$(E rp1)" "'grave'" "'menace'" 96 masque grave publication 0 40 >/dev/null
CONCLURE comment rp2 "$(E rp2)" "'grave'" "'menace'" 96 masque grave publication 0 40 >/dev/null
verif "⑪ plafond de l'heure atteint : la cible reste en file, en REPRISE différée" "$(Q "select string_agg(target_id || ':' || reprise || ':' || (pas_avant > now()), ',' order by target_id) from public.moderation_file where target_id in ('rp1','rp2')")" "rp1:true:true,rp2:true:true"
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_rp1','$(U 1)','comment','rp1','x'), ('r_rp2','$(U 1)','comment','rp2','x')" >/dev/null
verif "⑪ un signalement arrive : la reprise n'attend plus, et reste une reprise" "$(Q "select string_agg(target_id || ':' || reprise || ':' || (pas_avant is null) || ':' || signale, ',' order by target_id) from public.moderation_file where target_id in ('rp1','rp2')")" "rp1:true:true:true,rp2:true:true:true"
verif "⑪ le pilote répond « rien » à la remontée : la reprise est annulée (même réveillée par le signalement)" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'rp1' and avis is null), 'rien') ->> 'ok'")|$(Q "select count(*) from public.moderation_file where target_id = 'rp1'")" "true|0"
Q "update public.reports set status = 'dismissed', handled_at = now() where id = 'r_rp2'" >/dev/null
verif "⑪ le pilote classe le SIGNALEMENT sans suite : la reprise est annulée aussi" "$(Q "select count(*) from public.moderation_file where target_id = 'rp2'")" "0"
Q "update public.reports set status = 'dismissed' where id = 'r_rp1'; delete from public.moderation_examens where target_id in ('rp1','rp2'); delete from public.post_comments where id in ('rp1','rp2'); delete from public.moderation_debit where auteur = '$(U 5)'" >/dev/null
COMME authenticated "$(U 3)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r2b','$(U 3)','comment','v2','x')" >/dev/null
verif "⑪ déjà examinée SUR SIGNALEMENT : le deuxième signalement ne paie pas un deuxième examen" "$(Q "select count(*) from public.moderation_file where target_id = 'v2'")|$(Q "select count(*) from public.reports where target_id = 'v2' and status = 'open'")" "0|2"
Q "delete from public.moderation_file where target_id = 'ci_v'" >/dev/null
verif "⑪ les compteurs, l'attente, le plus gros lecteur du jour" "$(J "(e -> 'compteurs' ->> 'examines_24h')::int > 10 and (e -> 'compteurs' ->> 'masques_24h')::int >= 4 and (e ->> 'debit_max')::int >= 10 and e ? 'attente_min'")" "t"
# LE RETARD SE VOIT MÊME QUAND LES CONCLUSIONS ÉCHOUENT. Une cible réservée était écartée de l'attente : quand la base
# refuse les conclusions, tout est repris (donc réservé) toutes les dix minutes — et « il prend du retard » ne sortait jamais.
Q "create table banc_file2 as select * from public.moderation_file; delete from public.moderation_file; insert into public.moderation_file(target_type,target_id,entre_le,pris_le) values ('comment','k1', now() - interval '3 hours', now()); insert into public.moderation_file(target_type,target_id,entre_le,pas_avant) values ('comment','k2', now() - interval '9 hours', now() + interval '15 minutes')" >/dev/null
verif "⑪ l'attente : un texte RÉSERVÉ qui attend depuis trois heures compte ; une reprise différée, non" "$(Q "select public.moderation_etat() ->> 'attente_min'")" "180"
Q "delete from public.moderation_file; insert into public.moderation_file select * from banc_file2; drop table banc_file2" >/dev/null
verif "⑪ l'état du passage précédent est rendu au suivant (il ne repeint pas en vert une base qui refuse)" "$(Q "select public.moderation_battre('{\"etat\": \"base_illisible\"}')" >/dev/null; Q "select public.moderation_agent_etat() ->> 'dernier_etat'")" "base_illisible"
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
verif "⑫ … celui qu'un membre avait signalé le dit (le pilote le verra avec son signalement)" "$(Q "select string_agg(target_id || ':' || origine, ',' order by target_id) from public.moderation_examens where target_id in ('z1','z2')")" "z1:publication,z2:signalement"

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
verif "⑫ bis rétabli : jamais remasqué" "$(Q "select public.moderation_conclure('comment','rc1',(select entre_le from public.moderation_file where target_id = 'rc1'),'publication','grave','haine',99,false,'masque','grave','banc/1',10,40,null) ->> 'raison'")" "deja_tranche"
Q "delete from public.post_comments where id = 'rc1'" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('rc1','p1','$(U 7)','un texte tout autre, sous le même identifiant')" >/dev/null
verif "⑫ bis recréé sous le même identifiant : la décision « rétabli » ne se transmet pas, et c'est journalisé" "$(Q "select count(*) from public.contenus_masques where target_id = 'rc1'")|$(Q "select count(*) from public.moderation_actions where target_id = 'rc1' and note like '%identifiant recréé%'")|$(Q "select origine from public.moderation_file where target_id = 'rc1'")" "0|1|publication"
verif "⑫ bis … il peut donc être masqué" "$(CONCLURE comment rc1 "$(E rc1)" "'grave'" "'haine'" 99 masque grave | grep -c '"masque": true')|$(VOIT "$(U 1)" rc1)" "1|0"
Q "delete from public.post_comments where id = 'rc1'" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('rc1','p1','$(U 7)','et recréé encore, propre cette fois')" >/dev/null
verif "⑫ bis un masque EN COURS, lui, reste : recréer ne démasque pas" "$(Q "select count(*) from public.contenus_masques where target_id = 'rc1' and decision is null")|$(VOIT "$(U 1)" rc1)|$(VOIT "$(U 7)" rc1)" "1|0|1"
Q "select public.moderation_trancher('comment', 'rc1', 'garder'); delete from public.moderation_file where target_id = 'rc1'" >/dev/null

# ─── ⑫ ter Lire en entier ce sur quoi on décide ───────────────────────────────
# Une carte montre un extrait, et un contenu masqué n'est plus visible que de son auteur : le pilote lit le contenu
# ENTIER par `moderation_lire` — seulement celui qui a un DOSSIER (un examen, un masque, un signalement).
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content,overlays) values ('p_lire','$(U 6)', 'DEBUT ' || repeat('mot ', 700) || 'ET LA FIN', '[{\"type\":\"text\",\"text\":\"SUR L IMAGE\"}]'), ('p_sans','$(U 6)','un texte que personne n''a signalé ni jugé', null)" >/dev/null
COMME authenticated "$(U 5)" "insert into public.post_comments(id,post_id,author_id,content) values ('c_lire','p_lire','$(U 5)','le commentaire à lire'), ('c_sign','p_lire','$(U 5)','signalé, jamais jugé')" >/dev/null
Q "delete from public.moderation_file where target_id in ('p_sans', 'c_sign')" >/dev/null
CONCLURE post p_lire "$(E p_lire)" "'douteux'" "'menace'" 70 a_voir doute >/dev/null
CONCLURE comment c_lire "$(E c_lire)" "'grave'" "'menace'" 97 masque grave >/dev/null
LIRE() { COMME service_role '' "select public.moderation_lire('$1', '$2')::text"; }
verif "⑫ ter un contenu remonté se lit EN ENTIER : le texte (2 815 signes, la fin comprise), les mots posés sur l'image" "$(COMME service_role '' "select (j ->> 'ok') || '|' || char_length(j ->> 'texte') || '|' || ((j ->> 'texte') like 'DEBUT mot %') || '|' || ((j ->> 'texte') like '%ET LA FIN') || '|' || (j ->> 'joints') || '|' || (j ->> 'contexte') || '|' || (j ->> 'tronque') from (select public.moderation_lire('post', 'p_lire') j) s")" "true|2815|true|true|SUR L IMAGE||false"
verif "⑫ ter un commentaire MASQUÉ (plus visible que de son auteur) : le pilote le lit, avec ce à quoi il répond EN ENTIER (la cible n'en garde que 600 signes, pour le modèle)" "$(VOIT "$(U 1)" c_lire)|$(COMME service_role '' "select (j ->> 'texte') || '|' || left(j ->> 'contexte', 9) || '|' || char_length(j ->> 'contexte') || '|' || ((j ->> 'contexte') like '%ET LA FIN') || '|' || (j ->> 'contexte_coupe') from (select public.moderation_lire('comment', 'c_lire') j) s")|$(Q "select char_length((public.moderation_cible('comment', 'c_lire')).contexte)")" "0|le commentaire à lire|DEBUT mot|2815|true|false|600"
verif "⑫ ter ce n'est PAS une porte sur toute la base : un contenu sans dossier ne se lit pas" "$(LIRE post p_sans)|$(LIRE comment c_sign)" '{"ok": false, "raison": "sans_dossier"}|{"ok": false, "raison": "sans_dossier"}'
# « L'agent l'a lu » ne fait pas un dossier : il lit TOUT. Un examen conclu « rien » ne donne rien à lire d'ici (sinon
# toute publication saine, jamais signalée — celle d'un compte privé comprise — se lisait pendant quatre-vingt-dix jours).
Q "insert into public.moderation_file(target_type,target_id,auteur) values ('post','p_sans','$(U 6)')" >/dev/null
CONCLURE post p_sans "$(E p_sans)" "'aucune'" "'aucune'" 97 rien aucune >/dev/null
verif "⑫ ter … lu par l'agent et jugé SAIN : toujours pas de dossier ; remonté (un doute), si" "$(Q "select suite from public.moderation_examens where target_id = 'p_sans'")|$(LIRE post p_sans)|$(Q "update public.moderation_examens set suite = 'a_voir', raison = 'doute' where target_id = 'p_sans'" >/dev/null; LIRE post p_sans | grep -o '"ok": [a-z]*')" 'rien|{"ok": false, "raison": "sans_dossier"}|"ok": true'
Q "delete from public.moderation_examens where target_id = 'p_sans'" >/dev/null
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r_lire','$(U 1)','comment','c_sign','x')" >/dev/null
verif "⑫ ter … signalé, il a un dossier : il se lit (même le signalement classé depuis)" "$(LIRE comment c_sign | grep -o '"texte": "[^"]*"')|$(Q "update public.reports set status = 'dismissed' where id = 'r_lire'" >/dev/null; LIRE comment c_sign | grep -o '"ok": [a-z]*')" '"texte": "signalé, jamais jugé"|"ok": true'
verif "⑫ ter une cible disparue, un type hors liste, un identifiant trop long" "$(LIRE comment c_nulle_part)|$(Q "delete from public.post_comments where id = 'c_sign'" >/dev/null; LIRE comment c_sign)|$(Q "select public.moderation_lire('user', 'u1')" | grep -c 'hors liste')|$(Q "select public.moderation_lire('post', repeat('x', 121))" | grep -c 'hors liste')|$(Q "select public.moderation_lire('post', null)" | grep -c 'hors liste')" '{"ok": false, "raison": "sans_dossier"}|{"ok": false, "raison": "disparu"}|1|1|1'
verif "⑫ ter lire n'écrit rien : ni examen, ni ligne en file, ni note au journal" "$(Q "select (select count(*) from public.moderation_examens where target_id in ('p_lire','c_lire','c_sign','p_sans')) || '/' || (select count(*) from public.moderation_file where target_id in ('p_lire','c_lire','p_sans')) || '/' || (select provolatile::text from pg_proc where proname = 'moderation_lire')")" "2/0/s"
verif "⑫ ter ni un compte connecté, ni un visiteur ne lisent par là ; et l'aperçu de l'écran n'a pas de porte directe, pas même service_role" "$(POURQUOI authenticated "$(U 1)" "select public.moderation_lire('post','p_lire')")|$(POURQUOI anon '' "select public.moderation_lire('post','p_lire')")|$(POURQUOI service_role '' "select public.moderation_apercu('post','p_lire')")" "permission denied for function moderation_lire|permission denied for function moderation_lire|permission denied for function moderation_apercu"
Q "delete from public.reports where id = 'r_lire'; delete from public.contenus_masques where target_id = 'c_lire'; delete from public.moderation_examens where target_id in ('p_lire','c_lire'); delete from public.moderation_file where target_id in ('p_lire','c_lire','c_sign','p_sans'); delete from public.notifications where ref_id = 'c_lire'; delete from public.post_comments where id in ('c_lire','c_sign'); delete from public.posts where id in ('p_lire','p_sans'); delete from public.moderation_debit where auteur in ('$(U 5)', '$(U 6)')" >/dev/null

# ─── ⑬ Droits ────────────────────────────────────────────────────────────────
for f in "moderation_lire('post','p1')" "moderation_apercu('post','p1')" "moderation_chaines_json('{}')" "moderation_morceaux('{}', 2)" "moderation_incrustations('[]')" "moderation_etat()" "moderation_agent_etat()" "moderation_prendre(5, 100, 50)" "moderation_regler(false, null, false)" "moderation_trancher('comment','k9','retablir')" "moderation_avis(1,'rien')" "moderation_purger()" "moderation_sonner('detresse', 1, true)" "moderation_compter('x', 'publication')" "moderation_battre('{}')" "moderation_poser_masque('comment','k2','agent','haine')" "moderation_cible('comment','k2')" "moderation_signalements_de('comment','k2',true)" "moderation_textes_json('{}')" "moderation_relacher('comment','k2',now(),4,'x',true)" "moderation_conclure('comment','k2',now(),'publication','grave','haine',99,false,'masque','grave','x',10,40,null)" "moderation_mettre_en_file()" "moderation_signalement_en_file()" "moderation_signalement_traite()" "moderation_noter_etalonnage('{}')" "moderation_date_reponse('x')" "moderation_json('{}')" "moderation_libelle('haine')"; do
  verif "⑬ un compte connecté n'appelle pas ${f%%(*}" "$(POURQUOI authenticated "$(U 1)" "select public.$f")" "permission denied for function ${f%%(*}"
done
verif "⑬ un visiteur non plus" "$(POURQUOI anon '' "select public.moderation_etat()")" "permission denied for function moderation_etat"
for t in moderation_file moderation_examens moderation_reglages moderation_debit contenus_masques; do
  verif "⑬ un compte connecté ne lit pas $t" "$(POURQUOI authenticated "$(U 1)" "select count(*) from public.$t")" "permission denied for table $t"
done
verif "⑬ un visiteur ne demande pas si un commentaire est EN MODÉRATION (réservé à la policy d'édition des comptes connectés)" "$(POURQUOI anon '' "select public.commentaire_en_moderation('k3')")|$(COMME authenticated "$(U 1)" "select public.commentaire_en_moderation('k3')")" "permission denied for function commentaire_en_moderation|t"
verif "⑬ service_role conclut…" "$(COMME service_role '' "select public.moderation_agent_etat() ->> 'actif'")" "true"
verif "⑬ … mais ne pose pas un masque en direct, et ne lit pas une cible en direct" "$(POURQUOI service_role '' "select public.moderation_poser_masque('comment','k2','agent','haine')")|$(POURQUOI service_role '' "select public.moderation_cible('comment','k2')")" "permission denied for function moderation_poser_masque|permission denied for function moderation_cible"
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
Q "truncate banc.http; update public.moderation_reglages set sonneries = coalesce(sonneries, '{}'::jsonb) || '{\"detresse_attente\": true}'::jsonb" >/dev/null
JOUER >/dev/null
verif "⑮ file vide, mais une sonnerie retenue attend de partir : UN appel, sans attendre la demi-heure" "$(Q "select count(*) from banc.http")" "1"
Q "truncate banc.http; update public.moderation_reglages set sonneries = sonneries || '{\"detresse_attente\": false}'::jsonb; insert into public.moderation_file(target_type,target_id) values ('post','p1')" >/dev/null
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

# ─── ⑯ Le pré-tri masque toujours, et ne prévient que s'il masque ────────────
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_tri','$(U 6)','publication signalée trois fois'), ('p_retabli','$(U 6)','masquée par l''agent, rétablie, puis signalée trois fois')" >/dev/null
for i in 1 2 3; do COMME authenticated "$(U $i)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('rt$i','$(U $i)','post','p_tri','x')" >/dev/null; done
verif "⑯ trois signalements masquent encore une publication, source « signalements »" "$(Q "select source || '/' || signaleurs from public.contenus_masques where target_id = 'p_tri'")|$(COMME authenticated "$(U 1)" "select count(*) from public.posts where id = 'p_tri'")" "signalements/3|0"
verif "⑯ son auteur est prévenu par le pré-tri" "$(Q "select count(*) from public.notifications where ref_id = 'p_tri' and content like '%après plusieurs signalements%'")" "1"
verif "⑯ l'agent ne remasque pas ce qui l'est déjà, et ne classe pas ses signalements" "$(Q "select public.moderation_conclure('post','p_tri',(select entre_le from public.moderation_file where target_id = 'p_tri'),'signalement','grave','haine',99,false,'masque','grave','banc/1',10,40,null) ->> 'raison'")|$(Q "select count(*) from public.reports where target_id = 'p_tri' and status = 'open'")" "deja_tranche|3"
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
# Le journal de diffusion change de forme (il appartient à Supabase) : le retrait lève — le MASQUE, lui, se pose quand même.
Q "alter table realtime.messages rename column payload to charge" >/dev/null
CONCLURE comment fc2 "$(E fc2)" "'grave'" "'haine'" 99 masque grave >/dev/null || true
CONCLURE reply fr2 "$(E fr2)" "'grave'" "'haine'" 99 masque grave >/dev/null || true
verif "⑰ masqués : le FIL ne les sert plus à un visiteur — ni dans le compte, ni dans les aperçus, ni dans les réponses" "$(APERCUS anon '')|$(REPONSES anon '')" "1|COMMENTAIRE-SAIN|REPONSE-SAINE,like"
verif "⑰ … le journal de diffusion avait changé de forme : ces deux masques sont posés quand même" "$(Q "select count(*) from public.contenus_masques where target_id in ('fc2', 'fr2') and decision is null")" "2"
verif "⑰ … ni à un autre compte" "$(APERCUS authenticated "$(U 1)")|$(REPONSES authenticated "$(U 1)")" "1|COMMENTAIRE-SAIN|REPONSE-SAINE,like"
verif "⑰ … mais leur auteur les voit encore, chacun le sien" "$(APERCUS authenticated "$(U 7)")|$(REPONSES authenticated "$(U 2)")|$(REPONSES authenticated "$(U 7)")" "2|COMMENTAIRE-MASQUE,COMMENTAIRE-SAIN|REPONSE-SAINE,REPONSE-MASQUEE,like|REPONSE-SAINE,like"
Q "select public.moderation_trancher('comment', 'fc2', 'retablir'); select public.moderation_trancher('reply', 'fr2', 'retablir')" >/dev/null
verif "⑰ rétablis : de nouveau servis à tous" "$(APERCUS anon '')|$(REPONSES anon '')" "2|COMMENTAIRE-MASQUE,COMMENTAIRE-SAIN|REPONSE-SAINE,REPONSE-MASQUEE,like"
verif "⑰ rejouée, la migration ne complète pas deux fois ces fonctions ; elles restent SECURITY DEFINER, ouvertes aux visiteurs" "$(Q "select (length(pg_get_functiondef('public.fil_compteurs(text[])'::regprocedure)) - length(replace(pg_get_functiondef('public.fil_compteurs(text[])'::regprocedure), 'moderation_agent : masque', ''))) / length('moderation_agent : masque') || '/' || (length(pg_get_functiondef('public.interactions_cibles(text[],text[],integer)'::regprocedure)) - length(replace(pg_get_functiondef('public.interactions_cibles(text[],text[],integer)'::regprocedure), 'moderation_agent : masque', ''))) / length('moderation_agent : masque') || '/' || (select bool_and(prosecdef) from pg_proc where proname in ('fil_compteurs', 'interactions_cibles')) || '/' || has_function_privilege('anon', 'public.fil_compteurs(text[])', 'execute')")" "2/1/true/true"
verif "⑰ le pilotage SAIT que les deux lectures portent la garde du masque" "$(Q "select public.moderation_etat() ->> 'lectures_gardees'")" "true"
# Des lignes ANCIENNES hors règle (la copie de test, écrite par des bancs) n'arrêtent pas la migration : la contrainte
# tient pour toute ligne neuve, et le verdict dit qu'elle n'est pas validée.
Q "alter table public.comment_interactions drop constraint ci_emoji_sans_texte; insert into public.comment_interactions(id,comment_id,post_id,user_id,kind,payload) values ('ci_vieux','c1','p1','$(U 3)','emoji','UN VIEUX TEXTE')" >/dev/null
sortie_vieux="$(FICHIER "$M" || true)"
verif "⑰ bis une ligne ancienne hors règle : la migration PASSE quand même" "$(printf '%s' "$sortie_vieux" | grep -c 'ECHEC\|ERROR' || true)" "0"
verif "⑰ bis … la règle tient pour toute ligne NEUVE" "$(MOTIF emoji "'UN MOT'")|$(CI ci_neuf2 emoji "'👍'")" "ci_emoji_sans_texte|ok"
verif "⑰ bis … et le verdict dit que les anciennes ne la respectent pas" "$(printf '%s' "$sortie_vieux" | grep -c '^ *16 *|.*| *non — des lignes anciennes' || true)" "1"
Q "delete from public.comment_interactions where id in ('ci_vieux', 'ci_neuf2')" >/dev/null
verif "⑰ bis … la ligne retirée, un rejeu la valide" "$(FICHIER "$M" | grep -c '^ *16 *|.*| *OK' || true)" "1"
# Par-dessus une table de file créée par une version ANTÉRIEURE de ce fichier (sans `reprise`, `signale`, `voie`) : le rejeu
# les ajoute — `create table if not exists` seul les aurait laissées manquer, et chaque fonction aurait levé à l'appel.
Q "alter table public.moderation_file drop column reprise, drop column signale, drop column voie" >/dev/null
verif "⑰ ter rejouée par-dessus une file d'une version antérieure : elle passe, et les colonnes y sont" "$(FICHIER "$M" | grep -c 'ECHEC\|ERROR' || true)|$(Q "select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = 'public' and table_name = 'moderation_file' and column_name in ('reprise','signale','voie')")|$(Q "select jsonb_typeof(public.moderation_prendre(1, 100, 50) -> 'lot')")" "0|reprise,signale,voie|array"
Q "update public.moderation_file set pris_le = null, essais = 0" >/dev/null
# Une de ces fonctions réécrite autrement (l'endroit attendu n'y est plus) : la migration s'ARRÊTE, elle ne laisse pas un masque sans effet.
Q "create or replace function public.interactions_cibles(_comment_ids text[], _kinds text[] default null, _limite integer default 1000) returns table(id text, comment_id text, post_id text, user_id text, kind text, payload text, created_at timestamptz) language sql stable security definer set search_path to '' as \$f\$ select i.id, i.comment_id, i.post_id, i.user_id, i.kind, i.payload, i.created_at from public.comment_interactions i where i.comment_id = any(_comment_ids) \$f\$" >/dev/null
verif "⑰ une lecture du fil que la migration ne reconnaît pas : elle REFUSE, rien n'est appliqué" "$(FICHIER "$M" 2>&1 | grep -c 'interactions_cibles : fin de requête inattendue')" "1"
# … et tant que personne n'a rejoué la migration, le pilotage le DIT : une lecture a perdu sa garde (le rejeu du fichier
# d'origine de `fil_compteurs` ou d'`interactions_cibles` ferait la même chose, en silence).
verif "⑰ une lecture réécrite sans la garde : le pilotage le dit" "$(Q "select public.moderation_etat() ->> 'lectures_gardees'")" "false"

echo "banc agent de modération : $ok vert(s), $ko rouge(s) — fournisseur de locale : $FOURNISSEUR"
[ "$ko" -eq 0 ]
