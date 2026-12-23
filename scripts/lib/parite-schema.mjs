// ═══════════════════════════════════════════════════════════════════════════
// LA COPIE DE TEST (staging) A-T-ELLE LA MÊME STRUCTURE QUE LA PRODUCTION ? (2026-12-22)
//
// Les suites à comptes réels de la CI tournent sur la copie de test, le banc de
// charge aussi. Une migration appliquée à la production sans elle la fait
// décrocher EN SILENCE : le 07/11, dix-sept jours de retard et des tests
// neutralisés que personne n'avait vus ; le 22/12, vingt-six jours (17 tables,
// 37 fonctions, 21 règles d'accès). `docs/STAGING.md` écrivait la règle
// (« comparer les empreintes avant de croire à un vert ») ; ce module la rend
// mécanique.
//
// CE QUI EST COMPARÉ : extensions, tables, colonnes, séquences, contraintes,
// index, vues, fonctions, déclencheurs, règles d'accès (RLS), droits (schéma,
// table, colonne, séquence, fonction, droits par défaut), diffusion en direct,
// seaux, tâches planifiées, réglages d'accès (`access_policies`). UNE requête
// par projet, catalogue seul : aucune ligne d'un membre n'est lue.
//
// ⚠️ UNE SEULE DESCRIPTION, DEUX USAGES : `objets` décrit chaque élément une
// fois ; la comparaison n'en garde que l'empreinte, la remise à niveau
// (`recaler-copie-test.mjs`) s'en sert pour le recréer. Ce qui est comparé est
// donc exactement ce qui est réparé.
// ⚠️ LE DÉPÔT EST PUBLIC : `SQL_STRUCTURE`, la seule lue par la CI, rend un NOM
// et une EMPREINTE, jamais une définition (une commande planifiée peut porter
// une adresse ou une clé).
// ⚠️ LES BLANCS SONT ÉCRASÉS avant l'empreinte : la production porte des
// fonctions en CRLF, la copie en LF — la même fonction, pas un écart (piège du
// 07/11, docs/journal/serveur-securite-base.md).
// ⚠️ UNE SÉQUENCE D'IDENTITÉ SE NOMME PAR SA COLONNE : son propre nom n'est pas
// une donnée (une reconstruction a laissé `client_errors_id_seq1` sur la copie).
// ⚠️ PUR : aucune lecture réseau ici.
// ═══════════════════════════════════════════════════════════════════════════
import { STAGING_REF } from "./charge-realiste.mjs";

export const PRODUCTION_REF = "njkiyoklssvefstljemx";
export const COPIE_REF = STAGING_REF;

