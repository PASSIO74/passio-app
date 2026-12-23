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
import * as versStripe from "../../supabase/functions/_shared/stripe.js";

const SOURCE = fs.readFileSync("supabase/functions/paiements/index.ts", "utf8");
const URL_FN = "https://banc.example/functions/v1/paiements";
const MOI = "11111111-1111-4111-8111-111111111111";
const ORGA = "22222222-2222-4222-8222-222222222222";
const AUTRE = "33333333-3333-4333-8333-333333333333";
const SECRET = "whsec_banc";
const DANS_3J = () => new Date(Date.now() + 72 * 3600 * 1000).toISOString().slice(0, 19);
const DANS_2H = () => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 19);

const banc = { user: null, env: {}, tables: {}, activites: {}, inscrits: new Set(), valides: new Set(), stripe: [], reponses: [], rendus: [], verdict: { ok: true }, panneBase: false };

// ── Une base en mémoire : juste ce que la fonction demande à supabase-js ──
function requeteTable(nom) {
  const filtres = [];
  let op = "select", valeurs = null, limite = null, unique = false, relire = false, tri = null;
  const lignes = () => banc.tables[nom].filter((l) => filtres.every((f) => f(l)));
  const vivante = (l) => ["en_cours", "paye"].includes(l.statut);
  const q = {
    select: () => { relire = true; return q; },
    insert: (v) => { op = "insert"; valeurs = v; return q; },
    update: (v) => { op = "update"; valeurs = v; return q; },
    delete: () => { op = "delete"; return q; },
    eq: (c, v) => { filtres.push((l) => l[c] === v); return q; },
    in: (c, vs) => { filtres.push((l) => vs.includes(l[c])); return q; },
    is: (c, v) => { filtres.push((l) => (l[c] ?? null) === v); return q; },
    not: (c, op, v) => { assert.equal(op, "is"); filtres.push((l) => (l[c] ?? null) !== v); return q; },
    gt: (c, v) => { filtres.push((l) => Date.parse(l[c]) > Date.parse(v)); return q; },
    order: (c, { ascending = true } = {}) => { tri = [c, ascending ? 1 : -1]; return q; },
    limit: (n) => { limite = n; return q; },
    maybeSingle: () => { unique = true; return q; },
    then: (ok, ko) => Promise.resolve().then(async () => {
      if (banc.panneBase) return { data: null, error: { code: "57014", message: "panne" } };
      if (op === "insert") {
        const l = { statut: "en_cours", pret: false, dossier_envoye: false, ...valeurs };
        if (nom === "event_paiements" && banc.tables[nom].some((x) => x.event_id === l.event_id && x.user_id === l.user_id && vivante(x))) return { data: null, error: { code: "23505" } };
        if (nom === "paiement_comptes" && banc.tables[nom].some((x) => x.user_id === l.user_id)) return { data: null, error: { code: "23505" } };
        // `trg_paiements_date_payee` : la base retient la date payée, et jusqu'à quand on peut se faire rembourser seul.
        if (nom === "event_paiements" && banc.activites[l.event_id]?.date_at) dater(l, banc.activites[l.event_id].date_at);
        banc.tables[nom].push(l);
        return { data: null, error: null };
      }
      if (op === "update") {
        const touchees = lignes();
        // L'index `event_paiements_une_place` : une seule place vivante par personne et par activité, à la mise à jour aussi.
        if (nom === "event_paiements" && touchees.some((l) => !vivante(l) && vivante({ ...l, ...valeurs })
          && banc.tables[nom].some((x) => x !== l && x.event_id === l.event_id && x.user_id === l.user_id && vivante(x)))) return { data: null, error: { code: "23505" } };
        for (const l of touchees) Object.assign(l, valeurs);
        return { data: relire ? touchees.map((l) => ({ ...l })) : null, error: null };
      }
      // Quitter l'activité, c'est `event_attendees` : la base retire l'accord avec l'inscription.
      if (op === "delete") {
        assert.equal(nom, "event_attendees");
        for (const cle of [...banc.inscrits]) { const [event_id, user_id] = cle.split("|"); if (filtres.every((f) => f({ event_id, user_id }))) { banc.inscrits.delete(cle); banc.valides.delete(cle); } }
        return { data: null, error: null };
      }
      let r = lignes().map((l) => ({ ...l }));
      if (tri) r.sort((a, b) => (String(a[tri[0]] ?? "") < String(b[tri[0]] ?? "") ? -1 : 1) * tri[1]);
      if (limite !== null) r = r.slice(0, limite);
      // Ce qui arrive APRÈS cette lecture et avant que la fonction s'en serve (comme `banc.entre` pour le contexte).
      const apres = nom === "event_paiements" ? banc.apresLecture : null;
      if (apres) { banc.apresLecture = null; await apres(); }
      return { data: unique ? (r[0] ?? null) : r, error: null };
    }).then(ok, ko),
  };
  return q;
}
// La règle du participant vit en BASE, éprouvée par tests/sql/migration-paiements-a-rendre.test.sh (et jouée en vrai
// par paiements-reel.spec.js). Ici, juste de quoi donner à lire à la fonction ce que la base lui dirait.
function dater(l, date) { l.activite_le = date + "Z"; l.recours_jusqu_au = new Date(Date.parse(date + "Z") - 24 * 3600e3).toISOString(); }
function deplacer(p, date) {
  banc.activites[p.event_id].date_at = date;
  p.recours_jusqu_au = new Date(Math.max(Date.parse(date + "Z"), Date.now() + 48 * 3600e3) - 24 * 3600e3).toISOString();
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
      session_expire_le: p.session_expire_le ?? null, stripe_payment_intent: p.stripe_payment_intent ?? null, stripe_account_id: p.stripe_account_id,
      a_rendre_le: p.a_rendre_le ?? null, remboursement: p.remboursement ?? null, recours_jusqu_au: p.recours_jusqu_au ?? null,
      remboursable: e.status === "cancelled" || !(Date.parse(p.recours_jusqu_au) < Date.now()), deplacee: Math.abs(Date.parse(e.date_at + "Z") - Date.parse(p.activite_le)) >= 3600e3 } : null,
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
        if (banc.panneBase || banc.panneContexte) return { data: null, error: { message: "panne" } };
        const data = contexte(args.p_event_id, args.p_user_id);
        // Ce qui arrive APRÈS cette lecture et avant que la fonction s'en serve.
        const entre = banc.entre; banc.entre = null;
        if (entre) await entre();
        return { data, error: null };
      },
    }),
  },
  "../_shared/paiements.js": logique,
  "../_shared/stripe.js": versStripe,
  "../_shared/plafond.js": {
    verifierPlafondEnBase: async (admin, uid, nom, plafond) => { banc.plafonds.push({ uid, nom, plafond }); return banc.verdict; },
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
  if (prevue && prevue.data) { status = prevue.status ?? 200; data = prevue.data; }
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
  // Les remboursements vivent dans `banc.rendus` : Stripe les garde, et les relit à qui le demande.
  else if (u.pathname === "/v1/refunds" && init.method === "GET") data = { object: "list", data: banc.rendus.filter((r) => r.payment_intent === u.searchParams.get("payment_intent") && r.compte === appel.compte) };
  else if (u.pathname === "/v1/refunds") {
    if (banc.rendus.some((r) => r.payment_intent === params.payment_intent && ["succeeded", "pending"].includes(r.status) && r.amount === 1500)) { status = 400; data = { error: { code: "charge_already_refunded" } }; }
    else data = chezStripe(params.payment_intent, { status: "succeeded", ...(banc.soldeVide ? { status: "pending", pending_reason: "insufficient_funds" } : {}) });
  }
  else if (/^\/v1\/accounts\//.test(u.pathname)) data = { id: u.pathname.split("/").pop(), charges_enabled: true, details_submitted: true };
  else { status = 404; data = { error: { code: "resource_missing" } }; }
  const reponse = new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  if (prevue && prevue.puis) prevue.puis();   // ce qui arrive juste après que Stripe a agi
  // Stripe a fait ce qu'on lui demande, mais tarde à le dire : la suite passe `prevue.tarde` (une promesse).
  return prevue && prevue.tarde ? prevue.tarde.then(() => reponse) : Promise.resolve(reponse);
}

// Un remboursement chez Stripe : de tout le prix, sur le compte de l'organisateur, sauf mention contraire.
function chezStripe(payment_intent, o = {}) {
  const r = { id: "re_" + (banc.rendus.length + 1), object: "refund", payment_intent, compte: "acct_orga", amount: 1500, status: "succeeded", ...o };
  banc.rendus.push(r);
  return r;
}
/** Un message de Stripe sur les remboursements d'un paiement. Son contenu peut mentir : seul le paiement qu'il nomme compte. */
const surRemboursement = (type, o, compte = "acct_orga") => webhook({ type, account: compte, data: { object: { payment_intent: "pi_1", ...o } } });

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
  banc.rendus = [];
  banc.soldeVide = false;
  banc.plafonds = [];
  banc.verdict = { ok: true };
  banc.panneBase = false;
  banc.entre = null;
  banc.apresLecture = null;
  banc.panneContexte = false;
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
/** Attend que la fonction ait parlé à Stripe — et échoue, au lieu de tourner sans fin, si elle ne le fait plus. */
async function stripeAppele() {
  for (let i = 0; i < 2000 && !banc.stripe.length; i++) await new Promise((ok) => setImmediate(ok));
  assert.ok(banc.stripe.length, "la fonction n'a rien demandé à Stripe");
}
const place = () => banc.tables.event_paiements.at(-1);
const sessionPayee = (p, plus = {}, ilYa = 0) => ({ type: "checkout.session.completed", account: p.stripe_account_id, created: Math.floor(Date.now() / 1000) - ilYa,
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

test("③ etat : une place remboursée se dit, inscrit ou non — la dernière, la sienne, et rien d'une place repayée (2026-12-23)", async () => {
  const rendue = (id, user_id, rembourse_le) => ({ id, event_id: "ev1", user_id, statut: "rembourse", montant_centimes: 1500, rembourse_le });
  banc.tables.event_paiements.push(rendue("pay_a", AUTRE, "2026-12-20T10:00:00+00:00"));
  assert.equal("rembourseLe" in (await appeler({ action: "etat", eventId: "ev1" })).corps, false, "celle d'un autre");
  banc.tables.event_paiements.push(rendue("pay_c", MOI, "2026-12-19T10:00:00+00:00"), rendue("pay_b", MOI, "2026-12-21T10:00:00+00:00"));
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true, rembourseLe: "2026-12-21T10:00:00+00:00", centimes: 1500, maPlace: null, peutPayer: true });
  banc.valides.clear();
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true, rembourseLe: "2026-12-21T10:00:00+00:00" });
  banc.inscrits.clear();
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: false, rembourseLe: "2026-12-21T10:00:00+00:00" }, "désinscrite, elle n'apprend rien de plus que son remboursement");
  Object.assign(banc.tables.event_paiements.at(-1), { event_id: "supprimee" });
  assert.deepEqual((await appeler({ action: "etat", eventId: "supprimee" })).corps, { actif: true, payable: false, rembourseLe: "2026-12-21T10:00:00+00:00" }, "l'activité n'existe plus : le retour de Stripe le lit quand même");
  banc.tables.event_paiements.at(-1).event_id = "ev1";
  banc.inscrits.add("ev1|" + MOI); banc.valides.add("ev1|" + MOI);
  await appeler({ action: "payer", eventId: "ev1" });
  assert.equal("rembourseLe" in (await appeler({ action: "etat", eventId: "ev1" })).corps, false, "une place de nouveau en cours prend le dessus");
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
  const trop = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([trop.status, trop.corps], [429, { error: "plafond", retry_after_s: 30 }], "un motif fermé : c'est lui que l'app traduit (`MESSAGES.plafond`)");
  assert.equal(trop.entetes.get("Retry-After"), "30");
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

