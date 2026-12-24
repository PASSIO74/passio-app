# Veille de production et digest du matin

> Posés le 2026-09-18 (lot B de la conception « autonomie pendant les mois de test »).
> Deux workflows GitHub, deux scripts en lecture seule, deux fonctions pures testées par mutation.
> Ils ne corrigent rien : ils VOIENT ce que le silence cache et le disent une fois, par e-mail GitHub, avec le geste à faire.

## Pourquoi

La sentinelle autonome (`sentinelle-autonome.yml`) ne voit que ce qui lève une erreur JavaScript. Mesuré du 09-11 au 09-18 :

- le 09-17, 310 lignes de télémétrie et 0 compte identifié sur toute la journée (médiane des jours ouvrés : 2 081) — personne n'a rien dit ;
- 1 inscription sur 2 non confirmée le 09-16 ; la chaîne SMTP (Brevo, 300 e-mails/jour) n'a aucun témoin ;
- 8 runs rouges sur `main` en 10 jours, rattrapés uniquement parce que Benjamin était devant l'écran ;
- les crons GitHub sont servis 4 à 23 fois moins souvent qu'annoncé (cron 10 min ≈ 4 % des créneaux, horaire ≈ 25 %, 4 h ≈ 75 %), et GitHub les désactive après 60 jours sans commit, sans e-mail ;
- les jetons (`SENTINELLE_TOKEN` 90 j, `SUPABASE_ACCESS_TOKEN`, `NETLIFY_AUTH_TOKEN`) ne sont éprouvés qu'à l'usage.

Zéro ligne, et ça ressemble au calme. La veille regarde précisément là.

## `scripts/veille-production.mjs` — les huit signaux

Chaque signal rend `ok | warn | alert | unknown` et un texte fait de comptages (jamais un identifiant, jamais un e-mail : le dépôt est public). `unknown` = la mesure n'a pas pu être lue, et ça se voit ; ça ne passe jamais pour « ok ».

