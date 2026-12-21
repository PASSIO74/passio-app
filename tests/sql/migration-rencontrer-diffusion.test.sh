#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migration_rencontrer_diffusion_2026-11-28.sql (et son retour arrière)
#
# Sur un PostgreSQL JETABLE, avec les définitions de PRODUCTION relues au
# catalogue le 2026-11-28 (corps recopiés à l'identique par le générateur : le
# banc vérifie leurs empreintes md5 contre celles de la garde) — la chaîne des
# déclencheurs de `notifications` (origine, preuve, texte, débit, barrière de
# suppression, diffusion en direct), les débits, et les trois réécritures
# (`prevenir_inscrits_activite`, `promouvoir_attente`, `promouvoir_file`).
# `realtime.send` est une doublure qui ENREGISTRE chaque envoi (`realtime.envois`).
#   ⓪ AVANT : les défauts se REPRODUISENT — une discussion de 100 : la boucle
#      du client écrit 60 lignes, 39 refusées (P0001) ; une seconde annulation
#      et une seconde promotion réécrivent la ligne sans la rediffuser, et
#      `push_le` reste posé
#   ① la migration s'applique (verdict OK), se REJOUE
#   ② APRÈS : la base écrit TOUTES les lignes (hors sourdine, blocage, compte en
#      suppression ; préfixes en collision séparés), une seule diffusion par
#      conversation et par expéditeur en 5 min, membre ET auteur exigés, texte
#      dérivé sans contenu, budget du jour ; la réécriture rediffuse et remet
#      `push_le` à nul ; un UPDATE de `seen` seul n'émet rien ; une réécriture hors
#      de ce cas (abonnement, ligne client) n'émet rien ; un client ne peut pas
#      réécrire `created_at`
#   ③ MUTATION : retirer le déclencheur, ou remettre la définition d'avant, fait
#      revenir le défaut (le banc le voit) ; une définition changée ARRÊTE la
#      migration (garde d'empreinte)
#   ④ RETOUR ARRIÈRE : rend les définitions d'avant (empreintes), le défaut
#      revient, et la migration se réapplique ensuite
#   ⑤ SUITE DU 2026-12-21 (migration_notifier_chaque_message) : la fenêtre de
#      5 minutes est retirée — chaque message prévient ; sourdine, plafond par
#      compte, garde d'empreinte et retour arrière
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$RACINE/migrations/migration_rencontrer_diffusion_2026-11-28.sql"
RETOUR="$RACINE/migrations/migration_rencontrer_diffusion_retour_2026-11-28.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$MIG" "$RETOUR"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done

PORT=$(( 6440 + RANDOM % 120 ))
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

DB=rencontrer_diffusion
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q()  { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
APPLIQUER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
# Une requête SOUS un compte, validée. ⚠️ `set local role` et sa requête partent
# dans le MÊME appel (ADR-012) : séparés, le rôle retomberait sans erreur.
EN() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1'; $2; commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true; }
# Une ÉCRITURE sous un compte : rend « ok » (validée) ou le message du refus.
ESSAI() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$1';
  do \$x\$ begin $2; raise notice 'ETAT=ok'; exception when others then raise notice 'ETAT=%', sqlerrm; end \$x\$; commit;" 2>&1 | sed -n 's/.*ETAT=//p'; }

LEA=11111111-1111-4111-8111-111111111111     # organise
INES=22222222-2222-4222-8222-222222222222    # inscrite
BOB=33333333-3333-4333-8333-333333333333     # écrit dans la discussion
CHLOE=44444444-4444-4444-8444-444444444444   # liste d'attente
TOM=55555555-5555-4555-8555-555555555555     # libère sa place
KEVIN=66666666-6666-4666-8666-666666666666   # hors de la discussion
MARC=77777777-7777-4777-8777-777777777777    # liste d'attente (promotion par la base)
MUET=88888888-8888-4888-8888-888888888888    # a coupé la discussion
BLOQ=99999999-9999-4999-8999-999999999999    # a bloqué Bob
SUPP=aaaaaaaa-1111-4111-8111-111111111111    # compte en suppression
X1=abcdef01-0000-4000-8000-000000000001      # même préfixe de 8 que X2
X2=abcdef01-0000-4000-8000-000000000002

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$2" "$3"; fi; }
# Un refus dont le message CONTIENT le motif attendu.
refuse() { case "$3" in *"$2"*) ok=$((ok+1)); printf '  ✅ %s\n' "$1";; *) ko=$((ko+1)); printf '  ❌ %s\n     attendu : un refus « %s »\n     obtenu  : %s\n' "$1" "$2" "$3";; esac; }
# Une préparation (sans session) : refusée = le banc s'arrête en le DISANT.
PREP() { local s; s="$(Q "$1")" || { echo "❌ préparation refusée :"; echo "$s"; exit 1; }; }

