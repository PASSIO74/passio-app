// ══════════════════════════════════════════
// APPLICATION iPHONE CÔTÉ SERVEUR (2026-12-22) — envoi APNs et lien « Se connecter avec Apple ».
// Le fichier éprouvé est celui que Deno charge ; Apple est une doublure, la signature est vraie.
// ══════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import fs from "node:fs";
import { configApple, chargeApns, envoyerApns, estApns, revoquerApple, identiteApple, _oublierJetonApns, PREFIXE_APNS, APP_IPHONE } from "../../supabase/functions/_shared/apple-serveur.js";
import { endpointPushSur, envoyerPushBorne } from "../../supabase/functions/_shared/push-sur.js";
import { pousserAppareils } from "../../supabase/functions/_shared/appels.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const ENV = { APPLE_SERVEUR_CLE: PEM, APPLE_SERVEUR_CLE_ID: "ABCDE12345", APPLE_SERVEUR_EQUIPE: "XDF2VYQPF9" };
const config = configApple((n) => ENV[n]);
const JETON = "0a".repeat(32);
const iphone = { endpoint: PREFIXE_APNS + JETON };
const lireJwt = (jwt) => {
  const [t, c, s] = jwt.split(".");
  assert.ok(verify("sha256", Buffer.from(t + "." + c), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")), "signature ES256 valide");
  return { tete: JSON.parse(Buffer.from(t, "base64url")), charge: JSON.parse(Buffer.from(c, "base64url")) };
};
const rep = (status, corps) => new Response(corps === undefined ? null : JSON.stringify(corps), { status });

test("① l'adresse d'un iPhone a une forme fermée ; elle est admise par le garde commun", () => {
  assert.equal(estApns(iphone), true);
  assert.equal(endpointPushSur(iphone), true);
  for (const e of [PREFIXE_APNS, PREFIXE_APNS + JETON.toUpperCase(), PREFIXE_APNS + JETON + "/../x", PREFIXE_APNS + JETON + "?a=1",
    PREFIXE_APNS + JETON + "\n", "https://api.push.apple.com/" + JETON, "http://api.push.apple.com/3/device/" + JETON,
    "https://api.push.apple.com:444/3/device/" + JETON, "https://x" + "@" + "api.push.apple.com/3/device/" + JETON]) {
    assert.equal(estApns({ endpoint: e }), false, JSON.stringify(e));
    assert.equal(endpointPushSur({ endpoint: e }), false, JSON.stringify(e));
  }
});

test("② configuration : collages Windows, clé sur une ligne ou avec « \\n » écrits ; rien de partiel", () => {
  assert.ok(config);
  for (const cle of [PEM.replace(/\n/g, "\r\n"), PEM.replace(/\n/g, "\\n"), PEM.replace(/-----.*-----/g, "").replace(/\n/g, "")]) {
    assert.equal(configApple((n) => ({ ...ENV, APPLE_SERVEUR_CLE: cle })[n]).corps, config.corps);
  }
  for (const manque of Object.keys(ENV)) assert.equal(configApple((n) => (n === manque ? undefined : ENV[n])), null, manque);
  assert.equal(configApple((n) => ({ ...ENV, APPLE_SERVEUR_CLE: "ma clé" })[n]), null);
});

test("③ envoi : adresse, en-têtes et jeton signé ; le jeton est réutilisé 40 min, pas au-delà", async () => {
  _oublierJetonApns();
  const vus = [];
  const requete = async (url, o) => { vus.push({ url, o }); return rep(200); };
  const t0 = Date.UTC(2026, 11, 22, 10);
  const corps = JSON.stringify({ type: "notif", kind: "message", text: "Nouveau message", emoji: "💬" });
  assert.deepEqual(await envoyerApns(iphone, corps, { TTL: 3600, urgency: "normal" }, { config, requete, maintenant: t0 }), { statusCode: 200 });
  await envoyerApns(iphone, corps, { TTL: 0 }, { config, requete, maintenant: t0 + 39 * 60e3 });
  await envoyerApns(iphone, corps, {}, { config, requete, maintenant: t0 + 41 * 60e3 });
  assert.equal(vus[0].url, iphone.endpoint);
  const h = vus[0].o.headers;
  assert.equal(h["apns-topic"], APP_IPHONE);
  assert.equal(h["apns-push-type"], "alert");
  assert.equal(h["apns-expiration"], String(t0 / 1000 + 3600));
  assert.equal(h["apns-collapse-id"], "passio-notif-message");
  const { tete, charge } = lireJwt(h.authorization.slice(7));
  assert.deepEqual([tete.alg, tete.kid, charge.iss, charge.iat], ["ES256", "ABCDE12345", "XDF2VYQPF9", t0 / 1000]);
  assert.equal(vus[1].o.headers.authorization, h.authorization);
  assert.notEqual(vus[2].o.headers.authorization, h.authorization);
  const c = JSON.parse(vus[0].o.body);
  assert.deepEqual(c, { aps: { alert: { title: "💬 PASSIO", body: "Nouveau message" }, sound: "default", "thread-id": "passio-notif-message" }, url: "/" });
});

test("④ un jeton mort vaut 410 (la ligne part) ; une clé refusée ou une panne, jamais", async () => {
  const cas = [[410, "Unregistered", 410], [400, "BadDeviceToken", 410], [400, "DeviceTokenNotForTopic", 410],
    [403, "InvalidProviderToken", 403], [429, "TooManyRequests", 429], [404, "BadPath", 500], [503, "Shutdown", 503]];
  for (const [status, reason, attendu] of cas) {
    await assert.rejects(envoyerApns(iphone, "{}", {}, { config, requete: async () => rep(status, { reason }) }), (e) => e.statusCode === attendu, reason);
  }
  await assert.rejects(envoyerApns(iphone, "{}", {}, { config: null, requete: async () => assert.fail("rien ne part sans clé") }), (e) => e.statusCode === undefined);
  await assert.rejects(envoyerApns({ endpoint: "https://exemple.test/a" }, "{}", {}, { config, requete: async () => assert.fail("hors forme") }));
});

test("⑤ les textes et destinations du service worker : rappel, activité, confirmation, pilotage ; bornes d'Apple", () => {
  const lire = (d) => chargeApns(JSON.stringify(d));
  const r = lire({ type: "rappel", titre: "Rando", texte: "Demain à 9 h", eventId: "ev_1" });
  assert.deepEqual([r.charge.aps.alert.title, r.charge.url, r.groupe], ["⏰ Rando", "/#irl-event-ev_1", "passio-rappel-ev_1"]);
  assert.equal(lire({ type: "notif", kind: "event_new", text: "x", eventId: "ev_2" }).charge.url, "/#irl-event-ev_2");
  assert.equal(lire({ type: "notif", kind: "like", text: "x", eventId: "ev_2" }).charge.url, "/");
  assert.equal(lire({ type: "notif", kind: "event_new", text: "x", eventId: "a/../b" }).charge.url, "/");
  const conf = lire({ type: "notif", kind: "event_accepted", text: "x", eventId: "ev_3", decisionId: "n_pi_confirmation_" + "0".repeat(8) + "-0000-0000-0000-" + "0".repeat(12) });
  assert.match(conf.groupe, /^passio-confirmation-0{8}-/);
  assert.equal(lire({ type: "pilotage", titre: "Alerte", texte: "t" }).charge.url, "/");
  assert.equal(chargeApns("pas du json").charge.aps.alert.body, "Nouvelle notification");
  const long = lire({ type: "rappel", titre: "é".repeat(500), texte: "😀".repeat(5000), eventId: "e".repeat(100) });
  assert.ok(Buffer.byteLength(long.groupe) <= 64, "apns-collapse-id : 64 octets");
  assert.ok(Buffer.byteLength(JSON.stringify(long.charge)) <= 4096, "charge APNs : 4 Ko");
});

test("⑥ l'entonnoir commun confie l'iPhone à Apple et le reste à web-push", async () => {
  const vus = [];
  const web = async (s) => { vus.push(s.endpoint); };
  await envoyerPushBorne(web, { endpoint: "https://fcm.googleapis.com/a" }, "{}");
  // Sans clé dans l'environnement du banc : l'iPhone échoue en le disant, et web-push n'est pas appelé.
  await assert.rejects(envoyerPushBorne(web, iphone, "{}"), /non configurées/);
  assert.deepEqual(vus, ["https://fcm.googleapis.com/a"]);
});

test("⑦ un iPhone est compté envoyé, jamais attendu dans la mesure de réception", async () => {
  const notes = [];
  const admin = { from: () => ({ insert: async (l) => { notes.push(l); return { error: null }; } }) };
  const accuse = { u: "https://abcdefghijklmnopqrst.supabase.co", k: "sb_publishable_" + "x".repeat(20) };
  const base = { admin, envoyer: async () => {}, charge: { type: "notif", kind: "message", text: "x" }, accuse, tirage: 0 };
  const seul = await pousserAppareils({ ...base, abonnements: [{ endpoint: iphone.endpoint, subscription: iphone }] });
  assert.equal(seul.sent, 1);
  assert.equal(notes.length, 0);
  const mixte = await pousserAppareils({ ...base, abonnements: [{ endpoint: iphone.endpoint, subscription: iphone }, { endpoint: "https://fcm.googleapis.com/a", subscription: { endpoint: "https://fcm.googleapis.com/a" } }] });
  assert.equal(mixte.sent, 2);
  assert.equal(notes.length, 1, "prémisse : cette push est bien mesurée");
  assert.equal(notes[0].properties.acceptes, 1);
});

const PERSONNE = { id: "u", identities: [{ provider: "google", id: "g" }, { provider: "apple", identity_data: { sub: "000123.abc.4567" } }] };
const idToken = (sub) => "e30." + Buffer.from(JSON.stringify({ sub })).toString("base64url") + ".s";
const CODE = "c1234567890abcdef.0.mxyz.AbC-d_e";

test("⑧ suppression : code échangé, compte Apple vérifié, jeton révoqué", async () => {
  const vus = [];
  const requete = async (url, o) => { vus.push({ url, p: new URLSearchParams(o.body) }); return url.endsWith("/token") ? rep(200, { refresh_token: "r1", id_token: idToken("000123.abc.4567") }) : rep(200); };
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config, requete }), "revoquee");
  assert.deepEqual(vus.map((v) => v.url), ["https://appleid.apple.com/auth/token", "https://appleid.apple.com/auth/revoke"]);
  assert.equal(vus[0].p.get("code"), CODE);
  assert.equal(vus[1].p.get("token"), "r1");
  assert.equal(vus[1].p.get("token_type_hint"), "refresh_token");
  const { charge } = lireJwt(vus[0].p.get("client_secret"));
  assert.deepEqual([charge.aud, charge.sub, charge.iss, charge.exp - charge.iat], ["https://appleid.apple.com", APP_IPHONE, "XDF2VYQPF9", 300]);
});

