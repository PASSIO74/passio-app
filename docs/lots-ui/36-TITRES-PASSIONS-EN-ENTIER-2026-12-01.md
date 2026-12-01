# 36 — Titres de passion écrits en entier sur les bulles (2026-12-01)

## La demande

Benjamin, le 2026-12-01, capture du profil de Mag (Android) à l'appui : « Affiche les titres des passions en entier sur les bulles de passion, que l'on puisse tout lire ». Sur la capture, le rail du profil visité disait « Formation con… », « Apprendre à l'… », « Vendre de la f… » — pour 🎓 Formation continue, 🎓 Apprendre à l'âge adulte et 🚀 Vendre de la formation.

## Ce qui a été mesuré (avant)

Le libellé de `passionTileHTML` (app-02), composant unique des trois rails — Fil (`#profileStrip`), mon profil (`#v9ProfilePassions`), profil visité (`#visitedPassions`) — tenait sur UNE ligne : `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`. Le titre complet n'existait qu'au survol (`title`), que le doigt ne connaît pas.

Sur les 5 001 titres du référentiel plat (Chromium, police système, graisse 600 du rendu, libellés posés dans le vrai rail) :

| Rail | Libellé | Titres rognés |
|---|---|---|
| Profil visité | 76 px, 10,5 px | 2 739 (55 %) |
| Mon profil | 70 px, 10 px | 2 868 (57 %) |
| Fil | 58 px, 9,5 px | 3 301 (66 %) |

Le plus long titre fait 41 caractères (« Traceurs et objets connectés du quotidien ») ; aucune largeur de bulle ne l'aurait tenu.

## Ce qui change

1. **Le titre revient à la ligne, en entier** (`.profile-tile-label`, styles.css), centré sous la vignette. La bulle garde sa largeur FIXE et ÉGALE : c'est la HAUTEUR du rail qui suit le plus long titre de la rangée.
2. **Le libellé couvre toute la largeur de sa bulle** : `max-width` = largeur de la bulle (84 / 74 / 62 px au lieu de 76 / 70 / 58) et `margin-inline: -5px` sur le padding et la bordure transparente de la bulle, dont la boîte de contenu ne fait que 74 / 68 / 56 px. Rogné, le libellé pouvait s'arrêter avant le bord ; revenu à la ligne, chaque pixel est une lettre de plus par ligne. Les bulles ne bougent pas, et l'écart entre deux libellés reste celui des bulles (14 / 8 / 10 px). Répartition mesurée : une ou deux lignes pour 97,2 % des titres sur le profil visité, 95,4 % sur mon profil, 90,1 % sur le Fil ; quatre lignes au plus (3, 9 et 35 titres).
3. **Césure bornée** pour le mot qui ne tient pas sur une ligne (`hyphens: auto`, document en `lang="fr"`) : bornée à 5 lettres de part et d'autre — `hyphenate-limit-chars: 10 5 5` (Chromium, Firefox) et `-webkit-hyphenate-limit-before/after: 5` (Safari, qui n'a pas la première). Sans borne, un mot court qui tenait sur sa ligne était coupé pour remplir la précédente (« Forma-tion continue »).
4. **`overflow-wrap: anywhere` en filet**, pour un mot que la césure ne sait pas couper (nom propre, titre créé par un membre, « Zzzz… ») : il se casse dans sa bulle au lieu de déborder sur la voisine. Reste coupé n'importe où, sous Chromium : 3 titres sur le Fil (« Chantournage », « Émerveillement », « Championnats de mémoire »), aucun sur les profils.
5. **Pas de `text-wrap: balance`** (présent au premier jet, retiré en contre-revue). Chromium équilibre en utilisant AUSSI les coupures de secours d'`anywhere` et de la césure : il cassait des mots qui tenaient (« Gymnastique / artist / ique féminine »), mesuré sur 37 à 51 titres selon le rail, contre 18 à 24 coupures « pour remplir la ligne » sans lui — les seules qui restent, et elles portent un tiret.
6. **Le libellé coché ne grossit plus et ne change plus de graisse.** Il passait à 12,5 / 11,5 / 11 px et de la graisse 600 à 800 : sur un titre qui revient à la ligne, ça redécoupe le titre sous le doigt. Mesuré : 21 à 26 % des titres changeaient de nombre de lignes une fois cochés à cause de la taille, encore 3 à 4 % à cause de la seule graisse — « Gymnastique » tenait sur sa ligne du Fil et devenait « Gymnas-tique », et le rail sautait d'une ligne (sur mon profil, la page entière suivait). Taille et graisse sont donc constantes (graisse 600 en ligne, dans `passionTileHTML` et `_syncVisitedUI`) ; l'accent de la bulle cochée vient d'un trait `-webkit-text-stroke: 0.45px` (lu par les trois moteurs, il épaissit le dessin sans changer la chasse), de la couleur, de l'anneau et du `scale(1.07)`.
7. **Mon profil tient toujours sur une page : la hauteur du rail est MESURÉE.** `--espace-profil` et la borne de survie de `--couverture-profil` supposaient un rail de 65 px ; avec un titre de quatre lignes il en fait 101. `_suivreRailProfil(rail)` (app-06, appelée par `renderProfilePassionRail`) pose `--rail-profil` sur `#screen-profiles` par un `ResizeObserver` — même mécanique que `--corps-carte-profil` (lot 31). Les constantes perdent ces 65 px : 331 → 266 + `var(--rail-profil, 65px)`, 349 → 284 + `var(--rail-profil, 65px)`. Un rail à une ligne mesure EXACTEMENT 65 px : rien ne bouge tant qu'aucun titre ne revient à la ligne.
8. **`.profile-strip` en `overflow-y: hidden`.** `overflow-x: auto` faisait calculer `overflow-y: auto` : la bulle cochée d'un titre de quatre lignes, à `scale(1.07)`, dépassait d'1 px le bas du rail de mon profil (2 px de marge) — `scrollHeight` 102 pour 101, le rail se laissait défiler d'un pixel en hauteur. Le découpage est le même qu'avant ; seul ce défilement disparaît (un défilement par programme reste possible : négligeable).

