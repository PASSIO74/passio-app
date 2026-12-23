// ═══════════════════════════════════════════════════════════════════════════
// UNE BANQUE DE POCHE — Stripe, imité au plus près de ce que `paiements` lui demande (2026-12-23)
//
// Elle GARDE ce qu'on lui confie (comptes, pages de paiement, remboursements) et refuse ce que Stripe
// refuse : une page de paiement sur un compte qui n'encaisse pas, une commission au-dessus du prix, une
// page déjà payée qu'on veut fermer, un remboursement déjà fait. Elle prévient la fonction comme le fait
// Stripe : par un message SIGNÉ, mis en file à chaque changement, livré quand la suite le demande — donc
// aussi deux fois, ou dans le désordre.
//
// Ce qu'elle ne prouve pas : que le VRAI Stripe accepte ces demandes. Trois refus l'ont appris le
// 21/12/2026 (Accounts v1, `contact_email`, `configurations`) ; ils sont rejoués ici, mais seul un essai
// avec une clé de test les découvre (docs/PAIEMENTS_STRIPE.md, étape 5).
// ═══════════════════════════════════════════════════════════════════════════
"use strict";
const crypto = require("node:crypto");

const VERSION_V2 = "2026-12-16.endive";
const maintenantS = () => Math.floor(Date.now() / 1000);
const code = (prefixe) => prefixe + crypto.randomBytes(12).toString("hex");
const reponse = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const refus = (c, param, status = 400) => reponse({ error: { type: "invalid_request_error", code: c, param: param || undefined } }, status);

/** `a[b][0][c]=x` → { a: { b: { 0: { c: "x" } } } } : la forme des demandes de l'API v1. */
function lireFormulaire(texte) {
  const racine = {};
  for (const [cle, valeur] of new URLSearchParams(texte || "")) {
    const chemin = cle.replace(/\]/g, "").split("[");
    let o = racine;
    chemin.forEach((k, i) => { if (i === chemin.length - 1) o[k] = valeur; else o = o[k] || (o[k] = {}); });
  }
  return racine;
}

class BanqueSimulee {
  constructor({ cle = "sk_test_banque_simulee", secret = "whsec_banque_simulee" } = {}) {
    this.cle = cle;
    this.secret = secret;
    this.comptes = new Map();        // acct_… → { id, charges_enabled, details_submitted }
    this.pages = new Map();          // cs_…   → la page de paiement
    this.debits = new Map();         // pi_…   → { centimes, commission, compte, rembourse }
    this.rendus = [];                // re_…   → les remboursements, relus tels qu'ils sont devenus
    this.dejaDemande = new Map();    // Idempotency-Key → réponse
    this.appels = [];                // tout ce que la fonction a demandé
    this.file = [];                  // les messages à livrer
    this.enPanne = false;
    this.soldeVide = false;          // le solde disponible de l'organisateur ne couvre plus un remboursement
    this._retard = null;
  }

  /**
   * La prochaine demande de ce genre — ouvrir une page de paiement, sauf mention contraire — est faite, mais la
   * banque tarde à le dire. Rend { demandee, repondre }.
   */
  tarder(quoi = /^\/v1\/checkout\/sessions$/) {
    let demandee, repondre;
    const r = { demandee: new Promise((ok) => { demandee = ok; }), repondre: () => repondre() };
    this._retard = { quoi, arrivee: demandee, attente: new Promise((ok) => { repondre = ok; }) };
    return r;
  }

  /** La doublure de `fetch` : `undefined` si l'adresse n'est pas celle de Stripe. */
  async repondre(url, init) {
    if (url.host !== "api.stripe.com") return undefined;
    const h = init.headers || {};
    const appel = { methode: init.method, chemin: url.pathname, compte: h["Stripe-Account"] || null };
    this.appels.push(appel);
    if (this.enPanne) return refus("api_error", null, 500);
    if (h.Authorization !== "Bearer " + this.cle) return refus("api_key_invalid", null, 401);
    const v2 = url.pathname.startsWith("/v2/");
    if (v2 && h["Stripe-Version"] !== VERSION_V2) return refus("version_required", "Stripe-Version");
    const corps = init.method === "GET" ? Object.fromEntries(url.searchParams) : v2 ? JSON.parse(init.body || "{}") : lireFormulaire(init.body);
    appel.corps = corps;
    const cle = h["Idempotency-Key"];
    if (cle && this.dejaDemande.has(cle)) { const [d, s] = this.dejaDemande.get(cle); return reponse(d, s); }
    const r = this._traiter(init.method, url.pathname, corps, appel.compte);
    if (this._retard && this._retard.quoi.test(url.pathname)) {
      const { arrivee, attente } = this._retard;
      this._retard = null;
      arrivee();
      await attente;
    }
    if (cle) this.dejaDemande.set(cle, [await r.clone().json(), r.status]);
    return r;
  }

