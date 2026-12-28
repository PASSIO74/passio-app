// ═══════════════════════════════════════════════════════════════════════════
// notify-call EXÉCUTÉE : les chemins du gestionnaire, de bout en bout (2026-11-09)
// — notification, appel (appels coupés ET allumés), relais `ice`, et les refus :
// session, plafond, destinataire, blocage, lien, réservation, abonnés, VAPID.
//
// LE DÉFAUT QUI L'A FAIT ÉCRIRE : de #753 (07/11) au 2026-11-09, le chemin des
// notifications sociales lisait `uid`, jamais déclaré — une ReferenceError, donc
// un 500 pour TOUTE push sociale. Aucun banc ne l'a vu : la CI ne fait pas de
// `deno check`, et les suites de `_shared` testent chaque module seul, jamais le
// site d'appel. Les lectures de source (`appels.test.mjs` ⑦ ⑫) vérifient un ordre,
// pas qu'un chemin S'EXÉCUTE.
//
// Ici, le VRAI `index.ts` : types retirés par Node (`stripTypeScriptTypes`), ses
// imports remplacés par des doublures (Supabase, web-push, modules partagés),
// `Deno.serve` capturé, le tout exécuté en mode strict comme un module ES. Puis le
// gestionnaire reçoit de vraies `Request`. Une variable non déclarée, un argument
// oublié, une branche qui lève : le chemin rougit.
// Les modules partagés ne sont NI importés NI chargés (ils ont leurs suites) : ce
// banc éprouve le câblage du gestionnaire, et rien d'autre — et il ne charge aucun
// module par un chemin calculé (gate `edge-functions-verrous`).
// ═══════════════════════════════════════════════════════════════════════════
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";

import * as M_APPELS from "../../supabase/functions/_shared/appels.js";

const SOURCE = fs.readFileSync("supabase/functions/notify-call/index.ts", "utf8");
const MOI = "11111111-1111-4111-8111-111111111111";
const LUI = "22222222-2222-4222-8222-222222222222";

// État du banc, relu par les doublures à chaque appel.
const banc = {
  user: null, env: {}, tables: {}, appels: [], fetch: null, journaux: [],
  plafond: { ok: true }, lien: { ok: true }, decision: null, reserve: true, morts: [],
};

function constructeur(table) {
  const q = {};
  for (const m of ["select", "eq", "or", "limit", "in", "delete", "update", "gte", "lte", "is", "order", "insert"]) {
    q[m] = (...args) => { banc.appels.push({ table, m, args }); return q; };
  }
  q.then = (ok, ko) => Promise.resolve(banc.tables[table] || { data: [], error: null }).then(ok, ko);
  return q;
}

