#!/usr/bin/env node
"use strict";
// ═══════════════════════════════════════════════════════════════════════════
// AUCUNE TABLE NE NAÎT SANS QU'ON DISE CE QU'ELLE DEVIENT — ASTRA-27
//
// LE DÉFAUT QUI MOTIVE CETTE GATE. `public.call_invites` est née le 15/09 avec
// MSG-01. Ses colonnes `from_id` et `to_id` sont du `text` SANS clé étrangère :
// rien, côté base, ne l'emportait avec le compte. Elle n'est entrée ni dans
// `TABLES_COMPTE` (purge) ni dans l'export qui en dérive — et **personne ne
// pouvait le voir** : aucune gate ne comparait les tables du dépôt à la liste.
// Le mode d'échec est le pire qui soit : « supprimer mon compte » répondait
// `ok`, et les données restaient.
//
// CE QUE FAIT CETTE GATE. Elle lit les `create table public.<nom>` de
// `migrations/` et de `migrations/SCHEMA_PROD_REFERENCE.sql`, repère celles qui
// portent une colonne d'identité de compte, et EXIGE que chaque couple
// (table, colonne) soit soit dans `TABLES_COMPTE`, soit dans la liste
// d'exceptions ci-dessous — **avec sa raison écrite**.
//
// ⚠️ UNE EXCEPTION SE DIT, ELLE NE SE DEVINE PAS. Un couple absent des deux
// listes fait ROUGIR la gate en nommant le fichier où la table est créée. On
// ne se tait jamais « par défaut » : le défaut, c'est de demander une décision.
//
// ⚠️ CETTE GATE LIT LE DÉPÔT, PAS LA BASE. Une table créée à la main dans
// l'éditeur SQL lui échappe — comme elle échappe au journal des migrations
// (ASTRA-33 §3). C'est une limite, elle est écrite ici, et elle ne s'efface pas
// en la taisant : le contrôle qui la couvrirait est une comparaison à l'état
// mesuré, qui demande un accès en lecture à la production.
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.join(__dirname, "..");

// Les noms de colonne qui désignent un compte PASSIO. Volontairement larges :
// mieux vaut une question de trop qu'une table oubliée.
// ⚠️ LES NOMS FRANÇAIS AUSSI (2026-11-03). `signalements_preuves.auteur_id`
// (identifiant de l'auteur d'un message signalé, à côté de son texte privé)
// est née sans que la gate la voie : le motif ne connaissait que `author_id`.
// Le schéma neuf s'écrit en français — un nom de colonne en français est un
// nom de colonne. Cette liste nourrit aussi le contrôle du CATALOGUE
// (`scripts/lib/tables-compte-catalogue.js`, base de production).
const COLONNES_COMPTE = /^(user_id|author_id|auteur_id|from_id|to_id|owner_id|uid|auth_uid|follower_id|following_id|blocker_id|blocked_id|added_by|reporter_id|created_by|organizer_id|handled_by|target_user_id)$/;

