#!/usr/bin/env bash
# Installe PASSIO sur un simulateur d'iPhone, l'ouvre et lit ce que la page affiche.
set -euo pipefail
app="$1"; sortie="$2"; mkdir -p "$sortie"
id=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
d = json.load(sys.stdin)["devices"]
t = [(k, x) for k, v in d.items() if "iOS" in k for x in v if x["name"].startswith("iPhone")]
k, x = sorted(t, key=lambda p: [int(n) for n in p[0].split("iOS-")[1].split("-")])[-1]
print(x["udid"]); print(k, x["name"], file=sys.stderr)')
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b > /dev/null
xcrun simctl install "$id" "$app"
xcrun simctl launch --console-pty "$id" fr.passio.app > "$sortie/console.txt" 2>&1 &
lancement=$!
sleep 5;  xcrun simctl io "$id" screenshot "$sortie/ios-01-demarrage.png"
for _ in $(seq 1 24); do
  sleep 5
  if grep -q CONSTAT_PASSIO "$sortie/console.txt"; then break; fi
done
xcrun simctl io "$id" screenshot "$sortie/ios-02-accueil.png"
kill "$lancement" 2> /dev/null || true
grep CONSTAT_PASSIO "$sortie/console.txt" || { echo "ECHEC : aucun constat"; tail -40 "$sortie/console.txt"; exit 1; }
for attendu in '"hote":"passio-app.netlify.app"' '"standalone":true' '"serviceWorker":true' '"ecran":true' '"bandeauInstaller":false' '"notifications":"default"' '"adresse":true'; do
  grep CONSTAT_PASSIO "$sortie/console.txt" | tr -d '\\' | grep -qF "$attendu" || { echo "ECHEC : $attendu attendu"; exit 1; }
done
