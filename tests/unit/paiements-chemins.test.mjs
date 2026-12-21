// ═══════════════════════════════════════════════════════════════════════════
// paiements EXÉCUTÉE : chaque chemin du gestionnaire, de bout en bout
// (2026-12-21). Le VRAI index.ts, chargé par tests/unit/lib/executer-fonction.mjs,
// avec la VRAIE logique de `_shared/paiements.js` (prix, commission, signature) :
// seuls la base (une fausse, en mémoire), le plafond et Stripe (un faux `fetch`
// qui note chaque appel) sont des doublures.
// Ce que ce banc tient : aucun montant ne vient du client ; « payé » ne s'écrit
// que sur un webhook signé qui correspond à la ligne ; la commission de 10 % part
// à chaque session ; sans clé Stripe, rien ne s'allume.
// ═══════════════════════════════════════════════════════════════════════════
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { chargerFonction, requete } from "./lib/executer-fonction.mjs";
import * as logique from "../../supabase/functions/_shared/paiements.js";

const SOURCE = fs.readFileSync("supabase/functions/paiements/index.ts", "utf8");
const URL_FN = "https://banc.example/functions/v1/paiements";
const MOI = "11111111-1111-4111-8111-111111111111";
const ORGA = "22222222-2222-4222-8222-222222222222";
const AUTRE = "33333333-3333-4333-8333-333333333333";
const SECRET = "whsec_banc";
const DANS_3J = () => new Date(Date.now() + 72 * 3600 * 1000).toISOString().slice(0, 19);
const DANS_2H = () => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 19);

const banc = { user: null, env: {}, tables: {}, activites: {}, inscrits: new Set(), valides: new Set(), stripe: [], reponses: [], verdict: { ok: true }, panneBase: false };

// ── Une base en mémoire : juste ce que la fonction demande à supabase-js ──
function requeteTable(nom) {
  const filtres = [];
  let op = "select", valeurs = null, limite = null, unique = false;
  const lignes = () => banc.tables[nom].filter((l) => filtres.every((f) => f(l)));
  const q = {
    select: () => q,
    insert: (v) => { op = "insert"; valeurs = v; return q; },
    update: (v) => { op = "update"; valeurs = v; return q; },
    eq: (c, v) => { filtres.push((l) => l[c] === v); return q; },
    in: (c, vs) => { filtres.push((l) => vs.includes(l[c])); return q; },
    order: () => q,
    limit: (n) => { limite = n; return q; },
    maybeSingle: () => { unique = true; return q; },
    then: (ok, ko) => Promise.resolve().then(() => {
      if (banc.panneBase) return { data: null, error: { code: "57014", message: "panne" } };
      if (op === "insert") {
        const l = { statut: "en_cours", pret: false, dossier_envoye: false, ...valeurs };
        if (nom === "event_paiements" && banc.tables[nom].some((x) => x.event_id === l.event_id && x.user_id === l.user_id && ["en_cours", "paye"].includes(x.statut))) return { data: null, error: { code: "23505" } };
        if (nom === "paiement_comptes" && banc.tables[nom].some((x) => x.user_id === l.user_id)) return { data: null, error: { code: "23505" } };
        banc.tables[nom].push(l);
        return { data: null, error: null };
      }
      if (op === "update") { for (const l of lignes()) Object.assign(l, valeurs); return { data: null, error: null }; }
      let r = lignes().map((l) => ({ ...l }));
      if (limite !== null) r = r.slice(0, limite);
      return { data: unique ? (r[0] ?? null) : r, error: null };
    }).then(ok, ko),
  };
  return q;
}
function contexte(eventId, userId) {
  const e = banc.activites[eventId];
  if (!e) return { existe: false };
  const c = banc.tables.paiement_comptes.find((x) => x.user_id === e.author_id);
  const p = banc.tables.event_paiements.find((x) => x.event_id === eventId && x.user_id === userId && ["en_cours", "paye"].includes(x.statut));
  return {
    existe: true, titre: e.title, prix: e.price, date_at: e.date_at, status: e.status, organisateur_id: e.author_id,
    organise: e.author_id === userId, inscrit: banc.inscrits.has(eventId + "|" + userId), valide: banc.valides.has(eventId + "|" + userId),
    compte: c ? { stripe_account_id: c.stripe_account_id, pret: c.pret } : null,
    paiement: p ? { id: p.id, statut: p.statut, montant_centimes: p.montant_centimes, stripe_session_id: p.stripe_session_id ?? null, stripe_session_url: p.stripe_session_url ?? null,
      session_expire_le: p.session_expire_le ?? null, stripe_payment_intent: p.stripe_payment_intent ?? null, stripe_account_id: p.stripe_account_id } : null,
  };
}

