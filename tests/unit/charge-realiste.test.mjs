import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import { optionsBanc, emailCapacite, DOMAINE_CAPACITE, STAGING_REF, LIMITES, Budget, comptesPourPalier, abonnements,
  partenaire, actionPrevue, pausePrevue, decalageInitial, statistiques, mixObserve, verdictPalier, Sondes,
  postPourLike, aimerEtRetirer, delaiFixture, DisponibiliteRealtime,
  PROFIL_REALTIME, LIKES_VISIBLES, compteurHead, pauseCompteurs, pauseCompteursAdaptative, compteursProchainPas,
  CADENCES_COMPTEURS, CADENCE_COMPTEURS, decalageInitialCompteurs, familleFrameRealtime,
  verdictAvecCompteurs, qualifierMinuteurs, verifierDureeMesure, MARGE_FIN_MESURE_MS } from "../../scripts/lib/charge-realiste.mjs";
import { executer } from "../../scripts/charge-realiste.mjs";
import { verdictReponse } from "../../scripts/charge-verdict.mjs";
import PassioCartesFil from "../../js/fil-cartes.js";

const cible = ["--projet", STAGING_REF];
test("le sélecteur réel de purge E2E ignore les comptes du domaine capacité, même pendant la CI", async () => {
  const campagne = "capacite_1789931280746_b9ae922b";
  const email = emailCapacite(campagne, 199);
  assert.equal(email, `${campagne}_199@passio-capacite.test`);
  assert.equal(DOMAINE_CAPACITE, "passio-capacite.test");
  assert.throws(() => emailCapacite(campagne, 200), /IDENTITE_CAPACITE/);
  assert.throws(() => emailCapacite("une_autre_campagne", 0), /IDENTITE_CAPACITE/);
  const source = readFileSync(new URL("../../scripts/purge-e2e-rest.js", import.meta.url), "utf8");
  const comptesSource = readFileSync(new URL("../e2e/compte-e2e.js", import.meta.url), "utf8");
  const domaine = /const DOMAINE_E2E = "([^"]+)"/.exec(comptesSource)?.[1];
  const debut = source.indexOf("async function comptesE2E(cfg)"), fin = source.indexOf("/** Filtre PostgREST", debut);
  assert.ok(domaine && debut >= 0 && fin > debut, "le sélecteur doit être extrait, jamais remplacer sa règle par une copie");
  let appels = 0;
  // Seulement la fonction de sélection du vrai script, jamais son IIFE de
  // suppression. fetch est local et rend trois fixtures, sans aucun réseau.
  const selection = await runInNewContext(source.slice(debut, fin) + '\ncomptesE2E({ url: "https://test.invalid" });', {
    DOMAINE_E2E: domaine, entetes: () => ({}),
    fetch: async () => { appels++; return { ok: true, json: async () => ({ users: [
      { id: "capacite", email }, { id: "e2e", email: `e2e_test@${domaine}` },
      { id: "autre", email: "personne@example.test" },
    ] }) }; },
  });
  assert.deepEqual(Array.from(selection), ["e2e"]);
  assert.equal(appels, 1);
});

test("la production, les autres projets et les plafonds excessifs sont refusés avant tout réseau", async () => {
  for (const ref of ["njkiyoklssvefstljemx", "aaaaaaaaaaaaaaaaaaaa", "", STAGING_REF + ".evil"]) {
    assert.throws(() => optionsBanc(["--projet", ref]), /CIBLE_|VALEUR_/);
  }
  for (const args of [["--paliers", "201"], ["--paliers", "25,25"], ["--paliers", "100,50"],
    ["--duree", "180"], ["--duree", "161"], ["--duree", "0"], ["--duree", "NaN"], ["--executer"], ["--scenario", "prod"]]) {
    assert.throws(() => optionsBanc([...cible, ...args]));
  }
  await assert.rejects(executer({ ...optionsBanc(cible), projet: "njkiyoklssvefstljemx" }), /CIBLE_/);
  assert.equal(optionsBanc([...cible, "--duree", "160"]).duree, 160);
});

test("le mode plan et le plan de prévol ne lisent aucune clé et n'appellent pas fetch", async () => {
  const original = globalThis.fetch; let appels = 0;
  globalThis.fetch = async () => { appels++; throw new Error("RESEAU_INTERDIT"); };
  try {
    const plan = await executer(optionsBanc(cible));
    assert.equal(plan.plan, true); assert.equal(plan.comptesDistincts, 200);
    assert.deepEqual(plan.pages, [60, 20]);
    const prevol = await executer(optionsBanc([...cible, "--prevol"]));
    assert.equal(prevol.comptesDistincts, 2); assert.equal(appels, 0);
  } finally { globalThis.fetch = original; }
});

test("page 20 seule reste une variante dans le plan exécutable, les autres séquences sont refusées", async () => {
  assert.deepEqual(optionsBanc(cible).pages, [60, 20]);
  assert.deepEqual(optionsBanc([...cible, "--pages", "60,20"]).pages, [60, 20]);
  const original = globalThis.fetch; let appels = 0;
  globalThis.fetch = async () => { appels++; throw new Error("RESEAU_INTERDIT"); };
  try {
    const plan = await executer(optionsBanc([...cible, "--pages", "20", "--paliers", "200", "--duree", "90"]));
    assert.equal(plan.plan, true);
    assert.deepEqual(plan.pages, [20]);
    assert.equal(plan.lectureCartes, "complete");
    assert.equal(optionsBanc([...cible, "--pages", "20", "--lecture-cartes", "compacte"]).lectureCartes, "compacte");
    assert.equal(optionsBanc([...cible, "--pages", "20", "--lecture-cartes", "rpc"]).lectureCartes, "rpc");
    assert.deepEqual(plan.paliers, [200]);
    assert.deepEqual(plan.limites, LIMITES);
    assert.equal(plan.comptesDistincts, 200);
    assert.equal(appels, 0);
  } finally { globalThis.fetch = original; }
  for (const pages of ["60", "20,60", "20,20", "60,20,20", "10", "020", "20 ", "60, 20"]) {
    assert.throws(() => optionsBanc([...cible, "--pages", pages]), /PAGES_INVALIDES/);
  }
});

test("200 personnes exigent 200 identités ; impossible de recycler un pool de 100 comptes", () => {
  const cent = Array.from({ length: 100 }, (_, i) => ({ id: `personne_${i}` }));
  assert.throws(() => comptesPourPalier(cent, 200), /COMPTES_NON_DISTINCTS/);
  assert.throws(() => comptesPourPalier([...cent, ...cent], 200), /COMPTES_NON_DISTINCTS/);
  const deuxCents = Array.from({ length: 200 }, (_, i) => ({ id: `personne_${i}` }));
  assert.equal(new Set(comptesPourPalier(deuxCents, 200).map(c => c.id)).size, 200);
});

test("les partenaires de messagerie sont distincts et connectés même au palier impair 25", () => {
  for (const taille of [2, 25, 50, 100, 125, 150, 175, 200]) for (let i = 0; i < taille; i++) {
    const autre = partenaire(i, taille);
    assert.notEqual(autre, i); assert.ok(autre >= 0 && autre < taille);
  }
  for (const taille of [25, 125, 175]) {
    assert.equal(partenaire(taille - 1, taille), 0);
    const paires = new Set(Array.from({ length: taille }, (_, i) => [i, partenaire(i, taille)].sort((a, b) => a - b).join("_")));
    assert.equal(paires.size, Math.ceil(taille / 2));
  }
  for (const taille of [125, 150, 175]) assert.equal(optionsBanc([...cible, "--paliers", String(taille)]).comptesDistincts, taille);
  assert.equal(optionsBanc(cible).fraicheurLikes, "fil");
  assert.equal(optionsBanc([...cible, "--fraicheur-likes", "independante"]).fraicheurLikes, "independante");
  assert.throws(() => optionsBanc([...cible, "--fraicheur-likes", "autre"]), /FRAICHEUR_LIKES_INVALIDE/);
});

test("sans-cdc (défaut depuis la migration du 2026-11-09) : AUCUNE liaison ; transition5 : cinq ; R25 : jamais conv_members ni notifications", () => {
  assert.equal(PROFIL_REALTIME, "sans-cdc");
  assert.deepEqual(abonnements("compte-test"), [], "le client d'après la migration ne rejoint plus realtime:db");
  const subscriptions = abonnements("compte-test", "transition5");
  assert.equal(subscriptions.length, 5);
  assert.equal(new Set(subscriptions.map(s => s.table)).size, 4);
  const legacy = abonnements("compte-test", "legacy12");
  assert.equal(legacy.length, 10);
  // Le contenu poussé à TOUS les connectés est sorti : profils, publications, lives (et les likes, dès le 2026-09-20).
  assert.deepEqual(subscriptions, legacy.filter(s => !["post_likes", "profiles", "posts", "video_lives"].includes(s.table)));
  assert.equal(subscriptions.some(s => ["profiles", "posts", "video_lives", "post_likes"].includes(s.table)), false);
  assert.equal(subscriptions.some(s => ["conv_messages", "telemetry_events"].includes(s.table)), false);
  // ⚠️ R25 (2026-11-03) : ces deux tables sont HORS publication. Une liaison vers
  // elles ferait échouer le join ENTIER du canal (Realtime crée ses liaisons en une
  // transaction) ; leurs INSERT arrivent par broadcast sur user:<uid>. Les deux
  // profils, l'ancien compris : `legacy12` ne joindrait plus du tout.
  for (const profil of [subscriptions, legacy]) {
    assert.equal(profil.some(s => ["conv_members", "notifications"].includes(s.table)), false);
    assert.equal(profil.some(s => s.filter), false, "plus aucune liaison filtrée : les deux filtrées étaient celles de R25");
  }
});

