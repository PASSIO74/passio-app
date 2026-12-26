// Contrôle préparatoire du plafond des médias historiques (#1516) :
// outils/verifier-plafond-heritage.js, lancé TEL QUEL (comme le fera un
// responsable), sur des archives SYNTHÉTIQUES fabriquées dans un dossier
// temporaire au format de scripts/sauvegarde-donnees.js. Aucune donnée réelle,
// aucun réseau.
//
// Ce qu'on verrouille : seuil inclus (24 Mio) et dépassement d'un octet ; type
// absent (non concluant, même avec une extension), type hors liste (établi) ;
// autres compartiments ignorés ; empreinte, index, dates, totaux et échecs ;
// exception de lecture ; et AUCUNE fuite (nom d'objet, chemin, projet, message
// d'erreur brut) sur stdout comme sur stderr.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUTIL = path.join(RACINE, "outils", "verifier-plafond-heritage.js");
const SEUIL = 24 * 1024 * 1024;
const CANARI = "CANARI_SECRET_7f3a";
const GENERE = "2026-11-20T03:00:00.000Z";
const MD5 = "0123456789abcdef0123456789abcdef";

const dossiers = [];
after(() => { for (const d of dossiers) fs.rmSync(d, { recursive: true, force: true }); });
function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "plafond-heritage-" + CANARI + "-"));
  dossiers.push(d);
  return d;
}

// Une entrée par objet : [clé, taille, mime_type | undefined].
function archive(objets, opts = {}) {
  const d = tmp();
  const index = {};
  for (const [cle, taille, mime] of objets) {
    index[cle] = mime === undefined ? { taille, md5: MD5 } : { taille, md5: MD5, mime_type: mime };
  }
  const corps = { format: "passio-index-medias/1", genere_le: opts.genereIndex ?? GENERE, total: opts.total ?? objets.length, objets: index };
  const texteIndex = JSON.stringify(corps, null, 1);
  const octets = objets.reduce((s, o) => s + o[1], 0);
  const medias = {
    fichiers: objets.length, octets, echecs: 0, detail_echecs: [],
    index_sha256: createHash("sha256").update(texteIndex, "utf8").digest("hex"),
    proprietaires_lus: objets.length, proprietaires_inventaire: "complet",
    ...(opts.medias || {}),
  };
  const manifeste = {
    genere_le: GENERE, projet: "https://" + CANARI + ".exemple.invalid",
    vues_ecartees: [], observabilite_incluse: false, tables: {}, ecarts: [],
    medias, ...(opts.manifeste || {}),
  };
  fs.writeFileSync(path.join(d, "manifeste.json"), JSON.stringify(manifeste, null, 1));
  if (!opts.sansIndex) fs.writeFileSync(path.join(d, "_storage_index.json"), opts.texteIndex ?? texteIndex);
  return d;
}

const CLES_RAPPORT = ["outil", "portee", "compartiment", "hypothese", "verdict", "motifs", "compteurs"].sort();
function lancer(args, extraNode = []) {
  const r = spawnSync(process.execPath, [...extraNode, OUTIL, ...args], { encoding: "utf8", cwd: os.tmpdir() });
  const stdout = r.stdout || "", stderr = r.stderr || "";
  // Absence de fuite, à CHAQUE lancement.
  for (const interdit of [CANARI, os.tmpdir(), ...args.filter(Boolean)]) {
    assert.ok(!stdout.includes(interdit) && !stderr.includes(interdit), "fuite dans la sortie : " + stdout + stderr);
  }
  assert.equal(stderr, "", "stderr doit rester vide");
  const json = JSON.parse(stdout);
  assert.deepEqual(Object.keys(json).sort(), CLES_RAPPORT);
  assert.equal(json.compartiment, "content-heritage-prive");
  assert.equal(json.hypothese.seuil_octets, SEUIL);
  assert.equal(json.hypothese.seuil_inclus, true);
  assert.match(json.portee, /ne valide ni une restauration reelle ni les octets/);
  for (const m of json.motifs) assert.match(m, /^[a-z_]+$/);
  if (json.compteurs) for (const v of Object.values(json.compteurs)) assert.ok(Number.isSafeInteger(v) && v >= 0);
  return { code: r.status, json };
}

const H = (n) => "content-heritage-prive/" + CANARI + "/objet-" + n;