const MODULES = {
  "https://esm.sh/@supabase/supabase-js@2.118.0": {
    createClient: (url, cle) => ({
      cle,
      auth: { getUser: async () => (banc.user ? { data: { user: banc.user }, error: null } : { data: { user: null }, error: { message: "jeton" } }) },
      from: (nom) => { assert.equal(cle, "cle-service", "les tables ne se lisent qu'en service_role"); return requeteTable(nom); },
      rpc: async (nom, args) => {
        assert.equal(nom, "paiement_contexte");
        return banc.panneBase ? { data: null, error: { message: "panne" } } : { data: contexte(args.p_event_id, args.p_user_id), error: null };
      },
    }),
  },
  "../_shared/paiements.js": logique,
  "../_shared/plafond.js": {
    verifierPlafondEnBase: async (admin, uid, nom, plafond) => { banc.plafonds.push({ uid, nom, plafond }); return banc.verdict; },
    reponsePlafond: (verdict, cors) => new Response(JSON.stringify({ error: "plafond" }), { status: 429, headers: cors }),
  },
  "../_shared/revision.js": { REVISION: "revision-du-banc" },
};

// ── Un faux Stripe : note chaque appel, répond ce que le test a prévu (ou un défaut plausible) ──
const fetchReel = globalThis.fetch;
let numero = 0;
function fauxStripe(url, init) {
  const u = new URL(url);
  assert.equal(u.origin, "https://api.stripe.com", "la fonction n'appelle que Stripe");
  // L'API v2 parle JSON et porte sa version ; la v1 reste en formulaire.
  const v2 = u.pathname.startsWith("/v2/");
  if (v2) { assert.equal(init.headers["Stripe-Version"], "2026-12-16.endive"); if (init.method !== "GET") assert.equal(init.headers["Content-Type"], "application/json"); }
  else assert.equal(init.headers["Stripe-Version"], undefined);
  const params = v2 ? JSON.parse(init.body || "{}") : Object.fromEntries(new URLSearchParams(init.body || ""));
  const appel = { methode: init.method, chemin: u.pathname, params, compte: init.headers["Stripe-Account"] ?? null, cle: init.headers.Authorization, idempotence: init.headers["Idempotency-Key"] ?? null };
  banc.stripe.push(appel);
  const prevue = banc.reponses.find((r) => r.chemin.test(u.pathname) && (!r.methode || r.methode === init.method));
  let status = 200, data;
  if (prevue) { status = prevue.status ?? 200; data = prevue.data; }
  // Plateforme française : ces champs exigent un jeton de compte, Stripe les refuse en direct (vécu le 21/12/2026).
  else if (u.pathname === "/v2/core/accounts" && (["contact_email", "contact_phone", "display_name"].some((c) => c in params) || Object.keys(params.identity || {}).some((c) => c !== "country"))) {
    status = 400; data = { error: { code: "account_token_required", param: "contact_email" } };
  }
  else if (u.pathname === "/v2/core/accounts") data = { id: "acct_neuf", object: "v2.core.account" };
  else if (u.pathname === "/v2/core/account_links" && Object.keys(params.use_case?.account_onboarding || {}).some((c) => !["refresh_url", "return_url", "collection_options"].includes(c))) {
    status = 400; data = { error: { code: "invalid_fields" } };
  }
  else if (u.pathname === "/v2/core/account_links") data = { url: "https://accounts.stripe.com/r/acct_neuf#alu_test_banc" };
  else if (u.pathname === "/v1/accounts" || u.pathname === "/v1/account_links") { status = 400; data = { error: { message: "Stripe no longer recommends Accounts v1" } }; }
  else if (u.pathname === "/v1/checkout/sessions") { numero++; data = { id: "cs_" + numero, url: "https://checkout.stripe.com/c/pay/cs_" + numero, expires_at: Number(params.expires_at) }; }
  else if (/\/expire$/.test(u.pathname)) data = { status: "expired" };
  else if (u.pathname === "/v1/refunds") data = { id: "re_1", status: "succeeded" };
  else if (/^\/v1\/accounts\//.test(u.pathname)) data = { id: u.pathname.split("/").pop(), charges_enabled: true, details_submitted: true };
  else { status = 404; data = { error: { code: "resource_missing" } }; }
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }));
}

