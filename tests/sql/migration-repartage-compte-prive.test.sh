#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migration_repartage_compte_prive_2026-12-11.sql
#
# Sur un PostgreSQL JETABLE, avec les définitions de PRODUCTION mesurées le
# 2026-12-11 (fixture vérifiée par empreinte : `publication_masquee_pour_moi`,
# `publication_privee_pour_visiteur`, `post_is_visible` et leurs aides) et les
# policies de lecture de PRODUCTION de `posts`, `post_comments`, `post_likes` :
#   ⓪ AVANT : le repartage par Ben d'une publication du compte PRIVÉ de Paul se
#      lit par Léa (qui ne suit pas Paul) et par un visiteur, légende recopiée
#      comprise ; l'original, lui, leur est déjà fermé
#   ① la migration s'applique (8 OK), se rejoue
#   ② APRÈS : Léa, un visiteur, une demande en attente, un abonné que Paul a
#      bloqué ne lisent plus le repartage, ni ses commentaires, ni ses « j'aime » ;
#      un abonné accepté, Ben (auteur du repartage, même désabonné) et Paul
#      (auteur de l'original) le lisent ; un repartage d'un compte public, une
#      publication ordinaire se lisent comme avant ; un compte qui devient privé
#      après coup ferme ses repartages, et les rouvre en redevenant public ; une
#      demande acceptée ouvre le repartage
#   ②bis LECTURE TECHNIQUE (transaction annulée) : sous pg_read_all_data (soumis
#      à RLS), commentaire et « j'aime » d'une publication publique se lisent
#      pareil avant/après le passage de post_is_visible d'un droit universel à un
#      droit explicite ; sans droit, la lecture échoue ; droits rendus à l'octet
#   ②ter LECTURE TECHNIQUE de post_masque(text) (transaction annulée) : même
#      verdict (ordinaire = faux, masquée = vrai) sous pg_read_all_data avant/après
#      le passage d'un droit PUBLIC à un droit explicite ; rôle sans droit → 42501 ;
#      aucun droit ajouté ailleurs ; droits rétablis et données fictives retirées
#   ③ MUTATIONS : une porte remise à sa définition d'avant → le VERDICT seul dit
#      ECHEC sur sa ligne ; la migration la remplace de nouveau
#   ④ RETOUR ARRIÈRE (gardé) : rend les définitions de production à l'octet
#      (empreintes), le trou revient ; refuse un état qu'il ne connaît pas ; la
#      migration se réapplique
#   ⑤ GARDE : une définition inconnue en place → la migration refuse de partir
#      et ne change rien
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$RACINE/migrations/migration_repartage_compte_prive_2026-12-11.sql"
FONCTIONS="$RACINE/tests/sql/fixtures/repartage-compte-prive-prod-2026-12-11.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$MIG" "$FONCTIONS"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done

