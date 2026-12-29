#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migration_visibilite_droits_explicites_2026-12-29.sql (et son retour)
#
# Sur un PostgreSQL JETABLE, avec les TROIS définitions de PRODUCTION relevées le
# 2026-12-29 (fixture vérifiée à l'empreinte SHA-256, celle que la migration
# exige) et les 27 policies de production des quatre tables concernées (fixture
# générée du catalogue : nom, commande, PERMISSIVE ou RESTRICTIVE, rôles,
# expressions) — dont les HUIT qui appellent un des trois prédicats. Les aides
# que ces policies et prédicats appellent sont des DOUBLURES au contrat minimal,
# avec les droits d'exécution de production. Données fictives, aucun réseau.
#   ⓪ AVANT : les trois prédicats s'exécutent par droit universel — un rôle
#      quelconque les appelle ; les lectures de référence sont relevées, y compris
#      celle qui ÉCHOUE déjà (`posts` sous pg_read_all_data, sur une autre aide)
#   ① la migration s'applique (5 OK), se rejoue sans rien changer ; son verdict,
#      joué SEUL sur l'état d'avant, dit ECHEC sur quatre lignes (il mesure) ; celui
#      du retour, joué seul sur l'état d'après puis sur un retour à moitié fait, aussi
#   ② APRÈS : visiteur et membre lisent et écrivent exactement comme avant ; la
#      lecture technique (pg_read_all_data, soumise à RLS) aussi, refus compris ;
#      le rôle quelconque est refusé en 42501, sur l'appel direct et par la policy
#   ③ GARDES : définition changée, prédicat devenu SECURITY INVOKER, état à moitié
#      fait, bénéficiaire en plus, droit transmissible, policy inconnue, policy
#      connue rouverte à un autre rôle → la migration REFUSE et ne change rien
#   ④ RETOUR ARRIÈRE : rend les bénéficiaires d'avant, se rejoue ; refuse lui
#      aussi une définition changée et un état à moitié fait ; l'aller se réapplique
# NON ISOLÉ PAR CE BANC (les gardes existent, aucune vérification ne rougit si on
# les retire seules) : « droit donné par un autre rôle que le propriétaire »
# (PostgreSQL ne laisse pas fabriquer cet état sans droit transmissible, que la
# même garde refuse déjà) et les attributs de `pg_read_all_data` (rôle réservé,
# inaltérable).
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$RACINE/migrations/migration_visibilite_droits_explicites_2026-12-29.sql"
RETOUR="$RACINE/migrations/migration_visibilite_droits_explicites_retour_2026-12-29.sql"
FONCTIONS="$RACINE/tests/sql/fixtures/visibilite-droits-prod-2026-12-29.sql"
POLICIES="$RACINE/tests/sql/fixtures/visibilite-droits-policies-prod-2026-12-29.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$MIG" "$RETOUR" "$FONCTIONS" "$POLICIES"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done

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

DB=visibilite_droits
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q()  { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
# ⚠️ `set local role` et sa requête DOIVENT partir dans le MÊME appel (ADR-012).
# Une erreur SQL n'est jamais un résultat vide : elle ressort, avec son code.
# Une erreur ressort avec son CODE et, pour un refus d'exécution, le NOM de la fonction refusée.
SOUS() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v VERBOSITY=verbose -c "begin; set local role $1; set local request.jwt.claim.sub='${3:-}'; $2 commit;" 2>&1 \
          | grep -v -E '^(BEGIN|COMMIT|SET|ROLLBACK|LOCATION:.*|WARNING:.*)$' \
          | sed -E 's/^ERROR:  ([0-9A-Z]{5}): permission denied for function ([a-z_]+).*/ERREUR \1 \2/; s/^ERROR:  ([0-9A-Z]{5}): .*/ERREUR \1/' | tr '\n' ' ' | sed 's/ $//' || true; }
