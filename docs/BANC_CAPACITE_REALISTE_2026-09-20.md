# Banc authentifié de capacité — staging

`scripts/charge-realiste.mjs` complète le stress historique `charge.mjs`. Il mesure des parcours API et des connexions Realtime avec des comptes distincts. Il ne mesure ni le rendu navigateur, ni le téléchargement de médias, ni les inscriptions par email. Ses résultats ne certifient pas la production : vérifier notamment les publications et triggers des deux projets.

## D'un double-clic (2026-12-23)

`scripts/Mesurer-la-charge.cmd` (aussi à la racine de `Desktop\PASSIO`) enchaîne tout : il attend que la CI libère la copie, garde l'ordinateur éveillé, joue un essai à deux comptes puis les paliers 25, 50, 100 et 200, et écrit un bilan en français à côté du rapport brut, dans `.passio/tmp/Mesures-de-charge`. Il regarde chaque minute si la CI est revenue sur la copie : un palier mesuré à ce moment-là est marqué « à refaire ». Outil : `scripts/mesurer-la-charge.mjs`.

⚠️ **Dire sur l'issue #1375 quand on commence et quand on finit** : la CI et l'autre agent se servent de la même copie. Le rapport brut et le manifeste restent sur le poste ; on ne publie que le bilan.

## Avant toute exécution

La seule cible autorisée est `fcksxofaelcdmmifnwjo`. Un plan ne lit aucune clé et ne fait aucun appel réseau :

```powershell
node scripts/charge-realiste.mjs --projet fcksxofaelcdmmifnwjo --prevol
```

Après revue du code et autorisation de la campagne, prévol fonctionnel seul :

```powershell
node scripts/charge-realiste.mjs --projet fcksxofaelcdmmifnwjo --prevol --executer --sortie work/prevol-capacite.json
```

Fournir `CHARGE_SUPABASE_ANON_KEY` et `CHARGE_SUPABASE_SERVICE_ROLE_KEY` du staging, ou le PAT `SUPABASE_ACCESS_TOKEN` (repli CLI `~/.supabase/access-token`). Aucune clé n'est imprimée ni sauvegardée. L'exécution en CI est interdite.

Le prévol crée deux comptes Auth confirmés sans email envoyé, et 15 profils auteurs UUID au total pour répartir les 120 publications sous les quotas anti-flood. Ces profils supplémentaires ne sont ni des comptes connectés ni des utilisateurs mesurés. Il vérifie le fil à 60 puis 20 éléments, ses likes/commentaires/interactions et le cinquième appel de résolution des auteurs, puis une publication reçue par l'autre compte et un message privé V3 effectivement reçu. Une réponse vide ou une jointure absente échoue. Le compteur de likes est ensuite lu sous le JWT du destinataire : baseline de fixture à 1, like de l'auteur maintenu jusqu'à constater 2, retrait de sa clé exacte puis retour à 1. Ce contrôle est hors mesure et ne change pas l'aller-retour rapide des likes du scénario mesuré ; un échec laisse son journal disponible pour le nettoyage.

Les comptes du banc utilisent le domaine réservé **`passio-capacite.test`**. Le domaine `passio-e2e.test` est réservé aux suites E2E : leur teardown CI supprime tous ses comptes sur staging, sans limite d'âge et sans connaître les campagnes locales. Partager ce domaine peut faire disparaître comptes et membres de conversation en pleine mesure, puis produire des HTTP 403 qui ne signalent pas une saturation. Le domaine séparé évite cette purge ; il ne garantit pas l'absence de contention CPU/réseau avec la CI.

## Campagne

```powershell
node scripts/charge-realiste.mjs --projet fcksxofaelcdmmifnwjo --paliers 25,50,100,200 --duree 90 --executer --sortie work/capacite.json
```

Le mode par défaut est `--pages 60,20`. Après une comparaison contrôlée à faible palier, on peut réserver le budget au scénario optimisé :

```powershell
node scripts/charge-realiste.mjs --projet fcksxofaelcdmmifnwjo --paliers 200 --pages 20 --duree 90 --executer --sortie work/capacite-200-page20.json
```

`--pages` accepte exclusivement `20` ou `60,20`. Le mode `20` exécute uniquement cette variante à chaque palier, inscrit `comparaisonDemandee: false` et laisse `comparaisons` vide. Son prévol conserve les deux lectures 60/20 pour vérifier le contrat. Il ne fournit donc aucun gain avant/après ; un passage réussi à 200 est un palier observé, pas le maximum de l'application. Un saut de palier doit être décidé après les mesures précédentes sans dégradation de service, pas pour contourner un verdict rouge.

