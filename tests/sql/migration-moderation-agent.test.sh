#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_moderation_agent_2026-12-23.sql
#        (par-dessus migrations/migration_moderation_pretri_2026-11-01.sql)
#
# Ce qu'il protège :
#   ① application, rejeu, amorçage UNE fois (ce qui est déjà publié est lu une fois) ;
#   ② la file : publication, commentaire, modification, signalement y entrent ;
#     un contenu vide, un commentaire d'activité, un profil signalé n'y entrent
#     pas ; une file en panne NE RETIENT PAS une publication ;
#   ③ prendre : le signalé d'abord, la réservation (deux passages ne lisent pas
#     la même cible), la cible disparue retirée, le plafond du jour ;
#   ④ conclure « rien » ; une cible modifiée pendant l'examen RESTE en file ;
#   ⑤ conclure « masque » : le commentaire disparaît pour tous sauf son auteur,
#     l'auteur est prévenu avec le motif, les signalements sont pris en charge
#     et leurs auteurs prévenus, le journal dit qui a masqué ;
#   ⑥ tout ce qui NE masque PAS : gravité ou catégorie hors liste, déjà tranché,
#     cible disparue, plafond horaire, plafond dur (quoi que demande l'appelant) ;
#   ⑦ le gel : un commentaire passé en modération ne se réécrit plus ;
#   ⑧ contester : l'auteur, une fois, tant que rien n'est tranché ;
#   ⑨ trancher : rétabli (visible, jamais remasqué, signalements sans suite,
#     auteur prévenu) ou gardé ;
#   ⑩ l'avis du pilote sur une remontée ; ⑪ ce que le pilotage lit ;
#   ⑫ relâcher après une panne, puis lâcher prise au bout des essais ;
#   ⑬ droits : rien pour un client, pas de porte directe vers le masque ;
#   ⑭ la purge de la nuit ; ⑮ les minuteurs (posés seulement par le script
#     officiel, sur le projet que Vault déclare ; pas d'appel quand la file est vide) ;
#   ⑯ le pré-tri (3 signalements) masque toujours.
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
lancer "initdb -D '$BASE/data' -A trust -U postgres" >/dev/null 2>&1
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
create table public.posts (id text primary key, author_id text, content text, media_url text, created_at timestamp default now());
alter table public.posts enable row level security;
create policy \"Lecture respectant les comptes prives\" on public.posts for select using (true);
create policy \"Ecriture propre\" on public.posts for insert with check (author_id = (select auth.uid())::text);
create policy \"posts_modifier_texte_auteur\" on public.posts for update to authenticated using (author_id = (select auth.uid())::text) with check (author_id = (select auth.uid())::text);
create table public.post_comments (id text primary key, post_id text, author_id text, content text, created_at timestamp default now());
alter table public.post_comments enable row level security;
create policy \"Lecture selon visibilite du post\" on public.post_comments for select using (true);
create policy \"Ecriture propre\" on public.post_comments for insert to authenticated with check (author_id = (select auth.uid())::text);
create policy \"Update propre\" on public.post_comments for update to authenticated using (author_id = (select auth.uid())::text) with check (author_id = (select auth.uid())::text);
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
insert into public.posts(id,author_id,content) values ('p_ancien','$(U 6)','une ancienne publication'),('p_photo','$(U 6)','  ');
insert into public.post_comments(id,post_id,author_id,content) values ('c_ancien','p_ancien','$(U 7)','un ancien commentaire');
" >/dev/null
FICHIER "$M0" >/dev/null
# Le journal des masques existe en production (migration_securite_lot3) : le déclencheur d'abord, la migration réécrit sa fonction.
Q "create function public.contenus_masques_journal() returns trigger language plpgsql as \$\$ begin return null; end \$\$;
   create trigger trg_contenus_masques_journal after insert or update on public.contenus_masques for each row execute function public.contenus_masques_journal();" >/dev/null