test("⑨ suppression : aucun appel sans objet, et aucun échec d'Apple ne lève", async () => {
  const jamais = async () => assert.fail("aucun appel attendu");
  assert.equal(identiteApple({ identities: null }), null);
  assert.equal(await revoquerApple({ user: { id: "u" }, code: CODE, config, requete: jamais }), "sans_objet");
  for (const code of [null, undefined, 12, {}, "", "court", "a b".repeat(10), "x".repeat(2000)]) assert.equal(await revoquerApple({ user: PERSONNE, code, config, requete: jamais }), "sans_code");
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config: null, requete: jamais }), "non_configure");
  let appels = 0;
  const autre = async (url) => { appels++; return rep(200, { refresh_token: "r", id_token: idToken("un.autre") }); };
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config, requete: autre }), "autre_compte");
  assert.equal(appels, 1, "le jeton d'un autre compte Apple n'est pas révoqué");
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config, requete: async () => rep(400, { error: "invalid_grant" }) }), "code_refuse");
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config, requete: async () => { throw new Error("réseau"); } }), "panne");
  assert.equal(await revoquerApple({ user: PERSONNE, code: CODE, config, requete: async (u) => (u.endsWith("/token") ? rep(200, { access_token: "a", id_token: idToken("000123.abc.4567") }) : rep(500)) }), "refusee");
});