test("④ payer : l'organisation a changé son prix — la page ouverte à l'ancien prix est fermée, la neuve est au prix affiché (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  banc.activites.ev1.price = 12;
  banc.stripe = [];
  assert.equal((await appeler({ action: "etat", eventId: "ev1" })).corps.centimes, 1200, "la fiche affiche 12 €");
  const r = await appeler({ action: "payer", eventId: "ev1" });
  assert.equal(r.status, 200);
  assert.deepEqual(banc.stripe.map((a) => a.chemin), ["/v1/checkout/sessions/" + p.stripe_session_id + "/expire", "/v1/checkout/sessions"]);
  assert.deepEqual([banc.stripe[1].params["line_items[0][price_data][unit_amount]"], banc.stripe[1].params["payment_intent_data[application_fee_amount]"]], ["1200", "120"]);
  assert.deepEqual(banc.tables.event_paiements.map((l) => [l.statut, l.montant_centimes]), [["abandonne", 1500], ["en_cours", 1200]]);
});

test("④ payer : deux « Payer » qui se croisent pendant que Stripe répond — UNE seule page reste payable, celle que la base connaît (2026-12-23)", async () => {
  // `casser` : ce qui passe devant pendant que le premier « Payer » attend Stripe.
  for (const [quoi, devant] of [
    ["un second « Payer »", async () => (await appeler({ action: "payer", eventId: "ev1" })).corps.url],
    ["l'annulation de l'activité", async () => { banc.user = { id: ORGA }; const r = await appeler({ action: "rembourser_tous", eventId: "ev1" }); assert.equal(r.status, 200); return null; }],
  ]) {
    banc.tables.event_paiements = []; banc.stripe = []; banc.user = { id: MOI }; numero = 0;
    let lacher;
    banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions$/, tarde: new Promise((ok) => { lacher = ok; }) }];
    const premier = appeler({ action: "payer", eventId: "ev1" });
    await stripeAppele();   // Stripe a reçu la première demande
    banc.reponses = [];
    const url = await devant();
    lacher();
    const r = await premier;
    assert.deepEqual([r.status, r.corps], [409, { error: "confirmation_en_cours" }], quoi + " : le premier n'a pas de page à montrer");
    const fermees = banc.stripe.filter((a) => /\/expire$/.test(a.chemin)).map((a) => a.chemin.split("/")[4]);
    assert.deepEqual(fermees, ["cs_1"], quoi + " : sa page est fermée chez Stripe");
    const vivantes = banc.tables.event_paiements.filter((l) => l.statut === "en_cours");
    assert.deepEqual(vivantes.map((l) => l.stripe_session_url), url ? [url] : [], quoi + " : la base ne garde que la page rendue");
  }
});