let gestionnaire;
before(async () => {
  globalThis.fetch = fauxStripe;
  gestionnaire = await chargerFonction(SOURCE, { modules: MODULES, env: (n) => banc.env[n] });
});
after(() => { globalThis.fetch = fetchReel; });

beforeEach(() => {
  banc.user = { id: MOI, email: "moi@banc.example" };
  banc.env = { SUPABASE_URL: "https://banc.supabase.co", SUPABASE_ANON_KEY: "cle-anon", SUPABASE_SERVICE_ROLE_KEY: "cle-service",
    STRIPE_SECRET_KEY: "sk_test_banc", STRIPE_WEBHOOK_SECRET: SECRET, PASSIO_APP_URL: "https://app.example" };
  banc.tables = {
    paiement_comptes: [{ user_id: ORGA, stripe_account_id: "acct_orga", pret: true, dossier_envoye: true }],
    event_paiements: [],
    profiles: [{ id: MOI, username: "Moi Banc" }, { id: AUTRE, username: "Autre Banc" }],
  };
  banc.activites = { ev1: { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA } };
  banc.inscrits = new Set(["ev1|" + MOI]);
  banc.valides = new Set(["ev1|" + MOI]);
  banc.stripe = [];
  banc.reponses = [];
  banc.plafonds = [];
  banc.verdict = { ok: true };
  banc.panneBase = false;
  numero = 0;
});

async function appeler(corps, options) {
  const r = await gestionnaire(requete(URL_FN, corps, options));
  const texte = await r.text();
  let json = null;
  try { json = JSON.parse(texte); } catch { /* « ok » d'un OPTIONS */ }
  return { status: r.status, entetes: r.headers, corps: json };
}
async function webhook(evt, { secret = SECRET, t = Math.floor(Date.now() / 1000), signature = null } = {}) {
  const brut = JSON.stringify(evt);
  const sig = signature ?? `t=${t},v1=${crypto.createHmac("sha256", secret).update(t + "." + brut).digest("hex")}`;
  const r = await gestionnaire(new Request(URL_FN, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": sig }, body: brut }));
  return { status: r.status, corps: await r.json() };
}
const place = () => banc.tables.event_paiements.at(-1);
const sessionPayee = (p, plus = {}) => ({ type: "checkout.session.completed", account: p.stripe_account_id,
  data: { object: { id: p.stripe_session_id, payment_status: "paid", payment_intent: "pi_1", amount_total: p.montant_centimes, metadata: { paiement_id: p.id }, ...plus } } });

test("① OPTIONS : 200, CORS et révision ; une autre méthode : 405 ; POST sans jeton ni signature : 401 (le contrat de la fumée)", async () => {
  const o = await appeler(null, { methode: "OPTIONS" });
  assert.equal(o.status, 200);
  assert.equal(o.entetes.get("X-Passio-Revision"), "revision-du-banc");
  assert.equal((await appeler(null, { methode: "GET" })).status, 405);
  const sans = await appeler({}, { jeton: null });
  assert.equal(sans.status, 401);
  assert.equal(sans.entetes.get("X-Passio-Revision"), "revision-du-banc");
  banc.user = null;
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).status, 401, "un jeton refusé par Auth");
  assert.equal(banc.stripe.length, 0);
});

test("② sans clé Stripe : `etat` dit inactif, tout le reste 503 — rien n'est lu chez Stripe ni écrit", async () => {
  delete banc.env.STRIPE_SECRET_KEY;
  assert.deepEqual((await appeler({ action: "etat" })).corps, { actif: false, taux: 0.1, compte: { existe: false, pret: false } });
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: false, payable: false });
  for (const action of ["compte", "compte_lien", "payer", "rembourser", "rembourser_tous", "recettes"]) {
    const r = await appeler({ action, eventId: "ev1" });
    assert.deepEqual([r.status, r.corps], [503, { error: "paiements_inactifs" }], action);
  }
  assert.equal(banc.stripe.length, 0);
  assert.equal(banc.tables.event_paiements.length, 0);
});

