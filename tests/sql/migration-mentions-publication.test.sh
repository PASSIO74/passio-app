#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migration_mentions_publication_2026-12-12.sql
#
# Sur un PostgreSQL JETABLE, avec les définitions de PRODUCTION lues le
# 2026-12-12 (fixture vérifiée par empreinte : `notifier_mentions`,
# `is_blocked_with`, `post_masque`, `activite_de_partage` et le déclencheur
# d'origine des notifications, `activite_masquee_pour_moi`,
# `activite_privee_fermee_pour_moi`, `organise_activite`, `vient_a_activite`,
# `participation_validee` et `rencontres_prive.bloque`) :
#   ⓪ AVANT : le genre 'publication' est refusé (« genre inconnu », 22023)
#   ① la migration s'applique (9 OK), se rejoue, écrit l'empreinte attendue
#   ② une publication de Ben qui nomme Léa, Marc et Kevin : Léa et Marc sont
#      prévenus (origine serveur, texte dérivé, référence = la publication) ;
#      Kevin (bloqué) et Nina (non nommée) ne le sont pas, sans que rien le dise
#   ③ rejeu, correction : personne n'est prévenu deux fois, rien ne remonte ;
#      une correction qui ajoute un nom ne prévient que lui
#   ④ 'commentaire' et 'message' : inchangés
#   ⑤ compte PRIVÉ : seul l'abonné accepté est prévenu (pas la demande en attente)
#   ⑥ activité PRIVÉE (portée ou partagée) : l'organisatrice prévient ses
#      inscrits et invités ; redevenue publique, tous les nommés ; une activité
#      que l'AUTEUR ne lit pas ne prévient personne ; un blocage entre un tiers
#      et l'organisation d'une activité publique ne change rien (pas de sonde)
#   ⑥ bis SONDE PAR UN MEMBRE : une invitée qui ne vient pas ne prévient que
#      l'organisation — elle ne distingue pas un invité, une inscription en
#      attente et un inconnu ; venue et validée, elle prévient les participants
#      validés (et eux seuls) ; l'organisatrice prévient invités et inscrits
#   ⑦ publication masquée, repartage : personne
#   ⑧ refus : publication d'un autre, publication ancienne (sauf corrigée à
#      l'instant), sans session, plus de 20 comptes, rôle anon
#   ⑨ MUTATIONS (6) : une règle retirée → le VERDICT seul dit ECHEC sur sa ligne,
#      le défaut se mesure, la garde refuse d'écraser l'état muté ; la
#      définition de la migration remise, le défaut disparaît
#   ⑩ RETOUR ARRIÈRE (gardé) : rend la définition de production à l'octet,
#      'publication' redevient inconnu ; refuse un état qu'il ne connaît pas ;
#      la migration se réapplique
#   ⑪ GARDE : une définition inconnue en place → la migration refuse de partir
#      et ne change rien
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$RACINE/migrations/migration_mentions_publication_2026-12-12.sql"
FONCTIONS="$RACINE/tests/sql/fixtures/mentions-publication-prod-2026-12-12.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$MIG" "$FONCTIONS"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done

PORT=$(( 6700 + RANDOM % 120 ))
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

