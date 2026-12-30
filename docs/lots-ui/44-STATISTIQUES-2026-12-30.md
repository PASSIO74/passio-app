# Lot 44 — Impressions et statistiques, façon LinkedIn (2026-12-30)

Demande de Benjamin : « Nous n'avons plus les likes sur le contenu, par contre rajoute tout le même système que
LinkedIn avec les impressions, mets les statistiques, fais pareil. » Captures validées avant la mise en ligne.

## Ce que voit la personne

- **Sous chacune de SES publications** (fil, profil, page de la publication) : `📊 1 284 impressions · Voir les
  statistiques ›`. Personne d'autre ne voit cette ligne.
- **La page d'une publication** (`#statsPage`, plein écran) : impressions, personnes touchées, courbe par jour,
  visites du profil, abonnés gagnés, commentaires, partages, part d'abonnés, passions les plus représentées.
- **Sur son profil**, juste sous l'en-tête : la carte « Statistiques · 🔒 Visible uniquement par toi » (impressions,
  abonnés, vues du profil sur 7 jours) et « Voir toutes les statistiques » → tableau de bord 7 / 28 / 90 jours,
  avec les publications les plus vues.

## Où c'est

- `js/app-03b-statistiques.js` — composant autonome (`window.PassioStatistiques`), second morceau du lot 03 (publications).
- `styles.css` — bloc « STATISTIQUES (2026-12-30) » en fin de fichier.
- `index.html` — `<section id="profilStatistiques" hidden>` et la balise du script.
- `js/app-02c-navigation.js` — `closeCurrentOverlay` referme la page d'UN cran au retour.
- Serveur : `migrations/migration_impressions_statistiques_2026-12-30.sql` (fiche dans
  `docs/journal/social-messagerie.md`, « 📊 IMPRESSIONS ET STATISTIQUES »).

## Invariants

- **`renderPostHTML` n'est pas touché.** Les cartes `.post[data-postid]` (et `.reel-item[data-post-id]`) sont
  observées et décorées APRÈS le rendu, comme le fait `js/pages-pro.js`. La ligne est un enfant direct de la carte,
  posée après `.post-actions`.
- **Une impression** = la moitié de la carte (ou la moitié de l'écran pour une carte haute) pendant 300 ms, rien
  par-dessus (`elementFromPoint`), onglet visible, COMPTE connecté, publication RÉELLE d'un AUTRE compte. La même
  carte ne recompte pas avant 10 minutes. Envoi groupé toutes les 15 s (`delaiDeleste`), jamais rejoué.
- **Le module ne reçoit que des nombres.** Aucune liste de comptes n'existe côté client, parce qu'aucune n'existe
  côté serveur pour un client.
- **Il se tait sans le serveur** : fonction inconnue (PGRST202) → plus de ligne, plus de carte, plus d'envoi pour la
  session. Sans compte : rien non plus.
- **La carte du profil reprend sa place à chaque peinture** (`placerCarteProfil`) : les lots UI-7/UI-9 rangent les
  sections du profil dans leurs panneaux, et la carte finissait sous les publications.
- **La page pose UNE entrée d'historique par cran** (tableau de bord → publication) ; `retour()` recule d'un cran,
  `fermer()` rend en plus l'entrée (flèche, Échap).
- **Un morceau du lot 03, pas un script de plus dans la page.** La page compilée porte un plafond de scripts
  intégrés (48, `tests/e2e/csp-locale.spec.js`, qui ne fait que descendre) : un composant autonome chargé par sa
  propre balise, comme `js/pages-pro.js`, le dépassait. Le module vit donc dans `js/app-03b-statistiques.js`, recollé
  à `app-03-posts-vlogs.js` par le build et servi depuis `dist/app/`, sous empreinte.
- Coupures : `localStorage.passio_statistiques="0"`, `window.PASSIO_STATISTIQUES=false`.

## Verrous

- `tests/e2e/statistiques.spec.js` (10).
- `tests/sql/migration-impressions-statistiques.test.sh` (68 cas sous identités simulées).

## Pas fait (à décider)

- Montrer QUI a consulté son profil (LinkedIn le fait) : PASSIO ne donne que des nombres.
- Les statistiques d'une Page pro pour ses responsables : seule la personne qui a publié les voit.
- Une entrée « Voir les statistiques » dans le menu ⋯ de la publication.
