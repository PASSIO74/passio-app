# Contrôle du canal Claude Code — PR 1455 (2026-12-25)

**Contre-revue technique indépendante** (`audit-passio`), écrite par Claude Code (agent
GitHub Actions, issue #1456). **Ce n'est pas une revue humaine** ; aucune validation de
Benjamin n'est revendiquée. Codex contrôle cette fiche.

- **PR examinée** : PASSIO74/passio-app#1455 (Codex), tête `2248e907c8dc98bdc2c1a4a996deb750b7d181bd`,
  base `55fa76d9c83c9b7d651afc31ed74f441127182e2`. Objet : retrait de `issue_comment` comme
  déclencheur de `claude-code.yml`, et « Relancer » d'une réparation limité au seul label.
- **Méthode et limites** : lecture statique, hors ligne, du diff recopié dans l'issue, confronté
  au code de `main` (55fa76d). Je n'ai ni récupéré la tête 2248e907 ni vérifié son empreinte ;
  je n'ai lancé aucun test ni audit (le runner me l'interdit) ; je n'ai consulté ni Actions, ni
  Supabase, ni la production. La table de vérité, `frontiere-confiance.sh` et les tests unitaires
  restent à prouver en CI.

## Vérifications
1. **Déclencheur général retiré** : `issue_comment` sort de `on:` et du `if:` ; il n'y a donc
   plus aucun run, même `skipped`. Les commentaires de PASSIO74 restent du contexte (filtre `jq`
   de « Assembler la spécification », inchangé). Verrou : `Object.keys(CC.on)` et le contrôle
   `set(declencheurs)` du banc.
2. **Confiance** : les chemins `issues` et `pull_request_review_comment` gardent dépôt, `actor`,
   `triggering_actor`, auteur de la cible et du commentaire ; la marche de spécification revérifie
   l'auteur de la cible et du commentaire inline. Aucune permission ajoutée ; `allowed_non_write_users`
   (`PASSIO74`) et `allowed_bots` (`claude`) inchangés : la PR aligne seulement la doc sur le code.
   Aucune dérogation au scanner n'apparaît dans le diff (je n'ai pas relu ses listes).
3. **Sélection de l'issue** : `reconfier` exige `reparation && !pr` ; `lireGithub` fournit déjà
   `reparation` (`estReparationDuPilote` : titre et auteur). Une issue absente de la liste est
   refusée (409) : échec fermé.
4. **Verrou et historique** : l'ordre ne change pas (historique, verrou de 10 min, label).
   Historique paginé (`rel="next"`), JSON illisible ou mention `@claude` de PASSIO74 (casse
   ignorée, comme `contains`) ⇒ aucune écriture. Test ㉒ ter : deux touchers, un seul POST.
5. **Réponse ambiguë** : silence, 408 ou 5xx ⇒ le verrou reste, sans aucun conseil de relance
   manuelle. Le repli par commentaire disparaît, donc le risque de second ordre disparaît aussi.
   Un refus net (4xx) rend le verrou et invite à poser le label à la main.
6. **Ordres de déploiement** : le workflow change dès la fusion ; `pilotage` passe par
   `edge-functions.yml` (copie d'abord) et peut être retenu. *Pilotage neuf + workflow ancien* :
   seul le label est posé, et les deux versions l'acceptent. Compatible. *Workflow neuf + pilotage
   ancien* : si le label est refusé et le commentaire accepté, l'ancien `confier` répond « Réparation
   lancée… par commentaire » alors que rien ne part. C'est peu probable (#657 : les deux en 403) et
   cela se voit : le nouveau `reconfier` répond ensuite 409. Réserve à surveiller, sans blocage.
7. **Tests et consignes** : le compteur `ok+7` correspond toujours à 7 exigences ; le scénario 1
   double désormais le 6 (redondant, sans perte). La forme chaîne de `CC.on.issues.types` dépend du
   lecteur YAML du test et reste à confirmer en CI. Reste en interface : `aFaire` ne lit pas
   les commentaires. Une réparation confiée jadis par commentaire garde donc « Une réparation n'est
   pas partie », et son bouton renvoie maintenant 409.

## Verdict : FAVORABLE, non bloquant
Il est conditionné à une CI verte sur 2248e907 et à la vérification ci-dessous. La surface de
déclenchement rétrécit et aucune garde n'est affaiblie. Le secours ne peut plus émettre deux ordres.

**Vérification complémentaire de Codex** — Le diff de la tête examinée correspond aux douze
chemins et à toutes les lignes ajoutées ou supprimées dans l’issue 1456. La première version
de cette fiche demandait de préciser l’auteur de la revue sur une ligne. La ligne « Inline PR
review » d’AGENTS.md dans la PR 1455 désigne déjà PASSIO74. La réserve sur le décalage entre
workflow et pilotage reste valable.

## Vérification après livraison (pilotage déployé, run « Edge Functions » vert)
- **Premier ordre** : PASSIO74 ouvre une issue sans mention (`skipped` attendu), puis pose `claude`.
  Il faut **un** run dans Actions → Claude Code, une branche `claude/issue-<n>-<run>` et une PR.
- **Commentaire général** : sur une issue de PASSIO74, PASSIO74 commente `@claude …`. **Aucun**
  run ne doit apparaître, pas même `skipped`.
- **Secours** : sur une ancienne `[RÉPARER]` sans mention ni label, « Régler » une fois. Attendu :
  un seul POST de label, un seul run et aucun commentaire. Un second toucher avant 10 min doit
  donner 409 ou « déjà en cours ». En cas de 403, vérifier Actions puis poser `claude` une seule
  fois. En cas de silence, 408 ou 5xx, ne pas retoucher et vérifier Actions d'abord.
