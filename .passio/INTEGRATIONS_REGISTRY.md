# Registre des intégrations / sources de données

> Toute source affichée dans le pilotage porte : type, environnement, statut, auth, fraîcheur, propriétaire, classification. `RÉEL` = données de production vérifiées · `LOCAL` = mode dégradé sans clé · `UNKNOWN` = non branché.
> Dernière revue : 2026-08-08.

| Système | Type | Env. | Statut | Auth | Données disponibles | Sync | Notes |
|---|---|---|---|---|---|---|---|
| **Supabase (Postgres/Auth/Realtime/Storage)** | Backend | prod | RÉEL | clé anon (front) / **service_role** (dashboard serveur) | ~30 tables, RLS par propriétaire | temps réel + REST | Unique frontière de sûreté = RLS (ADR-003). |
| **`telemetry_events`** | Télémétrie | prod | RÉEL (opt-out, actif par défaut depuis 2026-08-05) | insert-own (anon), lecture service_role | navigation, clics, timing API, erreurs, marqueurs sémantiques | realtime → dashboard | PII-safe (`js/telemetry.js`). |
| **`client_errors`** | Monitoring | prod | RÉEL | insert | erreurs client | requête CLI | Lu par `/prod-errors`, `diag`. |
| **`reports` / `blocks`** | Modération | prod | RÉEL | RLS acteur | signalements, blocages | requête CLI | Skill `moderation`. |
| **GitHub Actions** | CI/CD | prod | RÉEL | repo | tests → build → minify → deploy | sur push `main` | `.github/workflows/deploy.yml`. |
| **Netlify** | Hébergement | prod | RÉEL | compte | déploiement `passio-app.netlify.app` | sur push `main` | Tout push main = prod. |
| **Anthropic API / Claude CLI** | IA (dashboard) | local | OPTIONNEL | `ANTHROPIC_API_KEY` ou CLI Claude Code | analyse de bug en direct | à la demande | Sans clé → mode « copier le prompt ». |
| **Anthropic API (agent de modération)** | Modération | prod | RÉEL dès que le secret est posé (2026-12-23) | `ANTHROPIC_API_KEY` (secret des fonctions Supabase) | texte des publications (incrustations et partages compris), des commentaires et des réponses, avec le texte auquel ils répondent et l'indication « signalé par un membre » (jamais qui ; aucun identifiant de compte) → catégorie, gravité, confiance, détresse, manipulation | passage `moderation` de la fonction `pilotage`, toutes les 2 min si la file n'est pas vide | Sans clé → l'agent ne lit rien. Panne, clé refusée ou crédit épuisé → les contenus attendent en file (disjoncteur), le pilotage le dit. Aucun outil, sortie relue contre des listes fermées. Sous-traitant déclaré (confidentialité §5 bis). |
| **MapLibre + OpenFreeMap** | Cartes | prod | RÉEL | aucune | tuiles carto | à la demande | Nominatim retiré de la CSP. |
| **BAN + Photon** | Géocodage | prod | RÉEL | aucune | adresses FR / POI | à la demande | Pièges cartes/géocodage. |
| **SMTP (Brevo)** | Notifications | prod | **RÉEL** (2026-08-30) | SMTP Supabase (jamais dans le dépôt) | confirmation e-mail, réinitialisation de mot de passe | 300/jour (offre gratuite) | Port 587 STARTTLS, expéditeur « PASSIO ». **Depuis le 2026-09-11 : compte Brevo PASSIO (passioadmin@gmail.com) et domaine d'envoi `passio-app.fr` (OVH, compte PASSIO)** ; DKIM/DMARC **posés et résolus**, SMTP Supabase **basculé** sur `contact@passio-app.fr` (mesuré le 2026-09-11 soir, `docs/SETUP_SMTP_AUTH.md`) ; preuve de livraison par une inscription réelle **encore à faire** (`dkim=pass`). Gabarits d'e-mail en français. |
| **Stripe / paiements** | Finance | — | **UNKNOWN (absent)** | — | — | — | Hors schéma ; exploration/ADR only. |
| **Analytics tiers (PostHog/GA…)** | Analytics | — | **UNKNOWN (non branché)** | — | — | — | Non nécessaire : télémétrie maison. |

## Architecture data (cible)
```
SOURCE → ADAPTER → NORMALISATION → MODÈLE DOMAINE → MÉTRIQUES/INTELLIGENCE → UI
```
Le dashboard implémente déjà ce découpage côté serveur (`server/ingest.js` → `store.js` → routes REST/SSE → SPA). Toute nouvelle source passe par un adaptateur, jamais un accès brut depuis l'UI. Secrets **jamais** exposés au front (service_role côté serveur uniquement).

## Frontières d'exposition
- Front PASSIO : clé anon uniquement (public, hostile).
- Dashboard : service_role côté serveur, jamais envoyée au navigateur.
- Aucune PII en URL/query. Aucun secret commité.
