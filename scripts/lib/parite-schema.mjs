// ═══════════════════════════════════════════════════════════════════════════
// LA COPIE DE TEST (staging) A-T-ELLE LA MÊME STRUCTURE QUE LA PRODUCTION ? (2026-12-22)
//
// Les suites à comptes réels de la CI tournent sur la copie de test, le banc de
// charge aussi. Une migration appliquée à la production sans elle la fait
// décrocher EN SILENCE : le 07/11, dix-sept jours de retard (14 fonctions, 19
// colonnes, 7 contraintes) et des tests neutralisés que personne n'avait vus.
// `docs/STAGING.md` écrivait la règle (« comparer les empreintes avant de croire
// à un vert ») ; ce module la rend mécanique.
//
// CE QUI EST COMPARÉ : tables, colonnes, contraintes, index, vues, fonctions,
// déclencheurs, règles d'accès (RLS), droits (schéma, table, colonne, séquence,
// fonction, droits par défaut), diffusion en direct, seaux, tâches planifiées,
// réglages d'accès (`access_policies`). UNE requête par projet, catalogue seul :
// aucune ligne d'un membre n'est lue.
//
// ⚠️ LE DÉPÔT EST PUBLIC. La requête rend un NOM et une EMPREINTE, jamais une
// définition : ni corps de fonction, ni commande planifiée (une commande peut
// porter une adresse ou une clé).
// ⚠️ LES BLANCS SONT ÉCRASÉS avant l'empreinte : la production porte des
// fonctions en CRLF, la copie en LF — la même fonction, pas un écart (piège du
// 07/11, docs/journal/serveur-securite-base.md).
// ⚠️ PUR : aucune lecture réseau ici. Les lecteurs sont `parite-copie-test.mjs`
// (à la main) et `veille-production.mjs` (toutes les 2 à 5 h).
// ═══════════════════════════════════════════════════════════════════════════
import { STAGING_REF } from "./charge-realiste.mjs";

export const PRODUCTION_REF = "njkiyoklssvefstljemx";
export const COPIE_REF = STAGING_REF;

