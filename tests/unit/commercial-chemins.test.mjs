// ═══════════════════════════════════════════════════════════════════════════
// commercial EXÉCUTÉE : ses quatre portes, de bout en bout (2026-12-13).
// Charge supabase/functions/commercial/index.ts par lib/executer-fonction.mjs,
// avec les VRAIS modules partagés (commercial.js) ; seuls la base
// (rpc / from) et le réseau sont doublés. Chaque porte refuse sans sa preuve :
// passage sans secret de veille, ingestion sans jeton, désinscription sans
// signature, webhook sans jeton, pilote sans le compte de l'éditeur.
// ═══════════════════════════════════════════════════════════════════════════
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chargerFonction } from "./lib/executer-fonction.mjs";
import * as M_COMMERCIAL from "../../supabase/functions/_shared/commercial.js";
import * as M_PILOTAGE from "../../supabase/functions/_shared/pilotage.js";

const SOURCE = fs.readFileSync("supabase/functions/commercial/index.ts", "utf8");
const URL_FN = "https://banc.supabase.co/functions/v1/commercial";
const JETON = "jeton-ingestion-du-banc";
const JETON_WH = "jeton-webhook-du-banc";
const PID = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";

const banc = { user: null, env: {}, rpcs: [], erreurRpc: null, reglages: null, fetchs: [] };

const MODULES = {
  "https://esm.sh/@supabase/supabase-js@2.118.0": {
    createClient: () => ({
      auth: { getUser: async () => (banc.user ? { data: { user: banc.user }, error: null } : { data: { user: null }, error: { message: "jeton" } }) },
      // ⚠️ Comme supabase-js : `rpc` rend un objet qui s'attend (`then`) SANS `.catch` — pas une promesse.
      // Doublé par une fonction `async`, ce banc ne voyait pas `rpc(…).catch(…)` lever (2026-12-21).
      rpc: (nom, args) => {
        const p = (async () => {
          banc.rpcs.push({ nom, args });
          if (banc.erreurRpc && banc.erreurRpc(nom)) return { data: null, error: { message: "panne" } };
          if (nom === "commercial_ingerer") return { data: { ajoutes: args.p_lot.length, doublons: 0, opposes: 0, rejetes: 0 }, error: null };
          if (nom === "commercial_etat") return { data: { reglages: { envois_actifs: false, quota_max_jour: 100 }, agents: [{ id: "envoi", actif: true }], periodes: {} }, error: null };
          if (nom === "commercial_evenement") return { data: true, error: null };
          if (nom === "commercial_regler") return { data: { envois_actifs: !!args.p.envois_actifs }, error: null };
          return { data: true, error: null };
        })();
        return { then: (ok, ko) => p.then(ok, ko) };
      },
      from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: banc.reglages, error: null }) }) }) }),
    }),
  },
  "../_shared/commercial.js": M_COMMERCIAL,
  "../_shared/revision.js": { REVISION: "revision-du-banc" },
  "../_shared/pilotage.js": M_PILOTAGE,
};

let gestionnaire;
before(async () => {
  gestionnaire = await chargerFonction(SOURCE, { modules: MODULES, env: (n) => banc.env[n] });
  globalThis.fetch = async (url) => { banc.fetchs.push(String(url)); throw new Error("réseau interdit au banc : " + url); };
});

async function remettre({ user = null, env = {} } = {}) {
  banc.user = user;
  banc.env = { SUPABASE_URL: "https://banc.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", PILOTAGE_VEILLE_SECRET: "secret-veille", ...env };
  banc.rpcs = []; banc.erreurRpc = null; banc.fetchs = [];
  banc.reglages = { jeton_ingestion_sha256: await M_COMMERCIAL.sha256Hex(JETON), jeton_webhook_sha256: await M_COMMERCIAL.sha256Hex(JETON_WH) };
}
async function appeler(chemin = "", { methode = "POST", corps = {}, entetes = {} } = {}) {
  const r = await gestionnaire(new Request(URL_FN + chemin, {
    method: methode, redirect: "manual",
    headers: { "Content-Type": "application/json", ...entetes },
    ...(methode === "GET" || methode === "OPTIONS" ? {} : { body: JSON.stringify(corps) }),
  }));
  const texte = await r.text();
  let json = null; try { json = JSON.parse(texte); } catch { /* */ }
  return { status: r.status, entetes: r.headers, corps: json, texte };
}
const noms = () => banc.rpcs.map((r) => r.nom);
const EDITEUR = { id: "u1", email: M_COMMERCIAL.COMPTE_PILOTE, email_confirmed_at: "2026-01-01" };