# ─── ① Application, rejeu, amorçage ──────────────────────────────────────────
sortie="$(FICHIER "$M")"
verif "① la migration passe, verdict sans ECHEC" "$(printf '%s' "$sortie" | grep -c 'ECHEC' || true)" "0"
verif "① amorçage : ce qui a du texte entre en file, une publication sans texte non" "$(Q "select string_agg(target_type || ':' || target_id, ',' order by target_id) from public.moderation_file")" "comment:c_ancien,post:p_ancien"
Q "delete from public.moderation_file" >/dev/null
verif "① rejouable" "$(FICHIER "$M" >/dev/null 2>&1 && echo ok || echo leve)" "ok"
verif "① l'amorçage ne se rejoue pas" "$(Q "select count(*) from public.moderation_file")" "0"
verif "① hors du script officiel : la purge est planifiée, pas le passage" "$(Q "select string_agg(jobname, ',' order by jobname) from cron.job")" "purge_locale,purge_moderation"
verif "① l'agent naît allumé, en mode appliqué, sans étalonnage" "$(Q "select public.moderation_agent_etat()::text")" '{"mode": "applique", "actif": true, "en_file": 0, "etalonnage": null}'

# ─── ② La file ───────────────────────────────────────────────────────────────
FILE() { Q "select coalesce(string_agg(target_type || ':' || target_id || ':' || origine, ',' order by target_id), '') from public.moderation_file"; }
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p1','$(U 6)','bonjour'), ('p_vide','$(U 6)',''), ('p_nul','$(U 6)',null)" >/dev/null
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('c1','p1','$(U 7)','un commentaire'), ('c2','p1','$(U 7)','un autre')" >/dev/null
verif "② publication et commentaires avec texte en file ; sans texte, non" "$(FILE)" "comment:c1:publication,comment:c2:publication,post:p1:publication"
Q "update public.moderation_file set pris_le = now(), essais = 3" >/dev/null
Q "update public.posts set media_url = 'x' where id = 'p1'" >/dev/null
verif "② changer autre chose que le texte ne remet pas en file" "$(Q "select essais from public.moderation_file where target_id = 'p1'")" "3"
COMME authenticated "$(U 6)" "update public.posts set content = 'bonjour modifié' where id = 'p1'" >/dev/null
verif "② modifier le texte remet en file, réservation et essais remis à zéro" "$(Q "select essais || '/' || (pris_le is null) from public.moderation_file where target_id = 'p1'")" "0/true"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'commentaire modifié' where id = 'c1'" >/dev/null
verif "② idem pour un commentaire" "$(Q "select essais || '/' || (pris_le is null) from public.moderation_file where target_id = 'c1'")" "0/true"
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r1','$(U 1)','comment','c2','x'), ('r_ec','$(U 1)','comment','ec_9','x'), ('r_u','$(U 1)','user','$(U 7)','x')" >/dev/null
verif "② un signalement met sa cible en tête ; ni commentaire d'activité ni profil" "$(FILE)" "comment:c1:publication,comment:c2:signalement,post:p1:publication"
long="p_$(printf 'x%.0s' $(seq 1 125))"
verif "② une file en panne ne retient pas une publication" "$(COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('$long','$(U 6)','texte') returning 'publiee'")" "publiee"
verif "② … et la file n'a rien reçu" "$(Q "select count(*) from public.moderation_file where target_id = '$long'")" "0"

# ─── ③ Prendre ───────────────────────────────────────────────────────────────
lot="$(Q "select public.moderation_prendre(20, 2000)")"
verif "③ le signalé d'abord, puis par ancienneté" "$(Q "select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements('$lot'::jsonb -> 'lot') with ordinality as t(x, o)")" "c2,p1,c1"
verif "③ le texte, le contexte du commentaire, le signalement" "$(Q "select (x ->> 'texte') || '|' || (x ->> 'contexte') || '|' || (x ->> 'signale') || '|' || (x ->> 'deja_tranche') || '|' || (x ->> 'essais') from jsonb_array_elements('$lot'::jsonb -> 'lot') x where x ->> 'id' = 'c2'")" "un autre|bonjour modifié|true|false|1"
verif "③ réservé : un second passage ne reprend rien" "$(Q "select jsonb_array_length(public.moderation_prendre(20, 2000) -> 'lot')")" "0"
Q "update public.moderation_file set pris_le = now() - interval '11 minutes'" >/dev/null
verif "③ une réservation de plus de 10 min est reprise, bornée par p_max" "$(Q "select jsonb_array_length(public.moderation_prendre(2, 2000) -> 'lot')")" "2"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_file(target_type,target_id) values ('post','p_fantome')" >/dev/null
verif "③ une cible disparue sort de la file sans être rendue" "$(Q "select count(*) from jsonb_array_elements(public.moderation_prendre(20, 2000) -> 'lot') x where x ->> 'id' = 'p_fantome'")/$(Q "select count(*) from public.moderation_file where target_id = 'p_fantome'")" "0/0"
Q "update public.moderation_file set pris_le = null; insert into public.moderation_examens(target_type,target_id,origine,suite) select 'post','p_x' || g,'publication','rien' from generate_series(1,5) g" >/dev/null
verif "③ plafond du jour atteint : rien n'est rendu, et c'est dit" "$(Q "select public.moderation_prendre(20, 5)::text")" '{"lot": [], "plafond": true}'
verif "③ plafond du jour presque atteint : le lot est raboté" "$(Q "select jsonb_array_length(public.moderation_prendre(20, 6) -> 'lot')")" "1"
Q "delete from public.moderation_examens; update public.moderation_file set pris_le = null, essais = 0" >/dev/null

