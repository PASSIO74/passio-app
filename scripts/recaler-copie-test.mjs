#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// REMETTRE LA COPIE DE TEST AU NIVEAU DE LA PRODUCTION (2026-12-22)
//
//   node scripts/recaler-copie-test.mjs               → montre ce qui serait fait, n'envoie rien
//   node scripts/recaler-copie-test.mjs --appliquer   → le fait, puis recompare
//     --attendre-ci        patiente tant que la CI joue ses suites sur la copie (`gh`)
//     --ecraser-essai      retire aussi une migration essayée sur la seule copie depuis moins de trois jours
//     --rapport <fichier>  écrit aussi le compte rendu dans ce fichier
//   codes de sortie : 0 = même structure, 3 = il reste des écarts, 2 = refus ou panne (rien n'a changé).
//
// LA PRODUCTION N'EST QUE LUE : sa structure (catalogue, `SQL_DEFINITIONS`) et le
// journal de ses migrations. LA COPIE EST LA SEULE CIBLE, et ce n'est pas une
// option : `COPIE_REF` est écrit en dur, aucun argument ne la change. Trois
// gardes avant d'envoyer : la référence n'est pas celle de la production, le
// projet qui la porte s'appelle bien « staging » chez Supabase, et la première
// instruction de la transaction refuse une base qui porte la veille du pilotage.
//
// ⚠️ LA COPIE SERT AUSSI À ESSAYER une migration avant la production (22/12 : la
// première remise à niveau a retiré à moitié un chantier que son journal nommait,
// et que personne n'avait lu). Tout ce que son journal porte et pas celui de la
// production est donc NOMMÉ ; reçu depuis moins de trois jours, c'est peut-être le
// travail en cours d'une autre session : l'outil refuse, sauf `--ecraser-essai`.
//
// CE QUI PART est UNE transaction qui ne touche que les écarts
// (`scripts/lib/recalage-schema.mjs`) : tout passe, ou rien. Les comptes et les
// lignes de la copie restent. Ce qui est retiré ou remplacé est d'abord écrit
// dans `.passio/tmp/recalage/<date>/avant.sql`, sur ce poste.
//
// ⚠️ PAS D'ATTESTATION ICI, et c'est voulu : la barrière des migrations exige que
// le contenu envoyé soit celui qui a été relu ; ici le contenu EST ce que la
// production porte déjà, relu dans son catalogue — la voie du 14/09, du 21/10 et
// du 07/11 (`schema-executable.js`). Une migration NEUVE passe toujours par
// `appliquer-migration.mjs`, sur la copie d'abord.
// ⚠️ UN POSTE, JAMAIS LA CI (ADR-012, canal ③) : c'est du DDL.
// ═══════════════════════════════════════════════════════════════════════════
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COPIE_REF, PRODUCTION_REF, SQL_DEFINITIONS, SQL_JOURNAL, annoter, comparerStructures, compterParGenre, estRecente, migrationsEnRetard, rapportParite } from "./lib/parite-schema.mjs";
import { archiveAvant, planifierRecalage, sqlEssaisRetires, sqlJournalRecale, transaction } from "./lib/recalage-schema.mjs";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.supabase.com/v1/projects";
const DEPOT = "PASSIO74/passio-app";
const JOB_COPIE = "Suites production";

export class Refus extends Error {}

/** Le jeton personnel de la CLI — jamais `service_role`, qui ne parle pas à l'API de gestion. */
export function lireJeton(env = process.env, dossier = homedir()) {
  const p = join(dossier, ".supabase", "access-token");
  const jeton = (env.SUPABASE_ACCESS_TOKEN || (existsSync(p) ? readFileSync(p, "utf8") : "")).trim();
  if (!jeton) throw new Refus("aucun jeton Supabase sur ce poste : lance `supabase login`, puis recommence.");
  if (!/^sbp_/.test(jeton)) throw new Refus("le jeton trouvé n'est pas un jeton personnel Supabase (`sbp_…`).");
  return jeton;
}