PORT=$(( 6500 + RANDOM % 120 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"
  SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"
  SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE"; }
trap nettoyer EXIT

lancer "initdb -D '$BASE/data' -A trust -U postgres" >/dev/null 2>&1
lancer "pg_ctl -D '$BASE/data' -o \"-k $BASE -p $PORT -c listen_addresses=\" -l '$BASE/pg.log' start" >/dev/null 2>&1
demarre=0
for _ in $(seq 1 30); do
  psql -h "$BASE" -p "$PORT" -U postgres -c "select 1" >/dev/null 2>&1 && { demarre=1; break; }
  sleep 0.5
done
if [ "$demarre" -ne 1 ]; then
  echo "❌ le serveur PostgreSQL de test n'a pas démarré — aucun résultat n'est exploitable"
  [ -f "$BASE/pg.log" ] && tail -5 "$BASE/pg.log"
  exit 1
fi

DB=repartage_compte_prive
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q()  { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
# ⚠️ `set local role` et sa requête DOIVENT partir dans le MÊME appel (ADR-012).
EN() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2 commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
ANON() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "begin; set local role anon; $1 commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
APPLIQUER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
APPLIQUER_TEXTE() { printf '%s\n' "$1" | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 2>&1; }
# Le VERDICT seul de la migration (sans rien réécrire), pour les mutations qui le visent.
VERDICT_SEUL() {
  { echo "begin;"; sed -n '/^create temp table _verdict_repartage_compte_prive on commit drop as$/,/^do \$verdict\$$/p' "$MIG" | sed '$d';
    echo "select n || ':' || verdict from _verdict_repartage_compte_prive order by n; rollback;"; } \
  | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q 2>&1 | grep -E '^[0-9]+:' | tr '\n' ' ' | sed 's/ $//'; }
EMPREINTE() { Q "select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.$1(text)'::regprocedure"; }
# Une définition de la fixture de production, seule (pour remettre une porte à son état d'avant).
DEFINITION_PROD() { sed -n "/^CREATE OR REPLACE FUNCTION public.$1(/,/^\$function\$;\$/p" "$FONCTIONS"; }

PAUL=11111111-1111-4111-8111-111111111111    # compte PRIVÉ, auteur de l'original
BEN=22222222-2222-4222-8222-222222222222     # abonné accepté de Paul, republie
LEA=33333333-3333-4333-8333-333333333333     # suit Ben, PAS Paul
MARC=44444444-4444-4444-8444-444444444444    # abonné accepté de Paul
NINA=55555555-5555-4555-8555-555555555555    # demande en attente auprès de Paul
KEVIN=66666666-6666-4666-8666-666666666666   # abonné accepté, mais Paul l'a bloqué
INES=77777777-7777-4777-8777-777777777777    # compte public, republiée par Ben

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }
lit() { EN "$1" "select count(*) from public.posts where id = '$2';"; }

# ── SOCLE ───────────────────────────────────────────────────────────────────
psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $fn$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.profiles (id text primary key, is_private boolean default false);
create table public.follows (follower_id text, following_id text, status text, primary key (follower_id, following_id));
create table public.blocks (blocker_id text, blocked_id text, primary key (blocker_id, blocked_id));
create table public.contenus_masques (target_type text not null, target_id text not null, decision text, primary key (target_type, target_id));
create table public.events (id text primary key, author_id text, organizer_id text, co_organizers jsonb, visibilite text);
create table public.event_invites (event_id text, user_id text, primary key (event_id, user_id));
create table public.event_attendees (event_id text, user_id text, primary key (event_id, user_id));
create table public.posts (id text primary key, author_id text, content text, shared_data text, shared_from_post_id text, event_id text);
create table public.post_comments (id text primary key, post_id text, author_id text, content text);
create table public.post_likes (post_id text, user_id text, primary key (post_id, user_id));
do $$ declare t text; begin
  foreach t in array array['profiles','follows','blocks','contenus_masques','events','event_invites','event_attendees','posts','post_comments','post_likes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;
create policy "Lecture publique" on public.profiles for select using (true);
create policy follows_lecture on public.follows for select using (true);
create policy blocks_select_own on public.blocks for select using (blocker_id = (select auth.uid())::text);
create policy lecture on public.events for select using (true);
SQL
# Définitions de PRODUCTION (fixture) : check_function_bodies = off, comme pg_dump.
{ echo "set check_function_bodies = off;"; cat "$FONCTIONS"; } | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null
# Policies de lecture de PRODUCTION (mesurées le 2026-12-11), à l'expression près.
Q "create policy \"Lecture respectant les comptes prives\" on public.posts for select using (
     (author_id = (select auth.uid())::text)
     or (not exists (select 1 from public.profiles pr where pr.id = posts.author_id and pr.is_private = true))
     or abonne_accepte_non_bloque(author_id));
   create policy \"Masquage apres signalements\" on public.posts as restrictive for select using (
     (author_id = (select auth.uid())::text) or (not post_masque(id)));
   create policy posts_lecture_hors_blocage on public.posts as restrictive for select to authenticated using (
     (author_id = (select auth.uid())::text) or (not publication_masquee_pour_moi(id)));
   create policy posts_privee_lecture_anon on public.posts as restrictive for select to anon using (
     not publication_privee_pour_visiteur(id));
   create policy \"Lecture selon visibilite du post\" on public.post_comments for select using (
     (author_id = (select auth.uid())::text) or post_is_visible(post_id));
   create policy post_comments_select_auteur_publication on public.post_comments for select to authenticated using (
     exists (select 1 from posts p where p.id = post_comments.post_id and p.author_id = (select auth.uid())::text));
   create policy post_comments_privee_lecture_anon on public.post_comments as restrictive for select to anon using (
     not publication_privee_pour_visiteur(post_id));
   create policy \"Lecture selon visibilite du post\" on public.post_likes for select using (
     (user_id = (select auth.uid())::text) or post_is_visible(post_id));
   create policy post_likes_privee_lecture_anon on public.post_likes as restrictive for select to anon using (
     not publication_privee_pour_visiteur(post_id));" >/dev/null