// Les doublures. `APPELS_ACTIFS` change d'un chargement à l'autre : le gestionnaire
// est chargé DEUX fois — appels coupés (le pilote) et appels allumés — pour que le
// chemin d'appel APRÈS l'interrupteur s'exécute aussi.
const MODULES_DE = (appelsActifs) => ({
  "https://esm.sh/@supabase/supabase-js@2.118.0": {
    createClient: () => ({
      auth: { getUser: async () => (banc.user ? { data: { user: banc.user }, error: null } : { data: { user: null }, error: { message: "jeton" } }) },
      from: (table) => constructeur(table),
      rpc: async (nom, args) => { banc.appels.push({ table: "rpc", nom, args }); return banc.rpc; },
    }),
  },
  "npm:web-push@3.6.7": { default: { setVapidDetails() {}, sendNotification: async () => ({ statusCode: 201 }) } },
  "../_shared/push-sur.js": { endpointPushSur: () => true, envoyerPushBorne: (f, s, c, o) => f(s, c, o), MAX_ABONNEMENTS_LUS: 10 },
  "../_shared/plafond.js": {
    verifierPlafondEnBase: async (_admin, _uid, nom, plafond) => { banc.appels.push({ table: "plafond", nom, plafond }); return nom === "notify-call-ice" ? banc.plafondIce : banc.plafond; },
    reponsePlafond: () => new Response(JSON.stringify({ error: "plafond" }), { status: 429 }),
  },
  "../_shared/lien-metier.js": {
    identiteAppelant: async () => ({ name: "Moi", emoji: "🙂" }),
    lienAppel: async (...args) => { banc.appels.push({ table: "lienAppel", args }); return banc.lien; },
    autoriserPushNotif: async (...args) => { banc.appels.push({ table: "autoriserPushNotif", args }); return banc.decision; },
    reserverPush: async (...args) => { banc.appels.push({ table: "reserverPush", args }); return typeof banc.reserve === "function" ? banc.reserve(...args) : banc.reserve; },
    // 2026-11-28 (sujets 140, 154) : la sélection des lignes d'une diffusion a sa suite (lien-metier.test.mjs, D1 à D7).
    lignesDiffusion: async (...args) => { banc.appels.push({ table: "lignesDiffusion", args }); return banc.diffusion; },
    // 2026-11-28 : même règle que la vraie (éprouvée dans lien-metier.test.mjs).
    activiteDePush: (k, r) => (/^event_/.test(String(k || "")) && /^[\w-]{1,100}$/.test(String(r == null ? "" : r)) ? String(r) : null),
  },
  "../_shared/reception.js": { adresseAccuse: () => ({ accuse: null }), TTL_NOTIFS_MS: 3600 * 1000 },
  "../_shared/appels.js": {
    ...M_APPELS,
    APPELS_ACTIFS: appelsActifs,
    iceAutorise: (o) => M_APPELS.iceAutorise({ ...o, appelsActifs }),
    pousserAppareils: async (o) => { banc.appels.push({ table: "pousserAppareils", args: [o.charge, o.options] }); return { sent: o.abonnements.length, morts: banc.morts }; },
    serveursIceDepuisCloudflare: (r) => (r && Array.isArray(r.iceServers) ? r.iceServers : []),
    TTL_ICE_S: M_APPELS.TTL_ICE_S,
  },
  "../_shared/revision.js": { REVISION: "banc" },
  "../_shared/confirmations.js": {
    pousserConfirmations: async (_admin, _envoyer, _accuse, cible) => banc.appels.push({ table: "confirmations", cible }),
  },
  // 2026-12-28 : ce qui se passe dans l'app — la décision a ses bancs (lien-metier.test.mjs, E ① à E ⑯).
  "../_shared/evenements.js": {
    traiterEvenement: async (o) => { banc.appels.push({ table: "traiterEvenement", args: o }); return { ok: false, raison: "secret du banc", ecrites: 3, envoyees: 2 }; },
  },
});

const gestionnaires = {};

test("une confirmation désigne la sortie et les deux comptes, sans exposer les abonnements — SANS interrupteur à poser (2026-12-28)", async () => {
  // L'interrupteur n'avait jamais été posé en production : 19 confirmations en deux mois, aucune n'a sonné.
  remettre();
  const r = await appeler({ type: "notif", kind: "event_accepted", eventId: "ev_1", toUserId: LUI });
  assert.deepEqual(r.corps, { ok: true });
  assert.deepEqual(banc.appels.filter(a => a.table === "confirmations").map(a => a.cible),
    [{ sortie: "ev_1", emetteur: MOI, membre: LUI }]);
  // « 0 » coupe, et la réponse ne change pas.
  remettre({ env: { PASSIO_CONFIRMATIONS_PUSH: "0" } });
  assert.deepEqual((await appeler({ type: "notif", kind: "event_accepted", eventId: "ev_1", toUserId: LUI })).corps, { ok: true });
  assert.equal(banc.appels.filter(a => a.table === "confirmations").length, 0);
});

test("E · un ÉVÉNEMENT (2026-12-28) : son propre seau, l'appelant AUTHENTIFIÉ, et une réponse qui n'apprend rien", async () => {
  remettre();
  const corps = { type: "evenement", genre: "publication", refId: "post_1", cibles: [LUI], de: LUI };
  const r = await appeler(corps);
  assert.equal(r.status, 200);
  // Trois lignes écrites, deux envois, une raison : rien de tout cela ne ressort.
  assert.deepEqual(r.corps, { ok: true });
  const [appel] = banc.appels.filter((a) => a.table === "traiterEvenement");
  assert.equal(appel.args.de, MOI, "jamais un émetteur lu dans le corps");
  assert.deepEqual(appel.args.demande, corps);
  assert.equal(typeof appel.args.envoyer, "function");
  // Le seau des événements, et lui seul : une conversation ou un appel ne s'en trouvent pas privés.
  const seaux = banc.appels.filter((a) => a.table === "plafond");
  assert.deepEqual(seaux.map((s) => s.nom), ["notify-call-evenements"]);
  assert.deepEqual(seaux[0].plafond, { parMinute: 30, parHeure: 300 });
  // Rien du chemin « à un destinataire » n'a tourné : pas de blocage lu, pas de push directe.
  assert.equal(banc.appels.filter((a) => a.table === "blocks" || a.table === "autoriserPushNotif" || a.table === "pousserAppareils").length, 0);
});