## Ce qui ne change pas — et pourquoi

- La largeur fixe et égale des bulles (jamais `flex: 1 1 0`, défaut du 2026-09-02), le centrage par marges `auto` quand la rangée tient (jamais `justify-content: center`), le départ à 0 quand elle déborde, la 5e bulle entamée de mon profil (lot 31).
- La taille du libellé (10,5 / 10 / 9,5 px).
- Le markup de `passionTileHTML` : aucun `span` ajouté, `textContent` du libellé inchangé (l'état vide du profil visité le lit pour nommer le filtre).
- Pas de `-webkit-line-clamp`, pas d'ellipse : la demande est de TOUT lire.

## Limites documentées

- **Petits écrans, mon profil** (mesures de la contre-revue, bio de Benjamin et une photo ; valeur = px sous la barre du bas, à nombre de lignes du plus long titre) : 375 × 667 tient jusqu'à deux lignes, +0,5 avec trois, +12,5 avec quatre ; 360 × 640 débordait déjà de 3,5 avant le lot (une ligne), +15,5 / +27,5 / +39,5 avec deux, trois, quatre lignes ; 320 × 568 avait déjà les ONGLETS 13,5 px sous la barre avant le lot, +25,5 / +37,5 / +49,5 ensuite. La couverture y est à son plancher (140 px, l'avatar) et les écarts à 6 px : il n'y a plus de marge ailleurs. La rangée revient au premier défilement, et les onglets restent collants. 390 × 693 et au-dessus, 360 × 740, 412 × 915 : environ 10 px de garde.
- **Le haut du Fil grandit** d'une ligne de libellé (≈ 11 px) par ligne de titre au-delà de la première, sur la bulle la plus haute de la rangée — même hors champ. UI-7 avait compacté ce rail (« le haut du Fil prenait trop de place ») : arbitrage produit à confirmer à l'usage.
- **Firefox ne coupe pas un mot à majuscule** (choix délibéré du navigateur depuis sa version 68, sauf en allemand) : pour lui, un premier mot trop long passe par le filet `anywhere`. Safari et Chrome coupent les mots à majuscule.
- **WebKit n'était pas installable** dans l'environnement du lot. Ce qu'on sait : les propriétés `-webkit-hyphenate-limit-*` existent dans WebKit ; `anywhere` y est pris en charge depuis Safari 15.4 ; le défaut où `overflow-wrap` passait avant la césure (WebKit, bug 222548) est corrigé depuis 2021 (r274008). À regarder sur un iPhone : le Fil, « Électrostimulation ». La suite n'est pas au socle `SUITES_WEBKIT`, et ses seuils (lignes, hauteurs) dépendent de la police : à recalibrer si elle y entre.

## Pièges

