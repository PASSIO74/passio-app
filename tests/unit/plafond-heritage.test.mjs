// ═══════════════════════════════════════════════════════════════════════════
// outils/verifier-plafond-heritage.js — contrôle préparatoire en lecture seule.
//
// Toutes les archives sont des FIXTURES SYNTHÉTIQUES écrites dans un dossier
// temporaire, au format de scripts/sauvegarde-donnees.js. Aucune vraie
// archive, aucun réseau, aucun partage : les chemins réseau et de périphérique
// sont refusés AVANT toute opération de fichier, et ces cas-là sont joués avec
// une doublure de `fs` qui lève au moindre appel.
// ═══════════════════════════════════════════════════════════════════════════
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUTIL = path.join(racine, "outils", "verifier-plafond-heritage.js");
const O = require(OUTIL);

const SEUIL = 24 * 1024 * 1024;
const H = "content-heritage-prive";
const DATE = "2026-11-20T03:04:05.678Z";
const SECRET = "fuiteSecrete7Q";

// realpath : sur macOS, os.tmpdir() passe par un lien (/var → /private/var).
const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "plafond-heritage-"));
after(() => fs.rmSync(base, { recursive: true, force: true }));
let n = 0;
const nouveauDossier = (suffixe = "") => { const d = path.join(base, "a" + (++n) + suffixe); fs.mkdirSync(d); return d; };

const md5 = (s) => crypto.createHash("md5").update(s).digest("hex");
const sha256 = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const objet = (taille, mime) => (mime === undefined ? { taille, md5: md5(String(taille)) } : { taille, md5: md5(String(taille)), mime_type: mime });

// Le format habituel : celui qu'écrit `sauvegarder()` (index en JSON indenté
// d'un espace, empreinte sha256 du texte, compteurs de couverture).
function archive(objets, { manifeste = (m) => m, index = (i) => i, texteIndex, sansManifeste, sansIndex, dossier } = {}) {
  const d = dossier || nouveauDossier();
  const idx = index({ format: "passio-index-medias/1", genere_le: DATE, total: Object.keys(objets).length, objets });
  const texte = texteIndex !== undefined ? texteIndex : JSON.stringify(idx, null, 1);
  const tailles = Object.values(objets).reduce((s, o) => s + o.taille, 0);
  const total = Object.keys(objets).length;
  const man = manifeste({
    genere_le: DATE, projet: "https://projet-fictif.invalid", vues_ecartees: [], observabilite_incluse: false,
    tables: {}, ecarts: [], schemas_prives: null,
    medias: {
      fichiers: total, octets: tailles, echecs: 0, detail_echecs: [],
      index_sha256: sha256(JSON.stringify(idx, null, 1)),
      proprietaires_lus: total, proprietaires_inventaire: "complet",
      proprietaires_explicites: total, proprietaires_nuls: 0,
      proprietaires_non_releves: 0, proprietaires_non_releves_noms: [],
      proprietaires_sha256: sha256("inventaire fictif"),
    },
    comptes: null,
  });
  if (!sansIndex) fs.writeFileSync(path.join(d, "_storage_index.json"), texte);
  if (!sansManifeste) fs.writeFileSync(path.join(d, "manifeste.json"), typeof man === "string" ? man : JSON.stringify(man, null, 1));
  return d;
}

function lancer(...args) {
  const r = spawnSync(process.execPath, [OUTIL, ...args], { encoding: "utf8", cwd: base });
  assert.equal(r.stderr, "", "aucune sortie d'erreur brute");
  return { code: r.status, sortie: JSON.parse(r.stdout), brut: r.stdout };
}

const valides = () => ({
  [H + "/2019/a.jpg"]: objet(1000, "image/jpeg"),
  [H + "/2019/b"]: objet(2000, "video/mp4"),
  [H + "/2020/c.ogg"]: objet(3000, "audio/ogg"),
  "content/u1/photo.png": objet(500, "image/png"),
});

function attendre(r, code, verdict, motifs) {
  assert.equal(r.code, code, JSON.stringify(r.sortie));
  assert.equal(r.sortie.verdict, verdict);
  assert.deepEqual(r.sortie.motifs, [...motifs].sort());
}

