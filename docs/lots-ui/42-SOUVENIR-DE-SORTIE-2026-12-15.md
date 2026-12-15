# Lot 42 — Le souvenir d'une sortie se comprend (2026-12-15)

**Demande** (Benjamin, capture du post de Marc R sur « Tous les chemins mènent au Rhum ! ») :
« je ne comprends pas la présentation ». Le souvenir publié par « Partager mon expérience »
portait une ligne pré-remplie `📍 Titre · Ville (9 déc)` — lue comme une localisation — et,
tout en bas, un simple lien « Voir la sortie » qui ne disait pas de quelle sortie il s'agissait.

## Ce qui change (publication reliée DIRECTEMENT à une sortie : `eventId`)
- **Bandeau de contexte** en tête de carte (`[data-v3-contexte]`) : « Marc a organisé cette sortie »
  quand l'auteur est l'organisateur (`ev.organizerId`), « Souvenir de sortie » sinon.
- **Carte de la sortie** à la place du lien : tuile date, « Sortie passée / à venir », titre, ville,
  chevron. Toujours UN SEUL bouton `[data-v3-activity]`, même porte (fiche + « Je participe »),
  nom accessible « Voir la sortie <titre> ». Placée APRÈS le texte et AVANT les actions.
- **Ligne 📍 pré-remplie** des souvenirs déjà publiés : enveloppée dans `.v3-prefill-sortie`,
  masquée par le CSS du lot — jamais effacée du texte (le kill switch la rend telle quelle).
- **Studio** : `shareEventExperience` ne pré-remplit plus cette ligne (la carte la montre).

## Invariants
- Tout est sous `:root.passio-ui-3` ; `PASSIO_UI_3=false` / `passio_ui_3="0"` rendent la carte d'avant.
- Le partage d'activité (`sharedReelData`, carte orange) est inchangé.
- Fil plein écran (téléphone) : bandeau `order: 0`, carte `order: 3`.
- Verrou : `tests/e2e/ui-v3b-activite.spec.js` « souvenir de l'organisateur ».
