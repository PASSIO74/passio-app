// Paiements PASSIO — la logique PURE de la fonction Edge `paiements` (2026-12-21).
// En .js et non .ts : Deno l'importe tel quel, et `node --test
// tests/unit/paiements.test.mjs` le charge sans transpileur — le verrou mesure
// le fichier déployé, pas une copie.
//
// LE MODÈLE (décisions de Benjamin, 21/12/2026) :
//   · seul paiement de l'app : la PLACE d'une activité payante ;
//   · le participant paie l'ORGANISATEUR, sur le compte Stripe de celui-ci
//     (« paiement direct » de Stripe Connect : l'organisateur est le vendeur) ;
//   · PASSIO prélève 10 % du prix (`application_fee_amount`) ;
//   · les frais bancaires de Stripe restent à l'organisateur ;
//   · le participant est remboursé en entier s'il annule au moins 24 h avant,
//     et toujours si l'organisation annule l'activité, la supprime, le retire,
//     ou change la date après qu'il a payé. LA BASE tient cette règle
//     (`recours_jusqu_au`, migration_paiements_a_rendre_2026-12-23) : la
//     fonction la lit, elle ne la recalcule pas.
// Aucune monnaie interne, aucun solde gardé par PASSIO (ADR-009) : l'argent ne
// transite jamais par le compte de PASSIO, seule la commission y arrive.
//
// ⚠️ AUCUN MONTANT NE VIENT DU CLIENT. Le prix se lit en base (`events.price`),
// la commission se calcule ici, et l'état « payé » ne s'écrit que sur un
// événement SIGNÉ par Stripe (`verifierSignatureStripe`).

/** Part de PASSIO sur chaque place payée. */
export const TAUX_COMMISSION = 0.10;
/** En dessous, les frais fixes de Stripe mangent la place ; au-dessus, ce n'est plus une sortie entre passionnés. */
export const PRIX_MIN_CENTIMES = 100;
export const PRIX_MAX_CENTIMES = 100000;
export const DEVISE = "eur";
/** Tolérance d'horloge d'un événement Stripe signé (valeur des bibliothèques Stripe). */
export const TOLERANCE_SIGNATURE_S = 300;

/**
 * Le prix d'une activité (`events.price`, en euros, nombre flottant) en centimes
 * entiers — ou `null` si l'activité n'est pas payable en ligne (gratuite, prix
 * illisible, hors bornes).
 * @param {unknown} prix
 * @returns {number | null}
 */
export function prixEnCentimes(prix) {
  if (prix === null || prix === undefined || prix === "") return null;
  const n = Number(prix);
  if (!Number.isFinite(n) || n <= 0) return null;
  const c = Math.round(n * 100);
  if (c < PRIX_MIN_CENTIMES || c > PRIX_MAX_CENTIMES) return null;
  return c;
}

/**
 * La commission de PASSIO, en centimes entiers : 10 % arrondis au centime le
 * plus proche, jamais nulle, toujours strictement inférieure au prix (Stripe
 * refuse une commission ≥ au montant).
 * @param {number} centimes
 * @returns {number}
 */
export function commissionCentimes(centimes) {
  if (!Number.isInteger(centimes) || centimes <= 0) throw new Error("montant_invalide");
  const c = Math.round(centimes * TAUX_COMMISSION);
  return Math.min(Math.max(c, 1), centimes - 1);
}

/**
 * L'instant de début d'une activité. `events.date_at` est un `timestamp` SANS
 * fuseau, écrit en UTC par le client (`toISOString`) : on le lit en UTC, comme
 * `supaTs` côté app. Une valeur déjà datée d'un fuseau est lue telle quelle.
 * @param {unknown} dateAt
 * @returns {number} millisecondes, ou NaN
 */
export function debutActivite(dateAt) {
  if (typeof dateAt !== "string" || !dateAt) return NaN;
  let s = dateAt.trim().replace(" ", "T");
  // PostgreSQL écrit « +00 » : Date.parse exige « +00:00 ».
  if (/T.*[+-]\d{2}$/.test(s)) s += ":00";
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : s + "Z");
}