// ⚠️ NOS SCHÉMAS SE DÉDUISENT, ILS NE SE LISTENT PAS (22/12) : la première version comparait les trois schémas
// de la production. Un quatrième, resté sur la seule copie après un essai, était donc invisible — et son
// déclencheur sur `events` appelait une colonne que la remise à niveau venait de retirer : toute modification
// d'activité échouait sur la copie. Est à nous tout ce qui n'est ni à PostgreSQL ni à la plateforme.
const SCHEMAS_PLATEFORME = ["auth", "cron", "extensions", "graphql", "graphql_public", "information_schema", "net", "pgbouncer", "pgmq", "pgsodium", "pgsodium_masks", "realtime", "storage", "supabase_functions", "supabase_migrations", "vault"];
/** Une tâche planifiée dont la commande appelle un projet (pg_net, Vault) : elle ne vit que sur la production. */
export const APPELLE_UN_PROJET = "(net[.]http|supabase[.]co|decrypted_secret)";
const OBJETS = `with ns as (
  select oid, nspname::text as sch from pg_namespace
   where nspname !~ '^(pg_|_)' and nspname not in (${SCHEMAS_PLATEFORME.map((x) => `'${x}'`).join(", ")}) and pg_get_userbyid(nspowner) !~ '^supabase_'
), roles as (
  select 'PUBLIC'::text as role, 0::oid as oid
  union all select rolname::text, oid from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
), fn as (
  select p.oid, p.proacl, p.proowner, p.prokind::text as k, ns.sch || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as nom,
         format('%I.%I(%s)', ns.sch, p.proname, pg_get_function_identity_arguments(p.oid)) as q
    from pg_proc p join ns on ns.oid = p.pronamespace
   where p.prokind in ('f', 'p')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
), rel as (
  select c.oid, c.relkind::text as k, c.relacl, c.relowner, c.relrowsecurity as rls, c.relforcerowsecurity as forcee, c.relreplident::text as ri, c.reloptions,
         ns.sch || '.' || c.relname as nom, format('%I.%I', ns.sch, c.relname) as q
    from pg_class c join ns on ns.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'f', 'v', 'm')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
), seq as (
  select c.oid, c.relacl, c.relowner, format('%I.%I', ns.sch, c.relname) as q, t.q as tq, a.attname::text as col, dep.deptype::text as lien,
         case when t.nom is null then ns.sch || '.' || c.relname else 'de ' || t.nom || '.' || a.attname end as nom
    from pg_class c join ns on ns.oid = c.relnamespace
    left join pg_depend dep on dep.classid = 'pg_class'::regclass and dep.objid = c.oid and dep.refclassid = 'pg_class'::regclass and dep.refobjsubid > 0 and dep.deptype in ('a', 'i')
    left join rel t on t.oid = dep.refobjid left join pg_attribute a on a.attrelid = dep.refobjid and a.attnum = dep.refobjsubid
   where c.relkind = 'S'
), objets as (
  select 'extension' as genre, e.extname::text as nom, 0 as rang, jsonb_build_object('q', quote_ident(e.extname), 'sch', quote_ident(n.nspname)) as d
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  union all
  select 'schema', ns.sch, 0, jsonb_build_object('q', quote_ident(ns.sch)) from ns
  union all
  select 'type', ns.sch || '.' || t.typname, 0, jsonb_build_object('q', format('%I.%I', ns.sch, t.typname), 'k', t.typtype::text, 'base', format_type(t.typbasetype, t.typtypmod),
         'valeurs', (select string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))
    from pg_type t join ns on ns.oid = t.typnamespace left join pg_class c on c.oid = t.typrelid
   where (t.typtype in ('e', 'd', 'r') or (t.typtype = 'c' and c.relkind = 'c')) and not exists (select 1 from pg_depend d where d.classid = 'pg_type'::regclass and d.objid = t.oid and d.deptype = 'e')
  union all
  select 'table', rel.nom, 0, jsonb_build_object('q', rel.q, 'k', rel.k, 'rls', rel.rls, 'forcee', rel.forcee, 'ri', rel.ri, 'idx',
         (select quote_ident(ic.relname) from pg_index i join pg_class ic on ic.oid = i.indexrelid where i.indrelid = rel.oid and i.indisreplident))
    from rel where rel.k in ('r', 'p', 'f')
  union all
  select 'sequence', seq.nom, 0, jsonb_build_object('q', case when seq.lien is null then seq.q end, 'tq', seq.tq, 'col', seq.col, 'lien', seq.lien, 'typ', format_type(s.seqtypid, null),
         'debut', s.seqstart::text, 'pas', s.seqincrement::text, 'mini', s.seqmin::text, 'maxi', s.seqmax::text, 'cache', s.seqcache::text, 'boucle', s.seqcycle)
    from seq join pg_sequence s on s.seqrelid = seq.oid
  union all
  select 'colonne', rel.nom || '.' || a.attname, a.attnum::int, jsonb_build_object('t', rel.q, 'c', quote_ident(a.attname), 'typ', format_type(a.atttypid, a.atttypmod), 'nn', a.attnotnull,
         'id', a.attidentity::text, 'gen', a.attgenerated::text, 'def', pg_get_expr(d.adbin, d.adrelid))
    from rel join pg_attribute a on a.attrelid = rel.oid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where rel.k in ('r', 'p', 'f') and a.attnum > 0 and not a.attisdropped
  union all
  select 'vue', rel.nom, 0, jsonb_build_object('q', rel.q, 'k', rel.k, 'opts', array_to_string(rel.reloptions, ', '), 'def', pg_get_viewdef(rel.oid, true)) from rel where rel.k in ('v', 'm')
  union all
  select 'fonction', fn.nom, 0, jsonb_build_object('q', fn.q, 'k', fn.k, 'rend', pg_get_function_result(fn.oid), 'def', pg_get_functiondef(fn.oid)) from fn
  union all
  select 'contrainte', tn.nspname || '.' || c.relname || ' · ' || con.conname, 0, jsonb_build_object('t', format('%I.%I', tn.nspname, c.relname), 'n', quote_ident(con.conname), 'type', con.contype::text, 'def', pg_get_constraintdef(con.oid))
    from pg_constraint con join ns on ns.oid = con.connamespace join pg_class c on c.oid = con.conrelid join pg_namespace tn on tn.oid = c.relnamespace
   where con.contype in ('p', 'u', 'f', 'c', 'x')
  union all
  select 'index', i.schemaname || '.' || i.indexname, 0, jsonb_build_object('t', format('%I.%I', i.schemaname, i.tablename), 'n', quote_ident(i.indexname), 'q', format('%I.%I', i.schemaname, i.indexname), 'def', i.indexdef) from pg_indexes i join ns on ns.sch = i.schemaname
   where not exists (select 1 from pg_constraint con where con.conname = i.indexname and con.connamespace = ns.oid)
  union all
  select 'declencheur', tn.nspname || '.' || c.relname || ' · ' || t.tgname, 0, jsonb_build_object('t', format('%I.%I', tn.nspname, c.relname), 'n', quote_ident(t.tgname), 'etat', t.tgenabled::text, 'def', pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace tn on tn.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
   where not t.tgisinternal and (tn.oid in (select oid from ns) or p.pronamespace in (select oid from ns))
  union all
  select 'regle', p.schemaname || '.' || p.tablename || ' · ' || p.policyname, 0, jsonb_build_object('t', format('%I.%I', p.schemaname, p.tablename), 'n', quote_ident(p.policyname), 'permissive', p.permissive, 'cmd', p.cmd,
         'roles', (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ' order by r) from unnest(p.roles) r), 'using', p.qual, 'check', p.with_check)
    from pg_policies p where p.schemaname in (select sch from ns) or p.schemaname in ('storage', 'realtime')
  union all
  select 'droit', z.sur || ' ' || z.nom || ' → ' || r.role, 0, jsonb_build_object('sur', z.sur, 'q', z.q, 'tq', z.tq, 'col', z.col, 'role', r.role,
         'privs', coalesce(string_agg(x.privilege_type, ', ' order by x.privilege_type) filter (where not x.is_grantable), ''), 'avec', coalesce(string_agg(x.privilege_type, ', ' order by x.privilege_type) filter (where x.is_grantable), ''))
    from (
      select 'schéma' as sur, ns.sch as nom, quote_ident(ns.sch) as q, null::text as tq, null::text as col, coalesce(n.nspacl, acldefault('n', n.nspowner)) as acl from ns join pg_namespace n on n.oid = ns.oid
      union all select 'table', rel.nom, rel.q, null, null, coalesce(rel.relacl, acldefault('r', rel.relowner)) from rel
      union all select 'séquence', seq.nom, case when seq.lien is null then seq.q end, seq.tq, seq.col, coalesce(seq.relacl, acldefault('s', seq.relowner)) from seq
      union all select 'fonction', fn.nom, fn.q, null, null, coalesce(fn.proacl, acldefault('f', fn.proowner)) from fn
      union all select 'défaut', pg_get_userbyid(da.defaclrole) || ' ' || da.defaclobjtype::text || ' ' || ns.sch, da.defaclobjtype::text, quote_ident(ns.sch), null, da.defaclacl from pg_default_acl da join ns on ns.oid = da.defaclnamespace where pg_get_userbyid(da.defaclrole) = 'postgres'
    ) z cross join roles r left join lateral aclexplode(z.acl) x on x.grantee = r.oid
   group by z.sur, z.nom, z.q, z.tq, z.col, r.role
  union all
  select 'droit', 'colonne ' || rel.nom || '.' || a.attname || ' → ' || r.role, 0, jsonb_build_object('sur', 'colonne', 'q', rel.q, 'tq', null, 'col', quote_ident(a.attname), 'role', r.role,
         'privs', coalesce(string_agg(x.privilege_type, ', ' order by x.privilege_type) filter (where not x.is_grantable), ''), 'avec', coalesce(string_agg(x.privilege_type, ', ' order by x.privilege_type) filter (where x.is_grantable), ''))
    from rel join pg_attribute a on a.attrelid = rel.oid cross join lateral aclexplode(a.attacl) x join roles r on r.oid = x.grantee
   where a.attnum > 0 and not a.attisdropped group by rel.nom, rel.q, a.attname, r.role
  union all
  select 'diffusion', n.nspname || '.' || c.relname, 0, jsonb_build_object('t', format('%I.%I', n.nspname, c.relname), 'filtre', pg_get_expr(pr.prqual, pr.prrelid),
         'cols', (select string_agg(quote_ident(a.attname), ', ' order by a.attname) from pg_attribute a where a.attrelid = c.oid and a.attnum = any(pr.prattrs::int2[])))
    from pg_publication_rel pr join pg_publication p on p.oid = pr.prpubid join pg_class c on c.oid = pr.prrelid join pg_namespace n on n.oid = c.relnamespace where p.pubname = 'supabase_realtime'
  union all
  select 'seau', b.id, 0, jsonb_build_object('id', b.id, 'public', b.public, 'taille', b.file_size_limit::text, 'types', array_to_string(b.allowed_mime_types, ',')) from storage.buckets b
  union all
  select case when j.command ~* '${APPELLE_UN_PROJET}' then 'tache_externe' else 'tache' end, j.jobname::text, 0, jsonb_build_object('n', j.jobname, 'quand', j.schedule, 'active', j.active, 'commande', j.command) from cron.job j
  union all
  select 'reglage', p.key, 0, jsonb_build_object('cle', p.key, 'allume', p.enabled) from public.access_policies p
)`;
// Dans le texte d'un jsonb, un retour chariot s'écrit \\r, un saut de ligne \\n : on les écrase avec les blancs.
const BLANCS = "regexp_replace(d::text, '(\\\\[rnt]|\\s)+', ' ', 'g')";
// ⚠️ PostgreSQL NE REND PAS TOUJOURS CE QU'IL A LU (mesuré le 22/12 en reconstruisant les 3 358 éléments de la
// production) : `x between 1 and 40 and …` se relit « ((x >= 1) AND (x <= 40)) AND … », et ce texte, une fois
// rejoué, se relit sans la paire de parenthèses. Même règle, deux textes : sans cette ligne, une contrainte
// recréée resterait « différente » pour toujours. Seul un `between` placé EN TÊTE d'une suite de AND est visé
// (associativité) ; toute autre parenthèse compte, elle peut changer le sens d'une règle d'accès.
const EMPREINTE = `substr(md5(regexp_replace(${BLANCS}, '\\(\\(\\(([^<>=]+?) >= ([^<>=]+?)\\) AND \\(\\1 <= ([^<>=]+?)\\)\\) AND ', '((\\1 >= \\2) AND (\\1 <= \\3) AND ', 'g')), 1, 12)`;