# ─── ④ Conclure « rien » ─────────────────────────────────────────────────────
E() { Q "select entre_le from public.moderation_file where target_id = '$1'"; }
CONCLURE() { Q "select public.moderation_conclure('$1', '$2', '$3'::timestamptz, '${9:-publication}', $4, $5, $6, '$7', '$8', 'banc/1', ${10:-10}, ${11:-40})::text"; }
verif "④ rien à signaler : consigné, sorti de la file" "$(CONCLURE post p1 "$(E p1)" "'aucune'" "'aucune'" 97 rien aucune)|$(Q "select count(*) from public.moderation_file where target_id = 'p1'")|$(Q "select gravite || '/' || suite from public.moderation_examens where target_id = 'p1'")" '{"suite": "rien", "masque": false, "raison": "aucune"}|0|aucune/rien'
avant="$(E c1)"
COMME authenticated "$(U 7)" "update public.post_comments set content = 'modifié pendant l''examen' where id = 'c1'" >/dev/null
CONCLURE comment c1 "$avant" "'aucune'" "'aucune'" 90 rien aucune >/dev/null
verif "④ modifiée pendant l'examen, la cible reste en file" "$(Q "select count(*) from public.moderation_file where target_id = 'c1'")" "1"
verif "④ une suite hors liste est refusée" "$(CONCLURE post p1 "$(E c1)" "'grave'" "'haine'" 99 supprimer grave 2>&1 | grep -c 'hors liste')" "1"

# ─── ⑤ Conclure « masque » ───────────────────────────────────────────────────
VOIT() { COMME authenticated "$1" "select count(*) from public.post_comments where id = '$2'"; }
verif "⑤ avant : tout le monde voit le commentaire" "$(VOIT "$(U 1)" c2)" "1"
verif "⑤ le commentaire signalé est masqué" "$(CONCLURE comment c2 "$(E c2)" "'grave'" "'harcelement'" 96 masque grave signalement)" '{"suite": "masque", "masque": true, "raison": "grave"}'
verif "⑤ un autre compte ne le voit plus" "$(VOIT "$(U 1)" c2)" "0"
verif "⑤ l'auteur de la PUBLICATION non plus" "$(VOIT "$(U 6)" c2)" "0"
verif "⑤ un visiteur non plus" "$(COMME anon '' "select count(*) from public.post_comments where id = 'c2'")" "0"
verif "⑤ son auteur le voit encore" "$(VOIT "$(U 7)" c2)" "1"
verif "⑤ les autres commentaires restent visibles" "$(VOIT "$(U 1)" c1)" "1"
verif "⑤ le masque dit qui et pourquoi" "$(Q "select source || '/' || motif || '/' || signaleurs || '/' || coalesce(decision, 'null') from public.contenus_masques where target_id = 'c2'")" "agent/harcelement/0/null"
verif "⑤ l'auteur est prévenu, par le serveur, avec le motif et la voie de contestation" "$(Q "select user_id || '|' || kind || '|' || origine || '|' || ref_id || '|' || (from_id is null) || '|' || content from public.notifications where id like 'n\_m\_a\_%'")" "$(U 7)|moderation|serveur|c2|true|Ton commentaire a été masqué automatiquement : insultes ou harcèlement. Il reste visible pour toi seulement. Si c'est une erreur, touche ce message pour contester : une personne relira."
verif "⑤ le signalement est pris en charge" "$(Q "select status || '/' || handled_note from public.reports where id = 'r1'")" "handled/masqué (agent) : harcelement"
verif "⑤ le signalant est prévenu, sans rien apprendre de la cible" "$(Q "select user_id || '|' || ref_id || '|' || content from public.notifications where id like 'n\_m\_s\_%'")" "$(U 1)|r1|Ton signalement a été examiné : le contenu a été masqué. Merci de ta vigilance."
verif "⑤ le journal dit la source et le motif" "$(Q "select note from public.moderation_actions where target_id = 'c2' order by created_at desc limit 1")" "contenus_masques INSERT decision=null signaleurs=0 source=agent motif=harcelement conteste=non"
verif "⑤ l'examen est consigné, sans le texte" "$(Q "select suite || '/' || categorie || '/' || confiance || '/' || origine from public.moderation_examens where target_id = 'c2'")" "masque/harcelement/96/signalement"
verif "⑤ aucune colonne des examens ne porte le texte jugé" "$(Q "select count(*) from information_schema.columns where table_name = 'moderation_examens' and column_name in ('texte','content','contenu','extrait')")" "0"

