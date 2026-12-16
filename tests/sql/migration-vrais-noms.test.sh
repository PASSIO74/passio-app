#!/usr/bin/env bash
# PostgreSQL jetable. Vrais noms (2026-12-16) : le serveur écrit le nom affiché,
# masque les pseudos, refuse un faux nom et garde le statut hors de portée du client.
set -euo pipefail
racine="$(cd "$(dirname "$0")/../.." && pwd)"
migration="$racine/migrations/migration_vrais_noms_2026-12-16.sql"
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
"${sql[@]}" <<'SQL'
create role anon; create role authenticated; create role service_role;
create function public.passion_plier(t text) returns text language sql immutable as $$ select lower(t) $$;
create schema auth;
create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create table public.profiles(id text primary key, username text, emoji text, avatar_url text,
  constraint profiles_username_forme check (char_length(username) between 1 and 40 and username !~ '["<>`\\]'));
create table public.video_lives(id text, author_id text, author_name text, author_photo text, author_emoji text);
create table public.event_comments(id text, author_id text, author_name text);
create table public.cdv_live_comments(id text, author_id text, author_name text);
create table public.step_interactions(id text, user_id text, author_name text, author_emoji text);
create function public.propager_identite_affichage() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update public.video_lives set author_name = new.username, author_photo = new.avatar_url, author_emoji = new.emoji where author_id = new.id;
  update public.event_comments set author_name = new.username where author_id = new.id;
  update public.cdv_live_comments set author_name = new.username where author_id = new.id;
  update public.step_interactions set author_name = new.username, author_emoji = new.emoji where user_id = new.id;
  return new; end $$;
create trigger trg_propager_identite AFTER UPDATE OF username, avatar_url, emoji ON public.profiles FOR EACH ROW WHEN ((old.username IS DISTINCT FROM new.username)) EXECUTE FUNCTION propager_identite_affichage();
grant select, insert, update on public.profiles to authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','{"name":"zorro74"}'),
 ('22222222-2222-2222-2222-222222222222','{"given_name":"Léa","family_name":"Vulliet"}'),
 ('33333333-3333-3333-3333-333333333333','{"first_name":"Jean-Marc","last_name":"D''Alembert"}');
insert into public.profiles values ('11111111-1111-1111-1111-111111111111','zorro74','✨',null),('22222222-2222-2222-2222-222222222222','leaa','✨',null);
insert into public.event_comments values ('c1','11111111-1111-1111-1111-111111111111','zorro74');
SQL
"${sql[@]}" -f "$migration" >/dev/null
# Rejouable.
"${sql[@]}" -f "$migration" 2>/dev/null | grep -q ECHEC && { echo "ECHEC : contrôle de la migration au rejeu"; exit 1; }
echec=0
attendre() { if [[ "$2" != "$3" ]]; then echo "ECHEC $1 : attendu « $3 », obtenu « $2 »"; echec=1; else echo "ok $1"; fi; }
membre() { "${sql[@]}" -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2; commit;" 2>&1 || true; }
U1=11111111-1111-1111-1111-111111111111; U3=33333333-3333-3333-3333-333333333333
attendre "pseudo masqué" "$("${sql[@]}" -c "select username from profiles where id='$U1'")" "Membre en vérification"
attendre "pseudo archivé" "$("${sql[@]}" -c "select username from pseudos_masques where id='$U1'")" "zorro74"
attendre "Google déclaré" "$("${sql[@]}" -c "select username||'|'||identite_statut from profiles where id like '2222%'")" "Léa Vulliet|declare"
attendre "copie du nom masquée" "$("${sql[@]}" -c "select author_name from event_comments")" "Membre en vérification"
membre $U1 "update profiles set username='zorro74' where id='$U1'" >/dev/null
attendre "pseudo non réinscriptible" "$("${sql[@]}" -c "select username from profiles where id='$U1'")" "Membre en vérification"
membre $U1 "update profiles set identite_statut='verifie' where id='$U1'" >/dev/null
attendre "statut hors client" "$("${sql[@]}" -c "select identite_statut from profiles where id='$U1'")" "a_completer"
attendre "faux nom refusé" "$(membre $U1 "update profiles set first_name='Z0rro', last_name='X' where id='$U1'" | grep -o vrai_nom_invalide | head -1)" "vrai_nom_invalide"
membre $U1 "update profiles set first_name='  benoît ', last_name='Le  Gall’ec' where id='$U1'" >/dev/null
attendre "déclaration" "$("${sql[@]}" -c "select username||'|'||identite_statut from profiles where id='$U1'")" "Benoît Le Gall'ec|declare"
attendre "copie du nom propagée" "$("${sql[@]}" -c "select author_name from event_comments")" "Benoît Le Gall'ec"
membre $U3 "insert into profiles(id, username) values ('$U3','pseudoX')" >/dev/null
attendre "création depuis l'inscription" "$("${sql[@]}" -c "select username||'|'||identite_statut from profiles where id='$U3'")" "Jean-Marc D'Alembert|declare"
"${sql[@]}" -c "update profiles set identite_statut='verifie' where id='$U3'"
attendre "nom vérifié figé" "$(membre $U3 "update profiles set last_name='Autre' where id='$U3'" | grep -o vrai_nom_verifie_fige | head -1)" "vrai_nom_verifie_fige"
attendre "mot réservé refusé proprement" "$(membre $U1 "update profiles set first_name='Paul', last_name='Support' where id='$U1'" | grep -o vrai_nom_invalide | head -1)" "vrai_nom_invalide"
attendre "archive fermée aux membres" "$(membre $U1 "select count(*) from pseudos_masques" | grep -o 'permission denied')" "permission denied"
exit $echec