export const SQL_STRUCTURE = `with ns as (
  select oid, nspname::text as sch from pg_namespace where nspname in ('public', 'rencontres_prive', 'passio_realtime_budget')
), roles as (
  select 'PUBLIC'::text as role, 0::oid as oid
  union all select rolname::text, oid from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
), fn as (
  select p.oid, p.proacl, p.proowner, ns.sch || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig
    from pg_proc p join ns on ns.oid = p.pronamespace
   where p.prokind in ('f', 'p')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
), rel as (
  select c.oid, c.relname::text as rel, c.relkind::text as k, c.relacl, c.relowner, c.relrowsecurity, c.relforcerowsecurity, c.relreplident::text as ri, c.reloptions, ns.sch || '.' || c.relname as nom
    from pg_class c join ns on ns.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'f', 'v', 'm', 'S')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
), objets as (
  select 'extension' as genre, e.extname::text as nom, n.nspname::text as def
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  union all
  select 'table', rel.nom, concat_ws(' ', rel.k, 'rls=' || rel.relrowsecurity, 'force=' || rel.relforcerowsecurity, 'ri=' || rel.ri,
         (select ic.relname::text from pg_index i join pg_class ic on ic.oid = i.indexrelid where i.indrelid = rel.oid and i.indisreplident))
    from rel where rel.k in ('r', 'p', 'f')
  union all
  select 'colonne', rel.nom || '.' || a.attname, concat_ws(' ', format_type(a.atttypid, a.atttypmod), 'nn=' || a.attnotnull, 'id=' || a.attidentity::text, 'gen=' || a.attgenerated::text, pg_get_expr(d.adbin, d.adrelid))
    from rel join pg_attribute a on a.attrelid = rel.oid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where rel.k in ('r', 'p', 'f') and a.attnum > 0 and not a.attisdropped
  union all
  select 'vue', rel.nom, concat_ws(' ', array_to_string(rel.reloptions, ','), pg_get_viewdef(rel.oid, true)) from rel where rel.k in ('v', 'm')
  union all
  select 'fonction', fn.sig, pg_get_functiondef(fn.oid) from fn
  union all
  select 'contrainte', tn.nspname || '.' || c.relname || ' · ' || con.conname, pg_get_constraintdef(con.oid)
    from pg_constraint con join ns on ns.oid = con.connamespace join pg_class c on c.oid = con.conrelid join pg_namespace tn on tn.oid = c.relnamespace
   where con.contype in ('p', 'u', 'f', 'c', 'x')
  union all
  select 'index', i.schemaname || '.' || i.indexname, i.indexdef from pg_indexes i join ns on ns.sch = i.schemaname
   where not exists (select 1 from pg_constraint con where con.conname = i.indexname and con.connamespace = ns.oid)
  union all
  select 'declencheur', tn.nspname || '.' || c.relname || ' · ' || t.tgname, t.tgenabled::text || ' ' || pg_get_triggerdef(t.oid)
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace tn on tn.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid join ns on ns.oid = p.pronamespace
   where not t.tgisinternal
  union all
  select 'regle', p.schemaname || '.' || p.tablename || ' · ' || p.policyname,
         concat_ws(' ', p.permissive, p.cmd, (select string_agg(r::text, ',' order by r::text) from unnest(p.roles) r), 'using', p.qual, 'check', p.with_check)
    from pg_policies p where p.schemaname in (select sch from ns) or p.schemaname in ('storage', 'realtime')
  union all
  select 'droit', 'schéma ' || ns.sch || ' → ' || r.role, coalesce(string_agg(a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.privilege_type), '')
    from ns join pg_namespace n on n.oid = ns.oid cross join roles r left join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a on a.grantee = r.oid group by ns.sch, r.role
  union all
  select 'droit', case when rel.k = 'S' then 'séquence ' else 'table ' end || rel.nom || ' → ' || r.role, coalesce(string_agg(a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.privilege_type), '')
    from rel cross join roles r left join lateral aclexplode(coalesce(rel.relacl, acldefault((case when rel.k = 'S' then 'S' else 'r' end)::"char", rel.relowner))) a on a.grantee = r.oid group by rel.k, rel.nom, r.role
  union all
  select 'droit', 'colonne ' || rel.nom || '.' || a.attname || ' → ' || r.role, string_agg(x.privilege_type || case when x.is_grantable then '*' else '' end, ',' order by x.privilege_type)
    from rel join pg_attribute a on a.attrelid = rel.oid cross join lateral aclexplode(a.attacl) x join roles r on r.oid = x.grantee
   where rel.k in ('r', 'p', 'f', 'v') and a.attnum > 0 and not a.attisdropped group by rel.nom, a.attname, r.role
  union all
  select 'droit', 'fonction ' || fn.sig || ' → ' || r.role, coalesce(string_agg(a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.privilege_type), '')
    from fn cross join roles r left join lateral aclexplode(coalesce(fn.proacl, acldefault('f', fn.proowner))) a on a.grantee = r.oid group by fn.sig, r.role
  union all
  select 'droit', 'défaut ' || pg_get_userbyid(da.defaclrole) || ' ' || da.defaclobjtype::text || ' ' || ns.sch || ' → ' || r.role, coalesce(string_agg(a.privilege_type, ',' order by a.privilege_type), '')
    from pg_default_acl da join ns on ns.oid = da.defaclnamespace cross join roles r left join lateral aclexplode(da.defaclacl) a on a.grantee = r.oid
   where pg_get_userbyid(da.defaclrole) = 'postgres' group by da.defaclrole, da.defaclobjtype, ns.sch, r.role
  union all
  select 'diffusion', pt.schemaname || '.' || pt.tablename, concat_ws(' ', array_to_string(pt.attnames, ','), pt.rowfilter)
    from pg_publication_tables pt where pt.pubname = 'supabase_realtime'
  union all
  select 'seau', b.id, concat_ws(' ', 'public=' || b.public, 'taille=' || b.file_size_limit, array_to_string(b.allowed_mime_types, ',')) from storage.buckets b
  union all
  select case when j.command ~* '(net[.]http|supabase[.]co|decrypted_secret)' then 'tache_externe' else 'tache' end, j.jobname, concat_ws(' ', j.schedule, 'active=' || j.active, j.command) from cron.job j
  union all
  select 'reglage', p.key, p.enabled::text from public.access_policies p
)
select genre, nom, substr(md5(regexp_replace(coalesce(def, ''), '\\s+', ' ', 'g')), 1, 12) as h from objets order by genre, nom`;

