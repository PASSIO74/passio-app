// Agent d'acquisition (issue #1249) — le cœur PUR du worker de découverte
// (`supabase/functions/_shared/acquisition.js`), sur données SYNTHÉTIQUES
// uniquement : aucune organisation réelle, aucun contact, aucun réseau.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  LIMITES, MODE_INITIAL, etatConfiguration, prendreVerrou, dedupliquer, cleOrganisation, cleIdempotence,
  invitationVerifiee, eligibleEnvoi, planifierExecution, majDisjoncteur, disjoncteurOuvert, issueEnvoi,
  reemissionAutorisee, transition, composerProposition, sourceAutorisee, robotsAutorise, backoff,
  resumeSupervision, aEffacer, LIEN_APP, LIEN_PRESENTATION,
} from "../../supabase/functions/_shared/acquisition.js";

const T = Date.parse("2026-12-12T10:00:00Z");
const CONFIG_ENVOI = { mode: "envoi", fournisseurEnvoiConfigure: true, fournisseurEnvoiValide: true, registreCampagnesLisible: true, basculeChatgptCoordonnee: true };
// Instantané synthétique explicitement complet ; jamais de zéro implicite en production.
const CONTROLES = { oppositions: [], dejaSollicites: [], envoyes24h: 0, rebonds24h: 0, plaintes24h: 0, disjoncteur: { erreurs: 0, ouvertJusqua: 0 } };
const planSynthetique = (etat, porteur, maintenant) => planifierExecution({ ...CONTROLES, ...etat }, porteur, maintenant);
const INV = { type: "appel_partenariats", pertinent: true, preuveSource: "page-partenaires", constateLe: "2026-12-01", preuveEmpreinte: "abc123" };
const cand = (i, extra = {}) => ({ cle: "org_synth" + i, etat: "eligible", invitation: INV, canalEnvoi: { type: "formulaire" }, passion: "petanque", region: "ARA", ...extra });

test("① dry-run : le mode initial est la découverte, et il n'envoie RIEN", () => {
  assert.equal(MODE_INITIAL, "decouverte");
  const c = etatConfiguration({});
  assert.equal(c.mode, "decouverte"); assert.equal(c.envoiPossible, false);
  assert.match(c.libelle, /Découverte seule/);
  // Tout configuré, mais mode découverte : toujours aucun envoi.
  const plan = planSynthetique({ config: { ...CONFIG_ENVOI, mode: "decouverte" }, candidats: [cand(1), cand(2)] }, "w1", T);
  assert.equal(plan.execute, true);
  assert.deepEqual(plan.envois, []);
  assert.equal(eligibleEnvoi(cand(1), { config: c }).ok, false);
});

test("② un adaptateur présent ne vaut pas capacité d'envoi : il faut la validation ET le registre ET la bascule", () => {
  for (const manque of ["fournisseurEnvoiConfigure", "fournisseurEnvoiValide", "registreCampagnesLisible", "basculeChatgptCoordonnee"]) {
    const c = etatConfiguration({ ...CONFIG_ENVOI, [manque]: false });
    assert.equal(c.envoiPossible, false, manque + " absent → aucun envoi");
    assert.ok(c.manques.length >= 1);
  }
  // Une valeur « truthy » (une chaîne) n'est pas une validation.
  assert.equal(etatConfiguration({ ...CONFIG_ENVOI, fournisseurEnvoiValide: "oui" }).envoiPossible, false);
  assert.equal(etatConfiguration(CONFIG_ENVOI).envoiPossible, true);
});

test("③ arrêt d'urgence et pause : aucune exécution, quel que soit le mode demandé", () => {
  const c = etatConfiguration({ ...CONFIG_ENVOI, arretUrgence: true });
  assert.equal(c.mode, "arret"); assert.equal(c.envoiPossible, false);
  assert.equal(planSynthetique({ config: { ...CONFIG_ENVOI, arretUrgence: true }, candidats: [cand(1)] }, "w1", T).execute, false);
  assert.equal(planSynthetique({ config: { mode: "arret" }, candidats: [cand(1)] }, "w1", T).raison, "en pause");
});

