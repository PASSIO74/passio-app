# 45 — Sur ordinateur, un site en colonnes (2026-12-30)

> Numéro 45 : la fiche 44 est prise par le lot « Statistiques » (PR #1626, ouverte le même jour).

## La demande

Benjamin, le 2026-12-30 : « il faut retravailler la page web de l'app sur PC, fais une refonte complète, inspire-toi de LinkedIn : montre-moi des screens avant mise en ligne », puis « travaille uniquement sur la version PC, on ne touche pas la version mobile ». Écrans montrés, validés (« Parfait, mets en ligne »).

## Avant

Depuis le 2026-11-14 (fiche 30), à partir de 1024 px : un en-tête pleine largeur, un menu latéral à gauche (248 px), le contenu dans une colonne de lecture de 760 px. Le reste de la fenêtre était vide ; rien à droite ; Messages en une colonne.

## Ce qui change, à partir de 1024 px de large

La disposition est celle d'un réseau professionnel : tout se lit en haut et en colonnes.

- **L'en-tête** (60 px, page centrée de 1180 px) : le logo, un **champ de recherche** (c'est le bouton loupe, `#topbarExplorer`, qui prend la forme d'un champ : il ouvre Explorer, le curseur dans la recherche), les **destinations** (Découvrir, Rencontrer, Messages, Profil : icône au-dessus du libellé, l'écran courant souligné), la cloche, le menu, puis **« Créer »**.
- **Le Fil** en trois colonnes : à gauche **ma carte** (couverture, photo ou initiales, nom, première ligne de la bio, abonnés · abonnements · publications) et **mes passions** ; au centre la carte **« Partager »**, les commandes du fil dans une carte, les stories dans la leur, les publications ; à droite **les prochaines sorties**, **des passions à découvrir**, **des passionnés à découvrir** et le pied de page (À propos, Aide, Confidentialité, Conditions, Mentions légales, Inviter).
- **Profil** : l'écran large (couverture de 212 px, nom en 24 px, statistiques groupées à gauche, passions dans une carte) et la colonne de droite.
- **Rencontrer** et **Explorer** : ma carte à gauche, l'écran sur le reste (les activités restent sur deux colonnes).
- **Messages** en **deux volets** : la liste à gauche (372 px), la conversation à droite ; sans conversation ouverte, le volet de droite le dit.
- **Studio** : le formulaire dans une carte centrée de 760 px.
- **Fiches** (publication, activité) : des pages centrées sous l'en-tête ; l'image d'une activité fait la largeur de son texte.
- Entre **1024 et 1199 px**, la colonne de droite se retire. Sous 1024 px, **rien** ne change sur un téléphone ou une tablette ; sur un **ordinateur**, la disposition tient jusqu'à 500 px de fenêtre — voir « La fenêtre étroite d'un ordinateur », plus bas.

## Le code

- **`js/ordinateur-colonnes.js`** (IIFE `window.PassioOrdinateur`). Il pose la classe racine `passio-pc-colonnes`, crée dans `#appMain` les deux colonnes (`#pcGauche`, `#pcDroite`), la carte `#pcComposer` et le volet vide `#pcVoletVide`, ajoute le mot du champ de recherche, et peint les cartes. **Il n'écrit rien** (ni état, ni stockage, ni base) : chaque carte lit ce que l'application sait déjà (`state`, `passionsVivantes()`, `allEvents()`, `passionsAvecPublications()`, les cartes peintes du fil par `findPostAnywhere`) et chaque geste rouvre une porte existante (`goTo`, `openEventDetails`, `openPassionExplorer`, `openUserProfile`, `ouvrirStudioPublication`, `openCreateEvent`, `PassioUIV2.openCreateSheet`, `openFollowersList`…). Sur un téléphone ou une tablette il ne fait **rien** : ni classe, ni nœud, ni observateur (sous 1024 px, il n'agit que sur un ordinateur — « La fenêtre étroite »).
- **Bloc `ORDINATEUR-COLONNES`** en fin de `styles.css`, sous `@media (min-width: 1024px)` et la classe racine (les règles de la fenêtre étroite, à la fin du bloc, vivent sous la classe `passio-pc-etroit`). Il **complète** le bloc `ORDINATEUR-PLEINE-PAGE`, qui reste la disposition servie quand le lot est coupé.
- **La navigation n'est ni déplacée ni recréée** : `#appNavV2` reste frère du contenu ; la grille de la coque le pose **par-dessus** la ligne de l'en-tête. Mêmes écouteurs, même état actif (`goTo`), même pastille de messages non lus.
- **Aucun script ne suit la navigation** : `:has()` lit l'écran actif (`.app-main:has(> #screen-feed.active)`…) et place colonnes et écran.
- Coupures : `localStorage.passio_pc_colonnes = "0"` ou `window.PASSIO_PC_COLONNES = false`. Le lot ne se pose pas non plus si UI-1 est coupé (`passio_ui_v2 = "0"`) : la navigation de l'en-tête EST la barre V2.
- Télémétrie : `tel.action("pc_colonne", { cible })`, `cible` d'une liste fermée (jamais un contenu).
- `scripts/build.js` : la page compte un script de plus (49, 50 avec `cibleUrl`). Le nombre est figé à **trois** endroits, tous mis à jour : `attendus` dans `scripts/build.js`, le plafond de `tests/e2e/csp-locale.spec.js`, et `tests/unit/integrite-app.test.mjs` (③ et ⑧). Le script est intégré et empreinté dans la balise de politique de la page, comme les 48 autres.
- Libellés ajoutés aux dix dictionnaires `data/i18n/` (32, dont les deux messages de repli des gestes).
- **Trois points de l'application préviennent les cartes** (`window.PassioOrdinateur.rafraichir()`, sous garde, inerte sur un téléphone, une tablette et sous coupure) — parce que ce qu'ils changent ne repeint aucun des nœuds que le module observe :
  - **`saveState` et `saveStateNow`** (app-02a) : tout changement de `state` finit par un enregistrement — abonnement (geste, verdict, retour arrière), abonnements lus en base, blocage, promotion d'une demande par notification, réponses aux sorties relues. Un crochet au point d'enregistrement plutôt qu'un par chemin d'écriture : la seconde passe de revue en avait déjà trouvé trois que les crochets par chemin oubliaient (suivre depuis un live, promotion par notification, blocage sans publication dans le fil) ;
  - **`_applyUserState`** (app-02a) : l'état REMPLACÉ par celui du serveur (hydratation, rejeu d'une file hors ligne) n'enregistre rien — mesuré : la carte gardait « 0 abonnement » après l'arrivée d'un abonnement connu du serveur ;
  - **`fusionnerEvenementsServeur`** (app-08j), quand la liste a changé : les activités du serveur ne passent pas par l'enregistrement de l'état.
