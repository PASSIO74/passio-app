// ═══════════════════════════════════════════════════════════════════════════
// LA VRAIE FONCTION SERVEUR, SUR LA VRAIE BASE DE LA COPIE DE TEST (2026-12-23)
//
// Les bancs `tests/unit/*-chemins.test.mjs` exécutent le vrai `index.ts`, mais
// contre une base IMAGINÉE par le banc : ils ne voient ni un droit manquant, ni
// un index qui refuse, ni une règle d'accès, ni la forme réelle d'une date. Ici,
// le même `index.ts` — celui de la BRANCHE, avant toute fusion — parle à la vraie
// base de « PASSIO staging », avec les jetons de vrais comptes.
//
// Ce qui est vrai : le code de la fonction et de ses modules `_shared`, la
// bibliothèque Supabase, l'authentification, PostgREST, les règles d'accès, les
// contraintes, les déclencheurs. Ce qui ne l'est pas : le moteur (Node, pas
// Deno), la passerelle, et le service EXTÉRIEUR que la suite imite (`externe`).
//
// ⚠️ LA COPIE SEULEMENT. La clé de service passe outre toutes les règles d'accès :
// une cible qui n'est pas le staging fait lever AVANT le premier appel.
// ⚠️ LE RÉSEAU EST FERMÉ : la copie, la page servie en local, et rien d'autre.
// Un appel vers un service extérieur non imité lève — un banc ne paie personne,
// n'écrit à personne, ne notifie personne.
// ═══════════════════════════════════════════════════════════════════════════
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const RACINE = path.resolve(__dirname, "..", "..");
const STAGING = "fcksxofaelcdmmifnwjo";

/** Refuse toute autre cible que la copie de test, côté client ET côté clé de service. */
function exigerCopie(cfg, cible) {
  const hote = `https://${STAGING}.supabase.co`;
  if (!cible || cible.url !== hote || !cfg || cfg.url !== hote || !cfg.cle) {
    throw new Error("la cible n'est pas la copie de test : cette suite n'écrit rien");
  }
}

/**
 * Charge `supabase/functions/<nom>/index.ts` branchée sur la copie de test.
 * @param {string} nom
 * @param {{ cfg: {url: string, cle: string}, cible: {url: string, anon: string}, env?: Record<string, string>, modules?: Record<string, object> }} o
 *   `env` : les secrets de la fonction, imités ; `modules` : la doublure d'un import qui n'est ni un module
 *   partagé, ni supabase-js (une bibliothèque d'envoi, par exemple).
 * @returns {Promise<(req: Request) => Promise<Response>>}
 */
async function chargerFonctionReelle(nom, { cfg, cible, env = {}, modules = {} }) {
  exigerCopie(cfg, cible);
  const { chargerFonction } = await import(pathToFileURL(path.join(RACINE, "tests/unit/lib/executer-fonction.mjs")).href);
  const source = fs.readFileSync(path.join(RACINE, "supabase/functions", nom, "index.ts"), "utf8");
  const reels = {};
  for (const [, origine] of source.matchAll(/^import\s+[^;]+?\s+from\s+"([^"]+)";/gm)) {
    if (origine in modules) reels[origine] = modules[origine];
    else if (origine.startsWith("../_shared/")) reels[origine] = await import(pathToFileURL(path.join(RACINE, "supabase/functions", nom, origine)).href);
    else if (/^https:\/\/esm\.sh\/@supabase\/supabase-js@/.test(origine)) reels[origine] = require("@supabase/supabase-js");
    else throw new Error(`${nom} importe ${origine} : la suite doit en fournir une doublure`);
  }
  const secrets = { ...env, SUPABASE_URL: cible.url, SUPABASE_ANON_KEY: cible.anon, SUPABASE_SERVICE_ROLE_KEY: cfg.cle };
  return chargerFonction(source, { modules: reels, env: (n) => secrets[n] });
}

/**
 * Ferme le réseau du banc : la copie de test et la machine locale passent, `externe(url, init)` répond pour les
 * services imités (ou rend `undefined`), tout le reste lève. Rend la fonction qui rouvre.
 */
function fermerReseau(externe) {
  const dorigine = globalThis.fetch;
  globalThis.fetch = async (entree, init) => {
    const adresse = typeof entree === "string" ? entree : entree instanceof URL ? entree.href : entree.url;
    const u = new URL(adresse);
    if (u.host === `${STAGING}.supabase.co` || u.hostname === "127.0.0.1" || u.hostname === "localhost") return dorigine(entree, init);
    const reponse = externe && await externe(u, init || {});
    if (!reponse) throw new Error(`réseau fermé dans ce banc : ${u.host}`);
    return reponse;
  };
  return () => { globalThis.fetch = dorigine; };
}

/**
 * Dans un navigateur : ce que l'app envoie à `functions/v1/<nom>` est traité par la vraie fonction, chargée ici.
 * La requête garde sa méthode, ses en-têtes (le jeton de la session) et son corps.
 */
async function brancherFonction(contexte, nom, gestionnaire) {
  await contexte.route(new RegExp(`/functions/v1/${nom}(\\?|$)`), async (route) => {
    const r = route.request();
    const corps = ["GET", "HEAD", "OPTIONS"].includes(r.method()) ? undefined : r.postData() || "";
    const reponse = await gestionnaire(new Request(r.url(), { method: r.method(), headers: await r.allHeaders().then(sansEntetesHttp2), body: corps }));
    // Une page partie entre-temps n'attend plus la réponse : ce n'est pas une panne.
    await route.fulfill({ status: reponse.status, headers: Object.fromEntries(reponse.headers), body: await reponse.text() }).catch(() => {});
  });
}
/** `:authority` et consorts : des pseudo-en-têtes HTTP/2 que `Request` refuse. */
function sansEntetesHttp2(entetes) {
  return Object.fromEntries(Object.entries(entetes).filter(([k]) => !k.startsWith(":")));
}

module.exports = { STAGING, exigerCopie, chargerFonctionReelle, fermerReseau, brancherFonction };
