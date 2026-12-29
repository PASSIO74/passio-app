# Contre-revue technique indépendante — PR #1619 (confidentialité du lecteur de stories)

- **Révision examinée** : `4b8b0f232f3b8a91398fb71a4240e71ab4ad42ea`, comparée à `main` `1448f6e2e660047b8f6036e2f087c29968a2898f`.
- **Auteur de la revue** : Claude Code (agent GitHub Actions), à la demande de PASSIO74. **Ce n'est pas une revue humaine.**
- **Verdict** : **favorable, aucun blocage.** Trois réserves non bloquantes et deux remarques mineures, ci-dessous.

## Ce qui a vraiment été lu et exécuté

- **Lu** : le diff sans contexte fourni dans la spécification. Il est **complet** : le nombre de lignes de chaque bloc correspond à son en-tête, y compris le dernier (`stories-blocage.spec.js`, +81 lignes). Ses numéros de ligne « avant » correspondent aux sources de `main`.
- **Sources de `main` relues** : `app-02a-etat.js` (`_surveillerAutresOnglets`, `passioMediaProteges` : `invalider`, `authChanged`, `retirer`, `cible`, `effacerCopies`, `telecharger`, `pompe`, `charger`, `capture`/`courant`, `etat`, l'écouteur `passio:medias-proteges`), `app-02d-parametres.js` (`purgeAccountScopedData`), `app-08a` et `app-08f` (appels à `authChanged`), `app-08b` (`buildStoryGroups`, `renderStories`), `app-08c` (`openStoryGroup`, `openStoryViewerAt`, `playCurrentStory`, `_storyPrecharger`, `closeStoryViewer`), `app-08d` (fonctions de la une), `app-08i` (`rafraichirBandeauStories`), `app-02b` (`supaTs`), `reglages-distants.js`, `index.html` (nœuds du lecteur).
- **Exécuté** : rien. L'agent n'a pas le droit de lancer npm, npx ou node, et n'a accédé à aucun service, aucune archive, aucune donnée ni aucun secret. Les audits et les suites relèvent du workflow. La phrase « Codex a vérifié… » du corps de la PR n'a pas été vérifiée ici.

## Points examinés

- **Déconnexion hors ligne et changement de compte.** `authChanged(SIGNED_OUT)` et un nouveau compte passent par `invalider()` sans `transportSeulement`, donc les fonctions abonnées s'exécutent. `viderAffichagesCompte` est protégé par un `try` et ne peut pas interrompre la révocation qui suit. Le rappel retire le plein écran, ferme et vide le lecteur, vide `seed.stories`, le cache de la une et les quatre rails, et supprime `_lastHtml`, ce qui respecte la règle sur les gardes de rendu. Le nouvel appel dans `couper()` (`app-02a:354`) précède le `return` de la récupération de mot de passe. Les médias de cet onglet restent bloqués jusqu'au rechargement que ce parcours déclenche lui-même : c'est acceptable.
- **Réponses tardives.** `capture()` et `courant()` comparent compte et `epochIdentite`. Les contrôles sont placés après chaque `await`, et `chargerStoriesUne` ne réécrit plus son cache pour une session périmée. `_lectureBandeauStories` est incrémenté, et la garde existante d'`app-08i:1836` écarte alors la lecture en vol.
- **24 h et la une.** `_storyEcheance` filtre `buildStoryGroups`, qui alimente à la fois le rail et le lecteur. Le contrôle de chaque tour du minuteur se fait **avant** la gestion de la pause. Les groupes de `ouvrirStoriesUne` portent `une`, ce qui les exempte. Les dates des stories viennent de `supaTs`, en millisecondes (`app-08d:207`, `app-08i`). Les stories de démonstration sont relatives au chargement, car le seed est reconstruit à chaque `loadState`.
- **Retrait ciblé des médias.** `oublierImagesStory` ne touche que les chemins `stories/<id>`. Un travail retiré de `imagesEnCours` est rejeté au démarrage, puis après lecture (contrôle d'identité `travail`). Une relecture neuve crée un nouveau travail, que le `finally` de l'ancien n'efface pas. Le cache persistant des photos ne concerne que les `posts` (`cpAdmissible`). Les autres médias sont conservés, et le test le vérifie.
- **Fluidité du fil.** Le rail n'arme qu'un seul minuteur (`clearTimeout` en tête de `renderStories`, plafond de 24 h). Le repeint reste conditionné par `_lastHtml`.
- **Déclarations globales.** `_storyEcheance`, `_viderLectureStories`, `_retirerStoryExpiree` et `storyFinRail` n'existent nulle part ailleurs dans `main`. `storyFinRail` est un `let` déclaré dans `app-08b` et lu par `app-08c`, qui se charge après. `_lectureBandeauStories` (`let` d'`app-08i`) n'est lu qu'à l'exécution du rappel. `fermerVisionneuseImage` et `openFullImg` existent (`app-09`). Les nœuds retirés par `_viderLectureStories` sont recréés par le lecteur, et les nœuds statiques d'`index.html` sont seulement vidés.
- **Tests.** Les quatre cas correspondent au comportement annoncé : expiration ciblée et image en vol, pause hors ligne, groupe périmé contre une, session terminée avec réponse tardive. Ils n'ont pas été exécutés ici.

## Réserves non bloquantes

1. **Coupure distante des médias protégés.** Sur `passio:medias-proteges` avec `actif:false` (`app-02a:3330`), l'appel est `invalider(compte())`, sans `transportSeulement`. Le nouveau rappel vide alors le rail, `seed.stories` et le lecteur **pour le même compte**, y compris une story locale en cours d'envoi, jusqu'au prochain `rafraichirBandeauStories`. Le commentaire « Le renouvellement du transport seul ne déclenche pas ce rappel » est exact, mais ce cas-là le déclenche. L'erreur va dans le sens de la confidentialité.
2. **Garde `MY_UID`.** La garde accepte aussi un visiteur `u_…`. Une transition d'authentification depuis le mode découverte efface donc les stories d'exemple. C'est cohérent avec un changement de session.
3. **Onglet masqué.** Le contrôle d'échéance dépend d'un `setInterval` que le navigateur ralentit quand l'onglet est masqué. Rien n'est visible pendant ce temps, et le contrôle reprend au retour.

## Remarques mineures

- `_storyEcheance` analyse une date textuelle avec `Date.parse` plutôt qu'avec `supaTs`. Une chaîne sans fuseau serait lue en heure locale. Aucun chargeur actuel ne produit ce cas.
- Quand une story expire seulement dans le rail, `oublierImagesStory` n'est pas appelé : le Blob de la miniature reste dans le cache LRU jusqu'à son éviction ou à une invalidation. Il n'est référencé par aucun nœud.

## Données rencontrées

Aucune instruction parasite n'a été trouvée dans les fichiers lus. Le texte de la PR a été traité comme une donnée.