/** Un nom et une empreinte par élément : ce que la CI et la veille ont le droit de lire. */
export const SQL_STRUCTURE = `${OBJETS} select genre, nom, ${EMPREINTE} as h from objets order by genre, nom`;
/** Les mêmes, avec de quoi recréer chaque élément — depuis le poste seulement, jamais la CI. */
export const SQL_DEFINITIONS = `${OBJETS} select genre, nom, rang, case when genre <> 'tache_externe' then d end as d, ${EMPREINTE} as h from objets order by genre, nom`;
/** Ce que chaque projet a reçu : par `appliquer-migration.mjs` (`applique`), ou sa seule structure par la remise à niveau (`structure`). */
export const SQL_JOURNAL = "select fichier, empreinte, applique_le as le from public.migrations_appliquees where statut in ('applique', 'structure') order by id";

/**
 * Une tâche planifiée qui appelle un projet (pg_net, Vault) ne vit QUE sur la
 * production : recopiée sur la copie de test, elle y rejouait la veille du
 * pilotage et envoyait un rappel en double (mesuré le 2026-11-06). Son absence
 * de la copie est donc normale ; c'est sa PRÉSENCE qui est une anomalie.
 */
export const GENRE_PRODUCTION_SEULE = "tache_externe";

export const cle = (l) => l.genre + "\u0000" + l.nom;