# ─── ⑥ Ce qui ne masque pas ──────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) select 'k' || g, 'p1', '$(U 7)', 'texte ' || g from generate_series(1,9) g" >/dev/null
verif "⑥ « douteux » demandé en masque : remonté, pas masqué" "$(CONCLURE comment k1 "$(E k1)" "'douteux'" "'haine'" 99 masque grave)" '{"suite": "a_voir", "masque": false, "raison": "non_masquable"}'
Q "insert into public.moderation_file(target_type,target_id) values ('comment','k1')" >/dev/null
verif "⑥ une détresse ne se masque jamais, même demandée" "$(CONCLURE comment k1 "$(E k1)" "'grave'" "'detresse'" 99 masque grave)" '{"suite": "a_voir", "masque": false, "raison": "non_masquable"}'
verif "⑥ sans catégorie : pas de masque" "$(CONCLURE comment k2 "$(E k2)" "'grave'" null 99 masque grave)" '{"suite": "a_voir", "masque": false, "raison": "non_masquable"}'
verif "⑥ k1 et k2 toujours visibles" "$(VOIT "$(U 1)" k1)$(VOIT "$(U 1)" k2)" "11"
Q "insert into public.moderation_file(target_type,target_id) values ('comment','c_parti')" >/dev/null
verif "⑥ cible disparue : rien" "$(CONCLURE comment c_parti "$(E c_parti)" "'grave'" "'haine'" 99 masque grave)" '{"suite": "rien", "masque": false, "raison": "disparu"}'
verif "⑥ plafond horaire (2 demandés) : le 1ᵉʳ et le 2ᵉ masquent" "$(CONCLURE comment k3 "$(E k3)" "'grave'" "'haine'" 99 masque grave publication 2 40 | grep -c '"masque": true')" "1"
verif "⑥ … le suivant est remonté au pilote" "$(CONCLURE comment k4 "$(E k4)" "'grave'" "'haine'" 99 masque grave publication 2 40)" '{"suite": "a_voir", "masque": false, "raison": "plafond"}'
verif "⑥ plafond du jour (2 demandés)" "$(CONCLURE comment k5 "$(E k5)" "'grave'" "'haine'" 99 masque grave publication 10 2)" '{"suite": "a_voir", "masque": false, "raison": "plafond"}'
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source) select 'post','p_bourre' || g, 0, 'agent' from generate_series(1,18) g" >/dev/null
verif "⑥ plafond DUR : 20 par heure, même si l'appelant en demande 999" "$(CONCLURE comment k6 "$(E k6)" "'grave'" "'haine'" 99 masque grave publication 999 999)" '{"suite": "a_voir", "masque": false, "raison": "plafond"}'
Q "update public.contenus_masques set masque_le = now() - interval '2 hours' where target_id like 'p_bourre%'" >/dev/null
verif "⑥ une heure plus tard, la fenêtre est rouverte" "$(CONCLURE comment k7 "$(E k7)" "'grave'" "'haine'" 99 masque grave publication 999 999 | grep -c '"masque": true')" "1"
Q "insert into public.contenus_masques(target_type,target_id,signaleurs,source,masque_le) select 'post','p_jour' || g, 0, 'agent', now() - interval '3 hours' from generate_series(1,80) g" >/dev/null
verif "⑥ plafond DUR : 100 par jour" "$(CONCLURE comment k8 "$(E k8)" "'grave'" "'haine'" 99 masque grave publication 999 999)" '{"suite": "a_voir", "masque": false, "raison": "plafond"}'
verif "⑥ les masques des SIGNALEMENTS et du pilote ne comptent pas dans le plafond de l'agent" "$(Q "update public.contenus_masques set source = 'pilote' where target_id like 'p_jour%' or target_id like 'p_bourre%'; select public.moderation_conclure('comment','k9',(select entre_le from public.moderation_file where target_id = 'k9'),'publication','grave','menace',99,'masque','grave','banc/1',10,40) ->> 'suite'")" "masque"
Q "delete from public.contenus_masques where target_id like 'p_jour%' or target_id like 'p_bourre%'" >/dev/null

