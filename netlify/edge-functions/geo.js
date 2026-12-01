// ═══════════════════════════════════════════════════════════════════════════
// PASSIO · VILLE APPROXIMATIVE DE LA CONNEXION — Netlify Edge Function, sur /geo
//
// Pourquoi (2026-12-01, demande de Benjamin : « je veux avoir la ville de chaque
// connecté »). La télémétrie part directement chez Supabase : elle ne connaît pas
// l'adresse IP, et n'a pas à la connaître. Netlify, lui, déduit de la connexion
// une VILLE, une région et un pays (`context.geo`). Cette fonction ne rend QUE
// ça ; l'adresse IP n'est ni lue, ni renvoyée, ni écrite nulle part.
//
// Le client (`js/telemetry.js`, `lieuConnexion`) l'appelle une fois par session,
// et seulement si la mesure d'usage est active, en production. Le pilotage
// affiche la ville à côté de chaque appareil des « Ouvertures aujourd'hui ».
//
// RÈGLES :
// ① POST seulement : un POST ne passe ni par le service worker (sw.js ne garde
//    que les GET), ni par aucun cache. Autre méthode : 405.
// ② La réponse est `no-store` : une ville mise en cache serait servie à d'autres.
// ③ Chaque champ est une chaîne bornée, ou null — jamais un objet de Netlify
//    recopié tel quel (il porte la latitude et la longitude : on ne les veut pas).
// ④ Sur TOUTE réponse : CSP `sandbox`, `nosniff`, `DENY` (le bloc [[headers]]
//    de netlify.toml ne s'applique pas aux réponses d'une Edge Function).
// ═══════════════════════════════════════════════════════════════════════════

export function borner(v, max = 60) {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);
  return s || null;
}

export function lieuDepuisGeo(geo) {
  const g = geo && typeof geo === "object" ? geo : {};
  const pays = g.country && typeof g.country === "object" ? g.country : {};
  const region = g.subdivision && typeof g.subdivision === "object" ? g.subdivision : {};
  const code = borner(pays.code, 2);
  return {
    ville: borner(g.city),
    region: borner(region.name),
    pays: code && /^[A-Z]{2}$/.test(code) ? code : null,
  };
}

function enTetes() {
  return new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
}

export default (req, context) => {
  if (req.method !== "POST") {
    const h = enTetes(); h.set("Allow", "POST");
    return new Response(JSON.stringify({ error: "POST seulement" }), { status: 405, headers: h });
  }
  return new Response(JSON.stringify(lieuDepuisGeo(context && context.geo)), { status: 200, headers: enTetes() });
};

export const config = {
  path: "/geo",
  onError: "bypass",
};
