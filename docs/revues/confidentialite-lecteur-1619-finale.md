# Contre-revue technique indépendante — PR 1619 (version finale)

Claude (agent d'implémentation, GitHub Actions) a rédigé cette contre-revue à la demande de PASSIO74. **Ce n'est pas une revue humaine.**

- **Révision relue** : `dab840aa2cd9bb6bde0a2717abf9cb45b9613eb3`
- **Base** : `main` `1448f6e2e660047b8f6036e2f087c29968a2898f`
- **Verdict** : **favorable, aucun blocage.** Quatre remarques mineures, non bloquantes (voir plus bas).

## Ce qui a vraiment été lu et exécuté

- **Lu** : le diff sans contexte recopié dans la spécification. Il arrive en entier : chaque bloc compte le nombre de lignes annoncé dans son en-tête, et le dernier test se ferme. Lu aussi sur `main`, autour de chaque bloc :
  - `js/app-02a-etat.js` : `_surveillerAutresOnglets`, puis dans `passioMediaProteges` les fonctions `invalider`, `authChanged`, `telecharger`, `charger`, `pompe`, `retirer`, `effacerCopies`, `cpAdmissible` et les exports ;
  - `js/app-08b-stories.js` : `buildStoryGroups`, `renderStories` ;
  - `js/app-08c-montage-video.js` : `visibilitychange`, `openStoryGroup`, `openStoryViewerAt`, `playCurrentStory`, `_storyPrecharger`, `closeStoryViewer` ;
  - `js/app-08d-stories-proches.js` : la une ;
  - `js/app-08i-base-publications.js` : `rafraichirBandeauStories`, `supaLoadStories` ;
  - `js/app-02d-parametres.js` : `purgeAccountScopedData` ;
  - `index.html` : le balisage du lecteur ;
  - les aides `viewerOuvert` et `etat()`.
- **Pas exécuté** : aucun test, audit ou build. L'agent n'a pas le droit de lancer npm, npx ou node, et c'est le workflow qui exécute les vérifications. Je n'ai pas pu non plus recalculer l'empreinte SHA-256 du diff (commande refusée par le runner). Elle reste donc **non vérifiée**.
- Je n'ai consulté aucun service, aucune base, aucune archive et aucun secret.

## Points vérifiés

- **Retour de veille** : `_storiesAuReveil()` passe avant `_storyMusiqueSuivrePause(false)`. Une story expirée ferme donc le lecteur avant que le son reprenne. `pageshow` (page restaurée du cache) est couvert. Dans le minuteur, le contrôle de l'échéance passe avant celui de `_enPause` : le maintien ne retarde jamais l'expiration.
- **24 h et la une** : `buildStoryGroups` filtre sur `_storyEcheance`. Les dates viennent de `supaTs`, en millisecondes. Une création locale sans date reste visible. Seul `ouvrirStoriesUne` pose `une` sur un groupe, et `group.une != null` exempte uniquement ce parcours. `openStoryViewerAt` sur un groupe périmé ferme le lecteur et rend l'entrée d'historique (`etaitOuvert`).
- **Libération ciblée** : `oublierImagesStory` ne vise que les chemins `stories/<id>`. Le média courant n'est retiré qu'en mode lecteur, et `mediaSeq++` fait échouer sa lecture en vol. Un travail d'image retiré de `imagesEnCours` est refusé à son départ et après la boucle de lecture, et son `abort` coupe le flux. Les entrées supprimées pendant un `forEach` de `Map` ne posent pas de problème. Le refus serveur (`rcRefus`, `cpSans`) n'est pas mémorisé, donc la une reste lisible. Les stories n'entrent pas dans le cache persistant (`cpAdmissible` n'accepte que `posts`).
- **Couverture à la une** : en mode miniature, toute cible encore branchée garde son image. En mode lecteur, seule une `.une-bulle` la garde. Le rail appelle l'oubli après son repeint, quand les miniatures sont déjà débranchées. Les deux tests e2e de `medias-proteges-client.spec.js` correspondent à ce code.
- **Déconnexion et changement de compte** :
  - `couper()` invalide les médias avant de recharger la page.
  - `viderAffichagesCompte` n'est appelé que par une invalidation d'identité : `relireAutorisations` et le transport seul passent `lectureSeule` et ne le déclenchent pas.
  - Il vide le lecteur, le plein écran, les rails (en supprimant `_lastHtml`, ce qui respecte l'invariant des gardes de rendu), le cache de la une et `state.seed.stories`. Il périme aussi `rafraichirBandeauStories`.
  - Côté une, `capture()` puis `courant()` écartent les réponses tardives de `chargerStoriesUne`, `peindreStoriesUne`, `ouvrirStoriesUne` et `choisirGroupeUne`.
  - `_viderLectureStories` ne retire que des nœuds créés dynamiquement. Les nœuds fixes de `index.html` sont seulement vidés.
- **Fluidité** : un seul `setTimeout` pour le rail, réarmé à chaque rendu et borné à 24 h. Le calcul ajouté parcourt au plus 30 stories. Les médias des autres stories ne sont pas touchés.
- **Déclarations globales** : `_storyEcheance`, `storyFinRail`, `storyEcheancesRail`, `_viderLectureStories`, `_storiesAuReveil` et `_retirerStoryExpiree` n'ont aucun homonyme sur `main`. `_storiesUneCache` (`var`) et `_lectureBandeauStories` (`let`) peuvent être réaffectés. L'ordre de chargement est respecté : app-02a, puis 08b, puis 08c. Aucun `onclick` inline n'est ajouté, aucune requête n'est faite dans `onAuthStateChange`, aucune écriture Supabase n'est ajoutée.
- **Tests** : les aides appelées existent (`openStoryViewerAt`, `openFullImg`, `fermerVisionneuseImage`, `etat().imageBytes`, `etat().mediaResident`). Les suites passent par `bootOnboarded`. Je n'ai lu ces tests que pour leur cohérence : je ne les ai pas exécutés.

## Remarques mineures (non bloquantes)

1. Le gestionnaire `visibilitychange` (app-08c, environ ligne 717) appelle `_storiesAuReveil()` sans `try`. S'il levait une exception, la musique ne reprendrait pas. Un `try` local suffirait.
2. `_storyEcheance` lit une date texte avec `Date.parse` : un `timestamp` sans fuseau y serait compris en heure locale. Ce chemin est inatteignable aujourd'hui, car `createdAt` est toujours un nombre. `supaTs` serait plus sûr pour l'avenir.
3. Quand la story en cours expire, tout le groupe se ferme, même si des stories plus récentes du même auteur sont encore valides. C'est conforme à la spécification ; le saut à la suivante pourra être traité plus tard.
4. Si `MY_UID` est déjà `null` (`onbSkipAuth`, ou après `purgeAccountScopedData`), `viderAffichagesCompte` ne fait rien. Ce n'est pas une régression : la purge a déjà invalidé avec `MY_UID` renseigné, et ces parcours rechargent la page.

Aucune instruction parasite n'a été trouvée dans les données lues.
