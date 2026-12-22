# Délai d’affichage des médias dans le fil mobile

Ce banc compare le même fil de 20 cartes sur deux moteurs Playwright. Il isole le coût du rendu après démarrage et le délai des fichiers. Les pages concurrentes partagent le même ordinateur. Elles ne représentent ni des téléphones physiques ni des comptes simultanés sur le serveur.

## Reproduire et comparer

Depuis la racine du dépôt, après installation des dépendances et des navigateurs Playwright épinglés par le projet (`npm ci`, puis `npx playwright install chromium webkit`), lancer les contrôles puis la mesure.

```sh
node --test tests/unit/charge-mobile.test.mjs
node scripts/charge-mobile.js > charge-avant.json
```

Après modification, refaire la même commande sur le même poste au repos et avec les mêmes navigateurs, en redirigeant la sortie vers `charge-apres.json`. Les fichiers contiennent les mesures individuelles et les médianes. Pour une comparaison rapide dans PowerShell, exécuter

```powershell
foreach ($fichier in 'charge-avant.json','charge-apres.json') {
  Write-Output $fichier
  Get-Content -Raw $fichier | ConvertFrom-Json |
    Format-Table moteur, version, simultanes, delaiMs, photoMedianeMs, videoMedianeMs, sansCodec
}
```

La sortie d’erreur indique la progression. Tout échec de parcours entraîne un code de sortie non nul. Pour une reproduction ciblée, utiliser par exemple `node scripts/charge-mobile.js --moteur=chromium --paliers=1,3 --delais=0,150 --tours=3`. Les bornes sont de 1 à 5 pages, 0 à 1 000 ms et 1 à 10 tours. Le banc refuse les URL en entrée.

## Ce qui est mesuré

- Chaque tour démarre de nouveaux contextes avec `bootOnboarded`. Le code applicatif chargé est celui des sources du dépôt. Le navigateur est hors ligne, le service worker bloqué, les WebSockets interceptés et les réponses HTTP fournies en mémoire. Aucun serveur local à lancer, aucune donnée distante, aucune télémétrie au pilotage.
- Les contextes prêts lancent ensemble `renderFeed()` sur dix photos et dix vidéos alternées. Les requêtes des médias reçoivent un délai fixe, chaque carte ayant sa propre URL. L’image JPEG pèse 32 516 octets, la vidéo WebM 32 263. Le délai ne simule ni débit limité ni perte de paquets.
- **Photo**. Du début de `renderFeed()` au décodage de la première photo, suivi de deux callbacks d’animation. C’est une approximation du premier affichage. Le banc vérifie sa présence à l’écran, sa largeur et ses proportions à deux pixels CSS près.
- **Vidéo**. Avec les animations réduites, le banc refuse tout téléchargement vidéo observé avant la première photo. Il touche ensuite « Lire » sur la deuxième carte et mesure du clic jusqu’à l’avancement de la vidéo visible et décodée. Sous WebKit Windows, si le même WebM produit l’erreur 4 dans une page témoin, le banc vérifie seulement le geste, la source posée et le nombre d’octets obtenus par une lecture explicite. La durée reste `null` et `sansCodec` vaut `true`.
- **Réseau**. Chaque essai rapporte les demandes des médias de test et les octets préparés pour leurs réponses jusqu’à la fin du parcours. Les requêtes par plages sont comptées individuellement. Les octets de la lecture explicite sous WebKit sont inclus. Ces compteurs ne mesurent pas la facture réseau.
- **Limites**. Le lancement de l’app, le cache du service worker, les médias protégés, l’envoi de fichiers, la base et la charge du pilotage sont hors périmètre. Une campagne sur des appareils physiques et une mesure en préproduction restent nécessaires pour ces sujets.

Pour comparer deux versions, retenir comme signal à examiner une médiane qui augmente à la fois de plus de 25 % et de plus de 100 ms sur le même moteur et le même scénario. Rejouer au moins trois tours au repos avant d’attribuer l’écart à une modification. Ce seuil proposé aide à décider quoi examiner. Les écarts de charge du poste rendent ces mesures inadaptées au blocage automatique d’une livraison.

## Exemple de lecture du 22 décembre 2026

Sur la version `93e208c`, avec Node 24 et Playwright 1.65.0 sous Windows, le poste exécutait aussi d’autres vérifications. Ces chiffres montrent la sensibilité de la mesure à la concurrence locale. Ils ne constituent pas une référence de production.

| Moteur émulé | Pages | Délai par ressource | Première photo, médiane | Vidéo après clic, médiane |
| --- | ---: | ---: | ---: | ---: |
| Chromium, Pixel 7 | 1 | 0 ms | 203 ms | 104 ms |
| Chromium, Pixel 7 | 1 | 150 ms | 451 ms | 251 ms |
| Chromium, Pixel 7 | 3 | 0 ms | 713 ms | 218 ms |
| Chromium, Pixel 7 | 3 | 150 ms | 891 ms | 311 ms |
| WebKit, iPhone 13 | 1 | 0 ms | 1 305 ms | non mesurée |
| WebKit, iPhone 13 | 1 | 150 ms | 2 720 ms | non mesurée |
| WebKit, iPhone 13 | 3 | 0 ms | 1 004 ms | non mesurée |
| WebKit, iPhone 13 | 3 | 150 ms | 3 248 ms | non mesurée |

La commande de cette campagne était `node scripts/charge-mobile.js --tours=2`. La médiane est arrondie à la milliseconde sur deux mesures à une page et six mesures à trois pages. Le poste était particulièrement occupé lors de la série WebKit à une page. Son résultat sans délai ajouté dépasse même celui à trois pages, signe qu’un tel écart ne peut pas être attribué au seul navigateur. Répéter au repos avant toute décision d’optimisation.
