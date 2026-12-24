// ═══════════════════════════════════════════════════════════════════════════
// DIRECTION COMMERCIALE — la décision (2026-12-13)
//
// Tout ce que la fonction `commercial` décide vit ici, sans réseau ni base :
// quota et montée en charge, fenêtre d'envoi, conditions bloquantes, rédaction
// du message, lien de désinscription signé, vérification de la vidéo et des
// liens, appel au fournisseur, disjoncteur. La base n'est touchée que par des
// fonctions SQL (`deps.rpc`), le réseau que par `deps.fetch` : un banc les
// double et éprouve chaque décision (tests/unit/commercial.test.mjs).
//
// Règles qui ne se discutent pas :
//  • Rien ne part sans : interrupteur ouvert, aucun arrêt d'urgence, fournisseur
//    configuré, expéditeur dédié, lien LinkedIn officiel, lien de l'app vivant.
//  • Jamais de pièce jointe annoncée sans avoir vérifié qu'elle existe ; si elle
//    est absente ou trop lourde, le lien vidéo vérifié la remplace ; sinon rien.
//  • Jamais de lien inventé : uniquement les réglages posés par Benjamin.
//  • Opposition = définitive ; chaque message porte son lien de désinscription.
//  • Un « envoyé » n'est noté que sur un identifiant de message du fournisseur.
// ═══════════════════════════════════════════════════════════════════════════

// ─── Accès : la même règle que le pilotage, recopiée pour rester SÉPARÉ ─────
// (importer _shared/pilotage.js emporterait ses 2 400 lignes et leurs modules :
// chaque retouche du pilotage redéploierait la direction commerciale). Le banc
// commercial.test.mjs vérifie que les deux règles disent la même chose.
export const COMPTE_PILOTE = "passioadmin@gmail.com";
export function autorise(user, extra = "") {
  if (!user || typeof user.email !== "string") return false;
  if (!user.email_confirmed_at && !user.confirmed_at) return false;
  const liste = [COMPTE_PILOTE, ...String(extra || "").split(",")].map((s) => s.trim().toLowerCase()).filter(Boolean);
  return liste.includes(user.email.trim().toLowerCase());
}
/** Comparaison sans sortie anticipée. */
export function egaliteConstante(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let ecart = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) ecart |= x[i] ^ (y[i % (y.length || 1)] || 0);
  return ecart === 0 && y.length > 0;
}

export const MONTEE = [15, 30, 50, 75, 100];          // envois/jour, semaine 1 → 5 (puis le plafond)
export const PASSAGE_MINUTES = 15;
export const ACQ_RE = /^[a-z0-9_-]{1,32}$/;
// La fonction est déployée séparément de l'application. Le test commercial
// compare ces identifiants à ceux des mentions légales de l'entrepreneur.
export const SIGNATURE = Object.freeze([
  "Benjamin LADAME EI",
  "Fondateur de PASSIO",
  "SIRET 791 951 718 00026 — 791 951 718 RCS Annecy",
]);
const SIGNATURE_TEXTE = SIGNATURE.join("\n\n");
const SIGNATURE_HTML = SIGNATURE.map((ligne, i) =>
  i === 0 ? `<strong>${echapper(ligne)}</strong>` : echapper(ligne)
).join("<br>");

// ─── Temps (Europe/Paris) ──────────────────────────────────────────────────
export function heureParis(date) {
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const parts = Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
  const jours = { "lun.": 1, "mar.": 2, "mer.": 3, "jeu.": 4, "ven.": 5, "sam.": 6, "dim.": 7 };
  return { jour: `${parts.year}-${parts.month}-${parts.day}`, heure: Number(parts.hour), minute: Number(parts.minute), iso: jours[parts.weekday] || 0 };
}

