// ═════════════════════════════════════════════════
// PASSIO · APPLE CÔTÉ SERVEUR (2026-12-22) — application iPhone
//
// Deux gestes, une seule clé `.p8` du compte développeur (services « Apple Push
// Notifications » et « Sign in with Apple » cochés ensemble) :
//   · `envoyerApns`   : une notification vers UN appareil (jeton APNs) ;
//   · `revoquerApple` : à la suppression du compte, couper le lien « Se connecter avec Apple »
//     (demandé par Apple). Le lien se coupe avec un code à usage unique que l'app obtient
//     à cet instant : aucun jeton Apple n'est gardé en base.
//
// Secrets (Edge Functions) : APPLE_SERVEUR_CLE (contenu du .p8), APPLE_SERVEUR_CLE_ID,
// APPLE_SERVEUR_EQUIPE. Absents → rien ne part, et l'appelant le sait (« non configuré ») :
// ni une panne, ni un abonnement expiré.
//
// ⚠️ LE JETON D'UN APPAREIL VIENT DU CLIENT : la forme est fermée (`RE_APNS`), l'hôte est
// écrit ici, jamais lu. Même doctrine que `push-sur.js`.
// ═════════════════════════════════════════════════

export const APP_IPHONE = "fr.passio.app";
export const PREFIXE_APNS = "https://api.push.apple.com/3/device/";
const RE_APNS = /^https:\/\/api\.push\.apple\.com\/3\/device\/[0-9a-f]{64,200}$/;

/** Vrai si l'abonnement est un iPhone de l'application (et non un navigateur). */
export function estApns(sub) {
  return !!sub && typeof sub.endpoint === "string" && RE_APNS.test(sub.endpoint);
}

function lireEnv(nom) {
  try { return globalThis.Deno && globalThis.Deno.env ? globalThis.Deno.env.get(nom) : undefined; } catch (_e) { return undefined; }
}

/** La configuration Apple, ou null. Un collage depuis Windows perd l'en-tête ou gagne des \r : on ne garde que le corps. */
export function configApple(lire = lireEnv) {
  const cleId = String(lire("APPLE_SERVEUR_CLE_ID") || "").trim();
  const equipe = String(lire("APPLE_SERVEUR_EQUIPE") || "").trim();
  const corps = String(lire("APPLE_SERVEUR_CLE") || "").replace(/-----[A-Z ]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  if (!/^[A-Z0-9]{10}$/.test(cleId) || !/^[A-Z0-9]{10}$/.test(equipe) || !/^[A-Za-z0-9+/]{100,}={0,2}$/.test(corps)) return null;
  return { cleId, equipe, corps };
}

const enB64u = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const texteB64u = (t) => enB64u(new TextEncoder().encode(t));

/** Un JWT ES256 signé avec la clé `.p8`. */
export async function signerApple(config, charge) {
  const der = Uint8Array.from(atob(config.corps), (c) => c.charCodeAt(0));
  const cle = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const tete = texteB64u(JSON.stringify({ alg: "ES256", kid: config.cleId, typ: "JWT" })) + "." + texteB64u(JSON.stringify(charge));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, new TextEncoder().encode(tete));
  return tete + "." + enB64u(signature);
}

// Apple refuse un jeton d'envoi de plus d'une heure ET un renouvellement trop fréquent (429
// « TooManyProviderTokenUpdates », sous 20 min) : gardé 40 min par instance.
const VIE_JETON_MS = 40 * 60 * 1000;
let jetonGarde = null;
async function jetonApns(config, maintenant) {
  const empreinte = config.equipe + config.cleId;
  if (jetonGarde && jetonGarde.empreinte === empreinte && maintenant - jetonGarde.le < VIE_JETON_MS) return jetonGarde.jeton;
  const jeton = await signerApple(config, { iss: config.equipe, iat: Math.floor(maintenant / 1000) });
  jetonGarde = { empreinte, le: maintenant, jeton };
  return jeton;
}
export function _oublierJetonApns() { jetonGarde = null; }

const ID_ACTIVITE_RE = /^[\w-]{1,100}$/;
const court = (v, n) => Array.from(String(v == null ? "" : v)).slice(0, n).join("");

/**
 * La charge des pushes web → ce qu'affiche l'iPhone. MÊMES textes, mêmes regroupements et mêmes
 * destinations que `sw.js` : une notification ne dit pas autre chose selon le téléphone.
 */