test("④ verrou concurrent : un seul exécutant ; un bail expiré se reprend après coupure", () => {
  const tenu = { porteur: "A", jusqua: T + 1000 };
  assert.equal(prendreVerrou(tenu, "B", T).ok, false);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, verrou: tenu, candidats: [cand(1)] }, "B", T).execute, false);
  const r = prendreVerrou({ porteur: "A", jusqua: T - 1 }, "B", T);
  assert.equal(r.ok, true); assert.equal(r.repris, true);
  assert.equal(r.verrou.jusqua, T + LIMITES.leaseMs);
  // Le même porteur renouvelle son propre bail.
  assert.equal(prendreVerrou(tenu, "A", T).ok, true);
});

test("⑤ redémarrage : un envoi interrompu devient incertain et n'est jamais réémis", () => {
  const plan = planSynthetique({ config: CONFIG_ENVOI, verrou: { porteur: "A", jusqua: T - 1 }, candidats: [cand(1, { etat: "envoi_en_cours" })] }, "B", T);
  assert.deepEqual(plan.envois, []);
  assert.equal(plan.qualifications[0].etat, "incertain");
  assert.ok(plan.journal.some((l) => /reprise après coupure/.test(l)));
  assert.equal(issueEnvoi(null), "incertain", "timeout : incertain");
  assert.equal(issueEnvoi({ statut: "accepte" }), "incertain", "accepté sans identifiant : incertain");
  assert.equal(issueEnvoi({ statut: "accepte", identifiant: "m1" }), "envoye");
  assert.equal(issueEnvoi({ statut: "refuse_fournisseur" }), "erreur");
  assert.equal(reemissionAutorisee("incertain"), false);
  assert.equal(reemissionAutorisee("envoye"), false);
  assert.equal(transition("envoi_en_cours", "eligible").ok, false);
  assert.equal(transition("incertain", "envoi_en_cours").ok, false);
  assert.equal(transition("oppose", "eligible").ok, false);
});

test("⑥ déduplication par organisation : casse, accents, formes juridiques, www", () => {
  const l = dedupliquer([
    { nom: "Club de Pétanque d'Annecy", source: "s1" },
    { nom: "club de petanque annecy", source: "s2" },
    { nom: "Autre Asso", url: "https://www.exemple-asso.test/contact", source: "s1" },
    { nom: "Autre Association (nouveau nom)", domaine: "exemple-asso.test", source: "s3" },
    { nom: "" },
  ]);
  assert.equal(l.length, 2);
  assert.deepEqual(l[0].sources, ["s1", "s2"]);
  assert.deepEqual(l[1].sources, ["s1", "s3"]);
  assert.equal(cleOrganisation({}), null);
  // Une seule proposition par organisation, à vie : la clé d'idempotence est déterministe.
  assert.equal(cleIdempotence("org_x"), cleIdempotence("org_x"));
  assert.notEqual(cleIdempotence("org_x"), cleIdempotence("org_y"));
  const plan = planSynthetique({ config: CONFIG_ENVOI, candidats: [cand(1), cand(1)] }, "w1", T);
  assert.equal(plan.envois.length, 1, "le même candidat deux fois dans la file : un seul envoi");
});

test("⑦ invitation vérifiée : sans preuve complète ou pertinente, qualification sans envoi", () => {
  assert.equal(invitationVerifiee(null).ok, false);
  assert.equal(invitationVerifiee({ ...INV, preuveEmpreinte: "" }).ok, false);
  assert.equal(invitationVerifiee({ ...INV, pertinent: false }).ok, false);
  assert.equal(invitationVerifiee({ ...INV, type: "devine" }).ok, false);
  assert.equal(invitationVerifiee({ type: "consentement", preuveSource: "formulaire", constateLe: "2026-12-01", preuveEmpreinte: "x" }).ok, true);
  const plan = planSynthetique({ config: CONFIG_ENVOI, candidats: [cand(1, { etat: "qualifie", invitation: null }), cand(2, { etat: "qualifie" })] }, "w1", T);
  assert.deepEqual(plan.qualifications.map((q) => q.etat), ["sans_invitation", "eligible"]);
  assert.deepEqual(plan.envois, [], "une qualification n'envoie pas dans la même exécution");
});

