# Revue automatisée — droits de visibilité, préproduction seule (#1614)

Revue produite par Claude Code (Opus 5.5), exécuté par GitHub Actions. **Ce n'est pas une revue humaine** et elle ne vaut pas attestation.
Aucun SQL n'a été exécuté, aucun test lancé, aucun service ni secret consulté. Rien n'a été fusionné.

## Objet

- Révision annoncée : `6254b7a83e1603fc387d62b84292a9020e40c3a8`, fondée sur `1448f6e2e660047b8f6036e2f087c29968a2898f`.
- `migrations/migration_visibilite_restriction_preprod_2026-12-29.sql`, SHA-256 fourni `71b563ffc7080153734d1635cf66de6f55bec61b7f2974866f698f9d4a73e630`.
- `migrations/migration_visibilite_retour_preprod_2026-12-29.sql`, SHA-256 fourni `94deacec0e38042639789605f82924d338ea576e26ce3e65ef53de324cafd89e`.
- Cible unique : `fcksxofaelcdmmifnwjo` (staging, protégée dans `scripts/lib/barriere-migration.js`, et `COPIE_REF`).

**Limite de provenance** : le relecteur n'a que `main`. Il a lu les deux contenus reproduits dans la spécification, sans pouvoir lire la révision `6254b7a8` ni recalculer les empreintes. Il n'a donc pas vérifié que les contenus reproduits correspondent aux empreintes fournies, ni qu'ils correspondent à la révision.

## Contrat du lanceur, confronté au code de `main`

