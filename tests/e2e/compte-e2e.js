// ═══════════════════════════════════════════════════════════════════════════
// COMPTE-E2E — création des comptes jetables des suites qui écrivent en base.
//
// ⚠️ POURQUOI CE MODULE EXISTE (2026-08-30).
// Les suites créaient leurs comptes par `supa.auth.signUp()` et lisaient la
// session dans la réponse. Ce raccourci ne tenait QUE parce que « Confirm
// email » était OFF côté Supabase. Depuis le branchement du SMTP Brevo et la
// réactivation de la confirmation (docs/SETUP_SMTP_AUTH.md), `signUp` rend
// `{ user, session: null }` : plus aucun jeton, et les cinq points d'appel
// expiraient sur leur attente — dont `authz-critical`, qui est la barrière
// RLS du déploiement (.github/workflows/deploy.yml).
//
// Le chemin correct pour un compte de TEST est l'API d'administration :
// `POST /auth/v1/admin/users` avec `email_confirm: true` crée un compte déjà
// confirmé. Deux conséquences voulues :
//   ① aucun e-mail n'est envoyé — le quota Brevo (300/j) n'est pas consommé
//      par les tests, et aucun rebond vers le domaine fictif `passio-e2e.test`
//      ne vient abîmer la réputation d'expéditeur du domaine ;
//   ② la clé `service_role` est nécessaire. Elle n'est JAMAIS dans le dépôt :
//      `dashboard/.env` en local (gitignoré), `secrets.SUPABASE_SERVICE_ROLE_KEY`
//      en CI.
//
// Le repli `signUp` reste en place pour un projet Supabase où la confirmation
// est désactivée. S'il rend une réponse sans session, on ÉCHOUE en nommant la
// cause : un test qui se met en veille silencieuse sur une barrière de sécurité
// serait pire que rouge.
//
// Convention conservée : adresses `…@passio-e2e.test`, seul motif reconnu par
// `scripts/purge-e2e-accounts.js` et le teardown global.
// ═══════════════════════════════════════════════════════════════════════════
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { lireSource } = require("../../scripts/lib/sources-app.cjs");

const MDP_E2E = "Passio-e2e-12345!";
const DOMAINE_E2E = "passio-e2e.test";
const RACINE = path.resolve(__dirname, "..", "..");
const ATTENTES_AUTH_429 = [1000, 3000, 6000];

/** process.env complété par dashboard/.env (jamais l'inverse : l'env explicite prime). */
function _env() {
  const vals = { ...process.env };
  const f = path.join(RACINE, "dashboard", ".env");
  if (fs.existsSync(f)) {
    for (const ligne of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(ligne);
      if (m && !vals[m[1]]) vals[m[1]] = m[2].trim();
    }
  }
  return vals;
}

/** L'URL du projet : celle de l'env, sinon la constante que l'app elle-même utilise. */
function _urlSupabase(vals) {
  // SUP-04 : la cible du banc (staging) prime, puis l'env historique, puis l'app.
  if (vals.PASSIO_SUPABASE_URL && vals.PASSIO_SUPABASE_ANON) return vals.PASSIO_SUPABASE_URL.replace(/\/+$/, "");
  if (vals.SUPABASE_URL) return vals.SUPABASE_URL.replace(/\/+$/, "");
  try {
    const src = lireSource("js/app-08-ui-modals-tour.js");
    // Depuis SUP-04, la constante est `(_cibleSupabase() || {}).url || "https://…"` :
    // on lit l'URL de PRODUCTION qui termine la ligne, pas la forme d'avant
    // (rouge CI du 14/09 : sans SUPABASE_URL dans l'env, le repli rendait null).
    const m = /const\s+SUPABASE_URL\s*=[^;\n]*?"(https:\/\/[a-z]{20}\.supabase\.co)"/.exec(src);
    if (m) return m[1].replace(/\/+$/, "");
  } catch (e) {}
  return null;
}

/** `{ url, cle }` si la création pré-confirmée est possible, sinon null. */
function configAdmin() {
  const vals = _env();
  const url = _urlSupabase(vals);
  const cle = vals.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return null;
  return { url, cle };
}

/** Adresse jetable purgeable : `e2e_<préfixe>_<horodatage>_<aléa>@passio-e2e.test`. */
function emailE2E(prefixe) {
  const p = prefixe ? String(prefixe).replace(/[^a-z0-9_]/gi, "") + "_" : "";
  return `e2e_${p}${Date.now()}_${Math.random().toString(36).slice(2, 8)}@${DOMAINE_E2E}`;
}

const EXPLICATION_SANS_SESSION = [
  "Compte e2e sans session : « Confirm email » est activé côté Supabase, donc signUp ne rend plus de jeton.",
  "Remède : exposer SUPABASE_SERVICE_ROLE_KEY (dashboard/.env en local, secret du dépôt en CI)",
  "pour que les comptes de test soient créés pré-confirmés via l'API d'administration.",
  "Voir docs/SETUP_SMTP_AUTH.md.",
].join(" ");