# ─── ⑦ Le gel ────────────────────────────────────────────────────────────────
verif "⑦ un commentaire masqué ne se réécrit plus" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'réécrit' where id = 'c2' returning 1) select count(*) from u")" "0"
verif "⑦ un commentaire libre se modifie toujours" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'retouché' where id = 'k1' returning 1) select count(*) from u")" "1"

# ─── ⑧ Contester ─────────────────────────────────────────────────────────────
verif "⑧ un autre compte ne conteste pas à la place de l'auteur" "$(COMME authenticated "$(U 1)" "select public.contester_masquage('c2')")" "f"
verif "⑧ un visiteur ne peut pas appeler" "$(COMME anon '' "select public.contester_masquage('c2')")" "REFUS"
verif "⑧ l'auteur conteste" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('c2')")" "t"
verif "⑧ une seule fois" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('c2')")" "f"
verif "⑧ contester un contenu qui n'est pas masqué ne fait rien" "$(COMME authenticated "$(U 7)" "select public.contester_masquage('k1')")" "f"
verif "⑧ la contestation est journalisée" "$(Q "select note like '%UPDATE%conteste=oui' from public.moderation_actions where target_id = 'c2' order by created_at desc limit 1")" "t"

# ─── ⑨ Trancher ──────────────────────────────────────────────────────────────
verif "⑨ le pilote rétablit" "$(Q "select public.moderation_trancher('comment', 'c2', 'retablir')::text")" '{"ok": true, "source": "agent"}'
verif "⑨ de nouveau visible de tous" "$(VOIT "$(U 1)" c2)" "1"
verif "⑨ le signalement pris en charge par le masque devient sans suite" "$(Q "select status || '/' || handled_note from public.reports where id = 'r1'")" "dismissed/rétabli par le pilote"
verif "⑨ l'auteur est prévenu du rétablissement" "$(Q "select content from public.notifications where id like 'n\_m\_r\_%' and user_id = '$(U 7)'")" "Ton commentaire est de nouveau visible de tous : après relecture, rien ne justifiait de l'avoir masqué. Désolé pour la gêne."
verif "⑨ déjà tranché : dit, rien ne change" "$(Q "select public.moderation_trancher('comment', 'c2', 'garder')::text")" '{"ok": false, "raison": "deja_decide"}'
Q "insert into public.moderation_file(target_type,target_id) values ('comment','c2')" >/dev/null
verif "⑨ rétabli, jamais remasqué par la machine" "$(CONCLURE comment c2 "$(E c2)" "'grave'" "'harcelement'" 99 masque grave)|$(VOIT "$(U 1)" c2)" '{"suite": "rien", "masque": false, "raison": "deja_tranche"}|1'
verif "⑨ rétabli, toujours gelé (comme une publication)" "$(COMME authenticated "$(U 7)" "with u as (update public.post_comments set content = 'réécrit après coup' where id = 'c2' returning 1) select count(*) from u")" "0"
verif "⑨ plus de contestation possible une fois tranché" "$(Q "select public.moderation_trancher('comment', 'k3', 'garder') ->> 'ok'")|$(COMME authenticated "$(U 7)" "select public.contester_masquage('k3')")" "true|f"
verif "⑨ gardé : reste masqué" "$(VOIT "$(U 1)" k3)" "0"
verif "⑨ une décision hors liste est refusée" "$(Q "select public.moderation_trancher('comment', 'k7', 'supprimer')" 2>&1 | grep -c 'hors liste')" "1"