# ── DONNÉES ─────────────────────────────────────────────────────────────────
Q "insert into public.profiles values ('$PAUL', true), ('$BEN', false), ('$LEA', false), ('$MARC', false), ('$NINA', false), ('$KEVIN', false), ('$INES', false);
   insert into public.follows values ('$BEN', '$PAUL', 'accepted'), ('$MARC', '$PAUL', 'accepted'), ('$NINA', '$PAUL', 'pending'),
     ('$KEVIN', '$PAUL', 'accepted'), ('$LEA', '$BEN', 'accepted');
   insert into public.blocks values ('$PAUL', '$KEVIN');
   insert into public.posts (id, author_id, content, shared_data, shared_from_post_id) values
     ('orig_prive', '$PAUL', 'Concert au top', '{\"passio_media\":{\"protocol\":1,\"type\":\"photo\",\"poster\":null}}', null),
     ('rep_prive', '$BEN', 'A partagé une publication de Paul', '{\"id\":\"orig_prive\",\"text\":\"Concert au top\",\"authorName\":\"Paul\"}', 'orig_prive'),
     ('orig_public', '$INES', 'Ma lecture du moment', null, null),
     ('rep_public', '$BEN', 'A partagé une publication de Inès', '{\"id\":\"orig_public\",\"text\":\"Ma lecture du moment\",\"authorName\":\"Inès\"}', 'orig_public'),
     ('post_ben', '$BEN', 'Bonjour', null, null);
   insert into public.post_comments values ('com_rep', 'rep_prive', '$MARC', 'Trop bien');
   insert into public.post_likes values ('rep_prive', '$MARC');" >/dev/null

echo "── ⓪ AVANT : les définitions de production ────────────────────────────"
verifier "fixture = production : publication_masquee_pour_moi (empreinte)" "f38e08ced4130449c721daccf89f6d8c" "$(EMPREINTE publication_masquee_pour_moi)"
verifier "fixture = production : publication_privee_pour_visiteur (empreinte)" "e143fcb3e4a74a6975b0378289dd1d59" "$(EMPREINTE publication_privee_pour_visiteur)"
verifier "fixture = production : post_is_visible (empreinte)" "e11c546d027e91a98519e646244b3085" "$(EMPREINTE post_is_visible)"
verifier "Léa (ne suit pas Paul) ne lit pas l'original" "0" "$(lit $LEA orig_prive)"
verifier "LE TROU : Léa lit le repartage de Ben" "1" "$(lit $LEA rep_prive)"
verifier "LE TROU : … et la légende recopiée de l'original" "1" "$(EN $LEA "select count(*) from public.posts where id = 'rep_prive' and shared_data like '%Concert au top%';")"
verifier "LE TROU : un visiteur lit le repartage" "1" "$(ANON "select count(*) from public.posts where id = 'rep_prive';")"
verifier "LE TROU : Léa lit le commentaire de Marc sous le repartage" "1" "$(EN $LEA "select count(*) from public.post_comments where post_id = 'rep_prive';")"

echo "── ① la migration s'applique, se rejoue ───────────────────────────────"
sortie="$(APPLIQUER "$MIG")" || { echo "$sortie"; echo "❌ la migration a échoué"; exit 1; }
verifier "8 contrôles OK au verdict" "8" "$(printf '%s\n' "$sortie" | grep -c '| OK$' || true)"
verifier "aucun ECHEC au verdict" "0" "$(printf '%s\n' "$sortie" | grep -c 'ECHEC' || true)"
sortie2="$(APPLIQUER "$MIG")" || { echo "$sortie2"; echo "❌ le rejeu a échoué"; exit 1; }
verifier "rejeu : 8 contrôles OK" "8" "$(printf '%s\n' "$sortie2" | grep -c '| OK$' || true)"
verifier "empreinte écrite = celle que la migration attend (connecté)" "425243545b597accb9fa5d25633a4ab9" "$(EMPREINTE publication_masquee_pour_moi)"
verifier "empreinte écrite = celle que la migration attend (visiteur)" "61a08f8c097ceb81c29490a2a26075bf" "$(EMPREINTE publication_privee_pour_visiteur)"
verifier "post_is_visible n'est pas touchée" "e11c546d027e91a98519e646244b3085" "$(EMPREINTE post_is_visible)"