| Signal | Mesure | `warn` | `alert` |
|---|---|---|---|
| `flux` | lignes `telemetry_events` env=production hors canari et hors `meta.synthetic`, par heure Paris (SQL) ; canaris sur 2 h | ≥ 4 h actives consécutives à 0 (≥ 6 h le week-end) | ≥ 8 h ; ou journée ouvrée < 100 lignes alors que la médiane des jours ouvrés > 500 (jugée de 21 h à 08 h le lendemain) ; ou 0 canari en 2 h (« chaîne d'ingestion » : poste éteint ou Supabase refuse) |
| `inscriptions` | `auth.users` hors `%@passio-e2e.test` : créés/confirmés 24 h et 7 j, non confirmés > 24 h | ≥ 3 créés sur 7 j et moins de 50 % confirmés | ≥ 3 créés en 24 h et 0 confirmé |
| `erreurs` | `client_errors` + télémétrie `type=error` : dernière heure vs médiane horaire 7 j | ≥ 10, ≥ 5 × médiane, ≥ 2 appareils | — |
| `api` | télémétrie `type=api` dernière heure | ≥ 20 refus 401/403 hors `/auth/v1` sur ≥ 3 appareils | ≥ 5 réponses ≥ 500 sur ≥ 2 appareils |
| `deploiement` | `release.json` servi vs `main` (API GitHub) et dernier run `deploy.yml` sur main | — | dernier run main en échec ; ou main en avance sur le commit servi depuis > 90 min sans run en cours (« déploiement bloqué ») |
| `crons` | âge du dernier run terminé et `state` de sentinelle-autonome, sentinelle-distante, disponibilite, sauvegarde, moderation-alerte | > 8 / 12 / 6 / 30 / 30 h | > 24 / 36 / 24 / 54 / 54 h, ou workflow `disabled_*` |
| `base` | `GET /rest/v1/passions` avec la clé anon ; `pg_database_size` ; `cron.job` | > 6 Go ; purge `purge_telemetry` non planifiée | anon ≠ 200 ; > 7,5 Go (plan 8 Go) |
| `jetons` | `SENTINELLE_TOKEN` (en-tête `github-authentication-token-expiration` ; depuis le 2026-12-24, son droit d'écrire : le label `tableau` reposé à l'identique sur l'issue nº 504, 403/404 = alerte — la permission *Issues* seule, pas *Pull requests*), `SUPABASE_ACCESS_TOKEN` (`GET /v1/projects`), `NETLIFY_AUTH_TOKEN` (`GET /api/v1/user`) | GitHub < 14 j | < 3 j ou 401/403 sur l'un des trois ; tout autre statut (0 = réseau muet, 5xx, 429) = `unknown`, jamais « ok » |

Les heures de nuit (22 h–08 h Paris) ne comptent **jamais comme silence** : la nuit est vide, c'est la normale. Les heures actives mesurées sont 09 h–21 h. Mais une alerte du soir **tient toute la nuit** : la nuit, le silence jugé est celui qui termine la dernière plage active (09 h–20 h de la veille), et la « journée quasi vide » est jugée dès 21 h puis, avant 08 h, sur la journée de la veille. Sans cela, une issue ouverte à 21 h se refermait seule à 23 h (« plus rien en alerte ») et rien ne revenait le matin — et un cron servi toutes les 2 à 5 h manquait l'heure 21 un soir sur deux. L'issue se referme au premier passage actif du lendemain où le trafic est revenu (10 h : l'heure 09 h pleine). Le canari, lui, est jugé à toute heure (c'est une machine).

⚠️ **« 0 canari en 2 h » mesure l'ÉMETTEUR, et l'émetteur est le poste** (`sendCanary()`, `dashboard/server/observation.js`) : poste éteint = alerte permanente, alors que le runbook dit le poste facultatif. Décomposition de l'alerte, lectures qui tranchent et décision laissée ouverte : fiche « VEILLE #627 » de `docs/journal/telemetrie-pilotage-sentinelle.md` (2026-10-25).

Les seuils sont **calibrés sur la desserte réelle de GitHub**, qui reste le filet : un cron « toutes les 30 min » n'est servi que quelques fois par jour (« 2 à 5 h » d'écart mesuré en septembre ; le 23/12, sur ses 100 derniers passages planifiés : 2,8 par jour, écart médian 7,9 h, P95 17,5 h, pire 26,6 h).

**Depuis le 2026-12-24, la veille du pilotage (pg_cron, 5 min) relance ce passage dès que le dernier est terminé depuis 30 min** — 2 h s'il a cassé (runbook `cadence_veille`, `doitCadencerVeilleur` dans `supabase/functions/_shared/autonomie.js`). Tant que cette relance tourne, une alerte ou un retour au vert se voit en moins de 40 minutes environ (30 min après la fin du passage, plus le tour de veille suivant). Trois limites, dites telles quelles :
- **si la relance s'arrête** (jeton `PILOTAGE_GITHUB_TOKEN` expiré, GitHub qui refuse), la veille retombe au rythme du cron, **sans alarme dédiée** : l'écran du pilotage montre l'âge de sa dernière exécution (carte « Veille de production »), et le battement garde le dernier résultat (`gestes.cadenceVeille`) — un refus de GitHub s'y lit une ou deux fois (`refus_github_<code>`), puis `plafond` jusqu'à l'heure suivante : un `plafond` qui revient sans passage récent veut dire un refus, ou le plafond en base en panne ;
- **si la veille du pilotage elle-même s'arrête**, c'est le cron de GitHub — et lui seul — qui fait encore passer cette veille-ci : le chien de garde reste extérieur à ce qu'il surveille, et son délai reste celui du cron (des heures) ;
- **les seuils ne sont pas resserrés** : ils doivent rester vrais quand seul le cron passe. Ne pas resserrer sans mesurer.

### Lectures

- **API de gestion Supabase** (`POST https://api.supabase.com/v1/projects/<ref>/database/query`, jeton `SUPABASE_ACCESS_TOKEN`) : **SELECT seulement**. `estSelectSeul()` refuse toute autre forme avant l'envoi : ordre qui ne commence pas par `select`/`with` (`set role`, `lock table`, `show`, `values`…), mot DML/DDL, deux ordres séparés par `;` (contrôlé sur la chaîne brute), et tout commentaire `--` ou `/* */` (aucune requête du script n'en porte ; en retirer masquait un `;` que PostgreSQL exécute). Les requêtes du script y sont éprouvées au chargement. ADR-012 n'est pas contredit : rien n'est écrit depuis la CI.
- **Journaux de la passerelle** (`GET https://api.supabase.com/v1/projects/<ref>/analytics/endpoints/logs`, même jeton) : du SQL ClickHouse, **SELECT seulement** (la même garde `estSelectSeul()`), sur une fenêtre de **24 h au plus**, et des **agrégats** seulement — aucune ligne de journal ne sort (une ligne porte une adresse IP, un chemin, un agent). L'API répond 200 **avec un champ `error`** quand elle refuse la requête : `lireJournaux()` le lit, sinon une requête cassée vaudrait « aucune minute lente ». Aucun texte de la réponse ne sort, pas même par un message d'erreur. La lecture porte un délai de 45 s.
- **PostgREST** avec la clé **anon** (publique, lue dans `js/app-08-ui-modals-tour.js` par le workflow, jamais recopiée dans un fichier YAML).
- **API GitHub** avec `github.token` (runs, commits, état des workflows — d'où `actions: read` dans les permissions : sans elle, ces lectures répondent 403 et deux signaux seraient muets à chaque passage) et `SENTINELLE_TOKEN` (uniquement `GET /user`, pour lire sa date d'expiration).
- **`https://passio-app.netlify.app/release.json`** : le commit réellement servi.