La campagne s'arrête au budget même si tous les paliers n'ont pas été atteints. À partir d'une première mesure à 25 personnes, projeter séparément HTTP et Realtime avant de choisir les variantes : le trafic de diffusion peut croître plus vite que le nombre de personnes. Répéter le contrôle de page 60 à chaque palier peut consommer la réserve avant la mesure à 200. Conserver le budget de 180 Mo plus 20 Mo de nettoyage ; une interruption pour budget signifie « mesure incomplète », pas « application saturée ». Ne jamais fusionner les p95 de campagnes distinctes en une fausse comparaison.

Les paliers sont croissants, compris dans 25/50/100/200, et utilisent autant d'identités distinctes que de personnes annoncées. Les comptes sont créés une seule fois ; 200 comptes prennent au moins 7,5 minutes pour espacer les logins. Préparation, connexion des sockets, échauffement de quatre comptes et nettoyage sont chronométrés séparément de la mesure. La durée configurable est 30 à 160 secondes ; les requêtes ont une échéance de 12 secondes, et une garde arrête les requêtes encore actives à 180 secondes. Les 20 secondes de marge évitent de confondre un dernier parcours en cours avec une saturation à la limite du palier.

> **2026-11-09** : le profil par défaut est devenu `--profil-realtime transition5` — les cinq liaisons de TRANSITION que l'app garde jusqu'à la migration qui vide la publication (accusés de lecture, interactions ajout/retrait, commentaires, commentaires d'activité) ; profils, publications et lives ne sont plus écoutés (fiche « 📴 » de `docs/journal/capacite-perf-realtime.md`). Le paragraphe suivant décrit le profil d'avant.
>
> **Puis, avec la migration** (`migration_realtime_public_hors_cdc_2026-11-09.sql`, publication VIDE) : le profil par défaut est `sans-cdc` — aucune liaison, aucun join de `realtime:db`, un seul canal par socket (`user:<uuid>`). `transition5` et `legacy12` restent consultables hors ligne (`--executer` les refuse : contre la base migrée, leur join serait refusé).

Le profil par défaut était `--profil-realtime likes-visibles10` : chaque socket rejoint les dix handlers `postgres_changes` du chemin V3 (neuf tables distinctes) et le canal privé de son utilisateur. Seuls les deux bindings globaux `post_likes` INSERT/DELETE ont été retirés ; publications et messages restent livrés par Realtime. La réponse du serveur doit confirmer exactement les dix bindings attendus, avec leurs filtres ; un nombre correct de bindings différents échoue aussi. L'ancien profil `--profil-realtime legacy12` reste disponible pour plans et tests hors ligne, mais est refusé avec `--executer`. Il ne fournit pas une seconde campagne réseau ni une comparaison avant/après automatique.

Le scénario complet conserve les mêmes lectures, likes retirés après insertion, publications, messages, données, graine et pauses de 5 à 10 secondes. En supplément, chaque acteur garde trois posts visibles, pris en tête de sa dernière page de fil (initialement les trois fixtures les plus récentes). Un minuteur indépendant relit au maximum trois compteurs **séquentiellement**, avec une période déterministe de 15 000 ms + jitter de 0 à 1 499 ms entre débuts de cycles. **Depuis le 21 septembre, cette période suit la cadence du produit** (`--compteurs-cadence adaptative`, défaut) : le pas repart de 15 000 ms et est multiplié par 1,5 à chaque cycle où aucun des trois compteurs n'a changé (22 500, 33 750, 50 625 puis plafond 60 000 ms), revient à 15 000 ms dès qu'un compteur change, qu'une lecture échoue ou qu'un post n'a jamais été relu par ce compte (le premier cycle est donc toujours vif) ; le jitter déterministe s'ajoute au pas courant. `--compteurs-cadence fixe` rejoue la cadence d'avant (15 000 ms constants) pour une comparaison avant/après sur le même scénario ; la politique est la copie ESM de `compteursProchainPas` (app-03) et un verrou unitaire compare les deux suites. Le rapport inscrit `politique`, `cycles`, `cyclesCalmes` et `headParPersonne` dans `compteursVisibles`, et chaque cycle porte `vivant` et `pasMs`. Sur 90 s de calme, un acteur fait 4 cycles au lieu de 6 ; sous une charge où les trois compteurs bougent à chaque cycle, les deux cadences se confondent. Les premiers cycles sont étalés de 200 à 14 999 ms, avec une dérivation de graine indépendante du départ des actions (resté sur cinq secondes), conformément au démarrage étalé du produit. Cet étalement peut faire tenir cinq plutôt que six cycles dans les 90 secondes pour certains acteurs ; les appels réellement faits restent tous comptés. Chaque lecture utilise `HEAD /post_likes?select=post_id&post_id=eq.<id>`, `Prefer: count=exact` et le JWT de l'acteur. Un `Content-Range` absent ou ne contenant pas de total entier exact échoue ; zéro est un compte valide. Aucun GET du fil ne supprime ces HEAD : son ensemble de likes peut être tronqué et ne certifie pas un total exact. Le choix de trois posts constamment visibles est une hypothèse du scénario, pas une mesure de visibilité navigateur ; navigation, rotation parmi plus de trois posts et retour d'onglet relèvent des tests du produit.

La validation des commentaires suit les posts réellement présents dans la page. Chaque post de fixture encore visible doit rendre son commentaire exact (identifiant, post et auteur attendus). Les nouveaux posts publiés pendant le scénario n'ont pas de commentaire : lorsque vingt nouveautés ont remplacé les vingt fixtures de la page, un tableau de commentaires vide est légitime. Cette page reste tenue de rendre vingt posts avec leurs profils ; aucune tolérance n'est ajoutée pour un fil vide ou une fixture incomplète. Sans auteur de commentaire, la requête de profils est omise au lieu d'envoyer `id=in.()` ; le chargement comporte alors quatre appels plutôt que cinq. Le premier essai à 200 du 21 septembre a révélé cette erreur du banc : les 1 040 premières lectures commentaires réussissaient, puis les 65 lectures après la vingtième publication rendaient HTTP 200 et étaient rejetées par l'ancien minimum global de un commentaire. Cette correction ne requalifie pas ce résultat : la latence des cycles de compteurs y dépassait aussi le seuil fixé.

Les deux canaux du banc ne couvrent pas le troisième canal `ring` du produit pour les appels. Le banc ne qualifie donc pas les appels ni leur charge. Une requête HTTP n'est jamais présentée comme un utilisateur.

Les `phx_reply` ne suffisent pas : chaque nouvelle socket doit aussi recevoir `system`, `extension: postgres_changes`, `status: ok` sur son canal DB avant l'échauffement. L'absence de ce signal sous 15 secondes ou un statut d'erreur invalide la connexion. Le canal privé utilisateur n'a pas de bindings PostgreSQL et n'est pas soumis à ce troisième signal. Ce garde suit le [protocole officiel](https://supabase.com/docs/guides/realtime/protocol#postgres-changes-subscription-errors) et la [documentation de diagnostic](https://supabase.com/docs/guides/troubleshooting/realtime-postgres-changes-troubleshooting). Il ferme une lacune du banc ; il n'attribue pas rétroactivement un ancien timeout à cette seule cause.

Le rapport date en ISO les phases, chaque appel HTTP, les joins, la confirmation CDC et les fermetures. Les compteurs `system` et délais restent associés à la génération de socket. Les frames reçues sont aussi agrégées par phase, palier, page, table et opération PostgreSQL, avec familles séparées pour Broadcast et protocole ; ce sont des livraisons effectivement reçues, pas un nombre d'écritures ou de destinataires théoriques. Aucun payload supplémentaire n'est sauvegardé. Une sonde conserve les index auteur/destinataire et les clients qui ont reçu son identifiant avant le verdict, sans corps de publication ni JWT. Après un timeout, une lecture `select=id` sous le JWT du destinataire consigne seulement visibilité/statut : une ligne visible avec événement absent et une ligne invisible sont deux diagnostics distincts. Les éventuelles réceptions tardives pendant cette lecture sont consignées séparément et ne transforment jamais l'échec en succès. Le délai de livraison reste 10 secondes, comptées avant le POST ; la lecture diagnostique est séparée des percentiles de charge.

À chaque palier, page 60 puis page 20 utilisent les mêmes comptes, fixtures et graine. Les mutations sont remises à zéro entre variantes et une empreinte du fil est comparée. Cette comparaison isole la taille de page ; elle n'exécute pas deux builds du navigateur. Le rapport sépare p95 HTTP, p95 parcours complet, latence de livraison et erreurs, et conserve les tentatives échouées dans le p95 principal. Aucun palier supérieur si erreurs > 1 %, p95 HTTP ou parcours > 1 seconde, réception Realtime absente/échouée, ou p95 Realtime > 2 secondes. Publications et messages privés doivent chacun être exercés, livrés sans échec et respecter séparément p95 ≤ 2 secondes. Le verdict conserve les seuils sur les HTTP et parcours historiques, et les applique séparément aux HEAD et cycles de compteurs : des HEAD rapides ne peuvent pas diluer un p95 historique rouge. Les statistiques globales conservent néanmoins toutes les requêtes, et le coût des compteurs n'est pas soustrait du budget.

`--scenario lecture` conserve les sessions, sockets et lectures mais retire les écritures du scénario mesuré. Son prévol vérifie une publication, sans qualifier la messagerie V3 ; son résultat est seulement une capacité de lecture avec sockets ouvertes.

## Budgets et nettoyage

Toute la campagne partage 180 Mo d'octets applicatifs HTTP/WebSocket, 150 000 frames Realtime émises/reçues, 20 000 appels HTTP et 45 minutes. Le nettoyage dispose séparément de 20 Mo et 2 000 appels, avec son propre chronomètre. Le total prévu est donc au maximum 200 Mo de charges utiles comptées. Une limite atteinte interrompt les requêtes et ferme les sockets ; les octets déjà en transit peuvent dépasser légèrement le compteur d'arrêt. En-têtes, TLS, compression et messages internes du serveur ne sont pas comptés : ce budget client n'est pas une borne contractuelle de facturation Supabase. Les HEAD sont entièrement comptés dans les appels et les latences ; leurs corps vides ajoutent zéro octet de réponse applicative, mais leurs en-têtes et leur travail SQL ne sont pas gratuits. La modification du banc ne change ni la configuration serveur ni les plafonds.

`<sortie>.manifest.json` consigne les IDs avant l'insertion des fixtures, et les emails artificiels avant chaque création Auth. Le `finally` nettoie seulement ces IDs, même après échec partiel. Aucun DDL, aucune désactivation de trigger, aucun changement de forfait, aucune suppression des anciennes fixtures `charge_*`. Une création Auth dont la réponse est perdue est signalée comme incertaine avec son email exact ; il faut alors vérifier cet email côté admin. Un arrêt forcé du processus peut empêcher le `finally` : conserver le manifeste et contrôler les résidus avant une autre campagne. Un nettoyage incomplet provoque un code de sortie en échec.

Les likes de fixture ne sont plus supprimés puis réinsérés entre variantes : chaque like mesuré choisit une clé distincte des fixtures et retire sa propre insertion. Seules les clés dont la suppression n'est pas confirmée restent au journal et peuvent être reprises. Une lecture vérifie l'ensemble exact des 120 couples post/utilisateur de fixture ; l'empreinte du fil contrôle sa première page de 60. Les insertions de préparation et les suppressions de nettoyage sont exécutées par ligne, au plus 20 lignes/s. Pour une opération écoutée par nos handlers, la cadence conserve une marge de deux générations de sockets éventuellement encore présentes côté serveur : intervalle minimal `max(50 ms, 2 × connexionsMax × 1 000 / 80)`. Elle vise 80 livraisons/s pour les abonnements du banc ; elle ne garantit pas que les anciens abonnements sont purgés ni qu'aucun autre client utilise staging. Le nettoyage peut ainsi prendre plusieurs minutes, voire une dizaine aux paliers élevés, et reste hors mesure. Une confirmation administrative de zéro abonnement résiduel, si disponible, est une preuve distincte à conserver avec la campagne.

Le 20 septembre, la configuration staging relevée par le coordinateur était 200 connexions et 100 événements/s, différente de la production. Ne pas transposer un blocage de ce staging en maximum de production ; joindre les valeurs vérifiées au rapport. Les rafales de préparation/nettoyage ne doivent pas être comptées comme des actions normales des personnes mesurées. Le banc ne modifie aucune limite serveur.

La récupération d'un nettoyage interrompu doit conserver cette portée : cible staging vérifiée, IDs du manifeste de la campagne et, pour une création Auth incertaine, email complet exact du manifeste. **Aucune recherche ou suppression globale par domaine**, y compris `passio-capacite.test`. Un HTTP 404 Auth au nettoyage reste consigné comme compte déjà disparu ; ne pas transformer cette observation en preuve de capacité ou en erreur de charge.

Une mesure prolongée par une veille ou un blocage du poste ne constitue pas une
preuve de capacité. Le verdict contrôle les durées **monotone et murale** :
pour 90 s demandées, toutes deux doivent rester au plus à **105 s**, marge de
15 s réservée à la fin des appels en vol. La mesure doit aussi couvrir la durée
demandée (tolérance de quantification de 1 ms sur l'horloge murale). Une durée
absente, invalide ou hors borne produit `DUREE_MESURE_INVALIDE`, même avec zéro
erreur et de bons p95. `dureeMuraleMs` et `validiteMesure` conservent les deux
horloges, la borne et le motif dans le rapport ; la qualification Realtime est
aussi refusée. Ce contrôle ne déduit pas la cause et ne modifie aucun réglage
d'alimentation, seuil de performance ou état distant. Il n'émet aucune nouvelle
télémétrie : cette garde concerne la preuve locale du banc, hors pilotage produit.

Validation locale sans réseau : `node --test tests/unit/charge-realiste.test.mjs`. Le banc n'a pas été lancé pendant son développement ; l'exécution staging appartient au coordinateur après revue.