test("les scénarios comparés ont les mêmes pauses ; la lecture ne produit pas d'écriture mesurée", () => {
  const ecritures = new Set(["message", "publier", "aimer", "historique"]);
  const observees = new Set();
  for (let i = 0; i < 200; i++) for (let t = 0; t < 12; t++) {
    const pause = pausePrevue(123, i, t);
    assert.ok(pause >= 5000 && pause <= 10000);
    assert.equal(pause, pausePrevue(123, i, t));
    assert.ok(!ecritures.has(actionPrevue(i, t, "lecture")));
    observees.add(actionPrevue(i, t));
  }
  for (const action of ecritures) assert.ok(observees.has(action));
});

test("un seul budget cumule préparation, variantes et paliers, avec réserve nettoyage séparée", () => {
  let now = 0; const b = new Budget({ ...LIMITES, octets: 100, messagesRealtime: 10, requetes: 5 }, () => now);
  b.compter({ octets: 40, requetes: 1 }); b.compter({ octets: 59, requetes: 1 });
  assert.equal(b.resume().octets, 99);
  assert.throws(() => b.compter({ octets: 1 }), /BUDGET_OCTETS/);
  assert.throws(() => b.verifier(), /BUDGET_OCTETS/);
  const rt = new Budget({ ...LIMITES, messagesRealtime: 2 }); rt.compter({ messagesRealtime: 1 });
  assert.throws(() => rt.compter({ messagesRealtime: 1 }), /BUDGET_REALTIME/);
  const temps = new Budget({ ...LIMITES, dureeCampagneMs: 10 }, () => now); now = 10;
  assert.throws(() => temps.verifier(), /BUDGET_DUREE/);
  assert.equal(LIMITES.octets + LIMITES.octetsNettoyage, 200_000_000);
});

test("le p95 toutes tentatives révèle les erreurs lentes, le vide ne donne pas un palier vert", () => {
  const m = statistiques([{ ok: true, ms: 10, octets: 100 }, { ok: false, ms: 12000, motif: "HTTP_503", octets: 30 }]);
  assert.equal(m.p95Ms, 12000); assert.equal(m.p95SuccesMs, 10); assert.equal(m.tauxErreur, .5); assert.equal(m.octets, 130);
  const vide = statistiques([]);
  assert.equal(vide.p95Ms, null); assert.equal(vide.tauxErreur, null);
  assert.equal(verdictPalier({ http: vide, parcours: vide, realtime: vide, connectes: 25, attendus: 25, termine: true }).ok, false);
  const bon = statistiques([{ ok: true, ms: 20 }]);
  assert.equal(verdictPalier({ http: bon, parcours: bon, realtime: vide, connectes: 25, attendus: 25, termine: true }).ok, false);
  assert.equal(verdictPalier({ http: bon, parcours: bon, realtime: vide, connectes: 25, attendus: 25, termine: true, scenario: "lecture" }).ok, true);
  assert.equal(verdictPalier({ http: bon, parcours: bon, realtime: bon, connectes: 24, attendus: 25, termine: true }).ok, false);
});

test("la sonde armée avant POST capte une livraison précoce sans stocker le fanout étranger", async () => {
  let now = 10; const sondes = new Sondes({ delai: 100, maintenant: () => now });
  const probe = sondes.armer("dest:message:1"); now = 15;
  sondes.recevoir("autre:message:1"); assert.equal(sondes.attentes.size, 1);
  sondes.recevoir("dest:message:1");
  assert.deepEqual(await probe.promise, { ok: true, motif: null, ms: 5 });
  assert.equal(sondes.attentes.size, 0);
  const annulee = sondes.armer("dest:message:2"); annulee.annuler();
  assert.equal((await annulee.promise).motif, "ECRITURE_ECHOUEE");
  const fermee = sondes.armer("dest:message:3"); sondes.fermer();
  assert.equal((await fermee.promise).motif, "REALTIME_FERME");
});

test("recevoir des posts ne valide pas une messagerie qui n'a pas été exercée sous charge", () => {
  const bon = statistiques([{ ok: true, ms: 20 }]), vide = statistiques([]);
  const base = { http: bon, parcours: bon, realtime: bon, connectes: 25, attendus: 25, termine: true };
  const sansMessage = verdictPalier({ ...base, messages: vide });
  assert.equal(sansMessage.ok, false);
  assert.ok(sansMessage.motifs.includes("MESSAGERIE_SOUS_CHARGE_NON_VALIDEE"));
  assert.equal(verdictPalier({ ...base, messages: bon }).ok, true);
  const lent = statistiques([{ ok: true, ms: 2100 }]);
  assert.ok(verdictPalier({ ...base, messages: lent }).motifs.includes("P95_MESSAGES_SUP_2000_MS"));
});

test("un broadcast absent expire et reste une erreur, sans faux succès HTTP", async () => {
  const sondes = new Sondes({ delai: 5 });
  const result = await sondes.armer("dest:message:absent").promise;
  assert.equal(result.ok, false); assert.equal(result.motif, "REALTIME_TIMEOUT");
  assert.equal(sondes.attentes.size, 0);
});

const uidReady = "user-ready";
// Les cas CDC ci-dessous exercent le profil `transition5` (le seul, avec
// `legacy12`, qui rejoint encore `realtime:db`) : le banc sait toujours LIRE un
// canal CDC, pour comparer hors ligne.
const joinDB = { topic: "realtime:realtime:db", event: "phx_reply", ref: "1", payload: { status: "ok", response: {
  postgres_changes: abonnements(uidReady, "transition5").map((a, id) => ({ ...a, id })),
} } };
const joinUser = { topic: `realtime:user:${uidReady}`, event: "phx_reply", ref: "2", payload: { status: "ok" } };
const systemReady = { topic: "realtime:realtime:db", event: "system", payload: { extension: "postgres_changes", status: "ok" } };

test("sans-cdc : prêt dès que user:<uuid> est rejoint, sans attendre de canal CDC ni de message system", () => {
  const etat = new DisponibiliteRealtime(uidReady);
  assert.equal(etat.rejointDb, false, "le banc n'envoie pas le join de realtime:db");
  assert.equal(etat.observer(joinUser), true);
  assert.equal(etat.handlers, 0);
  const muet = new DisponibiliteRealtime(uidReady);
  assert.equal(muet.expirer(), "REALTIME_JOIN_TIMEOUT", "sans join de user:, c'est un délai, pas un CDC en retard");
  assert.equal(new DisponibiliteRealtime(uidReady, "transition5").rejointDb, true);
});

test("les deux phx_reply ne donnent pas CDC prêt ; system peut précéder ou suivre les réponses", () => {
  for (const ordre of [[joinDB, joinUser, systemReady], [systemReady, joinDB, joinUser], [joinUser, systemReady, joinDB]]) {
    const etat = new DisponibiliteRealtime(uidReady, "transition5");
    assert.equal(etat.observer(ordre[0]), false);
    assert.equal(etat.observer(ordre[1]), false);
    assert.equal(etat.observer(ordre[2]), true);
    assert.equal(etat.systemes.ok, 1); assert.equal(etat.handlers, 5); // R25 puis 2026-11-09 : les cinq liaisons de transition
  }
});

test("un signal d'un autre topic ou d'une ancienne socket ne valide pas la nouvelle connexion", () => {
  const ancien = new DisponibiliteRealtime(uidReady, "transition5"), nouveau = new DisponibiliteRealtime(uidReady, "transition5");
  for (const m of [joinDB, joinUser, systemReady]) ancien.observer(m);
  nouveau.observer(joinDB); nouveau.observer(joinUser);
  nouveau.observer({ ...systemReady, topic: joinUser.topic });
  assert.equal(ancien.pret, true); assert.equal(nouveau.pret, false);
  assert.equal(nouveau.expirer(), "REALTIME_CDC_NON_PRET");
  assert.equal(nouveau.observer(systemReady), false, "une échéance expirée ne devient pas verte tardivement");
});

test("system error invalide le CDC même si le canal reste ouvert et tous les bindings doivent correspondre", () => {
  const etat = new DisponibiliteRealtime(uidReady, "transition5");
  for (const m of [joinDB, joinUser, systemReady]) etat.observer(m);
  etat.observer({ ...systemReady, payload: { extension: "postgres_changes", status: "error" } });
  assert.equal(etat.pret, false); assert.equal(etat.erreur, "REALTIME_CDC_ERREUR");
  assert.equal(etat.systemes.error, 1);
  const faux = structuredClone(joinDB); faux.payload.response.postgres_changes[0].table = "table_fausse";
  const invalide = new DisponibiliteRealtime(uidReady, "transition5"); invalide.observer(faux);
  assert.equal(invalide.erreur, "REALTIME_HANDLERS_NON_CONFIRMES");
});