- Les cartes se recalculent aussi **au changement d'écran** (un observateur sur la classe des `.screen`) et **au retour de la page au premier plan** — une signature par carte, donc rien n'est réécrit si rien n'a changé.
- `rafraichir` sort pour le prix de deux lectures de propriété sur un téléphone (les requêtes de largeur et de souris sont créées une fois, lues avant tout accès au stockage), et **un rappel reçu pendant la peinture est ignoré** (`enPeinture`) : une aide lue par un peintre qui enregistrerait l'état ne peut pas relancer la peinture sans fin.

## Les pièges

- **Une carte qui rogne son contenu compte pour ZÉRO dans la hauteur de sa rangée.** `#appMain` est une grille de hauteur bornée (c'est le conteneur défilant) : la contribution minimale d'un élément en `overflow: hidden` y vaut zéro, et la rangée « Partager » faisait 34 px pour une carte de 120 — la carte recouvrait le haut du fil. `#pcComposer` est en `overflow: visible`.
- **Le repère d'un `position: sticky` est le haut du CONTENU du conteneur défilant** (sous sa marge intérieure de 24 px), pas son bord : `top: 0` colle la pile à sa place.
- **Une colonne plus haute que l'écran se colle par le bas** : `--pc-colle` (posé par le module sur la colonne) vaut `min(0, hauteur visible − 48 − hauteur de la pile)`. Recalculé par un `ResizeObserver` (les piles, `#appMain`) — jamais au défilement, jamais sur `requestAnimationFrame`.
- **La conversation refermée doit SORTIR DU CADRE par la droite**, comme sur téléphone. `saisieEnCours` (`pwa-detect.js`) retient une mise à jour tant qu'un champ rempli est dans le cadre de `.app-shell`, et lit sa position HORIZONTALE. Une première version masquait le panneau sur place (`visibility: hidden`) : `#convFpInput`, resté rempli après la fermeture, retenait la mise à jour pour toujours (`pwa-maj-pendant-appel` ⑧, à 1280 px). Le panneau s'efface à sa place (140 ms) PUIS saute hors champ (`transform` différé).
- **Le « trou » de la barre de navigation.** `#appNavV2` couvre la moitié droite de l'en-tête ; il est en `pointer-events: none` (ses entrées en `auto`), et la marge de « Créer » laisse voir la cloche et le menu de l'en-tête, dessous. Les largeurs sont des variables (`--pc-item`, `--pc-outil`, `--pc-creer`) lues des deux côtés ; le test ① touche chaque commande par `elementFromPoint`.
- **La barre de défilement décale le contenu** : `--pc-barre` (10 px, 0 sur écran tactile) est retirée de la marge de l'en-tête, pour que le logo et la colonne de gauche partent du même pixel.
- **`--pc-rail` vaut 0** sous la classe : tout ce qui se calait sur le menu latéral (fiches, toasts, pied des filtres) part du bord, sans autre règle. Le pied « Afficher N résultats » de Rencontrer est recalé sous la colonne de l'écran.
- `styles.css` est en CRLF : le bloc est ajouté en binaire.
- La carte « Passionnés à découvrir » **ouvre le profil**, elle ne propose pas « Suivre » : `toggleFollowUser` exige des boutons enregistrés, et cinq surfaces peignent déjà l'état de suivi.
- **« Passionnés à découvrir » existait déjà DANS le fil** (module UI-2, inséré après la quatrième publication dès deux candidats). Les écrans montrés ne descendaient pas jusque-là : le même titre s'affichait deux fois, avec deux listes (le module du fil propose aussi les personnages d'exemple, la carte non — on ne peut pas les suivre). À partir de 1200 px, quand la carte est peinte, le module du fil se retire (`:has(> .pc-droite .pc-gens:not([hidden]):not(:empty))`) ; sans carte, ou sous 1200 px, il reste. **Avant d'ajouter une carte, chercher son titre dans tout le dépôt.**
- **Une carte ne se repeint que si quelque chose la prévient.** Le module observe quatre nœuds ; un abonnement ne repeint que ses boutons, et les activités du serveur ne repeignent rien hors de « Rencontrer ». Mesuré fil au repos, sans le correctif : la carte gardait ses exemples après l'arrivée des vraies sorties, et la personne qu'on venait de suivre restait proposée (contre-revue du 30/12).
- **Prévenir au point d'ENREGISTREMENT, pas à chaque chemin d'écriture.** La première réparation posait un crochet dans `_peindreBoutonsSuivi` et `_fusionnerSuivisServeur` ; la relecture a trouvé aussitôt `_vliveToggleFollow`, `mergeSupaNotifs` et `blockUser`, qui écrivent les mêmes listes ailleurs. Tous finissent par `saveState()` : c'est lui qui prévient.
- **`npm run verif` ne lance pas toutes les suites unitaires ; la CI, si** (`node --test "tests/unit/*.test.mjs"`, 2 167 tests). `tests/unit/integrite-app.test.mjs` figeait encore 48 et 49 : rouge en CI, vert au poste. Avant de pousser un lot qui touche le build, lancer cette commande-là.
- **Un test « la carte suit » passe aussi par hasard.** Dans les secondes qui suivent le démarrage, le fil bouge tout seul (14 ms après la fusion, mesuré) et repeint les cartes : la première version du cas ⑬ restait VERTE avec le défaut réinjecté. Chaque mesure tient désormais dans UN appel synchrone qui compte les rappels.
- **`safeUrlAttr` échappe pour un ATTRIBUT HTML** (`&` devient `&amp;`). Dans un gabarit, l'analyseur HTML redécode ; dans une valeur posée par le CSSOM (`n.style.backgroundImage`), personne — une adresse à plusieurs paramètres partait avec `&amp;`. `adresseCss` défait cet échappement-là après la validation (`&amp;` en dernier), puis **encode** (`%22`, `%5C`, `%0C`) ce qui refermerait `url("…")` — le saut de page compris, qui termine aussi une chaîne CSS. Encoder et non retirer : une image `data:` écrite avec des guillemets reste la même image. Et `fondImage` ne rend vrai que si le style a GARDÉ la valeur (sinon : une bulle vide, sans photo ni initiales).
- **La photo d'un auteur se lit comme dans le fil** : le cache vivant (`userById`), sinon `authorAvatar`, rendu par le serveur avec la publication. Sans ce repli, un auteur absent du cache s'affichait en emoji.
- **Le nombre de scripts intégrés est figé à TROIS endroits** : `attendus` dans `scripts/build.js` (le build échoue), le plafond de `csp-locale.spec.js` et `tests/unit/integrite-app.test.mjs` (deux suites qu'on ne lance pas par réflexe). Un `<script src="js/…">` de plus met les trois à jour dans le même lot.

## Les verrous

- **`tests/e2e/ordinateur-colonnes.spec.js`** (34 : 15 pour les colonnes, 19 pour la fenêtre étroite — ⑮ à ㉕, détaillés plus bas) : ① en-tête, trois colonnes, chaque commande atteignable, rien ne déborde ; ② les cartes et leurs gestes ; ③ prochaines sorties (jamais annulée, terminée, privée sans moi, ni celle d'un compte bloqué ; les vraies d'abord) ; ④ contenu d'un membre jamais interprété, adresse de photo hostile refusée, adresse à plusieurs paramètres demandée telle quelle ; ⑤ la place de chaque écran ; ⑥ Messages en deux volets, la navigation referme la conversation ; ⑦ les colonnes restent à l'écran au défilement ; ⑧ 1024 px ; ⑨ le seuil dans les deux sens ; ⑩ le téléphone ; ⑪ les deux coupures, ⑪ bis UI-1 coupé ; ⑫ sans compte ; ⑬ les cartes suivent l'application sans qu'on les rappelle (activités du serveur, état enregistré par ses deux portes, abonnement, refus du serveur, abonnements lus en base, état remplacé par celui du serveur) et la peinture ne se rappelle pas elle-même ; ⑭ « Passionnés à découvrir » n'est écrit qu'une fois.
- **Onze défauts réinjectés, onze fois rouge** : la fusion des activités, `saveState`, `saveStateNow`, puis l'état remplacé, sans prévenir, et la peinture qui se rappelle elle-même (⑬) ; le guillemet et le saut de page retirés au lieu d'être encodés, l'adresse laissée échappée pour le HTML, l'adresse non validée, la photo d'auteur ignorée hors du cache (④) ; la sortie d'un compte bloqué montrée (③) ; le module du fil non retiré (⑭).
- **`tests/e2e/lot51-grand-ecran.spec.js`** (6) pose la coupure et GARDE ses assertions : le drapeau rend la disposition du 2026-11-14 à la mesure près.

## Les mesures

- Les deux suites du lot : 21 sur 21 sur les sources ; avec `csp-locale` (3), `audit-2026-11-perf-dist` (5) et les trois suites de la passe « Gates artefact » (`release-integrity`, `passion-context`, `smoke`), 41 sur 41 sur l'artefact de production MINIFIÉ (`PASSIO_CIBLE=dist PASSIO_MINIFIER_APP=1`). ⚠️ Sans `PASSIO_MINIFIER_APP=1`, le budget du bloc app (3,5 Mo) est rouge sur `main` aussi (4,6 Mo non minifiés) : ce n'est pas une mesure.
- `npm run verif` vert ; **toutes** les suites unitaires (`node --test "tests/unit/*.test.mjs"`) : 2 167 sur 2 167 ; les onze audits statiques de la CI, un par un : verts.
- Suites voisines, vertes sur le code final : à largeur d'ordinateur (`contextual-nav`, `profil-ergonomie`, `rencontrer-ergonomie`, `pwa-maj-pendant-appel` — dont le cas ① a échoué une fois sur cinq passes, sur un cas à 390 px que le lot n'atteint pas, et repasse seul quatre fois sur quatre) ; le fil et ses modules (`ui-v2-feed`, `ui-v2-shell`) ; suivre (`parcours-suivre`, `suivre-compte-prive`, `doubles-ecritures`, `suivi-bouton-profil-visite-doublon`, `bobine-suivre-retour-creer`, `fil-suivi-garantie`) ; activités du serveur (`irl-invitation-hors-liste`, `rencontrer-activites-serveur`, `feed-activite-relue`, `feed-irl-bridge`) ; scripts et poids de la page (`csp-locale`, `app-scripts-par-fichier`, `version-skew`, `gate-sans-app`, `perf-ios`, `paiements`, `telemetrie-priorite-sobriete`) ; langues (`langue-interface`).
- **Le téléphone n'est pas touché, au pixel près.** `main` et la branche comparées avec une horloge figée, à 390 × 844, 820 × 1180 et 1000 × 768, sur douze écrans (fil, fil défilé, profil, Rencontrer, Messages, Explorer, Studio, conversation, fiche de publication, fiche d'activité, feuille « Créer », paramètres). Sous 1024 px : ni classe, ni nœud du lot, aucune erreur JS. Selon la passe, 32 à 36 captures identiques sur 36 ; les autres ne diffèrent que dans le bruit de l'outil — vignettes et transition de la première bulle du fil (écart maximal de 43 par canal), une bande à un niveau d'écart sur 255 — et **`main` comparée à ELLE-MÊME en produit autant** (témoin de la dernière passe : 34 sur 36, sur les mêmes captures).
- **La coupure rend l'état d'avant, au pixel près** : branche coupée contre `main` à 1440 × 900 et 1100 × 720, 22 captures identiques sur 24 à chaque passe ; les deux autres diffèrent dans la seule rangée des bulles du fil (écart maximal de 33 par canal, aucune géométrie).
- Contrôle à l'écran à 1440 × 900, 1366 × 768 et 1024 × 768 : fil, profil, Rencontrer (liste, agenda, carte, filtre), Messages, conversation, Explorer, Studio, fiche de publication, fiche d'activité, feuille « Créer », notifications, paramètres, profil visité, « Mes passions », page d'une passion, toasts, visiteur sans compte, accueil, inscription, anglais et arabe, bandeau de session expirée.