async function _creerViaAdmin(cfg, email) {
  const r = await fetch(`${cfg.url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: cfg.cle, Authorization: `Bearer ${cfg.cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: MDP_E2E, email_confirm: true }),
  });
  const corps = await r.json().catch(() => null);
  if (!r.ok) {
    // Le corps peut porter le message d'erreur Supabase ; jamais la clé.
    throw new Error(`création admin du compte e2e : HTTP ${r.status} ${(corps && (corps.msg || corps.message)) || ""}`.trim());
  }
  if (!corps || !corps.id) throw new Error("création admin du compte e2e : réponse sans identifiant");
  return corps.id;
}

/**
 * Jeton de lien magique (hashed_token) délivré par l'API d'administration —
 * la page l'échange contre une session par `verifyOtp`, sur `/auth/v1/verify`.
 *
 * ⚠️ POURQUOI PAS `signInWithPassword` : depuis le captcha Turnstile (SEC-06),
 * le serveur refuse `/token?grant_type=password` sans jeton anti-robots —
 * `captcha_failed`, 400 — et un banc ne peut ni résoudre un captcha ni
 * embarquer le secret. `/verify` n'est PAS gardé par le captcha (périmètre
 * mesuré dans supabase/auth `api.go`) et la clé service_role, elle, saute la
 * vérification : le chemin ci-dessous marche captcha allumé OU éteint.
 * Rend null si l'API ne délivre pas de jeton (on retombe alors sur le mot de
 * passe, qui marche tant que le captcha est éteint).
 */
