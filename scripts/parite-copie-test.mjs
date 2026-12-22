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
// niveau : docs/STAGING.md.
// ═══════════════════════════════════════════════════════════════════════════
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { lireSql } from "./veille-production.mjs";
import { COPIE_REF, PRODUCTION_REF, SQL_JOURNAL, SQL_STRUCTURE, comparerStructures, compterParGenre, migrationsEnRetard } from "./lib/parite-schema.mjs";

function jeton() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  const p = join(homedir(), ".supabase", "access-token");
  return existsSync(p) ? readFileSync(p, "utf8").trim() : null;
}

export async function mesurerParite(acces, { lire = lireSql } = {}) {
  const de = (ref) => ({ SUPABASE_ACCESS_TOKEN: acces, SUPABASE_PROJECT_REF: ref });
  const ecarts = comparerStructures(await lire(de(PRODUCTION_REF), SQL_STRUCTURE), await lire(de(COPIE_REF), SQL_STRUCTURE));
  // Le journal ne sert qu'à dire DEPUIS QUAND : son échec ne retire rien à la comparaison.
  let retard = null;
  try { retard = migrationsEnRetard(await lire(de(PRODUCTION_REF), SQL_JOURNAL), await lire(de(COPIE_REF), SQL_JOURNAL)); } catch (e) { retard = null; }
  return { ...ecarts, retard };
}

const estPrincipal = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (estPrincipal) {
  const acces = jeton();
  if (!acces) { console.error("❌ aucun jeton : `supabase login` sur ce poste, ou SUPABASE_ACCESS_TOKEN."); process.exit(2); }
  mesurerParite(acces).then((m) => {
    if (process.argv.includes("--json")) console.log(JSON.stringify(m));
    else if (m.egales) console.log(`✅ même structure : ${m.compares} éléments comparés, aucun écart.`);
    else {
      console.log(`❌ la copie de test s'écarte de la production (${m.compares} éléments comparés)`);
      for (const [titre, liste] of [["manque à la copie", m.manquants], ["différent", m.differents], ["en trop sur la copie", m.enTrop]]) {
        if (!liste.length) continue;
        console.log(`\n${titre} : ${compterParGenre(liste)}`);
        for (const l of liste) console.log(`  ${l.genre}  ${l.nom}`);
      }
    }
    if (!process.argv.includes("--json") && m.retard) {
      console.log(`\nmigrations reçues par la production et pas par la copie (journal) : ${m.retard.length}`);
      for (const r of m.retard) console.log(`  ${String(r.le).slice(0, 10)}  ${r.fichier}`);
    } else if (!process.argv.includes("--json")) console.log("\njournal des migrations : non lu");
    process.exitCode = m.egales ? 0 : 3;
  }).catch((e) => { console.error("❌ comparaison impossible : " + String((e && e.message) || e).slice(0, 200)); process.exitCode = 2; });
}