test("④ payer : la page du premier s'ouvre juste après que le second a lu la base — le second ne l'abandonne pas sous ses pieds (2026-12-23)", async () => {
  let lacher;
  banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions$/, tarde: new Promise((ok) => { lacher = ok; }) }];
  const premier = appeler({ action: "payer", eventId: "ev1" });
  await stripeAppele();
  banc.reponses = [];
  banc.entre = async () => { lacher(); assert.equal((await premier).status, 200); };
  const second = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([second.status, second.corps], [409, { error: "confirmation_en_cours" }]);
  assert.deepEqual(banc.tables.event_paiements.map((l) => [l.statut, l.stripe_session_id]), [["en_cours", "cs_1"]], "la page que la personne a sous les yeux reste celle de la base");
  assert.equal(banc.stripe.some((a) => /\/expire$/.test(a.chemin)), false);
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).corps.url, (await premier).corps.url, "redemandée, elle se rouvre");
});

/** Ce que fait l'organisation : elle annule, puis l'app demande de rembourser tout le monde. */
async function annulerLaSortie() {
  const avant = banc.user;
  banc.activites.ev1.status = "cancelled";
  banc.user = { id: ORGA };
  const r = await appeler({ action: "rembourser_tous", eventId: "ev1" });
  banc.user = avant;
  return r;
}
const ouvertesChezStripe = () => {
  const fermees = new Set(banc.stripe.filter((a) => /\/expire$/.test(a.chemin)).map((a) => a.chemin.split("/")[4]));
  return Array.from({ length: numero }, (_, i) => "cs_" + (i + 1)).filter((id) => !fermees.has(id));
};

test("④ payer : l'activité est annulée juste après que « Payer » a lu la base — aucune page ne reste payable (2026-12-23)", async () => {
  // L'annulation et son remboursement passent EN ENTIER avant que la place ne soit écrite : ils n'ont rien vu à fermer.
  banc.entre = async () => assert.deepEqual((await annulerLaSortie()).corps, { ok: true, rembourses: 0, echecs: 0, reste: false });
  const r = await appeler({ action: "payer", eventId: "ev1" });
  assert.deepEqual([r.status, r.corps], [409, { error: "activite_fermee" }]);
  assert.deepEqual(ouvertesChezStripe(), []);
  assert.equal(place().statut, "abandonne");
});

test("④ payer : la page s'ouvre pendant que l'annulation ferme les pages — celui des deux qui la voit la ferme (2026-12-23)", async () => {
  let lacher;
  banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions$/, tarde: new Promise((ok) => { lacher = ok; }) }];
  const premier = appeler({ action: "payer", eventId: "ev1" });
  await stripeAppele();
  banc.reponses = [];
  // `rembourser_tous` vient de lire la place SANS page ; « Payer » écrit la sienne juste avant l'abandon.
  banc.apresLecture = async () => { lacher(); await premier; };
  assert.equal((await annulerLaSortie()).status, 200);
  assert.deepEqual([(await premier).status, (await premier).corps], [409, { error: "activite_fermee" }]);
  assert.deepEqual(ouvertesChezStripe(), []);
  assert.equal(banc.tables.event_paiements.some((l) => l.statut === "en_cours"), false);
});

