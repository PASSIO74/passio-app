// Une sonde = un seul jeton de compte, un hôte fixe, aucun texte distant publié.
import { pathToFileURL } from "node:url";
// Le droit d'ÉCRIRE, éprouvé par la seule écriture qui ne change rien (2026-12-24) : reposer sur le [TABLEAU]
// de la veille (issue nº 504) le label `tableau` qu'il porte déjà. `GET /user` répond 200 à un jeton privé de
// toute permission de dépôt : le 2026-11-23, la chaîne est tombée ainsi, jeton « ok » (SENTINELLE_AUTONOME nº 14).
// C'est exactement le geste refusé ce jour-là (poser un label), donc la permission Issues — et elle seule.
export const TEMOIN_ECRITURE = Object.freeze({ url: "https://api.github.com/repos/PASSIO74/passio-app/issues/504/labels", corps: '{"labels":["tableau"]}' });
async function sonderEcriture(jeton, requete) {
  try {
    const r = await requete(TEMOIN_ECRITURE.url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000), body: TEMOIN_ECRITURE.corps,
      headers: { Authorization: "Bearer " + jeton, Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "passio-veille" } });
    // Un 403 de débit (quota épuisé, limite secondaire) n'est pas un droit retiré : non lu.
    if (r.status === 403 && (r.headers.get("retry-after") || r.headers.get("x-ratelimit-remaining") === "0")) return 0;
    return Number.isInteger(r.status) && r.status >= 100 && r.status <= 599 ? r.status : 0;
  } catch { return 0; }
}
export async function sonderJeton(service, env, requete = fetch, maintenant = Date.now()) {
  const cibles = {
    github: ["https://api.github.com/user", "SENTINELLE_TOKEN"],
    supabase: ["https://api.supabase.com/v1/projects", "SUPABASE_ACCESS_TOKEN"],
    netlify: ["https://api.netlify.com/api/v1/user", "NETLIFY_AUTH_TOKEN"],
  };
  if (!Object.hasOwn(cibles, service)) throw new Error("Sonde inconnue");
  const [url, nom] = cibles[service];
  if (!env[nom]) return service === "github" ? { statut: 0, joursRestants: null } : { statut: 0 };
  try {
    const r = await requete(url, { redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + env[nom], Accept: "application/json", "User-Agent": "passio-veille" } });
    const statut = Number.isInteger(r.status) && r.status >= 100 && r.status <= 599 ? r.status : 0;
    if (service !== "github") return { statut };
    const expire = Date.parse(r.headers.get("github-authentication-token-expiration") || "");
    const mesure = { statut, joursRestants: Number.isFinite(expire) ? Math.floor((expire - maintenant) / 86400000) : null };
    return statut === 200 ? { ...mesure, ecriture: await sonderEcriture(env[nom], requete) } : mesure;
  } catch { return service === "github" ? { statut: 0, joursRestants: null } : { statut: 0 }; }
}
export function lireJetonsCI(texte) {
  const objet = JSON.parse(texte);
  const out = {};
  for (const service of ["github", "supabase", "netlify"]) {
    const m = objet?.[service];
    if (!m || !Number.isInteger(m.statut) || m.statut < 0 || m.statut > 599) throw new Error("Sonde CI absente ou invalide");
    out[service] = { statut: m.statut };
    if (service === "github") {
      const j = m.joursRestants;
      if (j != null && (!Number.isSafeInteger(j) || Math.abs(j) > 36500)) throw new Error("Expiration CI invalide");
      out.github.joursRestants = j ?? null;
      if (m.ecriture !== undefined) {
        if (!Number.isInteger(m.ecriture) || m.ecriture < 0 || m.ecriture > 599) throw new Error("Droit d'écriture CI invalide");
        out.github.ecriture = m.ecriture;
      }
    }
  }
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  sonderJeton(process.argv[2] === "hebergement" ? "netlify" : process.argv[2], process.env).then(r => console.log(JSON.stringify(r)))
    .catch(() => { console.error("Sonde CI refusée"); process.exitCode = 2; });
}