APPLIQUER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -f "$1" 2>&1 || true; }
# Les droits d'exécution des trois prédicats, tels que la base les porte.
DROITS() { Q "select string_agg(p.proname || '=' || coalesce((select string_agg(b.nom, ',' order by b.nom collate \"C\")
                 from (select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end || case when a.is_grantable then '*' else '' end as nom
                         from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee <> p.proowner and a.privilege_type = 'EXECUTE') b), ''), ' ; ' order by p.proname)
               from pg_proc p where p.oid in ('public.comment_target_visible(text)'::regprocedure, 'public.post_is_visible(text)'::regprocedure, 'public.post_masque(text)'::regprocedure)"; }
ACL_BRUTE() { Q "select string_agg(proname || ':' || proacl::text, ' ' order by proname) from pg_proc where proname in ('comment_target_visible','post_is_visible','post_masque') and pronamespace = 'public'::regnamespace"; }
# Le VERDICT seul (sans le bloc qui change les droits), pour prouver qu'il mesure.
VERDICT_SEUL() { { echo "begin; set local search_path = pg_catalog, pg_temp;"; sed -n '/^with f(fonction, lecture) as (values$/,/^commit;$/p' "${1:-$MIG}" | sed '$d'; echo "rollback;"; } \
  | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q 2>&1 | awk -F'|' 'NF==2{print $2}' | tr '\n' ' ' | sed 's/ $//'; }

PAUL=11111111-1111-4111-8111-111111111111    # compte PRIVÉ
INES=77777777-7777-4777-8777-777777777777    # compte public
LEA=33333333-3333-4333-8333-333333333333     # membre, ne suit personne

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }
contient() { if printf '%s' "$3" | grep -q -F -- "$2"; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu (contient) : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }

# ── SOCLE ───────────────────────────────────────────────────────────────────
psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role lecteur_technique nologin in role pg_read_all_data;   -- lit tout, MAIS reste soumis à RLS
create role role_quelconque nologin;                               -- ni nommé, ni lecteur : n'a que PUBLIC
grant usage on schema public to anon, authenticated, service_role, role_quelconque;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $fn$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;
grant usage on schema auth to public;
grant execute on function auth.uid() to public;

