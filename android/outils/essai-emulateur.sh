#!/usr/bin/env bash
# Installe l'APK d'essai sur l'émulateur démarré et prouve que PASSIO s'ouvre en
# plein écran. Seule concession : Chrome reçoit l'option qui saute la vérification
# d'assetlinks.json, tant que ce fichier n'est pas en production.
set -euo pipefail
apk="$1"; sortie="$2"; paquet=fr.passio.app; site=https://passio-app.netlify.app
mkdir -p "$sortie"

adb root >/dev/null || true
adb wait-for-device
echo "chrome --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=$site" > /tmp/ligne-chrome
adb push /tmp/ligne-chrome /data/local/tmp/chrome-command-line
adb shell chmod 644 /data/local/tmp/chrome-command-line
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName
adb install -r "$apk"
adb logcat -c

vue() { # vue <nom> : capture l'écran et l'arbre d'interface
  adb exec-out screencap -p > "$sortie/$1.png"
  adb shell rm -f /data/local/tmp/ui.xml
  for _ in 1 2 3 4 5; do # l'arbre n'est rendu qu'écran au repos
    if adb shell uiautomator dump /data/local/tmp/ui.xml 2>&1 | grep -q 'dumped to'; then break; fi
    sleep 3
  done
  adb exec-out cat /data/local/tmp/ui.xml > "$sortie/$1.xml"
}

# ?equipe=1 : la visite ne compte pas dans l'audience (CLAUDE.md).
adb shell am start -W -n "$paquet/.LauncherActivity" -a android.intent.action.VIEW -d "$site/?equipe=1"
sleep 4;  vue 01-demarrage
sleep 45; vue 02-accueil
adb shell dumpsys activity activities > "$sortie/activites.txt"
adb logcat -d > "$sortie/logcat.txt"

echo "Affiché : $(grep -oE 'text="[^"]{2,60}"' "$sortie/02-accueil.xml" | head -25 | tr '\n' ' ')"
grep -E 'topResumedActivity|mResumedActivity' "$sortie/activites.txt" | head -3 || true

echec=0
if grep -q 'url_bar' "$sortie/02-accueil.xml"; then echo "ECHEC : barre d'adresse visible"; echec=1; fi
if ! grep -qi 'webview' "$sortie/02-accueil.xml"; then echo "ECHEC : la page n'est pas affichée"; echec=1; fi
if grep -qE "FATAL EXCEPTION" "$sortie/logcat.txt"; then grep -A12 "FATAL EXCEPTION" "$sortie/logcat.txt" | head -40; echec=1; fi

# Quitter, puis rouvrir par l'icône, comme une personne.
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell monkey -p "$paquet" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 15; vue 03-reouverture
if grep -q 'url_bar' "$sortie/03-reouverture.xml"; then echo "ECHEC : barre d'adresse à la réouverture"; echec=1; fi
exit $echec