/** Des lignes lues → une table par élément. Une lecture vide ou tronquée LÈVE : ce n'est pas « aucun écart ». */
export function indexer(lignes, quoi) {
  if (!Array.isArray(lignes)) throw new Error(`structure illisible (${quoi})`);
  const m = new Map();
  for (const l of lignes) {
    if (!l || typeof l.genre !== "string" || typeof l.nom !== "string" || typeof l.h !== "string") throw new Error(`ligne illisible (${quoi})`);
    if (m.has(cle(l))) throw new Error(`élément lu deux fois (${quoi}) : ${l.genre} ${l.nom}`);
    m.set(cle(l), l);
  }
  for (const g of ["table", "colonne", "fonction", "regle", "droit"]) if (!lignes.some((l) => l.genre === g)) throw new Error(`structure incomplète (${quoi}) : aucun élément « ${g} »`);
  return m;
}

/**
 * Deux structures → ce qui manque à la copie, ce qu'elle a en trop, ce qui diffère. PUR.
 * @param {Array<{genre:string,nom:string,h:string}>} production
 * @param {Array<{genre:string,nom:string,h:string}>} copie
 */
export function comparerStructures(production, copie) {
  const p = indexer(production, "production"), c = indexer(copie, "copie de test");
  const nom = (l) => ({ genre: l.genre, nom: l.nom });
  const manquants = [], enTrop = [], differents = [];
  for (const [k, l] of p) {
    if (l.genre === GENRE_PRODUCTION_SEULE) continue;
    if (!c.has(k)) manquants.push(nom(l));
    else if (c.get(k).h !== l.h) differents.push(nom(l));
  }
  for (const [k, l] of c) if (!p.has(k) || l.genre === GENRE_PRODUCTION_SEULE) enTrop.push(nom(l));
  return { egales: !manquants.length && !enTrop.length && !differents.length, compares: p.size, manquants, enTrop, differents };
}

