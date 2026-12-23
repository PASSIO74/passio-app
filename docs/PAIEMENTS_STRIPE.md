# Paiements Stripe — mise en service

Le système est construit et éteint. Il s'allume en cinq gestes, dans cet ordre. Tant que le dernier n'est pas
fait, l'app est exactement celle d'avant.

Ce que fait le système : le participant paie sa place par carte, l'argent va sur le compte Stripe de
l'organisateur, PASSIO reçoit 10 %. Détail technique : `docs/journal/serveur-securite-base.md`, fiche
« 💳 PAIEMENTS ».

## 1. Créer le compte Stripe de PASSIO (Benjamin)

1. https://dashboard.stripe.com/register — avec `passioadmin@gmail.com`.
2. Activer le compte : il faut le **SIRET** de la micro-entreprise (reçu après la formalité INPI), une pièce
   d'identité et le RIB sur lequel la commission sera versée.
3. Activer **Connect** : https://dashboard.stripe.com/connect — choisir le modèle « plateforme » où **les comptes
   connectés ont accès au tableau de bord Stripe complet et paient eux-mêmes les frais Stripe** (comptes
   « standard »). C'est ce choix qui fait qu'il n'y a aucun frais de plateforme pour PASSIO.
4. Dans les réglages Connect, renseigner le nom « PASSIO », l'icône et la couleur : c'est ce que voient les
   organisateurs pendant leur inscription.

Sans SIRET, tout peut déjà être essayé en **mode test** (étapes 2 à 5 avec les clés `sk_test_…`).

## 2. Appliquer la migration

```
npm run migration:appliquer -- migrations/migration_paiements_stripe_2026-12-21.sql
```

Elle crée deux tables et une fonction, ne modifie rien d'existant, et imprime sept contrôles qui doivent tous
dire `OK`. À faire AVANT la fusion de la PR : la fonction `paiements` n'est déployée que si ces objets existent.

## 3. Poser les secrets de la fonction (Benjamin — jamais dans le dépôt, jamais dans une conversation)

Tableau de bord Supabase → Edge Functions → Secrets :

| Secret | Valeur |
|---|---|
| `STRIPE_SECRET_KEY` | la clé secrète Stripe (`sk_test_…` pour essayer, `sk_live_…` pour encaisser) — **c'est l'interrupteur** |
| `STRIPE_WEBHOOK_SECRET` | le secret de signature du webhook créé à l'étape 4 (`whsec_…`) |
| `PASSIO_APP_URL` | facultatif — par défaut `https://passio-app.netlify.app` (l'adresse où Stripe ramène après le paiement) |

## 4. Créer le webhook dans Stripe

Stripe → Développeurs → Webhooks → Ajouter une destination :

- Adresse : `https://njkiyoklssvefstljemx.supabase.co/functions/v1/paiements`
- Écouter les événements des **comptes connectés** (« Connected accounts ») — pas ceux du compte PASSIO : avec
  le paiement direct, tout se passe sur le compte de l'organisateur.
- Événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `refund.created`,
  `refund.updated`, `refund.failed`, `account.updated`.
- Copier le secret de signature (`whsec_…`) dans `STRIPE_WEBHOOK_SECRET` (étape 3).

En mode test et en mode réel, Stripe a deux webhooks et deux secrets distincts.

## 5. Essayer, en mode test

1. Avec un compte organisateur : créer une activité à 5 €, ouvrir sa fiche → « Activer les paiements » →
   suivre l'inscription Stripe (en mode test, Stripe propose des valeurs factices).
2. Avec un autre compte : s'inscrire, être validé par l'organisateur, ouvrir la fiche → « Payer ma place · 5 € »
   → carte `4242 4242 4242 4242`, date future, trois chiffres quelconques.
3. De retour dans l'app : « ✓ Place payée ». Dans Stripe (compte de l'organisateur) : 5 € encaissés ; dans
   Stripe (compte PASSIO, « Commissions perçues ») : 0,50 €.
4. « Annuler et être remboursé » : la place repasse non payée, la commission repart.
5. Côté organisateur : « Gérer l'activité » → « Paiements » ; puis annuler l'activité avec une place payée →
   « Les places payées sont remboursées ».
6. L'argent dû sans que personne ne le demande : l'organisateur retire un participant qui a payé (« Gérer
   l'activité »). La fiche de celui-ci dit « Remboursement en cours » ; en moins de dix minutes, la veille du pilotage
   a remboursé (Stripe, compte de l'organisateur → Paiements) et sa cloche le lui dit.
7. La banque qui rejette un remboursement : payer avec la carte de test `4000 0000 0000 5126` (le remboursement passe,
   puis échoue quelques minutes après), et se faire rembourser. La place redevient payée, les deux personnes reçoivent un
   avis, et « Paiements » propose « Je l'ai remboursé ».
8. À l'inverse, `4000 0000 0000 7726` : le remboursement est d'abord en attente, puis passe. Rien d'anormal ne s'affiche.

À savoir : un remboursement se prend sur le solde **disponible** de l'organisateur, pas sur ses encaissements des
derniers jours, que Stripe garde encore. S'il ne suffit pas, Stripe attend qu'il suffise (45 jours au plus), et l'app le
dit aux deux personnes. L'organisateur accélère en ajoutant de l'argent sur son compte Stripe.

Quand tout est juste : remplacer les deux secrets par ceux du mode réel.

## Éteindre

Retirer `STRIPE_SECRET_KEY` : plus aucun bouton de paiement dans l'app, immédiatement. Les remboursements se
font alors depuis Stripe, ceux que la veille faisait seule compris. Coupure côté appareil : `localStorage.passio_paiements = "0"`.

## Avant d'allumer en réel

- Écrire la section « Paiements » des CGU (`js/legal-textes.js`) : PASSIO est un intermédiaire technique,
  l'organisateur est le vendeur ; commission de 10 % ; remboursement jusqu'à 24 h avant.
- Faire confirmer par un comptable que, sous ce montage, le chiffre d'affaires de la micro-entreprise est la
  commission et non le prix des places, et le régime de TVA de la commission.
- La liste complète de ce qui reste : fiche « 💳 PAIEMENTS », « Ce qui reste à faire ».