test("③ etat : la personne inscrite et validée voit le prix et peut payer ; une autre ne lit que « en ligne ou non » ; l'organisation lit la répartition", async () => {
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true, centimes: 1500, maPlace: null, peutPayer: true });
  banc.valides.clear();
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true }, "inscrite mais pas encore validée");
  banc.user = { id: ORGA };
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps,
    { actif: true, payable: true, organise: true, comptePret: true, repartition: { prix: 1500, commission: 150, organisateur: 1350 } });
  assert.deepEqual((await appeler({ action: "etat" })).corps, { actif: true, taux: 0.1, compte: { existe: true, pret: true } });
  banc.tables.paiement_comptes[0].pret = false;
  assert.equal((await appeler({ action: "etat", eventId: "ev1" })).corps.payable, false, "un compte Stripe pas encore validé n'encaisse pas");
  assert.deepEqual((await appeler({ action: "etat", eventId: "inconnue" })).corps, { actif: true, payable: false });
  assert.equal((await appeler({ action: "etat", eventId: "a b" })).status, 400);
  assert.equal(banc.stripe.length, 0, "etat ne parle jamais à Stripe");
  assert.equal(banc.plafonds.length, 0, "etat n'est pas plafonné (aucun appel à Stripe)");
  // Pas inscrit : la même réponse que pour une activité inconnue (une activité privée ne dit rien d'elle).
  banc.user = { id: AUTRE };
  banc.tables.paiement_comptes[0].pret = true;
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: false });
});

test("④ payer : une session sur le compte de l'ORGANISATEUR, au prix lu en base, avec 10 % pour PASSIO — le client ne fixe rien", async () => {
  const r = await appeler({ action: "payer", eventId: "ev1", centimes: 1, prix: 0.01, commission: 0 });
  assert.equal(r.status, 200);
  assert.equal(r.corps.url, "https://checkout.stripe.com/c/pay/cs_1");
  assert.equal(banc.stripe.length, 1);
  const s = banc.stripe[0];
  assert.deepEqual([s.methode, s.chemin, s.compte, s.cle], ["POST", "/v1/checkout/sessions", "acct_orga", "Bearer sk_test_banc"]);
  assert.equal(s.params["line_items[0][price_data][unit_amount]"], "1500");
  assert.equal(s.params["line_items[0][price_data][currency]"], "eur");
  assert.equal(s.params["line_items[0][quantity]"], "1");
  assert.equal(s.params["payment_intent_data[application_fee_amount]"], "150");
  assert.equal(s.params.mode, "payment");
  assert.equal(s.params.success_url, "https://app.example/?paiement=ok&ev=ev1#irl-event-ev1");
  const p = place();
  assert.equal(s.params["metadata[paiement_id]"], p.id);
  assert.equal(s.idempotence, "session-" + p.id);
  assert.deepEqual([p.event_id, p.user_id, p.organisateur_id, p.stripe_account_id, p.montant_centimes, p.commission_centimes, p.statut, p.stripe_session_id],
    ["ev1", MOI, ORGA, "acct_orga", 1500, 150, "en_cours", "cs_1"]);
  assert.deepEqual(banc.plafonds, [{ uid: MOI, nom: "paiements", plafond: { parMinute: 12, parHeure: 120 } }]);
  // Un second « Payer » rouvre la même session : pas de second paiement.
  const bis = await appeler({ action: "payer", eventId: "ev1" });
  assert.equal(bis.corps.url, r.corps.url);
  assert.equal(banc.stripe.length, 1);
  assert.equal(banc.tables.event_paiements.length, 1);
});

