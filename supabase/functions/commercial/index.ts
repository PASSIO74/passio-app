// ═══════════════════════════════════════════════════════════════════════════
// COMMERCIAL — la direction commerciale autonome (2026-12-13)
//
// Séparée de l'application : ses propres tables (commercial_*), ses fonctions
// SQL réservées au service_role, aucun appel vers les fonctions de l'app.
// Quatre portes, chacune avec sa preuve :
//
// ① PASSAGE — POST { action: "passage" } + en-tête x-passio-veille (secret de
//    veille partagé avec pg_cron, Vault). Toutes les 15 min : santé, puis envoi
//    si et seulement si tout est prêt (_shared/commercial.js → passage).
// ② INGESTION — POST { action: "ingerer", lot: [...] } + en-tête x-passio-commercial
//    (jeton dont seule l'empreinte SHA-256 est en base). Les tâches planifiées de
//    recherche y déposent les prospects qualifiés ; elle ne peut RIEN envoyer.
// ③ PUBLIC — GET ?desinscription=<id>&s=<signature> (lien de chaque e-mail,
//    et POST « One-Click » des messageries) ; POST ?webhook=<jeton> (événements
//    du fournisseur : délivré, ouvert, rebond, plainte, désinscription).
// ④ PILOTE — JWT du compte de l'éditeur (`autorise`, comme le pilotage) :
//    { action: "etat" } et { action: "regler", ... } (interrupteur, arrêt
//    d'urgence, pause d'un agent, liens officiels).
// ═══════════════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { autorise, egaliteConstante, passage, verifierSignature, sha256Hex, lireEvenements } from "../_shared/commercial.js";
import { REVISION } from "../_shared/revision.js";
import { aalDuJeton } from "../_shared/niveau-authentification.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "X-Passio-Revision": REVISION,
};
const CHAMPS_REGLABLES = ["envois_actifs", "arret_urgence", "quota_max_jour", "expediteur_email", "reponse_a", "lien_linkedin", "lien_video", "piece_jointe_url", "lien_dossier_investisseur", "agent", "actif"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const url = new URL(req.url);
  const env = (n: string) => Deno.env.get(n);
  const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!);
  const secret = env("PILOTAGE_VEILLE_SECRET") || "";

  // ③ Désinscription : GET (lien du message) ou POST One-Click (RFC 8058, messageries).
  // Supabase sert le HTML des fonctions en text/plain : la réponse lisible est une page
  // statique de l'app (presentation/desinscription.html), vers laquelle on renvoie.
  const desabo = url.searchParams.get("desinscription");
  if (desabo) {
    const signature = url.searchParams.get("s") || "";
    const organisation = url.searchParams.get("organisation") === "1";
    const unClic = req.method === "POST";
    if (!(await verifierSignature(secret, desabo, signature))) return unClic ? json({ error: "Lien invalide" }, 400) : renvoi("invalide", desabo, signature);
    const { error } = await admin.rpc("commercial_opposer", { p_prospect: desabo, p_domaine: organisation, p_motif: unClic ? "desinscription_un_clic" : "desinscription" });
    if (error) return unClic ? json({ error: "Réessayer" }, 503) : renvoi("erreur", desabo, signature);
    return unClic ? json({ ok: true }) : renvoi(organisation ? "organisation" : "ok", desabo, signature);
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // ③ Webhook du fournisseur.
  const cleWebhook = url.searchParams.get("webhook");
  if (cleWebhook !== null) {
    const { data: rg } = await admin.from("commercial_reglages").select("jeton_webhook_sha256").eq("id", true).single();
    if (!rg || !egaliteConstante(await sha256Hex(cleWebhook), rg.jeton_webhook_sha256)) return json({ error: "Non authentifié" }, 401);
    let corps: unknown = null;
    try { corps = await req.json(); } catch { return json({ error: "Corps illisible" }, 400); }
    let traites = 0;
    for (const ev of lireEvenements(corps).slice(0, 200)) {
      const { data } = await admin.rpc("commercial_evenement", { p_message_id: ev.messageId, p_type: ev.type });
      if (data) traites++;
    }
    return json({ ok: true, traites });
  }

  let corps: Record<string, unknown> = {};
  try { corps = await req.json(); } catch { /* corps vide */ }
  const action = String(corps.action || "etat");

  // ① Passage planifié.
  if (action === "passage") {
    const presente = req.headers.get("x-passio-veille") || "";
    if (!secret || !egaliteConstante(presente, secret)) return json({ error: "Non authentifié" }, 401);
    const bilan = await passage({
      rpc: (nom: string, args: Record<string, unknown>) => admin.rpc(nom, args),
      fetch: (u: string, init?: RequestInit) => fetch(u, { ...init, signal: AbortSignal.timeout(20_000) }),
      env, maintenant: new Date(), base: env("SUPABASE_URL")!, secret,
    });
    return json({ ok: true, bilan });
  }

  // ② Ingestion par la recherche.
  if (action === "ingerer") {
    const jeton = req.headers.get("x-passio-commercial") || "";
    const { data: rg } = await admin.from("commercial_reglages").select("jeton_ingestion_sha256").eq("id", true).single();
    if (!jeton || !rg || !egaliteConstante(await sha256Hex(jeton), rg.jeton_ingestion_sha256)) return json({ error: "Non authentifié" }, 401);
    const agent = String(corps.agent || "communautes");
    if (corps.battement && typeof corps.battement === "string") {
      await admin.rpc("commercial_battement", { p_agent: agent, p_etat: corps.battement, p_compteur: Number(corps.decouverts) || 0 });
    }
    if (corps.note && typeof corps.note === "string") {
      await admin.rpc("commercial_noter", { p_agent: agent, p_niveau: corps.niveau === "incident" ? "incident" : corps.niveau === "alerte" ? "alerte" : "info", p_message: corps.note, p_details: {} });
    }
    if (!Array.isArray(corps.lot)) return json({ ok: true, ajoutes: 0 });
    if (corps.lot.length > 200) return json({ error: "Lot trop grand (200 max)" }, 413);
    const { data, error } = await admin.rpc("commercial_ingerer", { p_lot: corps.lot, p_agent: agent });
    if (error) return json({ error: "Ingestion impossible : " + error.message }, 500);
    return json({ ok: true, ...data });
  }

  // ④ Pilote.
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(env("SUPABASE_URL")!, env("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Non authentifié" }, 401);
  if (!autorise(userData.user, env("PILOTAGE_EMAILS") || "")) return json({ error: "Réservé au compte de l'éditeur." }, 403);
  // Même seuil que la fonction pilotage : le niveau ne se lit qu'après authentification.
  if (env("PILOTAGE_EXIGER_AAL2") === "1" && aalDuJeton(authHeader) !== "aal2") return json({ error: "Second facteur requis." }, 403);

  if (action === "etat") {
    const { data, error } = await admin.rpc("commercial_etat", {});
    if (error) return json({ error: "Lecture impossible : " + error.message, installe: false }, 503);
    const fournisseur = env("COMMERCIAL_BREVO_API_KEY") ? "brevo" : env("COMMERCIAL_RESEND_API_KEY") ? "resend" : null;
    return json({ ...data, fournisseur });
  }
  if (action === "regler") {
    const p: Record<string, unknown> = {};
    for (const k of CHAMPS_REGLABLES) if (k in corps) p[k] = corps[k];
    for (const k of ["lien_linkedin", "lien_video", "piece_jointe_url", "lien_dossier_investisseur"]) {
      if (typeof p[k] === "string" && p[k] && !/^https:\/\/[^\s"'<>]+$/.test(p[k] as string)) return json({ error: `${k} : une adresse https:// est attendue` }, 400);
    }
    const { data, error } = await admin.rpc("commercial_regler", { p });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, reglages: data });
  }
  return json({ error: "Action inconnue" }, 400);
});

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, "content-type": "application/json" } });
}

function renvoi(etat: string, id: string, signature: string): Response {
  const base = (Deno.env.get("COMMERCIAL_SITE") || "https://passio-app.netlify.app").replace(/\/$/, "");
  const fn = `${Deno.env.get("SUPABASE_URL")}/functions/v1/commercial`;
  const suite = etat === "ok" ? `&organisation=${encodeURIComponent(`${fn}?desinscription=${encodeURIComponent(id)}&s=${encodeURIComponent(signature)}&organisation=1`)}` : "";
  return new Response(null, { status: 302, headers: { ...corsHeaders, Location: `${base}/presentation/desinscription.html?etat=${etat}${suite}` } });
}