// ── Format habituel et seuil ──────────────────────────────────────────────
test("format habituel de la sauvegarde : compatible, compteurs globaux seulement", () => {
  const r = lancer(archive(valides()));
  attendre(r, 0, "compatible", []);
  assert.deepEqual(r.sortie.compteurs, {
    objets_index: 4, objets_historiques: 3, sous_seuil_inclus: 3, depassements: 0,
    types_admis: 3, types_hors_liste: 0, types_absents: 0, types_illisibles: 0,
  });
  assert.equal(r.sortie.seuil_octets, 25165824);
  assert.equal(r.sortie.seuil_inclus, true);
  assert.equal(r.sortie.compartiment, H);
  assert.equal(r.sortie.portee, "metadonnees_seulement");
  assert.match(r.sortie.avertissement, /ne valide ni une restauration réelle ni les octets/);
});

test("exactement 24 Mio : compatible ; un octet de plus : incompatibilité établie", () => {
  const auSeuil = lancer(archive({ [H + "/x"]: objet(SEUIL, "video/webm") }));
  attendre(auSeuil, 0, "compatible", []);
  assert.equal(auSeuil.sortie.compteurs.sous_seuil_inclus, 1);
  const dessus = lancer(archive({ [H + "/x"]: objet(SEUIL + 1, "video/webm"), [H + "/y"]: objet(10, "image/gif") }));
  attendre(dessus, 1, "incompatible", ["depassement_seuil"]);
  assert.equal(dessus.sortie.compteurs.depassements, 1);
  assert.equal(dessus.sortie.compteurs.sous_seuil_inclus, 1);
});

test("les dix types acceptés, tous attestés : compatible", () => {
  const objets = {};
  O.TYPES_ADMIS.forEach((t, i) => { objets[H + "/t" + i] = objet(i + 1, t); });
  const r = lancer(archive(objets));
  attendre(r, 0, "compatible", []);
  assert.equal(r.sortie.compteurs.types_admis, 10);
});

// ── Types : hors liste attesté ≠ type inconnu ─────────────────────────────
test("type absent : non concluant, rien n'est déduit de l'extension", () => {
  const r = lancer(archive({ [H + "/photo.jpg"]: objet(10), [H + "/b"]: objet(10, "image/png") }));
  attendre(r, 2, "non_concluant", ["type_absent"]);
  assert.equal(r.sortie.compteurs.types_absents, 1);
});

test("type attesté hors liste : incompatible ; type illisible : non concluant", () => {
  const hors = lancer(archive({ [H + "/a.jpg"]: objet(10, "image/heic") }));
  attendre(hors, 1, "incompatible", ["type_hors_liste"]);
  assert.equal(hors.sortie.compteurs.types_hors_liste, 1);
  for (const mime of ["IMAGE/JPEG", "jpeg", "", 42, null]) {
    const r = lancer(archive({ [H + "/a.jpg"]: objet(10, mime) }));
    attendre(r, 2, "non_concluant", ["type_illisible"]);
  }
  // Un type inconnu à côté d'un dépassement établi : le dépassement reste établi.
  const mixte = lancer(archive({ [H + "/a"]: objet(SEUIL + 1, "image/png"), [H + "/b"]: objet(1) }));
  attendre(mixte, 2, "non_concluant", ["depassement_seuil", "type_absent"]);
  assert.equal(mixte.sortie.compteurs.depassements, 1);
});

// ── Autres compartiments ─────────────────────────────────────────────────
test("les autres compartiments ne sont pas comparés à l'hypothèse", () => {
  const r = lancer(archive({
    [H + "/a"]: objet(5, "image/png"),
    "content-protected/u/a/original.mp4": objet(SEUIL * 2, "video/mp4"),
    [H + "-bis/gros"]: objet(SEUIL * 3, "application/zip"),
    ["x" + H + "/gros"]: objet(SEUIL * 3),
  }));
  attendre(r, 0, "compatible", []);
  assert.equal(r.sortie.compteurs.objets_historiques, 1);
  assert.equal(r.sortie.compteurs.objets_index, 4);
});

test("aucun objet historique : non concluant", () => {
  attendre(lancer(archive({ "content/u/a.png": objet(5, "image/png") })), 2, "non_concluant", ["aucun_objet_historique"]);
  attendre(lancer(archive({})), 2, "non_concluant", ["aucun_objet_historique"]);
});

