// Edge Function /geo (2026-12-01) : la ville approximative de la connexion, et rien d'autre.
// Voir netlify/edge-functions/geo.js.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import geo, { lieuDepuisGeo, config } from "../../netlify/edge-functions/geo.js";

const GEO = { city: "Lyon", subdivision: { code: "ARA", name: "Auvergne-Rhône-Alpes" }, country: { code: "FR", name: "France" }, latitude: 45.76, longitude: 4.83, timezone: "Europe/Paris" };

test("① POST : ville, région, code pays — ni latitude, ni longitude, ni IP", async () => {
  const r = await geo(new Request("https://passio.test/geo", { method: "POST" }), { geo: GEO, ip: "203.0.113.9" });
  assert.equal(r.status, 200);
  const corps = await r.json();
  assert.deepEqual(corps, { ville: "Lyon", region: "Auvergne-Rhône-Alpes", pays: "FR" });
  const texte = JSON.stringify(corps);
  assert.ok(!texte.includes("203.0.113") && !texte.includes("45.76") && !texte.includes("4.83"));
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(r.headers.get("content-security-policy"), "sandbox");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
});

test("② GET (et toute autre méthode) : 405, no-store — un GET serait gardé par le service worker", async () => {
  for (const method of ["GET", "PUT", "DELETE"]) {
    const r = await geo(new Request("https://passio.test/geo", { method }), { geo: GEO });
    assert.equal(r.status, 405);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.headers.get("allow"), "POST");
  }
});

test("③ entrée absente ou hostile : null, ou texte borné sans balise", () => {
  assert.deepEqual(lieuDepuisGeo(undefined), { ville: null, region: null, pays: null });
  assert.deepEqual(lieuDepuisGeo({ city: 42, country: "FR" }), { ville: null, region: null, pays: null });
  const l = lieuDepuisGeo({ city: "<img src=x>" + "a".repeat(100), country: { code: "fr" }, subdivision: { name: "\u0000Bretagne" } });
  assert.ok(!l.ville.includes("<") && l.ville.length <= 60);
  assert.equal(l.region, "Bretagne");
  assert.equal(l.pays, null, "code pays : deux majuscules ou rien");
});

test("④ route /geo seulement, et le client l'appelle en POST — jamais en GET", () => {
  assert.equal(config.path, "/geo");
  const tel = fs.readFileSync(new URL("../../js/telemetry.js", import.meta.url), "utf8");
  assert.match(tel, /fetch\("\/geo", \{ method: "POST", credentials: "omit", cache: "no-store" \}\)/);
  // Seul ce fichier pose la ville, APRÈS le filtre ; un appelant ne peut pas l'écrire.
  assert.match(tel, /delete ev\.meta\.lieu; delete ev\.meta\.region; delete ev\.meta\.pays;/);
  assert.match(tel, /var DENY_KEY = [^\n]*\bville\b/, "DENY_KEY écarte toujours `ville` de tout appelant");
});