echo "── ② APRÈS ─────────────────────────────────────────────────────────────"
verifier "Léa ne lit plus le repartage" "0" "$(lit $LEA rep_prive)"
verifier "Léa : son fil ne porte que ce qu'elle peut voir" "orig_public,post_ben,rep_public" "$(EN $LEA "select string_agg(id, ',' order by id) from public.posts;")"
verifier "Léa ne lit plus le commentaire sous le repartage" "0" "$(EN $LEA "select count(*) from public.post_comments where post_id = 'rep_prive';")"
verifier "Léa ne lit plus le « j'aime » du repartage" "0" "$(EN $LEA "select count(*) from public.post_likes where post_id = 'rep_prive';")"
verifier "Léa : post_is_visible(repartage) = faux" "f" "$(EN $LEA "select public.post_is_visible('rep_prive');")"
verifier "un visiteur ne lit plus le repartage" "0" "$(ANON "select count(*) from public.posts where id = 'rep_prive';")"
verifier "un visiteur ne lit ni commentaire ni « j'aime » du repartage" "0|0" "$(ANON "select (select count(*) from public.post_comments where post_id = 'rep_prive') || '|' || (select count(*) from public.post_likes where post_id = 'rep_prive');")"
verifier "un visiteur lit le repartage d'un compte public et la publication de Ben" "2" "$(ANON "select count(*) from public.posts where id in ('rep_public', 'post_ben');")"
verifier "Nina (demande en attente) ne lit pas le repartage" "0" "$(lit $NINA rep_prive)"
verifier "Kevin (abonné, mais bloqué par Paul) ne lit pas le repartage" "0" "$(lit $KEVIN rep_prive)"
verifier "Marc (abonné accepté) lit le repartage et l'original" "2" "$(EN $MARC "select count(*) from public.posts where id in ('rep_prive', 'orig_prive');")"
verifier "Marc lit son commentaire et les « j'aime »" "1|1" "$(EN $MARC "select (select count(*) from public.post_comments where post_id = 'rep_prive') || '|' || (select count(*) from public.post_likes where post_id = 'rep_prive');")"
verifier "Marc : post_is_visible(repartage) = vrai" "t" "$(EN $MARC "select public.post_is_visible('rep_prive');")"
verifier "Paul (auteur de l'original) lit le repartage" "1" "$(lit $PAUL rep_prive)"
verifier "Ben (auteur du repartage) le lit" "1" "$(lit $BEN rep_prive)"
verifier "Léa lit toujours le repartage d'un compte public" "1" "$(lit $LEA rep_public)"
Q "update public.profiles set is_private = true where id = '$INES';" >/dev/null
verifier "Inès devient privée : Léa ne lit plus son repartage" "0" "$(lit $LEA rep_public)"
verifier "… ni un visiteur" "0" "$(ANON "select count(*) from public.posts where id = 'rep_public';")"
Q "update public.profiles set is_private = false where id = '$INES';" >/dev/null
verifier "Inès redevient publique : Léa le relit" "1" "$(lit $LEA rep_public)"
Q "delete from public.follows where follower_id = '$BEN' and following_id = '$PAUL';" >/dev/null
verifier "Ben désabonné de Paul : il lit toujours SON repartage" "1" "$(lit $BEN rep_prive)"
verifier "… mais plus l'original" "0" "$(lit $BEN orig_prive)"
Q "insert into public.follows values ('$BEN', '$PAUL', 'accepted');" >/dev/null
Q "update public.follows set status = 'accepted' where follower_id = '$NINA' and following_id = '$PAUL';" >/dev/null
verifier "la demande de Nina est acceptée : elle lit le repartage" "1" "$(lit $NINA rep_prive)"
Q "update public.follows set status = 'pending' where follower_id = '$NINA' and following_id = '$PAUL';" >/dev/null