// ── Intégrité de l'index ─────────────────────────────────────────────────
test("index modifié après la sauvegarde : empreinte discordante", () => {
  const d = archive(valides());
  const f = path.join(d, "_storage_index.json");
  const idx = JSON.parse(fs.readFileSync(f, "utf8"));
  idx.objets[H + "/2019/a.jpg"].taille = 999;
  fs.writeFileSync(f, JSON.stringify(idx, null, 1));
  const r = lancer(d);
  assert.equal(r.code, 2);
  assert.equal(r.sortie.verdict, "non_concluant");
  assert.ok(r.sortie.motifs.includes("empreinte_index_discordante"));
});

test("empreinte absente ou mal formée : jamais compatible", () => {
  for (const [v, motif] of [[undefined, "empreinte_index_absente"], [null, "empreinte_index_absente"], ["", "empreinte_index_absente"], ["ABC", "empreinte_index_invalide"], [42, "empreinte_index_invalide"]]) {
    const r = lancer(archive(valides(), { manifeste: (m) => { m.medias.index_sha256 = v; return m; } }));
    attendre(r, 2, "non_concluant", [motif]);
  }
});

test("index absent, manifeste absent, les deux absents : non concluant, JSON quand même", () => {
  attendre(lancer(archive(valides(), { sansIndex: true })), 2, "non_concluant", ["index_absent"]);
  attendre(lancer(archive(valides(), { sansManifeste: true })), 2, "non_concluant", ["manifeste_absent"]);
  const vide = lancer(nouveauDossier());
  attendre(vide, 2, "non_concluant", ["index_absent", "manifeste_absent"]);
  assert.equal(vide.sortie.compteurs, null);
});

test("archive partielle ou tronquée : non concluant", () => {
  // total annoncé > entrées présentes
  attendre(lancer(archive(valides(), { index: (i) => ({ ...i, total: i.total + 1 }) })), 2, "non_concluant", ["index_invalide"]);
  // fichier coupé en plein milieu
  const texte = JSON.stringify({ format: "passio-index-medias/1", genere_le: DATE, total: 1, objets: { [H + "/a"]: objet(1, "image/png") } }, null, 1);
  const r = lancer(archive(valides(), { texteIndex: texte.slice(0, texte.length / 2) }));
  assert.deepEqual(r.sortie.motifs, ["index_json_invalide"]);
  assert.equal(r.code, 2);
  attendre(lancer(archive(valides(), { index: (i) => ({ ...i, format: "autre/1" }) })), 2, "non_concluant", ["index_invalide"]);
});

test("liste d'objets invalide : tableau, clé sans compartiment, entrée non objet", () => {
  attendre(lancer(archive(valides(), { index: (i) => ({ ...i, objets: [objet(1, "image/png")], total: 1 }) })), 2, "non_concluant", ["liste_objets_invalide"]);
  attendre(lancer(archive({ "sans-barre": objet(1, "image/png"), [H + "/a"]: objet(1, "image/png") })), 2, "non_concluant", ["liste_objets_invalide"]);
  attendre(lancer(archive({ [H + "/"]: objet(1, "image/png") })), 2, "non_concluant", ["liste_objets_invalide"]);
  attendre(lancer(archive({ [H + "/a"]: objet(1, "image/png") }, { index: (i) => ({ ...i, objets: { [H + "/a"]: 5 } }) })), 2, "non_concluant", ["index_invalide"]);
});

test("tailles : entières, sûres, positives ou nulles", () => {
  for (const t of [-1, 1.5, 2 ** 53]) {
    // Le total du manifeste reste un entier valide : seule la taille de l'index est en cause.
    attendre(lancer(archive({ [H + "/a"]: objet(t, "image/png") }, { manifeste: (m) => { m.medias.octets = 0; return m; } })), 2, "non_concluant", ["taille_invalide"]);
  }
  attendre(lancer(archive({ [H + "/a"]: objet(0, "image/png") })), 0, "compatible", []);
});

test("totaux du manifeste incohérents avec l'index", () => {
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.fichiers += 1; return m; } })), 2, "non_concluant", ["totaux_fichiers_incoherents"]);
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.octets -= 1; return m; } })), 2, "non_concluant", ["totaux_octets_incoherents"]);
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.octets = "6500"; return m; } })), 2, "non_concluant", ["compteur_invalide"]);
});

