# Pilotage dans le nuage — sans PC (2026-09-28)

**Adresse :** https://passio-app.netlify.app/pilotage/ — à installer sur l'écran d'accueil du téléphone.

## Ce qui tourne sans PC

| Pièce | Où | Rôle |
|---|---|---|
| Sentinelle autonome | GitHub Actions (`sentinelle-autonome.yml`, horaire) | lit `client_errors`, ouvre une enquête `[SENTINELLE]` |
| Correctif | GitHub Actions (`claude-code.yml`) | écrit le correctif, ouvre la PR, fusion auto si tout est vert |
| Veille, digest | GitHub Actions | ce que la Sentinelle ne voit pas (silences, 5xx, crons morts) |
| **Fonction `pilotage`** | Supabase Edge Function | lit la prod (service_role, côté serveur) + GitHub, rend un état résumé |
| **Page `/pilotage/`** | Netlify (HTTPS, installable) | l'écran du téléphone |

L'atelier technique du PC (`dashboard/`) reste utile pour le détail ; il n'est plus nécessaire pour surveiller.

## Ce que la page fait (refaite le 2026-11-04)

| Où | Contenu | Gestes |
|---|---|---|
| Accueil, en haut | le voyant, une ligne par problème (ce qui est cassé, ce que le bouton va faire), ce que les machines font déjà | **Régler** (un par problème) · **Tout régler** · une décision de signalement · le reste en dépliant la ligne |
| Accueil, dessous | le nombre d'utilisateurs, sa marche depuis le premier compte, l'évolution de la semaine, qui est là, les derniers arrivés | Toucher le nombre : tous les utilisateurs, par leur nom |
| D'où viennent les gens | sources, bouche-à-oreille, actifs par jour, rétention, utilisateurs mois par mois | — |
| Tout le détail technique | pour info (chantiers, résumés), chiffres clés, site, erreurs 7 j, activation, machines, jauges de capacité, coût, historique du voyant | Pause/Reprendre · Relancer · Fusionner ou refuser un chantier |
| Réglages | protection automatique, retour arrière, appareils qui reçoivent les alertes, installation | Délestage · Coupures · Message à tous · Déconnexion |

