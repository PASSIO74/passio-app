# Relais de réparation ChatGPT — phase 1 (10 décembre 2026)

## Incident observé
- #1227 : Claude Code n'a produit aucune branche. #1232 : le canari isolé a confirmé l'épuisement du quota hebdomadaire.
- Le message final du CLI pouvait porter `subtype=success` et `is_error=true`, sans tableau `errors`. Le diagnostic existant classait les erreurs détaillées mais pas ce message terminal.
- #1230 a été livré par ChatGPT ; ce succès ne qualifie pas Claude.

## Contrat de signal
La marche `diagnostic` rend `capacite=QUOTA_EPUISE` uniquement si la marche Claude est en échec, si le résultat terminal porte `is_error=true` et si son texte correspond à une forme de limite explicitement reconnue. Le texte brut et une date supposée de réinitialisation ne sont jamais ajoutés au signal.
Le commentaire d'échec existant contient alors le marqueur fixe `<!-- passio:claude-capacite:v1 QUOTA_EPUISE -->` et le lien du run déjà présent. Un statut inconnu, une trace absente ou un échec générique ne prouvent pas un quota.

ChatGPT consulte les issues et runs via le connecteur GitHub au passage horaire. Il doit vérifier que le commentaire vient réellement du workflow GitHub, que le run associé appartient au dépôt, qu'il est en échec et que le diagnostic correspondant porte le signal fixe. Un marqueur copié dans un texte tiers ne fait pas foi. Il déduplique par numéro d'issue et tentative de run, relit la branche principale et les PR ouvertes, et prépare un correctif uniquement si la cause est établie. Pas de nouveau jeton ni d'appel à une API facturée. Aucun marqueur n'autorise une écriture, une relance ou une fusion.

## Hors périmètre et phase 2
Cette phase ne modifie ni le déclencheur Claude ni le veilleur, la gouvernance, les permissions ou le déploiement. Elle ne constitue pas un coupe-circuit global ni une reprise automatique. Le veilleur existant peut toujours relancer une fois une enquête avant escalade.
Le lot suivant doit qualifier un état persistant et réversible par fournisseur (inconnu / indisponible / qualification / disponible), un verrou de concurrence sur la tentative de reprise, l'exclusion des tâches déjà prises et un canari positif avant reprise des nouvelles demandes. Une heure de reset sans date ne suffit pas. Ne jamais désactiver la détection des incidents ni les voies d'escalade. Les changements de remédiation automatique exigent autorisation spécifique, revue indépendante, tests sans production et retour arrière. Le relais ChatGPT natif est périodique, pas un webhook temps réel.

## Vérification et retour arrière
`node --test tests/unit/claude-capacite-relais.test.mjs`, puis CI complète. Les tests exécutent le script de diagnostic extrait du YAML et le commentaire d'échec avec un faux gh. Aucun compte réel, réseau ou secret. Réversion de cette PR si régression ; le mécanisme historique d'échec reste disponible.
