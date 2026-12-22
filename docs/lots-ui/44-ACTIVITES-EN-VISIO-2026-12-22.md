# Activités en visio, étape 1 (2026-12-22)

Demande de Benjamin, sur une idée de Marc Revel : des rendez-vous en visio, pour réunir des passionnés de toute la France. Étape 1 : l'organisateur colle le lien de son propre outil. Aucun appel hébergé par PASSIO, aucun partenaire, aucun coût.

## Ce qui change

- **Créer une activité** : « Sur place » / « En visio ». En visio, le lieu et le prix cèdent la place au lien (https obligatoire).
- **Rencontrer** : filtre « Toutes · Sur place · En visio », présent dès qu'une visio à venir existe. Une visio passe le filtre de ville.
- **Fiche** : « Rejoindre la visio » pour l'organisation et les participants validés, ouvert 15 minutes avant le début.

## Pourquoi sans migration

`city` = « En visio » porte le format : colonne publique, que l'aperçu d'invitation et les versions déjà installées affichent sans rien savoir du lot. Le lien va dans `address`, que `adresses_activites` ne rend qu'à `organise_activite` ou `vient_a_activite` (lu en production le 2026-12-22). `external_link`, `venue` et `description` se lisent sans compte : un lien de visio n'y va jamais.

## Limites connues

- Un participant validé reçoit le lien dès sa validation ; les 15 minutes ne sont tenues que par l'écran.
- Pas de rappel 15 minutes avant : les rappels existants sont à J-3, J-1 et H-2.
- Un lien partagé par un participant hors de PASSIO échappe à PASSIO ; la salle d'attente de l'outil reste la bonne protection.
- Une visio est gratuite : un événement de groupe en ligne payant relève, à notre connaissance, de l'achat intégré d'Apple. À vérifier avant toute ouverture au payant.
