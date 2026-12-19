# PASSIO sur Android (Play Store)

L'app ouvre https://passio-app.netlify.app en plein écran, par une **Trusted Web
Activity** : c'est le Chrome du téléphone qui affiche PASSIO, sans barre d'adresse.

- Une mise en production du site met l'app à jour. On ne renvoie une version au
  Play Store que si ce dossier change (icône, nom, permissions, version d'Android).
- Pourquoi pas Capacitor ici : Google refuse « Continuer avec Google » dans une
  WebView, et les médias protégés, Turnstile, le service worker et les
  notifications Web Push dépendent de l'origine du site.

## Compiler

`.github/workflows/android.yml` compile à chaque push qui touche `android/`, ouvre
l'app sur un émulateur et garde l'APK, le bundle et les captures (artefact
`passio-android`). En local : JDK 17, SDK Android 36, `./gradlew assembleDebug`.

L'APK d'essai est signé d'une clé jetable : désinstaller l'ancien avant d'en
installer un nouveau.

## Reste à faire avant le Play Store

1. Créer le compte Google Play Console, puis la clé d'envoi (hors du dépôt, qui
   est PUBLIC). Le build la lit dans `PASSIO_ANDROID_KEYSTORE`,
   `PASSIO_ANDROID_KEYSTORE_PASSWORD`, `PASSIO_ANDROID_KEY_ALIAS` et
   `PASSIO_ANDROID_KEY_PASSWORD`.
2. Servir `/.well-known/assetlinks.json` en production, avec l'empreinte SHA-256
   de la clé **de signature du Play Store** (Play Console → Intégrité de l'app) et
   celle de la clé d'envoi. Sans ce fichier, Chrome montre sa barre d'adresse et
   les liens partagés n'ouvrent pas l'app.
3. Vérifier que `fr.passio.app` convient : ce nom est définitif dès le premier envoi.
4. Fiche du store, formulaire « Sécurité des données », classification du contenu.
