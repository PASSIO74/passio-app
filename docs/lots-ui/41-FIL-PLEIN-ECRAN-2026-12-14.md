# 41 — Le fil prend tout l'écran, comme Instagram (2026-12-14)

## La demande

Benjamin, le 2026-12-14, captures d'écran de Passio et d'Instagram à l'appui : « Je trouve que le contenu de notre app, photo etc, n'est pas assez visible sur l'écran du téléphone, fais comme Instagram, le contenu doit prendre tout l'écran. »

## Avant

Sur téléphone, chaque publication du fil était une carte blanche à 16 px des bords, avec cadre, ombre, arrondi de 16 px et 16 px de marge intérieure. Le média, arrondi lui aussi, n'occupait donc que ~324 px sur 390. Le texte passait AVANT le média, et les actions tombaient souvent sous la barre du bas.

## Ce qui change (bloc `FIL-PLEIN-ECRAN` en fin de `styles.css`)

Sous `@media (max-width: 599px)` et `:root.passio-ui-v2` seulement :

1. `#feedList` sort de la marge de `#appMain` (`margin: 0 -16px`) ; ses enfants qui ne sont pas des publications (bobines, passionnés à découvrir, séparateur) reprennent 16 px de marge.
2. La publication perd cadre, ombre et arrondi ; les publications sont séparées par un filet.
3. Le média va d'un bord à l'autre, sans arrondi ni bordure, jusqu'à `125vw` de haut (le 4:5 d'Instagram). Il reste en `object-fit: contain` : la photo est toujours ENTIÈRE (verrou `photo-entiere.spec.js`).
4. Ordre d'Instagram par `order` CSS, sans toucher au DOM de `renderPostHTML` : en-tête, média, actions, texte, puis le reste.

## Défaut révélé en chemin

L'aide « Touche le nom pour voir son profil » (`feed_auteur`, position fixe) restait à l'écran quand le fil se vidait sous un filtre. Avec la nouvelle géométrie, elle tombait pile sur le bouton « Voir tout mon fil » de l'écran vide (`feed-envie-filtre.spec.js` ⑤ rouge en CI). `renderFeed` la referme désormais dans sa branche « fil vide » : sa cible n'existe plus.

## Invariants

- Le DOM de la carte ne bouge pas : les tests, la page de la publication et la tablette lisent toujours l'ordre d'origine.
- Tablette et ordinateur (≥ 600 px) : carte encadrée inchangée.
- Coupure : `localStorage.passio_ui_v2="0"` (le bloc est entièrement sous `:root.passio-ui-v2`).

## Verrou

`tests/e2e/fil-plein-ecran.spec.js` (2) : carte et média à 0 px du bord et à la largeur de l'écran sur téléphone, arrondis à 0, `contain`, ordre en-tête < média < actions < texte ; cadre conservé à 768 px.

## Suite du 2026-12-15 — « Aimé par … » et repartages

Benjamin, captures du fil à l'appui : « Aimé par toi doit être sous les like et plus petit de partout » + « applique tes remarques ».

- Le lot rangeait tout ce qui n'était pas en-tête, média, actions ou texte au rang 5 : « Aimé par … » tombait donc APRÈS le texte, et la carte citée d'un repartage APRÈS les cœurs, sous un vide (le média du repartage est vide).
- `.post-aime-par-holder` passe au rang 3 (il suit les actions dans le DOM, donc juste dessous) ; `.post-citee` au rang 2, à la place du média, avec 12 px de marge latérale (c'est une carte, pas un média bord à bord).
- `.post-aime-par` passe de 12 à 11 px partout, puis à 10 px le même jour (« encore plus petit ») ; la ligne garde 28 px de haut et son `::after`, donc la cible tactile ne bouge pas.

Verrous : `fil-plein-ecran.spec.js` ⑤ ⑥, `post-likers.spec.js` ⑨ (≤ 10 px).

## Suite du 2026-12-15 (2) — le texte AU-DESSUS des actions

Benjamin, capture d'une publication SANS média : « Pourquoi les like etc sont sur le texte ? Mets-les dessous. » L'ordre Instagram (actions puis texte) collait les cœurs juste sous l'en-tête d'un post texte, au-dessus de ce qu'ils commentent.

- `.post-body` passe du rang 4 au rang 3 : il précède les actions dans le DOM, donc l'ordre devient en-tête, média (ou publication citée), texte, actions, « Aimé par … » — pour toutes les publications, avec ou sans média.

Verrous : `fil-plein-ecran.spec.js` ① (média < texte < actions), ⑤ (texte au-dessus des actions), ⑦ (post sans média).

## Suite du 2026-12-15 (3) — le profil prend la même présentation

Benjamin, capture de l'onglet « Publications » de son profil : « fais la même présentation du contenu sur le profil que le fil (même mise à jour que dernièrement) ». Les publications du profil gardaient la carte encadrée à 16 px des bords.

- Bloc `PROFIL-PLEIN-ECRAN` (juste après `FIL-PLEIN-ECRAN`) : mêmes règles, sur `#screen-profiles #myPosts` (mon profil, dans `#appMain`, sortie de 16 px) et `#visitedContent` (profil d'un autre compte, dans la modale, sortie de 18 px). Les enfants qui ne sont pas des publications (état vide, grille des photos) reprennent la marge.
- Même ordre : en-tête, média (ou publication citée), texte, actions, « Aimé par ». Téléphone seulement, sous `:root.passio-ui-v2`.

Verrou : `tests/e2e/profil-plein-ecran.spec.js` ① ② ③.