test("E · un événement refusé : sans session 401, seau plein 429, session anonyme et coupure `0` → rien n'est traité", async () => {
  remettre({ user: null });
  assert.equal((await appeler({ type: "evenement", genre: "story", refId: "s1" })).status, 401);
  assert.equal(banc.appels.filter((a) => a.table === "traiterEvenement").length, 0);
  remettre();
  banc.plafond = { ok: false };
  assert.equal((await appeler({ type: "evenement", genre: "story", refId: "s1" })).status, 429);
  assert.equal(banc.appels.filter((a) => a.table === "traiterEvenement").length, 0);
  remettre({ user: { id: MOI, is_anonymous: true } });
  assert.deepEqual((await appeler({ type: "evenement", genre: "story", refId: "s1" })).corps, { ok: true });
  assert.equal(banc.appels.filter((a) => a.table === "traiterEvenement").length, 0);
  remettre({ env: { PASSIO_EVENEMENTS_PUSH: "0" } });
  assert.deepEqual((await appeler({ type: "evenement", genre: "story", refId: "s1" })).corps, { ok: true });
  assert.equal(banc.appels.filter((a) => a.table === "traiterEvenement").length, 0);
});

test("le GENRE annoncé par l'app choisit la ligne à pousser (2026-12-28) : il atteint la décision, borné", async () => {
  remettre();
  await appeler({ type: "notif", kind: "event_invite", toUserId: LUI });
  const [d] = banc.appels.filter((a) => a.table === "autoriserPushNotif");
  assert.equal(d.args[1], MOI); assert.equal(d.args[2], LUI);
  assert.equal(d.args[4], "event_invite");
  remettre();
  await appeler({ type: "notif", kind: "x".repeat(200), toUserId: LUI });
  assert.equal(banc.appels.find((a) => a.table === "autoriserPushNotif").args[4].length, 32);
});

function charger(appelsActifs) {
  const modules = MODULES_DE(appelsActifs);
  let js = stripTypeScriptTypes(SOURCE, { mode: "strip" });
  const vus = [];
  js = js.replace(/^import\s+(.+?)\s+from\s+"([^"]+)";[ \t]*$/gm, (_, clause, origine) => {
    vus.push(origine);
    const c = clause.trim();
    return c.startsWith("{")
      ? `const ${c} = globalThis.__bancNotify.module(${JSON.stringify(origine)});`
      : `const ${c} = globalThis.__bancNotify.module(${JSON.stringify(origine)}).default;`;
  });
  // Tout import a sa doublure : un import neuf sans doublure doit rougir ICI, pas en production.
  assert.deepEqual(vus.filter((o) => !(o in modules)), [], "import sans doublure");
  assert.doesNotMatch(js, /^\s*import\s/m, "un import n'a pas été remplacé");
  assert.doesNotMatch(js, /^\s*export\s/m, "un export : le banc devrait charger un vrai module");
  let gestionnaire = null;
  globalThis.__bancNotify = { module: (o) => modules[o] };
  globalThis.Deno = {
    env: { get: (n) => banc.env[n] },
    serve: (h) => { gestionnaire = h; },
  };
  // Mode strict, comme un module ES : la lecture d'une variable jamais déclarée lève.
  new Function('"use strict";\n' + js)();
  assert.equal(typeof gestionnaire, "function", "Deno.serve a reçu le gestionnaire");
  return gestionnaire;
}

before(() => {
  gestionnaires.pilote = charger(false);
  gestionnaires.allumes = charger(true);
});

