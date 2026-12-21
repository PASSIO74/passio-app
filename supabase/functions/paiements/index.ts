// ═══════════════════════════════════════════════════════════════════════════
// Edge Function PASSIO — paiements (2026-12-21)
//
// La place d'une activité payante, encaissée par Stripe sur le compte de
// l'ORGANISATEUR (Stripe Connect, paiement direct), PASSIO prélevant 10 %.
// Le modèle, ses bornes et ses calculs : `_shared/paiements.js`.
//
// DEUX PORTES, UNE FONCTION :
//   · un WEBHOOK Stripe (en-tête `Stripe-Signature`) — sans jeton PASSIO : la
//     preuve est la signature (`STRIPE_WEBHOOK_SECRET`). C'est la SEULE porte
//     qui écrit « payé ». D'où le déploiement en `--no-verify-jwt` : la
//     fonction vérifie elle-même le jeton de l'autre porte.
//   · l'APP (JWT de la personne dans Authorization), `{ action, … }` :
//       etat             → ce que l'app affiche (paiements actifs ? ma place ?)
//       compte           → mon compte Stripe d'organisateur, relu chez Stripe
//       compte_lien      → créer mon compte Stripe et rendre le lien d'inscription
//       payer            → la page de paiement Stripe de MA place
//       rembourser       → me rembourser (24 h avant, ou activité annulée)
//       rembourser_place → l'organisation rembourse une personne
//       rembourser_tous  → l'organisation rembourse tout le monde (annulation)
//       recettes         → l'organisation lit qui a payé
//
// SANS CLÉ STRIPE (`STRIPE_SECRET_KEY` absente), `etat` répond `actif: false`
// et tout le reste 503 `paiements_inactifs` : rien ne change dans l'app. C'est
// l'interrupteur — poser la clé allume, la retirer éteint.
//
// AUCUN MONTANT NE VIENT DU CLIENT : le prix se lit en base (`paiement_contexte`),
// la commission se calcule ici. Les tables n'ont aucun droit client.
// ═══════════════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { prixEnCentimes, commissionCentimes, repartition, paiementOuvert, remboursableParParticipant, parametresSession, encoderFormulaire, verifierSignatureStripe, lireEvenementStripe, TAUX_COMMISSION } from "../_shared/paiements.js";
import { verifierPlafondEnBase, reponsePlafond } from "../_shared/plafond.js";
import { REVISION } from "../_shared/revision.js";