test("④ payer : chaque condition manquante refuse AVANT Stripe, sans rien écrire", async () => {
  const cas = [
    ["participation_requise", 409, () => banc.inscrits.clear()],
    ["participation_requise", 409, () => banc.valides.clear()],
    ["organisateur", 409, () => { banc.user = { id: ORGA }; }],
    ["activite_non_payante", 409, () => { banc.activites.ev1.price = 0; }],
    ["activite_non_payante", 409, () => { banc.activites.ev1.price = 0.5; }],
    ["organisateur_sans_compte", 409, () => { banc.tables.paiement_comptes = []; }],
    ["organisateur_sans_compte", 409, () => { banc.tables.paiement_comptes[0].pret = false; }],
    ["activite_fermee", 409, () => { banc.activites.ev1.status = "cancelled"; }],
    ["activite_fermee", 409, () => { banc.activites.ev1.date_at = "2020-01-01T10:00:00"; }],
    ["activite_introuvable", 404, () => { delete banc.activites.ev1; }],
  ];
  for (const [code, status, casser] of cas) {
    const garde = JSON.stringify({ t: banc.tables, a: banc.activites, i: [...banc.inscrits], v: [...banc.valides], u: banc.user });
    casser();
    const r = await appeler({ action: "payer", eventId: "ev1" });
    assert.deepEqual([r.status, r.corps], [status, { error: code }], code);
    assert.equal(banc.stripe.length, 0, code + " : Stripe n'est pas appelé");
    assert.equal(banc.tables.event_paiements.length, 0, code + " : rien n'est écrit");
    const g = JSON.parse(garde);
    banc.tables = g.t; banc.activites = g.a; banc.inscrits = new Set(g.i); banc.valides = new Set(g.v); banc.user = g.u;
  }
  banc.verdict = { ok: false, retryAfterS: 30 };
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).status, 429);
  assert.equal(banc.stripe.length, 0);
});

test("④ payer : Stripe en panne → 502 et la place n'est pas gardée « en cours » ; une session périmée est fermée chez Stripe avant d'en ouvrir une autre", async () => {
  banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions$/, status: 500, data: { error: { code: "api_error" } } }];
  const ko = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([ko.status, ko.corps], [502, { error: "stripe_indisponible" }]);
  assert.equal(place().statut, "abandonne");
  banc.reponses = [];
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).status, 200, "on peut réessayer tout de suite");
  // La session arrive à moins de deux minutes de sa fin : fermée, puis une neuve.
  const p = place();
  p.session_expire_le = new Date(Date.now() + 60000).toISOString();
  banc.stripe = [];
  const r = await appeler({ action: "payer", eventId: "ev1" });
  assert.equal(r.status, 200);
  assert.deepEqual(banc.stripe.map((a) => a.chemin), ["/v1/checkout/sessions/" + p.stripe_session_id + "/expire", "/v1/checkout/sessions"]);
  assert.equal(p.statut, "abandonne");
  assert.notEqual(place().id, p.id);
  // Une session qu'on ne peut plus fermer parce qu'elle vient d'être PAYÉE : on n'en ouvre pas une seconde.
  const q = place();
  q.session_expire_le = new Date(Date.now() + 60000).toISOString();
  banc.stripe = [];
  banc.reponses = [{ chemin: /\/expire$/, status: 400, data: { error: { code: "checkout_session_not_open" } } },
    { chemin: /^\/v1\/checkout\/sessions\/cs_/, methode: "GET", data: { id: q.stripe_session_id, status: "complete" } }];
  const enVol = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([enVol.status, enVol.corps], [409, { error: "confirmation_en_cours" }]);
  assert.equal(q.statut, "en_cours", "la place attend son webhook");
  assert.equal(banc.stripe.some((a) => a.chemin === "/v1/checkout/sessions" && a.methode === "POST"), false);
});