**Depuis le 2026-11-06** (`docs/AUTONOMIE_EXPLOITATION.md`) : « Tout le détail technique » commence par les **parcours critiques** (contrats d'action jugés sur le verdict de la base, avec leur dénominateur ; gris = trop peu pour conclure) et la **couverture** (ce qui n'est pas instrumenté est listé). « Machines » montre la **veille du pilotage** (son battement : ce qu'elle a lu et décidé) et la **politique d'automatisation** (ce que les machines font seules, ce qu'elles ne feront jamais). Un parcours critique en panne et une veille arrêtée ont chacun leur ligne « À faire ».

**Tout geste part d'un seul toucher et s'annule pendant 5 s** (`armer`, `pilotage/pilotage.js`) : plus aucune boîte de confirmation du navigateur.

**Alertes sur le téléphone** : `pg_cron` appelle la fonction toutes les 5 min (`action: "veille"`,
migration `migration_pilotage_veille_2026-09-28.sql`). Elle sonne les appareils de l'éditeur où
PASSIO a les notifications activées, **seulement** sur un changement : passage au rouge, site
injoignable, retour à la normale, et un rappel toutes les 6 h si le rouge dure. L'orange ne sonne
jamais. Le tap ouvre `/pilotage/`. Logique : `decideAlerte` (`_shared/pilotage.js`).
Déclencheur de secours sans migration : `.github/workflows/pilotage-veille.yml` (toutes les 10 min, servi
quand GitHub a de la place) — les alertes marchent dès la fusion, pg_cron les rend ponctuelles.
L'état mémorisé vit dans `analytics_events` (`event = 'pilotage_etat'`, une ligne par changement).

⚠️ **Un texte d'erreur client n'est JAMAIS transmis à un agent** : « Confier à la Sentinelle »
relance le workflow, qui applique ses propres désamorçages (CLAUDE.md, défaut ⑤ du go/no-go).

## Accès

Réservé au compte de l'éditeur (`passioadmin@gmail.com`, `COMPTE_PILOTE`), adresse confirmée —
échec fermé (403 pour tout autre compte, 401 sans session). La page réutilise la session de PASSIO
sur le téléphone (même origine) : se connecter dans PASSIO avec ce compte suffit, ou « Se connecter
avec Google ». Ajouter un compte : secret `PILOTAGE_EMAILS` de la fonction (virgules).

## Gestes d'exploitation (une fois)

1. **Déploiement** : automatique à la fusion (`edge-functions.yml`, fonction ajoutée à la liste).
   Puis **coller `migrations/migration_pilotage_veille_2026-09-28.sql`** dans le SQL Editor
   (canal ③ d'ADR-012) : elle installe `pg_net`, planifie la veille et crée `pilotage_mesures()`.
   Le tableau final doit dire `OK` ; vérifier ensuite l'état en base (`select jobname, schedule
   from cron.job`), jamais le seul tableau.
2. **Relances depuis le téléphone** (facultatif) : jeton GitHub fin (dépôt `passio-app`, droits
   *Actions: write* + *Issues: write* + *Pull requests: write* + *Contents: write*), posé en secret de fonction.
   Avec *Issues: read* seul, le jeton du pilotage a pu ouvrir une issue mais GitHub a refusé
   le label (#653, 24 octobre) et le commentaire (#657, 25 octobre), tous deux en HTTP 403.
   « Réparer » ouvre donc une issue de PASSIO74 dont le corps commence par `@claude …`.
   L'événement `opened` donne l'ordre. Le pilotage ne pose aucun label à la création.
   `estReparationDuPilote` vérifie le titre `[RÉPARER]` et l'auteur.

   **Ancienne réparation sans mention ni label.** Le pilotage vérifie l'historique avant de
   tenter de poser uniquement `claude`. Si l'historique est incomplet ou contient une
   mention de Claude par PASSIO74, la relance automatique s'arrête pour éviter un doublon.
   Les commentaires généraux de PASSIO74 servent toujours de contexte et ne lancent plus
   d'agent. Le pilotage ne modifie pas la description et ne poste aucun commentaire de secours.

   **Si GitHub refuse le label**, vérifier la file, les exécutions dans Actions → Claude Code
   et les PR ouvertes. Si rien n'est parti, poser `claude` manuellement sur l'issue
   `[RÉPARER]` indiquée. Si ce label est déjà présent, le retirer puis le remettre une seule
   fois. En cas de silence, de HTTP 408 ou de 5xx, l'ordre a pu partir. Le verrou de dix
   minutes reste en place. Vérifier l'état avant toute nouvelle tentative.

   *Issues: write* reste nécessaire au pilotage pour fermer une issue, reprendre la
   Sentinelle et poser un label sur une ancienne réparation.
   Le droit se donne sur le jeton existant (page du jeton → **Edit** → *Repository permissions*).
   `supabase secrets set PILOTAGE_GITHUB_TOKEN=… --project-ref njkiyoklssvefstljemx`.
   ⚠️ **Choisir une longue durée** : un jeton fin dure 30 jours par défaut. Expiré, GitHub répond 401 à tout, lectures comprises : plus aucun bouton ne répare et le voyant mémorisé se fige. L'écran le dit une semaine avant, puis en première ligne.
   Sans lui, tout s'affiche et les alertes marchent ; seuls les gestes GitHub (relancer, fusionner, fermer, pause) sont remplacés par une explication. Les signalements, eux, se traitent sans ce jeton.
3. **Google** : ajouter `https://passio-app.netlify.app/pilotage/` aux *Redirect URLs* (Supabase →
   Authentication → URL Configuration). Sans ça, Google ramène sur l'accueil de PASSIO : rouvrir
   `/pilotage/`, la session est partagée.

## Garde-fous

- Écritures possibles, chacune annulable 5 s à l'écran : relancer 3 workflows en liste blanche, fusionner/fermer une PR ou une issue par son numéro, poser/retirer la pause Sentinelle, passer un signalement à `handled`/`dismissed`. Une fusion reste soumise à la protection de `main` (CI verte, contre-revue).
- Aucun corps d'issue ni auteur ne quitte la fonction (`resumerIssue`) ; liens limités à github.com.
- Plafond 30/min, 600/h (`plafond.js`).
- Depuis le 2026-11-12 : une fusion exige la version VUE à l'écran (`sha` du geste ; la tête a bougé → 409) ; « Régler » et une relance prennent un créneau atomique (deux touchers, un seul agent, un seul run ; gardé si GitHub se tait ou répond 5xx : le geste est peut-être parti) ; une mise en ligne en échec reste rouge derrière la suivante, derrière une annulée et derrière sa propre relance ; des exécutions non lues se disent (« non lu en entier ») ; cent issues d'inconnus ne cachent ni un sujet `humain` ni la pause.
- Limite : quand les tests tournent encore, « Régler » arme l'auto-fusion de GitHub, qui suit ensuite la branche. La version armée est notée ; si elle change, la ligne passe en tête (« a changé depuis ton “Régler” ») avec deux gestes — refermer, ou valider la nouvelle version. Rien ne sonne : cela se lit à l'ouverture de l'écran.
- Rendu par nœuds + `textContent` ; titre hostile éprouvé au navigateur.

Verrous : `tests/unit/pilotage-chemins.test.mjs` (2026-11-12 : la fonction EXÉCUTÉE — la porte, la veille, chaque geste ; 26 réinjections par `scripts/reinjections-pilotage.mjs`), `tests/unit/pilotage.test.mjs` (dans `npm run verif` et avant déploiement),
`tests/e2e/pilotage-nuage.spec.js` (éprouvé par réinjection : `innerHTML` → rouge, annulation retirée → rouge),
`tests/sql/migration-pilotage-veille.test.sh` (11, dont le mutant sans `revoke … from anon` qui doit lever).