/**
 * Les migrations que la production a reçues et pas la copie, de la plus ancienne à la plus récente. PUR.
 * Par fichier ET empreinte : une migration rejouée après correction est une autre migration.
 */
export function migrationsEnRetard(production, copie) {
  if (!Array.isArray(production) || !Array.isArray(copie)) throw new Error("journal illisible");
  const id = (l) => l.fichier + "\u0000" + l.empreinte;
  const vues = new Set(copie.map(id));
  const sorties = new Map();
  for (const l of production) if (l && typeof l.fichier === "string" && !vues.has(id(l)) && !sorties.has(id(l))) sorties.set(id(l), { fichier: l.fichier, empreinte: l.empreinte, le: l.le });
  return [...sorties.values()].sort((a, b) => Date.parse(a.le) - Date.parse(b.le));
}

export const LIBELLES = Object.freeze({
  extension: ["extension", "extensions"], schema: ["schéma", "schémas"], type: ["type", "types"], table: ["table", "tables"], colonne: ["colonne", "colonnes"], vue: ["vue", "vues"],
  sequence: ["séquence", "séquences"], fonction: ["fonction", "fonctions"], contrainte: ["contrainte", "contraintes"], index: ["index", "index"],
  declencheur: ["déclencheur", "déclencheurs"], regle: ["règle d'accès", "règles d'accès"], droit: ["droit", "droits"],
  diffusion: ["table diffusée", "tables diffusées"], seau: ["seau", "seaux"], tache: ["tâche planifiée", "tâches planifiées"],
  tache_externe: ["tâche qui appelle la production", "tâches qui appellent la production"], reglage: ["réglage d'accès", "réglages d'accès"],
});
/** Des écarts comptés par genre, pour une phrase : « 3 fonctions, 1 table ». PUR. */
export function compterParGenre(...listes) {
  const n = new Map();
  for (const l of listes.flat()) n.set(l.genre, (n.get(l.genre) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g, k]) => `${k} ${(LIBELLES[g] || [g, g])[k > 1 ? 1 : 0]}`).join(", ");
}