DB=mentions_publication
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q()  { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
# ⚠️ `set local role` et sa requête DOIVENT partir dans le MÊME appel (ADR-012).
EN() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2 commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
ANON() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -c "begin; set local role anon; $1 commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
APPLIQUER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
APPLIQUER_TEXTE() { printf '%s\n' "$1" | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 2>&1; }
# Le VERDICT seul de la migration (sans rien réécrire), pour les mutations qui le visent.
VERDICT_SEUL() {
  { echo "begin;"; sed -n '/^-- ── VERDICT /,/^do \$verdict\$$/p' "$MIG" | sed '$d';
    echo "select n || ':' || verdict from _verdict_mentions_publication order by n; rollback;"; } \
  | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q 2>&1 | grep -E '^[0-9]+:' | tr '\n' ' ' | sed 's/ $//'; }
EMPREINTE() { Q "select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'public.notifier_mentions(text,text,text[])'::regprocedure"; }
# La définition qu'écrit la migration, seule ; celle de production (fixture), seule.
DEFINITION_MIGRATION() { sed -n '/^create or replace function public.notifier_mentions(/,/^end \$function\$;$/p' "$MIG"; }
DEFINITION_PROD() { sed -n '/^CREATE OR REPLACE FUNCTION public.notifier_mentions(/,/^end \$function\$;$/p' "$FONCTIONS"; }
# Appelle notifier_mentions en tant que $1 ; rend `notifiees`, ou le code d'erreur.
MENTIONNER() {
  local r
  r="$(EN "$1" "select (public.notifier_mentions('$2', '$3', array[$4]::text[]))->>'notifiees';")"
  if printf '%s' "$r" | grep -q "ERROR"; then
    printf '%s' "$r" | grep -oE "genre inconnu|session requise|au plus 20 mentions|aucune publication récente|aucun commentaire récent|aucun message récent|permission denied" | head -1
  else
    printf '%s' "$r" | tail -1
  fi
}
recus() { Q "select coalesce(string_agg(user_id, ',' order by user_id), '-') from public.notifications where kind = 'mention' and ref_id = '$1';"; }

BEN=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa     # l'auteur, compte public
LEA=11111111-1111-4111-8111-111111111111     # « Léa Vulliet »
MARC=22222222-2222-4222-8222-222222222222    # « Marc »
KEVIN=33333333-3333-4333-8333-333333333333   # « Kevin », bloqué par Ben
NINA=44444444-4444-4444-8444-444444444444    # « Nina », jamais nommée dans la publication
PAUL=55555555-5555-4555-8555-555555555555    # « Paul », compte PRIVÉ (Léa abonnée acceptée, Marc en attente)
OLGA=66666666-6666-4666-8666-666666666666    # « Olga », organisatrice de l'activité privée evt_secret
ZOE=77777777-7777-4777-8777-777777777777     # « Zoé », invitée de evt_secret (puis venue et validée)
BOB=88888888-8888-4888-8888-888888888888     # « Bob », invité de evt_secret
CARL=99999999-9999-4999-8999-999999999999    # « Carl », inscrit à evt_secret, en attente de validation
DORA=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb    # « Dora », inscrite à evt_secret, validée
EVE=cccccccc-cccc-4ccc-8ccc-cccccccccccc     # « Eve », étrangère à evt_secret

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }

# ── SOCLE ───────────────────────────────────────────────────────────────────
psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $fn$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.profiles (id text primary key, username text, is_private boolean default false);
create table public.posts (id text primary key, author_id text, content text, created_at timestamp default now(),
  edited_at timestamptz, event_id text, shared_data text, shared_from_post_id text);
create table public.post_comments (id text primary key, post_id text, author_id text, content text, created_at timestamp default now());
create table public.conversations (id text primary key, is_group boolean default false, group_name text);
create table public.conv_members (conv_id text, user_id text, primary key (conv_id, user_id));
create table public.conv_messages (id text primary key, conv_id text, from_id text, content text, created_at timestamp default now());
create table public.blocks (blocker_id text, blocked_id text, primary key (blocker_id, blocked_id));
create table public.follows (follower_id text, following_id text, status text, primary key (follower_id, following_id));
create table public.contenus_masques (target_type text not null, target_id text not null, decision text, primary key (target_type, target_id));
create table public.events (id text primary key, author_id text, organizer_id text, co_organizers jsonb, visibilite text,
  status text default 'active');
create table public.event_invites (event_id text, user_id text, primary key (event_id, user_id));
create table public.event_attendees (event_id text, user_id text, rsvp text default 'going', primary key (event_id, user_id));
-- Les participations VALIDÉES par l'organisation (lues par `vient_a_activite` et `participation_validee`).
create schema rencontres_prive;
create table rencontres_prive.accords (event_id text not null, user_id text not null, primary key (event_id, user_id));
create table public.notifications (id text primary key, user_id text, kind text, from_id text, ref_id text, content text,
  seen boolean default false, created_at timestamp default now(), origine text, push_le timestamptz);
SQL
# Définitions de PRODUCTION (fixture) : check_function_bodies = off, comme pg_dump.
{ echo "set check_function_bodies = off;"; cat "$FONCTIONS"; } | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null
# Droits et déclencheur de PRODUCTION (mesurés le 2026-12-12).
Q "revoke all on function public.notifier_mentions(text, text, text[]) from public;
   grant execute on function public.notifier_mentions(text, text, text[]) to authenticated, service_role;
   create trigger trg_notifications_origine before insert on public.notifications for each row execute function public.notifications_origine();" >/dev/null

