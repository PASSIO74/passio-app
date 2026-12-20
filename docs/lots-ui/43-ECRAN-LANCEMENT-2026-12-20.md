# 43 — Écran de lancement : plus de flash à l'ouverture (2026-12-20)

## La demande

Benjamin, le 2026-12-20 : « À chaque première ouverture de l'app il y a des petits bugs comme des flashs de l'écran ? Règle ce problème ».

## Ce qui se passait (filmé image par image sur `dist/`, téléphone ralenti ×4)

1. **L'ancienne interface d'abord.** Le navigateur peint dès que `styles.css` est là ; les classes `passio-ui-*` de `<html>` sont posées par les modules de fin de page, ~500 ms plus tard. On voyait donc l'ancienne barre du bas, une icône de trop et les anciens onglets, puis la nouvelle interface.
2. **Un logo cassé.** `#logoTopbar` n'a pas de `src` dans le balisage, et `boot()` ne le posait qu'après avoir attendu le SDK.
3. **Le fil qui saute.** Squelette → fil : décalage (CLS) de 0,82.
4. **La carte « Bienvenue »** s'insérait 600 ms après le fil et le poussait vers le bas (CLS 0,33).

## Ce qui change

- `#ecranLancement` (premier nœud du `<body>`, styles dans le `<head>`, `js/ecran-lancement.js`) : logo sur `#f7f5fc`, la couleur de lancement du manifeste. Il se lève une fois, 340 ms après la fin de `boot()` (réussi ou non), en fondu de 180 ms.
- Les logos sont posés en tête de `boot()`, avant toute attente.
- Sans lien profond, la première tentative de carte de bienvenue part à 50 ms au lieu de 600 : elle est en place avant que l'écran se lève.

## Invariants

- Il se lève TOUJOURS : `PassioLancement.pret()` (app-09), borne de 6 s (réseau lent : on montre le fil en chargement), animation CSS de secours à 12 s si aucun script ne tourne.
- Rien de ce qui s'insère tout seul au démarrage ne doit arriver après lui en poussant le fil.
- Code d'accès armé (`passio-locked`) : pas d'écran de lancement, le rideau a le sien.
- Un `pagehide` l'empêche de se lever : un `boot()` qui finit par un rechargement ne montre rien entre les deux ; revenir sur la même page (iPhone, autre appli) le lève aussitôt.
- Coupure : `localStorage.passio_ecran_lancement="0"` ou `window.PASSIO_ECRAN_LANCEMENT=false`.
- Pilotage / Sentinelle : aucun signal ajouté, rien à régler à distance.

## Verrou

`tests/e2e/ecran-lancement.spec.js` (6).