test("⑤ webhook : « payé » ne s'écrit que sur un événement SIGNÉ qui correspond à la ligne (session, compte, montant)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  const evt = sessionPayee(p);
  // Sans signature valable, rien.
  assert.equal((await webhook(evt, { secret: "whsec_autre" })).status, 400);
  assert.equal((await webhook(evt, { t: Math.floor(Date.now() / 1000) - 3600 })).status, 400, "un vieil événement rejoué");
  assert.equal((await webhook(evt, { signature: "t=1,v1=abc" })).status, 400);
  delete banc.env.STRIPE_WEBHOOK_SECRET;
  assert.equal((await webhook(evt)).status, 400, "sans secret posé, aucun webhook n'est cru");
  banc.env.STRIPE_WEBHOOK_SECRET = SECRET;
  assert.equal(p.statut, "en_cours");
  // Signé, mais qui ne correspond pas à la ligne : reçu, ignoré.
  for (const faux of [sessionPayee(p, { id: "cs_autre" }), sessionPayee(p, { amount_total: 100 }), { ...sessionPayee(p), account: "acct_autre" }, sessionPayee(p, { metadata: { paiement_id: "pay_inconnu" } })]) {
    const r = await webhook(faux);
    assert.deepEqual([r.status, r.corps.ignore], [200, true]);
    assert.equal(p.statut, "en_cours");
  }
  assert.deepEqual((await webhook(sessionPayee(p, { payment_status: "unpaid" }))).corps, { recu: true, ignore: true });
  // Le bon.
  assert.deepEqual(await webhook(evt), { status: 200, corps: { recu: true } });
  assert.equal(p.statut, "paye");
  assert.equal(p.stripe_payment_intent, "pi_1");
  assert.ok(p.paye_le);
  // Rejoué par Stripe : sans effet.
  const paye = p.paye_le;
  await webhook(evt);
  assert.equal(p.paye_le, paye);
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true, centimes: 1500, maPlace: "paye", peutPayer: false, remboursable: true });
  const deja = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([deja.status, deja.corps], [409, { error: "deja_paye" }]);
});

test("⑤ webhook : session expirée, remboursement fait dans Stripe, compte validé ; base en panne → 500 pour que Stripe renvoie", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  await webhook({ type: "checkout.session.expired", account: "acct_orga", data: { object: { id: p.stripe_session_id, metadata: { paiement_id: p.id } } } });
  assert.equal(p.statut, "abandonne");
  await appeler({ action: "payer", eventId: "ev1" });
  const q = place();
  await webhook(sessionPayee(q));
  assert.equal(q.statut, "paye");
  await webhook({ type: "charge.refunded", account: "acct_autre", data: { object: { payment_intent: "pi_1", refunded: true } } });
  assert.equal(q.statut, "paye", "un autre compte ne rembourse pas cette place");
  await webhook({ type: "charge.refunded", account: "acct_orga", data: { object: { payment_intent: "pi_1", refunded: true } } });
  assert.equal(q.statut, "rembourse");
  banc.tables.paiement_comptes[0].pret = false;
  await webhook({ type: "account.updated", account: "acct_orga", data: { object: { id: "acct_orga", charges_enabled: true, details_submitted: true } } });
  assert.equal(banc.tables.paiement_comptes[0].pret, true);
  assert.deepEqual((await webhook({ type: "invoice.paid", data: { object: {} } })).corps, { recu: true, ignore: true });
  banc.panneBase = true;
  assert.equal((await webhook({ type: "account.updated", data: { object: { id: "acct_orga" } } })).status, 500);
});

async function payerEtConfirmer(uid = MOI) {
  const avant = banc.user;
  banc.user = { id: uid };
  banc.inscrits.add("ev1|" + uid); banc.valides.add("ev1|" + uid);
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  await webhook(sessionPayee(p, { payment_intent: "pi_" + p.id }));
  banc.user = avant;
  banc.stripe = [];
  return p;
}