Aucune lecture n'échoue en silence : une mesure en panne (ou absente) devient `unknown` avec son code HTTP — un cron dont la lecture a été refusée se lit « lecture en échec (HTTP 403 …) », un jeton non lu « non lisible (HTTP 0) » ; si **toutes** sont en panne (`tousInconnus()`), le script sort en code 2 et le workflow ouvre `[VEILLE MUETTE]`.

### Sortie

```
node scripts/veille-production.mjs          # lisible
node scripts/veille-production.mjs --json   # { signaux, alerte, titre, corps, resume }
```

Codes de sortie : `0` rien en alerte, `3` au moins une alerte, autre = panne du lecteur (le workflow échoue, donc se voit).

## `.github/workflows/veille-production.yml`

- `cron: */30 * * * *` (servi quelques fois par jour en pratique ; depuis le 2026-12-24 la veille du pilotage relance le passage toutes les 30 min par `workflow_dispatch`), `workflow_dispatch`, et `pull_request` sur ses propres chemins (verrous unitaires seulement, aucune lecture).
- ≥ 1 `alert` → **une** issue `[VEILLE] N alerte(s) : …`, label `veille`, créée avec `github.token` (elle ne déclenche rien), **jamais `claude`**. Mise à jour (titre + corps) à chaque passage tant que l'alerte dure ; refermée d'elle-même quand tout est `ok`/`warn`.
- Les `warn` seuls n'ouvrent pas d'issue : ils sont dans le résumé du run et dans le tableau `[TABLEAU] Veille de production` que lit le centre de pilotage. Une exception : la copie de test, qui a SA note (dernière section).
- Le corps de l'issue commence par **« Ce que tu fais »** : un geste par signal en alerte (le tableau du runbook les reprend).
- `if: failure()` → issue `[VEILLE MUETTE]`, label `veille-muette` **seul**, refermée au prochain verdict rendu. Une veille qui ne parle plus ressemble à une production saine : c'est la panne qu'elle existe pour voir, elle ne peut pas se l'autoriser.
- Permissions : `contents: read`, `issues: write`, `actions: read` (lecture des runs et de l'état des workflows). Aucun secret n'est imprimé ; la clé anon est masquée (`::add-mask::`).

⚠️ Les issues muettes ne portent **pas** le label `disponibilite` : `disponibilite.yml` referme « la première issue ouverte portant ce label » dès que le site répond, avec un commentaire hors sujet — une `[VEILLE MUETTE]` aurait été refermée sous 2 à 5 h puis rouverte au run muet suivant (un e-mail à chaque fois). Le digest connaît `veille-muette` et `digest-muet` (`LABELS_HUMAINS`) et porte le geste (run lié, jeton). Le lot A doit faire de même pour `[SENTINELLE MUETTE]`. Une correction côté `disponibilite.yml` (filtrer par titre `[DISPONIBILITÉ]`) reste souhaitable dans un lot qui touche ce fichier critique.

## `scripts/digest.mjs` — ce qui t'attend, ce que les machines ont fait

`composerDigest(donnees, now)` (pure) écrit une issue Markdown en trois parties.

**Ce qui t'attend** — chaque ligne porte le geste et le lien :

1. PR ouvertes, non brouillon, dont un fichier touche le **périmètre critique de `deploy.yml`** (`.github/*`, `migrations/*`, `dashboard/server/{auth,config,repair,sentinel}.js`, `scripts/run_migrations.js`, `scripts/sauvegarde-donnees.js`) sans review de PASSIO74 **sur le SHA de tête** contenant « Contre-revue technique indépendante » → `gh pr review <n> --comment --body "Contre-revue technique indépendante — <ce que tu as vérifié>"`.
2. Issues ouvertes labels `humain`, `recidive`, `moderation`, `disponibilite`, `veille`, `veille-muette`, `digest-muet`, `copie-test`, ou titre `[SENTINELLE DISTANTE]`.
3. Issues `sentinelle` ouvertes depuis > 6 h sans label humain (enquête perdue ou bloquée).
4. PR `claude/issue-*` ouvertes depuis > 2 h sans fusion.
5. Résidus du registre (`.passio/residus/registre-residus.json`, évalués par `scripts/lib/registre-residus.js` comme `audit-registre-residus.js --json`) dont l'échéance (« échéance », « au plus tard le », « visé avant le ») est à moins de 7 jours ou dépassée.

**Ce que les machines ont fait depuis le dernier digest** : enquêtes sentinelle fermées et PR de réparation fusionnées, runs sauvegarde / disponibilité / veille (succès, échecs), déploiements main. Des runs que l'API a refusés s'écrivent « non lus (HTTP n …) », jamais « 0 run ».

**Usage** : inscriptions 24 h / 7 j (créées, confirmées), appareils actifs 7 j, erreurs client 24 h — via `mesurerUsage()` de `veille-production.mjs`.

Règle d'émission : issue `[DIGEST] <date> — N à faire` (label `digest`, jamais `claude`) **si N > 0 ou si c'est lundi** ; le digest précédent est refermé. Un jour de semaine sans rien à faire : seulement le résumé du run — aucun e-mail pour dire « rien ».

Les titres de PR et d'issues sont neutralisés (`propre()` : une ligne, bornée, sans balise, bloc de code ni image Markdown, `@` et `#` remplacés pour ne notifier personne ni écrire dans la chronologie d'une autre issue) : ce sont des textes de tiers qui finissent dans une issue publique.

