// ═══════════════════════════════════════════════════════════════════════════
// POSER LA CLÉ APPLE DU SERVEUR (2026-12-22) — depuis le POSTE de Benjamin, jamais ailleurs.
//
// Range dans les secrets des Edge Functions la clé `.p8` qui envoie les notifications aux iPhone et
// coupe le lien Apple à la suppression d'un compte (`_shared/apple-serveur.js`).
//   node scripts/poser-cle-apple.mjs [chemin de AuthKey_XXXXXXXXXX.p8]
// Sans chemin : le fichier AuthKey_*.p8 des Téléchargements, s'il n'y en a qu'UN (il y a aussi la clé
// d'envoi à App Store Connect : au moindre doute, le script s'arrête et demande lequel).
//
// La clé est lue sur le disque, ÉPROUVÉE auprès d'Apple (un envoi vers un appareil fictif : Apple répond
// « BadDeviceToken » si la clé est bonne, « InvalidProviderToken » sinon ; rien n'est affiché chez
// personne ; puis un code de connexion bidon : « invalid_grant » si « Sign in with Apple » est bien activé
// sur la clé, « invalid_client » sinon), puis envoyée à Supabase. Elle n'est ni imprimée, ni copiée, ni mise dans le dépôt.
// Jeton : celui de `supabase login` (~/.supabase/access-token), comme appliquer-migration.mjs.
// ═══════════════════════════════════════════════════════════════════════════
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import http2 from "node:http2";
import { pathToFileURL } from "node:url";
import { APP_IPHONE, configApple, signerApple } from "../supabase/functions/_shared/apple-serveur.js";

const PROJET = "njkiyoklssvefstljemx";
const EQUIPE = "XDF2VYQPF9";   // identifiant d'équipe : public (il est dans apple-app-site-association)
const RE_NOM = /^AuthKey_([A-Z0-9]{10})(?: ?\(\d+\))?\.p8$/;

/** Le seul fichier de clé possible, ou une erreur qui dit quoi faire. */
export function choisirCle(noms) {
  const cles = noms.map((n) => ({ nom: n, id: (RE_NOM.exec(n) || [])[1] })).filter((c) => c.id);
  const ids = [...new Set(cles.map((c) => c.id))];
  if (!ids.length) throw new Error("aucun fichier AuthKey_….p8 trouvé dans tes Téléchargements.");
  if (ids.length > 1) throw new Error("plusieurs clés dans tes Téléchargements (" + ids.join(", ") + ") : relance en donnant le fichier de la nouvelle.");
  return cles[0];
}

/** Ce que dit la réponse d'Apple : la clé est-elle acceptée pour les notifications de l'app ? */
export function verdictApple(statut, motif) {
  if (statut === 400 && motif === "BadDeviceToken") return { ok: true };
  if (motif === "InvalidProviderToken") return { ok: false, dire: "Apple refuse cette clé. Vérifie que « Apple Push Notifications service (APNs) » est coché dessus, et que ce n'est pas la clé d'App Store Connect." };
  return { ok: false, dire: "réponse inattendue d'Apple (" + statut + " " + String(motif || "").replace(/[^\w]/g, "") + ") : réessaie dans quelques minutes." };
}

/** Même question pour « Sign in with Apple » : sans lui, le lien Apple ne se couperait jamais, en silence. */
export function verdictConnexion(erreur) {
  if (erreur === "invalid_grant") return { ok: true };
  if (erreur === "invalid_client") return { ok: false, dire: "cette clé n'a pas « Sign in with Apple ». Modifie-la chez Apple (Keys › ta clé › Edit), coche-le avec PASSIO, puis relance." };
  return { ok: false, dire: "réponse inattendue d'Apple pour la connexion (" + String(erreur || "").replace(/[^\w]/g, "") + ") : réessaie dans quelques minutes." };
}

async function eprouverConnexion(secret) {
  const r = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ client_id: APP_IPHONE, client_secret: secret, grant_type: "authorization_code", code: "essai-de-la-cle" }).toString(),
  });
  try { return (await r.json()).error; } catch { return "http" + r.status; }
}