/**
 * Une place peut-elle encore être PAYÉE ? Pas sur une activité annulée,
 * commencée, ou sans date lisible.
 * @param {{ status?: string, date_at?: string }} activite
 * @param {number} [maintenant]
 */
export function paiementOuvert(activite, maintenant = Date.now()) {
  if (!activite || activite.status === "cancelled") return false;
  const debut = debutActivite(activite.date_at);
  return Number.isFinite(debut) && debut > maintenant;
}

/**
 * Ce que la fiche dit d'une place PAYÉE. La base a déjà décidé (`paiement_contexte`) ; ici, on choisit les mots.
 *   aRendreDepuis    l'argent est en route : la veille du pilotage le rend, personne n'a rien à demander
 *   nonAbouti        accepté par Stripe, puis en échec (carte fermée…) : à voir avec l'organisation
 *   jusqua           jusqu'à quand elle peut se faire rembourser seule ; `deplacee` : la date a changé depuis
 * @param {{ status?: string, paiement: { a_rendre_le?: string | null, remboursement?: string | null,
 *   remboursable?: boolean, recours_jusqu_au?: string | null, deplacee?: boolean } }} ctx
 * @returns {{ maPlace: "paye", remboursable: boolean, aRendreDepuis?: string, nonAbouti?: true, jusqua?: string, deplacee?: true }}
 */
export function placePayee(ctx) {
  const p = ctx.paiement;
  // `remboursable` reste vrai : une app d'avant ce jour ne connaît que lui, et son bouton marche.
  if (p.a_rendre_le) return { maPlace: "paye", remboursable: true, aRendreDepuis: p.a_rendre_le };
  if (p.remboursement === "echoue") return { maPlace: "paye", remboursable: false, nonAbouti: true };
  if (p.remboursable !== true) return { maPlace: "paye", remboursable: false };
  if (ctx.status === "cancelled" || !p.recours_jusqu_au) return { maPlace: "paye", remboursable: true };
  return { maPlace: "paye", remboursable: true, jusqua: p.recours_jusqu_au, ...(p.deplacee === true ? { deplacee: true } : {}) };
}

/**
 * Encode un objet pour l'API Stripe (`application/x-www-form-urlencoded`, clés
 * imbriquées entre crochets). `null`/`undefined` sont omis.
 * @param {Record<string, unknown>} objet
 * @returns {string}
 */
export function encoderFormulaire(objet) {
  const paires = [];
  const poser = (cle, v) => {
    if (v === null || v === undefined) return;
    if (Array.isArray(v)) v.forEach((x, i) => poser(`${cle}[${i}]`, x));
    else if (typeof v === "object") for (const k of Object.keys(v)) poser(`${cle}[${k}]`, v[k]);
    else paires.push(encodeURIComponent(cle) + "=" + encodeURIComponent(String(v)));
  };
  for (const k of Object.keys(objet || {})) poser(k, objet[k]);
  return paires.join("&");
}

