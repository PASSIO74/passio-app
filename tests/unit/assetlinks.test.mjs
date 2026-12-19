// Lien app Android ↔ site (2026-12-19) — .well-known/assetlinks.json.
// Chrome ne retire la barre d'adresse de l'app du Play Store que si ce fichier,
// servi par le site, nomme le paquet de l'app et l'empreinte de sa clé de signature.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const racine = path.resolve(import.meta.dirname, "..", "..");
const liens = JSON.parse(fs.readFileSync(path.join(racine, ".well-known", "assetlinks.json"), "utf8"));

test("① une déclaration : toutes les adresses du site, pour le paquet de l'app", () => {
  assert.equal(liens.length, 1);
  assert.deepEqual(liens[0].relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(liens[0].target.namespace, "android_app");
  assert.equal(liens[0].target.package_name, "fr.passio.app");
});

test("② chaque empreinte est un SHA-256 en majuscules, octets séparés par « : »", () => {
  const e = liens[0].target.sha256_cert_fingerprints;
  assert.ok(e.length >= 1);
  for (const x of e) assert.match(x, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test("③ le build copie le fichier dans dist/.well-known/", () => {
  const build = fs.readFileSync(path.join(racine, "scripts", "build.js"), "utf8");
  assert.match(build, /copyFileSync\(lienAndroid, path\.join\(path\.dirname\(outPath\), "\.well-known", "assetlinks\.json"\)\)/);
});