test("④ payer : le prix ou la participation change pendant que Stripe répond — la page n'est pas montrée ; impossible à fermer, elle ne l'est pas davantage (2026-12-23)", async () => {
  for (const [code, changer, remettre] of [
    ["prix_change", () => { banc.activites.ev1.price = 12; }, () => { banc.activites.ev1.price = 15; }],
    ["participation_requise", () => banc.valides.clear(), () => banc.valides.add("ev1|" + MOI)],
    ["activite_fermee", () => { delete banc.activites.ev1; }, () => {}],
  ]) for (const refermable of [true, false]) {
    if (code === "activite_fermee") banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
    banc.tables.event_paiements = []; banc.stripe = [];
    banc.reponses = refermable ? [] : [{ chemin: /\/expire$/, status: 500, data: { error: { code: "api_error" } } }];
    banc.entre = async () => changer();
    const r = await appeler({ action: "payer", eventId: "ev1" });
    assert.deepEqual([r.status, r.corps], [409, { error: code }], code);
    assert.equal(place().statut, refermable ? "abandonne" : "en_cours", code + " : une page qu'on n'a pas pu fermer reste connue de la base");
    remettre();
  }
  // La base ne répond plus au moment de relire : rien n'est montré, et la page se rouvre au geste suivant.
  banc.tables.event_paiements = []; banc.stripe = []; banc.reponses = [];
  banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
  let lacher;
  banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions$/, tarde: new Promise((ok) => { lacher = ok; }) }];
  const enVol = appeler({ action: "payer", eventId: "ev1" });
  await stripeAppele();
  banc.reponses = [];
  banc.panneContexte = true;
  lacher();
  assert.equal((await enVol).status, 500);
  banc.panneContexte = false;
  assert.equal((await appeler({ action: "payer", eventId: "ev1" })).corps.url, place().stripe_session_url);
  assert.equal(banc.stripe.length, 1, "la même page, pas une seconde");
});

test("⑤ webhook : payée sur une activité annulée, supprimée ou rangée dans le passé entre-temps — l'argent est rendu d'office, une seule fois (2026-12-23)", async () => {
  for (const [motif, fermer] of [["activite_annulee", () => { banc.activites.ev1.status = "cancelled"; }],
    ["date_passee", () => deplacer(place(), new Date(Date.now() - 60e3).toISOString().slice(0, 19))],
    ["activite_supprimee", () => { delete banc.activites.ev1; place().a_rendre_le = "2026-12-23T08:00:00Z"; }],   // marquée par la base
    ["activite_supprimee", () => { delete banc.activites.ev1; place().activite_le = null; }]]) {   // née juste après la suppression : jamais datée
    banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
    banc.tables.event_paiements = []; banc.reponses = []; banc.rendus = [];
    await appeler({ action: "payer", eventId: "ev1" });
    const p = place(), evt = sessionPayee(p);
    fermer();
    banc.stripe = [];
    // Stripe refuse (solde insuffisant) : 500, il renverra — la place reste payée, donc remboursable à la main.
    banc.reponses = [{ chemin: /^\/v1\/refunds$/, status: 402, data: { error: { code: "insufficient_funds" } } }];
    assert.equal((await webhook(evt)).status, 500, motif);
    assert.equal(p.statut, "paye");
    banc.reponses = [];
    assert.deepEqual(await webhook(evt), { status: 200, corps: { recu: true } });
    assert.equal(p.statut, "rembourse");
    const rendu = banc.stripe.at(-1);
    assert.deepEqual([rendu.chemin, rendu.compte, rendu.params.payment_intent, rendu.params.refund_application_fee, rendu.params["metadata[motif]"]], ["/v1/refunds", "acct_orga", "pi_1", "true", motif]);
    // Renvoyé encore : rien de plus.
    const n = banc.stripe.length;
    assert.equal((await webhook(evt)).status, 200);
    assert.deepEqual([banc.stripe.length, p.statut], [n, "rembourse"]);
  }
  // Une activité qui a lieu : payée, et rien n'est remboursé — déplacée de deux jours, commencée pendant qu'on payait, ou
  // déplacée puis TENUE avant que Stripe nous le dise, une fois ou deux.
  const dans = (h) => new Date(Date.now() + h * 3600e3).toISOString().slice(0, 19);
  for (const [change, paye] of [[() => {}, 0], [() => deplacer(place(), dans(120)), 0], [() => { deplacer(place(), dans(-0.1)); dater(place(), dans(-0.1)); }, 0], [() => deplacer(place(), dans(-2)), 3 * 3600]]) {
    banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
    banc.tables.event_paiements = [];
    await appeler({ action: "payer", eventId: "ev1" });
    banc.stripe = [];
    change();
    for (let i = 0; i < 2; i++) await webhook(sessionPayee(place(), {}, paye));
    assert.deepEqual([place().statut, banc.stripe.length], ["paye", 0]);
  }
  // Elle a eu lieu, puis a été rangée ; Stripe n'arrive à nous le dire qu'après : l'argent reste.
  banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
  banc.tables.event_paiements = [];
  await appeler({ action: "payer", eventId: "ev1" });
  banc.stripe = []; delete banc.activites.ev1;
  await webhook(sessionPayee(place()));
  assert.deepEqual([place().statut, banc.stripe.length], ["paye", 0]);
});

test("⑤ webhook : « remboursé » arrive avant « payé » — la place finit remboursée, pas payée pour toujours (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place(), rembourse = (o, compte) => surRemboursement("charge.refunded", { refunded: true, metadata: { paiement_id: p.id }, ...o }, compte);
  const page = (payment_intent, status = 200) => { banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions\/cs_1$/, methode: "GET", status, data: status === 200 ? { id: "cs_1", status: "complete", payment_intent } : { error: { code: "api_error" } } }]; };
  chezStripe("pi_1");
  page("pi_1");
  await rembourse({}, "acct_autre");
  assert.deepEqual([p.statut, p.stripe_payment_intent], ["en_cours", undefined], "pas un autre compte");
  // Un autre débit de l'organisateur, qui porte la même référence : Stripe dit que ce n'est pas le paiement de NOTRE page.
  chezStripe("pi_un_euro", { amount: 1500 });
  await rembourse({ payment_intent: "pi_un_euro" });
  assert.deepEqual([p.statut, p.stripe_payment_intent], ["en_cours", undefined]);
  // Stripe ne répond pas : il renverra.
  page(null, 500);
  assert.equal((await rembourse()).status, 500);
  assert.equal(p.statut, "en_cours");
  page("pi_1");
  await rembourse();
  assert.deepEqual([p.statut, p.stripe_payment_intent], ["rembourse", "pi_1"]);
  const quand = p.rembourse_le;
  assert.equal((await webhook(sessionPayee(p))).status, 200);
  assert.equal((await rembourse()).status, 200);
  assert.deepEqual([p.statut, p.rembourse_le, p.paye_le], ["rembourse", quand, undefined]);
});

