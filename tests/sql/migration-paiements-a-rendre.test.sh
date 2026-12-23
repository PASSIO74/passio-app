#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_paiements_a_rendre_2026-12-23.sql (PostgreSQL jetable)
#   ① ANNULÉE : ses places sont marquées « à rendre » ; réactivée, elle reprend celles de qui y participe encore ;
#   ② SUPPRIMÉE avant d'avoir eu lieu : marquées. Après : rien — même repoussée au dernier moment, même avancée si les
#     gens ont eu le temps de réagir. Avancée à la dernière minute puis supprimée : marquées ;
#   ③ DÉPLACÉE d'une heure ou plus depuis la dernière date annoncée : 24 h pour réagir, jusqu'au nouveau début si elle est
#     repoussée, même après lui si elle est avancée. Un délai ouvert ne se referme pas, une semaine au plus. Payée, une
#     sortie tenue ne se redate pas ; à venir ou annulée, elle ne se range pas dans le passé, et garde une date. Les
#     autres gestes ne changent rien ;
#   ④ RETIRÉE par l'organisation avant le début : marquée, même à moins de 24 h. Partie d'elle-même : selon la règle.
#     Une page de paiement encore ouverte : toujours. Validée de nouveau à temps : la place revient ;
#   ⑤ `paiements_depart` : la même règle, seulement les places de CETTE personne ;
#   ⑥ la règle à la seconde près, et ce que la fonction Edge en lit ;
#   ⑦ l'avis dans la cloche : date changée, remboursée, en attente du solde de l'organisateur, non aboutie, rendue
#     autrement ; jamais au prix de l'argent ;
#   ⑧ aucun client ne lit ni n'appelle rien de tout cela ;
#   ⑨ sans la migration des paiements : refus nommé, rien de posé. Rejouable, sans rien démarquer ;
#   ⑩ mutants : un contrôle de la migration lève quand ce qu'il garde est défait.
# Le serveur est réglé à New York : `events.date_at` est en UTC, sans fuseau, et rien ici ne doit l'oublier.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
SOCLE="$RACINE/migrations/migration_paiements_stripe_2026-12-21.sql"
MIGRATION="$RACINE/migrations/migration_paiements_a_rendre_2026-12-23.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }

export PGOPTIONS='-c client_min_messages=warning'
PORT=$(( 7100 + RANDOM % 200 ))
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
lancer "pg_ctl -D '$BASE/data' -o \"-k '$BASE' -p $PORT -c listen_addresses='' -c timezone=America/New_York\" -l '$BASE/journal' -w start" >/dev/null
SQL=(psql -X -qAt -v ON_ERROR_STOP=1 -h "$BASE" -p "$PORT" -U postgres -d postgres)
echec() { echo "❌ $1" >&2; exit 1; }
# Le résultat attendu, comparé tel quel.
egal() { local lu; lu="$("${SQL[@]}" -c "$2")"; [ "$lu" = "$3" ] || echec "$1 — lu : « $lu », attendu : « $3 »"; }

# ── Un Supabase minimal : trois rôles, tout donné par défaut, l'identité du jeton, RLS sur les activités ;
#    les clés étrangères et la trace des participations telles qu'en production ──
"${SQL[@]}" <<'S'
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('banc.uid', true), '')::uuid $$;
create table public.profiles(id text primary key, username text);
create table public.events(id text primary key, author_id text, organizer_id text, co_organizers jsonb not null default '[]',
  title text, price double precision default 0, date_at timestamp, status text not null default 'active');
create table public.event_attendees(event_id text references public.events(id) on delete cascade, user_id text, rsvp text not null default 'going', primary key (event_id, user_id));
alter table public.events enable row level security;
create policy orga on public.events to authenticated using (author_id = auth.uid()::text) with check (author_id = auth.uid()::text);
create schema rencontres_prive;
create table rencontres_prive.accords(event_id text references public.events(id) on delete cascade, user_id text, primary key (event_id, user_id),
  foreign key (event_id, user_id) references public.event_attendees(event_id, user_id) on delete cascade);
create function rencontres_prive.bloque(a text, b text) returns boolean language sql stable as $$ select false $$;
create function rencontres_prive.inscription_tracee() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rsvp is distinct from 'going' then delete from rencontres_prive.accords where event_id = new.event_id and user_id = new.user_id; end if;
  return null;
end $$;
create trigger zz_rencontres_trace after update on public.event_attendees for each row execute function rencontres_prive.inscription_tracee();
-- Le retrait et la validation par l'organisation, comme `valider_participant` : l'accord d'abord, puis l'inscription.
create function public.retirer(ev text, qui text) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from rencontres_prive.accords where event_id = ev and user_id = qui;
  delete from public.event_attendees where event_id = ev and user_id = qui;
