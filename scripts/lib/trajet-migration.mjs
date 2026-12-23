// ═══════════════════════════════════════════════════════════════════════════
// LA COPIE DE TEST D'ABORD, LA PRODUCTION ENSUITE (2026-12-22, accord de Benjamin)
//
// La copie décrochait parce que rien n'obligeait un changement à passer par elle :
// dix-sept jours de retard, puis vingt-six. Visé sur la production,
// `appliquer-migration.mjs` joue donc LA MÊME migration sur la copie, lit son
// verdict, et ne continue que s'il est vert. Un seul geste, deux bases à niveau.
//
// CE QUI ARRÊTE TOUT, la production n'ayant rien reçu : la copie refuse, un
// contrôle y est rouge ou absent, ou sa réponse s'est perdue.
//
// CE QUI NE PASSE PAS PAR LA COPIE, et se dit à l'écran comme au journal :
//   · une migration qui ne touche que des LIGNES (une réparation, un message) : elle
//     vise des comptes que la copie n'a pas. Mesuré le 22/12 en rejouant dans l'ordre
//     les 82 dernières migrations sur une copie simulée : 80 passent, les deux
//     refusées sont de celles-là ;
//   · `--sans-copie "<raison>"` : la copie ne répond plus, son rouge ne tient qu'à
//     elle, ou un retour arrière n'attend pas.
//
// ⚠️ L'ATTESTATION DE LA PRODUCTION SUFFIT À LA RÉPÉTITION : ce contenu exact a été
// relu pour elle, qui peut le plus peut le moins. L'inverse reste faux (viser la
// copie SEULE exige toujours une revue qui la nomme), et l'appelant ne vient ici
// qu'une fois TOUTE la barrière de la production franchie.
// ⚠️ UNE TÂCHE PLANIFIÉE QUI APPELLE UN PROJET ne vit que sur la production : jouée
// aussi sur la copie, elle y referait la veille en double (06/11). Celles que la
// migration nomme en sont retirées à chaque passage, la copie visée seule comprise.
// ⚠️ AUCUN RÉSEAU ICI : `requeter(ref, sql, { lecture })` est fourni par l'appelant.
// Il rend des lignes, ou lève une erreur qui porte `.statut` si l'API a répondu.
// ═══════════════════════════════════════════════════════════════════════════
import { createRequire } from "node:module";
import { APPELLE_UN_PROJET, COPIE_REF, GESTE_COPIE, PRODUCTION_REF, mesurerParite, porteStructure, resumerParite } from "./parite-schema.mjs";
const requis = createRequire(import.meta.url);
const BAR = requis("./barriere-migration.js");
const { sqlCreation } = requis("./journal-migrations.js");

