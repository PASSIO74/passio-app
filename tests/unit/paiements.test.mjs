// ═══════════════════════════════════════════════════════════════════════════
// PAIEMENTS — la logique pure de `_shared/paiements.js` (2026-12-21) : le prix
// lu en base, la commission de 10 %, la fenêtre de remboursement, la signature
// d'un webhook Stripe et la liste FERMÉE des événements qui écrivent.
// Le câblage du gestionnaire a son banc : paiements-chemins.test.mjs.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  TAUX_COMMISSION, prixEnCentimes, commissionCentimes, repartition, debutActivite, paiementOuvert,
  placePayee, encoderFormulaire, libellePlace, parametresSession, verifierSignatureStripe, lireEvenementStripe,
  issueRemboursement, bilanRemboursements,
} from "../../supabase/functions/_shared/paiements.js";

const H = 3600 * 1000;
const T0 = Date.parse("2027-01-10T12:00:00Z");

test("le prix : des euros en base, des centimes entiers ici ; gratuit, illisible ou hors bornes = pas payable en ligne", () => {
  assert.equal(prixEnCentimes(10), 1000);
  assert.equal(prixEnCentimes("12.5"), 1250);
  assert.equal(prixEnCentimes(19.99), 1999);
  assert.equal(prixEnCentimes(0.1 + 0.2), null, "sous un euro : pas de paiement en ligne");
  assert.equal(prixEnCentimes(1), 100);
  assert.equal(prixEnCentimes(1000), 100000);
  for (const v of [0, -5, null, undefined, "", "abc", NaN, Infinity, 0.99, 1000.01, 99999]) assert.equal(prixEnCentimes(v), null, String(v));
});

test("la commission : 10 % au centime, jamais nulle, toujours sous le prix", () => {
  assert.equal(TAUX_COMMISSION, 0.10);
  assert.equal(commissionCentimes(1000), 100);
  assert.equal(commissionCentimes(1250), 125);
  assert.equal(commissionCentimes(1999), 200);
  assert.equal(commissionCentimes(100), 10);
  assert.equal(commissionCentimes(100000), 10000);
  assert.equal(commissionCentimes(4), 1, "un minimum d'un centime");
  assert.equal(commissionCentimes(2), 1);
  for (const v of [0, -1, 10.5, NaN, "1000"]) assert.throws(() => commissionCentimes(v), /montant_invalide/, String(v));
  for (let c = 100; c <= 100000; c += 137) {
    const k = commissionCentimes(c);
    assert.ok(Number.isInteger(k) && k > 0 && k < c && Math.abs(k - c / 10) <= 0.5, "commission de " + c);
  }
  assert.deepEqual(repartition(2000), { prix: 2000, commission: 200, organisateur: 1800 });
});

test("le début d'une activité : un timestamp sans fuseau se lit en UTC, comme supaTs", () => {
  assert.equal(debutActivite("2027-01-10T12:00:00"), T0);
  assert.equal(debutActivite("2027-01-10 12:00:00"), T0);
  assert.equal(debutActivite("2027-01-10T12:00:00Z"), T0);
  assert.equal(debutActivite("2027-01-10T13:00:00+01:00"), T0);
  assert.equal(debutActivite("2027-01-10T12:00:00.000+00"), T0);
  for (const v of [null, undefined, "", 12, "demain"]) assert.ok(Number.isNaN(debutActivite(v)), String(v));
});

test("payer : seulement avant le début d'une activité non annulée", () => {
  const a = { status: "active", date_at: "2027-01-10T12:00:00" };
  assert.equal(paiementOuvert(a, T0 - 1), true);
  assert.equal(paiementOuvert(a, T0), false);
  assert.equal(paiementOuvert({ ...a, status: "cancelled" }, T0 - H), false);
  assert.equal(paiementOuvert({ status: "active" }, T0), false, "sans date lisible, rien ne se paie");
  assert.equal(paiementOuvert(null, T0), false);
});