test("⑤ webhook : « payé » et « remboursé » dans le même instant — la place finit remboursée (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  chezStripe("pi_1");
  let lacher;
  banc.reponses = [{ chemin: /^\/v1\/checkout\/sessions\/cs_1$/, methode: "GET", data: { id: "cs_1", payment_intent: "pi_1" }, tarde: new Promise((ok) => { lacher = ok; }) }];
  banc.stripe = [];
  const premier = surRemboursement("charge.refunded", { metadata: { paiement_id: p.id } });
  await stripeAppele();
  // « payé » s'écrit pendant que Stripe dit à « remboursé » que ce paiement est bien celui de notre page.
  await webhook(sessionPayee(p));
  assert.equal(p.statut, "paye");
  lacher();
  assert.equal((await premier).status, 200);
  assert.equal(p.statut, "rembourse");
  // Deux messages lus en même temps : celui qui a lu avant l'autre ne réécrit pas ce qu'il a changé, il relit.
  Object.assign(p, { statut: "paye", rembourse_le: null });
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "GET", puis: () => { banc.reponses = []; Object.assign(p, { statut: "rembourse", rembourse_le: "2026-12-23T08:00:00Z", maj: "un autre" }); } }];
  assert.equal((await surRemboursement("refund.updated")).status, 200);
  assert.deepEqual([p.statut, p.rembourse_le], ["rembourse", "2026-12-23T08:00:00Z"]);
  // Toujours devancé : on ne prétend pas avoir écrit, Stripe renverra.
  Object.assign(p, { statut: "paye", rembourse_le: null });
  let n = 0;
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "GET", puis: () => { p.maj = "un autre " + ++n; } }];
  assert.deepEqual([(await surRemboursement("refund.updated")).status, n, p.statut], [500, 3, "paye"]);
});

test("⑤ webhook : la banque rejette un remboursement accepté — la place redevient payée et le dit ; plus aucun essai automatique (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  await webhook(sessionPayee(p));
  const recettes = async () => { banc.user = { id: ORGA }; const r = (await appeler({ action: "recettes", eventId: "ev1" })).corps; banc.user = { id: MOI }; return r.places.map((l) => [l.statut, l.remboursement ?? null, l.aRendre]); };
  // Remboursé puis annulé par l'organisateur, dans Stripe, sans que la place ait jamais été dite rendue : rien ne change.
  const raté = chezStripe("pi_1", { status: "canceled" });
  assert.equal((await surRemboursement("refund.updated", { status: "canceled" })).status, 200);
  assert.equal((await surRemboursement("charge.refunded", { refunded: true })).status, 200, "le « remboursé » qui traînait");
  assert.deepEqual([p.statut, p.remboursement ?? null], ["paye", null]);
  p.a_rendre_le = "2026-12-23T08:00:00Z";
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
  banc.rendus.at(-1).status = "failed";
  await surRemboursement("refund.failed", { payment_intent: "pi_autre" });
  await surRemboursement("refund.failed", {}, "acct_autre");
  assert.equal(p.statut, "rembourse", "ni un autre paiement, ni un autre compte");
  assert.equal((await surRemboursement("refund.failed")).status, 200);
  const echec = [p.statut, p.rembourse_le, p.a_rendre_le, p.remboursement];
  assert.deepEqual(echec, ["paye", null, null, "echoue"]);
  // Le « remboursé » de tout à l'heure, en retard ou en double : l'argent est toujours chez l'organisateur.
  const depuis = p.remboursement_le;
  assert.equal((await surRemboursement("charge.refunded", { refunded: true })).status, 200);
  assert.deepEqual([[p.statut, p.rembourse_le, p.a_rendre_le, p.remboursement], p.remboursement_le], [echec, depuis]);
  // La personne le lit ; redemander repartirait vers la même carte fermée. L'organisation le lit dans « Paiements ».
  banc.inscrits.add("ev1|" + MOI); banc.valides.add("ev1|" + MOI);
  const vu = (await appeler({ action: "etat", eventId: "ev1" })).corps;
  assert.deepEqual([vu.maPlace, vu.nonAbouti, vu.remboursable, vu.peutPayer], ["paye", true, false, false]);
  banc.stripe = [];
  const encore = await appeler({ action: "rembourser", eventId: "ev1" });
  assert.deepEqual([encore.status, encore.corps, banc.stripe.length], [409, { error: "remboursement_echoue" }, 0]);
  assert.equal((await appeler({ action: "rembourse_autrement", eventId: "ev1", userId: MOI })).status, 403, "ce n'est pas à la personne de le dire");
  assert.deepEqual(await recettes(), [["paye", "echoue", false]]);
  // Rendu autrement : l'organisation le note, l'alerte s'éteint. Une fois ; et l'échec d'avant, renvoyé, ne la rallume pas.
  const noter = async (userId) => { banc.user = { id: ORGA }; const r = await appeler({ action: "rembourse_autrement", eventId: "ev1", userId }); banc.user = { id: MOI }; return [r.status, r.corps.error]; };
  assert.deepEqual([await noter("a b"), await noter(AUTRE), await noter(MOI), await noter(MOI)], [[400, "personne_invalide"], [409, "aucune_place_payee"], [200, undefined], [409, "aucune_place_payee"]]);
  assert.deepEqual([p.statut, p.remboursement, banc.stripe.length], ["rembourse", "autrement", 0], "rien n'est demandé à Stripe");
  assert.ok(Date.parse(p.rembourse_le) > 0 && Date.parse(p.remboursement_le) > 0);
  await surRemboursement("refund.updated", { status: "failed" });
  assert.deepEqual([p.statut, p.remboursement], ["rembourse", "autrement"]);
  assert.equal((await appeler({ action: "etat", eventId: "ev1" })).corps.remboursement, "autrement", "la fiche ne promet pas un virement sur sa carte");
  // Il finit par la rembourser depuis Stripe : c'est cela qu'on dit.
  chezStripe("pi_1");
  await surRemboursement("refund.created");
  assert.deepEqual([p.statut, p.remboursement, p.remboursement_le], ["rembourse", null, null]);
  // Repayée depuis : l'échec se note sur l'ancienne place, sans en faire deux vivantes — et se voit.
  await appeler({ action: "payer", eventId: "ev1" });
  assert.notEqual(place().id, p.id);
  banc.rendus.at(-1).status = "failed";
  for (let i = 0; i < 2; i++) assert.equal((await surRemboursement("refund.failed")).status, 200);
  assert.deepEqual([p.statut, p.remboursement], ["rembourse", "echoue"]);
  assert.deepEqual(await recettes(), [["rembourse", "echoue", false]]);
  assert.deepEqual([await noter(MOI), p.remboursement, place().statut], [[200, undefined], "autrement", "en_cours"], "la place repayée n'est pas touchée");
  assert.ok(raté);
});