test("compatible : seuil EXACT inclus, taille nulle, dix types ; autres compartiments ignorés", () => {
  const d = archive([
    [H(1) + ".jpg", SEUIL, "image/jpeg"],
    [H(2), 0, "audio/mpeg"],
    [H(3), 1234, "video/webm"],
    ["content-protected/" + CANARI + "/gros.pdf", SEUIL * 3, "application/pdf"],
    ["content/" + CANARI + "/sans-type", 10],
  ]);
  const r = lancer([d]);
  assert.equal(r.code, 0);
  assert.equal(r.json.verdict, "compatible");
  assert.deepEqual(r.json.motifs, ["hypothese_respectee"]);
  assert.equal(r.json.compteurs.objets_index, 5);
  assert.equal(r.json.compteurs.objets_autres_compartiments, 2);
  assert.equal(r.json.compteurs.objets_heritage, 3);
  assert.equal(r.json.compteurs.octets_heritage, SEUIL + 1234);
  assert.equal(r.json.compteurs.conformes, 3);
  assert.equal(r.json.compteurs.depassements_seuil, 0);
});

test("dépassement d'UN octet : incompatibilité établie, code 1", () => {
  const r = lancer([archive([[H(1), SEUIL + 1, "video/mp4"], [H(2), 10, "image/png"]])]);
  assert.equal(r.code, 1);
  assert.equal(r.json.verdict, "incompatible");
  assert.deepEqual(r.json.motifs, ["depassement_seuil"]);
  assert.equal(r.json.compteurs.depassements_seuil, 1);
  assert.equal(r.json.compteurs.conformes, 1);
});

test("type ABSENT : non concluant, même avec une extension .jpg", () => {
  const r = lancer([archive([[H(1) + ".jpg", 100], [H(2), 10, "image/png"]])]);
  assert.equal(r.code, 2);
  assert.equal(r.json.verdict, "non_concluant");
  assert.deepEqual(r.json.motifs, ["type_non_atteste"]);
  assert.equal(r.json.compteurs.types_non_attestes, 1);
});

test("type vide : non attesté", () => {
  const r = lancer([archive([[H(1), 100, ""]])]);
  assert.equal(r.code, 2);
  assert.deepEqual(r.json.motifs, ["type_non_atteste"]);
});

test("type HORS LISTE : incompatibilité établie (distincte d'une absence de preuve)", () => {
  const r = lancer([archive([[H(1), 100, "image/svg+xml"], [H(2), 100]])]);
  assert.equal(r.code, 1);
  assert.equal(r.json.verdict, "incompatible");
  assert.deepEqual(r.json.motifs, ["type_hors_liste", "type_non_atteste"]);
  assert.equal(r.json.compteurs.types_hors_liste, 1);
  assert.equal(r.json.compteurs.types_non_attestes, 1);
});

test("aucun objet historique (compartiments voisins seulement) : non concluant", () => {
  const r = lancer([archive([
    ["content-protected/a/b", SEUIL + 5, "image/jpeg"],
    ["content-heritage-prive-bis/a", 10, "image/jpeg"],
    ["content-heritage/a", 10, "image/jpeg"],
    ["Content-Heritage-Prive/a", 10, "image/jpeg"],
  ])]);
  assert.equal(r.code, 2);
  assert.deepEqual(r.json.motifs, ["aucun_objet_historique"]);
  assert.equal(r.json.compteurs.objets_heritage, 0);
  assert.equal(r.json.compteurs.objets_autres_compartiments, 4);
});