async function appeler(corps, { auth = true, appels = false } = {}) {
  const g = appels ? gestionnaires.allumes : gestionnaires.pilote;
  const r = await g(new Request("https://banc.example/functions/v1/notify-call", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: "Bearer jeton-du-banc" } : {}) },
    body: JSON.stringify(corps),
  }));
  return { status: r.status, cache: r.headers.get("Cache-Control"), corps: await r.json() };
}

const ABONNES = { data: [{ endpoint: "https://fcm.googleapis.com/fcm/send/x", subscription: {} }], error: null };
const PERSONNE = { data: [], error: null };

function remettre({ user = { id: MOI }, env = {}, tables = { blocks: PERSONNE, push_subscriptions: ABONNES } } = {}) {
  banc.user = user;
  banc.env = {
    SUPABASE_URL: "https://banc.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service",
    VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", ...env,
  };
  banc.tables = { video_lives: { data: [{ status: "live", last_seen: new Date().toISOString() }], error: null }, call_invites: { data: [{ created_at: new Date().toISOString() }], error: null }, ...tables };
  banc.rpc = { data: true, error: null };
  banc.plafondIce = { ok: true };
  banc.appels = [];
  banc.journaux = [];
  banc.fetch = null;
  banc.plafond = { ok: true };
  banc.lien = { ok: true };
  banc.decision = { ok: true, id: "n_banc", texte: "Moi a aimé ta publication", kind: "like" };
  banc.reserve = true;
  banc.morts = [];
}
const pousse = () => banc.appels.filter((a) => a.table === "pousserAppareils");
const RIEN = { ok: true, sent: 0, note: "aucun appareil abonné" };

// Les journaux de la fonction (console.error) : relus, jamais affichés.
const consoleError = console.error;
console.error = (...a) => { banc.journaux.push(a.join(" ")); };
globalThis.fetch = async (url, init) => {
  banc.appels.push({ table: "fetch", args: [String(url), init] });
  if (!banc.fetch) throw new Error("fetch inattendu : " + url);
  return banc.fetch(String(url), init);
};
process.on("exit", () => { console.error = consoleError; });

test("① une notification sociale S'EXÉCUTE jusqu'à l'envoi — la réservation porte l'appelant authentifié (l'ancien `uid` levait une ReferenceError)", async () => {
  remettre({ tables: {
    blocks: { data: [], error: null },
    push_subscriptions: { data: [{ endpoint: "https://fcm.googleapis.com/fcm/send/x", subscription: {} }], error: null },
  } });
  const r = await appeler({ type: "notif", toUserId: LUI });
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps, { ok: true, sent: 1 });
  const reservation = banc.appels.find((a) => a.table === "reserverPush");
  assert.ok(reservation, "la réservation a eu lieu");
  assert.equal(reservation.args[1], "n_banc");
  assert.equal(reservation.args[2], LUI);
  assert.equal(reservation.args[5], MOI, "le budget d'un émetteur se compte sur l'appelant authentifié");
  const envoi = banc.appels.find((a) => a.table === "pousserAppareils");
  assert.equal(envoi.args[0].text, "Moi a aimé ta publication", "le texte vient du serveur, jamais du corps");
});

test("② un appel pendant le pilote : 503 appels_desactives, rien n'est poussé", async () => {
  remettre();
  const r = await appeler({ type: "call", toUserId: LUI, callId: "c_banc", kind: "voice" });
  assert.equal(r.status, 503);
  assert.equal(r.corps.code, "appels_desactives");
  assert.equal(banc.appels.filter((a) => a.table === "pousserAppareils").length, 0);
});

test("③ `ice`, relais coupé (secrets absents) : liste vide, `configure: false`, jamais en cache, Cloudflare jamais appelé", async () => {
  remettre();
  const r = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r.status, 200);
  assert.equal(r.cache, "no-store");
  assert.deepEqual(r.corps, { ok: true, iceServers: [], configure: false });
  assert.equal(banc.appels.filter((a) => a.table === "fetch").length, 0);
});

