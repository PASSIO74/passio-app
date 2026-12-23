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
//       rembourser       → me rembourser (24 h avant, activité annulée, date changée)
//       rembourser_place → l'organisation rembourse une personne
//       rembourse_autrement → l'organisation note qu'elle a rendu l'argent hors de Stripe (remboursement non abouti)
//       rembourser_tous  → l'organisation rembourse tout le monde (annulation)
//       recettes         → l'organisation lit qui a payé
//
// CE QUI N'ATTEND PERSONNE : une place perdue sans que la personne y soit pour rien (activité annulée ou supprimée
// avant son début, participation retirée), ou rendue à temps, se marque « à rendre » en base (`a_rendre_le`,
// migration_paiements_a_rendre_2026-12-23) ; la veille de `pilotage` la rembourse, même si l'organisateur a
// supprimé son compte ou si son téléphone s'est éteint au milieu (`_shared/stripe.js`).
//
// SANS CLÉ STRIPE (`STRIPE_SECRET_KEY` absente), `etat` répond `actif: false`
// et tout le reste 503 `paiements_inactifs` : rien ne change dans l'app. C'est
// l'interrupteur — poser la clé allume, la retirer éteint.
//
// AUCUN MONTANT NE VIENT DU CLIENT : le prix se lit en base (`paiement_contexte`),
// la commission se calcule ici. Les tables n'ont aucun droit client.
// ═══════════════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { prixEnCentimes, commissionCentimes, repartition, paiementOuvert, debutActivite, placePayee, parametresSession, verifierSignatureStripe, lireEvenementStripe, TAUX_COMMISSION } from "../_shared/paiements.js";
import { stripe, fermerPage, rembourserPlace, relireRemboursements } from "../_shared/stripe.js";
import { verifierPlafondEnBase } from "../_shared/plafond.js";
import { REVISION } from "../_shared/revision.js";

