# 40 — Partager la page d'une passion, et y publier (2026-12-12)

## La demande

Benjamin, le 2026-12-12 : « il faut pouvoir partager une page de passion complète à l'extérieur de l'app. Là par exemple je voudrais envoyer le lien de la passion Métallerie dans un groupe WhatsApp pour qu'ils mettent du contenu, mais je ne peux pas ».

## Avant

La page d'une passion (`openPassionExplorer`, app-07, une modale) n'avait **aucun bouton de partage** et **aucune adresse** : aucun routeur ne lisait un lien de passion, et l'Edge Function d'aperçu ne connaissait que `/p/`, `/u/`, `/e/`. « Publier sur … » n'apparaissait que sur une page VIDE.

## Ce qui change

- **Deux boutons en tête de page**, sous le nom, pour tout le monde (compte ou visiteur) : `.pex-actions` → « Publier » (`publierDepuisPassion`) et « Partager » (`partagerPassion`). 44 px de haut, styles en ligne (pas de bloc dans `styles.css`).
- **« Partager »** ouvre la feuille commune (`ouvrirFeuillePartage`, `quoi: "passion"`, titre « Partager cette passion ») avec le lien de `lienPartageDe("passion", id)` : `/passion/<id>` en production (aperçu nommé chez WhatsApp, compacté en `?s=` comme les autres), `#passion-<id>` ailleurs. Message : « Viens partager ta passion <nom> sur PASSIO 👇 ». Suivi `tel.shareLink(…, "passion", id, …)`.
- **« Publier »** : un compte arrive au Studio sur cette passion (`publierSurPassion`, le moteur de la fiche vide — ajout au compte sous les garde-fous de « Ajouter à mes passions ») ; un visiteur passe par la porte de compte (`requireAuthentication("publier")`).
- **La page est reconnue comme cible** (`data-pex-page` sur l'en-tête) : la porte de compte la REMPLACE (`openModal` n'empile pas), donc `cibleOuverte` (first-run) la relève, `ouvrirAuth` la garde (« Créer mon compte » fermait la porte puis relisait une cible devenue nulle — trouvé par la contre-revue), `rouvrirCible` la rouvre après la création du compte, et « Continuer à explorer » — sur la porte (`PassioFirstRun.continuerExploration`) comme sur le formulaire (`retourExploration`) — la rend au lieu du Fil.
- **Les publications ont un hôte nommé** (`#pexPublications`, `_pexPublicationsHTML`, compte `.pex-compte`) : celles qu'un lien charge APRÈS l'ouverture y sont repeintes (`pexRafraichirPublications`).
- Le routage du lien est décrit dans `docs/journal/partage-liens-invitation.md` (fiche du 2026-12-12).

## Invariants

- Les deux arguments des `onclick` passent par `escapeJsArg` : le libellé d'une passion créée dans l'app a été tapé par quelqu'un.
- « Publier » ne rejoue rien après la création du compte : la page est rouverte, avec le rappel « Tu peux publier ta création. ».
- Coupure : `localStorage.passio_partage_passion_v1="0"` / `window.PASSIO_PARTAGE_PASSION=false` retirent les deux boutons. Le lien reste lu (un lien déjà envoyé doit s'ouvrir).
- Le bouton « Publier sur … » de la page vide reste (`.pex-publier`) : les suites qui le visent ne changent pas.

Verrou : `tests/e2e/partage-page-passion.spec.js` (10), éprouvé par réinjection de dix-neuf mutations (chacune rouge).
