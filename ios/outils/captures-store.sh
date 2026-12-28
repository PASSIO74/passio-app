#!/usr/bin/env bash
# Captures d'écran pour la fiche App Store : le plus grand iPhone du simulateur (format 6,9 pouces),
# barre d'état propre, un écran de PASSIO par image. N'écrit rien en base : la page est ouverte en visiteur.
set -euo pipefail
app="$1"; sortie="$2"; mkdir -p "$sortie"
id=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
d = json.load(sys.stdin)["devices"]
t = [(k, x) for k, v in d.items() if "iOS" in k for x in v if x["name"].startswith("iPhone") and "Pro Max" in x["name"]]
k, x = sorted(t, key=lambda p: ([int(n) for n in p[0].split("iOS-")[1].split("-")], p[1]["name"]))[-1]
print(x["udid"]); print(k, x["name"], file=sys.stderr)')
xcrun simctl boot "$id" 2> /dev/null || true
xcrun simctl bootstatus "$id" -b > /dev/null
xcrun simctl status_bar "$id" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl install "$id" "$app"
prendre() { # nom, geste JavaScript (vide = l'accueil)
  xcrun simctl terminate "$id" fr.passio.app 2> /dev/null || true
  SIMCTL_CHILD_PASSIO_GESTE="$2" xcrun simctl launch "$id" fr.passio.app > /dev/null
  sleep 22
  xcrun simctl io "$id" screenshot "$sortie/$1.png"
}
prendre store-01-fil ""
prendre store-02-explorer "goTo('explore')"
prendre store-03-activites "goTo('irl')"
xcrun simctl terminate "$id" fr.passio.app 2> /dev/null || true
sips -g pixelWidth -g pixelHeight "$sortie"/store-*.png
