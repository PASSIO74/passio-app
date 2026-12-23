#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// LES FONCTIONS SERVEUR PASSENT PAR LA COPIE DE TEST AVANT LA PRODUCTION (2026-12-23)
//
// CE QUI S'EST PASSÉ. La copie de test ne recevait une fonction qu'à la demande : elle servait encore le code
// du 18/11. `suppression-compte.spec.js`, le parcours « supprimer mon compte » joué à chaque PR, éprouvait
// donc une version vieille de cinq semaines, vert contre un code qui ne tournait plus nulle part ; et
// `paiements` et `commercial` n'y étaient pas du tout. Même défaut que la base (recalée le 22/12) : une copie
// que rien ne fait suivre finit par ne plus rien dire.
//
// CE QUE FAIT CE SCRIPT, à chaque push sur `main`, AVANT le job qui déploie en production :
//   ① il lit ce que la COPIE sert, et n'y envoie que ce qui est en retard (même sélection que la production) —
//      sauf une fonction à qui il manque un objet dans la base de la copie ;
//   ② il éprouve TOUT ce qu'elle sert alors : ce qui vient de partir ET ce qui y était déjà. Sans cela, un
//      refus s'effaçait en relançant le run : la copie sert déjà le code refusé, il n'est plus « en retard » ;
//   ③ il rend `refusees` : la production garde sa version de CES fonctions-là, et reçoit les autres.
//
// ⚠️ UN REFUS EXIGE UNE PREUVE CONTRE LE CODE : la fonction sert la version attendue et répond autre chose que
// son contrat (une porte ouverte, un CORS fermé…), ou la plateforme dit elle-même que ce code ne démarre pas
// (`BOOT_ERROR`, `WORKER_ERROR`). Trois constats de suite.
// ⚠️ UNE COPIE EN PANNE N'ARRÊTE RIEN (vécu la nuit du 22 au 23/12 : quatre heures de base muette). Pas de
// réponse, une erreur 5xx, un prérequis qui manque, un envoi refusé par la CLI, un accident d'ici : c'est dit
// sur la page du run, et la production part — elle a ses propres contrôles. Y compris pour une fonction refusée
// au passage d'avant : ce script n'a pas de mémoire, il ne juge que ce qui lui répond.
// À la demande (« Run workflow »), rien ne passe ici : c'est la sortie de secours.
//
//   node scripts/fonctions-copie-d-abord.mjs           # dans edge-functions.yml, job `copie`
//
// Sortie 0 : rien n'est refusé · 1 : une fonction l'est. Banc : tests/unit/fonctions-copie-d-abord.test.mjs.
// ═══════════════════════════════════════════════════════════════════════════
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { etablirSelection } from "./fonctions-a-deployer.mjs";
import { verifierMediaPrive } from "./fumee-private-media.mjs";

export const COPIE_REF = "fcksxofaelcdmmifnwjo";
export const COPIE_URL = `https://${COPIE_REF}.supabase.co`;
/** Les fonctions qui vérifient elles-mêmes leurs appelants — la même liste que le job de production. */
export const SANS_JWT = ["paiements", "private-media"];
/** Ce que la plateforme dit d'un code en cause (docs Supabase, « Edge Functions error codes ») : il ne démarre pas, ou s'arrête sur une erreur. */
export const CODE_EN_CAUSE = ["BOOT_ERROR", "WORKER_ERROR"];
const RACINE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SHA = /^[0-9a-f]{40}$/;
/** Une fonction neuve met quelques secondes à être servie partout : on la redemande avant de conclure. */
const ESSAIS = 8, PAUSE_MS = 5000, DELAI_REQUETE_MS = 8000;
/** Un contrat rompu, ou un silence, se constate trois fois de suite. */
const CONSTATS = 3;
/** Une copie qui traîne n'use pas la patience du job (20 min) : passé ce temps, on dit ce qui n'a pas été éprouvé. */
const BUDGET_MS = 10 * 60 * 1000, DELAI_ENVOI_MS = 2 * 60 * 1000;

/**
 * Ce que dit une fonction que la copie sert :
 *   "tient"  — la version attendue, et son contrat ;
 *   "casse"  — la version attendue, mais pas son contrat ; ou un code que la plateforme dit en cause ;
 *   "muette" — pas de réponse, une erreur du serveur, un quota (408, 429, 5xx) : on ne sait pas à qui est la faute ;
 *   "avant"  — une autre version (ou aucune révision lisible).
 * @param {{ revision: string, code?: string, vus: { quoi: string, statut: number, tenu: boolean }[] }} r
 * @param {string} attendue la révision que la copie doit servir
 */
export function lireReponse({ revision, code = "", vus }, attendue) {
  if (CODE_EN_CAUSE.includes(code)) return "casse";
  if (vus.some((v) => !v.statut || v.statut >= 500 || v.statut === 408 || v.statut === 429)) return "muette";
  if (revision !== attendue) return "avant";
  return vus.every((v) => v.tenu) ? "tient" : "casse";
}
const enClair = ({ code, vus }) => vus.map((v) => `${v.quoi} → ${v.statut || "sans réponse"}`).join(", ") + (code ? ` (${code})` : "");