# ── DONNÉES ─────────────────────────────────────────────────────────────────
Q "insert into public.profiles values ('$BEN', 'Ben - fondateur', false), ('$LEA', 'Léa Vulliet', false), ('$MARC', 'Marc', false),
     ('$KEVIN', 'Kevin', false), ('$NINA', 'Nina', false), ('$PAUL', 'Paul', true),
     ('$OLGA', 'Olga', false), ('$ZOE', 'Zoé', false), ('$BOB', 'Bob', false), ('$CARL', 'Carl', false),
     ('$DORA', 'Dora', false), ('$EVE', 'Eve', false);
   insert into public.events (id, author_id, organizer_id, co_organizers, visibilite) values ('evt_secret', '$OLGA', '$OLGA', '[]', 'privee');
   insert into public.event_invites values ('evt_secret', '$ZOE'), ('evt_secret', '$BOB');
   insert into public.event_attendees (event_id, user_id, rsvp) values ('evt_secret', '$CARL', 'going'), ('evt_secret', '$DORA', 'going');
   insert into rencontres_prive.accords values ('evt_secret', '$DORA');
   insert into public.blocks values ('$BEN', '$KEVIN');
   insert into public.follows values ('$LEA', '$PAUL', 'accepted'), ('$MARC', '$PAUL', 'pending');
   insert into public.events values ('evt_prive', '$BEN', '$BEN', null, 'privee'),
     ('evt_paul', '$PAUL', '$PAUL', null, 'privee'), ('evt_paul2', '$PAUL', '$PAUL', null, 'privee'),
     ('evt_public', '$PAUL', '$PAUL', null, 'publique');
   insert into public.event_attendees values ('evt_prive', '$LEA'), ('evt_paul', '$LEA'), ('evt_paul2', '$LEA');
   insert into public.blocks values ('$PAUL', '$NINA');
   insert into public.posts (id, author_id, content, created_at, event_id, shared_data, shared_from_post_id) values
     ('p1', '$BEN', 'Merci @Léa Vulliet, @Marc et @Kevin pour cette sortie !', now(), null, null, null),
     ('p_autrui', '$MARC', 'Coucou @Léa Vulliet', now(), null, null, null),
     ('p_vieux', '$BEN', 'Souvenir avec @Léa Vulliet', now() - interval '2 days', null, null, null),
     ('p_paul', '$PAUL', 'Avec @Léa Vulliet et @Marc', now(), null, null, null),
     ('p_evt', '$BEN', 'Super soirée @Léa Vulliet @Marc', now(), 'evt_prive', null, null),
     ('p_part', '$BEN', 'On y va ? @Léa Vulliet @Marc', now(), null, '{\"kind\":\"event\",\"id\":\"evt_prive\",\"title\":\"Soirée\"}', null),
     ('p_masque', '$BEN', 'Hey @Léa Vulliet', now(), null, null, null),
     ('p_rep', '$BEN', '@Léa Vulliet regarde', now(), null, null, 'p_autrui'),
     ('p_corr', '$BEN', 'Belle balade', now(), null, null, null),
     ('p_sonde', '$BEN', 'Coucou @Léa Vulliet et @Marc', now(), 'evt_paul', null, null),
     ('p_sonde_part', '$BEN', 'Coucou @Léa Vulliet et @Marc', now(), null, '{\"kind\":\"event\",\"id\":\"evt_paul\",\"title\":\"Secret\"}', null),
     ('p_pub_bloc', '$BEN', 'Avec @Nina et @Léa Vulliet', now(), 'evt_public', null, null),
     ('p_pub_bloc2', '$BEN', 'Et encore @Nina', now(), 'evt_public', null, null),
     ('p_merci_paul', '$BEN', 'Merci @Paul pour l''invitation', now(), 'evt_paul', null, null),
     ('p_sonde3', '$BEN', 'Coucou @Paul', now(), 'evt_paul2', null, null),
     ('z0', '$ZOE', 'Ce soir avec @Bob @Carl @Dora @Eve et @Olga', now(), 'evt_secret', null, null),
     ('z1', '$ZOE', 'Ce soir avec @Bob @Carl @Dora @Eve et @Olga', now(), 'evt_secret', null, null),
     ('z2', '$ZOE', 'Ce soir avec @Bob @Carl @Dora @Eve et @Olga', now(), 'evt_secret', null, null),
     ('z3', '$ZOE', 'Bienvenue @Carl', now(), 'evt_secret', null, null),
     ('z_m5', '$ZOE', 'Tu viens @Bob ?', now(), 'evt_secret', null, null),
     ('o1', '$OLGA', 'Merci @Zoé @Bob @Carl @Dora et @Eve', now(), 'evt_secret', null, null);
   insert into public.contenus_masques values ('post', 'p_masque', null);
   insert into public.conversations values ('c1', false, null);
   insert into public.conv_members values ('c1', '$BEN'), ('c1', '$MARC');" >/dev/null

