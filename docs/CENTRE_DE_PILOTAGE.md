# CENTRE_DE_PILOTAGE

> Extrait de `CLAUDE.md` le 2026-09-02 pour alléger le contexte rechargé à chaque
> session. Cette page est la référence de DÉTAIL ; `CLAUDE.md` n'en garde que
> l'invariant actionnable et un pointeur vers ici. Rien n'a été retiré : le contenu
> ci-dessous est celui d'origine, à l'octet près.

## ⭐ Le centre de pilotage, c'est `/pilotage/` (refait le 2026-11-04)

**Une seule adresse : https://passio-app.netlify.app/pilotage/** — téléphone ou ordinateur, PC
éteint compris ; l'icône « Centre de pilotage » du Bureau y mène directement. Page : `pilotage/`
(copiée telle quelle dans `dist/` par `scripts/build.js`) ; données et gestes : Edge Function
`supabase/functions/pilotage` (porte : compte de l'éditeur seulement) ; logique pure :
`supabase/functions/_shared/pilotage.js`.

- **Un seul écran, les deux besoins de Benjamin, sans barre d'onglets.** D'abord **ce qu'il y a à
  régler** : le voyant (vert / orange / rouge), puis une ligne par problème, construite par
  `aFaire()` côté serveur (trois d'un coup, pour garder la croissance à l'écran). Puis **le nombre
  d'utilisateurs** : le total, sa marche depuis le premier compte (`croissanceInscrits`), l'évolution
  de la semaine, qui est là maintenant, et les 3 derniers arrivés par leur nom. Toucher le nombre
  ouvre TOUS les utilisateurs par leur nom, 100 par page, lus à la demande (action `inscrits`) — le
  nom choisi dans l'app, `profiles.username`, à défaut celui du compte (ci-dessous), jamais l'e-mail.
- **Le nom, pas « Membre en vérification » (2026-12-19).** Un membre qui n'a pas déclaré son prénom et
  son nom reste masqué dans l'app ; dans les listes du pilotage, il paraît sous le nom de son compte
  (Google ou inscription), à défaut sous son ancien pseudo (`pseudos_masques`, lu par `service_role`).
  Jamais l'e-mail. Rien n'est écrit en base. Logique : `demasquerProfils` ; lecture : `demasquer`.
- **Toucher une personne ouvre son profil dans l'app (2026-12-19).** Dans les quatre listes, la ligne est
  un lien `/#user-<uuid>` (routeur `_ouvrirLienPartage`, app-06), ouvert dans un autre onglet (sur Android : dans l'app `fr.passio.app`, par `intent://`, repli sur le site). La fonction
  rend donc `uid`, `null` sans ligne `profiles` : la ligne reste alors du texte, comme « Sans compte ».
- **À côté, les connectés du jour (2026-11-26).** Les comptes venus depuis minuit, heure de Paris
  (`debutJourParis`), remis à zéro chaque nuit. Toucher le nombre ouvre la liste par nom, le dernier
  venu d'abord avec son heure (action `connectes`, lue à la demande). « Venu » = un passage
  d'ouverture ou de présence en télémétrie (`session/start`, `lifecycle/visible` ou
  `lifecycle/heartbeat` — le battement compte, car à une ouverture à froid `session/start` part
  souvent avant que la session soit restaurée, sans identité), `auth_uid` posé par le
  serveur, trafic robot/émulation/équipe écarté) OU une connexion (`last_sign_in_at`) : la connexion
  seule ne suffirait pas, une app installée garde sa session des semaines. Mêmes exclusions que le
  total (`compteCree`) ; aucune migration. Limites : un appareil qui a coupé la télémétrie
  (`?telemetry=0`) n'est vu que s'il se reconnecte ; au-delà de 20 000 passages dans la journée le
  nombre est une borne basse et le dit (« + »). Logique : `connectesDuJour`, `nommerConnectes`.