/**
 * Une migration qui ne touche qu'à des LIGNES (une purge, un message, un lot de passions) ne laisse aucun écart
 * de structure. Ses tables TEMPORAIRES non plus : une réparation s'en sert, elles meurent avec la transaction. PUR.
 * ⚠️ Un `execute` construit son ordre à l'exécution : on ne sait pas ce qu'il écrit, donc il compte (23/12 : une
 * fonction réécrite par `execute replace(pg_get_functiondef(…))` est partie en production sans passer par la copie).
 */
export function porteStructure(sql) {
  const TEMPORAIRE = /\bcreate\s+(?:(?:global|local)\s+)?temp(?:orary)?\s+table\s+(?:if\s+not\s+exists\s+)?(?:pg_temp\.)?"?(\w+)"?/gi;
  let s = String(sql).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\bon\s+commit\s+(?:drop|delete\s+rows|preserve\s+rows)\b/gi, " ");
  for (const [, nom] of [...s.matchAll(TEMPORAIRE)]) s = s.replace(new RegExp(`\\bdrop\\s+table\\s+(?:if\\s+exists\\s+)?(?:pg_temp\\.)?"?${nom}"?(?!\\w)(?!\\s*,)`, "gi"), " ");
  s = s.replace(TEMPORAIRE, " ");
  return /\b(create|alter|drop|grant|revoke|comment\s+on|execute|cron\.\w+|storage\.buckets|access_policies)\b/i.test(s);
}
/** Chaque migration d'une liste → `structure` : `false` si son fichier ne touche que des lignes, `null` si on ne sait pas. */
export async function annoter(liste, lireMigration) {
  return Promise.all(liste.map(async (l) => {
    let structure = null;
    if (lireMigration && /^migrations\/[\w.-]+\.sql$/.test(l.fichier)) { try { structure = porteStructure(await lireMigration(l.fichier)); } catch (e) { structure = null; } }
    return { ...l, structure };
  }));
}

/**
 * Lire les deux projets et comparer. `lire(ref, sql)` est fourni par l'appelant
 * (la veille, la CI, le poste) : ce module n'ouvre aucune connexion.
 * `retard` : ce que la production a reçu et pas la copie ; `avance` : l'inverse.
 * `lireMigration(fichier)` rend le texte d'une migration du dépôt.
 */
export async function mesurerParite(lire, { lireMigration } = {}) {
  const ecarts = comparerStructures(await lire(PRODUCTION_REF, SQL_STRUCTURE), await lire(COPIE_REF, SQL_STRUCTURE));
  // Les journaux ne servent qu'à dire DEPUIS QUAND : leur échec ne retire rien à la comparaison.
  let retard = null, avance = null;
  try {
    const production = await lire(PRODUCTION_REF, SQL_JOURNAL), copie = await lire(COPIE_REF, SQL_JOURNAL);
    retard = await annoter(migrationsEnRetard(production, copie), lireMigration);
    avance = await annoter(migrationsEnRetard(copie, production), lireMigration);
  } catch (e) { retard = null; avance = null; }
  return { ...ecarts, retard, avance };
}

