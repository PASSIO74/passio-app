# Demander une sauvegarde avec fichiers sans attendre dimanche

Le workflow **Sauvegarde production** propose l'option manuelle booléenne
`avec_medias`. Cocher cette option sur `main` ajoute les fichiers Storage à
l'export habituel des données et des comptes. La sauvegarde reste chiffrée et
déposée dans les artefacts du run. Une exécution sur une autre branche est refusée.

Sans option, les passages manuels et planifiés gardent leur rythme actuel :
données et comptes chaque jour, fichiers Storage le dimanche. Une demande
manuelle ne modifie pas la planification. Un déclenchement planifié GitHub
n'est pas une garantie d'exécution ; vérifier les runs et leurs résultats.

Cette possibilité sert à préparer une vérification complète de récupération.
Un run vert atteste les contrôles de sauvegarde ; il ne prouve pas à lui seul
une restauration ni un GO commercial. Le contrôle hors CI doit déchiffrer
l'archive avec la clé conservée par le propriétaire, vérifier son inventaire
et qualifier la restauration sur une cible isolée adaptée. Aucune clé privée
ne doit être copiée dans GitHub ou envoyée dans un chat.

Une sauvegarde avec fichiers lit le Storage et consomme du temps et du trafic.
Vérifier le volume et les quotas restants avant de la lancer. L'ajout de cette
option ne lance aucune sauvegarde, n'autorise aucune nouvelle dépense et ne
crée aucune ressource cloud. Les accords de tests précédents restent limités
à leur périmètre ; ils ne valent pas autorisation de nouvelle campagne.

## En cas de refus du chiffrement

Chaque nouvelle archive exige une clé publique `age`. Avant de lire Supabase,
le workflow essaie de chiffrer une entrée vide avec `SAUVEGARDE_AGE_PUBLIC`.
Un destinataire absent ou invalide interrompt la sauvegarde. La clé de service
Supabase sert uniquement à l’export des données.

En cas d’échec, vérifier l’alerte dans Actions et l’heure du dernier dépôt réussi.
Le responsable rétablit la clé publique validée, puis relance la sauvegarde sur
`main` avec `avec_medias` si la copie manquée devait inclure les fichiers.
Vérifier le succès et le nom de l’artefact. Le contrôle initial valide le format
du destinataire. Vérifier séparément que la clé privée correspondante est
disponible hors ligne lors de la relecture mensuelle et après chaque rotation.
Conserver les anciennes clés hors ligne jusqu’à expiration des archives associées.
Le suivi reconnaît encore les anciens dépôts `.enc`.

## Renforcer la fréquence et surveiller les fichiers

Par défaut, le dimanche reste le seul jour planifié avec fichiers. La variable de dépôt GitHub Actions `SAUVEGARDE_MEDIAS_MERCREDI=true` ajoute les fichiers à l’export déjà prévu le mercredi UTC. Aucune exécution supplémentaire n’est créée. Le délai théorique maximal entre deux copies passe de sept à quatre jours, sous réserve d’exécution. La variable reste désactivée tant que le responsable n’a pas validé cette dépense éventuelle. La retirer rétablit le rythme initial. Une demande manuelle reste indépendante.

Au volume constant de V Go, compter environ V Go de lecture Storage supplémentaire par semaine et quatre à cinq archives chiffrées supplémentaires avec fichiers sur trente jours. Avant activation, vérifier les quotas de trafic et la durée de l’export complet, qui doit tenir dans les 30 minutes du workflow. Ne modifier ni les secrets ni la durée de conservation.

Après vérification de l’archive, GitHub préfixe le nom de l’artefact avec `medias-` si l’index des fichiers existe. Le fichier chiffré à déchiffrer garde son nom habituel. Le digest affiche la dernière date de dépôt confirmée sur `main` et signale une absence de preuve récente au-delà de huit jours, avec une journée de marge sur le rythme hebdomadaire. Ce seuil reste hebdomadaire même si le mercredi est activé. Les échecs quotidiens restent suivis par la veille.

Le digest examine uniquement les métadonnées des seize derniers succès au maximum sur quatorze jours. Si des relances masquent des résultats plus anciens, il affiche « recherche limitée » et propose une vérification dans Actions. Une erreur de lecture affiche « suivi indisponible ». Le compteur quotidien conserve sa propre fenêtre depuis le digest précédent.

Les anciennes archives sans préfixe restent utilisables. Jusqu’au premier dépôt marqué, le digest demande une vérification manuelle. Aucune relance ni restauration automatique ne suit cette alerte. Pour rejouer le banc local, voir [le test de lecture après reprise](REPRISE_IDENTITES_MEDIAS_PROTEGES.md#rejouer-le-cycle-de-lecture-hors-ligne).

## Cadre de livraison initial

- Résultat : pouvoir produire une archive avec fichiers à la demande.
- Acceptation : option typée, false par défaut ; choix effectif des arguments
  testé pour planification et demande manuelle ; protection main et chaîne de
  chiffrement conservées.
- Portée : workflow de sauvegarde et tests de sélection. Aucun changement des
  exporteurs, de l'Auth/RLS, des schémas ou du cycle de suppression des médias.
- Risque : critical, workflow ayant accès aux secrets de sauvegarde.
- Implémentation : Codex, correctif ciblé depuis main09554beb.
- Revue : Codex Root et contre-revue technique distincte avant fusion ;
  autorisation explicite du propriétaire et CI verte restent nécessaires.
- Pilotage/Sentinelle : résultats et échecs visibles par le workflow et sa
  surveillance existante ; aucun nouveau geste de remédiation automatique.
- Retour arrière : décocher l'option revient au périmètre habituel ; un retour
  du code passe par une PR. Aucun geste de restauration ne découle de ce lot.