test("⑤ le solde Stripe de l'organisateur ne couvre pas : le remboursement attend, chacun le lit ; il passe, ou l'organisateur l'annule chez Stripe (2026-12-23)", async () => {
  const p = await payerEtConfirmer(), pi = "pi_" + p.id;
  const suite = (o = {}) => surRemboursement("refund.updated", { payment_intent: pi, ...o });
  const enBase = () => [p.statut, p.remboursement ?? null];
  banc.soldeVide = true;
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { ok: true, attend: true });
  assert.deepEqual(enBase(), ["rembourse", "attend"]);
  const depuis = p.remboursement_le;
  // Le « remboursé » qui suit n'y change rien, même s'il se dit passé : Stripe, relu, dit qu'il attend.
  for (const o of [{}, { status: "succeeded" }]) assert.equal((await suite(o)).status, 200);
  assert.deepEqual([enBase(), p.remboursement_le], [["rembourse", "attend"], depuis]);
  const lit = async () => { const e = (await appeler({ action: "etat", eventId: "ev1" })).corps; return [!!e.rembourseLe, e.remboursement]; };
  assert.deepEqual(await lit(), [true, "attend"]);
  banc.user = { id: ORGA };
  assert.deepEqual((await appeler({ action: "recettes", eventId: "ev1" })).corps.places.map((l) => [l.statut, l.remboursement]), [["rembourse", "attend"]]);
  banc.user = { id: MOI };
  // Stripe ne répond pas, ou répond de travers : rien n'est écrit, il renverra.
  Object.assign(banc.rendus[0], { status: "succeeded", pending_reason: null });
  for (const panne of [{ status: 500, data: { error: { code: "api_error" } } }, { data: { object: "list" } }]) {
    banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "GET", ...panne }];
    assert.equal((await suite()).status, 500);
  }
  banc.reponses = [];
  assert.deepEqual(enBase(), ["rembourse", "attend"]);
  // Le solde revient, l'argent part. La date du remboursement reste celle où il a été demandé.
  const quand = p.rembourse_le;
  assert.equal((await suite()).status, 200);
  assert.deepEqual([enBase(), p.remboursement_le, p.rembourse_le, await lit()], [["rembourse", null], null, quand, [true, undefined]]);
  // L'organisateur l'annule chez Stripe : l'argent est chez lui, la place redevient payée, et se dit non aboutie.
  banc.rendus[0].status = "canceled";
  await suite();
  assert.deepEqual(enBase(), ["paye", "echoue"]);
  // Il la rembourse finalement depuis l'app : ce qu'on savait des essais d'avant ne vaut plus.
  banc.user = { id: ORGA }; banc.soldeVide = false;
  assert.deepEqual((await appeler({ action: "rembourser_place", eventId: "ev1", userId: MOI })).corps, { ok: true });
  assert.deepEqual([enBase(), p.remboursement_le], [["rembourse", null], null]);
  // Fait à la main dans Stripe pendant que l'app le demandait : la place prend l'état que Stripe donne.
  Object.assign(p, { statut: "paye", rembourse_le: null });
  Object.assign(banc.rendus.at(-1), { status: "pending", pending_reason: "insufficient_funds" });
  assert.deepEqual((await appeler({ action: "rembourser_place", eventId: "ev1", userId: MOI })).corps, { ok: true, attend: true });
  assert.deepEqual(enBase(), ["rembourse", "attend"]);
  // Des remboursements partiels faits à la main : la place reste payée tant qu'ils ne font pas son prix.
  Object.assign(p, { statut: "paye", rembourse_le: null, remboursement: null });
  banc.rendus = [];
  chezStripe(pi, { amount: 500 });
  await suite();
  assert.deepEqual(enBase(), ["paye", null]);
  chezStripe(pi, { amount: 1000 });
  await suite();
  assert.deepEqual(enBase(), ["rembourse", null]);
  // Paiements éteints : rien à relire, Stripe est prié de renvoyer.
  delete banc.env.STRIPE_SECRET_KEY;
  assert.equal((await suite()).status, 500);
});

test("⑤ webhook : la personne a supprimé son compte pendant qu'elle payait — la base dit « à rendre », l'argent repart (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  p.a_rendre_le = "2026-12-23T08:00:00Z"; // posé par `paiements_depart`
  banc.stripe = [];
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, status: 402, data: { error: { code: "insufficient_funds" } } }];
  assert.equal((await webhook(sessionPayee(p))).status, 500);
  assert.equal(p.statut, "paye");
  banc.reponses = [];
  assert.equal((await webhook(sessionPayee(p))).status, 200);
  assert.deepEqual([p.statut, banc.stripe.at(-1).params["metadata[motif]"]], ["rembourse", "depart"]);
});

