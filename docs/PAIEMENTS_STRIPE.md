# Paiements Stripe — mise en service

La présence de `STRIPE_SECRET_KEY` active les paiements sur le projet concerné.
Pour l’essai, utiliser une application et un projet Supabase de test isolés,
deux comptes fictifs et le mode test de Stripe. Vérifier la cible avant tout
changement. Aucun secret ne doit passer par le dépôt, un journal ou un chat.

Ce que fait le système : le participant paie sa place par carte, l'argent va sur le compte Stripe de
l'organisateur, PASSIO reçoit 10 %. Détail technique : `docs/journal/serveur-securite-base.md`, fiche
« 💳 PAIEMENTS ».

## 1. Créer le compte Stripe de PASSIO (Benjamin)

1. Utiliser le compte Stripe de PASSIO ou le créer sur https://dashboard.stripe.com/register.
2. Activer le compte : il faut le **SIRET** de la micro-entreprise (reçu après la formalité INPI), une pièce
   d'identité et le RIB sur lequel la commission sera versée.
3. Activer **Connect** : https://dashboard.stripe.com/connect — choisir le modèle « plateforme » où **les comptes
   connectés ont accès au tableau de bord Stripe complet et paient eux-mêmes les frais Stripe** (comptes
   « standard »). C'est ce choix qui fait qu'il n'y a aucun frais de plateforme pour PASSIO.
4. Dans les réglages Connect, renseigner le nom « PASSIO », l'icône et la couleur : c'est ce que voient les
   organisateurs pendant leur inscription.

Sans SIRET, tout peut déjà être essayé en **mode test** (étapes 2 à 5 avec les clés `sk_test_…`).

## 2. Vérifier les migrations et les fonctions de la cible

Consulter le journal des migrations de la cible avant toute application.
Pour une base à préparer, suivre la procédure de migration autorisée dans cet ordre.

1. `migrations/migration_paiements_stripe_2026-12-21.sql` crée les tables et la fonction `paiement_contexte`.
   Les sept contrôles doivent afficher `OK`.
2. `migrations/migration_paiements_a_rendre_2026-12-23.sql` complète les remboursements et actualise cette fonction.
   Vérifier le verdict `OK` de `paiements_a_rendre`.

**Ne jamais rejouer la migration du 21 après celle du 23.** Elle rétablirait
l’ancienne règle de remboursement. Vérifier les contrôles SQL et les objets
exigés par [le déploiement de la fonction](../.passio/deploiement/prerequis-fonctions.json).
Vérifier que `paiements` reçoit le webhook sans JWT PASSIO et contrôle sa
signature, tout en vérifiant le JWT pour les appels de l’application.
Pour le remboursement automatique, vérifier aussi la fonction `pilotage`,
la veille de la cible et l’autorisation du geste `rembourser_places`.

## 3. Créer le webhook Stripe en mode test

Stripe → Développeurs → Webhooks → Ajouter une destination :

- Remplacer `<ref-test>` par la référence du projet Supabase de test dans
  `https://<ref-test>.supabase.co/functions/v1/paiements`.
- Écouter les événements des **comptes connectés** (« Connected accounts ») — pas ceux du compte PASSIO : avec
  le paiement direct, tout se passe sur le compte de l'organisateur.
- Événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `refund.created`,
  `refund.updated`, `refund.failed`, `account.updated`.

Utiliser des destinations et secrets de signature distincts pour le test et le réel.

## 4. Configurer le projet de test dans Supabase (Benjamin)

Dans **Edge Functions → Secrets** du projet de test, configurer dans cet ordre.

| Paramètre | Valeur |
|---|---|
| `PASSIO_APP_URL` | URL de l’application de test. Sans ce réglage, le retour pointe par défaut vers la production. |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature de la destination de test créée à l’étape 3. |
| `STRIPE_SECRET_KEY` | Clé Stripe de test uniquement, à poser en dernier pour activer les paiements. |