echo "── ②bis LECTURE TECHNIQUE : pg_read_all_data, droits resserrés (simulation annulée) ──"
# LIMITE : la fixture (production du 2026-12-11) a DÉJÀ retiré l'attribution universelle
# (`revoke all on all functions in schema public from public`). L'état « d'avant » est donc
# reconstitué DANS la transaction annulée, jamais en dehors.
SQLT() { printf '%s\n' "$1" | psql -X -v VERBOSITY=verbose -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 2>&1; }
PIV="'public.post_is_visible(text)'::regprocedure"
ACL_DEPART="$(Q "select coalesce(proacl::text, '∅') from pg_proc where oid = $PIV")"
verifier "départ : ni PUBLIC ni pg_read_all_data n'exécutent post_is_visible" "false|false" "$(Q "select exists (select 1 from pg_proc, aclexplode(proacl) a where oid = $PIV and a.grantee = 0 and a.privilege_type = 'EXECUTE') || '|' || has_function_privilege('pg_read_all_data', $PIV, 'EXECUTE');")"
verifier "pg_read_all_data : ni superutilisateur ni BYPASSRLS" "false|false" "$(Q "select rolsuper || '|' || rolbypassrls from pg_roles where rolname = 'pg_read_all_data';")"
LIRE_TECH="set local role pg_read_all_data;
select 'role:' || current_user || '|' || row_security_active('public.post_comments') || '|' || row_security_active('public.post_likes');
select 'lu:' || (select count(*) from public.post_comments where post_id = 'orig_public') || '|' || (select count(*) from public.post_likes where post_id = 'orig_public') || '|' || (select count(*) from public.post_comments where post_id = 'rep_prive');
reset role;"
sim="$(SQLT "begin;
set local request.jwt.claim.sub = '$LEA';
insert into public.post_comments values ('com_pub', 'orig_public', '$MARC', 'Belle lecture');
insert into public.post_likes values ('orig_public', '$MARC');
grant execute on function public.post_is_visible(text) to public;
$LIRE_TECH
revoke execute on function public.post_is_visible(text) from public;
grant execute on function public.post_is_visible(text) to pg_read_all_data;
select 'acl:' || count(*) filter (where a.grantee = 0) || '|' || count(*) filter (where a.grantee = 'pg_read_all_data'::regrole)
  from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = $PIV and a.privilege_type = 'EXECUTE';
select 'apps:' || has_function_privilege('anon', $PIV, 'EXECUTE') || '|' || has_function_privilege('authenticated', $PIV, 'EXECUTE') || '|' || has_function_privilege('service_role', $PIV, 'EXECUTE');
$LIRE_TECH
rollback;")" || { echo "$sim"; echo "❌ la simulation a échoué (erreur SQL inattendue)"; exit 1; }
verifier "rôle employé = pg_read_all_data, soumis à RLS (deux fois)" "role:pg_read_all_data|true|true role:pg_read_all_data|true|true" "$(printf '%s\n' "$sim" | grep '^role:' | tr '\n' ' ' | sed 's/ $//')"
verifier "avant (attribution universelle) : commentaire public, « j'aime » public lus ; repartage privé filtré pour Léa" "lu:1|1|0" "$(printf '%s\n' "$sim" | grep '^lu:' | sed -n 1p)"
verifier "après (droit explicite seul) : mêmes résultats" "lu:1|1|0" "$(printf '%s\n' "$sim" | grep '^lu:' | sed -n 2p)"
verifier "après : plus de droit PUBLIC, droit de lecture explicite" "acl:0|1" "$(printf '%s\n' "$sim" | grep '^acl:')"
verifier "après : anon, authenticated, service_role exécutent toujours le prédicat" "apps:true|true|true" "$(printf '%s\n' "$sim" | grep '^apps:')"
neg="$(SQLT "begin; set local role pg_read_all_data; set local request.jwt.claim.sub = '$LEA';
select count(*) from public.post_comments where post_id = 'rep_prive'; rollback;")" && rc=0 || rc=$?
verifier "témoin négatif : sans droit sur le prédicat, la lecture ÉCHOUE (pas un résultat vide)" "3|1" "$rc|$(printf '%s\n' "$neg" | grep -Ec '42501: .*[^[:alnum:]_$]post_is_visible([^[:alnum:]_$]|$)' || true)"
verifier "après annulation : droits de post_is_visible identiques au départ" "$ACL_DEPART" "$(Q "select coalesce(proacl::text, '∅') from pg_proc where oid = $PIV")"
verifier "après annulation : données fictives du banc inchangées" "0|0" "$(Q "select (select count(*) from public.post_comments where id = 'com_pub') || '|' || (select count(*) from public.post_likes where post_id = 'orig_public');")"

