#!/usr/bin/env node
"use strict";
// ═══════════════════════════════════════════════════════════════════════════
// CONTRÔLE PRÉPARATOIRE — les médias historiques tiennent-ils dans l'hypothèse
// « 24 Mio inclus par objet, dix types MIME » ?
//
//   node outils/verifier-plafond-heritage.js <dossier-local>
//
// Lecture seule, hors ligne, sans dépendance. L'outil lit UNIQUEMENT
// `manifeste.json` et `_storage_index.json` (format de
// scripts/sauvegarde-donnees.js) dans un dossier local fourni explicitement,
// après extraction de l'archive par un responsable sur un poste privé.
// Il n'écrit rien, ne lit aucun objet, aucun compte, aucune clé, aucune
// variable d'environnement, et ne contacte aucun service.
//
// ⚠️ PORTÉE : il examine des MÉTADONNÉES. Il ne valide ni une restauration
// réelle ni les octets des objets, et l'hypothèse comparée (24 Mio, dix types)
// est celle du dépôt pour le compartiment `content-heritage-prive` — ce n'est
// ni la limite réelle d'un autre compartiment, ni une règle imposée au service.
//
// Verdicts (code de sortie) :
//   compatible     (0) — métadonnées complètes et cohérentes, chaque objet
//                        historique ≤ 24 Mio et d'un type attesté de la liste ;
//   incompatible   (1) — métadonnées cohérentes ET au moins un objet
//                        historique au-delà du seuil ou d'un type attesté hors
//                        liste : incompatibilité ÉTABLIE ;
//   non_concluant  (2) — tout le reste : fichier absent, illisible ou lié,
//                        empreinte absente ou discordante, archive partielle,
//                        échecs, compteurs incohérents, aucun objet historique,
//                        type absent ou illisible (absence de preuve).
// La sortie est UN objet JSON : compteurs globaux, seuil, motifs fixes. Aucun
// nom d'objet, chemin, projet, identifiant, contenu ni message d'erreur brut.
// Doc : docs/CONTROLE_PLAFOND_HERITAGE.md · tests : tests/unit/plafond-heritage.test.mjs
// ═══════════════════════════════════════════════════════════════════════════
const fsReel = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const RV = require("../scripts/lib/reprise-verdicts.js");

const COMPARTIMENT = "content-heritage-prive";
const SEUIL_OCTETS = 24 * 1024 * 1024; // 25 165 824 octets, seuil INCLUS
// Les dix types de `EXTENSIONS` dans scripts/lib/reprise-medias-proteges.js
// (non exporté : le test confronte cette liste au fichier de référence).
const TYPES_ADMIS = Object.freeze([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/webm", "audio/mp4", "audio/webm",
  "audio/ogg", "audio/mpeg",
]);
const FICHIER_MANIFESTE = "manifeste.json";
const FICHIER_INDEX = "_storage_index.json";
const TAILLE_MAX_FICHIER = 256 * 1024 * 1024;
const AVANCE_DATE_TOLEREE_MS = 24 * 3600 * 1000;
const AVERTISSEMENT = "Examen des seules métadonnées (manifeste.json, _storage_index.json) : ne valide ni une restauration réelle ni les octets des objets ; hypothèse du dépôt, pas une limite du service.";

const MOTIFS = Object.freeze([
  "argument_unique_requis", "chemin_refuse", "chemin_inaccessible", "chemin_lien_ou_irregulier",
  "manifeste_absent", "index_absent", "fichier_lien_ou_irregulier", "fichier_illisible",
  "fichier_trop_grand", "fichier_instable", "encodage_invalide",
  "manifeste_json_invalide", "manifeste_forme_invalide", "index_json_invalide", "index_invalide",
  "liste_objets_invalide", "date_generation_invalide", "date_generation_future", "dates_discordantes",
  "medias_absents", "metadonnees_manquantes", "compteur_invalide",
  "empreinte_index_absente", "empreinte_index_invalide", "empreinte_index_discordante",
  "taille_invalide", "totaux_fichiers_incoherents", "totaux_octets_incoherents",
  "echecs_signales", "journal_echecs_non_vide", "ecarts_signales",
  "inventaire_proprietaires_incomplet", "compteurs_proprietaires_incoherents",
  "aucun_objet_historique", "type_absent", "type_illisible", "type_hors_liste",
  "depassement_seuil", "erreur_interne",
]);
// Motifs qui ne disent rien des objets : ils n'empêchent pas, seuls, un verdict.
const MOTIFS_CONSTAT = new Set(["type_hors_liste", "depassement_seuil"]);

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const aCle = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const entierSur = (v) => Number.isSafeInteger(v) && v >= 0;
const HEX64 = /^[0-9a-f]{64}$/;
const FORME_MIME = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/;
const RESERVE_WINDOWS = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?:\..*)?$/i;