// ⚠️ CHAQUE EXCEPTION PORTE SA RAISON. Elles reprennent, mot pour mot, les
// décisions déjà écrites dans `purge-compte.js` — les répéter ici serait les
// faire diverger, alors elles y RENVOIENT.
const EXCEPTIONS = {
  "pointage_essais.user_id": "compteur technique d'essais de code et dernier refus à l'accueil (lot 2 de l'audit du 2026-11-06, accueil en direct du 2026-12-25) : effacé sous 24 h par la tâche purge_debit_ecritures, aucun contenu à exporter",
  "reports.reporter_id": "trace de modération d'un tiers : ne disparaît pas avec le signaleur (purge-compte.js) — à confirmer côté juridique",
  "reports.target_id": "idem : la cible d'un signalement traité reste dans la trace",
  "reports.handled_by": "identité de l'opérateur de modération, pas une donnée du compte visé",
  "passions.created_by": "objet PARTAGÉ qui survit à son créateur : l'identifiant y est orphelin, pas une donnée lisible",
  "conversations.created_by": "idem",
  "events.organizer_id": "idem",
  "moderation_actions.target_id": "journal de modération : sa raison d'être est de survivre à la décision",
  "migrations_appliquees.cible": "n'est pas un compte (référence de projet)",
  // ASTRA-25 : la barrière elle-même. La purger serait la LEVER — or elle doit
  // survivre à la purge réussie (un jeton déjà émis reste signé valide). Elle
  // n'est effacée que si la purge échoue (`leverBarriere`, purge-compte.js).
  // Ce qui reste est un uuid orphelin sans échéance : rétention À DÉCIDER,
  // écrite dans migration_barriere_suppression_2026-09-15.sql.
  "comptes_en_suppression.user_id": "barrière de suppression (v2, état par tentative) : la purger la lèverait — elle survit au succès (statut supprimee) ; rétention par purger_marqueurs_suppression(interval), durée à décider (proposition 45 j), non planifiée",
  "reports.target_id": "polymorphe (publication, rencontre, compte…) : ce n'est pas un identifiant de compte en soi",
  // Croissance (2026-11-01) : la base l'emporte elle-même avec le compte.
  "activite_jour.uid": "clé étrangère vers auth.users ON DELETE CASCADE (migration_croissance_2026-11-01.sql) : la ligne part avec le compte, sans passer par la purge",
  // Paiements (2026-12-21, migration_paiements_stripe_2026-12-21.sql).
  "paiement_comptes.user_id": "clé étrangère vers profiles ON DELETE CASCADE : la ligne (l'identifiant du compte Stripe de l'organisateur) part avec le profil, sans passer par la purge ; le compte Stripe lui-même appartient à l'organisateur, chez Stripe ; exportée (EN_PLUS_DE_LA_PURGE)",
  "event_paiements.user_id": "pièce comptable d'une place payée (montant, commission, références Stripe) : conservation légale de dix ans (Code de commerce, art. L123-22), RGPD art. 17-3-b — elle survit au compte, sans nom ni contenu ; exportée (EN_PLUS_DE_LA_PURGE, export-compte.js)",
  // E-08 (2026-11-03, migration_signalements_preuves_2026-11-03.sql) : la copie
  // du message signalé. La purger avec le compte de son AUTEUR rendrait à
  // celui-ci le pouvoir d'effacer la preuve que la table existe pour garder —
  // il suffirait de supprimer son compte entre le signalement et la décision.
  // Stories façon Instagram (2026-11-14, migration_story_interactions_2026-11-14.sql) :
  // comme `activite_jour`, la base les emporte elle-même — clé étrangère vers
  // `profiles(id)` ON DELETE CASCADE (la purge supprime le profil) ET vers
  // `stories(id)` ON DELETE CASCADE (la purge supprime ses stories). Les nommer
  // dans TABLES_COMPTE ferait ÉCHOUER toute purge tant que la migration n'est pas
  // appliquée (table absente = échec nommé, fail-closed).
  // Photo partagée des passions (2026-12-02, migration_passion_photo_partagee_2026-12-02.sql) : même règle.
  "passion_photo_editeurs.user_id": "clé étrangère vers auth.users(id) ON DELETE CASCADE : le droit d'éditeur part avec le compte, sans passer par la purge",
  "story_likes.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : la ligne part avec le profil purgé, sans passer par la purge",
  // Activités privées (2026-11-26, migration_activites_privees_2026-11-26.sql) : même règle.
  "event_invites.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : l'invitation reçue part avec le profil purgé, sans passer par la purge",
  "event_invites.invited_by": "clé étrangère vers profiles(id) ON DELETE CASCADE : l'invitation envoyée part avec le profil purgé, sans passer par la purge",
  "event_invites_retires.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (migration_activites_privees_retraits_2026-11-26.sql) : la marque de retrait part avec le profil purgé",
  "story_comments.author_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : la ligne part avec le profil purgé, sans passer par la purge",
  // Sondages de story (2026-11-26, migration_story_sondage_2026-11-26.sql) : même règle.
  "story_sondage_votes.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (et stories(id) ON DELETE CASCADE) : le vote part avec le profil purgé, sans passer par la purge",
  // Sondages de bobine (2026-11-27, migration_bobine_sondage_2026-11-27.sql) : même règle.
  "bobine_sondage_votes.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (et posts(id) ON DELETE CASCADE) : le vote part avec le profil purgé, sans passer par la purge",
  // Amis proches et stories à la une (2026-11-26, migration_stories_proches_une_2026-11-26.sql) :
  // même règle — la base les emporte avec le profil (et `stories_une` avec la story).
  "amis_proches.owner_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : la liste part avec le profil purgé, sans passer par la purge",
  "amis_proches.ami_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : l'entrée qui nomme le compte part avec son profil purgé",
  "stories_une.owner_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (et stories(id) ON DELETE CASCADE) : l'épingle part avec le profil purgé, sans passer par la purge",
  // Médias protégés : le relevé Storage par propriété précède les lignes.
  // Les FK emportent les registres avec le profil ; les octets sont ensuite
  // supprimés depuis le relevé conservé. L'export lit le même instantané.
  "media_reservations.owner_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : le registre part avec le profil après le relevé Storage par propriété ; suppression physique ensuite via le relevé conservé ; export explicite dans export_compte_instantane (migration_export_medias_proteges_go_2026-11-16.sql)",
  "media_assets.owner_id": "clé étrangère vers profiles(id) ON DELETE CASCADE : asset et media_objects dépendants partent avec le profil purgé ; export explicite des trois registres sous le même instantané",
  // Impressions et statistiques (2026-12-30, migration_impressions_statistiques_2026-12-30.sql) :
  // comme `story_likes`, la base les emporte elle-même. Aucun client ne lit ces lignes (ni policy,
  // ni droit) : l'auteur ne reçoit que des nombres. Le détail est en outre purgé à 13 mois.
  "post_impressions.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (et posts(id) ON DELETE CASCADE) : ce qu'un compte a eu à l'écran part avec son profil purgé, sans passer par la purge ; détail effacé à 13 mois par purger_vues_detail",
  "profil_vues.user_id": "clé étrangère vers profiles(id) ON DELETE CASCADE (visiteur ET profil visité) : la vue part avec l'un ou l'autre profil purgé, sans passer par la purge ; détail effacé à 13 mois par purger_vues_detail",
  "signalements_preuves.auteur_id": "preuve de modération d'un tiers : vit avec le signalement (report_id → reports(id) on delete cascade), survit à la suppression du compte de l'auteur comme reports.reporter_id ; durée de conservation des signalements traités à fixer côté juridique",
};