test("⑥ rembourser : en entier, commission de PASSIO comprise, jusqu'à 24 h avant — après, c'est l'organisation ; annulée, toujours", async () => {
  const p = await payerEtConfirmer();
  const r = await appeler({ action: "rembourser", eventId: "ev1" });
  assert.deepEqual([r.status, r.corps], [200, { ok: true }]);
  const s = banc.stripe[0];
  assert.deepEqual([s.methode, s.chemin, s.compte, s.idempotence], ["POST", "/v1/refunds", "acct_orga", null], "aucune clé d'idempotence : Stripe garderait un ÉCHEC 24 h");
  assert.equal(s.params.payment_intent, "pi_" + p.id);
  assert.equal(s.params.refund_application_fee, "true");
  assert.equal(s.params.amount, undefined, "remboursement INTÉGRAL : aucun montant n'est passé");
  assert.equal(p.statut, "rembourse");
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { error: "aucune_place_payee" });
  // À deux heures du début : trop tard pour le participant.
  const q = await payerEtConfirmer();
  banc.activites.ev1.date_at = DANS_2H();
  const tard = await appeler({ action: "rembourser", eventId: "ev1" });
  assert.deepEqual([tard.status, tard.corps], [409, { error: "delai_depasse" }]);
  assert.equal(banc.stripe.length, 0);
  assert.equal(q.statut, "paye");
  // L'organisation annule : le participant se rembourse, même tard, même désinscrit.
  banc.activites.ev1.status = "cancelled";
  banc.inscrits.clear();
  assert.equal((await appeler({ action: "etat", eventId: "ev1" })).corps.remboursable, true);
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(q.statut, "rembourse");
  // L'activité SUPPRIMÉE : une place payée pour elle se rembourse encore ; sans place, 404.
  banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
  banc.inscrits.add("ev1|" + MOI);
  const o = await payerEtConfirmer();
  delete banc.activites.ev1;
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(o.statut, "rembourse");
  assert.equal(banc.stripe.at(-1).params["metadata[motif]"], "activite_supprimee");
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { error: "activite_introuvable" });
});

test("⑥ rembourser : Stripe refuse → 502, la place reste payée ; « déjà remboursée » chez Stripe remet l'état d'accord", async () => {
  const p = await payerEtConfirmer();
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, status: 402, data: { error: { code: "insufficient_funds" } } }];
  const ko = await appeler({ action: "rembourser", eventId: "ev1" });
  assert.deepEqual([ko.status, ko.corps], [502, { error: "stripe_indisponible" }]);
  assert.equal(p.statut, "paye");
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, status: 400, data: { error: { code: "charge_already_refunded" } } }];
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
});

test("⑦ l'organisation : rembourse une personne ou tout le monde, lit ses recettes — et personne d'autre", async () => {
  const p1 = await payerEtConfirmer(MOI);
  const p2 = await payerEtConfirmer(AUTRE);
  for (const action of ["rembourser_place", "rembourser_tous", "recettes"]) {
    const r = await appeler({ action, eventId: "ev1", userId: AUTRE });
    assert.deepEqual([r.status, r.corps], [403, { error: "reserve_organisation" }], action + " par un participant");
  }
  assert.equal(banc.stripe.length, 0);
  banc.user = { id: ORGA };
  const rec = (await appeler({ action: "recettes", eventId: "ev1" })).corps;
  assert.deepEqual([rec.total, rec.commission, rec.comptePret], [3000, 300, true]);
  assert.deepEqual(rec.places.map((l) => [l.nom, l.statut, l.centimes]), [["Moi Banc", "paye", 1500], ["Autre Banc", "paye", 1500]]);
  assert.equal((await appeler({ action: "rembourser_place", eventId: "ev1", userId: "a b" })).status, 400);
  assert.equal((await appeler({ action: "rembourser_place", eventId: "ev1", userId: AUTRE })).status, 200);
  assert.deepEqual([p1.statut, p2.statut], ["paye", "rembourse"]);
  banc.activites.ev1.date_at = DANS_2H();   // l'organisation n'a pas de délai
  const tous = await appeler({ action: "rembourser_tous", eventId: "ev1" });
  assert.deepEqual(tous.corps, { ok: true, rembourses: 1, echecs: 0, reste: false });
  assert.equal(p1.statut, "rembourse");
  assert.deepEqual((await appeler({ action: "recettes", eventId: "ev1" })).corps.total, 0);
  assert.deepEqual((await appeler({ action: "rembourser_tous", eventId: "ev1" })).corps, { ok: true, rembourses: 0, echecs: 0, reste: false });
  // Une page de paiement encore ouverte est fermée chez Stripe à l'annulation : elle ne sera pas payée après coup.
  banc.activites.ev1.date_at = DANS_3J();
  banc.user = { id: MOI };
  await appeler({ action: "payer", eventId: "ev1" });
  const ouverte = place();
  assert.equal(ouverte.statut, "en_cours");
  banc.user = { id: ORGA };
  banc.stripe = [];
  await appeler({ action: "rembourser_tous", eventId: "ev1" });
  assert.deepEqual(banc.stripe.map((a) => a.chemin), ["/v1/checkout/sessions/" + ouverte.stripe_session_id + "/expire"]);
  assert.equal(ouverte.statut, "abandonne");
});

