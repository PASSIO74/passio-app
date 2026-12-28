// L'essai long (2026-12-28) : un profil figé, un seul lieu d'exécution, un bilan qui ne dit que des nombres.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STAGING_REF, LIMITES, ENDURANCE, optionsBanc, verifierLieu, tranchesEndurance, codeTransport, bilanEndurance } from "../../scripts/lib/charge-realiste.mjs";
import { executer } from "../../scripts/charge-realiste.mjs";

const cible = ["--projet", STAGING_REF];
const bon = { GITHUB_ACTIONS: "true", CI: "true", GITHUB_WORKFLOW_REF: ENDURANCE.workflow, GITHUB_EVENT_NAME: "workflow_dispatch" };

test("le profil est figé : 160 personnes, 45 minutes, copie seulement, aucun autre réglage", () => {
  const o = optionsBanc([...cible, "--endurance"]);
  assert.deepEqual([o.paliers, o.duree, o.comptesDistincts, o.pages], [[160], 2700, 160, [20]]);
  assert.equal(o.limites, ENDURANCE.limites);
  for (const plus of [["--paliers", "200"], ["--duree", "90"], ["--pages", "20"], ["--prevol"], ["--scenario", "lecture"], ["--lecture-cartes", "rpc"]])
    assert.throws(() => optionsBanc([...cible, "--endurance", ...plus]), /ENDURANCE_FIGEE/);
  assert.throws(() => optionsBanc(["--projet", "njkiyoklssvefstljemx", "--endurance"]), /CIBLE_HORS_STAGING/);
  // Le banc ordinaire ne gagne rien : ni durée, ni palier, ni budget.
  assert.throws(() => optionsBanc([...cible, "--duree", "2700"]), /DUREE_HORS/);
  assert.throws(() => optionsBanc([...cible, "--paliers", "160"]), /PALIERS_INVALIDES/);
  assert.equal(optionsBanc(cible).limites, LIMITES);
});

test("le lieu : l'essai long dans SON workflow lancé à la main, le reste jamais en CI", async () => {
  verifierLieu(true, bon); verifierLieu(undefined, {});
  assert.throws(() => verifierLieu(false, bon), /EXECUTION_CI_INTERDITE/);
  assert.throws(() => verifierLieu(true, {}), /ENDURANCE_HORS_WORKFLOW/);
  for (const [k, v] of [["GITHUB_EVENT_NAME", "push"], ["GITHUB_WORKFLOW_REF", ENDURANCE.workflow.replace("main", "x")], ["GITHUB_WORKFLOW_REF", ENDURANCE.workflow.replace("essai-endurance", "deploy")]])
    assert.throws(() => verifierLieu(true, { ...bon, [k]: v }), /ENDURANCE_HORS_WORKFLOW/);
  const fetchAvant = globalThis.fetch, refAvant = process.env.GITHUB_WORKFLOW_REF; let appels = 0;
  globalThis.fetch = async () => { appels++; throw new Error("RESEAU_INTERDIT"); };
  delete process.env.GITHUB_WORKFLOW_REF;
  try {
    await assert.rejects(executer({ ...optionsBanc([...cible, "--endurance"]), executer: true, sortie: "/tmp/jamais-ecrit.json" }), /ENDURANCE_HORS_WORKFLOW/);
    assert.equal((await executer(optionsBanc([...cible, "--endurance"]))).duree, 2700);
    assert.equal(appels, 0);
  } finally { globalThis.fetch = fetchAvant; if (refAvant !== undefined) process.env.GITHUB_WORKFLOW_REF = refAvant; }
});

test("le workflow : à la main, sur main, sous le verrou de la copie, sans dépendance installée", () => {
  const y = readFileSync(new URL("../../.github/workflows/essai-endurance.yml", import.meta.url), "utf8").replace(/^\s*#.*$/gm, "");
  assert.match(y, /^on:\n  workflow_dispatch:\n\n/m);
  assert.doesNotMatch(y, /schedule:|push:|pull_request|inputs:|npm |npx /);
  assert.match(y, /group: passio-e2e-prod\n  cancel-in-progress: false\n  queue: max/);
  assert.match(y, /github\.ref == 'refs\/heads\/main'/);
  assert.match(y, new RegExp(`--projet ${STAGING_REF} --endurance --executer`));
  assert.deepEqual([...y.matchAll(/secrets\.(\w+)/g)].map(m => m[1]), ["STAGING_SERVICE_ROLE_KEY"]);
  // Le job doit survivre à la campagne ET au nettoyage : tué avant, il laisserait ses comptes.
  assert.ok(Number(/timeout-minutes: (\d+)/.exec(y)[1]) * 60000 >= ENDURANCE.limites.dureeCampagneMs * 2);
});

test("le bilan date la PREMIÈRE connexion perdue par l'heure, pas par l'ordre d'ouverture", () => {
  const c = (erreurLe, erreur) => ({ erreur, erreurLe });
  assert.match(bilanEndurance({ paliers: [], connexionsRealtime: [c("2026-12-28T20:09:00Z", "B"), c("2026-12-28T20:01:00Z", "A"), {}], nettoyage: { ok: true } }), /en erreur : 2 \(première : A,/);
});

test("les tranches disent QUAND, et le code de transport est une liste fermée", () => {
  const debut = Date.parse("2026-12-28T20:00:00Z"), a = (min, plus = {}) => ({ type: "http", phase: "mesure", ok: true, ms: 10, date: new Date(debut + min * 60000).toISOString(), ...plus });
  const t = tranchesEndurance([a(0), a(4.9), a(11, { ok: false, motif: "ERREUR_INTERNE_OU_RESEAU", codeTransport: "ECONNRESET" }), a(1, { phase: "echauffement" }), a(1, { type: "parcours" })], debut);
  assert.deepEqual(t.map(x => [x.minute, x.requetes, x.erreurs]), [[0, 2, 0], [5, 0, 0], [10, 1, 1]]);
  assert.deepEqual(t[2].transport, { ECONNRESET: 1 });
  assert.equal(codeTransport({ cause: { code: "UND_ERR_SOCKET" } }), "UND_ERR_SOCKET");
  assert.equal(codeTransport({ code: "secret-dans-un-message" }), null);
  assert.equal(codeTransport(null), null);
});

test("le bilan public ne laisse sortir aucun identifiant, et un nettoyage raté se voit", () => {
  const stats = { erreurs: 1, tentatives: 9, succes: 8, p50Ms: 1, p95Ms: 2, p99Ms: 3 };
  const palier = { verdict: { ok: false, motifs: ["PALIER_INCOMPLET"] }, http: stats, messages: stats, publications: stats, dureeMuraleMs: 60000,
    temoinReseau: { sondes: 4, echecs: [{ date: "2026-12-28T20:00:00Z", code: "ECONNRESET" }] }, tranches: tranchesEndurance([], 0) };
  const r = { campagne: "capacite_1", paliers: [palier], connexionsRealtime: [{ compte: 7, erreur: "REALTIME_SOCKET_FERMEE", erreurLe: "x" }], nettoyage: { ok: true } };
  const texte = bilanEndurance(r);
  assert.match(texte, /Non tenu/); assert.match(texte, /1 échec\(s\) sur 4/); assert.match(texte, /Nettoyage complet/);
  assert.match(bilanEndurance({ campagne: "capacite_1", paliers: [], erreur: "HTTP_429", nettoyage: { ok: false, erreurs: [] } }), /Aucune mesure[\s\S]*HTTP_429[\s\S]*INCOMPLET, campagne capacite_1/);
});
