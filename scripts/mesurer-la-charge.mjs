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
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { STAGING_REF } from "./lib/charge-realiste.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MOTIFS = {
  P95_HTTP_SUP_1000_MS: "les réponses dépassent une seconde", P95_PARCOURS_SUP_1000_MS: "un geste complet dépasse une seconde",
  P95_MESSAGES_SUP_2000_MS: "les messages mettent plus de deux secondes", P95_PUBLICATIONS_SUP_2000_MS: "les publications mettent plus de deux secondes",
  ERREURS_HTTP_SUP_1_PCT: "plus d'une réponse sur cent en erreur", ERREURS_PARCOURS_SUP_1_PCT: "plus d'un geste sur cent en erreur",
  CONNEXIONS_INCOMPLETES: "des connexions n'ont pas abouti", DUREE_MESURE_INVALIDE: "l'ordinateur a ralenti ou s'est endormi",
};
const secondes = (ms) => (ms / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " s";

// Les deux jobs du groupe passio-e2e-prod accèdent à la copie. Le recalage peut
// continuer sans gh. Ici, au contraire, l'absence de réponse interdit de conclure.
const JOBS_COPIE = new Map([
  [".github/workflows/deploy.yml", "Suites production"],
  [".github/workflows/sentinelle-distante.yml", "Santé distante PASSIO"],
]);
const MINUTE = 60_000, MARGE_SONDE = 15_000;

const lireGithub = route => execFileSync("gh", ["api", route], {
  encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26,
});

/** true = CI présente ou attendue, false = aucune détectée, null = observation impossible. */
export function sonderCi(lire = lireGithub) {
  function liste(route, champ) {
    const r = JSON.parse(lire("repos/PASSIO74/passio-app/actions/runs" + route));
    // Un résultat tronqué ou de forme inattendue ne prouve pas l'absence de concurrence.
    if (!Array.isArray(r[champ]) || r.total_count !== r[champ].length) throw new Error("SONDE_INCOMPLETE");
    return r[champ];
  }
  try {
    for (const statut of ["requested", "pending", "waiting", "queued", "in_progress"]) {
      for (const run of liste(`?status=${statut}&per_page=100`, "workflow_runs")) {
        if (typeof run.path !== "string" || !run.path || !Number.isSafeInteger(run.id)) return null;
        const job = JOBS_COPIE.get(run.path);
        if (!job) continue;
        // Un workflow en file peut ne pas avoir créé ses jobs. Un job encore
        // en attente peut aussi appartenir à un workflow déjà en cours.
        if (statut !== "in_progress") return true;
        const jobs = liste(`/${run.id}/jobs?per_page=100`, "jobs").filter(j => j.name.startsWith(job));
        if (!jobs.length || jobs.some(j => j.status !== "completed")) return true;
      }
    }
    return false;
  } catch { return null; }
}

function observer(sonde) {
  const quand = Date.now(), occupee = sonde(), fin = Date.now();
  return { quand, fin, occupee: occupee !== true && (fin < quand || fin - quand > MARGE_SONDE) ? null : occupee };
}

// Une sentinelle peut durer moins d'une minute. Recouper les sondes avec
// l'historique des jobs (toutes les tentatives), une fois le banc arrêté.
// Les heures GitHub sont à la seconde, d'où la marge aux deux bornes.
export function historiqueCopie(debut, fin, lire = lireGithub) {
  const creneaux = [], api = "repos/PASSIO74/passio-app/actions/";
  if (!(Number.isFinite(debut) && Number.isFinite(fin) && fin > debut)) return null;
  try {
    for (const [chemin, prefixe] of JOBS_COPIE) {
      const r = JSON.parse(lire(api + "workflows/" + path.basename(chemin) + "/runs?per_page=100"));
      if (!Number.isSafeInteger(r.total_count) || !Array.isArray(r.workflow_runs) ||
          r.workflow_runs.length > r.total_count ||
          (r.total_count > r.workflow_runs.length &&
            !r.workflow_runs.some(run => Date.parse(run.created_at) < debut - 1000))) return null;
      for (const run of r.workflow_runs) {
        const a = Date.parse(run.created_at), b = Date.parse(run.updated_at);
        if (run.path !== chemin || !Number.isSafeInteger(run.id) || !Number.isFinite(a) || !(b >= a)) return null;
        if (a > fin + 1000 || (run.status === "completed" && b < debut - 1000)) continue;
        const jobs = JSON.parse(lire(api + "runs/" + run.id + "/jobs?filter=all&per_page=100"));
        if (!Array.isArray(jobs.jobs) || jobs.total_count !== jobs.jobs.length) return null;
        // GitHub annule les déploiements en file remplacés par un commit
        // plus récent. Si aucune tentative n'a créé de job, rien n'a tourné.
        if (run.status === "completed" && run.conclusion === "cancelled" && jobs.total_count === 0) continue;
        const candidats = jobs.jobs.filter(j => j.name.startsWith(prefixe));
        if (!candidats.length) return null;
        for (const job of candidats) {
          if (job.conclusion === "skipped") continue;
          const d = Date.parse(job.started_at);
          const f = job.status === "completed" ? Date.parse(job.completed_at) : Infinity;
          if (!Number.isFinite(d) || !(f >= d)) return null;
          creneaux.push({ debut: d - 1000, fin: f + 1000 });
        }
      }
    }
    return creneaux;
  } catch { return null; }
}

export async function attendreCopie(sonde, dire, pause = 20_000) {
  const limite = Date.now() + 45 * MINUTE;
  for (let i = 0; i < 135 && Date.now() < limite; i++) {
    const vue = observer(sonde);
    if (vue.occupee === false) return vue;
    if (vue.occupee !== true) throw new Error("Veille CI indisponible. Vérifie l’accès de gh à GitHub avant de relancer.");
    if (!i) dire("La CI utilise ou attend la copie. Attente de 45 minutes au plus.");
    await new Promise(resolve => setTimeout(resolve, Math.min(pause, limite - Date.now())));
  }
  throw new Error("La CI occupe toujours la copie. Relance la mesure plus tard.");
}

/** Seul un false explicite autorise le bilan à retenir ce palier. Le lanceur joue une seule page par taille. */
export function paliersPartages(rapport, vues, historique = []) {
  const out = {}, phases = rapport.phases || [];
  phases.forEach((p, i) => {
    if (p.phase !== "mesure") return;
    const suivant = phases[i + 1], debut = Date.parse(p.date), fin = Date.parse(suivant?.date);
    const resultat = rapport.paliers?.find(r => r.taille === p.palier);
    const dejaVu = Object.hasOwn(out, p.palier);
    out[p.palier] = null;
    if (dejaVu || suivant?.phase !== "fin_mesure" || suivant.palier !== p.palier ||
        suivant.page !== p.page || !(fin > debut) || (resultat && (resultat.page !== p.page ||
          !(resultat.dureeMuraleMs > 0 && resultat.dureeMuraleMs <= fin - debut)))) return;
    // Conserver les deux sondes qui encadrent la mesure, y compris si l'une
    // d'elles a échoué. Une requête en cours à une borne ne suffit pas.
    const avant = vues.findLastIndex(v => (v.fin ?? v.quand) <= debut);
    const apres = vues.findIndex(v => v.quand >= fin);
    if (avant < 0 || apres <= avant) return;
    const cadre = vues.slice(avant, apres + 1);
    if (cadre.some(v => v.occupee === true) ||
        historique?.some(h => h.debut <= fin && h.fin >= debut)) out[p.palier] = true;
    else if (historique && cadre.every((v, j) => v.occupee === false && (!j ||
        (v.quand > cadre[j - 1].quand && v.quand - cadre[j - 1].quand <= MINUTE + MARGE_SONDE)))) {
      out[p.palier] = false;
    }
  });
  return out;
}

/** Les constats valent seulement pour les paliers, le scénario et la durée observés. */
export function bilan(rapport, partages = {}) {
  const l = [`Mesure de charge du ${rapport.date.slice(0, 16).replace("T", " à ")} (UTC), sur la copie de test`, ""];
  const retenus = [];
  for (const p of rapport.paliers || []) {
    const ok = p.verdict?.ok === true, partage = partages[p.taille];
    if (ok && partage === false) retenus.push(p.taille);
    const etat = partage === true ? "à refaire, CI active ou en attente" :
      partage !== false ? "à refaire, veille CI incomplète" : ok ? "réussi" : "seuils non atteints";
    const duree = Number.isFinite(p.dureeMuraleMs) ? secondes(p.dureeMuraleMs) : "durée inconnue";
    l.push(`${String(p.taille).padStart(4)} personnes — ${etat} (${duree})`);
    l.push(`       Réponses HTTP au 95ᵉ centile en ${secondes(p.http.p95Ms)}, médiane de ${secondes(p.http.p50Ms)}, ${p.http.erreurs} erreur(s) sur ${p.http.tentatives}`);
    if (!ok) l.push(`       Motifs observés — ${(p.verdict?.motifs || ["non précisé"]).map((m) => MOTIFS[m] || m).join(", ")}`);
  }
  if (!(rapport.paliers || []).length) l.push("Aucun palier mesuré.");
  const liste = new Intl.ListFormat("fr").format(retenus.map(String));
  l.push("", retenus.length ? `Essais réussis sans concurrence CI observée à ${liste} personnes.` : "Aucun palier retenu.");
  l.push("La veille et l’historique GitHub ne détectent pas les essais manuels. Les coordonner séparément.");
  if (rapport.erreur) l.push(`Arrêt avant la fin — ${rapport.erreur}`);
  l.push(rapport.nettoyage?.ok ? "Le banc signale un nettoyage réussi." : "⚠️ Nettoyage incomplet. Garder le fichier .manifest.json.");
  return l.join("\n") + "\n";
}

function lancer(args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(ICI, "charge-realiste.mjs"), "--projet", STAGING_REF, ...args], { stdio: "inherit" });
    p.on("error", () => ok(1)); p.on("exit", (c) => ok(c === null ? 1 : c));
  });
}

