# CANAL_GITHUB_CLAUDE_CODE

> Extrait de `CLAUDE.md` le 2026-09-02 pour alléger le contexte rechargé à chaque
> session. Cette page décrit le canal en détail. `CLAUDE.md` en résume les règles.

## 🤝 Modèle multi-IA et contrat de déclenchement

PASSIO est mené par plusieurs IA sous gouvernance unique. Les règles de
collaboration vivent dans **`AGENTS.md`** (workflow git non négociable, rôles,
handoff de PR), le routage dans `.passio/orchestrator.json`. Ce fichier-ci est la
référence *technique*, `AGENTS.md` la référence *collaborative* : lire les deux
quand la tâche vient d'une issue ou d'une PR.

ChatGPT passe par `.github/workflows/claude-code.yml` dans `PASSIO74/passio-app`.
Le workflow utilise l'abonnement de Benjamin via `CLAUDE_CODE_OAUTH_TOKEN`.
L'issue ou la PR doit avoir été ouverte par `PASSIO74`. Le compte à l'origine de
l'événement et celui qui relance une exécution doivent aussi être `PASSIO74`.

| Voie | Condition exacte |
|---|---|
| **Label `claude`** (voie habituelle) | Ouvrir l'issue sans mention, puis poser le label. L'événement `labeled` donne l'ordre. |
| Mention dans une issue | Inscrire `@claude` dans le titre ou le corps à l'ouverture, ou modifier un de ces champs pour y ajouter la mention qui en était absente. |
| Revue sur une ligne de PR | `PASSIO74` écrit un commentaire de revue avec `@claude` sur une ligne du diff, ou modifie ce commentaire pour y ajouter la mention. |

**Un seul geste par ordre.** Chaque événement accepté entre dans la file de
l'issue ou de la PR. Si le titre ou le corps contient déjà la mention à
l'ouverture, poser ensuite le label lance un second agent. Corriger le champ
qui porte déjà la mention ou poser un autre label ne relance rien.

Les commentaires généraux d'une issue ou d'une PR ne déclenchent aucune tâche,
même avec `@claude`. Lors d'un ordre ultérieur, le workflow retient ceux de
`PASSIO74` comme contexte. Il inclut aussi le commentaire de revue sur la ligne
de code quand celui-ci a déclenché la tâche.

**Vérifier avant de relancer.** À l'ouverture sans mention, `skipped` est
normal. Chercher dans Actions → Claude Code l'exécution liée au label, y compris
dans la file, et vérifier si une PR existe. Si la tâche n'est pas partie,
poser le label manuellement. S'il est déjà présent, le retirer puis le remettre
une seule fois. Cette procédure sert aussi quand GitHub refuse au pilotage le
label d'une ancienne réparation. Voir `docs/PILOTAGE_NUAGE.md` et les mesures
dans `docs/journal/telemetrie-pilotage-sentinelle.md`, « LE CANAL NE PERD PLUS UN ORDRE ».

C'est exactement ce qui a coûté six ordres perdus les 19–21 août (issues #68,
#69, #73 — dont le chantier PERF-IOS) : runs 9 à 14 sortis en `skipped`,
indiscernables d'un succès, sans qu'aucune alerte ne soit levée. **Une issue
créée n'est jamais la preuve qu'une tâche a tourné** : la preuve est un run vert
dans Actions → Claude Code, et une PR. Détail : `docs/PHONE_ONLY_AI_WORKFLOW.md`.

### État du canal, et le piège de `AUTH_REELLE` (2026-08-24)

Le canal GitHub → Claude Code est **nominal**, prouvé le 2026-08-24 par un
canari : issue #140 → run 141 → branche → PR #141. C'est cette chaîne complète,
et elle seule, qui prouve le transport — pas la présence du secret.

⚠️ **`AUTH_REELLE: none` n'est PAS une panne : c'est la preuve attendue.**
Avec le CLI 2.1.x, un jeton d'abonnement OAuth apparaît comme
`apiKeySource="none"` dans l'événement `system/init` — aucune clé API n'alimente
la requête, ce qui est exactement le but. Le workflow en fait la **seule** valeur
admise (`.github/workflows/claude-code.yml`, étape « Prouver le modèle et
l'authentification réellement exécutés ») :

```js
if (keySource !== 'none') {
  console.error(`… la preuve OAuth attendue est apiKeySource=none. Publication refusée.`);
  process.exit(1);
}
```

Une source vide sort `ABSENTE`, pas `none`. Donc : `none` = ✅ abonnement utilisé ;
toute autre valeur = ❌ publication refusée.

**Transport/authentification et capacité sont deux états distincts.** Un run peut
porter la bonne preuve OAuth et être néanmoins refusé parce que le quota ou les
crédits de l'abonnement sont épuisés. `AUTH_REELLE: none` ne prouve donc ni les
crédits disponibles, ni leur date de retour. Dans ce cas, ne pas régénérer le
jeton : attendre le rétablissement annoncé et continuer avec Codex sur les lots
indépendants de Claude Code.

Ce piège a coûté cher le 2026-08-24 : une session a lu `none` dans le commentaire
de retour, l'a présenté comme la cause des échecs des runs 138 et 139, et Benjamin
a régénéré un `CLAUDE_CODE_OAUTH_TOKEN` qui n'avait probablement rien. **La cause
réelle de ces deux échecs reste inconnue** — ne pas la réinventer. Avant de
conclure à une panne d'authentification, lire le log du run : le message
« Source d'auth non autorisée » est le seul symptôme d'un vrai problème d'auth.

Deux marches distinctes, à ne pas confondre :

| Marche du run | Ce qu'elle prouve | Ce qu'elle ne prouve PAS |
|---|---|---|
| `claude-auth-guard` (`steps.auth`) | le secret existe, fait ≥ 40 caractères, n'est pas une clé API facturée (préfixe `sk-ant-api` → refus), et aucune `ANTHROPIC_API_KEY` ne traîne dans le job | que le jeton est encore **valide** côté Anthropic — un préfixe simplement inattendu passe, le CLI tranchera |
| `steps.modele` | la source d'auth **observée** et le modèle réellement exécuté | — |

**Repli quand le canal est réellement mort** (run rouge sur l'étape d'auth, ou
aucun run) : ne pas relancer le label `claude` en boucle, il ne produit que des
commentaires rouges. L'ordre s'écrit dans une issue ou une PR, Benjamin le colle
dans une session Claude Code interactive, qui exécute. Lent mais fiable : c'est
ce chemin qui a porté les lots des 2026-08-23/24. Le rétablissement demande un
jeton neuf (`claude setup-token`) posé dans les secrets du dépôt — seul Benjamin
peut le faire.

**Une branche sensible = un seul écrivain.** Le 2026-08-24, six commits d'une
seconde session sont arrivés sur `claude/consolidate-pr-sessions-t05y6v` pendant
qu'une première y travaillait ; rien n'a été perdu — les deux versions ont été
confrontées sur un PostgreSQL réel avant d'en garder une — mais à deux écrivains
le recouvrement n'est qu'une question de temps. Désigner l'écrivain unique avant
d'ouvrir le chantier ; les autres sessions lisent et vérifient. Voir le skill
`/passio-multi-session`.

Répartition : **ChatGPT** = direction produit, spécification, arbitrage ·
**Claude Code** = implémentation, backend/Supabase/RLS, sécurité, tests, refacto ·
**Codex** = revue indépendante · **Lovable / Base44** = laboratoires
d'exploration, jamais source de vérité, jamais connectés à la prod. GitHub est la
seule source de vérité — pas une conversation IA, pas un prototype, pas un export.
