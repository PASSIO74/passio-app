// Verrou (2026-12-03) : la couleur de thème teinte la barre d'état ET la barre de
// navigation d'Android (app installée). En violet, une grande bande violette
// apparaissait sous la barre d'onglets. Elle doit suivre le fond de l'app (--v2-cloud).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FOND = "#f7f5fc";

test("meta theme-color = fond clair de l'app", () => {
  const html = readFileSync("index.html", "utf8");
  const m = html.match(/<meta name="theme-color" content="([^"]+)"/);
  assert.ok(m, "meta theme-color absente");
  assert.equal(m[1].toLowerCase(), FOND);
});

test("manifest theme_color / background_color = fond clair de l'app", () => {
  const man = JSON.parse(readFileSync("manifest.json", "utf8"));
  assert.equal(man.theme_color.toLowerCase(), FOND);
  assert.equal(man.background_color.toLowerCase(), FOND);
});
