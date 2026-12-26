#!/usr/bin/env node
"use strict";
// ═══════════════════════════════════════════════════════════════════════════
// CONTRÔLE PRÉPARATOIRE, HORS LIGNE, EN LECTURE SEULE — compatibilité des
// médias historiques (`content-heritage-prive`) avec une HYPOTHÈSE de plafond
// (24 Mio par objet, inclus) et les dix types MIME du dépôt.
//
//   node outils/verifier-plafond-heritage.js <dossier>
//
// <dossier> : archive DÉJÀ extraite par un responsable sur poste privé. L'outil
// ne lit que `manifeste.json` et `_storage_index.json`, sans suivre de lien. Il
// n'ouvre aucun objet, aucun compte, aucune clé, aucune URL, n'écrit rien.
//
// ⚠️ Il examine des MÉTADONNÉES : il ne valide ni une restauration réelle ni les
// octets. Le seuil est une hypothèse de travail pour CE compartiment : ce n'est
// ni la limite réelle d'un autre compartiment, ni une règle imposée au service.
//
// Sortie : UN objet JSON sur stdout, toujours, avec des compteurs globaux, le
// seuil et des motifs FIXES — jamais un nom d'objet, un chemin, un projet, un
// identifiant, un contenu ni un message d'erreur brut, même en échec.
// Codes : 0 compatible · 1 incompatibilité établie · 2 non concluant.
//
// Emplacement : la spécification (#1516) demandait scripts/verifier-plafond-heritage.js ;
// l'agent qui l'a écrit n'avait pas le droit d'écrire sous scripts/. Le fichier
// peut y être déplacé tel quel (il résout la bibliothèque depuis la racine).
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const RV = require(path.join(__dirname, "..", "scripts", "lib", "reprise-verdicts.js"));

const COMPARTIMENT = "content-heritage-prive";
const SEUIL_OCTETS = 24 * 1024 * 1024; // 25 165 824 octets, seuil INCLUS
// Recopie des dix clés d'EXTENSIONS de scripts/lib/reprise-medias-proteges.js
// (non exportées). tests/unit/plafond-heritage.test.mjs verrouille l'égalité.
const TYPES_MIME = Object.freeze([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/webm", "audio/mp4", "audio/webm",
  "audio/ogg", "audio/mpeg",
]);
const TAILLE_MAX_FICHIER = 256 * 1024 * 1024; // garde de lecture, pas un seuil métier
const PORTEE = "metadonnees_seulement: ne valide ni une restauration reelle ni les octets";

function sortir(verdict, motifs, compteurs) {
  const code = verdict === "compatible" ? 0 : verdict === "incompatible" ? 1 : 2;
  const rapport = {
    outil: "verifier-plafond-heritage",
    portee: PORTEE,
    compartiment: COMPARTIMENT,
    hypothese: { seuil_octets: SEUIL_OCTETS, seuil_inclus: true, types_mime_autorises: TYPES_MIME.length },
    verdict,
    motifs: [...new Set(motifs)],
    compteurs: compteurs || null,
  };
  process.stdout.write(JSON.stringify(rapport, null, 1) + "\n");
  process.exitCode = code;
}

class Refus extends Error { constructor(motif) { super(motif); this.motif = motif; } }

// Lit un fichier ordinaire SANS suivre de lien. Lève un Refus à motif fixe.
function lireStrict(chemin, prefixe) {
  let st;
  try { st = fs.lstatSync(chemin); }
  catch (e) { throw new Refus(e && e.code === "ENOENT" ? prefixe + "_absent" : prefixe + "_illisible"); }
  if (st.isSymbolicLink()) throw new Refus("lien_refuse");
  if (!st.isFile()) throw new Refus(prefixe + "_illisible");
  if (st.size > TAILLE_MAX_FICHIER) throw new Refus(prefixe + "_illisible");
  const drapeaux = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
  let fd;
  try {
    fd = fs.openSync(chemin, drapeaux);
    const f = fs.fstatSync(fd);
    if (!f.isFile() || f.ino !== st.ino || f.dev !== st.dev || f.size > TAILLE_MAX_FICHIER) throw new Refus(prefixe + "_illisible");
    const tampon = Buffer.alloc(f.size);
    let lus = 0;
    while (lus < f.size) {
      const n = fs.readSync(fd, tampon, lus, f.size - lus, lus);
      if (n <= 0) break;
      lus += n;
    }
    if (lus !== f.size) throw new Refus(prefixe + "_illisible");
    return tampon.toString("utf8");
  } catch (e) {
    if (e instanceof Refus) throw e;
    throw new Refus(e && e.code === "ELOOP" ? "lien_refuse" : prefixe + "_illisible");
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* rien à signaler */ } }
  }
}