## Ce qui n'est pas fait

- La coupure n'est pas dans la liste blanche des réglages distants (`COUPURES_AUTORISEES`) : elle se pose par appareil. L'y ajouter touche `supabase/functions/_shared/reglages.js`.
- Le pied de page et la carte « Partager » n'existent que sur le Fil ; le profil visité reste une fenêtre.
- WebKit (Safari, iPad en paysage) n'a pas été mesuré sur cette disposition : le socle WebKit de la CI tourne au gabarit iPhone. Sans `:has()` (navigateur d'avant 2023), tout reste en trois colonnes — étroit, jamais cassé.
- L'accueil (`#landing`) et l'inscription gardent la disposition du 2026-11-14 (sous 900 px, dans la fenêtre étroite d'un ordinateur, l'accueil passe sur une colonne).
- Le bandeau « Session expirée » se pose en bas de la fenêtre, sur toute la largeur (enfant non placé de la grille de la coque) — il y était déjà depuis le 2026-11-14, dans la colonne du menu. Le monter sous l'en-tête demande de décaler aussi les fiches et la conversation.

---

## La fenêtre étroite d'un ordinateur (demande du 2026-12-30 au soir, livrée le 31)

### La demande

Benjamin, capture à l'appui (l'application installée sur son PC, dans une fenêtre de 980 px : la colonne de téléphone de 440 px au milieu, la barre d'onglets en bas) : « ça marche en grand écran mais quand la fenêtre est petite il y a encore la formule mobile, fais en sorte que ça fonctionne même en petit écran ». La consigne du matin tient toujours : on ne touche pas la version mobile.