create table public.profiles (id text primary key, is_private boolean default false);
create table public.contenus_masques (target_type text not null, target_id text not null, decision text, primary key (target_type, target_id));
create table public.posts (id text primary key, author_id text, content text);
create table public.post_comments (id text primary key, post_id text, author_id text, content text);
create table public.post_likes (post_id text, user_id text, primary key (post_id, user_id));
create table public.comment_likes (comment_id text, user_id text, primary key (comment_id, user_id));
create table public.event_comments (id text primary key, event_id text);
do $$ declare t text; begin
  foreach t in array array['profiles','contenus_masques','posts','post_comments','post_likes','comment_likes','event_comments'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['posts','post_comments','post_likes','comment_likes'] loop
    execute format('grant select on public.%I to anon, authenticated, role_quelconque', t);
  end loop;
end $$;
-- `profiles` se lit par tous, comme en production (la policy de `posts` y regarde `is_private`).
grant select on public.profiles to anon, authenticated, role_quelconque;
create policy "Lecture publique" on public.profiles for select using (true);
grant insert, update on public.post_comments to authenticated;
grant insert on public.post_likes, public.comment_likes to authenticated;

-- Les aides que les prédicats et les policies appellent : des DOUBLURES au contrat
-- minimal (elles ne sont pas l'objet du banc — leurs définitions ont leurs propres
-- bancs), mais avec les DROITS D'EXÉCUTION de production relevés le 2026-12-29 :
-- aucune n'est ouverte à PUBLIC, ni à pg_read_all_data.
create function public.est_identifiant_exemple(text) returns boolean language sql immutable as $fn$ select $1 like 'seed\_%' $fn$;
create function public.abonne_accepte_non_bloque(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.publication_masquee_pour_moi(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.publication_privee_pour_visiteur(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.activite_masquee_pour_moi(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.is_blocked_with(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.post_auteur_bloque(text) returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
create function public.suppression_de_mon_compte() returns boolean language sql stable security definer set search_path = '' as $fn$ select false $fn$;
revoke execute on function public.est_identifiant_exemple(text), public.abonne_accepte_non_bloque(text), public.publication_masquee_pour_moi(text),
  public.publication_privee_pour_visiteur(text), public.activite_masquee_pour_moi(text), public.is_blocked_with(text),
  public.post_auteur_bloque(text), public.suppression_de_mon_compte() from public;
grant execute on function public.abonne_accepte_non_bloque(text), public.publication_privee_pour_visiteur(text), public.suppression_de_mon_compte() to anon, authenticated;
grant execute on function public.publication_masquee_pour_moi(text), public.activite_masquee_pour_moi(text), public.is_blocked_with(text), public.post_auteur_bloque(text) to authenticated;
SQL
# Définitions de PRODUCTION (fixture) : check_function_bodies = off, comme pg_dump.
{ echo "set check_function_bodies = off;"; cat "$FONCTIONS"; } | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 >/dev/null
# Les droits de PRODUCTION d'avant : PUBLIC (défaut) + les trois rôles nommés.
Q "grant execute on function public.comment_target_visible(text), public.post_is_visible(text), public.post_masque(text) to anon, authenticated, service_role" >/dev/null
# Les 27 policies de PRODUCTION des quatre tables (fixture générée du catalogue).
psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$POLICIES" >/dev/null
Q "insert into public.profiles values ('$PAUL', true), ('$INES', false), ('$LEA', false);
   insert into public.posts values ('p_public', '$INES', 'ordinaire'), ('p_prive', '$PAUL', 'compte privé'), ('p_masque', '$INES', 'masquée');
   insert into public.contenus_masques values ('post', 'p_masque', 'masque');
   insert into public.post_comments values ('c_public', 'p_public', '$INES', 'a'), ('c_prive', 'p_prive', '$PAUL', 'b'), ('c_masque', 'p_masque', '$INES', 'c');
   insert into public.post_likes values ('p_public', '$INES'), ('p_prive', '$PAUL'), ('p_masque', '$INES');
   insert into public.comment_likes values ('c_public', '$INES'), ('c_prive', '$PAUL');" >/dev/null

# Les lectures de référence : une chaîne par rôle, comparée avant / après.
LECTURES() { # $1 rôle, $2 identité
  SOUS "$1" "select (select count(*) from public.posts) || '/' || (select count(*) from public.post_comments) || '/' || (select count(*) from public.post_likes) || '/' || (select count(*) from public.comment_likes);" "${2:-}"; }
# La lecture technique : `posts` à part, parce qu'elle est REFUSÉE en production (avant comme après).
LECTURES_TECH() { echo "$(SOUS lecteur_technique "select count(*) from public.posts;") | $(SOUS lecteur_technique "select (select count(*) from public.post_comments) || '/' || (select count(*) from public.post_likes) || '/' || (select count(*) from public.comment_likes);")"; }

echo "⓪ AVANT — le socle est celui de la production, et le droit universel ouvre à tous"
verifier "les trois définitions ont l'empreinte de production" \
  "comment_target_visible:f6897e33044862c1b264512fc73fcae2ac6926e92fcec32bf1b7210725069ad4 post_is_visible:305b03c1405dee962286ce6228da43432a49336a32847672c503e0f4aeef2dbb post_masque:f963e89bf65f4eb17e0e35e9675a2ce9d651026ec20145e4cf40918d39d95de2" \
  "$(Q "select string_agg(proname || ':' || encode(sha256(convert_to(replace(prosrc, chr(13), ''), 'UTF8')), 'hex'), ' ' order by proname) from pg_proc where proname in ('comment_target_visible','post_is_visible','post_masque') and pronamespace = 'public'::regnamespace")"
AVANT_DROITS="$(DROITS)"; AVANT_ACL="$(ACL_BRUTE)"
verifier "droits d'avant : PUBLIC + les trois rôles nommés, sur les trois" \
  "comment_target_visible=PUBLIC,anon,authenticated,service_role ; post_is_visible=PUBLIC,anon,authenticated,service_role ; post_masque=PUBLIC,anon,authenticated,service_role" "$AVANT_DROITS"
A_ANON="$(LECTURES anon)"; A_LEA="$(LECTURES authenticated "$LEA")"; A_PAUL="$(LECTURES authenticated "$PAUL")"; A_TECH="$(LECTURES_TECH)"
verifier "les huit policies qui dépendent des prédicats sont là, restrictives comme en production (5 sur 8)" "8/5" \
  "$(Q "select count(distinct r.oid) || '/' || count(distinct r.oid) filter (where not r.polpermissive) from pg_depend d join pg_policy r on d.classid = 'pg_policy'::regclass and r.oid = d.objid where d.refclassid = 'pg_proc'::regclass and d.refobjid in ('public.comment_target_visible(text)'::regprocedure, 'public.post_is_visible(text)'::regprocedure, 'public.post_masque(text)'::regprocedure)")"
verifier "visiteur : 1 publication (compte privé et masquée fermés), 1 commentaire, 1 j'aime, 1 j'aime de commentaire" "1/1/1/1" "$A_ANON"
verifier "membre tiers : pareil" "1/1/1/1" "$A_LEA"
verifier "auteur du compte privé : lit en plus ses propres lignes" "2/2/2/2" "$A_PAUL"
verifier "lecture technique (soumise à RLS) : posts DÉJÀ refusé, sur une autre aide ; commentaires et j'aime lus ; comment_likes fermé" \
  "ERREUR 42501 abonne_accepte_non_bloque | 1/1/0" "$A_TECH"
verifier "un rôle quelconque appelle les prédicats (c'est le défaut)" "f|t|t" "$(SOUS role_quelconque "select public.post_masque('p_public'), public.post_is_visible('p_public'), public.comment_target_visible('c_public');")"
verifier "le verdict, joué SEUL sur l'état d'avant, dit ECHEC là où il le faut (le droit « à son nom » compris)" "ECHEC OK ECHEC ECHEC ECHEC" "$(VERDICT_SEUL)"

echo "① la migration s'applique, et se rejoue"
S1="$(APPLIQUER "$MIG")"
verifier "5 contrôles OK, aucun ECHEC" "5/0" "$(printf '%s\n' "$S1" | grep -c '|OK$' || true)/$(printf '%s\n' "$S1" | grep -c 'ECHEC' || true)"
APRES_DROITS="$(DROITS)"
verifier "droits d'après : plus de PUBLIC ; pg_read_all_data nommé sur deux prédicats" \
  "comment_target_visible=anon,authenticated,service_role ; post_is_visible=anon,authenticated,pg_read_all_data,service_role ; post_masque=anon,authenticated,pg_read_all_data,service_role" "$APRES_DROITS"
APRES_ACL="$(ACL_BRUTE)"
S2="$(APPLIQUER "$MIG")"
verifier "rejouée : 5 OK" "5/0" "$(printf '%s\n' "$S2" | grep -c '|OK$' || true)/$(printf '%s\n' "$S2" | grep -c 'ECHEC' || true)"
verifier "rejouée : les droits n'ont pas bougé d'un octet" "$APRES_ACL" "$(ACL_BRUTE)"
verifier "le verdict du RETOUR, joué SEUL sur l'état d'après, dit ECHEC là où il le faut" "ECHEC OK ECHEC ECHEC" "$(VERDICT_SEUL "$RETOUR")"
# PUBLIC rendu SANS retirer les droits nommés : pg_read_all_data exécute les trois, mais garde un droit à son nom.
Q "grant execute on function public.comment_target_visible(text), public.post_is_visible(text), public.post_masque(text) to public" >/dev/null
verifier "…et sur un retour à moitié fait (PUBLIC rendu, droits nommés restés), il refuse « sans droit à son nom »" "OK OK ECHEC ECHEC" "$(VERDICT_SEUL "$RETOUR")"
Q "revoke execute on function public.comment_target_visible(text), public.post_is_visible(text), public.post_masque(text) from public" >/dev/null
verifier "…puis l'état d'après est rendu tel quel" "$APRES_DROITS" "$(DROITS)"

echo "② APRÈS — rien ne change pour ceux qui lisent, tout se ferme pour les autres"
verifier "visiteur : mêmes lectures" "$A_ANON" "$(LECTURES anon)"
verifier "membre tiers : mêmes lectures" "$A_LEA" "$(LECTURES authenticated "$LEA")"
verifier "auteur du compte privé : mêmes lectures" "$A_PAUL" "$(LECTURES authenticated "$PAUL")"
verifier "lecture technique : mêmes lectures, même refus sur posts" "$A_TECH" "$(LECTURES_TECH)"
verifier "service_role appelle toujours les trois" "f|t|t" "$(SOUS service_role "select public.post_masque('p_public'), public.post_is_visible('p_public'), public.comment_target_visible('c_public');")"
verifier "membre : commenter une publication visible passe" "1" "$(SOUS authenticated "with x as (insert into public.post_comments values ('c_neuf', 'p_public', '$LEA', 'ok') returning 1) select count(*) from x;" "$LEA")"
verifier "membre : commenter une publication d'un compte privé reste refusé (42501)" "ERREUR 42501" "$(SOUS authenticated "insert into public.post_comments values ('c_refus', 'p_prive', '$LEA', 'non');" "$LEA")"
verifier "membre : aimer un commentaire visible passe" "1" "$(SOUS authenticated "with x as (insert into public.comment_likes values ('c_public', '$LEA') returning 1) select count(*) from x;" "$LEA")"
Q "delete from public.post_comments where id = 'c_neuf'; delete from public.comment_likes where user_id = '$LEA';" >/dev/null
verifier "rôle quelconque : post_masque refusé (42501)" "ERREUR 42501 post_masque" "$(SOUS role_quelconque "select public.post_masque('p_public');")"
verifier "rôle quelconque : post_is_visible refusé (42501)" "ERREUR 42501 post_is_visible" "$(SOUS role_quelconque "select public.post_is_visible('p_public');")"
verifier "rôle quelconque : comment_target_visible refusé (42501)" "ERREUR 42501 comment_target_visible" "$(SOUS role_quelconque "select public.comment_target_visible('c_public');")"
verifier "rôle quelconque : la lecture de post_comments échoue sur le prédicat, elle ne rend pas « rien »" "ERREUR 42501 post_is_visible" "$(SOUS role_quelconque "select count(*) from public.post_comments;")"
verifier "lecture technique : aucun droit ajouté sur comment_target_visible" "ERREUR 42501 comment_target_visible" "$(SOUS lecteur_technique "select public.comment_target_visible('c_public');")"
verifier "lecture technique : post_masque s'exécute sous son nom" "f" "$(SOUS lecteur_technique "select public.post_masque('p_public');")"

echo "③ GARDES — un état inattendu : la migration refuse, et ne change rien"
refuse() { # $1 libellé, $2 fragment attendu, $3 SQL qui dérègle, $4 SQL qui remet, $5 fichier (défaut : l'aller)
  Q "$3" >/dev/null; local avant apres sortie
  avant="$(ACL_BRUTE)"; sortie="$(APPLIQUER "${5:-$MIG}")"; apres="$(ACL_BRUTE)"
  contient "$1 → refus" "$2" "$sortie"
  verifier "$1 → droits inchangés" "$avant" "$apres"
  Q "$4" >/dev/null
}
DEF_MASQUE="$(sed -n '/^CREATE OR REPLACE FUNCTION public.post_masque(/,/^\$function\$;$/p' "$FONCTIONS")"
refuse "définition changée" "n'a pas la définition relue" \
  "create or replace function public.post_masque(p_id text) returns boolean language sql stable security definer set search_path to '' as \$f\$ select false \$f\$" \
  "set check_function_bodies = off; $DEF_MASQUE"
refuse "prédicat devenu SECURITY INVOKER" "n'a pas la définition relue" \
  "alter function public.post_masque(text) security invoker" \
  "alter function public.post_masque(text) security definer"
refuse "état à moitié fait (un prédicat revenu à PUBLIC)" "état à moitié fait" \
  "grant execute on function public.post_masque(text) to public; revoke execute on function public.post_masque(text) from pg_read_all_data" \
  "grant execute on function public.post_masque(text) to pg_read_all_data; revoke execute on function public.post_masque(text) from public"
refuse "bénéficiaire en plus" "bénéficiaires inattendus" \
  "grant execute on function public.post_is_visible(text) to role_quelconque" \
  "revoke execute on function public.post_is_visible(text) from role_quelconque"
refuse "droit transmissible" "transmissibles" \
  "grant execute on function public.post_is_visible(text) to authenticated with grant option" \
  "revoke grant option for execute on function public.post_is_visible(text) from authenticated"
refuse "policy inconnue qui dépend d'un prédicat" "dépendances inattendues" \
  "create policy intruse on public.event_comments for select using (post_is_visible(id))" \
  "drop policy intruse on public.event_comments"
refuse "policy connue rouverte à un autre rôle" "dépendances inattendues" \
  "alter policy post_likes_visibilite_insert on public.post_likes to authenticated, role_quelconque" \
  "alter policy post_likes_visibilite_insert on public.post_likes to authenticated"
verifier "après les gardes, l'état est de nouveau celui d'après" "$APRES_DROITS" "$(DROITS)"

echo "④ RETOUR ARRIÈRE — les bénéficiaires d'avant ; puis l'aller se réapplique"
refuse "retour sur une définition changée" "n'a pas la définition relue" \
  "create or replace function public.post_masque(p_id text) returns boolean language sql stable security definer set search_path to '' as \$f\$ select false \$f\$" \
  "set check_function_bodies = off; $DEF_MASQUE" "$RETOUR"
refuse "retour sur un état à moitié fait" "état à moitié fait" \
  "grant execute on function public.post_masque(text) to public; revoke execute on function public.post_masque(text) from pg_read_all_data" \
  "grant execute on function public.post_masque(text) to pg_read_all_data; revoke execute on function public.post_masque(text) from public" "$RETOUR"
R1="$(APPLIQUER "$RETOUR")"
verifier "retour : 4 contrôles OK, aucun ECHEC" "4/0" "$(printf '%s\n' "$R1" | grep -c '|OK$' || true)/$(printf '%s\n' "$R1" | grep -c 'ECHEC' || true)"
verifier "retour : les bénéficiaires d'avant" "$AVANT_DROITS" "$(DROITS)"
verifier "retour : le rôle quelconque appelle de nouveau les prédicats" "f|t|t" "$(SOUS role_quelconque "select public.post_masque('p_public'), public.post_is_visible('p_public'), public.comment_target_visible('c_public');")"
verifier "retour : lecture technique inchangée" "$A_TECH" "$(LECTURES_TECH)"
R2="$(APPLIQUER "$RETOUR")"
verifier "retour rejoué : 4 OK" "4/0" "$(printf '%s\n' "$R2" | grep -c '|OK$' || true)/$(printf '%s\n' "$R2" | grep -c 'ECHEC' || true)"
S3="$(APPLIQUER "$MIG")"
verifier "l'aller se réapplique : 5 OK" "5/0" "$(printf '%s\n' "$S3" | grep -c '|OK$' || true)/$(printf '%s\n' "$S3" | grep -c 'ECHEC' || true)"
verifier "…et rend exactement les droits d'après" "$APRES_DROITS" "$(DROITS)"

echo
echo "═══ $ok vérification(s) verte(s), $ko rouge(s) ═══"
[ "$ko" -eq 0 ]