echo "── ②ter LECTURE TECHNIQUE : post_masque(text), droits resserrés (simulation annulée) ──"
# PORTÉE : on appelle le prédicat DIRECTEMENT. Ce n'est PAS une preuve de lecture de
# `posts` par pg_read_all_data : ses policies PUBLIC appellent aussi
# abonne_accepte_non_bloque(text), qui reste refusée à ce rôle (aucun droit ajouté,
# vérifié ci-dessous). Un refus venant de cet autre prédicat ne compte donc ni pour
# un succès ni pour un échec ici.
# LIMITES du maintien explicite : ① le droit va au rôle PRÉDÉFINI, donc à tout membre
# présent ou futur de pg_read_all_data ; ② post_masque est SECURITY DEFINER : elle
# répond « masquée ? » sur contenus_masques, que ce rôle ne lit pas directement (RLS
# sans policy pour lui, mesuré ci-dessous) — un oracle booléen par identifiant ;
# ③ un DROP puis CREATE de la fonction perd ce droit en silence (CREATE OR REPLACE le
# garde) ; ④ l'appartenance réelle à pg_read_all_data en production n'est pas mesurée ici.
PM="'public.post_masque(text)'::regprocedure"
TIERS=tiers_banc_post_masque
ACL_PM_DEPART="$(Q "select coalesce(proacl::text, '∅') from pg_proc where oid = $PM")"
CM_DEPART="$(Q "select count(*) from public.contenus_masques")"
CONSERVES_PM="select coalesce(string_agg(g, ',' order by g), '∅') from (select a.grantee::regrole::text as g
  from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = $PM and a.privilege_type = 'EXECUTE' and a.grantee <> 0 and a.grantee <> 'pg_read_all_data'::regrole) s"
AUTRES_PRAD="select coalesce(string_agg(f, ',' order by f), '∅') from (select p.oid::regprocedure::text as f
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.oid <> $PM
  and has_function_privilege('pg_read_all_data', p.oid, 'EXECUTE')) s"
ETAT_PM="select count(*) filter (where a.grantee = 0) || '|' || count(*) filter (where a.grantee = 'pg_read_all_data'::regrole)
  from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = $PM and a.privilege_type = 'EXECUTE'"
CONSERVES_DEPART="$(Q "$CONSERVES_PM")"
AUTRES_DEPART="$(Q "$AUTRES_PRAD")"
verifier "contrat : une seule post_masque, (p_id text) → boolean" "1|p_id text|boolean" "$(Q "select count(*) || '|' || min(pg_get_function_identity_arguments(oid)) || '|' || min(prorettype::regtype::text) from pg_proc where proname = 'post_masque' and pronamespace = 'public'::regnamespace;")"
verifier "contrat : SECURITY DEFINER, STABLE, search_path vide" 'true|s|search_path=""' "$(Q "select prosecdef || '|' || provolatile::text || '|' || array_to_string(proconfig, ',') from pg_proc where oid = $PM;")"
verifier "contrat : seule la policy restrictive de posts l'appelle" "1|RESTRICTIVE" "$(Q "select count(*) || '|' || min(permissive) from pg_policies where schemaname = 'public' and tablename = 'posts' and qual like '%post_masque(%';")"
verifier "départ : ni PUBLIC ni pg_read_all_data n'exécutent post_masque ; anon, authenticated, service_role oui" "false|false|true|true|true" "$(Q "select exists (select 1 from pg_proc, aclexplode(proacl) a where oid = $PM and a.grantee = 0 and a.privilege_type = 'EXECUTE') || '|' || has_function_privilege('pg_read_all_data', $PM, 'EXECUTE') || '|' || has_function_privilege('anon', $PM, 'EXECUTE') || '|' || has_function_privilege('authenticated', $PM, 'EXECUTE') || '|' || has_function_privilege('service_role', $PM, 'EXECUTE');")"
verifier "départ : pg_read_all_data n'exécute pas l'autre prédicat de posts (abonne_accepte_non_bloque)" "false" "$(Q "select has_function_privilege('pg_read_all_data', 'public.abonne_accepte_non_bloque(text)'::regprocedure, 'EXECUTE')::text;")"
LIRE_PM="set local role pg_read_all_data;
select 'role:' || current_user;
select 'pm:' || public.post_masque('pm_ordinaire') || '|' || public.post_masque('pm_masquee');
select 'direct:' || row_security_active('public.contenus_masques') || '|' || (select count(*) from public.contenus_masques);
reset role;"
simpm="$(SQLT "begin;
insert into public.posts (id, author_id, content) values ('pm_ordinaire', '$BEN', 'Publication ordinaire'), ('pm_masquee', '$BEN', 'Publication masquée');
insert into public.contenus_masques (target_type, target_id, decision) values ('post', 'pm_masquee', 'masque');
create role $TIERS nologin;
grant execute on function public.post_masque(text) to public;
select 'etat:' || ($ETAT_PM);
$LIRE_PM
revoke execute on function public.post_masque(text) from public;
grant execute on function public.post_masque(text) to pg_read_all_data;
select 'etat:' || ($ETAT_PM);
select 'option:' || bool_or(a.is_grantable) from pg_proc p cross join lateral aclexplode(p.proacl) a
  where p.oid = $PM and a.grantee = 'pg_read_all_data'::regrole and a.privilege_type = 'EXECUTE';
