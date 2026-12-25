#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migration_accueil_en_direct_2026-12-25.sql
#
# PostgreSQL jetable, avec `pointer_par_code` et la garde de pointage EXTRAITES
# des migrations en vigueur (la garde d'empreinte de la migration le prouve).
#   ⓪ avant : un refus ne laisse aucune trace
#   ① s'applique, se rejoue ; une définition inconnue l'arrête
#   ② les verdicts rendus à la personne sont inchangés
#   ③ l'organisation lit vert / à valider / rouge, avec le motif et « complet »
#   ④ ni un inscrit, ni un inconnu, ni un anonyme ne lit l'accueil
#   ⑤ un mauvais code n'écrit rien sur l'écran de l'organisation
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
SRV="$RACINE/migrations/migration_rencontrer_serveur_2026-11-27.sql"
CORR="$RACINE/migrations/migration_rencontrer_pointage_coalesce_2026-11-28.sql"
MIG="$RACINE/migrations/migration_accueil_en_direct_2026-12-25.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$SRV" "$CORR" "$MIG"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done

PORT=$(( 6460 + RANDOM % 100 ))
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

DB=accueil_direct
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q()  { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
APPLIQUER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
EN() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2; commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
# Le corps d'une fonction, pris dans la migration qui l'a posée.
FONCTION() { awk -v nom="create or replace function public.$2(" 'index($0,nom)==1{p=1} p{print} p&&/^\$\$;/{exit}' "$1"; }

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }

LEA=11111111-1111-4111-8111-111111111111     # organise
INES=22222222-2222-4222-8222-222222222222    # validée
HUGO=33333333-3333-4333-8333-333333333333    # demande pas encore validée
CHLOE=44444444-4444-4444-8444-444444444444   # liste d'attente
TOM=55555555-5555-4555-8555-555555555555     # pas inscrit
MARC=66666666-6666-4666-8666-666666666666    # « je ne viens pas »

psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -q -v ON_ERROR_STOP=1 >/dev/null <<SQL
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  \$fn\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$fn\$;
grant usage on schema auth to anon, authenticated;
create schema rencontres_prive;
create table public.profiles (id text primary key, username text);
create table public.events (id text primary key, author_id text, organizer_id text, status text not null default 'active',
  max_attendees integer, date_at timestamp, end_at timestamp, co_organizers jsonb);
create table public.event_attendees (event_id text references public.events(id) on delete cascade, user_id text,
  rsvp text not null default 'going', checked_in_at timestamp, primary key (event_id, user_id));
create table public.event_checkin_secrets (event_id text primary key, secret text not null);
create table public.pointage_essais (event_id text not null, user_id text not null, essais integer not null default 0,
  fenetre timestamptz not null default now(), primary key (event_id, user_id));
alter table public.pointage_essais enable row level security;
create table rencontres_prive.accords (event_id text, user_id text, primary key (event_id, user_id));
create function public.organise_activite(p_event_id text) returns boolean language sql stable security definer set search_path = '' as \$fn\$
  select auth.uid() is not null and exists (select 1 from public.events e where e.id = p_event_id
    and (e.author_id = (select auth.uid())::text or e.organizer_id = (select auth.uid())::text
      or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array' and e.co_organizers ? (select auth.uid())::text))) \$fn\$;
insert into public.profiles values ('$LEA','Léa O'),('$INES','Inès V'),('$HUGO','Hugo D'),('$CHLOE','Chloé A'),('$TOM','Tom I'),('$MARC','Marc N');
insert into public.events (id, author_id, max_attendees, date_at) values
  ('soir','$LEA',2,(now() at time zone 'UTC')), ('demain','$LEA',null,(now() at time zone 'UTC') + interval '1 day');
insert into public.event_checkin_secrets values ('soir','ABC234'),('demain','ABC234');
insert into public.event_attendees (event_id,user_id,rsvp) values
  ('soir','$INES','going'),('soir','$HUGO','going'),('soir','$CHLOE','waitlist'),('soir','$MARC','declined'),('demain','$INES','going');
insert into rencontres_prive.accords values ('soir','$INES'),('demain','$INES');
SQL
{ FONCTION "$SRV" pointer_par_code; FONCTION "$CORR" event_attendees_pointage_garde
  echo "create trigger trg_event_attendees_pointage before insert or update on public.event_attendees for each row execute function public.event_attendees_pointage_garde();"
  echo "revoke all on function public.pointer_par_code(text,text) from public; grant execute on function public.pointer_par_code(text,text) to authenticated, service_role;"
} | psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -q -v ON_ERROR_STOP=1 >/dev/null
Q "set timezone = 'UTC'; alter database $DB set timezone = 'UTC'" >/dev/null

POINTE() { EN "$1" "select public.pointer_par_code('$2', '${3:-abc 234}')"; }
# motif et état lus par l'organisation pour une personne
VU() { EN "$LEA" "select coalesce((select (x->>'nom') || '|' || (x->>'etat') || '|' || (x->>'motif') || '|' || (x->>'complet') from jsonb_array_elements(public.accueil_direct('$2')->'passages') x where x->>'user_id' = '$1'), 'rien')"; }
ACCUEIL_REFUSE() { case "$(EN "$1" "select public.accueil_direct('soir')")" in *reserve_organisation*) echo refusé;; *) echo LU;; esac; }

