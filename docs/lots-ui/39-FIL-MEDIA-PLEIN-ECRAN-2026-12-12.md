# 39 — Photos et vidéos du fil en plein écran (2026-12-12)

## La demande

Benjamin, le 2026-12-12 : « dans le fil, quand on clique sur du contenu photo ou vidéo, je voudrais que ça le mette en plein écran ».

## Avant

Toucher le média d'une carte du fil ouvrait la page de la publication (`openFeedPost` / `openPost`), comme toucher son texte. La photo restait à la taille de la carte ; une vidéo ne se lisait que dans la carte (« ▶ Lire »).

## Ce qui change

Le conteneur du média de `renderPostHTML` (app-02) porte la classe `post-media-porte` et appelle `ouvrirMediaFilPleinEcran(event, id, FEED_POST_OPEN_FN)` (app-09) :

- **Photo** → la visionneuse existante `openFullImg` (zoom au double toucher, glisser, Échap, retour système). Source : la GRANDE version quand elle se dérive (`imageGrande`), avec repli UNE fois sur la version du fil si elle ne charge pas (nouveau 3ᵉ paramètre `secours` d'`openFullImg`). Photo PROTÉGÉE : on montre l'image déjà chargée (`blob:`) ; pas encore chargée → la page de la publication.
- **Vidéo** → `openFullVideo(src, depart, declencheur)` : lecteur noir plein écran (`#fullVideoViewer`, z-index 99999), la lecture reprend où la carte en était, lancée dans le geste par `lancerVideoPublique` (mêmes règles que le fil pour les médias protégés et le geste volontaire). Croix « Fermer la vidéo », Échap, retour système (`pushOverlayHistory("video")`, `fermerVisionneuseVideo(true)` dans `closeCurrentOverlay`).
- **Tout le reste** — couverture d'ambiance (`.post-cover-photo`, `.post-cover`), carte d'activité, audio, image indisponible — ouvre la publication, comme avant.
- Le bouton « ▶ Lire » de la carte (et tout `button`/`audio`/`a` dans le média) garde son geste : lecture dans le fil.
- Télémétrie : `tel.action("fil_media_plein_ecran", { kind })`.

## Invariants

- La source vidéo n'entre dans la page que par `safeUrlAttr`, en `data-video-public-src` ; `openFullVideo` refuse ce que `safeUrlAttr` rejette.
- Une couverture d'ambiance n'est jamais le média de la publication : elle n'ouvre pas la visionneuse.
- La page de la publication reste à une tape (texte, commentaires).

Verrou : `tests/e2e/fil-media-plein-ecran.spec.js` (6).
