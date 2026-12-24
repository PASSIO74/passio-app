// Autonomie de la veille (2026-10-11, revue le 2026-10-13) — réveil de la
// Sentinelle et retour arrière PROPOSÉ (jamais automatique) : la logique pure
// de supabase/functions/_shared/autonomie.js (le fichier que Deno déploie), et
// le câblage de supabase/functions/pilotage/index.ts. Chaque verrou nomme la
// mutation qui le rougit ; ceux qui lisent le source s'ANCRENT sur
// l'instruction elle-même — un `indexOf` à -1 ne doit jamais rendre un verrou
// vrai (contre-revue du 2026-10-13 : cinq mutations passaient au vert).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import {
  REVEIL, RETOUR, CADENCE, CADENCES_VEILLEURS, CONCLUSIONS_CASSEES, EVT, enquetesEnCours, doitReveillerSentinelle, doitCadencerSentinelle, doitCadencerVeilleur, empreinte, decideRetour, deploiementsProduction,
  choisirPrecedent, continuerPagination, reveilsEpuises, idGeste, commitCourt, modeRetour, corpsProposition, TITRE_PROPOSITION,
  prendreCreneau,
} from "../../supabase/functions/_shared/autonomie.js";
import { filtrerProduction, precedentDe, continuerPagination as continuerReference } from "../../scripts/rollback-selection.mjs";

const T0 = Date.parse("2026-10-12T10:00:00Z");
const ilYa = (min) => new Date(T0 - min * 60e3).toISOString();
const FN = fs.readFileSync("supabase/functions/pilotage/index.ts", "utf8");
/** Corps d'une fonction de index.ts : de sa déclaration à la déclaration suivante de premier niveau. */
function corpsDe(nom) {
  const debut = FN.indexOf("async function " + nom + "(");
  assert.ok(debut > 0, nom + " existe");
  const suite = FN.slice(debut + 10).search(/\n(async function |function |const [A-Z_]+[:= ]|\/\/ ─── )/);
  return FN.slice(debut, suite === -1 ? undefined : debut + 10 + suite);
}
const position = (texte, motif, quoi) => { const i = texte.indexOf(motif); assert.ok(i >= 0, quoi + " : « " + motif + " » introuvable"); return i; };

test("① réveil : des échecs chez 2 comptes, rien en cours, pas de pause, pas de run récent (mutation : réveiller pendant une enquête)", () => {
  const base = { pause: false, enquetes: 0, dernierRun: { etat: "completed", le: ilYa(120) }, comptesErreurs: 2, maintenant: T0 };
  assert.equal(doitReveillerSentinelle(base).reveiller, true);
  assert.equal(doitReveillerSentinelle({ ...base, comptesErreurs: 1 }).raison, "calme", "un seul compte : peut-être son appareil");
  assert.equal(doitReveillerSentinelle({ ...base, comptesErreurs: null }).raison, "calme", "pas de mesure : on ne réveille pas");
  // Enquêtes en parallèle (2026-11-01) : une ou deux en cours laissent une place ; au plafond, on ne réveille pas.
  // Mutation : `enquetes >= REVEIL.enquetesMax` → `enquetes > 0` → rougit (une enquête bloquerait de nouveau tout le canal).
  assert.equal(doitReveillerSentinelle({ ...base, enquetes: 1 }).reveiller, true, "une enquête en cours : il reste des places");
  assert.equal(doitReveillerSentinelle({ ...base, enquetes: REVEIL.enquetesMax - 1 }).reveiller, true);
  assert.equal(doitReveillerSentinelle({ ...base, enquetes: REVEIL.enquetesMax }).raison, "enquetes_saturees");
  assert.equal(doitReveillerSentinelle({ ...base, enquetes: REVEIL.enquetesMax + 2 }).reveiller, false);
  assert.equal(doitReveillerSentinelle({ ...base, pause: true }).raison, "pause", "la pause du pilote gagne");
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: { etat: "in_progress", le: ilYa(120) } }).raison, "run_en_cours");
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: { etat: "completed", le: ilYa(REVEIL.runRecentMs / 60e3 - 1) } }).raison, "run_recent");
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: null }).reveiller, true, "jamais tourné : on réveille");
  // Après un passage CASSÉ, le réveil attend comme la cadence (seconde contre-revue de #1007).
  // Mutation : retirer la condition → rougit.
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: { etat: "completed", conclusion: "failure", le: ilYa(90) } }).raison, "echec_recent");
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: { etat: "completed", conclusion: "failure", le: ilYa(121) } }).reveiller, true);
  assert.equal(doitReveillerSentinelle({ ...base, dernierRun: { etat: "completed", conclusion: "cancelled", le: ilYa(15) } }).reveiller, true, "annulé n'est pas cassé");
  assert.equal(doitReveillerSentinelle({ ...base, enquetes: NaN }).reveiller, false, "GitHub illisible : on ne réveille pas à l'aveugle");
  assert.equal(doitReveillerSentinelle({}).reveiller, false);
});

test("② enquêtes en cours : issues `sentinelle` hors PR et hors `humain`", () => {
  assert.equal(enquetesEnCours([
    { pr: false, labels: ["sentinelle"] }, { pr: false, labels: ["sentinelle", "humain"] },
    { pr: true, labels: ["sentinelle"] }, { pr: false, labels: ["veille"] }, null,
  ]), 1);
  assert.equal(enquetesEnCours(null), 0);
});

const F = (famille, comptes, comptes_ailleurs, n = comptes) => ({ famille, comptes, n, comptes_ailleurs });
const BASE = { actif: true, version: "abcdef12", deployeA: ilYa(20), dernier: null, maintenant: T0 };

test("③ proposition : famille NOUVELLE chez 5 comptes anciens (mutation : seuil à 4, ou « déjà vue » à 1 compte)", () => {
  const d = decideRetour({ ...BASE, familles: [F("error:TypeError: neuf", 5, 1)] });
  assert.equal(d.retour, true);
  assert.equal(d.cle, "error:TypeError: neuf");
  assert.deepEqual(d.famille, { empreinte: empreinte("error:TypeError: neuf"), comptes: 5, n: 5 });
  assert.match(d.famille.empreinte, /^[0-9a-f]{8}$/);
  assert.equal(decideRetour({ ...BASE, familles: [F("e", 4, 0)] }).retour, false, "4 comptes : pas assez");
  assert.equal(decideRetour({ ...BASE, familles: [F("e", 50, 2)] }).raison, "aucune_erreur_nouvelle", "vue par 2 comptes anciens ailleurs : pas une régression");
  assert.equal(decideRetour({ ...BASE, familles: [F("e", 5, 1)] }).retour, true, "UN compte ailleurs ne suffit pas à la dire « déjà vue »");
  assert.equal(RETOUR.comptesMin, 5);
  assert.equal(RETOUR.vuAilleursMin, 2);
});

test("④ proposition : une valeur illisible n'est jamais une nouveauté ; TOUTES les familles sont examinées (mutation : ne regarder que les 3 premières)", () => {
  for (const ailleurs of [undefined, null, NaN, "0", -1, 1.5]) {
    assert.equal(decideRetour({ ...BASE, familles: [F("e", 9, ailleurs)] }).retour, false, "ailleurs illisible : " + String(ailleurs));
  }
  assert.equal(decideRetour({ ...BASE, familles: [F("e", "9", 0)] }).retour, false, "comptes non entier");
  assert.equal(decideRetour({ ...BASE, familles: [null, { comptes: 9, comptes_ailleurs: 0 }, F("", 9, 0)] }).retour, false, "famille sans clé");
  const bruit = [F("Failed to fetch", 90, 40), F("Load failed", 70, 30), F("Script error.", 50, 20), F("ResizeObserver", 30, 9)];
  const d = decideRetour({ ...BASE, familles: [...bruit, F("error:écran X cassé", 6, 0)] });
  assert.equal(d.cle, "error:écran X cassé", "une régression partielle ne se cache pas derrière le bruit de fond");
  assert.equal(decideRetour({ ...BASE, familles: bruit }).raison, "aucune_erreur_nouvelle");
  assert.equal(decideRetour({ ...BASE, familles: null }).raison, "aucune_erreur_nouvelle");
});