export async function mesurer(nom, paliers, { sonde = sonderCi, historique = historiqueCopie, lancerBanc = lancer, dire = console.log } = {}) {
  // Ne jamais relire le résultat d'un autre lancement dans la même minute.
  if ([".json", "-essai.json", ".txt"].some(suffixe => fs.existsSync(nom + suffixe)))
    throw new Error("Un bilan existe déjà à cet emplacement. Conserve-le et relance à la minute suivante.");
  dire("① La copie de test est-elle libre ?");
  await attendreCopie(sonde, dire);
  dire("② Essai à deux comptes (trois minutes environ)");
  if (await lancerBanc(["--prevol", "--executer", "--sortie", nom + "-essai.json"])) throw new Error("l'essai à deux comptes n'est pas passé : rien de plus n'est lancé");
  // Le prévol a pu durer plusieurs minutes. Reprendre une vue fraîche avant la charge.
  const vues = [await attendreCopie(sonde, dire)];
  dire("③ Les paliers (quarante minutes environ). Laisse l'ordinateur allumé.");
  const regarder = () => vues.push(observer(sonde));
  const veilleur = setInterval(regarder, MINUTE);
  let code;
  try {
    code = await lancerBanc(["--paliers", paliers, "--pages", "20", "--duree", "90", "--executer", "--sortie", nom + ".json"]);
  } finally { clearInterval(veilleur); }
  regarder();
  let rapport;
  try { rapport = JSON.parse(fs.readFileSync(nom + ".json", "utf8")); }
  catch { throw new Error("Rapport absent ou illisible. Vérifier la copie et conserver le fichier .manifest.json."); }
  if (code && !rapport.erreur && !(code === 1 && rapport.paliers?.some(p => p.verdict?.ok === false)))
    rapport.erreur = "Le banc de charge a quitté sans confirmer la fin du passage.";
  const partages = paliersPartages(rapport, vues, historique(vues[0].quand, vues.at(-1).fin));
  // Un palier dégradé reste un résultat exploitable. Une observation manquante
  // ou un nettoyage incertain ne doit pas faire passer le lanceur au vert.
  const incomplet = Boolean(rapport.erreur || !rapport.nettoyage?.ok || !rapport.paliers?.length ||
    rapport.paliers.some(p => typeof p.verdict?.ok !== "boolean" || partages[p.taille] !== false));
  return { texte: bilan(rapport, partages), incomplet };
}

async function principal(args) {
  const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
  const dossier = val("--dossier");
  if (!dossier) throw new Error("--dossier <où écrire> est obligatoire");
  fs.mkdirSync(dossier, { recursive: true });
  const nom = path.join(dossier, "charge-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-"));
  const { texte, incomplet } = await mesurer(nom, val("--paliers", "25,50,100,200"));
  fs.writeFileSync(nom + ".txt", texte);
  console.log("\n" + texte + `\nBilan écrit : ${nom}.txt`);
  if (incomplet) process.exitCode = 1;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Un palier qui lâche n'est pas un échec de la mesure : c'est son résultat.
  try { await principal(process.argv.slice(2)); } catch (e) { console.error("\n❌ " + e.message); process.exitCode = 1; }
}