test("① OPTIONS sert la révision ; une méthode autre que POST (hors désinscription) : 405", async () => {
  await remettre();
  const o = await appeler("", { methode: "OPTIONS" });
  assert.equal(o.status, 200); assert.equal(o.entetes.get("X-Passio-Revision"), "revision-du-banc");
  assert.equal((await appeler("", { methode: "GET" })).status, 405);
});

test("② passage : sans le secret de veille, rien ; avec, le passage tourne (envois coupés → aucune réservation)", async () => {
  await remettre();
  assert.equal((await appeler("", { corps: { action: "passage" } })).status, 401);
  assert.equal((await appeler("", { corps: { action: "passage" }, entetes: { "x-passio-veille": "faux" } })).status, 401);
  await remettre({ env: { PILOTAGE_VEILLE_SECRET: "" } });
  assert.equal((await appeler("", { corps: { action: "passage" }, entetes: { "x-passio-veille": "" } })).status, 401, "secret absent côté serveur = porte fermée");
  await remettre();
  const r = await appeler("", { corps: { action: "passage" }, entetes: { "x-passio-veille": "secret-veille" } });
  assert.equal(r.status, 200);
  assert.ok(r.corps.bilan.blocages.some((b) => /envois coupés/.test(b)));
  assert.ok(!noms().includes("commercial_reserver"));
  assert.deepEqual(banc.fetchs, [], "aucun appel réseau quand les envois sont coupés");
});

test("②bis passage : la base en panne rend 200 et son bilan, l'incident est noté — jamais 500", async () => {
  // En production, le `catch` du passage notait l'incident par `rpc(…).catch(…)` : l'exception sortait du
  // passage et la fonction rendait 500 (une fois par jour, à l'heure du contrôle de la recherche).
  await remettre(); banc.erreurRpc = (nom) => nom === "commercial_etat";
  const r = await appeler("", { corps: { action: "passage" }, entetes: { "x-passio-veille": "secret-veille" } });
  assert.equal(r.status, 200);
  assert.match(r.corps.bilan.problemes.join(), /commercial_etat : panne/);
  const note = banc.rpcs.find((a) => a.nom === "commercial_noter");
  assert.ok(note, "l'incident est écrit au journal");
  assert.equal(note.args.p_niveau, "incident");
  assert.match(note.args.p_message, /Passage interrompu/);
});

test("③ ingestion : jeton obligatoire ; lot transmis, battement et note acceptés ; lot géant refusé", async () => {
  await remettre();
  assert.equal((await appeler("", { corps: { action: "ingerer", lot: [] } })).status, 401);
  assert.equal((await appeler("", { corps: { action: "ingerer", lot: [] }, entetes: { "x-passio-commercial": "mauvais" } })).status, 401);
  const r = await appeler("", { corps: { action: "ingerer", agent: "territoires", battement: "Annecy : 12 clubs vus", decouverts: 12, note: "rien d'anormal", lot: [{ nom: "Club" }] }, entetes: { "x-passio-commercial": JETON } });
  assert.equal(r.status, 200); assert.equal(r.corps.ajoutes, 1);
  assert.deepEqual(noms(), ["commercial_battement", "commercial_noter", "commercial_ingerer"]);
  assert.equal(banc.rpcs[2].args.p_agent, "territoires");
  const gros = await appeler("", { corps: { action: "ingerer", lot: Array.from({ length: 201 }, () => ({})) }, entetes: { "x-passio-commercial": JETON } });
  assert.equal(gros.status, 413);
});