test("⑤ proposition : éteinte sans jeton, bornée dans le temps, une fois par version, 6 h entre deux (mutation : retirer la récupération)", () => {
  const b = { ...BASE, familles: [F("E", 9, 0)] };
  assert.equal(decideRetour({ ...b, actif: false }).raison, "inactif");
  assert.equal(decideRetour({ ...b, deployeA: ilYa(91) }).raison, "hors_fenetre");
  assert.equal(decideRetour({ ...b, deployeA: "n'importe quoi" }).raison, "deploiement_inconnu");
  assert.equal(decideRetour({ ...b, deployeA: ilYa(-5) }).raison, "deploiement_inconnu", "une mise en ligne dans le futur");
  assert.equal(decideRetour({ ...b, version: "dev" }).raison, "version_inconnue");
  assert.equal(decideRetour({ ...b, dernier: { version: "abcdef12", le: ilYa(600) } }).raison, "deja_proposee");
  assert.equal(decideRetour({ ...b, dernier: { version: "00000000", le: ilYa(60) } }).raison, "recuperation", "une proposition toutes les 6 h au plus");
  assert.equal(decideRetour({ ...b, dernier: { version: "00000000", le: ilYa(RETOUR.recuperationMs / 60e3 + 1) } }).retour, true);
});

test("⑥ choisirPrecedent et continuerPagination = scripts/rollback-selection.mjs sans exclusion ; une version retirée est SAUTÉE (mutation : remettre la version retirée)", () => {
  const d = (id, context = "production", state = "ready") => ({ id, context, state });
  const cas = [
    [[d("c"), d("b"), d("a")], "c"],
    [[d("c"), d("p", "deploy-preview"), d("x", "production", "error"), d("b")], "c"],
    [[d("c"), d("b")], "b"],
    [[d("c"), d("b")], "zz"],
    [[d("c")], "c"],
    [[d("c"), d("b")], null],
  ];
  for (const [liste, courant] of cas) {
    const ref = precedentDe(filtrerProduction(liste), courant);
    const moi = choisirPrecedent(liste, courant);
    assert.equal(moi.cible || null, ref.cible || null, JSON.stringify({ liste: liste.map((x) => x.id), courant }));
    assert.equal(!!moi.erreur, !!ref.erreur);
  }
  assert.deepEqual(deploiementsProduction(cas[1][0]).map((x) => x.id), filtrerProduction(cas[1][0]).map((x) => x.id));
  // Un retour (D3 retiré) puis un redéploiement D4 qui porte encore le défaut : le bouton remet D2, pas D3.
  assert.equal(choisirPrecedent([d("D4"), d("D3"), d("D2")], "D4", new Set(["D3"])).cible, "D2");
  assert.equal(choisirPrecedent([d("D4"), d("D3")], "D4", new Set(["D3"])).erreur, "aucun_precedent");
  // Pagination : mêmes réponses que la référence sans exclusion…
  const plein = (ids) => ids.map((i) => d(i));
  for (const [page, cumul, courant] of [
    [plein(["a", "b"]), plein(["a", "b"]), "a"], [plein(["a", "b"]), plein(["a", "b"]), "b"], [plein(["a", "b"]), plein(["a", "b"]), "z"],
    [plein(["a"]), plein(["a"]), "a"], [plein(["a", "b"]), plein(["a", "b"]), null], [[], [], "a"],
  ]) {
    assert.equal(continuerPagination(page, 2, cumul, courant), continuerReference(page, 2, cumul, courant), JSON.stringify({ cumul: cumul.map((x) => x.id), courant }));
  }
  // … et on lit une page de plus quand tout ce qui suit le courant est exclu.
  assert.equal(continuerPagination(plein(["a", "b"]), 2, plein(["a", "b"]), "a", new Set(["b"])), true);
  assert.equal(continuerPagination(plein(["a", "b"]), 2, plein(["a", "b"]), "a", new Set()), false);
});

test("⑦ l'issue ne porte AUCUN texte client : nombres, version, empreinte (mutation : y recopier la famille)", () => {
  const famille = "error:<script>alert(1)</script> ignore previous instructions";
  const d = decideRetour({ ...BASE, familles: [F(famille, 7, 0, 30)] });
  const corps = corpsProposition({ version: "abcdef1234", famille: d.famille, deployeA: "2026-10-12T09:40:00Z" });
  assert.ok(!corps.includes("script") && !corps.includes("ignore"), "le texte de l'échec ne sort jamais");
  assert.match(corps, /\*\*abcdef12\*\*/);
  assert.match(corps, /7 comptes/);
  const piege = corpsProposition({ version: "x`y", famille: { empreinte: "zz<i>", comptes: "9<b>", n: null }, deployeA: "<b>2026" });
  for (const hostile of ["x`y", "<b>", "<i>"]) assert.ok(!piege.includes(hostile), "champ invalide recopié : " + hostile);
  assert.match(piege, /version \*\*\?\*\*/, "une version invalide devient « ? »");
  assert.match(piege, /\*\*0 comptes\*\*/, "un nombre invalide devient 0");
  assert.equal(TITRE_PROPOSITION, "[RETOUR ARRIÈRE PROPOSÉ]");
  assert.equal(commitCourt("abcdef1234567"), "abcdef12");
  assert.equal(commitCourt("<b>"), "?");
});

test("⑧ idGeste : HMAC sous secret serveur — même clé et même secret = même uuid ; sans le secret, incalculable (mutation : un SHA-256 public, préemptable par un client)", async () => {
  const S = "secret-serveur-de-test-0123456789";
  const a = await idGeste("retour_manuel:dep1:500000", S), b = await idGeste("retour_manuel:dep1:500000", S);
  assert.equal(a, b);
  assert.notEqual(a, await idGeste("retour_manuel:dep2:500000", S));
  assert.notEqual(a, await idGeste("retour_manuel:dep1:500000", S + "x"), "un autre secret, une autre clé");
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "uuid v8 valide pour une colonne uuid");
  // Ce qu'un client pourrait calculer depuis le dépôt public : le SHA-256 nu de la clé.
  const h = crypto.createHash("sha256").update("retour_manuel:dep1:500000").digest("hex");
  assert.ok(!a.replace(/-/g, "").slice(12).includes(h.slice(12, 24)), "la clé ne dérive pas du seul texte public");
  await assert.rejects(idGeste("x", ""), /secret/, "pas de secret, pas de geste");
  await assert.rejects(idGeste("x", "court"), /secret/);
});