end $$;
create function public.valider(ev text, qui text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.event_attendees(event_id, user_id) values (ev, qui) on conflict (event_id, user_id) do update set rsvp = 'going';
  insert into rencontres_prive.accords values (ev, qui) on conflict do nothing;
end $$;
-- La cloche : un avis n'est « du serveur » que sous le réglage, et un émetteur a un débit.
create table public.notifications(id text primary key, user_id text not null, kind text, from_id text, ref_id text, content text, seen boolean, created_at timestamptz default now(), origine text);
create function public.notifications_garde() returns trigger language plpgsql as $$
begin
  new.origine := case when current_setting('passio.notification_serveur', true) = '1' then 'serveur' else 'client' end;
  if coalesce(current_setting('passio.diffusion_inscrits', true), '') <> '1' then raise exception 'rate limit'; end if;
  return new;
end $$;
create trigger garde before insert on public.notifications for each row execute function public.notifications_garde();
create function public.passio_echapper_html(t text) returns text language sql immutable as $$ select replace(replace(t, '&', '&amp;'), '<', '&lt;') $$;
S
# Des identités lisibles : `$LEA` dans le banc, un uuid en base, comme en production.
uid() { printf '%s0000000-0000-4000-8000-000000000000' "$1"; }
ORGA="$(uid a)" LEA="$(uid 1)" TOM="$(uid 2)" ANA="$(uid 3)" ZOE="$(uid 4)" MAX="$(uid 5)"

# ⑨ Sans les paiements : refus nommé, rien de posé.
if "${SQL[@]}" -f "$MIGRATION" >/dev/null 2>"$BASE/refus"; then echec "⑨ la migration passe sans event_paiements"; fi
grep -q "prerequis absent : public.event_paiements" "$BASE/refus" || echec "⑨ le refus ne nomme pas le prérequis"
egal "⑨ rien n'est resté" "select count(*) from pg_proc where proname like 'paiement%'" 0

"${SQL[@]}" -f "$SOCLE" >/dev/null
# Une place d'AVANT la migration : pas marquée, mais elle retient sa date et son recours (en UTC).
"${SQL[@]}" -c "insert into public.events(id, author_id, title, price, date_at) values ('ev_avant', '$ORGA', 'x', 15, '2027-07-14 10:00:00')" \
  -c "insert into public.event_paiements(id,event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes,statut) values ('pay_avant','ev_avant','$LEA','$ORGA','acct_o',1500,150,'paye')"
verdict_ok() { "${SQL[@]}" -F '|' -f "$1" | grep -q '^paiements_a_rendre|OK|'; }
verdict_ok "$MIGRATION" || echec "le verdict ne dit pas OK"
egal "une place d'avant" "select a_rendre_le is null, activite_le at time zone 'utc', annoncee_le = activite_le, recours_jusqu_au at time zone 'utc' from public.event_paiements where id = 'pay_avant'" "t|2027-07-14 10:00:00|t|2027-07-13 10:00:00"

# Six activités, chacune avec une place payée (Léa), une en cours (Tom), une abandonnée (Ana) et une remboursée (Zoé).
semer() {
  "${SQL[@]}" -v orga="$ORGA" -v lea="$LEA" -v tom="$TOM" -v ana="$ANA" -v zoe="$ZOE" <<'S'
delete from public.event_paiements; delete from public.events; delete from public.event_paiements;
insert into public.events(id, author_id, title, price, date_at)
select x.id, :'orga', x.id, 15, (now() at time zone 'utc') + x.dans
  from (values ('demain', interval '26 hours'), ('ce_soir', interval '5 hours'), ('commencee', interval '-10 minutes'),
               ('passee', interval '-3 days'), ('temoin', interval '9 days'), ('sans_date', null)) x(id, dans);
insert into public.event_attendees(event_id, user_id) select e.id, s.qui from public.events e, (values (:'lea'), (:'tom')) s(qui);
insert into rencontres_prive.accords(event_id, user_id) select event_id, user_id from public.event_attendees;
insert into public.event_paiements(id, event_id, user_id, organisateur_id, stripe_account_id, montant_centimes, commission_centimes, statut)
select 'pay_' || e.id || '_' || s.statut, e.id, s.qui, :'orga', 'acct_o', 1500, 150, s.statut
  from public.events e, (values (:'lea', 'paye'), (:'tom', 'en_cours'), (:'ana', 'abandonne'), (:'zoe', 'rembourse')) s(qui, statut);
S
}
# Les places marquées. Les abandonnées le sont aussi (si la banque les encaisse quand même) : lues à part, elles alourdiraient tout.
marquees() { "${SQL[@]}" -c "select coalesce(string_agg(replace(id, 'pay_', ''), ' ' order by id), '') from public.event_paiements where a_rendre_le is not null and statut <> 'abandonne'"; }
attendu() { local lu; lu="$(marquees)"; [ "$lu" = "$2" ] || echec "$1 : lu « $lu », attendu « $2 »"; }
# Un geste fait avec le jeton de quelqu'un, sans aucun droit sur les paiements.
par() { "${SQL[@]}" -c "set role authenticated; select set_config('banc.uid', '$1', false); $2" >/dev/null; }
orga() { par "$ORGA" "$1"; }
deplacer() { orga "update public.events set date_at = (now() at time zone 'utc') + interval '$2' where id = '$1'"; }
# Le temps passe : tout ce qui est daté recule, sans réveiller un seul déclencheur.
plus_tard() {
  "${SQL[@]}" -c "set session_replication_role = replica" -c "update public.events set date_at = date_at - interval '$1'" \
    -c "update public.event_paiements set activite_le = activite_le - interval '$1', annoncee_le = annoncee_le - interval '$1', recours_jusqu_au = recours_jusqu_au - interval '$1', a_rendre_le = a_rendre_le - interval '$1'"
}

# ① Annuler marque ; réactiver reprend.
semer
orga "update public.events set status = 'cancelled' where id = 'demain'"
attendu "① annulée" "demain_en_cours demain_paye"
egal "① une page abandonnée aussi, si la banque l'encaisse quand même" "select a_rendre_le is not null from public.event_paiements where id = 'pay_demain_abandonne'" t
orga "update public.events set status = 'cancelled', title = 'encore' where id = 'demain'"
attendu "① annulée deux fois" "demain_en_cours demain_paye"
orga "update public.events set status = 'active' where id = 'demain'"
attendu "① réactivée" ""
# Annulée APRÈS avoir eu lieu : c'est l'organisation qui le dit, tout le monde est remboursé.
orga "update public.events set status = 'cancelled' where id = 'passee'"
attendu "① annulée après coup" "passee_en_cours passee_paye"
# Remboursée entre-temps : la réactivation ne la touche pas.
"${SQL[@]}" -c "update public.event_paiements set statut = 'rembourse' where id = 'pay_passee_paye'"
orga "update public.events set status = 'active' where id = 'passee'"
attendu "① une place déjà rendue garde sa marque" "passee_paye"
# Annulée, puis réactivée quand sa date est passée : elle n'a pas eu lieu, l'argent reste dû.
semer
orga "update public.events set status = 'cancelled' where id = 'ce_soir'"; plus_tard "6 hours"
orga "update public.events set status = 'active' where id = 'ce_soir'"
attendu "① réactivée après sa date" "ce_soir_en_cours ce_soir_paye"
# Reculer sa date tant qu'elle est annulée, pour la dire tenue : refusé, en deux gestes comme en un.
semer
orga "update public.events set status = 'cancelled' where id = 'ce_soir'"; plus_tard "6 hours"
if orga "update public.events set date_at = date_at - interval '1 day' where id = 'ce_soir'" 2>"$BASE/refus"; then echec "① annulée, elle se range dans le passé"; fi
grep -q "activite_payee_passee" "$BASE/refus" || echec "① le refus ne se nomme pas"
if orga "update public.events set date_at = date_at - interval '1 day', status = 'active' where id = 'ce_soir'" 2>/dev/null; then echec "① réactivée dans le passé d'un seul geste"; fi
attendu "① reculée : refusé" "ce_soir_en_cours ce_soir_paye"
# Payée pour ce soir, tenue plus tôt, annulée par erreur puis réactivée avant l'heure payée : elle a eu lieu.
semer
deplacer ce_soir "1 hour"; plus_tard "2 hours"
"${SQL[@]}" -c "update public.event_paiements set recours_jusqu_au = now() - interval '1 minute' where event_id = 'ce_soir'"
orga "update public.events set status = 'cancelled' where id = 'ce_soir'; update public.events set status = 'active' where id = 'ce_soir'"
attendu "① avancée, tenue, annulée par erreur puis réactivée" ""
# Tom s'était désinscrit : que Léa annule puis se ravise ne lui reprend rien.
semer
par "$TOM" "delete from public.event_attendees where event_id = 'demain' and user_id = '$TOM'"
orga "update public.events set status = 'cancelled' where id = 'demain'; update public.events set status = 'active' where id = 'demain'"
attendu "① réactivée : qui n'y participe plus reste remboursé" "demain_en_cours"

# ② Supprimer : avant le début, marquées ; commencée ou passée, non ; déjà annulée, elles le restent.
semer
orga "delete from public.events where id in ('demain', 'ce_soir', 'commencee', 'passee', 'sans_date')"
attendu "② supprimées" "ce_soir_en_cours ce_soir_paye demain_en_cours demain_paye sans_date_en_cours sans_date_paye"
semer
orga "update public.events set status = 'cancelled' where id = 'passee'; delete from public.events where id = 'passee'"
attendu "② annulée puis supprimée" "passee_en_cours passee_paye"
# Avancée de neuf jours à trois, TENUE, puis rangée une fois le délai de chacun passé : elle a eu lieu, l'argent reste.
# Retirer quelqu'un après coup, pareil.
semer
deplacer temoin "3 days"; plus_tard "169 hours"
orga "select public.retirer('temoin', '$TOM')"
"${SQL[@]}" -c "update public.event_paiements set statut = 'paye', a_rendre_le = null where id = 'pay_temoin_en_cours'"
orga "delete from public.events where id = 'temoin'"
attendu "② avancée, tenue, puis supprimée" ""
# Repoussée de deux heures cinq heures avant, tenue, puis rangée le soir même : elle a eu lieu, l'argent reste.
semer
deplacer ce_soir "7 hours"; plus_tard "8 hours"
orga "delete from public.events where id = 'ce_soir'"
attendu "② repoussée au dernier moment, tenue, puis supprimée" ""
# Avancée à la dernière minute, puis supprimée aussitôt : l'argent ne reste pas.
semer
deplacer temoin "1 minute"; attendu "② avancée : rien d'office" ""; plus_tard "2 minutes"
orga "delete from public.events where id = 'temoin'"
attendu "② avancée à tout de suite, puis supprimée" "temoin_en_cours temoin_paye"
# Un « Payer » arrivé juste après l'annulation (sa place n'a pas vu le déclencheur) : la suppression la marque.
semer
"${SQL[@]}" -c "delete from public.event_paiements where event_id = 'passee'; update public.events set status = 'cancelled' where id = 'passee'"
"${SQL[@]}" -c "insert into public.event_paiements(id,event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes) values ('pay_tard','passee','$LEA','$ORGA','acct_o',1500,150)"
orga "delete from public.events where id = 'passee'"
attendu "② place d'après l'annulation" "tard"
# Le chemin de la suppression de COMPTE : service_role, par auteur, sans jeton.
semer
"${SQL[@]}" -c "set role service_role; delete from public.events where author_id = '$ORGA'"
attendu "② compte de l'organisateur supprimé" "ce_soir_en_cours ce_soir_paye demain_en_cours demain_paye sans_date_en_cours sans_date_paye temoin_en_cours temoin_paye"

# ③ La date change. `recours id` : les heures qui restent à la personne pour se faire rembourser seule.
recours() { "${SQL[@]}" -c "select coalesce(round(extract(epoch from recours_jusqu_au - now()) / 3600)::text, '-') || ' ' || public.paiement_remboursable('active', recours_jusqu_au) from public.event_paiements where id = 'pay_$1_paye'"; }
date_changee() { semer; deplacer "$1" "$2"; local lu; lu="$(recours "$1")"; [ "$lu" = "$3" ] || echec "③ $1 → $2 : lu « $lu », attendu « $3 »"; }
semer; [ "$(recours temoin)" = "192 true" ] || echec "③ sans changement : 24 h avant — « $(recours temoin) »"
date_changee temoin "20 days" "456 true"      # repoussée : le délai suit la nouvelle date
date_changee temoin "5 days" "168 true"       # avancée : les huit jours qu'elle avait, bornés à une semaine
date_changee temoin "1 minute" "168 true"
date_changee demain "20 hours" "24 true"      # il lui restait deux heures : 24 h au moins
date_changee ce_soir "3 hours" "24 true"
# Avancée deux fois : le délai ne se rallonge pas.
semer; deplacer temoin "5 days"; plus_tard "2 days"; deplacer temoin "1 day"
[ "$(recours temoin)" = "120 true" ] || echec "③ avancée deux fois : « $(recours temoin) »"
date_changee ce_soir "7 hours" "7 true"       # repoussée : jusqu'au nouveau début, pas après y être allée
date_changee ce_soir "330 minutes" "-19 false"  # une demi-heure de décalage : rien ne change
# Deux petits décalages font un grand : c'est la date PAYÉE qui compte.
semer; deplacer ce_soir "350 minutes"; deplacer ce_soir "400 minutes"
[ "$(recours ce_soir)" = "7 true" ] || echec "③ deux petits décalages : « $(recours ce_soir) »"
semer; deplacer ce_soir "250 minutes"; deplacer ce_soir "200 minutes"
[ "$(recours ce_soir)" = "24 true" ] || echec "③ deux petites avances : « $(recours ce_soir) »"
# Repoussée à minuit, puis ramenée à 19 h : plus tard que la date payée, mais plus tôt que ce qu'elle vient de lire.
semer; deplacer ce_soir "12 hours"; deplacer ce_soir "7 hours"
[ "$(recours ce_soir)" = "24 true" ] || echec "③ repoussée puis ramenée : « $(recours ce_soir) »"
# Repoussée, puis ramenée de vingt minutes : une correction, pas une sortie avancée.
semer; deplacer ce_soir "7 hours"; deplacer ce_soir "400 minutes"
[ "$(recours ce_soir)" = "7 true" ] || echec "③ repoussée puis corrigée : « $(recours ce_soir) »"
# Avancée à ce soir, puis décalée de deux heures : toujours bien plus tôt que ce qu'elle a payé.
semer; deplacer temoin "3 hours"; deplacer temoin "5 hours"
[ "$(recours temoin)" = "168 true" ] || echec "③ avancée puis décalée : « $(recours temoin) »"
# Tenue, puis redatée alors que le délai de chacun court encore : une date tapée de travers se corrige.
plus_tard "1 day"; deplacer temoin "8 days"
[ "$(recours temoin)" = "168 true" ] || echec "③ avancée par erreur, puis corrigée : « $(recours temoin) »"
# Revenue à la date payée : elle a lu l'autre entre-temps. Repoussée d'un mois, ramenée deux heures avant : elle la manque.
semer; deplacer ce_soir "12 hours"; deplacer ce_soir "5 hours"
[ "$(recours ce_soir)" = "24 true" ] || echec "③ revenue à sa date : « $(recours ce_soir) »"
semer; deplacer temoin "40 days"; plus_tard "214 hours"; deplacer temoin "2 hours"
[ "$(recours temoin)" = "168 true" ] || echec "③ repoussée d'un mois, ramenée à la dernière minute : « $(recours temoin) »"
deplacer temoin "125 minutes"
[ "$(recours temoin)" = "168 true" ] || echec "③ … puis corrigée de cinq minutes : « $(recours temoin) »"
# Avancée par erreur, remise aussitôt à sa date : la règle ordinaire.
semer; deplacer temoin "3 days"; deplacer temoin "9 days"
[ "$(recours temoin)" = "192 true" ] || echec "③ avancée puis remise à sa date : « $(recours temoin) »"
# Repoussée de deux jours, tout le monde a eu le temps de dire non. Le dernier jour, une correction ne rouvre rien.
semer; deplacer demain "3 days"; plus_tard "50 hours"; deplacer demain "1330 minutes"
[ "$(recours demain)" = "-2 false" ] || echec "③ corrigée de dix minutes le dernier jour : « $(recours demain) »"
# Née sans date, elle n'attend rien ; payée, elle ne perd pas la sienne.
semer
[ "$(recours sans_date)" = "- true" ] || echec "③ sans date : « $(recours sans_date) »"
if orga "update public.events set date_at = null where id = 'temoin'" 2>"$BASE/refus"; then echec "③ une sortie payée perd sa date"; fi
grep -q "activite_payee_passee" "$BASE/refus" || echec "③ le refus ne se nomme pas (sans date)"
orga "update public.events set date_at = (now() at time zone 'utc') + interval '3 hours' where id = 'sans_date'"
[ "$(recours sans_date)" = "168 true" ] || echec "③ une date arrive enfin : « $(recours sans_date) »"
# Une sortie payée qui a eu lieu ne se redate pas à la semaine prochaine ; sans place payée, elle reste libre.
semer
redater() { orga "update public.events set date_at = (now() at time zone 'utc') + interval '7 days' where id = '$1'" 2>"$BASE/refus"; }
if redater passee; then echec "③ une sortie payée et tenue se redate"; fi
grep -q "activite_payee_passee" "$BASE/refus" || echec "③ le refus ne se nomme pas"
"${SQL[@]}" -c "update public.event_paiements set statut = 'rembourse' where event_id = 'passee' and statut = 'paye'"
redater passee || echec "③ sans place payée, une sortie passée doit pouvoir se redater"
# À venir et payée, elle ne se range pas dans le passé (l'app l'interdit, pas l'API) : l'argent resterait sans un mot.
ranger() { orga "update public.events set date_at = (now() at time zone 'utc') - interval '1 minute' where id = 'temoin'" 2>"$BASE/refus"; }
if ranger; then echec "③ une sortie payée se range dans le passé avant d'avoir eu lieu"; fi
grep -q "activite_payee_passee" "$BASE/refus" || echec "③ le refus ne se nomme pas (passé)"
"${SQL[@]}" -c "update public.event_paiements set statut = 'rembourse' where event_id = 'temoin' and statut = 'paye'"
ranger || echec "③ sans place payée, la date est libre"
# Corrigée après coup, vers une autre date passée : libre, et personne n'y gagne un recours.
semer
orga "update public.events set date_at = date_at - interval '1 day' where id = 'commencee'"
[ "$(recours commencee)" = "-24 false" ] || echec "③ corrigée après coup : « $(recours commencee) »"
# Les autres gestes ne marquent rien.
semer
orga "update public.events set title = 'x', price = 20, date_at = date_at + interval '1 day' where id in ('demain', 'temoin'); update public.events set status = 'active' where id = 'demain'"
par "$LEA" "update public.event_attendees set rsvp = 'going' where event_id = 'demain' and user_id = '$LEA'"
attendu "③ un autre geste" ""

# ④ L'organisation retire quelqu'un : avant le début, toujours ; après, non. Personne d'autre n'est touché.
semer
orga "select public.retirer(id, '$LEA') from public.events"
attendu "④ Léa retirée partout" "ce_soir_paye demain_paye sans_date_paye temoin_paye"
# Bloquée : ce sont les INSCRIPTIONS qui partent, l'accord suit par la clé étrangère.
semer
"${SQL[@]}" -c "update public.event_paiements set statut = 'paye' where id = 'pay_ce_soir_en_cours'"
orga "delete from public.event_attendees where event_id = 'ce_soir' and user_id = '$TOM'"
attendu "④ Tom bloqué à cinq heures du début" "ce_soir_en_cours"
# Elle s'en va d'elle-même : 24 h avant (désinscrite, ou « peut-être »), pas après.
semer
par "$LEA" "delete from public.event_attendees where user_id = '$LEA' and event_id in ('demain', 'ce_soir', 'commencee', 'passee')"
par "$LEA" "update public.event_attendees set rsvp = 'maybe' where user_id = '$LEA' and event_id = 'temoin'"
attendu "④ Léa s'en va" "demain_paye temoin_paye"
# Tom aussi, sans avoir payé : sa page encore ouverte ne vaudrait plus rien, quel que soit le moment.
semer
par "$TOM" "delete from public.event_attendees where user_id = '$TOM' and event_id in ('demain', 'ce_soir')"
attendu "④ Tom s'en va, page ouverte" "ce_soir_en_cours demain_en_cours"
# Avancée à ce soir : elle peut partir et récupérer son argent.
semer
deplacer temoin "6 hours"
par "$LEA" "delete from public.event_attendees where user_id = '$LEA' and event_id = 'temoin'"
attendu "④ Léa s'en va après un changement de date" "temoin_paye"
# Le serveur, sans personne derrière : la purge d'un compte a déjà décidé (`paiements_depart`).
semer
"${SQL[@]}" -c "set role service_role; delete from public.event_attendees where user_id = '$LEA'"
attendu "④ purge sans jeton" ""
# Elle revient et l'organisation la valide avant que l'argent soit parti : sa place vaut toujours.
semer
par "$LEA" "delete from public.event_attendees where user_id = '$LEA' and event_id in ('demain', 'temoin')"
par "$TOM" "delete from public.event_attendees where user_id = '$TOM' and event_id = 'demain'"
orga "select public.valider('demain', '$LEA')"
attendu "④ Léa revenue demain, pas au témoin" "demain_en_cours temoin_paye"
"${SQL[@]}" -c "update public.event_paiements set remboursement = 'echoue', remboursement_le = now(), a_rendre_le = null where id = 'pay_temoin_paye'"
orga "select public.valider('temoin', '$LEA')"
egal "④ remboursement rejeté, puis Léa revenue : plus rien à lui rendre" "select a_rendre_le is null and remboursement is null and remboursement_le is null and statut = 'paye' from public.event_paiements where id = 'pay_temoin_paye'" t
semer
orga "update public.events set status = 'cancelled' where id = 'demain'; select public.retirer('demain', '$LEA'); select public.valider('demain', '$LEA')"
attendu "④ validée de nouveau sur une activité annulée : toujours due" "demain_en_cours demain_paye"
# La dette court depuis le premier motif, quoi qu'il arrive ensuite : la veille compte en heures avant de le dire.
anciennes() { egal "$1" "select count(*) from public.event_paiements where user_id = '$LEA' and a_rendre_le < now() - interval '1 hour'" 1; }
semer
par "$LEA" "delete from public.event_attendees where user_id = '$LEA' and event_id = 'demain'"; plus_tard "2 hours"
orga "update public.events set status = 'cancelled' where id = 'demain'"
anciennes "④ partie, puis l'activité annulée"
orga "delete from public.events where id = 'demain'"
anciennes "④ partie, puis l'activité supprimée"
semer
orga "update public.events set status = 'cancelled' where id = 'demain'"; plus_tard "2 hours"
orga "select public.retirer('demain', '$LEA')"
anciennes "④ annulée, puis Léa retirée"
# Un remboursement que la banque a rejeté ne repart jamais tout seul.
semer
"${SQL[@]}" -c "update public.event_paiements set remboursement = 'echoue' where user_id = '$LEA'"
orga "select public.retirer('temoin', '$LEA'); update public.events set status = 'cancelled' where id = 'demain'; delete from public.events where id = 'ce_soir'"
attendu "④⑤ rejeté par la banque : aucun nouvel essai" "ce_soir_en_cours demain_en_cours"
egal "⑤ rejeté par la banque : le départ non plus" "select public.paiements_depart('$LEA')" 0

# ⑤ La personne qui a payé supprime son compte.
semer
"${SQL[@]}" -c "insert into public.event_paiements(id,event_id,user_id,organisateur_id,stripe_account_id,montant_centimes,commission_centimes,statut) values ('pay_autre','temoin','$MAX','$ORGA','acct_o',1500,150,'paye')"
"${SQL[@]}" -c "delete from public.event_paiements where event_id = 'sans_date'"
egal "⑤ deux places de Léa sont remboursables (demain, témoin)" "set role service_role; select public.paiements_depart('$LEA')" 2
attendu "⑤ départ" "demain_paye temoin_paye"
egal "⑤ rejouée : plus rien à marquer" "set role service_role; select public.paiements_depart('$LEA')" 0
egal "⑤ Tom n'a rien payé…" "select public.paiements_depart('$TOM')" 0
attendu "⑤ … mais ses pages ouvertes ne vaudront plus rien" "ce_soir_en_cours commencee_en_cours demain_en_cours demain_paye passee_en_cours temoin_en_cours temoin_paye"
orga "update public.events set status = 'cancelled' where id = 'ce_soir'"
"${SQL[@]}" -c "update public.event_paiements set a_rendre_le = null"
egal "⑤ annulée : remboursable jusqu'au bout" "select public.paiements_depart('$LEA')" 3
egal "⑤ une personne sans place" "select public.paiements_depart('personne')" 0
egal "⑤ une place déjà rendue ne se marque pas" "select public.paiements_depart('$ZOE') + (select count(*) from public.event_paiements where user_id = '$ZOE' and a_rendre_le is not null)" 0

# ⑥ La règle, à la seconde près.
egal "⑥ remboursable jusqu'à la seconde dite" "select public.paiement_remboursable('active', now()), public.paiement_remboursable('active', now() - interval '1 second')" "t|f"
egal "⑥ annulée : toujours" "select public.paiement_remboursable('cancelled', now() - interval '3 days')" t
devant() { egal "⑥ devant nous : date $1, recours $2" "select public.paiement_a_venir((now() at time zone 'utc') + interval '$1', now() + interval '$2')" "$3"; }
devant "0 seconds" "-24 hours" f
devant "1 second" "-23 hours" t
devant "-6 hours" "18 hours" t      # avancée à la dernière minute
devant "-6 hours" "-1 second" f
egal "⑥ sans aucune date" "select public.paiement_a_venir(null, null)" t
# Ce que la fonction Edge lit de la place vivante.
semer
lu() { "${SQL[@]}" -c "set role service_role; select concat_ws(' ', c->>'statut', c->>'remboursable', c->>'deplacee', (c->>'a_rendre_le')::timestamptz <= now(), c->>'remboursement', round(extract(epoch from (c->>'recours_jusqu_au')::timestamptz - now()) / 3600)) from (select public.paiement_contexte('$1', '$2')->'paiement' as c) x"; }
lit() { local vu; vu="$(lu "$2" "$3")"; [ "$vu" = "$4" ] || echec "⑥ contexte, $1 : lu « $vu », attendu « $4 »"; }
lit "à 26 h" demain "$LEA" "paye true false 2"
lit "à 5 h" ce_soir "$LEA" "paye false false -19"
lit "sans date" sans_date "$LEA" "paye true false"
deplacer temoin "6 hours"; lit "avancée à ce soir" temoin "$LEA" "paye true true 168"
orga "update public.events set status = 'cancelled' where id = 'ce_soir'"
lit "annulée" ce_soir "$LEA" "paye true false t -19"
lit "annulée, page ouverte" ce_soir "$TOM" "en_cours true false t -19"
"${SQL[@]}" -c "update public.event_paiements set remboursement = 'echoue', a_rendre_le = null where id = 'pay_ce_soir_paye'"
lit "rejeté par la banque" ce_soir "$LEA" "paye true false echoue -19"

# ⑦ La cloche. Deux personnes ont un profil ; Tom n'en a plus.
"${SQL[@]}" -c "insert into public.profiles values ('$LEA', 'Léa'), ('$ORGA', 'Orga')"
cloche() { "${SQL[@]}" -c "select coalesce(string_agg(replace(id, 'n_pi_', '') || ':' || case user_id when '$LEA' then 'lea' when '$ORGA' then 'orga' end || ':' || kind || ':' || origine || ':' || seen || ':' || ref_id || ':' || coalesce(substring(content from 'remboursée en entier|remboursé autrement|n’a pas abouti|est demandé|solde Stripe|peux te faire rembourser'), '?'), ' ' order by id), '') from public.notifications"; }
sonne() { local vu; vu="$(cloche)"; [ "$vu" = "$2" ] || echec "⑦ $1 : lu « $vu », attendu « $2 »"; }
statut() { "${SQL[@]}" -c "set role service_role; update public.event_paiements set $2 where id = 'pay_$1'"; }
semer
"${SQL[@]}" -c "update public.event_paiements set titre = 'Vélo <b>& co' where event_id = 'temoin'"
statut temoin_paye "statut = 'rembourse'"
sonne "remboursée" "pay_pay_temoin_paye:lea:event_update:serveur:false:temoin:remboursée en entier"
egal "⑦ le titre est échappé" "select content like '%« Vélo &lt;b>&amp; co »%' from public.notifications" t
"${SQL[@]}" -c "update public.notifications set seen = true, created_at = now() - interval '1 day'"
statut temoin_paye "statut = 'paye', remboursement = 'echoue'"
sonne "non aboutie : les deux le savent" "pay_pay_temoin_paye:lea:event_update:serveur:false:temoin:n’a pas abouti payo_pay_temoin_paye:orga:event_update:serveur:false:temoin:n’a pas abouti"
egal "⑦ réécrit, l'avis est neuf" "select bool_and(created_at > now() - interval '1 minute') from public.notifications" t
statut temoin_paye "statut = 'rembourse', remboursement = 'autrement'"
sonne "rendue autrement : la personne le lit" "pay_pay_temoin_paye:lea:event_update:serveur:false:temoin:remboursé autrement payo_pay_temoin_paye:orga:event_update:serveur:false:temoin:n’a pas abouti"
"${SQL[@]}" -c "delete from public.notifications"
statut temoin_paye "remboursement = null"
sonne "finalement rendue par Stripe" "pay_pay_temoin_paye:lea:event_update:serveur:false:temoin:remboursée en entier"
# Elle avait repayé entre-temps : la place en échec reste « remboursée » (deux places vivantes n'existent pas), et le dit.
statut temoin_paye "remboursement = 'echoue'"
sonne "non aboutie après avoir repayé" "pay_pay_temoin_paye:lea:event_update:serveur:false:temoin:n’a pas abouti payo_pay_temoin_paye:orga:event_update:serveur:false:temoin:n’a pas abouti"
# Le solde Stripe de l'organisateur est vide : Stripe garde la demande, chacun sait ce qu'il attend. Puis l'argent part.
"${SQL[@]}" -c "delete from public.notifications"
statut ce_soir_paye "statut = 'rembourse', remboursement = 'attend'"
sonne "en attente du solde" "pay_pay_ce_soir_paye:lea:event_update:serveur:false:ce_soir:est demandé paya_ce_soir:orga:event_update:serveur:false:ce_soir:solde Stripe"
"${SQL[@]}" -c "delete from public.notifications"
statut ce_soir_paye "statut = 'rembourse', remboursement = 'attend', maj = now()"
sonne "toujours en attente : rien de neuf à dire" ""
statut ce_soir_paye "remboursement = null"
sonne "le solde est revenu" "pay_pay_ce_soir_paye:lea:event_update:serveur:false:ce_soir:remboursée en entier"
# La date change : la base le dit à qui a payé, même si l'app de l'organisateur se tait. Ni pour une demi-heure, ni à qui
# n'a qu'une page ouverte, ni sur une activité annulée.
semer; "${SQL[@]}" -c "delete from public.notifications"
"${SQL[@]}" -c "update public.event_paiements set user_id = '$ORGA' where id = 'pay_demain_en_cours'"
deplacer ce_soir "330 minutes"; deplacer demain "3 days"
sonne "date changée" "payd_pay_demain_paye:lea:event_update:serveur:false:demain:peux te faire rembourser"
# L'avis dit jusqu'à quand, à l'heure de Paris, et suit chaque changement.
echeance() { egal "⑦ l'échéance écrite est la vraie : $1" "select coalesce(string_agg((n.content like '%jusqu’au ' || to_char(p.recours_jusqu_au at time zone 'Europe/Paris', 'DD/MM') || ' à ' || to_char(p.recours_jusqu_au at time zone 'Europe/Paris', 'HH24') || 'h' || to_char(p.recours_jusqu_au at time zone 'Europe/Paris', 'MI') || '.')::text, ' '), '') from public.notifications n join public.event_paiements p on 'n_pi_payd_' || p.id = n.id" "$2"; }
echeance "date changée" true
deplacer demain "26 hours"; echeance "revenue à la date payée" true
semer; "${SQL[@]}" -c "delete from public.notifications"
deplacer temoin "90 days"; "${SQL[@]}" -c "delete from public.notifications"
deplacer temoin "9 days"; echeance "revenue de loin à la date payée" true
deplacer temoin "12970 minutes"; echeance "puis décalée de dix minutes" true
semer; "${SQL[@]}" -c "delete from public.notifications"; deplacer demain "1530 minutes"
sonne "une demi-heure plus tôt : rien à dire" ""
# Le délai passé, une petite correction ne promet plus rien.
semer; deplacer demain "3 days"; plus_tard "50 hours"; "${SQL[@]}" -c "update public.notifications set seen = true"
deplacer demain "1330 minutes"
egal "⑦ délai passé : l'avis ne bouge plus" "select string_agg(seen::text, ' ') from public.notifications" true
"${SQL[@]}" -c "delete from public.notifications"
orga "update public.events set status = 'cancelled' where id = 'temoin'"; deplacer temoin "3 days"
sonne "date changée sur une activité annulée : l'argent est déjà en route" ""
# Rien pour ce qui ne la concerne pas ; et un avis impossible ne retient pas l'argent.
semer
"${SQL[@]}" -c "delete from public.notifications"
statut demain_paye "statut = 'paye', a_rendre_le = now()"; statut demain_en_cours "statut = 'abandonne'"; statut demain_en_cours "statut = 'rembourse'"
sonne "marquée, abandonnée, ou Tom sans profil : silence" ""
statut ce_soir_en_cours "statut = 'paye', remboursement = 'echoue'"
sonne "Tom n'a plus de compte : l'organisation le sait quand même" "payo_pay_ce_soir_en_cours:orga:event_update:serveur:false:ce_soir:n’a pas abouti"
"${SQL[@]}" -c "alter table public.notifications rename to notifications_absente"
statut demain_paye "statut = 'rembourse'" 2>/dev/null
"${SQL[@]}" -c "alter table public.notifications_absente rename to notifications"
egal "⑦ sans cloche, l'argent est quand même dit rendu" "select statut from public.event_paiements where id = 'pay_demain_paye'" rembourse
egal "⑦ les réglages du serveur ne restent pas allumés" "begin; update public.event_paiements set statut = 'rembourse' where id = 'pay_sans_date_paye'; select coalesce(current_setting('passio.notification_serveur', true), '') || coalesce(current_setting('passio.diffusion_inscrits', true), ''); rollback" ""

# ⑧ Aucun client ne lit ni n'appelle rien de tout cela.
for role in anon authenticated; do
  for requete in "select 1 from public.event_paiements" "select public.paiements_depart('$LEA')" "select public.paiement_contexte('demain', '$LEA')" \
      "select public.paiement_remboursable('active', now())" "select public.paiement_a_venir(now()::timestamp, now())"; do
    if "${SQL[@]}" -c "set role $role; $requete" >/dev/null 2>"$BASE/refus"; then echec "⑧ $role a pu : $requete"; fi
    grep -q "permission denied" "$BASE/refus" || echec "⑧ $role : refus inattendu pour « $requete »"
  done
done

# ⑨ Rejouable : une seconde application garde les marques, les dates et les recours.
semer
orga "update public.events set status = 'cancelled' where id = 'demain'"; deplacer temoin "6 hours"
photo() { "${SQL[@]}" -c "select md5(string_agg(concat_ws('|', id, statut, activite_le, annoncee_le, recours_jusqu_au, a_rendre_le), ',' order by id)) from public.event_paiements"; }
avant="$(photo)"
verdict_ok "$MIGRATION" || echec "⑨ la migration ne se rejoue pas"
[ "$(photo)" = "$avant" ] || echec "⑨ rejouée, elle change des places"
egal "⑨ un seul exemplaire de chaque déclencheur" "select count(*) from pg_trigger where tgname like 'trg_paiements_%'" 7

# ⑩ Mutants : la migration sans un de ses gestes doit LEVER par son contrôle, et ne rien laisser.
mutant() {  # nom, motif sed, message attendu
  sed -E "$2" "$MIGRATION" > "$BASE/mutant.sql"
  cmp -s "$MIGRATION" "$BASE/mutant.sql" && echec "⑩ $1 : le mutant est identique à la migration"
  "${SQL[@]}" >/dev/null <<'S'
do $$ declare t record; begin
  for t in select tgname, tgrelid::regclass as sur from pg_trigger where tgname like 'trg_paiements_%' loop execute format('drop trigger %I on %s', t.tgname, t.sur); end loop;
  for t in select oid::regprocedure as f from pg_proc where proname like 'paiement%' loop execute 'drop function ' || t.f; end loop;
end $$;
S
  if "${SQL[@]}" -f "$BASE/mutant.sql" >/dev/null 2>"$BASE/refus"; then echec "⑩ $1 : passé inaperçu"; fi
  grep -q "$3" "$BASE/refus" || echec "⑩ $1 : refus sans son message : $(cat "$BASE/refus")"
}
for d in activite_supprimee activite_annulee activite_deplacee place_perdue place_retrouvee date_payee avis; do
  mutant "trg_paiements_$d oublié" "/^create trigger trg_paiements_$d/,/;\$/d" "il manque un déclencheur"
done
mutant "paiements_depart ouverte aux comptes" 's/^grant execute on function public.paiements_depart\(text\)(.*) to service_role;/grant execute on function public.paiements_depart(text)\1 to service_role, authenticated;/' "réservée au serveur"
mutant "droits par défaut laissés" '/^revoke all on function/,/;$/d' "réservée au serveur"
mutant "le recours d'une activité annulée oublié" "s/coalesce\(p_status = 'cancelled', false\) or //" "ne dit pas juste"
mutant "la plus proche des deux dates" 's/greatest\(p_date/least(p_date/' "ne dit pas juste"

echo "✅ Paiements « à rendre » : annulation, suppression, date changée, retrait, départ, retour, avis, droits, rejeu, 11 mutants."
