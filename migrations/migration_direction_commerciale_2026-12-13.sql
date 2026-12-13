-- ═══════════════════════════════════════════════════════════════════════════
-- DIRECTION COMMERCIALE — CRM, opposition, journal, réglages (2026-12-13)
--
-- Séparée des fonctions essentielles de PASSIO : tables préfixées `commercial_`,
-- RLS activée SANS aucune politique et droits retirés à anon/authenticated —
-- seul le service_role (la fonction `commercial`) y touche, et uniquement par
-- les fonctions SQL ci-dessous. Une erreur ici ne peut rien casser dans l'app :
-- aucune table de l'app n'est lue en écriture, aucun déclencheur n'y est posé.
--
-- ENVOIS COUPÉS PAR DÉFAUT (`envois_actifs = false`). La recherche et la
-- qualification tournent ; rien ne part tant que Benjamin n'a pas :
--   1. un compte d'envoi SÉPARÉ du Brevo des confirmations d'inscription,
--   2. posé sa clé (secret COMMERCIAL_BREVO_API_KEY ou COMMERCIAL_RESEND_API_KEY),
--   3. renseigné l'expéditeur, le lien LinkedIn officiel et la vidéo,
--   4. basculé l'interrupteur depuis le pilotage.
--
-- Données personnelles minimisées : uniquement des adresses PROFESSIONNELLES
-- publiées (contact d'un club, d'une association, d'un créateur, d'une
-- entreprise), avec leur source. L'opposition est gardée sous forme d'empreinte
-- SHA-256 de l'adresse normalisée (et du domaine pour une opposition d'organisation).
-- Base légale : intérêt légitime B2B (CNIL : prospection d'un professionnel
-- sur une adresse pro, message en rapport avec son activité, opposition simple).
-- ═══════════════════════════════════════════════════════════════════════════

begin;

create extension if not exists pgcrypto;

-- ─── Réglages (une seule ligne) ────────────────────────────────────────────
create table if not exists public.commercial_reglages (
  id                      boolean primary key default true check (id),
  envois_actifs           boolean not null default false,
  arret_urgence           boolean not null default false,
  quota_max_jour          integer not null default 100 check (quota_max_jour between 0 and 500),
  montee_debut            date,                       -- 1er jour d'envoi réel : départ de la montée en charge
  heure_debut             integer not null default 0  check (heure_debut between 0 and 23),   -- 24 h/24 (demande de Benjamin, 2026-12-13)
  heure_fin               integer not null default 24 check (heure_fin between 1 and 24),
  jours_envoi             integer[] not null default '{1,2,3,4,5,6,7}',  -- ISO : 1 = lundi ; tous les jours
  expediteur_nom          text not null default 'Benjamin LADAME — PASSIO',
  expediteur_email        text,                       -- adresse du domaine d'envoi dédié (jamais celui des confirmations)
  reponse_a               text,                       -- où arrivent les réponses
  lien_app                text not null default 'https://passio-app.netlify.app/',
  lien_linkedin           text,                       -- OBLIGATOIRE avant tout envoi : jamais inventé
  lien_video              text default 'https://passio-app.netlify.app/presentation/',  -- page où la vidéo se regarde (repli si la pièce jointe est refusée)
  piece_jointe_url        text default 'https://passio-app.netlify.app/presentation/passio-presentation.mp4',  -- MP4 compressé (2,28 Mo), vérifié avant chaque passage
  piece_jointe_nom        text not null default 'PASSIO-presentation.mp4',
  piece_jointe_max_octets integer not null default 2500000,
  lien_dossier_investisseur text,                     -- piste investisseurs : rien ne part sans lui
  relance_apres_jours     integer not null default 10,
  recontact_apres_jours   integer not null default 180,
  taux_erreur_max         numeric not null default 0.15,
  jeton_ingestion_sha256  text not null,
  jeton_webhook_sha256    text not null,
  maj                     timestamptz not null default now()
);
insert into public.commercial_reglages (id, jeton_ingestion_sha256, jeton_webhook_sha256)
values (true, '040faf9c50f1d5bee172efaa9be443d0733b02dc0769689566afabb198a21040',
              '110046d32021fa175de674781ba8957e37d4340b263d2e9c33fa72f249dab764')
