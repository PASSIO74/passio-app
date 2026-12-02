// Edge Function PASSIO — ask-ai
// Assistant IA de l'app (onglet « Assistant IA » de l'Explorer). Reçoit une
// question de l'utilisateur, interroge l'API Claude d'Anthropic avec un prompt
// système propre à PASSIO, et renvoie une réponse courte en français.
//
// Le CLIENT (app-07, sendAIQuery) appelle cette fonction EN PRIORITÉ puis
// retombe sur le moteur local (base de connaissances) si elle échoue ou n'est
// pas déployée → aucune régression tant que le secret n'est pas posé.
//
// Secret requis :
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
// Déploiement :
//   supabase functions deploy ask-ai
//
// Coût maîtrisé : modèle Haiku (rapide + bon marché), max_tokens borné, et
// PLAFOND PAR COMPTE EN BASE (_shared/plafond.js). ⚠️ L'ancien commentaire promettait
// un « rate-limit léger (table optionnelle ai_usage, sinon ignoré) » : la table
// n'a jamais existé et rien ne comptait — un compte confirmé pouvait facturer
// l'API en boucle. Une garde décrite mais absente est pire qu'un trou.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { verifierPlafondEnBase, reponsePlafond } from "../_shared/plafond.js";
import { REVISION } from "../_shared/revision.js";

// 8 questions par minute, 60 par heure et par compte : large pour un humain
// (une question toutes les 7 s), fermé pour une boucle.
const PLAFOND = { parMinute: 8, parHeure: 60 };
// Pour tout le service : une somme de comptes ne dépasse pas ceci (≈ 35 $/jour au pire).
const PLAFOND_GLOBAL = { parMinute: 30, parHeure: 300 };

const corsHeaders = {
  // La révision servie, sur toute réponse (dossier de livraison §6) — lisible par le client et par curl.
  "X-Passio-Revision": REVISION,
  "Access-Control-Expose-Headers": "X-Passio-Revision",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Haiku 5.5 (2026-12-02) : dix fois moins cher que Haiku 4.5 (0,10 $ / 0,50 $
// le million de jetons) et meilleur. Sa réflexion est TOUJOURS active et compte
// dans max_tokens : effort « low » (assistant grand public) et une marge de
// jetons, sinon la réponse visible se fait tronquer par la réflexion.
// Passer à "claude-sonnet-5-5" pour des réponses plus fouillées.
const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 1024;
const EFFORT = "low";

const SYSTEM_PROMPT = [
  "Tu es l'assistant de PASSIO, le réseau social des passions (photographie,",
  "musique, cuisine, voyage, sport, jeux…). Tu aides les membres à progresser",
  "dans leurs passions, découvrir du contenu, organiser des rencontres (events",
  "IRL) et utiliser l'app.",
  "Règles de réponse :",
  "- Réponds en français, ton chaleureux et concret, tutoiement.",
  "- Sois BREF : 2 à 5 phrases ou une courte liste à puces. Pas de blabla.",
  "- Donne des conseils actionnables (matériel, ressources, premiers pas).",
  "- Si la question sort du cadre des passions/loisirs/app, recentre gentiment.",
  "- N'invente pas de fonctionnalités PASSIO que tu ne connais pas ; en cas de",
  "  doute sur l'app, propose d'explorer l'onglet correspondant (Fil, IRL, CDV).",
  "- Jamais de contenu dangereux, illégal, médical/juridique engageant.",
].join(" ");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // 1. Authentifier l'appelant (réservé aux comptes réels → anti-abus/coût).
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Non authentifié" }, 401);

  // 1 bis. Plafond par compte — AVANT de lire le corps et AVANT d'appeler
  // Anthropic : un appel refusé ne coûte rien. Le compte vit en base
  // (analytics_events, écrite en service_role), pas dans l'isolat.
  // Aucun écran n'appelle cette fonction aujourd'hui (audit 2026-11-06) : éteinte par défaut,
  // elle ne reste pas une dépense ouverte à tout compte. ASK_AI_ACTIF=1 pour la rallumer.
  if (Deno.env.get("ASK_AI_ACTIF") !== "1") return json({ error: "Assistant indisponible" }, 503);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const verdict = await verifierPlafondEnBase(admin, userData.user.id, "ask-ai", PLAFOND);
  if (!verdict.ok) return reponsePlafond(verdict, corsHeaders);
  const global = await verifierPlafondEnBase(admin, "systeme:ask-ai", "ask-ai-global", PLAFOND_GLOBAL);
  if (!global.ok) return reponsePlafond(global, corsHeaders);

  // 2. Lire la question.
  let body: { query?: string };
  try { body = await req.json(); } catch { return json({ error: "Body invalide" }, 400); }
  const query = (body.query || "").toString().trim().slice(0, 800);
  if (!query) return json({ error: "query requise" }, 400);

  // 3. Clé API Anthropic (secret Edge Function).
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "IA non configurée (ANTHROPIC_API_KEY absent)" }, 503);

  // 4. Appel Claude (Messages API).
  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      // Une question abandonnée par le client ne reste pas facturée sans fin.
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(15_000)]),
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT },
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: query }],
      }),
    });
    if (!resp.ok) {
      // Audit B (2026-11-02) : le corps d'erreur du fournisseur reste CÔTÉ
      // SERVEUR (journal de la fonction). Il portait des identifiants de
      // requête et des libellés internes, renvoyés à tout compte connecté ; le
      // client n'en lit rien (il retombe sur le moteur local).
      const errText = await resp.text().catch(() => "");
      console.error("ask-ai : Anthropic " + resp.status + " — " + errText.slice(0, 300));
      return json({ error: "Appel IA indisponible (" + resp.status + ")" }, 502);
    }
    const data = await resp.json();
    // Un refus de sécurité est un HTTP 200 sans texte : il se journalise côté
    // serveur (catégorie seulement) et le client retombe sur le moteur local.
    if (data?.stop_reason === "refusal") {
      console.error("ask-ai : refus du modèle — " + String(data?.stop_details?.category ?? "sans catégorie"));
      return json({ error: "Réponse vide" }, 502);
    }
    const text = Array.isArray(data?.content)
      ? data.content.filter((b: { type?: string }) => b.type === "text").map((b: { text?: string }) => b.text || "").join("\n").trim()
      : "";
    if (!text) return json({ error: "Réponse vide" }, 502);
    return json({ text, model: MODEL });
  } catch (e) {
    console.error("ask-ai : appel échoué — " + String(e).slice(0, 200));
    return json({ error: "Appel IA indisponible" }, 502);
  }
});

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, "content-type": "application/json" },
  });
}