test("index absent, empreinte absente, index altéré : non concluant", () => {
  let r = lancer([archive([[H(1), 1, "image/gif"]], { sansIndex: true })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["index_absent"]); assert.equal(r.json.compteurs, null);
  r = lancer([archive([[H(1), 1, "image/gif"]], { medias: { index_sha256: undefined } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["empreinte_index_absente"]);
  r = lancer([archive([[H(1), 1, "image/gif"]], { texteIndex: "{\"format\":\"passio-index-medias/1\"}" })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["empreinte_index_divergente"]);
});

test("index tronqué (total ≠ entrées) ou taille non entière : index invalide", () => {
  let r = lancer([archive([[H(1), 1, "image/gif"]], { total: 2 })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["index_invalide"]);
  for (const t of [-1, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
    r = lancer([archive([[H(1), t, "image/gif"]], { medias: { octets: 0 } })]);
    assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["index_invalide"]);
  }
});

test("compteurs du manifeste incohérents (fichiers, octets) : non concluant", () => {
  let r = lancer([archive([[H(1), 10, "image/gif"]], { medias: { fichiers: 2 } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["compteurs_incoherents"]);
  r = lancer([archive([[H(1), 10, "image/gif"]], { medias: { octets: 11 } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["compteurs_incoherents"]);
  r = lancer([archive([[H(1), 10, "image/gif"]], { medias: { octets: "10" } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["compteurs_manifeste_invalides"]);
});

test("archive partielle : échecs ou écarts, même avec des objets compatibles", () => {
  let r = lancer([archive([[H(1), 10, "image/gif"]], { medias: { echecs: 1 } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["echecs_de_sauvegarde"]);
  r = lancer([archive([[H(1), 10, "image/gif"]], { manifeste: { ecarts: [{ table: "_storage", attendu: 2, exporte: 1 }] } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["archive_partielle"]);
  r = lancer([archive([], { manifeste: { medias: null } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["medias_non_sauvegardes"]);
});

test("dates de génération : invalide ou divergente entre manifeste et index", () => {
  let r = lancer([archive([[H(1), 10, "image/gif"]], { genereIndex: "2026-11-21T03:00:00.000Z" })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["dates_generation_divergentes"]);
  r = lancer([archive([[H(1), 10, "image/gif"]], { manifeste: { genere_le: "hier" } })]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["date_generation_invalide"]);
});

test("fichiers manquants ou illisibles : JSON à motif fixe, jamais l'erreur brute", () => {
  let d = tmp();
  let r = lancer([d]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["manifeste_absent"]);
  d = tmp(); fs.mkdirSync(path.join(d, "manifeste.json"));
  r = lancer([d]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["manifeste_illisible"]);
  d = tmp(); fs.writeFileSync(path.join(d, "manifeste.json"), "{ tronqué " + CANARI);
  r = lancer([d]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["manifeste_illisible"]);
  r = lancer([path.join(os.tmpdir(), "absent-" + CANARI)]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["dossier_illisible"]);
});

test("exception de lecture (fs.readSync qui lève) : non concluant, message non recopié", () => {
  const pre = path.join(tmp(), "lecture-qui-leve.cjs");
  fs.writeFileSync(pre, `const fs = require("node:fs");
fs.readSync = function () { throw new Error("${CANARI} EIO " + __filename); };\n`);
  const r = lancer([archive([[H(1), 10, "image/gif"]])], ["--require", pre]);
  assert.equal(r.code, 2);
  assert.deepEqual(r.json.motifs, ["manifeste_illisible"]);
});

test("liens symboliques refusés (dossier, manifeste, index)", { skip: process.platform === "win32" }, () => {
  const vrai = archive([[H(1), 10, "image/gif"]]);
  const lienDossier = path.join(tmp(), "lien");
  fs.symlinkSync(vrai, lienDossier);
  let r = lancer([lienDossier]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["lien_refuse"]);
  for (const nom of ["manifeste.json", "_storage_index.json"]) {
    const d = tmp();
    for (const f of ["manifeste.json", "_storage_index.json"]) {
      if (f === nom) fs.symlinkSync(path.join(vrai, f), path.join(d, f));
      else fs.copyFileSync(path.join(vrai, f), path.join(d, f));
    }
    r = lancer([d]);
    assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["lien_refuse"]);
  }
});

test("arguments : aucun, deux, ou une URL → refus, sans chemin par défaut", () => {
  let r = lancer([]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["argument_invalide"]);
  r = lancer([tmp(), tmp()]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["argument_invalide"]);
  r = lancer(["https://exemple.invalid/archive"]);
  assert.equal(r.code, 2); assert.deepEqual(r.json.motifs, ["argument_invalide"]);
});

test("lecture seule : le dossier n'est pas modifié", () => {
  const d = archive([[H(1), 10, "image/gif"]]);
  const etat = () => fs.readdirSync(d).sort().map((f) => { const s = fs.statSync(path.join(d, f)); return [f, s.size, s.mtimeMs]; });
  const avant = etat();
  const r = lancer([d]);
  assert.equal(r.code, 0);
  assert.deepEqual(etat(), avant);
});

test("les dix types recopiés = clés d'EXTENSIONS de scripts/lib/reprise-medias-proteges.js", async () => {
  const src = fs.readFileSync(path.join(RACINE, "scripts", "lib", "reprise-medias-proteges.js"), "utf8");
  const bloc = /const EXTENSIONS = new Map\(Object\.entries\(\{([\s\S]*?)\}\)\)/.exec(src);
  assert.ok(bloc, "EXTENSIONS introuvable dans la référence");
  const attendus = [...bloc[1].matchAll(/"([a-z]+\/[a-z0-9.+-]+)"\s*:/g)].map((m) => m[1]);
  assert.equal(attendus.length, 10);
  const { createRequire } = await import("node:module");
  const outil = createRequire(import.meta.url)(OUTIL);
  assert.deepEqual([...outil.TYPES_MIME].sort(), attendus.sort());
  assert.equal(outil.SEUIL_OCTETS, 25165824);
});