on conflict (id) do nothing;

-- ─── Agents (état, pause, battement) ───────────────────────────────────────
create table if not exists public.commercial_agents (
  id               text primary key,
  nom              text not null,
  role             text not null,
  actif            boolean not null default true,
  dernier_battement timestamptz,
  dernier_etat     text,
  compteur_jour    integer not null default 0,
  jour_compteur    date,
  config           jsonb not null default '{}'::jsonb
);
insert into public.commercial_agents (id, nom, role) values
  ('directeur',     'Directeur commercial',          'Coordonne, fixe les priorités du jour, lit les résultats'),
  ('communautes',   'Recherche de communautés',      'Clubs, associations, forums, organisateurs et leurs contacts pro'),
  ('passions',      'Recherche de passions',         'Explore toutes les passions, y compris les plus rares'),
  ('createurs',     'Créateurs de contenu',          'Créateurs avec adresse pro publique (collaborations)'),
  ('associations',  'Associations et fédérations',   'Partenariats qui touchent une communauté entière'),
  ('territoires',   'Acquisition géographique',      'Commune → département → région → pays ; priorité Annecy / Auvergne-Rhône-Alpes'),
  ('envoi',         'Envoi des e-mails',             'Vérifie, personnalise, joint la vidéo, envoie, enregistre'),
  ('marketing',     'Marketing et réseaux sociaux',  'Contenus sur les canaux autorisés'),
  ('partenariats',  'Partenariats',                  'Commerces spécialisés, médias, salons, événements'),
  ('investisseurs', 'Investisseurs',                 'Business angels, incubateurs — piste séparée'),
  ('suivi',         'Suivi commercial',              'Réponses, relances, oppositions respectées immédiatement'),
  ('optimisation',  'Optimisation',                  'Passions, territoires et messages qui amènent des inscrits')
on conflict (id) do nothing;

-- ─── Prospects (organisations et créateurs) ────────────────────────────────
create table if not exists public.commercial_prospects (
  id              uuid primary key default gen_random_uuid(),
  cle             text not null unique,                 -- adresse normalisée : anti-doublon absolu
  domaine         text,
  nom             text not null,
  categorie       text not null check (categorie in ('association','club','federation','communaute','organisateur','createur','commerce','media','evenement','entreprise','investisseur','incubateur')),
  piste           text not null default 'acquisition' check (piste in ('acquisition','investisseur')),
  passion         text,
  campagne        text,                                 -- utm_campaign ([a-z0-9_-]{1,32})
  commune         text,
  departement     text,
  region          text,
  pays            text not null default 'FR',
  site            text,
  source_url      text not null,                        -- d'où vient l'adresse (preuve de publication)
  email           text not null,
  type_adresse    text not null check (type_adresse in ('generique_pro','nominative_pro')),
  base_legale     text not null default 'interet_legitime_b2b' check (base_legale in ('interet_legitime_b2b','consentement')),
  accroche        text,                                 -- 1–2 phrases vérifiées : pourquoi PASSIO les concerne
  audience        integer,                              -- membres / abonnés si publiés (jamais estimés)
  score           integer not null default 50 check (score between 0 and 100),
  statut          text not null default 'qualifie' check (statut in ('qualifie','en_cours','contacte','relance','repondu','interesse','partenaire','oppose','rejete','erreur')),
  agent           text references public.commercial_agents(id),
  decouvert_le    timestamptz not null default now(),
  dernier_contact timestamptz,
  nb_contacts     integer not null default 0,
  bail            timestamptz                           -- verrou d'envoi (anti double envoi)
);
create index if not exists commercial_prospects_statut on public.commercial_prospects (statut, score desc);
create index if not exists commercial_prospects_domaine on public.commercial_prospects (domaine);