- `sqlAvecJournal` (`scripts/lib/barriere-migration.js:276`) insère la ligne juste après `begin;`, dans la même transaction. Ses colonnes sont `fichier` (chemin relatif), `empreinte` (SHA-256 du fichier en LF, sans l'insertion), `cible`, `attestation` (l'entrée d'`attestations.json`), `outil = 'appliquer-migration.mjs'` et `statut = 'applique'`. Les colonnes `cible`, `attestation` et `statut` sont créées au préalable par `sqlColonnesJournal`. Le lanceur peut donc déposer **exactement** la preuve attendue. Le test `xmin = txid_current() % 2^32` est cohérent avec une insertion faite plus haut dans la même transaction, sans sous-transaction.
- Pour une cible autre que la production, `choisirTrajet` donne une seule étape et `copie = null`. L'attestation est journalisée telle quelle, sans champ `copie`.
- **Condition forte** : `attestation->'cibles'` doit valoir exactement `["fcksxofaelcdmmifnwjo"]`. Une attestation multi-cible fait refuser la migration, et c'est voulu. Chaque fichier demande sa propre attestation et sa propre preuve de revue GitHub (cible protégée).
- Viser la production par erreur passe d'abord par la copie. On y journalise l'attestation de la production, dont les `cibles` diffèrent, donc le bloc lève une erreur et la production ne reçoit rien. Ce cas échoue fermé.
- Toute levée d'erreur annule la transaction, y compris la ligne de journal. Le journal ne garde que les applications validées.

## Avis — fichier de restriction

**Favorable sur le fond, aucune correction indispensable relevée.**
- Chemins : `search_path = pg_catalog, pg_temp`, objets qualifiés, `regprocedure` exacts. Corps vérifiés par SHA-256 (CR retirés), ainsi que `prosecdef`, la volatilité, le type de retour, les noms d'arguments et `proconfig`.
- Privilèges : l'état global attendu est exactement {anon, authenticated, service_role, PUBLIC}. L'état restreint est {anon, authenticated, service_role}, plus `pg_read_all_data` pour `post_is_visible` et `post_masque`. Tous les droits doivent être accordés par le propriétaire et non transmissibles. Si `postgres` n'est pas propriétaire, GRANT et REVOKE n'émettent qu'un avertissement, mais le contrôle de l'étape 1 refuse.
- Les deux usages de lecture sont maintenus. Les règles PUBLIC de `posts` (`post_masque`) et de `post_comments`/`post_likes` (`post_is_visible`) restent évaluables par `pg_read_all_data`. D'après `migrations/`, les deux règles de `comment_likes` qui appellent `comment_target_visible(text)` visent `anon, authenticated` (`comment_likes_select`) et `authenticated` (`comment_likes_visibilite_insert`). Le lecteur technique n'en a donc pas besoin. `comment_interactions` et `realtime.messages` appellent la surcharge `(text, text)`, qui est hors champ.
- Rejeu : un état restreint n'est accepté que si l'inscription précédente est ce même contenu sur la même cible. Une perte de réponse se rejoue donc sans risque.
- Atomicité : une seule transaction, avec `lock ... nowait` sur le journal (une écriture concurrente fait échouer) et un contrôle final avant le tableau de verdict.

## Avis — fichier de retour

**Favorable sur le fond, aucune correction indispensable relevée.**
- Le retour exige les trois fonctions à l'état restreint **et** une inscription précédente qui soit la restriction, sur la même cible, avec l'empreinte `71b563ff…` en constante. Cela empêche un retour sur une mauvaise opération, ou après toute migration journalisée intercalée.
- Il restaure exactement l'état global mesuré par la restriction : PUBLIC est rétabli et le droit explicite de `pg_read_all_data` est retiré.
- Il n'est pas rejouable : un second retour lève « Retour sans application immédiatement précédente ». Après une perte de réponse, il faut lire l'état en base (canal ①) au lieu de relancer à l'aveugle.
- Remarque mineure : la `suite` du retour ne contrôle pas `derniere.attestation->>'fichier'`. Ce n'est pas bloquant, car le fichier, l'empreinte, la cible et les cibles attestées sont déjà contrôlés.

## Limites

- `pg_depend` ne voit que les règles et les objets (vues, etc.). Il **ne voit pas les appels depuis le corps d'une fonction**, par exemple `comment_target_visible(text,text)`, `fil_compteurs`, `fil_temps_reel_visible` ou `interactions_cibles`. Un appelant en SECURITY INVOKER exécuté par un rôle hors de la liste perdrait l'accès sans que le contrôle le signale.
- Les comptes de liens et de règles (2/2, 6/5, 1/1) et les empreintes des corps n'ont pas été mesurés par cette revue sur la préproduction.
- Le gain est limité : anon et authenticated gardent EXECUTE. L'oracle RPC (SUP-05) reste ouvert, puisque seul PUBLIC est retiré.
- Fenêtre : toute migration appliquée à la **production** par le lanceur passe d'abord par la copie `fcksxofaelcdmmifnwjo` et y laisse une ligne de journal. Cela bloque le retour. La fenêtre doit donc geler aussi les migrations de production. Les changements faits hors lanceur (éditeur SQL, remise à niveau de la copie) ne sont pas journalisés. Les contrôles d'état les rattrapent en échouant fermé, mais sans retour possible sans un nouveau fichier.

## Contrôles restant à faire

1. Recalculer les deux SHA-256 sur la révision `6254b7a8`, avec fins de ligne LF et saut de ligne final, et comparer au contenu reproduit.
2. En lecture seule sur la préproduction, inventorier les fonctions dont `prosrc` appelle l'une des trois cibles, avec `prosecdef` et leur propriétaire. Contrôler aussi le propriétaire des trois cibles (`postgres` attendu) et les membres de `pg_read_all_data`.
3. Inscrire deux attestations distinctes, `cibles: ["fcksxofaelcdmmifnwjo"]`, avec leurs revues GitHub ancrées. Lancer `--verifier` sur chaque fichier.
4. Lancer les contrôles GitHub de la PR, et tenir une fenêtre sans exécution concurrente, sans migration de production ni remise à niveau de la copie, jusqu'au retour éventuel.
5. Après chaque opération, mesurer l'ACL réelle et la lecture sous `pg_read_all_data` (canal ①), pas seulement le tableau de verdict.

## Verdict

**FAVORABLE à l'essai sur la seule préproduction (`fcksxofaelcdmmifnwjo`), sous réserve des contrôles 1 à 5.** Aucune correction indispensable n'a été trouvée dans le SQL relu. Tant que les contrôles 1 et 3 ne sont pas faits, l'essai reste **bloqué**. Aucune autorisation de production.