test("⑧ refus, opposition, réponses et déjà sollicités : jamais d'envoi", () => {
  const ctx = { ...CONTROLES, oppositions: new Set(), dejaSollicites: new Set(), envoyesExecution: 0, config: etatConfiguration(CONFIG_ENVOI), maintenant: T };
  assert.equal(eligibleEnvoi(cand(1), { ...ctx, oppositions: new Set(["org_synth1"]) }).raison, "organisation opposée");
  assert.equal(eligibleEnvoi(cand(1), { ...ctx, dejaSollicites: new Set(["org_synth1"]) }).raison, "organisation déjà sollicitée");
  assert.equal(eligibleEnvoi(cand(1, { refus: true }), ctx).ok, false);
  assert.equal(eligibleEnvoi(cand(1, { rebond: true }), ctx).ok, false);
  assert.equal(eligibleEnvoi(cand(1, { canalEnvoi: { prive: true } }), ctx).ok, false, "adresse privée : refus");
  const plan = planSynthetique({ config: CONFIG_ENVOI, oppositions: ["org_synth1"], dejaSollicites: ["org_synth2"], candidats: [cand(1), cand(2), cand(3)] }, "w1", T);
  assert.deepEqual(plan.envois.map((e) => e.cle), ["org_synth3"]);
  assert.deepEqual(plan.qualifications, [{ cle: "org_synth1", etat: "oppose" }]);
});

test("⑨ quotas : 5 par exécution, 20 sur 24 h, arrêt sur rebond ou plainte", () => {
  const huit = Array.from({ length: 8 }, (_, i) => cand(i));
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: huit }, "w1", T).envois.length, 5);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: huit, envoyes24h: 18 }, "w1", T).envois.length, 2);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: huit, envoyes24h: 20 }, "w1", T).envois.length, 0);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: huit, rebonds24h: 1 }, "w1", T).envois.length, 0);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: huit, plaintes24h: 1 }, "w1", T).envois.length, 0);
});

test("⑩ erreurs fournisseur : le disjoncteur s'ouvre après 3 et bloque l'envoi", () => {
  let d = majDisjoncteur(null, "erreur", T);
  d = majDisjoncteur(d, "erreur", T);
  assert.equal(disjoncteurOuvert(d, T), false);
  d = majDisjoncteur(d, "erreur", T);
  assert.equal(disjoncteurOuvert(d, T), true);
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, disjoncteur: d, candidats: [cand(1)] }, "w1", T).envois.length, 0);
  assert.equal(disjoncteurOuvert(d, T + LIMITES.disjoncteurPauseMs + 1), false);
  assert.deepEqual(majDisjoncteur(d, "ok", T), { erreurs: 0, ouvertJusqua: 0 });
});

test("⑪ sources : publiques, conditions vérifiées, organisations seulement, robots et backoff", () => {
  const ok = { publique: true, usageAutorise: true, conditionsVerifieesLe: "2026-12-01", portee: "organisation" };
  assert.equal(sourceAutorisee(ok).ok, true);
  assert.equal(sourceAutorisee({ ...ok, portee: "membres" }).ok, false);
  assert.equal(sourceAutorisee({ ...ok, authentification: true }).ok, false, "accès par compte : refus");
  assert.equal(sourceAutorisee({ ...ok, usageAutorise: undefined }).ok, false);
  const robots = [{ chemin: "/", type: "allow" }, { chemin: "/membres", type: "disallow" }];
  assert.equal(robotsAutorise(robots, "/membres/liste"), false);
  assert.equal(robotsAutorise(robots, "/associations"), true);
  assert.equal(backoff(0), 0); assert.equal(backoff(1), 60e3); assert.equal(backoff(3), 240e3);
  assert.equal(backoff(100), LIMITES.backoffMaxMs);
});

test("⑫ proposition : courte, signée, les deux liens, sortie de refus, rien d'externe", () => {
  const p = composerProposition({ organisation: "Asso <script>Test", passion: "astronomie", signataire: "Le fondateur", lienRefus: "https://passio-app.netlify.app/refus/opaque" });
  assert.equal(p.ok, true);
  assert.ok(p.corps.includes(LIEN_APP)); assert.ok(p.corps.includes(LIEN_PRESENTATION));
  assert.match(p.corps, /Ne plus recevoir/);
  assert.match(p.corps, /ne vous relancerai pas/);
  assert.doesNotMatch(p.corps + p.objet, /[<>€$]/);
  assert.deepEqual(p.piecesJointes, []);
  assert.ok(p.corps.length < 900);
  assert.equal(composerProposition({ organisation: "A", passion: "b", signataire: "c" }).ok, false, "sans sortie de refus : rien");
});