-- ─── Envois (ce qui est RÉELLEMENT parti, ou a échoué) ─────────────────────
create table if not exists public.commercial_envois (
  id            uuid primary key default gen_random_uuid(),
  prospect_id   uuid not null references public.commercial_prospects(id) on delete cascade,
  type          text not null default 'premier' check (type in ('premier','relance','test')),
  statut        text not null check (statut in ('envoye','delivre','ouvert','clique','repondu','rebond','plainte','oppose','erreur')),
  objet         text not null,
  piece_jointe  boolean not null default false,
  pj_octets     integer,
  fournisseur   text,
  message_id    text unique,
  erreur        text,
  cree_le       timestamptz not null default now(),
  maj           timestamptz not null default now()
);
create index if not exists commercial_envois_jour on public.commercial_envois (cree_le);

-- ─── Opposition (définitive) ───────────────────────────────────────────────
create table if not exists public.commercial_oppositions (
  empreinte  text primary key,          -- sha256(adresse normalisée) ou sha256('@' || domaine)
  motif      text not null,
  cree_le    timestamptz not null default now()
);

-- ─── Journal (incidents, gestes, battements notables) ──────────────────────
create table if not exists public.commercial_journal (
  id       bigint generated always as identity primary key,
  agent    text,
  niveau   text not null check (niveau in ('info','alerte','incident')),
  message  text not null,
  details  jsonb not null default '{}'::jsonb,
  cree_le  timestamptz not null default now()
);
create index if not exists commercial_journal_date on public.commercial_journal (cree_le desc);

-- ─── Verrouillage : service_role seulement ─────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['commercial_reglages','commercial_agents','commercial_prospects','commercial_envois','commercial_oppositions','commercial_journal'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ═══ Fonctions (service_role seulement) ════════════════════════════════════

create or replace function public.commercial_empreinte(p text)
returns text language sql immutable as $$
  select encode(extensions.digest(lower(btrim(coalesce(p, ''))), 'sha256'), 'hex')
$$;

-- Ingestion d'un lot de prospects déjà qualifiés par la recherche.
create or replace function public.commercial_ingerer(p_lot jsonb, p_agent text default 'communautes')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  e jsonb; adr text; dom text; n_ok int := 0; n_doublon int := 0; n_oppose int := 0; n_rejet int := 0; rid uuid;
begin
  if jsonb_typeof(p_lot) is distinct from 'array' then raise exception 'lot_invalide'; end if;
  for e in select * from jsonb_array_elements(p_lot) loop
    adr := lower(btrim(coalesce(e->>'email', '')));
    if adr !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' or coalesce(e->>'source_url', '') !~ '^https?://' or coalesce(btrim(e->>'nom'), '') = '' then
      n_rejet := n_rejet + 1; continue;
    end if;
    dom := split_part(adr, '@', 2);
    if exists (select 1 from commercial_oppositions o where o.empreinte in (commercial_empreinte(adr), commercial_empreinte('@' || dom))) then
      n_oppose := n_oppose + 1; continue;
    end if;
    begin
      insert into commercial_prospects (cle, domaine, nom, categorie, piste, passion, campagne, commune, departement, region, pays, site, source_url, email, type_adresse, base_legale, accroche, audience, score, agent)
      values (adr, dom, left(e->>'nom', 200), e->>'categorie', coalesce(e->>'piste', 'acquisition'), left(e->>'passion', 80), left(e->>'campagne', 32),
              left(e->>'commune', 80), left(e->>'departement', 80), left(e->>'region', 80), coalesce(nullif(e->>'pays', ''), 'FR'),
              left(e->>'site', 300), left(e->>'source_url', 500), adr, e->>'type_adresse', coalesce(e->>'base_legale', 'interet_legitime_b2b'),
              left(e->>'accroche', 400), nullif(e->>'audience', '')::int, least(100, greatest(0, coalesce((e->>'score')::int, 50))),
              coalesce((select id from commercial_agents where id = coalesce(e->>'agent', p_agent)), 'communautes'))
      on conflict (cle) do nothing returning id into rid;
      if rid is null then n_doublon := n_doublon + 1; else n_ok := n_ok + 1; end if;
      rid := null;
    exception when others then n_rejet := n_rejet + 1;
    end;
  end loop;
  return jsonb_build_object('ajoutes', n_ok, 'doublons', n_doublon, 'opposes', n_oppose, 'rejetes', n_rejet);
end $$;

-- Réserve jusqu'à p_limite prospects à contacter (bail de 15 min, SKIP LOCKED :
-- deux exécutions simultanées ne prennent jamais le même).
create or replace function public.commercial_reserver(p_limite int)
returns setof public.commercial_prospects language plpgsql security definer set search_path = public, extensions as $$
declare r public.commercial_reglages;
begin
  select * into r from commercial_reglages where id;
  return query
  with choisis as (
    select p.id from commercial_prospects p
    where (p.bail is null or p.bail < now())
      and (
        (p.statut = 'qualifie' and (p.dernier_contact is null or p.dernier_contact < now() - make_interval(days => r.recontact_apres_jours)))
        or (p.statut = 'contacte' and p.nb_contacts = 1 and p.dernier_contact < now() - make_interval(days => r.relance_apres_jours))
      )
      and (p.piste = 'acquisition' or r.lien_dossier_investisseur is not null)
      and not exists (select 1 from commercial_oppositions o where o.empreinte in (commercial_empreinte(p.cle), commercial_empreinte('@' || p.domaine)))
    order by (p.statut = 'qualifie') desc, p.score desc, p.decouvert_le
    limit greatest(0, least(p_limite, 50))
    for update skip locked
  )
  update commercial_prospects p set bail = now() + interval '15 minutes'
  from choisis where p.id = choisis.id
  returning p.*;