function joursEntre(a, b) {
  return Math.floor((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

/** Quota du jour : montée en charge par semaine depuis le premier jour d'envoi réel, bornée par le plafond. */
export function quotaDuJour(reglages, maintenant) {
  const plafond = Math.max(0, Number(reglages.quota_max_jour) || 0);
  const debut = reglages.montee_debut;
  if (!debut) return Math.min(plafond, MONTEE[0]);
  const semaine = Math.max(0, Math.floor(joursEntre(debut, heureParis(maintenant).jour) / 7));
  return Math.min(plafond, MONTEE[Math.min(semaine, MONTEE.length - 1)]);
}

/** Dans les heures et jours d'envoi ? (les messages pro partent aux heures de bureau) */
export function dansFenetre(reglages, maintenant) {
  const h = heureParis(maintenant);
  const jours = Array.isArray(reglages.jours_envoi) ? reglages.jours_envoi.map(Number) : [1, 2, 3, 4, 5];
  return jours.includes(h.iso) && h.heure >= Number(reglages.heure_debut) && h.heure < Number(reglages.heure_fin);
}

/** Combien ce passage-ci : le reste du jour réparti sur les passages restants (envois étalés, jamais en rafale). */
export function partDuPassage(reglages, maintenant, quota, dejaEnvoyes) {
  const reste = Math.max(0, quota - dejaEnvoyes);
  if (!reste || !dansFenetre(reglages, maintenant)) return 0;
  const h = heureParis(maintenant);
  const minutesRestantes = (Number(reglages.heure_fin) - h.heure) * 60 - h.minute;
  const passages = Math.max(1, Math.ceil(minutesRestantes / PASSAGE_MINUTES));
  return Math.min(reste, Math.ceil(reste / passages), 10);
}

// ─── Conditions bloquantes ─────────────────────────────────────────────────
export function fournisseurDe(env) {
  if (env("COMMERCIAL_BREVO_API_KEY")) return { nom: "brevo", cle: env("COMMERCIAL_BREVO_API_KEY") };
  if (env("COMMERCIAL_RESEND_API_KEY")) return { nom: "resend", cle: env("COMMERCIAL_RESEND_API_KEY") };
  return null;
}

const URL_RE = /^https:\/\/[^\s"'<>]+$/;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;

/** Ce qui empêche d'envoyer, dit en clair (vide = prêt). */
export function blocages(reglages, env) {
  const b = [];
  if (!reglages) return ["réglages illisibles"];
  if (reglages.arret_urgence) b.push("arrêt d'urgence posé");
  if (!reglages.envois_actifs) b.push("envois coupés (interrupteur du pilotage)");
  if (!fournisseurDe(env)) b.push("aucun compte d'envoi : secret COMMERCIAL_BREVO_API_KEY ou COMMERCIAL_RESEND_API_KEY absent");
  if (!EMAIL_RE.test(reglages.expediteur_email || "")) b.push("adresse d'expéditeur dédiée non renseignée");
  if (!URL_RE.test(reglages.lien_linkedin || "") || !/linkedin\.com\//i.test(reglages.lien_linkedin || "")) b.push("lien LinkedIn officiel non renseigné");
  if (!URL_RE.test(reglages.lien_app || "")) b.push("lien de l'application invalide");
  if (!URL_RE.test(reglages.piece_jointe_url || "") && !URL_RE.test(reglages.lien_video || "")) b.push("ni vidéo jointe ni lien vidéo configurés");
  return b;
}

// ─── Liens ─────────────────────────────────────────────────────────────────
export function campagneDe(prospect) {
  const c = String(prospect.campagne || "").toLowerCase();
  if (ACQ_RE.test(c)) return c;
  const p = String(prospect.passion || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
  return ACQ_RE.test(p) ? p : "general";
}

export function lienApp(reglages, prospect) {
  const u = new URL(reglages.lien_app);
  u.searchParams.set("utm_source", "prospection");
  u.searchParams.set("utm_campaign", campagneDe(prospect));
  return u.toString();
}

function b64url(octets) {
  let s = ""; for (const o of new Uint8Array(octets)) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signer(secret, valeur) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode("commercial-desinscription:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(String(valeur)))).slice(0, 32);
}

export async function verifierSignature(secret, valeur, signature) {
  if (!secret || !valeur || typeof signature !== "string") return false;
  const attendu = await signer(secret, valeur);
  if (attendu.length !== signature.length) return false;
  let d = 0; for (let i = 0; i < attendu.length; i++) d |= attendu.charCodeAt(i) ^ signature.charCodeAt(i);
  return d === 0;
}

export async function lienDesinscription(base, secret, prospectId) {
  return `${base}/functions/v1/commercial?desinscription=${encodeURIComponent(prospectId)}&s=${await signer(secret, prospectId)}`;
}

export async function sha256Hex(texte) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(texte)));
  return [...new Uint8Array(h)].map((o) => o.toString(16).padStart(2, "0")).join("");
}

// ─── Rédaction ─────────────────────────────────────────────────────────────
/** « de pêche », « d'astronomie », « d'horlogerie » : l'élision devant une voyelle ou un h muet. */
export function de(mot) {
  return /^[aeiouyàâäéèêëîïôöûüh]/i.test(String(mot || "").trim()) ? "d'" + mot : "de " + mot;
}
export function echapper(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const ANGLES = {
  createur: "Votre contenu rassemble déjà une communauté de passionnés : PASSIO pourrait être un prolongement naturel, et je serais heureux d'imaginer avec vous une collaboration adaptée à votre activité.",
  communaute: "Si l'application vous paraît utile, je serais ravi que vous la fassiez découvrir à votre communauté.",
  association: "Si elle vous paraît utile, je serais ravi que vous la présentiez à vos membres : elle peut les aider à se retrouver, partager leurs sorties et accueillir de nouveaux passionnés près de chez eux.",
  commerce: "Je cherche des partenaires proches des passionnés : si l'idée vous parle, nous pourrions réfléchir ensemble à une manière de faire découvrir PASSIO à vos clients.",
  media: "Si le projet vous intéresse, je serais heureux de vous en dire plus pour vos lecteurs ou votre public.",
};
function angleDe(categorie) {
  if (categorie === "createur") return ANGLES.createur;
  if (["association", "club", "federation"].includes(categorie)) return ANGLES.association;
  if (["commerce", "entreprise", "evenement", "organisateur"].includes(categorie)) return ANGLES.commerce;
  if (categorie === "media") return ANGLES.media;
  return ANGLES.communaute;
}

/**
 * Le message d'un prospect. `video` = { jointe: bool, lien: string|null }.
 * Aucun chiffre, aucune relation, aucun lien qui ne viennent des réglages ou de la fiche.
 */
export function composer(prospect, reglages, { desinscription, video, relance = false }) {
  const passion = prospect.passion ? String(prospect.passion) : "";
  const investisseur = prospect.piste === "investisseur";
  const app = lienApp(reglages, prospect);
  const objet = investisseur
    ? "PASSIO — présentation du projet"
    : relance
      ? (passion ? `PASSIO et les passionnés ${de(passion)} — petit rappel` : "PASSIO — petit rappel")
      : (passion ? `Une nouvelle application pour réunir les passionnés ${de(passion)}` : "Une nouvelle application pour réunir les passionnés");

  const p = [];
  p.push("Bonjour,");
  if (relance) {
    p.push(`Je me permets de revenir vers vous au sujet de PASSIO, l'application qui réunit les passionnés${passion ? ` ${de(passion)}` : ""}, que je vous avais présentée récemment.`);
    p.push("Si vous avez deux minutes pour la découvrir, votre avis me serait précieux.");
  } else if (investisseur) {
    p.push("Je suis Benjamin LADAME, fondateur de PASSIO, une application qui permet aux passionnés de se rencontrer, de partager leurs centres d'intérêt et de découvrir des activités autour de leurs passions.");
    if (prospect.accroche) p.push(String(prospect.accroche));
    p.push("Je serais heureux de vous présenter le projet plus en détail.");
  } else {
    p.push("Je suis Benjamin LADAME, fondateur de PASSIO, une nouvelle application permettant aux passionnés de se rencontrer, de partager leurs centres d'intérêt et de découvrir des activités autour de leurs passions.");
    p.push(`Je développe PASSIO afin de réunir des communautés de passionnés partout en France${passion ? `, notamment les passionnés ${de(passion)}` : ""}.`);
    if (prospect.accroche) p.push(String(prospect.accroche));
    p.push(angleDe(prospect.categorie));
  }
  if (video.jointe) p.push("Vous trouverez en pièce jointe une courte vidéo de présentation.");
  else if (video.lien) p.push("Une courte vidéo de présentation est à voir ici : " + video.lien);

  const liens = [["Découvrir PASSIO", app], ["Notre page LinkedIn", reglages.lien_linkedin]];
  if (investisseur && reglages.lien_dossier_investisseur) liens.push(["Dossier investisseur", reglages.lien_dossier_investisseur]);
  const fin = "Au plaisir d'échanger avec vous.";
  const mention = `Vous recevez ce message car l'adresse ${prospect.email} est publiée comme contact professionnel${prospect.source_url ? ` (${prospect.source_url})` : ""}. Pour ne plus recevoir de message de PASSIO : ${desinscription}`;

  const texte = [...p, "", ...liens.map(([l, u]) => `${l} : ${u}`), "", fin, "", SIGNATURE_TEXTE, "", "—", mention].join("\n\n").replace(/\n{3,}/g, "\n\n");
  const lienHtml = (u) => `<a href="${echapper(u)}">${echapper(u)}</a>`;
  const html = `<!doctype html><html lang="fr"><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:600px">`
    + p.map((x) => `<p>${echapper(x).replace(/(https:\/\/[^\s<]+)/g, (u) => `<a href="${u}">${u}</a>`)}</p>`).join("")
    + liens.map(([l, u]) => `<p><strong>${echapper(l)} :</strong> ${lienHtml(u)}</p>`).join("")
    + `<p>${echapper(fin)}</p><p>${SIGNATURE_HTML}</p>`
    + `<hr style="border:none;border-top:1px solid #e5e7eb;margin-top:28px"><p style="font-size:12px;color:#6b7280">${echapper(mention).replace(echapper(desinscription), `<a href="${echapper(desinscription)}">${echapper(desinscription)}</a>`)}</p>`
    + `</body></html>`;
  return { objet, texte, html };
}

/** Le message porte-t-il tout ce qu'il DOIT porter ? (vérifié avant chaque envoi) */
export function contenuComplet(message, reglages, prospect, desinscription, video) {
  const manque = [];
  if (!message.texte.includes(lienApp(reglages, prospect))) manque.push("lien de l'application");
  if (!message.texte.includes(reglages.lien_linkedin)) manque.push("lien LinkedIn");
  if (!message.texte.includes(desinscription)) manque.push("désinscription");
  if (!message.texte.includes(SIGNATURE_TEXTE) || !message.html?.includes(SIGNATURE_HTML)) manque.push("signature");
  if (!video.jointe && !(video.lien && message.texte.includes(video.lien))) manque.push("vidéo");
  return manque;
}

// ─── Vidéo et liens : vérifiés, jamais supposés ────────────────────────────
async function sonder(fetchFn, url) {
  try {
    const r = await fetchFn(url, { method: "HEAD", redirect: "follow" });
    return { ok: r.ok, status: r.status, type: r.headers.get("content-type") || "", octets: Number(r.headers.get("content-length")) || 0 };
  } catch (e) {
    return { ok: false, status: 0, type: "", octets: 0, erreur: String(e && e.message || e) };
  }
}

/** { app, video: { jointe, lien, octets }, problemes[] } */
export async function verifierRessources(fetchFn, reglages) {
  const problemes = [];
  const app = await sonder(fetchFn, reglages.lien_app);
  if (!app.ok) problemes.push(`lien de l'application injoignable (HTTP ${app.status})`);
  let jointe = false, octets = 0, lien = null;
  if (URL_RE.test(reglages.piece_jointe_url || "")) {
    const pj = await sonder(fetchFn, reglages.piece_jointe_url);
    const max = Number(reglages.piece_jointe_max_octets) || 2500000;
    if (pj.ok && /video\/mp4/i.test(pj.type) && pj.octets > 0 && pj.octets <= max) { jointe = true; octets = pj.octets; }
    else problemes.push(pj.ok ? `vidéo jointe refusée (${pj.type || "type inconnu"}, ${pj.octets} octets, max ${max})` : `vidéo jointe introuvable (HTTP ${pj.status})`);
  }
  if (URL_RE.test(reglages.lien_video || "")) {
    const v = await sonder(fetchFn, reglages.lien_video);
    if (v.ok) lien = reglages.lien_video; else problemes.push(`lien vidéo injoignable (HTTP ${v.status})`);
  }
  return { app: app.ok, video: { jointe, octets, lien }, problemes };
}

// ─── Fournisseurs ──────────────────────────────────────────────────────────
export function charge(fournisseur, reglages, prospect, message, video) {
  const de = { name: reglages.expediteur_nom || "Benjamin LADAME — PASSIO", email: reglages.expediteur_email };
  const desabo = message.desinscription;
  if (fournisseur === "brevo") {
    const c = {
      sender: de, to: [{ email: prospect.email, name: prospect.nom }], subject: message.objet, htmlContent: message.html, textContent: message.texte,
      headers: { "List-Unsubscribe": `<${desabo}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      tags: ["prospection", prospect.piste || "acquisition"],
    };
    if (reglages.reponse_a) c.replyTo = { email: reglages.reponse_a, name: "Benjamin LADAME" };
    if (video.jointe) c.attachment = [{ url: reglages.piece_jointe_url, name: reglages.piece_jointe_nom || "PASSIO-presentation.mp4" }];
    return { url: "https://api.brevo.com/v3/smtp/email", corps: c };
  }
  const c = {
    from: `${de.name} <${de.email}>`, to: [prospect.email], subject: message.objet, html: message.html, text: message.texte,
    headers: { "List-Unsubscribe": `<${desabo}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    tags: [{ name: "canal", value: "prospection" }],
  };
  if (reglages.reponse_a) c.reply_to = reglages.reponse_a;
  if (video.jointe) c.attachments = [{ path: reglages.piece_jointe_url, filename: reglages.piece_jointe_nom || "PASSIO-presentation.mp4" }];
  return { url: "https://api.resend.com/emails", corps: c };
}

/** Envoie et ne dit « envoyé » que sur un identifiant de message rendu par le fournisseur. */
export async function envoyer(fetchFn, fournisseur, cle, ch) {
  const entetes = fournisseur.nom === "brevo"
    ? { "api-key": cle, "content-type": "application/json", accept: "application/json" }
    : { Authorization: "Bearer " + cle, "content-type": "application/json" };
  try {
    const r = await fetchFn(ch.url, { method: "POST", headers: entetes, body: JSON.stringify(ch.corps) });
    let j = null; try { j = await r.json(); } catch { /* corps vide */ }
    const id = j && (j.messageId || j.id);
    if (r.ok && id) return { ok: true, messageId: String(id) };
    return { ok: false, erreur: `HTTP ${r.status}${j && (j.message || j.code) ? " " + (j.message || j.code) : ""}`.slice(0, 300), status: r.status };
  } catch (e) {
    return { ok: false, erreur: "réseau : " + String(e && e.message || e).slice(0, 200), status: 0 };
  }
}

// ─── Événements fournisseur → statut ───────────────────────────────────────
const EVENEMENTS = {
  delivered: "delivre", "email.delivered": "delivre",
  opened: "ouvert", unique_opened: "ouvert", "email.opened": "ouvert",
  click: "clique", "email.clicked": "clique",
  hard_bounce: "rebond", invalid_email: "rebond", "email.bounced": "rebond",
  spam: "plainte", complaint: "plainte", "email.complained": "plainte",
  unsubscribed: "oppose",
  blocked: "erreur", error: "erreur",
};
/** Brevo (objet ou tableau) et Resend → [{ messageId, type }] ; ce qui n'est pas connu est ignoré. */
export function lireEvenements(corps) {
  const liste = Array.isArray(corps) ? corps : [corps];
  const out = [];
  for (const e of liste) {
    if (!e || typeof e !== "object") continue;
    const brut = String(e.event || e.type || "");
    const type = EVENEMENTS[brut];
    const id = e["message-id"] || e.messageId || (e.data && e.data.email_id);
    if (type && id) out.push({ messageId: String(id), type });
  }
  return out;
}

// ─── Le passage (toutes les 15 min) ────────────────────────────────────────
/**
 * deps : { rpc(nom, args) → { data, error }, fetch, env(nom), maintenant: Date, base: string, secret: string }
 * Rend un bilan ; ne lève jamais (un passage raté se note et le suivant reprend).
 */
export async function passage(deps) {
  const bilan = { envoyes: 0, erreurs: 0, sautes: 0, blocages: [], problemes: [] };
  const rpc = async (nom, args) => { const { data, error } = await deps.rpc(nom, args); if (error) throw new Error(`${nom} : ${error.message || error}`); return data; };
  // ⚠️ `deps.rpc` rend le constructeur de requête de supabase-js : il S'ATTEND (`then`) mais n'a PAS de
  // `.catch`. L'ancien `deps.rpc(…).catch(() => {})` levait donc à CHAQUE note — et la note d'incident du
  // `catch` final faisait sortir l'exception d'un passage qui « ne lève jamais » : 500 tous les jours à
  // 10 h, l'heure du contrôle de la recherche, et pas une ligne au journal (2026-12-21). Les bancs
  // doublaient `rpc` par une fonction `async` — une vraie promesse — et restaient verts. Une note perdue
  // ne casse jamais le passage : on l'attend, on lit son verdict, on le dit dans le log de la fonction.
  const noter = async (agent, niveau, message, details = {}) => {
    try {
      const r = await deps.rpc("commercial_noter", { p_agent: agent, p_niveau: niveau, p_message: message, p_details: details });
      if (r && r.error) console.error("commercial_noter refusée :", r.error.message || r.error);
    } catch (e) {
      console.error("commercial_noter en échec :", String((e && e.message) || e));
    }
  };
  try {
    const etat = await rpc("commercial_etat", {});
    const reglages = etat.reglages;
    const agents = Object.fromEntries((etat.agents || []).map((a) => [a.id, a]));

    // Santé de la recherche : un agent de recherche actif sans battement depuis 30 h = recherche arrêtée.
    const h = heureParis(deps.maintenant);
    if (h.minute < PASSAGE_MINUTES && h.heure === 10) {
      for (const id of ["communautes", "passions", "territoires", "createurs", "associations", "partenariats"]) {
        const a = agents[id];
        if (a && a.actif && (!a.dernier_battement || deps.maintenant - Date.parse(a.dernier_battement) > 30 * 3600 * 1000)) {
          await noter(id, "incident", "Agent de recherche sans activité depuis plus de 30 h (tâche planifiée arrêtée ?)");
        }
      }
    }

    bilan.blocages = blocages(reglages, deps.env);
    if (agents.envoi && !agents.envoi.actif) bilan.blocages.push("agent d'envoi suspendu");
    if (bilan.blocages.length) {
      await deps.rpc("commercial_battement", { p_agent: "envoi", p_etat: "En attente : " + bilan.blocages[0], p_compteur: 0 });
      return bilan;
    }

    // Disjoncteur : trop d'erreurs ou une plainte aujourd'hui → envois coupés, Benjamin prévenu.
    const cpt = await rpc("commercial_compteurs_jour", {});
    const total = Number(cpt.envoyes) + Number(cpt.erreurs);
    if (Number(cpt.plaintes) > 0 || (total >= 10 && Number(cpt.erreurs) / total > Number(reglages.taux_erreur_max))) {
      await rpc("commercial_regler", { p: { envois_actifs: false } });
      await noter("envoi", "incident", "Disjoncteur : envois coupés automatiquement (taux d'erreur ou plainte). Réactivation manuelle depuis le pilotage.", cpt);
      bilan.blocages.push("disjoncteur");
      return bilan;
    }

    const quota = quotaDuJour(reglages, deps.maintenant);
    const part = partDuPassage(reglages, deps.maintenant, quota, Number(cpt.envoyes));
    if (!part) {
      await deps.rpc("commercial_battement", { p_agent: "envoi", p_etat: dansFenetre(reglages, deps.maintenant) ? `Quota du jour atteint (${quota})` : "Hors des heures d'envoi", p_compteur: 0 });
      return bilan;
    }

    const res = await verifierRessources(deps.fetch, reglages);
    bilan.problemes = res.problemes;
    if (!res.app || (!res.video.jointe && !res.video.lien)) {
      await noter("envoi", "incident", "Envois retenus : " + res.problemes.join(" ; "));
      await deps.rpc("commercial_battement", { p_agent: "envoi", p_etat: "Retenu : " + res.problemes[0], p_compteur: 0 });
      return bilan;
    }
    if (res.problemes.length) await noter("envoi", "alerte", res.problemes.join(" ; "));

    const fournisseur = fournisseurDe(deps.env);
    const lot = (await rpc("commercial_reserver", { p_limite: part })) || [];
    for (const prospect of lot) {
      const relance = prospect.statut === "contacte" && Number(prospect.nb_contacts) >= 1;
      const desinscription = await lienDesinscription(deps.base, deps.secret, prospect.id);
      const msg = composer(prospect, reglages, { desinscription, video: res.video, relance });
      msg.desinscription = desinscription;
      const manque = contenuComplet(msg, reglages, prospect, desinscription, res.video);
      if (manque.length) {
        bilan.sautes++;
        await rpc("commercial_liberer", { p_ids: [prospect.id] });
        await noter("envoi", "incident", "Message incomplet, non envoyé : " + manque.join(", "), { prospect: prospect.id });
        continue;
      }
      const r = await envoyer(deps.fetch, fournisseur, fournisseur.cle, charge(fournisseur.nom, reglages, prospect, msg, res.video));
      await rpc("commercial_noter_envoi", { p: {
        prospect_id: prospect.id, type: relance ? "relance" : "premier", statut: r.ok ? "envoye" : "erreur", objet: msg.objet,
        piece_jointe: r.ok && res.video.jointe, pj_octets: res.video.jointe ? res.video.octets : null, fournisseur: fournisseur.nom,
        message_id: r.ok ? r.messageId : null, erreur: r.ok ? null : r.erreur,
      } });
      if (r.ok) bilan.envoyes++; else bilan.erreurs++;
      if (!r.ok && (r.status === 401 || r.status === 403)) {
        await noter("envoi", "incident", "Le fournisseur refuse la clé d'envoi (" + r.erreur + ") : envois arrêtés pour ce passage.");
        break;
      }
    }
    await deps.rpc("commercial_battement", { p_agent: "envoi", p_etat: `Passage : ${bilan.envoyes} envoyé(s), ${bilan.erreurs} erreur(s)`, p_compteur: bilan.envoyes });
    return bilan;
  } catch (e) {
    bilan.problemes.push(String(e && e.message || e));
    await noter("envoi", "incident", "Passage interrompu : " + String(e && e.message || e).slice(0, 300));
    return bilan;
  }
}
