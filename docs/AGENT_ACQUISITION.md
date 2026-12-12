# Agent d'acquisition — découverte des communautés de passionnés (issue #1249)

> **État au 2026-12-12 : rien n'est déployé, rien n'envoie.** Cette PR livre le
> cœur PUR des décisions du worker (`supabase/functions/_shared/acquisition.js`)
> et ses bancs (`tests/unit/acquisition.test.mjs`, données synthétiques).
> La file durable, l'exécutant planifié et l'écran de supervision demandent des
> fichiers que l'agent qui a écrit cette PR n'avait pas le droit de toucher
> (`migrations/`, workflows, secrets) : ils sont décrits plus bas comme
> **prérequis**, pas présentés comme faits.

## 1. Architecture retenue (compatible avec l'hébergement actuel)

| Rôle | Où | Statut |
|---|---|---|
| **Décision** (éligibilité, quotas, verrou, disjoncteur, message, supervision) | `_shared/acquisition.js`, pur, sans E/S | ✅ cette PR |
| **File** durable (candidats, oppositions, preuves d'invitation, journal) | schéma privé `acquisition` en base Supabase, RLS fermée, accès par fonction SECURITY DEFINER | ⛔ prérequis : migration |
| **Verrou / lease** | une ligne `acquisition.verrou` prise par `UPDATE … WHERE jusqua < now() OR porteur = $1` (la base tranche la course ; `prendreVerrou` applique la même règle) | ⛔ prérequis : migration |
| **Exécution** | Edge Function dédiée (`acquisition`), appelée par **pg_cron toutes les 5 min**, comme la veille `pilotage` — jamais dans la même fonction : une panne de l'une ne bloque ni la veille ni les rappels | ⛔ prérequis : fonction + cron |
| **Supervision** | action `acquisition` de la fonction `pilotage` (contrôle d'accès éditeur EXISTANT), rendu dans `/pilotage/` | ⛔ prérequis |

**Cadence réelle** : un cron toutes les 5 minutes n'est pas un processus
permanent. Chaque exécution vit au plus `LIMITES.dureeExecutionMs` (50 s), tient
un bail de 4 min, et la suivante reprend là où la file en est. Une exécution
coupée laisse un bail qui expire ; ses envois « en cours » deviennent
**incertains** et ne repartent jamais automatiquement.

## 2. Règles tenues par le module (et éprouvées)

- Modes `arret` · `decouverte` (initial) · `envoi`. L'écran affiche toujours
  le libellé de `etatConfiguration().libelle`.
- Un envoi exige **tout à la fois** : mode `envoi` ; fournisseur d'envoi
  configuré **et** validé (`fournisseurEnvoiValide === true`, posé par un humain,
  jamais déduit de l'existence d'un adaptateur) ; registre commun des campagnes
  lisible ; bascule ChatGPT confirmée ; invitation avec preuve
  (type, source, date, empreinte) ; aucune opposition, réponse, refus ou rebond ;
  organisation jamais sollicitée ; quotas libres ; disjoncteur fermé.
- Limites : 5 messages par exécution, 20 sur 24 h (tous canaux), arrêt dès 1
  rebond ou 1 plainte sur 24 h, disjoncteur après 3 erreurs fournisseur (1 h).
  Les envois planifiés dans le lot consomment le quota restant. Un registre,
  compteur ou disjoncteur manquant/invalide interdit tout envoi. Les états
  bloquants l'emportent sur les doublons, même dans une file incohérente.
  Le futur exécutant doit vérifier l'actualité et l'exhaustivité du registre
  et réserver quota, verrou et idempotence atomiquement avant toute E/S.
  Les calculs purs ne remplacent pas cette transaction. Mode découverte seul
  tant que l'intégration et sa validation ne sont pas prouvées.
- Une proposition par organisation, à vie (`cleIdempotence`), aucune relance.
- Déduplication par organisation (domaine, sinon nom normalisé) ; la clé est
  destinée à être une **clé unique en base** (atomicité par `ON CONFLICT`).
- Sources : publiques, conditions d'usage vérifiées et datées par un humain,
  portée « organisation » (jamais des membres), sans compte ; `robots.txt` et
  backoff exponentiel (1 min → 6 h).
- Message : champs typés uniquement (jamais un texte copié d'une source), signé
  du fondateur, lien de l'app et de la présentation, sortie de refus, sans
  pièce jointe, montant ni lien de suivi.
- Conservation : un candidat qualifié jamais sollicité s'efface après 180 jours ;
  une opposition et une trace d'envoi restent (c'est ce qui empêche un second
  message).

## 3. Inventaire de configuration (sans secret)

Aucun secret n'a été lu ni n'est nécessaire à cette PR. Pour activer, il faudra
au minimum : un secret serveur du fournisseur d'envoi (Edge Function, jamais le
client), éventuellement un fournisseur de recherche, et la clé de service déjà
utilisée par `pilotage` **côté serveur seulement**. Le connecteur Gmail de
ChatGPT n'est pas supposé disponible côté serveur.

## 4. Prérequis manquants (précisément)

1. **Migration** du schéma privé `acquisition` (file, oppositions, preuves,
   verrou, réglages, journal) + RLS fermée + test SQL — barrière migrations.
2. **Edge Function `acquisition`** et sa planification pg_cron.
3. **Action de supervision** dans `pilotage` + écran (pause/reprise auditées).
4. **Registre commun des campagnes** existantes (automatisation ChatGPT) : tant
   qu'il n'est pas lisible, `registreCampagnesLisible` reste faux → découverte seule.
5. **Fournisseur d'envoi** choisi, configuré et validé (critères §6). Aucun
   service payant sans l'accord de Benjamin.

## 5. Activation graduelle et retour arrière

1. Déployer en `decouverte` (aucun secret d'envoi posé) ; vérifier le battement
   et les compteurs dans le pilotage.
2. Bascule ChatGPT : arrêter d'abord l'automatisation ChatGPT, importer ses
   destinataires dans le registre (déjà sollicités = jamais recontactés), puis
   poser `basculeChatgptCoordonnee`.
3. Valider le fournisseur, puis passer en `envoi` ; les quotas restent ceux du §2.
- **Arrêt d'urgence** : réglage `arretUrgence` → plus aucune exécution.
- **Rollback** : repasser en `decouverte` (aucun envoi), ou retirer le cron ; la
  file et les oppositions sont conservées.

## 6. Critères de validation du fournisseur et de conformité

Fournisseur : envoi par API serveur, identifiant de message renvoyé à
l'acceptation, retours de rebonds et plaintes lisibles, limites documentées
respectées, pas de suivi d'ouverture/clic activé. Conformité : invitation
prouvée et conservée, sortie de refus honorée immédiatement, aucune adresse
personnelle ni membre collecté, contenus externes traités comme des données.

## 7. Métriques du tableau de pilotage

`resumeSupervision` : candidats par état, par passion, par région ; invitations
vérifiées ; messages acceptés ; réponses, refus, rebonds ; état du battement.
Des **nombres** seulement : aucun contact ne sort vers le client ni les journaux.
