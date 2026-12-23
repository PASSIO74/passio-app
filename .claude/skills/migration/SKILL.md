---
name: migration
description: "Crée et applique une migration SQL Supabase en prod : nouvelle table, colonne, policy RLS, realtime, timestamptz."
---

# /migration — Migration Supabase PASSIO

⚠️ **Le schéma prod n'est PAS le miroir exact des fichiers `migrations/` du repo.** Toujours vérifier l'état réel avant d'écrire.

## Étapes

1. **Inspecter l'existant en prod** avant toute écriture — lecture, donc canal ① d'ADR-012 :
   ```
   execute_sql  (connecteur supabase-passio-readonly)
   SELECT column_name, data_type FROM information_schema.columns WHERE table_name='<table>'
   ```
   Pour une nouvelle table, vérifier qu'elle n'existe pas déjà (outil dédié `list_tables`). Migrations déjà appliquées : `list_migrations`.

2. **Écrire le fichier** `migrations/migration_<nom>.sql`. Checklist des invariants PASSIO :
   - **RLS activée** + policies. Défaut = propriété : `USING (auth.uid()::text = <owner_col>)`. Insert cross-user autorisé seulement si justifié (ex. notifications : `WITH CHECK (true)`).
   - **Timestamps** : choisir `timestamptz` pour les nouvelles colonnes (le client lit tout via `supaTs()`, qui gère les deux). Noter dans CLAUDE.md si c'est un `timestamp` sans fuseau.
   - **FK vers `profiles`** si la colonne référence un utilisateur (sinon les embeds PostgREST `profiles(...)` renvoient 400).
   - **Realtime** : ⚠️ une table publiée livre ses DELETE (clé primaire) à TOUT abonné qui les demande, `anon` compris, SANS RLS (`realtime.apply_rls`, R25 — `docs/journal/capacite-perf-realtime.md`). Ne publier (`ALTER PUBLICATION supabase_realtime ADD TABLE <table>;`) qu'une table dont la clé primaire ne dit RIEN (un identifiant opaque), ou qui porte une identité opaque et aléatoire (`rid`, modèle : `migration_realtime_identite_opaque_2026-11-03.sql`), jamais une identité FULL (elle fait évaluer le filtre de l'abonné sur toute l'ancienne ligne : un oracle, R25). Pour un contenu personnel (« pour moi »), pousser depuis le serveur sur `user:<destinataire>` : trigger AFTER INSERT SECURITY DEFINER + `realtime.send`, sous un nom d'événement qui n'est PAS `INSERT` (modèle : `migration_realtime_diffusion_privee_2026-11-03.sql`).
   - **Une migration qui casse l'ANCIEN client** (table retirée d'une publication, colonne retirée, RPC renommée…) : l'ordre s'INVERSE — le client en ligne d'abord, la migration ensuite (étape 7 avant l'étape 3). Le déclarer dans l'en-tête par `-- PREREQUIS-CLIENT: <motif>` (une chaîne que le bundle servi doit porter) : `appliquer-migration.mjs` refuse alors la production tant que le client servi ne la porte pas.
   - **Fonctions de visibilité** : si ça touche du contenu privé, réutiliser `post_is_visible` / `can_edit_post` (SECURITY DEFINER) plutôt que de dupliquer la logique.

3. **Appliquer : la copie de test d'abord, puis la prod, d'un seul geste** — DDL, donc **ni le canal ① (lecture seule, il refuserait) ni le canal ②** : canal ③ d'ADR-012, depuis un poste, la revue et l'attestation faites (`.passio/migrations/README.md`) :
   ```
   node scripts/appliquer-migration.mjs migrations/migration_<nom>.sql --projet njkiyoklssvefstljemx
   ```
   La copie refuse, ou un contrôle y est rouge → la prod ne reçoit rien. Le fichier est UNE transaction rejouable, finie par un tableau de verdict (`select … as controle, … as valeur`).
   L'éditeur SQL du tableau de bord et `psql` ne passent PAS par la copie (un retour arrière sans tableau de verdict, par exemple) : la remettre à niveau ensuite (`docs/STAGING.md`).

4. **Vérifier** que c'est bien passé — re-query `information_schema` / `pg_policies` / `pg_publication_tables` par le canal ① (`execute_sql`).

5. **Simuler les rôles** si c'est une policy de lecture sensible (étranger / abonné / auteur / anon) via `SET LOCAL role` + `request.jwt.claims`, comme documenté dans `docs/journal/serveur-securite-base.md` pour les migrations de confidentialité. ⚠️ Par le canal ①, le `SET LOCAL` et le `SELECT` doivent partir dans le **même** appel `execute_sql` : chaque appel étant sa propre transaction, séparés, le rôle retombe au défaut **sans erreur** et la simulation rend un faux vert.

6. **Documenter** : une fiche à la fin de `docs/journal/serveur-securite-base.md` (« migration `migration_<nom>.sql` (**appliquée en prod** le <date>) », ce qu'elle fait, ses pièges) — **jamais dans CLAUDE.md**, qui ne reçoit qu'une règle durable d'une ligne (`docs/journal/README.md`).

7. **Côté client** : brancher les fonctions `supa*` correspondantes (app-08), avec le filet « colonne inconnue retirée une à une » dans `supaUpsertProfile`/inserts si la colonne peut manquer chez d'anciens environnements.

## Ne pas faire
- Pas de `supabase db push` aveugle (le repo n'est pas la source de vérité).
- Pas de base64 en DB (médias → Storage via `supaUploadMedia`).
- Ne pas supprimer les tables filles avant la parente si les FK sont en `ON DELETE CASCADE`.