test("une place payée : la fiche dit ce que la BASE a décidé, et pourquoi (la règle : tests/sql/migration-paiements-a-rendre.test.sh)", () => {
  const J = "2027-01-09T12:00:00+00:00", dit = (paiement, status = "active") => placePayee({ status, paiement });
  assert.deepEqual(dit({ remboursable: true, recours_jusqu_au: J, deplacee: false }), { maPlace: "paye", remboursable: true, jusqua: J });
  assert.deepEqual(dit({ remboursable: true, recours_jusqu_au: J, deplacee: true }), { maPlace: "paye", remboursable: true, jusqua: J, deplacee: true });
  assert.deepEqual(dit({ remboursable: false, recours_jusqu_au: J, deplacee: true }), { maPlace: "paye", remboursable: false });
  for (const flou of [undefined, null, "true", 1]) assert.equal(dit({ remboursable: flou, recours_jusqu_au: J }).remboursable, false, "rien d'autre qu'un vrai « oui »");
  // Annulée, ou sans date : remboursable, sans échéance à annoncer.
  assert.deepEqual(dit({ remboursable: true, recours_jusqu_au: J, deplacee: true }, "cancelled"), { maPlace: "paye", remboursable: true });
  assert.deepEqual(dit({ remboursable: true, recours_jusqu_au: null }), { maPlace: "paye", remboursable: true });
  // Notée « à rendre » : l'argent est en route. Une app d'avant ce jour garde un bouton qui marche.
  assert.deepEqual(dit({ remboursable: false, a_rendre_le: J, remboursement: "echoue" }), { maPlace: "paye", remboursable: true, aRendreDepuis: J });
  assert.deepEqual(dit({ remboursable: true, recours_jusqu_au: J, remboursement: "echoue" }, "cancelled"), { maPlace: "paye", remboursable: false, nonAbouti: true });
});

test("le formulaire Stripe : clés imbriquées entre crochets, valeurs encodées, vides omis", () => {
  assert.equal(encoderFormulaire({ a: 1, b: "x y&z" }), "a=1&b=x%20y%26z");
  assert.equal(decodeURIComponent(encoderFormulaire({ line_items: [{ quantity: 1, price_data: { currency: "eur" } }], vide: null, absent: undefined, meta: { k: "v" } })),
    "line_items[0][quantity]=1&line_items[0][price_data][currency]=eur&meta[k]=v");
  assert.equal(encoderFormulaire({}), "");
  assert.equal(encoderFormulaire({ ok: true }), "ok=true");
});

test("la session de paiement : une place, le prix lu en base, la commission de PASSIO, le retour dans l'app", () => {
  const p = parametresSession({ paiementId: "pay_1", eventId: "ev 1", userId: "u1", titre: "Sortie\n<b>vélo</b>", centimes: 1500, appUrl: "https://app.example/", email: "a@banc.example" });
  assert.equal(p.mode, "payment");
  assert.deepEqual(p.line_items, [{ quantity: 1, price_data: { currency: "eur", unit_amount: 1500, product_data: { name: "Place — Sortie <b>vélo</b>" } } }]);
  assert.equal(p.payment_intent_data.application_fee_amount, 150);
  assert.deepEqual(p.metadata, { paiement_id: "pay_1", event_id: "ev 1", user_id: "u1" });
  assert.deepEqual(p.payment_intent_data.metadata, p.metadata);
  assert.equal(p.client_reference_id, "pay_1");
  assert.equal(p.success_url, "https://app.example/?paiement=ok&ev=ev%201#irl-event-ev%201");
  assert.equal(p.cancel_url, "https://app.example/?paiement=annule&ev=ev%201#irl-event-ev%201");
  assert.equal(p.customer_email, "a@banc.example");
  const dans = p.expires_at - Math.floor(Date.now() / 1000);
  assert.ok(dans > 30 * 60 && dans <= 31 * 60, "Stripe exige au moins 30 minutes");
  assert.equal(libellePlace(""), "Place pour une activité PASSIO");
  assert.equal(libellePlace("x".repeat(200)).length, "Place — ".length + 80);
});

const SECRET = "whsec_banc";
const signer = (corps, t, secret = SECRET) => crypto.createHmac("sha256", secret).update(t + "." + corps).digest("hex");

test("la signature d'un webhook : le corps BRUT, le bon secret, moins de cinq minutes — tout le reste est refusé", async () => {
  const corps = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const t = 1800000000;
  const bonne = signer(corps, t);
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${bonne}`, SECRET, t), true);
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${"0".repeat(64)},v1=${bonne},v0=x`, SECRET, t + 299), true, "plusieurs v1 : une seule suffit (rotation du secret)");
  assert.equal(await verifierSignatureStripe(corps + " ", `t=${t},v1=${bonne}`, SECRET, t), false, "un octet de plus");
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${signer(corps, t, "whsec_autre")}`, SECRET, t), false);
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${bonne}`, SECRET, t + 301), false, "rejeu tardif");
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${bonne}`, SECRET, t - 301), false);
  assert.equal(await verifierSignatureStripe(corps, `t=${t + 1},v1=${bonne}`, SECRET, t), false, "l'horodatage fait partie du message signé");
  for (const entete of [null, "", "v1=" + bonne, "t=" + t, `t=abc,v1=${bonne}`, `t=${t},v1=zz`, `t=${t},v1=${bonne.slice(2)}`, "n'importe quoi"]) {
    assert.equal(await verifierSignatureStripe(corps, entete, SECRET, t), false, String(entete));
  }
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${bonne}`, "", t), false, "sans secret posé, rien ne passe");
  assert.equal(await verifierSignatureStripe(corps, `t=${t},v1=${bonne}`, undefined, t), false);
});

