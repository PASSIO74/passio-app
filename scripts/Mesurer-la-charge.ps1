# PASSIO - mesurer combien de personnes l'app tient a la fois, d'un double-clic.
# Tout se passe sur la COPIE DE TEST, avec des comptes inventes, effaces a la fin. La vraie base n'est pas touchee.
# Environ 45 minutes, ordinateur allume. Les resultats arrivent dans le dossier Mesures-de-charge.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Arreter($texte) { Write-Host "`n$texte" -ForegroundColor Red; Read-Host "Entree pour fermer"; exit 1 }

$depot = git -C "$PSScriptRoot" rev-parse --show-toplevel
if (-not $depot) { Arreter "Dossier PASSIO introuvable : rien n'est fait." }
$tmp = "$depot/.passio/tmp/charge-outil"
$outil = "$tmp/outil"
$resultats = "$depot/.passio/tmp/Mesures-de-charge"

# L'outil est extrait de la derniere version en ligne, a part : ni le depot, ni ce qui y est en cours, ne bougent.
git -C "$depot" fetch origin main
if ($LASTEXITCODE -ne 0) { Arreter "GitHub injoignable : rien n'est fait." }
New-Item -ItemType Directory -Force $tmp | Out-Null
if (Test-Path $outil) { Remove-Item -Recurse -Force $outil }
git -C "$depot" archive --format=zip -o "$tmp/outil.zip" origin/main scripts js/fil-cartes.js
if ($LASTEXITCODE -ne 0) { Arreter "Outil introuvable dans la version en ligne : rien n'est fait." }
Expand-Archive -Path "$tmp/outil.zip" -DestinationPath $outil -Force
if (-not (Test-Path "$outil/scripts/mesurer-la-charge.mjs")) { Arreter "Outil non extrait : rien n'est fait." }

Write-Host "`n== Mesure de charge, sur la copie de test ==" -ForegroundColor Cyan
Write-Host "Environ 45 minutes. Laisse l'ordinateur allume et cette fenetre ouverte ; tu peux continuer a t'en servir." -ForegroundColor Cyan
# Un ordinateur qui s'endort fausse la mesure : il reste eveille le temps qu'elle dure, sans changer un reglage.
$veille = Start-Process powershell -WindowStyle Hidden -PassThru -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$outil/scripts/rester-eveille.ps1`"", "100")
node "$outil/scripts/mesurer-la-charge.mjs" --dossier "$resultats"
$code = $LASTEXITCODE
if ($veille -and -not $veille.HasExited) { Stop-Process -Id $veille.Id -ErrorAction SilentlyContinue }
if ($code -eq 0) {
  Write-Host "`nFini. Dis a Claude que la mesure est faite : il lira les resultats." -ForegroundColor Green
} else {
  Write-Host "`nPas termine. La vraie base n'a pas ete touchee." -ForegroundColor Yellow
  Write-Host "Si le message parle de cles ou de jeton : lance 'supabase login' puis relance ce fichier." -ForegroundColor Yellow
  Write-Host "Sinon, dis simplement a Claude que ca n'a pas marche." -ForegroundColor Yellow
}
Read-Host "Entree pour fermer"
