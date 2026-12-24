# Clés Supabase : quitter l'ancien format avant son retrait (étude du 2026-12-24)

Troisième des trois filets de code prévus pour la grande échelle : une clé par usage au lieu d'une clé maître.
**Étude seulement : rien n'est changé.** Créer, coller ou désactiver une clé est un geste de Benjamin.

## Pourquoi maintenant
Supabase retire les clés `anon` et `service_role`. Sa page de migration dit « début 2027 », d'autres pages
« fin 2026 », sans date exacte ; l'annonce d'origine prévient qu'une app non migrée cessera alors de marcher
(lues le 24/12). PASSIO n'utilise que ces
anciennes clés, y compris la clé publique écrite dans l'app (`js/app-08g-base-connexion.js`).
Le gain de sécurité vient avec : le nouveau format permet plusieurs clés secrètes nommées, remplaçables une par une.
⚠️ Elles gardent TOUTES le plein accès à la base : une clé volée reste grave ; elle se coupe sans arrêter le reste.

## Où vivent les anciennes clés
| Clé | Lecteurs |
|---|---|
| publique (`anon`) | l'app (web et apps installées), `pilotage/config.js`, `netlify/edge-functions/apercu.js`, `netlify/lib/cibles-medias.js`, `.github/workflows/pilotage-veille.yml`, l'horloge de la base (`migration_pilotage_veille_2026-09-28.sql` : `commercial_passage`, `pilotage_veille`) |
| maître (`service_role`), production | les 8 fonctions serveur (variable fournie par la plateforme) ; les workflows `deploy` (jobs hors PR), `sauvegarde`, `moderation-alerte`, `sentinelle-autonome`, `controle-realtime`, `maintenance-photos`, `maintenance-copie-medias` ; le poste (centre de pilotage, scripts de modération, purge) |
| maître, copie de test | `deploy` (suites à comptes réels), `sentinelle-distante`, outils de charge |

## Les pièges relevés
1. **Le nouveau format n'est pas un JWT**, mais une clé répétée À L'IDENTIQUE dans `apikey` et dans
   `Authorization: Bearer` reste acceptée (annonce de Supabase, lue le 24/12). C'est ce que font presque tous
   nos appels : **rien à y changer**. Seuls envoyaient la clé en Bearer sans `apikey`, relevé du 24/12 :
   - `.github/workflows/pilotage-veille.yml` — corrigé le 24/12 ;
   - deux tâches de l'horloge en production, `pilotage_veille` et `commercial_passage` — à reprendre par une
     migration (ajouter `apikey`) **avant** de changer la clé publique rangée dans le coffre.
   - `scripts/create-buckets-auto.html` et `scripts/setup-storage.html` : outils d'installation de l'époque, à la
     main dans un navigateur, où une clé secrète nouvelle est refusée. Ne plus s'en servir.
2. **Les fonctions serveur (`verify_jwt`)** : les sources se contredisent. La documentation dit que la nouvelle
   clé passe ; `sw.js` et `_shared/reception.js` notent depuis le 07/11 qu'elle est refusée en Bearer
   (« Invalid JWT ») et ne l'envoient qu'en `apikey`. **À trancher par un essai sur la copie** avant de toucher
   aux tâches de l'horloge. `pilotage` et `commercial` vérifient de toute façon leur propre secret.
3. **Du code lit la clé comme un JWT.** `veille-production.yml` y cherchait l'ancien format et serait tombé le
   jour du changement : corrigé le 24/12, avec un test. Restent, à reprendre au moment de la bascule :
   - gardes « copie seulement » qui décodent la clé, et refusent donc la nouvelle (échec fermé) :
     `tests/e2e/medias-fermes-helper.js`, `refDeLaCle` (`scripts/lib/village100.mjs`,
     `village-10-comptes.spec.js`, `village-rencontrer.spec.js`) ;
   - `tests/unit/private-media-relay.test.mjs` et `tests/unit/apercu-liens.test.mjs`.
4. **Les apps déjà installées** gardent l'ancienne clé publique jusqu'à leur mise à jour : on ne désactive
   l'ancien format qu'après avoir vu leurs versions s'éteindre dans la télémétrie.
5. **Connexions temps réel** sans compte limitées à 24 h : sans effet, un visiteur n'ouvre pas de socket.

## L'ordre proposé
1. **Copie de test** : créer les nouvelles clés, y passer les suites, réparer ce qui casse.
2. **Clé publique** dans l'app et les pages, un lot sous coupure ; l'ancienne marche en parallèle.
3. **Une clé secrète par usage** en production : `sauvegarde`, `moderation`, `sentinelle`, `ci`, `maintenance`,
   `poste`, `fonctions` — un workflow à la fois, chaque passage vert avant le suivant.
4. **Horloge de la base et `verify_jwt`** (migration + fonctions).
5. **Désactiver l'ancien format** : réversible, un jour ouvré, après les apps installées.

Gestes de Benjamin : créer les clés dans Supabase (Settings > API Keys) et les coller dans les secrets GitHub ;
la désactivation finale. Le reste est du code, éprouvé sur la copie d'abord.

Source : <https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys>
Annonce : <https://supabase.com/changelog/29260-upcoming-changes-to-supabase-api-keys>