# ── SOCLE (définitions de production, 2026-11-28) ───────────────────────────
psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create table auth.users (id uuid primary key, created_at timestamptz default now(), banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as
  $fn$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create schema rencontres_prive;
-- Doublure de `realtime.send` : chaque envoi est ENREGISTRÉ (la diffusion en direct se compte).
create schema realtime;
create table realtime.envois (n bigserial primary key, payload jsonb, event text, topic text, private boolean);
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
  language plpgsql as $fn$ begin insert into realtime.envois (payload, event, topic, private) values (payload, event, topic, private); end $fn$;

create table public.profiles (id text primary key, username text, created_at timestamp default now());
create table public.blocks (blocker_id text, blocked_id text, primary key (blocker_id, blocked_id));
create table public.comptes_en_suppression (user_id text primary key, statut text not null default 'en_cours',
  constraint comptes_en_suppression_statut_check check (statut = any (array['en_cours', 'echec', 'purgee', 'supprimee'])));
create table public.debit_ecritures (minute timestamptz not null, table_nom text not null, source text not null, n integer not null,
  primary key (minute, table_nom, source));
create table public.debit_jour (jour date not null, cle text not null, source text not null, n bigint not null, primary key (jour, cle, source));
create table public.conversations (id text primary key, is_group boolean default false, created_by text, group_name text, created_at timestamp default now());
create table public.conv_members (conv_id text not null references public.conversations(id), user_id text not null references public.profiles(id),
  muted boolean not null default false, primary key (conv_id, user_id));
create table public.conv_messages (id text primary key, conv_id text not null, from_id text not null, content text, created_at timestamp default now());
create table public.events (id text primary key, author_id text, organizer_id text, title text, status text not null default 'active',
  max_attendees integer, date_at timestamp, end_at timestamp, created_at timestamp default now(),
  co_organizers jsonb not null default '[]'::jsonb, visibilite text not null default 'publique', conv_id text, reactivee_le timestamptz);
create table public.event_attendees (event_id text not null references public.events(id) on delete cascade, user_id text not null,
  created_at timestamptz default now(), rsvp text not null default 'going', primary key (event_id, user_id));
create table public.event_invites (event_id text not null, user_id text not null, primary key (event_id, user_id));
create table public.notifications (id text primary key, user_id text, kind text, from_id text, ref_id text, content text,
  seen boolean default false, created_at timestamp default now(), origine text default 'client', push_le timestamptz,
  confirmation_essai_apres timestamptz, rid bigint,
  constraint notifications_content_borne check ((content is null) or (char_length(content) <= 600)),
  constraint notifications_id_forme check ((id ~ '^[A-Za-z0-9_-]{1,120}$'::text)),
  constraint notifications_origine_check check ((origine = any (array['client'::text, 'serveur'::text]))));

-- L'admission (`adult_access_allowed`) est réduite à son contrat : un compte connecté.
create function public.adult_access_allowed() returns boolean language sql stable as $f$ select auth.uid() is not null $f$;

CREATE OR REPLACE FUNCTION public.passio_echapper_html(s text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select replace(replace(replace(replace(replace(coalesce(s, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$function$;
CREATE OR REPLACE FUNCTION public.is_blocked_with(_other text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR _other IS NULL
      OR _other = (auth.uid())::text
      THEN FALSE
    ELSE EXISTS (
      SELECT 1
        FROM public.blocks b
       WHERE (b.blocker_id = (auth.uid())::text AND b.blocked_id = _other)
          OR (b.blocker_id = _other AND b.blocked_id = (auth.uid())::text)
    )
  END
$function$;
CREATE OR REPLACE FUNCTION public.suppression_de_mon_compte()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when auth.uid() is null then false
    else exists (select 1 from public.comptes_en_suppression c
                  where c.user_id = (auth.uid())::text and c.statut in ('en_cours','purgee','supprimee'))
      or exists (select 1 from auth.users u
                  where u.id = auth.uid() and u.banned_until is not null and u.banned_until > now())
  end
$function$;
CREATE OR REPLACE FUNCTION public.compte_recent(p_source text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cree timestamptz;
begin
  if p_source is null or p_source !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  select u.created_at into cree from auth.users u where u.id = p_source::uuid;
  return cree is null or cree > pg_catalog.now() - interval '7 days';
end $function$;
CREATE OR REPLACE FUNCTION public.debit_jour_compter(p_cle text, p_source text, p_n bigint, p_plafond bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint;
begin
  insert into public.debit_jour as d (jour, cle, source, n)
  values ((pg_catalog.now() at time zone 'UTC')::date, p_cle, p_source, p_n)
  on conflict (jour, cle, source) do update set n = d.n + excluded.n
  returning d.n into v;
  if v > p_plafond then
    raise exception 'rate limit: plafond journalier atteint sur %', p_cle using errcode = 'P0001';
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.debit_compter(p_table text, p_source text, p_plafond integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v integer;
begin
  insert into public.debit_ecritures as d (minute, table_nom, source, n)
  values (pg_catalog.date_trunc('minute', pg_catalog.now()), p_table, p_source, 1)
  on conflict (minute, table_nom, source) do update set n = d.n + 1
  returning d.n into v;
  if v > p_plafond then
    raise exception 'rate limit: max % insertions/minute sur %', p_plafond, p_table using errcode = 'P0001';
  end if;
  -- Le plafond du jour : × 60 pour un compte installé, × 15 la première semaine.
  if pg_catalog.current_setting('role', true) in ('anon', 'authenticated') then
    perform public.debit_jour_compter(p_table, p_source, 1,
      p_plafond::bigint * case when public.compte_recent(p_source) then 15 else 60 end);
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.genres_reserves_au_serveur(p_kind text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p_kind is null or p_kind not in (
    'like','comment','reaction','message','event_join','event_comment','event_update',
    'event_cancelled','event_reminder','event_invite','event_feedback','live_video','cdv_live_step')
$function$;
CREATE OR REPLACE FUNCTION public.identifiant_reserve_au_serveur(p_id text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  -- PASSIO prevenir-inscrits v4
  select p_id like 'n\_m\_%'
      or p_id like 'n\_pa\_%'
      or p_id like 'n\_fw\_%'
      or p_id like 'n\_fr\_%'
      or p_id like 'n\_fa\_%'
      or p_id like 'n\_pi\_%'
      or p_id like 'n\_sup\_%'
$function$;
CREATE OR REPLACE FUNCTION public.organise_activite(p_event_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (e.author_id = (select auth.uid())::text
        or e.organizer_id = (select auth.uid())::text
        or (e.co_organizers is not null and jsonb_typeof(e.co_organizers) = 'array'
            and e.co_organizers ? (select auth.uid())::text))
  );
$function$;
CREATE OR REPLACE FUNCTION public.refuser_ecriture_compte_en_suppression()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  col   text;
  val   text;
  ligne jsonb := to_jsonb(new);
begin
  foreach col in array tg_argv loop
    val := ligne ->> col;
    if val is not null and exists (
         select 1 from public.comptes_en_suppression c
          where c.user_id = val and c.statut in ('en_cours', 'purgee', 'supprimee'))
    then
      raise exception 'new row violates row-level security policy for table "%"', tg_table_name
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.diffuser_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.user_id is null
     or new.user_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  begin
    perform realtime.send(
      jsonb_build_object(
        'table', 'notifications',
        'operation', 'INSERT',
        'record', jsonb_build_object(
          'id', new.id,
          'user_id', new.user_id,
          'kind', new.kind,
          'from_id', new.from_id,
          'ref_id', new.ref_id,
          'content', left(new.content, 500),
          'seen', new.seen,
          'created_at', new.created_at
        )
      ),
      'notifications:INSERT',
      'user:' || new.user_id,
      true
    );
  exception when others then
    raise warning 'diffuser_notification : poussee sautee (%)', sqlerrm;
  end;
  return null;
end;
$function$;
CREATE OR REPLACE FUNCTION public.notifications_origine()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.origine := case when current_setting('passio.notification_serveur', true) = '1' then 'serveur' else 'client' end;
  if new.origine = 'client' and auth.uid() is not null then
    new.push_le := null;
    -- Le plafond de `trg_rate_limit` est par émetteur : une cible se noie sous 60 lignes par minute.
    if (select count(*) from public.notifications n
         where n.from_id = new.from_id and n.user_id = new.user_id
           and n.created_at > now() - interval '1 minute') >= 10 then
      raise exception 'rate limit: max 10 notifications/minute vers un même compte' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.notifications_limiter_debit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- PASSIO prevenir-inscrits v4
begin
  -- L'horodatage serveur fait foi (le client n'antidate pas pour échapper au compte).
  new.created_at := pg_catalog.now();
  -- Une diffusion aux inscrits, écrite par la base (`prevenir_inscrits_activite`,
  -- `events_prevenir_suppression`) : bornée en amont (par activité, par compte, en lignes par jour).
  if new.origine = 'serveur' and pg_catalog.current_setting('passio.diffusion_inscrits', true) = '1' then
    return new;
  end if;
  if new.from_id is null then return new; end if;
  perform public.debit_compter('notifications', new.from_id, 60);
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.notifications_texte_serveur()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c       text := coalesce(new.content, '');
  nom     text;
  phrase  text := null;
  fixes   text[];
  f       text;
  titre   text;
  note    text;
  ev      record;
  orga    boolean := false;
  ev_existe boolean := false;
begin
  -- Les lignes du serveur (follows_notifier, notifier_mentions…) ne passent pas ici.
  if new.origine is distinct from 'client' or auth.uid() is null then
    return new;
  end if;

  select p.username into nom from public.profiles p where p.id = new.from_id;
  nom := public.passio_echapper_html(coalesce(nullif(btrim(nom), ''), 'Quelqu''un'));

  -- Ce que l'application écrit, phrase par phrase (après « <nom> »).
  fixes := case new.kind
    when 'like' then array['a aimé ton commentaire', 'a aimé ton post', 'a aimé ta réponse', 'a aimé ton événement',
                           'a aimé ton live', 'a réagi à ton événement']
    when 'comment' then array['a commenté avec un GIF', 'a commenté ton post', 'a répondu à ton commentaire',
                              'a répondu avec un GIF', 'a commenté ta bobine', 'a commenté ton live']
    when 'event_join' then array['a rejoint ton événement']
    when 'event_comment' then array['a commenté ton événement']
    when 'event_update' then array['t''a nommé·e co-organisateur·ice', 't''a inscrit·e depuis la liste d''attente !',
                                   'une place s''est libérée, tu es inscrit·e !', 'a modifié un événement auquel tu participes']
    when 'event_cancelled' then array['a annulé un événement auquel tu participais']
    when 'live_video' then array['est en direct — rejoins le live !']
    when 'message' then array['t''a envoyé un message']
    else array[]::text[]
  end;
  foreach f in array fixes loop
    if c = f or right(c, char_length(f) + 1) = ' ' || f then phrase := f; exit; end if;
  end loop;

  -- Lien métier d'un message : les DEUX comptes sont membres de la conversation.
  if new.kind = 'message' then
    if not exists (select 1 from public.conv_members m where m.conv_id = new.ref_id and m.user_id = new.from_id)
       or not exists (select 1 from public.conv_members m where m.conv_id = new.ref_id and m.user_id = new.user_id) then
      raise exception 'notification de message hors d''une conversation commune' using errcode = '42501';
    end if;
    -- Un groupe s'annonce par le GABARIT, comme la push (`message_groupe`) : son nom
    -- est choisi par son créateur, qui peut y ajouter qui il veut — ce serait un
    -- texte libre par un détour (revue adversariale du 12/11).
    if phrase is null and c ~ ' a écrit dans ' then
      select 'a écrit dans un groupe' into phrase from public.conversations cv where cv.id = new.ref_id and cv.is_group;
    end if;
  end if;

  -- Lien métier d'une activité (mise à jour, annulation) : le DESTINATAIRE y est
  -- inscrit (tous statuts), et l'émetteur l'organise, la co-organise ou y est
  -- inscrit lui aussi (« une place s'est libérée » part du client de celui qui
  -- s'en va). Sans ce lien, n'importe qui disait à n'importe qui « tu es
  -- inscrit·e » ou « ton activité est annulée » (revue adversariale du 12/11).
  if new.kind in ('event_update', 'event_cancelled') then
    select e.organizer_id, e.author_id, e.co_organizers into ev from public.events e where e.id = new.ref_id;
    ev_existe := found;
    orga := ev_existe and (ev.organizer_id = new.from_id or ev.author_id = new.from_id
                       or coalesce(ev.co_organizers, '[]'::jsonb) ? new.from_id);
    if not ev_existe
       or not exists (select 1 from public.event_attendees a where a.event_id = new.ref_id and a.user_id = new.user_id)
       or not (orga or exists (select 1 from public.event_attendees a where a.event_id = new.ref_id and a.user_id = new.from_id)) then
      raise exception 'notification d''activité hors du lien organisateur / inscrits' using errcode = '42501';
    end if;
  end if;

  -- Phrases à motif, reconstruites depuis la base.
  if phrase is null then
    if new.kind = 'like' and c ~ ' a réagi [^ <>&"]{1,16} à ton post$' then
      phrase := substring(c from ' (a réagi [^ <>&"]{1,16} à ton post)$');
    elsif new.kind = 'event_invite' then
      select left(e.title, 60) into titre from public.events e where e.id = new.ref_id;
      phrase := case when titre is not null and btrim(titre) <> ''
                     then 't''invite à <b>' || public.passio_echapper_html(titre) || '</b>' end;
    elsif new.kind = 'event_feedback' and c ~ ' ([1-5])/5$' then
      note := substring(c from ' ([1-5])/5$');
      select left(e.title, 60) into titre from public.events e where e.id = new.ref_id;
      phrase := 'a noté <b>' || public.passio_echapper_html(coalesce(nullif(btrim(titre), ''), 'ton événement')) || '</b> ' || note || '/5';
    elsif new.kind = 'live_video' and c ~ ' est en direct : « ' then
      select left(v.title, 60) into titre from public.video_lives v where v.id = new.ref_id and v.author_id = new.from_id;
      phrase := case when titre is not null and btrim(titre) <> ''
                     then 'est en direct : « ' || public.passio_echapper_html(titre) || ' » — rejoins !' end;
    elsif new.kind = 'event_update' then
      -- Le message libre d'un ORGANISATEUR à un INSCRIT (lien vérifié plus haut) :
      -- gardé, sous son vrai nom.
      if orga then
        phrase := c;
        -- Le client préfixe SON nom : on le retire s'il est celui du profil.
        if left(c, char_length(nom) + 1) = nom || ' ' then phrase := substr(c, char_length(nom) + 2); end if;
        phrase := left(phrase, 240);
      end if;
    end if;
  end if;

  -- Tout le reste : le gabarit du genre.
  if phrase is null or btrim(phrase) = '' then
    phrase := case new.kind
      when 'like' then 'a aimé ta publication'
      when 'comment' then 'a commenté ta publication'
      when 'reaction' then 'a réagi à ta publication'
      when 'message' then 't''a envoyé un message'
      when 'event_join' then 's''est inscrit·e à ton activité'
      when 'event_comment' then 'a commenté ton activité'
      when 'event_update' then 'a mis à jour une activité où tu es inscrit·e'
      when 'event_cancelled' then 'a annulé une activité où tu étais inscrit·e'
      when 'event_reminder' then 'te rappelle une activité'
      when 'event_invite' then 't''invite à une activité'
      when 'event_feedback' then 'a laissé un avis sur ton activité'
      when 'live_video' then 'est en direct — rejoins le live !'
      when 'cdv_live_step' then 'a publié une étape'
      else 'a une nouvelle pour toi'
    end;
  end if;

  new.content := nom || ' ' || phrase;
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.notifications_preuve_evenement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  de      text := new.from_id;
  a       text := new.user_id;
  ref     text := new.ref_id;
  n_faits bigint := 0;
  n_deja  bigint := 0;
begin
  -- Les lignes du serveur (follows_notifier, notifier_mentions, avis de suppression…) ne passent pas ici.
  if new.origine is distinct from 'client' or auth.uid() is null then
    return new;
  end if;

  -- `message` et `event_update` : le lien du 12/11 (trg_notifications_texte) suffit.
  if new.kind in ('message', 'event_update') then
    return new;
  end if;

  if ref is null or de is null or a is null then
    raise exception 'notification sans événement métier (référence absente)' using errcode = '42501';
  end if;

  if new.kind = 'like' then
    n_faits :=
        (select count(*) from public.post_likes l join public.posts p on p.id = l.post_id
          where l.post_id = ref and l.user_id = de and p.author_id = a)
      + (select count(*) from public.comment_interactions ci
          where ci.user_id = de and ci.kind in ('like', 'emoji') and ci.post_id = ref
            and (   (ci.comment_id = ref and exists (select 1 from public.posts p where p.id = ref and p.author_id = a))
                 or exists (select 1 from public.post_comments pc where pc.id = ci.comment_id and pc.post_id = ref and pc.author_id = a)
                 or exists (select 1 from public.event_comments ec where ec.id = ci.comment_id and ec.event_id = ref and ec.author_id = a)
                 or exists (select 1 from public.comment_interactions r where r.id = ci.comment_id and r.post_id = ref and r.kind = 'reply' and r.user_id = a)
                 -- Une réponse lue du serveur porte l'identifiant « srep_<date> » (app-08,
                 -- app-04), qu'aucune table ne porte : sa cible se résout dans le fil.
                 or (ci.comment_id like 'srep\_%' and exists (select 1 from public.comment_interactions r
                                                               where r.post_id = ref and r.kind = 'reply' and r.user_id = a))))
      + (select count(*) from public.event_reactions r
          where r.event_id = ref and r.user_id = de
            and exists (select 1 from public.events e where e.id = ref and (e.organizer_id = a or e.author_id = a)));

  elsif new.kind = 'comment' then
    n_faits :=
        (select count(*) from public.post_comments c join public.posts p on p.id = c.post_id
          where c.post_id = ref and c.author_id = de and p.author_id = a)
      + (select count(*) from public.comment_interactions ci
          where ci.user_id = de and ci.kind = 'reply' and ci.post_id = ref
            and (   exists (select 1 from public.post_comments pc where pc.id = ci.comment_id and pc.post_id = ref and pc.author_id = a)
                 or exists (select 1 from public.event_comments ec where ec.id = ci.comment_id and ec.event_id = ref and ec.author_id = a)
                 or exists (select 1 from public.comment_interactions r where r.id = ci.comment_id and r.post_id = ref and r.kind = 'reply' and r.user_id = a)
                 or (ci.comment_id like 'srep\_%' and exists (select 1 from public.comment_interactions r
                                                               where r.post_id = ref and r.kind = 'reply' and r.user_id = a))
                 -- Une réponse prévient aussi l'auteur du FIL (réponse de bobine, app-05).
                 or exists (select 1 from public.posts p where p.id = ref and p.author_id = a)))
      + (select count(*) from public.event_comments c
          where c.event_id = ref and c.author_id = de
            and exists (select 1 from public.events e where e.id = ref and (e.organizer_id = a or e.author_id = a)));

  elsif new.kind in ('event_join', 'event_comment', 'event_feedback') then
    if exists (select 1 from public.events e where e.id = ref and (e.organizer_id = a or e.author_id = a)) then
      n_faits := case new.kind
        when 'event_join' then (select count(*) from public.event_attendees x where x.event_id = ref and x.user_id = de and x.rsvp = 'going')
        when 'event_comment' then (select count(*) from public.event_comments x where x.event_id = ref and x.author_id = de)
        else (select count(*) from public.event_attendees x where x.event_id = ref and x.user_id = de and x.rating is not null)
      end;
    end if;

  elsif new.kind = 'event_invite' then
    -- On n'invite que ses abonnements (`_eventInvitables`, app-07) — ACCEPTÉS : une
    -- demande en attente vers un compte privé ne vaut pas lien (P2).
    if exists (select 1 from public.events e where e.id = ref and e.status is distinct from 'cancelled')
       and exists (select 1 from public.follows f where f.follower_id = de and f.following_id = a
                     and coalesce(f.status, 'accepted') = 'accepted') then
      n_faits := 1;
    end if;

  elsif new.kind = 'live_video' then
    -- Un direct EN COURS : ni terminé, ni muet depuis dix minutes (le battement est de 25 s).
    if exists (select 1 from public.video_lives v where v.id = ref and v.author_id = de and v.status = 'live'
                 and v.ended_at is null and coalesce(v.last_seen, v.started_at) > now() - interval '10 minutes')
       and exists (select 1 from public.follows f where f.follower_id = a and f.following_id = de
                     and coalesce(f.status, 'accepted') = 'accepted') then
      n_faits := 1;
    end if;

  elsif new.kind = 'event_cancelled' then
    -- Le lien aux inscrits est exigé par trg_notifications_texte ; ici, le FAIT
    -- (l'activité est annulée) et son AUTEUR (l'organisation, pas un inscrit).
    if exists (select 1 from public.events e where e.id = ref and e.status = 'cancelled'
                 and (e.organizer_id = de or e.author_id = de or coalesce(e.co_organizers, '[]'::jsonb) ? de)) then
      n_faits := 1;
    end if;

  else
    n_faits := 0;   -- reaction, event_reminder, cdv_live_step : aucun client ne les écrit
  end if;

  if n_faits > 0 then
    select count(*) into n_deja from public.notifications n
     where n.user_id = a and n.from_id = de and n.kind = new.kind and n.ref_id = ref
       and n.origine = 'client' and n.created_at > now() - interval '24 hours';
  end if;

  if n_faits = 0 or n_deja >= n_faits then
    raise exception 'notification sans événement métier (%)', new.kind using errcode = '42501';
  end if;
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.notifications_invite_privee_garde()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- ⚠️ L'ORIGINE SE LIT AU RÉGLAGE, JAMAIS DANS LA COLONNE DE LA LIGNE : les déclencheurs
  -- partent par ordre alphabétique, et celui-ci passe AVANT
  -- `trg_notifications_origine` — la colonne est encore celle que le CLIENT a
  -- envoyée. Un `origine = 'serveur'` forgé sautait la garde, puis l'origine
  -- était réécrite à 'client' et le titre ajouté (revue de sécurité du
  -- 2026-11-26). Même règle que `notifications_origine`.
  if new.kind is distinct from 'event_invite'
     or current_setting('passio.notification_serveur', true) = '1'
     or auth.uid() is null then
    return new;
  end if;
  if exists (select 1 from public.events e where e.id = new.ref_id and e.visibilite = 'privee')
     and not (
       public.organise_activite(new.ref_id)
       and new.from_id = (select auth.uid())::text
       and exists (select 1 from public.event_invites i where i.event_id = new.ref_id and i.user_id = new.user_id)
     ) then
    raise exception 'invitation à une activité privée hors de son organisation' using errcode = '42501';
  end if;
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.prevenir_inscrits_activite(p_event_id text, p_genre text, p_cle text, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- PASSIO prevenir-inscrits v4
declare
  moi       text := (auth.uid())::text;
  ev        record;
  nom       text;
  texte     text;
  msg       text := nullif(btrim(coalesce(p_message, '')), '');
  ids       text[];
  idents    text[];
  partis    integer := 0;
  couverts  integer := 0;
  heure     integer := 0;
  reactivee timestamptz;
  prec_srv  text := pg_catalog.current_setting('passio.notification_serveur', true);
  prec_dif  text := pg_catalog.current_setting('passio.diffusion_inscrits', true);
begin
  if moi is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  if public.suppression_de_mon_compte() then return jsonb_build_object('ok', false, 'motif', 'compte_en_suppression'); end if;
  if p_genre is null or p_genre not in ('event_cancelled', 'event_update') then
    return jsonb_build_object('ok', false, 'motif', 'genre_inconnu');
  end if;
  if p_cle is null or p_cle !~ '^[A-Za-z0-9_-]{8,64}$' then
    return jsonb_build_object('ok', false, 'motif', 'cle_invalide');
  end if;
  if p_genre = 'event_cancelled' and msg is not null then
    return jsonb_build_object('ok', false, 'motif', 'message_hors_genre');
  end if;
  select e.id, e.status, e.date_at, e.end_at, e.created_at, e.reactivee_le into ev from public.events e where e.id = p_event_id;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  reactivee := ev.reactivee_le;
  -- L'organisation a UNE définition (R24) : auteur, organisateur, co-organisateur.
  if not coalesce(public.organise_activite(p_event_id), false) then
    return jsonb_build_object('ok', false, 'motif', 'non_autorise');
  end if;
  if p_genre = 'event_cancelled' then
    -- « Annulée » ne se dit que d'une activité annulée EN BASE.
    if ev.status is distinct from 'cancelled' then return jsonb_build_object('ok', false, 'motif', 'pas_annulee'); end if;
  else
    -- Comme la modification d'une activité (`events_admission_gardee`) : l'admission est requise.
    if not coalesce(public.adult_access_allowed(), false) then
      return jsonb_build_object('ok', false, 'motif', 'admission_requise');
    end if;
    -- Les inscrits d'une activité ne deviennent pas une liste de diffusion permanente (red team, D) :
    -- une date est exigée ; la fin (date que l'organisation réécrit) ne doit pas dater de plus de
    -- 2 jours ; et la CRÉATION (posée par le serveur, figée ensuite) de plus de 18 mois — une série
    -- mensuelle de 12 dates ou un festival annoncé longtemps à l'avance se modifient encore.
    if ev.date_at is null then return jsonb_build_object('ok', false, 'motif', 'activite_sans_date'); end if;
    if coalesce(ev.end_at, ev.date_at + interval '3 hours') < pg_catalog.now() - interval '2 days' then
      return jsonb_build_object('ok', false, 'motif', 'activite_terminee');
    end if;
    if ev.created_at is null or ev.created_at < pg_catalog.now() - interval '18 months' then
      return jsonb_build_object('ok', false, 'motif', 'activite_trop_ancienne');
    end if;
  end if;

  -- Le texte est DÉRIVÉ : le nom du profil, puis une phrase fixe, ou le message de l'organisation,
  -- borné AVANT échappement à 200, et refusé si, échappé, il dépasse la borne de la table (600).
  select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
  texte := public.passio_echapper_html(coalesce(nom, 'Quelqu''un')) || ' ' || case
    when p_genre = 'event_cancelled' then 'a annulé un événement auquel tu participais'
    when msg is null then 'a modifié un événement auquel tu participes'
    else public.passio_echapper_html(left(msg, 200))
  end;
  if char_length(texte) > 600 then return jsonb_build_object('ok', false, 'motif', 'message_trop_long'); end if;

  -- 3 diffusions par heure, par activité et par genre (fenêtre glissante de 60 minutes). La lecture
  -- et le débit se font SOUS VERROU (red team, A) : sans lui, N appels parallèles lisaient tous
  -- « 2 » et passaient tous. Le verrou tient jusqu'à la fin de la transaction de l'appel.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('prevenir|' || p_event_id || '|' || p_genre));
  select coalesce(sum(d.n), 0) into heure from public.debit_ecritures d
   where d.table_nom = 'prevenir_activite' and d.source = p_event_id || '|' || p_genre
     and d.minute > pg_catalog.date_trunc('minute', pg_catalog.now()) - interval '60 minutes';
  if heure >= 3 then return jsonb_build_object('ok', false, 'motif', 'debit_activite'); end if;

  -- Destinataires : venants, « peut-être », liste d'attente ; jamais l'appelant ni un blocage.
  -- Un compte en suppression est compté à part (aucune ligne : il n'a plus de cloche).
  select coalesce(array_agg(a.user_id order by a.user_id) filter (where c.user_id is null), '{}'),
         count(*) filter (where c.user_id is not null)
    into ids, partis
    from public.event_attendees a
    left join public.comptes_en_suppression c on c.user_id = a.user_id and c.statut in ('en_cours', 'purgee', 'supprimee')
   where a.event_id = p_event_id and a.rsvp in ('going', 'maybe', 'waitlist')
     and a.user_id is distinct from moi and not public.is_blocked_with(a.user_id);
  -- Une annulation : UNE par personne et par activité (sans la clé). Une mise à jour : par geste.
  select coalesce(array_agg('n_pi_' || left(md5(case when p_genre = 'event_cancelled'
                                                     then p_event_id || '|' || p_genre || '|' || t.u
                                                     else p_event_id || '|' || p_genre || '|' || p_cle || '|' || t.u end), 20)
                            order by t.o), '{}')
    into idents from unnest(ids) with ordinality as t(u, o);

  -- Débits : la diffusion compte pour l'activité et pour le compte (par minute, plafond du jour
  -- compris) ; les LIGNES comptent dans un budget du jour, par compte.
  begin
    perform public.debit_compter('prevenir_activite', p_event_id || '|' || p_genre, 1000);
    perform public.debit_compter('prevenir_inscrits', moi, 20);
    if cardinality(ids) > 0 then
      perform public.debit_jour_compter('notifications_diffusion', moi, cardinality(ids)::bigint,
        case when public.compte_recent(moi) then 1500 else 6000 end);
    end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('ok', false, 'motif', 'debit');
  end;

  if cardinality(ids) > 0 then
    begin
      perform pg_catalog.set_config('passio.notification_serveur', '1', true);
      perform pg_catalog.set_config('passio.diffusion_inscrits', '1', true);
      insert into public.notifications as n (id, user_id, kind, from_id, ref_id, content, seen)
      select t.i, t.u, p_genre, moi, p_event_id, texte, false from unnest(idents, ids) as t(i, u)
      -- Une ligne déjà là n'est reprise QUE pour une annulation, et seulement si l'activité a été
      -- RÉACTIVÉE depuis (date tenue par le serveur, red team B) : elle redevient non lue, au nom de
      -- qui annule cette fois (co-organisation, red team C). Jamais la ligne d'une autre personne,
      -- d'un autre genre, d'une autre activité, ni une ligne d'origine client.
      on conflict (id) do update set content = excluded.content, from_id = excluded.from_id, seen = false, created_at = pg_catalog.now()
        where n.user_id = excluded.user_id and n.kind = excluded.kind and n.ref_id = excluded.ref_id and n.origine = 'serveur'
          and excluded.kind = 'event_cancelled' and reactivee is not null and reactivee > n.created_at;
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
    exception when others then
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
      raise warning 'prevenir_inscrits_activite : diffusion non écrite (%)', sqlstate;
      return jsonb_build_object('ok', false, 'motif', 'echec_ecriture', 'destinataires', cardinality(ids) + partis);
    end;
    -- Prévenue = une ligne serveur de CE genre, pour CETTE activité, à CETTE personne, sous son
    -- identifiant — écrite maintenant ou déjà là (rejeu, annulation déjà diffusée).
    select count(*) into couverts from unnest(idents, ids) as t(i, u)
      join public.notifications n on n.id = t.i and n.user_id = t.u and n.kind = p_genre
                                  and n.ref_id = p_event_id and n.origine = 'serveur';
  end if;
  -- Un COMPTE, jamais la liste. Un compte en suppression est compté comme prévenu (aucune ligne :
  -- il n'a plus de cloche) — l'écart d'une unité révélerait sa suppression (ASTRA-25).
  return jsonb_build_object('ok', true, 'destinataires', cardinality(ids) + partis, 'prevenues', couverts + partis);
end
$function$;
CREATE OR REPLACE FUNCTION public.promouvoir_attente(p_event_id text, p_user_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  moi      text := (auth.uid())::text;
  ev       record;
  inscrits integer;
  cible    text;
  nb       integer;
  orga     boolean;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  -- Verrou de l'activité : deux promotions (ou une promotion et une inscription)
  -- concurrentes se suivent, la seconde compte APRÈS la première.
  select id, status, max_attendees, date_at, end_at, author_id, title
    into ev from public.events where id = p_event_id for update;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  if ev.status = 'cancelled' then return jsonb_build_object('ok', false, 'motif', 'annulee'); end if;
  if coalesce(ev.end_at, ev.date_at + interval '3 hours') < now() then return jsonb_build_object('ok', false, 'motif', 'passee'); end if;
  if ev.max_attendees is null then return jsonb_build_object('ok', false, 'motif', 'sans_capacite'); end if;

  -- L'ORGANISATION A UNE DÉFINITION (R24, 2026-11-03) : auteur, organisateur
  -- (`organizer_id`) ou co-organisateur — celle de la liste des participants et
  -- de la discussion d'activité (C-04), lue sous le verrou ci-dessus. La
  -- comparaison qu'on faisait ici oubliait `organizer_id`, et laissait passer
  -- n'importe qui sur une activité sans auteur (`moi <> null` n'est jamais vrai).
  orga := coalesce(public.organise_activite(p_event_id), false);

  if p_user_id is not null then
    -- Promotion CHOISIE : réservée à l'organisation.
    if not orga then
      return jsonb_build_object('ok', false, 'motif', 'non_autorise');
    end if;
    cible := p_user_id;
  end if;

  select count(*) into inscrits from public.event_attendees a
    where a.event_id = p_event_id and a.rsvp = 'going';
  if inscrits >= ev.max_attendees then return jsonb_build_object('ok', false, 'motif', 'complete'); end if;

  if cible is null then
    -- Premier arrivé, premier servi.
    select a.user_id into cible from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'waitlist'
      order by a.created_at asc, a.user_id asc limit 1;
    if cible is null then return jsonb_build_object('ok', false, 'motif', 'personne_en_attente'); end if;
  end if;

  begin
    update public.event_attendees set rsvp = 'going'
      where event_id = p_event_id and user_id = cible and rsvp = 'waitlist';
    get diagnostics nb = row_count;
  exception when others then
    -- Capacité tranchée par le trigger entre-temps, compte en suppression,
    -- admission : le refus est un verdict, pas une erreur.
    return jsonb_build_object('ok', false, 'motif', 'refuse', 'detail', left(sqlerrm, 80));
  end;
  if nb = 0 then return jsonb_build_object('ok', false, 'motif', 'pas_en_attente'); end if;

  -- Notification d'origine serveur, identifiant déterministe (rejeu sans doublon).
  -- ⚠️ `n_pa_` n'est PAS réservé au serveur : un compte peut pré-insérer cet
  -- identifiant à SON nom (policy client : `from_id = auth.uid()` seulement) —
  -- le piège de la 6ᵉ contre-revue du 16/09 sur `n_m_`. Le `on conflict` ne
  -- met donc à jour que la ligne du VRAI destinataire ; sinon on ré-insère sous
  -- un identifiant neuf (revue indépendante du 2026-11-02, point 3e).
  perform set_config('passio.notification_serveur', '1', true);
  begin
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values ('n_pa_' || left(p_event_id, 12) || '_' || left(cible, 8), cible, 'event_update', ev.author_id, p_event_id,
            'Une place s''est libérée pour « ' || left(coalesce(ev.title, 'une activité'), 60) || ' » : tu es inscrit·e !',
            false, now())
    on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
      where public.notifications.user_id = excluded.user_id and public.notifications.kind = 'event_update';
    if not found then
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
      values ('n_pa_' || left(md5(p_event_id || '|' || cible || '|' || clock_timestamp()::text), 20), cible, 'event_update', ev.author_id, p_event_id,
              'Une place s''est libérée pour « ' || left(coalesce(ev.title, 'une activité'), 60) || ' » : tu es inscrit·e !',
              false, now());
    end if;
  exception when others then
    raise warning 'promouvoir_attente : notification non écrite (%) — la promotion est conservée', sqlerrm;
  end;
  -- QUI a été promu ne se dit qu'à l'organisation, ou à la personne promue
  -- (R24, 2026-11-03). La promotion automatique est ouverte à tout compte
  -- connecté — celui qui libère une place n'a plus de lien avec l'activité une
  -- fois parti (C-04) — et rendre le nom à n'importe quel appelant lui livrait,
  -- un appel à la fois et sans s'inscrire, qui vient. Les autres apprennent que
  -- la place est donnée, pas à qui.
  if orga or cible = moi then
    return jsonb_build_object('ok', true, 'user_id', cible);
  end if;
  return jsonb_build_object('ok', true);
end
$function$;
CREATE OR REPLACE FUNCTION rencontres_prive.promouvoir_file(p_event_id text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ev        record;
  libres    integer;
  cible     text;
  essayes   text[] := '{}';
  nb        integer;
  promus    integer := 0;
  precedent text;
begin
  -- Le verrou de `promouvoir_attente` et de la garde de capacité : deux
  -- promotions (la base, puis l'appel client) se suivent, la seconde compte
  -- APRÈS la première — jamais deux personnes pour une place.
  select id, status, max_attendees, date_at, end_at, author_id, title
    into ev from public.events where id = p_event_id for update;
  if not found or ev.status is distinct from 'active' or ev.max_attendees is null
     or coalesce(ev.end_at, ev.date_at + interval '3 hours') < now() then
    return 0;
  end if;
  loop
    select ev.max_attendees - count(*) into libres from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'going';
    exit when libres <= 0;
    -- Premier arrivé, premier servi — en sautant qui vient d'être refusé.
    cible := null;
    select a.user_id into cible from public.event_attendees a
      where a.event_id = p_event_id and a.rsvp = 'waitlist' and not (a.user_id = any(essayes))
      order by a.created_at asc, a.user_id asc limit 1;
    exit when cible is null;
    essayes := essayes || cible;
    exit when cardinality(essayes) > 20;
    nb := 0;
    begin
      -- Sous les déclencheurs de la SESSION, comme `promouvoir_attente` :
      -- capacité, plafond du jour, verrou de paire, compte en suppression.
      update public.event_attendees set rsvp = 'going'
        where event_id = p_event_id and user_id = cible and rsvp = 'waitlist';
      get diagnostics nb = row_count;
    exception when others then
      raise warning 'promouvoir_file(%) : % sautée (%)', p_event_id, left(cible, 8), left(sqlerrm, 80);
      nb := 0;
    end;
    continue when nb = 0;
    promus := promus + 1;
    -- Même identifiant que `promouvoir_attente` (rejeu sans doublon, et le
    -- client le reconnaît) ; texte JUSTE : la personne promue reste à valider.
    precedent := current_setting('passio.notification_serveur', true);
    perform set_config('passio.notification_serveur', '1', true);
    begin
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
      values ('n_pa_' || left(p_event_id, 12) || '_' || left(cible, 8), cible, 'event_update', ev.author_id, p_event_id,
              'Une place s''est libérée pour « ' || public.passio_echapper_html(left(coalesce(ev.title, 'une activité'), 60))
              || ' ». L’organisation doit valider ta participation pour la confirmer.',
              false, now())
      on conflict (id) do update set content = excluded.content, seen = false, created_at = now()
        where public.notifications.user_id = excluded.user_id and public.notifications.kind = 'event_update';
      if not found then
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_pa_' || left(md5(p_event_id || '|' || cible || '|' || clock_timestamp()::text), 20), cible, 'event_update',
                ev.author_id, p_event_id,
                'Une place s''est libérée pour « ' || public.passio_echapper_html(left(coalesce(ev.title, 'une activité'), 60))
                || ' ». L’organisation doit valider ta participation pour la confirmer.',
                false, now());
      end if;
    exception when others then
      raise warning 'promouvoir_file : notification non écrite (%) — la promotion est conservée', sqlerrm;
    end;
    perform set_config('passio.notification_serveur', coalesce(precedent, ''), true);
  end loop;
  return promus;
end
$function$;

-- Les déclencheurs de `notifications`, sous leurs noms de production (l'ordre
-- alphabétique des BEFORE compte : l'origine est posée avant la preuve et le texte).
create trigger trg_diffuser_notification after insert on public.notifications for each row execute function public.diffuser_notification();
create trigger trg_notifications_invite_privee before insert on public.notifications for each row execute function public.notifications_invite_privee_garde();
create trigger trg_notifications_origine before insert on public.notifications for each row execute function public.notifications_origine();
create trigger trg_notifications_preuve before insert on public.notifications for each row execute function public.notifications_preuve_evenement();
create trigger trg_notifications_texte before insert on public.notifications for each row execute function public.notifications_texte_serveur();
create trigger trg_rate_limit before insert on public.notifications for each row execute function public.notifications_limiter_debit();
create trigger zz_barriere_suppression before insert or update on public.notifications for each row execute function public.refuser_ecriture_compte_en_suppression('from_id', 'user_id');

-- Droits et policies de production (`notifications` : UPDATE de la seule colonne `seen`).
alter table public.notifications enable row level security;
grant select, insert, delete on public.notifications to authenticated;
grant update (seen) on public.notifications to authenticated;
create policy "Lecture propre" on public.notifications for select using (user_id = (select auth.uid())::text);
create policy "Update propre" on public.notifications for update using (user_id = (select auth.uid())::text)
  with check ((user_id = (select auth.uid())::text) and (not public.suppression_de_mon_compte()));
create policy notifications_insert_own_author on public.notifications for insert to authenticated
  with check ((from_id = (select auth.uid())::text) and (not public.is_blocked_with(user_id)) and (not public.suppression_de_mon_compte())
              and (not public.genres_reserves_au_serveur(kind)) and (not public.identifiant_reserve_au_serveur(id)));
revoke all on function public.prevenir_inscrits_activite(text,text,text,text), public.promouvoir_attente(text,text),
  rencontres_prive.promouvoir_file(text) from public;
grant execute on function public.prevenir_inscrits_activite(text,text,text,text), public.promouvoir_attente(text,text) to authenticated, service_role;
SQL

# La définition de PRODUCTION de `prevenir_inscrits_activite` (mutation ③ : la remettre).
PREVENIR_PROD="$(cat <<'SQL'
CREATE OR REPLACE FUNCTION public.prevenir_inscrits_activite(p_event_id text, p_genre text, p_cle text, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
-- PASSIO prevenir-inscrits v4
declare
  moi       text := (auth.uid())::text;
  ev        record;
  nom       text;
  texte     text;
  msg       text := nullif(btrim(coalesce(p_message, '')), '');
  ids       text[];
  idents    text[];
  partis    integer := 0;
  couverts  integer := 0;
  heure     integer := 0;
  reactivee timestamptz;
  prec_srv  text := pg_catalog.current_setting('passio.notification_serveur', true);
  prec_dif  text := pg_catalog.current_setting('passio.diffusion_inscrits', true);
begin
  if moi is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  if public.suppression_de_mon_compte() then return jsonb_build_object('ok', false, 'motif', 'compte_en_suppression'); end if;
  if p_genre is null or p_genre not in ('event_cancelled', 'event_update') then
    return jsonb_build_object('ok', false, 'motif', 'genre_inconnu');
  end if;
  if p_cle is null or p_cle !~ '^[A-Za-z0-9_-]{8,64}$' then
    return jsonb_build_object('ok', false, 'motif', 'cle_invalide');
  end if;
  if p_genre = 'event_cancelled' and msg is not null then
    return jsonb_build_object('ok', false, 'motif', 'message_hors_genre');
  end if;
  select e.id, e.status, e.date_at, e.end_at, e.created_at, e.reactivee_le into ev from public.events e where e.id = p_event_id;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  reactivee := ev.reactivee_le;
  -- L'organisation a UNE définition (R24) : auteur, organisateur, co-organisateur.
  if not coalesce(public.organise_activite(p_event_id), false) then
    return jsonb_build_object('ok', false, 'motif', 'non_autorise');
  end if;
  if p_genre = 'event_cancelled' then
    -- « Annulée » ne se dit que d'une activité annulée EN BASE.
    if ev.status is distinct from 'cancelled' then return jsonb_build_object('ok', false, 'motif', 'pas_annulee'); end if;
  else
    -- Comme la modification d'une activité (`events_admission_gardee`) : l'admission est requise.
    if not coalesce(public.adult_access_allowed(), false) then
      return jsonb_build_object('ok', false, 'motif', 'admission_requise');
    end if;
    -- Les inscrits d'une activité ne deviennent pas une liste de diffusion permanente (red team, D) :
    -- une date est exigée ; la fin (date que l'organisation réécrit) ne doit pas dater de plus de
    -- 2 jours ; et la CRÉATION (posée par le serveur, figée ensuite) de plus de 18 mois — une série
    -- mensuelle de 12 dates ou un festival annoncé longtemps à l'avance se modifient encore.
    if ev.date_at is null then return jsonb_build_object('ok', false, 'motif', 'activite_sans_date'); end if;
    if coalesce(ev.end_at, ev.date_at + interval '3 hours') < pg_catalog.now() - interval '2 days' then
      return jsonb_build_object('ok', false, 'motif', 'activite_terminee');
    end if;
    if ev.created_at is null or ev.created_at < pg_catalog.now() - interval '18 months' then
      return jsonb_build_object('ok', false, 'motif', 'activite_trop_ancienne');
    end if;
  end if;

  -- Le texte est DÉRIVÉ : le nom du profil, puis une phrase fixe, ou le message de l'organisation,
  -- borné AVANT échappement à 200, et refusé si, échappé, il dépasse la borne de la table (600).
  select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
  texte := public.passio_echapper_html(coalesce(nom, 'Quelqu''un')) || ' ' || case
    when p_genre = 'event_cancelled' then 'a annulé un événement auquel tu participais'
    when msg is null then 'a modifié un événement auquel tu participes'
    else public.passio_echapper_html(left(msg, 200))
  end;
  if char_length(texte) > 600 then return jsonb_build_object('ok', false, 'motif', 'message_trop_long'); end if;

  -- 3 diffusions par heure, par activité et par genre (fenêtre glissante de 60 minutes). La lecture
  -- et le débit se font SOUS VERROU (red team, A) : sans lui, N appels parallèles lisaient tous
  -- « 2 » et passaient tous. Le verrou tient jusqu'à la fin de la transaction de l'appel.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('prevenir|' || p_event_id || '|' || p_genre));
  select coalesce(sum(d.n), 0) into heure from public.debit_ecritures d
   where d.table_nom = 'prevenir_activite' and d.source = p_event_id || '|' || p_genre
     and d.minute > pg_catalog.date_trunc('minute', pg_catalog.now()) - interval '60 minutes';
  if heure >= 3 then return jsonb_build_object('ok', false, 'motif', 'debit_activite'); end if;

  -- Destinataires : venants, « peut-être », liste d'attente ; jamais l'appelant ni un blocage.
  -- Un compte en suppression est compté à part (aucune ligne : il n'a plus de cloche).
  select coalesce(array_agg(a.user_id order by a.user_id) filter (where c.user_id is null), '{}'),
         count(*) filter (where c.user_id is not null)
    into ids, partis
    from public.event_attendees a
    left join public.comptes_en_suppression c on c.user_id = a.user_id and c.statut in ('en_cours', 'purgee', 'supprimee')
   where a.event_id = p_event_id and a.rsvp in ('going', 'maybe', 'waitlist')
     and a.user_id is distinct from moi and not public.is_blocked_with(a.user_id);
  -- Une annulation : UNE par personne et par activité (sans la clé). Une mise à jour : par geste.
  select coalesce(array_agg('n_pi_' || left(md5(case when p_genre = 'event_cancelled'
                                                     then p_event_id || '|' || p_genre || '|' || t.u
                                                     else p_event_id || '|' || p_genre || '|' || p_cle || '|' || t.u end), 20)
                            order by t.o), '{}')
    into idents from unnest(ids) with ordinality as t(u, o);

  -- Débits : la diffusion compte pour l'activité et pour le compte (par minute, plafond du jour
  -- compris) ; les LIGNES comptent dans un budget du jour, par compte.
  begin
    perform public.debit_compter('prevenir_activite', p_event_id || '|' || p_genre, 1000);
    perform public.debit_compter('prevenir_inscrits', moi, 20);
    if cardinality(ids) > 0 then
      perform public.debit_jour_compter('notifications_diffusion', moi, cardinality(ids)::bigint,
        case when public.compte_recent(moi) then 1500 else 6000 end);
    end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('ok', false, 'motif', 'debit');
  end;

  if cardinality(ids) > 0 then
    begin
      perform pg_catalog.set_config('passio.notification_serveur', '1', true);
      perform pg_catalog.set_config('passio.diffusion_inscrits', '1', true);
      insert into public.notifications as n (id, user_id, kind, from_id, ref_id, content, seen)
      select t.i, t.u, p_genre, moi, p_event_id, texte, false from unnest(idents, ids) as t(i, u)
      -- Une ligne déjà là n'est reprise QUE pour une annulation, et seulement si l'activité a été
      -- RÉACTIVÉE depuis (date tenue par le serveur, red team B) : elle redevient non lue, au nom de
      -- qui annule cette fois (co-organisation, red team C). Jamais la ligne d'une autre personne,
      -- d'un autre genre, d'une autre activité, ni une ligne d'origine client.
      on conflict (id) do update set content = excluded.content, from_id = excluded.from_id, seen = false, created_at = pg_catalog.now()
        where n.user_id = excluded.user_id and n.kind = excluded.kind and n.ref_id = excluded.ref_id and n.origine = 'serveur'
          and excluded.kind = 'event_cancelled' and reactivee is not null and reactivee > n.created_at;
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
    exception when others then
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
      raise warning 'prevenir_inscrits_activite : diffusion non écrite (%)', sqlstate;
      return jsonb_build_object('ok', false, 'motif', 'echec_ecriture', 'destinataires', cardinality(ids) + partis);
    end;
    -- Prévenue = une ligne serveur de CE genre, pour CETTE activité, à CETTE personne, sous son
    -- identifiant — écrite maintenant ou déjà là (rejeu, annulation déjà diffusée).
    select count(*) into couverts from unnest(idents, ids) as t(i, u)
      join public.notifications n on n.id = t.i and n.user_id = t.u and n.kind = p_genre
                                  and n.ref_id = p_event_id and n.origine = 'serveur';
  end if;
  -- Un COMPTE, jamais la liste. Un compte en suppression est compté comme prévenu (aucune ligne :
  -- il n'a plus de cloche) — l'écart d'une unité révélerait sa suppression (ASTRA-25).
  return jsonb_build_object('ok', true, 'destinataires', cardinality(ids) + partis, 'prevenues', couverts + partis);
end
$function$;
SQL
)"

echo "── ⓪ Le socle porte les corps de PRODUCTION ──"
verifier "empreintes des trois définitions remplacées = celles mesurées au catalogue le 2026-11-28" \
  "81899efd53cbcd6b31380d8225408783|3edef536245e92950486226daf712c01|affca795754a90f195a1122442f8b0d1" \
  "$(Q "select string_agg(md5(replace(prosrc, chr(13), '')), '|' order by o) from (values (1,'public.prevenir_inscrits_activite(text,text,text,text)'),(2,'public.promouvoir_attente(text,text)'),(3,'rencontres_prive.promouvoir_file(text)')) v(o,s) join pg_proc p on p.oid = to_regprocedure(v.s);")"
verifier "empreintes du socle recopié (diffusion, origine, plafond, texte, preuve, débits, barrière)" \
  "1d3e235eb073fc85675e91de5360e1bc|883171b001c35710c95436285b376e1d|391bdacca1c6ed07f1116ec03fa83956|93e1470ae68da9f68eda25aec751a834|5ab6297ec67a719cf678d339a4f43de4|4da8f75b036c7c3c00737d9cb156d241|572c2b2968f071efb96adb520c0f2f38|8ea40f715280c2867524dab576ab32b8|25b7ca8e81031951cb241316f7cfdd64" \
  "$(Q "select string_agg(md5(replace(prosrc, chr(13), '')), '|' order by o) from (values (1,'public.diffuser_notification()'),(2,'public.notifications_origine()'),(3,'public.notifications_limiter_debit()'),(4,'public.notifications_texte_serveur()'),(5,'public.notifications_preuve_evenement()'),(6,'public.debit_compter(text,text,integer)'),(7,'public.debit_jour_compter(text,text,bigint,bigint)'),(8,'public.refuser_ecriture_compte_en_suppression()'),(9,'public.is_blocked_with(text)')) v(o,s) join pg_proc p on p.oid = to_regprocedure(v.s);")"

PREP "insert into public.profiles (id, username) values ('$LEA', 'lea'), ('$INES', 'ines'), ('$BOB', 'bob_b'), ('$CHLOE', 'chloe'),
   ('$TOM', 'tom'), ('$KEVIN', 'kevin'), ('$MARC', 'marc'), ('$MUET', 'muet'), ('$BLOQ', 'bloq'), ('$SUPP', 'supp'), ('$X1', 'x1'), ('$X2', 'x2');
   insert into public.profiles (id, username)
     select substr(md5('m' || i), 1, 8) || '-0000-4000-8000-' || lpad(i::text, 12, '0'), 'membre_' || i from generate_series(1, 120) i;"
MEMBRE() { echo "$(Q "select substr(md5('m' || $1), 1, 8) || '-0000-4000-8000-' || lpad('$1', 12, '0');")"; }
U1="$(MEMBRE 1)"; U2="$(MEMBRE 2)"; U3="$(MEMBRE 3)"

# Une discussion de groupe de 100 (Bob + 99) au suffixe $1 : 94 membres ordinaires,
# un en sourdine, un qui a bloqué Bob, un compte en suppression, deux identifiants
# qui partagent leurs 8 premiers caractères. Plus un 1:1 Bob–U2 et un 1:1 Bob–U3.
discussion() {
  PREP "insert into public.conversations (id, is_group, created_by, group_name) values
       ('grp_$1', true, '$BOB', 'Les <b>cent</b>'), ('dm_$1', false, '$BOB', null), ('dm2_$1', false, '$BOB', null);
     insert into public.conv_members (conv_id, user_id, muted)
       select 'grp_$1', id, false from public.profiles where username like 'membre\_%' and substr(username, 8)::int <= 94
       union all values ('grp_$1', '$BOB', false), ('grp_$1', '$MUET', true), ('grp_$1', '$BLOQ', false), ('grp_$1', '$SUPP', false),
                        ('grp_$1', '$X1', false), ('grp_$1', '$X2', false),
                        ('dm_$1', '$BOB', false), ('dm_$1', '$U2', false), ('dm2_$1', '$BOB', false), ('dm2_$1', '$U3', false);
     insert into public.blocks values ('$BLOQ', '$BOB') on conflict do nothing;
     insert into public.comptes_en_suppression (user_id, statut) values ('$SUPP', 'en_cours') on conflict do nothing;"
}
message() { PREP "insert into public.conv_messages (id, conv_id, from_id, content, created_at) values ('$1', '$2', '$3', 'Rendez-vous déplacé à 18 h', now() - interval '$4');"; }
lignes() { Q "select count(*) from public.notifications where id like '$1%';"; }
envois() { Q "select count(*) from realtime.envois where payload->'record'->>'id' = '$1';"; }

# Une annulation, vue, une réactivation, une seconde annulation (suffixe $1). Rend
# « envois de la ligne | push_le posé | non lue | date avancée ».
deux_annulations() {
  PREP "insert into public.events (id, author_id, organizer_id, title, max_attendees, date_at, created_at) values
       ('ann_$1', '$LEA', '$LEA', 'Pique-nique', 10, now() + interval '3 days', now() - interval '1 day');
     insert into public.event_attendees (event_id, user_id, rsvp) values ('ann_$1', '$LEA', 'going'), ('ann_$1', '$INES', 'going');
     update public.events set status = 'cancelled' where id = 'ann_$1';"
  EN "$LEA" "select public.prevenir_inscrits_activite('ann_$1', 'event_cancelled', 'cleAnnulation1', null)" >/dev/null
  local id; id="$(Q "select id from public.notifications where user_id = '$INES' and ref_id = 'ann_$1' and kind = 'event_cancelled';")"
  local avant; avant="$(Q "select created_at from public.notifications where id = '$id';")"
  # La push est partie (`reserverPush` pose `push_le`), puis Inès ouvre sa cloche.
  PREP "update public.notifications set push_le = now() where id = '$id';"
  ESSAI "$INES" "update public.notifications set seen = true where id = '$id'" >/dev/null
  PREP "update public.events set status = 'active', reactivee_le = now() where id = 'ann_$1';"
  PREP "update public.events set status = 'cancelled' where id = 'ann_$1';"
  EN "$LEA" "select public.prevenir_inscrits_activite('ann_$1', 'event_cancelled', 'cleAnnulation2', null)" >/dev/null
  echo "$(envois "$id")|$(Q "select (push_le is not null)::text from public.notifications where id = '$id';")|$(Q "select (seen is false)::text from public.notifications where id = '$id';")|$(Q "select (created_at > '$avant'::timestamp)::text from public.notifications where id = '$id';")"
}
# Deux promotions de la même personne (promouvoir_attente, suffixe $1) — même rendu.
deux_promotions() {
  PREP "insert into public.events (id, author_id, organizer_id, title, max_attendees, date_at, created_at) values
       ('pro_$1', '$LEA', '$LEA', 'Atelier', 2, now() + interval '3 days', now() - interval '1 day');
     insert into public.event_attendees (event_id, user_id, rsvp, created_at) values
       ('pro_$1', '$LEA', 'going', now() - interval '3 hours'), ('pro_$1', '$TOM', 'going', now() - interval '2 hours'),
       ('pro_$1', '$CHLOE', 'waitlist', now() - interval '1 hour');
     delete from public.event_attendees where event_id = 'pro_$1' and user_id = '$TOM';"
  EN "$CHLOE" "select public.promouvoir_attente('pro_$1', null)" >/dev/null
  local id; id="$(Q "select id from public.notifications where user_id = '$CHLOE' and ref_id = 'pro_$1' and id like 'n_pa_%';")"
  PREP "update public.notifications set push_le = now() where id = '$id';"
  ESSAI "$CHLOE" "update public.notifications set seen = true where id = '$id'" >/dev/null
  PREP "update public.event_attendees set rsvp = 'waitlist' where event_id = 'pro_$1' and user_id = '$CHLOE';"
  EN "$CHLOE" "select public.promouvoir_attente('pro_$1', null)" >/dev/null
  echo "$(envois "$id")|$(Q "select (push_le is not null)::text from public.notifications where id = '$id';")|$(Q "select (seen is false)::text from public.notifications where id = '$id';")"
}
# Deux promotions par la BASE (rencontres_prive.promouvoir_file, suffixe $1).
deux_promotions_file() {
  PREP "insert into public.events (id, author_id, organizer_id, title, max_attendees, date_at, created_at) values
       ('fil_$1', '$LEA', '$LEA', 'Randonnée', 2, now() + interval '3 days', now() - interval '1 day');
     insert into public.event_attendees (event_id, user_id, rsvp, created_at) values
       ('fil_$1', '$LEA', 'going', now() - interval '3 hours'), ('fil_$1', '$MARC', 'waitlist', now() - interval '1 hour');"
  PREP "select rencontres_prive.promouvoir_file('fil_$1');"
  local id; id="$(Q "select id from public.notifications where user_id = '$MARC' and ref_id = 'fil_$1' and id like 'n_pa_%';")"
  PREP "update public.notifications set push_le = now(), seen = true where id = '$id';"
  PREP "update public.event_attendees set rsvp = 'waitlist' where event_id = 'fil_$1' and user_id = '$MARC';"
  PREP "select rencontres_prive.promouvoir_file('fil_$1');"
  echo "$(envois "$id")|$(Q "select (push_le is not null)::text from public.notifications where id = '$id';")|$(Q "select (seen is false)::text from public.notifications where id = '$id';")"
}

# ══ ⓪ AVANT : les défauts se reproduisent ═══════════════════════════════════
echo "── ⓪ AVANT la migration ──"
discussion av
verifier "AVANT : la fonction de diffusion n'existe pas" "t" "$(Q "select (to_regprocedure('public.notifier_message_conversation(text,text)') is null)::text;" | cut -c1)"
# La boucle du client : une ligne par membre, sous le plafond de 60 par minute et par émetteur.
BOUCLE="$(psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role authenticated; set local request.jwt.claim.sub='$BOB';
  do \$x\$ declare i int; u text; acceptees int := 0; refusees int := 0; begin
    for i in 1..94 loop
      u := substr(md5('m' || i), 1, 8) || '-0000-4000-8000-' || lpad(i::text, 12, '0');
      begin
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen)
          values ('n_msg_av_1_' || left(u, 8), u, 'message', '$BOB', 'grp_av', 'bob_b a écrit dans Les cent', false);
        acceptees := acceptees + 1;
      exception when others then
        if sqlstate = 'P0001' then refusees := refusees + 1; else raise; end if;
      end;
    end loop;
    raise notice 'ETAT=%|%', acceptees, refusees;
  end \$x\$; commit;" 2>&1 | sed -n 's/.*ETAT=//p')"
verifier "AVANT (154) discussion de 100 : la boucle du client écrit 60 lignes, les 34 suivantes sont refusées (P0001)" "60|34" "$BOUCLE"
verifier "AVANT (142) seconde annulation : la ligne redevient non lue et plus récente, mais UN seul envoi en direct, push_le toujours posé" \
  "1|true|true|true" "$(deux_annulations av)"
verifier "AVANT (142) seconde promotion (promouvoir_attente) : un seul envoi, push_le toujours posé" "1|true|true" "$(deux_promotions av)"
verifier "AVANT (142) seconde promotion par la base (promouvoir_file) : un seul envoi, push_le toujours posé" "1|true|true" "$(deux_promotions_file av)"

# ══ ① LA MIGRATION ══════════════════════════════════════════════════════════
echo "── ① La migration s'applique, se rejoue ──"
SORTIE="$(APPLIQUER "$MIG")" || { echo "$SORTIE"; echo "❌ la migration ne s'applique pas"; exit 1; }
verifier "sept lignes de verdict, aucune en ECHEC" "7|0" "$(printf '%s\n' "$SORTIE" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE" | grep -c 'ECHEC' || true)"
SORTIE2="$(APPLIQUER "$MIG")" || { echo "$SORTIE2"; echo "❌ la migration ne se rejoue pas"; exit 1; }
verifier "rejeu : sept lignes, aucune en ECHEC" "7|0" "$(printf '%s\n' "$SORTIE2" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE2" | grep -c 'ECHEC' || true)"
verifier "EXECUTE : authenticated oui, anon non" "t|f" \
  "$(Q "select has_function_privilege('authenticated', 'public.notifier_message_conversation(text,text)', 'execute')::text;" | cut -c1)|$(Q "select has_function_privilege('anon', 'public.notifier_message_conversation(text,text)', 'execute')::text;" | cut -c1)"

# ══ ② APRÈS : la base diffuse ═══════════════════════════════════════════════
echo "── ② APRÈS : ① la base écrit toutes les lignes d'un message de groupe ──"
discussion ap
message msg_ap_1 grp_ap "$BOB" "1 second"
DEBIT_AVANT="$(Q "select coalesce(sum(n), 0) from public.debit_ecritures where table_nom = 'notifications' and source = '$BOB';")"
verifier "Bob, membre et auteur : ok, « prévenus » = les 99 autres membres (aucun écart qui trahirait sourdine, blocage ou suppression)" "true|99" \
  "$(EN "$BOB" "select (r->>'ok') || '|' || (r->>'prevenus') from public.notifier_message_conversation('grp_ap', 'msg_ap_1') r")"
verifier "96 lignes écrites (94 + les deux préfixes en collision), toutes d'origine serveur, AUCUN refus P0001" "96|96" \
  "$(lignes n_msg_ap_1_)|$(Q "select count(*) from public.notifications where id like 'n_msg_ap_1_%' and origine = 'serveur' and kind = 'message' and from_id = '$BOB' and ref_id = 'grp_ap';")"
verifier "ni la sourdine, ni qui a bloqué Bob, ni le compte en suppression, ni Bob lui-même" "0" \
  "$(Q "select count(*) from public.notifications where id like 'n_msg_ap_1_%' and user_id in ('$MUET', '$BLOQ', '$SUPP', '$BOB');")"
verifier "deux identifiants au même préfixe de 8 : deux lignes, deux identifiants (le second n'est plus perdu en 23505)" \
  "n_msg_ap_1_abcdef01|n_msg_ap_1_abcdef01_2" \
  "$(Q "select string_agg(id, '|' order by user_id) from public.notifications where id like 'n_msg_ap_1_%' and user_id in ('$X1', '$X2');")"
verifier "l'identifiant d'un membre est celui que son appareil fabrique (_idNotifMessage : n_<msg>_<8 car.>)" "n_msg_ap_1_${U1:0:8}" \
  "$(Q "select id from public.notifications where id like 'n_msg_ap_1_%' and user_id = '$U1';")"
verifier "texte DÉRIVÉ : le gabarit du groupe — ni le contenu du message, ni le nom du groupe" "96|0" \
  "$(Q "select count(*) from public.notifications where id like 'n_msg_ap_1_%' and content = 'bob_b a écrit dans un groupe';")|$(Q "select count(*) from public.notifications where id like 'n_msg_ap_1_%' and (content like '%Rendez-vous%' or content like '%cent%');")"
verifier "chaque ligne part en direct, sur le canal de SON destinataire" "96|96" \
  "$(Q "select count(*) from realtime.envois e join public.notifications n on n.id = e.payload->'record'->>'id' where n.id like 'n_msg_ap_1_%';")|$(Q "select count(*) from realtime.envois e join public.notifications n on n.id = e.payload->'record'->>'id' where n.id like 'n_msg_ap_1_%' and e.topic = 'user:' || n.user_id and e.event = 'notifications:INSERT';")"
verifier "le plafond par ligne de Bob n'est pas entamé (la diffusion en est exemptée, bornée en amont)" "$DEBIT_AVANT" \
  "$(Q "select coalesce(sum(n), 0) from public.debit_ecritures where table_nom = 'notifications' and source = '$BOB';")"
verifier "budget du jour en lignes, sous sa propre clé (jamais celui des avis aux inscrits)" "96|0" \
  "$(Q "select coalesce(sum(n), 0) from public.debit_jour where cle = 'notifications_messages' and source = '$BOB';")|$(Q "select coalesce(sum(n), 0) from public.debit_jour where cle = 'notifications_diffusion' and source = '$BOB';")"

echo "── ② APRÈS : ① les bornes ──"
message msg_ap_2 grp_ap "$BOB" "1 second"
verifier "un second message de Bob dans les 5 minutes : « fenetre », aucune ligne" "fenetre|0" \
  "$(EN "$BOB" "select public.notifier_message_conversation('grp_ap', 'msg_ap_2')->>'motif'")|$(lignes n_msg_ap_2_)"
message msg_ap_3 grp_ap "$U1" "1 second"
verifier "U1 répond dans la même minute : SA diffusion passe (la fenêtre est par expéditeur), Bob est prévenu" "true|1" \
  "$(EN "$U1" "select public.notifier_message_conversation('grp_ap', 'msg_ap_3')->>'ok'")|$(Q "select count(*) from public.notifications where id like 'n_msg_ap_3_%' and user_id = '$BOB';")"
verifier "…et celui qui a bloqué BOB (pas U1) l'est aussi : le blocage se lit par rapport à l'expéditeur" "1" \
  "$(Q "select count(*) from public.notifications where id like 'n_msg_ap_3_%' and user_id = '$BLOQ';")"
verifier "Kevin, hors de la discussion : « non_membre », aucune ligne" "non_membre|0" \
  "$(PREP "insert into public.conv_messages (id, conv_id, from_id) values ('msg_ap_k', 'grp_ap', '$KEVIN');"; EN "$KEVIN" "select public.notifier_message_conversation('grp_ap', 'msg_ap_k')->>'motif'")|$(lignes n_msg_ap_k_)"
verifier "U2 (membre) avec le message de BOB : « message_inconnu » — il faut en être l'auteur" "message_inconnu" \
  "$(EN "$U2" "select public.notifier_message_conversation('grp_ap', 'msg_ap_1')->>'motif'")"
message msg_ap_vieux dm_ap "$BOB" "20 minutes"
verifier "un message de plus de 10 minutes : « message_inconnu »" "message_inconnu|0" \
  "$(EN "$BOB" "select public.notifier_message_conversation('dm_ap', 'msg_ap_vieux')->>'motif'")|$(lignes n_msg_ap_vieux_)"
message msg_ap_dm dm_ap "$BOB" "1 second"
verifier "un 1:1 : une ligne, « t'a envoyé un message »" "1|bob_b t'a envoyé un message" \
  "$(EN "$BOB" "select public.notifier_message_conversation('dm_ap', 'msg_ap_dm')->>'ok'" >/dev/null; lignes n_msg_ap_dm_)|$(Q "select content from public.notifications where id like 'n_msg_ap_dm_%';")"
verifier "identifiant de message hors forme : « parametres »" "parametres" \
  "$(EN "$BOB" "select public.notifier_message_conversation('dm_ap', 'msg x''); --')->>'motif'")"
verifier "sans session (rôle authenticated, aucun compte) : « non_connecte »" "non_connecte" \
  "$(psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role authenticated; select public.notifier_message_conversation('dm_ap', 'msg_ap_dm')->>'motif'; commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET)$' || true)"
refuse "anon ne l'appelle pas" "permission denied" \
  "$(psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin; set local role anon; select public.notifier_message_conversation('dm_ap', 'msg_ap_dm'); commit;" 2>&1 || true)"
PREP "delete from public.debit_ecritures where table_nom = 'notifier_message';"
verifier "rejeu du même message (fenêtre levée) : ok, toujours 96 lignes, aucune erreur (ON CONFLICT DO NOTHING)" "true|96" \
  "$(EN "$BOB" "select public.notifier_message_conversation('grp_ap', 'msg_ap_1')->>'ok'")|$(lignes n_msg_ap_1_)"
message msg_ap_d2 dm2_ap "$BOB" "1 second"
PREP "insert into public.debit_jour (jour, cle, source, n) values ((now() at time zone 'UTC')::date, 'notifications_messages', '$BOB', 1500)
      on conflict (jour, cle, source) do update set n = 1500;"
verifier "budget du jour épuisé (compte récent : 1 500 lignes) : « debit », aucune ligne" "debit|0" \
  "$(EN "$BOB" "select public.notifier_message_conversation('dm2_ap', 'msg_ap_d2')->>'motif'")|$(lignes n_msg_ap_d2_)"

echo "── ② APRÈS : ② une notification réécrite repart ──"
verifier "seconde annulation : DEUX envois en direct, push_le remis à nul, non lue, plus récente" "2|false|true|true" "$(deux_annulations ap)"
verifier "seconde promotion (promouvoir_attente) : deux envois, push_le remis à nul" "2|false|true" "$(deux_promotions ap)"
verifier "seconde promotion par la base (promouvoir_file) : deux envois, push_le remis à nul" "2|false|true" "$(deux_promotions_file ap)"
ID_ANN="$(Q "select id from public.notifications where user_id = '$INES' and ref_id = 'ann_ap';")"
ESSAI "$INES" "update public.notifications set seen = true where id = '$ID_ANN'" >/dev/null
verifier "Inès lit la ligne (UPDATE de seen seul) : aucun envoi de plus" "2|t" "$(envois "$ID_ANN")|$(Q "select seen from public.notifications where id = '$ID_ANN';")"
refuse "un client ne réécrit pas created_at (il n'a l'UPDATE que de seen)" "permission denied" \
  "$(ESSAI "$INES" "update public.notifications set created_at = now(), seen = false where id = '$ID_ANN'")"
PREP "select set_config('passio.notification_serveur', '1', true);
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen) values ('n_fw_banc_1', '$INES', 'follow', '$LEA', null, 'lea te suit', false);"
PREP "insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen) values ('n_client_upd_1', '$INES', 'event_update', '$LEA', 'ann_ap', 'lea a modifié', false);"
PREP "update public.notifications set created_at = now() + interval '1 minute', seen = false where id in ('n_fw_banc_1', 'n_client_upd_1');"
verifier "hors de ce cas (abonnement serveur, ligne d'activité CLIENT) : une réécriture ne rediffuse rien" "1|1" "$(envois n_fw_banc_1)|$(envois n_client_upd_1)"
PREP "update public.notifications set created_at = now() - interval '1 day', seen = false where id = '$ID_ANN';"
verifier "une date qui RECULE ne rediffuse pas" "2" "$(envois "$ID_ANN")"

# ══ ③ MUTATIONS ═════════════════════════════════════════════════════════════
echo "── ③ MUTATION : chaque pièce retirée fait revenir son défaut ──"
PREP "drop trigger trg_rediffuser_notification on public.notifications;"
verifier "sans trg_rediffuser_notification : la seconde annulation ne part plus en direct (le banc le voit)" "1|false|true|true" "$(deux_annulations mu)"
PREP "$PREVENIR_PROD"
SORTIE3="$(APPLIQUER "$MIG")" || { echo "$SORTIE3"; echo "❌ la migration ne se réapplique pas après mutation"; exit 1; }
verifier "migration réappliquée : le déclencheur est de retour" "2|false|true|true" "$(deux_annulations mu2)"
PREP "$PREVENIR_PROD"
verifier "prevenir_inscrits_activite d'AVANT remise : push_le reste posé (le banc le voit)" "2|true|true|true" "$(deux_annulations mu3)"
SORTIE4="$(APPLIQUER "$MIG")" || { echo "$SORTIE4"; echo "❌ la migration ne se réapplique pas après la seconde mutation"; exit 1; }
verifier "réappliquée : verdict sans ECHEC" "0" "$(printf '%s\n' "$SORTIE4" | grep -c 'ECHEC' || true)"

# ══ ④ RETOUR ARRIÈRE ════════════════════════════════════════════════════════
echo "── ④ Retour arrière ──"
SORTIE5="$(APPLIQUER "$RETOUR")" || { echo "$SORTIE5"; echo "❌ le retour arrière ne s'applique pas"; exit 1; }
verifier "retour : trois lignes de verdict, aucune en ECHEC" "3|0" "$(printf '%s\n' "$SORTIE5" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE5" | grep -c 'ECHEC' || true)"
verifier "retour : la fonction de diffusion est retirée (le client retombe sur PGRST202)" "t" \
  "$(Q "select (to_regprocedure('public.notifier_message_conversation(text,text)') is null)::text;" | cut -c1)"
verifier "retour : le défaut revient (seconde annulation : un envoi, push_le posé)" "1|true|true|true" "$(deux_annulations rt)"
SORTIE6="$(APPLIQUER "$RETOUR")" || { echo "$SORTIE6"; echo "❌ le retour arrière ne se rejoue pas"; exit 1; }
SORTIE7="$(APPLIQUER "$MIG")" || { echo "$SORTIE7"; echo "❌ la migration ne se réapplique pas après le retour"; exit 1; }
verifier "la migration se réapplique après le retour" "7|0" "$(printf '%s\n' "$SORTIE7" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE7" | grep -c 'ECHEC' || true)"

# ══ ⑤ SUITE DU 2026-12-21 : CHAQUE MESSAGE PRÉVIENT ═════════════════════════
# migration_notifier_chaque_message_2026-12-21.sql (et son retour). Ici la
# migration du 28/11 est appliquée : la fenêtre de 5 minutes est en place.
echo "── ⑤ Suite du 2026-12-21 : chaque message prévient ──"
SUITE="$RACINE/migrations/migration_notifier_chaque_message_2026-12-21.sql"
SUITE_RETOUR="$RACINE/migrations/migration_notifier_chaque_message_retour_2026-12-21.sql"
for f in "$SUITE" "$SUITE_RETOUR"; do [ -f "$f" ] || { echo "❌ introuvable : $f"; exit 1; }; done
MD5_NOTIFIER() { Q "select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.notifier_message_conversation(text,text)');"; }
# Trois messages de suite dans la discussion d'une activité (suffixe $1), compteurs
# remis à zéro avant. Rend les trois réponses puis les lignes écrites pour Inès.
trois_messages() {
  PREP "delete from public.debit_ecritures where table_nom like 'notifier_message%';
        delete from public.debit_jour where source = '$BOB';
        insert into public.conversations (id, is_group, created_by, group_name) values ('evgrp_$1', true, '$LEA', 'Pique-nique');
        insert into public.conv_members (conv_id, user_id, muted) values ('evgrp_$1', '$LEA', false), ('evgrp_$1', '$BOB', false), ('evgrp_$1', '$INES', false);"
  local i r=""
  for i in 1 2 3; do
    message "msg_$1_$i" "evgrp_$1" "$BOB" "1 second"
    r="$r$(EN "$BOB" "select coalesce(r->>'motif', r->>'ok') from public.notifier_message_conversation('evgrp_$1', 'msg_$1_$i') r")|"
  done
  echo "$r$(Q "select count(*) from public.notifications where user_id = '$INES' and kind = 'message' and ref_id = 'evgrp_$1';")"
}
verifier "AVANT la suite : trois messages de suite dans une discussion d'activité, UN seul prévient (le défaut du 21/12)" \
  "true|fenetre|fenetre|1" "$(trois_messages s0)"
SORTIE_S="$(APPLIQUER "$SUITE")" || { echo "$SORTIE_S"; echo "❌ la suite du 2026-12-21 ne s'applique pas"; exit 1; }
verifier "suite : trois lignes de verdict, aucune en ECHEC" "3|0" "$(printf '%s\n' "$SORTIE_S" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE_S" | grep -c 'ECHEC' || true)"
SORTIE_S2="$(APPLIQUER "$SUITE")" || { echo "$SORTIE_S2"; echo "❌ la suite ne se rejoue pas"; exit 1; }
verifier "suite, rejeu : trois lignes, aucune en ECHEC" "3|0" "$(printf '%s\n' "$SORTIE_S2" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE_S2" | grep -c 'ECHEC' || true)"
verifier "suite : EXECUTE toujours à authenticated seulement" "t|f" \
  "$(Q "select has_function_privilege('authenticated', 'public.notifier_message_conversation(text,text)', 'execute')::text;" | cut -c1)|$(Q "select has_function_privilege('anon', 'public.notifier_message_conversation(text,text)', 'execute')::text;" | cut -c1)"
verifier "APRÈS : les trois messages préviennent, une ligne chacun pour Inès" "true|true|true|3" "$(trois_messages s1)"
verifier "…l'organisatrice aussi, jamais l'expéditeur, texte du gabarit (ni contenu, ni nom du groupe)" "3|0|3" \
  "$(Q "select count(*) from public.notifications where user_id = '$LEA' and ref_id = 'evgrp_s1';")|$(Q "select count(*) from public.notifications where user_id = '$BOB' and ref_id = 'evgrp_s1';")|$(Q "select count(*) from public.notifications where ref_id = 'evgrp_s1' and user_id = '$INES' and content = 'bob_b a écrit dans un groupe';")"
verifier "…chacune part en direct sur le canal de son destinataire" "3" \
  "$(Q "select count(*) from realtime.envois e join public.notifications n on n.id = e.payload->'record'->>'id' where n.ref_id = 'evgrp_s1' and n.user_id = '$INES';")"
verifier "un rejeu du même message ne double rien (ON CONFLICT DO NOTHING)" "true|3" \
  "$(EN "$BOB" "select public.notifier_message_conversation('evgrp_s1', 'msg_s1_3')->>'ok'")|$(Q "select count(*) from public.notifications where user_id = '$INES' and ref_id = 'evgrp_s1';")"
PREP "update public.conv_members set muted = true where conv_id = 'evgrp_s1' and user_id = '$INES';"
message msg_s1_4 evgrp_s1 "$BOB" "1 second"
verifier "la sourdine tient : Inès a coupé la discussion, le quatrième message ne l'atteint pas (Léa si)" "true|3|4" \
  "$(EN "$BOB" "select public.notifier_message_conversation('evgrp_s1', 'msg_s1_4')->>'ok'")|$(Q "select count(*) from public.notifications where user_id = '$INES' and ref_id = 'evgrp_s1';")|$(Q "select count(*) from public.notifications where user_id = '$LEA' and ref_id = 'evgrp_s1';")"
# Le plafond par compte borne seul une rafale : le 20e appel de la minute passe, le
# 21e non. Les deux partent dans UNE transaction (même `now()`, donc même minute).
message msg_s1_5 evgrp_s1 "$BOB" "1 second"
message msg_s1_6 evgrp_s1 "$BOB" "1 second"
PREP "delete from public.debit_ecritures where table_nom like 'notifier_message%'; delete from public.debit_jour where source = '$BOB';"
verifier "20 diffusions par minute et par compte : la 20e passe, la 21e est refusée (« debit »), sans ligne" "true|debit|0" \
  "$(psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -X -tA -q -c "begin;
     insert into public.debit_ecritures (minute, table_nom, source, n) values (date_trunc('minute', now()), 'notifier_message_compte', '$BOB', 19);
     set local role authenticated; set local request.jwt.claim.sub='$BOB';
     select coalesce(r->>'motif', r->>'ok') || '|' || coalesce(s->>'motif', s->>'ok')
       from public.notifier_message_conversation('evgrp_s1', 'msg_s1_5') r, public.notifier_message_conversation('evgrp_s1', 'msg_s1_6') s;
     commit;" 2>&1 | grep -v -E '^(BEGIN|COMMIT|SET|INSERT.*)$' | tr -d '\n')|$(lignes n_msg_s1_6_)"
verifier "Kevin, hors de la discussion : toujours « non_membre »" "non_membre" \
  "$(PREP "insert into public.conv_messages (id, conv_id, from_id) values ('msg_s1_k', 'evgrp_s1', '$KEVIN');"; EN "$KEVIN" "select public.notifier_message_conversation('evgrp_s1', 'msg_s1_k')->>'motif'")"
# Retour arrière de la suite : la fenêtre revient, le corps est celui du 28/11.
SORTIE_SR="$(APPLIQUER "$SUITE_RETOUR")" || { echo "$SORTIE_SR"; echo "❌ le retour de la suite ne s'applique pas"; exit 1; }
verifier "retour de la suite : trois lignes de verdict, aucune en ECHEC, corps du 2026-11-28" "3|0|afe1c73464cb15d6667e0ce2ebf569f3" \
  "$(printf '%s\n' "$SORTIE_SR" | grep -c -E '^ *[0-9]+ \|' || true)|$(printf '%s\n' "$SORTIE_SR" | grep -c 'ECHEC' || true)|$(MD5_NOTIFIER)"
verifier "retour de la suite : le défaut revient (un seul message sur trois prévient)" "true|fenetre|fenetre|1" "$(trois_messages s2)"
SORTIE_SR2="$(APPLIQUER "$SUITE_RETOUR")" || { echo "$SORTIE_SR2"; echo "❌ le retour de la suite ne se rejoue pas"; exit 1; }
SORTIE_S3="$(APPLIQUER "$SUITE")" || { echo "$SORTIE_S3"; echo "❌ la suite ne se réapplique pas après son retour"; exit 1; }
verifier "la suite se réapplique après son retour" "true|true|true|3" "$(trois_messages s3)"
# Garde d'empreinte : un corps inconnu arrête la suite ET son retour.
PREP "create or replace function public.notifier_message_conversation(p_conv_id text, p_msg_id text) returns jsonb language plpgsql security definer set search_path = '' as \$f\$ begin return '{}'::jsonb; end \$f\$;"
if SORTIE_S4="$(APPLIQUER "$SUITE")"; then GARDE="appliquée"; else GARDE="arrêtée"; fi
verifier "notifier_message_conversation réécrite ailleurs : la suite est ARRÊTÉE" "arrêtée" "$GARDE"
refuse "…et le dit" "a changé depuis la mesure du 2026-12-21" "$SORTIE_S4"
if SORTIE_S5="$(APPLIQUER "$SUITE_RETOUR")"; then GARDE="appliqué"; else GARDE="arrêté"; fi
verifier "…son retour aussi refuse un corps inconnu" "arrêté" "$GARDE"
PREP "drop function public.notifier_message_conversation(text, text);"
if SORTIE_S6="$(APPLIQUER "$SUITE")"; then GARDE="appliquée"; else GARDE="arrêtée"; fi
verifier "fonction ABSENTE : la suite est arrêtée (la migration du 28/11 d'abord)" "arrêtée" "$GARDE"
# Le banc repart de l'état du 28/11 pour la garde ci-dessous.
SORTIE_S7="$(APPLIQUER "$MIG")" || { echo "$SORTIE_S7"; echo "❌ la migration du 28/11 ne se réapplique pas après la suite"; exit 1; }
verifier "état du 28/11 rendu pour la suite du banc" "afe1c73464cb15d6667e0ce2ebf569f3" "$(MD5_NOTIFIER)"

# ══ ③ bis GARDE D'EMPREINTE (en dernier : elle altère une définition) ════════
echo "── ③ bis Garde : une définition changée arrête tout ──"
PREP "create or replace function public.promouvoir_attente(p_event_id text, p_user_id text default null) returns jsonb language plpgsql security definer set search_path = '' as \$f\$ begin return '{}'::jsonb; end \$f\$;"
if SORTIE8="$(APPLIQUER "$MIG")"; then GARDE="appliquée"; else GARDE="arrêtée"; fi
verifier "promouvoir_attente réécrite ailleurs : la migration est ARRÊTÉE" "arrêtée" "$GARDE"
refuse "…et le dit" "a changé depuis la mesure" "$SORTIE8"
if SORTIE9="$(APPLIQUER "$RETOUR")"; then GARDE="appliqué"; else GARDE="arrêté"; fi
verifier "…le retour arrière aussi refuse une définition inconnue" "arrêté" "$GARDE"

echo
echo "banc rencontrer_diffusion : $ok ✅ · $ko ❌"
[ "$ko" -eq 0 ]