function eprouver(jeton) {
  return new Promise((ok, ko) => {
    const c = http2.connect("https://api.push.apple.com");
    c.setTimeout(15000, () => { c.destroy(); ko(new Error("Apple ne répond pas.")); });
    c.on("error", ko);
    const r = c.request({ ":method": "POST", ":path": "/3/device/" + "0".repeat(64), authorization: "bearer " + jeton, "apns-topic": APP_IPHONE, "apns-push-type": "alert" });
    let statut = 0, texte = "";
    r.on("response", (h) => { statut = h[":status"]; });
    r.setEncoding("utf8");
    r.on("data", (d) => { texte += d; });
    r.on("end", () => { c.close(); let motif = ""; try { motif = JSON.parse(texte).reason; } catch { /* sans corps */ } ok({ statut, motif }); });
    r.on("error", ko);
    r.end(JSON.stringify({ aps: { alert: "essai de la clé" } }));
  });
}

async function principal() {
  if (process.env.GITHUB_ACTIONS) throw new Error("jamais depuis la CI : ce script s'exécute sur le poste.");
  const dossier = join(homedir(), "Downloads");
  const donne = process.argv[2];
  const cle = donne ? { chemin: donne, id: (RE_NOM.exec(basename(donne)) || [])[1] } : (() => { const c = choisirCle(existsSync(dossier) ? readdirSync(dossier) : []); return { chemin: join(dossier, c.nom), id: c.id }; })();
  if (!cle.id) throw new Error("le fichier doit garder son nom d'origine, AuthKey_XXXXXXXXXX.p8.");
  const secrets = { APPLE_SERVEUR_CLE: readFileSync(cle.chemin, "utf8"), APPLE_SERVEUR_CLE_ID: cle.id, APPLE_SERVEUR_EQUIPE: EQUIPE };
  const config = configApple((n) => secrets[n]);
  if (!config) throw new Error("ce fichier n'est pas une clé Apple lisible.");
  console.log("Clé " + cle.id + " : essai auprès d'Apple…");
  const { statut, motif } = await eprouver(await signerApple(config, { iss: EQUIPE, iat: Math.floor(Date.now() / 1000) }));
  const v = verdictApple(statut, motif);
  if (!v.ok) throw new Error(v.dire);
  const t = Math.floor(Date.now() / 1000);
  const vc = verdictConnexion(await eprouverConnexion(await signerApple(config, { iss: EQUIPE, iat: t, exp: t + 300, aud: "https://appleid.apple.com", sub: APP_IPHONE })));
  if (!vc.ok) throw new Error(vc.dire);
  console.log("Apple accepte la clé, pour les notifications et pour la connexion.");
  const fJeton = join(homedir(), ".supabase", "access-token");
  const jeton = (process.env.SUPABASE_ACCESS_TOKEN || (existsSync(fJeton) ? readFileSync(fJeton, "utf8") : "")).trim();
  if (!jeton) throw new Error("aucun jeton Supabase sur ce poste (supabase login).");
  const r = await fetch("https://api.supabase.com/v1/projects/" + PROJET + "/secrets", {
    method: "POST", headers: { Authorization: "Bearer " + jeton, "Content-Type": "application/json" },
    body: JSON.stringify(Object.entries(secrets).map(([name, value]) => ({ name, value }))),
  });
  // Le corps d'un refus n'est pas imprimé : il pourrait répéter ce qu'on a envoyé.
  if (!r.ok) throw new Error("Supabase refuse (" + r.status + ")" + (r.status === 401 ? " : le jeton du poste a expiré (supabase login)." : "."));
  console.log("OK : clé rangée chez Supabase. Garde le fichier .p8 en lieu sûr (Apple ne le redonne pas), hors des Téléchargements.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  principal().catch((e) => { console.error("ARRÊT : " + e.message); process.exit(1); });
}