# ─── ⑩ L'avis du pilote sur une remontée ─────────────────────────────────────
EX() { Q "select id from public.moderation_examens where target_id = '$1' and suite = 'a_voir' and avis is null order by id desc limit 1"; }
verif "⑩ « masquer » : masqué par le pilote, décision acquise" "$(Q "select public.moderation_avis($(EX k4), 'masquer')::text")|$(Q "select source || '/' || motif || '/' || decision from public.contenus_masques where target_id = 'k4'")|$(VOIT "$(U 1)" k4)" '{"ok": true, "masque": true}|pilote/haine/garde|0'
verif "⑩ l'auteur est prévenu, sans « automatiquement », avec la voie écrite" "$(Q "select content from public.notifications where ref_id = 'k4' and id like 'n\_m\_a\_%'")" "Ton commentaire a été masqué : propos haineux. Il reste visible pour toi seulement. Pour contester, écris à l'équipe depuis « Aide et retour »."
verif "⑩ « rien » : noté, toujours visible" "$(Q "select public.moderation_avis($(EX k5), 'rien')::text")|$(VOIT "$(U 1)" k5)" '{"ok": true, "masque": false}|1'
verif "⑩ répondre deux fois : dit" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'k5' order by id desc limit 1), 'masquer')::text")" '{"ok": false, "raison": "deja_repondu"}'
verif "⑩ une détresse masquée par le pilote : sans motif infamant" "$(Q "select public.moderation_avis((select id from public.moderation_examens where target_id = 'k1' and categorie = 'detresse'), 'masquer') ->> 'masque'")|$(Q "select coalesce(motif, 'null') from public.contenus_masques where target_id = 'k1'")" "true|null"

# ─── ⑪ Ce que le pilotage lit ────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('v1','p1','$(U 7)','à voir un'), ('v2','p1','$(U 7)','à voir deux signalé'), ('v3','p1','$(U 7)','à voir puis supprimé'), ('v4','p1','$(U 7)','je vais très mal')" >/dev/null
CONCLURE comment v1 "$(E v1)" "'douteux'" "'harcelement'" 70 a_voir doute >/dev/null
CONCLURE comment v3 "$(E v3)" "'douteux'" "'haine'" 70 a_voir doute >/dev/null
CONCLURE comment v4 "$(E v4)" "'grave'" "'detresse'" 90 a_voir detresse >/dev/null
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r2','$(U 1)','comment','v2','x')" >/dev/null
CONCLURE comment v2 "$(E v2)" "'aucune'" "'aucune'" 93 rien aucune signalement >/dev/null
Q "delete from public.post_comments where id = 'v3'" >/dev/null
COMME authenticated "$(U 7)" "select public.contester_masquage('k7')" >/dev/null
etat="$(Q "select public.moderation_etat()")"
J() { Q "select $1 from (select '$etat'::jsonb e) s"; }
verif "⑪ masques en attente : le contesté d'abord" "$(J "(e -> 'masques' -> 0 ->> 'id') || '/' || (e -> 'masques' -> 0 ->> 'conteste_le' is not null) || '/' || (e -> 'masques' -> 0 ->> 'extrait')")" "k7/true/texte 7"
verif "⑪ … et seulement ceux qui attendent une décision" "$(J "(select string_agg(x ->> 'id', ',' order by x ->> 'id') from jsonb_array_elements(e -> 'masques') x)")" "k7,k9"
verif "⑪ à voir : la détresse d'abord ; ni la cible supprimée, ni le signalé ouvert, ni ce qui a reçu un avis" "$(J "(select string_agg(x ->> 'id', ',' order by o) from jsonb_array_elements(e -> 'a_voir') with ordinality t(x, o)) || '/' || (e ->> 'a_voir_total')")" "v4,v1,k8,k6,k2/5"
verif "⑪ l'avis de l'agent accompagne le signalement encore ouvert" "$(J "e -> 'avis_signalements' -> 'comment|v2' ->> 'gravite'")|$(J "e -> 'avis_signalements' -> 'comment|v2' ->> 'confiance'")" "aucune|93"
verif "⑪ les compteurs" "$(J "(e -> 'compteurs' ->> 'examines_24h')::int > 10 and (e -> 'compteurs' ->> 'masques_24h')::int = 4")" "t"
verif "⑪ l'interrupteur" "$(Q "select public.moderation_regler(false, null)::text")|$(Q "select public.moderation_regler(true, 'observation')::text")|$(Q "select public.moderation_regler(null, 'applique') ->> 'mode'")" '{"mode": "applique", "actif": false}|{"mode": "observation", "actif": true}|applique'
verif "⑪ un mode hors liste est refusé" "$(Q "select public.moderation_regler(true, 'libre')" 2>&1 | grep -c 'hors liste')" "1"
Q "select public.moderation_noter_etalonnage('{\"ok\": true, \"forme\": \"schema\"}'); select public.moderation_battre('{\"etat\": \"ok\"}')" >/dev/null
verif "⑪ étalonnage et battement notés" "$(Q "select (etalonnage ->> 'forme') || '/' || (battement ->> 'etat') from public.moderation_reglages")" "schema/ok"