const entierSur = (v) => Number.isSafeInteger(v) && v >= 0;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
function dateValide(v) {
  if (typeof v !== "string" || !ISO.test(v)) return false;
  const t = Date.parse(v);
  return Number.isFinite(t) && t <= Date.now() + 24 * 3600 * 1000;
}
const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function verifier(argv) {
  if (argv.length !== 1 || typeof argv[0] !== "string" || !argv[0] || (/^[a-z][a-z0-9+.-]*:/i.test(argv[0]) && !/^[a-z]:[\\/]/i.test(argv[0]))) {
    return sortir("non_concluant", ["argument_invalide"]);
  }
  const dossier = path.resolve(argv[0]);
  let st;
  try { st = fs.lstatSync(dossier); } catch { return sortir("non_concluant", ["dossier_illisible"]); }
  if (st.isSymbolicLink()) return sortir("non_concluant", ["lien_refuse"]);
  if (!st.isDirectory()) return sortir("non_concluant", ["dossier_illisible"]);

  // ── Manifeste ─────────────────────────────────────────────────────────
  let man;
  try { man = JSON.parse(lireStrict(path.join(dossier, "manifeste.json"), "manifeste")); }
  catch (e) { return sortir("non_concluant", [e instanceof Refus ? e.motif : "manifeste_illisible"]); }
  if (!estObjet(man) || !Array.isArray(man.ecarts)) return sortir("non_concluant", ["manifeste_invalide"]);
  if (!dateValide(man.genere_le)) return sortir("non_concluant", ["date_generation_invalide"]);
  if (man.medias === null || man.medias === undefined) return sortir("non_concluant", ["medias_non_sauvegardes"]);
  const m = man.medias;
  if (!estObjet(m)) return sortir("non_concluant", ["manifeste_invalide"]);
  if (!entierSur(m.fichiers) || !entierSur(m.octets) || !entierSur(m.echecs)) return sortir("non_concluant", ["compteurs_manifeste_invalides"]);
  if (m.detail_echecs !== undefined && !Array.isArray(m.detail_echecs)) return sortir("non_concluant", ["manifeste_invalide"]);
  const motifsArchive = [];
  if (m.echecs > 0) motifsArchive.push("echecs_de_sauvegarde");
  if (man.ecarts.length > 0) motifsArchive.push("archive_partielle");
  if (typeof m.index_sha256 !== "string" || !/^[0-9a-f]{64}$/.test(m.index_sha256)) {
    return sortir("non_concluant", ["empreinte_index_absente", ...motifsArchive]);
  }

  // ── Index, au moyen du lecteur de reprise ─────────────────────────────
  let texte;
  try { texte = lireStrict(path.join(dossier, "_storage_index.json"), "index"); }
  catch (e) { return sortir("non_concluant", [e instanceof Refus ? e.motif : "index_illisible", ...motifsArchive]); }
  const empreinte = crypto.createHash("sha256").update(texte, "utf8").digest("hex");
  if (empreinte !== m.index_sha256) return sortir("non_concluant", ["empreinte_index_divergente", ...motifsArchive]);
  const idx = RV.lireIndexMedias(texte, m.index_sha256, empreinte);
  if (!idx || idx.erreur) return sortir("non_concluant", ["index_invalide", ...motifsArchive]);
  let brut;
  try { brut = JSON.parse(texte); } catch { return sortir("non_concluant", ["index_invalide", ...motifsArchive]); }
  if (!dateValide(brut.genere_le)) return sortir("non_concluant", ["date_generation_invalide", ...motifsArchive]);
  if (brut.genere_le !== man.genere_le) return sortir("non_concluant", ["dates_generation_divergentes", ...motifsArchive]);

  // ── Intégrité des compteurs (tout l'index, tous compartiments) ───────
  const entrees = Object.entries(idx.objets);
  if (!entierSur(idx.total) || entrees.length !== idx.total) return sortir("non_concluant", ["index_invalide", ...motifsArchive]);
  let octetsTotal = 0;
  const c = {
    objets_index: entrees.length, objets_autres_compartiments: 0,
    objets_heritage: 0, octets_heritage: 0,
    depassements_seuil: 0, types_hors_liste: 0, types_non_attestes: 0, conformes: 0,
  };
  for (const [cle, v] of entrees) {
    const barre = cle.indexOf("/");
    if (barre < 1 || barre === cle.length - 1 || !entierSur(v.taille)) return sortir("non_concluant", ["index_invalide", ...motifsArchive]);
    octetsTotal += v.taille;
    if (!Number.isSafeInteger(octetsTotal)) return sortir("non_concluant", ["index_invalide", ...motifsArchive]);
    if (cle.slice(0, barre) !== COMPARTIMENT) { c.objets_autres_compartiments++; continue; }
    c.objets_heritage++;
    c.octets_heritage += v.taille;
    const depasse = v.taille > SEUIL_OCTETS;
    // Le type ne se lit QUE dans `mime_type`, jamais dans une extension.
    const atteste = Object.prototype.hasOwnProperty.call(v, "mime_type") && typeof v.mime_type === "string" && v.mime_type !== "";
    const horsListe = atteste && !TYPES_MIME.includes(v.mime_type);
    if (depasse) c.depassements_seuil++;
    if (!atteste) c.types_non_attestes++;
    else if (horsListe) c.types_hors_liste++;
    if (!depasse && atteste && !horsListe) c.conformes++;
  }
  if (m.fichiers !== idx.total || m.octets !== octetsTotal) return sortir("non_concluant", ["compteurs_incoherents", ...motifsArchive], c);
  if (motifsArchive.length) return sortir("non_concluant", motifsArchive, c);
  if (c.objets_heritage === 0) return sortir("non_concluant", ["aucun_objet_historique"], c);

  // ── Verdict : établi, absent de preuve, ou compatible ─────────────────
  const etablis = [];
  if (c.depassements_seuil) etablis.push("depassement_seuil");
  if (c.types_hors_liste) etablis.push("type_hors_liste");
  if (etablis.length) return sortir("incompatible", c.types_non_attestes ? [...etablis, "type_non_atteste"] : etablis, c);
  if (c.types_non_attestes) return sortir("non_concluant", ["type_non_atteste"], c);
  return sortir("compatible", ["hypothese_respectee"], c);
}

if (require.main === module) {
  try { verifier(process.argv.slice(2)); }
  catch { sortir("non_concluant", ["erreur_interne"]); }
}

module.exports = { COMPARTIMENT, SEUIL_OCTETS, TYPES_MIME };