echo "⓪ avant"
verifier "un non-inscrit est refusé, et seul son téléphone le sait" "non_inscrit|0" \
  "$(POINTE "$TOM" soir)|$(Q "select count(*) from information_schema.columns where table_name='pointage_essais' and column_name='verdict'")"

echo "① application"
SORTIE="$(APPLIQUER "$MIG" || true)"
verifier "s'applique, deux contrôles OK" "2|0" "$(printf '%s' "$SORTIE" | grep -c '| OK' || true)|$(printf '%s' "$SORTIE" | grep -ciE 'ECHEC|ERROR' || true)"
SORTIE="$(APPLIQUER "$MIG" || true)"
verifier "se rejoue" "2|0" "$(printf '%s' "$SORTIE" | grep -c '| OK' || true)|$(printf '%s' "$SORTIE" | grep -ciE 'ECHEC|ERROR' || true)"

echo "⑤ mauvais code"
verifier "code faux : verdict inchangé, rien à l'accueil" "code_incorrect|rien" "$(POINTE "$TOM" soir ZZZZZZ)|$(VU "$TOM" soir)"

echo "② ③ verdicts et écran"
verifier "validée : ok, vert" "ok|Inès V|ok|arrivee|false" "$(POINTE "$INES" soir)|$(VU "$INES" soir)"
verifier "re-scan : déjà pointée, vert" "deja_pointe|Inès V|ok|deja_pointe|true" "$(POINTE "$INES" soir)|$(VU "$INES" soir)"
verifier "pas inscrit et complet : rouge" "non_inscrit|Tom I|refuse|non_inscrit|true" "$(POINTE "$TOM" soir)|$(VU "$TOM" soir)"
verifier "liste d'attente : rouge" "liste_attente|Chloé A|refuse|liste_attente|true" "$(POINTE "$CHLOE" soir)|$(VU "$CHLOE" soir)"
verifier "« je ne viens pas » : verdict inchangé, motif juste" "liste_attente|Marc N|refuse|ne_vient_pas|true" "$(POINTE "$MARC" soir)|$(VU "$MARC" soir)"
verifier "demande pas validée : entre par le code, à valider" "ok|Hugo D|a_valider|arrivee|false" "$(POINTE "$HUGO" soir)|$(VU "$HUGO" soir)"
verifier "trop tôt : rouge, sans « complet »" "hors_fenetre|Inès V|refuse|hors_fenetre|false" "$(POINTE "$INES" demain)|$(VU "$INES" demain)"
verifier "sur place : deux" "2" "$(EN "$LEA" "select public.accueil_direct('soir')->>'sur_place'")"
verifier "le plus récent d'abord" "Hugo D" "$(EN "$LEA" "select public.accueil_direct('soir')->'passages'->0->>'nom'")"
Q "update public.event_attendees set rsvp='going' where event_id='soir' and user_id='$CHLOE'" >/dev/null
Q "insert into rencontres_prive.accords values ('soir','$CHLOE')" >/dev/null
verifier "refusée puis acceptée : le rouge laisse place au vert" "ok|Chloé A|ok|arrivee|false" "$(POINTE "$CHLOE" soir)|$(VU "$CHLOE" soir)"

Q "insert into public.event_attendees values ('demain','$MARC','maybe')" >/dev/null
Q "update public.events set date_at = now() at time zone 'UTC' where id='demain'" >/dev/null
verifier "« peut-être » : pointé, devient inscrit" "ok|going" "$(POINTE "$MARC" demain)|$(Q "select rsvp from public.event_attendees where event_id='demain' and user_id='$MARC'")"
Q "update public.events set status='cancelled' where id='demain'" >/dev/null
verifier "annulée : rouge" "annulee|Tom I|refuse|annulee|false" "$(POINTE "$TOM" demain)|$(VU "$TOM" demain)"
for _ in 1 2 3 4 5 6 7 8 9; do POINTE "$TOM" demain >/dev/null; done
verifier "onzième essai : trop_d_essais" "trop_d_essais" "$(POINTE "$TOM" demain)"

echo "④ qui lit"
verifier "inscrite, inconnu : refusés" "refusé|refusé" "$(ACCUEIL_REFUSE "$INES")|$(ACCUEIL_REFUSE "$TOM")"
verifier "table fermée au client, fonction fermée à anon" "f|f" "$(Q "select has_table_privilege('authenticated','public.pointage_essais','SELECT')")|$(Q "select has_function_privilege('anon','public.accueil_direct(text)','EXECUTE')")"

echo "① garde d'empreinte"
Q "create or replace function public.pointer_par_code(p_event_id text, p_code text) returns text language sql as \$f\$ select 'ok'::text \$f\$" >/dev/null
case "$(APPLIQUER "$MIG" || true)" in *"a changé depuis la mesure"*) R=arrêtée;; *) R=PASSÉE;; esac
verifier "définition inconnue : la migration s'arrête" "arrêtée" "$R"

printf '\n%d vérifications OK, %d en échec\n' "$ok" "$ko"
[ "$ko" -eq 0 ]
