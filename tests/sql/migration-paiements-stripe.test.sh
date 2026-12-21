#!/usr/bin/env bash
# PostgreSQL jetable. Paiements Stripe (2026-12-21) : la migration s'applique sur un
# schéma minimal, ses sept contrôles disent OK, aucun rôle client ne lit ni n'écrit
# les deux tables, `paiement_contexte` dit juste, une seule place vivante par
# personne et par activité, et la migration se rejoue sans erreur.
set -euo pipefail
racine="$(cd "$(dirname "$0")/../.." && pwd)"
migration="$racine/migrations/migration_paiements_stripe_2026-12-21.sql"
if ! command -v initdb >/dev/null; then
  PATH="$(pg_config --bindir):$PATH"
fi
base="$(mktemp -d)"
port=$(( 7400 + RANDOM % 900 ))
serveur=()
if [[ "$(id -u)" == 0 ]]; then
  chown postgres "$base" 2>/dev/null || { id pg >/dev/null 2>&1 || useradd -m pg; chown pg "$base"; serveur=(runuser -u pg --); }
  [[ ${#serveur[@]} -eq 0 ]] && serveur=(runuser -u postgres --)
fi
nettoyer() {
  "${serveur[@]}" pg_ctl -D "$base/data" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$base"
}
trap nettoyer EXIT
"${serveur[@]}" initdb -A trust -U postgres -D "$base/data" --encoding=UTF8 --locale=C.UTF-8 >/dev/null
"${serveur[@]}" pg_ctl -D "$base/data" -o "-k '$base' -p $port -c listen_addresses=''" -l "$base/journal" -w start >/dev/null
sql=(psql -X -qAt -v ON_ERROR_STOP=1 -h "$base" -p "$port" -U postgres -d postgres)
echec() { echo "ÉCHEC : $1" >&2; exit 1; }

# ── Sans le schéma des accords, la migration refuse et ne pose rien ──
"${sql[@]}" <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;   -- comme sur Supabase
grant usage on schema public to anon, authenticated, service_role;
-- Comme sur Supabase : toute table neuve du schéma public est donnée ENTIÈRE aux trois rôles.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.profiles(id text primary key, username text);
create table public.events(id text primary key, author_id text, organizer_id text, co_organizers jsonb not null default '[]',
  title text, price double precision default 0, date_at timestamp, status text not null default 'active');
create table public.event_attendees(event_id text, user_id text, rsvp text not null default 'going', primary key (event_id, user_id));
SQL
if "${sql[@]}" -f "$migration" >/dev/null 2>"$base/refus"; then echec "la migration passe sans rencontres_prive.accords"; fi
grep -q "prerequis absent : rencontres_prive.accords" "$base/refus" || echec "le refus ne nomme pas le prérequis"
[[ "$("${sql[@]}" -c "select to_regclass('public.event_paiements') is null")" == "t" ]] || echec "une table est restée après le refus"

# ── Le schéma des accords, puis la migration ──
"${sql[@]}" <<'SQL'
create schema rencontres_prive;
create table rencontres_prive.accords(event_id text, user_id text, primary key (event_id, user_id));
create table rencontres_prive.blocages(event_id text, user_id text);
create function rencontres_prive.bloque(p_event_id text, p_user_id text) returns boolean language sql stable as
  $$ select exists (select 1 from rencontres_prive.blocages b where b.event_id = p_event_id and b.user_id = p_user_id) $$;
insert into public.profiles values ('orga', 'Orga Banc'), ('lea', 'Léa Banc'), ('tom', 'Tom Banc'), ('co', 'Co Banc');
insert into public.events(id, author_id, organizer_id, co_organizers, title, price, date_at) values
  ('ev1', 'orga', 'orga', '["co"]', 'Sortie vélo', 15, '2027-01-10 12:00:00'),
  ('ev0', 'orga', 'orga', '[]', 'Gratuite', 0, '2027-01-10 12:00:00');
insert into public.event_attendees values ('ev1', 'lea', 'going'), ('ev1', 'tom', 'maybe');
insert into rencontres_prive.accords values ('ev1', 'lea');
SQL
controles="$("${sql[@]}" -F '|' -f "$migration")"
[[ "$(grep -c '|OK$' <<<"$controles")" == 7 ]] || echec "les sept contrôles ne disent pas tous OK : $controles"
grep -q 'ECHEC' <<<"$controles" && echec "un contrôle dit ECHEC : $controles"
# Rejouable : une seconde application ne lève pas et redit six OK.
[[ "$("${sql[@]}" -F '|' -f "$migration" | grep -c '|OK$')" == 7 ]] || echec "la migration ne se rejoue pas"

# ── Aucun rôle client ne lit ni n'écrit ──
for role in anon authenticated; do
  for requete in "select 1 from public.event_paiements" "select 1 from public.paiement_comptes" \
      "insert into public.event_paiements(event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes,statut) values ('ev1','lea','orga','acct_x',1500,150,'paye')" \
      "insert into public.paiement_comptes(user_id, stripe_account_id, pret) values ('lea','acct_l', true)" \
      "select public.paiement_contexte('ev1','lea')"; do
    if "${sql[@]}" -c "set role $role; $requete" >/dev/null 2>"$base/refus"; then echec "$role a pu : $requete"; fi
    grep -q "permission denied" "$base/refus" || echec "$role : refus inattendu pour « $requete » : $(cat "$base/refus")"
  done
done

# ── service_role : le contexte dit juste ──
ctx() { "${sql[@]}" -c "set role service_role; select public.paiement_contexte('$1','$2')->>'$3'"; }
[[ "$(ctx ev1 lea existe)" == "true" && "$(ctx ev1 lea inscrit)" == "true" && "$(ctx ev1 lea valide)" == "true" && "$(ctx ev1 lea organise)" == "false" ]] || echec "Léa : inscrite et validée"
[[ "$(ctx ev1 lea prix)" == "15" && "$(ctx ev1 lea organisateur_id)" == "orga" && "$(ctx ev1 lea status)" == "active" ]] || echec "le prix et l'organisateur se lisent en base"
[[ "$(ctx ev1 lea date_at)" == "2027-01-10T12:00:00" ]] || echec "la date sort en ISO sans fuseau : $(ctx ev1 lea date_at)"
[[ "$(ctx ev1 tom inscrit)" == "false" && "$(ctx ev1 tom valide)" == "false" ]] || echec "Tom (« peut-être », sans accord) n'est ni inscrit ni validé"
[[ "$(ctx ev1 orga organise)" == "true" && "$(ctx ev1 co organise)" == "true" ]] || echec "l'auteur et la coorganisation organisent"
[[ -z "$(ctx ev1 lea compte)" && -z "$(ctx ev1 lea paiement)" ]] || echec "sans compte ni place : null"
[[ "$("${sql[@]}" -c "set role service_role; select public.paiement_contexte('inconnue','lea')")" == '{"existe": false}' ]] || echec "une activité inconnue ne rend rien"
# Un blocage avec l'organisation défait la validation.
"${sql[@]}" -c "insert into rencontres_prive.blocages values ('ev1','lea')"
[[ "$(ctx ev1 lea valide)" == "false" ]] || echec "une personne bloquée n'est plus validée"
"${sql[@]}" -c "delete from rencontres_prive.blocages"

# ── Le compte de l'organisateur, la place, et l'unicité ──
"${sql[@]}" <<'SQL'
set role service_role;
insert into public.paiement_comptes(user_id, stripe_account_id, pret) values ('orga', 'acct_orga', true);
insert into public.event_paiements(id, event_id, user_id, organisateur_id, stripe_account_id, montant_centimes, commission_centimes, stripe_session_id)
  values ('pay_1', 'ev1', 'lea', 'orga', 'acct_orga', 1500, 150, 'cs_1');
SQL
[[ "$(ctx ev1 lea compte)" == '{"pret": true, "stripe_account_id": "acct_orga"}' ]] || echec "le compte de l'organisateur : $(ctx ev1 lea compte)"
[[ "$("${sql[@]}" -c "set role service_role; select public.paiement_contexte('ev1','lea')->'paiement'->>'statut'")" == "en_cours" ]] || echec "la place en cours se lit"
[[ -z "$(ctx ev1 tom paiement)" ]] || echec "la place de Léa n'est pas celle de Tom"
if "${sql[@]}" -c "set role service_role; insert into public.event_paiements(event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes) values ('ev1','lea','orga','acct_orga',1500,150)" >/dev/null 2>"$base/refus"; then echec "deux places vivantes pour la même personne"; fi
grep -q "event_paiements_une_place" "$base/refus" || echec "le refus n'est pas celui de l'index unique"
# Abandonnée ou remboursée, la place libère la suivante.
"${sql[@]}" -c "set role service_role; update public.event_paiements set statut = 'abandonne' where id = 'pay_1'"
"${sql[@]}" -c "set role service_role; insert into public.event_paiements(id,event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes) values ('pay_2','ev1','lea','orga','acct_orga',1500,150)"
"${sql[@]}" -c "set role service_role; update public.event_paiements set statut = 'paye' where id = 'pay_2'"
[[ "$("${sql[@]}" -c "set role service_role; select public.paiement_contexte('ev1','lea')->'paiement'->>'id'")" == "pay_2" ]] || echec "la place payée est celle du contexte"
# Les bornes : une commission ≥ au prix, un montant hors bornes, un statut inconnu sont refusés.
for mauvais in "1500, 1500, 'paye'" "1500, 0, 'paye'" "50, 5, 'paye'" "200000, 100, 'paye'" "1500, 150, 'offert'"; do
  if "${sql[@]}" -c "set role service_role; insert into public.event_paiements(event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes,statut) values ('ev9','tom','orga','acct_orga', $mauvais)" >/dev/null 2>&1; then echec "ligne refusable acceptée : $mauvais"; fi
done
# service_role ne SUPPRIME pas une pièce comptable.
if "${sql[@]}" -c "set role service_role; delete from public.event_paiements" >/dev/null 2>&1; then echec "une place payée a pu être supprimée"; fi

# ── La pièce survit à l'activité et au compte ; le compte Stripe part avec le profil ──
"${sql[@]}" -c "delete from public.events where id = 'ev1'; delete from public.profiles where id in ('lea', 'orga')"
[[ "$("${sql[@]}" -c "select count(*) from public.event_paiements where statut = 'paye'")" == 1 ]] || echec "la pièce comptable a disparu avec l'activité ou le compte"
[[ "$("${sql[@]}" -c "select count(*) from public.paiement_comptes")" == 0 ]] || echec "le compte Stripe d'un profil supprimé est resté"

echo "OK — migration des paiements Stripe"