export function chargeApns(corps) {
  let d = {};
  try { d = JSON.parse(corps) || {}; } catch (_e) { d = {}; }
  const id = ID_ACTIVITE_RE.test(String(d.eventId || "")) ? String(d.eventId) : "";
  let titre, texte, groupe, url = "/";
  if (d.type === "rappel") {
    titre = "⏰ " + court(d.titre || "Ton activité", 70); texte = court(d.texte, 160);
    groupe = "passio-rappel-" + (id || "activite"); if (id) url = "/#irl-event-" + id;
  } else if (d.type === "pilotage") {
    titre = court(d.titre || "PASSIO Pilotage", 80); texte = court(d.texte, 160); groupe = "passio-pilotage";
  } else if (d.type === "call") {
    titre = (d.emoji ? court(d.emoji, 8) : "📞") + " " + court(d.name || "Quelqu'un", 60) + " t'appelle";
    texte = "Appel entrant — touche pour ouvrir PASSIO"; groupe = "passio-call";
  } else {
    titre = court(d.emoji || "🔔", 8) + " PASSIO"; texte = court(d.text || "Nouvelle notification", 300);
    groupe = "passio-notif-" + court(String(d.kind || "notif").replace(/[^\w-]/g, ""), 32);
    // Une confirmation d'inscription ne remplace jamais une autre notification (`sw.js`, même règle).
    const decision = /^n_pi_confirmation_([0-9a-f-]{36})$/.exec(String(d.decisionId || ""));
    if (id && decision && d.kind === "event_accepted") groupe = "passio-confirmation-" + decision[1];
    if (id && /^event_/.test(String(d.kind || ""))) url = "/#irl-event-" + id;
  }
  return { groupe: groupe.slice(0, 64), charge: { aps: { alert: { title: titre, body: texte }, sound: "default", "thread-id": groupe }, url } };
}

/**
 * Envoie à un iPhone. Résout si Apple accepte ; rejette sinon, avec `statusCode` 410 quand le jeton
 * est mort (application supprimée) — les appelants retirent alors la ligne, comme pour un navigateur.
 */
export async function envoyerApns(sub, corps, opts = {}, { config = configApple(), requete = fetch, maintenant = Date.now() } = {}) {
  if (!estApns(sub)) throw new Error("jeton iPhone hors forme");
  if (!config) throw new Error("notifications iPhone non configurées");
  const { groupe, charge } = chargeApns(corps);
  const r = await requete(sub.endpoint, {
    method: "POST",
    headers: {
      authorization: "bearer " + await jetonApns(config, maintenant),
      "content-type": "application/json",
      "apns-topic": APP_IPHONE,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-collapse-id": groupe,
      "apns-expiration": String(Math.floor(maintenant / 1000) + Math.max(0, Math.floor(Number(opts.TTL) || 0))),
    },
    body: JSON.stringify(charge),
    ...(opts.timeout ? { signal: AbortSignal.timeout(opts.timeout) } : {}),
  });
  if (r.status === 200) { try { await r.body?.cancel(); } catch (_e) { /* */ } return { statusCode: 200 }; }
  let motif = "";
  try { motif = String((await r.json()).reason || ""); } catch (_e) { /* sans corps */ }
  if (motif === "ExpiredProviderToken" || motif === "InvalidProviderToken") jetonGarde = null;
  const erreur = new Error("APNs " + r.status + " " + motif.replace(/[^\w]/g, "").slice(0, 40));
  // Seul un jeton d'appareil MORT retire la ligne : une clé refusée (403) n'efface aucun abonnement.
  erreur.statusCode = r.status === 410 || motif === "BadDeviceToken" || motif === "DeviceTokenNotForTopic" ? 410 : (r.status === 404 ? 500 : r.status);
  throw erreur;
}

/** L'identifiant Apple du compte (`sub`), ou null si ce compte n'est pas relié à Apple. */
export function identiteApple(user) {
  const i = ((user && user.identities) || []).find((x) => x && x.provider === "apple");
  const id = i && ((i.identity_data && i.identity_data.sub) || i.id);
  return typeof id === "string" && id ? id : null;
}

function sujetDuJeton(jeton) {
  try {
    const p = String(jeton).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p + "=".repeat((4 - (p.length % 4)) % 4))).sub || null;
  } catch (_e) { return null; }
}

/**
 * Coupe le lien « Se connecter avec Apple ». Rend un code FERMÉ, ne lève jamais : une panne d'Apple
 * ne doit pas empêcher quelqu'un de supprimer son compte.
 *   sans_objet · sans_code · non_configure · code_refuse · autre_compte · refusee · revoquee · panne
 */
export async function revoquerApple({ user, code, config = configApple(), requete = fetch, maintenant = Date.now(), delaiMs = 8000 }) {
  const attendu = identiteApple(user);
  if (!attendu) return "sans_objet";
  if (typeof code !== "string" || !/^[\w.-]{10,1024}$/.test(code)) return "sans_code";
  if (!config) return "non_configure";
  try {
    const t = Math.floor(maintenant / 1000);
    const secret = await signerApple(config, { iss: config.equipe, iat: t, exp: t + 300, aud: "https://appleid.apple.com", sub: APP_IPHONE });
    const poster = (chemin, champs) => requete("https://appleid.apple.com/auth/" + chemin, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: APP_IPHONE, client_secret: secret, ...champs }).toString(),
      signal: AbortSignal.timeout(delaiMs),
    });
    const r = await poster("token", { grant_type: "authorization_code", code });
    if (!r.ok) return "code_refuse";
    const j = await r.json();
    // Le code doit venir du compte Apple QUI A CE COMPTE PASSIO : un autre Apple sur le même
    // téléphone ne se fait pas délier.
    if (sujetDuJeton(j && j.id_token) !== attendu) return "autre_compte";
    const jeton = j.refresh_token || j.access_token;
    if (!jeton) return "code_refuse";
    const v = await poster("revoke", { token: jeton, token_type_hint: j.refresh_token ? "refresh_token" : "access_token" });
    return v.ok ? "revoquee" : "refusee";
  } catch (_e) { return "panne"; }
}
