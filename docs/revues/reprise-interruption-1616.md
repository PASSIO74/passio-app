# Contre-revue technique — reprise des médias après interruption (PR #1616)

- **Révision examinée** : `e148067eda47c876aabee208d6f400daa5aa3406` (diff reproduit dans la demande), base `main` `1448f6e2e660047b8f6036e2f087c29968a2898f`.
- **Auteur de la revue** : Claude Code (Opus 5.5), exécuté par GitHub Actions à la demande de PASSIO74. Ce n'est **pas une revue humaine**.
- **Portée** : `scripts/restaurer-donnees.js` (témoin `.passio-plafond-<sha256(ref)>.attente`, `exigerRemise`, `marquerSuspension`, branchement dans `contexte`, `envoyerAvecLimite`, `medias`, `verdict`), `docs/RECUPERATION.md` § plafonds, `tests/unit/restaurer-phases.test.mjs` (deux tests neufs, une assertion ajoutée, helper `contexte`).

## Ce qui a été lu, ce qui a été exécuté

- **Lu** : le diff complet de la demande ; dans les sources de `main`, `scripts/restaurer-donnees.js` lignes 1-240, 660-860 et 1120-1250, `scripts/lib/reprise-verdicts.js` (`verdictGlobalReprise`), `tests/unit/restaurer-phases.test.mjs` lignes 1-160, 270-312, 390-406 et 580-750, `tests/unit/reprise-schemas-prives.test.mjs` lignes 170-195, `docs/RECUPERATION.md` lignes 55-70. J'ai cherché par Grep les autres appelants du script (`tests/unit`, `tests/sql`).
- **Exécuté** : aucun test, aucun audit, aucun `node`/`npm` (le runner ne m'y autorise pas). Je n'ai pas pu recalculer le SHA-256 du diff ni les empreintes des blobs de base : `git hash-object` a été refusé. Je n'ai vérifié les numéros de lignes des hunks qu'en lisant les sources de `main`, et ils concordent. Les « 173 tests locaux » annoncés par Codex **n'ont pas été rejoués ici**.
- Je n'ai accédé à aucun service, archive, secret ou projet hébergé. La simulation d'arrêt (`process.exit(73)` dans un faux `fetch`) **ne vaut pas exercice réel**.

## Analyse

1. **Ordre suspension / témoin** : le témoin est créé (`openSync "wx"`, `fsync`) après le retour anticipé `taille <= limite` et **avant** l'`UPDATE … set file_size_limit = null`. Il n'est retiré que dans le `finally`, après `confirme === true`. Une remise non confirmée laisse le témoin et pousse le seau dans `limitesNonRestaurees`. C'est correct.
2. **Relances** : `contexte()` appelle `exigerRemise({ ref })` avant `lireJeton()`, donc avant tout appel distant. Cela vaut pour la restauration et pour `--verifier`. `--purger` est exempté et ne retire pas le témoin, comme le dit la documentation. L'erreur levée dans `contexte` (asynchrone) passe par le `catch` final, ce qui donne `ÉCHEC : …` et le code 1, conformément au test. `medias()` revérifie le témoin à l'entrée et après `lireLimites`, ce qui couvre un témoin apparu pendant l'exécution. En production, `dossierTemoin` est toujours absent du contexte : le chemin dépend donc seulement de `os.homedir()` et de `ref`, jamais du manifeste.
3. **Erreurs** : si `marquerSuspension` échoue (`EEXIST`, `EACCES`), aucun plafond n'est touché et la phase passe en refus. Si `retirerTemoin` lève (témoin modifié), l'erreur remplace le résultat de l'envoi, la phase échoue et le témoin reste. Dans tous les cas, l'échec est **sûr** : on refuse, on ne présume rien.
4. **Non-régression des plafonds** : la logique conditionnelle d'ASTRA-46 et d'Action 05 (suspension `= limite returning id`, remise `is null`, second essai, relecture) n'est pas modifiée. Le diff n'ajoute que des lignes autour.
5. **Verdict** : un témoin présent ajoute « remise locale à contrôler » à `limitesNonRestaurees` quand la liste est vide. On obtient alors `prouvee: false` et `limites_stockage: "non_retablies_ou_inconnues"`.
6. **Compatibilité des tests** : tous les appels en processus passent par le helper `contexte(a)`, qui reçoit `dossierTemoin: a.dossier`. Aucun test n'écrit donc de témoin dans le vrai profil. Les CLI déjà lancés par les tests (`restaurer-phases` « --verifier --hash-medias », `reprise-schemas-prives` « --tables », bancs `tests/sql`) feront désormais un `lstat` en lecture seule dans le dossier personnel réel du runner. Le témoin y est absent, donc ces tests ne devraient pas changer de comportement. Je n'ai pas pu le confirmer par exécution.

## Réserves, classées

- **Moyenne (non bloquante)** : `fsync` porte sur le fichier, pas sur le dossier parent. Après une coupure de courant ou un plantage du système (pas un simple arrêt du processus), l'entrée du témoin peut disparaître alors que la suspension est déjà validée côté serveur. Je suggère un `fsync` du dossier sur POSIX. Ce risque est atténué par le relevé externe, que la procédure garde obligatoire.
- **Mineure** : la sentinelle textuelle « remise locale à contrôler » est mêlée aux identifiants de seaux dans `limitesNonRestaurees`, ce qui donne « limites Storage non restaurées : remise locale à contrôler ». Le texte reste lisible, mais un lecteur automatique du JSON de preuve pourrait le prendre pour un identifiant de seau. Un champ distinct serait plus propre.
- **Mineure** : quand `marquerSuspension` échoue, l'opérateur voit « envoi interrompu ou plafond non confirmé », alors qu'aucun plafond n'a été touché. Le message est trompeur mais sans risque.
- **Mineure** : le `catch {}` du verdict avale toute erreur de `lstat` et la traite comme bloquante, sans la journaliser. Il échoue du bon côté, mais sans diagnostic.
- **Note** : le témoin bloque aussi `--tables` et `--sans-medias`, qui ne touchent pas aux plafonds. C'est prudent et cohérent avec la documentation (« bloque la relance »). La protection reste locale au poste et au profil, comme la documentation le dit.

## Verdict

**Favorable avec réserves.** Le changement est petit, il échoue toujours du côté sûr et il ne modifie pas la remise des plafonds. Aucune réserve ne bloque la fusion. La réserve moyenne (`fsync` du dossier) mérite un suivi. Avant fusion, la CI doit montrer au vert `tests/unit/restaurer-phases.test.mjs` et `tests/unit/reprise-schemas-prives.test.mjs` à cette révision.