  _traiter(methode, chemin, corps, compte) {
    if (chemin === "/v2/core/accounts") {
      // Plateforme française : tout sauf le pays exige un jeton de compte.
      if (["contact_email", "contact_phone", "display_name"].some((k) => k in corps) || Object.keys(corps.identity || {}).some((k) => k !== "country")) return refus("account_token_required", "contact_email");
      const c = { id: code("acct_"), charges_enabled: false, details_submitted: false, metadata: corps.metadata || {} };
      this.comptes.set(c.id, c);
      return reponse({ id: c.id, object: "v2.core.account" });
    }
    if (chemin === "/v2/core/account_links") {
      if (!this.comptes.has(corps.account)) return refus("resource_missing", "account", 404);
      if (Object.keys((corps.use_case || {}).account_onboarding || {}).some((k) => !["refresh_url", "return_url", "collection_options"].includes(k))) return refus("invalid_fields", "configurations");
      return reponse({ url: `https://accounts.stripe.com/r/${corps.account}#${code("alu_test_")}`, account: corps.account });
    }
    if (chemin === "/v1/accounts" || chemin === "/v1/account_links") return refus(null, null);   // « Stripe no longer recommends Accounts v1 »
    const relu = /^\/v1\/accounts\/(acct_\w+)$/.exec(chemin);
    if (relu) return this.comptes.has(relu[1]) ? reponse(this.comptes.get(relu[1])) : refus("resource_missing", "account", 404);

    if (chemin === "/v1/checkout/sessions" && methode === "POST") {
      const c = this.comptes.get(compte);
      if (!c) return refus("account_invalid", null, 403);
      if (!c.charges_enabled) return refus("account_not_ready", null);
      const ligne = (corps.line_items || {})[0] || {}, prix = ligne.price_data || {};
      const centimes = Number(prix.unit_amount) * Number(ligne.quantity);
      const commission = Number((corps.payment_intent_data || {}).application_fee_amount);
      if (corps.mode !== "payment" || prix.currency !== "eur" || !Number.isInteger(centimes) || centimes < 50) return refus("amount_too_small", "line_items");
      if (!Number.isInteger(commission) || commission <= 0 || commission >= centimes) return refus("parameter_invalid_integer", "payment_intent_data[application_fee_amount]");
      const fin = Number(corps.expires_at), delai = fin - maintenantS();
      if (!(delai >= 30 * 60 && delai <= 24 * 3600)) return refus("invalid_expires_at", "expires_at");
      if (!/^https?:\/\//.test(corps.success_url || "") || !/^https?:\/\//.test(corps.cancel_url || "")) return refus("url_invalid", "success_url");
      const id = code("cs_test_");
      const page = { id, object: "checkout.session", url: "https://checkout.stripe.com/c/pay/" + id, status: "open", payment_status: "unpaid", payment_intent: null,
        amount_total: centimes, currency: "eur", metadata: corps.metadata || {}, expires_at: fin, success_url: corps.success_url, cancel_url: corps.cancel_url, compte, commission,
        duPaiement: (corps.payment_intent_data || {}).metadata || {} };
      this.pages.set(id, page);
      return reponse(page);
    }
    const surPage = /^\/v1\/checkout\/sessions\/(cs_test_\w+)(\/expire)?$/.exec(chemin);
    if (surPage) {
      const page = this.pages.get(surPage[1]);
      if (!page || page.compte !== compte) return refus("resource_missing", "session", 404);
      if (surPage[2]) {
        if (page.status !== "open") return refus("checkout_session_not_open", null);
        page.status = "expired";
        this._prevenir("checkout.session.expired", page, compte);
      }
      return reponse(page);
    }
    if (chemin === "/v1/refunds" && methode === "GET") return reponse({ object: "list", data: this.rendus.filter((r) => r.payment_intent === corps.payment_intent && this.debits.get(r.payment_intent).compte === compte) });
    if (chemin === "/v1/refunds") {
      const d = this.debits.get(corps.payment_intent);
      if (!d || d.compte !== compte) return refus("resource_missing", "payment_intent", 404);
      if (d.rembourse) return refus("charge_already_refunded", null);
      return reponse(this.rembourser(corps.payment_intent, corps.refund_application_fee === "true"));
    }
    return refus("resource_missing", null, 404);
  }

  _prevenir(type, objet, compte) {
    this.file.push({ id: code("evt_"), object: "event", type, account: compte, created: maintenantS(), livemode: false, data: { object: { ...objet } } });
  }

  // ── Ce que font les PERSONNES chez Stripe ────────────────────────────────
  /** L'organisateur termine son dossier : son compte encaisse. */
  terminerDossier(compte) {
    const c = this.comptes.get(compte);
    c.charges_enabled = c.details_submitted = true;
    this._prevenir("account.updated", c, compte);
  }
  /** Le participant paie par carte sur la page ouverte. */
  payer(idPage) {
    const page = this.pages.get(idPage);
    if (!page || page.status !== "open") throw new Error("banque : cette page de paiement n'est plus ouverte");
    page.status = "complete";
    page.payment_status = "paid";
    page.payment_intent = code("pi_");
    this.debits.set(page.payment_intent, { centimes: page.amount_total, commission: page.commission, compte: page.compte, rembourse: false, metadata: page.duPaiement });
    this._prevenir("checkout.session.completed", page, page.compte);
    return page;
  }

  /** Le débit est rendu : à la demande de la fonction, ou de l'organisateur depuis son espace Stripe. */
  rembourser(intention, avecCommission = false) {
    const d = this.debits.get(intention);
    d.rembourse = true;
    d.commissionRendue = avecCommission;
    const r = { id: code("re_"), object: "refund", payment_intent: intention, amount: d.centimes, status: this.soldeVide ? "pending" : "succeeded", pending_reason: this.soldeVide ? "insufficient_funds" : null };
    this.rendus.push(r);
    this._prevenir("refund.created", r, d.compte);
    // Les métadonnées passent du paiement au débit (docs.stripe.com/metadata) : la référence de la place y voyage.
    this._prevenir("charge.refunded", { id: code("ch_"), object: "charge", payment_intent: intention, refunded: true, amount_refunded: d.centimes, metadata: d.metadata }, d.compte);
    return r;
  }
  /** Le solde de l'organisateur couvre de nouveau ce qu'il doit : les remboursements gardés partent. */
  approvisionner() {
    this.soldeVide = false;
    for (const r of this.rendus.filter((x) => x.pending_reason === "insufficient_funds")) {
      Object.assign(r, { status: "succeeded", pending_reason: null });
      this._prevenir("refund.updated", r, this.debits.get(r.payment_intent).compte);
    }
  }
  /** La banque du participant renvoie l'argent, des jours après : il retourne sur le solde de l'organisateur. */
  rejeter(intention) {
    const r = this.rendus.findLast((x) => x.payment_intent === intention), d = this.debits.get(intention);
    Object.assign(r, { status: "failed", failure_reason: "lost_or_stolen_card" });
    d.rembourse = false;
    this._prevenir("refund.failed", r, d.compte);
  }

  /** Un message signé, prêt à être envoyé à la fonction. `secret` et `quand` : pour en forger un faux. */
  message(url, evenement, { secret = this.secret, quand = maintenantS() } = {}) {
    const corps = JSON.stringify(evenement);
    const v1 = crypto.createHmac("sha256", secret).update(quand + "." + corps).digest("hex");
    return new Request(url, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${quand},v1=${v1}` }, body: corps });
  }
  /** Livre la file à la fonction, chaque message `fois` fois, le dernier d'abord si `aLEnvers`. Rend les statuts reçus. */
  async livrer(url, gestionnaire, { fois = 1, aLEnvers = false } = {}) {
    const statuts = [], file = this.file.splice(0);
    if (aLEnvers) file.reverse();
    for (const e of file) for (let i = 0; i < fois; i++) statuts.push((await gestionnaire(this.message(url, e))).status);
    return statuts;
  }
}

module.exports = { BanqueSimulee };