test("④ désinscription : signature fausse → page « invalide », rien en base ; bonne → opposition puis page « ok »", async () => {
  await remettre();
  const faux = await appeler(`?desinscription=${PID}&s=abc`, { methode: "GET" });
  assert.equal(faux.status, 302); assert.match(faux.entetes.get("Location"), /desinscription\.html\?etat=invalide$/);
  assert.equal(banc.rpcs.length, 0);
  const s = await M_COMMERCIAL.signer("secret-veille", PID);
  const ok = await appeler(`?desinscription=${PID}&s=${s}`, { methode: "GET" });
  assert.equal(ok.status, 302); assert.match(ok.entetes.get("Location"), /etat=ok&organisation=/);
  assert.deepEqual(banc.rpcs[0], { nom: "commercial_opposer", args: { p_prospect: PID, p_domaine: false, p_motif: "desinscription" } });
  await remettre();
  const orga = await appeler(`?desinscription=${PID}&s=${s}&organisation=1`, { methode: "GET" });
  assert.match(orga.entetes.get("Location"), /etat=organisation$/);
  assert.equal(banc.rpcs[0].args.p_domaine, true);
  await remettre();
  const unClic = await appeler(`?desinscription=${PID}&s=${s}`, { methode: "POST", corps: "List-Unsubscribe=One-Click" });
  assert.equal(unClic.status, 200); assert.equal(banc.rpcs[0].args.p_motif, "desinscription_un_clic");
  await remettre(); banc.erreurRpc = () => true;
  const panne = await appeler(`?desinscription=${PID}&s=${s}`, { methode: "GET" });
  assert.match(panne.entetes.get("Location"), /etat=erreur$/);
});

test("⑤ webhook : jeton obligatoire ; événements reconnus seulement", async () => {
  await remettre();
  assert.equal((await appeler("?webhook=faux", { corps: { event: "delivered", "message-id": "<m>" } })).status, 401);
  const r = await appeler(`?webhook=${JETON_WH}`, { corps: [{ event: "delivered", "message-id": "<m>" }, { event: "inconnu", "message-id": "<n>" }] });
  assert.equal(r.status, 200); assert.equal(r.corps.traites, 1);
  assert.deepEqual(banc.rpcs[0], { nom: "commercial_evenement", args: { p_message_id: "<m>", p_type: "delivre" } });
});

test("⑥ pilote : sans session 401, autre compte 403, éditeur → état et réglages (liste fermée, https exigé)", async () => {
  await remettre();
  assert.equal((await appeler("", { corps: { action: "etat" } })).status, 401);
  await remettre({ user: { id: "x", email: "quelquun@exemple.fr", email_confirmed_at: "2026-01-01" } });
  assert.equal((await appeler("", { corps: { action: "etat" } })).status, 403);
  await remettre({ user: EDITEUR, env: { PILOTAGE_EMAILS: EDITEUR.email, COMMERCIAL_BREVO_API_KEY: "k" } });
  const e = await appeler("", { corps: { action: "etat" } });
  assert.equal(e.status, 200); assert.equal(e.corps.fournisseur, "brevo");
  assert.equal(JSON.stringify(e.corps).includes("\"k\""), false, "la clé ne sort jamais");
  const r = await appeler("", { corps: { action: "regler", envois_actifs: true, jeton_ingestion_sha256: "pirate", lien_linkedin: "https://www.linkedin.com/company/passio/" } });
  assert.equal(r.status, 200);
  assert.deepEqual(banc.rpcs.at(-1).args.p, { envois_actifs: true, lien_linkedin: "https://www.linkedin.com/company/passio/" }, "un champ hors liste n'est jamais transmis");
  assert.equal((await appeler("", { corps: { action: "regler", lien_video: "javascript:alert(1)" } })).status, 400);
  assert.equal((await appeler("", { corps: { action: "inconnue" } })).status, 400);
});