test("④ `ice`, relais en place : Cloudflare reçoit la clé et le jeton NETTOYÉS (espace, retour à la ligne), la réponse porte la liste et la durée", async () => {
  remettre({ env: { TURN_CF_KEY_ID: " cle0123456789abcdef\n", TURN_CF_API_TOKEN: "jeton-secret-du-banc\n" } });
  const relais = { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" };
  banc.fetch = async () => new Response(JSON.stringify({ iceServers: [relais] }), { status: 201 });
  const r = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r.status, 200);
  assert.equal(r.cache, "no-store");
  assert.deepEqual(r.corps, { ok: true, iceServers: [relais], ttl: 3600, configure: true });
  const [url, init] = banc.appels.find((a) => a.table === "fetch").args;
  assert.equal(url, "https://rtc.live.cloudflare.com/v1/turn/keys/cle0123456789abcdef/credentials/generate-ice-servers");
  assert.equal(init.headers.Authorization, "Bearer jeton-secret-du-banc");
  assert.deepEqual(JSON.parse(init.body), { ttl: 3600 });
});

test("⑤ `ice`, Cloudflare en panne : un REPLI prévu (200, `turn_indisponible`), journalisé avec le statut — jamais le jeton", async () => {
  remettre({ env: { TURN_CF_KEY_ID: "cle0123456789abcdef", TURN_CF_API_TOKEN: "jeton-secret-du-banc" } });
  banc.fetch = async () => new Response("oups", { status: 503 });
  const r = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corps, { ok: false, iceServers: [], configure: true, code: "turn_indisponible" });
  assert.ok(banc.journaux.some((j) => /Cloudflare a répondu 503/.test(j)), banc.journaux.join(" | "));
  // Une exception (réseau, abandon) : même repli, le nom de l'erreur seulement.
  remettre({ env: { TURN_CF_KEY_ID: "cle0123456789abcdef", TURN_CF_API_TOKEN: "jeton-secret-du-banc" } });
  banc.fetch = async () => { throw Object.assign(new Error("connexion refusée jeton-secret-du-banc"), { name: "TypeError" }); };
  const r2 = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r2.status, 200);
  assert.equal(r2.corps.code, "turn_indisponible");
  assert.ok(banc.journaux.some((j) => /relais TURN : TypeError/.test(j)), banc.journaux.join(" | "));
  for (const j of banc.journaux) assert.doesNotMatch(j, /jeton-secret-du-banc|cle0123456789abcdef/);
});

test("⑥ `ice`, identifiant de clé hors forme : coupé ET journalisé (`cle_invalide`), Cloudflare jamais appelé", async () => {
  remettre({ env: { TURN_CF_KEY_ID: "clé avec espaces", TURN_CF_API_TOKEN: "jeton-secret-du-banc" } });
  const r = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corps, { ok: false, iceServers: [], configure: false, code: "cle_invalide" });
  assert.ok(banc.journaux.some((j) => /TURN_CF_KEY_ID hors forme/.test(j)));
  for (const j of banc.journaux) assert.doesNotMatch(j, /clé avec espaces|jeton-secret-du-banc/);
  assert.equal(banc.appels.filter((a) => a.table === "fetch").length, 0);
});

test("⑦ `ice`, session anonyme : rien (`compte_requis`), Cloudflare jamais appelé", async () => {
  remettre({ user: { id: MOI, is_anonymous: true }, env: { TURN_CF_KEY_ID: "cle0123456789abcdef", TURN_CF_API_TOKEN: "jeton-secret-du-banc" } });
  const r = await appeler({ type: "ice", liveId: "vl_banc" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corps, { ok: false, iceServers: [], code: "compte_requis" });
  assert.equal(banc.appels.filter((a) => a.table === "fetch").length, 0);
});

test("⑧ sans session : 401, avant toute lecture du corps", async () => {
  remettre({ user: null });
  const r = await appeler({ type: "ice", liveId: "vl_banc" }, { auth: false });
  assert.equal(r.status, 401);
  assert.equal(banc.appels.filter((a) => a.table === "fetch").length, 0);
});

// ─── Les autres chemins (relecture du 2026-11-09 : le banc n'exécutait que 8 chemins,
// et une variable non déclarée dans `lienAppel(…)` restait verte) ──────────────────

test("⑨ appels ALLUMÉS : un appel va jusqu'à l'envoi — lien vérifié sur l'appelant authentifié, charge d'appel, urgence haute", async () => {
  remettre();
  const r = await appeler({ type: "call", toUserId: LUI, callId: "c_banc", kind: "video" }, { appels: true });
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps, { ok: true, sent: 1 });
  const lien = banc.appels.find((a) => a.table === "lienAppel");
  assert.ok(lien, "le lien métier est vérifié");
  assert.equal(lien.args[1], MOI);
  assert.equal(lien.args[2], LUI);
  const [charge, options] = pousse()[0].args;
  assert.deepEqual(charge, { type: "call", callId: "c_banc", kind: "video", from: MOI, name: "Moi", emoji: "🙂" });
  assert.deepEqual(options, { TTL: 45, urgency: "high" });
});