// ─── FAUT-IL PRÉVENIR ? ──────────────────────────────────────────────────────
/**
 * Un écart est NORMAL le temps qu'une migration passe d'un projet à l'autre :
 * essayée sur la copie avant la production, ou l'inverse. Trois jours couvrent un
 * week-end et la fusion d'une PR ; les deux décrochages mesurés ont duré 17 et 26.
 */
export const TOLERANCE_H = 72;
/** Une migration de journal reçue il y a moins de TOLERANCE_H. Une date illisible n'est pas une date récente. */
export const estRecente = (r, now) => (now - Date.parse(r.le)) / 3600e3 <= TOLERANCE_H;
/** Le fichier à double-cliquer sur le poste (`scripts/Remettre-copie-de-test.cmd`) : le seul geste, nommé partout pareil. */
export const GESTE_COPIE = "Remettre-copie-de-test";
/** Ce qui nomme les écarts dans la note : au-delà, on compte. */
export const NOMS_MAX = 60;

/**
 * La comparaison → l'état de la copie. PUR.
 *  · `egale`     : même structure ;
 *  · `en_route`  : un écart qu'une migration récente explique (dans un journal, pas dans l'autre) ;
 *  · `decrochee` : la production a une migration d'avance depuis plus de TOLERANCE_H, ou aucun
 *                  journal n'explique l'écart (une base modifiée à la main) ;
 *  · `inconnu`   : un écart, mais des journaux illisibles — on ne sait pas depuis quand.
 * Une migration restée sur la SEULE copie ne vaut explication que fraîche : un essai jamais
 * porté en production excuserait sinon tout écart à venir. Une migration de DONNÉES SEULES
 * n'explique rien et ne date rien : une purge appliquée à la seule production il y a un mois
 * ferait sinon sonner le premier écart normal.
 */
