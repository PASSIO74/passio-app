// TEMPORAIRE : pourquoi la copie de test ne répond plus depuis 13 h 08 UTC le 23/12. Lecture seule, copie seule.
// Journaux publics : des noms de tâches et de tables déjà dans le dépôt, des durées, des comptes. Aucune ligne, aucun message.
const REF = "fcksxofaelcdmmifnwjo", J = process.env.SUPABASE_ACCESS_TOKEN;
const api = (chemin, init = {}) => fetch("https://api.supabase.com/v1/projects/" + REF + chemin, { ...init, headers: { Authorization: "Bearer " + J, "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000) });
const lire = async (query) => { const t0 = Date.now(), r = await api("/database/query", { method: "POST", body: JSON.stringify({ query, read_only: true }) }); const t = await r.text(); if (!r.ok) throw new Error("HTTP " + r.status + " après " + (Date.now() - t0) + " ms"); return [JSON.parse(t), Date.now() - t0]; };
// La taille de machine choisie, copie et production : le nom de la formule, rien d'autre. Lecture seule.
console.log("\n== taille des machines");
for (const [nom, ref] of [["copie", REF], ["production", "njkiyoklssvefstljemx"]]) {
  try {
    const r = await fetch("https://api.supabase.com/v1/projects/" + ref + "/billing/addons", { headers: { Authorization: "Bearer " + J }, signal: AbortSignal.timeout(30000) });
    const j = await r.json(), dit = (v) => v && [v.id, v.name, v.price && (v.price.description || v.price.amount), v.meta && (v.meta.memory_gb ?? v.meta.memory)].filter((x) => x !== undefined && x !== null).join(" | ");
    const choisis = (j.selected_addons || []).filter((x) => x.type === "compute_instance").map((x) => dit(x.variant));
    console.log(`  ${nom} : HTTP ${r.status} · choisie : ${choisis.join(", ") || "aucune option (la machine d'origine)"}`);
    if (nom === "copie") for (const d of (j.available_addons || []).filter((x) => x.type === "compute_instance")) for (const v of (d.variants || []).slice(0, 4)) console.log("    proposée : " + dit(v));
  } catch (e) { console.log(`  ${nom} : illisible (${e.name})`); }
}
console.log("\n== santé dite par Supabase"); try { const h = await api("/health?services=db&services=auth&services=rest&services=realtime"); for (const s of await h.json()) console.log(`  ${s.name} : ${s.status}`); } catch (e) { console.log("  illisible " + e.name); }
const Q = {
  "serveur": "select to_char(pg_postmaster_start_time() at time zone 'UTC', 'MM-DD HH24:MI') as demarre, to_char(now() at time zone 'UTC', 'MM-DD HH24:MI') as maintenant, current_setting('shared_buffers') as tampons, pg_size_pretty(pg_database_size(current_database())) as base, (select count(*) from pg_stat_activity) as sessions",
  "réglages de mémoire": "select string_agg(name || '=' || setting || coalesce(unit, ''), ' | ' order by name) as reglages from pg_settings where name in ('shared_buffers','effective_cache_size','maintenance_work_mem','work_mem','max_connections','max_worker_processes','max_parallel_workers','max_parallel_workers_per_gather','max_parallel_maintenance_workers','max_wal_size','wal_buffers','autovacuum_max_workers','max_slot_wal_keep_size','max_wal_senders','max_replication_slots','logical_decoding_work_mem')",
  "sessions": "select backend_type, coalesce(usename, '-') as role, coalesce(state, '-') as etat, coalesce(wait_event_type || ':' || wait_event, 'calcule') as attend, count(*) as n, round(max(extract(epoch from now() - query_start))) as plus_vieille_s from pg_stat_activity where pid <> pg_backend_pid() group by 1, 2, 3, 4 order by 6 desc nulls last limit 30",
  "requêtes en cours depuis plus de 2 s": "select backend_type, coalesce(usename, '-') as role, round(extract(epoch from now() - query_start)) as s, coalesce(wait_event_type || ':' || wait_event, 'calcule') as attend, left(regexp_replace(query, '\\s+', ' ', 'g'), 110) as requete from pg_stat_activity where state = 'active' and pid <> pg_backend_pid() and now() - query_start > interval '2 seconds' order by 3 desc limit 15",
  "tâches planifiées depuis 5 h UTC, par demi-heure": "select to_char(to_timestamp(floor(extract(epoch from start_time) / 1800) * 1800) at time zone 'UTC', 'HH24:MI') as heure, count(*) as passages, count(*) filter (where status <> 'succeeded') as echecs, round(max(extract(epoch from end_time - start_time))::numeric, 1) as pire_s from cron.job_run_details where start_time > '2026-12-23 05:00+00' group by 1 order by 1",
  "nettoyages en cours": "select count(*) as n, max(phase) as phase from pg_stat_progress_vacuum",
  "tables les plus parcourues": "select n.nspname || '.' || c.relname as table_, pg_size_pretty(pg_total_relation_size(c.oid)) as taille, s.n_live_tup as lignes, s.n_dead_tup as mortes, s.seq_scan as parcours_entiers, s.seq_tup_read as lignes_lues from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_stat_all_tables s on s.relid = c.oid where c.relkind = 'r' order by s.seq_tup_read desc nulls last limit 8",
  "décodage logique": "select slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn)) as retard from pg_replication_slots",
};
for (const [quoi, q] of Object.entries(Q)) { console.log("\n== " + quoi); try { const [l, ms] = await lire(q); for (const x of l) console.log("  " + Object.entries(x).map(([k, v]) => `${k}=${v}`).join(" | ")); console.log("  (" + ms + " ms)"); } catch (e) { console.log("  illisible : " + (e.message || e.name)); } }
// Mémoire, échange, processeur, disque : les compteurs de la machine, deux fois à 20 s d'écart. La clé n'est jamais imprimée.
console.log("\n== machine");
try {
  const cles = await (await api("/api-keys?reveal=true")).json();
  const cle = (cles.find((c) => c.name === "service_role") || {}).api_key;
  const lireM = async () => { const r = await fetch(`https://${REF}.supabase.co/customer/v1/privileged/metrics`, { headers: { Authorization: "Basic " + Buffer.from("service_role:" + cle).toString("base64") }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error("HTTP " + r.status); const t = await r.text(); const m = {}; for (const l of t.split("\n")) { const x = /^(node_(?:memory_(?:MemTotal|MemAvailable|SwapTotal|SwapFree)_bytes|vmstat_(?:pswpin|pswpout|pgmajfault)|load1|load5|cpu_seconds_total|disk_(?:read_bytes|written_bytes|io_time_seconds)_total))(\{[^}]*\})?\s+([0-9.e+-]+)/.exec(l); if (x) { const mode = /mode="(\w+)"/.exec(x[2] || ""), dev = /device="(\w+)"/.exec(x[2] || ""); const k = x[1].replace("node_", "") + (mode ? ":" + mode[1] : "") + (dev ? ":" + dev[1] : ""); m[k] = (m[k] || 0) + Number(x[3]); } } return m; };
  const a = await lireM(), t0 = Date.now(); await new Promise((ok) => setTimeout(ok, 20000)); const b = await lireM(), dt = (Date.now() - t0) / 1000;
  const Mo = (x) => Math.round(x / 1048576) + " Mo";
  console.log(`  mémoire : ${Mo(b.memory_MemAvailable_bytes)} libres sur ${Mo(b.memory_MemTotal_bytes)} ; échange : ${Mo(b.memory_SwapTotal_bytes - b.memory_SwapFree_bytes)} utilisés sur ${Mo(b.memory_SwapTotal_bytes)}`);
  console.log(`  charge : ${b.load1} (1 min), ${b.load5} (5 min) ; fautes majeures : ${Math.round((b.vmstat_pgmajfault - a.vmstat_pgmajfault) / dt)}/s ; échange lu ${Math.round((b.vmstat_pswpin - a.vmstat_pswpin) / dt)}/s, écrit ${Math.round((b.vmstat_pswpout - a.vmstat_pswpout) / dt)}/s`);
  const cpu = Object.keys(b).filter((k) => k.startsWith("cpu_seconds_total:")), tot = cpu.reduce((s, k) => s + b[k] - a[k], 0);
  console.log("  processeur : " + cpu.map((k) => k.split(":")[1] + " " + Math.round(100 * (b[k] - a[k]) / tot) + " %").join(", "));
  for (const k of Object.keys(b).filter((k) => k.startsWith("disk_"))) console.log("  " + k + " : " + (k.includes("bytes") ? Mo((b[k] - a[k]) / dt) + "/s" : Math.round(100 * (b[k] - a[k]) / dt) + " %"));
} catch (e) { console.log("  illisible : " + (e.message || e.name)); }