### Ce qui change

Sur un **ordinateur**, la disposition du site ne s'arrête plus à 1024 px : elle tient jusqu'à **500 px** de fenêtre, et se resserre par paliers.

| Largeur de la fenêtre | Ce qu'on voit |
| --- | --- |
| 900 à 1023 px | comme entre 1024 et 1199 px : ma carte à gauche, le fil sous « Partager » ; Messages en deux volets |
| moins de 900 px | une colonne (le Fil et « Partager » gardent 680 px, au milieu) ; la recherche redevient une loupe ; l'accueil passe sur une colonne |
| moins de 800 px | le nom « PASSIO » s'efface, le logo reste |
| moins de 760 px | Messages en un volet (la conversation recouvre la liste, sous l'en-tête) ; Rencontrer sur une colonne |
| moins de 720 px | « Créer » devient « + » |
| moins de 620 px | les destinations n'ont plus que leur icône (leur nom reste lu par un lecteur d'écran) |
| moins de 560 px | l'en-tête se resserre (destinations de 48 px, cloche et menu de 36 px) |
| moins de 500 px | la formule téléphone — la seule qui tienne à cette largeur, et un navigateur d'ordinateur ne descend pas en dessous |

Fenêtres, feuilles et menus restent ceux du site (centrés, 20 px de marge) ; la fiche d'une activité garde sa colonne de 680 px, alignée sur son image.