function fichiersSql() {
  const d = path.join(RACINE, "migrations");
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.endsWith(".sql")).map((f) => path.join(d, f));
}

// ⚠️ LE RÉFÉRENTIEL DE PROD N'EST PAS DU DDL — ET C'EST LÀ QUE VIVENT LES TABLES
// LES PLUS ANCIENNES. `migrations/SCHEMA_PROD_REFERENCE.sql` ne contient AUCUN
// `create table` : c'est une DESCRIPTION en commentaires (« -- <table> » puis
// « --   <colonne>  <type> »). Sans ce lecteur, la gate ne voyait que les tables
// nées d'une migration du dépôt — donc elle aurait laissé passer `reports`,
// `passions`, `moderation_actions`… Un contrôle qui ne voit qu'une partie du
// schéma donne un vert qui vaut pour cette partie, et pour elle seule.
function tablesDuReferentiel(fichier) {
  if (!fs.existsSync(fichier)) return [];
  const out = [];
  let table = null, colonnes = [];
  const pousser = () => { if (table && colonnes.length) out.push({ table, colonnes: [...new Set(colonnes)], fichier: path.basename(fichier) }); };
  for (const ligne of fs.readFileSync(fichier, "utf8").split("\n")) {
    const entete = /^--\s([a-z_][a-z0-9_]*)\s*$/.exec(ligne);
    if (entete) { pousser(); table = entete[1]; colonnes = []; continue; }
    const col = /^--\s{2,}([a-z_][a-z0-9_]*)\s{2,}/.exec(ligne);
    if (col && table && COLONNES_COMPTE.test(col[1])) colonnes.push(col[1]);
    else if (!col && !/^--/.test(ligne) && ligne.trim()) { pousser(); table = null; colonnes = []; }
  }
  pousser();
  return out;
}

// ⚠️ ASTRA-54 (cinquième contre-revue, 15/09/2026) — ON LIT LE SCHÉMA RÉSULTANT,
// PAS DES MOTS. L'expression régulière d'avant voyait `create table
// public.new_data(user_id text)` mais NI `create table x (id …)` suivi de
// `alter table x add user_id`, NI `"public".x`. Les migrations sont désormais
// REJOUÉES dans l'ordre (scripts/lib/schema-resultant.js) : create / alter add /
// drop column / rename column / rename to / drop table, schéma nu ou quoté ;
// ce qui n'est pas déterminable (`as select`, `like`, `inherits`) est nommé
// et fait ROUGIR la gate — une table dont on ne connaît pas les colonnes n'est
// pas une table sans identifiant de compte. Cette limite est distincte de
// celle des tables créées à la main hors du dépôt (voir `horsVue`).
function tablesDeclarees(fichiers) {
  const { schemaResultant } = require("./lib/schema-resultant.js");
  const r = schemaResultant(fichiers.map((f) => ({ fichier: path.basename(f), sql: fs.readFileSync(f, "utf8") })));
  const out = [];
  for (const [k, t] of r.tables) {
    const [schema, table] = k.split(".");
    if (schema !== "public") continue;
    const colonnes = [...t.colonnes].filter((c) => COLONNES_COMPTE.test(c));
    if (colonnes.length) out.push({ table, colonnes, fichier: [...t.fichiers].join(", ") });
  }
  return { tables: out, indeterminees: r.indeterminees.filter((x) => x.table.startsWith("public.")), dynamiques: r.dynamiques };
}