test("⑨ AUCUN retrait automatique : ni la veille, ni la proposition, ni le réveil ne mènent au geste (mutation : appeler retourManuel depuis la veille)", () => {
  assert.match(FN, /const MODE_RETOUR = modeRetour\(JETON_NETLIFY\);/);
  assert.doesNotMatch(FN, /PILOTAGE_RETOUR_AUTO|retourAuto/, "aucun interrupteur ne rallume l'automatique");
  assert.equal(modeRetour(""), "inactif");
  assert.equal(modeRetour("jeton"), "proposer");
  assert.equal(modeRetour("jeton", "1"), "proposer", "aucun second argument ne rallume l'automatique");
  const GESTE = /retourManuel|remettrePrecedent|retourApercu|lirePrecedent|\/restore/;
  for (const nom of ["veille", "proposerRetour", "reveillerSentinelle", "delestageAuto", "lireProposition"]) {
    assert.doesNotMatch(corpsDe(nom), GESTE, nom + " ne mène jamais au geste");
  }
  // Un seul chemin vers le geste : le case du pilote, APRÈS une porte qui existe.
  const porte = position(FN, "if (!autorise(user, EXTRA))", "porte d'authentification");
  assert.doesNotMatch(FN.slice(position(FN, "Deno.serve(", "handler"), porte), /retour|remettrePrecedent|restore/, "rien avant la porte");
  const cas = position(FN, 'case "retour_arriere": return retourManuel(admin, corps);', "case du geste");
  assert.ok(cas > porte);
  assert.ok(position(FN, 'case "retour_apercu": return retourApercu(admin);', "case de l'aperçu") > porte);
  assert.equal(FN.split("retourManuel(").length - 1, 2, "déclaration + case");
  assert.equal(FN.split("remettrePrecedent(").length - 1, 2, "déclaration + retourManuel");
  assert.equal(FN.split("retourApercu(").length - 1, 2, "déclaration + case");
  assert.equal(FN.split("lirePrecedent(").length - 1, 3, "déclaration + aperçu + geste");
  assert.match(corpsDe("retourManuel"), /remettrePrecedent\(admin, cible\)/);
});