end $$;

-- Note un envoi (réussi ou en erreur) et libère le bail.
create or replace function public.commercial_noter_envoi(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare pid uuid := (p->>'prospect_id')::uuid; ok boolean := (p->>'statut') = 'envoye';
begin
  insert into commercial_envois (prospect_id, type, statut, objet, piece_jointe, pj_octets, fournisseur, message_id, erreur)
  values (pid, coalesce(p->>'type', 'premier'), p->>'statut', left(coalesce(p->>'objet', ''), 300), coalesce((p->>'piece_jointe')::boolean, false),
          nullif(p->>'pj_octets', '')::int, p->>'fournisseur', nullif(p->>'message_id', ''), left(p->>'erreur', 500));
  update commercial_prospects set bail = null,
    -- Deux échecs pour la même adresse : elle sort de la file (plus de nouvel essai à chaque passage).
    statut = case when ok then (case when nb_contacts >= 1 then 'relance' else 'contacte' end)
                  when (select count(*) from commercial_envois e where e.prospect_id = pid and e.statut = 'erreur') >= 2 then 'erreur'
                  else statut end,
    nb_contacts = nb_contacts + (case when ok then 1 else 0 end),
    dernier_contact = case when ok then now() else dernier_contact end
  where id = pid;
end $$;

create or replace function public.commercial_liberer(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update commercial_prospects set bail = null where id = any(p_ids);
$$;

-- Opposition (lien de désinscription, plainte, demande par réponse) : l'adresse,
-- et tout le domaine si l'organisation le demande. Définitive, immédiate.
create or replace function public.commercial_opposer(p_prospect uuid, p_domaine boolean default false, p_motif text default 'desinscription')
returns boolean language plpgsql security definer set search_path = public as $$
declare pr commercial_prospects;
begin
  select * into pr from commercial_prospects where id = p_prospect;
  if not found then return false; end if;
  insert into commercial_oppositions (empreinte, motif) values (commercial_empreinte(pr.cle), left(p_motif, 60)) on conflict do nothing;
  if p_domaine then insert into commercial_oppositions (empreinte, motif) values (commercial_empreinte('@' || pr.domaine), left(p_motif, 60) || '_organisation') on conflict do nothing; end if;
  update commercial_prospects set statut = 'oppose', bail = null where id = pr.id or (p_domaine and domaine = pr.domaine);
  insert into commercial_journal (agent, niveau, message) values ('suivi', 'info', 'Opposition enregistrée et respectée immédiatement (' || left(p_motif, 60) || ')');
  return true;
end $$;

-- Événements du fournisseur (délivré, ouvert, rebond, plainte, désinscription).
create or replace function public.commercial_evenement(p_message_id text, p_type text)
returns boolean language plpgsql security definer set search_path = public as $$
declare e commercial_envois; rang_actuel int; rang_neuf int;
  rangs constant jsonb := '{"envoye":0,"delivre":1,"ouvert":2,"clique":3,"repondu":4,"rebond":5,"erreur":5,"plainte":6,"oppose":6}';
begin
  select * into e from commercial_envois where message_id = p_message_id;
  if not found or not (rangs ? p_type) then return false; end if;
  rang_actuel := (rangs->>e.statut)::int; rang_neuf := (rangs->>p_type)::int;
  if rang_neuf > rang_actuel then update commercial_envois set statut = p_type, maj = now() where id = e.id; end if;
  if p_type in ('plainte','oppose') then perform commercial_opposer(e.prospect_id, false, p_type); end if;
  if p_type = 'rebond' then update commercial_prospects set statut = 'erreur' where id = e.prospect_id; end if;
  if p_type = 'repondu' then update commercial_prospects set statut = 'repondu' where id = e.prospect_id and statut not in ('oppose','partenaire'); end if;
  return true;
end $$;

create or replace function public.commercial_battement(p_agent text, p_etat text, p_compteur int default 0)
returns void language sql security definer set search_path = public as $$
  update commercial_agents set dernier_battement = now(), dernier_etat = left(p_etat, 300),
    compteur_jour = case when jour_compteur = (now() at time zone 'Europe/Paris')::date then compteur_jour + greatest(p_compteur, 0) else greatest(p_compteur, 0) end,
    jour_compteur = (now() at time zone 'Europe/Paris')::date
  where id = p_agent;
$$;

create or replace function public.commercial_noter(p_agent text, p_niveau text, p_message text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into commercial_journal (agent, niveau, message, details) values (p_agent, p_niveau, left(p_message, 500), coalesce(p_details, '{}'::jsonb));
$$;

-- Réglages et agents, depuis le pilotage (liste FERMÉE de champs).
create or replace function public.commercial_regler(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p ? 'agent' then
    update commercial_agents set actif = coalesce((p->>'actif')::boolean, actif) where id = p->>'agent';
    insert into commercial_journal (agent, niveau, message) values (p->>'agent', 'info', case when (p->>'actif')::boolean then 'Agent relancé depuis le pilotage' else 'Agent suspendu depuis le pilotage' end);
  end if;
  update commercial_reglages set
    envois_actifs   = coalesce((p->>'envois_actifs')::boolean, envois_actifs),
    arret_urgence   = coalesce((p->>'arret_urgence')::boolean, arret_urgence),
    quota_max_jour  = coalesce(least(500, greatest(0, (p->>'quota_max_jour')::int)), quota_max_jour),
    expediteur_email = case when p ? 'expediteur_email' then nullif(btrim(p->>'expediteur_email'), '') else expediteur_email end,
    reponse_a       = case when p ? 'reponse_a' then nullif(btrim(p->>'reponse_a'), '') else reponse_a end,
    lien_linkedin   = case when p ? 'lien_linkedin' then nullif(btrim(p->>'lien_linkedin'), '') else lien_linkedin end,
    lien_video      = case when p ? 'lien_video' then nullif(btrim(p->>'lien_video'), '') else lien_video end,
    piece_jointe_url = case when p ? 'piece_jointe_url' then nullif(btrim(p->>'piece_jointe_url'), '') else piece_jointe_url end,
    lien_dossier_investisseur = case when p ? 'lien_dossier_investisseur' then nullif(btrim(p->>'lien_dossier_investisseur'), '') else lien_dossier_investisseur end,
    montee_debut    = case when coalesce((p->>'envois_actifs')::boolean, false) and montee_debut is null then (now() at time zone 'Europe/Paris')::date else montee_debut end,
    maj = now()
  where id;
  if p ? 'envois_actifs' or p ? 'arret_urgence' then
    insert into commercial_journal (agent, niveau, message, details) values ('directeur', 'info', 'Réglage d''envoi changé depuis le pilotage', p - 'agent');
  end if;
  return (select to_jsonb(r) - 'jeton_ingestion_sha256' - 'jeton_webhook_sha256' from commercial_reglages r where id);
end $$;

-- Tout ce que la rubrique « Direction commerciale » affiche, en une lecture.
create or replace function public.commercial_etat()
returns jsonb language sql security definer set search_path = public as $$
  with j as (select (now() at time zone 'Europe/Paris')::date as auj),
  per as (select 'jour' as p, (select auj from j)::timestamp at time zone 'Europe/Paris' as depuis
          union all select 'semaine', now() - interval '7 days'
          union all select 'mois', now() - interval '30 days'
          union all select 'total', '-infinity'::timestamptz)
  select jsonb_build_object(
    'reglages', (select to_jsonb(r) - 'jeton_ingestion_sha256' - 'jeton_webhook_sha256' from commercial_reglages r where id),
    'agents', (select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]') from commercial_agents a),
    'periodes', (select jsonb_object_agg(per.p, jsonb_build_object(
        'decouverts', (select count(*) from commercial_prospects x where x.decouvert_le >= per.depuis),
        'envoyes',    (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.statut <> 'erreur' and e.type <> 'test'),
        'delivres',   (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.statut in ('delivre','ouvert','clique','repondu')),
        'ouverts',    (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.statut in ('ouvert','clique','repondu')),
        'repondus',   (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.statut = 'repondu'),
        'erreurs',    (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.statut in ('erreur','rebond','plainte')),
        'videos',     (select count(*) from commercial_envois e where e.cree_le >= per.depuis and e.piece_jointe and e.statut <> 'erreur'),
        'oppositions',(select count(*) from commercial_oppositions o where o.cree_le >= per.depuis),
        'visites',    (select coalesce(sum(c.n), 0) from croissance_jour c where c.mesure = 'visite' and c.valeur = 'prospection' and c.jour >= (per.depuis at time zone 'Europe/Paris')::date),
        'inscrits',   (select coalesce(sum(c.n), 0) from croissance_jour c where c.mesure = 'inscription' and c.valeur = 'prospection' and c.jour >= (per.depuis at time zone 'Europe/Paris')::date)
      )) from per),
    'statuts', (select coalesce(jsonb_object_agg(statut, n), '{}') from (select statut, count(*) n from commercial_prospects group by statut) s),
    'a_contacter', (select count(*) from commercial_prospects where statut = 'qualifie'),
    'passions', (select coalesce(jsonb_agg(x), '[]') from (select passion, count(*) filter (where nb_contacts > 0) contactes, count(*) filter (where statut in ('repondu','interesse','partenaire')) reponses, count(*) total from commercial_prospects where passion is not null group by passion order by reponses desc, contactes desc, total desc limit 12) x),
    'territoires', (select coalesce(jsonb_agg(x), '[]') from (select coalesce(region, pays) territoire, count(*) filter (where nb_contacts > 0) contactes, count(*) filter (where statut in ('repondu','interesse','partenaire')) reponses, count(*) total from commercial_prospects group by 1 order by reponses desc, contactes desc, total desc limit 12) x),
    'partenariats', (select coalesce(jsonb_agg(jsonb_build_object('nom', nom, 'passion', passion, 'statut', statut)), '[]') from commercial_prospects where statut in ('interesse','partenaire')),
    'journal', (select coalesce(jsonb_agg(to_jsonb(l) order by l.cree_le desc), '[]') from (select agent, niveau, message, cree_le from commercial_journal order by cree_le desc limit 25) l),
    'incidents_24h', (select count(*) from commercial_journal where niveau = 'incident' and cree_le > now() - interval '24 hours'),
    'derniers_envois', (select coalesce(jsonb_agg(x), '[]') from (select p.nom, p.passion, p.commune, e.statut, e.piece_jointe, e.cree_le from commercial_envois e join commercial_prospects p on p.id = e.prospect_id order by e.cree_le desc limit 15) x),
    'lu_le', now()
  );
$$;

-- Compteurs du jour pour le quota et le disjoncteur.
create or replace function public.commercial_compteurs_jour()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'envoyes', count(*) filter (where statut <> 'erreur' and type <> 'test'),
    'erreurs', count(*) filter (where statut in ('erreur','rebond','plainte')),
    'plaintes', count(*) filter (where statut = 'plainte'))
  from commercial_envois where cree_le >= ((now() at time zone 'Europe/Paris')::date)::timestamp at time zone 'Europe/Paris';
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'commercial_empreinte(text)', 'commercial_ingerer(jsonb,text)', 'commercial_reserver(integer)', 'commercial_noter_envoi(jsonb)',
    'commercial_liberer(uuid[])', 'commercial_opposer(uuid,boolean,text)', 'commercial_evenement(text,text)', 'commercial_battement(text,text,integer)',
    'commercial_noter(text,text,text,jsonb)', 'commercial_regler(jsonb)', 'commercial_etat()', 'commercial_compteurs_jour()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ─── Minuteur : un passage toutes les 15 min (même secret de veille, Vault) ──
-- La fonction décide seule si elle envoie (interrupteur, heures, quota) : sans
-- fournisseur ou envois coupés, le passage ne fait que ses contrôles de santé.
select cron.unschedule('commercial_passage') where exists (select 1 from cron.job where jobname = 'commercial_passage');
select cron.schedule('commercial_passage', '*/15 * * * *', $passage$
  do $c$
  declare s text; k text; u text;
  begin
    select decrypted_secret into strict s from vault.decrypted_secrets where name = 'pilotage_veille_secret';
    select decrypted_secret into strict k from vault.decrypted_secrets where name = 'pilotage_veille_anon_key';
    select decrypted_secret into strict u from vault.decrypted_secrets where name = 'pilotage_veille_base_url';
    if u is distinct from 'https://njkiyoklssvefstljemx.supabase.co' then raise exception 'URL Vault differente du projet cible'; end if;
    perform net.http_post(url := u || '/functions/v1/commercial',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || k, 'x-passio-veille', s),
      body := jsonb_build_object('action', 'passage'), timeout_milliseconds := 60000);
  end $c$;
$passage$);

-- ─── Verdict (lu, pas supposé) ─────────────────────────────────────────────
create temp table passio_dc_verdict (n int, bloquant boolean, controle text, valeur text) on commit drop;
insert into passio_dc_verdict values
  (1, true, 'six tables commercial_* présentes, RLS active', (select case when count(*) = 6 and bool_and(c.relrowsecurity) then 'OK' else 'ECHEC' end from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('commercial_reglages','commercial_agents','commercial_prospects','commercial_envois','commercial_oppositions','commercial_journal'))),
  (2, true, 'aucun droit anon/authenticated sur les tables', (select case when bool_or(has_table_privilege(r, 'public.' || t, 'SELECT') or has_table_privilege(r, 'public.' || t, 'INSERT')) then 'ECHEC' else 'OK' end from unnest(array['anon','authenticated']) r, unnest(array['commercial_reglages','commercial_prospects','commercial_envois','commercial_oppositions']) t)),
  (3, true, 'fonctions non exécutables par anon/authenticated', (select case when bool_or(has_function_privilege(r, 'public.commercial_etat()', 'EXECUTE') or has_function_privilege(r, 'public.commercial_reserver(integer)', 'EXECUTE') or has_function_privilege(r, 'public.commercial_regler(jsonb)', 'EXECUTE')) then 'ECHEC' else 'OK' end from unnest(array['anon','authenticated']) r)),
  (4, true, 'envois COUPÉS par défaut', (select case when envois_actifs = false then 'OK' else 'ECHEC (déjà activés : volontaire ?)' end from public.commercial_reglages where id)),
  (5, true, '12 agents', (select case when count(*) = 12 then 'OK' else 'ECHEC' end from public.commercial_agents)),
  (6, false, 'minuteur commercial_passage', (select coalesce(max(schedule), 'absent') from cron.job where jobname = 'commercial_passage'));

do $$
declare numeros text;
begin
  select string_agg(n::text, ',' order by n) into numeros from passio_dc_verdict where bloquant and valeur is distinct from 'OK';
  if numeros is not null then raise exception 'direction commerciale : contrôle en échec — RIEN n''est appliqué. Lignes : %', numeros; end if;
end $$;

select controle, valeur from passio_dc_verdict order by n;

commit;