// ── Le chemin : refusé AVANT toute opération de fichier ───────────────────
// Partages (\\serveur, //serveur), préfixes de périphérique Windows (\\?\,
// \\.\), URL et schémas (http:, file:, smb:…), « C:relatif », segments `..`,
// noms de périphérique Windows et caractères de contrôle.
function cheminTextuelRefuse(brut) {
  if (typeof brut !== "string" || brut.length === 0 || brut.length > 4096) return true;
  if (/[\x00-\x1f\x7f]/.test(brut)) return true;
  if (/^[\\/]{2}/.test(brut)) return true;
  if (/^[a-z][a-z0-9+.-]+:/i.test(brut)) return true;
  if (/^[a-z]:(?![\\/])/i.test(brut)) return true;
  const segments = brut.split(/[\\/]+/).filter(Boolean);
  if (segments.some((s) => s === "..")) return true;
  if (segments.some((s) => RESERVE_WINDOWS.test(s.replace(/[ .]+$/, "")))) return true;
  return false;
}

function cheminResoluRefuse(absolu) {
  if (/^[\\/]{2}/.test(absolu)) return true; // répertoire courant sur un partage
  const posix = absolu.replace(/\\/g, "/");
  return /^\/(?:dev|proc|sys)(?:\/|$)/.test(posix);
}

function composantes(absolu) {
  const racine = path.parse(absolu).root;
  const liste = [racine];
  let courant = racine;
  for (const s of absolu.slice(racine.length).split(path.sep).filter(Boolean)) {
    courant = path.join(courant, s);
    liste.push(courant);
  }
  return liste;
}

// Chaque composante, du disque jusqu'au dossier, par lstat : un répertoire
// réel, jamais un lien (une jonction Windows est un lien pour Node).
function controlerDossier(f, absolu) {
  for (const c of composantes(absolu)) {
    let st;
    try { st = f.lstatSync(c); } catch { return "chemin_inaccessible"; }
    if (st.isSymbolicLink() || !st.isDirectory()) return "chemin_lien_ou_irregulier";
  }
  return null;
}

// Un fichier régulier, sans lien symbolique ni physique, lu sans suivre de
// lien, et inchangé du lstat à la fin de la lecture.
function lireFichier(f, dossier, nom, motifAbsent) {
  const p = path.join(dossier, nom);
  let st;
  try { st = f.lstatSync(p); } catch (e) { return { motif: e && e.code === "ENOENT" ? motifAbsent : "fichier_illisible" }; }
  if (st.isSymbolicLink() || !st.isFile() || st.nlink > 1) return { motif: "fichier_lien_ou_irregulier" };
  if (st.size > TAILLE_MAX_FICHIER) return { motif: "fichier_trop_grand" };
  const c = f.constants || {};
  const drapeaux = (c.O_RDONLY || 0) | (c.O_NOFOLLOW || 0) | (c.O_NONBLOCK || 0);
  let fd;
  try {
    fd = f.openSync(p, drapeaux);
    const ouvert = f.fstatSync(fd);
    if (!ouvert.isFile() || ouvert.ino !== st.ino || ouvert.dev !== st.dev || ouvert.size !== st.size) return { motif: "fichier_instable" };
    const buf = Buffer.alloc(ouvert.size);
    let lu = 0;
    while (lu < buf.length) {
      const n = f.readSync(fd, buf, lu, buf.length - lu, lu);
      if (!n) break;
      lu += n;
    }
    if (lu !== buf.length || f.readSync(fd, Buffer.alloc(1), 0, 1, lu) !== 0) return { motif: "fichier_instable" };
    const apres = f.lstatSync(p);
    if (apres.isSymbolicLink() || apres.ino !== st.ino || apres.size !== st.size || apres.mtimeMs !== st.mtimeMs) return { motif: "fichier_instable" };
    const texte = buf.toString("utf8");
    if (!Buffer.from(texte, "utf8").equals(buf)) return { motif: "encodage_invalide" };
    return { texte, empreinte: crypto.createHash("sha256").update(buf).digest("hex") };
  } catch {
    return { motif: "fichier_illisible" };
  } finally {
    if (fd !== undefined) { try { f.closeSync(fd); } catch { /* rien à signaler de plus */ } }
  }
}

