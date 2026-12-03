# 37 — Barre du bas en pilule flottante, app plein écran (2026-12-03)

## La demande

Benjamin, le 2026-12-03, capture d'Instagram à l'appui (barre entourée en rouge) : « J'adore la présentation des onglets de fonctionnalités en bas d'Instagram, fais pareil pour Passio. J'aime aussi l'idée que l'app prenne toute la place de l'écran, fais pareil. »

## Avant

Sous 1024 px, `#appNavV2` était une BANDE collée au bas de la coque (`flex-shrink: 0` dans la colonne flex), 66 px + barre d'accueil, sur toute la largeur, avec un libellé sous chaque icône, un trait violet au-dessus de l'onglet actif et un « Créer » en carré dégradé qui dépassait de 12 px vers le haut. Le contenu (`#appMain`) s'arrêtait au-dessus d'elle : une bande blanche de 66 px mangeait le bas de l'écran.

## Ce qui change (bloc `NAV-PILULE` en fin de `styles.css`, sous `@media (max-width: 1023px)`)

1. **La barre flotte** : dernier enfant flex de `.app-shell` avec une marge haute NÉGATIVE égale à sa place (flux net nul), à 14 px des bords de la colonne et 10 px au-dessus de la barre d'accueil, 62 px de haut, `border-radius: 999px`, fond blanc 95 % flouté, ombre portée. Elle sort du flux : `#appMain` prend toute la hauteur et **le contenu défile jusqu'au bas de l'écran, sous la pilule** — c'est le « plein écran » demandé.
2. **Icônes seules**, en encre sombre (`#1d1830`) ; l'onglet actif est posé sur une **pastille claire arrondie** (`#efecf5`), icône violette au trait plus épais — la mécanique d'Instagram. Le libellé reste dans le DOM et l'`aria-label` de chaque entrée le porte entier (lecteurs d'écran, Playwright).
3. **« Créer » est une pastille violette ronde de 40 px DANS la pilule**, plus un carré qui dépasse.
4. **`--nav-pilule-place`** = marge + hauteur + inset du bas : tout ce que la pilule occupe depuis le bas de la coque. **`#appMain::after` réserve exactement cette place** en fin de contenu, EN PLUS du `padding-bottom` propre à chaque écran — qui garde donc son sens d'avant (marge au-dessus de la barre) sans être réécrit nulle part.
5. **Le pied « Afficher N résultats » de la vue Filtre** (fiche 20, qui se comptait depuis les 62 px de l'ancienne barre) se pose désormais à `--nav-pilule-place − 4px`.
6. L'inset de la barre d'accueil passe par **`--nav-pilule-inset`** (= `env(safe-area-inset-bottom)`) : `env()` n'est pas injectable en test, la variable l'est.

## Invariants

- **Jamais `position: absolute` pour la pilule.** Sous WebKit (moteur de tous les navigateurs de l'iPhone), une pilule absolue calée sur le bas de la coque ne suit PAS la coque quand `--app-vh` rétrécit (barre d'URL, clavier) : mesuré en CI, coque à 640 px et pilule restée à 802 px. Dans le flux avec marge négative, elle suit — comme l'ancienne barre. Verrou : `cadrage.spec.js` « un viewport qui rétrécit » (socle WebKit).

- **Téléphone et tablette seulement** (< 1024 px). Au-delà, le menu latéral du bloc `ORDINATEUR-PLEINE-PAGE` (fiche 30) reste maître ; ce bloc n'y écrit rien.
- **z-index 45** : au-dessus du contenu défilant (sticky ≤ 6), SOUS l'inscription (50), l'accueil (60), les toasts (100 010) et toutes les surcouches (conversation 1200, feuilles, lecteurs). La conversation ouverte recouvre la pilule.
- Un élément qui doit se poser « juste au-dessus de la barre » se compte depuis `--nav-pilule-place`, jamais depuis une constante.
- Coupure : `localStorage.passio_ui_v2="0"` rend l'ancienne barre historique, comme avant (le bloc est entièrement sous `:root.passio-ui-v2`).

## Verrous

- `tests/e2e/cadrage.spec.js` (5, socle WebKit) : pilule à 10 px du bas sur trois téléphones, contenu jusqu'au bas du viewport, rattrapage d'un viewport qui rétrécit, et l'inset (forcé à 48 px) qui soulève pilule ET réserve de fin sans rogner la hauteur.
- `tests/e2e/lot51-grand-ecran.spec.js` ② : géométrie de la pilule sur téléphone (marges 14 / 10 px) et tablette (440 − 28 px), menu latéral inchangé à 1024 px.
- `tests/e2e/ui-v2-shell.spec.js` : cinq entrées nommées par leur `aria-label`, libellés masqués au téléphone, cibles ≥ 44 px.