- **Césure + équilibrage = mots cassés pour rien.** Avec `text-wrap: balance`, Chromium utilise toutes les occasions de coupure, césure et `anywhere` comprises, même quand le mot tenait. Pas d'équilibrage, et une borne de césure.
- **Le libellé n'a pas la largeur de son `max-width`.** Sa place est la boîte de CONTENU de la bulle (padding et bordure transparente déduits) : 74 / 68 / 56 px. Il ne l'atteignait qu'en `nowrap`, en débordant ; revenu à la ligne, il s'y arrêtait. D'où les marges négatives.
- **La graisse aussi change la chasse.** 600 → 800 redécoupait 3 à 4 % des titres : un accent de sélection doit épaissir le DESSIN (`-webkit-text-stroke`), pas la graisse.
- **Mesurer le texte, pas la boîte** : sous l'ancienne règle, la BOÎTE du libellé tenait dans la bulle ; c'est le texte, rogné par `overflow: hidden`, qui la dépassait. Le verrou mesure une plage sur le nœud texte.
- **`offsetHeight`, pas le rectangle** : la bulle cochée est à `scale(1.07)` (style en ligne), ce qui agrandit son rectangle sans toucher à sa mise en page.
- **Le référentiel arrive APRÈS le premier rendu** : tant qu'il n'est pas chargé, la bulle dit « ✨ Passion » (une ligne), puis `repeindreLesRails` réécrit les vrais titres — le rail change de hauteur après coup, et c'est le `ResizeObserver` qui suit. Un test attend les titres et la variable, jamais un délai.
- **Le rail est un nœud qui peut être recréé** (coupure d'UI-8) : `_suivreRailProfil` suit le nœud COURANT ; un rail retiré efface `--rail-profil` (la formule retombe sur ses 65 px).
- **`scrollHeight` ne dit pas si l'on peut défiler** : avec `overflow-y: hidden` il compte encore le débordement. Le verrou lit `overflowY`.
- **`min-width: 0` sur `.profile-tile` reste inerte** : un `width` déclaré plafonne déjà le minimum automatique d'un flex item. C'est `overflow-wrap: anywhere` qui garde le texte dans la bulle.

## Verrous

`tests/e2e/titres-passions-entiers.spec.js` (13) — ① ② sur les trois rails, chaque titre entier (ni rogné en largeur ni en hauteur, texte dans sa bulle), même un titre insécable venu d'un autre compte, le plus long sur trois lignes ou plus, un titre court sur une, les trois titres de la capture sur deux lignes, toutes les bulles de même largeur et le libellé à la largeur de la bulle ; sur le Fil, « Électrostimulation » coupé en morceaux de cinq lettres au moins ; ③ cocher ne change ni la taille ni le nombre de lignes du titre (mon profil, profil visité, et « Gymnastique » sur le Fil) ; ④ mon profil tient sur une page avec SA bio et un titre de quatre lignes à 844, 765 et 693, avec des titres de deux lignes à 667 ; à 667 avec quatre lignes, la photo cède jusqu'à son plancher et les onglets restent à l'écran ; ④ bis un rail d'une ligne mesure 65 px ; ⑤ aucun rail ne défile en hauteur ; ⑥ aucun mot qui tient n'est coupé (« Formation continue », « Gymnastique artistique féminine », « Préparation physique ») sur les trois rails, césure posée et bornée, pas d'équilibrage ; ⑦ un rail recréé est re-mesuré. Les erreurs JS de la page sont collectées et doivent être nulles.

**Réinjections, chacune rougit son cas** : `text-wrap: balance` remis (⑥) ; borne de césure retirée (⑥) ; `overflow-wrap: anywhere` retiré (① profil visité, le titre insécable) ; `hyphens: manual` (⑥) ; `_suivreRailProfil` qui ne suit que le premier rail (⑦) ; graisse 800 au toucher (③, « Gymnastique » sur le Fil) ; largeur d'avant 76 / 70 / 58 px (① ②). **Sans la mesure du rail**, les cas ④ rougissent — la rangée de formats passait 23 à 25 px sous la barre à 844, 765 et 693. **Sur le code d'avant**, les 11 cas du premier jet rougissaient tous.

## Contre-revue

Faite par un agent de relecture distinct de l'auteur, sans accès à son raisonnement, à la demande explicite de Benjamin (« fait les contre revu ») ; ses constats ont été vérifiés avant d'être appliqués. Aucun P0–P2. Repris : la largeur perdue du libellé (P3), les coupures sans tiret sur le Fil (P3 — traitées par la largeur pleine et le retrait de l'équilibrage, la proposition « borne 6 4 3 sur le Fil » ayant été mesurée NUISIBLE avec l'équilibrage : « Randonn-ée », « Format-ion »), les limites des petits écrans (P3, chiffrées ci-dessus), les verrous qui restaient verts sur réinjection (P3), le saut à la graisse (P4), le commentaire faux de `min-width` (P4), les chiffres d'« avant » (P4), la section « Livraison » (P4). Laissé : `.psel-tile-plus`, règle CSS préexistante sans émetteur, hors du lot.

## Livraison

Une seule PR : le lot (styles.css, app-02, app-04, app-06, cette fiche, l'INDEX) et son verrou e2e. `tests/e2e/*` étant un périmètre critique, la contre-revue est publiée sur la PR, ancrée sur son dernier commit.