select 'conserves:' || ($CONSERVES_PM);
select 'tiers:' || has_function_privilege('$TIERS', $PM, 'EXECUTE') || '|' || pg_has_role('anon', 'pg_read_all_data', 'MEMBER') || '|' || pg_has_role('authenticated', 'pg_read_all_data', 'MEMBER') || '|' || pg_has_role('service_role', 'pg_read_all_data', 'MEMBER');
select 'autres:' || ($AUTRES_PRAD);
$LIRE_PM
rollback;")" || { echo "$simpm"; echo "❌ la simulation post_masque a échoué (erreur SQL inattendue)"; exit 1; }
verifier "rôle effectif = pg_read_all_data (deux fois)" "role:pg_read_all_data role:pg_read_all_data" "$(printf '%s\n' "$simpm" | grep '^role:' | tr '\n' ' ' | sed 's/ $//')"
verifier "référence reconstituée : droit PUBLIC, pas de droit explicite" "etat:1|0" "$(printf '%s\n' "$simpm" | grep '^etat:' | sed -n 1p)"
verifier "avant (PUBLIC) : ordinaire = faux, masquée = vrai" "pm:false|true" "$(printf '%s\n' "$simpm" | grep '^pm:' | sed -n 1p)"
verifier "après (droit explicite seul) : mêmes identifiants, mêmes verdicts" "pm:false|true" "$(printf '%s\n' "$simpm" | grep '^pm:' | sed -n 2p)"
verifier "après : plus de droit PUBLIC, un droit explicite pour pg_read_all_data" "etat:0|1" "$(printf '%s\n' "$simpm" | grep '^etat:' | sed -n 2p)"
verifier "après : droit sans option de transmission" "option:false" "$(printf '%s\n' "$simpm" | grep '^option:')"
verifier "après : les rôles déjà nommés sont conservés" "conserves:$CONSERVES_DEPART" "$(printf '%s\n' "$simpm" | grep '^conserves:')"
verifier "après : pas d'extension à un tiers, ni aux rôles applicatifs par appartenance" "tiers:false|false|false|false" "$(printf '%s\n' "$simpm" | grep '^tiers:')"
verifier "après : aucun droit ajouté à pg_read_all_data sur les autres fonctions" "autres:$AUTRES_DEPART" "$(printf '%s\n' "$simpm" | grep '^autres:')"
verifier "objection : pg_read_all_data ne lit pas contenus_masques en direct (RLS), avant et après" "direct:true|0 direct:true|0" "$(printf '%s\n' "$simpm" | grep '^direct:' | tr '\n' ' ' | sed 's/ $//')"
negpm1="$(SQLT "begin; set local role pg_read_all_data; select public.post_masque('pm_masquee'); rollback;")" && rc=0 || rc=$?
verifier "témoin négatif (départ, sans l'exception) : 42501 sur post_masque, aucune autre erreur" "3|1|1" "$rc|$(printf '%s\n' "$negpm1" | grep -Ec ':[[:space:]]+[0-9A-Z]{5}:[[:space:]]' || true)|$(printf '%s\n' "$negpm1" | grep -Ec '42501: .*[^[:alnum:]_$]post_masque([^[:alnum:]_$]|$)' || true)"
negpm2="$(SQLT "begin;
grant execute on function public.post_masque(text) to public;
revoke execute on function public.post_masque(text) from public;
grant execute on function public.post_masque(text) to pg_read_all_data;
create role $TIERS nologin;
set local role $TIERS;
select public.post_masque('pm_masquee'); rollback;")" && rc=0 || rc=$?
verifier "témoin négatif (après, rôle tiers) : 42501 sur post_masque, aucune autre erreur" "3|1|1" "$rc|$(printf '%s\n' "$negpm2" | grep -Ec ':[[:space:]]+[0-9A-Z]{5}:[[:space:]]' || true)|$(printf '%s\n' "$negpm2" | grep -Ec '42501: .*[^[:alnum:]_$]post_masque([^[:alnum:]_$]|$)' || true)"
verifier "après annulation : droits de post_masque identiques au départ" "$ACL_PM_DEPART" "$(Q "select coalesce(proacl::text, '∅') from pg_proc where oid = $PM")"
verifier "après annulation : droits de post_is_visible toujours identiques" "$ACL_DEPART" "$(Q "select coalesce(proacl::text, '∅') from pg_proc where oid = $PIV")"
verifier "après annulation : autres fonctions de pg_read_all_data inchangées" "$AUTRES_DEPART" "$(Q "$AUTRES_PRAD")"
verifier "après annulation : publications, masquages fictifs et rôle tiers disparus" "0|$CM_DEPART|0" "$(Q "select (select count(*) from public.posts where id like 'pm\_%') || '|' || (select count(*) from public.contenus_masques) || '|' || (select count(*) from pg_roles where rolname = '$TIERS');")"

