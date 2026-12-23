// Notifications de l'application iPhone, côté site (2026-12-22) — js/push-ios.js exécuté tel qu'il
// est servi, face à une application en doublure ; puis l'abonnement et le retrait d'app-05 / app-02.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

import { lireSource } from "../../scripts/lib/sources-app.cjs";
const SRC = fs.readFileSync("js/push-ios.js", "utf8");
const JETON = "0b".repeat(32);
const ADRESSE = "https://api.push.apple.com/3/device/" + JETON;

function banc({ push = "default", natif = true, repondre = () => ({ etat: "granted", jeton: JETON }) } = {}) {
  const b = { postes: [], ecouteurs: new Set(), stock: new Map() };
  const window = {
    addEventListener: (n, f) => { if (n === "passio-push") b.ecouteurs.add(f); },
    removeEventListener: (_n, f) => b.ecouteurs.delete(f),
  };
  b.dire = (detail) => [...b.ecouteurs].forEach((f) => f({ detail }));
  if (push !== undefined) window.PASSIO_IOS = { apple: true, push };
  if (natif) window.webkit = { messageHandlers: { passio: { postMessage: (m) => { b.postes.push(m); const r = m.action === "push" && repondre(m); if (r) setTimeout(() => b.dire(r), 0); } } } };
  b.window = window;
  vm.runInNewContext(SRC, { window, Promise, setTimeout, clearTimeout, Object, TypeError, String, localStorage: { getItem: (k) => b.stock.get(k) ?? null, setItem: (k, v) => b.stock.set(k, v) } });
  return b;
}

test("① hors de l'app, ou app qui ne sait pas notifier : rien n'est posé", () => {
  for (const o of [{ push: null }, { push: "autre" }, { natif: false }]) {
    const { window } = banc(o);
    assert.equal(window.Notification, undefined);
    assert.equal(window.PassioPushIOS, undefined);
    assert.equal("PushManager" in window, false);
  }
});

test("② lire l'état ne demande rien ; l'accord vient d'un geste et met l'état à jour", async () => {
  const b = banc();
  assert.equal(b.window.Notification.permission, "default");
  assert.equal(await b.window.PassioPushIOS.adresse(), null);
  assert.equal(b.postes.length, 0);
  assert.equal(await b.window.Notification.requestPermission(), "granted");
  assert.deepEqual({ ...b.postes[0] }, { action: "push", demander: true });
  assert.equal(b.window.Notification.permission, "granted");
  assert.equal(await b.window.PassioPushIOS.adresse(), ADRESSE);
  assert.deepEqual({ ...b.postes[1] }, { action: "push", demander: false });
});

test("③ refus : dit, et jamais redemandé", async () => {
  const b = banc({ repondre: () => ({ etat: "denied" }) });
  assert.equal(await b.window.Notification.requestPermission(), "denied");
  assert.equal(await b.window.Notification.requestPermission(), "denied");
  assert.equal(b.postes.length, 1);
  assert.equal(await b.window.PassioPushIOS.adresse(), null);
});

test("④ un changement venu des réglages du téléphone n'est pas pris pour la réponse attendue", async () => {
  const b = banc({ push: "granted", repondre: () => null });
  const p = b.window.PassioPushIOS.adresse();
  b.dire({ etat: "granted", seul: true });
  b.dire({ etat: "granted", jeton: JETON });
  assert.equal(await p, ADRESSE);
  b.dire({ etat: "denied", seul: true });
  assert.equal(b.window.Notification.permission, "denied");
});

test("⑤ jeton hors forme ou absent : pas d'adresse ; deux demandes simultanées n'en font qu'une", async () => {
  for (const jeton of [undefined, "", "ZZ", JETON + "/../x"]) assert.equal(await banc({ push: "granted", repondre: () => ({ etat: "granted", jeton }) }).window.PassioPushIOS.adresse(), null);
  const b = banc({ push: "granted" });
  assert.deepEqual(await Promise.all([b.window.PassioPushIOS.adresse(), b.window.PassioPushIOS.adresse()]), [ADRESSE, ADRESSE]);
  assert.equal(b.postes.length, 1);
});

function extraire(fichier, nom) {
  const s = lireSource(fichier);
  const i = s.indexOf("async function " + nom + "(");
  assert.ok(i > 0, nom);
  return s.slice(i, s.indexOf("\n}\n", i) + 2);
}

test("⑥ abonnement : par `enregistrer_iphone`, jamais par une écriture directe ; un refus n'est pas « prêt »", async () => {
  for (const [rendu, attendu] of [[{ data: true, error: null }, true], [{ data: null, error: { code: "PGRST202" } }, false], [{ data: false, error: null }, false]]) {
    const vus = [], window = { PassioPushIOS: { adresse: async () => ADRESSE } };
    const bac = { window, supa: { rpc: async (n, a) => { vus.push([n, a.p_endpoint]); return rendu; } }, diagLog: () => {} };
    vm.runInNewContext(extraire("js/app-05-config-profil.js", "_abonnerIphone"), bac);
    assert.equal(await bac._abonnerIphone(), attendu);
    assert.deepEqual(vus, [["enregistrer_iphone", ADRESSE]]);
    assert.equal(!!window._callPushReady, attendu);
  }
});

test("⑦ déconnexion : le retrait natif part TOUJOURS, avant le rechargement ; la ligne part avec l'adresse connue, sinon demandée", async () => {
  const cas = [
    { connue: ADRESSE, attendu: ["retirer", "push_subscriptions endpoint " + ADRESSE] },
    { connue: null, attendu: ["adresse", "retirer", "push_subscriptions endpoint " + ADRESSE] },
    { connue: null, muet: true, attendu: ["adresse", "retirer"] },
    { connue: ADRESSE, horsLigne: true, attendu: ["retirer"] },
  ];
  for (const c of cas) {
    const ordre = [];
    const window = { _supaReal: !c.horsLigne, PassioPushIOS: { connue: () => c.connue, adresse: () => { ordre.push("adresse"); return c.muet ? new Promise(() => {}) : Promise.resolve(ADRESSE); }, retirer: () => ordre.push("retirer") } };
    const bac = { window, navigator: {}, setTimeout, Promise, diagLog: () => {}, supa: { from: (t) => ({ delete: () => ({ eq: async (col, v) => { ordre.push([t, col, v].join(" ")); return { error: null }; } }) }) } };
    vm.runInNewContext(extraire("js/app-02-state-utils.js", "_retirerAbonnementPush"), bac);
    const debut = Date.now();
    await bac._retirerAbonnementPush();
    assert.deepEqual(ordre, c.attendu, JSON.stringify(c));
    assert.ok(Date.now() - debut < 2400, "avant la limite de 2,5 s de la déconnexion");
  }
});

test("⑧ l'adresse rendue reste connue, même quand l'autorisation est retirée ensuite", async () => {
  const b = banc({ push: "granted" });
  assert.equal(b.window.PassioPushIOS.connue(), null);
  await b.window.PassioPushIOS.adresse();
  b.dire({ etat: "denied", seul: true });
  assert.equal(await b.window.PassioPushIOS.adresse(), null);
  assert.equal(b.window.PassioPushIOS.connue(), ADRESSE);
  b.stock.set("passio_push_iphone", "https://exemple.test/" + JETON);
  assert.equal(b.window.PassioPushIOS.connue(), null);
});