async function _jetonLienMagique(cfg, email) {
  try {
    const r = await fetch(`${cfg.url}/auth/v1/admin/generate_link`, {
      method: "POST",
      headers: { apikey: cfg.cle, Authorization: `Bearer ${cfg.cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "magiclink", email }),
    });
    const corps = await r.json().catch(() => null);
    return (r.ok && corps && corps.hashed_token) ? corps.hashed_token : null;
  } catch (e) { return null; }
}

/**
 * Fournit un compte réel et ouvre sa session DANS LA PAGE.
 *
 * ⚠️ D16-01 (2026-11-23) : AU STAGING, LE COMPTE EST REPRIS DU JEU PERSISTANT
 * (`comptes-persistants.js`), purgé de ses contenus — il n'est plus créé. Un
 * compte créé puis connecté est un MAU de l'organisation, partagé avec la
 * production. `{ jetable: true }` rend l'ancien compte neuf et supprimable :
 * À RÉSERVER à une suite qui DÉTRUIT son compte (`suppression-compte`) ou qui
 * purge par son propre préfixe — chaque appel est inscrit, avec sa raison, dans
 * `tests/unit/comptes-persistants.test.mjs`.
 *
 * ⚠️ Comme `signUp` auparavant, l'appel BASCULE la session de la page sur le
 * compte : l'ordre des appels reste significatif pour les suites qui font
 * ensuite agir la page au nom d'un compte précis (voir blocage-acces).
 *
 * @returns {Promise<{uid: string, token: string, email: string}>}
 */
async function creerCompteE2E(page, prefixe = "", options = {}) {
  const cfg = configAdmin();

  // Cible explicite d'abord (SUP-04) : sans elle, le module du jeu n'est même pas chargé.
  if (cfg && !(options && options.jetable) && process.env.PASSIO_SUPABASE_URL && process.env.PASSIO_SUPABASE_ANON) {
    const jeu = require("./comptes-persistants");
    if (jeu.jeuActif(cfg)) {
      // `couloir`, `rang`, `parallele`, `dureeBail` : un banc à séance longue (le village) nomme ses comptes.
      const c = await jeu.acquerirComptePersistant(cfg, {
        couloir: options && options.couloir, rang: options && options.rang,
        parallele: options && options.parallele, dureeBail: options && options.dureeBail,
      });
      const tokenHash = await _jetonLienMagique(cfg, c.email);
      const out = await _ouvrirSession(page, c.email, tokenHash, c.id);
      jeu.noterCompte(c.cree ? "cree" : "reutilise");
      return { uid: out.uid, token: out.token, email: c.email };
    }
  }

  const email = emailE2E(prefixe);
  if (cfg) {
    const uidAttendu = await _creerViaAdmin(cfg, email);
    const tokenHash = await _jetonLienMagique(cfg, email);
    const out = await _ouvrirSession(page, email, tokenHash, uidAttendu);
    _noterJetable();
    return { uid: out.uid, token: out.token, email };
  }

  const out = await page.evaluate(async ([em, mdp]) => {
    try {
      const { data, error } = await supa.auth.signUp({ email: em, password: mdp });
      if (error) return { erreur: error.message };
      if (!data || !data.session) return { sansSession: true };
      return { uid: data.session.user.id, token: data.session.access_token };
    } catch (e) { return { erreur: (e && e.message) || String(e) }; }
  }, [email, MDP_E2E]);
  if (out.sansSession) throw new Error(EXPLICATION_SANS_SESSION);
  if (out.erreur) throw new Error(`inscription du compte e2e : ${out.erreur}`);
  await _memoriserUid(page, out.uid);
  return { uid: out.uid, token: out.token, email };
}

// La mesure « comptes créés par passage » compte aussi les jetables. Le module
// du jeu n'est chargé que s'il existe une cible : la fixture unitaire de ce
// fichier n'expose que node:fs et node:path.
function _noterJetable() {
  try { require("./comptes-persistants").noterCompte("jetable"); } catch (e) { /* mesure seulement */ }
}

/** Échange le jeton (ou le mot de passe en repli) contre une session dans la page. */
async function _ouvrirSession(page, email, tokenHash, uidAttendu) {
  let out;
  for (let essai = 0; ; essai++) {
    out = await page.evaluate(async ([em, mdp, th]) => {
      try {
        // Lien magique d'abord ; mot de passe en repli seulement si absent.
        const r = th
          ? await supa.auth.verifyOtp({ token_hash: th, type: "magiclink" })
          : await supa.auth.signInWithPassword({ email: em, password: mdp });
        const { data, error } = r;
        if (error) return { erreur: error.message, statut: error.status };
        if (!data || !data.session || !data.session.user) return { erreur: "connexion sans session" };
        return { uid: data.session.user.id, token: data.session.access_token };
      } catch (e) { return { erreur: (e && e.message) || String(e), statut: e && e.status }; }
    }, [email, MDP_E2E, tokenHash]);
    // Reprendre seulement les429 explicites, en conservant compte et jeton.
    // Erreurs réseau ambiguës et autres refus restent rouges, sans reprise.
    if (!out.erreur || out.statut !== 429 || essai >= ATTENTES_AUTH_429.length) break;
    await new Promise((resolve) => setTimeout(resolve, ATTENTES_AUTH_429[essai]));
  }
  if (out.erreur) throw new Error(`connexion du compte e2e : ${out.erreur}`);
  if (out.uid !== uidAttendu || typeof out.token !== "string" || !out.token) throw new Error("connexion du compte e2e : identité ou session incohérente");
  await _memoriserUid(page, out.uid);
  return out;
}

/** Prouver l'adhésion ; si elle manque, INSERT simple puis preuve sous le même JWT. */
async function assurerMembreE2E(rest, token, convId, userId) {
  const chemin = "conv_members?conv_id=eq." + encodeURIComponent(convId) + "&user_id=eq." + encodeURIComponent(userId) + "&select=conv_id,user_id";
  const lire = async () => {
    const lu = await rest(token, chemin);
    if (!lu || !Number.isInteger(lu.status) || lu.status < 200 || lu.status >= 300) throw new Error("adhésion de fixture : lecture refusée");
    const lignes = lu.body;
    if (!Array.isArray(lignes)) throw new Error("adhésion de fixture : couple attendu absent ou divergent");
    if (lignes.length === 0) return false;
    if (lignes.length !== 1 || !lignes[0] || lignes[0].conv_id !== convId || lignes[0].user_id !== userId) throw new Error("adhésion de fixture : couple attendu absent ou divergent");
    return true;
  };
  if (await lire()) return;
  // Comme supaCreateConversation : le premier membre n'est pas encore lisible.
  // ON CONFLICT avec index explicite lui imposerait déjà la policy SELECT.
  const r = await rest(token, "conv_members", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ conv_id: convId, user_id: userId }),
  });
  if (!r || !Number.isInteger(r.status) || r.status < 200 || r.status >= 300) throw new Error(`adhésion de fixture : HTTP ${r && r.status}`);
  if (!await lire()) throw new Error("adhésion de fixture : couple attendu absent ou divergent");
}

// `MY_UID` est un `let` de portée script (app-08) : lui affecter une valeur
// depuis page.evaluate atteint bien le binding, mais c'est `passio_uid` qui le
// restitue après le reload — les deux sont nécessaires.
function _memoriserUid(page, uid) {
  return page.evaluate((u) => {
    try { MY_UID = u; } catch (e) {}
    window.MY_UID = u;
    try { localStorage.setItem("passio_uid", u); } catch (e) {}
  }, uid);
}

/** Supprime les comptes listés, jamais ceux du jeu persistant (voir comptes-persistants.js). */
function supprimerComptesJetables(cfg, ids) {
  return require("./comptes-persistants").supprimerComptesJetables(cfg, ids);
}

module.exports = { creerCompteE2E, assurerMembreE2E, supprimerComptesJetables, emailE2E, configAdmin, MDP_E2E, DOMAINE_E2E };