test("⑤ webhook : un autre débit, remboursé en portant la référence d'une place PAYÉE, ne la fait pas passer pour rendue (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  await webhook(sessionPayee(p));
  assert.equal(p.statut, "paye");
  banc.stripe = [];
  await webhook({ type: "charge.refunded", account: "acct_orga", data: { object: { payment_intent: "pi_un_euro", refunded: true, metadata: { paiement_id: p.id } } } });
  assert.deepEqual([p.statut, p.stripe_payment_intent, banc.stripe.length], ["paye", "pi_1", 0], "l'argent n'est pas rendu, la place reste remboursable");
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
});

test("⑤ webhook : la banque a encaissé une place que la base croyait abandonnée — elle est payée, jamais perdue (2026-12-23)", async () => {
  await appeler({ action: "payer", eventId: "ev1" });
  const p = place();
  p.statut = "abandonne";
  assert.equal((await webhook(sessionPayee(p))).status, 200);
  assert.deepEqual([p.statut, p.stripe_payment_intent], ["paye", "pi_1"]);
  // Remboursée depuis : le même message, renvoyé par Stripe, ne la ressuscite pas.
  p.statut = "rembourse";
  assert.equal((await webhook(sessionPayee(p))).status, 200);
  assert.equal(p.statut, "rembourse");
  // Une autre place vivante de la même personne : deux paiements ne se confondent pas, Stripe insiste (500).
  p.statut = "abandonne";
  await appeler({ action: "payer", eventId: "ev1" });
  const autre = place();
  assert.notEqual(autre.id, p.id);
  assert.equal((await webhook(sessionPayee(p))).status, 500);
  assert.deepEqual([p.statut, autre.statut], ["abandonne", "en_cours"]);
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
  assert.deepEqual((await appeler({ action: "etat", eventId: "ev1" })).corps, { actif: true, payable: true, centimes: 1500, maPlace: "paye", peutPayer: false, remboursable: true, jusqua: p.recours_jusqu_au });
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
  chezStripe("pi_1");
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
  banc.activites.ev1.date_at = DANS_2H();
  const q = await payerEtConfirmer();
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
  // L'activité SUPPRIMÉE après avoir eu lieu : la base n'a pas marqué la place, elle ne se rembourse pas.
  banc.activites.ev1 = { title: "Sortie vélo", price: 15, date_at: DANS_3J(), status: "active", author_id: ORGA };
  banc.inscrits.add("ev1|" + MOI);
  const o = await payerEtConfirmer();
  delete banc.activites.ev1;
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { error: "delai_depasse" });
  o.remboursement = "echoue";
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { error: "remboursement_echoue" });
  o.remboursement = null;
  assert.deepEqual([o.statut, banc.stripe.length], ["paye", 0]);
  // SUPPRIMÉE avant son début (`paiements_a_rendre` a posé la marque) : elle se rembourse sans attendre ; sans place, 404.
  o.a_rendre_le = "2026-12-23T08:00:00Z";
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(o.statut, "rembourse");
  assert.equal(banc.stripe.at(-1).params["metadata[motif]"], "activite_supprimee");
  assert.deepEqual((await appeler({ action: "rembourser", eventId: "ev1" })).corps, { error: "activite_introuvable" });
});

test("⑥ la date change après le paiement : la personne peut se faire rembourser jusqu'au début, et la fiche dit pourquoi (2026-12-23)", async () => {
  // Payée pour dans trois jours, avancée à dans deux heures : sans cette règle, plus aucun recours.
  const p = await payerEtConfirmer();
  deplacer(p, DANS_2H());
  const vu = (await appeler({ action: "etat", eventId: "ev1" })).corps;
  assert.deepEqual([vu.maPlace, vu.remboursable, vu.deplacee, vu.jusqua, vu.peutPayer], ["paye", true, true, p.recours_jusqu_au, false]);
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
});

test("⑥ une place notée « à rendre » : la fiche dit que l'argent est en route, et le demander quand même l'obtient (2026-12-23)", async () => {
  // Retirée par l'organisation à deux heures du début : plus inscrite, plus validée, et la base a noté la dette.
  banc.activites.ev1.date_at = DANS_2H();
  const p = await payerEtConfirmer();
  p.a_rendre_le = "2026-12-23T08:00:00Z";
  banc.inscrits.clear(); banc.valides.clear();
  const vu = (await appeler({ action: "etat", eventId: "ev1" })).corps;
  assert.deepEqual([vu.maPlace, vu.aRendreDepuis, vu.remboursable], ["paye", p.a_rendre_le, true]);
  banc.user = { id: ORGA };   // l'organisation voit que l'argent part de son compte
  assert.deepEqual((await appeler({ action: "recettes", eventId: "ev1" })).corps.places.map((l) => [l.statut, l.aRendre, l.remboursement ?? null]), [["paye", true, null]]);
  banc.user = { id: MOI };
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
});

test("⑥ rembourser : Stripe refuse → 502, la place reste payée ; « déjà remboursée » chez Stripe remet l'état d'accord", async () => {
  const p = await payerEtConfirmer();
  // Deux autres inscriptions, qui n'ont rien à voir : une autre personne ici, elle-même ailleurs.
  const voisines = ["ev1|" + AUTRE, "ev2|" + MOI];
  for (const v of voisines) banc.inscrits.add(v);
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "POST", status: 402, data: { error: { code: "insufficient_funds" } } }];
  const ko = await appeler({ action: "rembourser", eventId: "ev1" });
  assert.deepEqual([ko.status, ko.corps], [502, { error: "stripe_indisponible" }]);
  assert.equal(p.statut, "paye");
  // Acceptée, puis aussitôt en échec : rien n'est rendu, rien n'est dit rendu.
  for (const status of ["failed", "canceled"]) {
    banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "POST", data: { id: "re_1", status } }];
    assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 502, status);
    assert.equal(p.statut, "paye");
  }
  // Stripe rend l'argent, puis notre base se tait : « remboursée » n'est pas dit, le geste se rejoue.
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "POST", puis: () => { banc.panneBase = true; } }];
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 502);
  banc.panneBase = false; banc.reponses = [];
  assert.equal(p.statut, "paye");
  assert.equal(banc.inscrits.has("ev1|" + MOI), true, "tant qu'elle n'est pas remboursée, elle vient toujours");
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
  // Remboursée à sa demande, elle ne garde pas sa place : le serveur la libère, l'app n'a rien à y faire.
  assert.deepEqual([...banc.inscrits], voisines);
  // Stripe l'a faite, mais sa réponse s'est perdue : relu, il le dit.
  Object.assign(p, { statut: "paye", rembourse_le: null });
  banc.rendus = [];
  banc.reponses = [{ chemin: /^\/v1\/refunds$/, methode: "POST", status: 500, data: { error: { code: "api_error" } }, puis: () => chezStripe("pi_" + p.id) }];
  assert.equal((await appeler({ action: "rembourser", eventId: "ev1" })).status, 200);
  assert.equal(p.statut, "rembourse");
});

