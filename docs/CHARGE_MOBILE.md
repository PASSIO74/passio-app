# Délai d’affichage des médias dans le fil mobile

Ce banc compare le même fil de 20 cartes sur deux moteurs Playwright. Il isole le coût du rendu après démarrage et le délai des fichiers. Les pages concurrentes partagent le même ordinateur. Elles ne représentent ni des téléphones physiques ni des comptes simultanés sur le serveur.

## Reproduire et comparer

Depuis la racine du dépôt, après installation des dépendances et des navigateurs Playwright épinglés par le projet (`npm ci`, puis `npx playwright install chromium webkit`), lancer les contrôles puis la mesure.

```sh
node --test tests/unit/charge-mobile.test.mjs
node scripts/charge-mobile.js > charge-avant.json
```

Après modification, refaire la même commande sur le même poste au repos et avec les mêmes navigateurs, en redirigeant la sortie vers `charge-apres.json`. Les fichiers contiennent les mesures individuelles et les médianes. Ce script PowerShell affiche les deux séries successivement dans le terminal.

```powershell
foreach ($fichier in 'charge-avant.json','charge-apres.json') {
  Write-Output $fichier
  Get-Content -Raw $fichier | ConvertFrom-Json |
    Format-Table moteur, version, simultanes, delaiMs, photoMedianeMs, videoMedianeMs, sansCodec, complet
}
```

Le banc écrit sa progression et ses diagnostics sur la sortie d’erreur. En cas d’échec, il se termine avec un code non nul et écrit le JSON des essais déjà obtenus. Le scénario interrompu porte `complet: false`, sans médianes. Ne comparer que des campagnes sans erreur. Pour une reproduction ciblée, utiliser par exemple `node scripts/charge-mobile.js --moteur=chromium --paliers=1,3 --delais=0,150 --tours=3`. Les bornes sont de 1 à 5 pages, 0 à 1 000 ms et 1 à 10 tours. Le banc refuse les URL en entrée.

## Ce qui est mesuré

- Chaque tour démarre de nouveaux contextes avec `bootOnboarded`. Le code applicatif chargé est celui des sources du dépôt. Le navigateur est hors ligne, le service worker bloqué, les WebSockets interceptés et les réponses HTTP fournies en mémoire. Aucun serveur local à lancer, aucune donnée distante, aucune télémétrie au pilotage.
- Les contextes prêts lancent ensemble `renderFeed()` sur dix photos et dix vidéos alternées. Les requêtes des médias reçoivent un délai fixe, chaque carte ayant sa propre URL. L’image JPEG pèse 32 516 octets, la vidéo WebM 32 263. Le délai ne simule ni débit limité ni perte de paquets.
- **Photo**. La page mesure elle-même le délai du début de `renderFeed()` au décodage de la première photo, suivi de deux appels à `requestAnimationFrame`. Si la carte change entre-temps, la mesure continue sur la nouvelle carte, avec le même instant de départ. C’est une approximation du premier affichage. Le banc vérifie sa présence à l’écran, sa largeur et ses proportions à deux pixels CSS près.
- **Vidéo**. Avec les animations réduites, le banc refuse tout téléchargement vidéo observé avant la première photo. Il touche ensuite « Lire » sur la deuxième carte et mesure du premier événement tactile ou de pointage (à défaut, du clic) jusqu’à l’avancement de la vidéo visible et décodée. Sous WebKit Windows, si le même WebM produit l’erreur 4 dans une page témoin, le banc vérifie seulement le geste, la source posée et le nombre d’octets obtenus par une lecture explicite. La durée reste `null` et `sansCodec` vaut `true`.
- **Réseau**. Chaque essai rapporte les demandes des médias de test et les octets préparés pour leurs réponses jusqu’à la fin du parcours. Les deux compteurs enregistrent la demande avant le délai simulé, y compris si le transfert est ensuite annulé. Les requêtes par plages sont comptées individuellement. Les octets de la lecture explicite sous WebKit sont inclus. Ces compteurs ne mesurent pas la facture réseau.
- **Limites**. Le lancement de l’app, le cache du service worker, les médias protégés, l’envoi de fichiers, la base et la charge du pilotage sont hors périmètre. Une campagne sur des appareils physiques et une mesure en préproduction restent nécessaires pour ces sujets.

