# 38 — L'Agenda des activités : Rencontrer et la page d'une passion (2026-12-04)

## La demande

Un testeur, capture Instagram relayée par Benjamin : il aime l'interface et les centres d'intérêt, et propose « un onglet genre rendez-vous où tu pourrais regrouper tous les événements en fonction de leur catégorie sur un planning » — pour que ceux qui veulent rencontrer leur communauté en vrai puissent « se projeter ».

Deux maquettes le même jour : la vue Agenda de Rencontrer (« J'adore l'idée, mets-le en ligne »), puis l'agenda en tête de chaque page de passion (« pour voir de suite tous les events prévus ») — « Ok, mets tout en ligne ».

## Ce qui change — lot UI-4A6, `js/ui-v4a6-agenda.js`, actif par défaut

### ① Rencontrer : une quatrième vue, « Agenda »

- Le commutateur devient **Liste · Agenda · Carte · Filtre** (la barre porte `data-v4a6` tant que la case y est).
- Trois pastilles : **Toutes**, **Mes passions**, **Je participe**.
- **Planning Semaine** (7 jours glissants depuis aujourd'hui, jusqu'à 8 semaines en avant) ou **Mois** (le mois en cours et les deux suivants).
- **Une ligne par passion** : « Tes passions » d'abord (même sans activité), puis « Autour de toi », triées par nombre d'activités RÉELLES — six lignes, puis « Afficher les N autres passions ».
- **Une case** = l'heure de la première activité du jour (le réel d'abord) et « +N » pour les suivantes ; pleine si tu participes, hachurée si c'est un exemple.
- Toucher une case, une ligne ou un jour **filtre la liste dessous** ; la pastille ✕ rend la liste entière.
- **Une case libre** (pointillés) d'une de TES passions ouvre « Rien de prévu ce jour-là » → « Proposer une activité ce jour-là » → le formulaire de création, passion ET jour déjà remplis.
- Dessous, **« Activités »**, rangées **Par passion** ou **Par jour**, avec le bouton de la ligne : « Je participe » (corail), « Liste d'attente », ta réponse, « Tu organises », « Annulé » ou « Exemple ».

### ② La page d'une passion (`openPassionExplorer`, app-07)