// Une date ISO UTC telle que l'écrit `toISOString()`, et qui existe au calendrier.
function dateValide(s) {
  if (typeof s !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/.exec(s);
  if (!m) return false;
  const [a, mo, j, h, mi, se] = m.slice(1, 7).map(Number);
  if (a < 1000 || mo < 1 || mo > 12 || j < 1 || h > 23 || mi > 59 || se > 59) return false;
  const d = new Date(Date.UTC(a, mo - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === mo - 1 && d.getUTCDate() === j;
}

function controlerDate(s, motifs, maintenant) {
  if (!dateValide(s)) { motifs.add("date_generation_invalide"); return false; }
  if (Date.parse(s) > maintenant + AVANCE_DATE_TOLEREE_MS) motifs.add("date_generation_future");
  return true;
}

function compteur(m, cle, motifs) {
  if (!aCle(m, cle) || m[cle] === undefined) { motifs.add("metadonnees_manquantes"); return null; }
  if (!entierSur(m[cle])) { motifs.add("compteur_invalide"); return null; }
  return m[cle];
}

function examinerManifeste(man, motifs, maintenant) {
  if (!estObjet(man)) { motifs.add("manifeste_forme_invalide"); return null; }
  controlerDate(man.genere_le, motifs, maintenant);
  if (!aCle(man, "ecarts")) motifs.add("metadonnees_manquantes");
  else if (!Array.isArray(man.ecarts)) motifs.add("manifeste_forme_invalide");
  else if (man.ecarts.length) motifs.add("ecarts_signales");
  const m = man.medias;
  if (m === null || m === undefined) { motifs.add("medias_absents"); return null; }
  if (!estObjet(m)) { motifs.add("manifeste_forme_invalide"); return null; }
  const r = { fichiers: compteur(m, "fichiers", motifs), octets: compteur(m, "octets", motifs), empreinte: null, proprietaires: null };
  const echecs = compteur(m, "echecs", motifs);
  if (echecs !== null && echecs > 0) motifs.add("echecs_signales");
  if (!aCle(m, "detail_echecs")) motifs.add("metadonnees_manquantes");
  else if (!Array.isArray(m.detail_echecs)) motifs.add("manifeste_forme_invalide");
  else if (m.detail_echecs.length) motifs.add("journal_echecs_non_vide");
  if (m.index_sha256 === undefined || m.index_sha256 === null || m.index_sha256 === "") motifs.add("empreinte_index_absente");
  else if (typeof m.index_sha256 !== "string" || !HEX64.test(m.index_sha256)) motifs.add("empreinte_index_invalide");
  else r.empreinte = m.index_sha256;
  if (!aCle(m, "proprietaires_inventaire")) motifs.add("metadonnees_manquantes");
  else if (m.proprietaires_inventaire !== "complet") motifs.add("inventaire_proprietaires_incomplet");
  else {
    const p = {
      explicites: compteur(m, "proprietaires_explicites", motifs),
      nuls: compteur(m, "proprietaires_nuls", motifs),
      nonReleves: compteur(m, "proprietaires_non_releves", motifs),
      lus: compteur(m, "proprietaires_lus", motifs),
    };
    if (p.nonReleves !== null && p.nonReleves > 0) motifs.add("compteurs_proprietaires_incoherents");
    // Couverture : un inventaire complet a lu AU MOINS une ligne par objet
    // archivé (explicite ou nul) ; une valeur supérieure reste admise.
    if (p.lus !== null && p.explicites !== null && p.nuls !== null && p.lus < p.explicites + p.nuls) motifs.add("compteurs_proprietaires_incoherents");
    // La liste des objets non relevés : un tableau VIDE, tel que l'écrit la
    // sauvegarde quand le compteur est nul. Son contenu n'est jamais recopié.
    if (!aCle(m, "proprietaires_non_releves_noms") || m.proprietaires_non_releves_noms === undefined) motifs.add("metadonnees_manquantes");
    else if (!Array.isArray(m.proprietaires_non_releves_noms)) motifs.add("manifeste_forme_invalide");
    else if (m.proprietaires_non_releves_noms.length) motifs.add("compteurs_proprietaires_incoherents");
    if (typeof m.proprietaires_sha256 !== "string" || !HEX64.test(m.proprietaires_sha256)) motifs.add("metadonnees_manquantes");
    r.proprietaires = p;
  }
  return r;
}

// L'index : forme lue par le lecteur du dépôt (`lireIndexMedias`), plus ce
// qu'il ne contrôle pas (tailles entières sûres, clés, date). Rend les
// entrées si la structure est lisible, sinon null.
function examinerIndex(texte, empreinteCalculee, attendu, motifs, maintenant) {
  let d;
  try { d = JSON.parse(texte); } catch { motifs.add("index_json_invalide"); return null; }
  if (!estObjet(d) || d.format !== RV.FORMAT_INDEX) { motifs.add("index_invalide"); return null; }
  if (!estObjet(d.objets)) { motifs.add("liste_objets_invalide"); return null; }
  const correspondance = attendu ? RV.lireIndexMedias(texte, attendu, empreinteCalculee) : null;
  const discordant = Boolean(attendu) && attendu !== empreinteCalculee;
  if (discordant) motifs.add("empreinte_index_discordante");
  const lu = correspondance && !discordant ? correspondance : RV.lireIndexMedias(texte, null, null);
  if (lu.erreur) { motifs.add("index_invalide"); return null; }
  if (!entierSur(lu.total)) { motifs.add("index_invalide"); return null; }
  const genere = controlerDate(d.genere_le, motifs, maintenant) ? d.genere_le : null;
  const entrees = Object.entries(lu.objets);
  for (const [cle, v] of entrees) {
    if (!/^[^/]+\/./.test(cle) || !estObjet(v)) { motifs.add("liste_objets_invalide"); return null; }
    if (!entierSur(v.taille)) { motifs.add("taille_invalide"); return null; }
  }
  return { entrees, total: lu.total, genere };
}

function classerHistoriques(entrees, motifs) {
  const c = { objets_historiques: 0, sous_seuil_inclus: 0, depassements: 0, types_admis: 0, types_hors_liste: 0, types_absents: 0, types_illisibles: 0 };
  const prefixe = COMPARTIMENT + "/";
  for (const [cle, v] of entrees) {
    if (!cle.startsWith(prefixe)) continue;
    c.objets_historiques++;
    if (v.taille > SEUIL_OCTETS) c.depassements++; else c.sous_seuil_inclus++;
    // Le type ATTESTÉ par l'index, jamais déduit d'une extension.
    if (!aCle(v, "mime_type") || v.mime_type === undefined) c.types_absents++;
    else if (typeof v.mime_type !== "string" || !FORME_MIME.test(v.mime_type)) c.types_illisibles++;
    else if (TYPES_ADMIS.includes(v.mime_type)) c.types_admis++;
    else c.types_hors_liste++;
  }
  if (!c.objets_historiques) motifs.add("aucun_objet_historique");
  if (c.depassements) motifs.add("depassement_seuil");
  if (c.types_hors_liste) motifs.add("type_hors_liste");
  if (c.types_absents) motifs.add("type_absent");
  if (c.types_illisibles) motifs.add("type_illisible");
  return c;
}

function rapport(motifs, compteurs) {
  const liste = [...motifs].sort();
  const bloquant = liste.some((m) => !MOTIFS_CONSTAT.has(m));
  const constat = liste.some((m) => MOTIFS_CONSTAT.has(m));
  // Une incompatibilité n'est ÉTABLIE que sur des métadonnées complètes et
  // cohérentes : sinon, c'est une absence de preuve, pas un constat.
  let verdict = "compatible", code = 0;
  if (bloquant) { verdict = "non_concluant"; code = 2; } else if (constat) { verdict = "incompatible"; code = 1; }
  if (compteurs === null && verdict !== "non_concluant") { verdict = "non_concluant"; code = 2; }
  return {
    code,
    rapport: {
      outil: "verifier-plafond-heritage", portee: "metadonnees_seulement", avertissement: AVERTISSEMENT,
      compartiment: COMPARTIMENT, seuil_octets: SEUIL_OCTETS, seuil_inclus: true, types_attendus: TYPES_ADMIS.length,
      verdict, motifs: liste, compteurs,
    },
  };
}

function examinerSansGarde(argv, f, maintenant) {
  const motifs = new Set();
  if (!Array.isArray(argv) || argv.length !== 1) return rapport(motifs.add("argument_unique_requis"), null);
  if (cheminTextuelRefuse(argv[0])) return rapport(motifs.add("chemin_refuse"), null);
  const absolu = path.resolve(argv[0]);
  if (cheminResoluRefuse(absolu)) return rapport(motifs.add("chemin_refuse"), null);
  const refusDossier = controlerDossier(f, absolu);
  if (refusDossier) return rapport(motifs.add(refusDossier), null);

  const man = lireFichier(f, absolu, FICHIER_MANIFESTE, "manifeste_absent");
  const idx = lireFichier(f, absolu, FICHIER_INDEX, "index_absent");
  if (man.motif) motifs.add(man.motif);
  if (idx.motif) motifs.add(idx.motif);
  if (man.motif || idx.motif) return rapport(motifs, null);

  let manifeste;
  try { manifeste = JSON.parse(man.texte); } catch { return rapport(motifs.add("manifeste_json_invalide"), null); }
  const m = examinerManifeste(manifeste, motifs, maintenant);
  const index = examinerIndex(idx.texte, idx.empreinte, m ? m.empreinte : null, motifs, maintenant);
  if (!index) return rapport(motifs, null);

  if (m) {
    if (index.genere && dateValide(manifeste.genere_le) && index.genere !== manifeste.genere_le) motifs.add("dates_discordantes");
    if (m.fichiers !== null && m.fichiers !== index.total) motifs.add("totaux_fichiers_incoherents");
    const somme = index.entrees.reduce((s, [, v]) => s + v.taille, 0);
    if (m.octets !== null && (!Number.isSafeInteger(somme) || somme !== m.octets)) motifs.add("totaux_octets_incoherents");
    const p = m.proprietaires;
    if (p && p.explicites !== null && p.nuls !== null && p.nonReleves !== null && p.explicites + p.nuls + p.nonReleves !== index.total) motifs.add("compteurs_proprietaires_incoherents");
  }
  const compteurs = { objets_index: index.total, ...classerHistoriques(index.entrees, motifs) };
  return rapport(motifs, compteurs);
}

/**
 * @param {string[]} argv  exactement un argument : le dossier local
 * @param {{fs?: object, maintenant?: number}} [deps]  doublures pour les tests
 * @returns {{code: 0|1|2, rapport: object}}
 */
function examiner(argv, deps) {
  const d = deps || {};
  try {
    return examinerSansGarde(argv, d.fs || fsReel, Number.isFinite(d.maintenant) ? d.maintenant : Date.now());
  } catch {
    return rapport(new Set(["erreur_interne"]), null);
  }
}

module.exports = { examiner, COMPARTIMENT, SEUIL_OCTETS, TYPES_ADMIS, MOTIFS };

if (require.main === module) {
  const r = examiner(process.argv.slice(2));
  process.stdout.write(JSON.stringify(r.rapport, null, 1) + "\n");
  process.exitCode = r.code;
}