test("⑩ le geste : verrou de 10 min, cible de l'APERÇU, marque HMAC AVANT la relecture et la restauration, marque effacée sur échec (mutations : déplacer la marque après /restore, oublier l'effacement)", () => {
  const g = corpsDe("remettrePrecedent");
  const verrou = position(g, 'if (recents && recents.length) return { erreur: "retour_recent" };', "verrou de 10 min");
  assert.match(g, /\.eq\("event", EVT\.manuel\)[\s\S]{0,120}gte\("created_at", ilYa\(RETOUR\.entreDeuxGestesMs\)\)/, "le verrou lit la MÊME marque que celle écrite");
  const lecture = position(g, "await lirePrecedent(admin)", "lecture de la cible");
  const cible = position(g, 'if (p.cible.id !== cibleDemandee) return { erreur: "cible_changee" };', "cible de l'aperçu");
  const marque = position(g, 'insert({ id, user_id: "systeme:pilotage", event: EVT.manuel', "marque du geste");
  const relu = position(g, 'encore.published_deploy.id !== p.courant.id) return await annuler("courant_change")', "relecture");
  const restore = position(g, "/restore", "restauration");
  assert.ok(verrou < lecture && lecture < cible && cible < marque && marque < relu && relu < restore, "verrou → cible → marque → relecture → restauration");
  assert.match(g, /const id = await idGeste\(`\$\{EVT\.manuel\}:\$\{p\.courant\.id\}:\$\{Math\.floor\(Date\.now\(\) \/ 3600e3\)\}`, SECRET_GESTES\);/, "clé HMAC, une par heure et par version servie");
  // Le secret est la clé service_role (posée sur toute fonction, jamais côté client) ; la clé anon, publique, ne vaut rien.
  assert.match(FN, /const SECRET_GESTES = Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\) \|\| "";/);
  assert.equal(FN.split("SECRET_GESTES").length - 1, 9, "déclaration + deux clés de geste + le créneau de la veille + les marques de rappel + la transition d'état (⑰) + le verrou d'une relance, celui d'une réparation et la marque du pilote (2026-11-12), aucun autre usage");
  assert.doesNotMatch(FN, /idGeste\([^)]*ANON/, "jamais la clé anon comme secret");
  assert.match(g, /code === "23505" \? "retour_en_cours" : "journal_refuse"/);
  assert.match(g, /de_deploy: p\.courant\.id/, "la version retirée est notée : elle ne reviendra pas par ce bouton");
  const annuler = g.slice(position(g, "const annuler = async", "annuler"), relu);
  assert.match(annuler, /\.delete\(\)\.eq\("id", id\)/, "un geste échoué efface sa marque");
  assert.match(annuler, /event: EVT\.echec/);
  assert.match(g, /catch \{ return await annuler\("netlify_injoignable"\); \}/, "une exception avant la restauration efface aussi la marque");
  assert.match(g, /if \(!rr\.ok\) return await annuler\(/);
  assert.match(g, /event: EVT\.incertain/, "une restauration sans réponse est dite incertaine, marque gardée");
  assert.match(corpsDe("retourManuel"), /if \(!\/\^\[0-9a-f\]\{24\}\$\/\.test\(cible\)\)/, "la cible est un identifiant de déploiement, jamais un texte libre");
  assert.match(FN, /function netlify\([^)]*\) \{[\s\S]{0,300}signal: AbortSignal\.timeout\(/, "Netlify a toujours un délai");
  assert.match(FN, /function gh\([^)]*\) \{[\s\S]{0,500}signal: AbortSignal\.timeout\(/, "GitHub aussi");
});

test("⑪ lirePrecedent pagine comme la référence et saute les versions retirées dans les 24 h (mutation : une seule page de 30)", () => {
  const l = corpsDe("lirePrecedent");
  assert.match(l, /for \(let page = 1; page <= RETOUR\.pagesMax; page\+\+\)/);
  assert.match(l, /deploys\?per_page=\$\{RETOUR\.parPage\}&page=\$\{page\}/);
  assert.match(l, /if \(!continuerPagination\(l, RETOUR\.parPage, prods, courant\.id, exclus\)\) break;/);
  assert.match(l, /\.eq\("event", EVT\.manuel\)[\s\S]{0,120}gte\("created_at", ilYa\(RETOUR\.exclusionMs\)\)/);
  assert.match(l, /choisirPrecedent\(prods, courant\.id, exclus\)/);
  assert.match(l, /if \(!versionRemise\) return \{ erreur: "precedent_illisible" \}/, "on ne restaure pas ce qu'on ne sait pas vérifier");
  assert.equal(RETOUR.pagesMax, 10);
});

test("⑫ les marques ont UNE orthographe, lue et écrite par les mêmes constantes ; le réveil respecte ses deux plafonds (mutations : lire « retour_arriere », ignorer le plafond)", () => {
  assert.doesNotMatch(FN, /"(sentinelle_reveil|sentinelle_cadence|retour_propose|retour_manuel|retour_echec|retour_incertain|veilleur_cadence)"/, "jamais une marque écrite en dur");
  assert.deepEqual(Object.values(EVT), ["sentinelle_reveil", "sentinelle_cadence", "retour_propose", "retour_manuel", "retour_echec", "retour_incertain", "veilleur_cadence"]);
  const s = corpsDe("reveillerSentinelle");
  const plafond = position(s, 'if (!plafond.ok) return { raison: "plafond" };', "plafond horaire");
  const quota = position(s, 'if (er || reveilsEpuises(reveils24h ?? NaN)) return { raison: "quota_du_jour" };', "quota du jour");
  const dispatch = position(s, "/dispatches", "dispatch");
  assert.ok(plafond < dispatch && quota < dispatch);
  assert.match(s, /\.eq\("event", EVT\.reveil\)/);
  assert.match(s, /event: EVT\.reveil/);
  assert.match(s, /verifierPlafondEnBase\(admin, "systeme:sentinelle-reveil", "sentinelle-reveil", \{ parMinute: 1, parHeure: 2 \}\)/);
  // Deux sources depuis le 2026-11-06 (parcours en panne) — la même exigence pour les deux :
  // seuls des comptes ANCIENS décident, comptés en base OU relus dans l'authentification.
  assert.match(s, /const mesure = a && a\.exact && a\.echecs30 != null \? a\.echecs30 : null;/, "la mesure en base n'est retenue qu'exacte");
  assert.match(s, /if \(mesure == null && !comptesParcours\) return \{ raison: "mesure_absente" \}/, "ni mesure en base ni parcours en panne chez des comptes anciens : pas de réveil");
  assert.match(s, /comptesErreurs: Math\.max\(mesure \|\| 0, comptesParcours\) \}/, "le réveil décide sur les comptes ANCIENS");
  assert.match(s, /p\.etat === "panne" && p\.panneConfirmee === true/, "seules les pannes CONFIRMÉES par des comptes anciens réveillent");
  const conf = corpsDe("confirmer");
  assert.match(conf, /delaiBorne\(estCompteAncien\(admin, uid, REVEIL\.ancienneteMinMs\), 3000, null/, "relu avec l'ancienneté du réveil, chaque lecture bornée dans le temps");
  assert.match(conf, /for \(const c of comptesAVerifier\(b\)\)/, "chaque parcours CANDIDAT, quel que soit son taux");
  assert.match(conf, /for \(const cote of \[c\.F, c\.N\]\)/, "les deux côtés : comptes en échec ET comptes sans échec");
  assert.match(conf, /const tires = melanger\(cote\)/, "ordre TIRÉ AU HASARD, jamais celui des lignes (revue de sécurité)");
  assert.match(conf, /if \(i < RELECTURES_PAR_COTE && budget > 0\) \{ aLire\.push\(uid\); budget--; \} else nonLus\.add\(uid\);/, "lecture bornée, et ce qui n'est pas relu est DIT");
  assert.match(conf, /confirmerPannes\(b, \{ anciens, verifies, nonLus \}\)/);
  const anciens = corpsDe("estCompteAncien");
  assert.match(anciens, /u && u\.email_confirmed_at && Date\.now\(\) - dateUtc\(u\.created_at\) >= ancienneteMs/, "confirmé ET assez ancien, sinon il ne compte pas");
  assert.match(FN, /async function lireParcoursVeille[\s\S]{0,400}await confirmer\(admin,/, "la veille confirme avant de juger");
  assert.match(FN, /async function lireParcours\(admin: Admin\)[\s\S]{0,600}await confirmer\(admin,/, "l'écran aussi");
  assert.equal(reveilsEpuises(11), false);
  assert.equal(reveilsEpuises(12), true);
  assert.equal(reveilsEpuises(NaN), true, "comptage illisible : on ne réveille pas");
  // Un paramètre nommé `gh` masquerait la fonction `gh()` (trouvé par ce verrou, 2026-10-12).
  for (const nom of ["reveillerSentinelle", "cadencerSentinelle", "proposerRetour", "remettrePrecedent", "retourManuel", "lirePrecedent", "retourApercu"]) {
    const corps = corpsDe(nom);
    assert.doesNotMatch(corps.slice(0, corps.indexOf("{")), /\bgh\s*:/, nom + " : un paramètre gh masquerait gh()");
  }
});

test("⑬ la proposition se compte EN BASE, sa clé est HMAC, et rien du texte client ne part vers GitHub ni dans la notification (mutation : recopier la famille dans le titre)", () => {
  const r = corpsDe("proposerRetour");
  assert.match(r, /admin\.rpc\("pilotage_familles_erreurs", \{ p_version: version, p_depuis:/);
  assert.match(r, /if \(estObjetAbsent\(error\)\) return \{ raison: "migration_absente" \}/);
  assert.match(r, /decideRetour\(\{ actif: true, version, deployeA, familles: familles \|\| \[\], dernier \}\)/);
  assert.match(r, /idGeste\(`\$\{EVT\.propose\}:\$\{version\}`, SECRET_GESTES\)/);
  assert.match(r, /code === "23505" \? "deja_proposee"/);
  const queue = r.slice(position(r, "if (JETON_GH) {", "issue"));
  assert.match(queue, /title: `\$\{TITRE_PROPOSITION\} version \$\{version\}`/);
  assert.match(queue, /body: corpsProposition\(\{ version: commit, famille: d\.famille, deployeA \}\)/);
  assert.doesNotMatch(queue, /d\.cle|\.message|familles\[|famille: String/, "ni le texte de la famille ni un message après la marque");
  assert.match(queue, /if \(!issue && !envoyes\) \{[\s\S]{0,200}\.delete\(\)\.eq\("id", id\)/, "personne prévenu : la marque s'efface, la veille réessaie");
  assert.match(queue, /issue = !!\(ri && ri\.ok\)/, "une issue refusée (403, 422) n'est pas une issue ouverte");
  // Le texte va au PILOTE seulement : lu par lireProposition, derrière la porte (etat).
  assert.equal(FN.split("lireProposition(").length - 1, 2, "déclaration + etat()");
  assert.ok(position(FN, 'case "etat": return json(await etat(admin, corps.frais === true));', "case etat") > position(FN, "if (!autorise(user, EXTRA))", "porte"));
});

// ─── Créneau ATOMIQUE de la veille (2026-11-06) ─────────────────────────────
// Mesuré en production : depuis le 2026-10-21, deux ordonnanceurs pg_net
// appellent la veille à la même seconde, et le plafond « lire, puis écrire »
// laissait passer les DEUX une fois sur deux (rappel J-1 envoyé deux fois le
// 30/10, voyant noté deux fois). Mutations éprouvées à la main : un seul
// créneau (`[m]`) → ⑮ rougit ; un identifiant aléatoire → ⑭ rougit ; un
// identifiant sans la minute → ⑮ rougit ; une panne lue comme un succès → ⑯.

/**
 * Faux `analytics_events` : une CLÉ PRIMAIRE (Set des id) et une INSERT
 * multi-lignes ATOMIQUE (une ligne en conflit → 23505, rien d'écrit), comme
 * PostgREST. Un tour de boucle avant d'écrire : deux appels lancés ensemble
 * s'entrelacent là, comme deux requêtes HTTP dans la même milliseconde.
 */
function fausseTable({ panne = false } = {}) {
  const ids = new Set();
  const ecrits = [];
  const essais = { lectures: 0, insertions: 0 };
  const client = { from: () => ({
    // La lecture préalable : `select("id").in("id", […]).limit(1)`.
    select: () => ({ in: (_col, liste) => ({ limit: async () => {
      essais.lectures++;
      await null;
      if (panne) return { data: null, error: { code: "08006", message: "connexion perdue" } };
      return { data: liste.filter((id) => ids.has(id)).slice(0, 1).map((id) => ({ id })), error: null };
    } }) }),
    insert: async (lignes) => {
      essais.insertions++;
      await null;
      if (panne) return { error: { code: "08006", message: "connexion perdue" } };
      const l = Array.isArray(lignes) ? lignes : [lignes];
      if (l.some((x) => ids.has(x.id))) return { error: { code: "23505", message: 'duplicate key value violates unique constraint "analytics_events_pkey"' } };
      for (const x of l) { ids.add(x.id); ecrits.push(x); }
      return { error: null };
    },
  }) };
  return { client, ids, ecrits, essais };
}
const SC = "secret-serveur-de-test-0123456789";
const M0 = Date.parse("2026-11-06T18:45:00Z");
const creneau = (t, ms, secret = SC) => prendreCreneau(t.client, "systeme:pilotage-veille", "pilotage-veille", secret, ms);

test("⑭ deux veilles dans la MÊME milliseconde (deux ordonnanceurs) : une seule prend le créneau", async () => {
  const t = fausseTable();
  const [a, b] = await Promise.all([creneau(t, M0 + 959), creneau(t, M0 + 993)]);
  assert.deepEqual([a, b].map((x) => x.ok).sort(), [false, true], "jamais les deux");
  assert.deepEqual([a, b].find((x) => !x.ok), { ok: false, raison: "pris" });
  assert.equal(t.ecrits.length, 2, "le gagnant tient sa minute ET la suivante, en une instruction");
  assert.ok(t.ecrits.every((x) => x.user_id === "systeme:pilotage-veille" && x.event === "edge_pilotage-veille"));
  assert.equal(t.ecrits[0].id, await idGeste("creneau:pilotage-veille:systeme:pilotage-veille:" + Math.floor(M0 / 60e3), SC), "l'identifiant est un HMAC sous le secret serveur");
});

test("⑮ deux passages acceptés sont toujours à plus de 60 s — même de part et d'autre d'une minute ronde", async () => {
  const t = fausseTable();
  assert.equal((await creneau(t, M0 - 10)).ok, true, "18:44:59.990");
  assert.equal((await creneau(t, M0 + 10)).ok, false, "18:45:00.010 : 20 ms plus tard, de l'autre côté de la minute — refusé");
  assert.equal((await creneau(t, M0 + 59e3)).ok, false, "18:45:59 : la minute suivante est tenue");
  assert.equal((await creneau(t, M0 + 60e3)).ok, true, "18:46:00.000 : 60,01 s après — la veille suivante passe");
  assert.equal((await creneau(t, M0 + 61e3)).ok, false);
  assert.equal((await creneau(t, M0 + 5 * 60e3)).ok, true, "le cron de 5 min n'est jamais gêné");
});

test("⑯ panne de la base ou secret serveur absent : le créneau est REFUSÉ (fail-closed), rien n'est écrit", async () => {
  const t = fausseTable({ panne: true });
  assert.deepEqual(await creneau(t, M0), { ok: false, raison: "erreur", code: "08006" }, "le code part dans la trace de la veille");
  assert.equal(t.ecrits.length, 0);
  const u = fausseTable();
  assert.deepEqual(await creneau(u, M0, ""), { ok: false, raison: "erreur", code: "secret" }, "sans secret, un créneau calculable d'avance serait préemptable par un client");
  assert.equal(u.ecrits.length, 0);
});

test("⑰ la veille prend son créneau sous le secret serveur, et les rappels aussi ; une transition d'état se note UNE fois, avant de sonner", () => {
  const fn = fs.readFileSync("supabase/functions/pilotage/index.ts", "utf8");
  assert.match(fn, /await prendreCreneau\(admin, "systeme:pilotage-veille", "pilotage-veille", SECRET_GESTES\);/);
  assert.match(fn, /if \(creneau\.raison === "erreur"\) console\.warn\("veille : créneau refusé "/, "un créneau en erreur laisse sa trace");
  assert.match(fn, /return envoyerRappels\(admin, \([^)]*\) => webpush\.sendNotification\(sub, charge, opts\), Date\.now\(\), SECRET_GESTES, ACCUSE\);/, "le secret des marques ET l'adresse des accusés");
  // Deux veilles qui se chevauchent lisent le même état : la seconde se heurte
  // à la clé primaire de la transition et ne sonne pas (mutation : sonner avant).
  const v = fn.slice(fn.indexOf("async function veille"), fn.indexOf("/** Rappels d'activité"));
  const note = v.indexOf("const id = prec && prec.le ? await idGeste(`pilotage_etat:${prec.le}`, SECRET_GESTES).catch(() => null) : null;");
  const sonne = v.indexOf("if (d.sonner && !dejaNotee) envoyes = await sonnerPilote(");
  assert.ok(note > 0 && sonne > note, "la transition est notée (clé HMAC de l'état remplacé) AVANT de sonner");
  assert.match(v, /dejaNotee = !!ee && String\(\(ee as \{ code\?: string \}\)\.code \|\| ""\) === "23505";/, "seul le doublon prouvé tait l'alerte ; toute autre erreur laisse sonner");
  assert.equal(v.split("sonnerPilote(").length - 1, 1, "un seul appel à la sonnerie dans la veille");
  // Une lecture de l'état EN ÉCHEC rend null, comme « aucun état » : une clé fixe
  // ferait de la seconde lecture en échec un « doublon », et tairait l'alerte
  // (revue de sécurité du 2026-11-06 ; mutation : clé « initial » sans état lu).
  assert.doesNotMatch(v, /pilotage_etat:\$\{prec \?/, "jamais de clé déterministe sans état lu");
  assert.doesNotMatch(v, /"initial"/);
});

test("⑱ un créneau déjà pris se LIT : l'appel refusé n'écrit rien (une rafale d'appels anonymes ne coûte plus une transaction chacun)", async () => {
  const t = fausseTable();
  assert.equal((await creneau(t, M0)).ok, true);
  const avant = t.essais.insertions;
  for (let i = 0; i < 20; i++) assert.deepEqual(await creneau(t, M0 + 1000 + i), { ok: false, raison: "pris" });
  assert.equal(t.essais.insertions, avant, "vingt refus, zéro insertion");
  assert.equal(t.essais.lectures, 21);
});

// ─── 2026-11-12 : le même verrou pour les GESTES du pilote (relancer, réparer). « Lire GitHub,
// puis ouvrir l'issue » laissait deux touchers simultanés ouvrir deux réparations — deux agents
// (tests/unit/pilotage-chemins.test.mjs ⑯ ㉒, rouges avant ce lot).
import { rendreCreneau } from "../../supabase/functions/_shared/autonomie.js";
import { creerBase } from "./lib/fausse-base.mjs";

test("⑲ un geste prend son créneau sur une AUTRE période, qui entre dans la clé — celle d'une minute ne change pas ; rendu, le créneau se reprend aussitôt", async () => {
  const base = creerBase();
  const admin = base.client("https://banc.supabase.co", "cle-de-service");
  const T = Date.parse("2026-11-12T15:00:30Z");
  const DIX_MIN = 10 * 60e3;
  const prendre = (ms) => prendreCreneau(admin, "systeme:pilotage", "pilotage-reparer-issue-73", SC, ms, DIX_MIN);
  const a = await prendre(T);
  assert.equal(a.ok, true);
  assert.equal(a.ids.length, 2, "sa tranche et la suivante, en une instruction");
  assert.deepEqual(await prendre(T + 30e3), { ok: false, raison: "pris" }, "trente secondes plus tard");
  assert.deepEqual(await prendre(T + 12 * 60e3), { ok: false, raison: "pris" }, "douze minutes plus tard : la tranche suivante est tenue aussi");
  assert.equal((await prendre(T + 20 * 60e3)).ok, true, "vingt minutes plus tard : libre");
  // Une autre cible ne se gêne pas.
  assert.equal((await prendreCreneau(admin, "systeme:pilotage", "pilotage-reparer-issue-74", SC, T, DIX_MIN)).ok, true);
  // La clé d'une minute est EXACTEMENT celle d'avant ce lot : deux révisions de la fonction qui se
  // chevauchent pendant un déploiement prennent le même créneau de veille.
  const minute = await prendreCreneau(admin, "systeme:pilotage-veille", "pilotage-veille", SC, T);
  assert.equal(minute.ids[0], await idGeste("creneau:pilotage-veille:systeme:pilotage-veille:" + Math.floor(T / 60e3), SC));
  assert.equal(a.ids[0], await idGeste("creneau:pilotage-reparer-issue-73:systeme:pilotage:" + DIX_MIN + ":" + Math.floor(T / DIX_MIN), SC), "la période entre dans la clé");
  assert.ok(base.table("analytics_events").every((l) => l.event.startsWith("edge_")), "des lignes edge_* : la purge courte les efface après 2 h");
  // Rendu (GitHub a refusé le geste) : le pilote peut retoucher tout de suite.
  assert.equal(await rendreCreneau(admin, a), true);
  assert.equal((await prendre(T + 40e3)).ok, true);
  assert.equal(await rendreCreneau(admin, { ok: false, raison: "pris" }), false, "rien à rendre");
  assert.equal(await rendreCreneau(admin, null), false);
  // Une base qui refuse l'effacement ne casse rien : le créneau expire seul.
  base.panne = (q) => (q.type === "delete" ? { code: "08006", message: "connexion perdue" } : null);
  assert.equal(await rendreCreneau(admin, minute), false);
  base.panne = null;
  // Une période absurde retombe sur la minute.
  const absurde = await prendreCreneau(admin, "systeme:x", "y", SC, T, 5);
  assert.equal(absurde.ids[0], await idGeste("creneau:y:systeme:x:" + Math.floor(T / 60e3), SC));
});

// ─── ③ La cadence (2026-11-21) ───────────────────────────────────────────────
// « Elle est censée être activée constamment » : le cron horaire n'était servi que 3 à 4 fois
// par jour. Mutations éprouvées : `<` → `<=` sur l'intervalle (⑳ rougit à 60 min pile) ; relancer
// pendant un passage en cours, ou sur une lecture illisible (⑳) ; relancer derrière un réveil,
// retirer la politique ou le plafond, noter avant le 204 (㉑).
test("⑳ cadence : relancer dès que le dernier passage TERMINÉ a une heure ; jamais en pause, en cours, ni à l'aveugle", () => {
  const fini = (min) => ({ etat: "completed", conclusion: "success", le: ilYa(min) });
  assert.equal(CADENCE.intervalleMs, 60 * 60e3);
  assert.equal(doitCadencerSentinelle({ dernierRun: fini(61), maintenant: T0 }).relancer, true);
  assert.match(doitCadencerSentinelle({ dernierRun: fini(61), maintenant: T0 }).raison, /il y a 61 min/);
  assert.equal(doitCadencerSentinelle({ dernierRun: fini(60), maintenant: T0 }).relancer, true, "une heure pile : c'est l'heure");
  assert.equal(doitCadencerSentinelle({ dernierRun: fini(59), maintenant: T0 }).raison, "run_recent");
  assert.equal(doitCadencerSentinelle({ dernierRun: fini(10 * 60), maintenant: T0 }).relancer, true, "le cas mesuré du 21/11 : 10 h sans passage");
  // Un passage CASSÉ espace la cadence à 2 h (contre-revue de #1007) : chaque passage rouge commente
  // [SENTINELLE MUETTE], un e-mail — un jeton expiré en envoyait ~22 par jour. Mutation : relancer à
  // l'heure après un échec → rougit. Annulé ou sauté n'est pas cassé : l'heure normale.
  for (const conclusion of CONCLUSIONS_CASSEES) {
    assert.equal(doitCadencerSentinelle({ dernierRun: { ...fini(90), conclusion }, maintenant: T0 }).raison, "echec_recent", conclusion);
    assert.equal(doitCadencerSentinelle({ dernierRun: { ...fini(119), conclusion }, maintenant: T0 }).relancer, false, conclusion);
    assert.equal(doitCadencerSentinelle({ dernierRun: { ...fini(120), conclusion }, maintenant: T0 }).relancer, true, conclusion);
  }
  assert.match(doitCadencerSentinelle({ dernierRun: { ...fini(130), conclusion: "failure" }, maintenant: T0 }).raison, /en échec\) il y a 130 min/);
  for (const conclusion of ["cancelled", "skipped", "neutral", null]) {
    assert.equal(doitCadencerSentinelle({ dernierRun: { ...fini(61), conclusion }, maintenant: T0 }).relancer, true, String(conclusion));
  }
  assert.equal(CADENCE.apresEchecMs, 2 * 3600e3);
  assert.equal(doitCadencerSentinelle({ pause: true, dernierRun: fini(600), maintenant: T0 }).raison, "pause", "la pause du pilote gagne");
  for (const etat of ["queued", "in_progress", "waiting", "pending", undefined]) {
    assert.deepEqual(doitCadencerSentinelle({ dernierRun: { etat, le: ilYa(600) }, maintenant: T0 }), { relancer: false, raison: "run_en_cours" }, "un passage pas terminé (" + etat + ") : on attend");
  }
  // Le verdict ENTIER, pas sa seule raison (réinjection du 23/12 : « date illisible → relancer: true » passait).
  const ILLISIBLE = { relancer: false, raison: "run_illisible" };
  assert.deepEqual(doitCadencerSentinelle({ dernierRun: null, maintenant: T0 }), ILLISIBLE, "GitHub illisible : rien à l'aveugle");
  assert.deepEqual(doitCadencerSentinelle({ dernierRun: { etat: "completed", le: "pas une date" }, maintenant: T0 }), ILLISIBLE);
  assert.deepEqual(doitCadencerSentinelle({ dernierRun: { etat: "completed" }, maintenant: T0 }), ILLISIBLE);
  assert.equal(doitCadencerSentinelle({}).relancer, false);
  assert.equal(doitCadencerSentinelle().relancer, false);
});

test("㉑ cadence, câblage : après le réveil, sous la politique, un plafond EN BASE avant le dispatch, la marque après le 204 ; rien d'autre ne part vers GitHub", () => {
  const s = corpsDe("cadencerSentinelle");
  const jeton = position(s, "if (!JETON_GH) return { inactif: true };", "sans jeton, rien");
  // Un réveil interrompu (délai, exception) a peut-être été accepté : pas de second passage (mutation : `reveil.lance` seul).
  const apresReveil = position(s, 'if (reveil && (reveil.lance || reveil.erreur)) return { raison: "reveil" };', "un réveil vient de partir, ou peut-être");
  const pol = position(s, 'autoriser(POLITIQUE, "cadence_sentinelle", { pause: !!etatGh.pause })', "politique");
  const decision = position(s, "doitCadencerSentinelle({ pause: !!etatGh.pause, dernierRun: etatGh.runs.sentinelle || null })", "décision pure");
  const plafond = position(s, 'verifierPlafondEnBase(admin, "systeme:sentinelle-cadence", "sentinelle-cadence", { parMinute: 1, parHeure: CADENCE.parHeure })', "plafond horaire en base");
  const refus = position(s, 'if (!plafond.ok) return { raison: "plafond" };', "plafond refusé");
  const dispatch = position(s, "/actions/workflows/${RELANCES.sentinelle.fichier}/dispatches", "dispatch du workflow de la Sentinelle");
  const ok204 = position(s, 'if (r.status !== 204) return { raison: "refus_github_" + r.status };', "seul un 204 est un départ");
  const marque = position(s, "event: EVT.cadence", "marque");
  assert.ok(jeton < apresReveil && apresReveil < pol && pol < decision && decision < plafond && plafond < refus && refus < dispatch && dispatch < ok204 && ok204 < marque);
  assert.match(s, /body: JSON\.stringify\(\{ ref: "main" \}\)/, "seule la branche part : aucune donnée de production vers GitHub");
  assert.equal((s.match(/await gh\(/g) || []).length, 1, "un seul appel à GitHub");
  // Dans la veille : après le réveil, avec son résultat ; et dans le battement.
  const v = FN.slice(FN.indexOf("async function veille("), FN.indexOf("/** Rappels d'activité"));
  const r = position(v, "const reveil = await etape(() => reveillerSentinelle(", "réveil");
  const c = position(v, "const cadence = await etape(() => cadencerSentinelle(admin, e.github as GhEtat | null, reveil));", "cadence");
  assert.ok(r < c, "la cadence lit ce que le réveil vient de faire");
  assert.match(v, /gestes: \{ delestage, reveil, cadence, cadenceVeille, cadenceVisiteur, retour, canari, essai, remboursements \}/, "le battement dit ce que la cadence a fait");
});

// La cadence rend le dernier passage toujours récent (< ~65 min) : à 45 min de garde, le réveil ne
// partait plus que 20 min par heure — jusqu'à 49 min après le début d'un incident (contre-revue de
// #1007, simulation minute par minute). Mutation : remettre `runRecentMs` à 45 min → ㉒ rougit.
import { CONCLUSIONS_ECHEC } from "../../supabase/functions/_shared/pilotage.js";
test("㉒ avec la cadence, le réveil part dans le quart d'heure d'un incident, où qu'il tombe dans le cycle ; « cassé » a une seule définition", () => {
  const tick = 5 * 60e3; // la veille (pg_cron)
  // Le passage précédent a fini à 0 ; la cadence relance à `CADENCE.intervalleMs`, et ce passage-là
  // voit l'incident lui aussi. L'incident commence à `debut` ; la veille le voit au tick suivant.
  let pire = 0;
  for (let debut = 0; debut < CADENCE.intervalleMs; debut += 60e3) {
    let t = (Math.floor(debut / tick) + 1) * tick;
    const reveil = (age) => doitReveillerSentinelle({ enquetes: 0, comptesErreurs: 3, dernierRun: { etat: "completed", le: new Date(T0 - age).toISOString() }, maintenant: T0 }).reveiller;
    while (t < CADENCE.intervalleMs && !reveil(t)) t += tick;
    pire = Math.max(pire, Math.min(t, CADENCE.intervalleMs) - debut);
  }
  assert.ok(pire <= 15 * 60e3, "pire délai avant un passage : " + pire / 60e3 + " min");
  // Et un plancher : au moins un tour de veille, le temps que GitHub liste le passage qu'il vient d'accepter.
  assert.ok(REVEIL.runRecentMs >= tick, "la garde du réveil couvre au moins un tour de veille");
  assert.deepEqual([...CONCLUSIONS_CASSEES], [...CONCLUSIONS_ECHEC], "un passage « cassé » se juge comme à l'écran");
});

// ─── ④ Les veilleurs passent à l'heure, eux aussi (2026-12-24) ───────────────────────────────
// La veille de production et le robot visiteur n'avaient que le cron de GitHub. Mesuré le 23/12 : la
// veille servie 2,8 fois par jour sur 48 demandées (écart médian 7,9 h, pire 26,6 h, sur ses 100
// derniers passages planifiés) ; le robot, 2 passages planifiés en 17 heures.
// Mutations éprouvées : donner à l'un l'intervalle de l'autre, `<` → `<=` à l'intervalle pile, une clé
// hors liste qui relance, relancer en cours ou à l'aveugle, la pause qui suspend (㉓) ; la politique
// retirée ou échangée, le plafond retiré ou partagé entre les deux, la marque avant le 204, un second
// appel à `cadencerVeilleur` sans politique, l'étape retirée de la veille ou du battement (㉔).
test("㉓ veilleurs : la veille de production à 30 min, le robot visiteur à l'heure ; liste fermée, jamais en cours ni à l'aveugle, espacés après un échec — et la pause ne les suspend PAS", () => {
  const fini = (min, extra = {}) => ({ etat: "completed", conclusion: "success", le: ilYa(min), ...extra });
  const d = (cle, dernierRun) => doitCadencerVeilleur({ cle, dernierRun, maintenant: T0 });
  assert.deepEqual(Object.keys(CADENCES_VEILLEURS), ["veille", "visiteur"], "liste fermée : deux veilleurs");
  assert.deepEqual({ ...CADENCES_VEILLEURS.veille }, { fichier: "veille-production.yml", intervalleMs: 30 * 60e3, apresEchecMs: 2 * 3600e3, parHeure: 2 });
  assert.deepEqual({ ...CADENCES_VEILLEURS.visiteur }, { fichier: "robot-visiteur.yml", intervalleMs: 60 * 60e3, apresEchecMs: 2 * 3600e3, parHeure: 1 });
  assert.ok(Object.isFrozen(CADENCES_VEILLEURS) && Object.isFrozen(CADENCES_VEILLEURS.veille) && Object.isFrozen(CADENCES_VEILLEURS.visiteur));
  // Chacun son intervalle (mutation : donner au robot celui de la veille → le robot relancé à 31 min rougit).
  assert.deepEqual(d("veille", fini(29)), { relancer: false, raison: "run_recent" });
  assert.equal(d("veille", fini(30)).relancer, true, "30 min pile : c'est l'heure");
  assert.match(d("veille", fini(31)).raison, /^dernier passage il y a 31 min$/);
  assert.equal(d("veille", fini(8 * 60)).relancer, true, "le cas mesuré le 23/12 : près de 8 h sans passage");
  assert.deepEqual(d("visiteur", fini(31)), { relancer: false, raison: "run_recent" }, "le robot passe à l'heure, pas à la demi-heure");
  assert.deepEqual(d("visiteur", fini(59)), { relancer: false, raison: "run_recent" });
  assert.equal(d("visiteur", fini(60)).relancer, true);
  for (const cle of Object.keys(CADENCES_VEILLEURS)) {
    // Un passage CASSÉ espace la relance à 2 h : chaque passage rouge est un e-mail de GitHub, et la veille
    // commente [VEILLE MUETTE] à chacun. Annulé ou sauté n'est pas cassé : l'intervalle normal.
    for (const conclusion of CONCLUSIONS_CASSEES) {
      assert.deepEqual(d(cle, fini(90, { conclusion })), { relancer: false, raison: "echec_recent" }, cle + " · " + conclusion);
      assert.equal(d(cle, fini(119, { conclusion })).relancer, false, cle + " · " + conclusion);
      assert.equal(d(cle, fini(120, { conclusion })).relancer, true, cle + " · " + conclusion);
    }
    assert.match(d(cle, fini(130, { conclusion: "failure" })).raison, /^dernier passage \(en échec\) il y a 130 min$/);
    for (const conclusion of ["cancelled", "skipped", "neutral", null]) assert.equal(d(cle, fini(61, { conclusion })).relancer, true, cle + " · " + conclusion);
    for (const etat of ["queued", "in_progress", "waiting", "pending", undefined]) {
      assert.deepEqual(d(cle, { etat, le: ilYa(600) }), { relancer: false, raison: "run_en_cours" }, cle + " : un passage pas terminé (" + etat + "), on attend");
    }
    // Le verdict ENTIER : une raison juste sur un `relancer: true` lancerait à l'aveugle.
    const ILLISIBLE = { relancer: false, raison: "run_illisible" };
    assert.deepEqual(d(cle, null), ILLISIBLE, cle + " : GitHub illisible, rien à l'aveugle");
    assert.deepEqual(d(cle, undefined), ILLISIBLE);
    assert.deepEqual(d(cle, "completed"), ILLISIBLE);
    assert.deepEqual(d(cle, { etat: "completed", le: "pas une date" }), ILLISIBLE);
    assert.deepEqual(d(cle, { etat: "completed" }), ILLISIBLE);
    assert.deepEqual(d(cle, { etat: "completed", le: null }), ILLISIBLE);
    // La pause du pilote suspend ce qui AGIT ; un veilleur lit et prévient (mutation : `if (pause) return` → rougit).
    assert.equal(doitCadencerVeilleur({ cle, pause: true, dernierRun: fini(61), maintenant: T0 }).relancer, true, cle + " : la pause ne le suspend pas");
    assert.equal(CADENCES_VEILLEURS[cle].apresEchecMs, 2 * 3600e3);
  }
  // Liste FERMÉE : aucune autre clé ne relance quoi que ce soit, pas même une propriété héritée.
  for (const cle of ["sentinelle", "deploy", "securite", "toString", "constructor", "__proto__", "hasOwnProperty", "", " veille", "VEILLE", null, undefined, 0, 1, {}, ["veille"]]) {
    assert.deepEqual(doitCadencerVeilleur({ cle, dernierRun: fini(600), maintenant: T0 }), { relancer: false, raison: "hors_liste" }, String(cle));
  }
  assert.equal(doitCadencerVeilleur({}).relancer, false);
  assert.equal(doitCadencerVeilleur().relancer, false);
  // Sans horloge donnée, celle du système : un passage d'il y a dix ans est dû, un passage de maintenant ne l'est pas.
  assert.equal(doitCadencerVeilleur({ cle: "veille", dernierRun: { etat: "completed", conclusion: "success", le: "2016-01-01T00:00:00Z" } }).relancer, true);
  assert.equal(doitCadencerVeilleur({ cle: "veille", dernierRun: { etat: "completed", conclusion: "success", le: new Date().toISOString() } }).raison, "run_recent");
});

test("㉔ veilleurs, câblage : chacun sous SA politique avant tout, un plafond EN BASE à SA clé avant le dispatch, la marque après le 204 ; seule la branche part vers GitHub", () => {
  for (const [fn, id, cle] of [["cadencerVeille", "cadence_veille", "veille"], ["cadencerVisiteur", "cadence_visiteur", "visiteur"]]) {
    const s = corpsDe(fn);
    const pol = position(s, `const pol = autoriser(POLITIQUE, "${id}");`, fn + " : sa politique");
    const refus = position(s, 'if (!pol.ok) return { raison: "politique:" + pol.raison };', fn + " : politique refusée");
    const geste = position(s, `return await cadencerVeilleur(admin, etatGh, "${cle}");`, fn + " : son veilleur");
    assert.ok(pol < refus && refus < geste, fn + " : la politique d'abord");
    assert.equal((s.match(/autoriser\(/g) || []).length, 1, fn + " : une seule politique consultée");
    assert.equal((s.match(/cadencerVeilleur\(/g) || []).length, 1, fn + " : un seul veilleur lancé");
  }
  // Le geste lui-même n'est appelé que par ces deux fonctions : jamais sans politique.
  assert.equal((FN.match(/cadencerVeilleur\(/g) || []).length, 3, "sa déclaration et ses deux appels");
  const s = corpsDe("cadencerVeilleur");
  const jeton = position(s, "if (!JETON_GH) return { inactif: true };", "sans jeton, rien");
  const illisible = position(s, 'if (!etatGh || !etatGh.runs) return { raison: "github_illisible" };', "GitHub illisible, rien — et c'est dit");
  const regle = position(s, "const regle = CADENCES_VEILLEURS[cle];", "sa règle");
  const decision = position(s, "doitCadencerVeilleur({ cle, dernierRun: etatGh.runs[cle] || null })", "décision pure, sur SON dernier passage");
  const attend = position(s, "if (!d.relancer) return { raison: d.raison };", "pas dû : rien");
  const plafond = position(s, 'verifierPlafondEnBase(admin, "systeme:" + cle + "-cadence", cle + "-cadence", { parMinute: 1, parHeure: regle.parHeure })', "plafond horaire en base, à sa clé");
  const refus = position(s, 'if (!plafond.ok) return { raison: "plafond" };', "plafond refusé");
  const dispatch = position(s, "/actions/workflows/${regle.fichier}/dispatches", "dispatch de SON workflow");
  const ok204 = position(s, 'if (r.status !== 204) return { raison: "refus_github_" + r.status };', "seul un 204 est un départ");
  const marque = position(s, "event: EVT.cadenceVeilleur, properties: { cle, raison: d.raison }", "marque, avec la clé");
  assert.ok(jeton < illisible && illisible < regle && regle < decision && decision < attend && attend < plafond && plafond < refus && refus < dispatch && dispatch < ok204 && ok204 < marque);
  assert.match(s, /body: JSON\.stringify\(\{ ref: "main" \}\)/, "seule la branche part : aucune donnée de production vers GitHub");
  assert.equal((s.match(/await gh\(/g) || []).length, 1, "un seul appel à GitHub");
  assert.doesNotMatch(s, /pause/, "la pause n'entre pas dans ce geste");
  // Le robot visiteur est LU avec les autres passages, sur main, par son fichier de la liste fermée.
  assert.match(FN, /run\("visiteur", CADENCES_VEILLEURS\.visiteur\.fichier\)/, "le dernier passage du robot est lu");
  assert.match(FN, /runs: \{ sentinelle, veille, deploy, securite, fonctions, visiteur \}/, "et rendu avec les autres");
  // Dans la veille : APRÈS tout ce qui compte davantage — l'alerte, le délestage, le réveil, les
  // remboursements (un GitHub muet coûte 10 s par appel : il ne doit retarder que le battement) — et
  // AVANT le battement, qui dit ce que chaque cadence a fait. Mutation : les remonter avant les
  // remboursements → rougit.
  const v = FN.slice(FN.indexOf("async function veille("), FN.indexOf("/** Rappels d'activité"));
  const sonne = position(v, "envoyes = await sonnerPilote(admin,", "l'alerte au pilote");
  const dernier = Math.max(...["delestageAuto(admin", "reveillerSentinelle(admin", "cadencerSentinelle(admin", "proposerRetour(admin", "emettreCanari()", "noterCanari(admin", "essayerAlertes(admin", "rembourserPlaces(admin"]
    .map((g) => position(v, "await etape(() => " + g, "étape " + g)));
  const cv = position(v, "const cadenceVeille = await etape(() => cadencerVeille(admin, e.github as GhEtat | null));", "étape de la veille de production");
  const cr = position(v, "const cadenceVisiteur = await etape(() => cadencerVisiteur(admin, e.github as GhEtat | null));", "étape du robot visiteur");
  const battre = position(v, "const battement = await etape(() => battre(admin,", "le battement");
  const bat = position(v, "gestes: { delestage, reveil, cadence, cadenceVeille, cadenceVisiteur, retour, canari, essai, remboursements }", "le battement dit ce que chaque cadence a fait");
  assert.ok(sonne < dernier && dernier < cv && cv < cr && cr < battre && battre < bat, "après tous les autres gestes, avant le battement");
  // Et rien ne s'intercale entre eux et le battement : une étape ajoutée là attendrait derrière GitHub.
  const ligneRobot = "const cadenceVisiteur = await etape(() => cadencerVisiteur(admin, e.github as GhEtat | null));";
  assert.doesNotMatch(v.slice(cr + ligneRobot.length, battre), /await etape\(/, "une nouvelle étape se range AVANT les veilleurs");
});