- app-07 pose un hôte VIDE `#pexAgenda` juste avant le bouton « Voir les activités » et demande sa peinture à `PassioUIV4A6.peindrePassion(pid, label)` (`_pexAgendaHoteHTML`, `_pexPeindreAgenda`).
- En tête de page : « Agenda » et « N à venir · M exemples », **Près de <ville> / Partout** (50 km autour de la référence du moteur, `_irlReferenceLoc`), une **bande de 14 jours** (un point par activité, plein si tu participes ; un jour vide propose d'en créer une), puis la liste rangée **Cette semaine / La semaine prochaine / Plus tard en <mois> / En <mois> / Exemples** — quatre lignes, puis « Voir les N autres activités ».
- **« Ouvrir l'agenda complet »** ferme la feuille et ouvre ① filtré sur la passion (`PassioUIV3.seeActivities(pid)` puis la vue Agenda) ; « ＋ Proposer une activité <passion> » ouvre le formulaire.
- Peint, l'agenda **masque** l'ancien bouton « Voir les activités » (`#pexAgenda[data-v4a6-peint="1"] + .pex-activites`) — masqué, jamais retiré.

## Invariants

- **Aucun moteur neuf.** ① lit `_filterIrlEvents(allEvents())`, la MÊME liste que Liste et Carte (Quand ?, Où ?, Quelles passions ?, Horaire, recherche). « Toutes / Mes passions » appellent `setIrlPassionsToutes` / `setIrlPassionsMiennes` ; « Je participe » porte `data-irlfilter="joined"` (délégation d'app-07). Participer = `setEventRsvp(id, "going")`, répondre = `openEventRsvpSheet`, la fiche = `openEventDetails` ; proposer = `openCreateEvent(null, passion)` puis le jour posé dans `#evDate` — le formulaire reste l'autorité (passion organisable, date future, compte requis).
- **Le commutateur est partagé par quatre lots** (UI-4A3 le construit, UI-4A4 y pose « Filtre », UI-4A5 en fait une vue, UI-4A6 y ajoute une case). La case s'INSÈRE avant « Carte », rien n'est reconstruit ; le panneau se range entre la barre et `#eventList`, **jamais à `barre.nextSibling`** (UI-4A5 s'y ancre). Les quatre vues sont exclusives : écouteur en CAPTURE sur `document` (comme UI-4A5) ; ouvrir l'agenda ferme Filtre (`PassioUIV4A5.close("vue")`) et quitte la Carte ; fermer rend la sélection à UI-4A3 par un `refresh()` DIFFÉRÉ, sauf si Filtre vient de la prendre.
- ⚠️ **`PassioUIV4A3.refresh` ne s'appelle que si UI-4A3 est ACTIF** (`rafraichirVueListe`) — et `poserBarre`, qui EST cette surface publique, porte désormais son propre verrou de coupure : appelée par la coupure d'UI-4A6 pendant qu'UI-4A3 était coupé, elle reconstruisait la barre d'un lot éteint (rouge de `ui-v4a3-vue.spec.js`, « kill switch local », une fois le lot UI-4A6 coupé au boot de cette suite).
- **Observer, ne pas envelopper** : `renderIRL` réécrit `#eventList` à chaque rendu ; l'agenda observe la liste et l'écran, et ne réécrit rien quand son HTML n'a pas changé (anti-boucle).
- ⚠️ **La liste s'observe avec `subtree`** : une réponse (« Je participe », la feuille à trois états, la fiche) ne refait PAS la liste — `_patchEventCardJoin` (app-07) réécrit le pied de la seule carte concernée. Observée en `childList` seul, la liste ne disait rien, et l'agenda gardait « Je participe » sur une activité où l'on venait de s'inscrire (trouvé par l'audit avant fusion ; verrou ④ bis, avec le VRAI `setEventRsvp`). Sans risque de boucle : le module n'écrit jamais dans `#eventList`.
- **Un exemple reste un exemple** (`_irlEstExemple`, discriminant unique) : les comptes ne disent que le réel, les exemples à part ; un exemple n'a ni chiffres ni bouton de participation — **même première visite coupée** (`masquerChiffresDemo` vaut alors faux : la décision est `_irlEstExemple(ev) || masquerChiffresDemo(ev)`, verrou ⑧ bis) ; partout, **le réel d'abord**.
- **Une case libre** n'existe que pour TES passions, quand le catalogue BRUT n'a rien ce jour-là (un filtre masque des activités, il n'en fait pas disparaître), et jamais avec « Je participe » ou une recherche active. La date n'est écrite dans `#evDate` que si elle n'est pas passée.
- **Le corail** ne sert qu'au bouton de participation — « Je participe », ou « Liste d'attente » quand c'est complet, comme la carte UI-4A2 (§5 : réservé au passage au réel).
- **Un titre d'activité est du TEXTE** : tout contenu passe par `escapeHtml` ; les identifiants par les attributs `data-*`, jamais par un `onclick`.
- **État en mémoire seule** (vue, mode, semaine, choix) : rien n'est écrit dans `localStorage` ; un rechargement repart de la Liste. La page d'une passion repart d'un état NEUF à chaque ouverture (`peindrePassion`) — seuls les gestes dans la page le gardent — et mémorise le profil d'où l'on vient (`retourUserId`) pour se rouvrir à l'identique après « Plus tard » (verrou ⑦ bis).
- **Bloc CSS UI-4A6 juste AVANT le bloc UI-4A5**, qui reste le dernier de `styles.css` (écrit en binaire, CRLF).

## Coupures

- `localStorage.passio_ui_4a6 = "0"` ou `window.PASSIO_UI_4A6 = false` (+ `PassioUIV4A6.apply()` en cours de session) : la case et le panneau partent, la barre retrouve ses trois cases et la Liste sa sélection ; la page passion garde son hôte VIDE et retrouve « Voir les activités ».
- **Disjoncteur** : une exception dans la décoration OU dans le rendu de l'agenda coupe le lot pour la session (`enPanne`) et rend l'écran d'avant — une seule fois : un rendu qui lève laisserait sinon une vue vide (la liste est masquée dessous) et relancerait l'erreur à chaque `renderIRL`.
- ⚠️ **Pas encore de coupure DISTANTE** : la liste blanche de `reglages_distants` vit aussi dans `supabase/functions/_shared/reglages.js` (contre-revue). À ajouter si le lot doit pouvoir s'éteindre sans déploiement.

## Télémétrie

`ui_v4a6_ouvre`, `_ferme`, `_rsvp`, `_proposer`, `_complet`, `_coupe`, et **`_geste` (Rencontrer) / `_pex` (page passion) pour TOUT autre geste**, `k` = le geste (`prec`, `suiv`, `case`, `mode`, `pex-jour`…) — méta `v`, `src`, `j`, `r`, `k`, `mode`, `full` : aucune passion, aucun titre, aucune ville.

⚠️ **Chaque geste laisse une trace, exprès** : la Sentinelle tient pour MORT un bouton dont les clics ne sont suivis d'aucun effet mesuré (action, nav, api, flow) dans les 3 s, et ouvre une enquête. La plupart des gestes de l'agenda ne font « que » le repeindre : sans `_geste`, « 7 jours plus tard » retapé trois fois passerait pour un bouton cassé. Aucun marqueur de pose (`MARQUEURS_POSE` inchangé) : chaque événement suit un geste.

## Limites connues

- La semaine est GLISSANTE (aujourd'hui + 6 jours), pas lundi → dimanche.
- Sous 360 px, les minutes quittent les cases (« 18h » pour 18h30) ; l'heure exacte est dans la liste.
- « Autour de toi » ne compte que le réel : une passion qui n'a que des exemples passe après les autres.
- Depuis la page d'une passion, répondre (la feuille) ou ouvrir une fiche FERME la page (`openModal` n'empile pas), comme toutes les portes « Voir l'activité » de l'app.
- Entre 360 et 374 px, une heure à minutes s'écrit en 9 px dans sa case (≈ 28 px de large).

## Verrous

Depuis le 5 décembre, le bouton Agenda est disponible au démarrage. Son premier clic, ou l’ouverture d’une page de passion, charge le calendrier. En production, son adresse contient l’empreinte de son contenu et le navigateur vérifie ses octets. Le service worker le prépare après le chargement de la page pour permettre une première ouverture hors ligne. Une coupure laisse la liste utilisable et un nouveau clic réessaie.

Sur des builds minifiés du même commit de base, l’extraction a réduit le HTML de 496 722 à 464 443 octets avant compression et de 130 500 à 122 282 octets avec Brotli de niveau 5. Sur cinq ouvertures à froid par variante dans Chromium mobile simulé (Pixel 7, CPU ralenti quatre fois, 1,6 Mbit/s et 80 ms de latence), la première frame après l’événement de démarrage est passée de 5,07 s à 4,63 s en médiane. Le test utilisait des données locales et un cache vide.

`tests/e2e/ui-v4a6-agenda.spec.js` (17) : la place de la case, le planning et ses filtres, la case libre et le jour pré-rempli, les commandes du moteur, une réponse par le vrai moteur qui repeint (bouton ET feuille), la vue Mois, l'exclusivité des quatre vues, la page passion, son état neuf et son retour au profil, l'agenda complet (sans aucune demande de position — compteur et témoin), les exemples (première visite active ou coupée), un titre piégé, les deux coupures, et l'absence de débordement à 320, 390 et 430 px.

Suites historiques qui coupent le lot au boot et gardent TOUTES leurs assertions (convention des lots du commutateur) : `ui-v4a3-vue.spec.js`, `ui-v4a4-outils.spec.js`, `ui-v7-lot.spec.js` (trois cases), et un test chacune dans `lot3-fil-rencontre.spec.js` ④ et `ui-v3-passerelle.spec.js` (le bouton « Voir les activités » et « Créateurs » en tête de la page passion).
