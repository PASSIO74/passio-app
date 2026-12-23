# PASSIO — Le staging, et comment le viser

> Ouvert le 2026-09-14 (SUP-04 / TCI-04 / EXP-11 de la contre-revue Astra). Un seul projet Supabase servait au développement, aux aperçus de PR, aux tests à comptes réels — qui **écrivent** en production avec la clé de service et y purgent des comptes — et à la production elle-même. Le projet de pré-production existait depuis le 17/08 et n'avait jamais servi.

## Le projet

| | Production | Staging |
|---|---|---|
| ref | `njkiyoklssvefstljemx` | `fcksxofaelcdmmifnwjo` (« PASSIO staging ») |
| région / PG | eu-west-1 / 17.6 | eu-west-1 / 17.6 |
| structure | — | **identique à la production** : remise à niveau le 2026-12-22, 3 361 éléments comparés, aucun écart. La veille de production la recompare à chaque passage (§ ci-dessous) |
| données | réelles | **aucune donnée personnelle** : `passions`, `passion_relations`, `access_policies` seulement (`npm run restaurer -- --tables passions,passion_relations,access_policies`) ; les comptes qui y vivent sont ceux des bancs, purgés par `npm run purge:e2e:rest` |
| Edge Functions | 8, déployées à chaque push sur `main` | **les mêmes**, envoyées juste avant elle par le job « La copie de test d'abord » d'`edge-functions.yml` (§ ci-dessous). Leurs clés extérieures (Stripe, IA, push) se posent à part, projet par projet |
| réglages auth | confirmation d'e-mail, captcha, mot de passe 8 | défaut Supabase — le banc de comptes n'y passe pas (`generate_link` + `verifyOtp`) |
| coût | plan Pro | second projet : calcul facturé ; `POST /v1/projects/<ref>/pause` le remet en pause |

## La tenir au niveau de la production

Une migration appliquée à la production sans la copie la fait dériver, et ses suites vertes ne disent plus rien. C'est arrivé deux fois sans que personne le voie : 17 jours (recalée le 07/11), puis 26 (le 22/12 : 17 tables, 37 fonctions et 21 règles d'accès manquaient).

**Depuis le 22/12, un changement passe par elle d'abord** : `appliquer-migration.mjs`, visé sur la production, joue la migration sur la copie et ne continue que si ses contrôles y sont verts (`.passio/migrations/README.md`). Il reste trois façons de la faire dériver : l'éditeur SQL, `--sans-copie`, et un essai posé sur elle seule. Ce qui suit est pour ces cas-là.

- **Remettre à niveau, d'un double-clic** : `Remettre-copie-de-test.cmd`, dans le dossier PASSIO du Bureau (l'original est dans `scripts/`). Il lance `node scripts/recaler-copie-test.mjs --appliquer --attendre-ci` : la production n'est que lue, la copie reçoit **une** transaction qui ne touche que les écarts, puis les deux bases sont relues. Les comptes et les lignes de la copie restent. Ce qui n'existait que sur elle est retiré, et sa structure gardée dans `.passio/tmp/recalage/<date>/avant.sql`, sous le dossier PASSIO. Sans `--appliquer`, il montre le plan et n'envoie rien.
- **Un essai posé sur la seule copie part avec** : l'outil nomme chaque migration que son journal porte et pas celui de la production. Reçue depuis moins de trois jours, c'est sans doute le travail en cours d'une autre session : il refuse, sauf `--ecraser-essai`. Pour retrouver un essai retiré, rejoue sa migration.
- **Les données des migrations ne sont pas rejouées** : le journal de la copie inscrit ces migrations au statut `structure`, jamais `applique`. Un lot de passions ou un rattrapage dont une suite a besoin se rejoue à la main.
- **S'il échoue** sur une colonne `NOT NULL` sans valeur par défaut : la table de la copie porte des lignes que la migration remplissait en production. Vide-la sur la copie, puis relance.
- **Mesurer** : `node scripts/parite-copie-test.mjs` nomme chaque écart (lecture seule des deux côtés).
- **L'alerte** : la veille de production compare les deux structures à chaque passage (signal `copie`). Une migration en route se tait **trois jours**, le temps de passer d'un projet à l'autre ; au-delà, ou si aucun journal n'explique l'écart, elle ouvre UNE note `[COPIE DE TEST]` (label `copie-test`) que le téléphone montre et que le digest rappelle. La note se referme seule.
- **Ce qui est comparé**, dans tous nos schémas : extensions, types, tables, colonnes, séquences, contraintes, index, vues, fonctions, déclencheurs, règles d'accès, droits, diffusion en direct, seaux, tâches planifiées, réglages d'accès. **Pas** : les données (le référentiel des passions compris), les propriétaires, les options de stockage des tables, les versions d'extensions, le détail d'un domaine ou d'un type intervalle, les Edge Functions, les réglages d'authentification, les secrets.
- Une tâche planifiée qui **appelle un projet** ne vit que sur la production : elle n'est jamais recopiée, et sa présence ici serait une anomalie.