## `.github/workflows/digest.yml`

`cron: 30 6 * * *` (08:30 Paris demandé à l'heure d'été, 07:30 à l'heure d'hiver ; servi entre 08:30 et ~13 h), `workflow_dispatch`, `pull_request` sur ses chemins. Permissions `contents: read`, `issues: write`, `actions: read`. `if: failure()` → `[DIGEST MUET]` (label `digest-muet` seul), refermée au prochain digest composé.

## Verrous

- `tests/unit/veille-production.test.mjs` : 19 verrous, fixtures tirées des mesures réelles (profil horaire, silence du 09-17, comptages d'inscriptions). 33 mutations éprouvées rouges (seuils et leurs bords, garde de nuit rétablie, journée de la veille, week-end, ancre `select|with`, commentaires SQL, mesure absente, jeton non lu, cron refusé…).
- `tests/unit/digest.test.mjs` : 14 verrous, fixtures tirées de l'historique GitHub (#479, #281, #327, #305, RES-13/14). 19 mutations éprouvées rouges (périmètre critique, SHA de tête, brouillon, lundi, horizon des résidus, titre hostile, issues fermées hors « à faire », labels muets, runs non lus…).
- Les deux sont dans la chaîne `npm run verif` (racine), donc joués par la CI, et par les workflows eux-mêmes sur toute PR qui les touche.

## Ce que ces deux canaux ne font PAS

- Ils n'écrivent rien en base, ne poussent rien, ne fusionnent rien, ne posent jamais le label `claude`.
- Ils ne remplacent pas la sentinelle (erreurs JavaScript → correctif) ni la sonde de disponibilité (site injoignable → `[DISPONIBILITÉ]`).
- La veille ne se surveille pas elle-même : le Centre de pilotage (lot D) lit l'âge de son dernier run.
- Aucun seuil sous 4 h n'a de sens ici : un cron GitHub n'est servi que toutes les quelques heures, et la relance par le pilotage (30 min, depuis le 2026-12-24) peut s'arrêter — les seuils doivent tenir sans elle. Les règles sub-horaires vivent dans le pilotage.

## Retour arrière

Supprimer les deux workflows retire entièrement ces canaux ; les scripts et leurs tests peuvent rester (aucune dépendance ailleurs, sauf `mesurerUsage` importé par le digest).

## Neuvième signal : le battement de la veille du pilotage (2026-11-06)

La veille Supabase (pg_cron, 5 min) écrit à la fin de chaque passage utile un battement (`analytics_events`, `pilotage_battement`) qui dit ce qu'elle a lu et décidé. Ce lecteur-ci, chez GitHub, en est le **chien de garde extérieur** : battement périmé (> 35 min) = ALERTE « le téléphone ne sonnera plus », avec le geste (job `pilotage_veille`, journaux de la fonction) ; absent ou incomplet = ATTENTION. Même règle que l'écran : `resumerBattement` (`supabase/functions/_shared/battement.js`).

## Treizième signal : la copie de test (2026-12-22)

`copie` compare la structure du staging à celle de la production (`mesurerCopie`, `scripts/lib/parite-schema.mjs` : deux SELECT par projet, des noms et des empreintes, jamais une définition). Les suites à comptes réels tournent sur cette copie : décrochée, leur vert ne prouve plus rien.

| État | Quand | Ce qui se passe |
|---|---|---|
| `ok` | même structure, ou écart qu'une migration de moins de trois jours explique (dans un journal, pas encore dans l'autre) | la note éventuelle se referme |
| `warn` | la production a une migration d'avance depuis plus de trois jours, ou aucun journal n'explique l'écart | UNE note `[COPIE DE TEST]`, label `copie-test`, réécrite à chaque passage |
| `unknown` | une base ou un journal non lu | rien ne s'ouvre, rien ne se referme |