## 5. Essayer, en mode test

Le parcours `tests/e2e/paiements-reel.spec.js` utilise une banque simulée.
Pour valider Stripe, vérifier les états dans l’application et dans Stripe en
mode test, y compris la livraison des événements à la bonne destination.
Préparer une nouvelle place payée pour chaque scénario de remboursement.
Les écritures comptables restent dans `event_paiements` sur la cible de test.

1. Avec un compte organisateur, créer une activité à 5 € débutant dans plus
   de 24 h. Ouvrir sa fiche → « Activer les paiements » et suivre l’inscription
   Stripe Connect (Accounts v2) avec les valeurs fictives.
2. Avec un autre compte : s'inscrire, être validé par l'organisateur, ouvrir la fiche → « Payer ma place · 5 € »
   → carte `4242 4242 4242 4242`, date future, trois chiffres quelconques.
3. De retour dans l'app : « ✓ Place payée ». Dans Stripe (compte de l'organisateur) : 5 € encaissés ; dans
   Stripe (compte PASSIO, « Commissions perçues ») : 0,50 €.
4. « Annuler et être remboursé » : la place repasse non payée, la commission repart.
5. Côté organisateur : « Gérer l'activité » → « Paiements » ; puis annuler l'activité avec une place payée →
   « Les places payées sont remboursées ».
6. L’organisateur retire un participant qui a payé (« Gérer l’activité »).
   Vérifier « Remboursement en cours », puis le remboursement par la veille
   dans Stripe et la notification au participant. Mesurer le délai observé
   et signaler toute attente de plus de dix minutes.
7. La banque qui rejette un remboursement : payer avec la carte de test `4000 0000 0000 5126` (le remboursement passe,
   puis échoue quelques minutes après), et se faire rembourser. La place redevient payée, les deux personnes reçoivent un
   avis, et « Paiements » propose « Je l'ai remboursé ».
8. À l'inverse, `4000 0000 0000 7726` : le remboursement est d'abord en attente, puis passe. Rien d'anormal ne s'affiche.

À savoir : un remboursement se prend sur le solde **disponible** de l'organisateur, pas sur ses encaissements des
derniers jours, que Stripe garde encore. S'il ne suffit pas, Stripe attend qu'il suffise (45 jours au plus), et l'app le
dit aux deux personnes. L'organisateur accélère en ajoutant de l'argent sur son compte Stripe.

Sur une réservation de test payée, utiliser le [renvoi manuel d’un événement
Stripe](https://docs.stripe.com/webhooks#manual-retries) vers la même
destination de test. Vérifier la seconde livraison et comparer avant et après
le nombre de places, de paiements et de commissions. Refaire le contrôle
pour un événement de remboursement. Un second débit, remboursement ou
enregistrement comptable, ou un retour à un état antérieur, bloque la validation.

Consigner les montants de test, les états et les délais, sans identifiant ni
charge utile de webhook. L’essai se termine en mode test. Le passage au réel
fait l’objet d’une décision distincte après les contrôles ci-dessous.

## Éteindre

Retirer `STRIPE_SECRET_KEY` désactive les paiements dans l’application et les
remboursements automatiques de la veille. Suivre alors les remboursements
depuis Stripe. La fonction continue de traiter les événements signés si le
secret du webhook reste configuré. Le réglage `localStorage.passio_paiements = "0"`
agit uniquement sur l’appareil.

## Avant d'allumer en réel

- Écrire la section « Paiements » des CGU (`js/legal-textes.js`) : PASSIO est un intermédiaire technique,
  l'organisateur est le vendeur ; commission de 10 % ; remboursement jusqu'à 24 h avant.
- Faire confirmer par un comptable que, sous ce montage, le chiffre d'affaires de la micro-entreprise est la
  commission et non le prix des places, et le régime de TVA de la commission.
- La liste complète de ce qui reste : fiche « 💳 PAIEMENTS », « Ce qui reste à faire ».