/** Les trois seuls gestes réseau de l'outil : lire un projet, nommer un projet, écrire SUR LA COPIE. */
export function canal(jeton, { fetchFn = globalThis.fetch } = {}) {
  const demander = async (chemin, corps) => {
    const r = await fetchFn(`${API}/${chemin}`, { method: corps ? "POST" : "GET", headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
    const t = await r.text();
    if (!r.ok) throw Object.assign(new Error(`l'API Supabase a répondu ${r.status} : ${t.slice(0, 500)}`), { statut: r.status });
    try { return JSON.parse(t); } catch (e) { throw new Error("réponse illisible de l'API Supabase"); }
  };
  return {
    lire: (ref, sql) => {
      if (!/^with ns as|^select fichier, /.test(sql)) throw new Refus("lecture inattendue");
      return demander(`${ref}/database/query`, { query: sql, read_only: true });
    },
    nommer: async (ref) => String((await demander(ref)).name || ""),
    ecrireSurLaCopie: (sql) => demander(`${COPIE_REF}/database/query`, { query: sql }),
  };
}

export async function verifierCible(c) {
  if (!COPIE_REF || COPIE_REF === PRODUCTION_REF) throw new Refus("la cible est la production : rien n'est envoyé.");
  const nom = await c.nommer(COPIE_REF);
  if (!/staging/i.test(nom)) throw new Refus(`le projet visé s'appelle « ${nom} », pas « staging » : rien n'est envoyé.`);
  return nom;
}

/**
 * La CI joue-t-elle ses suites à comptes réels sur la copie ? Changer la structure
 * sous leurs pieds les ferait rougir. `gh` absent ou muet : on ne sait pas, on le dit.
 */
export function ciSurLaCopie(gh = (a) => execFileSync("gh", a, { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] })) {
  const runs = JSON.parse(gh(["api", `repos/${DEPOT}/actions/runs?status=in_progress&per_page=30`])).workflow_runs || [];
  return runs.some((r) => (JSON.parse(gh(["api", `repos/${DEPOT}/actions/runs/${r.id}/jobs?per_page=60`])).jobs || [])
    .some((j) => j.status === "in_progress" && String(j.name).startsWith(JOB_COPIE)));
}
/** Rend `true` s'il a fallu attendre : ce qui a été lu avant est alors à relire. */
export async function attendreCi(dire, { occupee = ciSurLaCopie, pause = 20000, essais = 135 } = {}) {
  for (let i = 0; i < essais; i++) {
    let o;
    try { o = occupee(); } catch (e) { dire("… état de la CI non lu (`gh`) : je continue."); return i > 0; }
    if (!o) return i > 0;
    if (i === 0) dire("… la CI teste sur la copie en ce moment : j'attends qu'elle ait fini (45 min au plus).");
    await new Promise((r) => setTimeout(r, pause));
  }
  throw new Refus("la CI occupe toujours la copie : relance plus tard.");
}

export async function recaler(options) {
  const { appliquer = false, attendre = false, ecraserEssai = false, c, dossier, dire = () => {}, attendreCiFn = attendreCi, now = Date.now() } = options;
  if (appliquer) dire(`Cible : « ${await verifierCible(c)} » (${COPIE_REF}). La production n'est que lue.`);
  const lireTout = async () => [await c.lire(PRODUCTION_REF, SQL_DEFINITIONS), await c.lire(COPIE_REF, SQL_DEFINITIONS)];
  const journaux = [await c.lire(PRODUCTION_REF, SQL_JOURNAL), await c.lire(COPIE_REF, SQL_JOURNAL)];
  const retard = await annoter(migrationsEnRetard(...journaux), async (fichier) => readFileSync(join(RACINE, fichier), "utf8"));
  const essais = migrationsEnRetard(...journaux.reverse());
  const [production, copie] = await lireTout();
  const plan = planifierRecalage(production, copie);
  const { ecarts } = plan;
  dire(`Éléments comparés : ${ecarts.compares}.`);
  if (ecarts.egales && !retard.length && !essais.length) { dire("✅ déjà au même niveau : rien à faire."); return { code: 0, ecarts }; }
  for (const [titre, liste] of [["manque", ecarts.manquants], ["différent", ecarts.differents], ["en trop", ecarts.enTrop]]) if (liste.length) dire(`  ${titre} : ${compterParGenre(liste)}`);
  dire(`  migrations à inscrire à son journal : ${retard.length} (leur structure ; leurs données ne sont pas rejouées)`);
  const lignes = retard.filter((l) => l.structure === false);
  if (lignes.length) dire(`  dont ${lignes.length} de données seules : ${lignes.map((l) => l.fichier).join(", ")}`);
  if (essais.length) dire(`  essais retirés, que la seule copie avait reçus : ${essais.length}\n` + essais.map((e) => `    ${String(e.le).slice(0, 10)}  ${e.fichier}`).join("\n"));
  const sql = transaction([...plan.instructions, ...sqlJournalRecale(retard, { cible: COPIE_REF }), ...sqlEssaisRetires(essais)]);
  mkdirSync(dossier, { recursive: true });
  writeFileSync(join(dossier, "plan.sql"), sql, "utf8");
  writeFileSync(join(dossier, "avant.sql"), "-- Ce que la remise à niveau a retiré ou remplacé sur la copie de test. Gardé pour mémoire.\n\n" + archiveAvant(plan.retires), "utf8");
  dire(`Écrit dans ${dossier} : plan.sql (${plan.instructions.length} instructions) et avant.sql.`);
  if (!appliquer) { dire("Rien n'a été envoyé (ajoute --appliquer)."); return { code: 3, ecarts, sql }; }
  const enCours = essais.filter((e) => estRecente(e, now));
  if (enCours.length && !ecraserEssai) throw new Refus(`un essai est en cours sur la copie (${enCours.map((e) => e.fichier).join(", ")}) : sans doute le travail d'une autre session. Attends qu'elle ait fini, ou ajoute --ecraser-essai.`);
  // Attendre peut durer : pendant ce temps, l'une des deux bases a pu recevoir une migration. On repart de zéro.
  if (attendre && await attendreCiFn(dire)) { dire("La CI a fini. Je relis les deux bases."); return recaler({ ...options, attendre: false }); }
  // Un refus de l'API (4xx) est un refus de la base : tout a été annulé. Une réponse perdue ne dit rien de tel.
  try { await c.ecrireSurLaCopie(sql); } catch (e) { throw Object.assign(e, { incertain: !(e.statut >= 400 && e.statut < 500 && e.statut !== 408) }); }
  dire("Transaction validée. Je relis les deux bases…");
  const apres = comparerStructures(...(await lireTout()));
  dire(rapportParite({ ...apres, retard: [], avance: [] }));
  return { code: apres.egales ? 0 : 3, ecarts: apres, sql };
}

/** Lancé directement ? Chemins réels (Node résout les liens du script principal), en minuscules (Windows ne les distingue pas). */
function lanceIci() { try { return realpathSync(fileURLToPath(import.meta.url)).toLowerCase() === realpathSync(process.argv[1]).toLowerCase(); } catch (e) { return false; } }
if (lanceIci()) {
  const args = process.argv.slice(2), lignes = [];
  const iRapport = args.indexOf("--rapport");
  const rapport = iRapport >= 0 ? args[iRapport + 1] : null;
  const dire = (x) => { lignes.push(x); console.log(x); };
  let code = 2;
  try {
    if (process.env.GITHUB_ACTIONS) throw new Refus("jamais depuis la CI (ADR-012, canal ③) : cet outil s'exécute sur un poste.");
    const inconnus = args.filter((a, i) => !["--appliquer", "--attendre-ci", "--ecraser-essai", "--rapport"].includes(a) && !(iRapport >= 0 && i === iRapport + 1));
    if (inconnus.length) throw new Refus(`argument inconnu : ${inconnus.join(" ")} (la cible ne se choisit pas).`);
    const date = new Date().toISOString();
    dire(`Remise à niveau de la copie de test — ${date}`);
    code = (await recaler({ appliquer: args.includes("--appliquer"), attendre: args.includes("--attendre-ci"), ecraserEssai: args.includes("--ecraser-essai"), c: canal(lireJeton()),
      // À côté du compte rendu : l'outil lui-même peut vivre dans un dossier qu'on efface (Remettre-copie-de-test.ps1).
      dossier: join(rapport ? dirname(resolve(rapport)) : join(RACINE, ".passio", "tmp"), "recalage", date.slice(0, 19).replace(/[:T]/g, "-")), dire })).code;
  } catch (e) {
    dire(`❌ ${e instanceof Refus ? "refusé" : "échec"} : ${String((e && e.message) || e).slice(0, 700)}`);
    dire(e && e.incertain ? "Réponse perdue : la copie a peut-être été changée. Relance : l'outil relit les deux bases et ne refait que ce qui manque." : "Rien n'a été changé sur la copie si la transaction n'est pas dite « validée » plus haut.");
  }
  dire(`Code de sortie : ${code}`);
  if (rapport) { try { mkdirSync(dirname(resolve(rapport)), { recursive: true }); writeFileSync(resolve(rapport), lignes.join("\n") + "\n", "utf8"); } catch (e) { console.error("rapport non écrit : " + e.message); } }
  process.exitCode = code;
}