- Une migration qui ne touche qu'à des **lignes** (une purge, un message, un lot de passions) ne date pas un écart : `porteStructure` lit son fichier dans `migrations/`. Fichier introuvable : elle compte.
- **La note est publique** : ce qui manque ou diffère est nommé (c'est déjà dans `migrations/`), ce que la seule copie porte est compté sans être nommé.
- **Jamais `alert`, jamais dans une `[VEILLE]`** : « Régler » en confierait le corps à un agent, et la structure d'une base ne se change que depuis le poste (ADR-012). Même traitement que le scan de sécurité (`HORS_ISSUE`).
- **Sur le téléphone** : « La copie de test a pris du retard », avec le geste (double-cliquer `Remettre-copie-de-test` sur le PC) et un lien vers la note. La ligne ne colore pas le voyant et vient après le filet : elle ne prive pas un voyant orange de son bouton.
- **Le geste** : `docs/STAGING.md`, « La tenir au niveau de la production ».

## Quatorzième signal : le robot visiteur (2026-12-23)

`visiteur` lit les passages de `.github/workflows/robot-visiteur.yml` (planifiés et lancés à la main, sur `main`) : le parcours d'un visiteur **sans compte**, rejoué dans un vrai navigateur contre le site servi par `scripts/robot-visiteur.mjs` — le fil, une publication, un profil, la porte du compte et son formulaire, Rencontrer, la barre du bas, chaque geste deux fois. Lecture seule : ni compte, ni saisie, ni écriture (les envois de télémétrie et de remontée d'erreurs de la page sont retenus dans la page).

