# PASSIO - remettre la COPIE DE TEST (staging) au niveau de la vraie base, d'un double-clic.
# C'est le geste que demande la note GitHub [COPIE DE TEST] (docs/STAGING.md). Les deux fichiers
# Remettre-copie-de-test.* sont aussi poses a la racine de Desktop\PASSIO.
# La vraie base n'est que LUE. Seule la copie de test est modifiee. Relancable sans risque.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Arreter($texte) { Write-Host "`n$texte" -ForegroundColor Red; Read-Host "Entree pour fermer"; exit 1 }

# Le depot est celui ou se trouve ce fichier : il peut changer de place.
$depot = git -C "$PSScriptRoot" rev-parse --show-toplevel
if (-not $depot) { Arreter "Dossier PASSIO introuvable : rien n'est fait." }
$tmp = "$depot/.passio/tmp/recalage"
$outil = "$tmp/outil"
$rapport = "$depot/.passio/tmp/recalage-copie-test.txt"

# L'outil est extrait de la derniere version en ligne, a part : ni le depot, ni ce qui y est en cours, ne bougent.
# Pas de dossier de travail git : deplace, il ne se retrouve plus (22/12).
git -C "$depot" fetch origin main
if ($LASTEXITCODE -ne 0) { Arreter "GitHub injoignable : rien n'est fait." }
$ref = "origin/main"
New-Item -ItemType Directory -Force $tmp | Out-Null
if (Test-Path $outil) { Remove-Item -Recurse -Force $outil }
git -C "$depot" archive --format=zip -o "$tmp/outil.zip" $ref scripts/recaler-copie-test.mjs scripts/lib migrations
if ($LASTEXITCODE -ne 0) { Arreter "Outil introuvable dans $ref : rien n'est fait." }
Expand-Archive -Path "$tmp/outil.zip" -DestinationPath $outil -Force
if (-not (Test-Path "$outil/scripts/recaler-copie-test.mjs")) { Arreter "Outil non extrait : rien n'est fait." }

Write-Host "`n== Copie de test : remise a niveau ==" -ForegroundColor Cyan
$debut = Get-Date
node "$outil/scripts/recaler-copie-test.mjs" --appliquer --attendre-ci --rapport "$rapport"
$code = $LASTEXITCODE
# Un compte rendu neuf, sinon l'outil n'a pas tourne : un code 0 ne suffit pas.
if (($code -eq 0) -and (Test-Path $rapport) -and ((Get-Item $rapport).LastWriteTime -ge $debut)) {
  Write-Host "`nFini : la copie de test a la meme structure que la vraie base." -ForegroundColor Green
} else {
  Write-Host "`nPas termine. La vraie base n'a pas ete touchee." -ForegroundColor Yellow
  Write-Host "Si le message parle de jeton ou de 'unauthorized' : lance 'supabase login' puis relance ce fichier." -ForegroundColor Yellow
  Write-Host "Sinon, dis simplement a Claude que ca n'a pas marche : il lira le compte rendu." -ForegroundColor Yellow
}
Read-Host "Entree pour fermer"
