#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// COMPARER LA COPIE DE TEST À LA PRODUCTION — lecture seule des deux côtés
//
//   node scripts/parite-copie-test.mjs            → le verdict, puis chaque écart par son nom
//   node scripts/parite-copie-test.mjs --json     → les mêmes, en JSON
//   jeton : SUPABASE_ACCESS_TOKEN, sinon celui de `supabase login` sur ce poste
//   codes de sortie : 0 = même structure, 3 = écarts, 2 = une des deux bases n'a pas pu être lue.
//
// Deux SELECT de catalogue par projet (`lireSql` refuse toute autre forme) : rien
// n'est écrit, aucune ligne d'un membre n'est lue. Pour remettre la copie à
// niveau : `scripts/recaler-copie-test.mjs` (docs/STAGING.md).
// ═══════════════════════════════════════════════════════════════════════════
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { lireSql } from "./veille-production.mjs";
import { mesurerParite, rapportParite } from "./lib/parite-schema.mjs";

function jeton() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  const p = join(homedir(), ".supabase", "access-token");
  return existsSync(p) ? readFileSync(p, "utf8").trim() : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const acces = jeton();
  if (!acces) { console.error("❌ aucun jeton : `supabase login` sur ce poste, ou SUPABASE_ACCESS_TOKEN."); process.exit(2); }
  mesurerParite((ref, sql) => lireSql({ SUPABASE_ACCESS_TOKEN: acces, SUPABASE_PROJECT_REF: ref }, sql)).then((m) => {
    console.log(process.argv.includes("--json") ? JSON.stringify(m) : rapportParite(m));
    process.exitCode = m.egales ? 0 : 3;
  }).catch((e) => { console.error("❌ comparaison impossible : " + String((e && e.message) || e).slice(0, 200)); process.exitCode = 2; });
}