echo "── ⓪ AVANT : la définition de production ───────────────────────────────"
verifier "fixture = production : notifier_mentions (empreinte)" "e25e1d910ffc058ebeb19aa7a69330f6" "$(EMPREINTE)"
verifier "fixture = production : is_blocked_with, post_masque, activite_de_partage, activite_masquee_pour_moi, activite_privee_fermee_pour_moi, notifications_origine, organise_activite, vient_a_activite, participation_validee (empreintes)" \
  "25b7ca8e81031951cb241316f7cfdd64|be243eac44c940255ffe18e77c37162f|d170b6d880e77cc5882d43c491240a3d|02a2d18279a547ca6fee389b57ffdf35|da1c6bec324db6ea577f463505e630e1|883171b001c35710c95436285b376e1d|144cba40ebaa14f326ca8193530840b6|0b469ca7a65b756b61ddb5f5ff2c295d|40a45085b3af82a9f5aae9155e8ef6dc" \
  "$(Q "select string_agg(md5(replace(prosrc, chr(13), '')), '|' order by array_position(array['is_blocked_with','post_masque','activite_de_partage','activite_masquee_pour_moi','activite_privee_fermee_pour_moi','notifications_origine','organise_activite','vient_a_activite','participation_validee'], proname::text))
        from pg_proc where pronamespace = 'public'::regnamespace and proname in ('is_blocked_with','post_masque','activite_de_partage','activite_masquee_pour_moi','activite_privee_fermee_pour_moi','notifications_origine','organise_activite','vient_a_activite','participation_validee');")"
verifier "fixture = production : rencontres_prive.bloque (empreinte)" "52e65ee14d31883c87ed21c525dca0ba" \
  "$(Q "select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = 'rencontres_prive.bloque(text,text)'::regprocedure;")"
verifier "le genre 'publication' est inconnu" "genre inconnu" "$(MENTIONNER $BEN publication p1 "'$LEA'")"

echo "── ① la migration s'applique, se rejoue ───────────────────────────────"
sortie="$(APPLIQUER "$MIG")" || { echo "$sortie"; echo "❌ la migration a échoué"; exit 1; }
verifier "9 contrôles OK au verdict" "9" "$(printf '%s\n' "$sortie" | grep -c '| OK$' || true)"
verifier "aucun ECHEC au verdict" "0" "$(printf '%s\n' "$sortie" | grep -c 'ECHEC' || true)"
sortie2="$(APPLIQUER "$MIG")" || { echo "$sortie2"; echo "❌ le rejeu a échoué"; exit 1; }
verifier "rejeu : 9 contrôles OK" "9" "$(printf '%s\n' "$sortie2" | grep -c '| OK$' || true)"
verifier "empreinte écrite = celle que la migration (et son retour) attendent" "69168e831f75180e1621703f67dda8a8" "$(EMPREINTE)"
verifier "droits : authenticated oui, anon non, PUBLIC non" "true|false|false" \
  "$(Q "select has_function_privilege('authenticated', 'public.notifier_mentions(text,text,text[])', 'EXECUTE') || '|'
        || has_function_privilege('anon', 'public.notifier_mentions(text,text,text[])', 'EXECUTE') || '|'
        || exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.notifier_mentions(text,text,text[])'::regprocedure and a.grantee = 0);")"

echo "── ② une publication qui nomme ────────────────────────────────────────"
verifier "Ben → Léa, Marc, Kevin, Nina : 2 prévenus" "2" "$(MENTIONNER $BEN publication p1 "'$LEA','$MARC','$KEVIN','$NINA'")"
verifier "… Léa et Marc ; ni Kevin (bloqué) ni Nina (non nommée)" "$LEA,$MARC" "$(recus p1)"
verifier "la ligne : genre, émetteur, origine, texte dérivé" "mention|$BEN|serveur|Ben - fondateur t'a mentionné dans une publication|false" \
  "$(Q "select kind || '|' || from_id || '|' || origine || '|' || content || '|' || seen from public.notifications where ref_id = 'p1' and user_id = '$LEA';")"