Pour comparer deux versions, examiner toute médiane mesurée qui augmente à la fois de plus de 25 % et de plus de 100 ms sur le même moteur et le même scénario. Rejouer au moins trois tours au repos avant d’attribuer l’écart à une modification. Ce seuil proposé aide à décider quoi examiner. Les écarts de charge du poste rendent ces mesures inadaptées au blocage automatique d’une livraison.

## Essai du 22 décembre 2026

Le banc a tourné avec Node 24, Playwright 1.65.0 et les sources de l’application `93e208c` sous Windows. Les trois tours de `node scripts/charge-mobile.js --tours=3` représentent 48 parcours. Chaque médiane porte sur trois mesures à une page et neuf mesures à trois pages.

| Moteur émulé | Pages | Délai par ressource | Première photo, médiane | Vidéo après geste, médiane |
| --- | ---: | ---: | ---: | ---: |
| Chromium, Pixel 7 | 1 | 0 ms | 184 ms | 65 ms |
| Chromium, Pixel 7 | 1 | 150 ms | 318 ms | 238 ms |
| Chromium, Pixel 7 | 3 | 0 ms | 231 ms | 72 ms |
| Chromium, Pixel 7 | 3 | 150 ms | 321 ms | 237 ms |
| WebKit, iPhone 13 | 1 | 0 ms | 754 ms | non mesurée |
| WebKit, iPhone 13 | 1 | 150 ms | 665 ms | non mesurée |
| WebKit, iPhone 13 | 3 | 0 ms | 714 ms | non mesurée |
| WebKit, iPhone 13 | 3 | 150 ms | 704 ms | non mesurée |

La photo est apparue en moins de 330 ms en médiane dans les quatre scénarios Chromium. Sous WebKit Windows, la médiane à une page a baissé de 89 ms malgré le délai supplémentaire. Cette variation illustre le bruit de mesure sur un poste partagé. Le témoin vidéo WebKit a renvoyé l’erreur 4. Les 24 parcours WebKit confirment donc le geste et la lecture explicite des octets, les 24 parcours Chromium confirment aussi le décodage et la lecture vidéo. Ces résultats ne permettent pas de prédire la rapidité d’un téléphone physique.

## Comparaison avec la préproduction du 22 décembre

Le banc serveur séparé `scripts/charge-realiste.mjs` a exercé 25 comptes simultanés pendant 90 secondes, avec des pages de 20 publications. Les 677 requêtes HTTP et les 364 parcours ont abouti. Le 95e centile atteint 990 ms par requête et 2 270 ms par parcours. Ce dernier dépasse le seuil de 1 000 ms. Les messages, le temps réel et les compteurs dépassent aussi leurs seuils. Le banc a donc arrêté la montée en charge avant le palier 50. Il faudra répéter le test sur un poste au repos avant d’attribuer les délais au serveur. Cette campagne ne valide aucun palier supérieur.

La campagne a signalé cinq erreurs de nettoyage. Après reprise ciblée, le recomptage des identifiants du manifeste dans les 13 tables concernées a confirmé leur disparition. Le banc autorise désormais deux nouvelles tentatives après une coupure réseau reconnue, uniquement pour consulter ou supprimer les lignes des lots déjà recensés pendant le nettoyage. Le filtre, la cadence et le budget restent identiques. Une tentative interrompue reste dans le diagnostic. Le verdict final du nettoyage dépend des opérations qui n’ont pas abouti et des créations de comptes incertaines.