| État | Quand | Ce qui se passe |
|---|---|---|
| `ok` | dernier passage réussi il y a moins de 9 h | rien |
| `alert` | une étape du **parcours** a échoué au dernier passage (dès le premier : le robot rejoue déjà deux fois, à trois minutes d'écart) — ou à un passage plus ancien de la même série d'échecs, si les suivants ont cassé avant de jouer | `[VEILLE]` qui NOMME l'étape — deux au plus, dans l'ordre du parcours —, « Régler » |
| `warn` → `alert` | le robot casse **avant** le parcours (installation, navigateur) : attention, alerte au 3ᵉ passage de suite | `[VEILLE]` avec le geste du robot, pas celui du site |
| `alert` | un passage a échoué et ses étapes sont **illisibles** (GitHub n'a pas répondu) : on ne sait pas ce qui a cassé, donc ce n'est pas calme | `[VEILLE]` « étapes illisibles » — sans cela, une `[VEILLE]` ouverte se refermait sur un 502 |
| `warn` → `alert` | aucun passage réussi depuis 9 h, puis 24 h ; workflow désactivé : alerte | idem |
| `unknown` | passages illisibles, ou aucun passage terminé | rien ne s'ouvre ; comme pour tout signal de cette veille, une `[VEILLE]` ouverte se referme si plus rien d'autre n'est en alerte |

- **Ce qui entre dans l'issue est un libellé de la liste fermée** (`scripts/lib/robot-visiteur-etapes.mjs`). Le workflow porte une étape GitHub par étape du parcours ; la veille lit le NOM des étapes en échec du dernier passage cassé (`GET …/runs/{id}/jobs`, seulement dans ce cas) et ne garde que ceux de la liste. Si ce passage a cassé AVANT de jouer (installation, navigateur), elle remonte la série d'échecs — trois lectures au plus — jusqu'au passage qui nomme une étape, et l'écrit (« étapes relevées au passage du … ») : une panne du runner ne dit pas que le site est réparé. Une de ces lectures échoue : alerte « étapes illisibles ». Le détail (message d'erreur, chemin d'une lecture) reste dans le journal du passage, assaini : il vient d'une page publique.
- **Le robot prévient lui-même** : quand le parcours casse, son second job lance un passage de cette veille (`workflow_dispatch` avec le jeton du run, `actions: write` seul) — l'alerte n'attend pas le prochain cron.
- **Effacer l'alerte** : corrigé et en ligne, « Run workflow » sur `main` ; un passage réussi (planifié ou manuel) remet le signal à `ok` — c'est la SEULE chose qui l'efface.
- **Ce qui fait échouer une étape** : une erreur de code dans la page, une lecture en 5xx ou REFUSÉE par la base (401 ou 403 sur `/rest/v1/` ; 400 et 404 — une fonction ou une colonne que la base n'a pas encore — ne sont qu'une note : le client part en ligne avant la migration), un geste sans effet, un élément absent, un fil sans une seule vraie publication (`--exiger-publications`), une page figée, une tentative qui dépasse quatre minutes avant sa dernière étape. Seules les demandes du CODE de l'application sont écoutées (`fetch`, `xhr`) : l'adresse d'une image vient d'un membre.
- **Reproduire** : `node scripts/robot-visiteur.mjs --url https://passio-app.netlify.app --sortie /tmp/robot.json --exiger-publications`, ou contre `npm run serve` (sans `--exiger-publications` : la base locale est vide). Fiche : `docs/journal/telemetrie-pilotage-sentinelle.md`, « 🤖 LE ROBOT VISITEUR ».

## Quinzième signal : la lenteur de la base (2026-12-23)

`lenteur` compte les **minutes lentes** de la base sur 24 h, dans le journal de la passerelle : une minute où **trois réponses au moins** ont mis **3 s ou plus**, sur les chemins que sert la base (`/rest/v1/`, `/auth/v1/`). C'est une durée mesurée côté serveur. Pas la télémétrie : un appareil écrit ce qu'il veut dans `telemetry_events`, et la mauvaise connexion d'un seul téléphone y ressemble à une base lente.

| État | Quand | Ce qui se passe |
|---|---|---|
| `ok` | aucune minute lente en 24 h, journal lu, durées comprises | rien |
| `warn` | 1 à 9 minutes lentes | ligne du `[TABLEAU]` : le nombre, la pire réponse, l'heure de la dernière, et où regarder |
| `alert` | 10 minutes lentes ou plus | `[VEILLE]`, « Régler » — un geste HUMAIN : la machine d'abord, et l'agent ne change aucun code |
| `alert` tenue | une `[VEILLE]` nomme déjà `lenteur`, et il reste 5 minutes lentes ou plus — ou le journal est illisible | la même issue reste ouverte ; son texte dit « alerte tenue » et pourquoi |
| `unknown` | journal presque vide (moins de 100 requêtes en 24 h), durée lue sur moins de la moitié de ses lignes, muet depuis plus de 2 h, requête refusée, réponse illisible — et aucune alerte ouverte | rien ne s'ouvre ; jamais « ok » |

- **Pourquoi ces seuils** : mesuré à la passerelle du 17 au 23/12, sur la plus petite machine de Supabase — 18 minutes lentes le 17 (huit d'affilée à partir de 16:51 UTC, des réponses jusqu'à 99 s), 3 le 18, 6 le 19, 7 le 20, 3 le 21, 10 du 22 à 12:45 au 23 à 12:45. Estimation, la fenêtre du signal glissant sur 24 h : une attention chaque jour, une alerte le 17 et quelques heures le 23 au matin. Personne n'a été prévenu.
- **Pourquoi l'alerte tient** : le workflow referme la `[VEILLE]` dès que plus rien n'est en alerte. Sans tenue, la fenêtre qui glisse de 10 à 9 la refermait et la minute lente suivante en ouvrait une neuve ; et une lecture du journal refusée — plausible justement pendant une panne — refermait une alerte toujours vraie. L'état « déjà ouverte » se lit sur l'issue elle-même (label `veille`, écrite par le workflow, titre de la forme exacte) : c'est la seule mémoire de la veille. L'alerte tombe sur une lecture aboutie sous 5 minutes lentes — ou quand GitHub ne répond pas à la lecture de l'issue : rien n'est tenu sur une supposition, et le signal retombe à ce que dit le journal. Journal durablement illisible : elle tient sans limite, jusqu'à ce qu'il soit relu ou que l'issue soit fermée à la main (elle n'est alors plus lue comme ouverte).
- **Ce que l'alerte demande** : un geste humain. La machine d'abord — Supabase > Reports > Database à l'heure de la dernière minute lente (mémoire, échange, processeur, disque). Mémoire ou échange saturés : c'est la taille de la machine, une décision de Benjamin, pas une PR. Un agent à qui « Régler » confie l'issue n'a pas accès à Supabase : le geste lui dit de ne changer aucun code, d'écrire ce que le dépôt permet d'établir, et de s'arrêter. Pas de diagnostic lourd sur la production pendant un épisode (les conseils et la page « performance des requêtes » coûtent chacun une requête de 12 à 13 s).
- **Ce que le signal ne voit pas** : une lenteur de moins de trois réponses dans la minute (une nuit sans trafic), les fonctions Edge et le stockage (un envoi de média long n'est pas une base lente), et la CAUSE — il dit que la base a calé, pas pourquoi. La mémoire de la machine n'est pas lue : son point d'accès demande la clé de service, que cette veille ne porte jamais.
- **Ce que les contrôles d'une PR ne font pas** : le verdict ne tourne pas sur `pull_request` (les verrous unitaires seulement). Le premier appel réel à l'API des journaux se fait par un « Run workflow » sur la branche, ou après fusion : la ligne `lenteur` du `[TABLEAU]` ne doit pas être `[?]`. ⚠️ Un « Run workflow » sur une branche n'est pas un essai à blanc : il réécrit le `[TABLEAU]`, peut ouvrir une `[VEILLE]` (avec son e-mail), réécrire celle qui est ouverte ou refermer les issues de veille. Compter d'abord les minutes lentes de la fenêtre en cours, et vérifier qu'aucune `[VEILLE]` n'est ouverte.
- **Reproduire la mesure** : la requête ÉVALUÉE (`node -e 'import("./scripts/veille-production.mjs").then((v) => console.log(v.JOURNAUX.lenteur))'` — le source porte les seuils en `${…}`) se colle dans l'explorateur de journaux de Supabase, ou dans l'outil `query_logs` du connecteur, sur une fenêtre de 24 h. Fiche : `docs/journal/telemetrie-pilotage-sentinelle.md`, « 🐢 LA LENTEUR DE LA BASE ».
