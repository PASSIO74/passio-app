#!/usr/bin/env bash
# PostgreSQL jetable. Plus de « Membre en vérification » (2026-12-19) : un compte sans
# prénom + nom s'affiche sous son ancien nom public, à défaut celui de son compte.
set -euo pipefail
racine="$(cd "$(dirname "$0")/../.." && pwd)"
migration="$racine/migrations/migration_vrais_noms_2026-12-16.sql"
intermediaire="$racine/migrations/migration_vrais_noms_sans_controle_2026-12-17.sql"
suite="$racine/migrations/migration_afficher_les_noms_2026-12-19.sql"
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
"${sql[@]}" -f "$intermediaire" >/dev/null
# Comptes créés APRÈS le masquage : aucune archive, seul le nom du compte existe.
"${sql[@]}" <<'SQL'
insert into auth.users values
 ('44444444-4444-4444-4444-444444444444','{"full_name":"Camille Test"}'),
 ('55555555-5555-5555-5555-555555555555','{"name":"paul@exemple.fr","display_name":"Paul"}'),
 ('66666666-6666-6666-6666-666666666666','{"name":"Support PASSIO"}'),
 ('77777777-7777-7777-7777-777777777777','{}');
insert into public.profiles(id, username) select id::text, 'x' from auth.users where id::text ~ '^[4567]';
SQL
[[ "$("${sql[@]}" -c "select count(*) from profiles where username='Membre en vérification'")" == 5 ]] || { echo "ECHEC : témoin, 5 comptes masqués avant"; exit 1; }
"${sql[@]}" -f "$suite" | grep -q ECHEC && { echo "ECHEC : contrôle de la migration"; exit 1; }
# Rejouable.
"${sql[@]}" -f "$suite" 2>/dev/null | grep -q ECHEC && { echo "ECHEC : contrôle de la migration au rejeu"; exit 1; }
echec=0
attendre() { if [[ "$2" != "$3" ]]; then echo "ECHEC $1 : attendu « $3 », obtenu « $2 »"; echec=1; else echo "ok $1"; fi; }
membre() { "${sql[@]}" -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2; commit;" 2>&1 || true; }
U1=11111111-1111-1111-1111-111111111111; U3=33333333-3333-3333-3333-333333333333
nom() { "${sql[@]}" -c "select username||'|'||identite_statut from profiles where id like '$1%'"; }
attendre "ancien nom public rendu" "$(nom 1111)" "zorro74|a_completer"
attendre "copie du nom propagée" "$("${sql[@]}" -c "select author_name from event_comments")" "zorro74"
attendre "compte déclaré inchangé" "$(nom 2222)" "Léa Vulliet|declare"
attendre "nom du compte Google" "$(nom 4444)" "Camille Test|a_completer"
attendre "jamais une adresse e-mail" "$(nom 5555)" "Paul|a_completer"
attendre "jamais un mot réservé" "$(nom 6666)" "Nouveau membre|a_completer"
attendre "sans aucun nom" "$(nom 7777)" "Nouveau membre|a_completer"
membre $U1 "update profiles set username='Autre Pseudo' where id='$U1'" >/dev/null
attendre "le client ne choisit pas le nom affiché" "$(nom 1111)" "zorro74|a_completer"
attendre "archive illisible par un membre" "$(membre $U1 "select nom_affiche_provisoire('$U1',null,null)" | grep -o "permission denied" | head -1)" "permission denied"
membre $U1 "update profiles set first_name='Z0rro', last_name='X' where id='$U1'" >/dev/null
attendre "prénom et nom déclarés l'emportent" "$(nom 1111)" "Z0rro X|declare"
attendre "mot réservé toujours refusé" "$(membre $U1 "update profiles set first_name='Paul', last_name='Support' where id='$U1'" | grep -o vrai_nom_invalide | head -1)" "vrai_nom_invalide"
membre $U3 "insert into profiles(id, username) values ('$U3','pseudoX')" >/dev/null
attendre "création depuis l'inscription" "$(nom 3333)" "Jean-Marc D'Alembert|declare"
"${sql[@]}" -c "update auth.users set raw_user_meta_data=jsonb_build_object('name', E'A\u200b<b>'||repeat('z',60)) where id::text like '7777%'; update profiles set username=username where id like '7777%'"
attendre "nettoyé et coupé à 40" "$("${sql[@]}" -c "select left(username,5)||char_length(username) from profiles where id like '7777%'")" "A b z40"
"${sql[@]}" -c "update profiles set identite_statut='verifie' where id='$U3'"
attendre "nom vérifié figé" "$(membre $U3 "update profiles set last_name='Autre' where id='$U3'" | grep -o vrai_nom_verifie_fige | head -1)" "vrai_nom_verifie_fige"
exit $echec