test("les événements Stripe : une liste fermée ; « payé » exige payment_status = paid et la référence de la place", () => {
  const session = { id: "cs_1", payment_status: "paid", payment_intent: "pi_1", amount_total: 1500, metadata: { paiement_id: "pay_1" } };
  const paye = { type: "checkout.session.completed", account: "acct_1", created: 1766491200, data: { object: session } };
  assert.deepEqual(lireEvenementStripe(paye), { genre: "paye", paiementId: "pay_1", session: "cs_1", intention: "pi_1", compte: "acct_1", centimes: 1500, le: 1766491200000 });
  assert.equal(lireEvenementStripe({ ...paye, created: undefined }).le, 0, "sans heure : jamais « payée après le début »");
  assert.equal(lireEvenementStripe({ type: "checkout.session.completed", data: { object: { ...session, payment_status: "unpaid" } } }), null);
  assert.equal(lireEvenementStripe({ type: "checkout.session.completed", data: { object: { ...session, metadata: {} } } }), null);
  assert.deepEqual(lireEvenementStripe({ type: "checkout.session.expired", data: { object: session } }), { genre: "abandonne", paiementId: "pay_1", session: "cs_1" });
  // Les messages sur un remboursement disent quel paiement relire, rien d'autre : ni leur état, ni « total » ou « partiel ».
  for (const type of ["charge.refunded", "refund.created", "refund.updated", "refund.failed"]) {
    const lu = (o) => lireEvenementStripe({ type, account: "acct_1", data: { object: { payment_intent: "pi_1", ...o } } });
    assert.deepEqual(lu({ refunded: false, status: "failed" }), { genre: "remboursement", paiementId: null, intention: "pi_1", compte: "acct_1" }, type);
    assert.equal(lu({ metadata: { paiement_id: "pay_1" } }).paiementId, "pay_1", "la référence de la place, quand Stripe la porte");
    assert.equal(lu({ payment_intent: null }), null, "sans paiement connu");
  }
  assert.deepEqual(lireEvenementStripe({ type: "account.updated", data: { object: { id: "acct_1", charges_enabled: true, details_submitted: true } } }),
    { genre: "compte", compte: "acct_1", pret: true, dossier: true });
  assert.deepEqual(lireEvenementStripe({ type: "account.updated", data: { object: { id: "acct_1" } } }), { genre: "compte", compte: "acct_1", pret: false, dossier: false });
  for (const e of [null, {}, { type: "payment_intent.succeeded", data: { object: {} } }, { type: "account.updated" }, { type: 3, data: { object: {} } }]) {
    assert.equal(lireEvenementStripe(e), null);
  }
});

test("un remboursement chez Stripe : en attente de solde, en chemin, passé, en échec ; et ce que tous ensemble font d'une place", () => {
  const issues = [[{ status: "pending", pending_reason: "insufficient_funds" }, "attend"], [{ status: "pending", pending_reason: "processing" }, "passe"], [{ status: "pending" }, "passe"],
    [{ status: "succeeded" }, "passe"], [{ status: "failed", failure_reason: "insufficient_funds" }, "echoue"], [{ status: "canceled" }, "echoue"], [{ status: "requires_action" }, null], [{}, null]];
  for (const [o, issue] of issues) assert.equal(issueRemboursement(o), issue, JSON.stringify(o));
  const r = (amount, status, pending_reason) => ({ amount, status, pending_reason }), attente = [1500, "pending", "insufficient_funds"];
  const bilan = (...l) => bilanRemboursements(l.map((x) => r(...x)), 1500);
  assert.equal(bilan(), null);
  for (const prix of [null, undefined, 0, "x"]) assert.equal(bilanRemboursements([], prix), null, "sans prix connu, rien n'est « rendu »");
  assert.equal(bilan([1500, "succeeded"]), "rendu");
  assert.equal(bilan([1500, "pending", "processing"]), "rendu");
  assert.equal(bilan(attente), "attend");
  assert.equal(bilan([1500, "failed"]), "echoue");
  assert.equal(bilan([1500, "failed"], [1500, "succeeded"]), "rendu", "refait après un échec");
  // En plusieurs fois : le prix entier, ou rien. Un morceau qui échoue défait l'ensemble.
  assert.equal(bilan([500, "succeeded"]), null);
  assert.equal(bilan([500, "succeeded"], [1000, "succeeded"]), "rendu");
  assert.equal(bilan([500, "succeeded"], [1000, "pending", "insufficient_funds"]), "attend");
  assert.equal(bilan([500, "succeeded"], [1000, "canceled"]), "echoue");
  assert.equal(bilan([500, "failed"]), null, "un geste partiel qui échoue ne dit rien de la place");
});
