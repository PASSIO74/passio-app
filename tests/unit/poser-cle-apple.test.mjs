// scripts/poser-cle-apple.mjs (2026-12-22) — le choix du fichier et la lecture du verdict d'Apple.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { choisirCle, verdictApple, verdictConnexion } from "../../scripts/poser-cle-apple.mjs";

test("① une seule clé possible, sinon on s'arrête : jamais un choix au hasard", () => {
  assert.equal(choisirCle(["photo.jpg", "AuthKey_ABCDE12345.p8"]).id, "ABCDE12345");
  assert.equal(choisirCle(["AuthKey_ABCDE12345.p8", "AuthKey_ABCDE12345 (1).p8"]).id, "ABCDE12345", "deux copies de la même");
  assert.throws(() => choisirCle(["AuthKey_ABCDE12345.p8", "AuthKey_ZZZZZ99999.p8"]), /plusieurs clés/);
  assert.throws(() => choisirCle(["authkey.p8", "AuthKey_abc.p8"]), /aucun fichier/);
});

test("② seul « BadDeviceToken » prouve la clé", () => {
  assert.equal(verdictApple(400, "BadDeviceToken").ok, true);
  for (const [s, m] of [[403, "InvalidProviderToken"], [400, "TopicDisallowed"], [200, ""], [503, undefined]]) {
    assert.equal(verdictApple(s, m).ok, false);
    assert.ok(verdictApple(s, m).dire);
  }
});

test("② bis — « Sign in with Apple » : seul « invalid_grant » le prouve", () => {
  assert.equal(verdictConnexion("invalid_grant").ok, true);
  for (const e of ["invalid_client", undefined, "http503"]) assert.equal(verdictConnexion(e).ok, false);
  assert.match(verdictConnexion("invalid_client").dire, /Sign in with Apple/);
});

test("③ la clé n'est jamais imprimée", () => {
  const src = fs.readFileSync("scripts/poser-cle-apple.mjs", "utf8");
  for (const l of src.split("\n").filter((x) => /console\.|new Error\(/.test(x))) assert.doesNotMatch(l, /secrets\b|config\.corps|\bjeton \+|r\.text\(\)/, l.trim());
});
