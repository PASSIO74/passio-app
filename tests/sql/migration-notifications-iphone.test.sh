#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_notifications_iphone_2026-12-22.sql
#   ① la forme iPhone est admise, et elle seule sur cet hôte ;
#   ② les quatre services des navigateurs restent admis, le reste reste refusé ;
#   ③ `enregistrer_iphone` : pour MON compte, reprise du téléphone d'un autre compte,
#     aucune écriture quand la ligne est déjà la mienne, refus sans compte ou hors forme ;
#   ④ un client ne reprend pas la ligne d'autrui SANS la fonction (RLS) ;
#   ⑤ visiteur refusé ; plafond de 10 appareils respecté ; rejouable ;
#   ⑥ mutants : le verdict lève par son message.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRATION="$RACINE/migrations/migration_notifications_iphone_2026-12-22.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
[ -f "$MIGRATION" ] || { echo "❌ migration introuvable"; exit 1; }

PORT=$(( 7050 + RANDOM % 50 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"; SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"; SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE"; }
trap nettoyer EXIT
lancer "initdb -D '$BASE/data' -A trust -U postgres" >/dev/null 2>&1
lancer "pg_ctl -D '$BASE/data' -o \"-k $BASE -p $PORT -c listen_addresses=\" -l '$BASE/pg.log' start" >/dev/null 2>&1
for _ in $(seq 1 30); do psql -h "$BASE" -p "$PORT" -U postgres -c "select 1" >/dev/null 2>&1 && break; sleep 0.5; done

DB=iphone
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
R() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "begin; set local role $1; $2; commit;" 2>&1; }
FICHIER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }


A=11111111-1111-4111-8111-111111111111; B=22222222-2222-4222-8222-222222222222
# Décor : rôles et droits par défaut de Supabase, la table telle qu'en production (contrainte et
# trigger du lot sécurité du 2026-11-06), un compteur d'écritures à la place du débit.
Q "
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.push_subscriptions (endpoint text primary key, user_id text not null, subscription jsonb not null, created_at timestamptz default now());
grant select, insert, update, delete on public.push_subscriptions to authenticated;
alter table public.push_subscriptions enable row level security;
create policy i on public.push_subscriptions for insert with check (user_id = (auth.uid())::text);
create policy u on public.push_subscriptions for update using (user_id = (auth.uid())::text) with check (user_id = (auth.uid())::text);
create policy s on public.push_subscriptions for select using (user_id = (auth.uid())::text);
create policy d on public.push_subscriptions for delete using (user_id = (auth.uid())::text);
create table public.ecritures (n int); insert into public.ecritures values (0);
create function public.compter() returns trigger language plpgsql security definer as \$\$ begin update public.ecritures set n = n + 1; return new; end \$\$;
create trigger trg_debit_compte before insert on public.push_subscriptions for each row execute function public.compter();
" >/dev/null
sed -n '/^-- ── ⑨ Abonnements push/,/^-- ── ⑩/p' "$RACINE/migrations/migration_securite_lot1_2026-11-06.sql" > "$BASE/avant.sql"; chmod a+r "$BASE/avant.sql"
FICHIER "$BASE/avant.sql" >/dev/null
J1=$(printf 'a%.0s' $(seq 1 64)); J2=$(printf 'b%.0s' $(seq 1 64))
P=https://api.push.apple.com/3/device/
POSER() { Q "insert into public.push_subscriptions(endpoint, user_id, subscription) values ('$1', 'x', jsonb_build_object('endpoint', '$1'))" >/dev/null 2>&1 && { Q "delete from public.push_subscriptions where user_id = 'x'" >/dev/null; echo admis; } || echo refusé; }
MOI() { R authenticated "set local request.jwt.claim.sub = '$1'; $2"; }

ok=0; ko=0
verif() { if [ "$2" = "$3" ]; then echo "  ✅ $1"; ok=$((ok+1)); else echo "  ❌ $1 — attendu « $3 », obtenu « $2 »"; ko=$((ko+1)); fi; }