/** Ce que chaque projet a reçu par `appliquer-migration.mjs` : le fichier et sa date, rien d'autre. */
export const SQL_JOURNAL = `select fichier, max(applique_le) as le from public.migrations_appliquees where statut = 'applique' group by fichier order by 2, 1`;

/**
 * Une tâche planifiée qui appelle un projet (pg_net, Vault) ne vit QUE sur la
 * production : recopiée sur la copie de test, elle y rejouait la veille du
 * pilotage et envoyait un rappel en double (mesuré le 2026-11-06). Son absence
 * de la copie est donc normale ; c'est sa PRÉSENCE qui est une anomalie.
 */
export const GENRES_PRODUCTION_SEULE = Object.freeze(["tache_externe"]);

const cleDe = (l) => l.genre + "\u0000" + l.nom;

function indexer(lignes, quoi) {
  if (!Array.isArray(lignes)) throw new Error(`structure illisible (${quoi})`);
  // Une base sans table ni fonction n'est pas « une base identique » : c'est une lecture ratée.
  if (!lignes.some((l) => l && l.genre === "table") || !lignes.some((l) => l && l.genre === "fonction")) throw new Error(`structure vide (${quoi})`);
  const m = new Map();
  for (const l of lignes) {
    if (!l || typeof l.genre !== "string" || typeof l.nom !== "string" || typeof l.h !== "string") throw new Error(`ligne illisible (${quoi})`);
    m.set(cleDe(l), l);
  }
  return m;
}

/**
 * Deux structures → ce qui manque à la copie, ce qu'elle a en trop, ce qui diffère. PUR.
 * @param {Array<{genre:string,nom:string,h:string}>} production
 * @param {Array<{genre:string,nom:string,h:string}>} copie
 */
export function comparerStructures(production, copie) {
  const p = indexer(production, "production"), c = indexer(copie, "copie de test");
  const manquants = [], enTrop = [], differents = [];
  for (const [k, l] of p) {
    if (!c.has(k)) { if (!GENRES_PRODUCTION_SEULE.includes(l.genre)) manquants.push({ genre: l.genre, nom: l.nom }); }
    else if (GENRES_PRODUCTION_SEULE.includes(l.genre)) enTrop.push({ genre: l.genre, nom: l.nom });
    else if (c.get(k).h !== l.h) differents.push({ genre: l.genre, nom: l.nom });
  }
  for (const [k, l] of c) if (!p.has(k)) enTrop.push({ genre: l.genre, nom: l.nom });
  return { egales: !manquants.length && !enTrop.length && !differents.length, compares: p.size, manquants, enTrop, differents };
}

/**
 * Les migrations que la production a reçues et pas la copie, de la plus ancienne à la plus récente. PUR.
 * @param {Array<{fichier:string,le:string}>} production
 * @param {Array<{fichier:string,le:string}>} copie
 */
export function migrationsEnRetard(production, copie) {
  if (!Array.isArray(production) || !Array.isArray(copie)) throw new Error("journal illisible");
  const vues = new Set(copie.map((l) => l && l.fichier));
  return production.filter((l) => l && typeof l.fichier === "string" && !vues.has(l.fichier))
    .map((l) => ({ fichier: l.fichier, le: l.le })).sort((a, b) => Date.parse(a.le) - Date.parse(b.le));
}

/** Des écarts par genre, pour une phrase : « 3 fonctions, 1 table ». PUR. */
export const LIBELLES = Object.freeze({
  extension: ["extension", "extensions"], table: ["table", "tables"], colonne: ["colonne", "colonnes"], vue: ["vue", "vues"],
  fonction: ["fonction", "fonctions"], contrainte: ["contrainte", "contraintes"], index: ["index", "index"],
  declencheur: ["déclencheur", "déclencheurs"], regle: ["règle d'accès", "règles d'accès"], droit: ["droit", "droits"],
  diffusion: ["table diffusée", "tables diffusées"], seau: ["seau", "seaux"], tache: ["tâche planifiée", "tâches planifiées"],
  tache_externe: ["tâche qui appelle la production", "tâches qui appellent la production"], reglage: ["réglage d'accès", "réglages d'accès"],
});
export function compterParGenre(...listes) {
  const n = new Map();
  for (const l of listes.flat()) n.set(l.genre, (n.get(l.genre) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g, k]) => `${k} ${(LIBELLES[g] || [g, g])[k > 1 ? 1 : 0]}`).join(", ");
}