test("⑥ remboursée par l'organisation, la personne reste inscrite : c'est à elle, ou à lui, d'en décider (2026-12-23)", async () => {
  const p = await payerEtConfirmer();
  banc.user = { id: ORGA };
  assert.equal((await appeler({ action: "rembourser_place", eventId: "ev1", userId: MOI })).status, 200);
  assert.deepEqual([p.statut, banc.inscrits.has("ev1|" + MOI)], ["rembourse", true]);
});

test("⑦ activité supprimée, remboursement non abouti : l'organisateur lit encore ses paiements et note ce qu'il a rendu — lui seul (2026-12-23)", async () => {
  const p = await payerEtConfirmer();
  Object.assign(p, { remboursement: "echoue", remboursement_le: "2026-12-23T08:00:00Z" });
  delete banc.activites.ev1;
  for (const uid of [MOI, AUTRE]) {
    banc.user = { id: uid };
    for (const action of ["recettes", "rembourse_autrement"]) assert.deepEqual((await appeler({ action, eventId: "ev1", userId: MOI })).corps, { error: "activite_introuvable" }, action);
  }
  banc.user = { id: ORGA };
  const rec = (await appeler({ action: "recettes", eventId: "ev1" })).corps;
  assert.deepEqual([rec.comptePret, rec.places.map((l) => [l.nom, l.statut, l.remboursement])], [true, [["Moi Banc", "paye", "echoue"]]]);
  assert.deepEqual((await appeler({ action: "recettes", eventId: "jamais_vue" })).corps, { error: "activite_introuvable" });
  for (const action of ["rembourser_tous", "rembourser_place"]) assert.deepEqual((await appeler({ action, eventId: "ev1", userId: MOI })).corps, { error: "activite_introuvable" }, action);
  assert.deepEqual((await appeler({ action: "rembourse_autrement", eventId: "ev1", userId: MOI })).corps, { ok: true });
  assert.deepEqual([p.statut, p.remboursement, banc.stripe.length], ["rembourse", "autrement", 0]);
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

test("⑦ rembourser tout le monde : pas sur une activité qui a eu lieu — la supprimer ne rend pas l'argent de ceux qui y étaient (2026-12-23)", async () => {
  const p = await payerEtConfirmer(MOI);
  banc.user = { id: ORGA };
  const PASSEE = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 19), IL_Y_A_10_MIN = new Date(Date.now() - 6e5).toISOString().slice(0, 19);
  for (const date of [PASSEE, IL_Y_A_10_MIN]) {
    banc.activites.ev1.date_at = date; dater(p, date);
    assert.deepEqual((await appeler({ action: "rembourser_tous", eventId: "ev1" })).corps, { ok: true, rembourses: 0, echecs: 0, reste: false });
  }
  assert.deepEqual([p.statut, banc.stripe.length], ["paye", 0]);
  // Une page encore ouverte se ferme quand même : l'activité va disparaître.
  banc.activites.ev1.date_at = DANS_2H(); banc.user = { id: AUTRE };
  banc.inscrits.add("ev1|" + AUTRE); banc.valides.add("ev1|" + AUTRE);
  await appeler({ action: "payer", eventId: "ev1" });
  banc.activites.ev1.date_at = IL_Y_A_10_MIN; banc.user = { id: ORGA };
  await appeler({ action: "rembourser_tous", eventId: "ev1" });
  assert.equal(place().statut, "abandonne");
  // Une personne à la fois, l'organisation rembourse quand elle veut ; annulée après coup, tout le monde.
  banc.activites.ev1.status = "cancelled";
  assert.deepEqual((await appeler({ action: "rembourser_tous", eventId: "ev1" })).corps, { ok: true, rembourses: 1, echecs: 0, reste: false });
  assert.equal(p.statut, "rembourse");
  // Son solde Stripe ne les couvre pas : demandés, pas encore partis, et l'app doit pouvoir le dire.
  p.statut = "paye"; banc.rendus = []; banc.soldeVide = true;
  assert.deepEqual((await appeler({ action: "rembourser_tous", eventId: "ev1" })).corps, { ok: true, rembourses: 1, echecs: 0, attendent: 1, reste: false });
  // Avancée à la dernière minute, tenue, et supprimée aussitôt : des gens peuvent encore réagir. On attend — la base,
  // elle, rembourserait tout le monde, ceux qui y étaient compris.
  p.statut = "paye"; banc.activites.ev1.status = "active"; deplacer(p, IL_Y_A_10_MIN);
  const attend = await appeler({ action: "rembourser_tous", eventId: "ev1" });
  assert.deepEqual([attend.status, attend.corps, p.statut], [409, { error: "recours_ouvert", jusqua: p.recours_jusqu_au }, "paye"]);
  // Sans date lisible, elle n'a pas « eu lieu » : la même règle que la base.
  p.statut = "paye"; banc.activites.ev1.status = "active"; banc.activites.ev1.date_at = null;
  assert.equal((await appeler({ action: "rembourser_tous", eventId: "ev1" })).corps.rembourses, 1);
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