Le pourquoi, les pièges et les preuves : `docs/journal/serveur-securite-base.md`, fiche « LA COPIE DE TEST ».

## Les fonctions serveur passent par elle

À chaque push sur `main` qui touche une fonction, `edge-functions.yml` l'envoie **d'abord sur la copie**, y éprouve tout ce qu'elle sert (CORS, porte d'authentification, porte de Stripe, version servie), puis déploie en production. La sélection lit ce que la copie sert : une fonction qu'elle a manquée y repart au push suivant.

- **Refusée** : la fonction répond autre chose que son contrat, ou la plateforme dit que son code ne démarre pas, trois fois de suite. La production garde sa version de **cette** fonction et reçoit les autres. Le run est rouge, et le reste tant que la copie la refuse.
- **Pas éprouvée** : la copie ne répond pas ou répond une erreur 5xx, un objet de base y manque, l'envoi est refusé. C'est dit sur la page du run, et rien n'attend.
- **En urgence** : « Run workflow » → `production` ne passe pas par la copie (il attend la fin d'un passage en cours).

Script : `scripts/fonctions-copie-d-abord.mjs`. Banc : `tests/unit/fonctions-copie-d-abord.test.mjs`.

## Comment le client vise un projet

`js/app-08` lit **`window.PASSIO_SUPABASE_CIBLE = { url, anon }`** s'il est posé avant lui ; sinon, la production. Une cible partielle ou mal formée (URL qui n'est pas `https://<ref>.supabase.co`, clé absente) est **ignorée** : jamais une production à moitié détournée. Tout suit : SDK, REST direct, télémétrie (`window.PASSIO_SUPABASE`), jeton `sb-<ref>-auth-token` (dérivé de l'URL ; la purge de déconnexion cherche le jeton par motif, plus par nom de projet).

Trois façons de poser la cible :

1. **Les suites `prod` de Playwright** — `tests/e2e/cible-supabase.js` lit `PASSIO_SUPABASE_URL` + `PASSIO_SUPABASE_ANON` et pose le script d'initialisation avant chaque `page.goto` (les cinq suites directes + `qa-helper`) ; `compte-e2e.js` prend la clé `service_role` du même projet dans `SUPABASE_SERVICE_ROLE_KEY`. Verrou à la source : `tests/e2e/cible-supabase.spec.js` ④.

   ```bash
   PASSIO_SUPABASE_URL=https://fcksxofaelcdmmifnwjo.supabase.co \
   PASSIO_SUPABASE_ANON=<anon du staging> \
   SUPABASE_SERVICE_ROLE_KEY=<service_role du staging> \
   npx playwright test --project=prod
   ```

   **Mesuré le 14/09 à 21 h 27** : `authz-critical`, `blocage-acces`, `user-state-horodatage` **verts contre le staging** — comptes créés là-bas (`auth.users` : 5, tous `e2e`), production intacte (8 comptes, dernier du 12/09). Puis `npm run purge:e2e:rest` avec les mêmes variables : 0 compte.

2. **Un artefact** — `scripts/build.js` avec les deux mêmes variables écrit le script dans `dist/index.html` (une seule des deux = erreur, pas un silence). C'est le chemin des aperçus de PR sur le staging ; la CSP (`netlify.toml`, `_headers`) admet l'hôte du staging en `connect-src`.

3. **À la main** dans une page : `window.PASSIO_SUPABASE_CIBLE = {...}` avant les scripts de l'app.

## Une fonction serveur, contre la vraie base

`tests/e2e/fonction-reelle.js` charge le `index.ts` de la **branche** et le branche sur la copie : vraie base, vrais droits, vrais comptes, avant toute fusion. Le reste du réseau est fermé — un service extérieur s'imite ou l'appel lève. Il refuse toute autre cible que la copie. S'en servent : `paiements-reel.spec.js` et `suppression-compte.spec.js`.

Ce qu'il ne montre pas : le moteur de Supabase (ici, Node) et sa passerelle.

## Les comptes de test : un jeu PERSISTANT (ADR-013 décision 4, D16-01, 2026-11-23)

Le staging partage les quotas de l'**organisation** Supabase avec la production. Au 20/11 il en consommait 35 % des utilisateurs actifs mensuels (MAU) : un compte créé puis connecté est un MAU, même supprimé dans la minute.

**Mesuré avant (lecture seule, journaux de 69 jobs « Suites production » du 17 au 22/11)** : **48 comptes créés par passage** — 21,7 par `signupUser` (journal `prêt (session…`), 16,9 par `signupAnonymous`, 9 par appel direct (authz 2, blocage 2, irl-ts 3, horodatage 1, suppression 1) ; la purge du teardown en retrouvait 39,9, les autres se supprimaient eux-mêmes. 82 passages non sautés en 7 jours : **~3 900 comptes par semaine**, plus 2 par passage du canari de la sentinelle (6 par jour).

**Après** : `creerCompteE2E` prend un compte du jeu `e2e_<couloir>_<parallèle>_<rang>@fixe.passio-e2e.test` (`tests/e2e/comptes-persistants.js`) dès que le banc vise explicitement un autre projet que la production (`PASSIO_SUPABASE_URL`/`ANON`). Le jeu s'amorce au premier passage (6 comptes au plus en CI : 2 workers × 3 comptes par test), puis **aucun compte n'est créé** ; seul `suppression-compte` prend encore un jetable, qu'il détruit — **1 par passage**. Chaque passage écrit son bilan (`[comptes-e2e] passage … : N créé(s), J jetable(s), R réutilisé(s)`, aussi dans le résumé du job) : c'est la mesure « après ».

- **Jamais supprimés.** Le sous-domaine `fixe.` échappe aux purges par motif, qui exigent le suffixe EXACT `@passio-e2e.test`. Un nettoyage de fin de suite passe par `supprimerComptesJetables`, qui épargne le jeu.
- **Repris neufs.** À chaque acquisition : 38 tables purgées pour ce compte (dont `user_safety` : une majorité déclarée ne recule jamais), conversations qu'il a créées comprises, et `user_metadata` vidé (nom, année, CGU, invitation). Le teardown purge aussi les contenus du jeu, **de son seul couloir** (`ci` en CI) : il ne vide jamais un village en séance ; `purge:storage` rend ses fichiers de moins de 1 Ko éligibles. La liste des tables couvre celle de la suppression de compte du produit (`TABLES_COMPTE`), journaux exceptés : le verrou compare les deux.
- **Le verrou.** Dans un passage, la partition (index parallèle, rang dans le test) interdit qu'un compte serve deux fois ; entre passages CI, le groupe `passio-e2e-prod` ; hors CI, un bail `app_metadata.e2e_bail` (15 min, relu après écriture) fait échouer en nommant le passage qui tient le compte. En CI un bail vivant est repris (le groupe garantit que son passage est mort) ; en local, celui d'un processus disparu du même poste aussi.
- **Production** : la barrière `rls-prod` (sans cible explicite) garde ses 2 comptes jetables par déploiement — un compte persistant y serait un profil de test durable parmi les vrais. `PASSIO_E2E_COMPTES_JETABLES=1` rend l'ancien comportement partout.
- **Les villages** prennent leurs propres couloirs, avec un bail qui couvre la séance : `village` (les 10 personnages, `e2e_village_0_<i>`, bail 40 min) et `village100` (les 4 yeux en parallèle 0, les 96 figurants en parallèle 1, bail 70 min, pris d'un coup par `acquerirLot`, purgés par paquets de 40). Avant : 10 et 100 comptes créés par séance, soit autant de MAU. Après : 10 et 100 comptes amorcés UNE fois, puis 0. En fin de séance, leurs contenus sont purgés (jamais les comptes) et la purge se prouve par relecture : plus aucune ligne `profiles`. Le manifeste du village à 100 garde son rôle (reliquat d'une séance tombée) ; une adresse de campagne d'avant le jeu (`@passio-capacite.test`) y est encore supprimée, comme avant.
- **Budget de diffusion temps réel** : il est compté PAR COMPTE (`passio_realtime_budget.consommer` : 120 effets/min, 2 000/h, 6 000/jour). Un compte du jeu l'accumule sur la journée ; à ~12 passages par jour et quelques messages par test, la marge est large, mais c'est le premier plafond à regarder si un test temps réel du staging rougit sur un refus.

Verrou : `tests/unit/comptes-persistants.test.mjs` — trois passages CI simulés sur un faux Supabase, le deuxième et les suivants à **0 compte créé** ; 96 figurants repris sans création ; les seuls jetables sont inscrits avec leur raison, et aucune suite ni module de banc ne crée de compte en direct. Banc réel depuis le poste : `node scripts/banc-comptes-persistants.mjs` (deux passages des suites sans `PASSIO_E2E_MULTI`, aucune purge par motif) — mesuré le 23/11 : 8 comptes amorcés, puis 0 créé et 8 réutilisés, 4/4 verts les deux fois.

## Ce qui vise déjà la copie

Les suites à comptes réels de `deploy.yml` (la production ne garde que la barrière `authz-critical`, sur `main`), le canari de `sentinelle-distante.yml`, les aperçus de PR, et les fonctions serveur (2026-12-23).
