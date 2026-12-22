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

const OBJETS = `with ns as (
  select oid, nspname::text as sch from pg_namespace where nspname in ('public', 'rencontres_prive', 'passio_realtime_budget')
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
  select 'index', i.schemaname || '.' || i.indexname, 0, jsonb_build_object('q', format('%I.%I', i.schemaname, i.indexname), 'def', i.indexdef) from pg_indexes i join ns on ns.sch = i.schemaname
   where not exists (select 1 from pg_constraint con where con.conname = i.indexname and con.connamespace = ns.oid)
  union all
  select 'declencheur', tn.nspname || '.' || c.relname || ' · ' || t.tgname, 0, jsonb_build_object('t', format('%I.%I', tn.nspname, c.relname), 'n', quote_ident(t.tgname), 'etat', t.tgenabled::text, 'def', pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace tn on tn.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid join ns on ns.oid = p.pronamespace
   where not t.tgisinternal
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
  select 'diffusion', pt.schemaname || '.' || pt.tablename, 0, jsonb_build_object('t', format('%I.%I', pt.schemaname, pt.tablename), 'cols', array_to_string(pt.attnames, ', '), 'filtre', pt.rowfilter)
    from pg_publication_tables pt where pt.pubname = 'supabase_realtime'
  union all
  select 'seau', b.id, 0, jsonb_build_object('id', b.id, 'public', b.public, 'taille', b.file_size_limit::text, 'types', array_to_string(b.allowed_mime_types, ',')) from storage.buckets b
  union all
  select case when j.command ~* '(net[.]http|supabase[.]co|decrypted_secret)' then 'tache_externe' else 'tache' end, j.jobname::text, 0, jsonb_build_object('n', j.jobname, 'quand', j.schedule, 'active', j.active, 'commande', j.command) from cron.job j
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
/** Ce que chaque projet a reçu par `appliquer-migration.mjs`. */
export const SQL_JOURNAL = "select fichier, empreinte, applique_le as le from public.migrations_appliquees where statut = 'applique' order by id";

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
  extension: ["extension", "extensions"], table: ["table", "tables"], colonne: ["colonne", "colonnes"], vue: ["vue", "vues"],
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
 * Lire les deux projets et comparer. `lire(ref, sql)` est fourni par l'appelant
 * (la veille, la CI, le poste) : ce module n'ouvre aucune connexion.
 */
export async function mesurerParite(lire) {
  const ecarts = comparerStructures(await lire(PRODUCTION_REF, SQL_STRUCTURE), await lire(COPIE_REF, SQL_STRUCTURE));
  // Le journal ne sert qu'à dire DEPUIS QUAND : son échec ne retire rien à la comparaison.
  let retard = null;
  try { retard = migrationsEnRetard(await lire(PRODUCTION_REF, SQL_JOURNAL), await lire(COPIE_REF, SQL_JOURNAL)); } catch (e) { retard = null; }
  return { ...ecarts, retard };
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
  return l.join("\n");
}