verifier "la réponse demande/prévient : un compte, jamais la liste" '{"demandees": 1, "notifiees": 0}' \
  "$(EN $BEN "select public.notifier_mentions('publication', 'p1', array['$NINA']::text[]);")"

echo "── ③ rejeu, correction : une seule fois ────────────────────────────────"
Q "update public.notifications set seen = true, created_at = now() - interval '1 hour' where ref_id = 'p1' and user_id = '$LEA';" >/dev/null
verifier "rejeu de la même annonce : personne" "0" "$(MENTIONNER $BEN publication p1 "'$LEA','$MARC'")"
verifier "… la notification de Léa ne remonte pas (lue, une heure)" "true|true" \
  "$(Q "select seen || '|' || (created_at < now() - interval '50 minutes') from public.notifications where ref_id = 'p1' and user_id = '$LEA';")"
verifier "… et n'est pas doublée" "1" "$(Q "select count(*) from public.notifications where ref_id = 'p1' and user_id = '$LEA';")"
Q "update public.posts set content = 'Belle balade avec @Nina', edited_at = now() where id = 'p_corr';" >/dev/null
verifier "une correction qui ajoute Nina : Nina seule" "1" "$(MENTIONNER $BEN publication p_corr "'$NINA'")"
verifier "… sa notification pointe la publication corrigée" "$NINA" "$(recus p_corr)"

echo "── ④ 'commentaire' et 'message' : inchangés ───────────────────────────"
Q "insert into public.post_comments values ('com1', 'p1', '$BEN', '@Nina regarde ça', now());
   insert into public.conv_messages values ('m1', 'c1', '$BEN', 'Salut @Marc', now());" >/dev/null
verifier "commentaire : Nina prévenue" "1" "$(MENTIONNER $BEN commentaire p1 "'$NINA'")"
verifier "… « dans un commentaire »" "Ben - fondateur t'a mentionné dans un commentaire" \
  "$(Q "select content from public.notifications where ref_id = 'p1' and user_id = '$NINA';")"
verifier "commentaire non nommant : personne" "0" "$(MENTIONNER $BEN commentaire p1 "'$LEA'")"
verifier "message : Marc (membre) prévenu, Léa (hors conversation) non" "1" "$(MENTIONNER $BEN message c1 "'$MARC','$LEA'")"
verifier "commentaire : une nouvelle annonce remonte toujours (règle d'avant)" "1" "$(MENTIONNER $BEN commentaire p1 "'$NINA'")"

echo "── ⑤ compte PRIVÉ ─────────────────────────────────────────────────────"
verifier "Paul (privé) → Léa (abonnée acceptée), Marc (demande en attente) : 1" "1" "$(MENTIONNER $PAUL publication p_paul "'$LEA','$MARC'")"
verifier "… Léa seule" "$LEA" "$(recus p_paul)"
Q "update public.follows set status = 'accepted' where follower_id = '$MARC' and following_id = '$PAUL';" >/dev/null
verifier "la demande de Marc acceptée : il est prévenu à son tour" "1" "$(MENTIONNER $PAUL publication p_paul "'$LEA','$MARC'")"
Q "update public.follows set status = 'pending' where follower_id = '$MARC' and following_id = '$PAUL';" >/dev/null

echo "── ⑥ activité PRIVÉE ───────────────────────────────────────────────────"
verifier "publication portant l'activité privée : Léa (inscrite) seule" "1" "$(MENTIONNER $BEN publication p_evt "'$LEA','$MARC'")"
verifier "… Léa" "$LEA" "$(recus p_evt)"
verifier "activité privée PARTAGÉE (shared_data) : Léa seule" "1" "$(MENTIONNER $BEN publication p_part "'$LEA','$MARC'")"
Q "insert into public.event_invites values ('evt_prive', '$MARC');" >/dev/null
verifier "Marc invité : il est prévenu" "1" "$(MENTIONNER $BEN publication p_evt "'$MARC'")"
Q "delete from public.event_invites where event_id = 'evt_prive'; update public.events set visibilite = 'publique' where id = 'evt_prive';
   insert into public.posts (id, author_id, content, event_id) values ('p_evt2', '$BEN', 'Encore @Léa Vulliet et @Marc', 'evt_prive');" >/dev/null
