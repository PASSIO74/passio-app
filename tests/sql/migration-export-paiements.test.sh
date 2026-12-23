#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_export_paiements_2026-12-23.sql (PostgreSQL jetable)
#   ① l'export rend MES places payées et MON compte Stripe, ni celles ni celui d'un autre ;
#   ② rien d'autre ne bouge : la liste d'avant, plus deux paires ; la fonction reste fermée aux comptes ;
#   ③ rejouable, sans rien changer ;
#   ④ sans les paiements, ou devant une liste inconnue : refus nommé, rien de posé.
# La fonction de départ est celle de migration_pages_pro_2026-12-17.sql, la dernière à l'avoir écrite.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRATION="$RACINE/migrations/migration_export_paiements_2026-12-23.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }

export PGOPTIONS='-c client_min_messages=warning'
PORT=$(( 7300 + RANDOM % 200 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"; SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"; SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$BASE"; }
trap nettoyer EXIT
lancer "initdb -A trust -U postgres -D '$BASE/data' --encoding=UTF8 --locale=C.UTF-8" >/dev/null
lancer "pg_ctl -D '$BASE/data' -o \"-k '$BASE' -p $PORT -c listen_addresses=''\" -l '$BASE/journal' -w start" >/dev/null
SQL=(psql -X -qAt -v ON_ERROR_STOP=1 -h "$BASE" -p "$PORT" -U postgres -d postgres)
echec() { echo "❌ $1" >&2; exit 1; }
egal() { local lu; lu="$("${SQL[@]}" -c "$2")"; [ "$lu" = "$3" ] || echec "$1 — lu : « $lu », attendu : « $3 »"; }

"${SQL[@]}" -c "create role anon; create role authenticated; create role service_role; create schema rencontres_prive;
  create table public.profiles(id text primary key); insert into public.profiles values ('lea'), ('tom');
  create table public.posts(id text primary key, author_id text); insert into public.posts values ('p1', 'lea');"
sed -n '/^create or replace function rencontres_prive.export_compte_socle/,/^revoke all on function rencontres_prive.export_compte_socle/p' \
  "$RACINE/migrations/migration_pages_pro_2026-12-17.sql" > "$BASE/socle.sql"
"${SQL[@]}" -f "$BASE/socle.sql"
tables() { "${SQL[@]}" -c "select string_agg(k, ' ' order by k) from jsonb_object_keys(rencontres_prive.export_compte_socle('lea') -> 'tables') k"; }
empreinte() { "${SQL[@]}" -c "select md5(pg_get_functiondef('rencontres_prive.export_compte_socle(text,integer,bigint)'::regprocedure))"; }
refusee() { if "${SQL[@]}" -f "$MIGRATION" >/dev/null 2>"$BASE/refus"; then echec "④ $1 : la migration passe"; fi; grep -q "$2" "$BASE/refus" || echec "④ $1 : refus sans son nom : $(cat "$BASE/refus")"; }

# ④ Sans les tables des paiements.
avant="$(empreinte)"
refusee "sans les paiements" "prerequis absent"
"${SQL[@]}" -c "create table public.event_paiements(id text primary key, user_id text, organisateur_id text, montant_centimes integer);
  create table public.paiement_comptes(user_id text primary key, stripe_account_id text);
  insert into public.event_paiements values ('pay_1', 'lea', 'tom', 1500), ('pay_2', 'tom', 'lea', 900);
  insert into public.paiement_comptes values ('lea', 'acct_lea'), ('tom', 'acct_tom');"
# ④ Devant une liste qu'on ne reconnaît pas.
"${SQL[@]}" -c "$(sed "s/\['profiles', 'id'\]/['posts', 'id']/" "$BASE/socle.sql")"
autre="$(empreinte)"
refusee "liste inconnue" "liste de tables inattendue"
[ "$(empreinte)" = "$autre" ] || echec "④ refusée, elle a modifié la fonction"
"${SQL[@]}" -f "$BASE/socle.sql"
[ "$(empreinte)" = "$avant" ] || echec "④ la fonction de départ n'est pas revenue"

# ① et ②
[ "$(tables)" = "posts.author_id profiles.id" ] || echec "② avant : « $(tables) »"
"${SQL[@]}" -F '|' -f "$MIGRATION" | grep -q '^export_paiements|OK|' || echec "le verdict ne dit pas OK"
[ "$(tables)" = "event_paiements.user_id paiement_comptes.user_id posts.author_id profiles.id" ] || echec "② après : « $(tables) »"
egal "① mes places, pas celles qu'on m'a payées ni celles d'un autre" "select string_agg(l->>'id', ' ') from jsonb_array_elements(rencontres_prive.export_compte_socle('lea') -> 'tables' -> 'event_paiements.user_id' -> 'lignes') l" pay_1
egal "① mon compte Stripe, pas celui d'un autre" "select string_agg(l->>'stripe_account_id', ' ') from jsonb_array_elements(rencontres_prive.export_compte_socle('lea') -> 'tables' -> 'paiement_comptes.user_id' -> 'lignes') l" acct_lea
paires() { grep -oE "\['[a-z_]+', '[a-z_]+'\]" | sort; }
"${SQL[@]}" -c "select pg_get_functiondef('rencontres_prive.export_compte_socle(text,integer,bigint)'::regprocedure)" > "$BASE/apres.sql"
[ "$(comm -13 <(paires < "$BASE/socle.sql") <(paires < "$BASE/apres.sql") | tr '\n' ' ')" = "['event_paiements', 'user_id'] ['paiement_comptes', 'user_id'] " ] || echec "② plus que deux paires ajoutées"
[ -z "$(comm -23 <(paires < "$BASE/socle.sql") <(paires < "$BASE/apres.sql"))" ] || echec "② une paire a disparu"
for role in anon authenticated; do
  if "${SQL[@]}" -c "grant usage on schema rencontres_prive to $role; set role $role; select rencontres_prive.export_compte_socle('lea')" >/dev/null 2>&1; then echec "② $role lit l'export"; fi
done

# ③ Rejouable.
apres="$(empreinte)"
"${SQL[@]}" -f "$MIGRATION" >/dev/null
[ "$(empreinte)" = "$apres" ] || echec "③ rejouée, elle change la fonction"

echo "✅ Export du compte : mes places payées et mon compte Stripe, rien d'autre ne bouge, rejouable, refus nommés."