test("⑬ supervision : des nombres, jamais un contact ; battement absent ≠ vivant", () => {
  const r = resumeSupervision([cand(1, { contact: "canal-prive-synthetique" }), cand(2, { etat: "envoye" }), { etat: "inconnu" }], { battement: null, maintenant: T });
  assert.equal(r.parEtat.eligible, 1); assert.equal(r.parEtat.envoye, 1);
  assert.equal(r.invitationsVerifiees, 2); assert.equal(r.acceptes, 1);
  assert.equal(r.battement, "jamais");
  assert.doesNotMatch(JSON.stringify(r), /canal-prive-synthetique|org_synth/);
  assert.equal(resumeSupervision([], { battement: { le: T - 60e3 }, maintenant: T }).battement, "vivant");
  assert.equal(resumeSupervision([], { battement: { le: T - 3600e3 }, maintenant: T }).battement, "arrete");
});

test("⑭ absence de secrets : le module ne lit aucun environnement et ne recopie aucune valeur", () => {
  const src = fs.readFileSync(new URL("../../supabase/functions/_shared/acquisition.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /Deno\.env|process\.env|service_role|fetch\(|eyJ[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{8,}/);
  const c = etatConfiguration({ ...CONFIG_ENVOI, fournisseurEnvoiConfigure: "valeur-secrete-synthetique" });
  assert.doesNotMatch(JSON.stringify(c), /valeur-secrete-synthetique/);
});

test("⑮ conservation : un qualifié jamais sollicité s'efface, une trace d'envoi ou d'opposition reste", () => {
  const vieux = T - (LIMITES.conservationJoursSansSuite + 1) * 864e5;
  assert.equal(aEffacer({ etat: "qualifie", majLe: vieux }, T), true);
  assert.equal(aEffacer({ etat: "qualifie", majLe: T }, T), false);
  assert.equal(aEffacer({ etat: "envoye", majLe: vieux }, T), false);
  assert.equal(aEffacer({ etat: "oppose", majLe: vieux }, T), false);
});

test("⑯ registre et compteurs incomplets ou invalides : zéro envoi", () => {
  const etat = { ...CONTROLES, config: CONFIG_ENVOI, candidats: [cand(1)] };
  assert.equal(planifierExecution({ config: CONFIG_ENVOI, candidats: etat.candidats }, "w1", T).envois.length, 0);
  for (const cle of Object.keys(CONTROLES)) {
    assert.equal(planifierExecution({ ...etat, [cle]: undefined }, "w1", T).envois.length, 0, cle);
    assert.equal(planifierExecution({ ...etat, [cle]: null }, "w1", T).envois.length, 0, cle);
  }
  for (const invalide of [-1, 0.1, NaN, Infinity, "0"]) {
    assert.equal(planifierExecution({ ...etat, envoyes24h: invalide }, "w1", T).envois.length, 0);
  }
  assert.equal(planifierExecution({ ...etat, oppositions: {} }, "w1", T).envois.length, 0);
  assert.equal(planifierExecution({ ...etat, oppositions: [null] }, "w1", T).envois.length, 0);
  assert.equal(planifierExecution({ ...etat, envoyes24h: 19 }, "w1", T).envois.length, 1);
});

test("⑰ doublons contradictoires : le statut bloquant gagne dans les deux ordres", () => {
  for (const etat of ["envoi_en_cours", "envoye", "incertain", "repondu", "refuse", "rebond", "plainte", "oppose"]) {
    const a = cand(1), b = cand(1, { etat });
    for (const candidats of [[a, b], [b, a]]) {
      assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats }, "w1", T).envois.length, 0, etat);
    }
  }
  assert.equal(planSynthetique({ config: CONFIG_ENVOI, candidats: [cand(1, { plainte: true })] }, "w1", T).envois.length, 0);
});