verifier "activité redevenue publique : les deux" "2" "$(MENTIONNER $BEN publication p_evt2 "'$LEA','$MARC'")"
Q "update public.events set visibilite = 'privee' where id = 'evt_prive';" >/dev/null
verifier "SONDE : Ben n'est pas de l'activité privée de Paul — personne n'est prévenu" "0" "$(MENTIONNER $BEN publication p_sonde "'$LEA','$MARC'")"
verifier "SONDE par shared_data : personne non plus" "0" "$(MENTIONNER $BEN publication p_sonde_part "'$LEA'")"
verifier "… et la réponse ne distingue pas l'inscrite (Léa) du non-inscrit (Marc)" "0|0" \
  "$(MENTIONNER $BEN publication p_sonde "'$LEA'")|$(MENTIONNER $BEN publication p_sonde "'$MARC'")"
Q "insert into public.event_invites values ('evt_paul', '$BEN');" >/dev/null
verifier "Ben invité, sans venir : il ne voit pas les inscrits — Léa (inscrite) n'est pas prévenue, Marc non plus" "0" "$(MENTIONNER $BEN publication p_sonde "'$LEA','$MARC'")"
verifier "… l'organisation, qu'il lit sur l'activité : Paul est prévenu" "1" "$(MENTIONNER $BEN publication p_merci_paul "'$PAUL'")"
verifier "activité publique dont l'organisateur a bloqué Nina : Nina prévenue comme Léa (le blocage d'un tiers n'est pas une sonde)" "2" "$(MENTIONNER $BEN publication p_pub_bloc "'$NINA','$LEA'")"
verifier "… Léa et Nina" "$LEA,$NINA" "$(recus p_pub_bloc)"

echo "── ⑥ bis SONDE PAR UN MEMBRE ───────────────────────────────────────────"
verifier "Zoé, invitée qui ne vient pas : Bob (invité), Carl (en attente), Eve (étrangère) — la même réponse" "0|0|0" \
  "$(MENTIONNER $ZOE publication z0 "'$BOB'")|$(MENTIONNER $ZOE publication z0 "'$CARL'")|$(MENTIONNER $ZOE publication z0 "'$EVE'")"
verifier "… et Dora (validée) non plus : elle ne voit pas la liste des participants" "0" "$(MENTIONNER $ZOE publication z0 "'$DORA'")"
verifier "… l'organisatrice, elle, est prévenue" "1" "$(MENTIONNER $ZOE publication z1 "'$BOB','$CARL','$DORA','$EVE','$OLGA'")"
verifier "… Olga seule" "$OLGA" "$(recus z1)"
Q "insert into public.event_attendees (event_id, user_id, rsvp) values ('evt_secret', '$ZOE', 'going');
   insert into rencontres_prive.accords values ('evt_secret', '$ZOE');" >/dev/null
verifier "Zoé venue et validée : Dora (validée) et Olga — ni Carl (en attente), ni Bob (invité), ni Eve" "2" "$(MENTIONNER $ZOE publication z2 "'$BOB','$CARL','$DORA','$EVE','$OLGA'")"
verifier "… Olga et Dora" "$OLGA,$DORA" "$(recus z2)"
Q "insert into rencontres_prive.accords values ('evt_secret', '$CARL');" >/dev/null
verifier "Carl validé à son tour : il est prévenu" "1" "$(MENTIONNER $ZOE publication z3 "'$CARL'")"
verifier "Olga (organisatrice) : invités et inscrits — Zoé, Bob, Carl, Dora ; pas Eve" "4" "$(MENTIONNER $OLGA publication o1 "'$ZOE','$BOB','$CARL','$DORA','$EVE'")"
verifier "… les quatre" "$ZOE,$BOB,$CARL,$DORA" "$(recus o1)"

echo "── ⑦ masquée, repartage : personne ─────────────────────────────────────"
verifier "publication masquée par la modération : 0" "0" "$(MENTIONNER $BEN publication p_masque "'$LEA'")"
verifier "repartage : 0" "0" "$(MENTIONNER $BEN publication p_rep "'$LEA'")"
verifier "… aucune ligne" "-|-" "$(recus p_masque)|$(recus p_rep)"