test("⑩ lien app ↔ site : le fichier d'Apple nomme l'app, écarte les retours de connexion, et le build le sert en JSON", () => {
  const f = JSON.parse(fs.readFileSync(".well-known/apple-app-site-association", "utf8"));
  const [d] = f.applinks.details;
  assert.deepEqual(d.appIDs, ["XDF2VYQPF9." + APP_IPHONE]);
  const generique = d.components.findIndex((c) => c["/"] === "/*");
  assert.equal(generique, d.components.length - 1, "l'ordre décide : le premier qui correspond gagne");
  const ecartes = d.components.slice(0, generique).filter((c) => c.exclude);
  for (const q of ["code", "token_hash", "error"]) assert.ok(ecartes.some((c) => c["?"] && c["?"][q] === "?*"), q + " : « ?* » (au moins un caractère) — un paramètre ABSENT vaut vide chez Apple, « * » exclurait toutes les adresses");
  assert.ok(ecartes.some((c) => c["#"] === "*access_token=*"));
  assert.ok(ecartes.some((c) => c["/"] === "/pilotage*"));
  assert.match(fs.readFileSync("scripts/build.js", "utf8"), /copyFileSync\(lienIphone/);
  assert.match(fs.readFileSync("_headers", "utf8"), /\/\.well-known\/apple-app-site-association\n  Content-Type: application\/json/);
});
