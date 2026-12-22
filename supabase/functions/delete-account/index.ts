// Edge Function PASSIO — delete-account
// Supprime DÉFINITIVEMENT le compte auth de l'utilisateur appelant (auth.users),
// après une purge VÉRIFIÉE de ses données sous barrière (purge-compte.js).
// Le client ne peut pas le faire lui-même : auth.admin exige la clé service_role,
// qui ne doit JAMAIS être embarquée dans l'app. Voir docs/EDGE_FUNCTION_DELETE_ACCOUNT.md.
//
// Appel côté app : supa.functions.invoke("delete-account") avec la session active
// (le JWT de l'utilisateur part dans le header Authorization).
//
// ⚠️ LE CONTRAT DE RÉPONSE VIT DANS `_shared/suppression-compte.js` (ASTRA-42,
// cinquième contre-revue, 2026-09-15), testé par Node avec un faux client :
// `ok: true` n'est rendu qu'une fois le compte Auth supprimé après une purge
// vérifiée sous barrière ; sans infrastructure (migration non appliquée) la
// réponse est 503 `infrastructure_absente` et RIEN n'est purgé. La v1 purgeait
// « en le disant » et ce fichier jetait la note : HTTP 200 `ok:true`.
// Ici : authentifier, construire le client de service, déléguer.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import { traiterSuppression } from "../_shared/suppression-compte.js";
import { connexionRecente, REPONSE_REAUTH } from "../_shared/connexion-recente.js";
import { REVISION } from "../_shared/revision.js";
import { revoquerApple } from "../_shared/apple-serveur.js";

const corsHeaders = {
  // La révision servie, sur toute réponse (dossier de livraison §6) — lisible par le client et par curl.
  "X-Passio-Revision": REVISION,
  "Access-Control-Expose-Headers": "X-Passio-Revision",
  "Access-Control-Allow-Origin": "*", // la sécurité repose sur le JWT, pas sur l'origine
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  // 1. Identifier l'appelant via son propre JWT — on ne supprime QUE lui.
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json({ error: "Non authentifié" }, 401);
  }
  const uid = userData.user.id;

  // Geste sans retour : il exige une authentification de moins de 15 minutes (audit 2026-11-06).
  if (!connexionRecente(authHeader, 15 * 60)) return json(REPONSE_REAUTH, 403);

  // 2. Client admin (service_role) — injecté automatiquement par Supabase.
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // 2 bis. Compte relié à Apple : le code à usage unique obtenu par l'app iPhone sert à couper le
  // lien chez Apple, AVANT que l'identité disparaisse avec le compte. Un échec est journalisé (un
  // code fermé, jamais le code d'Apple) et ne bloque pas la suppression : c'est un droit.
  let appleCode: unknown = null;
  try { appleCode = ((await req.json()) as { appleCode?: unknown } | null)?.appleCode ?? null; } catch { /* corps vide : les autres clients */ }
  const lienApple = await revoquerApple({ user: userData.user, code: appleCode });
  if (lienApple !== "sans_objet") console.log("suppression : lien Apple " + lienApple);

  // 3. Purge vérifiée sous barrière → suppression Auth → rétention du marqueur.
  const { status, body } = await traiterSuppression(admin, uid);
  return json(body, status);
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