echo "── ⑧ refus ─────────────────────────────────────────────────────────────"
verifier "la publication d'un autre" "aucune publication récente" "$(MENTIONNER $BEN publication p_autrui "'$LEA'")"
verifier "une publication de deux jours" "aucune publication récente" "$(MENTIONNER $BEN publication p_vieux "'$LEA'")"
Q "update public.posts set edited_at = now() where id = 'p_vieux';" >/dev/null
verifier "… corrigée à l'instant : acceptée" "1" "$(MENTIONNER $BEN publication p_vieux "'$LEA'")"
verifier "une référence inconnue" "aucune publication récente" "$(MENTIONNER $BEN publication p_absente "'$LEA'")"
verifier "sans session" "session requise" "$(EN '' "select public.notifier_mentions('publication', 'p1', array['$LEA']::text[]);" | grep -oE "session requise" | head -1)"
verifier "21 comptes" "au plus 20 mentions" "$(MENTIONNER $BEN publication p1 "$(for i in $(seq 1 21); do printf "'%08d-0000-4000-8000-000000000000'," "$i"; done | sed 's/,$//')")"
verifier "rôle anon : pas d'exécution" "permission denied" "$(ANON "select public.notifier_mentions('publication', 'p1', array['$LEA']::text[]);" | grep -oE "permission denied" | head -1)"
verifier "aucune ligne écrite par un refus" "1" "$(Q "select count(*) from public.notifications where ref_id = 'p_vieux';")"

echo "── ⑨ MUTATIONS : une règle retirée ─────────────────────────────────────"
# Une définition mutée n'est ni celle de production ni celle de la migration :
# la GARDE refuse alors de la réécrire (⑪), on remet donc la définition de la
# migration à la main après chaque mesure.
REMETTRE() { APPLIQUER_TEXTE "$(DEFINITION_MIGRATION)" >/dev/null; }
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed '/if exists (select 1 from public.profiles pr where pr.id = moi and pr.is_private)/,/^      end if;$/d')" >/dev/null
verifier "sans la règle du compte privé : le verdict seul dit ECHEC sur ③ et rien d'autre" "1:OK 2:OK 3:ECHEC 4:OK 5:OK 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
Q "insert into public.posts (id, author_id, content) values ('p_paul2', '$PAUL', 'Avec @Marc');" >/dev/null
verifier "… et Marc (demande en attente) serait prévenu" "1" "$(MENTIONNER $PAUL publication p_paul2 "'$MARC'")"
refus="$(APPLIQUER "$MIG" || true)"
verifier "… la migration refuse d'écraser cet état inconnu (garde)" "1" "$(printf '%s\n' "$refus" | grep -c "n'a pas la définition attendue" || true)"
REMETTRE
Q "delete from public.notifications where ref_id = 'p_paul2';" >/dev/null
verifier "la définition de la migration remise : Marc n'est plus prévenu" "0" "$(MENTIONNER $PAUL publication p_paul2 "'$MARC'")"
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed "/if p_genre = 'publication' and exists (select 1 from public.notifications n/,/^    end if;$/d")" >/dev/null
verifier "sans « une seule fois » : le verdict seul dit ECHEC sur ⑤ et rien d'autre" "1:OK 2:OK 3:OK 4:OK 5:ECHEC 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
verifier "… et le rejeu ferait remonter Léa" "1" "$(MENTIONNER $BEN publication p1 "'$LEA'")"
REMETTRE
verifier "remise : plus rien ne remonte" "0" "$(MENTIONNER $BEN publication p1 "'$LEA'")"
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed "s/and position('@' || lower(btrim(p.username)) in lower(coalesce(pub.content, ''))) > 0) then/) then/")" >/dev/null
verifier "sans « la publication nomme » : le verdict seul dit ECHEC sur ② et rien d'autre" "1:OK 2:ECHEC 3:OK 4:OK 5:OK 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
verifier "… et Nina, non nommée, serait prévenue" "1" "$(MENTIONNER $BEN publication p1 "'$NINA'")"
REMETTRE
Q "delete from public.notifications where ref_id = 'p1' and user_id = '$NINA' and content like '%publication';" >/dev/null
verifier "remise : Nina n'est plus prévenue" "0" "$(MENTIONNER $BEN publication p1 "'$NINA'")"
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed -e '/^      or public.activite_masquee_pour_moi(pub.event_id)$/d' -e 's/^      or public.activite_masquee_pour_moi(public.activite_de_partage(pub.shared_data));$/      ;/')" >/dev/null
verifier "sans « activité que l'auteur ne lit pas » : le verdict seul dit ECHEC sur ④ et rien d'autre" "1:OK 2:OK 3:OK 4:ECHEC 5:OK 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
verifier "… et Ben apprendrait qui organise une activité privée qu'il ne lit pas (Paul : 1)" "1" "$(MENTIONNER $BEN publication p_sonde3 "'$PAUL'")"
REMETTRE
Q "delete from public.notifications where ref_id = 'p_sonde3';" >/dev/null
verifier "remise : la sonde ne répond plus" "0" "$(MENTIONNER $BEN publication p_sonde3 "'$PAUL'")"
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed 's/or (public.organise_activite(e.id)$/or (true/')" >/dev/null
verifier "listes lues sans être organisatrice : le verdict seul dit ECHEC sur ③ et rien d'autre" "1:OK 2:OK 3:ECHEC 4:OK 5:OK 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
verifier "… et Zoé apprendrait que Bob est invité (1)" "1" "$(MENTIONNER $ZOE publication z_m5 "'$BOB'")"
REMETTRE
Q "delete from public.notifications where ref_id = 'z_m5';" >/dev/null
verifier "remise : Bob, qu'elle ne voit pas, n'est plus prévenu" "0" "$(MENTIONNER $ZOE publication z_m5 "'$BOB'")"
APPLIQUER_TEXTE "$(DEFINITION_MIGRATION | sed "s/and e.visibilite = 'privee'$/and (e.visibilite = 'privee' or exists (select 1 from public.blocks b where b.blocked_id = cible and b.blocker_id in (e.author_id, e.organizer_id)))/")" >/dev/null
verifier "blocage d'un tiers lu : le verdict seul dit ECHEC sur ③ et rien d'autre" "1:OK 2:OK 3:ECHEC 4:OK 5:OK 6:OK 7:OK 8:OK 9:OK" "$(VERDICT_SEUL)"
verifier "… et la réponse dirait que Paul a bloqué Nina (0)" "0" "$(MENTIONNER $BEN publication p_pub_bloc2 "'$NINA'")"
REMETTRE
verifier "remise : Nina prévenue, rien n'est dit du blocage" "1" "$(MENTIONNER $BEN publication p_pub_bloc2 "'$NINA'")"
verifier "remise : l'empreinte de la migration" "69168e831f75180e1621703f67dda8a8" "$(EMPREINTE)"