// ── Échecs, journal, inventaire, compteurs ────────────────────────────────
test("compteur d'échecs positif ou journal non vide : jamais compatible", () => {
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.echecs = 1; return m; } })), 2, "non_concluant", ["echecs_signales"]);
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.detail_echecs = [{ seau: H, chemin: SECRET, http: 500 }]; return m; } })), 2, "non_concluant", ["journal_echecs_non_vide"]);
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.ecarts = [{ table: "_storage", attendu: 2, exporte: 1 }]; return m; } })), 2, "non_concluant", ["ecarts_signales"]);
});

test("inventaire des propriétaires incomplet ou compteurs incohérents", () => {
  for (const etat of ["incomplet", "indisponible"]) {
    attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.proprietaires_inventaire = etat; return m; } })), 2, "non_concluant", ["inventaire_proprietaires_incomplet"]);
  }
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.proprietaires_explicites -= 1; return m; } })), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
  attendre(lancer(archive(valides(), { manifeste: (m) => { m.medias.proprietaires_non_releves = 1; m.medias.proprietaires_explicites -= 1; return m; } })), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
});

// Régression du banc sur fae1add : un inventaire « complet » dont les lignes
// lues ne couvrent pas les objets archivés, ou qui nomme des objets non
// relevés, ne peut pas rendre un verdict favorable.
test("couverture des propriétaires : lignes lues et liste des non relevés", () => {
  const dix = () => {
    const objets = {};
    for (let i = 0; i < 10; i++) objets[H + "/o" + i] = objet(i + 1, "image/png");
    return objets;
  };
  // Dix objets, tous propriétaires nuls.
  const nuls = (lus, autre = (m) => m) => archive(dix(), { manifeste: (m) => {
    m.medias.proprietaires_explicites = 0;
    m.medias.proprietaires_nuls = 10;
    m.medias.proprietaires_lus = lus;
    return autre(m);
  } });
  for (const lus of [0, 9]) attendre(lancer(nuls(lus)), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
  for (const lus of [10, 11]) attendre(lancer(nuls(lus)), 0, "compatible", []);

  // Liste non vide malgré un compteur de non relevés à zéro.
  attendre(lancer(nuls(10, (m) => { m.medias.proprietaires_non_releves_noms = [SECRET]; return m; })), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
  // Liste omise.
  attendre(lancer(nuls(10, (m) => { delete m.medias.proprietaires_non_releves_noms; return m; })), 2, "non_concluant", ["metadonnees_manquantes"]);
  // Liste de mauvaise forme.
  for (const v of [null, "", 0, {}, SECRET]) {
    const r = lancer(nuls(10, (m) => { m.medias.proprietaires_non_releves_noms = v; return m; }));
    attendre(r, 2, "non_concluant", ["manifeste_forme_invalide"]);
    assert.ok(!r.brut.includes(SECRET));
  }
  // Compteur de lignes lues absent ou de mauvaise forme.
  attendre(lancer(nuls(10, (m) => { delete m.medias.proprietaires_lus; return m; })), 2, "non_concluant", ["metadonnees_manquantes"]);
  for (const lus of [null, "10", -1, 10.5]) attendre(lancer(nuls(lus)), 2, "non_concluant", ["compteur_invalide"]);

  // Cas mixte : explicites + nuls.
  const mixte = (lus) => archive(dix(), { manifeste: (m) => {
    m.medias.proprietaires_explicites = 4;
    m.medias.proprietaires_nuls = 6;
    m.medias.proprietaires_lus = lus;
    return m;
  } });
  attendre(lancer(mixte(9)), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
  attendre(lancer(mixte(4)), 2, "non_concluant", ["compteurs_proprietaires_incoherents"]);
  attendre(lancer(mixte(10)), 0, "compatible", []);
  attendre(lancer(mixte(12)), 0, "compatible", []);
});

test("métadonnées manquantes ou médias absents : non concluant", () => {
  for (const champ of ["detail_echecs", "echecs", "fichiers", "proprietaires_inventaire", "proprietaires_sha256", "proprietaires_nuls"]) {
    const r = lancer(archive(valides(), { manifeste: (m) => { delete m.medias[champ]; return m; } }));
    assert.equal(r.code, 2, champ);
    assert.ok(r.sortie.motifs.includes("metadonnees_manquantes"), champ);
  }
  attendre(lancer(archive(valides(), { manifeste: (m) => { delete m.ecarts; return m; } })), 2, "non_concluant", ["metadonnees_manquantes"]);
  const sans = lancer(archive(valides(), { manifeste: (m) => ({ ...m, medias: null }) }));
  assert.equal(sans.code, 2);
  assert.ok(sans.sortie.motifs.includes("medias_absents"));
  attendre(lancer(archive(valides(), { manifeste: () => "{pas du json" })), 2, "non_concluant", ["manifeste_json_invalide"]);
  attendre(lancer(archive(valides(), { manifeste: () => "[]" })), 2, "non_concluant", ["manifeste_forme_invalide"]);
});

// ── Dates ────────────────────────────────────────────────────────────────
test("date calendrier impossible, dates discordantes, date future", () => {
  for (const date of ["2026-02-30T00:00:00.000Z", "2026-13-01T00:00:00.000Z", "2026-11-20T24:00:00.000Z", "20/11/2026", 1700000000000]) {
    attendre(lancer(archive(valides(), { manifeste: (m) => ({ ...m, genere_le: date }) })), 2, "non_concluant", ["date_generation_invalide"]);
  }
  attendre(lancer(archive(valides(), { index: (i) => ({ ...i, genere_le: "2025-02-29T00:00:00.000Z" }), manifeste: (m) => m })), 2, "non_concluant", ["date_generation_invalide"]);
  attendre(lancer(archive(valides(), { index: (i) => ({ ...i, genere_le: "2026-11-19T03:04:05.678Z" }) })), 2, "non_concluant", ["dates_discordantes"]);
  const futur = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  attendre(lancer(archive(valides(), { manifeste: (m) => ({ ...m, genere_le: futur }), index: (i) => ({ ...i, genere_le: futur }) })), 2, "non_concluant", ["date_generation_future"]);
});

// ── Chemins ──────────────────────────────────────────────────────────────
const fsPiege = new Proxy({}, { get() { throw new Error("opération de fichier interdite : " + SECRET); } });

test("argument unique exigé, aucun chemin par défaut", () => {
  attendre(lancer(), 2, "non_concluant", ["argument_unique_requis"]);
  const d = archive(valides());
  attendre(lancer(d, d), 2, "non_concluant", ["argument_unique_requis"]);
  assert.equal(O.examiner([], { fs: fsPiege }).rapport.motifs[0], "argument_unique_requis");
});

test("URL, partages Windows et chemins de périphérique refusés AVANT toute opération de fichier", () => {
  const refuses = [
    "https://exemple.invalid/archive", "file:///tmp/archive", "smb://serveur/partage", "ftp:archive",
    "\\\\serveur\\partage\\archive", "//serveur/partage/archive", "\\\\?\\C:\\archive", "\\\\.\\PhysicalDrive0",
    "\\\\?\\UNC\\serveur\\partage", "C:archive", "NUL", "dossier/CON.txt", "com1", "a/../b", "a\u0000b", "",
    // Les périphériques POSIX ne se reconnaissent qu'après résolution, sous POSIX.
    ...(process.platform === "win32" ? [] : ["/dev/null", "/proc/self", "/sys/kernel"]),
  ];
  for (const c of refuses) {
    // La doublure lève au premier accès : un refus qui toucherait le disque
    // tomberait en `erreur_interne`, pas en `chemin_refuse`.
    const r = O.examiner([c], { fs: fsPiege });
    assert.deepEqual(r.rapport.motifs, ["chemin_refuse"], JSON.stringify(c));
    assert.equal(r.code, 2);
    assert.ok(!JSON.stringify(r.rapport).includes(SECRET));
  }
  attendre(lancer("\\\\serveur\\partage"), 2, "non_concluant", ["chemin_refuse"]);
});

test("un fichier à la place du dossier, un dossier inexistant", () => {
  const d = archive(valides());
  attendre(lancer(path.join(d, "manifeste.json")), 2, "non_concluant", ["chemin_lien_ou_irregulier"]);
  attendre(lancer(path.join(d, "absent")), 2, "non_concluant", ["chemin_inaccessible"]);
});

test("un fichier attendu qui est un dossier : refusé", () => {
  const d = archive(valides(), { sansManifeste: true });
  fs.mkdirSync(path.join(d, "manifeste.json"));
  attendre(lancer(d), 2, "non_concluant", ["fichier_lien_ou_irregulier"]);
});

// Les systèmes sans privilège de création de lien (Windows sans mode
// développeur) sautent ces cas au lieu de les rendre verts.
function lier(cible, lien, type) {
  try { fs.symlinkSync(cible, lien, type); return true; } catch (e) {
    if (["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(e.code)) return false;
    throw e;
  }
}

test("liens refusés : dossier, parent, et chacun des deux fichiers", (t) => {
  const vraie = archive(valides());
  const lienDossier = path.join(base, "lien-dossier" + (++n));
  if (!lier(vraie, lienDossier, "dir")) { t.skip("création de lien non permise sur ce système"); return; }
  attendre(lancer(lienDossier), 2, "non_concluant", ["chemin_lien_ou_irregulier"]);

  const parent = nouveauDossier();
  const sous = path.join(parent, "archive");
  fs.mkdirSync(sous);
  archive(valides(), { dossier: sous });
  const lienParent = path.join(base, "lien-parent" + (++n));
  lier(parent, lienParent, "dir");
  attendre(lancer(path.join(lienParent, "archive")), 2, "non_concluant", ["chemin_lien_ou_irregulier"]);

  for (const nom of ["manifeste.json", "_storage_index.json"]) {
    const d = nouveauDossier();
    archive(valides(), { dossier: d });
    const ailleurs = path.join(base, "ailleurs-" + (++n));
    fs.renameSync(path.join(d, nom), ailleurs);
    lier(ailleurs, path.join(d, nom), "file");
    attendre(lancer(d), 2, "non_concluant", ["fichier_lien_ou_irregulier"]);
  }
});

test("lien physique refusé", (t) => {
  const d = archive(valides());
  try { fs.linkSync(path.join(d, "manifeste.json"), path.join(base, "dur-" + (++n))); } catch (e) {
    t.skip("lien physique non permis : " + e.code); return;
  }
  attendre(lancer(d), 2, "non_concluant", ["fichier_lien_ou_irregulier"]);
});

// ── Exceptions de lecture et absence de fuite ────────────────────────────
test("exception de lecture : non concluant, sans message brut", () => {
  const d = archive(valides());
  const fsLeve = { ...fs, readSync() { throw new Error("EIO " + SECRET + " " + d); } };
  const r = O.examiner([d], { fs: fsLeve });
  assert.equal(r.code, 2);
  assert.deepEqual(r.rapport.motifs, ["fichier_illisible"]);
  assert.ok(!JSON.stringify(r.rapport).includes(SECRET));
  assert.ok(!JSON.stringify(r.rapport).includes(d));

  const fsOpen = { ...fs, openSync() { const e = new Error(SECRET); e.code = "EACCES"; throw e; } };
  assert.deepEqual(O.examiner([d], { fs: fsOpen }).rapport.motifs, ["fichier_illisible"]);

  const fsLstat = { ...fs, lstatSync(p) { if (String(p).endsWith("_storage_index.json")) { const e = new Error(SECRET); e.code = "EACCES"; throw e; } return fs.lstatSync(p); } };
  assert.deepEqual(O.examiner([d], { fs: fsLstat }).rapport.motifs, ["fichier_illisible"]);

  // Fichier modifié pendant la lecture.
  let tour = 0;
  const fsInstable = { ...fs, lstatSync(p) { const s = fs.lstatSync(p); if (String(p).endsWith("manifeste.json") && ++tour === 2) return { ...s, isSymbolicLink: () => false, size: s.size + 1, ino: s.ino, mtimeMs: s.mtimeMs }; return s; } };
  assert.deepEqual(O.examiner([d], { fs: fsInstable }).rapport.motifs, ["fichier_instable"]);
});

test("erreur imprévue : erreur_interne, sans message brut", () => {
  const d = archive(valides());
  const fsCasse = { ...fs, lstatSync() { throw Object.assign(new TypeError(SECRET), { code: undefined }); } };
  // lstat qui lève sur le chemin : inaccessible (sans message)
  const r1 = O.examiner([d], { fs: fsCasse });
  assert.deepEqual(r1.rapport.motifs, ["chemin_inaccessible"]);
  const fsBizarre = { ...fs, lstatSync() { return null; } };
  const r2 = O.examiner([d], { fs: fsBizarre });
  assert.deepEqual(r2.rapport.motifs, ["erreur_interne"]);
  for (const r of [r1, r2]) assert.ok(!JSON.stringify(r.rapport).includes(SECRET));
});

test("aucune fuite : ni nom d'objet, ni chemin, ni projet, ni contenu, quel que soit le verdict", () => {
  const dossierSecret = nouveauDossier("-" + SECRET);
  const objets = {
    [H + "/" + SECRET + "/a.jpg"]: objet(SEUIL + 1, "image/jpeg"),
    [H + "/b-" + SECRET]: objet(1, "application/x-" + SECRET.toLowerCase()),
    ["seau-" + SECRET + "/c"]: objet(1, "image/png"),
  };
  const cas = [
    archive(objets, { dossier: dossierSecret, manifeste: (m) => ({ ...m, projet: "https://" + SECRET + ".invalid" }) }),
    archive(objets, { manifeste: (m) => { m.medias.detail_echecs = [{ seau: SECRET, chemin: SECRET, http: 503 }]; m.medias.proprietaires_non_releves_noms = [SECRET]; return m; } }),
    archive(objets, { texteIndex: "{\"" + SECRET + "\":" }),
    archive(objets, { manifeste: () => SECRET }),
  ];
  const cles = ["outil", "portee", "avertissement", "compartiment", "seuil_octets", "seuil_inclus", "types_attendus", "verdict", "motifs", "compteurs"];
  for (const d of cas) {
    const r = lancer(d);
    assert.ok(!r.brut.includes(SECRET) && !r.brut.toLowerCase().includes(SECRET.toLowerCase()), r.brut);
    assert.ok(!r.brut.includes(base), "aucun chemin local");
    assert.deepEqual(Object.keys(r.sortie), cles);
    for (const m of r.sortie.motifs) assert.ok(O.MOTIFS.includes(m), m);
    if (r.sortie.compteurs) for (const v of Object.values(r.sortie.compteurs)) assert.ok(Number.isSafeInteger(v));
  }
});

// ── Verrous de portée ────────────────────────────────────────────────────
test("les dix types sont ceux de scripts/lib/reprise-medias-proteges.js", () => {
  const source = fs.readFileSync(path.join(racine, "scripts", "lib", "reprise-medias-proteges.js"), "utf8");
  const bloc = /const EXTENSIONS = new Map\(Object\.entries\(\{([\s\S]*?)\}\)\);/.exec(source);
  assert.ok(bloc, "bloc EXTENSIONS introuvable dans la référence");
  const types = [...bloc[1].matchAll(/"([a-z]+\/[a-z0-9.+-]+)"\s*:/g)].map((m) => m[1]).sort();
  assert.equal(types.length, 10);
  assert.deepEqual([...O.TYPES_ADMIS].sort(), types);
  assert.equal(O.SEUIL_OCTETS, 25165824);
  assert.equal(O.COMPARTIMENT, "content-heritage-prive");
});

test("l'outil n'écrit rien, ne contacte rien, ne lit ni environnement ni autre fichier", () => {
  const source = fs.readFileSync(OUTIL, "utf8").replace(/^\s*\/\/.*$/gm, "");
  for (const interdit of [/\bfetch\s*\(/, /require\(["']node:(?:https?|net|tls|dgram|dns|child_process)["']\)/, /\bwrite(?:File|Sync)\b/, /\bappendFile/, /\bmkdir/, /\bunlink/, /\brename/, /\bprocess\.env\b/, /\breaddir/, /\brealpath/, /\bopenSync\([^)]*["'][wa]/]) {
    assert.ok(!interdit.test(source), String(interdit));
  }
  const requis = [...source.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(requis, ["../scripts/lib/reprise-verdicts.js", "node:crypto", "node:fs", "node:path"]);
});
