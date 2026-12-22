import { test } from "node:test";
import assert from "node:assert/strict";
import { options, reponseMedia, resume } from "../../scripts/charge-mobile.js";

test("banc local uniquement, avec paliers et durées bornés", () => {
  assert.deepEqual(options([]), { moteurs: ["chromium", "webkit"], tours: 3, paliers: [1, 3], delais: [0, 150] });
  for (const arg of ["--url=https://exemple.invalid", "--paliers=6", "--paliers=2,1", "--paliers=1,1",
    "--tours=0", "--tours=10,11", "--delais=", "--delais=1001", "--moteur=autre"]) {
    assert.throws(() => options([arg]), arg);
  }
});

test("les réponses Range livrent exactement les octets demandés ou le refus attendu", () => {
  const contenu = Buffer.from([8, 6, 3, 5]);
  const lire = intervalle => reponseMedia(contenu, "video/webm", intervalle);
  assert.equal(lire().status, 200);
  assert.deepEqual(lire().body, contenu);
  const debut = lire("bytes=0-1");
  assert.equal(debut.status, 206);
  assert.equal(debut.headers["content-range"], "bytes 0-1/4");
  assert.deepEqual([...debut.body], [8, 6]);
  assert.deepEqual([...lire("bytes=2-").body], [3, 5]);
  assert.deepEqual([...lire("bytes=3-9").body], [5]);
  for (const intervalle of ["bytes=4-", "bytes=3-1", "bytes=1-2,3-4"]) assert.equal(lire(intervalle).status, 416);
});

test("la médiane distingue zéro milliseconde et lecture impossible", () => {
  const essais = [{ photoMs: 43, videoMs: 0 }, { photoMs: 9, videoMs: 31 }];
  assert.deepEqual(resume(essais), { photoMedianeMs: 26, videoMedianeMs: 15.5 });
  essais.push({ photoMs: 17, videoMs: null });
  assert.deepEqual(resume(essais), { photoMedianeMs: 17, videoMedianeMs: null });
});