echo "── ③ MUTATIONS : une porte remise à sa définition d'avant ──────────────"
APPLIQUER_TEXTE "$(DEFINITION_PROD publication_masquee_pour_moi)" >/dev/null
verifier "connecté d'avant : le verdict seul dit ECHEC sur ① et rien d'autre" "1:ECHEC 2:OK 3:OK 4:OK 5:OK 6:OK 7:OK 8:OK" "$(VERDICT_SEUL)"
verifier "… et le trou revient pour Léa" "1" "$(lit $LEA rep_prive)"
APPLIQUER "$MIG" >/dev/null
verifier "la migration le referme" "0" "$(lit $LEA rep_prive)"
APPLIQUER_TEXTE "$(DEFINITION_PROD publication_privee_pour_visiteur)" >/dev/null
verifier "visiteur d'avant : le verdict seul dit ECHEC sur ④ et rien d'autre" "1:OK 2:OK 3:OK 4:ECHEC 5:OK 6:OK 7:OK 8:OK" "$(VERDICT_SEUL)"
APPLIQUER "$MIG" >/dev/null
verifier "la migration le referme" "0" "$(ANON "select count(*) from public.posts where id = 'rep_prive';")"

echo "── ④ RETOUR ARRIÈRE (gardé) ────────────────────────────────────────────"
retour="$(sed -n 's/^--| \{0,1\}//p' "$MIG")"
sortie="$(APPLIQUER_TEXTE "$retour")" || { echo "$sortie"; echo "❌ le retour arrière a échoué"; exit 1; }
verifier "retour : publication_masquee_pour_moi = production, à l'octet" "f38e08ced4130449c721daccf89f6d8c" "$(EMPREINTE publication_masquee_pour_moi)"
verifier "retour : publication_privee_pour_visiteur = production, à l'octet" "e143fcb3e4a74a6975b0378289dd1d59" "$(EMPREINTE publication_privee_pour_visiteur)"
verifier "retour : le trou est de retour (état d'avant)" "1" "$(lit $LEA rep_prive)"
verifier "retour : droits conservés (anon n'exécute pas la porte connectée)" "false|true" "$(Q "select has_function_privilege('anon', 'public.publication_masquee_pour_moi(text)', 'EXECUTE') || '|' || has_function_privilege('anon', 'public.publication_privee_pour_visiteur(text)', 'EXECUTE');")"
refus="$(APPLIQUER_TEXTE "$retour" || true)"
verifier "retour rejoué sur un état qu'il n'a pas écrit : refusé" "1" "$(printf '%s\n' "$refus" | grep -c "retour arrière refusé" || true)"
sortie="$(APPLIQUER "$MIG")" || { echo "$sortie"; echo "❌ la réapplication a échoué"; exit 1; }
verifier "la migration se réapplique après le retour" "0" "$(lit $LEA rep_prive)"

echo "── ⑤ GARDE : une définition inconnue en place ──────────────────────────"
APPLIQUER_TEXTE "$(DEFINITION_PROD publication_masquee_pour_moi | sed 's/public.is_blocked_with(p.author_id)/public.is_blocked_with(p.author_id) -- évolution/')" >/dev/null
avant="$(EMPREINTE publication_masquee_pour_moi)"
refus="$(APPLIQUER "$MIG" || true)"
verifier "la migration refuse de partir" "1" "$(printf '%s\n' "$refus" | grep -c "n'a pas la définition attendue" || true)"
verifier "… et ne change rien (évolution conservée)" "$avant" "$(EMPREINTE publication_masquee_pour_moi)"
verifier "… la porte visiteur non plus (une transaction)" "61a08f8c097ceb81c29490a2a26075bf" "$(EMPREINTE publication_privee_pour_visiteur)"

echo
echo "Résultat : $ok OK, $ko KO"
[ "$ko" -eq 0 ]
