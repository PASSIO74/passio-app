import { test } from "node:test";
import assert from "node:assert/strict";
import { options, reponseMedia, resume, isoler, lancer } from "../../scripts/charge-mobile.js";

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
  assert.deepEqual([...lire("bytes=-2").body], [3, 5]);
  assert.deepEqual([...lire("bytes=-9").body], [8, 6, 3, 5]);
  for (const intervalle of ["bytes=-0", "bytes=4-", "bytes=3-1", "bytes=1-2,3-4"]) assert.equal(lire(intervalle).status, 416);
});

test("la médiane distingue zéro milliseconde et lecture impossible", () => {
  assert.deepEqual(resume([]), { photoMedianeMs: null, videoMedianeMs: null });
  const essais = [{ photoMs: 43, videoMs: 0 }, { photoMs: 9, videoMs: 31 }];
  assert.deepEqual(resume(essais), { photoMedianeMs: 26, videoMedianeMs: 15.5 });
  essais.push({ photoMs: 17, videoMs: null });
  assert.deepEqual(resume(essais), { photoMedianeMs: 17, videoMedianeMs: null });
});

test("isolation du banc et comptage atomique avant le délai", async () => {
  let http, socket;
  const trafic = { requetes: 0, photos: 0, videos: 0, octets: 0 };
  await isoler({
    route: (_, traiter) => { http = traiter; },
    routeWebSocket: (_, traiter) => { socket = traiter; },
  }, 20, trafic);
  const origine = "http://127.0.0.1:8127";
  function demander(url, methode = "GET") {
    return http({
      request: () => ({ url: () => url, method: () => methode, headers: () => ({ range: "bytes=0-9" }) }),
      abort: () => "refus", fulfill: r => r,
    });
  }
  assert.equal(socket({ close: () => "fermé" }), "fermé");
  assert.equal(await demander("https://exemple.invalid/banc/photo.jpg"), "refus");
  assert.equal(await demander(origine + "/banc/photo.jpg", "POST"), "refus");
  assert.equal((await demander(origine + "/")).contentType, "text/html");
  const transfert = demander(origine + "/banc/video.webm");
  assert.deepEqual(trafic, { requetes: 1, photos: 0, videos: 1, octets: 10 });
  assert.equal((await transfert).body.length, 10);
});

test("une panne au lancement laisse un rapport JSON lisible et remonte l’erreur", async () => {
  let sortie;
  const pw = { chromium: { launch: async () => { throw Error("indisponible"); } } };
  await assert.rejects(lancer([], texte => { sortie = texte; }, pw), /indisponible/);
  assert.deepEqual(JSON.parse(sortie), []);
});

test("une série interrompue est signalée sans lui attribuer de médiane", async () => {
  let sortie, ferme = false;
  const navigateur = {
    version: () => "local", close: async () => { ferme = true; },
    newContext: async () => { throw Error("contexte indisponible"); },
  };
  const pw = { chromium: { launch: async () => navigateur }, devices: { "Pixel 7": {} } };
  await assert.rejects(lancer([], texte => { sortie = texte; }, pw), /contexte indisponible/);
  const [ligne] = JSON.parse(sortie);
  assert.equal(ferme, true);
  assert.equal(ligne.complet, false);
  assert.equal(ligne.moteur, "chromium");
  assert.deepEqual(ligne.essais, []);
  assert.equal(Object.hasOwn(ligne, "photoMedianeMs"), false);
});