const corsHeaders = {
  "X-Passio-Revision": REVISION,
  "Access-Control-Expose-Headers": "X-Passio-Revision",
  "Access-Control-Allow-Origin": "*", // la sécurité repose sur le JWT (app) ou la signature (Stripe), pas sur l'origine
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STRIPE_API = "https://api.stripe.com";
const APP_URL_DEFAUT = "https://passio-app.netlify.app";
// Version de l'API Stripe pour les comptes d'organisateur (Accounts v2). Celle de la documentation au 21/12/2026.
const VERSION_STRIPE_V2 = "2026-12-16.endive";
// Un remboursement groupé traite au plus ce nombre de places par appel : l'app rappelle tant qu'il en reste.
const LOT_REMBOURSEMENT = 25;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
const refus = (code: string, status: number) => json({ error: code }, status);
const idValide = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 80 && /^[A-Za-z0-9_.:-]+$/.test(x);

/** Un appel à l'API Stripe. `compte` = paiement direct sur le compte de l'organisateur. Ne lève pas : `{ ok, status, data }`. */
async function stripe(cle: string, methode: string, chemin: string, params: Record<string, unknown> | null, options: { compte?: string | null; idempotence?: string } = {}) {
  const headers: Record<string, string> = { Authorization: "Bearer " + cle };
  if (options.compte) headers["Stripe-Account"] = options.compte;
  if (options.idempotence) headers["Idempotency-Key"] = options.idempotence;
  let body: string | undefined;
  // L'API v2 de Stripe (`/v2/…`) parle JSON et exige sa version ; la v1 reste en formulaire.
  if (chemin.startsWith("/v2/")) {
    headers["Stripe-Version"] = VERSION_STRIPE_V2;
    if (methode !== "GET") { headers["Content-Type"] = "application/json"; body = JSON.stringify(params || {}); }
  } else if (methode !== "GET") { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = encoderFormulaire(params || {}); }
  try {
    const r = await fetch(STRIPE_API + chemin, { method: methode, headers, body, signal: AbortSignal.timeout(15000) });
    let data: any = null;
    try { data = await r.json(); } catch { /* corps illisible : traité comme un échec */ }
    // Le motif du refus, sans donnée personnelle : code et nom du champ, jamais le message ni le corps envoyé.
    if (!r.ok) console.error("stripe_refus", JSON.stringify({ methode, chemin: chemin.split("?")[0].replace(/acct_\w+/g, "acct"), status: r.status, code: data?.error?.code || null, champ: data?.error?.param || null }));
    return { ok: r.ok && !!data, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return refus("methode_refusee", 405);

  const cleStripe = Deno.env.get("STRIPE_SECRET_KEY") || "";
  const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // ── PORTE 1 : le webhook Stripe ────────────────────────────────────────────
  const signature = req.headers.get("Stripe-Signature");
  if (signature) {
    const brut = await req.text();
    if (!(await verifierSignatureStripe(brut, signature, Deno.env.get("STRIPE_WEBHOOK_SECRET")))) return refus("signature_refusee", 400);
    let evt: any = null;
    try { evt = JSON.parse(brut); } catch { return refus("corps_illisible", 400); }
    const geste = lireEvenementStripe(evt);
    if (!geste) return json({ recu: true, ignore: true });
    const base = admin();
    const maintenant = new Date().toISOString();
    let ecriture: any;
    if (geste.genre === "paye") {
      const { data: ligne, error } = await base.from("event_paiements")
        .select("id, statut, stripe_session_id, stripe_account_id, montant_centimes").eq("id", geste.paiementId).maybeSingle();
      if (error) return refus("base_indisponible", 500);
      // Une session qui ne correspond pas à la ligne (autre session, autre compte, autre montant) n'écrit rien.
      if (!ligne || ligne.stripe_session_id !== geste.session || (geste.compte && ligne.stripe_account_id !== geste.compte)
        || (geste.centimes !== null && ligne.montant_centimes !== geste.centimes)) return json({ recu: true, ignore: true });
      ecriture = await base.from("event_paiements")
        .update({ statut: "paye", paye_le: maintenant, stripe_payment_intent: geste.intention, maj: maintenant })
        .eq("id", geste.paiementId).eq("statut", "en_cours");
    } else if (geste.genre === "abandonne") {
      ecriture = await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant })
        .eq("id", geste.paiementId).eq("stripe_session_id", geste.session).eq("statut", "en_cours");
    } else if (geste.genre === "rembourse") {
      let q = base.from("event_paiements").update({ statut: "rembourse", rembourse_le: maintenant, maj: maintenant })
        .eq("stripe_payment_intent", geste.intention).eq("statut", "paye");
      if (geste.compte) q = q.eq("stripe_account_id", geste.compte);
      ecriture = await q;
    } else {
      ecriture = await base.from("paiement_comptes").update({ pret: geste.pret, dossier_envoye: geste.dossier, maj: maintenant })
        .eq("stripe_account_id", geste.compte);
    }
    // Une écriture refusée rend 500 : Stripe renvoie l'événement (jusqu'à trois jours).
    if (ecriture && ecriture.error) return refus("base_indisponible", 500);
    return json({ recu: true });
  }

  // ── PORTE 2 : l'app ────────────────────────────────────────────────────────
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) return refus("non_authentifie", 401);
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return refus("non_authentifie", 401);
  const uid = String(userData.user.id);
  const email = userData.user.email || undefined;

  let corps: any = null;
  try { corps = await req.json(); } catch { return refus("corps_illisible", 400); }
  const action = corps && typeof corps.action === "string" ? corps.action : "";
  const eventId = corps ? corps.eventId : undefined;
  const base = admin();
  const actif = !!cleStripe;
  const appUrl = (Deno.env.get("PASSIO_APP_URL") || APP_URL_DEFAUT).replace(/\/+$/, "");
  const maintenant = () => new Date().toISOString();

  const monCompte = async () => {
    const { data, error } = await base.from("paiement_comptes").select("stripe_account_id, pret, dossier_envoye").eq("user_id", uid).maybeSingle();
    if (error) throw new Error("base");
    return data;
  };
  const contexte = async (pour: string) => {
    const { data, error } = await base.rpc("paiement_contexte", { p_event_id: eventId, p_user_id: pour });
    if (error || !data) throw new Error("base");
    return data;
  };
  /** Rembourse UNE place payée, en entier, commission de PASSIO comprise. Rejouable. */
  const rembourser = async (p: any, motif: string) => {
    if (!p.stripe_payment_intent) return false;
    // ⚠️ PAS de clé d'idempotence ici (contre-revue du 21/12) : Stripe garde 24 h la réponse d'une clé, ÉCHECS
    // compris — un remboursement refusé une fois (solde insuffisant) serait resté refusé pour tout le monde.
    // Le double remboursement est fermé par Stripe lui-même (`charge_already_refunded`) et par l'état « paye ».
    const r = await stripe(cleStripe, "POST", "/v1/refunds",
      { payment_intent: p.stripe_payment_intent, refund_application_fee: true, reason: "requested_by_customer", metadata: { paiement_id: p.id, motif } },
      { compte: p.stripe_account_id });
    // Déjà remboursée chez Stripe (geste rejoué, ou fait à la main dans Stripe) : l'état local suit.
    const deja = !r.ok && r.data && r.data.error && r.data.error.code === "charge_already_refunded";
    if (!r.ok && !deja) return false;
    const { error } = await base.from("event_paiements").update({ statut: "rembourse", rembourse_le: maintenant(), maj: maintenant() })
      .eq("id", p.id).eq("statut", "paye");
    return !error;
  };

  try {
    // ── etat : lecture seule, sans appel à Stripe ──
    if (action === "etat") {
      if (eventId === undefined || eventId === null) {
        const c = actif ? await monCompte() : null;
        return json({ actif, taux: TAUX_COMMISSION, compte: { existe: !!c, pret: !!(c && c.pret) } });
      }
      if (!idValide(eventId)) return refus("activite_invalide", 400);
      if (!actif) return json({ actif: false, payable: false });
      const ctx = await contexte(uid);
      if (!ctx.existe) return json({ actif, payable: false });
      const centimes = prixEnCentimes(ctx.prix);
      const comptePret = !!(ctx.compte && ctx.compte.pret);
      const payable = centimes !== null && comptePret && paiementOuvert(ctx);
      const reponse: any = { actif, payable };
      if (ctx.organise) {
        reponse.organise = true;
        reponse.comptePret = comptePret;
        if (centimes !== null) reponse.repartition = repartition(centimes);
        return json(reponse);
      }
      // Une place déjà payée se voit toujours (pour se faire rembourser, même désinscrit).
      if ((!ctx.inscrit || !ctx.valide) && ctx.paiement && ctx.paiement.statut === "paye") {
        reponse.maPlace = "paye"; reponse.remboursable = remboursableParParticipant(ctx);
        return json(reponse);
      }
      // Pas inscrit : la même réponse que pour une activité inconnue — une activité PRIVÉE dont on
      // devinerait l'identifiant ne dit ni qu'elle existe ni qu'elle est payante (contre-revue du 21/12).
      if (!ctx.inscrit) return json({ actif, payable: false });
      // Inscrit, pas encore validé : « en ligne ou non », rien d'autre.
      if (!ctx.valide) return json(reponse);
      reponse.centimes = centimes;
      reponse.maPlace = ctx.paiement ? ctx.paiement.statut : null;
      reponse.peutPayer = payable && (!ctx.paiement || ctx.paiement.statut !== "paye");
      if (ctx.paiement && ctx.paiement.statut === "paye") reponse.remboursable = remboursableParParticipant(ctx);
      return json(reponse);
    }

    if (!actif) return refus("paiements_inactifs", 503);

    // Tout ce qui suit appelle Stripe : plafonné par compte (`compte` compris, qui relit chez Stripe).
    const ECRITURES = ["compte", "compte_lien", "payer", "rembourser", "rembourser_place", "rembourser_tous", "recettes"];
    if (!ECRITURES.includes(action)) return refus("action_inconnue", 400);
    const verdict = await verifierPlafondEnBase(base, uid, "paiements", { parMinute: 12, parHeure: 120 });
    if (!verdict.ok) return reponsePlafond(verdict, corsHeaders);

    // ── compte : mon compte d'organisateur, relu chez Stripe ──
    if (action === "compte") {
      const c = await monCompte();
      if (!c) return json({ existe: false, pret: false, dossier: false });
      const r = await stripe(cleStripe, "GET", "/v1/accounts/" + encodeURIComponent(c.stripe_account_id), null);
      if (!r.ok) return json({ existe: true, pret: !!c.pret, dossier: !!c.dossier_envoye, relu: false });
      const pret = r.data.charges_enabled === true, dossier = r.data.details_submitted === true;
      if (pret !== c.pret || dossier !== c.dossier_envoye) {
        await base.from("paiement_comptes").update({ pret, dossier_envoye: dossier, maj: maintenant() }).eq("user_id", uid);
      }
      return json({ existe: true, pret, dossier, relu: true });
    }


    // ── compte_lien : créer (une fois) mon compte Stripe (Accounts v2), rendre le lien d'inscription hébergé par Stripe ──
    if (action === "compte_lien") {
      let c = await monCompte();
      if (!c) {
        // ⚠️ ACCOUNTS V2 (2026-12-21, premier essai réel) : Stripe refuse `POST /v1/accounts` aux plateformes
        // neuves (« Stripe no longer recommends Accounts v1 ») — 400, donc « Stripe indisponible » à l'écran.
        // Même compte qu'avant, dit autrement : l'organisateur est le vendeur (`merchant`), il a son propre
        // tableau de bord Stripe (`dashboard: full`), Stripe lui facture ses frais et porte ses pertes, et
        // Stripe collecte lui-même son identité (inscription hébergée). Le reste de l'intégration ne change
        // pas : un compte v2 se relit par `/v1/accounts/<id>` et envoie toujours `account.updated`.
        // ⚠️ JAMAIS `contact_email`, `display_name`, `contact_phone` ni `identity.*` (hors `country`) ici : une
        // plateforme française ne les transmet que par un jeton de compte — sinon 400 `account_token_required`.
        // L'organisateur saisit son e-mail lui-même, sur la page d'inscription de Stripe.
        // La clé d'idempotence change avec le corps de la demande : l'ancienne garde le refus précédent.
        const cree = await stripe(cleStripe, "POST", "/v2/core/accounts", {
          identity: { country: "FR" },
          configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
          defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
          dashboard: "full",
          metadata: { passio_user_id: uid },
        }, { idempotence: "compte3-" + uid });
        if (!cree.ok || !cree.data.id) return refus("stripe_indisponible", 502);
        const { error } = await base.from("paiement_comptes").insert({ user_id: uid, stripe_account_id: cree.data.id });
        if (error && String(error.code) !== "23505") return refus("base_indisponible", 500);
        c = await monCompte();
        if (!c) return refus("base_indisponible", 500);
      }
      const lien = await stripe(cleStripe, "POST", "/v2/core/account_links", {
        account: c.stripe_account_id,
        use_case: { type: "account_onboarding", account_onboarding: {
          // Pas de `configurations` : champ retiré de l'API, Stripe le refuse (« Unknown field »).
          refresh_url: appUrl + "/?paiement=compte&reprise=1", return_url: appUrl + "/?paiement=compte",
        } },
      });
      if (!lien.ok || typeof lien.data.url !== "string") return refus("stripe_indisponible", 502);
      return json({ url: lien.data.url });
    }

    if (!idValide(eventId)) return refus("activite_invalide", 400);

    // ── payer : la page de paiement Stripe de MA place ──
    if (action === "payer") {
      const ctx = await contexte(uid);
      if (!ctx.existe) return refus("activite_introuvable", 404);
      if (ctx.organise) return refus("organisateur", 409);
      if (!ctx.inscrit || !ctx.valide) return refus("participation_requise", 409);
      const centimes = prixEnCentimes(ctx.prix);
      if (centimes === null) return refus("activite_non_payante", 409);
      if (!ctx.compte || !ctx.compte.pret) return refus("organisateur_sans_compte", 409);
      if (!paiementOuvert(ctx)) return refus("activite_fermee", 409);
      const compte = ctx.compte.stripe_account_id;
      const enCours = ctx.paiement;
      if (enCours && enCours.statut === "paye") return refus("deja_paye", 409);
      if (enCours) {
        // Une session encore valable se rouvre ; sinon on la ferme chez Stripe AVANT d'en ouvrir une
        // autre — une session qu'on ne peut pas fermer est peut-être en train d'être payée.
        const reste = Date.parse(enCours.session_expire_le || "") - Date.now();
        if (enCours.stripe_session_url && reste > 120000 && enCours.stripe_account_id === compte) return json({ url: enCours.stripe_session_url });
        if (enCours.stripe_session_id) {
          const ferme = await stripe(cleStripe, "POST", "/v1/checkout/sessions/" + encodeURIComponent(enCours.stripe_session_id) + "/expire", {}, { compte: enCours.stripe_account_id });
          if (!ferme.ok) {
            const etat = await stripe(cleStripe, "GET", "/v1/checkout/sessions/" + encodeURIComponent(enCours.stripe_session_id), null, { compte: enCours.stripe_account_id });
            if (!etat.ok) return refus("stripe_indisponible", 502);
            if (etat.data.status === "complete") return refus("confirmation_en_cours", 409);
            if (etat.data.status !== "expired") return refus("stripe_indisponible", 502);
          }
        }
        const { error } = await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", enCours.id).eq("statut", "en_cours");
        if (error) return refus("base_indisponible", 500);
      }
      const paiementId = "pay_" + crypto.randomUUID().replace(/-/g, "");
      const { error: errIns } = await base.from("event_paiements").insert({
        id: paiementId, event_id: eventId, user_id: uid, organisateur_id: ctx.organisateur_id, stripe_account_id: compte,
        titre: String(ctx.titre || "").slice(0, 120), montant_centimes: centimes, commission_centimes: commissionCentimes(centimes),
      });
      // 23505 : un autre « Payer » vient de passer (index `event_paiements_une_place`).
      if (errIns) return refus(String(errIns.code) === "23505" ? "confirmation_en_cours" : "base_indisponible", String(errIns.code) === "23505" ? 409 : 500);
      const params = parametresSession({ paiementId, eventId, userId: uid, titre: ctx.titre, centimes, appUrl, email });
      const session = await stripe(cleStripe, "POST", "/v1/checkout/sessions", params, { compte, idempotence: "session-" + paiementId });
      if (!session.ok || typeof session.data.url !== "string" || !session.data.id) {
        await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", paiementId).eq("statut", "en_cours");
        return refus("stripe_indisponible", 502);
      }
      const { error: errMaj } = await base.from("event_paiements").update({
        stripe_session_id: session.data.id, stripe_session_url: session.data.url,
        session_expire_le: new Date(Number(session.data.expires_at || params.expires_at) * 1000).toISOString(), maj: maintenant(),
      }).eq("id", paiementId);
      // Sans l'identifiant de session en base, le webhook ne reconnaîtrait pas ce paiement : on ne rend pas la page.
      if (errMaj) {
        await stripe(cleStripe, "POST", "/v1/checkout/sessions/" + encodeURIComponent(session.data.id) + "/expire", {}, { compte });
        await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", paiementId).eq("statut", "en_cours");
        return refus("base_indisponible", 500);
      }
      return json({ url: session.data.url });
    }

    // ── rembourser : ma place, 24 h avant le début ou activité annulée ──
    if (action === "rembourser") {
      const ctx = await contexte(uid);
      if (!ctx.existe) {
        // L'activité a été SUPPRIMÉE : une place payée pour elle se rembourse toujours.
        const { data: orpheline, error } = await base.from("event_paiements").select("id, stripe_payment_intent, stripe_account_id")
          .eq("event_id", eventId).eq("user_id", uid).eq("statut", "paye").maybeSingle();
        if (error) return refus("base_indisponible", 500);
        if (!orpheline) return refus("activite_introuvable", 404);
        if (!(await rembourser(orpheline, "activite_supprimee"))) return refus("stripe_indisponible", 502);
        return json({ ok: true });
      }
      const p = ctx.paiement;
      if (!p || p.statut !== "paye") return refus("aucune_place_payee", 409);
      if (!remboursableParParticipant(ctx)) return refus("delai_depasse", 409);
      if (!(await rembourser(p, "participant"))) return refus("stripe_indisponible", 502);
      return json({ ok: true });
    }

    // Ce qui suit est réservé à l'organisation de l'activité.
    const ctxOrga = await contexte(uid);
    if (!ctxOrga.existe) return refus("activite_introuvable", 404);
    if (!ctxOrga.organise) return refus("reserve_organisation", 403);

    if (action === "rembourser_place") {
      const cible = corps.userId;
      if (!idValide(cible)) return refus("personne_invalide", 400);
      const ctx = await contexte(cible);
      const p = ctx.paiement;
      if (!p || p.statut !== "paye") return refus("aucune_place_payee", 409);
      if (!(await rembourser(p, "organisation"))) return refus("stripe_indisponible", 502);
      return json({ ok: true });
    }

    if (action === "rembourser_tous") {
      // Une page de paiement encore ouverte (30 minutes) pourrait être payée APRÈS l'annulation : on la ferme
      // chez Stripe d'abord. Celle qu'on ne peut plus fermer vient d'être payée — son webhook suit, et la place
      // reste remboursable par la personne (activité annulée) ou par un nouvel appel.
      const { data: ouvertes } = await base.from("event_paiements")
        .select("id, stripe_session_id, stripe_account_id").eq("event_id", eventId).eq("statut", "en_cours").limit(LOT_REMBOURSEMENT);
      for (const o of ouvertes || []) {
        if (o.stripe_session_id) {
          const ferme = await stripe(cleStripe, "POST", "/v1/checkout/sessions/" + encodeURIComponent(o.stripe_session_id) + "/expire", {}, { compte: o.stripe_account_id });
          if (!ferme.ok) continue;
        }
        await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", o.id).eq("statut", "en_cours");
      }
      const { data: places, error } = await base.from("event_paiements")
        .select("id, stripe_payment_intent, stripe_account_id").eq("event_id", eventId).eq("statut", "paye").order("paye_le").limit(LOT_REMBOURSEMENT + 1);
      if (error) return refus("base_indisponible", 500);
      let rembourses = 0, echecs = 0;
      for (const p of (places || []).slice(0, LOT_REMBOURSEMENT)) {
        if (await rembourser(p, "annulation")) rembourses++; else echecs++;
      }
      return json({ ok: echecs === 0, rembourses, echecs, reste: (places || []).length > LOT_REMBOURSEMENT });
    }

    // recettes : qui a payé (noms lus dans les profils), et les totaux.
    const { data: lignes, error: errL } = await base.from("event_paiements")
      .select("user_id, statut, montant_centimes, commission_centimes, paye_le, rembourse_le")
      .eq("event_id", eventId).in("statut", ["paye", "rembourse"]).order("paye_le").limit(500);
    if (errL) return refus("base_indisponible", 500);
    const ids = [...new Set((lignes || []).map((l: any) => l.user_id))];
    const noms: Record<string, string> = {};
    if (ids.length) {
      const { data: profils } = await base.from("profiles").select("id, username").in("id", ids);
      for (const pr of profils || []) noms[pr.id] = pr.username;
    }
    const payees = (lignes || []).filter((l: any) => l.statut === "paye");
    return json({
      comptePret: !!(ctxOrga.compte && ctxOrga.compte.pret),
      places: (lignes || []).map((l: any) => ({ userId: l.user_id, nom: noms[l.user_id] || null, statut: l.statut, centimes: l.montant_centimes, payeLe: l.paye_le })),
      total: payees.reduce((s: number, l: any) => s + l.montant_centimes, 0),
      commission: payees.reduce((s: number, l: any) => s + l.commission_centimes, 0),
    });
  } catch {
    return refus("base_indisponible", 500);
  }
});