- **Puis les ouvertures du jour (2026-11-27), 3ᵉ nombre.** TOUTE ouverture de l'app depuis minuit
  (heure de Paris), avec ou sans compte : des APPAREILS distincts (`device_id`) vus en `session/start`,
  `lifecycle/visible` ou `lifecycle/heartbeat`. Le public seulement : un appareil marqué
  robot/émulation/équipe une fois l'est pour la journée ; un appareil qui porte un compte de test ou
  l'éditeur sort (`compteCree`). Toucher le nombre ouvre la liste (action `ouvertures`, à la demande) :
  le NOM du compte (`auth_uid`, posé par le serveur) ou « Sans compte », l'heure, le nombre
  d'ouvertures (start + visible ; le battement n'en est pas une), l'appareil et la source d'arrivée
  de la première ouverture (`meta.src`, relue comme hostile). Jamais l'identifiant d'appareil.
  Limite : la télémétrie coupée (`?telemetry=0`) n'est pas vue. Logique : `ouverturesDuJour`,
  `resumerOuvertures`, `nommerOuvertures`.
- **Un problème, un bouton « Régler ».** Le serveur décide de ce que fait le bouton (`gestes[]`,
  `principal`) et le dit en une ligne (`quoi`) : Claude prépare le correctif, mettre en ligne, remettre
  la version d'avant, ouvrir la page du forfait… Aucun problème sans issue (banc ㊴). Une décision
  qu'aucune machine ne prend (un signalement) garde ses deux gestes sous les yeux. Le reste (la
  référence technique, refuser, voir sur GitHub) se déplie en touchant le texte.
- **Aucune confirmation : 5 s pour annuler.** Le toucher arme le geste, le bouton affiche « Annuler
  (5) », le geste part seul (`armer`) ; quitter la page le fait partir tout de suite. **« Tout régler »**
  enchaîne ce qui répare (`tout: true`) : jamais le retour arrière ni la modération.
- **Ce qui n'est pas un problème a quitté l'accueil** : une PR n'est un « correctif » que sur une
  branche de la chaîne de réparation, dans CE dépôt (`resumerPr`) ; les chantiers des autres sessions
  sont « pour info », dans le détail, comme ce qu'une machine porte déjà. Une erreur que la Sentinelle
  a vue passer sans rien ouvrir n'attend plus personne.
- **Le reste est rangé derrière trois lignes** : *D'où viennent les gens* (sources, bouche-à-oreille,
  actifs, rétention, utilisateurs mois par mois), *Tout le détail technique* (chiffres clés, site,
  erreurs, activation et entonnoir, machines, capacité, coût, « ce qui s'est passé »), *Réglages*
  (protection automatique, retour arrière, alertes, installation). Le bouton retour du téléphone y
  fonctionne.
- **Une source illisible n'est pas une source calme.** Mesuré le 2026-10-22 : le voyant mémorisé
  par la veille a basculé 14 fois d'orange à vert en deux heures alors que l'enquête de veille
  #627 restait ouverte — chaque « vert » était une lecture GitHub ratée (`github: null` = aucune
  issue). Désormais la **veille** ne fait jamais baisser le voyant sur une lecture incomplète
  (`tenirVerdict` — sinon un rouge sonne « Problème résolu » puis « Problème » à chaque lecture
  ratée) et l'**écran** n'affiche jamais de vert sans avoir tout lu (`verdictAffiche` : « non lu :
  GitHub… », raison HTTP dans `erreursLecture`).
- **Données périmées dites** : au-delà de 3 min sans lecture réussie, la page grise le voyant et
  l'écrit. Une fonction pas encore à jour (pas de liste `aFaire`) affiche « Liste indisponible »,
  jamais « Rien à régler ».
- **Le Pilot mobile du PC (`dashboard/public/mobile.html`) est retiré** : il exigeait le PC allumé
  et le même Wi-Fi. `dashboard/` reste l'atelier technique du poste (télémétrie détaillée, Sentinelle
  locale, réparations, Command Center), lancé par `Lancer-Pilotage.cmd`.

