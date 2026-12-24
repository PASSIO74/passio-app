-- ═══════════════════════════════════════════════════════════════════════════
-- AGENT DE MODÉRATION — la file d'examen, le masquage des commentaires et des
-- réponses, la contestation (2026-12-23, demande de Benjamin : « je veux que
-- cela soit automatisé »)
--
-- Jusqu'ici : une PUBLICATION signalée par trois comptes anciens était masquée
-- (pré-tri du 01/11), tout le reste attendait que l'éditeur ouvre son
-- téléphone, et ni un commentaire ni une réponse ne pouvaient être masqués.
-- Personne ne LISAIT ce qui se publiait.
--
-- L'agent (supabase/functions/_shared/moderation-agent.js, porté par la
-- fonction `pilotage`, action `moderation`) lit le TEXTE du fil — chaque
-- publication (son texte, ses incrustations, ce qu'elle partage), chaque
-- commentaire, chaque réponse — à sa création, à sa modification et à son
-- signalement, et MASQUE ce qui est gravement contraire aux règles. Cette
-- migration est ce que la BASE lui doit, et ce qu'elle lui refuse :
--
--   · `moderation_cible(type, id)` : la SEULE lecture d'une cible — son auteur,
--     son texte, ses textes joints, son contexte, et l'EMPREINTE de ce texte.
--     Trois types : `post`, `comment`, `reply` (une réponse est une ligne
--     `comment_interactions`). TOUTE réponse est lue, où qu'elle soit accrochée,
--     et toute chaîne non vide d'un JSON joint : on ne trie pas ce qui « n'est
--     pas un texte » — chaque tri de ce genre a laissé passer quelque chose.
--     Les mots posés sur l'image sont lus dans l'ordre où ils S'AFFICHENT (leur
--     place), pas dans celui du tableau ; écrits par petits morceaux, la cible
--     le DIT (`tronque`) et l'agent ne la classe alors jamais « rien ».
--   · `moderation_file` : ce qui attend d'être lu. Remplie par des déclencheurs
--     qui n'échouent JAMAIS vers l'appelant : une file en panne ne retient pas
--     une publication. Un signalement n'y entre que si sa cible EXISTE, et une
--     fois ; sur un contenu déjà en file il ne fait que lever un drapeau. Ce qui
--     était déjà publié y entre UNE fois, sous l'origine « amorce » : lu,
--     remonté si grave, pas masqué à cette première lecture (signalé ou modifié
--     ensuite, c'est un contenu comme un autre).
--   · `moderation_prendre` : le lot d'un passage, servi AU MOINS LU d'abord,
--     puis à tour de rôle entre auteurs. Personne ne monopolise l'agent : au
--     plus un quart du lot par auteur, un quota de textes par auteur et par
--     jour, une seconde voie — comptée à part, bornée à 40 % du plafond du
--     jour — pour ce qu'un membre a signalé (un signalement n'ôte rien à
--     personne : il ajoute une voie), une réserve au-delà du plafond pour les
--     auteurs peu lus.
--   · `moderation_examens` : ce que l'agent a conclu — catégorie, gravité,
--     confiance, suite. JAMAIS le texte jugé : il se relit dans sa table.
--   · `contenus_masques` gagne `source` (signalements · agent · pilote), `motif`
--     (liste fermée) et `conteste_le` ; commentaires et réponses s'y masquent
--     aussi (policies RESTRICTIVES, comme `post_masque`).
--   · `moderation_conclure` : le SEUL chemin par lequel l'agent masque. Elle
--     relit TOUT ce qui l'autorise au moment d'écrire : l'interrupteur, le
--     mode, l'étalonnage, que le texte est encore celui qui a été jugé (par son
--     empreinte : une espace ajoutée ne dérobe rien, un texte changé remonte au
--     pilote), et les plafonds, comptés sous verrou (10 par heure, 40 par jour
--     demandés ; 20 et 100 au plus, quoi que demande l'appelant). Ce qu'un
--     humain a tranché n'est jamais remasqué. L'auteur est prévenu, avec le
--     motif.
--   · `contester_masquage` : l'auteur conteste d'un toucher ; le pilote tranche.
--   · `moderation_trancher` / `moderation_avis` : les deux gestes du pilote.
--   · `moderation_lire` : le pilote lit EN ENTIER ce sur quoi il décide — une
--     carte ne montre qu'un extrait, un contenu masqué n'est plus visible que de
--     son auteur. Seulement une cible qui a un dossier (un examen, un masque,
--     un signalement), en lecture seule. `moderation_apercu` (interne) rend à
--     l'écran le début, la fin et la LONGUEUR de chaque texte : c'est le module
--     qui nettoie puis coupe, et qui sait dire quand tout n'est pas montré.
--   · UN MASQUE SE TIENT SUR TOUTES LES LECTURES : les deux lectures du fil
--     SECURITY DEFINER (`fil_compteurs`, `interactions_cibles`, ouvertes aux
--     visiteurs) sont complétées EN PLACE — sans cela elles servaient encore le
--     commentaire et la réponse masqués à tout le monde (`moderation_etat` dit
--     au pilotage si elles portent encore cette garde) ; et le journal de
--     diffusion en direct (`realtime.messages`) perd la ligne du contenu masqué.
--   · Un GIF, un emoji, un j'aime ne portent plus de texte libre : trois
--     contraintes sur `comment_interactions` (la production les respecte déjà).
--
-- Ce que l'agent ne peut PAS faire, parce qu'aucune fonction ne le lui donne :
-- supprimer un contenu, suspendre un compte, classer « sans suite » le
-- signalement d'un membre. Masquer n'est pas supprimer : l'auteur voit encore
-- son contenu, et le pilote rétablit d'un toucher tant qu'il n'a pas tranché.
--
-- Hors de son champ (dit au pilote et dans les textes légaux) : les images et
-- les vidéos, les messages privés, les stories, les profils, les activités et
-- leurs commentaires (les RÉPONSES, elles, sont toutes lues).
--
-- Minuteur : `moderation_passage` toutes les 2 min — il n'appelle la fonction
-- que si la file n'est pas vide, si une sonnerie attend de partir, ou à l'heure
-- et à la demie (le battement). Posé seulement par le script officiel, sur un
-- projet que Vault déclare servi par ses fonctions (même règle que
-- `pilotage_veille`) : la copie de test, dont le script retire toute tâche qui
-- appelle un projet, ne le garde donc jamais. `purge_moderation`, chaque nuit.
--
-- Canal ③ d'ADR-012 : node scripts/appliquer-migration.mjs migrations/migration_moderation_agent_2026-12-23.sql --projet njkiyoklssvefstljemx
-- REJOUABLE. L'ancien client et l'ancienne fonction `pilotage` vivent sans elle
-- et avec elle (colonnes ajoutées avec défaut, rien de retiré).
-- RETOUR ARRIÈRE (l'agent s'arrête, les contenus masqués par lui redeviennent visibles) :
--   select cron.unschedule(jobid) from cron.job where jobname in ('moderation_passage','purge_moderation');
--   drop trigger if exists trg_moderation_file on public.posts;
--   drop trigger if exists trg_moderation_file_maj on public.posts;
--   drop trigger if exists trg_moderation_file on public.post_comments;
--   drop trigger if exists trg_moderation_file_maj on public.post_comments;
--   drop trigger if exists trg_moderation_file on public.comment_interactions;
--   drop trigger if exists trg_moderation_file_maj on public.comment_interactions;
--   drop trigger if exists trg_moderation_file_signalement on public.reports;
--   drop trigger if exists trg_moderation_signalement_traite on public.reports;
--   drop policy if exists "Masquage des commentaires" on public.post_comments;
--   drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
--   drop policy if exists "Masquage des reponses" on public.comment_interactions;
--   delete from public.contenus_masques where source <> 'signalements' or target_type <> 'post';
--   alter table public.comment_interactions drop constraint if exists ci_gif_est_une_adresse, drop constraint if exists ci_emoji_sans_texte,
--     drop constraint if exists ci_jaime_sans_charge;
--   (fil_compteurs et interactions_cibles gardent leur ligne « moderation_agent : masque » : sans masque
--    posé elle ne filtre rien ; pour la retirer, rejouer leur migration d'origine.)
--   drop function if exists public.moderation_mettre_en_file(), public.moderation_signalement_en_file(), public.moderation_signalement_traite(),
--     public.commentaire_masque(text), public.commentaire_en_moderation(text), public.reponse_masquee(text),
--     public.moderation_libelle(text), public.moderation_json(text), public.moderation_textes_json(jsonb),
--     public.moderation_chaines_json(jsonb), public.moderation_morceaux(jsonb,integer), public.moderation_incrustations(jsonb),
--     public.moderation_apercu(text,text), public.moderation_lire(text,text),
--     public.moderation_date_reponse(text), public.moderation_cible(text,text), public.moderation_compter(text,text),
--     public.moderation_signalements_de(text,text,boolean), public.moderation_poser_masque(text,text,text,text),
--     public.moderation_prendre(integer,integer,integer),
--     public.moderation_conclure(text,text,timestamptz,text,text,text,integer,boolean,text,text,text,integer,integer,text),
--     public.moderation_relacher(text,text,timestamptz,integer,text,boolean), public.moderation_agent_etat(),
--     public.moderation_noter_etalonnage(jsonb), public.moderation_battre(jsonb), public.moderation_sonner(text,integer,boolean),
--     public.moderation_regler(boolean,text,boolean), public.moderation_etat(), public.moderation_trancher(text,text,text),
--     public.moderation_avis(bigint,text), public.contester_masquage(text), public.moderation_purger();
--   drop table if exists public.moderation_examens, public.moderation_file, public.moderation_debit, public.moderation_reglages;
--   (les colonnes source / motif / conteste_le de contenus_masques peuvent rester : elles ont un défaut ;
--    `trg_reports_pretri` garde sa garde « ne prévient que s'il masque » : elle ne dépend de rien d'ici.)
-- BANC : tests/sql/migration-moderation-agent.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ─── ① L'état du masquage : qui a masqué, pourquoi, et la contestation ──────
alter table public.contenus_masques add column if not exists source text not null default 'signalements';
alter table public.contenus_masques add column if not exists motif text;
alter table public.contenus_masques add column if not exists conteste_le timestamptz;
alter table public.contenus_masques drop constraint if exists contenus_masques_source_check;
alter table public.contenus_masques add constraint contenus_masques_source_check check (source in ('signalements', 'agent', 'pilote'));
alter table public.contenus_masques drop constraint if exists contenus_masques_motif_check;
alter table public.contenus_masques add constraint contenus_masques_motif_check
  check (motif is null or motif in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite'));
alter table public.contenus_masques drop constraint if exists contenus_masques_cible_check;
alter table public.contenus_masques add constraint contenus_masques_cible_check
  check (target_type in ('post', 'comment', 'reply') and char_length(target_id) <= 120);

-- ─── ② Réglages, file, examens, débit : service_role seul ────────────────────
create table if not exists public.moderation_reglages (
  id boolean primary key default true check (id),
  actif boolean not null default true,
  mode text not null default 'applique' check (mode in ('applique', 'observation')),
  etalonnage jsonb,
  battement jsonb,
  -- Depuis quand le modèle ne répond plus (nul : il répond), et la dernière sonnerie de chaque genre.
  panne_depuis timestamptz,
  sonneries jsonb not null default '{}'::jsonb,
  amorce_le timestamptz,
  maj_le timestamptz not null default now()
);
insert into public.moderation_reglages (id) values (true) on conflict (id) do nothing;

create table if not exists public.moderation_file (
  target_type text not null check (target_type in ('post', 'comment', 'reply')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null default 'publication' check (origine in ('publication', 'signalement', 'amorce')),
  -- L'auteur de la cible, recopié à l'entrée : c'est lui qui borne le lot (personne ne monopolise l'agent).
  auteur text,
  entre_le timestamptz not null default now(),
  pris_le timestamptz,
  -- Pas avant cette heure : un contenu grave arrivé plafond atteint est repris quand la fenêtre rouvre.
  pas_avant timestamptz,
  -- Cette ligne est une REPRISE : son texte a été lu, jugé grave, et attend qu'un masquage soit de
  -- nouveau permis. Le pilote qui répond entre-temps (à la remontée, ou au signalement) l'annule.
  -- (`pas_avant` ne le dit pas : un signalement le remet à zéro pour que la reprise n'attende plus.)
  reprise boolean not null default false,
  -- Un membre l'a signalé : il passe devant. Son `origine` ne change pas — un signalement n'ôte jamais
  -- à un contenu la voie par laquelle il aurait été lu de toute façon.
  signale boolean not null default false,
  -- Le compteur que paiera cet examen, choisi quand le lot est pris (`moderation_prendre`).
  voie text check (voie is null or voie in ('examens', 'signales')),
  essais integer not null default 0,
  -- Combien de lectures D'AFFILÉE ont été jetées parce que le texte avait changé pendant l'examen. La ligne
  -- s'en va quand une lecture aboutit ; une réécriture, elle, ne remet PAS ce compte à zéro (`moderation_conclure`).
  jetes integer not null default 0,
  primary key (target_type, target_id)
);
-- (Rejouable par-dessus une table créée par une version antérieure de ce fichier.)
alter table public.moderation_file add column if not exists reprise boolean not null default false;
alter table public.moderation_file add column if not exists signale boolean not null default false;
alter table public.moderation_file add column if not exists voie text check (voie is null or voie in ('examens', 'signales'));
alter table public.moderation_file add column if not exists jetes integer not null default 0;
create index if not exists moderation_file_entre_le on public.moderation_file (entre_le);

create table if not exists public.moderation_examens (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('post', 'comment', 'reply')),
  target_id text not null check (char_length(target_id) <= 120),
  origine text not null check (origine in ('publication', 'signalement', 'amorce')),
  examine_le timestamptz not null default now(),
  gravite text check (gravite in ('aucune', 'douteux', 'grave')),
  categorie text check (categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite', 'aucune')),
  confiance integer check (confiance between 0 and 100),
  -- L'auteur semble aller mal : dit au pilote quelle que soit la suite. Effacé au bout de 30 jours.
  detresse boolean not null default false,
  suite text not null check (suite in ('rien', 'masque', 'a_voir')),
  raison text check (raison is null or raison ~ '^[a-z_]{1,40}$'),
  revision text check (revision is null or char_length(revision) <= 60),
  avis text check (avis in ('masquer', 'rien')),
  avis_le timestamptz
);
create index if not exists moderation_examens_cible on public.moderation_examens (target_type, target_id, examine_le desc);
create index if not exists moderation_examens_le on public.moderation_examens (examine_le);
create index if not exists moderation_examens_a_voir on public.moderation_examens (examine_le desc) where suite = 'a_voir' and avis is null;

-- Combien de textes d'un auteur l'agent a lus ce jour-là : à sa publication (`examens`), sur
-- signalement (`signales`). Deux nombres, rien d'autre ; 3 jours.
create table if not exists public.moderation_debit (
  auteur text not null check (char_length(auteur) <= 120),
  jour date not null,
  examens integer not null default 0,
  signales integer not null default 0,
  primary key (auteur, jour)
);

do $droits$
declare t text;
begin
  foreach t in array array['moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $droits$;

-- Interne : un examen de plus pour cet auteur, aujourd'hui, sur la voie par laquelle il a été pris.
create or replace function public.moderation_compter(p_auteur text, p_voie text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.moderation_debit as d (auteur, jour, examens, signales)
  select p_auteur, (now() at time zone 'utc')::date,
         case when p_voie = 'signales' then 0 else 1 end, case when p_voie = 'signales' then 1 else 0 end
   where p_auteur is not null
  on conflict (auteur, jour) do update
    set examens = d.examens + excluded.examens, signales = d.signales + excluded.signales;
$$;

-- Une réponse signalée est nommée par sa DATE côté client (`srep_<created_at>`) : la retrouver par elle.
create index if not exists comment_interactions_reponses_le on public.comment_interactions (created_at) where kind = 'reply';

-- Un GIF (`kind = 'gif'`) et un emoji (`kind = 'emoji'`) s'AFFICHENT sans être des contenus que l'agent
-- lit : 500 caractères de texte libre écrits sous ces deux genres étaient montrés à tous ; un j'aime
-- en acceptait autant, que l'app ne montre pas mais que les lectures du fil rendent.
--   · un GIF est l'adresse d'un fournisseur de GIF, sans rien autour : l'app la peint alors TOUJOURS
--     en image (`_looksLikeMediaUrl`), jamais en texte ;
--   · un emoji tient en 16 signes, ne porte pas DEUX lettres ou chiffres (ni un mot, ni un numéro —
--     « ℹ️ » et « 1️⃣ » passent), ni TROIS signes « à lettre » (lettres encadrées, encerclées, entre
--     parenthèses, indicateurs régionaux : « 🅼🅾🆁🆃 » se lit comme un mot, et la classe « lettre » de
--     la production — fournisseur ICU — ne les connaît pas ; un drapeau, lui, en porte deux) ;
--   · un j'aime ne porte rien.
-- L'app n'envoie rien d'autre (ses 272 emojis font deux signes au plus, sans lettre ; ses GIF partent
-- en réponse — lue comme toute réponse —, pas sous ce genre) et la production le respecte déjà :
-- 217 lignes sur 217, lu le 23/12.
-- ⚠️ Pas de compteur {1,490} dans une expression régulière : PostgreSQL les borne à 255 et REFUSE
-- l'expression entière — la longueur se mesure à part.
-- ⚠️ Posées NOT VALID, puis validées : une ligne NEUVE hors règle est refusée dès maintenant, partout ;
-- des lignes ANCIENNES hors règle (la copie de test est écrite par des bancs) n'arrêtent pas la
-- migration — la contrainte reste alors « non validée », et le verdict le dit (ligne 16).
alter table public.comment_interactions drop constraint if exists ci_gif_est_une_adresse;
alter table public.comment_interactions add constraint ci_gif_est_une_adresse
  check (kind <> 'gif' or payload is null or (char_length(payload) <= 500
    and payload ~* '^https://(([a-z0-9-]+\.)*(giphy|tenor)\.com|static[0-9]*\.klipy\.com)(/[^[:space:]]*)?$')) not valid;
alter table public.comment_interactions drop constraint if exists ci_emoji_sans_texte;
alter table public.comment_interactions add constraint ci_emoji_sans_texte
  check (kind <> 'emoji' or payload is null or (char_length(payload) <= 16 and payload !~ '[[:alnum:]].*[[:alnum:]]'
    and payload !~ '([\u2460-\u24FF\u3200-\u32FF\U0001F100-\U0001F2FF].*){3}')) not valid;
alter table public.comment_interactions drop constraint if exists ci_jaime_sans_charge;
alter table public.comment_interactions add constraint ci_jaime_sans_charge
  check (kind <> 'like' or payload is null or payload = '') not valid;
-- (Trois ordres écrits en toutes lettres : la garde de l'identité de réplication refuse, à raison, un
-- `alter table comment_interactions` calculé.)
do $valider$
begin
  begin
    alter table public.comment_interactions validate constraint ci_gif_est_une_adresse;
  exception when check_violation then
    raise notice 'Agent de modération : ci_gif_est_une_adresse tient pour les lignes NEUVES ; des lignes anciennes ne la respectent pas';
  end;
  begin
    alter table public.comment_interactions validate constraint ci_emoji_sans_texte;
  exception when check_violation then
    raise notice 'Agent de modération : ci_emoji_sans_texte tient pour les lignes NEUVES ; des lignes anciennes ne la respectent pas';
  end;
  begin
    alter table public.comment_interactions validate constraint ci_jaime_sans_charge;
  exception when check_violation then
    raise notice 'Agent de modération : ci_jaime_sans_charge tient pour les lignes NEUVES ; des lignes anciennes ne la respectent pas';
  end;
end $valider$;

-- ─── ③ Lire une cible : son auteur, son texte, ses textes joints, son contexte ──
-- `posts.shared_data` est du TEXTE (du JSON écrit par le client). Ce que la base ne sait pas lire
-- comme du JSON, l'app peut encore l'afficher (`JSON.parse` accepte « \u0000 », jsonb non) :
-- `moderation_json` rend alors NULL, et c'est `moderation_cible` qui lit ce texte TEL QUEL et le dit
-- (`tronque`) — jamais « rien ».
create or replace function public.moderation_json(p text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::jsonb;
exception when others then
  return null;
end $$;

-- Les TEXTES d'un JSON : ce que l'app affiche d'une incrustation ou d'un partage (mot posé sur
-- l'image, titre, description, ville, nom cité…) est choisi librement par le client. On ne choisit
-- pas les clés à LIRE — une clé affichée demain serait un angle mort — et on ne juge pas non plus
-- de ce qui « ressemble à un texte » : toute chaîne NON VIDE est lue. (La version d'avant exigeait
-- deux lettres : en production — fournisseur ICU — des lettres encadrées « 🅼🅾🆁🆃 » n'en sont pas,
-- une lettre par incrustation non plus, ni un numéro de téléphone. Tout cela s'affichait sans être lu.)
-- On écarte seulement ce qui n'est jamais un texte montré :
--   · les clés techniques (un type, un identifiant, l'adresse d'un média, une couleur) ;
--   · une valeur qui est EN ENTIER une couleur ou une date. En entier : « 2026-01-01 <insulte> »
--     est un texte, et il est lu ; une adresse aussi (« https://je-te-retrouve » se lit).
-- Aucune valeur n'est coupée ICI : la borne est celle de la cible (`moderation_cible` garde le début
-- ET la fin, et le DIT). La profondeur est bornée à 12 niveaux ; ce qui est plus profond n'est pas
-- lu, et `moderation_cible` le DIT aussi (l'app, elle, afficherait un tableau imbriqué tel quel).
-- Tout identifiant de compte qu'une valeur porterait (le chemin d'un média) est effacé.
-- En production le 23/12 : seules 13 publications portent un `shared_data` (clés lues : title, desc,
-- text, venue, city, passion, authorName), aucune n'a d'incrustation textuelle — la règle est écrite
-- pour ce que l'app SAIT afficher, pas pour ce qui s'y trouve aujourd'hui.
create or replace function public.moderation_chaines_json(p jsonb)
returns table (k text, v text, o integer[])
language sql
immutable
set search_path = ''
as $$
  with recursive n(k, v, d, o) as (
    select null::text, p, 0, array[]::integer[]
    union all
    select e.k, e.v, n.d + 1, n.o || e.i
      from n cross join lateral (
        select kv.key as k, kv.value as v, kv.ordinality::integer as i
          from jsonb_each(case when jsonb_typeof(n.v) = 'object' then n.v else '{}'::jsonb end) with ordinality as kv(key, value, ordinality)
        union all
        select n.k, a.value, a.ordinality::integer
          from jsonb_array_elements(case when jsonb_typeof(n.v) = 'array' then n.v else '[]'::jsonb end) with ordinality as a(value, ordinality)
      ) e
     where n.d < 12
  )
  select n.k, n.v #>> '{}', n.o
    from n
   where jsonb_typeof(n.v) = 'string'
     and (n.k is null or lower(n.k) <> all (array[
       'type', 'kind', 'id', 'eid', 'uid', 'f', 'protocol', 'color', 'couleur', 'font', 'police', 'align', 'authorcolor',
       'authorid', 'author_id', 'userid', 'user_id', 'postid', 'post_id',
       'src', 'url', 'poster', 'coverurl', 'cover', 'media', 'mediaurl', 'media_url', 'image', 'imageurl', 'avatar', 'avatarurl', 'avatar_url', 'thumb', 'thumbnail']))
     and btrim(n.v #>> '{}') <> ''
     and (n.v #>> '{}') !~* '^\s*(#[0-9a-f]{3,8}|\d{4}-\d{2}-\d{2}([t ][0-9:.+z-]*)?)\s*$';
$$;

create or replace function public.moderation_textes_json(p jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(regexp_replace(c.v, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi'), E'\n' order by c.o)
    from public.moderation_chaines_json(p) c;
$$;

-- MORCELÉ. Un message écrit par petits morceaux — une lettre, une syllabe par incrustation — se lit sur l'image
-- d'après la PLACE de chacun, et le modèle, lui, reçoit une liste : « ter », « je », « pla », « vi »… Cette
-- fonction COMPTE les morceaux : les textes qui portent d'une à `p_max` LETTRES ou CHIFFRES (encadrés compris :
-- « 🅼 », « ① », une lettre de drapeau seule), quoi qu'il y ait autour.
--   · On compte ce qui se LIT, on ne retire pas ce qui ne se voit pas. Deux versions mesuraient la chaîne : brute
--     (« j » suivi de deux signes sans largeur faisait trois signes), puis privée d'une LISTE de blancs et de
--     signes invisibles — et il en reste toujours un hors de la liste (le blanc braille U+2800, des voyelles
--     khmères, des sélecteurs mongols…). Une lettre entourée de n'importe quoi reste UNE lettre.
--   · Les « remplisseurs » coréens (U+115F, U+1160, U+3164, U+FFA0) sont des LETTRES pour Unicode et ne
--     s'affichent pas : retirés d'abord.
--   · Un drapeau entier (deux lettres de drapeau) n'est pas un morceau de mot.
--   · Les réponses d'un sondage (`a`, `b`) et la licence d'une musique (`licence`, `version`) ne comptent pas :
--     « Oui », « Non », « 4.0 » sont posés là par l'app elle-même, et une incrustation n'en affiche qu'une paire.
create or replace function public.moderation_morceaux(p jsonb, p_max integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select count(*)::integer
    from public.moderation_chaines_json(p) c
   cross join lateral regexp_split_to_table(c.v, '[\n\r\u0085\u2028\u2029]') as l(t)
   cross join lateral (select regexp_replace(regexp_replace(l.t, '[\u115F\u1160\u3164\uFFA0]+', '', 'g'),
     '[^[:alnum:]\u2460-\u24FF\u3200-\u32FF\U0001F100-\U0001F2FF]+', '', 'g') as net) s
   where coalesce(lower(c.k), '') <> all (array['a', 'b', 'licence', 'version'])
     and char_length(s.net) between 1 and least(greatest(coalesce(p_max, 2), 1), 6)
     and s.net !~ '^[\U0001F1E6-\U0001F1FF]{2}$';
$$;

-- LES INCRUSTATIONS, RANGÉES COMME ELLES S'AFFICHENT. Chaque mot posé sur l'image l'est à une place (x, y, en
-- pourcentage) : c'est elle que lisent les membres, pas l'ordre du tableau. On les range donc de haut en bas — par
-- bandes de huit points : deux mots posés à la main sur la même ligne ne sont jamais exactement à la même
-- hauteur —, puis de gauche à droite ; à place égale, l'ordre d'écriture. Ce n'est pas l'image : des mots
-- tournés, superposés, ou posés à cheval sur deux bandes se lisent autrement (le compte des morceaux, ci-dessus,
-- et les signalements des membres sont là pour cela).
-- `floues` : une incrustation donne sa place autrement que par un nombre (un texte, un tableau — l'app, elle,
-- les convertit). L'ordre lu n'est alors plus celui de l'image, et la cible le DIT.
create or replace function public.moderation_incrustations(p jsonb, out rangees jsonb, out floues boolean)
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'array'
              then (select coalesce(jsonb_agg(e.v order by
                              floor((case when jsonb_typeof(e.v) = 'object' and jsonb_typeof(e.v -> 'y') = 'number' then (e.v -> 'y')::numeric else 50 end) / 8),
                              (case when jsonb_typeof(e.v) = 'object' and jsonb_typeof(e.v -> 'x') = 'number' then (e.v -> 'x')::numeric else 50 end),
                              e.i), '[]'::jsonb)
                      from jsonb_array_elements(p) with ordinality as e(v, i))
              else p end,
         -- (Un CASE, pas un « et » : l'ordre d'évaluation d'un « et » n'est pas garanti, et `jsonb_array_elements`
         -- LÈVE sur ce qui n'est pas un tableau — une cible qui lève n'est pas mise en file, donc jamais lue.)
         case when jsonb_typeof(p) = 'array' then exists (
           select 1 from jsonb_array_elements(p) as e(v)
            where jsonb_typeof(e.v) = 'object'
              and ((e.v ? 'x' and jsonb_typeof(e.v -> 'x') <> 'number') or (e.v ? 'y' and jsonb_typeof(e.v -> 'y') <> 'number')))
         else false end;
$$;

-- `srep_2026-12-23T20:11:02.123+00:00` → l'instant. Tout autre texte : nul.
create or replace function public.moderation_date_reponse(p text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p is null or p !~ '^srep_\d{4}-\d{2}-\d{2}[T ][0-9:.]{8,15}(Z|[+-]\d{2}(:?\d{2})?)$' then return null; end if;
  return substr(p, 6)::timestamptz;
exception when others then
  return null;
end $$;

-- Interne. `auteur` nul = la cible n'existe pas (ou plus).
-- ⚠️ TOUTE réponse est lue, où qu'elle soit accrochée. L'app range une réponse sous son `comment_id`
-- sans rien vérifier d'autre (`post_id` est choisi par le client, et la plupart des réponses réelles
-- vivent sous des publications d'exemple, absentes de `posts`) : deux versions de cette fonction ont
-- voulu écarter « ce qui n'est pas du fil » — d'après `post_id`, puis d'après le parent —, et chacune
-- laissait afficher sous un commentaire du fil une réponse jamais lue (il suffisait de donner au
-- parent le nom d'un commentaire d'activité). Lire une réponse de trop coûte une fraction de centime.
-- ⚠️ Aucun texte n'est « rien à lire » pour sa forme : l'adresse d'un GIF est lue comme le reste (la
-- version d'avant l'écartait ; or les commentaires de bobine l'affichent en TEXTE, et son chemin
-- porte ce qu'on veut y écrire).
-- `empreinte` : celle du texte et des textes joints, blancs, ponctuation et casse mis à part.
-- `moderation_conclure` la compare à celle du texte JUGÉ : un verdict ne vaut que pour ce texte-là.
create or replace function public.moderation_cible(p_type text, p_id text,
  out auteur text, out texte text, out annexes text, out tronque boolean, out contexte text, out empreinte text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_brut text;
  v_parent text;
  v_partage text;
  v_profond boolean := false;
  v_incr jsonb;
  v_flou boolean := false;
  v_vlog jsonb;
  v_morceaux integer := 0;
begin
  tronque := false;
  if p_type = 'post' then
    select p.author_id, p.content, p.shared_data::text, i.rangees, coalesce(i.floues, false), p.vlog
      into auteur, texte, v_partage, v_incr, v_flou, v_vlog
      from public.posts p left join lateral public.moderation_incrustations(p.overlays) i on true
     where p.id = p_id;
    if auteur is not null then
      -- Les incrustations dans l'ordre où elles s'affichent (de haut en bas, puis de gauche à droite).
      v_brut := concat_ws(E'\n', public.moderation_textes_json(v_incr), public.moderation_textes_json(v_vlog));
      v_profond := coalesce(jsonb_path_exists(v_incr, '$.**{13 to last}'), false) or coalesce(jsonb_path_exists(v_vlog, '$.**{13 to last}'), false);
      -- Sur l'image, un morceau va jusqu'à trois lettres (une syllabe) ; ailleurs — un partage porte des noms et
      -- des villes de trois lettres —, jusqu'à deux.
      v_morceaux := coalesce(public.moderation_morceaux(v_incr, 3), 0) + coalesce(public.moderation_morceaux(v_vlog, 2), 0);
    end if;
    if auteur is not null and btrim(coalesce(v_partage, '')) <> '' then
      if public.moderation_json(v_partage) is null then
        -- Un JSON que la base ne sait pas lire (un `\u0000`, une demi-paire) mais que l'app, elle,
        -- affiche : il est lu TEL QUEL, et la cible le dit — jamais classée « rien » sur un doute.
        -- (Sans les identifiants de compte qu'il porterait : le chemin d'un média en contient un.)
        v_brut := concat_ws(E'\n', nullif(v_brut, ''),
          regexp_replace(v_partage, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi'));
        tronque := true;
      else
        v_brut := concat_ws(E'\n', nullif(v_brut, ''), public.moderation_textes_json(public.moderation_json(v_partage)));
        v_profond := v_profond or jsonb_path_exists(public.moderation_json(v_partage), '$.**{13 to last}');
        v_morceaux := v_morceaux + coalesce(public.moderation_morceaux(public.moderation_json(v_partage), 2), 0);
      end if;
    end if;
    -- Plus profond que ce qui est lu, ou une incrustation dont la place ne se lit pas : la cible le DIT.
    if auteur is not null and (v_profond or v_flou) then tronque := true; end if;
    -- MORCELÉ (`moderation_morceaux`) : à partir de quatre morceaux, l'ordre lu n'est pas sûrement celui de
    -- l'image — la cible le DIT, et l'agent ne la classe alors jamais « rien ».
    if auteur is not null and v_morceaux >= 4 then tronque := true; end if;
  elsif p_type = 'comment' then
    select c.author_id, c.content, (select left(p.content, 600) from public.posts p where p.id = c.post_id)
      into auteur, texte, contexte from public.post_comments c where c.id = p_id;
  elsif p_type = 'reply' then
    select i.user_id, i.payload, i.comment_id into auteur, texte, v_parent
      from public.comment_interactions i
     where i.id = p_id and i.kind = 'reply';
    if auteur is not null then
      select left(c.content, 600) into contexte from public.post_comments c where c.id = v_parent;
    end if;
  end if;
  if auteur is null then texte := null; contexte := null; tronque := false; return; end if;
  -- Ce qui dépasse n'est pas lu en entier : la cible le DIT (`tronque`), et l'agent ne la classe
  -- alors jamais « rien ». On garde le début ET la fin : ce qu'on veut cacher se met au bout.
  if char_length(coalesce(texte, '')) > 20000 then tronque := true; end if;
  texte := left(coalesce(texte, ''), 20000);
  if coalesce(v_brut, '') <> '' then
    if char_length(v_brut) > 20000 then
      tronque := true;
      annexes := left(v_brut, 15000) || E'\n[…]\n' || right(v_brut, 4995);
    else
      annexes := v_brut;
    end if;
  end if;
  -- Blancs, ponctuation, casse et signes SANS LARGEUR mis à part (le module les retire avant de juger : en
  -- glisser un pendant l'examen ne fait pas un autre texte). Les marques de sens d'écriture, elles, COMPTENT :
  -- elles changent ce qui s'affiche. Elles sont écartées EN TOUTES LETTRES de ce qu'on retire (`(?!…)`) : la
  -- classe « ponctuation » dépend du fournisseur de locale — sous la libc, U+202E en est une ; sous ICU (la
  -- production), non. La règle ne doit pas tenir à cela.
  empreinte := md5(regexp_replace(lower(texte || E'\x1f' || coalesce(annexes, '')),
    '((?![\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069])[[:space:][:punct:]\u00AD\u034F\u180E\u200B-\u200D\u2060-\u2064\uFEFF\U000E0000-\U000E007F\U000E0100-\U000E01EF])+', '', 'g'));
end $$;

-- Les signalements qui visent une cible de l'agent. Une réponse est signalée sous
-- `comment` / `srep_<date>` : c'est sa date qui la désigne.
create or replace function public.moderation_signalements_de(p_type text, p_id text, p_ouverts boolean)
returns setof public.reports
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from public.reports s
   where p_type in ('post', 'comment') and s.target_type = p_type and s.target_id = p_id
     and (not p_ouverts or coalesce(s.status, 'open') = 'open')
  union all
  select s.* from public.reports s
   where p_type = 'reply' and s.target_type = 'comment' and s.target_id like 'srep\_%'
     and (not p_ouverts or coalesce(s.status, 'open') = 'open')
     and public.moderation_date_reponse(s.target_id) = (select i.created_at from public.comment_interactions i where i.id = p_id and i.kind = 'reply');
$$;

-- ─── ④ La file : des déclencheurs qui n'échouent jamais vers l'appelant ──────
create or replace function public.moderation_mettre_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare c record;
begin
  -- Dans son propre bloc : une file en panne ne retient ni une publication ni un commentaire.
  begin
    if tg_op = 'INSERT' then
      -- ⚠️ L'identifiant est CHOISI par le client. Un contenu recréé sous l'identifiant d'un contenu jadis
      -- RÉTABLI n'hérite pas de sa décision : sinon « rétabli, jamais remasqué » devenait un sauf-conduit
      -- (supprimer, recréer sous le même nom, écrire pire). Un masque en cours ou gardé, lui, RESTE :
      -- recréer ne démasque pas.
      delete from public.contenus_masques where target_type = tg_argv[0] and target_id = new.id and decision = 'retabli';
      if found then
        insert into public.moderation_actions (action, target_type, target_id, note)
        values ('note', tg_argv[0], new.id, 'contenus_masques DELETE decision=retabli : identifiant recréé, la décision ne se transmet pas');
      end if;
    end if;
    select * into c from public.moderation_cible(tg_argv[0], new.id);
    -- Rien à lire (une photo sans un mot, un filtre) : pas d'examen.
    if c.auteur is not null and (btrim(c.texte) <> '' or c.annexes is not null) then
      insert into public.moderation_file as f (target_type, target_id, origine, auteur)
      values (tg_argv[0], new.id, 'publication', c.auteur)
      on conflict (target_type, target_id) do update
        -- Un texte MODIFIÉ est un texte neuf, d'où qu'il vienne (amorçage, relecture sur signalement) : il
        -- se lit par la voie de toute publication, tout de suite — la reprise différée de l'ancien ne le
        -- retient pas. Son drapeau « signalé », lui, reste : il passe devant.
        set origine = 'publication', auteur = excluded.auteur, entre_le = now(), pris_le = null, essais = 0,
            pas_avant = null, reprise = false;
    end if;
  exception when others then
    raise warning 'modération : mise en file refusée (%)', sqlstate;
  end;
  return null;
end $$;

-- Un signalement n'entre en file que si sa cible EXISTE (un identifiant inventé n'occupe pas l'agent),
-- et une seule fois par cible : le deuxième signalement d'un même contenu ne paie pas un deuxième
-- examen (la carte du pilote, elle, compte tous les signalements).
-- ⚠️ Sur une ligne déjà en file, il ne fait que LEVER UN DRAPEAU (`signale`) : ni l'origine, ni la date
-- d'entrée, ni la réservation ne bougent. Les changer, c'était (a) jeter le verdict d'un examen en
-- cours — des signalements répétés repoussaient un masquage — et (b) faire passer le contenu dans la
-- seule classe des signalés, dont le quota s'épuise : se signaler soi-même suffisait à ne plus être lu.
create or replace function public.moderation_signalement_en_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  c record;
begin
  if new.target_id is null or new.target_type is null or new.target_type not in ('post', 'comment') then return null; end if;
  begin
    for r in
      select new.target_id as id, 'post'::text as t where new.target_type = 'post'
      union all
      select k.id, 'comment' from public.post_comments k where new.target_type = 'comment' and k.id = new.target_id
      union all
      (select i.id, 'reply' from public.comment_interactions i
        where new.target_type = 'comment' and i.kind = 'reply' and i.created_at = public.moderation_date_reponse(new.target_id)
        order by i.id limit 20)
    loop
      select * into c from public.moderation_cible(r.t, r.id);
      continue when c.auteur is null;
      -- Rien à lire (une photo sans un mot) : le signalement reste au pilote, l'agent n'y verrait rien.
      continue when btrim(c.texte) = '' and c.annexes is null;
      -- Déjà en file : le drapeau, et une reprise différée n'attend plus.
      update public.moderation_file set signale = true, pas_avant = null where target_type = r.t and target_id = r.id;
      continue when found;
      continue when exists (select 1 from public.moderation_examens e
                             where e.target_type = r.t and e.target_id = r.id and e.origine = 'signalement');
      insert into public.moderation_file (target_type, target_id, origine, auteur, signale)
      values (r.t, r.id, 'signalement', c.auteur, true)
      on conflict (target_type, target_id) do update set signale = true, pas_avant = null;
    end loop;
  exception when others then
    raise warning 'modération : signalement non mis en file (%)', sqlstate;
  end;
  return null;
end $$;

-- Le pilote a traité un signalement (pris en charge, ou sans suite) : la machine ne reprend pas ce
-- contenu derrière lui. Sans cela, un contenu que l'agent voulait masquer plafond atteint — sa reprise
-- attend en file — était masqué vingt minutes APRÈS que le pilote eut classé son signalement.
-- Seule la REPRISE est annulée (un texte déjà lu, jugé grave, que le pilote vient de voir) : un texte
-- que personne n'a encore lu, ou modifié depuis, reste à lire.
create or replace function public.moderation_signalement_traite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(old.status, 'open') = 'open' and new.status in ('handled', 'dismissed') and new.target_id is not null then
    begin
      delete from public.moderation_file f
       where f.reprise
         and ((new.target_type = 'post' and f.target_type = 'post' and f.target_id = new.target_id)
           or (new.target_type = 'comment' and f.target_type = 'comment' and f.target_id = new.target_id)
           or (new.target_type = 'comment' and f.target_type = 'reply' and exists (
                 select 1 from public.comment_interactions i
                  where i.id = f.target_id and i.kind = 'reply' and i.created_at = public.moderation_date_reponse(new.target_id))));
    exception when others then
      raise warning 'modération : reprise non annulée (%)', sqlstate;
    end;
  end if;
  return null;
end $$;

drop trigger if exists trg_moderation_file on public.posts;
create trigger trg_moderation_file after insert on public.posts
  for each row execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file_maj on public.posts;
create trigger trg_moderation_file_maj after update of content, overlays, vlog, shared_data on public.posts
  for each row when (new.content is distinct from old.content or new.overlays is distinct from old.overlays
                     or new.vlog is distinct from old.vlog or new.shared_data is distinct from old.shared_data)
  execute function public.moderation_mettre_en_file('post');
drop trigger if exists trg_moderation_file on public.post_comments;
create trigger trg_moderation_file after insert on public.post_comments
  for each row execute function public.moderation_mettre_en_file('comment');
drop trigger if exists trg_moderation_file_maj on public.post_comments;
create trigger trg_moderation_file_maj after update of content on public.post_comments
  for each row when (new.content is distinct from old.content)
  execute function public.moderation_mettre_en_file('comment');
-- Les réponses : aucune policy ne permet de les modifier aujourd'hui ; le déclencheur de mise à jour
-- est là pour le jour où une le permettrait.
drop trigger if exists trg_moderation_file on public.comment_interactions;
create trigger trg_moderation_file after insert on public.comment_interactions
  for each row when (new.kind = 'reply') execute function public.moderation_mettre_en_file('reply');
drop trigger if exists trg_moderation_file_maj on public.comment_interactions;
create trigger trg_moderation_file_maj after update of payload on public.comment_interactions
  for each row when (new.kind = 'reply' and new.payload is distinct from old.payload)
  execute function public.moderation_mettre_en_file('reply');
drop trigger if exists trg_moderation_file_signalement on public.reports;
create trigger trg_moderation_file_signalement after insert on public.reports
  for each row execute function public.moderation_signalement_en_file();
drop trigger if exists trg_moderation_signalement_traite on public.reports;
create trigger trg_moderation_signalement_traite after update of status on public.reports
  for each row when (new.status is distinct from old.status)
  execute function public.moderation_signalement_traite();

-- ─── ⑤ Le masquage d'un commentaire, d'une réponse : lu par la policy, sous le rôle du lecteur ──
create or replace function public.commentaire_masque(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contenus_masques m
     where m.target_type = 'comment' and m.target_id = p_id
       and m.decision is distinct from 'retabli'
  );
$$;
-- Le gel après modération, comme pour une publication (`posts_edition_sans_moderation`) :
-- un commentaire passé en modération ne se réécrit plus, même rétabli.
create or replace function public.commentaire_en_moderation(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.contenus_masques m where m.target_type = 'comment' and m.target_id = p_id);
$$;
create or replace function public.reponse_masquee(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contenus_masques m
     where m.target_type = 'reply' and m.target_id = p_id
       and m.decision is distinct from 'retabli'
  );
$$;
-- Un booléen sur un identifiant que l'appelant connaît déjà, comme `post_masque` : les policies de
-- lecture l'appellent sous le rôle du lecteur, visiteur compris. Le gel, lui, ne sert qu'à qui écrit.
grant execute on function public.commentaire_masque(text), public.reponse_masquee(text) to anon, authenticated, service_role;
revoke all on function public.commentaire_en_moderation(text) from public, anon;
grant execute on function public.commentaire_en_moderation(text) to authenticated, service_role;

drop policy if exists "Masquage des commentaires" on public.post_comments;
create policy "Masquage des commentaires" on public.post_comments
  as restrictive for select to public
  using (author_id = (select auth.uid())::text or not public.commentaire_masque(id));
drop policy if exists "post_comments_edition_sans_moderation" on public.post_comments;
create policy "post_comments_edition_sans_moderation" on public.post_comments
  as restrictive for update to authenticated
  using (not public.commentaire_en_moderation(id))
  with check (not public.commentaire_en_moderation(id));
-- Une réponse masquée disparaît pour tous sauf son auteur. Les autres interactions (j'aime, emoji,
-- épingle) ne sont pas concernées : la fonction n'est appelée que pour une réponse.
drop policy if exists "Masquage des reponses" on public.comment_interactions;
create policy "Masquage des reponses" on public.comment_interactions
  as restrictive for select to public
  using (kind <> 'reply' or user_id = (select auth.uid())::text or not public.reponse_masquee(id));

-- ⚠️ Une policy ne protège que ce qui passe par elle. Le fil lit les commentaires par `fil_compteurs`
-- (compte et deux aperçus sous chaque carte) et les réponses par `interactions_cibles` : deux fonctions
-- SECURITY DEFINER, ouvertes aux visiteurs, qui servaient encore à tous un contenu masqué. Elles sont
-- RELUES en place et complétées d'une ligne chacune (pas recopiées : la copie de test et la production
-- peuvent différer d'un commentaire) ; si l'endroit attendu n'y est pas, rien n'est modifié et la
-- migration s'arrête. La même règle que les deux policies : son auteur, ou personne.
do $lectures$
declare
  f regprocedure;
  corps text;
  ancre text;
  garde text;
begin
  f := to_regprocedure('public.fil_compteurs(text[])');
  if f is not null then
    corps := pg_get_functiondef(f);
    if position('moderation_agent : masque' in corps) = 0 then
      ancre := 'where k.post_id = v.pid and (v.visible or k.author_id = v.moi)';
      garde := E'\n             /* moderation_agent : masque */ and (k.author_id = v.moi or not exists (select 1 from public.contenus_masques mm where mm.target_type = ''comment'' and mm.target_id = k.id and mm.decision is distinct from ''retabli''))';
      -- Deux endroits, pas un de plus ni de moins : le compte, et les aperçus.
      if array_length(string_to_array(corps, ancre), 1) is distinct from 3 then
        raise exception 'fil_compteurs : lecture des commentaires inattendue, rien n''est modifié';
      end if;
      execute replace(corps, ancre, ancre || garde);
    end if;
  else
    raise notice 'Agent de modération : fil_compteurs absente ici, rien à compléter';
  end if;
  f := to_regprocedure('public.interactions_cibles(text[],text[],integer)');
  if f is not null then
    corps := pg_get_functiondef(f);
    if position('moderation_agent : masque' in corps) = 0 then
      ancre := 'order by l.created_at, l.id';
      garde := E'/* moderation_agent : masque */ and (l.kind <> ''reply'' or l.user_id = (select auth.uid())::text or not exists (select 1 from public.contenus_masques mm where mm.target_type = ''reply'' and mm.target_id = l.id and mm.decision is distinct from ''retabli''))\n   ';
      if array_length(string_to_array(corps, ancre), 1) is distinct from 2 then
        raise exception 'interactions_cibles : fin de requête inattendue, rien n''est modifié';
      end if;
      execute replace(corps, ancre, garde || ancre);
    end if;
  else
    raise notice 'Agent de modération : interactions_cibles absente ici, rien à compléter';
  end if;
end $lectures$;

-- ─── ⑥ Poser un masque : le motif dit à l'auteur, les signalants prévenus ────
-- Le libellé montré à l'auteur. La MÊME liste que CATEGORIES (moderation-agent.js) :
-- tests/unit/moderation-agent-sql.test.mjs compare les deux.
create or replace function public.moderation_libelle(p_motif text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_motif
    when 'haine' then 'propos haineux'
    when 'harcelement' then 'insultes ou harcèlement'
    when 'menace' then 'menace ou appel à la violence'
    when 'sexuel' then 'contenu sexuel'
    when 'mineur' then 'mise en danger d''un mineur'
    when 'arnaque' then 'arnaque ou spam'
    when 'illicite' then 'activité illégale'
    else 'non-respect des règles de PASSIO'
  end;
$$;

-- Interne (jamais exposée) : écrit le masque EN ATTENTE de décision, prévient l'auteur, classe les
-- signalements ouverts de la cible et prévient leurs auteurs. Rend FAUX si un masque ou une
-- décision existe déjà (ce qu'un humain a rétabli n'est jamais remasqué), ou si la cible a disparu.
create or replace function public.moderation_poser_masque(p_type text, p_id text, p_source text, p_motif text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur text;
  v_quoi text := case p_type when 'comment' then 'Ton commentaire a été masqué' when 'reply' then 'Ta réponse a été masquée' else 'Ta publication a été masquée' end;
  v_il text := case when p_type = 'comment' then 'Il' else 'Elle' end;
  r record;
begin
  select c.auteur into v_auteur from public.moderation_cible(p_type, p_id) c;
  if v_auteur is null then return false; end if;
  insert into public.contenus_masques (target_type, target_id, signaleurs, source, motif)
  values (p_type, p_id, 0, p_source, p_motif)
  on conflict (target_type, target_id) do nothing;
  if not found then return false; end if;

  -- Un commentaire, une réponse ont été DIFFUSÉS en direct à leur publication (`diffuser_commentaire_publication`,
  -- `diffuser_interaction`) : le journal de diffusion garde leur texte quelques jours, et un abonné du fil
  -- pourrait se le faire rejouer. Masqué, il en sort. (La suppression n'est pas rediffusée : la publication
  -- de ce journal ne porte que les insertions.) Sans ce journal ici, rien à faire.
  if p_type in ('comment', 'reply') and to_regclass('realtime.messages') is not null then
    begin
      execute 'delete from realtime.messages m where m.payload ->> ''table'' = $1 and m.payload -> ''record'' ->> ''id'' = $2'
        using case when p_type = 'comment' then 'post_comments' else 'comment_interactions' end, p_id;
    exception when others then
      raise warning 'modération : diffusion non retirée (%)', sqlstate;
    end;
  end if;

  -- L'exposé des motifs à l'auteur (DSA art. 17) : quoi, pourquoi, par quel moyen, comment contester.
  begin
    perform set_config('passio.notification_serveur', '1', true);
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
    values ('n_m_a_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
            v_quoi || case when p_source = 'agent' then ' automatiquement' else '' end
              || ' : ' || public.moderation_libelle(p_motif) || '. '
              || v_il || ' reste visible pour toi seulement. '
              || 'Si c''est une erreur, touche ce message pour contester : une personne relira. Tu as 30 jours.',
            false, now())
    on conflict (id) do nothing;
  exception when others then
    raise warning 'modération : auteur non prévenu (%)', sqlstate;
  end;

  -- Les signalements ouverts de la cible sont pris en charge ; leurs auteurs le savent (DSA art. 16).
  for r in
    update public.reports set status = 'handled', handled_at = now(), handled_note = left('masqué (' || p_source || ') : ' || coalesce(p_motif, '—'), 200)
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, true) s)
    returning id, reporter_id
  loop
    if r.reporter_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and r.reporter_id is distinct from v_auteur then
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_s_' || left(md5(r.id), 20), r.reporter_id, 'moderation', null, r.id,
                'Ton signalement a été examiné : le contenu a été masqué. Merci de ta vigilance.', false, now())
        on conflict (id) do nothing;
      exception when others then
        raise warning 'modération : signalant non prévenu (%)', sqlstate;
      end;
    end if;
  end loop;
  perform set_config('passio.notification_serveur', '', true);
  return true;
end $$;

-- Le pré-tri (trois signalements, migration_securite_lot2) ne prévenait pas à bon escient : sur une
-- publication RÉTABLIE (elle reste visible) ou déjà masquée par l'agent (l'auteur le sait déjà), il
-- écrivait quand même « Ta publication a été masquée ». Il ne prévient plus que s'il masque LUI-MÊME.
-- Le reste de la fonction est celui de la production, à l'identique.
create or replace function public.trg_reports_pretri()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  auteur text;
  n integer;
begin
  if new.target_type is distinct from 'post' then return new; end if;
  select p.author_id into auteur from public.posts p where p.id = new.target_id;
  if auteur is null then return new; end if;
  select count(distinct r.reporter_id) into n
    from public.reports r
    join auth.users u on u.id::text = r.reporter_id
   where r.target_type = 'post' and r.target_id = new.target_id
     and coalesce(r.status, 'open') = 'open'
     and r.reporter_id is distinct from auteur
     and u.deleted_at is null
     and u.email_confirmed_at is not null
     and u.created_at < now() - interval '7 days'
     -- Un compte ne compte que pour 5 publications par 24 h : trois comptes ne censurent plus en série.
     and (select count(distinct r2.target_id) from public.reports r2
           where r2.reporter_id = r.reporter_id and r2.target_type = 'post'
             and r2.created_at > now() - interval '24 hours') <= 5;
  if n >= 3 then
    insert into public.contenus_masques (target_type, target_id, signaleurs)
    values ('post', new.target_id, n)
    on conflict (target_type, target_id) do update
      set signaleurs = excluded.signaleurs
      where public.contenus_masques.decision is null;
    if exists (select 1 from public.contenus_masques m
                where m.target_type = 'post' and m.target_id = new.target_id and m.decision is null and m.source = 'signalements') then
      -- L'auteur sait que sa publication a disparu pour les autres : une fois, d'origine serveur.
      -- Dans son propre bloc : un auteur au plafond de notifications annulait sinon le signalement et le masque.
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_' || left(md5('masque|' || new.target_id), 20), auteur, 'moderation', auteur, new.target_id,
                'Ta publication a été masquée après plusieurs signalements, le temps d''une vérification. Elle reste visible pour toi.', false, now())
        on conflict (id) do nothing;
      exception when others then
        raise warning 'masquage : notification de l''auteur non écrite (%)', sqlstate;
      end;
    end if;
  end if;
  return new;
end $$;

-- ─── ⑦ Le passage de l'agent ────────────────────────────────────────────────
-- Prendre un lot. La réservation (`pris_le`) tient 10 minutes ; le plafond du jour est compté ICI
-- (un examen = au moins un appel payant). Et PERSONNE ne monopolise l'agent :
--   · le lot se sert au MOINS LU d'abord, puis à tour de rôle : la clé est « textes de cet auteur
--     déjà lus aujourd'hui + rang de ce texte parmi les siens en attente ». Vingt comptes chargés de
--     quarante textes chacun ne retardent pas la publication d'un autre : elle vaut 1, leurs arriérés
--     valent davantage dès leur premier texte lu. (Un simple tour de rôle recalculé à chaque passage
--     n'en était pas un : les arriérés, plus anciens, restaient toujours devant.) Au plus un quart du
--     lot pour un même auteur ;
--   · chaque texte a UNE voie, choisie ici et payée à la conclusion : celle de sa publication tant
--     que son auteur y a du quota (`p_par_auteur` textes par jour) ; sinon, s'il est signalé, celle
--     des signalés — autant, comptés à part, et jamais plus de 40 % du plafond du jour. Un signalement
--     n'ôte donc rien à personne : il ajoute une voie, il n'en retire pas ;
--   · le plafond du jour atteint, les auteurs peu lus (moins de 20 textes aujourd'hui) le sont
--     encore, sur une réserve d'un quart en plus : des comptes en rafale n'éteignent pas la
--     modération des autres.
create or replace function public.moderation_prendre(p_max integer, p_plafond_jour integer, p_par_auteur integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plafond integer := least(greatest(coalesce(p_plafond_jour, 0), 0), 5000);
  v_reserve integer;
  v_max integer := least(greatest(coalesce(p_max, 0), 0), 50);
  v_quota integer := least(greatest(coalesce(p_par_auteur, 1), 1), 1000);
  v_jour date := (now() at time zone 'utc')::date;
  v_fait integer;
  v_fait_sig integer;
  v_lot jsonb := '[]'::jsonb;
  v_en_cours integer;
  v_en_souffrance integer;
  r record;
  c record;
begin
  v_reserve := v_plafond + v_plafond / 4;
  -- Un passage à la fois prend son lot (la fonction est brève) : deux passages ne lisent pas la même cible.
  perform pg_advisory_xact_lock(hashtextextended('moderation|prendre', 0));
  -- Ce qu'un passage PRÉCÉDENT tient encore réservé : des textes pris, pas conclus. En marche normale il n'y en a
  -- pas (un lot se conclut en moins de deux minutes) ; il y en a quand les conclusions sont refusées, ou qu'un
  -- passage est mort en route — le module s'en sert pour ne pas dire « en service » entre deux lots qui échouent.
  -- `en_souffrance` : réservés depuis plus de trois minutes — aucun passage vivant ne les tient plus.
  select count(*), count(*) filter (where f.pris_le < now() - interval '3 minutes')
    into v_en_cours, v_en_souffrance
    from public.moderation_file f where f.pris_le >= now() - interval '10 minutes';
  -- Le plafond borne des LECTURES payantes : les examens consignés depuis 24 heures, ou — s'ils sont
  -- plus nombreux — les lectures comptées aujourd'hui aux auteurs. Un verdict jeté (texte réécrit
  -- pendant l'examen, cible supprimée) ne consigne rien : sans ce second compte, réécrire en boucle
  -- coûtait des appels que le plafond ne voyait pas. (Ce n'est pas un compte exact des appels : la
  -- relecture sans contexte d'un commentaire grave, un réessai après un hoquet, la sonde n'y sont pas.)
  select greatest((select count(*) from public.moderation_examens e where e.examine_le > now() - interval '24 hours'),
                  (select coalesce(sum(d.examens + d.signales), 0) from public.moderation_debit d where d.jour = v_jour))
    into v_fait;
  select coalesce(sum(d.signales), 0) into v_fait_sig from public.moderation_debit d where d.jour = v_jour;
  if v_fait >= v_reserve then
    return jsonb_build_object('plafond', true, 'lot', v_lot, 'en_cours', v_en_cours, 'en_souffrance', v_en_souffrance);
  end if;
  for r in
    with base as (
      select f.target_type, f.target_id, f.origine, f.entre_le, f.essais, f.auteur, f.signale,
             coalesce(d.examens, 0) + coalesce(d.signales, 0) as deja,
             case when f.origine <> 'signalement' and (f.auteur is null or coalesce(d.examens, 0) < v_quota) then 'examens'
                  when (f.signale or f.origine = 'signalement') and coalesce(d.signales, 0) < v_quota
                       and v_fait_sig < (v_plafond * 4) / 10 then 'signales'
             end as voie
        from public.moderation_file f
        left join public.moderation_debit d on d.auteur = f.auteur and d.jour = v_jour
       where (f.pris_le is null or f.pris_le < now() - interval '10 minutes')
         and (f.pas_avant is null or f.pas_avant <= now())
         -- Au-delà du plafond du jour : la réserve, pour les seuls auteurs peu lus aujourd'hui.
         and (v_fait < v_plafond or coalesce(d.examens, 0) + coalesce(d.signales, 0) < 20)
    ),
    dispo as (
      select b.*,
             row_number() over (partition by coalesce(b.auteur, b.target_id)
                                order by (b.signale or b.origine = 'signalement') desc, b.entre_le, b.target_id) as rang_auteur
        from base b where b.voie is not null
    )
    select * from dispo d
     where d.rang_auteur <= greatest(v_max / 4, 1)
     order by d.deja + d.rang_auteur, (d.signale or d.origine = 'signalement') desc, d.entre_le, d.target_id
     limit least(v_max, v_reserve - v_fait)
  loop
    select * into c from public.moderation_cible(r.target_type, r.target_id);
    if c.auteur is null then
      -- La cible a disparu depuis : plus rien à lire.
      delete from public.moderation_file where target_type = r.target_type and target_id = r.target_id;
      continue;
    end if;
    update public.moderation_file set pris_le = now(), essais = essais + 1, voie = r.voie
     where target_type = r.target_type and target_id = r.target_id;
    v_lot := v_lot || jsonb_build_object(
      'type', r.target_type, 'id', r.target_id, 'origine', r.origine, 'entre_le', r.entre_le, 'essais', r.essais + 1,
      'texte', c.texte, 'annexes', c.annexes, 'tronque', c.tronque, 'contexte', c.contexte, 'empreinte', c.empreinte,
      'deja_tranche', exists (select 1 from public.contenus_masques m where m.target_type = r.target_type and m.target_id = r.target_id),
      'signale', r.signale or exists (select 1 from public.moderation_signalements_de(r.target_type, r.target_id, true)));
  end loop;
  return jsonb_build_object('plafond', v_fait >= v_plafond, 'lot', v_lot, 'en_cours', v_en_cours, 'en_souffrance', v_en_souffrance);
end $$;

-- Conclure : le SEUL chemin par lequel l'agent masque. Elle ne croit pas son appelant : avant de
-- masquer elle relit l'interrupteur, le mode et l'étalonnage (une pause prend effet sur le passage
-- EN COURS), vérifie que le texte JUGÉ est encore celui de la cible, et compte les plafonds sous un
-- verrou de transaction. Tout ce qui ne peut pas être masqué devient une remontée au pilote.
-- ⚠️ « Le même texte », pour MASQUER, se dit par une EMPREINTE (`moderation_cible`) : blancs,
-- ponctuation et casse mis à part. Avec la seule date d'entrée en file, ajouter une espace pendant
-- l'examen suffisait à jeter un verdict « grave » sans rien consigner. Trois cas :
--   · rien n'a bougé : le verdict s'applique ;
--   · RETOUCHÉ (la ligne est revenue en file, l'empreinte est la même) : le verdict tient pour
--     masquer, mais il ne vaut pas LECTURE du texte neuf — la ponctuation suffit à changer un sens
--     (« tu es un bon. À rien… ») : non masqué, il reste en file et sera relu ;
--   · CHANGÉ (l'empreinte diffère) : le verdict parlait d'un autre texte, le nouveau sera relu. Ce que
--     l'agent VOULAIT masquer (grave, sûr, masquable) REMONTE au pilote (« voulait masquer »), et à la
--     TROISIÈME fois en une heure il s'applique : qui réécrit sans cesse un contenu jugé grave ne se
--     dérobe pas, et un contenu masqué ne se réécrit plus. Une détresse remonte aussi. Tout autre
--     verdict sur un texte qui n'existe plus est JETÉ — même un « grave » peu sûr, ou lu en
--     observation : c'est le texte neuf qui sera jugé, dans les deux minutes. Mais les lectures jetées
--     D'AFFILÉE se comptent (`jetes`) : à la troisième, le pilote regarde (« réécrit sans cesse ») —
--     sans ce compte, réécrire son texte pendant chaque lecture suffisait à n'être jamais lu.
create or replace function public.moderation_conclure(
  p_type text, p_id text, p_entre_le timestamptz, p_origine text, p_gravite text, p_categorie text, p_confiance integer,
  p_detresse boolean, p_suite text, p_raison text, p_revision text, p_par_heure integer, p_par_jour integer, p_empreinte text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suite text := p_suite;
  v_raison text := p_raison;
  v_origine text := case when p_origine in ('signalement', 'amorce') then p_origine else 'publication' end;
  v_detresse boolean := coalesce(p_detresse, false);
  v_h integer; v_j integer;
  v_pose boolean := false;
  v_reprise boolean := false;
  v_touche boolean;
  v_change boolean;
  v_retouche boolean;
  v_grave boolean;
  v_voulu boolean;
  v_jetes integer;
  f record;
  c record;
  rg record;
begin
  if p_type is null or p_type not in ('post', 'comment', 'reply') or p_suite is null or p_suite not in ('rien', 'masque', 'a_voir') or p_id is null then
    raise exception 'moderation_conclure : cible ou suite hors liste' using errcode = '22023';
  end if;
  select * into f from public.moderation_file where target_type = p_type and target_id = p_id for update;
  if not found then
    -- Déjà conclue par un autre passage, ou retirée (le pilote a répondu) : ce verdict n'a plus d'objet.
    return jsonb_build_object('suite', 'rien', 'raison', 'modifie', 'masque', false, 'detresse', false);
  end if;
  select * into c from public.moderation_cible(p_type, p_id);
  if c.auteur is null then
    -- SUPPRIMÉE pendant l'examen : plus rien à montrer, et plus personne à qui écrire (un examen ne garde
    -- pas l'auteur). Rien n'est consigné, rien ne sonne ; l'appel au modèle, lui, a eu lieu.
    perform public.moderation_compter(f.auteur, f.voie);
    delete from public.moderation_file where target_type = p_type and target_id = p_id;
    return jsonb_build_object('suite', 'rien', 'raison', 'disparu', 'masque', false, 'detresse', false);
  end if;
  v_grave := p_gravite = 'grave' and p_categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite');
  -- La ligne est-elle REVENUE en file depuis la prise (texte modifié, contenu recréé) ?
  v_touche := f.entre_le is distinct from p_entre_le;
  -- Est-ce encore le texte jugé ? L'empreinte le dit ; sans elle, la date d'entrée.
  v_change := case when p_empreinte is null then v_touche else c.empreinte is distinct from p_empreinte end;
  v_retouche := v_touche and not v_change;
  -- Ce verdict VOULAIT masquer (grave, d'une catégorie masquable, et l'appelant le demandait). Un « grave » que
  -- l'appelant ne voulait pas masquer — pas assez sûr, en observation — n'est pas de ceux-là.
  v_voulu := p_suite = 'masque' and v_grave;
  -- La troisième fois en une heure : seuls comptent les verdicts qui voulaient masquer (ce sont les seuls consignés
  -- sous « modifie »), et pas ceux auxquels le pilote a déjà répondu « rien ».
  if v_change and not (v_voulu
       and (select count(*) from public.moderation_examens e
             where e.target_type = p_type and e.target_id = p_id and e.raison = 'modifie' and e.avis is distinct from 'rien'
               and e.examine_le > now() - interval '1 hour') >= 2) then
    perform public.moderation_compter(f.auteur, f.voie);
    -- La RÉSERVATION tombe : le texte neuf doit pouvoir être relu au passage suivant. Revenu en file de lui-même
    -- (son déclencheur l'y a remis), elle est déjà tombée ; VIDÉ pendant l'examen, rien ne l'y remet — la ligne
    -- restait « prise, pas conclue » dix minutes, ce que le module lit comme une base qui refuse ses conclusions
    -- (tout membre pouvait ainsi afficher « il n'arrive pas à lire sa file » au pilote).
    update public.moderation_file set pris_le = null where target_type = p_type and target_id = p_id;
    -- Le texte neuf sera relu. Ce que l'agent voulait masquer dans l'ancien, ou ce qu'il disait de l'état de son
    -- auteur, n'est pas perdu pour autant.
    if v_voulu or v_detresse then
      insert into public.moderation_examens (target_type, target_id, origine, gravite, categorie, confiance, detresse, suite, raison, revision)
      values (p_type, p_id, v_origine, case when v_voulu then 'grave' end, case when v_voulu then p_categorie end,
              case when v_voulu then p_confiance end, v_detresse, 'a_voir', case when v_voulu then 'modifie' else 'detresse' end, left(p_revision, 60));
      return jsonb_build_object('suite', 'a_voir', 'raison', case when v_voulu then 'modifie' else 'detresse' end, 'masque', false, 'detresse', v_detresse);
    end if;
    -- JETÉ. Une lecture de plus qui n'a rien pu dire du texte affiché : à la troisième d'affilée, ce n'est plus
    -- une retouche, c'est un texte qui change à chaque lecture — le pilote le regarde, quel qu'il soit.
    update public.moderation_file set jetes = jetes + 1 where target_type = p_type and target_id = p_id returning jetes into v_jetes;
    if coalesce(v_jetes, 0) >= 3 then
      update public.moderation_file set jetes = 0 where target_type = p_type and target_id = p_id;
      insert into public.moderation_examens (target_type, target_id, origine, detresse, suite, raison, revision)
      values (p_type, p_id, v_origine, false, 'a_voir', 'instable', left(p_revision, 60));
      return jsonb_build_object('suite', 'a_voir', 'raison', 'instable', 'masque', false, 'detresse', false);
    end if;
    return jsonb_build_object('suite', 'rien', 'raison', 'modifie', 'masque', false, 'detresse', false);
  end if;
  if v_suite = 'masque' and v_origine = 'amorce' then
    -- Ce qui était publié avant l'arrivée de l'agent n'est pas masqué à sa première lecture : un
    -- humain regarde. (Signalé ou modifié ensuite, c'est un contenu comme un autre.)
    v_suite := 'a_voir'; v_raison := 'amorce';
  end if;
  if v_suite = 'masque' then
    select r.actif, r.mode, r.etalonnage into rg from public.moderation_reglages r where r.id;
    -- Un masquage exige un verdict complet, grave, d'une catégorie que l'agent a le droit de masquer…
    if p_gravite is distinct from 'grave' or p_categorie is null
       or p_categorie not in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then
      v_suite := 'a_voir'; v_raison := 'non_masquable';
    -- … un agent allumé, en mode appliqué, dont le banc d'essai est réussi pour CE juge.
    elsif rg.actif is distinct from true then
      v_suite := 'a_voir'; v_raison := 'arret';
    elsif rg.mode is distinct from 'applique' then
      v_suite := 'a_voir'; v_raison := 'observation';
    elsif rg.etalonnage is null or (rg.etalonnage ->> 'ok') is distinct from 'true'
       or (rg.etalonnage ->> 'revision') is distinct from p_revision then
      v_suite := 'a_voir'; v_raison := 'etalonnage';
    else
      perform pg_advisory_xact_lock(hashtextextended('moderation|plafond', 0));
      select count(*) filter (where m.masque_le > now() - interval '1 hour'), count(*)
        into v_h, v_j from public.contenus_masques m
       where m.source = 'agent' and m.masque_le > now() - interval '24 hours';
      if v_h >= least(greatest(coalesce(p_par_heure, 0), 0), 20) or v_j >= least(greatest(coalesce(p_par_jour, 0), 0), 100) then
        v_suite := 'a_voir'; v_raison := 'plafond';
        -- Le plafond de l'HEURE rouvre : la cible reste en file et sera reprise (trois fois au plus),
        -- pendant que le pilote la voit en tête de sa liste. Celui du jour ne rouvre pas à temps.
        v_reprise := v_j < least(greatest(coalesce(p_par_jour, 0), 0), 100) and f.essais < 4 and not v_touche and not v_change;
      elsif exists (select 1 from public.contenus_masques m where m.target_type = p_type and m.target_id = p_id) then
        v_suite := 'rien'; v_raison := 'deja_tranche';
      else
        v_pose := public.moderation_poser_masque(p_type, p_id, 'agent', p_categorie);
        if not v_pose then v_suite := 'rien'; v_raison := 'disparu'; end if;
      end if;
    end if;
  end if;
  -- Une détresse se lit toujours : un « rien » n'en efface jamais le signal.
  if v_detresse and v_suite = 'rien' then v_suite := 'a_voir'; v_raison := 'detresse'; end if;
  -- RÉÉCRIT SANS CESSE. L'agent lit après la publication, toutes les deux minutes : qui réécrit son texte autour
  -- de chaque lecture peut montrer entre-temps un texte que personne n'a lu. Lu quatre fois dans l'heure et jugé
  -- sain une fois de plus : ce n'est plus un texte, c'est un clignotant — le pilote le regarde.
  if v_suite = 'rien' and v_raison is distinct from 'deja_tranche' and v_raison is distinct from 'disparu'
     and (select count(*) from public.moderation_examens e
           where e.target_type = p_type and e.target_id = p_id and e.examine_le > now() - interval '1 hour') >= 4 then
    v_suite := 'a_voir'; v_raison := 'instable';
  end if;
  insert into public.moderation_examens (target_type, target_id, origine, gravite, categorie, confiance, detresse, suite, raison, revision)
  values (p_type, p_id, v_origine, p_gravite, p_categorie, p_confiance, v_detresse, v_suite, left(v_raison, 40), left(p_revision, 60));
  perform public.moderation_compter(f.auteur, f.voie);
  if v_reprise then
    update public.moderation_file set pris_le = null, pas_avant = now() + interval '20 minutes', reprise = true, jetes = 0 where target_type = p_type and target_id = p_id;
  elsif (v_touche or v_change) and not v_pose then
    -- Retouché, ou changé (troisième fois) : le verdict a été consigné sans aboutir à un masque. Le
    -- texte neuf, lui, n'a pas été lu : il reste en file. Une lecture a ABOUTI : le compte des jetées repart.
    update public.moderation_file set jetes = 0 where target_type = p_type and target_id = p_id;
  else
    delete from public.moderation_file where target_type = p_type and target_id = p_id;
  end if;
  return jsonb_build_object('suite', v_suite, 'raison', v_raison, 'masque', v_pose, 'detresse', v_detresse);
end $$;

-- Relâcher une cible que l'agent n'a pas pu juger.
--   · `p_compter` faux : c'est le MODÈLE qui ne répond pas (clé refusée, panne, quota). L'essai
--     n'est pas compté : la cible attend dans la file, aussi longtemps que dure la panne.
--   · `p_compter` vrai : c'est CE contenu qui ne passe pas. Au bout des essais il remonte au
--     pilote (« non jugé ») — jamais classé « rien » : ce que personne n'a lu n'est pas sain.
create or replace function public.moderation_relacher(p_type text, p_id text, p_entre_le timestamptz, p_essais_max integer, p_revision text, p_compter boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare f record;
begin
  select * into f from public.moderation_file where target_type = p_type and target_id = p_id and entre_le = p_entre_le for update;
  if not found then return false; end if;
  if coalesce(p_compter, true) is false then
    update public.moderation_file set pris_le = null, essais = greatest(essais - 1, 0) where target_type = p_type and target_id = p_id;
  elsif f.essais >= least(greatest(coalesce(p_essais_max, 1), 1), 10) then
    insert into public.moderation_examens (target_type, target_id, origine, suite, raison, revision)
    values (p_type, p_id, case when f.signale then 'signalement' else f.origine end, 'a_voir', 'non_juge', left(p_revision, 60));
    perform public.moderation_compter(f.auteur, f.voie);
    delete from public.moderation_file where target_type = p_type and target_id = p_id;
  else
    update public.moderation_file set pris_le = null where target_type = p_type and target_id = p_id;
  end if;
  return true;
end $$;

create or replace function public.moderation_agent_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage,
           'en_file', (select count(*) from public.moderation_file),
           -- L'état du passage précédent : un passage qui ne conclut rien ne l'efface pas (`passage`).
           'dernier_etat', r.battement ->> 'etat')
    from public.moderation_reglages r where r.id;
$$;

create or replace function public.moderation_noter_etalonnage(p_etalonnage jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.moderation_reglages set etalonnage = p_etalonnage, maj_le = now()
   where id and jsonb_typeof(p_etalonnage) = 'object' and pg_column_size(p_etalonnage) < 2000;
$$;

-- Le battement d'un passage. La base tient elle-même depuis QUAND le modèle ne répond plus : la
-- fonction n'a pas de mémoire. Rend cette durée, en minutes (nul : il répond).
create or replace function public.moderation_battre(p_battement jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_depuis timestamptz;
begin
  if jsonb_typeof(p_battement) is distinct from 'object' or pg_column_size(p_battement) >= 2000 then return '{}'::jsonb; end if;
  update public.moderation_reglages
     set battement = p_battement,
         panne_depuis = case when p_battement ->> 'etat' = 'modele_injoignable' then coalesce(panne_depuis, now()) else null end
   where id
  returning panne_depuis into v_depuis;
  return jsonb_build_object('panne_min', case when v_depuis is null then null else floor(extract(epoch from (now() - v_depuis)) / 60)::integer end);
end $$;

-- Une sonnerie par genre et par période : dix détresses feintes ne font pas sonner dix fois le
-- téléphone du pilote. Rend VRAI si CET appel a le droit de sonner (et le note).
-- ⚠️ Une sonnerie REFUSÉE n'est pas perdue : elle est notée en attente, et l'appel suivant d'après
-- la période — même sans rien de neuf (`p_neuf` faux) — la fait partir. Sans cela un leurre posté
-- cinq minutes avant un vrai message de détresse l'aurait rendu muet.
create or replace function public.moderation_sonner(p_genre text, p_minutes integer, p_neuf boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_libre boolean;
  v_attente boolean;
begin
  if p_genre is null or p_genre not in ('detresse', 'masques', 'panne', 'plafond') then
    raise exception 'moderation_sonner : genre hors liste' using errcode = '22023';
  end if;
  select (r.sonneries ->> p_genre is null
          or (r.sonneries ->> p_genre)::timestamptz < now() - make_interval(mins => least(greatest(coalesce(p_minutes, 1), 1), 10080))),
         coalesce((r.sonneries ->> (p_genre || '_attente'))::boolean, false)
    into v_libre, v_attente
    from public.moderation_reglages r where r.id for update;
  if not found then return false; end if;
  if coalesce(p_neuf, true) is false and not v_attente then return false; end if;
  if v_libre then
    update public.moderation_reglages
       set sonneries = sonneries || jsonb_build_object(p_genre, now(), p_genre || '_attente', false) where id;
    return true;
  end if;
  update public.moderation_reglages set sonneries = sonneries || jsonb_build_object(p_genre || '_attente', true) where id;
  return false;
end $$;

-- ─── ⑧ Le pilote ────────────────────────────────────────────────────────────
create or replace function public.moderation_regler(p_actif boolean, p_mode text, p_reetalonner boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_mode is not null and p_mode not in ('applique', 'observation') then
    raise exception 'moderation_regler : mode hors liste' using errcode = '22023';
  end if;
  update public.moderation_reglages
     set actif = coalesce(p_actif, actif), mode = coalesce(p_mode, mode),
         -- « Réessayer » : le banc d'essai est rejoué au passage suivant.
         etalonnage = case when p_reetalonner is true then null else etalonnage end, maj_le = now()
   where id;
  return (select jsonb_build_object('actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage is not null) from public.moderation_reglages r where r.id);
end $$;

-- Interne : ce que l'écran du pilote reçoit d'une cible. Le DÉBUT et la FIN de chaque texte, et sa LONGUEUR.
-- ⚠️ Rien n'est « l'extrait » ici : c'est le module (`lectureApercu`) qui retire les signes invisibles PUIS coupe,
-- par signes et non par unités — et qui sait, par la longueur, dire quand tout n'est pas montré. Couper ici à la
-- taille affichée, c'était (a) montrer trois cents signes invisibles devant une menace, (b) laisser entre deux
-- seuils une tranche où la fin manquait sans que la carte le dise. Jusqu'à 1 200 signes (900 pour les textes
-- joints), début et fin se suivent : le module a le texte entier.
create or replace function public.moderation_apercu(p_type text, p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'debut', left(c.texte, 800),
    'fin', right(c.texte, least(400, greatest(char_length(c.texte) - 800, 0))),
    'long', char_length(c.texte),
    'joints_debut', left(coalesce(c.annexes, ''), 600),
    'joints_fin', right(coalesce(c.annexes, ''), least(300, greatest(char_length(coalesce(c.annexes, '')) - 600, 0))),
    'joints_long', char_length(coalesce(c.annexes, '')),
    'contexte', left(coalesce(c.contexte, ''), 400),
    'contexte_long', char_length(coalesce(c.contexte, '')),
    'tronque', c.tronque,
    -- La MARQUE de ce qui est lu, au signe près (pas l'empreinte, qui ignore la ponctuation) : l'écran garde une
    -- lecture entière affichée d'une relecture à l'autre TANT QUE cette marque n'a pas changé — sans elle, un texte
    -- réécrit en son milieu restait affiché dans sa version d'avant, et le pilote décidait sur un texte disparu.
    'marque', md5(c.texte || E'\x1f' || coalesce(c.annexes, '') || E'\x1f' || coalesce(c.contexte, '')))
    from public.moderation_cible(p_type, p_id) c
   where c.auteur is not null;
$$;

-- LE PILOTE LIT EN ENTIER CE SUR QUOI IL DÉCIDE : le texte, les textes joints et le contexte d'une cible, tels que
-- l'agent les reçoit. Un contenu masqué n'est plus visible que de son auteur, et une carte ne montre qu'un
-- extrait : sans cette lecture, « La rétablir » se décidait sur le début d'un texte.
-- Seulement pour une cible qui fait l'objet d'un DOSSIER de modération : une REMONTÉE ou un masquage de l'agent,
-- un masque, un signalement. Ce n'est pas une porte pour lire n'importe quel contenu de la base — et « l'agent
-- l'a lu » ne fait pas un dossier : il lit tout, un examen conclu « rien » ne donne donc rien à lire d'ici.
-- Le CONTEXTE est rendu en entier (la cible n'en garde que 600 signes, pour le modèle).
create or replace function public.moderation_lire(p_type text, p_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
  v_contexte text;
begin
  if p_type is null or p_type not in ('post', 'comment', 'reply') or p_id is null or char_length(p_id) > 120 then
    raise exception 'moderation_lire : cible hors liste' using errcode = '22023';
  end if;
  if not exists (select 1 from public.moderation_examens e where e.target_type = p_type and e.target_id = p_id and e.suite <> 'rien')
     and not exists (select 1 from public.contenus_masques m where m.target_type = p_type and m.target_id = p_id)
     and not exists (select 1 from public.moderation_signalements_de(p_type, p_id, false)) then
    return jsonb_build_object('ok', false, 'raison', 'sans_dossier');
  end if;
  select * into c from public.moderation_cible(p_type, p_id);
  if c.auteur is null then return jsonb_build_object('ok', false, 'raison', 'disparu'); end if;
  -- Ce à quoi il répond, EN ENTIER : la publication d'un commentaire, le commentaire d'une réponse (les mêmes
  -- lignes que lit `moderation_cible`, sans sa borne de 600 signes).
  if p_type = 'comment' then
    select p.content into v_contexte from public.post_comments k join public.posts p on p.id = k.post_id where k.id = p_id;
  elsif p_type = 'reply' then
    select k.content into v_contexte from public.comment_interactions i join public.post_comments k on k.id = i.comment_id
     where i.id = p_id and i.kind = 'reply';
  end if;
  return jsonb_build_object('ok', true, 'texte', c.texte, 'joints', coalesce(c.annexes, ''),
    'contexte', left(coalesce(v_contexte, ''), 20000), 'contexte_coupe', char_length(coalesce(v_contexte, '')) > 20000,
    'tronque', c.tronque);
end $$;

-- Tout ce que le pilotage montre, en UNE lecture. Les extraits sont écrits par des inconnus :
-- la page les rend en TEXTE. Une cible disparue n'est plus listée.
--   · Une DÉTRESSE est toujours listée, tant que le pilote n'y a pas répondu : que la cible soit
--     signalée, masquée, rétablie, ou que son texte ait été modifié depuis (un examen plus récent
--     ne l'efface pas).
--   · L'ordre : les détresses, puis ce que l'agent voulait masquer (plafond, réécrit pendant sa
--     lecture), puis ce qu'il a JUGÉ sans pouvoir masquer (un doute, un grave peu sûr), puis ce qu'il
--     n'a pas pu lire sûrement (trop long, morcelé, ordre d'affichage changé, réécrit sans cesse, non
--     jugé). Cette dernière classe s'obtient À COUP SÛR — une marque invisible suffit — : chaque classe
--     a SES dix places (trente pour les détresses), aucune ne prend celles d'une autre. Dans chaque classe, À TOUR DE RÔLE entre
--     auteurs (le premier de chacun, puis le deuxième : dix textes d'un même compte n'enterrent pas
--     celui d'un autre) et le PLUS ANCIEN d'abord (un leurre récent ne passe pas devant). Le rang par
--     auteur est calculé AVANT toute borne.
--   · Une remontée reste listée jusqu'à la purge de son examen (90 jours ; 30 pour une détresse).
create or replace function public.moderation_etat()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with dernier as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  -- La dernière détresse de chaque cible, tant que le pilote n'y a pas répondu.
  detresses as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     where e.detresse and e.avis is null
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  -- Ce que l'agent VOULAIT masquer et qui a été réécrit pendant sa lecture (`modifie`) : listé tant que le pilote
  -- n'y a pas répondu. La relecture du texte neuf — souvent « rien », deux minutes après — ne l'efface pas : sinon
  -- « insulte, puis réécriture pendant l'examen » ne laissait rien à l'écran.
  voulus as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     where e.raison = 'modifie' and e.suite = 'a_voir' and e.avis is null and not e.detresse
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  -- Un texte RÉÉCRIT SANS CESSE (`instable`) attend lui aussi la réponse du pilote : une lecture qui aboutit
  -- ensuite (« rien ») ne l'efface pas — il suffisait sinon d'en laisser passer UNE. Mais il CÈDE à toute remontée
  -- plus récente du même contenu : montré à la place d'un verdict « grave, peu sûr » rendu depuis, il le cachait
  -- derrière une carte sans gravité ni catégorie, rangée en dernière classe. (Quand il EST le dernier examen,
  -- c'est `dernier` qui le montre.)
  instables as (
    select distinct on (e.target_type, e.target_id) e.*
      from public.moderation_examens e
     where e.raison = 'instable' and e.suite = 'a_voir' and e.avis is null and not e.detresse
       and not exists (select 1 from dernier d where d.target_type = e.target_type and d.target_id = e.target_id
                          and d.suite = 'a_voir' and d.avis is null)
     order by e.target_type, e.target_id, e.examine_le desc, e.id desc
  ),
  remontees as (
    select d.* from detresses d where d.suite = 'a_voir'
    union all
    select v.* from voulus v
     where not exists (select 1 from public.contenus_masques m where m.target_type = v.target_type and m.target_id = v.target_id)
       and not exists (select 1 from detresses x where x.suite = 'a_voir' and x.target_type = v.target_type and x.target_id = v.target_id)
    union all
    select t.* from instables t
     where not exists (select 1 from public.contenus_masques m where m.target_type = t.target_type and m.target_id = t.target_id)
       and not exists (select 1 from detresses x where x.suite = 'a_voir' and x.target_type = t.target_type and x.target_id = t.target_id)
       and not exists (select 1 from voulus v where v.target_type = t.target_type and v.target_id = t.target_id)
    union all
    select d.* from dernier d
     where d.suite = 'a_voir' and d.avis is null and not d.detresse
       and not exists (select 1 from public.contenus_masques m where m.target_type = d.target_type and m.target_id = d.target_id)
       and not exists (select 1 from detresses x where x.suite = 'a_voir' and x.target_type = d.target_type and x.target_id = d.target_id)
       and not exists (select 1 from voulus v where v.target_type = d.target_type and v.target_id = d.target_id)
  ),
  -- L'auteur par une lecture de clé (le texte, lui, n'est extrait que pour les lignes montrées).
  classees as (
    select r.*, (case when r.detresse then 0 when r.raison in ('plafond', 'modifie') then 1
                      when r.raison in ('tronque', 'inverse', 'instable', 'non_juge', 'refus_modele', 'verdict_invalide', 'incoherent') then 3
                      else 2 end) as classe
      from remontees r
  ),
  vues as (
    select r.id, r.target_type, r.target_id, r.origine, r.categorie, r.gravite, r.confiance, r.raison, r.detresse, r.examine_le, r.classe,
           row_number() over (partition by r.classe, coalesce(p.author_id, k.author_id, i.user_id) order by r.examine_le, r.id) as rang
      from classees r
      left join public.posts p on r.target_type = 'post' and p.id = r.target_id
      left join public.post_comments k on r.target_type = 'comment' and k.id = r.target_id
      left join public.comment_interactions i on r.target_type = 'reply' and i.id = r.target_id and i.kind = 'reply'
     where coalesce(p.author_id, k.author_id, i.user_id) is not null
  ),
  masques as (
    select m.target_type, m.target_id, m.source, m.motif, m.signaleurs, m.masque_le, m.conteste_le,
           -- Son auteur semble aller mal, et le pilote n'a pas encore répondu.
           exists (select 1 from detresses x where x.target_type = m.target_type and x.target_id = m.target_id) as detresse,
           row_number() over (partition by (m.conteste_le is not null), coalesce(p.author_id, k.author_id, i.user_id)
                              order by coalesce(m.conteste_le, m.masque_le), m.target_id) as rang
      from public.contenus_masques m
      left join public.posts p on m.target_type = 'post' and p.id = m.target_id
      left join public.post_comments k on m.target_type = 'comment' and k.id = m.target_id
      left join public.comment_interactions i on m.target_type = 'reply' and i.id = m.target_id and i.kind = 'reply'
     where m.decision is null and coalesce(p.author_id, k.author_id, i.user_id) is not null
  ),
  ouverts as (
    select s.target_type as st, s.target_id as sid
      from public.reports s
     where coalesce(s.status, 'open') = 'open' and s.target_type in ('post', 'comment') and s.target_id is not null
     order by s.created_at desc limit 40
  ),
  -- La cible d'un signalement. Une réponse est nommée par sa date : plusieurs peuvent la porter
  -- (écrites dans la même requête) — l'avis montré est alors le PLUS GRAVE, jamais le premier venu.
  resolus as (
    select o.st, o.sid, 'post'::text as t, o.sid as id from ouverts o where o.st = 'post'
    union all
    select o.st, o.sid, 'comment', k.id from ouverts o join public.post_comments k on k.id = o.sid where o.st = 'comment'
    union all
    select o.st, o.sid, 'reply', i.id from ouverts o
      join public.comment_interactions i on i.kind = 'reply' and i.created_at = public.moderation_date_reponse(o.sid)
     where o.st = 'comment' and o.sid like 'srep\_%'
  ),
  -- Ce que l'agent VOULAIT masquer, tant que le pilote n'y a pas répondu, prime sur la relecture du texte neuf :
  -- sans cela, la carte d'un signalement disait « rien à signaler pour lui » d'un contenu qu'il voulait masquer
  -- deux minutes plus tôt.
  juges as (
    select v.target_type, v.target_id, v.gravite, v.categorie, v.confiance, v.raison, v.examine_le from voulus v
    union all
    -- … puis « réécrit sans cesse », s'il n'a pas cédé à une remontée plus récente (`instables`) …
    select t.target_type, t.target_id, t.gravite, t.categorie, t.confiance, t.raison, t.examine_le from instables t
     where not exists (select 1 from voulus v where v.target_type = t.target_type and v.target_id = t.target_id)
    union all
    -- … sinon la dernière lecture.
    select d.target_type, d.target_id, d.gravite, d.categorie, d.confiance, d.raison, d.examine_le from dernier d
     where not exists (select 1 from voulus v where v.target_type = d.target_type and v.target_id = d.target_id)
       and not exists (select 1 from instables t where t.target_type = d.target_type and t.target_id = d.target_id)
  ),
  avis as (
    select distinct on (z.st, z.sid) z.st, z.sid, z.t, z.id, d.gravite, d.categorie, d.confiance, d.raison,
           exists (select 1 from detresses x where x.target_type = z.t and x.target_id = z.id) as detresse
      from resolus z join juges d on d.target_type = z.t and d.target_id = z.id
     order by z.st, z.sid, (case d.gravite when 'grave' then 2 when 'douteux' then 1 else 0 end) desc, d.examine_le desc
  )
  select jsonb_build_object(
    'actif', r.actif, 'mode', r.mode, 'etalonnage', r.etalonnage, 'battement', r.battement,
    'en_file', (select count(*) from public.moderation_file),
    -- Depuis combien de minutes attend la plus vieille cible qu'aucune reprise différée ne retient. Une cible
    -- RÉSERVÉE compte aussi : en marche normale elle est conclue dans la minute, et quand les conclusions
    -- échouent elle est reprise toutes les dix minutes — l'écarter, c'était ne jamais voir ce retard-là.
    'attente_min', (select floor(extract(epoch from (now() - min(f.entre_le))) / 60)::integer from public.moderation_file f
                     where f.pas_avant is null or f.pas_avant <= now()),
    -- Le plus gros lecteur du jour : au quota, c'est un compte qui publie en rafale.
    'debit_max', coalesce((select max(d.examens) from public.moderation_debit d where d.jour = (now() at time zone 'utc')::date), 0),
    'compteurs', (select jsonb_build_object(
        'examines_24h', count(*) filter (where e.examine_le > now() - interval '24 hours'),
        'masques_24h', count(*) filter (where e.examine_le > now() - interval '24 hours' and e.suite = 'masque'),
        'examines_7j', count(*), 'masques_7j', count(*) filter (where e.suite = 'masque'))
      from public.moderation_examens e where e.examine_le > now() - interval '7 days'),
    'masques_total', (select count(*) from masques),
    -- Les deux lectures du fil portent-elles encore la garde du masque ? Une migration qui les réécrirait
    -- sans elle (le rejeu de leur fichier d'origine) rendrait à tous les commentaires et les réponses masqués.
    'lectures_gardees',
      (to_regprocedure('public.fil_compteurs(text[])') is null
        or pg_catalog.pg_get_functiondef(to_regprocedure('public.fil_compteurs(text[])')) like '%moderation_agent : masque%')
      and (to_regprocedure('public.interactions_cibles(text[],text[],integer)') is null
        or pg_catalog.pg_get_functiondef(to_regprocedure('public.interactions_cibles(text[],text[],integer)')) like '%moderation_agent : masque%'),
    'masques', coalesce((select jsonb_agg(jsonb_build_object('type', x.target_type, 'id', x.target_id, 'source', x.source, 'motif', x.motif,
        'signaleurs', x.signaleurs, 'le', x.masque_le, 'conteste_le', x.conteste_le, 'detresse', x.detresse)
        -- Ce que le pilote lit avant de décider (`moderation_apercu`) : le début, la fin et la longueur de chaque texte.
        || coalesce(public.moderation_apercu(x.target_type, x.target_id), '{}'::jsonb)
        order by x.detresse desc, (x.conteste_le is not null) desc, x.rang, coalesce(x.conteste_le, x.masque_le), x.target_id)
      from (select * from masques order by detresse desc, (conteste_le is not null) desc, rang, coalesce(conteste_le, masque_le), target_id limit 20) x), '[]'::jsonb),
    'a_voir_total', (select count(*) from vues),
    'a_voir', coalesce((select jsonb_agg(jsonb_build_object('examen', x.id, 'type', x.target_type, 'id', x.target_id, 'origine', x.origine,
        'categorie', x.categorie, 'gravite', x.gravite, 'confiance', x.confiance, 'raison', x.raison, 'detresse', x.detresse, 'le', x.examine_le,
        -- Les signalements ouverts qui visent cette cible : sa carte le dit, et celle du signalement y renvoie.
        'signalements', (select coalesce(jsonb_agg(s.id), '[]'::jsonb) from (select g.id from public.moderation_signalements_de(x.target_type, x.target_id, true) g limit 5) s))
        -- Ce que le pilote lit avant de décider (`moderation_apercu`) : le début, la fin et la longueur de chaque texte.
        || coalesce(public.moderation_apercu(x.target_type, x.target_id), '{}'::jsonb)
        order by x.classe, x.rang, x.examine_le, x.id)
      -- Chaque classe a SES places : jusqu'à 30 détresses, PUIS dix « voulait masquer », PUIS dix remontées jugées
      -- (un doute, un grave peu sûr), PUIS dix textes qu'il n'a pas pu lire sûrement. (Bornées ensemble, dix
      -- fausses détresses plus anciennes suffisaient à sortir la vraie de l'écran ; vingt textes à marque
      -- invisible, ou dix « voulait masquer » d'un même compte, à en sortir un doute.)
      from (select w.* from (select v.*, row_number() over (partition by v.classe order by v.rang, v.examine_le, v.id) as place from vues v) w
             where (w.classe = 0 and w.place <= 30) or (w.classe <> 0 and w.place <= 10)) x), '[]'::jsonb),
    -- L'avis de l'agent sur ce que des membres ont signalé et qui attend encore le pilote,
    -- rangé sous le nom que porte le SIGNALEMENT (une réponse y est `comment|srep_<date>`).
    'avis_signalements', coalesce((select jsonb_object_agg(a.st || '|' || a.sid,
        -- `type` / `id` : la cible, pour que le pilote puisse la LIRE depuis la carte du signalement (`moderation_lire`).
        jsonb_build_object('gravite', a.gravite, 'categorie', a.categorie, 'confiance', a.confiance, 'raison', a.raison, 'detresse', a.detresse,
                           'type', a.t, 'id', a.id, 'marque', public.moderation_apercu(a.t, a.id) ->> 'marque'))
      from avis a), '{}'::jsonb))
    from public.moderation_reglages r where r.id;
$$;

-- Le pilote tranche un masque : « retablir » (la machine ne remasquera jamais) ou « garder ».
create or replace function public.moderation_trancher(p_type text, p_id text, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auteur text;
  v_source text;
begin
  if p_type is null or p_type not in ('post', 'comment', 'reply') or p_decision is null or p_decision not in ('retablir', 'garder') or p_id is null then
    raise exception 'moderation_trancher : décision hors liste' using errcode = '22023';
  end if;
  update public.contenus_masques
     set decision = case when p_decision = 'retablir' then 'retabli' else 'garde' end, decide_le = now()
   where target_type = p_type and target_id = p_id and decision is null
  returning source into v_source;
  if not found then return jsonb_build_object('ok', false, 'raison', 'deja_decide'); end if;
  if p_decision = 'retablir' then
    -- Les signalements que le masquage avait classés « pris en charge » sont, en fait, sans suite.
    update public.reports set status = 'dismissed', handled_at = now(), handled_note = 'rétabli par le pilote'
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, false) s
                   where coalesce(s.status, 'open') = 'open' or (s.status = 'handled' and s.handled_note like 'masqué (%'));
    select c.auteur into v_auteur from public.moderation_cible(p_type, p_id) c;
    if v_auteur is not null then
      begin
        perform set_config('passio.notification_serveur', '1', true);
        insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, created_at)
        values ('n_m_r_' || left(md5(p_type || '|' || p_id), 20), v_auteur, 'moderation', null, p_id,
                case p_type when 'comment' then 'Ton commentaire est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masqué.'
                            when 'reply' then 'Ta réponse est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masquée.'
                            else 'Ta publication est de nouveau visible de tous : après relecture, rien ne justifiait de l''avoir masquée.' end
                  || ' Désolé pour la gêne.',
                false, now())
        on conflict (id) do nothing;
        perform set_config('passio.notification_serveur', '', true);
      exception when others then
        raise warning 'modération : rétablissement non annoncé (%)', sqlstate;
      end;
    end if;
  else
    update public.reports set status = 'handled', handled_at = now(), handled_note = 'pilotage téléphone'
     where id in (select s.id from public.moderation_signalements_de(p_type, p_id, true) s);
  end if;
  return jsonb_build_object('ok', true, 'source', v_source);
end $$;

-- Le pilote répond à une remontée de l'agent : « masquer » ou « rien ». Son masque est posé EN
-- ATTENTE, comme celui de l'agent : il reste rétablissable d'un toucher (un doigt qui glisse ne se
-- rattrape pas en SQL), et l'auteur peut le contester.
create or replace function public.moderation_avis(p_examen bigint, p_avis text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_pose boolean := false;
begin
  if p_avis is null or p_avis not in ('masquer', 'rien') then raise exception 'moderation_avis : avis hors liste' using errcode = '22023'; end if;
  select * into e from public.moderation_examens where id = p_examen and suite = 'a_voir' and avis is null for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'deja_repondu'); end if;
  if p_avis = 'masquer' then
    v_pose := public.moderation_poser_masque(e.target_type, e.target_id, 'pilote',
      case when e.categorie in ('haine', 'harcelement', 'menace', 'sexuel', 'mineur', 'arnaque', 'illicite') then e.categorie else null end);
  end if;
  update public.moderation_examens set avis = p_avis, avis_le = now()
   where target_type = e.target_type and target_id = e.target_id and suite = 'a_voir' and avis is null;
  -- Le pilote a répondu : la machine ne reprend pas ce texte derrière lui (une reprise attendait la
  -- réouverture du plafond). Un texte MODIFIÉ depuis, lui, n'est plus une reprise : il sera lu.
  delete from public.moderation_file where target_type = e.target_type and target_id = e.target_id and reprise;
  return jsonb_build_object('ok', true, 'masque', v_pose);
end $$;

-- ─── ⑨ L'auteur conteste : une fois, tant que le pilote n'a pas tranché ──────
create or replace function public.contester_masquage(p_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid())::text;
  n integer;
begin
  if v_uid is null or p_id is null or char_length(p_id) > 120 then return false; end if;
  update public.contenus_masques m set conteste_le = now()
   where m.target_id = p_id and m.conteste_le is null and m.decision is null
     and ((m.target_type = 'post' and exists (select 1 from public.posts p where p.id = m.target_id and p.author_id = v_uid))
       or (m.target_type = 'comment' and exists (select 1 from public.post_comments c where c.id = m.target_id and c.author_id = v_uid))
       or (m.target_type = 'reply' and exists (select 1 from public.comment_interactions i where i.id = m.target_id and i.kind = 'reply' and i.user_id = v_uid)));
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ─── ⑩ Le journal dit qui a masqué et pourquoi ──────────────────────────────
create or replace function public.contenus_masques_journal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.moderation_actions (action, target_type, target_id, note)
  values ('note', new.target_type, new.target_id,
          left('contenus_masques ' || tg_op || ' decision=' || coalesce(new.decision, 'null') || ' signaleurs=' || new.signaleurs
               || ' source=' || new.source || ' motif=' || coalesce(new.motif, 'null')
               || ' conteste=' || case when new.conteste_le is null then 'non' else 'oui' end, 500));
  return null;
end $$;

-- ─── ⑪ La purge de la nuit ───────────────────────────────────────────────────
create or replace function public.moderation_purger()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a integer; b integer; c integer; d integer;
begin
  -- Les examens : 90 jours ; ceux qui disent qu'une personne allait mal, 30.
  delete from public.moderation_examens
   where examine_le < now() - interval '90 days'
      or (examine_le < now() - interval '30 days' and (detresse or raison = 'detresse'));
  get diagnostics a = row_count;
  -- La file : ce qui a été essayé sans aboutir ne traîne pas une semaine. Ce que l'agent n'a JAMAIS
  -- pris l'attend (clé posée tard, pause, compte au quota) — deux mois ; l'amorçage, tant qu'il faut.
  delete from public.moderation_file
   where (essais >= 1 and entre_le < now() - interval '7 days')
      or (origine <> 'amorce' and entre_le < now() - interval '60 days');
  get diagnostics b = row_count;
  delete from public.moderation_debit where jour < (now() at time zone 'utc')::date - 2;
  -- Un masque de l'agent ou du pilote que personne n'a contesté en 30 jours est tenu pour acquis.
  update public.contenus_masques set decision = 'garde', decide_le = now()
   where source in ('agent', 'pilote') and decision is null and conteste_le is null and masque_le < now() - interval '30 days';
  get diagnostics c = row_count;
  -- Une décision vit aussi longtemps que son contenu : la cible supprimée, la ligne s'en va
  -- (quelle que soit la décision — un identifiant est réutilisable, une décision ne l'est pas).
  delete from public.contenus_masques m
   where (m.target_type = 'post' and not exists (select 1 from public.posts p where p.id = m.target_id))
      or (m.target_type = 'comment' and not exists (select 1 from public.post_comments k where k.id = m.target_id))
      or (m.target_type = 'reply' and not exists (select 1 from public.comment_interactions i where i.id = m.target_id));
  get diagnostics d = row_count;
  return jsonb_build_object('examens', a, 'file', b, 'masques_acquis', c, 'masques_orphelins', d);
end $$;

-- ─── ⑫ Droits : rien pour un client, sauf contester (compte connecté) ────────
do $fonctions$
declare f text;
begin
  foreach f in array array[
    'moderation_mettre_en_file()', 'moderation_signalement_en_file()', 'moderation_signalement_traite()', 'moderation_libelle(text)',
    'moderation_json(text)', 'moderation_chaines_json(jsonb)', 'moderation_textes_json(jsonb)', 'moderation_morceaux(jsonb,integer)',
    'moderation_incrustations(jsonb)', 'moderation_date_reponse(text)', 'moderation_apercu(text,text)', 'moderation_lire(text,text)',
    'moderation_cible(text,text)', 'moderation_signalements_de(text,text,boolean)', 'moderation_compter(text,text)',
    'moderation_poser_masque(text,text,text,text)', 'moderation_prendre(integer,integer,integer)',
    'moderation_conclure(text,text,timestamptz,text,text,text,integer,boolean,text,text,text,integer,integer,text)',
    'moderation_relacher(text,text,timestamptz,integer,text,boolean)', 'moderation_agent_etat()', 'moderation_noter_etalonnage(jsonb)',
    'moderation_battre(jsonb)', 'moderation_sonner(text,integer,boolean)', 'moderation_regler(boolean,text,boolean)', 'moderation_etat()',
    'moderation_trancher(text,text,text)', 'moderation_avis(bigint,text)', 'moderation_purger()', 'contenus_masques_journal()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Ce que seules les fonctions ci-dessus appellent : pas même service_role.
  revoke all on function public.moderation_poser_masque(text,text,text,text) from service_role;
  revoke all on function public.moderation_cible(text,text) from service_role;
  revoke all on function public.moderation_apercu(text,text) from service_role;
  revoke all on function public.moderation_signalements_de(text,text,boolean) from service_role;
  revoke all on function public.moderation_compter(text,text) from service_role;
  revoke all on function public.contester_masquage(text) from public, anon;
  grant execute on function public.contester_masquage(text) to authenticated, service_role;
end $fonctions$;

-- ─── ⑬ Amorçage : ce qui est déjà publié est lu UNE fois ─────────────────────
-- Sous l'origine « amorce » : l'agent le lit et REMONTE ce qu'il trouve grave, il ne le masque pas
-- à cette première lecture. Personne ne découvre un matin que sa publication d'il y a trois mois a
-- disparu sans qu'un humain l'ait regardée. Ces lignes attendent l'agent aussi longtemps qu'il faut
-- (la purge les épargne).
do $amorce$
begin
  if (select amorce_le is null from public.moderation_reglages where id) then
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'post', p.id, 'amorce', c.auteur
      from public.posts p cross join lateral public.moderation_cible('post', p.id) c
     where char_length(p.id) <= 120 and c.auteur is not null and (btrim(c.texte) <> '' or c.annexes is not null)
    on conflict do nothing;
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'comment', k.id, 'amorce', c.auteur
      from public.post_comments k cross join lateral public.moderation_cible('comment', k.id) c
     where char_length(k.id) <= 120 and c.auteur is not null and btrim(c.texte) <> ''
    on conflict do nothing;
    insert into public.moderation_file (target_type, target_id, origine, auteur)
    select 'reply', i.id, 'amorce', c.auteur
      from public.comment_interactions i cross join lateral public.moderation_cible('reply', i.id) c
     where i.kind = 'reply' and char_length(i.id) <= 120 and c.auteur is not null and btrim(c.texte) <> ''
    on conflict do nothing;
    update public.moderation_reglages set amorce_le = now() where id;
  end if;
end $amorce$;

-- ─── ⑭ Minuteurs ─────────────────────────────────────────────────────────────
do $minuteurs$
declare
  projet text;
  edge_disponible text;
  base_url text;
  cible_migration text;
begin
  if to_regnamespace('cron') is null then
    raise notice 'Agent de modération : pg_cron absent, aucun minuteur posé';
    return;
  end if;
  -- La purge : du SQL pur, posée sur toute cible.
  perform cron.unschedule(jobid) from cron.job where jobname = 'purge_moderation';
  perform cron.schedule('purge_moderation', '47 3 * * *', 'select public.moderation_purger()');

  -- Le passage : un appel HTTP, donc seulement vers CE projet, et seulement s'il sert ses fonctions.
  perform cron.unschedule(jobid) from cron.job where jobname = 'moderation_passage';
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null or to_regclass('public.migrations_appliquees') is null then
    raise notice 'Agent de modération : minuteur du passage non posé (Vault, pg_net ou journal des migrations absent)';
    return;
  end if;
  select max(decrypted_secret) into projet from vault.decrypted_secrets where name = 'pilotage_veille_projet' having count(*) = 1;
  select max(decrypted_secret) into edge_disponible from vault.decrypted_secrets where name = 'pilotage_veille_edge_disponible' having count(*) = 1;
  if projet is null or edge_disponible is distinct from '1' then
    raise notice 'Agent de modération : minuteur du passage non posé (cible ou fonctions non déclarées dans Vault)';
    return;
  end if;
  if projet not in ('njkiyoklssvefstljemx', 'fcksxofaelcdmmifnwjo') then
    raise exception 'Projet Vault hors liste autorisee';
  end if;
  -- Le script officiel écrit cette ligne dans la MÊME transaction : un Vault recopié de la
  -- production ne peut pas faire appeler la production depuis la copie de test.
  select max(m.cible) into cible_migration from public.migrations_appliquees m
   where m.fichier = 'migrations/migration_moderation_agent_2026-12-23.sql'
     and m.outil = 'appliquer-migration.mjs' and m.xmin = pg_current_xact_id()::xid;
  if cible_migration is null then
    raise notice 'Agent de modération : minuteur du passage non posé (migration appliquée hors du script officiel)';
    return;
  end if;
  if projet is distinct from cible_migration then
    raise exception 'Projet Vault different de la cible du script officiel';
  end if;
  select max(decrypted_secret) into base_url from vault.decrypted_secrets where name = 'pilotage_veille_base_url' having count(*) = 1;
  if base_url is distinct from ('https://' || projet || '.supabase.co') then
    raise exception 'URL Vault differente du projet cible declare';
  end if;
  perform cron.schedule('moderation_passage', '*/2 * * * *', format($job$
    do $passage$
    declare
      secret_veille text;
      cle_publique text;
      base_url text;
      projet text;
    begin
      -- Rien à lire — ou l'agent en pause —, aucune sonnerie restée en attente, et ni l'heure ni la demie :
      -- aucun appel. Le battement passe deux fois par heure ; une sonnerie de détresse ou de masquage que la
      -- base a retenue (une autre venait de partir) fait passer le minuteur jusqu'à ce qu'elle parte.
      if (not exists (select 1 from public.moderation_file f
                       where (f.pris_le is null or f.pris_le < now() - interval '10 minutes') and (f.pas_avant is null or f.pas_avant <= now()))
          or not coalesce((select r.actif from public.moderation_reglages r where r.id), false))
         and not coalesce((select (r.sonneries ->> 'detresse_attente') = 'true' or (r.sonneries ->> 'masques_attente') = 'true'
                             from public.moderation_reglages r where r.id), false)
         and extract(minute from now())::integer %% 30 <> 0 then
        return;
      end if;
      select decrypted_secret into strict projet from vault.decrypted_secrets where name = 'pilotage_veille_projet';
      if projet is distinct from %1$L then
        raise exception 'Passage de moderation : projet Vault modifie';
      end if;
      select decrypted_secret into strict secret_veille from vault.decrypted_secrets where name = 'pilotage_veille_secret';
      select decrypted_secret into strict cle_publique from vault.decrypted_secrets where name = 'pilotage_veille_anon_key';
      select decrypted_secret into strict base_url from vault.decrypted_secrets where name = 'pilotage_veille_base_url';
      if base_url is distinct from %2$L then
        raise exception 'Passage de moderation : URL Vault differente du projet cible';
      end if;
      if coalesce(length(btrim(secret_veille)), 0) = 0 or coalesce(length(btrim(cle_publique)), 0) = 0 then
        raise exception 'Passage de moderation : configuration Vault absente';
      end if;
      perform net.http_post(
        url := base_url || '/functions/v1/pilotage',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'Authorization', 'Bearer ' || cle_publique, 'x-passio-veille', secret_veille),
        body := jsonb_build_object('action', 'moderation'), timeout_milliseconds := 120000
      );
    end
    $passage$;
  $job$, projet, base_url));
end $minuteurs$;

-- ─── Verdict (lu, pas supposé) ───────────────────────────────────────────────
create temp table _verdict_moderation_agent on commit drop as
select * from (values
  (1, 'quatre tables de l''agent, RLS active, aucun droit client',
     (select count(*) = 4 and bool_and(c.relrowsecurity) from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relname in ('moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit'))
     and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['moderation_reglages', 'moderation_file', 'moderation_examens', 'moderation_debit']) t
                      where has_table_privilege(r, 'public.' || t, 'select') or has_table_privilege(r, 'public.' || t, 'insert')
                         or has_table_privilege(r, 'public.' || t, 'update') or has_table_privilege(r, 'public.' || t, 'delete'))),
  (2, 'réglages : une ligne, un mode de la liste',
     (select count(*) = 1 and bool_and(mode in ('applique', 'observation')) from public.moderation_reglages)),
  (3, 'huit déclencheurs : la mise en file (publications, commentaires, réponses, signalements) et le signalement traité',
     (select count(*) = 8 from pg_trigger t where not t.tgisinternal
        and ((t.tgrelid in ('public.posts'::regclass, 'public.post_comments'::regclass, 'public.comment_interactions'::regclass) and t.tgname in ('trg_moderation_file', 'trg_moderation_file_maj'))
          or (t.tgrelid = 'public.reports'::regclass and t.tgname in ('trg_moderation_file_signalement', 'trg_moderation_signalement_traite'))))),
  (4, 'commentaires et réponses : masquage et gel en policies RESTRICTIVES',
     (select count(*) = 3 from pg_policies p where p.schemaname = 'public' and p.permissive = 'RESTRICTIVE'
        and ((p.tablename = 'post_comments' and p.policyname = 'Masquage des commentaires' and p.cmd = 'SELECT')
          or (p.tablename = 'post_comments' and p.policyname = 'post_comments_edition_sans_moderation' and p.cmd = 'UPDATE')
          or (p.tablename = 'comment_interactions' and p.policyname = 'Masquage des reponses' and p.cmd = 'SELECT')))),
  (5, 'publications : le masquage du pré-tri est toujours là',
     exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'posts' and p.policyname = 'Masquage apres signalements' and p.permissive = 'RESTRICTIVE')
     and exists (select 1 from pg_trigger t where t.tgname = 'trg_reports_pretri' and t.tgrelid = 'public.reports'::regclass)),
  (6, 'aucune fonction de l''agent n''est exécutable par anon ni authenticated',
     not exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated']) r
                  where p.pronamespace = 'public'::regnamespace and p.proname like 'moderation\_%'
                    and has_function_privilege(r, p.oid, 'execute'))),
  (7, 'contester : un compte connecté, jamais un visiteur ; un visiteur ne sait pas non plus ce qui est passé en modération',
     has_function_privilege('authenticated', 'public.contester_masquage(text)', 'execute')
     and not has_function_privilege('anon', 'public.contester_masquage(text)', 'execute')
     and not has_function_privilege('anon', 'public.commentaire_en_moderation(text)', 'execute')
     and has_function_privilege('anon', 'public.commentaire_masque(text)', 'execute')
     and has_function_privilege('anon', 'public.reponse_masquee(text)', 'execute')),
  (8, 'poser un masque, lire une cible : aucune porte directe, pas même service_role ; le pilote lit par moderation_lire',
     not has_function_privilege('service_role', 'public.moderation_poser_masque(text,text,text,text)', 'execute')
     and not has_function_privilege('service_role', 'public.moderation_cible(text,text)', 'execute')
     and not has_function_privilege('service_role', 'public.moderation_apercu(text,text)', 'execute')
     and has_function_privilege('service_role', 'public.moderation_lire(text,text)', 'execute')),
  (9, 'un client ne lit toujours pas la file ni les examens par contenus_masques',
     not has_table_privilege('anon', 'public.contenus_masques', 'select')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'insert')
     and not has_table_privilege('authenticated', 'public.contenus_masques', 'update')),
  (10, 'les fonctions qui écrivent sont SECURITY DEFINER à search_path vide',
     (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('moderation_conclure', 'moderation_prendre', 'moderation_poser_masque', 'moderation_trancher', 'moderation_avis',
                           'contester_masquage', 'moderation_mettre_en_file', 'moderation_signalement_en_file', 'commentaire_masque', 'commentaire_en_moderation',
                           'reponse_masquee', 'moderation_cible', 'moderation_signalements_de', 'moderation_relacher', 'moderation_etat', 'trg_reports_pretri',
                           'moderation_signalement_traite', 'moderation_compter', 'moderation_apercu', 'moderation_lire'))),
  (11, 'purge de la nuit planifiée (ou pg_cron absent)',
     to_regnamespace('cron') is null or exists (select 1 from cron.job where jobname = 'purge_moderation')),
  (12, 'toute chaîne non vide d''une incrustation ou d''un partage est lue (une lettre seule, un numéro, des lettres encadrées) ; ni un type, ni l''adresse d''un média, ni un identifiant de compte',
     public.moderation_textes_json('[{"type":"evenement","eid":"ev_1","titre":"Sortie de dimanche"},{"type":"text","text":"un mot posé sur l''image","color":"#aabbcc"},{"type":"filtre","f":"sepia","src":"https://x.test/a.png"},{"text":"2026-01-01 pas qu''une date"},{"text":"2026-01-01"},{"text":"M O R T"},{"media":"https://x.test/11111111-2222-3333-4444-555555555555/v.mp4","note":"vu chez 11111111-2222-3333-4444-555555555555"},{"text":"M"},{"text":"0612345678"},{"text":"🅼🅾🆁🆃"},{"text":"   "}]'::jsonb)
       = E'Sortie de dimanche\nun mot posé sur l''image\n2026-01-01 pas qu''une date\nM O R T\nvu chez [id]\nM\n0612345678\n🅼🅾🆁🆃'
     and public.moderation_textes_json(public.moderation_json('pas du json')) is null
     and public.moderation_date_reponse('srep_2026-12-23T20:11:02.123+00:00') = '2026-12-23 20:11:02.123+00'::timestamptz
     and public.moderation_date_reponse('srep_n''importe quoi') is null),
  (13, 'les deux lectures du fil (fil_compteurs, interactions_cibles) respectent le masque, ou n''existent pas ici',
     (to_regprocedure('public.fil_compteurs(text[])') is null or pg_get_functiondef('public.fil_compteurs(text[])'::regprocedure) like '%moderation_agent : masque%')
     and (to_regprocedure('public.interactions_cibles(text[],text[],integer)') is null or pg_get_functiondef('public.interactions_cibles(text[],text[],integer)'::regprocedure) like '%moderation_agent : masque%')),
  (14, 'un j''aime, un emoji, un GIF ne portent plus de texte libre (toute ligne neuve)',
     (select count(*) = 3 from pg_constraint c where c.conrelid = 'public.comment_interactions'::regclass and c.conname in ('ci_gif_est_une_adresse', 'ci_emoji_sans_texte', 'ci_jaime_sans_charge')))
) as v(n, controle, ok_bool);

alter table _verdict_moderation_agent add column verdict text;
update _verdict_moderation_agent set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_moderation_agent
union all
select 15, 'minuteur du passage (information, non bloquant)',
       case when to_regnamespace('cron') is not null and exists (select 1 from cron.job where jobname = 'moderation_passage') then 'OK' else 'absent — voir les avis ci-dessus' end
union all
select 16, 'les lignes ANCIENNES respectent aussi ces trois règles (information ; attendu OK en production)',
       case when (select bool_and(c.convalidated) from pg_constraint c where c.conrelid = 'public.comment_interactions'::regclass and c.conname in ('ci_gif_est_une_adresse', 'ci_emoji_sans_texte', 'ci_jaime_sans_charge'))
            then 'OK' else 'non — des lignes anciennes portent du texte sous un genre qui s''affiche' end
union all
select 17, 'l''agent (information)', (select case when r.actif then 'allumé, mode ' || r.mode else 'en pause' end from public.moderation_reglages r where r.id)
order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_moderation_agent where verdict like 'ECHEC%') then
    raise exception 'moderation_agent : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_moderation_agent where verdict like 'ECHEC%');
  end if;
end
$verdict$;

commit;
