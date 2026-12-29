# Contre-revue finale — PR #1616, témoin de reprise des plafonds de stockage

Ce rapport a été rédigé par Claude Code (Opus 5.5), agent du workflow GitHub Actions, à la demande inline de PASSIO74. **Ce n'est pas une revue humaine.**

- Révision revue : `4e550fa3242c5f42bae654c6ad7366cae02d3539`, telle que reproduite dans le corps de la PR (diff « sans contexte »).
- Base : `1448f6e2e660047b8f6036e2f087c29968a2898f`, soit `main` au déclenchement.
- Fichiers concernés : `docs/RECUPERATION.md`, `scripts/restaurer-donnees.js` et `tests/unit/restaurer-phases.test.mjs`.

## Verdict

**Favorable, sans blocage.** Le témoin est créé et persisté avant toute suspension. Il n'est retiré qu'après relecture de la limite initiale. Sa présence ou son illisibilité bloque la relance, `--verifier` et le verdict. La documentation décrit fidèlement ce comportement et ses limites.

## Points examinés

1. **Position des hunks.** Les en-têtes `@@` correspondent tous aux sources de `main`. Les décalages cumulés vont de +3 à +64. La ligne retirée de `docs/RECUPERATION.md:67` est identique à celle de `main`. Ligne 144 (après application) : le témoin est contrôlé dans `contexte()`, après les gardes CI et production et avant `lireJeton()`. Le refus arrive donc avant tout appel distant, y compris pour `--verifier`. L'erreur levée sort en code 1 (`catch` final, `restaurer-donnees.js:1250`). Le code 2 de `echec()` sur le jeton `invalide` reste distinct, ce qui rend l'assertion `status === 1` du test discriminante.
2. **Persistance.** La création utilise `openSync(..., "wx", 0o600)`, puis `fsync` du fichier. Sur POSIX, l'entrée du répertoire est aussi synchronisée, avant l'`update ... set file_size_limit = null`. Le retrait (`unlinkSync`) n'est pas synchronisé. Une coupure peut donc faire réapparaître le témoin, ce qui est un faux refus conservateur, jamais une reprise silencieuse. Sous Windows, seul le fichier est synchronisé. La documentation le dit.
3. **Retrait.** L'appel à `retirerTemoin()` se trouve dans le `finally`, après le `throw` de `!confirme`. Une limite non confirmée laisse donc le témoin en place. Le contrôle `dev`/`ino`/`size === 0n` empêche de supprimer le témoin d'un autre processus.
4. **Refus sur incident.** Il y a trois contrôles. Le premier est dans `contexte()`, hors `--purger`. Le deuxième est en tête de `medias()`. Le troisième suit `lireLimites`, ce qui ferme la fenêtre d'une exécution concurrente. Une purge ne retire pas le témoin et ne rétablit pas les plafonds : le témoin continue donc de bloquer la restauration suivante, ce qui est voulu.
5. **Diagnostics distincts.** Les motifs `reprise_temoin_creation` et `reprise_temoin_retrait` se distinguent de « envoi interrompu ou plafond non confirmé ». Dans le verdict, `temoin_plafond_local` prend la valeur `absent`, `present` ou `illisible`. La phase `temoin_plafond_local` est en échec, avec un motif propre. Elle reste séparée de `limitesNonRestaurees`, qui ne porte que des identifiants de seaux.
6. **Portée locale.** Le nom du témoin est l'empreinte SHA-256 de la référence du projet, dans `os.homedir()`. Il ne contient ni clé ni identifiant de membre. Il est indépendant de l'archive, et le test le vérifie. `dossierTemoin` ne vient que des tests, jamais du manifeste.
7. **Tests.** On y trouve une interruption réelle par `process.exit(73)` dans un sous-processus sans secret et sans `GITHUB_ACTIONS`. Viennent ensuite deux relances CLI (`[]` et `--verifier`), un refus malgré un contenu conforme, une remise confirmée, un dossier indisponible et un état illisible (octet NUL). La constante `SUSPENSION_CONTENT` est déclarée après les nouveaux tests (ligne 636 d'origine). Elle n'est lue qu'à l'exécution des tests, après l'évaluation du module, donc sans zone morte temporelle. Le verdict ne parcourt pas la racine de l'archive (aucun `readdirSync(ctx.archive)`). Les fichiers fictifs écrits par le test ne s'ajoutent donc pas aux bloquants.

## Remarques non bloquantes

- Si `fsync`, `fstat` ou la synchronisation du répertoire échouent après la création, le fichier reste en place alors qu'aucun plafond n'a été suspendu. Le refus est conservateur, mais la relance dira « Plafond à contrôler » alors que rien n'a été touché. Le même motif apparaît pour un `EEXIST` causé par une exécution concurrente.
- Le premier `exigerRemise` de `medias()` précède le test `--sans-medias`. C'est sans effet en CLI, où `contexte()` a déjà refusé.

## Ce qui a vraiment été lu et exécuté

- J'ai lu la spécification, `AGENTS.md` et `CLAUDE.md`. Sur `main`, j'ai lu `scripts/restaurer-donnees.js` (lignes 1–160, 680–870 et 1125–1250), `verdictGlobalReprise` (`scripts/lib/reprise-verdicts.js`), `bilan()`, `docs/RECUPERATION.md:64–68` et les en-têtes et lignes 636–785 du test.
- **Aucun test, audit ni script n'a été exécuté** : `node` et `npm` sont interdits à l'agent. Les 175 tests annoncés n'ont pas été rejoués ici.
- **L'empreinte SHA-256 annoncée (`81444b66…2e9d`) n'a pas été recalculée** : la commande de hachage a été refusée par la permission du runner.
- La fin du diff est présente : le bloc se ferme après le dernier hunk du test (`@@ -669,0 +789 @@`), et `</details>` suit.
- Je n'ai accédé à aucun service, archive ou secret, et je n'ai modifié aucun script, test ni réglage d'autorisation.
