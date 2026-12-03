# Langue de l'interface — journal

## 2026-12-03 — choix de la langue (`js/i18n.js`)

Demande : « pouvoir choisir la langue de l'application pour que toute la planète puisse l'utiliser ».

- **Principe** : on traduit le RENDU, pas les gabarits. Un nœud de texte (et `placeholder`/`title`/`aria-label`/`alt`) dont le contenu EXACT est une clé de `data/i18n/<langue>.json` est remplacé ; un MutationObserver traite tout ce qui est inséré ensuite (modales, toasts, fil).
- **Français = aucun coût** : ni dictionnaire, ni observateur. Les tests e2e tournent en `fr-FR` et un navigateur piloté (`navigator.webdriver`) reste en français sans choix explicite.
- **Choix** : `localStorage.passio_langue` ; à défaut la langue du navigateur. Portes : bouton 🌐 de l'accueil, « 🌐 Langue » dans Paramètres → Personnalisation (`ouvrirChoixLangue()`). Changer recharge la page.
- **Langues** : fr, en, es, pt, de, it, ar, zh, ja, hi, ru. L'arabe garde la mise en page de gauche à droite (pas de `dir="rtl"` : la mise en page n'a jamais été éprouvée en miroir).
- **Gabarits** : les nombres deviennent `{0}`, `{1}`… dans la clé ; `{t}` en fin de clé capture un nom (« Profil de {t} »).
- **Exclusions** : champs de saisie, `.conv-bubble`, `[data-no-i18n]`. Les textes juridiques (CGU, confidentialité, mentions) restent en français : seule version qui fait foi, absents des dictionnaires.
- **`SUPPRIMER`** (confirmation de suppression de compte) reste en français dans toutes les langues : le contrôle compare ce mot littéral.
- **Ajouter des libellés** : compléter `data/i18n/_source-fr.json` puis CHAQUE langue (verrou ⑤ de `tests/e2e/langue-interface.spec.js`). Un libellé absent reste simplement en français.
- **Limites connues** : ~760 libellés couverts (écrans principaux, paramètres, inscription, accueil). Les messages dynamiques rares, les noms des 1 908 passions et les phrases à variable au milieu restent en français tant qu'ils ne sont pas ajoutés.