/**
 * Le passage par la copie. Tout ce qui touche le monde est fourni ; la décision est ici.
 *   `lignes`     : la sélection (etablirSelection) faite sur ce que sert la copie ;
 *   `plan(noms)` : les prérequis lus sur la copie → { deployables, retenues, actif } ou `null` (illisible) ;
 *   `deployer(f)`: vrai si la CLI l'a acceptée ;
 *   `sonder(f, attendue, actif)` : ce que répond la fonction, au format de `lireReponse`.
 * Rend { refusees: [nom…], faits: [{ fonction, etat, detail }] }.
 */
export async function passerParLaCopie({ lignes, sha, plan, deployer, sonder, attendre, maintenant = Date.now, budget = BUDGET_MS }) {
  const faits = [];
  const noter = (fonction, etat, detail = "") => faits.push({ fonction, etat, detail });
  const fin = maintenant() + budget;
  const retard = lignes.filter((l) => l.etat === "a_deployer").map((l) => l.fonction);
  const servies = lignes.filter((l) => l.etat === "a_jour").map((l) => ({ f: l.fonction, attendue: l.revision, bon: "a_jour" }));
  const p = await plan(retard);
  if (!p) for (const f of retard) noter(f, "non_eprouvee", "la base de la copie ne répond pas");
  else {
    for (const f of p.retenues) noter(f, "non_eprouvee", "un objet de la base lui manque sur la copie");
    for (const f of p.deployables) {
      if (maintenant() >= fin) noter(f, "non_eprouvee", "la copie est trop lente");
      else if (await deployer(f)) servies.push({ f, attendue: sha, bon: "eprouvee" });
      else noter(f, "non_eprouvee", "la copie l'a refusée au déploiement");
    }
  }
  let silence = false;   // une fonction est restée muette : les suivantes n'ont plus qu'un essai pour prouver que la copie répond
  for (const { f, attendue, bon } of servies) {
    let r = null, etat = "", casses = 0, muettes = 0;
    for (let i = 0; i < ESSAIS && etat !== "tient" && casses < CONSTATS && muettes < (silence ? 1 : CONSTATS) && maintenant() < fin; i++) {
      if (i) await attendre(PAUSE_MS);
      r = await sonder(f, attendue, p ? p.actif : null);
      etat = lireReponse(r, attendue);
      casses = etat === "casse" ? casses + 1 : 0;
      muettes = etat === "muette" ? muettes + 1 : 0;
    }
    if (etat === "tient") { silence = false; noter(f, bon); }
    else if (casses >= CONSTATS) noter(f, "refusee", enClair(r));
    else if (etat === "muette") { silence = true; noter(f, "non_eprouvee", enClair(r)); }
    else if (etat === "avant") noter(f, "non_eprouvee", "la copie sert une autre version");
    else noter(f, "non_eprouvee", "la copie est trop lente");
  }
  return { refusees: faits.filter((x) => x.etat === "refusee").map((x) => x.fonction), faits };
}

// ── Le monde réel ───────────────────────────────────────────────────────────
async function demander(methode, fonction, { corps, entetes = {} } = {}) {
  try {
    const r = await fetch(`${COPIE_URL}/functions/v1/${fonction}`, { method: methode, redirect: "error", signal: AbortSignal.timeout(DELAI_REQUETE_MS), headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...entetes }, body: corps });
    const texte = await r.text().catch(() => "");
    // La plateforme nomme la panne dans un en-tête ; les plus anciennes réponses, dans le corps seulement.
    let code = String(r.headers.get("sb-error-code") || "").trim();
    if (!code && r.status >= 500) try { code = String(JSON.parse(texte).code || ""); } catch { /* pas une réponse de la plateforme */ }
    return { statut: r.status, revision: String(r.headers.get("x-passio-revision") || "").trim(), code };
  } catch { return { statut: 0, revision: "", code: "" }; }
}
async function sonderReel(f, attendue, actif) {
  const o = await demander("OPTIONS", f);
  if (f === "private-media") {
    // Le courtier des médias a son propre contrat (405 à OPTIONS, capacités publiques) : sa fumée le connaît.
    const vus = [{ quoi: "OPTIONS", statut: o.statut, tenu: true }];
    if (o.revision === attendue && o.statut < 500) {
      try { await verifierMediaPrive({ baseUrl: COPIE_URL, revision: attendue, actif }); } catch (e) { vus.push({ quoi: e.quoi || "capacités", statut: e.statut || 0, tenu: false }); }
    }
    return { revision: o.revision, code: o.code, vus };
  }
  const p = await demander("POST", f, { corps: "{}" });
  const vus = [{ quoi: "OPTIONS", statut: o.statut, tenu: o.statut === 200 }, { quoi: "POST sans jeton", statut: p.statut, tenu: p.statut === 401 }];
  const reponses = [o, p];
  if (f === "paiements") {
    // Stripe n'a pas de jeton PASSIO. Si la passerelle en exige un (déployée sans `--no-verify-jwt`), elle rend 401
    // avant la fonction : plus aucun paiement n'est confirmé. Une signature fausse prouve que la porte est là.
    const w = await demander("POST", f, { corps: "{}", entetes: { "Stripe-Signature": "t=1,v1=00" } });
    vus.push({ quoi: "message Stripe mal signé", statut: w.statut, tenu: w.statut === 400 });
    reponses.push(w);
  }
  return { revision: o.revision, code: reponses.map((x) => x.code).find((c) => CODE_EN_CAUSE.includes(c)) || "", vus };
}
/** Les prérequis, lus par l'outil de la production, en lecture seule, sur la copie. Ses annotations à lui se taisent : c'est ici qu'on conclut. */
function planReel(noms) {
  const sortie = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "copie-d-abord-")), "plan.txt");
  fs.writeFileSync(sortie, "");
  const env = { ...process.env, GITHUB_OUTPUT: sortie };
  delete env.GITHUB_ACTIONS; delete env.GITHUB_STEP_SUMMARY;
  const r = spawnSync(process.execPath, [path.join(RACINE, "scripts/verifier-prerequis-fonctions.mjs"), "--fonctions", noms.join(" "), "--projet", COPIE_REF, "--partiel"], { cwd: RACINE, env, stdio: ["ignore", "inherit", "inherit"] });
  const lu = Object.fromEntries(fs.readFileSync(sortie, "utf8").split("\n").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  if (r.status !== 0 || lu.plan !== "lu") return null;
  const liste = (x) => (x || "").split(" ").filter(Boolean);
  return { deployables: liste(lu.deployables), retenues: liste(lu.retenues), actif: lu.etat_medias_proteges_actif === "true" };
}
function deploiementReel(f) {
  console.log(`── sur la copie : ${f} ──`);
  return spawnSync("supabase", ["functions", "deploy", f, "--project-ref", COPIE_REF, "--yes", ...(SANS_JWT.includes(f) ? ["--no-verify-jwt"] : [])], { cwd: RACINE, stdio: ["ignore", "inherit", "inherit"], timeout: DELAI_ENVOI_MS }).status === 0;
}