test("⑩ appels ALLUMÉS : sans `callId`, 400 ; sans lien commun, la réponse d'un blocage — rien n'est poussé", async () => {
  remettre();
  const sans = await appeler({ type: "call", toUserId: LUI }, { appels: true });
  assert.equal(sans.status, 400);
  remettre();
  banc.lien = { ok: false };
  const r = await appeler({ type: "call", toUserId: LUI, callId: "c_banc" }, { appels: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corps, RIEN);
  assert.equal(pousse().length, 0);
});

test("⑪ blocage dans un sens ou l'autre — et une ERREUR de lecture du blocage — : la même réponse qu'aucun abonné, rien n'est poussé", async () => {
  remettre({ tables: { blocks: { data: [{ blocker_id: LUI }], error: null }, push_subscriptions: ABONNES } });
  const bloque = await appeler({ type: "notif", toUserId: LUI });
  assert.deepEqual(bloque.corps, RIEN);
  remettre({ tables: { blocks: { data: null, error: { message: "panne" } }, push_subscriptions: ABONNES } });
  const panne = await appeler({ type: "notif", toUserId: LUI });
  assert.deepEqual(panne.corps, RIEN);
  assert.equal(pousse().length, 0);
});

test("⑫ notification refusée par le lien métier, ou réservation refusée (budget du destinataire) : rien n'est poussé", async () => {
  remettre();
  banc.decision = { ok: false, raison: "aucune ligne" };
  assert.deepEqual((await appeler({ type: "notif", toUserId: LUI })).corps, RIEN);
  assert.equal(banc.appels.filter((a) => a.table === "reserverPush").length, 0, "pas de réservation sans lien");
  remettre();
  banc.reserve = false;
  assert.deepEqual((await appeler({ type: "notif", toUserId: LUI })).corps, RIEN);
  assert.equal(pousse().length, 0);
});

test("⑬ aucun abonnement chez le destinataire : rien n'est poussé", async () => {
  remettre({ tables: { blocks: PERSONNE, push_subscriptions: PERSONNE } });
  assert.deepEqual((await appeler({ type: "notif", toUserId: LUI })).corps, RIEN);
  assert.equal(pousse().length, 0);
});

test("⑭ VAPID absent : 500 explicite, rien n'est poussé", async () => {
  remettre({ env: { VAPID_PUBLIC_KEY: "" } });
  const r = await appeler({ type: "notif", toUserId: LUI });
  assert.equal(r.status, 500);
  assert.deepEqual(r.corps, { error: "VAPID non configuré" });
  assert.equal(pousse().length, 0);
});

test("⑮ bis (2026-12-21) — les messages ont LEUR seau : une conversation soutenue ne fait plus refuser un appel", async () => {
  remettre();
  banc.diffusion = DIFFUSION(2);
  await appeler({ type: "diffusion", genre: "message", refId: "grp_d", msgId: "msg_d" });
  assert.deepEqual(banc.appels.filter((a) => a.table === "plafond").map((a) => [a.nom, a.plafond]),
    [["notify-call-messages", { parMinute: 30, parHeure: 600 }]]);
  assert.deepEqual(banc.appels.find((a) => a.table === "reserverPush").args[6], { genre: "message" }, "le budget de push des messages");
  // Tout le reste garde le seau commun : une diffusion d'activité, une notification, un appel.
  for (const corps of [{ type: "diffusion", genre: "event_cancelled", refId: "ev_d" }, { type: "notif", toUserId: LUI }, { toUserId: LUI, callId: "c1" }, { type: "diffusion" }]) {
    remettre();
    await appeler(corps);
    assert.deepEqual(banc.appels.filter((a) => a.table === "plafond").map((a) => [a.nom, a.plafond])[0],
      ["notify-call", { parMinute: 20, parHeure: 200 }], JSON.stringify(corps));
  }
});

test("⑮ plafond dépassé : 429, avant le lien métier et tout envoi", async () => {
  remettre();
  banc.plafond = { ok: false };
  const r = await appeler({ type: "notif", toUserId: LUI });
  assert.equal(r.status, 429);
  assert.equal(banc.appels.filter((a) => a.table === "autoriserPushNotif").length, 0);
});

test("⑯ destinataire hors forme : 400 (rien n'entre dans un filtre) ; soi-même : rien", async () => {
  remettre();
  assert.equal((await appeler({ type: "notif", toUserId: "a,b)" })).status, 400);
  remettre();
  assert.deepEqual((await appeler({ type: "notif", toUserId: MOI })).corps, { ok: true, sent: 0, note: "soi-même" });
  assert.equal(pousse().length, 0);
});

test("⑰ abonnements morts (404/410) : supprimés APRÈS l'envoi, par leur adresse", async () => {
  remettre();
  banc.morts = ["https://fcm.googleapis.com/fcm/send/x"];
  const r = await appeler({ type: "notif", toUserId: LUI });
  assert.deepEqual(r.corps, { ok: true, sent: 1 });
  const suppression = banc.appels.filter((a) => a.table === "push_subscriptions");
  assert.ok(suppression.some((a) => a.m === "delete"), "une suppression part");
  assert.ok(suppression.some((a) => a.m === "in" && a.args[0] === "endpoint" && a.args[1][0] === banc.morts[0]));
});

test("TURN : contexte absent, malformé, invisible, périmé, futur ou lecture en panne — aucun appel fournisseur", async () => {
  for (const corps of [{type:"ice"}, {type:"ice",liveId:"x,y"}, {type:"ice",callId:"c_banc"}]) {
    remettre();
    const r=await appeler(corps);
    assert.equal(r.corps.code,"contexte_refuse");
    assert.equal(r.cache,"no-store");
    assert.equal(banc.appels.filter(a=>a.table==="fetch").length,0);
  }
  for (const rpc of [{data:false,error:null},{data:true,error:{message:"panne"}},{data:null,error:null}]) {
    remettre(); banc.rpc=rpc;
    assert.equal((await appeler({type:"ice",liveId:"vl_banc"})).corps.code,"contexte_refuse");
    assert.equal(banc.appels.filter(a=>a.table==="fetch").length,0);
  }
  for (const ligne of [{status:"ended",last_seen:new Date().toISOString()}, {status:"live",last_seen:new Date(Date.now()-121000).toISOString()}, {status:"live",last_seen:new Date(Date.now()+60000).toISOString()}, {status:"live",last_seen:"invalide"}]) {
    remettre({tables:{video_lives:{data:[ligne],error:null}}});
    assert.equal((await appeler({type:"ice",liveId:"vl_banc"})).corps.code,"contexte_refuse");
    assert.equal(banc.appels.filter(a=>a.table==="fetch").length,0);
  }
  remettre({tables:{video_lives:{data:null,error:{message:"panne"}}}});
  assert.equal((await appeler({type:"ice",liveId:"vl_banc"})).corps.code,"contexte_refuse");
  assert.equal(banc.appels.filter(a=>a.table==="fetch").length,0);
});
test("TURN : plafond propre avant le fournisseur ; appel lié seulement quand activé et récent", async () => {
  remettre(); banc.plafondIce={ok:false};
  assert.equal((await appeler({type:"ice",liveId:"vl_banc"})).status,429);
  assert.equal(banc.appels.filter(a=>a.table==="fetch").length,0);
  assert.deepEqual(banc.appels.find(a=>a.nom==="notify-call-ice").plafond,{parMinute:6,parHeure:30});
  remettre();
  assert.equal((await appeler({type:"ice",callId:"c_banc"},{appels:true})).corps.configure,false);
  assert.equal(banc.appels.find(a=>a.table==="rpc").nom,"call_partie_prenante");
  remettre({tables:{call_invites:{data:[{created_at:new Date(Date.now()-3601000).toISOString()}],error:null}}});
  assert.equal((await appeler({type:"ice",callId:"c_banc"},{appels:true})).corps.code,"contexte_refuse");
});

// ── DIFFUSION (2026-11-28, sujets 140 et 154) ───────────────────────────────
// Une diffusion de N lignes écrites par la base part en UNE invocation : le plafond
// par appelant est lu UNE fois, chaque ligne est réservée puis poussée à SES appareils.
const DIFFUSION = (n) => ({
  ok: true, raison: "", reste: false, texte: "Moi a écrit dans un groupe", kind: "message",
  lignes: Array.from({ length: n }, (_, i) => ({ id: "n_msg_d_" + String(i).padStart(8, "0"), user_id: "cccccccc-0000-4000-8000-" + String(i).padStart(12, "0") })),
});

test("D ① diffusion de 25 lignes : UNE unité de plafond, 25 réservations, 25 envois au gabarit du serveur", async () => {
  remettre();
  banc.diffusion = DIFFUSION(25);
  const r = await appeler({ type: "diffusion", genre: "message", refId: "grp_d", msgId: "msg_d", text: "texte du corps ignoré" });
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps, { ok: true, diffusion: true, sent: 25, reste: false });
  assert.equal(banc.appels.filter((a) => a.table === "plafond").length, 1, "une invocation = une unité de plafond");
  const sel = banc.appels.find((a) => a.table === "lignesDiffusion");
  assert.equal(sel.args[1], MOI, "les lignes sont celles de l'appelant authentifié");
  assert.equal(sel.args[2].refId, "grp_d");
  const res = banc.appels.filter((a) => a.table === "reserverPush");
  assert.equal(res.length, 25);
  assert.deepEqual(res.map((a) => a.args[1]).sort(), banc.diffusion.lignes.map((l) => l.id).sort());
  assert.ok(res.every((a) => a.args[5] === MOI), "le budget par couple se compte sur l'appelant");
  const envois = pousse();
  assert.equal(envois.length, 25);
  assert.ok(envois.every((e) => e.args[0].text === "Moi a écrit dans un groupe" && e.args[0].kind === "message"), "le texte vient du serveur");
  // Les abonnements lus sont ceux de CHAQUE destinataire.
  const lus = banc.appels.filter((a) => a.table === "push_subscriptions" && a.m === "eq" && a.args[0] === "user_id").map((a) => a.args[1]);
  assert.deepEqual(lus.sort(), banc.diffusion.lignes.map((l) => l.user_id).sort());
});