verif "prémisse : avant la migration, un iPhone est refusé" "$(POSER "$P$J1")" "refusé"
FICHIER "$MIGRATION" >/dev/null
verif "① un jeton iPhone est admis" "$(POSER "$P$J1")" "admis"
for e in "$P" "${P}zz$J1" "$P$J1/x" "${P}${J1}?a=1" "https://api.push.apple.com/$J1" "http://api.push.apple.com/3/device/$J1" "https://api.push.apple.com.exemple.test/3/device/$J1" "$P$(echo "$J1" | tr a A)"; do
  verif "① refusé : ${e:0:60}" "$(POSER "$e")" "refusé"
done
for e in https://fcm.googleapis.com/a https://updates.push.services.mozilla.com/a https://web.push.apple.com/a https://wns2-par.notify.windows.com/a; do verif "② admis : $e" "$(POSER "$e")" "admis"; done
verif "② refusé : autre hôte" "$(POSER https://exemple.test/a)" "refusé"

Q "update public.ecritures set n = 0" >/dev/null
verif "③ A enregistre son iPhone" "$(MOI $A "select public.enregistrer_iphone('$P$J1')")" "t"
verif "③ … la ligne est à A" "$(Q "select user_id || '|' || (subscription->>'endpoint' = endpoint) from public.push_subscriptions")" "$A|true"
MOI $A "select public.enregistrer_iphone('$P$J1')" >/dev/null
verif "③ déjà à moi : aucune seconde écriture" "$(Q "select n from public.ecritures")" "1"
sortie="$(MOI $B "insert into public.push_subscriptions values ('$P$J1', '$B', jsonb_build_object('endpoint', '$P$J1')) on conflict (endpoint) do update set user_id = excluded.user_id" || true)"
verif "④ B ne reprend pas la ligne par une écriture directe" "$(printf '%s' "$sortie" | grep -c 'row-level security')|$(Q "select user_id from public.push_subscriptions")" "1|$A"
verif "③ B, sur le même téléphone, l'enregistre" "$(MOI $B "select public.enregistrer_iphone('$P$J1')")" "t"
verif "③ … A ne reçoit plus rien ici" "$(Q "select string_agg(user_id, ',') from public.push_subscriptions")" "$B"
verif "③ hors forme : refusé" "$( (MOI $A "select public.enregistrer_iphone('https://web.push.apple.com/a')" || true) | grep -c 'hors forme')" "1"
verif "③ nul : refusé" "$( (MOI $A "select public.enregistrer_iphone(null)" || true) | grep -c 'hors forme')" "1"
verif "③ sans compte : refusé" "$( (R authenticated "select public.enregistrer_iphone('$P$J2')" || true) | grep -c 'compte requis')" "1"
verif "⑤ visiteur : refusé" "$( (R anon "select public.enregistrer_iphone('$P$J2')" || true) | grep -c 'permission denied')" "1"
Q "insert into public.push_subscriptions select 'https://fcm.googleapis.com/' || g, '$A', jsonb_build_object('endpoint', 'https://fcm.googleapis.com/' || g) from generate_series(1, 10) g" >/dev/null
verif "⑤ onzième appareil : refusé" "$( (MOI $A "select public.enregistrer_iphone('$P$J2')" || true) | grep -c "trop d'abonnements")" "1"
FICHIER "$MIGRATION" >/dev/null
verif "⑤ rejouable, rien de perdu" "$(Q "select count(*) from public.push_subscriptions")" "11"

Q "delete from public.push_subscriptions" >/dev/null   # sinon une contrainte mutante échoue sur les lignes, pas sur le verdict
MUTANT="$BASE/mutant.sql"
muter() { sed "$1" "$MIGRATION" > "$MUTANT"; chmod a+r "$MUTANT"; cmp -s "$MIGRATION" "$MUTANT" && { echo sans-effet; return; }; (FICHIER "$MUTANT" || true) | grep -c "$2" || true; }
verif "⑥ forme ouverte" "$(muter "s#\[0-9a-f\]{64,200}\$'#.*'#" "ou pas fermée")" "1"
verif "⑥ service perdu" "$(muter "s#fcm\\\\.googleapis\\\\.com|##" "a disparu de la liste")" "1"
verif "⑥ visiteur admis" "$(muter "s#(text) to authenticated;#(text) to authenticated, anon;#" "un visiteur peut")" "1"
verif "⑥ compte oublié" "$(muter "/^grant execute/d" "un compte ne peut pas")" "1"

echo "résultat : $ok réussis, $ko échoués"
[ "$ko" -eq 0 ]
