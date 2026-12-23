# Architecture du code PASSIO

## Structure (depuis le découpage du 2026-06-10)

- `index.html` — squelette HTML (~1 500 lignes), référence les fichiers ci-dessous
- `styles.css` — tout le CSS (~6 300 lignes)
- `js/platform.js` — détection plateforme, flag debug, monitoring d'erreurs
- `js/pwa-detect.js` — détection installation PWA
- `js/leaflet-loader.js` — chargement de Leaflet à la demande
- `js/app-01-diag-seed.js` → `js/app-09-boot-pwa.js` — logique applicative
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

## Vérification après modification

- `node --check js/*.js` (syntaxe)
- `node scripts/build.js /tmp/test.html` (le build doit passer)
- `npx playwright test` (tests smoke, aussi exécutés en CI avant déploiement)
