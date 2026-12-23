// Parler à Stripe (2026-12-23) : l'appel, la fermeture d'une page de paiement, le remboursement d'une place.
// Commun à `paiements` (les gestes de l'app, le webhook) et à la veille de `pilotage`, qui rend l'argent des
// activités qui n'auront pas lieu. En .js : Deno l'importe tel quel, `node --test` charge le même fichier.
import { encoderFormulaire, issueRemboursement, bilanRemboursements } from "./paiements.js";

export const STRIPE_API = "https://api.stripe.com";
// Version de l'API Stripe pour les comptes d'organisateur (Accounts v2). Celle de la documentation au 21/12/2026.
export const VERSION_STRIPE_V2 = "2026-12-16.endive";

/**
 * Un appel à l'API Stripe. `compte` = paiement direct sur le compte de l'organisateur. Ne lève pas.
 * @param {string} cle
 * @param {string} methode
 * @param {string} chemin
 * @param {Record<string, unknown> | null} params
 * @param {{ compte?: string | null, idempotence?: string }} [options]
 * @returns {Promise<{ ok: boolean, status: number, data: any }>}
 */
export async function stripe(cle, methode, chemin, params, options = {}) {
  /** @type {Record<string, string>} */
  const headers = { Authorization: "Bearer " + cle };
  if (options.compte) headers["Stripe-Account"] = options.compte;
  if (options.idempotence) headers["Idempotency-Key"] = options.idempotence;
  let body;
  // L'API v2 de Stripe (`/v2/…`) parle JSON et exige sa version ; la v1 reste en formulaire.
  if (chemin.startsWith("/v2/")) {
    headers["Stripe-Version"] = VERSION_STRIPE_V2;
    if (methode !== "GET") { headers["Content-Type"] = "application/json"; body = JSON.stringify(params || {}); }
  } else if (methode !== "GET") { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = encoderFormulaire(params || {}); }
  try {
    const r = await fetch(STRIPE_API + chemin, { method: methode, headers, body, signal: AbortSignal.timeout(15000) });
    let data = null;
    try { data = await r.json(); } catch { /* corps illisible : traité comme un échec */ }
    // Le motif du refus, sans donnée personnelle : code et nom du champ, jamais le message ni le corps envoyé.
    if (!r.ok) console.error("stripe_refus", JSON.stringify({ methode, chemin: chemin.split("?")[0].replace(/acct_\w+/g, "acct"), status: r.status, code: data?.error?.code || null, champ: data?.error?.param || null }));
    return { ok: r.ok && !!data, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Ferme une page de paiement : plus personne ne peut la payer. Refusé si elle vient de l'être. */
export function fermerPage(cle, session, compte) {
  return stripe(cle, "POST", "/v1/checkout/sessions/" + encodeURIComponent(session) + "/expire", {}, { compte });
}

/**
 * Rembourse UNE place payée, en entier, commission de PASSIO comprise. Rejouable.
 * @param {any} base client `service_role`
 * @param {string} cle
 * @param {{ id: string, stripe_payment_intent: string | null, stripe_account_id: string }} p
 * @param {string} motif
 * @returns {Promise<false | { attend: boolean }>} Stripe s'en charge ET la base le sait (`attend` : `issueRemboursement`)
 */
export async function rembourserPlace(base, cle, p, motif) {
  if (!p.stripe_payment_intent) return false;
  // ⚠️ PAS de clé d'idempotence ici (contre-revue du 21/12) : Stripe garde 24 h la réponse d'une clé, ÉCHECS
  // compris — un remboursement refusé une fois (solde insuffisant) serait resté refusé pour tout le monde.
  // Le double remboursement est fermé par Stripe lui-même (`charge_already_refunded`) et par l'état « paye ».
  const r = await stripe(cle, "POST", "/v1/refunds",
    { payment_intent: p.stripe_payment_intent, refund_application_fee: true, reason: "requested_by_customer", metadata: { paiement_id: p.id, motif } },
    { compte: p.stripe_account_id });
  // Refusé, ou sans réponse : elle l'est peut-être déjà (geste rejoué, fait à la main dans Stripe, réponse perdue en
  // route). Stripe, relu, tranche.
  if (!r.ok) {
    const lu = await relireRemboursements(base, cle, p.id);
    return lu && lu.rendu ? { attend: lu.attend } : false;
  }
  const issue = issueRemboursement(r.data);
  // Stripe accepte la demande et dit tout de suite qu'elle a échoué : l'argent n'est pas rendu.
  if (issue === "echoue") return false;
  const attend = issue === "attend", maintenant = new Date().toISOString();
  const { error } = await base.from("event_paiements")
    .update({ statut: "rembourse", rembourse_le: maintenant, remboursement: attend ? "attend" : null, remboursement_le: attend ? maintenant : null, maj: maintenant })
    .eq("id", p.id).eq("statut", "paye");
  return error ? false : { attend };
}

/**
 * Relit chez Stripe où en est l'argent d'une place, et l'écrit (2026-12-23). Rejouable, quel que soit le message reçu et
 * son retard : c'est l'état d'AUJOURD'HUI qui compte.
 * @param {any} base client `service_role`
 * @param {string} cle
 * @param {string} id
 * @returns {Promise<false | { rendu: boolean, attend: boolean }>} `false` : à refaire (Stripe ou la base ne répond pas)
 */
export async function relireRemboursements(base, cle, id) {
  for (let essai = 0; essai < 3; essai++) {
    const { data: p, error } = await base.from("event_paiements")
      .select("statut, montant_centimes, rembourse_le, remboursement, stripe_payment_intent, stripe_account_id, maj").eq("id", id).maybeSingle();
    if (error || !p) return false;
    const r = await stripe(cle, "GET", "/v1/refunds?limit=100&payment_intent=" + encodeURIComponent(p.stripe_payment_intent), null, { compte: p.stripe_account_id });
    if (!r.ok || !Array.isArray(r.data.data)) return false;
    const bilan = bilanRemboursements(r.data.data, p.montant_centimes), attend = bilan === "attend", rendu = attend || bilan === "rendu";
    // Un échec ne se dit que d'une place qu'on a crue rendue par Stripe : ni d'une place payée que l'organisateur a
    // failli rembourser, ni de celle qu'il dit avoir rendue autrement.
    if (!rendu && !(bilan === "echoue" && p.statut === "rembourse" && p.remboursement !== "autrement")) return { rendu, attend };
    const maintenant = new Date().toISOString(), remboursement = rendu ? (attend ? "attend" : null) : "echoue";
    if (p.remboursement === remboursement && p.statut === "rembourse") return { rendu, attend };
    const suite = { remboursement, remboursement_le: remboursement ? maintenant : null, maj: maintenant };
    const ecrire = (valeurs) => base.from("event_paiements").update({ ...suite, ...valeurs }).eq("id", id).eq("maj", p.maj).select("id");
    // En échec, la place redevient payée, et le dit ; plus aucun essai automatique, il échouerait de la même façon.
    let e = await ecrire(rendu ? { statut: "rembourse", rembourse_le: p.rembourse_le || maintenant } : { statut: "paye", rembourse_le: null, a_rendre_le: null });
    // Depuis, elle a repayé sa place : deux places vivantes pour une personne n'existent pas. L'échec se note quand même.
    if (!rendu && e.error && String(e.error.code) === "23505") e = await ecrire({});
    if (e.error) return false;
    if (e.data.length) return { rendu, attend };
    // Quelqu'un d'autre vient d'écrire cette place : on recommence sur ce qu'elle est devenue.
  }
  return false;
}

/**
 * Rend l'argent des places que la BASE dit devoir (`a_rendre_le`, migration_paiements_a_rendre_2026-12-23) :
 * activité annulée, supprimée avant son début, personne partie à temps. C'est le filet de la veille, quel que
 * soit le chemin pris — l'organisateur a supprimé son compte, son téléphone s'est éteint au milieu.
 * Puis relit chez Stripe, une fois par jour, les remboursements qui attendent un solde : si son message s'est perdu, la
 * personne n'attend pas pour toujours un argent parti, ou qui ne partira plus.
 * Un lot borné, la place touchée depuis le plus longtemps d'abord.
 * @param {any} base client `service_role`
 * @param {string} cle
 * @param {{ max?: number, budgetMs?: number }} [options]
 */
export async function rendreLesPlaces(base, cle, options = {}) {
  const { max = 10, budgetMs = 20_000 } = options, debut = Date.now();
  const { data, error } = await base.from("event_paiements").select("id, stripe_payment_intent, stripe_account_id")
    .eq("statut", "paye").not("a_rendre_le", "is", null).order("maj").limit(max);
  if (error) throw Object.assign(new Error("places à rendre : lecture"), { code: error.code });
  let rendues = 0, refusees = 0;
  for (const p of data) {
    if (Date.now() - debut > budgetMs) break;
    // Relue au moment de payer : une activité réactivée entre-temps ne doit plus rien. La même écriture passe la
    // place en fin de file : si Stripe la refuse, elle n'en retient aucune autre, et se retente au tour suivant.
    const { data: due } = await base.from("event_paiements").update({ maj: new Date().toISOString() })
      .eq("id", p.id).eq("statut", "paye").not("a_rendre_le", "is", null).select("id");
    if (!due || !due.length) continue;
    if (await rembourserPlace(base, cle, p, "a_rendre")) rendues++; else refusees++;
  }
  const { data: enAttente } = await base.from("event_paiements").select("id")
    .eq("remboursement", "attend").lt("maj", new Date(Date.now() - 864e5).toISOString()).order("maj").limit(max);
  for (const p of enAttente || []) {
    if (Date.now() - debut > budgetMs) break;
    // Touchée d'abord : que Stripe réponde ou non, son tour revient demain.
    await base.from("event_paiements").update({ maj: new Date().toISOString() }).eq("id", p.id);
    await relireRemboursements(base, cle, p.id);
  }
  return { dues: data.length, rendues, refusees };
}