Verrous : `tests/unit/pilotage.test.mjs` (㉓ à ㉛, ㊴ à ㊽), `tests/e2e/pilotage-nuage.spec.js` (dont
la liste construite par la VRAIE fonction), `dashboard/test/mobile-pilot.test.js`. Fiche du lot :
`docs/journal/telemetrie-pilotage-sentinelle.md`.

## Centre de pilotage (télémétrie + dashboard `dashboard/`, 2026-08-05)

App INDÉPENDANTE de supervision/test temps réel, dans `dashboard/` (Node/Express + SPA vanilla, sans bundler, thème violet). Elle NE fait PAS partie du build/déploiement Passio (Netlify ignore ce dossier). Pipeline : `js/telemetry.js` (chargé dans `<head>` après platform.js) → table Supabase **`telemetry_events`** (migration `migration_telemetry.sql`, **appliquée en prod le 2026-08-05** ; ⚠️ **RETIRÉE de la publication realtime le 2026-09-20** — elle portait 91 % de ce que la base émettait pour UN seul abonné, ce backend : l'ingestion se fait désormais par **lecture incrémentale toutes les 5 s**, chemin NOMINAL et non secours, cf. `migrations/migration_realtime_telemetry_2026-09-20.sql` ; RLS insert-own + AUCUN select) → backend dashboard (clé **service_role** dans `dashboard/.env`, RLS bypassée, lecture SEULE côté serveur) → flux SSE → dashboard. **Activation** : depuis le 2026-08-05, ACTIVE par défaut en prod (suivi continu de la beta) avec **opt-out** — `?telemetry=0` (ou `PassioTelemetry.setEnabled(false)`) désactive durablement (`localStorage.passio_telemetry="0"`), `?telemetry=1` force la capture complète, localhost toujours actif. Curseur d'échantillonnage stable par appareil `window.PASSIO_TELEMETRY_SAMPLE` (1 = tous) ; `window.PASSIO_TELEMETRY_DEFAULT_ON=false` = repli opt-in strict. Données minimisées (aucun PII). `js/telemetry.js` masque le PII — **tout nouveau champ envoyé doit passer par ce filtre**. ⚠️ Rectifié le 2026-08-15 : `meta` est filtré par une liste **NOIRE** de noms de clés (`DENY_KEY`), pas par une liste blanche comme affirmé ici jusqu'alors. C'est délibéré (une liste blanche ferait disparaître en silence toute clé nouvelle), mais ça déplace la garantie : la sécurité vient de ce que `scrubMeta` ACCEPTE — uniquement des primitives (objets et tableaux jetés), passées par `redactString`, tronquées à 160 caractères, 30 clés au plus. Vérifié en prod sur 20 205 événements : 22 clés distinctes, toutes techniques, zéro e-mail/JWT/base64. ⚠️ `correlation_id` est une colonne À PART, hors de `meta` : elle n'était donc couverte par aucun filtre alors que `captureLinkOpen` y recopie le `?plk=` de l'URL — sanitisée depuis, et le marqueur non conforme est rejeté à l'entrée. Instrumentation automatique : navigation (wrap de `goTo`), clics (délégation), fetch (timing API endpoint sans query), erreurs. Marqueurs sémantiques ajoutés (guardés `window.tel && tel.action(...)`) dans `supaPublishPostWithRetry`, `likePost`, `submitComment`, `sendMessageToSupabase`, `toggleJoinEvent`. ⚠️ `telemetry.js` est un IIFE `"use strict"` : il n'expose que `window.PassioTelemetry`/`window.tel` (aucun global top-level → `audit:globals` reste vert). Lancer le dashboard : `cd dashboard && npm install && cp .env.example .env` (renseigner `SUPABASE_SERVICE_ROLE_KEY`) `&& npm start` → http://localhost:4610. Tests backend : `cd dashboard && npm test` (77 verts). Mutations git du dashboard : désactivées en prod, jamais de push, branche dédiée + confirmation, tout audité. Doc : `dashboard/README.md`, `dashboard/docs/SECURITE.md`, `dashboard/docs/INTEGRATION_CLAUDE_CODE.md`.

### Traçage bout-en-bout & intégrité (2026-08-12/14)

**Traçage** (`dashboard/server/traces.js`, onglet « Traçage des actions ») : suit une action du clic au **résultat métier réel** via un `correlation_id`. API client `tel.flowStart(action, meta)` → cid, `tel.step(cid, key, status)`, `tel.flowEnd(cid, status)` ; le hook fetch tague **automatiquement** l'étape réseau du flow actif (fenêtre 4 s). Chaque action a un **contrat de résultat** (`CONTRACTS`) : soit « write = confirmation » (like/comment/cint/RSVP — l'écriture REST EST le résultat), soit une confirmation **explicite** (message, publication — plusieurs requêtes en jeu, l'auto-tag serait trompeur → step `saved` émis par le code). Verdicts : succès / partiel / échec / **clic mort** / non confirmé / en cours / lent + doublons. ⚠️ La livraison cross-device est **informative** et n'altère JAMAIS le verdict (sinon tout test mono-appareil produirait de faux « partiels »). Pour instrumenter une action : la wrapper avec `flowStart`, elle apparaît seule (contrat `_default` sinon). Couverture + dette : `/api/coverage`.

**Intégrité** (`dashboard/server/reconcile.js`, onglet « Intégrité des données », capacité `db`) : 9 règles d'anti-jointure/invariants (orphelins, base64 en base, bobines sans média…) en **lecture seule**, ancrées sur le schéma RÉEL de prod. Deux filtres indispensables, sans lesquels le tableau de bord crie au loup : ① les références au **contenu de démo** (`p1`, `u_lea`, `e1`, `reel_seed_*`, `me` — local, jamais en base) sont isolées, pas comptées en anomalie (133 fausses → 12 réelles) ; ② une anomalie **datée sans récidive sur 7 j** est rétrogradée en « résidu » (défaut déjà corrigé, seul le nettoyage reste utile). Une règle non vérifiable est remontée « non vérifiée », jamais « conforme ». Cache serveur 30 s (`?force=1` pour outrepasser). ⚠️ L'intégrité expose des identifiants de base : **toute route qui l'embarque doit vérifier la capacité `db`** (`/api/diagnose` a fuité une fois par cette bande).

**Diagnostic global** : bouton « Diagnostiquer toute la plateforme » → `/api/diagnose` assemble santé, chaînes cassées dédupliquées, livraison, intégrité, bugs et dette en un prompt Claude Code actionnable.

**Sentinelle — débogage automatique permanent** (`dashboard/server/sentinel.js`, onglet « Sentinelle », 2026-08-16) : le pilotage se débogue seul. Elle s'abonne au flux d'alertes (`onAlert` dans `alerts.js`), retient les niveaux `critical`/`high`, construit le contexte (trace bout-en-bout, bug groupé, ou signal brut), appelle Claude Code et publie le diagnostic en SSE (`sentinel`) → toast + cloche + page. Zéro geste humain. **Elle ne corrige RIEN** : analyse en lecture seule, correctif proposé jamais appliqué. Quatre garde-fous non négociables : ① **sandbox fail-closed** (`claudecli.js`, verrouillée par test via `buildCliArgs`) — le CLI enfant n'a qu'une **liste blanche** `--tools` (`Read,Grep,Glob` en approfondi, un outil inerte en rapide) + `--safe-mode` + `--strict-mcp-config` + env filtré des secrets. ⚠️ L'ancienne **liste noire** `--disallowedTools` laissait passer `PowerShell` (elle interdisait « Bash ») **et tout le MCP Supabase, `execute_sql` compris**, avec `defaultMode: bypassPermissions` — mesuré en interrogeant le vrai CLI le 2026-08-16. Ne JAMAIS revenir à une liste noire ; et `--tools ""` ouvre la liste COMPLÈTE au lieu de la vider. ⚠️ **Le `cwd` n'est PAS une frontière de fichiers** : avec `Read,Grep,Glob` et cwd=dépôt, un chemin absolu hors dépôt est refusé mais `../../AppData/…` est lu (mesuré ; `--settings` n'a pas permis de confiner) → **l'analyse approfondie automatique est DÉSACTIVÉE par défaut** (`DASH_SENTINEL_DEEP=true` pour l'activer) ; le bouton humain « Analyse approfondie » reste inchangé ; ② **injection** — `sanitizeObserved` + bloc « DONNÉES OBSERVÉES » (hygiène de prompt, PAS une frontière), et le mode approfondi est réservé aux contextes **calculés côté serveur** (trace/bug), jamais au texte libre client ; ③ **budget** — dédup par cause **+ révision du dépôt** (cooldown 6 h persisté), 1 analyse à la fois, 8/h dont 3 approfondies, espacement 90 s, arriéré de démarrage jamais rejoué, `taskkill /T` au dépassement de délai ; ④ **diffusion** — `/api/sentinel*` exige la capacité `claude` (un diagnostic contient du code du dépôt). ⚠️ **Angle mort structurel** : elle ne voit que ce qui déclenche une alerte — « aucun diagnostic » ne veut jamais dire « tout va bien » (panne silencieuse, télémétrie interrompue).

**Réparation automatique** (`dashboard/server/repair.js`, 2026-08-16) : sur verdict « défaut réel » seulement, elle écrit le correctif, l'applique dans un **worktree git isolé** (`git worktree add` + jonction `node_modules`) et le vérifie (syntaxe → `audit:globals`/`handlers` → e2e). Vert = branche `sentinelle/<date>-<id>` committée qui attend un clic « Fusionner » ; rouge = branche **supprimée** + motif. ⚠️ Invariants : ① **jamais le dossier de travail** — un checkout dans le dépôt principal changerait de branche sous les pieds de Benjamin (incident du 2026-07-21) ; refus si des fichiers **suivis** sont modifiés (`git status --untracked-files=no`, les non suivis ne bloquent pas) ; ② **le serveur fournit les fichiers au modèle**, jamais l'inverse (le CLI reste sans outils) ; ③ liste **blanche** de chemins `js/*.js`, `styles.css`, `index.html`, `sw.js` — **`tests/` interdit** (sinon le correctif se rend vert en réécrivant le test), CI/migrations/scripts/dashboard aussi ; ni création/suppression/renommage ; 120 lignes et 3 fichiers max ; ④ « PAS DE CORRECTIF SÛR » est une réponse valide. Jamais de push : `mergeRepair` exige `confirm:true` + capacité `git_mutate`. ⚠️ Piège Windows mesuré : avec `shell:true`, un exécutable dont le chemin contient une espace (`C:\Program Files\nodejs\node.exe`) est coupé en deux → guillemeter. Tests : `dashboard/test/repair.test.js`.

**Présence permanente** : `dashboard/supervise.mjs` relance le serveur s'il meurt (recul 2/5/15/30/60 s, journal borné `data/supervise.log`, PID dans `data/supervise.pid`), `Sentinelle-Demarrage.vbs` le lance sans fenêtre, `Installer-Demarrage-Auto.cmd` pose un raccourci dans le dossier Démarrage de la session (aucun droit admin ; `/retirer` pour défaire), `Arreter-Pilotage.cmd` arrête tout. ⚠️ Ces `.cmd` sont en **ASCII pur** : un `.cmd` accentué est mal découpé par l'interpréteur Windows, qui exécute alors des morceaux de commentaire. Chaque diagnostic porte un **verdict** : défaut réel / comportement attendu / données insuffisantes. Réglages `DASH_SENTINEL_*` (voir `dashboard/README.md` §3 bis). Tests : `dashboard/test/sentinel.test.js` (17, dont un test d'intégration erreur réelle → diagnostic).
