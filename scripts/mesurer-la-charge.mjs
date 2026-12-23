#!/usr/bin/env node
// MESURER LA CHARGE, D'UN DOUBLE-CLIC (2026-12-23) — combien de personnes à la fois l'app tient-elle ?
//
// Enchaîne ce qu'une mesure exige et qu'on oublie : attendre que la CI libère la copie de test, un prévol à deux
// comptes, puis les paliers 25, 50, 100 et 200 (`charge-realiste.mjs`, qui arrête au premier palier dégradé et
// efface ses comptes). Pendant la mesure, il note chaque minute si la CI est revenue sur la copie : une lenteur
// de ce moment-là ne s'attribue à rien. La campagne du 22/12 (p95 de 2,27 s à 25 comptes, contre 0,33 s le
// 20/11) avait ce défaut : 33 requêtes lentes groupées en trente secondes, et personne pour dire qui d'autre
// se servait de la copie.
//
//   node scripts/mesurer-la-charge.mjs --dossier <où écrire> [--paliers 25,50,100,200]
//
// ⚠️ La copie SEULEMENT (`charge-realiste.mjs` refuse toute autre cible), et depuis un poste, jamais en CI.
// Il écrit `charge-<date>.json` (le rapport brut : à garder chez soi) et `charge-<date>.txt` (le bilan lisible).
// Banc : tests/unit/mesurer-la-charge.test.mjs. Lanceur : scripts/Mesurer-la-charge.cmd.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { attendreCi, ciSurLaCopie } from "./recaler-copie-test.mjs";
import { STAGING_REF } from "./lib/charge-realiste.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MOTIFS = {
  P95_HTTP_SUP_1000_MS: "les réponses dépassent une seconde", P95_PARCOURS_SUP_1000_MS: "un geste complet dépasse une seconde",
  P95_MESSAGES_SUP_2000_MS: "les messages mettent plus de deux secondes", P95_PUBLICATIONS_SUP_2000_MS: "les publications mettent plus de deux secondes",
  ERREURS_HTTP_SUP_1_PCT: "plus d'une réponse sur cent en erreur", ERREURS_PARCOURS_SUP_1_PCT: "plus d'un geste sur cent en erreur",
  CONNEXIONS_INCOMPLETES: "des connexions n'ont pas abouti", DUREE_MESURE_INVALIDE: "l'ordinateur a ralenti ou s'est endormi",
};
const secondes = (ms) => (ms / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " s";

/** Le bilan en français. `partages` : les minutes où la CI se servait aussi de la copie, par palier. */
export function bilan(rapport, partages = {}) {
  const l = [`Mesure de charge du ${rapport.date.slice(0, 16).replace("T", " à ")} (UTC), sur la copie de test`, ""];
  let tenu = 0;
  for (const p of rapport.paliers || []) {
    const ok = p.verdict && p.verdict.ok, dit = partages[p.taille] ? " — la CI s'en servait aussi : à refaire" : "";
    if (ok) tenu = p.taille;
    l.push(`${String(p.taille).padStart(4)} personnes : ${ok ? "tient" : "NE TIENT PLUS"}${dit}`);
    l.push(`       95 % des réponses en moins de ${secondes(p.http.p95Ms)} (la moitié : ${secondes(p.http.p50Ms)}), ${p.http.erreurs} erreur(s) sur ${p.http.tentatives}`);
    if (!ok) l.push(`       ce qui a lâché : ${((p.verdict && p.verdict.motifs) || ["non précisé"]).map((m) => MOTIFS[m] || m).join(", ")}`);
  }
  if (!(rapport.paliers || []).length) l.push("Aucun palier mesuré.");
  l.push("", rapport.erreur ? `Arrêtée avant la fin : ${rapport.erreur}` : tenu ? `Tenu sans faiblir : ${tenu} personnes à la fois.` : "Aucun palier tenu.");
  l.push(rapport.nettoyage && rapport.nettoyage.ok ? "La copie a été rendue propre." : "⚠️ La copie n'a pas été entièrement nettoyée : garder le fichier .manifest.json.");
  return l.join("\n") + "\n";
}

/** Les paliers pendant lesquels la CI se servait aussi de la copie. `vues` : [{ quand (ms), occupee }]. */
export function paliersPartages(rapport, vues) {
  const out = {}, phases = (rapport.phases || []).map((p) => ({ ...p, t: Date.parse(p.date) }));
  phases.forEach((p, i) => {
    if (p.phase !== "mesure") return;
    const fin = phases[i + 1] ? phases[i + 1].t : Infinity;
    // La vue d'avant et celle d'après encadrent la mesure : une CI arrivée entre deux regards compte.
    const avant = [...vues].reverse().find((v) => v.quand <= p.t), apres = vues.find((v) => v.quand >= fin);
    if ([avant, apres, ...vues.filter((v) => v.quand >= p.t && v.quand <= fin)].some((v) => v && v.occupee)) out[p.palier] = true;
  });
  return out;
}

function lancer(args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(ICI, "charge-realiste.mjs"), "--projet", STAGING_REF, ...args], { stdio: "inherit" });
    p.on("error", () => ok(1)); p.on("exit", (c) => ok(c === null ? 1 : c));
  });
}

async function principal(args) {
  const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const dossier = val("--dossier");
  if (!dossier) throw new Error("--dossier <où écrire> est obligatoire");
  fs.mkdirSync(dossier, { recursive: true });
  const nom = path.join(dossier, "charge-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-"));
  console.log("① La copie de test est-elle libre ?");
  await attendreCi(console.log);
  console.log("② Essai à deux comptes (trois minutes environ)");
  if (await lancer(["--prevol", "--executer", "--sortie", nom + "-essai.json"])) throw new Error("l'essai à deux comptes n'est pas passé : rien de plus n'est lancé");
  console.log("③ Les paliers (quarante minutes environ). Laisse l'ordinateur allumé.");
  const vues = [], regarder = () => { try { vues.push({ quand: Date.now(), occupee: ciSurLaCopie() }); } catch { /* `gh` muet : on ne sait pas */ } };
  regarder();
  const veilleur = setInterval(regarder, 60000);
  const code = await lancer(["--paliers", val("--paliers", "25,50,100,200"), "--pages", "20", "--duree", "90", "--executer", "--sortie", nom + ".json"]);
  clearInterval(veilleur); regarder();
  const rapport = JSON.parse(fs.readFileSync(nom + ".json", "utf8"));
  const texte = bilan(rapport, paliersPartages(rapport, vues));
  fs.writeFileSync(nom + ".txt", texte);
  console.log("\n" + texte + `\nBilan écrit : ${nom}.txt`);
  return code;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Un palier qui lâche n'est pas un échec de la mesure : c'est son résultat.
  try { await principal(process.argv.slice(2)); } catch (e) { console.error("\n❌ " + e.message); process.exitCode = 1; }
}
