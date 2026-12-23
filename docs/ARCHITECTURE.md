# Architecture du code PASSIO

## Structure (depuis le découpage du 2026-06-10)

- `index.html` — squelette HTML (~1 500 lignes), référence les fichiers ci-dessous
- `styles.css` — tout le CSS (~6 300 lignes)
- `js/platform.js` — détection plateforme, flag debug, monitoring d'erreurs
- `js/pwa-detect.js` — détection installation PWA
- `js/leaflet-loader.js` — chargement de Leaflet à la demande
- `js/app-01-…js` → `js/app-09-…js` — logique applicative, en neuf lots
  (diag, état, posts, commentaires, config, reels, IA/IRL, UI/modales, boot)
- `js/pwa-landing.js`, `js/emoji-misc.js` — scripts secondaires

## Build de production

`node scripts/build.js dist/index.html` sort neuf scripts (`dist/app/app-01-….js`
à `app-09-….js`), chacun sous l'empreinte de son contenu, et la page qui les
charge dans l'ordre. La CI fait ce build puis minifie.

⚠️ Ces neuf LOTS partagent la même portée globale et se chargent dans l'ordre.
Ne pas réordonner les balises <script> entre les marqueurs BUILD:APP-START/END,
et ne pas ajouter d'appel de fonction top-level qui référence un fichier
ultérieur.

## Un lot peut tenir en plusieurs morceaux (2026-12-23)

Un lot est un fichier (`app-03-posts-vlogs.js`), ou des morceaux consécutifs
(`app-08a-….js`, `app-08b-….js`) : mêmes deux chiffres, une lettre pour l'ordre,
une balise chacun dans `index.html`. Le build les recolle tels quels, sous le nom
du lot : **couper un fichier ne change pas un octet de ce que les gens reçoivent**
(`tests/unit/lots-app.test.mjs`).

- Un test ou un outil qui lit le code nomme le LOT, jamais un morceau :
  `lireSource("js/app-08-ui-modals-tour.js")` (`scripts/lib/sources-app.cjs`). La
  fonction qu'il cherche peut changer de morceau sans qu'il ait à changer.
- Un inventaire tenu par fichier (socle d'échappement, émetteurs des contrats
  d'action) se tient par lot : `lotDe(fichier)`.
- Chaque morceau finit par un retour à la ligne : le build refuse sinon.
- En développement, les morceaux sont des scripts séparés. Un morceau qui se sert
  AU CHARGEMENT d'une fonction déclarée dans le suivant lève donc en
  développement, et pas en production ; dans le corps d'une fonction, aucun souci.

### Qui est où

Les trois lots coupés, dans l'ordre de chargement :

| Morceau | Ce qu'il porte |
|---|---|
| `app-02a-etat` | l'état local et sa copie au serveur, l'état de la connexion, les filets de rattrapage |
| `app-02b-utilitaires` | petits outils communs, pièces jointes, passions, identité et photos de profil |
| `app-02c-navigation` | `goTo`, le bouton retour, le retour au fil à sa place, le verrou de défilement, le partage |
| `app-02d-parametres` | l'écran des paramètres, ce que l'appareil garde d'un compte, les textes légaux |
| `app-02e-inscription` | l'accueil d'un nouveau, l'inscription, la connexion |
| `app-02f-passions` | les bulles de passion, leurs photos, le choix du fil, les publications supprimées |
| `app-02g-fil` | le fil : classement, cartes, réactions ; le filtre des contenus, les vrais noms |
| `app-07a-recherche` | la page Rechercher, la page d'une passion |
| `app-07b-activites-etat` | le cycle de vie d'une activité, les réponses, la relecture après un refus |
| `app-07c-activites-carte` | la carte et la recherche d'adresses |
| `app-07d-activites-liste` | les filtres, la liste, les réactions et commentaires sur les cartes |
| `app-07e-activites-participer` | s'inscrire, la liste d'attente, la discussion du groupe, le pointage |
| `app-07f-activites-fiche` | la fiche d'une activité, l'album, les dates qui se répètent, les rappels |
| `app-07g-activites-partage` | les liens, l'agenda, les rappels sur le téléphone, la carte dans le fil, les commentaires |
| `app-07h-activites-admission` | du fil vers une activité, la règle des 18 ans, la garde des propositions |
| `app-07i-activites-inviter` | inviter depuis une conversation, la carte d'activité dans un message |
| `app-07j-activites-organiser` | le formulaire, la publication, la gestion, l'annulation et la suppression |
| `app-07k-activites-prevenir` | prévenir les inscrits, les amis qui y vont, les invitations |
| `app-07l-activites-apres` | les badges, les avis, le QR de pointage, la validation des participants |
| `app-08a-modales` | les fenêtres, la visite guidée, la session expirée |
| `app-08b-stories` | les stories et l'éditeur photo commun aux bobines |
| `app-08c-montage-video` | le montage vidéo |
| `app-08d-stories-proches` | les amis proches et les stories à la une |
| `app-08e-notifications` | la cloche, le clavier |
| `app-08f-demarrage` | `boot()` |
| `app-08g-base-connexion` | la connexion à la base et sa doublure hors ligne |
| `app-08h-base-profils` | les profils et leur confidentialité |
| `app-08i-base-publications` | publier, le fil, les commentaires, les stories, vus de la base |
| `app-08j-base-activites` | les activités, vues de la base |
| `app-08k-base-messagerie` | les messages, les accusés de lecture |
| `app-08l-base-temps-reel` | les notifications et les canaux en direct |
| `app-08m-base-suivre` | suivre, bloquer, signaler, s'inscrire à une activité |
| `app-08n-base-session` | le rafraîchissement du fil, l'ouverture d'une session |

## Vérification après modification

- `node --check js/*.js` (syntaxe)
- `node scripts/build.js /tmp/test.html` (le build doit passer)
- `npx playwright test` (tests smoke, aussi exécutés en CI avant déploiement)
