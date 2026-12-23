import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

test("le worker épingle l’adresse et les octets du SDK que charge boot()", () => {
  const lire = fichier => readFileSync(new URL("../../" + fichier, import.meta.url));
  const chargeur = lire("js/supabase-loader.js").toString();
  const chemin = /s\.src\s*=\s*"(js\/vendor\/supabase-js-\d+\.\d+\.\d+\.js)"/.exec(chargeur)?.[1];
  assert.ok(chemin, "le SDK du chargeur doit être local et versionné");
  const empreinte = createHash("sha256").update(lire(chemin)).digest("hex");
  const worker = lire("sw.js").toString();
  assert.equal(/const SDK_CHEMIN = "([^"]+)"/.exec(worker)?.[1], "/" + chemin,
    "Après mise à jour, reporter le chemin du chargeur dans SDK_CHEMIN de sw.js");
  assert.equal(/const SDK_SHA256 = "([^"]+)"/.exec(worker)?.[1], empreinte,
    "Vérifier la provenance du SDK puis renseigner SDK_SHA256 dans sw.js avec " + empreinte);
});