test("D ② une ligne déjà réservée (ou au-delà de 30 par heure) n'est pas poussée ; les autres le sont", async () => {
  remettre();
  banc.diffusion = DIFFUSION(4);
  banc.reserve = (_admin, id) => id !== "n_msg_d_00000001";
  const r = await appeler({ type: "diffusion", genre: "message", refId: "grp_d", msgId: "msg_d" });
  assert.equal(r.corps.sent, 3);
  assert.equal(pousse().length, 3);
});

test("D ③ diffusion refusée (lien absent) : la réponse d'un envoi vide, rien n'est réservé ni poussé", async () => {
  remettre();
  banc.diffusion = { ok: false, raison: "l'appelant n'est pas membre", lignes: [], reste: false };
  const r = await appeler({ type: "diffusion", genre: "message", refId: "grp_d", msgId: "msg_d" });
  assert.deepEqual(r.corps, { ok: true, diffusion: true, sent: 0 });
  assert.equal(banc.appels.filter((a) => a.table === "reserverPush").length, 0);
  assert.equal(pousse().length, 0);
});

test("D ④ plafond atteint : 429 AVANT toute lecture de lignes", async () => {
  remettre();
  banc.plafond = { ok: false };
  banc.diffusion = DIFFUSION(3);
  const r = await appeler({ type: "diffusion", genre: "event_cancelled", refId: "ev_d" });
  assert.equal(r.status, 429);
  assert.equal(banc.appels.filter((a) => a.table === "lignesDiffusion").length, 0);
});

test("D ⑤ `reste` remonte au client ; un destinataire sans appareil ne compte pas", async () => {
  remettre({ tables: { blocks: PERSONNE, push_subscriptions: PERSONNE } });
  banc.diffusion = { ...DIFFUSION(2), reste: true };
  const r = await appeler({ type: "diffusion", genre: "event_update", refId: "ev_d" });
  assert.deepEqual(r.corps, { ok: true, diffusion: true, sent: 0, reste: true });
  assert.equal(pousse().length, 0);
});