echo "── ⑩ RETOUR ARRIÈRE (gardé) ────────────────────────────────────────────"
retour="$(sed -n 's/^--| \{0,1\}//p' "$MIG")"
sortie="$(APPLIQUER_TEXTE "$retour")" || { echo "$sortie"; echo "❌ le retour arrière a échoué"; exit 1; }
verifier "retour : notifier_mentions = production, à l'octet" "e25e1d910ffc058ebeb19aa7a69330f6" "$(EMPREINTE)"
verifier "retour : 'publication' redevient inconnu" "genre inconnu" "$(MENTIONNER $BEN publication p1 "'$LEA'")"
verifier "retour : 'commentaire' fonctionne" "1" "$(MENTIONNER $BEN commentaire p1 "'$NINA'")"
verifier "retour : droits conservés (authenticated oui, anon non)" "true|false" \
  "$(Q "select has_function_privilege('authenticated', 'public.notifier_mentions(text,text,text[])', 'EXECUTE') || '|' || has_function_privilege('anon', 'public.notifier_mentions(text,text,text[])', 'EXECUTE');")"
refus="$(APPLIQUER_TEXTE "$retour" || true)"
verifier "retour rejoué sur un état qu'il n'a pas écrit : refusé" "1" "$(printf '%s\n' "$refus" | grep -c "retour arrière refusé" || true)"
sortie="$(APPLIQUER "$MIG")" || { echo "$sortie"; echo "❌ la réapplication a échoué"; exit 1; }
verifier "la migration se réapplique après le retour" "69168e831f75180e1621703f67dda8a8" "$(EMPREINTE)"

echo "── ⑪ GARDE : une définition inconnue en place ──────────────────────────"
APPLIQUER_TEXTE "$(DEFINITION_PROD | sed 's/-- Un COMPTE, jamais la liste/-- évolution — un COMPTE, jamais la liste/')" >/dev/null
avant="$(EMPREINTE)"
refus="$(APPLIQUER "$MIG" || true)"
verifier "la migration refuse de partir" "1" "$(printf '%s\n' "$refus" | grep -c "n'a pas la définition attendue" || true)"
verifier "… et ne change rien (évolution conservée)" "$avant" "$(EMPREINTE)"

echo
echo "Résultat : $ok OK, $ko KO"
[ "$ko" -eq 0 ]