const corsHeaders = {
  "X-Passio-Revision": REVISION,
  "Access-Control-Expose-Headers": "X-Passio-Revision",
  "Access-Control-Allow-Origin": "*", // la sécurité repose sur le JWT (app) ou la signature (Stripe), pas sur l'origine
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const APP_URL_DEFAUT = "https://passio-app.netlify.app";
// Un remboursement groupé traite au plus ce nombre de places par appel : l'app rappelle tant qu'il en reste.
const LOT_REMBOURSEMENT = 25;

function json(body: unknown, status = 200, entetes: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", ...entetes } });
}
const refus = (code: string, status: number) => json({ error: code }, status);
const idValide = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 80 && /^[A-Za-z0-9_.:-]+$/.test(x);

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
        .select("id, event_id, user_id, stripe_session_id, stripe_account_id, montant_centimes").eq("id", geste.paiementId).maybeSingle();
      if (error) return refus("base_indisponible", 500);
      // Une session qui ne correspond pas à la ligne (autre session, autre compte, autre montant) n'écrit rien.
      if (!ligne || ligne.stripe_session_id !== geste.session || (geste.compte && ligne.stripe_account_id !== geste.compte)
        || (geste.centimes !== null && ligne.montant_centimes !== geste.centimes)) return json({ recu: true, ignore: true });
      // « abandonne » compris : si la banque a encaissé cette session-là, la place EST payée, quoi qu'on en ait
      // cru. L'ignorer prendrait l'argent sans que personne le voie. Une autre place vivante → 23505 → 500 :
      // Stripe insiste, et l'échec se lit chez lui.
      ecriture = await base.from("event_paiements")
        .update({ statut: "paye", paye_le: maintenant, stripe_payment_intent: geste.intention, maj: maintenant })
        .eq("id", geste.paiementId).in("statut", ["en_cours", "abandonne"]);
      if (ecriture.error) return refus("base_indisponible", 500);
      // ⚠️ L'ACTIVITÉ A ÉTÉ ANNULÉE OU SUPPRIMÉE PENDANT QU'ON PAYAIT (contre-revue du 23/12) : l'argent est rendu
      // d'office, sans attendre que quelqu'un le remarque. Un refus de Stripe rend 500 : il renvoie l'événement,
      // et on réessaie. Une place déjà remboursée ne l'est pas deux fois (l'état « paye » est exigé).
      const { data: ctx, error: errCtx } = await base.rpc("paiement_contexte", { p_event_id: ligne.event_id, p_user_id: ligne.user_id });
      if (errCtx || !ctx) return refus("base_indisponible", 500);
      const { data: due, error: errDue } = await base.from("event_paiements")
        .select("id, stripe_payment_intent, stripe_account_id, activite_le, a_rendre_le").eq("id", geste.paiementId).eq("statut", "paye").maybeSingle();
      if (errDue) return refus("base_indisponible", 500);
      // `a_rendre_le` : la base sait déjà que cette place ne vaudra rien — activité supprimée avant d'avoir eu lieu,
      // personne partie ou retirée pendant qu'elle payait. Supprimée APRÈS, l'argent reste, même si Stripe nous le dit
      // tard. Sans `activite_le`, la place est née après la suppression : elle n'a jamais rien valu.
      // `date_passee` : la date a changé pendant qu'elle payait, et c'était déjà trop tard pour venir. Jugé sur l'heure du
      // PAIEMENT : Stripe livre deux fois, ou des jours après, quand la sortie a eu lieu.
      const motif = ctx.status === "cancelled" ? "activite_annulee" : !due ? null
        : !ctx.existe && (due.a_rendre_le || !due.activite_le) ? "activite_supprimee" : due.a_rendre_le ? "depart"
        : ctx.paiement && ctx.paiement.deplacee && geste.le >= debutActivite(ctx.date_at) ? "date_passee" : null;
      if (cleStripe && due && motif && !(await rembourserPlace(base, cleStripe, due, motif))) return refus("stripe_indisponible", 500);
    } else if (geste.genre === "abandonne") {
      ecriture = await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant })
        .eq("id", geste.paiementId).eq("stripe_session_id", geste.session).eq("statut", "en_cours");
    } else if (geste.genre === "remboursement") {
      let q = base.from("event_paiements").select("id").eq("stripe_payment_intent", geste.intention);
      if (geste.compte) q = q.eq("stripe_account_id", geste.compte);
      const { data: connue, error: errC } = await q.maybeSingle();
      if (errC) return refus("base_indisponible", 500);
      let id = connue && connue.id;
      // Stripe ne promet pas l'ordre : remboursée avant que « payé » n'arrive, la place ne connaît pas encore son
      // paiement — et le « payé » en retard la dirait payée pour toujours. La référence que porte le débit la désigne.
      // ⚠️ ELLE NE PROUVE RIEN À ELLE SEULE (contre-revue du 23/12) : l'organisateur la lit dans son tableau de bord ;
      // un débit d'un euro qui la porte, puis remboursé, faisait passer pour rendue une place dont il gardait l'argent.
      // C'est Stripe qui dit si ce paiement est bien celui de NOTRE page.
      if (!id && geste.paiementId && cleStripe) {
        const { data: ligne, error } = await base.from("event_paiements").select("id, stripe_session_id, stripe_account_id")
          .eq("id", geste.paiementId).in("statut", ["en_cours", "abandonne"]).maybeSingle();
        if (error) return refus("base_indisponible", 500);
        if (ligne && ligne.stripe_session_id && ligne.stripe_account_id === geste.compte) {
          const page = await stripe(cleStripe, "GET", "/v1/checkout/sessions/" + encodeURIComponent(ligne.stripe_session_id), null, { compte: ligne.stripe_account_id });
          if (!page.ok) return refus("stripe_indisponible", 500);
          if (page.data.payment_intent === geste.intention) {
            const { error: errI } = await base.from("event_paiements").update({ stripe_payment_intent: geste.intention, maj: maintenant }).eq("id", ligne.id);
            if (errI) return refus("base_indisponible", 500);
            id = ligne.id;
          }
        }
      }
      // Paiements éteints (sans clé), on ne peut rien relire : Stripe renverra.
      if (id && !(cleStripe && await relireRemboursements(base, cleStripe, id))) return refus("stripe_indisponible", 500);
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
  const rembourser = (p: any, motif: string) => rembourserPlace(base, cleStripe, p, motif);
  // `attend` : Stripe a pris la demande, mais le solde de l'organisateur ne la couvre pas encore. L'app le dit.
  const rendu = (r: false | { attend: boolean }) => (r ? json({ ok: true, ...(r.attend ? { attend: true } : {}) }) : refus("stripe_indisponible", 502));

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
      // Remboursée : la fiche le dit, et le retour de Stripe aussi, même quand l'activité n'existe plus. Une place
      // payée qui disparaît sans un mot, c'est un argent qu'on croit perdu.
      let rendue = {};
      if (!ctx.paiement) {
        const { data: r, error } = await base.from("event_paiements").select("rembourse_le, remboursement").eq("event_id", eventId).eq("user_id", uid)
          .eq("statut", "rembourse").order("rembourse_le", { ascending: false }).limit(1).maybeSingle();
        if (error) return refus("base_indisponible", 500);
        if (r) rendue = { rembourseLe: r.rembourse_le, ...(r.remboursement ? { remboursement: r.remboursement } : {}) };
      }
      const rien = { actif, payable: false, ...rendue };
      if (!ctx.existe) return json(rien);
      const centimes = prixEnCentimes(ctx.prix);
      const comptePret = !!(ctx.compte && ctx.compte.pret);
      const payable = centimes !== null && comptePret && paiementOuvert(ctx);
      const reponse: any = { actif, payable, ...rendue };
      if (ctx.organise) {
        reponse.organise = true;
        reponse.comptePret = comptePret;
        if (centimes !== null) reponse.repartition = repartition(centimes);
        return json(reponse);
      }
      // Une place déjà payée se voit toujours (pour se faire rembourser, même désinscrit).
      if ((!ctx.inscrit || !ctx.valide) && ctx.paiement && ctx.paiement.statut === "paye") return json({ ...reponse, ...placePayee(ctx) });
      // Pas inscrit : la même réponse que pour une activité inconnue — une activité PRIVÉE dont on
      // devinerait l'identifiant ne dit ni qu'elle existe ni qu'elle est payante (contre-revue du 21/12).
      if (!ctx.inscrit) return json(rien);
      // Inscrit, pas encore validé : « en ligne ou non », rien d'autre.
      if (!ctx.valide) return json(reponse);
      reponse.centimes = centimes;
      if (ctx.paiement && ctx.paiement.statut === "paye") return json({ ...reponse, peutPayer: false, ...placePayee(ctx) });
      reponse.maPlace = ctx.paiement ? ctx.paiement.statut : null;
      reponse.peutPayer = payable;
      return json(reponse);
    }

    if (!actif) return refus("paiements_inactifs", 503);

    // Tout ce qui suit appelle Stripe : plafonné par compte (`compte` compris, qui relit chez Stripe).
    const ECRITURES = ["compte", "compte_lien", "payer", "rembourser", "rembourser_place", "rembourse_autrement", "rembourser_tous", "recettes"];
    if (!ECRITURES.includes(action)) return refus("action_inconnue", 400);
    const verdict = await verifierPlafondEnBase(base, uid, "paiements", { parMinute: 12, parHeure: 120 });
    // Un motif FERMÉ, comme les autres refus : l'app le traduit (« réessaie dans un instant »). La phrase de
    // `reponsePlafond` n'y était pas un code connu, et l'écran invitait à réessayer tout de suite.
    if (!verdict.ok) return json({ error: "plafond", retry_after_s: verdict.retryAfterS }, 429, { "Retry-After": String(verdict.retryAfterS) });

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
        // ⚠️ AU MÊME PRIX SEULEMENT (2026-12-23, paiements-reel ③) : l'organisation change son prix, la fiche
        // affiche le nouveau, et la page rouverte faisait payer l'ancien — plus cher que ce que la personne a lu.
        const reste = Date.parse(enCours.session_expire_le || "") - Date.now();
        if (enCours.stripe_session_url && reste > 120000 && enCours.stripe_account_id === compte && enCours.montant_centimes === centimes) return json({ url: enCours.stripe_session_url });
        if (enCours.stripe_session_id) {
          const ferme = await fermerPage(cleStripe, enCours.stripe_session_id, enCours.stripe_account_id);
          if (!ferme.ok) {
            const etat = await stripe(cleStripe, "GET", "/v1/checkout/sessions/" + encodeURIComponent(enCours.stripe_session_id), null, { compte: enCours.stripe_account_id });
            if (!etat.ok) return refus("stripe_indisponible", 502);
            if (etat.data.status === "complete") return refus("confirmation_en_cours", 409);
            if (etat.data.status !== "expired") return refus("stripe_indisponible", 502);
          }
        }
        // Abandonnée telle qu'on l'a LUE. Un autre « Payer » a pu avancer entre-temps (sa page vient de s'ouvrir) :
        // l'abandonner alors laisserait sa page payable sur une ligne que le webhook ne reconnaîtrait plus.
        const abandon = base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", enCours.id).eq("statut", "en_cours");
        const { data: laissee, error } = await (enCours.stripe_session_id ? abandon.eq("stripe_session_id", enCours.stripe_session_id) : abandon.is("stripe_session_id", null)).select("id");
        if (error) return refus("base_indisponible", 500);
        if (!laissee.length && (await contexte(uid)).paiement) return refus("confirmation_en_cours", 409);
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
      const { data: ouverte, error: errMaj } = await base.from("event_paiements").update({
        stripe_session_id: session.data.id, stripe_session_url: session.data.url,
        session_expire_le: new Date(Number(session.data.expires_at || params.expires_at) * 1000).toISOString(), maj: maintenant(),
      }).eq("id", paiementId).eq("statut", "en_cours").select("id");
      // Sans l'identifiant de session en base, le webhook ne reconnaîtrait pas ce paiement : on ne rend pas la page.
      // Zéro ligne : pendant que Stripe répondait, un autre « Payer » ou l'annulation de l'activité a pris le relais.
      if (errMaj || !ouverte.length) {
        await fermerPage(cleStripe, session.data.id, compte);
        if (!errMaj) return refus("confirmation_en_cours", 409);
        await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", paiementId).eq("statut", "en_cours");
        return refus("base_indisponible", 500);
      }
      // ⚠️ RELIRE APRÈS AVOIR ÉCRIT (contre-revue du 23/12). Depuis la lecture du début, Stripe a été appelé, parfois
      // plusieurs secondes : l'activité a pu être annulée, le prix changé, la participation retirée. Annulée avant
      // cette relecture, c'est ici qu'on referme la page ; annulée après, `rembourser_tous` voit la page et la ferme.
      const apres = await contexte(uid);
      const motif = !apres.existe || !paiementOuvert(apres) ? "activite_fermee" : !apres.inscrit || !apres.valide ? "participation_requise"
        : prixEnCentimes(apres.prix) !== centimes ? "prix_change" : null;
      if (motif) {
        const ferme = await fermerPage(cleStripe, session.data.id, compte);
        // Page qu'on n'a pas pu fermer : personne n'en a l'adresse. La ligne reste « en cours » jusqu'à sa fin (30 min).
        if (ferme.ok) await base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", paiementId).eq("statut", "en_cours");
        return refus(motif, 409);
      }
      return json({ url: session.data.url });
    }

    // ── rembourser : ma place, selon la règle de la base (24 h avant, activité annulée, date changée) ──
    if (action === "rembourser") {
      const ctx = await contexte(uid);
      if (!ctx.existe) {
        // L'activité a été SUPPRIMÉE. Avant son début, la base a marqué la place : elle se rembourse tout de suite,
        // sans attendre la veille. Après, elle a eu lieu — sans cette marque, qui y était venu se faisait rembourser.
        const { data: orpheline, error } = await base.from("event_paiements").select("id, stripe_payment_intent, stripe_account_id, a_rendre_le, remboursement")
          .eq("event_id", eventId).eq("user_id", uid).eq("statut", "paye").maybeSingle();
        if (error) return refus("base_indisponible", 500);
        if (!orpheline) return refus("activite_introuvable", 404);
        if (orpheline.remboursement === "echoue") return refus("remboursement_echoue", 409);
        if (!orpheline.a_rendre_le) return refus("delai_depasse", 409);
        return rendu(await rembourser(orpheline, "activite_supprimee"));
      }
      const p = ctx.paiement;
      if (!p || p.statut !== "paye") return refus("aucune_place_payee", 409);
      // Vers la même carte fermée, il échouerait encore : c'est à l'organisation de rendre l'argent autrement.
      if (p.remboursement === "echoue") return refus("remboursement_echoue", 409);
      if (!p.remboursable && !p.a_rendre_le) return refus("delai_depasse", 409);
      const r = await rembourser(p, "participant");
      // Remboursée, elle ne vient plus : sa place se libère ici, sans compter sur l'app pour le faire. La base fait le
      // reste (accord, discussion, liste d'attente).
      if (r) await base.from("event_attendees").delete().eq("event_id", eventId).eq("user_id", uid);
      return rendu(r);
    }

    // Ce qui suit est réservé à l'organisation de l'activité. Supprimée, l'argent lui survit : celui qui l'a encaissé lit
    // encore ses paiements, et peut y dire ce qu'il a rendu.
    let ctxOrga = await contexte(uid);
    if (!ctxOrga.existe && ["recettes", "rembourse_autrement"].includes(action)) {
      const { data: encaissees, error } = await base.from("event_paiements").select("id").eq("event_id", eventId).eq("organisateur_id", uid).limit(1);
      if (error) return refus("base_indisponible", 500);
      if (encaissees.length) ctxOrga = { existe: true, organise: true, compte: await monCompte() };
    }
    if (!ctxOrga.existe) return refus("activite_introuvable", 404);
    if (!ctxOrga.organise) return refus("reserve_organisation", 403);

    if (action === "rembourser_place") {
      const cible = corps.userId;
      if (!idValide(cible)) return refus("personne_invalide", 400);
      const ctx = await contexte(cible);
      const p = ctx.paiement;
      if (!p || p.statut !== "paye") return refus("aucune_place_payee", 409);
      return rendu(await rembourser(p, "organisation"));
    }

    // L'alerte s'éteint ici et au pilotage ; la personne le lit dans sa cloche (`trg_paiements_avis`).
    if (action === "rembourse_autrement") {
      if (!idValide(corps.userId)) return refus("personne_invalide", 400);
      const { data: notees, error } = await base.from("event_paiements")
        .update({ statut: "rembourse", rembourse_le: maintenant(), remboursement: "autrement", remboursement_le: maintenant(), maj: maintenant() })
        .eq("event_id", eventId).eq("user_id", corps.userId).eq("remboursement", "echoue").select("id");
      if (error) return refus("base_indisponible", 500);
      return notees.length ? json({ ok: true }) : refus("aucune_place_payee", 409);
    }

    if (action === "rembourser_tous") {
      // Une page de paiement encore ouverte (30 minutes) pourrait être payée APRÈS l'annulation : on la ferme
      // chez Stripe d'abord. Celle qu'on n'a pas fermée (elle vient d'être payée, Stripe ne répond pas, ou il y en
      // a plus que le lot) ne coûte rien à personne : payée, le webhook voit l'activité annulée et rend l'argent.
      const { data: ouvertes } = await base.from("event_paiements")
        .select("id, stripe_session_id, stripe_account_id").eq("event_id", eventId).eq("statut", "en_cours").limit(LOT_REMBOURSEMENT);
      for (const o of ouvertes || []) {
        if (o.stripe_session_id) {
          if (!(await fermerPage(cleStripe, o.stripe_session_id, o.stripe_account_id)).ok) continue;
        }
        // Sans page connue, l'abandonner arrête le « Payer » qui attend encore Stripe : il fermera sa page. Si elle
        // vient de s'ouvrir, on n'y touche pas : ce « Payer » relit l'activité, la voit annulée, et referme lui-même.
        const abandon = base.from("event_paiements").update({ statut: "abandonne", maj: maintenant() }).eq("id", o.id).eq("statut", "en_cours");
        await (o.stripe_session_id ? abandon : abandon.is("stripe_session_id", null));
      }
      // ⚠️ L'ACTIVITÉ A EU LIEU (2026-12-23). L'app appelle aussi ce geste avant de SUPPRIMER : ranger une sortie passée
      // remboursait tous ceux qui y étaient venus. Commencée et pas annulée, elle garde ses places (pour rendre
      // l'argent quand même : l'annuler, ou « Paiements »). Mais avancée à la dernière minute, elle attend : des gens
      // peuvent encore demander leur remboursement, et la base les rembourserait TOUS si on la supprimait maintenant.
      if (ctxOrga.status !== "cancelled" && debutActivite(ctxOrga.date_at) <= Date.now()) {
        const { data: ouverts, error: errR } = await base.from("event_paiements").select("recours_jusqu_au").eq("event_id", eventId).eq("statut", "paye")
          .gt("recours_jusqu_au", maintenant()).order("recours_jusqu_au", { ascending: false }).limit(1);
        if (errR) return refus("base_indisponible", 500);
        if (ouverts.length) return json({ error: "recours_ouvert", jusqua: ouverts[0].recours_jusqu_au }, 409);
        return json({ ok: true, rembourses: 0, echecs: 0, reste: false });
      }
      const { data: places, error } = await base.from("event_paiements")
        .select("id, stripe_payment_intent, stripe_account_id").eq("event_id", eventId).eq("statut", "paye").order("paye_le").limit(LOT_REMBOURSEMENT + 1);
      if (error) return refus("base_indisponible", 500);
      let rembourses = 0, echecs = 0, attendent = 0;
      for (const p of (places || []).slice(0, LOT_REMBOURSEMENT)) {
        const r = await rembourser(p, "annulation");
        if (r) rembourses++; else echecs++;
        if (r && r.attend) attendent++;
      }
      return json({ ok: echecs === 0, rembourses, echecs, ...(attendent ? { attendent } : {}), reste: (places || []).length > LOT_REMBOURSEMENT });
    }

    // recettes : qui a payé (noms lus dans les profils), et les totaux.
    const { data: lignes, error: errL } = await base.from("event_paiements")
      .select("user_id, statut, montant_centimes, commission_centimes, paye_le, rembourse_le, a_rendre_le, remboursement")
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
      places: (lignes || []).map((l: any) => ({ userId: l.user_id, nom: noms[l.user_id] || null, statut: l.statut, centimes: l.montant_centimes, payeLe: l.paye_le,
        aRendre: l.statut === "paye" && !!l.a_rendre_le, remboursement: l.remboursement })),
      total: payees.reduce((s: number, l: any) => s + l.montant_centimes, 0),
      commission: payees.reduce((s: number, l: any) => s + l.commission_centimes, 0),
    });
  } catch {
    return refus("base_indisponible", 500);
  }
});