// Jeton FICTIF au format JWT : seule sa charge (`aal`) est lue par aalDuJeton, après getUser (doublé ici).
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jetonFictif = (aal) => `Bearer ${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: "u1", aal })}.signature-fictive`;
const AAL1 = { Authorization: jetonFictif("aal1") };
const AAL2 = { Authorization: jetonFictif("aal2") };

test("⑦ pilote avec PILOTAGE_EXIGER_AAL2=1 : sans le niveau aal2, refus 403 AVANT toute opération ; avec, état et réglages nominaux", async () => {
  const OPT = { PILOTAGE_EMAILS: EDITEUR.email, PILOTAGE_EXIGER_AAL2: "1" };
  for (const corps of [{ action: "etat" }, { action: "regler", envois_actifs: true }]) {
    for (const entetes of [AAL1, {}, { Authorization: "Bearer illisible" }]) {
      await remettre({ user: EDITEUR, env: OPT });
      const r = await appeler("", { corps, entetes });
      assert.equal(r.status, 403, `${corps.action} sans aal2`);
      assert.equal(r.corps.error, "Second facteur requis.");
      assert.deepEqual(banc.rpcs, [], "aucune opération métier sans le second facteur");
    }
  }
  await remettre({ user: EDITEUR, env: { ...OPT, COMMERCIAL_BREVO_API_KEY: "k" } });
  const e = await appeler("", { corps: { action: "etat" }, entetes: AAL2 });
  assert.equal(e.status, 200); assert.equal(e.corps.fournisseur, "brevo");
  assert.deepEqual(noms(), ["commercial_etat"]);
  await remettre({ user: EDITEUR, env: OPT });
  const r = await appeler("", { corps: { action: "regler", envois_actifs: true }, entetes: AAL2 });
  assert.equal(r.status, 200);
  assert.deepEqual(banc.rpcs, [{ nom: "commercial_regler", args: { p: { envois_actifs: true } } }]);
});

test("⑦bis option active : sans session 401, hors rôle 403 (même avec aal2) — priorités inchangées", async () => {
  await remettre({ env: { PILOTAGE_EXIGER_AAL2: "1" } });
  const sans = await appeler("", { corps: { action: "etat" }, entetes: AAL2 });
  assert.equal(sans.status, 401); assert.equal(sans.corps.error, "Non authentifié");
  await remettre({ user: { id: "x", email: "quelquun@exemple.fr", email_confirmed_at: "2026-01-01" }, env: { PILOTAGE_EXIGER_AAL2: "1" } });
  const autre = await appeler("", { corps: { action: "regler", envois_actifs: true }, entetes: AAL2 });
  assert.equal(autre.status, 403); assert.equal(autre.corps.error, "Réservé au compte de l'éditeur.");
  assert.deepEqual(banc.rpcs, []);
});

test("⑦ter option active : passage, ingestion, désinscription et webhook fonctionnent sans second facteur", async () => {
  const OPT = { env: { PILOTAGE_EXIGER_AAL2: "1" } };
  await remettre(OPT);
  assert.equal((await appeler("", { corps: { action: "passage" }, entetes: { "x-passio-veille": "secret-veille" } })).status, 200);
  await remettre(OPT);
  const ing = await appeler("", { corps: { action: "ingerer", lot: [{ nom: "Club" }] }, entetes: { "x-passio-commercial": JETON } });
  assert.equal(ing.status, 200); assert.equal(ing.corps.ajoutes, 1);
  await remettre(OPT);
  const s = await M_COMMERCIAL.signer("secret-veille", PID);
  const desabo = await appeler(`?desinscription=${PID}&s=${s}`, { methode: "GET" });
  assert.equal(desabo.status, 302); assert.match(desabo.entetes.get("Location"), /etat=ok/);
  await remettre(OPT);
  const wh = await appeler(`?webhook=${JETON_WH}`, { corps: [{ event: "delivered", "message-id": "<m>" }] });
  assert.equal(wh.status, 200); assert.equal(wh.corps.traites, 1);
});