# ─── ⑫ Relâcher ──────────────────────────────────────────────────────────────
COMME authenticated "$(U 7)" "insert into public.post_comments(id,post_id,author_id,content) values ('z1','p1','$(U 7)','panne un'), ('z2','p1','$(U 7)','panne deux')" >/dev/null
COMME authenticated "$(U 1)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('r3','$(U 1)','comment','z2','x')" >/dev/null
Q "update public.moderation_file set pris_le = now(), essais = 1 where target_id in ('z1','z2')" >/dev/null
verif "⑫ après une panne : relâchée, reprise au passage suivant" "$(Q "select public.moderation_relacher('comment', 'z1', (select entre_le from public.moderation_file where target_id = 'z1'), 4, 'banc/1')")|$(Q "select (pris_le is null) || '/' || essais from public.moderation_file where target_id = 'z1'")" "t|true/1"
Q "update public.moderation_file set essais = 4 where target_id in ('z1','z2')" >/dev/null
Q "select public.moderation_relacher('comment', 'z1', (select entre_le from public.moderation_file where target_id = 'z1'), 4, 'banc/1'); select public.moderation_relacher('comment', 'z2', (select entre_le from public.moderation_file where target_id = 'z2'), 4, 'banc/1')" >/dev/null
verif "⑫ au bout des essais : le signalé remonte, l'autre sort sans bruit" "$(Q "select string_agg(target_id || ':' || suite || ':' || raison, ',' order by target_id) from public.moderation_examens where target_id in ('z1','z2')")|$(Q "select count(*) from public.moderation_file where target_id in ('z1','z2')")" "z1:rien:non_juge,z2:a_voir:non_juge|0"
verif "⑫ le signalement, lui, attend toujours le pilote" "$(Q "select status from public.reports where id = 'r3'")" "open"

# ─── ⑬ Droits ────────────────────────────────────────────────────────────────
for f in "moderation_etat()" "moderation_agent_etat()" "moderation_prendre(5, 100)" "moderation_regler(false, null)" "moderation_trancher('comment','k9','retablir')" "moderation_avis(1,'rien')" "moderation_purger()" "moderation_poser_masque('comment','k2','agent','haine',null)" "moderation_conclure('comment','k2',now(),'publication','grave','haine',99,'masque','grave','x',10,40)"; do
  verif "⑬ un compte connecté n'appelle pas ${f%%(*}" "$(COMME authenticated "$(U 1)" "select public.$f")" "REFUS"
done
verif "⑬ un visiteur non plus" "$(COMME anon '' "select public.moderation_etat()")" "REFUS"
for t in moderation_file moderation_examens moderation_reglages contenus_masques; do
  verif "⑬ un compte connecté ne lit pas $t" "$(COMME authenticated "$(U 1)" "select count(*) from public.$t")" "REFUS"
done
verif "⑬ service_role conclut…" "$(COMME service_role '' "select public.moderation_agent_etat() ->> 'actif'")" "true"
verif "⑬ … mais ne pose pas un masque en direct" "$(COMME service_role '' "select public.moderation_poser_masque('comment','k2','agent','haine',null)")" "REFUS"
verif "⑬ k2 est toujours visible" "$(VOIT "$(U 1)" k2)" "1"

