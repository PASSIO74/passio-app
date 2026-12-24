# Clés Supabase : quitter l'ancien format avant son retrait (étude du 2026-12-24)

Troisième des trois filets de code prévus pour la grande échelle : une clé par usage au lieu d'une clé maître.
**Étude seulement : rien n'est changé.** Créer, coller ou désactiver une clé est un geste de Benjamin.

## Pourquoi maintenant
Supabase retire les clés `anon` et `service_role`. Sa page de migration dit « début 2027 », d'autres pages
« fin 2026 », sans date exacte ni effet décrit le jour venu (lues le 24/12). PASSIO n'utilise que ces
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
1. **Le nouveau format n'est pas un JWT** : il passe par l'en-tête `apikey`, pas par `Authorization: Bearer`.
   Tout appel qui met la clé en Bearer (scripts, tests, tâches de la base) est à reprendre.
2. **`verify_jwt` des fonctions** ne comprend que l'ancien format : une fonction appelée avec la seule clé
   publique nouvelle répondrait « Invalid JWT ». Concernées : `pilotage` et `commercial`, appelées par
   l'horloge. Les appels d'un membre connecté portent SON jeton : à éprouver, pas à supposer.
3. **Les apps déjà installées** gardent l'ancienne clé publique jusqu'à leur mise à jour : on ne désactive
   l'ancien format qu'après avoir vu leurs versions s'éteindre dans la télémétrie.
4. **Connexions temps réel** sans compte limitées à 24 h : sans effet, un visiteur n'ouvre pas de socket.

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
