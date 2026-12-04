---
name: pwa
description: Audit PWA : installation, service worker, hors-ligne, cache, push, cadrage mobile. Dire : ça se met pas à jour.
---

# /pwa — Audit PWA PASSIO

PASSIO est une PWA mobile-first (pas d'app store) → l'expérience PWA EST l'expérience produit.

## Points de contrôle
1. **Installabilité** : manifest valide (icônes, nom, theme_color = fond clair #f7f5fc (--v2-cloud), JAMAIS violet : il teint la barre de navigation Android, verrou tests/unit/barres-systeme-claires.test.mjs, display standalone), critères Chrome/Android remplis. L'invite d'installation se propose DÈS LA PREMIÈRE OUVERTURE, compte ou non (2026-12-04, Benjamin : « remettre la possibilité d'installer passio dès la première ouverture ») : le bandeau `js/installer-bandeau.js` part au chargement, en bas du fil, sur téléphone (× = 3 jours) ; puis `#authInstallTop` sous « Compte créé ! ». La page d'accueil, qu'aucun visiteur ne voit, n'en parle plus (2026-12-03).
2. **Service Worker** (`sw.js`) : stratégie de cache, **buildId** qui change avec tout ce que la page exécute (HTML et scripts inlinés, app.js, styles.css), jamais avec le seul commit (`tests/unit/build-id.test.mjs`). Symptôme « ça se met pas à jour » = SW sert du cache périmé → vérifier le versioning du cache et `reg.update()` (suspendu si `document.hidden`).
3. **Offline** : file d'attente commentaires (`_cmtOb*`), messages (outbox), conversations en IndexedDB (`idbConvLoad/Save`), realtime avec rattrapage. Que se passe-t-il vraiment sans réseau ?
4. **Push** : Web Push VAPID pour les appels (`notify-call`). ⚠️ iOS = seulement si PWA **installée** sur l'écran d'accueil (pas onglet Safari).
5. **Partage natif** : `navigator.share` sur les contenus. Share target entrant (recevoir un partage) = piste.
6. **Cadrage mobile** : `--app-vh` mesurée en JS (jamais `100dvh`) — la barre d'onglets ne doit pas être masquée par la barre système. Couverture : `tests/e2e/cadrage.spec.js`.
7. **Perf install** : page verrouillée = quasi 0 Ko de JS app (loader après `__gateReady`), assets immutables (`_headers`).

## Méthode
Vérifier dans le preview (skill `/preview`, mobile 375px), inspecter le SW et le cache (`javascript_tool`), simuler offline, tester l'update après un rebuild. Lighthouse mobile formel reste une action humaine.

## Rapport
État installabilité/SW/offline/push/partage, symptômes reproduits, correctifs priorisés. Ne pas casser le versioning du cache ni le cadrage `--app-vh`.