test("⑧ compte de l'organisateur : créé une fois (Accounts v2, France), lien d'inscription Stripe, état relu chez Stripe", async () => {
  // MOI n'a pas de compte.
  assert.deepEqual((await appeler({ action: "compte" })).corps, { existe: false, pret: false, dossier: false });
  assert.equal(banc.plafonds.length, 1, "`compte` relit chez Stripe : plafonné comme les écritures");
  banc.verdict = { ok: false, retryAfterS: 30 };
  assert.equal((await appeler({ action: "compte" })).status, 429);
  banc.verdict = { ok: true };
  const r = await appeler({ action: "compte_lien" });
  assert.deepEqual([r.status, r.corps], [200, { url: "https://accounts.stripe.com/r/acct_neuf#alu_test_banc" }]);
  const [creation, lien] = banc.stripe;
  assert.deepEqual([creation.chemin, creation.compte, creation.idempotence], ["/v2/core/accounts", null, "compte3-" + MOI]);
  assert.deepEqual(creation.params, {
    identity: { country: "FR" },
    configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
    dashboard: "full", metadata: { passio_user_id: MOI },
  }, "l'organisateur est le vendeur, avec son tableau de bord, ses frais et son identité chez Stripe");
  assert.equal(lien.chemin, "/v2/core/account_links");
  assert.deepEqual(lien.params, { account: "acct_neuf", use_case: { type: "account_onboarding", account_onboarding: {
    refresh_url: "https://app.example/?paiement=compte&reprise=1", return_url: "https://app.example/?paiement=compte" } } });
  const ligne = banc.tables.paiement_comptes.find((c) => c.user_id === MOI);
  assert.deepEqual([ligne.stripe_account_id, ligne.pret], ["acct_neuf", false], "créé, pas encore prêt : c'est Stripe qui le dira");
  // Un second appel ne crée pas un second compte.
  banc.stripe = [];
  await appeler({ action: "compte_lien" });
  assert.deepEqual(banc.stripe.map((a) => a.chemin), ["/v2/core/account_links"]);
  // Relu chez Stripe : prêt.
  assert.deepEqual((await appeler({ action: "compte" })).corps, { existe: true, pret: true, dossier: true, relu: true });
  assert.equal(ligne.pret, true);
  banc.reponses = [{ chemin: /^\/v1\/accounts\//, status: 500, data: { error: {} } }];
  assert.deepEqual((await appeler({ action: "compte" })).corps, { existe: true, pret: true, dossier: true, relu: false });
  banc.reponses = [{ chemin: /^\/v2\/core\/account_links$/, status: 500, data: { error: {} } }];
  assert.equal((await appeler({ action: "compte_lien" })).status, 502);
});

test("⑧ bis un refus de Stripe est journalisé — code et champ, sans e-mail ni identifiant de compte", async () => {
  const lignes = [], reel = console.error;
  console.error = (...a) => lignes.push(a.join(" "));
  try {
    banc.reponses = [{ chemin: /^\/v2\/core\/accounts$/, status: 400, data: { error: { code: "account_token_required", param: "contact_email", message: "moi@banc.example" } } }];
    assert.equal((await appeler({ action: "compte_lien" })).status, 502);
  } finally { console.error = reel; }
  assert.equal(lignes.length, 1);
  assert.match(lignes[0], /^stripe_refus .*"status":400,"code":"account_token_required","champ":"contact_email"/);
  assert.doesNotMatch(lignes[0], /banc\.example|acct_\w/);
});

test("⑨ une action inconnue : 400 ; un corps illisible : 400 ; la base en panne : 500 — jamais un succès", async () => {
  assert.deepEqual((await appeler({ action: "vider_la_caisse", eventId: "ev1" })).corps, { error: "action_inconnue" });
  assert.equal((await appeler({})).status, 400);
  assert.equal((await appeler(null, { brut: "{" })).status, 400);
  banc.panneBase = true;
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).status, 500);
  assert.equal((await appeler({ action: "etat", eventId: "ev1" })).status, 500);
  assert.equal(banc.stripe.length, 0);
});