const OUTIL = "appliquer-migration.mjs";
const litt = (v) => "'" + String(v).replace(/'/g, "''") + "'";
export const RAISON_MIN = 10;

/**
 * Où part ce contenu, dans l'ordre. PUR.
 * `copie` : ce que le journal de la production dira du passage par la copie (null hors production).
 * @param {{ref:string, sql:string, sansCopie?:string|null}} o  `sansCopie` : la raison donnée, `null` si l'option est absente
 */
export function choisirTrajet({ ref, sql, sansCopie = null }) {
  if (sansCopie !== null) {
    if (ref !== PRODUCTION_REF) throw new BAR.RefusBarriere("sans_copie_hors_production", "`--sans-copie` ne vaut que pour la production : c'est la seule cible qui passe d'abord par la copie de test.");
    if (typeof sansCopie !== "string" || sansCopie.startsWith("--") || sansCopie.trim().length < RAISON_MIN) throw new BAR.RefusBarriere("sans_copie_sans_raison", "`--sans-copie` demande une raison entre guillemets, elle reste au journal : `--sans-copie \"la copie de test ne répond plus\"`.");
    return { etapes: [ref], copie: "sautée : " + sansCopie.trim(), dit: "la production directement, sans la copie de test — " + sansCopie.trim() };
  }
  if (ref !== PRODUCTION_REF) return { etapes: [ref], copie: null, dit: null };
  if (!porteStructure(sql)) return { etapes: [ref], copie: "données seules", dit: "la production directement : ce changement ne touche que des lignes, la copie de test a les siennes" };
  return { etapes: [COPIE_REF, ref], copie: "passée d'abord", dit: "la copie de test d'abord, puis la production" };
}

/**
 * Les lignes en échec d'un tableau de verdict. PUR.
 * ⚠️ Le rouge se lit dans la colonne de VERDICT (`valeur`, sinon la dernière), jamais dans le libellé du
 * contrôle : « le statut est contraint (en_cours, echec, …) » disait ECHEC sur une migration parfaitement
 * appliquée (16/09).
 */
export function lignesRouges(lignes) {
  const verdict = (l) => (Object.prototype.hasOwnProperty.call(l, "valeur") ? l.valeur : Object.values(l)[Object.values(l).length - 1]);
  return lignes.filter((l) => /^(ECHEC|anomalie)/i.test(String(verdict(l)).trim()));
}

/** L'API a répondu NON : la transaction n'a pas été validée. Toute autre erreur (coupure, délai, 5xx) ne dit rien de l'état de la base. PUR. */
const refusNet = (e) => e.statut >= 400 && e.statut < 500 && e.statut !== 408;

/**
 * Une migration sur UNE base : le journal prêt, la transaction (sa ligne de journal dedans), le verdict.
 * Rend `issue` : `verte` · `rouge` (reçue, verdict en échec ou absent) · `refusee` (rien n'a changé) · `perdue` (on ne sait pas).
 */
export async function appliquerSur({ ref, sql, fichier, attestation = null, requeter, dire }) {
  const emp = BAR.empreinte(sql);
  // Composé AVANT tout envoi : une erreur d'ici (un BOM devant le `begin;`) n'est pas une réponse perdue.
  let envoi;
  try { envoi = BAR.sqlAvecJournal(sql, { fichier, cible: ref, attestation, outil: OUTIL }); } catch (e) { return { issue: "refusee", motif: `${e.message}\n   RIEN n'a été envoyé.` }; }
  // Ne pas savoir journaliser INTERDIT d'appliquer (ASTRA-33 ③).
  try {
    await requeter(ref, sqlCreation());
    await requeter(ref, BAR.sqlColonnesJournal());
  } catch (e) {
    return { issue: "refusee", statut: e.statut, motif: `le journal des migrations n'a pas pu être préparé sur ${ref} (${String(e.message).slice(0, 220)}).\n   RIEN n'a été appliqué : on ne s'autorise pas une migration qu'on ne saurait pas journaliser (ASTRA-33 ③).` };
  }
  let lignes;
  try { lignes = await requeter(ref, envoi); } catch (e) {
    const texte = String(e.message).slice(0, 600);
    if (refusNet(e)) return { issue: "refusee", motif: `l'API a refusé (${e.statut}) : ${texte}\n   La transaction n'a pas été validée : ni la migration ni sa ligne de journal.` };
    return { issue: "perdue", motif: `la réponse s'est perdue (${texte}) : ${ref} a PEUT-ÊTRE reçu la migration.` };
  }
  if (!Array.isArray(lignes)) lignes = [];
  const phases = { "journal (préparation)": { ok: true }, envoi: { ok: true } };
  if (!lignes.length) phases.verdict = { ok: false, motif: "aucune ligne de verdict rendue — la migration n'a pas de tableau final" };
  else {
    dire(`\nVERDICT (${lignes.length} ligne${lignes.length > 1 ? "s" : ""}) :`);
    const cles = Object.keys(lignes[0]);
    for (const l of lignes) dire("  " + cles.map((k) => String(l[k])).join("  |  "));
    const n = lignesRouges(lignes).length;
    phases.verdict = n ? { ok: false, motif: `${n} ligne(s) en ECHEC — la transaction a pourtant été validée : lire l'état en base` } : { ok: true };
  }
  // Enrichissement FACULTATIF : le verdict imprimé, ajouté à la ligne déjà écrite. Son échec n'est pas un état indéterminé.
  try {
    await requeter(ref, `update public.migrations_appliquees set verdict = ${litt(JSON.stringify(lignes.slice(0, 50)))}::jsonb where id = (select max(id) from public.migrations_appliquees where empreinte = ${litt(emp)});`);
    dire(`\n📒 journal : ${fichier} consignée sur ${ref} DANS la transaction — \`--journal\` pour relire.`);
  } catch (e) {
    dire(`\n📒 journal : la LIGNE est écrite (transaction commune). Le verdict n'a pas pu y être ajouté (${String(e.message).slice(0, 160)}) — enrichissement seul, pas un état indéterminé.`);
  }
  const global = BAR.verdictGlobal(phases);
  return { issue: global.ok ? "verte" : "rouge", motif: global.echecs.join("\n❌ ") };
}

/**
 * CE contenu est-il la DERNIÈRE chose que la copie a reçue, avec un verdict tout vert ? Alors la rejouer
 * n'apprendrait rien, et certaines migrations refusent d'être rejouées : une production qui a refusé (un verrou,
 * une ligne qui gêne) se relance sans repasser par la copie. Un verdict rouge ou absent, un essai retiré, une
 * structure recopiée par la remise à niveau : on repasse.
 * ⚠️ La dernière, pas « l'une des » : appliquée, défaite par son retour arrière, puis réappliquée, elle serait
 * sautée sur la copie, qui resterait à l'état d'avant.
 */
async function dejaPasseeSurLaCopie({ fichier, empreinte, requeter }) {
  try {
    const [l] = await requeter(COPIE_REF, "select fichier, empreinte, statut, applique_le as le, verdict from public.migrations_appliquees order by id desc limit 1", { lecture: true });
    const elle = l && l.fichier === fichier && l.empreinte === empreinte && l.statut === "applique";
    return elle && Array.isArray(l.verdict) && l.verdict.length && !lignesRouges(l.verdict).length ? String(l.le).slice(0, 16).replace("T", " ") : null;
  } catch (e) { return null; }
}

/** Les tâches planifiées qu'une migration nomme (`cron.schedule('<nom>', …)`), commentaires exclus. PUR. */
export function tachesNommees(sql) {
  const s = String(sql).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  return [...new Set([...s.matchAll(/\bcron\.schedule(?:_in_database)?\s*\(\s*(?:job_name\s*(?::=|=>)\s*)?'((?:[^']|'')+)'/gi)].map((m) => m[1].replace(/''/g, "'")))];
}

/** Parmi elles, celles qui appellent un projet : elles ne vivent pas sur la copie, neuves ou restées d'un passage interrompu. */
async function retirerTachesExternes({ sql, requeter, dire }) {
  const noms = tachesNommees(sql);
  if (!noms.length) return;
  try {
    for (const l of await requeter(COPIE_REF, `select jobname, cron.unschedule(jobname::text) as retiree from cron.job where jobname in (${noms.map(litt).join(", ")}) and command ~* '${APPELLE_UN_PROJET}'`)) {
      dire(`\n🧹 tâche planifiée « ${l.jobname} » retirée de la copie : elle appelle un projet, elle ne vit que sur la production.`);
    }
  } catch (e) { dire(`\n⚠️ tâches planifiées de la copie non vérifiées (${String(e.message).slice(0, 160)}) : une tâche qui appelle la production y ferait doublon. Relancer.`); }
}

/** Tout le trajet. Rend le code de sortie : 0 appliquée · 1 la production l'a reçue, ou peut-être, et son état est à lire · 2 elle n'a rien reçu. */
export async function suivreTrajet({ trajet, sql, fichier, attestation = null, requeter, dire, lireMigration }) {
  const cible = trajet.etapes[trajet.etapes.length - 1], parLaCopie = trajet.etapes.length > 1;
  const avec = (copie) => (attestation && copie ? { ...attestation, copie } : attestation);
  const parite = async () => resumerParite(await mesurerParite((ref, q) => requeter(ref, q, { lecture: true }), { lireMigration }));

  if (parLaCopie) {
    dire(`\n── 1/2 · copie de test (${COPIE_REF}) ──`);
    const le = await dejaPasseeSurLaCopie({ fichier, empreinte: BAR.empreinte(sql), requeter });
    if (le) {
      dire(`Déjà passée ici le ${le} UTC : même contenu, contrôles verts. Je ne la rejoue pas.`);
      await retirerTachesExternes({ sql, requeter, dire });
    } else {
      const r = await appliquerSur({ ref: COPIE_REF, sql, fichier, attestation: avec("répétition avant la production"), requeter, dire });
      if (r.issue !== "refusee") await retirerTachesExternes({ sql, requeter, dire });
      if (r.issue !== "verte") {
        dire("\n❌ " + r.motif);
        dire("\n❌ arrêté sur la copie de test : LA PRODUCTION N'A RIEN REÇU.");
        for (const l of await conseil(r, parite)) dire("   " + l);
        return 2;
      }
      dire("\n✅ la copie de test l'accepte.");
    }
    dire(`\n── 2/2 · production (${cible}) ──`);
  }

  const r = await appliquerSur({ ref: cible, sql, fichier, attestation: avec(trajet.copie), requeter, dire });
  if (cible === COPIE_REF && r.issue !== "refusee") await retirerTachesExternes({ sql, requeter, dire });
  if (r.issue !== "verte") {
    dire("\n❌ " + r.motif);
    if (r.issue === "perdue") dire(`   Avant de relancer, lire son journal : node scripts/${OUTIL} --journal --projet ${cible}`);
    else if (parLaCopie && r.issue === "refusee") dire("   La copie de test, elle, l'a reçue. Corrige ou relance : un contenu déjà vert sur la copie n'y est pas rejoué.");
    return r.issue === "refusee" ? 2 : 1;
  }
  dire("\n✅ appliquée et journalisée. Maintenant : mesurer l'état en base (canal ①), pas ce tableau.");
  if (parLaCopie) {
    try { const p = await parite(); dire(`${p.etat === "egale" ? "🪞" : "⚠️"} ${p.texte}`); } catch (e) { dire(`⚠️ copie de test : comparaison non faite (${String(e.message).slice(0, 160)}) — la veille la refera.`); }
  }
  return 0;
}

/** Ce que la personne peut faire quand la copie a dit non. */
async function conseil({ issue, statut }, parite) {
  if (statut === 401) return ["Le jeton de ce poste n'est plus accepté : `supabase login`, puis relancer."];
  const passer = "En dernier recours, si le refus ne tient qu'à la copie : --sans-copie \"<la raison>\".";
  if (issue === "perdue") return ["Relance : si la copie l'a reçue, elle s'y rejoue.", passer];
  if (issue === "rouge") return ["La copie l'a reçue, mais ses contrôles ne sont pas verts. Corrige la migration, fais relire le nouveau contenu, puis relance.", passer];
  let p = null;
  try { p = await parite(); } catch (e) { p = null; }
  if (!p) return ["La copie n'a pas pu être comparée à la production.", passer];
  if (p.etat === "egale") return [`Les deux bases ont la même structure (${p.texte.replace(/^.*\((.*)\)$/, "$1")}) : le refus vient sans doute de la migration elle-même.`, passer];
  return [`${p.texte}.`, `Elle a peut-être refusé pour ça : double-cliquer ${GESTE_COPIE}, puis relancer.`, passer];
}
