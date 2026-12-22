# PASSIO - remettre la COPIE DE TEST (staging) au niveau de la vraie base, d'un double-clic.
# C'est le geste que demande la note GitHub [COPIE DE TEST] (docs/STAGING.md). Les deux fichiers
# Remettre-copie-de-test.* sont aussi poses dans Desktop\PASSIO : ils ne dependent pas de leur dossier.
# La vraie base n'est que LUE. Seule la copie de test est modifiee. Relancable sans risque.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$depot = "$env:USERPROFILE\Desktop\PASSIO"
$wt = "$env:USERPROFILE\Desktop\PASSIO-copie-test"
$outil = "scripts/recaler-copie-test.mjs"
$rapport = "$depot\.passio\tmp\recalage-copie-test.txt"

# Un dossier de travail a part : le depot principal, et ce qui y est en cours, ne bougent pas.
Set-Location $depot
git fetch origin main
if (Test-Path $wt) { Set-Location $wt; git checkout --detach origin/main } else { git worktree add --detach $wt origin/main; Set-Location $wt }
if (($LASTEXITCODE -ne 0) -or -not (Test-Path $outil)) { Write-Host "Copie de travail impossible : rien n'est fait." -ForegroundColor Red; Read-Host "Entree pour fermer"; exit 1 }

Write-Host "`n== Copie de test : remise a niveau ==" -ForegroundColor Cyan
node $outil --appliquer --attendre-ci --rapport $rapport
if ($LASTEXITCODE -eq 0) {
  Write-Host "`nFini : la copie de test a la meme structure que la vraie base." -ForegroundColor Green
} else {
  Write-Host "`nPas termine. La vraie base n'a pas ete touchee." -ForegroundColor Yellow
  Write-Host "Si le message parle de jeton ou de 'unauthorized' : lance 'supabase login' puis relance ce fichier." -ForegroundColor Yellow
  Write-Host "Sinon, dis simplement a Claude que ca n'a pas marche : il lira le compte rendu." -ForegroundColor Yellow
}
Read-Host "Entree pour fermer"