const PHRASES = {
  eprouvee: ["✅", "envoyée sur la copie, éprouvée"], a_jour: ["✅", "déjà sur la copie, éprouvée"],
  refusee: ["❌", "NE TIENT PAS sur la copie — la production garde sa version"],
  non_eprouvee: ["⚠️", "pas éprouvée sur la copie ; la production n'attend pas"],
};
export function raconter({ refusees, faits }) {
  return {
    titre: refusees.length ? "La copie de test refuse : " + refusees.join(", ") : "La copie de test d'abord",
    lignes: faits.map(({ fonction, etat, detail }) => `${PHRASES[etat][0]} **${fonction}** : ${PHRASES[etat][1]}${detail ? " — " + detail : ""}`),
  };
}

async function principal() {
  const sha = process.env.GITHUB_SHA || "";
  if (!SHA.test(sha)) throw new Error("GITHUB_SHA absent : ce script tourne dans edge-functions.yml");
  const { lignes } = await etablirSelection({ mode: "etat", cible: COPIE_URL });
  for (const l of lignes) console.log(`  ${l.etat === "a_deployer" ? "🚀" : "⏭ "} ${l.fonction} — ${l.motif}`);
  // La révision servie est celle du bundle : écrite avant de déployer, comme pour la production.
  if (lignes.some((l) => l.etat === "a_deployer")) fs.writeFileSync(path.join(RACINE, "supabase/functions/_shared/revision.js"), `export const REVISION = "${sha}";\n`);
  const verdict = await passerParLaCopie({ lignes, sha, plan: planReel, deployer: deploiementReel, sonder: sonderReel, attendre: (ms) => new Promise((ok) => setTimeout(ok, ms)) });
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `refusees=${verdict.refusees.join(" ")}\n`);
  const r = raconter(verdict);
  console.log(`\n── ${r.titre} ──\n${r.lignes.join("\n")}`);
  for (const f of verdict.faits) {
    if (f.etat === "refusee") console.log(`::error title=La copie refuse — ${f.fonction}::${f.fonction} : ${f.detail}. La production garde sa version.`);
    else if (f.etat === "non_eprouvee") console.log(`::warning title=Copie de test — ${f.fonction}::${f.fonction} : ${f.detail}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${r.titre}\n\n${r.lignes.map((l) => "- " + l).join("\n")}\n\n`);
  process.exitCode = verdict.refusees.length ? 1 : 0;
}
// Lancé par son chemin RÉEL (voir fonctions-a-deployer.mjs) : à travers un lien, il agit quand même.
const lanceEnDirect = () => { try { return fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (lanceEnDirect()) {
  // Un accident d'ICI n'est pas un défaut du nouveau code : il se voit, il n'arrête pas la production.
  try { await principal(); } catch (e) {
    const motif = String((e && e.message) || e).replace(/[\r\n]+/g, " ").slice(0, 300);
    console.log(`::warning title=Copie de test::le passage par la copie n'a pas pu se faire : ${motif}`);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## La copie de test d'abord\n\n- ⚠️ le passage par la copie n'a pas pu se faire : ${motif}\n\n`);
  }
}