/** Libellé d'une place sur la page de paiement Stripe : texte nu, borné. */
export function libellePlace(titre) {
  const t = String(titre || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return t ? "Place — " + t : "Place pour une activité PASSIO";
}

/**
 * Les paramètres de la session de paiement Stripe (Checkout) d'UNE place.
 * Paiement DIRECT : la requête part avec l'en-tête `Stripe-Account` du compte
 * de l'organisateur ; `application_fee_amount` est la commission de PASSIO.
 * Les métadonnées lient la session à la ligne `event_paiements` — le webhook
 * ne se fie qu'à elles (et à la signature).
 * @param {{ paiementId: string, eventId: string, userId: string, titre: string, centimes: number, appUrl: string, email?: string }} p
 */
export function parametresSession(p) {
  const meta = { paiement_id: p.paiementId, event_id: p.eventId, user_id: p.userId };
  const retour = String(p.appUrl || "").replace(/\/+$/, "") + "/";
  const ev = encodeURIComponent(p.eventId);
  return {
    mode: "payment",
    client_reference_id: p.paiementId,
    customer_email: p.email || undefined,
    line_items: [{
      quantity: 1,
      price_data: { currency: DEVISE, unit_amount: p.centimes, product_data: { name: libellePlace(p.titre) } },
    }],
    payment_intent_data: { application_fee_amount: commissionCentimes(p.centimes), metadata: meta },
    metadata: meta,
    // 30 minutes : une session abandonnée ne garde pas un « paiement en cours » toute une journée.
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    // `#irl-event-<id>` : le lien profond de l'app, qui sait rouvrir la fiche au démarrage
    // (les activités arrivent en différé) ; `?paiement=…` est lu par js/paiements.js.
    success_url: retour + "?paiement=ok&ev=" + ev + "#irl-event-" + ev,
    cancel_url: retour + "?paiement=annule&ev=" + ev + "#irl-event-" + ev,
  };
}

function hexVersOctets(hex) {
  if (typeof hex !== "string" || hex.length % 2 || /[^0-9a-f]/i.test(hex)) return null;
  const o = new Uint8Array(hex.length / 2);
  for (let i = 0; i < o.length; i++) o[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return o;
}

/**
 * Vérifie l'en-tête `Stripe-Signature` d'un webhook : HMAC-SHA256 de
 * `<t>.<corps brut>` avec le secret de l'endpoint, comparé à CHAQUE `v1`, et
 * horodatage à moins de 5 minutes. La comparaison est faite par
 * `crypto.subtle.verify` (temps constant). Le corps doit être le texte BRUT
 * reçu, jamais un JSON re-sérialisé.
 * @param {string} corps
 * @param {string | null} entete
 * @param {string | undefined} secret
 * @param {number} [maintenantS]
 * @returns {Promise<boolean>}
 */
export async function verifierSignatureStripe(corps, entete, secret, maintenantS = Math.floor(Date.now() / 1000)) {
  if (typeof corps !== "string" || !entete || !secret) return false;
  let t = null;
  const signatures = [];
  for (const morceau of String(entete).split(",")) {
    const i = morceau.indexOf("=");
    if (i < 0) continue;
    const k = morceau.slice(0, i).trim(), v = morceau.slice(i + 1).trim();
    if (k === "t") t = v;
    else if (k === "v1") signatures.push(v);
  }
  if (!t || !/^\d{1,12}$/.test(t) || !signatures.length) return false;
  if (Math.abs(maintenantS - Number(t)) > TOLERANCE_SIGNATURE_S) return false;
  const enc = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const message = enc.encode(t + "." + corps);
  for (const s of signatures) {
    const octets = hexVersOctets(s);
    if (octets && octets.length === 32 && await crypto.subtle.verify("HMAC", cle, octets, message)) return true;
  }
  return false;
}

/**
 * Où en est un remboursement chez Stripe (docs.stripe.com/refunds). Accepté, il vit encore après nous :
 *   attend  le solde DISPONIBLE de l'organisateur ne le couvre pas (ses encaissements récents n'y sont pas encore) :
 *           Stripe le garde, et l'envoie dès qu'il le couvre — 45 jours au plus, après quoi il échoue
 *   passe   il est parti, ou en chemin vers la banque
 *   echoue  carte fermée, 45 jours passés, ou annulé par l'organisateur depuis son espace Stripe
 * @param {{ status?: unknown, pending_reason?: unknown }} o
 * @returns {"attend" | "passe" | "echoue" | null} `null` : un état qu'on ne connaît pas
 */
export function issueRemboursement(o) {
  if (o.status === "failed" || o.status === "canceled") return "echoue";
  if (o.status === "pending") return o.pending_reason === "insufficient_funds" ? "attend" : "passe";
  return o.status === "succeeded" ? "passe" : null;
}

/**
 * Où en est l'argent d'une place, d'après TOUS ses remboursements chez Stripe : `rendu` ou `attend` si, ensemble, ils
 * couvrent son prix ; `echoue` s'ils l'auraient couvert sans leurs échecs ; `null` : rien, ou un geste partiel.
 * @param {{ amount?: number, status?: unknown, pending_reason?: unknown }[]} remboursements
 * @param {number} centimes
 * @returns {"rendu" | "attend" | "echoue" | null}
 */
export function bilanRemboursements(remboursements, centimes) {
  if (!(centimes > 0)) return null;   // sans prix, zéro euro rendu passerait pour « tout »
  const somme = (issues) => remboursements.reduce((s, o) => s + (issues.includes(issueRemboursement(o)) ? Number(o.amount) || 0 : 0), 0);
  if (somme(["passe", "attend"]) >= centimes) return somme(["attend"]) ? "attend" : "rendu";
  return somme(["passe", "attend", "echoue"]) >= centimes ? "echoue" : null;
}

/**
 * Ce qu'un événement Stripe (déjà authentifié par sa signature) demande
 * d'écrire. Tout ce qui n'est pas dans cette liste fermée est ignoré (`null`) :
 * Stripe envoie bien plus d'événements que ceux auxquels on s'abonne.
 * @param {any} evt
 * @returns {null
 *   | { genre: "paye", paiementId: string, session: string, intention: string | null, compte: string | null, centimes: number | null, le: number }
 *   | { genre: "abandonne", paiementId: string, session: string }
 *   | { genre: "remboursement", paiementId: string | null, intention: string, compte: string | null }
 *   | { genre: "compte", compte: string, pret: boolean, dossier: boolean }}
 */
export function lireEvenementStripe(evt) {
  if (!evt || typeof evt !== "object" || typeof evt.type !== "string") return null;
  const o = evt.data && evt.data.object;
  if (!o || typeof o !== "object") return null;
  const compte = typeof evt.account === "string" ? evt.account : null;
  const texte = (x) => (typeof x === "string" && x ? x : null);
  if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") {
    const paiementId = texte(o.metadata && o.metadata.paiement_id);
    if (!paiementId || !texte(o.id) || o.payment_status !== "paid") return null;
    // `le` : l'heure du PAIEMENT, la même à chaque livraison du message.
    return { genre: "paye", paiementId, session: o.id, intention: texte(o.payment_intent), compte, centimes: Number.isInteger(o.amount_total) ? o.amount_total : null, le: Number(evt.created) * 1000 || 0 };
  }
  if (evt.type === "checkout.session.expired" || evt.type === "checkout.session.async_payment_failed") {
    const paiementId = texte(o.metadata && o.metadata.paiement_id);
    if (!paiementId || !texte(o.id)) return null;
    return { genre: "abandonne", paiementId, session: o.id };
  }
  // ⚠️ Le CONTENU de ces messages n'est pas cru : ils arrivent deux fois, ou dans le désordre. « En échec » puis un
  // « remboursé » en retard disait rendu un argent qui ne l'était pas. Ils disent seulement quel paiement relire.
  if (["charge.refunded", "refund.created", "refund.updated", "refund.failed"].includes(evt.type)) {
    // La référence de la place voyage de la session au paiement, puis au débit (`payment_intent_data.metadata`).
    return texte(o.payment_intent) ? { genre: "remboursement", paiementId: texte(o.metadata && o.metadata.paiement_id), intention: o.payment_intent, compte } : null;
  }
  if (evt.type === "account.updated") {
    if (!texte(o.id)) return null;
    return { genre: "compte", compte: o.id, pret: o.charges_enabled === true, dossier: o.details_submitted === true };
  }
  return null;
}

/**
 * Ce que l'app affiche à l'organisateur : le prix, la part de PASSIO, ce qui
 * lui revient AVANT les frais bancaires de Stripe (que PASSIO ne connaît pas à
 * l'avance : ils dépendent de la carte).
 * @param {number} centimes
 */
export function repartition(centimes) {
  const commission = commissionCentimes(centimes);
  return { prix: centimes, commission, organisateur: centimes - commission };
}