function lireTablesCompte() {
  const f = path.join(RACINE, "supabase", "functions", "_shared", "purge-compte.js");
  const src = fs.readFileSync(f, "utf8");
  const bloc = src.slice(src.indexOf("export const TABLES_COMPTE"), src.indexOf("];", src.indexOf("export const TABLES_COMPTE")));
  const paires = new Set();
  const re = /\[\s*"([a-z_]+)"\s*,\s*"([a-z_]+)"\s*\]/g;
  let m;
  while ((m = re.exec(bloc))) paires.add(m[1] + "." + m[2]);
  return paires;
}

function auditer() {
  const connues = lireTablesCompte();
  const vues = new Map();
  const resultant = tablesDeclarees(fichiersSql());
  const declarees = [...resultant.tables];
  declarees.push(...tablesDuReferentiel(path.join(RACINE, "migrations", "SCHEMA_PROD_REFERENCE.sql")));
  for (const t of declarees) {
    for (const c of t.colonnes) {
      const cle = t.table + "." + c;
      if (!vues.has(cle)) vues.set(cle, t.fichier);
    }
  }
  const oublis = [];
  for (const [cle, fichier] of vues) {
    if (connues.has(cle)) continue;
    if (EXCEPTIONS[cle]) continue;
    oublis.push({ cle, fichier });
  }
  // ⚠️ UNE EXCEPTION QUE LA GATE NE VOIT PAS N'EST PAS UNE EXCEPTION MORTE :
  // c'est la LIMITE de la gate qui se montre. Elle ne lit que le dépôt — les
  // `create table` des migrations et le référentiel décrit. Une table créée à
  // la main dans l'éditeur SQL, ou antérieure à ces fichiers, lui échappe. On
  // le dit à chaque exécution plutôt que de laisser croire à un vert total.
  const horsVue = Object.keys(EXCEPTIONS).filter((c) => !vues.has(c) && !connues.has(c));
  return { connues, vues, oublis, horsVue, indeterminees: resultant.indeterminees, dynamiques: resultant.dynamiques };
}

module.exports = { auditer, tablesDeclarees, tablesDuReferentiel, EXCEPTIONS, COLONNES_COMPTE };

if (require.main === module) {
  const { vues, oublis, horsVue, indeterminees, dynamiques } = auditer();
  console.log(`audit des tables de compte : ${vues.size} couple(s) (table, colonne) dans le schéma RÉSULTANT de migrations/`);
  for (const x of indeterminees) console.error(`❌ ${x.table} : ${x.motif} (${x.fichier}) — une table aux colonnes inconnues n'est pas certifiée sans identifiant de compte.`);
  for (const d of dynamiques) console.log(`ℹ SQL dynamique portant un create/alter table dans ${d.fichier} : non modélisé (${d.extrait}…)`);
  for (const { cle, fichier } of oublis) {
    console.error(`❌ ${cle} n'est NI dans TABLES_COMPTE NI dans les exceptions (déclarée dans ${fichier}).`);
    console.error(`   Décider : la purger et l'exporter (l'ajouter à TABLES_COMPTE), ou écrire pourquoi elle survit (EXCEPTIONS de scripts/audit-tables-compte.js).`);
  }
  if (horsVue.length) {
    console.log(`ℹ ${horsVue.length} exception(s) portent sur des couples que cette gate NE VOIT PAS (table antérieure aux migrations, ou créée à la main) :`);
    for (const c of horsVue) console.log(`    ${c}`);
    console.log("  Ce n'est pas un vert de plus : c'est la portée de la gate, qui lit le dépôt et non la base.");
  }
  if (oublis.length || indeterminees.length) process.exit(1);
  console.log(`✅ les ${vues.size} couples VISIBLES DEPUIS LE DÉPÔT sont purgés, exportés, ou dispensés avec leur raison.`);
}