### Qu'est-ce qu'un ordinateur

Trois conditions, toutes requises (`ordinateur()` dans le module) :

1. **une souris** : `(hover: hover) and (pointer: fine)` ;
2. **un écran d'ordinateur** : `screen.width >= 1024` — l'ÉCRAN, pas la fenêtre : un appareil dont l'écran ne peut pas montrer la version PC n'en a jamais eu ;
3. **une fenêtre de 500 px au moins** : `(min-width: 500px)`.

Les deux premières ensemble : un téléphone à stylet se dit parfois « pointeur fin », et aucun téléphone n'a 1024 px d'écran ; un grand écran **au doigt** (tablette en fenêtre partagée) garde la formule tablette. ⚠️ Une **grande tablette** (iPad Pro 12,9 pouces : 1024 px d'écran ; tablette Android couchée) pilotée à la souris ou au pavé tactile, **si** son navigateur déclare ce pointeur comme pointeur principal, remplit les trois conditions : elle reçoit la disposition du site dans une fenêtre étroite. C'est voulu (une souris, un grand écran), mais ce n'est mesuré sur aucun appareil réel.

Le module écoute la requête de largeur (1024 px) et celle de la souris (`change`) : rétrécir la fenêtre sous 1024 px ou brancher une souris refait le point, **avant** le calcul des styles de l'image suivante — la fenêtre qu'on rétrécit ne montre jamais la formule téléphone entre deux. **Le plancher de 500 px et l'écran se relisent au redimensionnement** (`resize`) : l'écran n'a pas d'événement à lui, et le module compare ce qui est posé à ce qui devrait l'être (deux lectures de requête dans le cas courant) pour ne refaire le point que s'ils diffèrent — la fenêtre qui franchit 500 px, celle qui passe sur un écran de moins de 1024 px, un zoom qui change `screen.width`.

Ce qui retombe sur la formule téléphone sous 1024 px, **comme avant ce lot** (jamais un écran cassé) : un portable dont l'écran lui-même fait moins de 1024 px CSS (1366 × 768 réglé à 150 %), Firefox zoomé au point que `screen.width` passe sous 1024, un navigateur qui masque la taille de l'écran (`resistFingerprinting`).

### Le mécanisme : les requêtes de largeur sont RÉÉCRITES dans la feuille chargée

Toute la disposition ordinateur de `styles.css` est écrite sous `@media (min-width: 1024px)` (6 blocs, dont deux variantes — 950 lignes), et le téléphone a ses propres règles sous `(max-width: 1023px)` (2 blocs : la barre du bas en pilule, la feuille contextuelle) et `(max-width: 599px)` (6 blocs : le « plein écran » du téléphone — publications d'un bord à l'autre, barre de défilement masquée…). Recopier ces 14 blocs sous une classe aurait doublé 1 200 lignes, à tenir en double à chaque lot.

Dans la fenêtre étroite, le module **réécrit donc ces trois textes**, par le CSSOM (`rule.media.mediaText`), dans chaque feuille lisible :

- `(min-width: 1024px)` **tombe** : la règle s'applique (`all` si elle était seule ; `(min-width: 1024px) and (max-width: 1199px)` devient `(max-width: 1199px)`) ;
- une requête qui porte `(max-width: 1023px)` ou `(max-width: 599px)` devient **`not all`** : elle ne s'applique plus.

La cascade est alors **exactement** celle d'au-delà de 1024 px — celle qui est en ligne et éprouvée ; la fin du bloc `ORDINATEUR-COLONNES` n'y ajoute que ce qu'une fenêtre plus étroite demande, sous `:root.passio-pc-colonnes.passio-pc-etroit`. Le texte d'origine de chaque règle est gardé et **rendu à l'identique** dès que la fenêtre n'est plus étroite, que le lot est coupé, que la souris disparaît ou que la construction échoue. Coût, mesuré sur le code final (feuille de 3 659 règles, médiane de neuf passes) : **1 ms de script** pour la réécriture et la construction ; 13 ms en comptant le recalcul des styles et la mise en page qui suivent — ceux de tout changement de disposition. Une fois par entrée dans la fenêtre étroite ; la sortie coûte 0,3 ms de script.

**Une feuille peut arriver après coup.** En production, la reprise d'intégrité (`scripts/build.js`, étape 2) REMPLACE le `<link>` de `styles.css` quand un cache en gardait une autre version : la feuille réécrite s'en va, celle qui la remplace ne l'est pas. Le module ne retient donc jamais « c'est fait » : chaque passage relit les feuilles **présentes**, oublie celles qui sont parties, réécrit les nouvelles ; et tout `<link>` de feuille qui finit de charger (`load`, écouté en capture) refait le point. Sans une seule règle réécrite (feuille pas encore là), pas de fenêtre étroite : la classe sans ses règles serait un écran cassé.

`goTo` (app-02c) refermait la conversation « sur ordinateur » en lisant `(min-width: 1024px)` : il lit aussi la classe `passio-pc-etroit` (la navigation reste dans l'en-tête, au-dessus de la conversation). C'était la seule décision de l'application prise sur cette largeur en JavaScript.

Coupure propre à la fenêtre étroite (elle ne sait qu'enlever : la formule téléphone revient sous 1024 px, les colonnes restent au-delà) : `localStorage.passio_pc_etroit = "0"` ou `window.PASSIO_PC_ETROIT = false`.

### Le vocabulaire de largeur de `styles.css` — à respecter

- **Une règle « ordinateur » s'écrit `@media (min-width: 1024px)`** ; une règle « téléphone », `(max-width: 1023px)` ou `(max-width: 599px)`. Ce sont **ces trois textes-là** que la réécriture reconnaît (seuls, ou joints par `and`). Un seuil voisin — `max-width: 1024px`, `min-width: 1025px`, `max-width: 600px`, `width >= 1024px`, `64em` — resterait en vigueur tel quel dans une fenêtre d'ordinateur de 800 px.
- **Une règle propre à la fenêtre étroite** s'écrit sous `:root.passio-pc-colonnes.passio-pc-etroit`, avec un seuil de largeur **réel** (899, 799, 759, 719, 619, 559) — **jamais** `(max-width: 1023px)` ni `(max-width: 599px)` : elle s'éteindrait elle-même.
- **Les autres seuils suivent la largeur réelle** (`min-width: 600px`, `900px`, les petits `max-width` des téléphones). Une règle « à partir de 900 px » qui compte au-delà de 1024 px n'atteint donc pas une fenêtre de 800 px : si elle doit y valoir, elle se **reprend** sous la classe. Deux le sont : la colonne de 680 px de la fiche d'une activité (`#eventDetailContent`, `#eventDetailCta`) et la feuille de confirmation au milieu (`.feuille-conf`).
- Verrou sans navigateur : **`tests/unit/feuille-largeurs-ordinateur.test.mjs`** (5) — les trois textes existent ; toute largeur s'écrit `(min|max)-width: Npx`, jamais niée (`not` : la réécriture ne sait pas la transposer) ; entre 500 et 1100 px un seuil appartient à une liste FERMÉE (en ajouter un, c'est avoir regardé l'écran dans une fenêtre d'ordinateur de cette largeur) ; aucune règle `.passio-pc-etroit` sous un texte « téléphone » ; la transposition du module, cas par cas.

### Les pièges

- **`page.setViewportSize` remet l'ÉCRAN à la taille de la fenêtre.** Playwright range `screen: viewport` à chaque appel, option `screen` du contexte ou non : la première version des cas restait une « tablette » (`screen.width` valait 735, pas 1920) et neuf cas sur douze étaient rouges pour cette seule raison. Une fenêtre étroite sur un grand écran se demande au navigateur lui-même (`Emulation.setDeviceMetricsOverride`, aide `fenetre()` de la suite), et **la prémisse se mesure** (`innerWidth`, `screen.width`, la requête de souris) — sans elle, un cas passerait au vert sur un téléphone.
- **Dans un contexte d'essai ordinaire, l'écran EST la fenêtre.** C'est ce qui laisse les quelque 900 suites du dépôt intactes sous 1024 px (Chromium sans tête se dit « souris » à toute largeur : sans le critère d'écran, toutes les suites à largeur de tablette basculaient) — et c'est pourquoi un cas de la fenêtre étroite doit demander un grand écran.
- **La géométrie ne voit pas une règle « téléphone » restée en vigueur.** Avec `(max-width: 1023px)` laissé tel quel (la pilule flottante), l'en-tête gardait ses positions — les cas de géométrie restaient VERTS — mais ses entrées devenaient des pastilles de 50 px, à coins ronds, sur fond blanc ombré. Le cas ⑱ compare donc l'allure de la navigation, propriété par propriété, à 1300 px et à 1023 px.
- **Une règle « à partir de 900 px » manquait sous 900 px.** La fiche d'une activité s'étirait d'un bord à l'autre entre 700 et 899 px (sa colonne de lecture n'existe dans la feuille qu'à partir de 900 px), sous une image restée à 680 px. Et son image était en retrait de 8 px sous 728 px (`100% - 48px` contre les deux marges de 16 px du corps) : `100% - 32px`, identique au-delà.
- **Un seuil qui ne casse rien peut quand même serrer.** Sans la règle de 559 px l'en-tête tient encore à 500 px — mais la loupe colle au logo (2 px au lieu de 8). Le balayage ⑯ bis mesure cet écart à 23 largeurs, de part et d'autre de chaque seuil.
- **`deposer()` rend aussi la feuille.** `regler()` la rend dans le chemin ordinaire ; quand c'est la CONSTRUCTION qui échoue, la feuille est déjà réécrite — sans cette ligne, la page gardait les règles ordinateur sans la classe qui porte la disposition (cas ㉑).
- **Compter « les règles réécrites » ne suffit pas quand une feuille s'en va** : les entrées d'une feuille retirée faisaient croire que la page était réécrite. On ne compte que celles des feuilles présentes (cas ㉒).
- **Un cas vert au poste peut tenir à la version du navigateur.** Le cas ㉕ rendait la souris par `Emulation.setTouchEmulationEnabled({ enabled: false })` : le Chromium du poste (1243) rend alors le pointeur fin, celui de la CI (la version épinglée par Playwright) non — trois essais rouges sur la PRÉMISSE, tranche 4/6. Le cas ne mesure plus que le départ de la souris ; le chemin du retour est tenu par ⑱, ⑳ et ㉔. Une émulation dont le navigateur est seul juge se mesure en CI avant d'être tenue pour acquise — et c'est la prémisse, mesurée à part, qui a dit où était le défaut.
- **Ce qui se cale sur une colonne doit la suivre quand elle se retire.** Le pied « Afficher N résultats » du panneau Filtres de Rencontrer est posé sur la coque, hors de l'écran : il partait de `marge + colonne de gauche + écart`. Sous 900 px la colonne n'est plus là — à 500 px, le bouton ne couvrait que la moitié droite (252 à 478 px, sous un écran de 12 à 478). Trouvé par la contre-revue, pas par les captures (aucune n'ouvrait ce panneau) ni par le balayage (rien ne débordait). **Tout nœud placé hors de l'écran par `left`/`right` calculés se mesure contre l'écran, à chaque palier.**
- **L'écran n'a pas d'événement.** Une fenêtre de 800 px passée d'un grand moniteur à un écran de moins de 1024 px gardait la classe et la feuille réécrite, alors que `enService()` disait non : les cartes ne se repeignaient plus (cas ㉔). Le `resize` relit donc l'écran — et, du même coup, le plancher de 500 px : son écouteur de requête, devenu inutile, a été retiré (un défaut réinjecté qui ne rougit plus désigne du code en trop).

### Les verrous

- **`tests/e2e/ordinateur-colonnes.spec.js`**, 19 cas de plus : ⑮ 980 px sur un ordinateur (la fenêtre de la capture) : la disposition du site, le pied des filtres ; ⑯ 860, 735, 620 et 500 px : une colonne, chaque commande de l'en-tête se touche et mène à son écran, la fiche d'une activité, la feuille de confirmation et le pied des filtres ; ⑯ bis l'en-tête à 23 largeurs ; ⑰ Messages en un volet, la navigation referme la conversation, qui sort du cadre avec son brouillon ; ⑰ bis Messages en deux volets à 860 px ; ⑱ les seuils (1024, 500, 499 px, et retour), l'en-tête identique à celui du grand écran, la feuille rendue à l'identique ; ⑲ un téléphone et une tablette ne changent pas (735, 820, 1000 px, écran de la même largeur), ⑲ bis ni un grand écran au doigt ; ⑳ les deux coupures ; ㉑ une construction qui échoue ne laisse ni classe ni feuille réécrite ; ㉒ une feuille qui arrive ou qu'on remplace après coup est réécrite à son tour ; ㉓ l'accueil sur une colonne ; ㉔ l'écran qui change sans qu'un seuil de fenêtre soit franchi ; ㉕ la souris qui s'en va.
- **31 défauts réinjectés, 31 fois rouge**, fichiers rendus à la somme de contrôle près : pas de fenêtre étroite ; l'écran, la souris, le plancher ignorés ; la feuille non rendue ; 599 px oublié, 1023 px oublié, 1024 px gardé ; `goTo` à la seule largeur ; chacun des six seuils retiré ; chaque coupure sourde ; la classe laissée après une construction en échec ; la feuille tardive sans écouteur, réécrite une seule fois, les feuilles parties comptées ; la fiche sans colonne, son image décalée, la confirmation en bas ; la conversation refermée restée dans le cadre ; le pied des filtres décalé ; le redimensionnement sans écoute (le plancher et l'écran) ; la souris sans écoute ; l'accueil en deux colonnes ; la liste des messages trop large.
- **`tests/unit/feuille-largeurs-ordinateur.test.mjs`** (5), sept mutations, sept fois rouge.

### Les mesures

- Les deux suites du lot : 40 sur 40 sur les sources et 40 sur 40 sur l'artefact de production minifié ; avec `csp-locale`, `audit-2026-11-perf-dist`, `release-integrity`, `passion-context` et `smoke` : 60 sur 60 sur l'artefact.
- `npm run verif` vert ; toutes les suites unitaires : 2 172 sur 2 172 ; les onze audits statiques de la CI, un par un : verts.
- Suites voisines, 273 cas verts sur le code final : disposition (`contextual-nav`, `profil-ergonomie`, `rencontrer-ergonomie`, `ui-v2-feed`, `ui-v2-shell`, `cadrage`, `fil-plein-ecran`, `profil-plein-ecran`, `contenu-sans-bordure`) ; messagerie et conversation, puisque `goTo` a bougé (`conv-ouverture-fil`, `lot4-messagerie`, `lot29-messagerie`, `lot30-fil-messages`, `ui-v6a-messages`, `conv-clavier-ouverture`, `lot32-messagerie-a11y`) ; `statistiques` ; les filtres de Rencontrer (`ui-v4a5-filtres`) ; fiche d'activité (`ui-v4b-fiche`, `couverture-fiche-activite`, `lot48-fiche-cibles`, `rencontrer-fiche`) ; versions et feuille remplacée (`app-scripts-par-fichier`, `version-skew`, `gate-sans-app`) ; `titres-passions-entiers`.
- `pwa-maj-pendant-appel` (36) : vert à la troisième passe complète ; les deux premières ont chacune vu UN cas ① différent échouer sur l'attente du worker (20 s) — des cas à 390 px que le lot n'atteint pas, et qui repassent 18 sur 18, isolés, trois fois de suite. Le même cas avait déjà échoué une fois sur cinq la veille, avant ce lot.
- **Le téléphone et la tablette ne sont pas touchés, au pixel près** : `main` et la branche à 390 × 844, 820 × 1180 et 1000 × 768, douze écrans : 34 captures identiques sur 36 ; les deux autres (la première capture du fil) diffèrent de 73 et 157 pixels dans la rangée des bulles, et `main` comparée à ELLE-MÊME en produit autant (122 et 1 589 pixels, sur cette même capture). Un grand écran **au doigt**, fenêtres de 980 et 735 px : 24 sur 24.
- **Au-delà de 1024 px rien ne change** : `main` et la branche à 1440 × 900, 1100 × 720 et 1024 × 768 : 30 sur 36 ; les six autres sont les deux captures du fil, 9 à 1 549 pixels dans les vignettes (écart maximal de 35 par canal) — le témoin `main` contre `main` : 32 sur 36, mêmes captures, 6 à 938 pixels.
- **La coupure rend l'état d'avant** : sur un ordinateur (écran de 1920 px, souris), fenêtres de 980, 735 et 560 px, la branche avec `passio_pc_etroit="0"` contre `main` : 33 sur 36, les trois autres dans la seule rangée des bulles du fil (écart maximal de 34 par canal).
- **La vraie reprise d'intégrité**, rejouée sur l'artefact dans une fenêtre de 735 px (les deux premières réponses de la feuille remplacées par celle de `main`) : refus, secours, redemande, `<link>` avec empreinte — à la fin, une feuille, réécrite, la disposition du site.
- Contrôle à l'écran, données de démonstration : 980, 860, 735, 620 et 500 px — fil, profil, Rencontrer, Messages, conversation, Explorer, Studio, fiche de publication, fiche d'activité, feuille « Créer », notifications, paramètres, profil visité ; visiteur sans compte, inscription et accueil à 735 et 520 px ; fenêtres basses (735 × 480, 980 × 460). Balayage de 500 à 1023 px sur les six écrans : aucun débordement, aucune commande intouchable.

### Ce qui n'est pas fait

- Une grande tablette pilotée à la souris (voir « Qu'est-ce qu'un ordinateur ») n'a été mesurée sur aucun appareil réel ; le cas ⑲ bis ne couvre que le grand écran au doigt.
- Safari et Firefox d'ordinateur n'ont pas été mesurés (le socle WebKit de la CI tourne au gabarit iPhone) ; la réécriture n'emploie que `cssRules` et `media.mediaText`, que les trois moteurs connaissent.
- Un portable dont l'écran fait moins de 1024 px CSS garde la formule téléphone sous 1024 px (c'était déjà le cas).
- La coupure `passio_pc_etroit` n'est pas dans la liste blanche des réglages distants, comme celle du lot.
- Sous 900 px ma carte se retire à son tour (la colonne de droite l'est déjà sous 1200 px) : leur contenu se retrouve là où il est sur téléphone — le Profil, Rencontrer, et le menu pour les pages légales.