test("le contrat du banc correspond au vrai client (aucune liaison CDC) et aux constantes du produit", () => {
  // Depuis la migration du 2026-11-09 (« 📴 »), le client n'a PLUS de canal
  // `postgres_changes` : `_creerCanalDb` est partie, et aucun script de l'app ne
  // pose plus de liaison `postgres_changes`. Le profil par défaut du banc doit
  // en dire autant — sinon il mesurerait un client qui n'existe plus.
  const app = readdirSync(new URL("../../js/", import.meta.url)).filter((f) => /^app-0\d.*\.js$/.test(f));
  assert.ok(app.length === 9, "les neuf fichiers de l'app : " + app.join(", "));
  for (const f of app) {
    const source = readFileSync(new URL("../../js/" + f, import.meta.url), "utf8");
    assert.equal(/function _creerCanalDb\s*\(/.test(source), false, f + " : `_creerCanalDb` est revenue");
    assert.equal(/\.on\(\s*["']postgres_changes["']/.test(source), false, f + " : une liaison `postgres_changes` est revenue");
  }
  assert.deepEqual(abonnements("contrat-uid"), [], "le banc doit échouer si son profil diverge du vrai client");
  const likes = readFileSync(new URL("../../js/app-03-posts-vlogs.js", import.meta.url), "utf8");
  for (const [nom, valeur] of [["POST_LIKE_REFRESH_MS", LIKES_VISIBLES.fraicheurMs],
    ["POST_LIKE_REFRESH_JITTER_MS", LIKES_VISIBLES.jitterMs], ["POST_LIKE_REFRESH_MAX_POSTS", LIKES_VISIBLES.maximum],
    ["POST_LIKE_REFRESH_INITIAL_JITTER_MS", LIKES_VISIBLES.initialJitterMs]]) {
    const declaration = likes.match(new RegExp(`const ${nom} = (\\d+);`));
    assert.ok(declaration, `autorité produit manquante : ${nom}`); assert.equal(Number(declaration[1]), valeur);
  }
});

test("legacy12 et transition5 restent consultables hors ligne mais aucune exécution ne peut les choisir", async () => {
  assert.equal(optionsBanc(cible).profilRealtime, PROFIL_REALTIME);
  const plan = await executer(optionsBanc([...cible, "--profil-realtime", "legacy12"]));
  assert.equal(plan.plan, true); assert.equal(plan.profilRealtime, "legacy12");
  assert.throws(() => optionsBanc([...cible, "--profil-realtime", "legacy12", "--executer", "--sortie", "interdit.json"]), /LEGACY12_HORS_LIGNE/);
  // Contre la base migrée, le join CDC de `transition5` serait refusé : le banc le
  // prendrait pour une panne de capacité.
  assert.throws(() => optionsBanc([...cible, "--profil-realtime", "transition5", "--executer", "--sortie", "interdit.json"]), /TRANSITION5_HORS_LIGNE/);
  assert.throws(() => optionsBanc([...cible, "--profil-realtime", "9"]), /PROFIL_REALTIME_INVALIDE/);
  const legacy = new DisponibiliteRealtime(uidReady, "legacy12");
  for (const message of [joinDB, joinUser, systemReady]) legacy.observer(message);
  assert.equal(legacy.pret, false, "les cinq bindings de transition ne suffisent pas pour le contrat legacy (dix)");
  const actuel = new DisponibiliteRealtime(uidReady, "transition5");
  const trop = structuredClone(joinDB);
  trop.payload.response.postgres_changes = abonnements(uidReady, "legacy12").map((a, id) => ({ ...a, id }));
  actuel.observer(trop); assert.equal(actuel.erreur, "REALTIME_HANDLERS_NON_CONFIRMES");
});

test("HEAD exige un total exact, y compris zéro ; succès vide ou total inconnu ne passent pas", () => {
  for (const [range, n] of [["*/0", 0], ["0-0/1", 1], ["0-999/1234", 1234], ["*/42", 42]]) {
    assert.equal(compteurHead(200, range), n); assert.equal(compteurHead(206, range), n);
  }
  for (const range of [null, "", "0-0/*", "0-1/-1", "0-1/1.5", "count=12", "*/9007199254740992"]) {
    assert.throws(() => compteurHead(200, range), /HEAD_COMPTE_INVALIDE/);
  }
  for (const status of [204, 400, 401, 403, 429, 500]) assert.throws(() => compteurHead(status, "*/1"), new RegExp(`HTTP_${status}`));
});

test("le RPC groupé porte le JWT lecteur, compte les octets et refuse une réponse fausse ou trop large", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function requete("), fin = source.indexOf("async function cadencer(", debut);
  const ids = ["p1", "p2", "p3"];
  const bonnes = ids.map((post_id, likes) => ({ post_id, likes }));
  let lignes = bonnes, status = 200;
  const appels = [], mesures = [], budget = new Budget();
  const ctx = { performance, AbortController, setTimeout, clearTimeout, Buffer, verdictReponse,
    phase: "mesure", stage: { taille: 25, page: 20 }, debut: Date.now(), arret: null,
    base: "https://staging.example.test", cleAnon: "anon-factice", cleService: "service-factice", controleurs: new Set(), originesInterruption: new WeakMap(), mesures,
    octets: x => Buffer.byteLength(x), compter: q => budget.compter(q),
    attendreTableau: (min, champs) => ({ tableau: true, min, champs }), motifSur: e => e.message, URLSearchParams,
    fetch: async (url, opt) => { appels.push({ url, opt }); return new Response(JSON.stringify(lignes), { status }); },
  };
  const lire = runInNewContext(source.slice(debut, fin) + "\nlireLikesVisibles;", ctx);
  const compte = { jwt: "lecteur-factice" };
  assert.deepEqual(Object.fromEntries(await lire(compte, ids)), { p1: 0, p2: 1, p3: 2 });
  assert.equal(appels[0].opt.method, "POST");
  assert.equal(appels[0].opt.headers.Authorization, "Bearer lecteur-factice");
  assert.equal(new URL(appels[0].url).pathname, "/rest/v1/rpc/fil_likes_visibles");
  assert.deepEqual(JSON.parse(appels[0].opt.body), { _post_ids: ids });
  assert.equal(mesures[0].octets, Buffer.byteLength(appels[0].opt.body + JSON.stringify(bonnes)));
  for (lignes of [[], bonnes.slice(0, 2), [...bonnes, bonnes[0]], [bonnes[0], bonnes[0], bonnes[2]],
    [{ post_id: "autre", likes: 2 }, ...bonnes.slice(1)], [{ ...bonnes[0], likes: -1 }, ...bonnes.slice(1)],
    [{ ...bonnes[0], apercus: [] }, ...bonnes.slice(1)]]) {
    await assert.rejects(lire(compte, ids), /CONTENU_INATTENDU|COMPTEUR_VISIBLE_INVALIDE/);
    assert.equal(mesures.at(-1).ok, false);
  }
  status = 403; await assert.rejects(lire(compte, ids), /HTTP_403/);
  assert.equal(budget.requetes, mesures.length);
  assert.ok(appels.every(a => new URL(a.url).pathname.endsWith("/rpc/fil_likes_visibles")));
  assert.equal(ctx.controleurs.size, 0);
});

test("le vrai prévol maintient un like jusqu'à lecture du destinataire puis restaure le compteur", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function prevolCompteurLikes()"), fin = source.indexOf("async function palier(", debut);
  const comptes = [{ id: "auteur", index: 0, jwt: "jwt-auteur" }, { id: "destinataire", index: 1, jwt: "jwt-destinataire" }];
  const journal = new Map(), etapes = []; let count = 1, invisible = false;
  const ctx = { comptes, postsFixture: [{ id: "fixture" }], postPourLike, mutationsLikes: journal,
    sauvegarder: () => {}, attendreTableau: () => ({}),
    lireLikesVisibles: async (compte, ids) => { assert.equal(compte, comptes[1]); assert.deepEqual([...ids], ["fixture"]); etapes.push(`RPC:${count}`); return new Map([[ids[0], invisible ? 1 : count]]); },
    inserer: async (nom, table, cle, opt) => { assert.equal(opt.jwt, "jwt-auteur"); assert.equal(table, "post_likes"); assert.ok(journal.has("fixture:auteur")); count++; etapes.push("INSERT"); },
    rest: async (nom, table, params, opt) => { assert.equal(opt.methode, "DELETE"); assert.equal(opt.jwt, "jwt-auteur"); assert.equal(params.post_id, "eq.fixture"); assert.equal(params.user_id, "eq.auteur"); count--; etapes.push("DELETE"); return [{}]; },
  };
  const prevol = runInNewContext(source.slice(debut, fin) + "\nprevolCompteurLikes;", ctx);
  const result = await prevol();
  assert.deepEqual(etapes, ["RPC:1", "INSERT", "RPC:2", "DELETE", "RPC:1"]);
  assert.deepEqual([result.avant, result.ajoute, result.retire], [1, 2, 1]); assert.equal(journal.size, 0);
  invisible = true; await assert.rejects(prevol(), /COMPTEUR_AJOUT_NON_VISIBLE/);
  assert.equal(count, 1); assert.equal(journal.size, 0, "le finally retire aussi l'ajout si sa visibilité est refusée");
});

test("les frames distinguent table/opération, broadcast et protocole sans journaliser de payload", () => {
  assert.equal(familleFrameRealtime({ event: "postgres_changes", payload: { data: { table: "posts", type: "INSERT", record: { secret: "interdit" } } } }), "postgres_changes:posts:INSERT");
  assert.equal(familleFrameRealtime({ event: "postgres_changes", payload: { data: { table: "post_likes", type: "DELETE" } } }), "postgres_changes:post_likes:DELETE");
  assert.equal(familleFrameRealtime({ event: "broadcast", payload: { event: "INSERT" } }), "broadcast:INSERT");
  assert.equal(familleFrameRealtime({ event: "phx_reply" }), "protocole:phx_reply");
});

// Exécuter le vrai minuteur sur une horloge virtuelle, y compris sa requête
// groupée ou la réutilisation des compteurs. Aucun appel au serveur.
async function minuteursTest(nombre, { cache = false, mutation = false } = {}) {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function cycleCompteursVisibles("), fin = source.indexOf("function convPour(", debut);
  let maintenant = 0; const mesures = [];
  const ctx = { LIKES_VISIBLES, pauseCompteurs, pauseCompteursAdaptative, compteursProchainPas, decalageInitialCompteurs,
    o: { graine: 1, compteursCadence: "adaptative" }, arret: null, phase: "mesure", stage: { taille: nombre, page: 20 }, mesures,
    performance: { now: () => maintenant }, motifSur: e => e.message, stop: assert.fail,
    lireLikesVisibles: async (c, ids) => {
      mesures.push({ phase: "mesure", type: "http", famille: "fil_likes_visibles", methode: "POST", compte: c.index, ok: true, ms: 20 });
      maintenant += 20; return new Map(ids.map(id => [id, 1]));
    } };
  const surveiller = runInNewContext(source.slice(debut, fin) + "\nsurveillerCompteurs;", ctx);
  for (let index = 0; index < nombre; index++) {
    maintenant = 0; let reveilEnvoye = false;
    const compte = { index, postsVisibles: ["a", "b", "c"] };
    await surveiller(compte, 0, 90000, async ms => {
      if (mutation && !reveilEnvoye && ms > 20000) {
        maintenant += 1; compte.reveillerCompteurs(); reveilEnvoye = true; return;
      }
      maintenant += ms;
      if (cache) compte.likesDuFil = new Map(compte.postsVisibles.map(id => [id, maintenant + 15000]));
    });
  }
  return mesures;
}

test("la qualification exige toutes les échéances de chaque acteur et le réveil consécutif au j’aime", async () => {
  const appels = await minuteursTest(3, { mutation: true });
  const qualifie = lignes => qualifierMinuteurs(lignes, 3, 90000, 1);
  assert.equal(qualifie(appels).complets, 3);
  for (const compte of [0, 1, 2]) {
    const reveil = appels.find(m => m.type === "horloge" && m.compte === compte);
    const suivant = appels.find(m => m.type === "parcours" && m.compte === compte && m.debutMs > reveil.instantMs);
    assert.equal(suivant.debutMs, reveil.instantMs + 16500);
  }
  assert.equal(qualifie(appels.filter(m => m.compte === 1)).ok, false, "un seul acteur qui continue ne suffit pas");
  assert.equal(qualifie(appels.filter(m => !(m.compte === 1 && m.type === "http"))).ok, false);
  const caches = await minuteursTest(3, { cache: true });
  assert.equal(qualifie(caches).ok, true); assert.equal(qualifie(caches).avecRpc, 0);
  assert.equal(qualifie(caches.filter(m => m.debutMs < 15000)).ok, false, "un premier réveil puis 75 s de silence");
  assert.equal(qualifie(caches.filter(m => !(m.compte === 2 && m.debutMs > 30000 && m.debutMs < 61000))).ok, false);
  assert.equal(qualifie(caches.map(m => m.compte === 2 ? { ...m, suivantMs: 999999 } : m)).ok, false);
  assert.equal(qualifie(caches.slice(0, 1).concat(appels.slice(0, 1))).ok, false, "un seul appel pour tout le palier");
});

test("les compteurs rapides ne diluent pas un p95 historique rouge ; leur propre coût est aussi bloquant", async () => {
  const bon = statistiques([{ ok: true, ms: 50 }]), lent = statistiques([{ ok: true, ms: 1001 }]), vide = statistiques([]);
  const base = { graine: 1, echantillonsCompteurs: await minuteursTest(25), http: bon, parcours: bon, realtime: bon, messages: bon, connectes: 25, attendus: 25, termine: true,
    dureeAttendueMs: 90000, dureeMs: 90000, dureeMuraleMs: 90000 };
  assert.equal(verdictAvecCompteurs(base, bon, bon).ok, true);
  assert.ok(verdictAvecCompteurs({ ...base, http: lent }, bon, bon).motifs.includes("P95_HTTP_SUP_1000_MS"));
  assert.ok(verdictAvecCompteurs(base, lent, bon).motifs.includes("P95_COMPTEURS_SUP_1000_MS"));
  assert.ok(verdictAvecCompteurs(base, bon, lent).motifs.includes("P95_COMPTEURS_SUP_1000_MS"));
  assert.ok(verdictAvecCompteurs(base, vide, vide).motifs.includes("COMPTEURS_VISIBLES_NON_EXERCES"));
  const preuveCache = { depuisFil: true, prevolValide: true, comptesAvecTroisCartesFraiches: 25 };
  const toutEnCache = { ...base, echantillonsCompteurs: await minuteursTest(25, { cache: true }) };
  assert.equal(verdictAvecCompteurs(toutEnCache, vide, vide, preuveCache).ok, true);
  assert.equal(verdictAvecCompteurs(toutEnCache, vide, vide, preuveCache).rpcDedieSousCharge, "non_exerce");
  const partiellementEnCache = { ...base, echantillonsCompteurs: [
    ...base.echantillonsCompteurs.filter(m => m.compte === 0), ...toutEnCache.echantillonsCompteurs.filter(m => m.compte !== 0)] };
  assert.equal(verdictAvecCompteurs(partiellementEnCache, bon, bon, preuveCache).rpcDedieSousCharge, "exerce_par_une_partie");
  assert.ok(verdictAvecCompteurs(partiellementEnCache, bon, bon).motifs.includes("COMPTEURS_CACHE_NON_QUALIFIE"));
  for (const partiel of [{ depuisFil: false }, { prevolValide: false }, { comptesAvecTroisCartesFraiches: 24 }])
    assert.ok(verdictAvecCompteurs(toutEnCache, vide, vide, { ...preuveCache, ...partiel }).motifs.includes("COMPTEURS_VISIBLES_NON_EXERCES"));
  assert.ok(verdictAvecCompteurs(base, vide, bon, preuveCache).motifs.includes("COMPTEURS_VISIBLES_NON_EXERCES"));
  assert.ok(verdictAvecCompteurs({ ...base, posts: statistiques([{ ok: true, ms: 2001 }]) }, bon, bon).motifs.includes("P95_PUBLICATIONS_SUP_2000_MS"));
  assert.ok(verdictAvecCompteurs({ ...base, posts: vide }, bon, bon).motifs.includes("PUBLICATIONS_SOUS_CHARGE_NON_VALIDEES"));
});

test("une durée anormale ou absente invalide la preuve même avec zéro erreur et des p95 parfaits", async () => {
  const bon = statistiques([{ ok: true, ms: 20 }]);
  const base = { http: bon, parcours: bon, realtime: bon, messages: bon, posts: bon,
    graine: 1, echantillonsCompteurs: await minuteursTest(200), connectes: 200, attendus: 200, termine: true, dureeAttendueMs: 90000, dureeMs: 90000, dureeMuraleMs: 90000 };
  assert.equal(MARGE_FIN_MESURE_MS, 15000);
  for (const [mono, murale] of [[90000, 90000], [105000, 105000], [90000, 89999]]) {
    assert.equal(verdictAvecCompteurs({ ...base, dureeMs: mono, dureeMuraleMs: murale }, bon, bon).ok, true);
  }
  for (const changements of [
    { dureeMs: 105001 }, { dureeMuraleMs: 105001 }, { dureeMs: 698562, dureeMuraleMs: 698562 },
    { dureeMuraleMs: 698562 }, { dureeMs: 89999 }, { dureeMuraleMs: 89998 },
    { dureeMs: NaN }, { dureeMuraleMs: Infinity }, { dureeAttendueMs: 0 },
    { dureeMs: undefined }, { dureeMuraleMs: undefined }, { dureeAttendueMs: undefined },
  ]) {
    const verdict = verdictAvecCompteurs({ ...base, ...changements }, bon, bon);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.motifs.includes("DUREE_MESURE_INVALIDE"));
    assert.equal(verdict.validiteMesure.ok, false);
  }
  assert.deepEqual(verifierDureeMesure(base), { ok: true, motif: null, attendueMs: 90000,
    maximaleMs: 105000, monotoneMs: 90000, muraleMs: 90000, margeFinMs: 15000 });
});

test("le vrai palier mesure les deux horloges et refuse une suspension même sans watchdog ni erreur réseau", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function palier("), fin = source.indexOf("async function nettoyer()", debut);
  assert.ok(debut >= 0 && fin > debut);
  const tracesCompteurs = await minuteursTest(25);
  for (const [monoFinale, muraleFinale, attendu] of [[90000, 90000, true], [105000, 105000, true],
    [105001, 105001, false], [698562, 698562, false], [90000, 698562, false]]) {
    let mono = 0, murale = 0, debutMono = 0, debutMural = 0, fermetures = 0, sauvegardes = 0;
    const mesures = [], rapport = { paliers: [], framesRealtime: {} };
    const ctx = {
      comptes: Array.from({ length: 25 }, (_, index) => ({ id: 'compte_' + index, index })),
      comptesPourPalier, LIKES_VISIBLES, postsFixture: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }],
      stage: null, phase: 'preparation', arret: null, controleurs: new Set(), mesures, rapport,
      o: { duree: 90, graine: 1, scenario: 'complet', profilRealtime: PROFIL_REALTIME },
      performance: { now: () => mono }, Date: { now: () => murale },
      // Aucun timer réel, aucune clé, aucun réseau. Le garde doit fonctionner
      // au retour du palier même si les timeouts n'ont jamais pu se déclencher.
      setTimeout: () => 1, clearTimeout: () => {}, console: { log: () => {} },
      sleep: async ms => { mono += ms; murale += ms; },
      reinitialiser: async () => 'empreinte', connecter: async () => {}, fil: async () => {},
      changerPhase: phase => { ctx.phase = phase; if (phase === 'mesure') { debutMono = mono; debutMural = murale; } },
      decalageInitial: () => 0, pausePrevue: () => 5000, surveillerCompteurs: async () => {},
      action: async () => {
        if (!mesures.length) mesures.push(...tracesCompteurs);
        for (const [type, famille, methode] of [['http', 'fil', 'GET'], ['parcours', 'fil', null],
          ['realtime', 'message', null], ['realtime', 'post', null]]) {
          mesures.push({ phase: 'mesure', type, famille, methode, ok: true, ms: 20, octets: 0 });
        }
        mono = debutMono + monoFinale; murale = debutMural + muraleFinale;
      },
      statistiques, mixObserve, verdictAvecCompteurs, abonnements,
      sauvegarder: () => { sauvegardes++; }, fermerSockets: async () => { fermetures++; },
    };
    const palier = runInNewContext(source.slice(debut, fin) + '\npalier;', ctx);
    const resultat = await palier(25, 20, 'empreinte');
    assert.equal(resultat.dureeMs, monoFinale); assert.equal(resultat.dureeMuraleMs, muraleFinale);
    assert.equal(resultat.verdict.ok, attendu); assert.equal(resultat.validiteMesure.ok, attendu);
    assert.equal(resultat.livraisonRealtimeQualifiee, attendu);
    assert.equal(resultat.http.erreurs, 0); assert.equal(resultat.http.p95Ms, 20);
    assert.equal(resultat.http.p99Ms, 20);
    assert.equal(resultat.mixObserve.appelsHttp.total, resultat.http.tentatives);
    assert.equal(resultat.mixObserve.actions.total, mesures.filter(m => m.type === "parcours" && m.famille !== "compteurs_visibles").length);
    if (!attendu) assert.ok(resultat.verdict.motifs.includes('DUREE_MESURE_INVALIDE'));
    assert.equal(rapport.paliers.length, 1); assert.equal(sauvegardes, 1); assert.equal(fermetures, 1);
  }
});

test("le vrai minuteur lit trois compteurs en une requête groupée et garde 15–16,5 s entre débuts", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function cycleCompteursVisibles("), fin = source.indexOf("function convPour(", debut);
  let now = 0, enVol = 0, maximumEnVol = 0; const appels = [], mesures = [];
  const ctx = { LIKES_VISIBLES, pauseCompteurs, decalageInitialCompteurs, o: { graine: 20260920 }, arret: null,
    phase: "mesure", stage: { taille: 25, page: 20 }, mesures, performance: { now: () => now },
    sleep: async ms => { assert.ok(ms >= 0); now += ms; }, motifSur: e => e.message,
    stop: motif => { ctx.arret = motif; },
    lireLikesVisibles: async (compte, ids) => {
      enVol++; maximumEnVol = Math.max(maximumEnVol, enVol); appels.push({ ids: [...ids], now });
      await Promise.resolve(); now += 10; enVol--; return new Map(ids.map(id => [id, 1]));
    },
  };
  const surveiller = runInNewContext(source.slice(debut, fin) + "\nsurveillerCompteurs;", ctx);
  const compte = { index: 0, postsVisibles: ["p1", "p2", "p3", "p4", "p5"] };
  await surveiller(compte, 0, 60000);
  assert.equal(appels[0].now, decalageInitialCompteurs(20260920, 0));
  assert.equal(maximumEnVol, 1); assert.ok(appels.length >= 3);
  assert.equal(mesures.length, appels.length);
  for (const appel of appels) assert.deepEqual(appel.ids, ["p1", "p2", "p3"]);
  assert.ok(mesures.every(m => m.lectures === 3));
  for (let i = 1; i < appels.length; i++) {
    const ecart = appels[i].now - appels[i - 1].now;
    assert.ok(ecart >= 15000 && ecart <= 16500);
  }
  assert.ok(appels.every(a => a.now < 60000));
  const avant = appels.length; ctx.lireLikesVisibles = async () => { throw new Error("HTTP_403"); };
  now = 0; await surveiller(compte, 0, 60000);
  assert.equal(ctx.arret, "HTTP_403"); assert.equal(appels.length, avant);
  assert.equal(mesures.at(-1).ok, false); assert.equal(mesures.at(-1).lectures, 0);
});

test("le minuteur réutilise les cartes fraîches et réarme à la première expiration, sans reculer le pas", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function cycleCompteursVisibles("), fin = source.indexOf("function convPour(", debut);
  let now = 0; const mesures = [], appels = [];
  const compte = { index: 0, postsVisibles: ["a", "b", "c"], likesDuFil: new Map([["a", 8000], ["b", 10000], ["c", 10000]]) };
  const ctx = { LIKES_VISIBLES, o: { graine: 1 }, arret: null, phase: "mesure", stage: { taille: 100, page: 20 }, mesures,
    performance: { now: () => now }, sleep: async ms => { now += ms; }, decalageInitialCompteurs: () => 0,
    pauseCompteurs: () => 15000, motifSur: e => e.message, stop: assert.fail,
    lireLikesVisibles: async (_, ids) => { appels.push({ now, ids: [...ids] }); return new Map(ids.map(id => [id, 7])); } };
  await runInNewContext(source.slice(debut, fin) + "\nsurveillerCompteurs;", ctx)(compte, 0, 24000);
  assert.deepEqual(appels, [{ now: 8000, ids: ["a"] }, { now: 23000, ids: ["a", "b", "c"] }]);
  assert.deepEqual(mesures.filter(m => m.type === "cache").map(m => [m.cartes, m.appelEvite]), [[3, true], [2, false]]);
  assert.equal(mesures.filter(m => m.type === "parcours").length, 2);
});

test("les compteurs s'étalent sur quinze secondes avec une graine indépendante des parcours", () => {
  const debuts = Array.from({ length: 200 }, (_, i) => decalageInitialCompteurs(20260920, i));
  assert.ok(debuts.every(ms => ms >= 200 && ms < 15000));
  assert.ok(debuts.filter(ms => ms >= 10000).length > 40, "la troisième tranche de cinq secondes doit réellement être utilisée");
  assert.ok(debuts.filter((ms, i) => ms !== decalageInitial(20260920, i)).length > 190);
  assert.deepEqual(debuts, Array.from({ length: 200 }, (_, i) => decalageInitialCompteurs(20260920, i)));
});

function carteComplete(id, xmin = "1", revisionProfil = "1") {
  return { id, xmin, author_id: "auteur", passion_id: null, mood: null, content: "Publication", media_url: null,
    created_at: "2026-11-25", edited_at: null, is_reel: false, overlays: null, vlog: null, shared_from_post_id: null,
    shared_data: null, event_id: null, profiles: { xmin: revisionProfil, username: "Auteur", emoji: null, color: null, avatar_url: null, is_private: false } };
}

function filSimule(fraicheurLikes = "fil", lectureCartes = "complete") {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function fil(compte, page)"), fin = source.indexOf("async function cycleCompteursVisibles(", debut);
  const prefix = "fixture-campagne", profilsFixture = ["00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"];
  const postsFixture = Array.from({ length: 20 }, (_, i) => ({ id: `fixture_${i}` }));
  const ctx = { prefix, profilsFixture, postsFixture, phase: "mesure", LIKES_VISIBLES,
    o: { fraicheurLikes, lectureCartes }, PassioCartesFil, mesures: [], stage: { taille: 100 }, performance: { now: () => etat.horloge },
    liste: ids => `in.(${ids.join(",")})`,
    attendreTableau: (min = 1, champs = ["id"]) => ({ tableau: true, min, champs }),
  };
  const etat = { horloge: 0, posts: postsFixture.map(p => ({ ...carteComplete(p.id), author_id: profilsFixture[0] })),
    commentaires: postsFixture.map((p, i) => ({ post_id: p.id, id: `${prefix}_comment_${i}`, author_id: profilsFixture[(i + 1) % profilsFixture.length],
      content: "Commentaire synthetique.", created_at: "2026-11-16T00:00:00Z" })), appels: [], rpcTransformer: rows => rows };
  ctx.rest = async (nom, table, params, opt) => {
    assert.equal(opt.jwt, etat.jwtAttendu); etat.appels.push({ nom, table, params, opt });
    let rows;
    if (table === "posts") rows = structuredClone(etat.posts);
    else if (table === "rpc/fil_cartes_page") rows = etat.posts.map(p => {
      const version = p.xmin + "." + p.profiles.xmin;
      return { post_id: p.id, version, carte: opt.corps._versions[p.id] === version ? null : structuredClone(p) };
    });
    else if (table === "rpc/fil_compteurs") {
      assert.equal(opt.methode, "POST");
      assert.deepEqual(Array.from(opt.corps._post_ids), etat.posts.map(p => p.id));
      rows = etat.rpcTransformer(etat.posts.map(p => {
        const apercus = etat.commentaires.filter(c => c.post_id === p.id);
        return { post_id: p.id, likes: 0, aime: false, commentaires: apercus.length,
          apercus: apercus.slice(0, 2), reactions: [] };
      }));
    }
    else if (table === "profiles") {
      assert.notEqual(params.id, "in.()", "une page sans commentaire ne doit pas interroger une liste d'auteurs vide");
      rows = [...new Set(etat.commentaires.map(c => c.author_id))].filter(id => params.id.includes(id)).map(id => ({ id, username: "Auteur" }));
    } else if (table === "rpc/interactions_cibles") rows = [];
    else assert.fail("ancien chemin de lecture du fil");
    if (!verdictReponse(200, JSON.stringify(rows), opt.attentes).ok) throw new Error("CONTENU_INATTENDU");
    return rows;
  };
  const lire = runInNewContext(source.slice(debut, fin) + "\nfil;", ctx);
  const compte = { index: 0, jwt: "jwt-lecteur" };
  return { etat, compte, lire: (lecteur = compte) => {
    etat.jwtAttendu = lecteur.jwt;
    return lire(lecteur, 20);
  } };
}

test("le banc relit les mêmes versions que le navigateur et ne partage pas les cartes entre acteurs", async () => {
  const { etat, lire } = filSimule("fil", "rpc");
  for (const p of etat.posts) { p.xmin = "12"; p.profiles.xmin = "13"; }
  await lire(); await lire();
  etat.posts[0].xmin = "14";
  await lire();
  await lire({ index: 1, jwt: "autre" });
  const lectures = etat.appels.filter(a => a.table === "rpc/fil_cartes_page");
  assert.deepEqual(lectures.map(a => Object.keys(a.opt.corps._versions).length), [0,20,20,0]);
  assert.equal(lectures[2].opt.corps._versions.fixture_0, "12.13");
  assert.ok(!etat.appels.some(a => a.table === "posts"));
  assert.equal(etat.appels.filter(a => a.nom === "fil_compteurs").length, 4);
});

test("une tête vide retire les anciens identifiants et une référence inconnue échoue fermée", async () => {
  const row = carteComplete("a");
  const initial = await PassioCartesFil.lire(async () => ({ data: [{ post_id: "a", version: "1.1", carte: row }] }));
  const vide = await PassioCartesFil.lire(async () => ({ data: [] }), initial.cache);
  assert.deepEqual(vide.data, []);
  assert.equal(vide.cache, null);
  const refuse = await PassioCartesFil.lire(async () => ({ data: [{ post_id: "x", version: "1.1", carte: null }] }), initial.cache);
  assert.equal(refuse.error.code, "PAGE_FIL_INVALIDE");
  assert.equal(refuse.data, undefined);
});

test("une carte incomplète avec une révision plausible déclenche le repli", async () => {
  for (const champ of ["author_id", "profiles", "is_private"]) {
    const row = carteComplete("a");
    if (champ === "is_private") delete row.profiles.is_private;
    else delete row[champ];
    const version = row.profiles ? "1.1" : "1.-";
    const resultat = await PassioCartesFil.lire(async () => ({ data: [{ post_id: "a", version, carte: row }] }));
    assert.equal(resultat.error.code, "PAGE_FIL_INVALIDE");
    assert.equal(resultat.cache, undefined);
  }
});

test("un cache expiré ne présente aucune révision au RPC", async () => {
  const row = carteComplete("a", "31", "42");
  const expire = { expiration: 0, lignes: new Map([["a", row]]) };
  let appels = 0;
  const r = await PassioCartesFil.lire(async connues => {
    appels++;
    assert.deepEqual(connues, {});
    return { data: [{ post_id: "a", version: "31.42", carte: row }] };
  }, expire);
  assert.equal(appels, 1);
  assert.deepEqual(r.data, [row]);
  assert.notEqual(r.data[0], row);
});

test("une panne de revalidation ne renvoie aucune carte mémorisée", async () => {
  const cache = { expiration: Date.now() + 60000, lignes: new Map() };
  const panne = { error: { code: "503", message: "Service unavailable" }, status: 503 };
  const res = await PassioCartesFil.lire(async () => panne, cache);
  assert.equal(res, panne);
});

test("le fil garde deux minutes les auteurs du seul lecteur et date les likes du départ du RPC", async () => {
  for (const mode of ["fil", "independante"]) {
    const { etat, compte, lire } = filSimule(mode);
    const delta = etat.rpcTransformer;
    etat.rpcTransformer = rows => { etat.horloge += 100; return delta(rows); };
    const premier = await lire();
    assert.equal(premier.profils, 2);
    assert.equal(compte.likesDuFil?.get("fixture_0"), mode === "fil" ? 15000 : undefined);
    await lire();
    const appelsProfils = () => etat.appels.filter(a => a.nom === "fil_profils_commentaires").length;
    assert.equal(appelsProfils(), 1);
    await lire({ index: 1, jwt: "jwt-lecteur" });
    assert.equal(appelsProfils(), 2);
    etat.horloge = 120000;
    await lire();
    assert.equal(appelsProfils(), 3, "expiration à 120100 ms, incluant la lecture du RPC");
    const avantErreur = compte.likesDuFil?.get("fixture_0");
    etat.rpcTransformer = () => [];
    await assert.rejects(lire());
    assert.equal(compte.likesDuFil?.get("fixture_0"), avantErreur);
  }
});

test("le vrai parcours fil utilise le RPC du client courant, sans anciennes listes de compléments", async () => {
  const { etat, lire } = filSimule();
  await lire();
  assert.ok(etat.appels.some(a => a.nom === "fil_compteurs"), "le banc mesure encore l'ancien chemin au lieu de rpc/fil_compteurs");
  assert.equal(etat.appels.some(a => ["fil_likes", "fil_commentaires", "fil_interactions"].includes(a.nom)), false);
  const rpc = etat.appels.find(a => a.nom === "fil_compteurs");
  assert.equal(rpc.table, "rpc/fil_compteurs"); assert.equal(rpc.opt.methode, "POST");
  const interactions = etat.appels.find(a => a.nom === "fil_interactions_apercus");
  assert.equal(interactions.table, "rpc/interactions_cibles");
  assert.equal(interactions.opt.methode, "POST");
  assert.deepEqual([...interactions.opt.corps._comment_ids], etat.commentaires.map(c => c.id));
  assert.equal(interactions.opt.corps._kinds, null);
  assert.equal(interactions.opt.corps._limite, 1000);
  const client = readFileSync(new URL("../../js/app-08-ui-modals-tour.js", import.meta.url), "utf8");
  assert.match(client, /supa\.rpc\("fil_compteurs", \{ _post_ids: ids \}\)/);
  assert.match(client, /_lectureGroupee\("interactions_cibles", \{ _comment_ids: uniq, _kinds: null, _limite: 1000 \}, courante\)/);
});

for (const mode of ["complete", "compacte"]) {
  test("page " + mode + " : le banc reprend les colonnes, l’en-tête et le tri du vrai chargeur UI", async () => {
    const client = readFileSync(new URL("../../js/app-08-ui-modals-tour.js", import.meta.url), "utf8");
    const chargeur = client.indexOf("async function supaLoadPosts("), debut = client.indexOf("var COLONNES =", chargeur);
    const fin = client.indexOf("const versionner =", debut);
    assert.ok(chargeur >= 0 && debut > chargeur && fin > debut, "extraire la requête du chargeur produit, pas une copie de son ordre");
    const ordres = [], entetes = {};
    let projection;
    const requete = {
      select(champs) { projection = champs; return this; },
      setHeader(nom, valeur) { entetes[nom] = valeur; return this; },
      order(colonne, options) { ordres.push(`${colonne}.${options.ascending ? "asc" : "desc"}`); return this; },
      range() { return { data: [], error: null }; },
    };
    await runInNewContext(client.slice(debut, fin) + '\n_interroger(COLONNES);', {
      supa: { from: table => { assert.equal(table, "posts"); return requete; } },
      authorId: null, options: {}, offset: 0, pageSize: 20, compacte: mode === "compacte", PassioCartesFil,
    });
    assert.ok(ordres.length >= 2, "la date seule ne départage pas les créations simultanées");
    const { etat, lire } = filSimule("fil", mode); await lire();
    const posts = etat.appels.find(a => a.nom === "fil_posts");
    assert.equal(posts.params.order, ordres.join(","));
    assert.equal(posts.params.select, projection.replace(/ /g, ""));
    assert.equal(posts.opt.extra?.Accept, entetes.Accept);
  });
}

test("vingt nouveaux posts sans commentaire sont valides, sans profiles in.() ni requête superflue", async () => {
  const { etat, lire } = filSimule();
  etat.posts = etat.posts.map((p, i) => ({ ...p, id: `nouveau_${i}` })); etat.commentaires = [];
  const result = await lire();
  assert.equal(result.posts.length, 20); assert.equal(result.commentaires, 0); assert.equal(result.profils, 0);
  assert.equal(etat.appels.length, 2); assert.equal(etat.appels.some(a => a.nom === "fil_profils_commentaires"), false);
  assert.equal(etat.appels.some(a => a.nom === "fil_interactions_apercus"), false);
});

test("la vraie lecture exige chaque commentaire de fixture encore visible et son auteur exact", async () => {
  const { etat, lire } = filSimule();
  const tous = await lire(); assert.equal(tous.commentaires, 20); assert.equal(etat.appels.length, 4);
  etat.posts = etat.posts.map((p, i) => i ? { ...p, id: `nouveau_${i}` } : p);
  etat.commentaires = etat.commentaires.slice(0, 1); etat.appels.length = 0;
  assert.equal((await lire()).commentaires, 1); assert.equal(etat.appels.length, 3, "l’auteur est dans le cache du lecteur");
  const attendu = { ...etat.commentaires[0] };
  etat.commentaires = []; await assert.rejects(lire(), /COMMENTAIRE_FIXTURE_MANQUANT_OU_ALTERE/);
  for (const cle of ["id", "author_id"]) {
    etat.commentaires = [{ ...attendu, [cle]: "autre" }];
    await assert.rejects(lire(), /COMMENTAIRE_FIXTURE_MANQUANT_OU_ALTERE/);
  }
  etat.commentaires = [{ ...attendu, post_id: "post_hors_page" }];
  await assert.rejects(lire(), /COMMENTAIRE_FIXTURE_MANQUANT_OU_ALTERE/);
});

test("tolérer zéro commentaire ne tolère jamais une page vide ni un commentaire mal formé", async () => {
  const { etat, lire } = filSimule();
  etat.posts = []; await assert.rejects(lire(), /CONTENU_INATTENDU/);
  const autre = filSimule(); delete autre.etat.commentaires[0].author_id;
  await assert.rejects(autre.lire(), /APERCU_FORME_INVALIDE/);
});

test("un RPC vide, doublonné, hors page ou aux compteurs invalides échoue sans repli legacy", async () => {
  for (const transformer of [
    () => [], rows => [...rows.slice(1), rows[1]], rows => rows.map((r, i) => i ? r : { ...r, post_id: "hors-page" }),
    rows => rows.map((r, i) => i ? r : { ...r, likes: -1 }), rows => rows.map((r, i) => i ? r : { ...r, commentaires: 1.5 }),
    rows => rows.map((r, i) => i ? r : { ...r, aime: "false" }), rows => rows.map((r, i) => i ? r : { ...r, apercus: {} }),
    rows => rows.map((r, i) => i ? r : { ...r, reactions: null }),
    rows => rows.map((r, i) => i ? r : { ...r, commentaires: 3, apercus: [r.apercus[0], r.apercus[0], r.apercus[0]] }),
  ]) {
    const { etat, lire } = filSimule(); etat.rpcTransformer = transformer;
    await assert.rejects(lire(), /CONTENU_INATTENDU|COMPTEURS_/);
    assert.equal(etat.appels.some(a => ["post_likes", "post_comments"].includes(a.table)), false);
  }
});

test("P99 conserve les délais échoués et distingue une série vide", () => {
  const serie = Array.from({ length: 99 }, () => ({ ok: true, ms: 10 }));
  serie.push({ ok: false, ms: 12000, motif: "HTTP_503" });
  const m = statistiques(serie);
  assert.equal(m.p99Ms, 10, "percentile au rang supérieur, sans interpolation");
  assert.equal(statistiques(serie.slice(1)).p99Ms, 12000, "l'échec reste dans la population du percentile");
  assert.equal(statistiques([]).p99Ms, null);
});

test("le mix compte seulement les actions et appels réellement mesurés, erreurs comprises, sans catégories libres", () => {
  const mix = mixObserve([
    { phase: "mesure", type: "parcours", famille: "fil", ok: true },
    { phase: "mesure", type: "parcours", famille: "message", ok: false },
    { phase: "mesure", type: "parcours", famille: "compteurs_visibles", ok: true },
    { phase: "mesure", type: "http", famille: "fil_compteurs", methode: "POST", ok: true },
    { phase: "mesure", type: "http", famille: "fil_likes_visibles", methode: "POST", ok: false },
    { phase: "mesure", type: "http", famille: "texte-distant-non-fiable", methode: "methode-libre", ok: false },
    { phase: "preparation", type: "parcours", famille: "publier", ok: true },
    { phase: "prevol", type: "http", famille: "post_publier", methode: "POST", ok: true },
    { phase: "diagnostic_realtime", type: "http", famille: "profil", methode: "GET", ok: true },
  ]);
  assert.equal(mix.actions.total, 2); assert.equal(mix.appelsHttp.total, 3); assert.equal(mix.cyclesCompteurs, 1);
  assert.deepEqual(mix.actions.familles, [
    { famille: "fil", tentatives: 1, succes: 1, erreurs: 0, pourcentage: 50 },
    { famille: "message", tentatives: 1, succes: 0, erreurs: 1, pourcentage: 50 },
  ]);
  assert.equal(mix.appelsHttp.familles.find(f => f.famille === "POST:fil_likes_visibles").erreurs, 1);
  assert.equal(mix.appelsHttp.familles.every(f => f.pourcentage === 33.3333), true);
  assert.equal(JSON.stringify(mix).includes("texte-distant"), false);
  assert.deepEqual(mixObserve([]).actions, { total: 0, familles: [] });
});

test("la sauvegarde réelle du rapport publie le mix mesuré, sans confondre préparation et charge", () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("function sauvegarder("), fin = source.indexOf("function stop(", debut);
  const fichiers = new Map();
  const ctx = {
    rapport: {}, budget: { resume: () => ({ requetes: 2 }) }, nettoyageBudget: null, debut: 0,
    Date: { now: () => 100 }, destination: "rapport-simule.json", mixObserve,
    mesures: [{ phase: "preparation", type: "http", famille: "fixture_passion", methode: "GET", ok: true },
      { phase: "mesure", type: "http", famille: "fil_compteurs", methode: "POST", ok: true },
      { phase: "mesure", type: "parcours", famille: "fil", ok: true }],
    o: { projet: STAGING_REF }, prefix: "fixture", comptes: [], emailsAttendus: [], profilsFixture: [], postsFixture: [],
    mutationsPosts: new Set(), mutationsLikes: new Map(), convs: [], events: [],
    writeFileSync: (nom, contenu) => fichiers.set(nom, JSON.parse(contenu)),
    renameSync: (temp, cible) => { fichiers.set(cible, fichiers.get(temp)); fichiers.delete(temp); },
  };
  runInNewContext(source.slice(debut, fin) + "\nsauvegarder();", ctx);
  const rapport = fichiers.get("rapport-simule.json");
  ctx.mutationsPosts.add("synthetique");
  runInNewContext(source.slice(debut, fin) + "\nsauvegarder(false);", ctx);
  assert.equal(fichiers.get("rapport-simule.json"), rapport, "une mutation n’a pas réécrit le rapport complet");
  assert.deepEqual(fichiers.get("rapport-simule.json.manifest.json").posts, ["synthetique"]);
  assert.equal(rapport.mixObserve.actions.total, 1); assert.equal(rapport.mixObserve.appelsHttp.total, 1);
  assert.equal(rapport.mixObserve.appelsHttp.familles[0].famille, "POST:fil_compteurs");
  assert.equal(rapport.mesures.length, 3, "les données brutes conservent aussi les phases hors mesure");
  assert.equal(fichiers.size, 2, "le manifeste existant reste produit séparément");
});

test("un like mesuré restaure exactement les fixtures ; un échec de DELETE laisse sa clé au journal", async () => {
  const posts = Array.from({ length: 120 }, (_, i) => ({ id: `post_${i}` }));
  for (const n of [25, 50, 100, 125, 150, 175, 200]) {
    const base = new Set(posts.map((p, i) => `${p.id}:compte_${(i + 1) % n}`));
    const avant = [...base].sort(), journal = new Map();
    for (let i = 0; i < n; i += 4) for (let tour = 0; tour < 24; tour++) {
      const cle = { post_id: postPourLike(posts, i, tour, n), user_id: `compte_${i}` };
      await aimerEtRetirer(cle, journal,
        async c => { const k = `${c.post_id}:${c.user_id}`; assert.ok(!base.has(k), "ne jamais supprimer ensuite un like de fixture"); base.add(k); },
        async c => { assert.equal(base.delete(`${c.post_id}:${c.user_id}`), true); });
    }
    assert.deepEqual([...base].sort(), avant); assert.equal(journal.size, 0);
    const residu = { post_id: posts[0].id, user_id: "un_acteur" };
    await assert.rejects(aimerEtRetirer(residu, journal,
      async c => base.add(`${c.post_id}:${c.user_id}`), async () => { throw new Error("DELETE_REFUSE"); }), /DELETE_REFUSE/);
    assert.deepEqual([...journal.values()], [residu]);
  }
});

test("la vraie réinitialisation ne réécrit aucun like intact et conserve l'empreinte du fil", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function reinitialiser()"), fin = source.indexOf("async function prevol()", debut);
  assert.ok(debut >= 0 && fin > debut);
  const appels = [], mutationsLikes = new Map(), data = { posts: ["fixture_1"], likes: 1, commentaires: 1, reactions: 1, profils: 1 };
  const ctx = { mutationsPosts: new Set(), mutationsLikes, convs: [], comptes: [{ id: "acteur" }, { id: "fixture_auteur" }], createHash,
    postsFixture: [{ id: "fixture_1" }], fixtureLikes: [{ post_id: "fixture_1", user_id: "fixture_auteur" }],
    liste: ids => `in.(${ids.join(",")})`, attendreTableau: () => ({}),
    rest: async () => ctx.fixtureLikes,
    changerPhase: () => {}, fil: async () => data,
    supprimer: async (...args) => { appels.push(args); return []; },
    inserer: async () => { throw new Error("REINSERTION_FIXTURE_INTERDITE"); },
  };
  const reset = runInNewContext(source.slice(debut, fin) + "\nreinitialiser;", ctx);
  const avant = await reset(), apres = await reset();
  assert.equal(avant, apres); assert.equal(appels.length, 0);
  mutationsLikes.set("fixture_1:acteur", { post_id: "fixture_1", user_id: "acteur" });
  assert.equal(await reset(), avant);
  assert.equal(appels.length, 1); assert.equal(appels[0][1], "post_likes");
  assert.equal(appels[0][2].post_id, "eq.fixture_1"); assert.equal(appels[0][2].user_id, "eq.acteur");
  assert.equal(mutationsLikes.size, 0);
  ctx.fixtureLikes[0].user_id = "un_autre_compte";
  await assert.rejects(reset(), /JEU_LIKES_FIXTURE_MODIFIE/, "un simple compte total identique ne suffit pas");
});

test("la vraie suppression conserve le scope et utilise chaque clé composite ; lecture refusée ou trop large interdit DELETE", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function supprimer(nom, table, params, min = 0)"), fin = source.indexOf("async function obtenirCles()", debut);
  assert.ok(debut >= 0 && fin > debut);
  for (const [table, cle] of [["post_likes", { post_id: "post_campagne", user_id: "acteur" }],
    ["conv_reads", { conv_id: "conv_campagne", user_id: "acteur" }]]) {
    const appels = [], sourceRows = [cle]; let erreurLecture = false;
    const ctx = { attendreTableau: () => ({}),
      cadencer: async (...args) => appels.push({ cadence: args }),
      rest: async (nom, cibleTable, params, opt = {}) => {
        appels.push({ methode: opt.methode || "GET", table: cibleTable, params });
        if (opt.methode === "DELETE") return [cle];
        if (erreurLecture) throw new Error("LECTURE_REFUSEE");
        return sourceRows;
      },
    };
    const supprimer = runInNewContext(source.slice(debut, fin) + "\nsupprimer;", ctx);
    const colonne = Object.keys(cle)[0], scope = { [colonne]: `in.(${cle[colonne]},autre_fixture)`, created_at: "gte.2026-09-20" };
    await supprimer("nettoyage", table, scope);
    assert.equal(appels[0].methode, "GET"); assert.equal(appels[0].params[colonne], scope[colonne]);
    assert.equal(appels[0].params.created_at, scope.created_at);
    assert.deepEqual(Array.from(appels[1].cadence), [table, "DELETE"]);
    const deletion = appels[2]; assert.equal(deletion.methode, "DELETE");
    assert.equal(deletion.params[colonne], `eq.${cle[colonne]}`);
    assert.equal(deletion.params.user_id, "eq.acteur"); assert.equal(deletion.params.created_at, scope.created_at);
    appels.length = 0; sourceRows.length = 1000; sourceRows.fill(cle);
    await assert.rejects(supprimer("nettoyage", table, scope), /NETTOYAGE_PERIMETRE_TROP_GRAND/);
    assert.equal(appels.filter(a => a.methode === "DELETE").length, 0);
    appels.length = 0; erreurLecture = true;
    await assert.rejects(supprimer("nettoyage", table, scope), /LECTURE_REFUSEE/);
    assert.equal(appels.filter(a => a.methode === "DELETE").length, 0);
  }
});

test("la cadence hors mesure prévoit le fanout de deux générations et ne réécrit pas les limites serveur", () => {
  assert.equal(delaiFixture("post_likes", "POST", 0), 50);
  for (const n of [25, 50, 100, 125, 150, 175, 200]) {
    const intervalle = delaiFixture("post_likes", "DELETE", n);
    assert.ok(1000 / intervalle <= 20);
    assert.ok(2 * n * 1000 / intervalle <= 80);
    assert.equal(delaiFixture("conv_reads", "DELETE", n), intervalle);
  }
  assert.equal(delaiFixture("posts", "DELETE", 200), 50, "le chemin V3 écoute INSERT sur posts, pas DELETE");
});

// ── Cadence adaptative des compteurs (2026-09-21) ─────────────────────────
test("la politique de cadence du banc est la même suite que celle du produit (app-03), au pas près", () => {
  const likes = readFileSync(new URL("../../js/app-03-posts-vlogs.js", import.meta.url), "utf8");
  const debut = likes.indexOf("const POST_LIKE_REFRESH_MS"), fin = likes.indexOf("let _postLikeRefreshPas", debut);
  assert.ok(debut >= 0 && fin > debut, "autorité produit introuvable");
  const produit = runInNewContext(likes.slice(debut, fin) + "\ncompteursProchainPas;", {});
  const plafond = likes.match(/const POST_LIKE_REFRESH_MAX_MS = (\d+);/);
  assert.ok(plafond); assert.equal(Number(plafond[1]), LIKES_VISIBLES.plafondMs);
  // Même suite sur un calme prolongé, un réveil, et des entrées absurdes.
  let a = 15000, b = 15000; const suite = [];
  for (let i = 0; i < 8; i++) { a = produit(a, false); b = compteursProchainPas(b, false); assert.equal(a, b); suite.push(a); }
  assert.deepEqual(suite, [22500, 33750, 50625, 60000, 60000, 60000, 60000, 60000]);
  assert.equal(produit(60000, true), compteursProchainPas(60000, true)); assert.equal(compteursProchainPas(60000, true), 15000);
  for (const absurde of [undefined, null, "x", -5, 0, 3000, Infinity, NaN]) {
    assert.equal(produit(absurde, false), compteursProchainPas(absurde, false));
    assert.equal(compteursProchainPas(absurde, false), 22500);
  }
});

test("--compteurs-cadence : adaptative par défaut (le produit), fixe pour la mesure d'avant, rien d'autre", async () => {
  assert.deepEqual(CADENCES_COMPTEURS, ["fixe", "adaptative"]); assert.equal(CADENCE_COMPTEURS, "adaptative");
  assert.equal(optionsBanc(cible).compteursCadence, "adaptative");
  assert.equal(optionsBanc([...cible, "--compteurs-cadence", "fixe"]).compteursCadence, "fixe");
  assert.throws(() => optionsBanc([...cible, "--compteurs-cadence", "lente"]), /CADENCE_COMPTEURS_INVALIDE/);
  const plan = await executer({ ...optionsBanc([...cible, "--compteurs-cadence", "fixe"]), executer: false });
  assert.equal(plan.compteursCadence, "fixe");
});

test("cadence adaptative du banc : recule sur des compteurs stables, revient à 15 s sur un changement ou une erreur", async () => {
  const source = readFileSync(new URL("../../scripts/charge-realiste.mjs", import.meta.url), "utf8");
  const debut = source.indexOf("async function cycleCompteursVisibles("), fin = source.indexOf("function convPour(", debut);
  function banc(cadence, comptes) {
    let now = 0; const appels = [], mesures = [];
    const ctx = { LIKES_VISIBLES, pauseCompteurs, pauseCompteursAdaptative, compteursProchainPas, decalageInitialCompteurs,
      o: { graine: 20260920, compteursCadence: cadence }, arret: null, phase: "mesure", stage: { taille: 25, page: 20 }, mesures,
      performance: { now: () => now }, sleep: async ms => { assert.ok(ms >= 0); now += ms; }, motifSur: e => e.message,
      stop: motif => { ctx.arret = motif; },
      lireLikesVisibles: async (compte, ids) => { appels.push({ now }); await Promise.resolve(); now += 10; return new Map(ids.map(id => [id, comptes(id, appels.length)])); },
    };
    const surveiller = runInNewContext(source.slice(debut, fin) + "\nsurveillerCompteurs;", ctx);
    return { surveiller, appels, mesures, ctx };
  }
  // Compteurs stables : les écarts entre débuts suivent 15 → 22,5 → 33,75 → 50,6 → 60 s (+ jitter < 1,5 s).
  let b = banc("adaptative", () => 7);
  await b.surveiller({ index: 0, postsVisibles: ["p1", "p2", "p3"] }, 0, 400000);
  const debuts = b.appels.map(a => a.now);
  const ecarts = debuts.slice(1).map((t, i) => t - debuts[i]);
  const attendus = [15000, 22500, 33750, 50625, 60000, 60000, 60000];
  attendus.forEach((pas, i) => { assert.ok(ecarts[i] >= pas && ecarts[i] < pas + 1500, `écart ${i} = ${ecarts[i]} pour un pas de ${pas}`); });
  assert.equal(b.mesures[0].vivant, true, "le premier cycle est vivant : cartes jamais relues");
  assert.ok(b.mesures.slice(1).every(m => m.vivant === false));
  assert.deepEqual(b.mesures.slice(0, 5).map(m => m.pasMs), [15000, 15000, 22500, 33750, 50625]);
  // Sur 90 s de calme : 4 cycles au lieu de 6.
  b = banc("adaptative", () => 7); await b.surveiller({ index: 0, postsVisibles: ["p1", "p2", "p3"] }, 0, 90000);
  const cyclesAdaptatifs = b.mesures.length;
  const f = banc("fixe", () => 7); await f.surveiller({ index: 0, postsVisibles: ["p1", "p2", "p3"] }, 0, 90000);
  assert.equal(f.mesures.length, 6); assert.equal(cyclesAdaptatifs, 4);
  assert.ok(f.mesures.every(m => m.pasMs === 15000));
  // Un compteur qui change au 4ᵉ cycle ramène le pas à 15 s.
  b = banc("adaptative", (id, n) => (id === "p2" && n > 3 ? 8 : 7));
  await b.surveiller({ index: 0, postsVisibles: ["p1", "p2", "p3"] }, 0, 200000);
  assert.deepEqual(b.mesures.slice(0, 6).map(m => m.vivant), [true, false, false, true, false, false]);
  assert.deepEqual(b.mesures.slice(0, 6).map(m => m.pasMs), [15000, 15000, 22500, 33750, 15000, 22500]);
  // Une erreur n'est pas un calme.
  b = banc("adaptative", (id, n) => { if (n === 3) throw new Error("ERREUR_INTERNE_OU_RESEAU"); return 7; });
  await b.surveiller({ index: 0, postsVisibles: ["p1", "p2", "p3"] }, 0, 120000);
  assert.equal(b.mesures[2].ok, false); assert.equal(b.mesures[2].vivant, true); assert.equal(b.mesures[3].pasMs, 15000);
});