export function jugerParite(m, now = Date.now()) {
  const ecarts = m.manquants.length + m.enTrop.length + m.differents.length;
  if (m.egales) return { etat: "egale", ecarts: 0, depuis: null };
  if (!m.retard || !m.avance) return { etat: "inconnu", ecarts, depuis: null };
  const recente = (r) => estRecente(r, now), compte = (r) => r.structure !== false;
  const retard = m.retard.filter(compte);
  const vieille = retard.find((r) => !recente(r));
  if (vieille) return { etat: "decrochee", ecarts, depuis: vieille.le, migrations: retard.length };
  if (retard.length || m.avance.filter(compte).some(recente)) return { etat: "en_route", ecarts, depuis: null };
  return { etat: "decrochee", ecarts, depuis: null };
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
/** Le jour d'un horodatage de journal, ou « date inconnue » : ce texte finit dans une issue publique. */
const jourDe = (le) => (/^\d{4}-\d{2}-\d{2}/.exec(String(le || "")) || ["date inconnue"])[0];

/** Une ligne : le verdict, sans aucun nom. PUR. */
export function resumerParite(m, now = Date.now()) {
  const j = jugerParite(m, now);
  if (j.etat === "egale") return { ...j, texte: `copie de test : même structure que la production (${m.compares} éléments comparés)` };
  const ecarts = pluriel(j.ecarts, "écart");
  if (j.etat === "inconnu") return { ...j, texte: `copie de test : ${ecarts} avec la production, journaux des migrations illisibles — depuis quand, on ne sait pas` };
  if (j.etat === "en_route") return { ...j, texte: `copie de test : ${ecarts}, une migration est en route (tolérance ${TOLERANCE_H / 24} j)` };
  return { ...j, texte: `copie de test : ${ecarts} avec la production, ` + (j.depuis ? `${pluriel(j.migrations, "migration")} de retard depuis le ${jourDe(j.depuis)}` : "qu'aucune migration n'explique")
    + ` — sur le poste, double-cliquer ${GESTE_COPIE} (docs/STAGING.md)` };
}

/**
 * La note GitHub quand la copie a décroché : le titre et le corps. PUR, `null` sinon.
 * ⚠️ ELLE EST PUBLIQUE. Ce que la copie porte EN TROP (un chantier pas encore poussé, un correctif de
 * sécurité essayé avant la production) se COMPTE, sans être nommé ; le reste est déjà dans `migrations/`.
 */
export function noteParite(m, now = Date.now()) {
  const j = jugerParite(m, now);
  if (j.etat !== "decrochee") return null;
  // Des noms du catalogue, jamais une définition ; l'accent grave fermerait le bloc de code.
  const noms = [["manque", m.manquants], ["diffère", m.differents]].flatMap(([quoi, liste]) => liste.map((x) => `${quoi} · ${x.genre} · ${x.nom}`.replace(/[\r\n`]+/g, " ")));
  const reste = noms.length - NOMS_MAX;
  return {
    titre: `[COPIE DE TEST] ${pluriel(j.ecarts, "écart")} avec la production` + (j.depuis ? ` depuis le ${jourDe(j.depuis)}` : ""),
    corps: [
      "**La copie de test n'a plus la même structure que la vraie base.** Rien n'est cassé pour les utilisateurs, mais les tests à comptes réels de la CI tournent sur cette copie : tant qu'elle est en retard, leur vert ne prouve plus rien sur la production.",
      "",
      "## Ce que tu fais",
      `Sur ton PC, dossier PASSIO du Bureau : double-clique **${GESTE_COPIE}.cmd** (une minute environ). La vraie base n'est que lue.`,
      "",
      "Depuis un terminal : `node scripts/recaler-copie-test.mjs --appliquer --attendre-ci`. Aucun agent ne peut le faire d'ici : la structure d'une base ne se change que depuis le poste (ADR-012).",
      "",
      "## L'écart",
      ...[["Manque à la copie", m.manquants], ["Différent", m.differents], ["En trop sur la copie", m.enTrop]].filter(([, l]) => l.length).map(([titre, l]) => `- ${titre} : ${compterParGenre(l)}`),
      j.depuis ? `- ${pluriel(j.migrations, "migration")} de retard, la plus ancienne du ${jourDe(j.depuis)}` : "- Aucune migration de la production ne l'explique : la copie porte autre chose qu'elle. La remise à niveau l'aligne sur la production.",
      ...(m.avance.length ? [`- ${pluriel(m.avance.length, "essai")} sur la seule copie, dont la remise à niveau retirera la structure (\`node scripts/parite-copie-test.mjs\` les nomme)`] : []),
      ...(noms.length ? ["", "```", ...noms.slice(0, NOMS_MAX), ...(reste > 0 ? [`… et ${reste} de plus : node scripts/parite-copie-test.mjs`] : []), "```"] : []),
      "",
      "Ouverte par `.github/workflows/veille-production.yml`, réécrite à chaque passage, refermée d'elle-même une fois la copie à niveau.",
    ].join("\n"),
  };
}

/** Le rapport lisible d'une comparaison : un verdict, puis chaque écart par son nom. PUR. */
export function rapportParite(m) {
  const l = [];
  if (m.egales) l.push(`✅ même structure : ${m.compares} éléments comparés, aucun écart.`);
  else {
    l.push(`❌ la copie de test s'écarte de la production (${m.compares} éléments comparés)`);
    for (const [titre, liste] of [["manque à la copie", m.manquants], ["différent", m.differents], ["en trop sur la copie", m.enTrop]]) {
      if (liste.length) l.push("", `${titre} : ${compterParGenre(liste)}`, ...liste.map((x) => `  ${x.genre}  ${x.nom}`));
    }
  }
  if (!m.retard) l.push("", "journal des migrations : non lu");
  else if (m.retard.length) l.push("", `migrations reçues par la production et absentes du journal de la copie : ${m.retard.length}`, ...m.retard.map((r) => `  ${String(r.le).slice(0, 10)}  ${r.fichier}`));
  if (m.avance && m.avance.length) l.push("", `essais, reçus par la seule copie : ${m.avance.length}`, ...m.avance.map((r) => `  ${String(r.le).slice(0, 10)}  ${r.fichier}`));
  return l.join("\n");
}
