---
name: notifications-strategy
description: "Stratégie de notifications : push, cadence, anti-spam, ré-engagement. Dire : notifications, push, relancer les gens."
---

# /notifications-strategy — Stratégie de notifications PASSIO

Les notifications sont le moteur de ré-engagement n°1 des réseaux sociaux — mais mal dosées, elles font désinstaller. Équilibre pertinence/fréquence.

## Système existant
- **In-app** : `supaInsertNotif(toUserId, kind, refId, content)` (RLS insert cross-user OK), rendu `_notifListHtml`, emoji `_notifEmoji`, routage `openNotifTarget`, dédup/badge `mergeSupaNotifs`, anti-réapparition `state.user.seenNotifIds`. Kinds : like, comment, follow, event_join/invite/feedback, live_video, cdv_live_step, mention…
- **Push (app fermée)** : Web Push VAPID → Edge Function `notify-call` (appels), `push_subscriptions`. ⚠️ iOS = seulement si PWA installée.
- **Cadences** : rappels événement J-7/J-1/H-2 (`EVENT_REMINDER_TIERS`, dédup `<eventId>:<palier>`), digest IRL hebdo (dédup semaine ISO), rappel in-app J-1.

## Principes (FB/IG)
1. **Pertinence d'abord** : notifier une interaction sur MON contenu > contenu générique. Grouper (« Marie et 3 autres ont aimé ») plutôt que N notifs.
2. **Cadence maîtrisée** : jamais 2 push pour la même chose ; respecter les paliers ; la permission se demande seule à un COMPTE connecté, app installée et au repos (`js/app-08o-alertes-auto.js`, décision de Benjamin du 2026-12-28) — jamais à un visiteur, jamais après un refus.
3. **Ré-engagement intelligent** : cibler les inactifs avec du contenu qui les concerne (activité de leurs follows, événements de leurs passions près d'eux).
4. **Opt-out respecté** + télémétrie : mesurer taux d'ouverture par kind (`/kpi`), couper ce qui ne performe pas.

## Ajouter un type de notification
1. Un geste neuf : `_signalerEvenement(genre, refId)` APRÈS le verdict de l'écriture, et son FAIT dans `supabase/functions/_shared/evenements.js` (le serveur relit, choisit qui, vérifie que la personne peut ouvrir la cible). `supaInsertNotif` ne sert qu'aux genres historiques : un genre neuf est refusé au client.
2. Gabarit dans `GABARITS_PUSH`, emoji des deux côtés (`_notifEmoji`, `EMOJIS` d'`envoi-lignes.js`), routage dans `openNotifTarget`.
3. Instrumenter l'envoi ET l'ouverture (`/telemetry-event`).

## Rapport
Cartographie des notifs actuelles, taux d'ouverture par kind, sur/sous-notification, et recommandations de cadence.