# ─── ⑭ La purge de la nuit ───────────────────────────────────────────────────
Q "
update public.moderation_examens set examine_le = now() - interval '91 days' where target_id = 'p1';
insert into public.moderation_file(target_type,target_id,entre_le) values ('post','p_ancien', now() - interval '8 days');
update public.contenus_masques set masque_le = now() - interval '31 days' where target_id in ('k7','k9');
insert into public.contenus_masques(target_type,target_id,signaleurs,source) values ('comment','c_orphelin',0,'agent');
" >/dev/null
verif "⑭ la purge rend son bilan" "$(Q "select public.moderation_purger()::text")" '{"file": 1, "examens": 1, "masques_acquis": 1, "masques_orphelins": 1}'
verif "⑭ non contesté depuis 30 jours : acquis ; contesté : attend toujours le pilote" "$(Q "select string_agg(target_id || ':' || coalesce(decision, 'null'), ',' order by target_id) from public.contenus_masques where target_id in ('k7','k9')")" "k7:null,k9:garde"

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
Q "truncate banc.http; insert into public.moderation_file(target_type,target_id) values ('post','p1')" >/dev/null
JOUER >/dev/null
verif "⑮ file non vide : UN appel, vers la fonction pilotage de CE projet, action moderation" "$(Q "select count(*) || '|' || max(url) || '|' || max(body ->> 'action') || '|' || max(headers ->> 'x-passio-veille') || '|' || max(timeout_milliseconds) from banc.http")" "1|https://njkiyoklssvefstljemx.supabase.co/functions/v1/pilotage|moderation|secret-synthetique|120000"
Q "truncate banc.http; update public.moderation_file set pris_le = now()" >/dev/null
verif "⑮ tout est réservé par un passage en cours : pas de second appel" "$(Q "do \$j\$ declare c text; attendu integer; begin
  attendu := case when extract(minute from now())::integer % 30 = 0 then 1 else 0 end;
  select command into strict c from cron.job where jobname = 'moderation_passage'; execute c;
  if (select count(*) from banc.http) <> attendu then raise exception 'appels inattendus'; end if; end \$j\$; select 'ok'")" "ok"
Q "update vault.decrypted_secrets set decrypted_secret = 'fcksxofaelcdmmifnwjo' where name = 'pilotage_veille_projet'; update public.moderation_file set pris_le = null; truncate banc.http" >/dev/null
verif "⑮ Vault modifié après coup : la tâche lève, aucun appel" "$(JOUER | grep -c 'ERROR:.*projet Vault modifie')|$(Q "select count(*) from banc.http")" "1|0"
VAULT njkiyoklssvefstljemx 1 njkiyoklssvefstljemx

# ─── ⑯ Le pré-tri masque toujours ────────────────────────────────────────────
COMME authenticated "$(U 6)" "insert into public.posts(id,author_id,content) values ('p_tri','$(U 6)','publication signalée trois fois')" >/dev/null
for i in 1 2 3; do COMME authenticated "$(U $i)" "insert into public.reports(id,reporter_id,target_type,target_id,reason) values ('rt$i','$(U $i)','post','p_tri','x')" >/dev/null; done
verif "⑯ trois signalements masquent encore une publication, source « signalements »" "$(Q "select source || '/' || signaleurs from public.contenus_masques where target_id = 'p_tri'")|$(COMME authenticated "$(U 1)" "select count(*) from public.posts where id = 'p_tri'")" "signalements/3|0"
verif "⑯ l'agent ne remasque pas ce qui l'est déjà, et ne classe pas ses signalements" "$(Q "select public.moderation_conclure('post','p_tri',(select entre_le from public.moderation_file where target_id = 'p_tri'),'signalement','grave','haine',99,'masque','grave','banc/1',10,40) ->> 'raison'")|$(Q "select count(*) from public.reports where target_id = 'p_tri' and status = 'open'")" "deja_tranche|3"
verif "⑯ le pilote tranche une publication par le même geste" "$(Q "select public.moderation_trancher('post', 'p_tri', 'garder') ->> 'ok'")|$(Q "select count(*) from public.reports where target_id = 'p_tri' and status = 'handled'")" "true|3"

echo "banc agent de modération : $ok vert(s), $ko rouge(s)"
[ "$ko" -eq 0 ]
