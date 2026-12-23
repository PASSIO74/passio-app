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

## Suite du même jour : il se levait sur un faux départ

Benjamin, 14 h 16 : « Il y a encore quelques bugs au premier démarrage ». Les premiers films ne couvraient pas un compte connecté avec un serveur qui met du temps à répondre. Dans ce cas, l'écran se levait sur les exemples ; les vraies publications les poussaient 0,2 à 0,7 s plus tard, et la rangée de stories de démonstration (17) se vidait après 3 s.

- `PassioLancement.attendre()` (début de `supaInit`, lecture publique du visiteur) puis `.contenu()` (fil peint, stories lues) : l'écran attend la première lecture, au plus 2,5 s après `boot()` et jamais au-delà de 6 s en tout. Les chemins sans lecture (landing, session expirée) n'attendent rien.
- `supaInit` lit les stories en même temps que les publications, au lieu de 2 s après : même nombre de requêtes.
- Au-delà de la borne (réseau très lent), les exemples s'affichent et le vrai fil les remplace, comme avant.

## Photos du fil à l’ouverture du 23 décembre 2026

Sur un écran de 390 px, le chargement de la page suivante remplaçait une photo de 640 × 320 par un pixel transparent pendant une trame. Sa hauteur passait de 195 à 390 px puis revenait à 195 px. Le fil récupère désormais la photo directement en mémoire dans la session courante. Une nouvelle adresse de photo déclenche un rendu même si les compteurs restent identiques.

Si la première photo protégée est encore en cours de chargement après 340 ms, l’écran de lancement utilise le temps restant sur les 2,5 s prévues pour le fil, dans la limite de 6 s depuis la navigation. Le décodage de la photo permet de lever le logo dès le rendu suivant. Une image signalée indisponible au moment de ce contrôle ne prolonge pas l’attente.

Les tests de `ecran-lancement`, `fil-reel-dabord` et `medias-proteges-client` couvrent le délai, la stabilité des dimensions, le changement de photo et le retrait au changement de compte.

## Invariants

- Il se lève TOUJOURS : `PassioLancement.pret()` (app-09), borne de 6 s (réseau lent : on montre le fil en chargement), animation CSS de secours à 12 s si aucun script ne tourne.
- Rien de ce qui s'insère tout seul au démarrage ne doit arriver après lui en poussant le fil.
- Code d'accès armé (`passio-locked`) : pas d'écran de lancement, le rideau a le sien.
- Un `pagehide` l'empêche de se lever : un `boot()` qui finit par un rechargement ne montre rien entre les deux ; revenir sur la même page (iPhone, autre appli) le lève aussitôt.
- Coupure : `localStorage.passio_ecran_lancement="0"` ou `window.PASSIO_ECRAN_LANCEMENT=false`.
- Pilotage / Sentinelle : aucun signal ajouté, rien à régler à distance.

## Verrou

`tests/e2e/ecran-lancement.spec.js` (8).
