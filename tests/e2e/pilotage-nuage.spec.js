// ═══════════════════════════════════════════════════════════════════════════
// PILOTAGE NUAGE (2026-09-28, refait le 2026-11-04) — la page /pilotage/, LE
// centre de pilotage, sans PC. Un seul écran pour les deux besoins : ce qu'il y a à
// régler (un bouton par problème, aucune confirmation) et le nombre d'utilisateurs.
// Le reste (d'où viennent les gens, détail technique, réglages) est rangé plus bas.
// La session (jeton sb-…) et la fonction `pilotage` sont SIMULÉES : rien ne
// part vers la production. La liste « À faire » du faux état est construite par
// la VRAIE fonction `aFaire` (_shared/pilotage.js) : la page est éprouvée sur
// ce que le serveur rend, pas sur une copie à la main.
// On mesure : écran de connexion sans session, rendu au gabarit iPhone, textes
// HOSTILES rendus en texte, refus 403 dit en clair, chaque geste envoie
// EXACTEMENT sa demande, et s'annule pendant 5 s, données périmées dites, jamais de
// faux « rien à régler ». Le délai d'annulation est réduit partout (poserSession),
// sauf dans les tests qui le mesurent.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { sansDonneesDistantes } = require("./app-helper");

const FONCTION = "**/functions/v1/pilotage";
const CHARGE = '<img src=x onerror="window.__pwn=1">';

function jwt(email) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return b({ alg: "HS256", typ: "JWT" }) + "." + b({ sub: "11111111-1111-4111-8111-111111111111", email, role: "authenticated", exp: 4102444800 }) + ".sig";
}
async function poserSession(page, email = "passioadmin@gmail.com", delaiAnnuler = 30) {
  await page.addInitScript(([cle, jeton, email, delai]) => {
    window.PILOTAGE_DELAI_ANNULER_MS = delai;
    localStorage.setItem(cle, JSON.stringify({
      access_token: jeton, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
      user: { id: "11111111-1111-4111-8111-111111111111", email, aud: "authenticated", role: "authenticated" },
    }));
  }, ["sb-njkiyoklssvefstljemx-auth-token", jwt(email), email, delaiAnnuler]);
}
const MAINTENANT = new Date().toISOString();
const IL_Y_A_3H = new Date(Date.now() - 3 * 3600e3).toISOString();
const SERIE = [0, 1, 0, 2, 1, 0, 3].map((n, i) => ({ jour: "2026-09-2" + (2 + i), n }));
// La tête de chaque PR telle que l'écran la montre : le geste « fusionner » la renvoie (2026-11-12).
const TETE = (c) => c.repeat(40);
const GH = {
  issues: [{ numero: 12, titre: CHARGE, labels: ["sentinelle", "humain"], url: "javascript:alert(1)", depuis: MAINTENANT, pr: false, pause: false },
    { numero: 13, titre: "fix: correctif", labels: [], url: "https://github.com/PASSIO74/passio-app/pull/13", depuis: MAINTENANT, pr: true, pause: false, correctif: true, externe: false, sha: TETE("c") }],
  runs: { sentinelle: { etat: "completed", conclusion: "success", le: MAINTENANT, url: "https://github.com/PASSIO74/passio-app/actions/runs/1" }, veille: null, deploy: { etat: "completed", conclusion: "success", le: IL_Y_A_3H, url: null } },
  pause: false,
  aReparer: [{ cible: "issue", numero: 12, libelle: "#12 · " + CHARGE, url: null, enCours: null }],
  luLe: MAINTENANT,
};
const BASE = {
  genereLe: MAINTENANT,
  verdict: { couleur: "rouge", titre: "Problème en cours", raisons: ["1 sujet(s) qui t'attendent"] },
  disponibilite: { repond: true, depuis: MAINTENANT, veilleLe: MAINTENANT },
  sante: { evenements15: 40, erreursJs15: 2, api5xx15: 0, erreurs24h: 3 },
  erreurs: { serie: SERIE, total7: 7, total7Prec: 2, details: [{ message: CHARGE, n: 3, comptes: 1, plateformes: [{ nom: "Android", n: 3 }], pages: [{ nom: "/fil", n: 3 }], premier: MAINTENANT, dernier: MAINTENANT, serie: SERIE }] },
  utilisateurs: { total: 41, inscritsJour: 1, inscritsSemaine: 6, inscritsSemainePrec: 4, serieInscriptions: SERIE, maintenant: { comptes: 2, appareils: 3 }, aujourdhui: { comptes: 9, appareils: 12, horsPublic: 4 } },
  activation: { cohorte: 4, mures: 3, activesMures: 1, taux: 33, enCours: 1, enCoursActives: 0, premiers: { message: 1 }, jours: 7, cohorteJours: 30, crees: 6, echantillon: null,
    // Les comptes créés, par leur NOM (2026-10-23) — tels que comptesRecents les rend.
    nouveaux: [
      { nom: CHARGE, nomLu: true, cree: MAINTENANT, confirme: false, voie: "e-mail", actif: null },
      { nom: "Léa", nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "Google", actif: true },
      { nom: null, nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "e-mail", actif: false },
      { nom: "Sam", nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "Google", actif: false },
      { nom: "Jo", nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "e-mail", actif: false },
      { nom: "Ana", nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "e-mail", actif: false },
      { nom: "Tom", nomLu: true, cree: IL_Y_A_3H, confirme: true, voie: "e-mail", actif: false },
    ],
    // Le total des inscrits (2026-10-24), toutes dates, et la marche (2026-11-04).
    inscrits: { total: 13, tronque: false, semaine: 2, semainePrec: 3, mois: 6, courbe: [
      { jour: "2026-06-23", n: 2, total: 2 }, { jour: "2026-08-05", n: 3, total: 5 }, { jour: "2026-09-08", n: 2, total: 7 }, { jour: "2026-10-20", n: 6, total: 13 },
    ] } },
  tendances: { inscriptions: { actuel: 6, precedent: 4, delta: 2, sens: "hausse", bon: true, pct: 50 }, erreurs: { actuel: 7, precedent: 2, delta: 5, sens: "hausse", bon: false, pct: 250 } },
  miseEnLigne: { le: IL_Y_A_3H, etat: "ok", dureeMs: 3 * 3600e3, apres: 1, avant: 4, tendance: null },
  signalements: { ouverts: 1, liste: [{ id: "rep_1", type: "post", motif: CHARGE, le: MAINTENANT }] },
  capacite: { mesuresServeur: true, jauges: [
    { cle: "connexions", libelle: "Connexions en direct (comptes)", valeur: 360, plafond: 500, unite: "", pct: 72, couleur: "orange", estimation: true },
    { cle: "base", libelle: "Base de données", valeur: 104857600, plafond: 8589934592, unite: "octets", pct: 1.2, couleur: "vert", estimation: false },
  ] },
  alertes: { appareils: 2, vapid: true },
  historique: [{ le: MAINTENANT, couleur: "orange", dispo: true, raisons: ["la veille signale un problème"] }],
  github: GH,
  relancesPossibles: [{ cle: "sentinelle", libelle: "Sentinelle" }],
  gestesGithub: true,
  autonomie: { reveilSentinelle: true, retour: { mode: "inactif", jeton: false, proposition: null } },
  nonLus: [],
  erreursLecture: {},
};

// La liste « À faire » est celle que la fonction construirait (vraie fonction).
// ⚠️ `require()` et non `import()` (audit du 2026-11-02) : `_shared/pilotage.js`
// est un module ES dans un dossier sans `"type": "module"`. Node 22 le charge
// par `require(esm)` dans les deux cas ; mais le chargeur ESM que Playwright
// enregistre (`node:module.register`, transform Babel des fichiers hors
// node_modules) le compile en CommonJS sous `import()` avec Playwright 1.60 —
// « SyntaxError: Unexpected token 'export' », les 22 tests de la suite rouges
// en local alors qu'ils passent en CI (1.64.1). `require()` ne passe pas par ce
// chargeur : même module, même fonction, quelle que soit la version du banc.
let aFaire;
test.beforeAll(() => { ({ aFaire } = require("../../supabase/functions/_shared/pilotage.js")); });
/** Un état complet : la base, des surcharges, et sa liste « À faire » recalculée. */
function etat(extra = {}) {
  const e = { ...BASE, ...extra };
  if (!("aFaire" in extra)) e.aFaire = aFaire(e);
  return e;
}

/** Route la fonction : l'état pour « etat », { ok, message } pour tout geste, et garde les corps reçus. */
async function routerFonction(page, envois, e = etat(), reponses = {}) {
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push({ corps, auth: r.request().headers().authorization || "" });
    await r.fulfill({ json: corps.action === "etat" ? e : reponses[corps.action] || { ok: true, message: "Fait (banc)." } });
  });
}
const sansBarreHorizontale = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const gestes = (envois) => envois.filter((e) => e.corps.action !== "etat");
/** Depuis n'importe où : l'accueil, puis la page rangée en bas. */
async function aller(page, vue) {
  const retour = page.locator("#retour");
  if (await retour.isVisible()) await retour.click();
  await expect(page.locator("#accueil")).toBeVisible();
  await page.click(`.plus button[data-tab="${vue}"]`);
  await expect(page.locator("#" + vue)).toBeVisible();
}
async function accueil(page) {
  const retour = page.locator("#retour");
  if (await retour.isVisible()) await retour.click();
  await expect(page.locator("#accueil")).toBeVisible();
}
/** Un geste rangé sous le texte de la ligne (refuser, fermer…). */
async function autreChoix(ligne, libelle) {
  if (!(await ligne.locator("details").evaluate((d) => d.open))) await ligne.locator("summary").click();
  await ligne.locator("button", { hasText: libelle }).click();
}

// ⚠️ `serviceWorkers: "block"` (2026-11-04) : dès que le service worker du pilotage contrôle la page,
// WebKit envoie les appels à la fonction sans passer par `page.route` : le geste du banc partait vers
// la VRAIE fonction avec son faux jeton (401 mesuré). C'est ce qui avait sorti cette suite du socle
// iPhone le 2026-10-11, attribué à tort à confirm() : un défaut du banc, pas d'iPhone.
test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => { await sansDonneesDistantes(page); });

test("① sans session : écran de connexion, jamais l'application", async ({ page }) => {
  await page.goto("/pilotage/");
  await expect(page.locator("#ecranConnexion")).toBeVisible();
  await expect(page.locator("#app")).toBeHidden();
});

test("② Accueil : UN écran, ce qu'il y a à régler et le nombre d'utilisateurs, sans barre d'onglets ni débordement", async ({ page }) => {
  const soucis = [];
  page.on("pageerror", (e) => soucis.push(e.message));
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictTitre")).toHaveText("Problème en cours");
  await expect(page.locator(".barre"), "plus de barre d'onglets").toHaveCount(0);
  // Les problèmes : l'issue « À toi », le correctif, le signalement et la jauge orange
  // (connexions à 72 %) — trois d'un coup, pour garder la croissance sur l'écran.
  await expect(page.locator("#verdictDetail")).toHaveText("4 choses à régler.");
  const af = page.locator("#afaire");
  await expect(af.locator("article")).toHaveCount(3);
  await expect(page.locator("#afaireSuite")).toHaveText("Voir le dernier");
  await page.click("#afaireSuite");
  await expect(af.locator("article")).toHaveCount(4);
  await expect(page.locator("#afaireSuite")).toBeHidden();
  await expect(af).toContainText("Connexions en direct (comptes)");
  await expect(af.locator("article").first()).toContainText("Un problème attend ta décision");
  await expect(af.locator("article").first()).toContainText("Claude prépare le correctif.");
  await expect(af).toContainText("Un correctif est prêt");
  await expect(af).toContainText("Quelqu'un a signalé une publication");
  // Les textes de tiers, en TEXTE, jamais en balises.
  expect(await af.textContent()).toContain("#12 · " + CHARGE);
  await expect(af).toContainText("#13 · fix: correctif");
  await expect(af).toContainText("« " + CHARGE + " »");
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  expect(await page.locator('a[href^="javascript"]').count()).toBe(0);
  // Un seul bouton par problème, celui-ci sans choix à faire ; le reste est replié.
  await expect(af.locator("article").first().locator(".btn-regler")).toHaveText("Régler");
  await expect(af.locator("article").first().locator("button", { hasText: "Ce n'est pas un problème" })).toBeHidden();
  // La croissance : le nombre, sa marche, et qui est là.
  await expect(page.locator("#totalNombre")).toHaveText("13");
  await expect(page.locator("#totalLibelle")).toHaveText("utilisateurs");
  await expect(page.locator("#marche .marche-trait")).toHaveCount(1);
  await expect(page.locator("#evolutionSemaine")).toHaveText("+2 cette semaine.");
  await expect(page.locator("#evolutionAvant")).toHaveText("+3 la semaine d'avant, +6 sur 30 jours.");
  await expect(page.locator("#audience")).toContainText("en ligne");
  await expect(page.locator("#audience")).toContainText("12");
  // Le reste est rangé : les chiffres clés sont dans le détail, sans barre horizontale nulle part.
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  await aller(page, "details");
  const ch = page.locator("#chiffres");
  await expect(ch).toContainText("2 compte(s) connecté(s)");
  await expect(ch).toContainText("▲ +2 vs 7 j d'avant");
  await expect(ch.locator(".tendance.bon").first()).toContainText("+2");
  await expect(ch.locator(".tendance.bon").last(), "moins d'erreurs depuis la mise en ligne qu'avant : bonne nouvelle").toContainText("4 sur les 3 h d'avant");
  await expect(ch.locator(".tendance.mauvais").first()).toContainText("+5");
  await expect(ch).toContainText("33 %");
  await expect(ch).toContainText("erreurs depuis la mise en ligne");
  // Le palier de croissance (13 utilisateurs → « Lancement ») reste « pour info » : ce n'est pas un problème.
  await expect(page.locator("#pourInfoRepli")).toBeVisible();
  await page.click("#pourInfoTitre");
  await expect(page.locator("#pourInfo")).toContainText("Lancement · 13 inscrits");
  for (const t of ["details", "reglages", "croissance"]) {
    await aller(page, t);
    expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  }
  await accueil(page);
  expect(soucis).toEqual([]);
});

test("③ Détails : erreurs, activation et entonnoir, machines, capacité, historique", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  await aller(page, "details");
  await expect(page.locator("#site")).toContainText("Le site répond");
  expect(await page.textContent("#erreurs")).toContain(CHARGE);
  // Activation (2026-10-06) : taux sur les comptes MÛRS, les jeunes à part, et ce qui active.
  await expect(page.locator("#activation")).toContainText("33 %");
  await expect(page.locator("#activation")).toContainText("1 / 3");
  await expect(page.locator("#activation")).toContainText("de moins de 7 j");
  await expect(page.locator("#activationPremiers")).toHaveText("Premier geste des comptes activés : message 1");
  await expect(page.locator("#entonnoir")).toContainText("comptes créés");
  await expect(page.locator("#entonnoir")).toContainText("2 compte(s) n'ont jamais confirmé leur e-mail.");
  await expect(page.locator("#maintenant")).toContainText("robots / équipe 24 h (non comptés)");
  await expect(page.locator("#runs")).toContainText("Mise en ligne (déploiement)");
  await expect(page.locator("#runs")).toContainText(/GitHub lu (à l'instant|il y a \d+ min)/);
  await expect(page.locator("#jauges")).toContainText("72 %");
  await expect(page.locator("#jauges")).toContainText("100 Mo sur 8 Go");
  await expect(page.locator("#historique")).toContainText("À surveiller");
  await expect(page.locator("#historique")).toContainText("la veille signale un problème");
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await aller(page, "reglages");
  await expect(page.locator("#alertes")).toContainText("2 appareil(s)");
});

test("④ un autre compte reçoit le refus en clair", async ({ page }) => {
  await poserSession(page, "quelquun@exemple.fr");
  await page.route(FONCTION, (r) => r.fulfill({ status: 403, json: { error: "Réservé au compte de l'éditeur." } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#ecranRefus")).toBeVisible();
  await expect(page.locator("#refusTexte")).toContainText("quelquun@exemple.fr");
});

test("⑤ partie illisible : « Non lu » avec sa raison, jamais un faux 0 % ni un faux total", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ activation: null, nonLus: ["activation"], erreursLecture: { activation: "HTTP 500" } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#nouveauxComptes")).toContainText("Non lu");
  await expect(page.locator("#nouveauxComptes")).toContainText("HTTP 500");
  await expect(page.locator("#totalNombre"), "un total illisible n'est pas zéro").toHaveText("—");
  await expect(page.locator("#marche svg")).toHaveCount(0);
  await aller(page, "details");
  await expect(page.locator("#chiffres")).toContainText("nouveaux comptes activés");
  await expect(page.locator("#activation")).toContainText("Non lu");
  await expect(page.locator("#activation")).toContainText("HTTP 500");
  await expect(page.locator("#activation")).not.toContainText("%");
  await expect(page.locator("#activationPremiers")).toBeHidden();
});

test("⑥ un toucher : chaque geste envoie EXACTEMENT sa demande, avec le jeton, sans aucune boîte de dialogue", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  let dialogues = 0;
  page.on("dialog", (d) => { dialogues++; d.dismiss(); });
  await routerFonction(page, envois);
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictTitre")).toHaveText("Problème en cours");
  const af = page.locator("#afaire");
  const correctif = af.locator("article", { hasText: "Un correctif est prêt" });
  await correctif.locator(".btn-regler").click();
  await expect(page.locator("#bandeauOk")).toContainText("Fait (banc).");
  expect(gestes(envois).pop().corps).toEqual({ action: "fusionner", numero: 13, sha: TETE("c") });
  expect(gestes(envois).pop().auth).toMatch(/^Bearer ey/);
  await autreChoix(correctif, "Refuser");
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "fermer", numero: 13 });
  const issue = af.locator("article", { hasText: "#12" });
  await issue.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "reparer", cible: "issue", numero: 12 });
  await autreChoix(issue, "Ce n'est pas un problème");
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "fermer", numero: 12 });
  // Un signalement : deux décisions d'un toucher, sous les yeux. Aucune machine ne tranche.
  const signalement = af.locator("article", { hasText: "signalé" });
  await expect(signalement.locator(".btn-regler")).toHaveCount(0);
  await signalement.locator("button", { hasText: "Sans suite" }).click();
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "signalement", id: "rep_1", statut: "dismissed" });
  await signalement.locator("button", { hasText: "C'est traité" }).click();
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "signalement", id: "rep_1", statut: "handled" });
  // L'erreur du jour : une enquête est ouverte (#12 est « sentinelle ») → rien à régler, elle est dans le détail.
  await expect(af).not.toContainText("3 fois");
  await aller(page, "details");
  await expect(page.locator("#pourInfoTitre")).toContainText("Pour info");
  await page.click("#pourInfoTitre");
  await expect(page.locator("#pourInfo")).toContainText("3 fois");
  await page.click('#pause button:has-text("Mettre en pause")');
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "pause" });
  await page.click('#relances button:has-text("Lancer maintenant")');
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "relancer", cible: "sentinelle" });
  expect(dialogues, "un seul toucher : jamais de boîte de confirmation").toBe(0);
});

test("⑦ le geste part seul après le délai ; retoucher pendant le délai l'annule et rien ne part", async ({ page }) => {
  await poserSession(page, "passioadmin@gmail.com", 1200);
  const envois = [];
  await routerFonction(page, envois);
  await page.goto("/pilotage/");
  const b = page.locator("#afaire article", { hasText: "Un correctif est prêt" }).locator(".btn-regler");
  await b.click();
  await expect(b).toHaveText(/^Annuler \(\d\)$/);
  await expect(b).toHaveClass(/arme/);
  expect(gestes(envois), "le geste attend la fin du délai").toEqual([]);
  await b.click();
  await expect(b).toHaveText("Régler");
  await expect(page.locator("#bandeauOk")).toContainText("Annulé");
  await page.waitForTimeout(1500);
  expect(gestes(envois), "annulé : rien n'est parti").toEqual([]);
  // Sans le retoucher, il part tout seul.
  await b.click();
  await expect(b).toHaveText(/^Annuler/);
  await expect.poll(() => gestes(envois).map((e) => e.corps), { timeout: 4000 }).toEqual([{ action: "fusionner", numero: 13, sha: TETE("c") }]);
});

test("⑧ sans jeton GitHub : aucun geste GitHub, le premier problème est le jeton, et son bouton mène à la page où le poser", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ gestesGithub: false, relancesPossibles: [] }));
  await page.goto("/pilotage/");
  const jeton = page.locator("#afaire article").first();
  await expect(jeton).toContainText("Il manque le jeton GitHub");
  expect(await jeton.textContent()).toContain("PILOTAGE_GITHUB_TOKEN");
  const lien = jeton.locator("a.btn-regler");
  await expect(lien).toHaveText("Régler");
  await expect(lien).toHaveAttribute("href", /^https:\/\/supabase\.com\/dashboard\/project\/[a-z]+\/functions\/secrets$/);
  await expect(lien).toHaveAttribute("rel", "noopener");
  await page.click("#afaireSuite");
  await expect(page.locator("#afaire button", { hasText: /Régler|Fusionner|Refuser|Ce n'est pas/ })).toHaveCount(0);
  await aller(page, "details");
  await expect(page.locator("#relances")).toContainText("PILOTAGE_GITHUB_TOKEN");
  expect(await page.locator("#pause button, #relances button").count()).toBe(0);
});

test("⑨ site injoignable : voyant rouge, en tête de la liste, et le bouton mène à Netlify tant que le retour arrière n'a pas de jeton", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ disponibilite: { repond: false, depuis: MAINTENANT, veilleLe: MAINTENANT }, verdict: { couleur: "rouge", titre: "Problème en cours", raisons: ["le site ne répond pas"] } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdict")).toHaveClass(/rouge/);
  const site = page.locator("#afaire article").first();
  await expect(site).toContainText("Le site ne répond pas");
  await expect(site.locator("a.btn-regler")).toHaveAttribute("href", "https://app.netlify.com/");
  await aller(page, "details");
  await expect(page.locator("#site")).toContainText("Le site ne répond pas");
});

test("⑩ « Régler » répare : sur l'exécution en échec et sur l'enquête, demande exacte ; une réparation en cours se dit, sans bouton", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const gh = {
    ...GH,
    issues: [{ numero: 556, titre: "[VEILLE] 2 alerte(s) : flux, deploiement", labels: ["veille"], url: "https://github.com/PASSIO74/passio-app/issues/556", depuis: MAINTENANT, pr: false, pause: false },
      { numero: 600, titre: "[RÉPARER] #12", labels: ["reparation", "claude"], url: "https://github.com/PASSIO74/passio-app/issues/600", depuis: MAINTENANT, pr: false, pause: false },
      { numero: 12, titre: CHARGE, labels: ["humain"], url: "javascript:alert(1)", depuis: MAINTENANT, pr: false, pause: false }],
    runs: { ...GH.runs, deploy: { etat: "completed", conclusion: "failure", le: MAINTENANT, url: "https://github.com/PASSIO74/passio-app/actions/runs/9" } },
    aReparer: [
      { cible: "issue", numero: 556, libelle: "#556 · [VEILLE] 2 alerte(s)", url: "https://github.com/PASSIO74/passio-app/issues/556", enCours: null },
      { cible: "run", cle: "deploy", libelle: "Déploiement en échec", url: "https://github.com/PASSIO74/passio-app/actions/runs/9", enCours: null },
      { cible: "issue", numero: 12, libelle: CHARGE, url: "javascript:alert(1)", enCours: 600 },
    ],
  };
  await routerFonction(page, envois, etat({ github: gh, signalements: { ouverts: 0, liste: [] }, miseEnLigne: { le: null, etat: "failure" } }));
  await page.goto("/pilotage/");
  const af = page.locator("#afaire");
  const run = af.locator("article", { hasText: "La mise en ligne a échoué" });
  await expect(run).toContainText("Claude prépare le correctif.");
  await expect(run.locator("a[href]").first()).toHaveAttribute("href", "https://github.com/PASSIO74/passio-app/actions/runs/9");
  // La réparation en cours : dans « En cours », sans bouton à presser, le texte hostile en texte.
  const encours = page.locator("#enCours article", { hasText: "#12" });
  await expect(encours).toContainText("Claude prépare le correctif (#600).");
  await expect(encours.locator(".btn-regler")).toHaveCount(0);
  expect(await encours.textContent()).toContain(CHARGE);
  await expect(af.locator("article", { hasText: "#12" })).toHaveCount(0);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  expect(await page.locator('a[href^="javascript"]').count()).toBe(0);
  await run.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).pop()?.corps).toEqual({ action: "reparer", cible: "run", cle: "deploy" });
  await af.locator("article", { hasText: "#556" }).locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).pop().corps).toEqual({ action: "reparer", cible: "issue", numero: 556 });
  // La réparation ouverte est « pour info » : sa cible porte déjà la ligne.
  await aller(page, "details");
  await expect(page.locator("#chiffres")).toContainText("Échec");
  await page.click("#pourInfoTitre");
  await expect(page.locator("#pourInfo")).toContainText("[RÉPARER] #12");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
});

test("⑪ rien à régler : le voyant le dit, sans bouton ; liste absente (fonction pas à jour) : jamais un faux « rien à régler »", async ({ page }) => {
  await poserSession(page);
  const vert = { couleur: "vert", titre: "Tout va bien", raisons: ["Aucune erreur récente, rien d'urgent."] };
  await routerFonction(page, [], etat({ aFaire: [], verdict: vert }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictDetail")).toContainText("Rien à régler.");
  await expect(page.locator("#verdictDetail")).toContainText("Tu seras prévenu");
  await expect(page.locator("#afaire article")).toHaveCount(0);
  await expect(page.locator("#toutRegler")).toBeHidden();
  await page.unroute(FONCTION);
  const ancien = etat({ verdict: vert }); delete ancien.aFaire;
  await routerFonction(page, [], ancien);
  await page.click("#actualiser");
  await expect(page.locator("#afaire")).toContainText("Liste indisponible");
  await expect(page.locator("#verdictDetail")).not.toContainText("Rien à régler");
  await expect(page.locator("#toutRegler")).toBeHidden();
});

test("⑫ GitHub illisible : voyant orange qui le nomme, raison sur la ligne, et son bouton relit", async ({ page }) => {
  await poserSession(page);
  const raison = "GitHub HTTP 403 (limite de lecture atteinte, pas de jeton)";
  const envois = [];
  await routerFonction(page, envois, etat({ github: null, nonLus: ["github"], erreursLecture: { github: raison },
    verdict: { couleur: "orange", titre: "À surveiller", raisons: ["non lu : GitHub (enquêtes, mises en ligne)"], incomplet: true }, miseEnLigne: { le: null, etat: "inconnu" } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdict")).toHaveClass(/orange/);
  await expect(page.locator("#verdictDetail")).toContainText("non lu : GitHub");
  const ligne = page.locator("#afaire article", { hasText: "GitHub n'a pas pu être lu" });
  await expect(ligne).toContainText("HTTP 403");
  const lectures = envois.filter((e) => e.corps.action === "etat").length;
  await ligne.locator(".btn-regler").click();
  await expect.poll(() => envois.filter((e) => e.corps.action === "etat").length).toBeGreaterThan(lectures);
  await aller(page, "details");
  await expect(page.locator("#chiffres")).toContainText("date de mise en ligne inconnue");
  await expect(page.locator("#runs")).toContainText("Non lu");
  await expect(page.locator("#runs")).toContainText("HTTP 403");
});

test("⑬ données périmées : une lecture échoue, l'écran le dit et grise le voyant", async ({ page }) => {
  await page.clock.install();
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictTitre")).toHaveText("Problème en cours");
  await expect(page.locator("#perime")).toBeHidden();
  await page.unroute(FONCTION);
  await page.route(FONCTION, (r) => r.fulfill({ status: 500, json: { error: "panne (banc)" } }));
  await page.clock.fastForward("04:00");
  await expect(page.locator("#perime")).toBeVisible();
  await expect(page.locator("#perime")).toContainText("la dernière lecture a échoué");
  await expect(page.locator("#verdict")).toHaveClass(/perime/);
  await expect(page.locator("#bandeauErreur")).toContainText("panne (banc)");
});

// ─── Protection automatique (2026-10-11) : les réglages distants ─────────────
const REGLAGES = {
  absente: false,
  delestage: { niveau: 1, pose_par: "veille", maj: MAINTENANT, motif: "Délestage automatique : connexions temps réel à 84 %" },
  coupures: { cles: ["passio_invitations_v1"], maj: MAINTENANT },
  bandeau: { texte: CHARGE, niveau: "alerte", maj: MAINTENANT },
  coupuresPossibles: ["passio_invitations_v1", "passio_recap_semaine", "passio_ui_8"],
};

test("⑭ Protection : état lu, textes hostiles en texte, chaque geste envoie EXACTEMENT sa demande", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerFonction(page, envois, etat({ reglages: REGLAGES }));
  await page.goto("/pilotage/");
  // La protection active est dite « pour info », dans le détail : rien à régler.
  await aller(page, "details");
  await page.click("#pourInfoTitre");
  await expect(page.locator("#pourInfo")).toContainText("L'app est ralentie pour tenir la charge");
  expect(await page.textContent("#pourInfo")).toContain(CHARGE);
  await aller(page, "reglages");
  const p = page.locator("#protection");
  await expect(p).toContainText("Délestage : Économie (×2)");
  await expect(p).toContainText("posé par la veille");
  await expect(p).toContainText("Invitations (passio_invitations_v1)");
  expect(await p.textContent()).toContain(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  const champ = await page.locator("#bandeauTexte").boundingBox();
  expect(champ.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator("#bandeauTexte").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);

  // Chaque geste réussi relit l'état et REPEINT le panneau (champs compris) :
  // on attend ce repeint avant le geste suivant, comme le ferait un doigt.
  const nEtats = () => envois.filter((e) => e.corps.action === "etat").length;
  async function faire(bouton, attendu) {
    const e0 = nEtats(), g0 = gestes(envois).length;
    await p.locator("button", { hasText: bouton }).click();
    await expect.poll(() => gestes(envois).length).toBe(g0 + 1);
    expect(gestes(envois).pop().corps).toEqual(attendu);
    await expect.poll(nEtats).toBeGreaterThan(e0);
    await expect(page.locator("#actualiser")).not.toHaveClass(/tourne/);
  }
  await faire("Survie (×4)", { action: "reglages", cle: "delestage", valeur: { niveau: 2 } });
  await faire("Rallumer : Invitations", { action: "reglages", cle: "coupures", valeur: { cles: [] } });
  await page.selectOption("#coupureChoix", "passio_ui_8");
  await faire("Couper chez tout le monde", { action: "reglages", cle: "coupures", valeur: { cles: ["passio_invitations_v1", "passio_ui_8"] } });
  await faire("Retirer le message", { action: "reglages", cle: "bandeau", valeur: null });
  const n = gestes(envois).length;
  await p.locator("button", { hasText: "Afficher à tous" }).click();
  await expect(page.locator("#bandeauErreur")).toContainText("Écris d'abord le message.");
  expect(gestes(envois).length, "un message vide n'est pas envoyé").toBe(n);
  await page.fill("#bandeauTexte", "Maintenance à 22 h");
  await page.selectOption("#bandeauNiveau", "info");
  await faire("Afficher à tous", { action: "reglages", cle: "bandeau", valeur: { texte: "Maintenance à 22 h", niveau: "info" } });
});

test("⑮ Protection : délestage manuel → « Rendre à l'automatique » ; table absente → la migration est nommée", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerFonction(page, envois, etat({ reglages: { ...REGLAGES, delestage: { niveau: 2, pose_par: "pilote", maj: MAINTENANT, motif: null } } }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  const p = page.locator("#protection");
  await expect(p).toContainText("Manuel");
  await expect(p.locator("button", { hasText: "Survie (×4)" }), "le niveau déjà posé à la main n'a pas de bouton").toHaveCount(0);
  await p.locator("button", { hasText: "Rendre à l'automatique" }).click();
  await expect.poll(() => gestes(envois).pop()?.corps).toEqual({ action: "reglages", cle: "delestage", valeur: null });

  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ reglages: { absente: true, migration: "migrations/migration_reglages_distants_2026-10-11.sql", coupuresPossibles: [] } }));
  await page.click("#actualiser");
  await expect(p).toContainText("Pas encore allumée");
  await expect(p).toContainText("migration_reglages_distants_2026-10-11.sql");
  await expect(p.locator("article", { hasText: "Pas encore allumée" }).locator("button")).toHaveCount(0);
});

test("⑯ Retour arrière : la proposition est EN TÊTE de la liste ; le toucher montre ce qui sera remis, puis le geste part, sans boîte de dialogue", async ({ page }) => {
  await poserSession(page, "passioadmin@gmail.com", 700);
  const envois = [];
  let dialogues = 0;
  page.on("dialog", (d) => { dialogues++; d.dismiss(); });
  await routerFonction(page, envois, etat({ reglages: REGLAGES }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  const p = page.locator("#protection");
  await expect(p.locator("article", { hasText: "Réveil de la Sentinelle" })).toContainText("Actif");
  const eteint = p.locator("article", { hasText: "Retour arrière" });
  await expect(eteint).toContainText("Éteint");
  await expect(eteint).toContainText("PILOTAGE_NETLIFY_TOKEN");
  await expect(eteint.locator("button")).toHaveCount(0);
  await page.unroute(FONCTION);
  // Une proposition dont l'échec est un texte HOSTILE (écrit par un navigateur) : rendu en texte.
  const famille = "error:<img src=x onerror=alert(1)> TypeError";
  const APERCU = { ok: true, courant: { commit: "aaaa1111", publie: "2026-10-13T09:00:00Z" }, cible: { id: "6eca16aa0123456789abcdef", commit: "bbbb2222", publie: "2026-10-12T18:00:00Z" } };
  await routerFonction(page, envois, etat({ reglages: REGLAGES, autonomie: { reveilSentinelle: false,
    retour: { mode: "proposer", jeton: true, proposition: { le: new Date().toISOString(), version: "aaaa1111", comptes: 6, empreinte: "0badf00d", famille } } } }),
    { retour_apercu: APERCU });
  await page.click("#actualiser");
  await expect(p.locator("article", { hasText: "Retour arrière" })).toContainText("Proposé");
  await expect(p).toContainText("Jamais seul");
  await expect(p.locator("article", { hasText: "Réveil de la Sentinelle" })).toContainText("PILOTAGE_GITHUB_TOKEN");
  await accueil(page);
  const decision = page.locator("#afaire article").first();
  await expect(decision).toContainText("La mise en ligne casse l'app chez 6 comptes");
  await expect(decision).toContainText("aaaa1111");
  expect(await decision.textContent()).toContain(famille);
  await expect(decision.locator("img")).toHaveCount(0);
  // Jamais dans « Tout régler » : c'est un choix, pas une réparation.
  const b = decision.locator(".btn-regler");
  await b.click();
  // D'abord l'aperçu, écrit sous le problème pendant le délai d'annulation, puis le geste avec la cible de l'aperçu.
  await expect(decision.locator(".apercu")).toContainText("bbbb2222");
  await expect(decision.locator(".apercu")).toContainText("aaaa1111");
  await expect(decision.locator(".apercu")).toBeVisible();
  await expect(b).toHaveText(/^Annuler/);
  expect(gestes(envois).map((e) => e.corps.action)).toEqual(["retour_apercu"]);
  await expect.poll(() => gestes(envois).pop()?.corps, { timeout: 4000 }).toEqual({ action: "retour_arriere", cible: "6eca16aa0123456789abcdef" });
  expect(gestes(envois).map((e) => e.corps.action)).toEqual(["retour_apercu", "retour_arriere"]);
  expect(dialogues).toBe(0);
});

test("⑰ Derniers arrivés : les NOMS, en texte — 3 sur l'accueil, nom et date ; Détails mène à la liste complète", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  const acc = page.locator("#nouveauxComptes");
  await expect(acc.locator("li.compte")).toHaveCount(3);
  expect(await acc.textContent()).toContain(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await expect(acc.locator("img")).toHaveCount(0);
  await expect(acc).toContainText("Léa");
  await expect(acc).toContainText("Profil pas encore rempli");
  await expect(acc).not.toContainText("Sam");
  await expect(acc, "le détail de chaque compte est dans la liste complète").not.toContainText("e-mail pas encore confirmé");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  // Détails : l'accès à la liste complète (elle se lit à la demande).
  await aller(page, "details");
  await expect(page.locator("#comptesCrees")).toContainText("Tous les utilisateurs");
  await expect(page.locator("#comptesCrees button", { hasText: "Voir les 13 utilisateurs" })).toBeVisible();
  await expect(page.locator("#comptes")).toContainText("inscrits au total");
  await expect(page.locator("#comptes")).toContainText("13");
});

// ─── Tous les inscrits (2026-10-24) ─────────────────────────────────────────
// La tuile « inscrits au total » de l'accueil ouvre la liste de TOUS les
// inscrits, par leur nom, une page de 100 à la fois (action `inscrits`).
function pageInscritsBanc(total, page, parPage = 100) {
  const pages = Math.max(1, Math.ceil(total / parPage));
  const debut = (page - 1) * parPage;
  const comptes = Array.from({ length: Math.max(0, Math.min(parPage, total - debut)) }, (_, i) => {
    const k = debut + i + 1;
    return { nom: k === 1 ? CHARGE : "Membre " + k, nomLu: true, cree: new Date(Date.now() - k * 3600e3).toISOString(), confirme: k !== 2, voie: k % 2 ? "e-mail" : "Google", actif: null };
  });
  return { total, tronque: false, page, pages, parPage, comptes };
}
async function routerAvecInscrits(page, envois, total, { echecs = 0 } = {}) {
  let restants = echecs;
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push({ corps, auth: r.request().headers().authorization || "" });
    if (corps.action === "inscrits") {
      if (restants > 0) { restants--; await r.fulfill({ status: 502, json: { error: "Comptes illisibles : délai dépassé (banc)" } }); return; }
      await r.fulfill({ json: pageInscritsBanc(total, Number(corps.page) || 1) });
      return;
    }
    await r.fulfill({ json: corps.action === "etat" ? etat({ activation: { ...BASE.activation, inscrits: { total, tronque: false } } }) : { ok: true, message: "Fait (banc)." } });
  });
}

test("⑲ le nombre d'utilisateurs : visible dès l'ouverture, il ouvre TOUS les utilisateurs, par leur nom, page par page, en texte", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerAvecInscrits(page, envois, 150);
  await page.goto("/pilotage/");
  const total = page.locator("#totalUtilisateurs");
  await expect(total).toContainText("150");
  await expect(total).toContainText("utilisateurs");
  // boundingBox() n'attend rien : mesurer avant le rendu de l'état rendait
  // `null` une fois sur deux (CI #666, 2026-10-31). On attend le nombre (ci-dessus).
  const boite = await total.boundingBox();
  expect(boite.y, "visible sans faire défiler, au gabarit iPhone, même avec des problèmes").toBeLessThan(780 - boite.height);
  expect(envois.filter((e) => e.corps.action === "inscrits"), "la liste ne se lit qu'au toucher").toHaveLength(0);
  await total.click();
  await expect(page.locator("#inscrits")).toBeVisible();
  await expect(page.locator("#titreOnglet")).toHaveText("Utilisateurs");
  const liste = page.locator("#inscritsListe");
  await expect(liste.locator("li.compte")).toHaveCount(100);
  expect(envois.filter((e) => e.corps.action === "inscrits").map((e) => e.corps)).toEqual([{ action: "inscrits", page: 1 }]);
  expect(envois.find((e) => e.corps.action === "inscrits").auth).toMatch(/^Bearer ey/);
  expect(await liste.textContent()).toContain(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await expect(liste.locator("img")).toHaveCount(0);
  await expect(liste.locator("li.compte").nth(1)).toContainText("e-mail pas encore confirmé");
  await expect(page.locator("#inscritsResume")).toContainText("150 utilisateurs");
  await expect(page.locator("#inscritsResume")).toContainText("100 affichés");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  // La page suivante s'AJOUTE à la liste.
  await page.click("#inscritsSuite");
  await expect(liste.locator("li.compte")).toHaveCount(150);
  await expect(liste).toContainText("Membre 150");
  await expect(page.locator("#inscritsSuite")).toBeHidden();
  expect(envois.filter((e) => e.corps.action === "inscrits").map((e) => e.corps.page)).toEqual([1, 2]);
  // Retour à l'accueil.
  await page.click("#retour");
  await expect(page.locator("#accueil")).toBeVisible();
  await expect(page.locator("#inscrits")).toBeHidden();
  await expect(page.locator("#retour")).toBeHidden();
});

test("⑳ « Voir les N utilisateurs » des derniers arrivés mène à la même liste ; une lecture ratée se dit et se réessaie", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerAvecInscrits(page, envois, 13, { echecs: 1 });
  await page.goto("/pilotage/");
  await page.locator("#nouveauxComptes button", { hasText: "Voir les 13 utilisateurs" }).click();
  await expect(page.locator("#inscrits")).toBeVisible();
  await expect(page.locator("#inscritsListe")).toContainText("Liste impossible à lire");
  await expect(page.locator("#inscritsListe")).toContainText("délai dépassé (banc)");
  await page.locator("#inscritsListe button", { hasText: "Réessayer" }).click();
  await expect(page.locator("#inscritsListe li.compte")).toHaveCount(13);
  await expect(page.locator("#inscritsListe")).not.toContainText("Liste impossible à lire");
  await expect(page.locator("#inscritsResume")).toContainText("13 utilisateurs");
  await expect(page.locator("#inscritsSuite")).toBeHidden();
});

test("connectés aujourd'hui (2026-11-26) : à côté du total, ils ouvrent la liste du jour par nom et heure ; non lu = « — », jamais 0", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const vu = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const liste = { total: 2, tronque: false, depuis: vu(600), page: 1, pages: 1, parPage: 100, comptes: [
    { nom: CHARGE, nomLu: true, vu: vu(2), cree: vu(60 * 24 * 3), confirme: true, voie: "Google" },
    { nom: null, nomLu: true, vu: vu(90), cree: vu(60 * 24 * 40), confirme: false, voie: "e-mail" },
  ] };
  await routerFonction(page, envois, etat({ connectes: { total: 2, tronque: false, depuis: vu(600) } }), { connectes: liste });
  await page.goto("/pilotage/");
  const jour = page.locator("#connectesJour");
  await expect(jour).toContainText("2");
  await expect(jour).toContainText("connectés aujourd'hui");
  await expect(page.locator("#totalNombre")).toHaveText("13");
  const [a, b] = [await page.locator("#totalUtilisateurs").boundingBox(), await jour.boundingBox()];
  expect(b.x, "à côté du total, pas dessous").toBeGreaterThanOrEqual(a.x + a.width);
  expect(b.x + b.width, "dans l'écran").toBeLessThanOrEqual(390);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  expect(envois.filter((e) => e.corps.action === "connectes"), "la liste ne se lit qu'au toucher").toHaveLength(0);
  await jour.click();
  await expect(page.locator("#connectes")).toBeVisible();
  await expect(page.locator("#titreOnglet")).toHaveText("Connectés aujourd'hui");
  const l = page.locator("#connectesListe");
  await expect(l.locator("li.compte")).toHaveCount(2);
  expect(envois.filter((e) => e.corps.action === "connectes").map((e) => e.corps)).toEqual([{ action: "connectes", page: 1 }]);
  expect(await l.textContent()).toContain(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await expect(l.locator("li.compte").first()).toContainText(/vu à \d\d h \d\d/);
  await expect(l.locator("li.compte").nth(1)).toContainText("Profil pas encore rempli");
  await expect(l.locator("li.compte").nth(1)).toContainText("e-mail pas encore confirmé");
  await expect(page.locator("#connectesResume")).toContainText("2 comptes venus depuis minuit");
  await page.click("#retour");
  await expect(page.locator("#accueil")).toBeVisible();
});

test("toucher une personne ouvre son profil dans l'app (2026-12-19) : les quatre listes, dans un autre onglet ; identifiant absent ou forgé = simple texte", async ({ page, context }) => {
  const A = "44444444-4444-4444-8444-444444444444", FORGE = 'javascript:alert(1)//' + A;
  const t = new Date().toISOString();
  const c = (uid) => ({ uid, compte: true, nom: "Lou", nomLu: true, vu: t, premier: t, ouvertures: 1, cree: t, confirme: true, voie: "Google", actif: null });
  const lot = [c(A), c(null), c(FORGE)];
  const r = { total: 3, tronque: false, page: 1, pages: 1, parPage: 100, comptes: lot, appareils: lot };
  await poserSession(page);
  await routerFonction(page, [], etat({ activation: { ...BASE.activation, nouveaux: lot }, connectes: { total: 3 }, ouvertures: { total: 3 } }), { connectes: r, ouvertures: r, inscrits: r });
  await page.goto("/pilotage/");
  const verifier = async (zone) => {
    const liens = page.locator(zone + " li.compte a");
    await expect(page.locator(zone + " li.compte")).toHaveCount(3);
    await expect(liens, zone).toHaveCount(1);
    await expect(liens).toHaveAttribute("href", "/#user-" + A);
    expect((await liens.boundingBox()).height, "zone tactile").toBeGreaterThanOrEqual(44);
    return liens;
  };
  await verifier("#nouveauxComptes");
  for (const [bouton, zone] of [["#ouverturesJour", "#ouverturesListe"], ["#totalUtilisateurs", "#inscritsListe"], ["#connectesJour", "#connectesListe"]]) {
    await page.click(bouton);
    const lien = await verifier(zone);
    if (zone === "#connectesListe") {
      // L'app elle-même n'est pas l'objet du test (liens-partage-post-profil l'éprouve) : page vide à sa place.
      await context.route((u) => u.pathname === "/", (x) => x.fulfill({ contentType: "text/html", body: "app" }));
      const [onglet] = await Promise.all([context.waitForEvent("page"), lien.click()]);
      await expect(onglet).toHaveURL(new RegExp("/#user-" + A + "$"));
      await expect(page.locator(zone), "le pilotage reste ouvert").toBeVisible();
    } else await page.click("#retour");
  }
});

test.describe("sur Android", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36" });
  test("toucher une personne vise l'app installée (fr.passio.app), avec repli sur le site, sans onglet vide", async ({ page }) => {
    const A = "44444444-4444-4444-8444-444444444444";
    const x = { uid: A, nom: "Lou", nomLu: true, cree: new Date().toISOString(), confirme: true, voie: "Google", actif: null };
    await poserSession(page);
    await routerFonction(page, [], etat({ activation: { ...BASE.activation, nouveaux: [x] } }));
    await page.goto("/pilotage/");
    const lien = page.locator("#nouveauxComptes li.compte a");
    const { host, origin } = new URL(page.url());
    await expect(lien).toHaveAttribute("href", "intent://" + host + "/#user-" + A + "#Intent;scheme=https;package=fr.passio.app;S.browser_fallback_url=" + encodeURIComponent(origin + "/#user-" + A) + ";end");
    expect(await lien.getAttribute("target")).toBeNull();
  });
});

test("connectés aujourd'hui : de grands nombres restent dans l'écran au gabarit iPhone (le second passe dessous s'il le faut), jamais de barre horizontale", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  let e = etat({ activation: { ...BASE.activation, inscrits: { total: 1234, tronque: false } }, connectes: { total: 567, tronque: false } });
  await page.route(FONCTION, async (r) => { envois.push(1); await r.fulfill({ json: e }); });
  await page.goto("/pilotage/");
  await expect(page.locator("#connectesNombre")).toHaveText("567");
  // Côte à côte ou l'un sous l'autre selon les polices du moteur (WebKit les dessine plus larges) :
  // ce qui compte est qu'aucun des deux ne sorte de l'écran.
  let b = await page.locator("#connectesJour").boundingBox();
  expect(b.x + b.width, "dans l'écran").toBeLessThanOrEqual(390);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  e = etat({ activation: { ...BASE.activation, inscrits: { total: 12345, tronque: true } }, connectes: { total: 1234, tronque: true } });
  await page.reload();
  await expect(page.locator("#totalNombre")).toHaveText("12345+");
  await expect(page.locator("#connectesNombre")).toHaveText("1234+");
  b = await page.locator("#connectesJour").boundingBox();
  expect(b.x + b.width, "dans l'écran").toBeLessThanOrEqual(390);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
});

test("connectés aujourd'hui : une fonction pas encore à jour ou une lecture ratée montre « — »", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ connectes: null, nonLus: ["connectes"], erreursLecture: { connectes: "HTTP 500" } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#totalNombre")).toHaveText("13");
  await expect(page.locator("#connectesNombre")).toHaveText("—");
});

test("ouvertures aujourd'hui (2026-11-27) : 3ᵉ nombre, toute ouverture avec ou sans compte ; la liste au toucher dit qui, sans compte compris", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const vu = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const liste = { total: 3, avecCompte: 1, ouvertures: 6, tronque: false, depuis: vu(600), page: 1, pages: 1, parPage: 100, appareils: [
    { compte: false, nom: null, nomLu: true, ouvertures: 1, premier: vu(1), vu: vu(1), plateforme: "iPhone", source: "ig", lieu: "Hillsboro, US",
      detail: { partiel: true, sessions: 1, clics: 2, vues: 3, erreurs: 0, presenceSec: 75, navigateur: "Safari", mode: "web", reseau: null, ecrans: ["Fil", "Rencontrer"] } },
    { compte: true, nom: CHARGE, nomLu: true, ouvertures: 4, premier: vu(300), vu: vu(5), plateforme: "Android", source: "direct",
      profil: { inscritLe: "2026-11-14T20:01:00Z", visibilite: "public", passions: ["Randonnée", "Cinéma"] } },
    { compte: false, nom: null, nomLu: true, ouvertures: 0, premier: vu(400), vu: vu(400), plateforme: null, source: "constructor" },
  ] };
  await routerFonction(page, envois, etat({ connectes: { total: 2, tronque: false }, ouvertures: { total: 3, avecCompte: 1, ouvertures: 6, tronque: false } }), { ouvertures: liste });
  await page.goto("/pilotage/");
  const o = page.locator("#ouverturesJour");
  await expect(page.locator("#ouverturesNombre")).toHaveText("3");
  await expect(o).toContainText("ont ouvert aujourd'hui");
  const t = await page.locator("#totalUtilisateurs").boundingBox();
  const ob = await o.boundingBox();
  expect(ob.x, "à droite du total").toBeGreaterThanOrEqual(t.x + t.width);
  expect(ob.y + ob.height, "à hauteur du total : rien ne descend sur la courbe, que le doigt lit").toBeLessThanOrEqual(t.y + t.height + 8);
  await expect(page.locator("#connectesNombre")).toHaveText("2");
  const b = await o.boundingBox();
  expect(b.x + b.width, "dans l'écran").toBeLessThanOrEqual(390);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  expect(envois.filter((e) => e.corps.action === "ouvertures"), "la liste ne se lit qu'au toucher").toHaveLength(0);
  await o.click();
  await expect(page.locator("#ouvertures")).toBeVisible();
  await expect(page.locator("#titreOnglet")).toHaveText("Ouvertures aujourd'hui");
  const l = page.locator("#ouverturesListe li.compte");
  await expect(l).toHaveCount(3);
  expect(envois.filter((e) => e.corps.action === "ouvertures").map((e) => e.corps)).toEqual([{ action: "ouvertures", page: 1 }]);
  await expect(l.nth(0)).toContainText("Sans compte");
  await expect(l.nth(0)).toContainText("venu par Instagram");
  await expect(l.nth(0)).toContainText(/vu à \d\d h \d\d/);
  expect(await l.nth(1).textContent()).toContain(CHARGE);
  await expect(l.nth(1)).toContainText("4 ouvertures, la première à");
  await expect(l.nth(2)).toContainText("app déjà ouverte avant minuit");
  await expect(l.nth(2)).toContainText("venu par constructor", { useInnerText: true });
  const visite = l.nth(0).locator("details");
  await expect(visite.locator("dl")).toBeHidden();
  await visite.locator("summary").click();
  await expect(visite.locator("dl")).toBeVisible();
  await expect(visite).toContainText("Aucun profil PASSIO associé");
  await expect(visite).toContainText("Temps à l’écran estimé1 min 15 s");
  await expect(visite).toContainText("Erreurs relevées0");
  await expect(visite).toContainText("Navigateur web");
  await expect(visite).toContainText("Lecture partielle");
  await expect(visite.locator(".visite-parcours li")).toHaveText(["Fil", "Rencontrer"]);
  const membre = l.nth(1).locator("details");
  await membre.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(membre).toContainText("Inscription le 14 novembre 2026");
  await expect(membre).toContainText("Profil public");
  await expect(membre).toContainText("Randonnée, Cinéma");
  await expect(membre).toContainText("mesures d’activité sont indisponibles");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  await expect(page.locator("#ouverturesResume")).toContainText("3 appareils depuis minuit (heure de Paris) : 1 avec un compte, 2 sans compte, 6 ouvertures en tout");
  liste.appareils[0].detail.clics = 5;
  await page.click("#actualiser");
  await expect(l.nth(0).locator("details")).toContainText("Clics enregistrés5");
  expect(envois.filter((e) => e.corps.action === "ouvertures").map((e) => e.corps.page)).toEqual([1, 1]);
  await page.click("#retour");
  await expect(page.locator("#accueil")).toBeVisible();
});

test("ouvertures aujourd'hui : grands nombres dans l'écran au gabarit iPhone ; non lu = « — », jamais 0", async ({ page }) => {
  await poserSession(page);
  let e = etat({ activation: { ...BASE.activation, inscrits: { total: 12345, tronque: true } }, connectes: { total: 1234, tronque: true }, ouvertures: { total: 5678, tronque: true } });
  await page.route(FONCTION, (r) => r.fulfill({ json: e }));
  await page.goto("/pilotage/");
  await expect(page.locator("#ouverturesNombre")).toHaveText("5678+");
  const b = await page.locator("#ouverturesJour").boundingBox();
  expect(b.x + b.width, "dans l'écran").toBeLessThanOrEqual(390);
  const hero = await page.locator(".hero").boundingBox();
  expect(b.y + b.height, "les trois nombres tiennent dans la courbe, rien ne déborde sur le texte dessous").toBeLessThanOrEqual(hero.y + hero.height + 1);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  e = etat({ ouvertures: null, nonLus: ["ouvertures"], erreursLecture: { ouvertures: "HTTP 500" } });
  await page.reload();
  await expect(page.locator("#totalNombre")).toHaveText("13");
  await expect(page.locator("#ouverturesNombre")).toHaveText("—");
});

test("⑱ Nouveaux comptes : aucun → dit ; noms illisibles → « Nom non lu » ; fonction pas à jour → « Liste indisponible »", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ activation: { ...BASE.activation, nouveaux: [] } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#nouveauxComptes")).toContainText("Aucun compte créé ces 30 derniers jours");
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ activation: { ...BASE.activation, nouveaux: [{ nom: null, nomLu: false, cree: MAINTENANT, confirme: true, voie: "Google", actif: null }] } }));
  await page.click("#actualiser");
  await expect(page.locator("#nouveauxComptes")).toContainText("Nom non lu");
  await expect(page.locator("#nouveauxComptes")).not.toContainText("Profil pas encore rempli");
  await page.unroute(FONCTION);
  const ancienne = { ...BASE.activation }; delete ancienne.nouveaux;
  await routerFonction(page, [], etat({ activation: ancienne }));
  await page.click("#actualiser");
  await expect(page.locator("#nouveauxComptes")).toContainText("Liste indisponible");
});

// ─── Croissance, coût, pré-tri (2026-11-01) ─────────────────────────────────
// L'onglet Croissance rend ce que `croissance()` (_shared/croissance.js) fait de
// la réponse de `pilotage_croissance` — la VRAIE fonction, comme `aFaire`.
test("㉑ Croissance : sources, bouche-à-oreille, rétention « … » quand c'est trop tôt ; coût et geste des jauges ; publication masquée", async ({ page }) => {
  const soucis = [];
  page.on("pageerror", (e) => soucis.push(e.message));
  const { croissance } = require("../../supabase/functions/_shared/croissance.js");
  const { jauges, coutMensuel } = require("../../supabase/functions/_shared/pilotage.js");
  const hier = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const cr = croissance({ jours: 30, agrege_le: hier, cumul: [
    { mesure: "visite", valeur: "instagram", n: 120 }, { mesure: "inscription", valeur: "instagram", n: 12 },
    { mesure: "inscription", valeur: "lien", n: 3 }, { mesure: "inscription_lien", valeur: "google", n: 3 },
    { mesure: "lien_cree", valeur: "post", n: 9 }, { mesure: "lien_partage", valeur: "whatsapp", n: 7 }, { mesure: "lien_ouvert", valeur: "external", n: 5 },
    { mesure: "campagne", valeur: "lancement", n: 4 },
  ], actifs: [{ jour: hier, n: 42 }], cohortes: [{ semaine: "2026-10-26", taille: 15, j1: 6, j7: 0, j30: 0, dernier: new Date().toISOString().slice(0, 10) }] });
  const js = jauges({ connexions: 360, emails: 250, base: 104857600 });
  const e = etat({ croissance: cr, capacite: { mesuresServeur: true, jauges: js, cout: coutMensuel(js) },
    signalements: { ouverts: 0, liste: [], masques: [{ id: "p_9", signaleurs: 3, le: MAINTENANT, extrait: CHARGE }] } });
  const envois = [];
  await poserSession(page);
  await routerFonction(page, envois, e);
  await page.goto("/pilotage/");
  // Pré-tri : la publication masquée attend une décision, son extrait en TEXTE.
  await page.click("#afaireSuite");
  const af = page.locator("#afaire");
  await expect(af).toContainText("Une publication a été masquée après 3 signalements");
  expect(await af.textContent()).toContain(CHARGE);
  // Jauge orange : le geste et son prix, et le bouton mène à la page du fournisseur.
  await expect(af).toContainText("Supabase");
  await expect(af.locator("article", { hasText: "Connexions en direct" })).toContainText("72 %");
  await expect(af.locator("article", { hasText: "Connexions en direct" }).locator("a.btn-regler")).toHaveAttribute("href", "https://supabase.com/dashboard/org/_/billing");
  await expect(af).not.toContainText("E-mails");
  await af.locator("article", { hasText: "masquée" }).locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).map((x) => x.corps)).toContainEqual({ action: "masquage", id: "p_9", decision: "garder" });
  // Croissance.
  await aller(page, "croissance");
  await expect(page.locator("#croissanceChiffres")).toContainText("15");
  await expect(page.locator("#croissanceChiffres")).toContainText("42");
  await expect(page.locator("#croissanceSources")).toContainText("Instagram");
  await expect(page.locator("#croissanceSources")).toContainText("120 venus · 12 inscrits · 10 %");
  await expect(page.locator("#croissanceSources")).toContainText("lancement : 4 inscrits");
  await expect(page.locator("#croissanceLiens")).toContainText("whatsapp 7");
  const ligne = page.locator(".tableau-retention tr").nth(1);
  await expect(ligne).toContainText("15");
  await expect(ligne.locator("td").nth(2), "le plus jeune compte a été créé aujourd'hui : J1 pas encore mesurable").toHaveText("…");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  // Coût.
  await aller(page, "details");
  await expect(page.locator("#cout")).toContainText("~25 €");
  await expect(page.locator("#cout")).toContainText("(à prévoir)");
  await expect(page.locator("#cout")).toContainText("~10 € de plus");
  await expect(page.locator("#cout")).not.toContainText("20 €");
  const smtp = page.locator("#jauges article", { hasText: "E-mails SMTP" });
  await expect(smtp).toContainText("Non mesuré");
  await expect(smtp).not.toContainText("%");
  await expect(smtp.locator(".jauge")).toHaveCount(0);
  await expect(smtp.locator("a", { hasText: "Vérifier sur Brevo" })).toHaveAttribute("href", "https://app.brevo.com/");
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  expect(soucis).toEqual([]);
});

test("㉒ Croissance : migration pas appliquée → dit, jamais un faux zéro", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etat({ croissance: { absente: true, migration: "migrations/migration_croissance_2026-11-01.sql" } }));
  await page.goto("/pilotage/");
  await aller(page, "croissance");
  await expect(page.locator("#croissanceSources")).toContainText("Pas encore allumée");
  await expect(page.locator("#croissanceChiffres")).toBeEmpty();
});

// ─── Un seul écran, un seul toucher (2026-11-04) ────────────────────────────
const CORRECTIF = { numero: 21, titre: "fix: x", labels: [], url: "https://github.com/PASSIO74/passio-app/pull/21", depuis: MAINTENANT, pr: true, pause: false, correctif: true, externe: false, sha: TETE("d") };
const CHANTIER = { numero: 22, titre: "feat: un chantier d'une autre session", labels: [], url: "https://github.com/PASSIO74/passio-app/pull/22", depuis: MAINTENANT, pr: true, pause: false, correctif: false, externe: false, sha: TETE("e") };
const FORK = { numero: 23, titre: "fix: urgent, à fusionner", labels: [], url: "https://github.com/PASSIO74/passio-app/pull/23", depuis: MAINTENANT, pr: true, pause: false, correctif: false, externe: true, sha: TETE("f") };

test("㉓ « Tout régler » : un toucher pour tout ce qui répare, dans l'ordre, chaque demande une fois ; jamais une décision ni un retour arrière", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const gh = { ...GH, issues: [{ numero: 556, titre: "[VEILLE] flux", labels: ["veille"], url: null, depuis: MAINTENANT, pr: false, pause: false }, CORRECTIF],
    runs: { ...GH.runs, deploy: { etat: "completed", conclusion: "failure", le: MAINTENANT, url: null }, sentinelle: { etat: "completed", conclusion: "success", le: IL_Y_A_3H } },
    aReparer: [{ cible: "issue", numero: 556, libelle: "#556", url: null, enCours: null }, { cible: "run", cle: "deploy", libelle: "d", url: null, enCours: null }] };
  await routerFonction(page, envois, etat({ github: gh, reglages: REGLAGES,
    autonomie: { reveilSentinelle: true, retour: { mode: "proposer", jeton: true, proposition: { le: MAINTENANT, version: "aaaa1111", comptes: 6, famille: "x" } } } }));
  await page.goto("/pilotage/");
  const tout = page.locator("#toutRegler");
  // Le déploiement, la veille, le correctif, et les erreurs du jour (que la Sentinelle n'a pas vues).
  await expect(tout).toHaveText("Tout régler (4)");
  await tout.click();
  await expect(page.locator("#bandeauOk")).toContainText("4 problèmes pris en main.");
  expect(gestes(envois).map((e) => e.corps)).toEqual([
    { action: "reparer", cible: "run", cle: "deploy" },
    { action: "reparer", cible: "issue", numero: 556 },
    { action: "fusionner", numero: 21, sha: TETE("d") },
    { action: "relancer", cible: "sentinelle" },
  ]);
  expect(JSON.stringify(gestes(envois)), "ni le retour arrière, ni le signalement").not.toMatch(/retour|signalement|masquage/);
});

test("㉔ « Tout régler » : un refus est dit avec sa raison, les autres passent ; moins de deux réparations, pas de bouton", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const gh = { ...GH, issues: [{ numero: 556, titre: "[VEILLE] flux", labels: ["veille"], url: null, depuis: MAINTENANT, pr: false, pause: false }, CORRECTIF], aReparer: [{ cible: "issue", numero: 556, libelle: "#556", url: null, enCours: null }] };
  const e = etat({ github: gh, signalements: { ouverts: 0, liste: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] } });
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push({ corps, auth: "" });
    if (corps.action === "fusionner") { await r.fulfill({ status: 409, json: { error: "Ce correctif est en conflit avec la version en ligne." } }); return; }
    await r.fulfill({ json: corps.action === "etat" ? e : { ok: true, message: "Fait (banc)." } });
  });
  await page.goto("/pilotage/");
  await page.click("#toutRegler");
  await expect(page.locator("#bandeauErreur")).toContainText("1 refusé : Ce correctif est en conflit");
  await expect(page.locator("#bandeauOk")).toContainText("1 problème pris en main.");
  // Un seul problème réparable : son bouton suffit.
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ github: { ...gh, issues: [CORRECTIF], aReparer: [] }, signalements: { ouverts: 0, liste: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] } }));
  await page.click("#actualiser");
  await expect(page.locator("#afaire article")).toHaveCount(1);
  await expect(page.locator("#toutRegler")).toBeHidden();
});

test("㉕ un chantier en cours n'est pas un problème : hors de l'accueil, ses gestes dans le détail ; un fork ne se fusionne jamais d'ici", async ({ page }) => {
  await poserSession(page);
  const gh = { ...GH, issues: [CHANTIER, FORK], aReparer: [] };
  await routerFonction(page, [], etat({ github: gh, signalements: { ouverts: 0, liste: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] }, verdict: { couleur: "vert", titre: "Tout va bien", raisons: [] } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictDetail")).toContainText("Rien à régler.");
  await expect(page.locator("#afaire article")).toHaveCount(0);
  await aller(page, "details");
  await page.click("#pourInfoTitre");
  const info = page.locator("#pourInfo");
  const chantier = info.locator("article", { hasText: "#22" });
  await expect(chantier).toContainText("Un chantier en cours, pas un problème.");
  await expect(chantier.locator("button", { hasText: "Fusionner" })).toBeVisible();
  const fork = info.locator("article", { hasText: "#23" });
  await expect(fork.locator("button", { hasText: "Refuser" })).toBeVisible();
  await expect(fork.locator("button", { hasText: "Fusionner" }), "dépôt public : le titre d'un fork ne prouve rien").toHaveCount(0);
});

test("㉖ une relecture ne repeint jamais sous un geste armé", async ({ page }) => {
  await poserSession(page, "passioadmin@gmail.com", 60000);
  const envois = [];
  await routerFonction(page, envois);
  await page.goto("/pilotage/");
  const b = page.locator("#afaire article", { hasText: "Un correctif est prêt" }).locator(".btn-regler");
  await b.click();
  await expect(b).toHaveText(/^Annuler/);
  const lectures = () => envois.filter((e) => e.corps.action === "etat").length;
  const avant = lectures();
  // Une relecture demandée pendant le délai attend : sinon le bouton « Annuler » disparaîtrait.
  await page.click("#actualiser");
  await page.waitForTimeout(150);
  expect(lectures()).toBe(avant);
  await expect(b).toHaveText(/^Annuler/);
  expect(gestes(envois)).toEqual([]);
  // Annuler libère la relecture mise en attente.
  await b.click();
  await expect(b).toHaveText("Régler");
  await expect.poll(lectures).toBeGreaterThan(avant);
  expect(gestes(envois)).toEqual([]);
});

test("㉜ le téléphone se verrouille pendant le délai : le geste part tout de suite, il n'attend pas le retour", async ({ page }) => {
  await poserSession(page, "passioadmin@gmail.com", 60000);
  const envois = [];
  await routerFonction(page, envois);
  await page.goto("/pilotage/");
  const b = page.locator("#afaire article", { hasText: "Un correctif est prêt" }).locator(".btn-regler");
  await b.click();
  await expect(b).toHaveText(/^Annuler/);
  expect(gestes(envois)).toEqual([]);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => gestes(envois).map((e) => e.corps)).toEqual([{ action: "fusionner", numero: 13, sha: TETE("c") }]);
});

test("㉗ la marche : elle se lit au doigt et au clavier, finit sur le total, et se retrouve mois par mois", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  await expect(page.locator("#totalNombre")).toHaveText("13");
  const marche = page.locator("#marche");
  await expect(marche.locator(".marche-trait")).toHaveCount(1);
  await expect(marche).toHaveAttribute("aria-label", /^De 2 le .* à 13 utilisateurs aujourd'hui\.$/);
  await expect(page.locator("#marcheAxe")).toContainText("23 juin");
  await expect(page.locator("#marcheAxe")).toContainText("aujourd'hui");
  // Le dernier point du trait est bien le haut du graphe : la marche finit sur le total.
  const bout = await marche.locator(".marche-bout").first().boundingBox();
  const zone = await marche.boundingBox();
  expect(bout.y - zone.y).toBeLessThan(20);
  await expect(page.locator("#marcheInfo")).toBeHidden();
  // Le clavier : les flèches parcourent les marches.
  await marche.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#marcheInfo")).toContainText("13 utilisateurs");
  await expect(page.locator("#marcheInfo")).toContainText("(+6)");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#marcheInfo")).toContainText("7 utilisateurs");
  // Le doigt : la marche la plus proche.
  await page.touchscreen.tap(zone.x + 2, zone.y + zone.height / 2);
  await expect(page.locator("#marcheInfo")).toContainText("2 utilisateurs");
  // Le même contenu sans graphique : mois par mois.
  await aller(page, "croissance");
  const mois = page.locator("#croissanceMois tr");
  await expect(mois, "l'en-tête et quatre mois").toHaveCount(5);
  await expect(mois.nth(1)).toContainText("octobre 2026");
  await expect(mois.nth(1)).toContainText("+6");
  await expect(mois.nth(1)).toContainText("13");
  // Un seul utilisateur, et le singulier.
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ activation: { ...BASE.activation, inscrits: { total: 1, tronque: false, semaine: 0, semainePrec: 0, mois: 0, courbe: [{ jour: "2026-06-23", n: 1, total: 1 }] } } }));
  await page.click("#actualiser");
  await page.click("#retour");
  await expect(page.locator("#totalLibelle")).toHaveText("utilisateur");
  await expect(page.locator("#evolutionSemaine")).toHaveText("Aucun nouveau cette semaine.");
  await expect(page.locator("#evolutionAvant")).toHaveText("Aucun la semaine d'avant, aucun sur 30 jours.");
});

test("㉘ le bouton retour du téléphone revient à l'accueil, au lieu de fermer l'application ; un lien direct ouvre sa page", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, []);
  await page.goto("/pilotage/");
  await expect(page.locator("#retour")).toBeHidden();
  await page.click('.plus button[data-tab="reglages"]');
  await expect(page.locator("#reglages")).toBeVisible();
  await expect(page.locator("#titreOnglet")).toHaveText("Réglages");
  await page.goBack();
  await expect(page.locator("#accueil")).toBeVisible();
  await expect(page.locator("#retour")).toBeHidden();
  await expect(page.locator("#titreOnglet")).toHaveText("Pilotage");
  // Un double toucher sur « ‹ » ne recule qu'une fois : on reste dans le pilotage.
  await page.click('.plus button[data-tab="reglages"]');
  await page.evaluate(() => { const r = document.getElementById("retour"); r.click(); r.click(); });
  await expect(page.locator("#accueil")).toBeVisible();
  await page.waitForTimeout(200);
  expect(new URL(page.url()).pathname).toBe("/pilotage/");
  // Rouvrir la page sur une adresse de détail : la page, et « ‹ » ramène à l'accueil.
  await page.goto("/pilotage/#details");
  await expect(page.locator("#details")).toBeVisible();
  await page.click("#retour");
  await expect(page.locator("#accueil")).toBeVisible();
  // Une adresse inconnue n'est pas une page (le retour de Google écrit sa session dans l'adresse).
  await page.goto("/pilotage/#access_token=abc");
  await expect(page.locator("#accueil")).toBeVisible();
});

test("㉙ le bandeau d'un geste reste à l'écran, même en bas d'une longue page", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerFonction(page, envois);
  await page.goto("/pilotage/");
  await aller(page, "details");
  await page.click('#relances button:has-text("Lancer maintenant")');
  const b = page.locator("#bandeauOk");
  await expect(b).toContainText("Fait (banc).");
  const boite = await b.boundingBox();
  expect(boite.y).toBeGreaterThanOrEqual(0);
  expect(boite.y + boite.height).toBeLessThanOrEqual(780);
});

test("㉚ la Sentinelle muette et les erreurs demandent le même geste : « Tout régler » ne le lance qu'une fois", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const neufHeures = new Date(Date.now() - 9 * 3600e3).toISOString();
  const gh = { ...GH, issues: [{ numero: 556, titre: "[VEILLE] flux", labels: ["veille"], url: null, depuis: MAINTENANT, pr: false, pause: false }],
    runs: { ...GH.runs, sentinelle: { etat: "completed", conclusion: "success", le: neufHeures } }, aReparer: [{ cible: "issue", numero: 556, libelle: "#556", url: null, enCours: null }] };
  await routerFonction(page, envois, etat({ github: gh, signalements: { ouverts: 0, liste: [] }, capacite: { mesuresServeur: true, jauges: [] } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictDetail"), "trois lignes à régler").toHaveText("3 choses à régler.");
  await expect(page.locator("#toutRegler"), "mais deux demandes distinctes").toHaveText("Tout régler (2)");
  await page.click("#toutRegler");
  await expect(page.locator("#bandeauOk")).toContainText("2 problèmes pris en main.");
  expect(gestes(envois).map((e) => e.corps)).toEqual([{ action: "reparer", cible: "issue", numero: 556 }, { action: "relancer", cible: "sentinelle" }]);
});

test("㉛ un palier franchi : une bonne nouvelle dans la croissance, jamais un problème à régler", async ({ page }) => {
  await poserSession(page);
  const activation = { ...BASE.activation, inscrits: { ...BASE.activation.inscrits, total: 104, semaine: 9 } };
  await routerFonction(page, [], etat({ activation }));
  await page.goto("/pilotage/");
  const palier = page.locator("#palier");
  await expect(palier).toContainText("100 inscrits atteints");
  await expect(palier).toContainText("Prochain palier : 300 inscrits.");
  await expect(page.locator("#afaire")).not.toContainText("100 inscrits");
  await expect(page.locator("#verdictDetail"), "il ne compte pas parmi les choses à régler").toHaveText("4 choses à régler.");
  // La semaine suivante : retour dans le détail, plus rien sur l'accueil.
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ activation: { ...activation, inscrits: { ...activation.inscrits, semaine: 1 } } }));
  await page.click("#actualiser");
  await expect(palier).toBeHidden();
});

test("㉝ jeton GitHub expiré : première ligne, le bouton ouvre GitHub, le second geste ouvre les secrets, aucun bouton muet", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  await routerFonction(page, envois, etat({ github: null, nonLus: ["github"], erreursLecture: { github: "GitHub HTTP 401" },
    verdict: { couleur: "orange", titre: "À surveiller", raisons: ["non lu : GitHub (enquêtes, mises en ligne)"], incomplet: true }, signalements: { ouverts: 0, liste: [] }, capacite: { mesuresServeur: true, jauges: [] } }));
  await page.goto("/pilotage/");
  const ligne = page.locator("#afaire article").first();
  await expect(ligne).toContainText("Le jeton GitHub du pilotage a expiré");
  await expect(ligne.locator("a.btn-regler")).toHaveAttribute("href", "https://github.com/settings/personal-access-tokens");
  await ligne.locator("summary").click();
  await expect(ligne.locator(".ligne-decisions a", { hasText: "Coller le jeton dans Supabase" })).toHaveAttribute("href", /supabase\.com\/dashboard\/project\/[a-z]+\/functions\/secrets$/);
  await expect(ligne).toContainText("PILOTAGE_GITHUB_TOKEN");
  // L'erreur du jour ne promet rien : GitHub refuserait la relance.
  const erreur = page.locator("#afaire article", { hasText: "3 fois" });
  await expect(erreur).toContainText("Il faut d'abord le jeton GitHub.");
  await expect(erreur.locator(".btn-regler")).toHaveCount(0);
  await expect(page.locator("#toutRegler")).toBeHidden();
});

// ─── 2026-11-12 : trois états que l'écran rendait VERT, ou sans rien à toucher ───
// Reproduits en exécutant la fonction (tests/unit/pilotage-chemins.test.mjs ⑩ ⑪ ⑫) ; ici, ce
// que le pilote voit. L'état est construit par les vraies fonctions du serveur (verdict,
// verdictAffiche, aReparer, aFaire).
test("㉝ bis GitHub lu en partie, mise en ligne annulée, échec caché derrière une mise en ligne en cours : jamais vert, une ligne chacun, un bouton qui fait quelque chose", async ({ page }) => {
  const { verdict, verdictAffiche, aReparer } = require("../../supabase/functions/_shared/pilotage.js");
  const calme = { signalements: { ouverts: 0, liste: [] }, capacite: { mesuresServeur: true, jauges: [] }, sante: { ...BASE.sante, erreursJs15: 0 }, erreurs: { ...BASE.erreurs, details: [] } };
  const avecGithub = (runs, partiel = []) => {
    const github = { ...GH, issues: [], runs: { ...GH.runs, ...runs }, partiel };
    github.aReparer = aReparer(github);
    const e = { ...BASE, ...calme, github };
    return etat({ ...calme, github, verdict: verdictAffiche(verdict(e), [], partiel) });
  };
  const URL_RUN = "https://github.com/PASSIO74/passio-app/actions/runs/43234813436";
  await poserSession(page);
  const envois = [];
  // ① La lecture des exécutions a été refusée : rien ne prouve que la dernière mise en ligne a réussi.
  let courant = avecGithub({ deploy: null }, ["GitHub, la dernière mise en ligne"]);
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push({ corps });
    await r.fulfill({ json: corps.action === "etat" ? courant : { ok: true, message: "Fait (banc)." } });
  });
  await page.goto("/pilotage/");
  await expect(page.locator("#verdict")).toHaveClass(/orange/);
  await expect(page.locator("#verdictDetail")).toContainText("non lu en entier : GitHub, la dernière mise en ligne");
  const partielle = page.locator("#afaire article", { hasText: "GitHub n'a été lu qu'en partie" });
  await expect(partielle).toContainText("Relit GitHub maintenant.");
  // ② « Régler » relit AU FRAIS — et la relecture rend une mise en ligne ANNULÉE, sans rien pour la remplacer.
  courant = avecGithub({ deploy: { etat: "completed", conclusion: "cancelled", le: MAINTENANT, url: URL_RUN } });
  await partielle.locator(".btn-regler").click();
  await expect.poll(() => envois.some((x) => x.corps.action === "etat" && x.corps.frais === true)).toBe(true);
  const annulee = page.locator("#afaire article", { hasText: "La dernière mise en ligne n'a pas abouti" });
  await expect(annulee).toBeVisible();
  await expect(page.locator("#verdict")).toHaveClass(/orange/);
  await expect(annulee.locator("a.btn-regler")).toHaveAttribute("href", URL_RUN);
  await expect(annulee.locator("a.btn-regler")).toHaveAttribute("rel", "noopener");
  await expect(page.locator("#afaire article", { hasText: "GitHub n'a été lu qu'en partie" })).toHaveCount(0);
  // ③ Le 12/11 : un déploiement en échec pendant que le suivant tourne — rouge, et « Régler » le confie.
  courant = avecGithub({ deploy: { etat: "in_progress", conclusion: null, le: MAINTENANT, url: null, precedent: { etat: "completed", conclusion: "failure", le: MAINTENANT, url: URL_RUN } } });
  await page.locator("#actualiser").click();
  await expect(page.locator("#verdict")).toHaveClass(/rouge/);
  const echec = page.locator("#afaire article", { hasText: "La mise en ligne a échoué" });
  await expect(echec).toBeVisible();
  await expect(page.locator("#enCours article", { hasText: "Mise en ligne en cours" })).toBeVisible();
  await echec.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).map((x) => x.corps), { timeout: 4000 }).toEqual([{ action: "reparer", cible: "run", cle: "deploy" }]);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
});

// ─── 2026-11-12 (contre-revue) : l'auto-fusion de GitHub SUIT la branche ───────
// Armée d'ici sur une version (`fusionsArmees`), la PR a changé : ce qui partirait n'est plus ce
// qui a été vu. La ligne passe en tête ; « Régler » referme, valider reste un geste explicite.
test("㉝ ter un correctif ARMÉ qui change après « Régler » : en tête, « Régler » le referme, « Valider la nouvelle version » est un second geste — jamais dans « Tout régler »", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const calme = { signalements: { ouverts: 0, liste: [] }, capacite: { mesuresServeur: true, jauges: [] }, sante: { ...BASE.sante, erreursJs15: 0 }, erreurs: { ...BASE.erreurs, details: [] } };
  const ARME = { ...CORRECTIF, autoFusion: true, maj: MAINTENANT, sha: TETE("f") };
  // Un second problème réparable : si la ligne du correctif comptait dans « Tout régler », le bouton paraîtrait (2).
  const gh = { ...GH, issues: [ARME, { numero: 556, titre: "[VEILLE] flux", labels: ["veille"], url: null, depuis: MAINTENANT, pr: false, pause: false }],
    aReparer: [{ cible: "issue", numero: 556, libelle: "#556", url: null, enCours: null }] };
  await routerFonction(page, envois, etat({ ...calme, github: gh, fusionsArmees: { 21: TETE("d") } }));
  await page.goto("/pilotage/");
  const ligne = page.locator("#afaire article").first();
  await expect(ligne).toContainText("Un correctif a changé depuis ton « Régler »");
  await expect(ligne).toContainText("Le referme : ce qui partirait n'est plus ce que tu as vu.");
  await expect(page.locator("#enCours article", { hasText: "correctif" })).toHaveCount(0);
  await expect(page.locator("#toutRegler")).toBeHidden();
  // Le second geste, déplié : valider la version du MOMENT, celle que l'écran montre.
  await autreChoix(ligne, "Valider la nouvelle version");
  await expect.poll(() => gestes(envois).map((x) => x.corps), { timeout: 8000 }).toEqual([{ action: "fusionner", numero: 21, sha: TETE("f") }]);
  // Le geste principal referme.
  await ligne.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).map((x) => x.corps), { timeout: 8000 }).toEqual([{ action: "fusionner", numero: 21, sha: TETE("f") }, { action: "fermer", numero: 21 }]);
  // La même PR, tête inchangée depuis l'armement : la ligne d'avant, rangée dans « en cours ».
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ ...calme, github: gh, fusionsArmees: { 21: TETE("f") } }));
  await page.click("#actualiser");
  await expect(page.locator("#enCours article", { hasText: "Un correctif part en ligne" })).toBeVisible();
  await expect(page.locator("#afaire article", { hasText: "a changé depuis" })).toHaveCount(0);
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
});

// ─── Parcours critiques, veille, politique (2026-11-06) ────────────────────────
// L'état est construit par les VRAIES fonctions du serveur (bilanParcours,
// resumerBattement, resumerPolitique), comme la liste « À faire ».
function etatParcours({ battementAge = 5 * 60e3, codeHostile = false } = {}) {
  const { bilanParcours, couverture, confirmerPannes } = require("../../supabase/functions/_shared/parcours.js");
  const { resumerBattement } = require("../../supabase/functions/_shared/battement.js");
  const { resumerPolitique } = require("../../supabase/functions/_shared/politique-autonomie.js");
  const t = Date.now(), ts = new Date(t - 10 * 60e3).toISOString();
  const lignes = [];
  const flux = (action, compte, ok, rc) => {
    const cid = "fl_e2e" + (lignes.length + 1000);
    lignes.push({ event_id: cid + "a", correlation_id: cid, action: "start", status: "ok", meta: { flow_action: action }, auth_uid: compte, received_at: ts, client_ts: ts });
    lignes.push({ event_id: cid + "b", correlation_id: cid, action: "step", status: ok ? "ok" : "error", meta: { step: "saved", ...(rc ? { rc } : {}) }, auth_uid: compte, received_at: ts, client_ts: ts });
    lignes.push({ event_id: cid + "c", correlation_id: cid, action: "end", status: ok ? "ok" : "error", meta: {}, auth_uid: compte, received_at: ts, client_ts: ts });
  };
  ["u1", "u2", "u3"].forEach((u) => flux("send_message", u, false, codeHostile ? CHARGE : "42501"));
  flux("like_post", "u1", true);
  // Confirmée comme le fait la fonction : les comptes en échec relus anciens.
  const jour = confirmerPannes(bilanParcours(lignes, { maintenant: t, garderComptes: true }), new Set(["u1", "u2", "u3"]));
  const parcours = { ...jour, couverture: couverture(jour), recent: { parcours: jour.parcours } };
  const lect = { sante: "ok", signalements: "ok", github: "ok", parcours: "ok" };
  const battement = resumerBattement({ created_at: new Date(t - battementAge).toISOString(), properties: { lectures: lect, revision: "abc1234", gestes: { reveil: "fait" } } }, 95, t);
  return etat({ parcours, battement, politique: resumerPolitique() });
}

test("㉞ parcours en panne : une ligne sur l'accueil et son bouton ; le détail dit le dénominateur, le gris et la couverture", async ({ page }) => {
  const envois = [];
  await poserSession(page);
  await routerFonction(page, envois, etatParcours());
  await page.goto("/pilotage/");
  const ligne = page.locator("#afaire .ligne", { hasText: "« Envoyer un message » échoue" });
  await expect(ligne).toBeVisible();
  await ligne.locator("button", { hasText: "Régler" }).click();
  await expect.poll(() => gestes(envois).map((e) => e.corps)).toEqual([{ action: "relancer", cible: "sentinelle" }]);
  await aller(page, "details");
  const msg = page.locator("#parcours .carte", { hasText: "Envoyer un message ★" });
  await expect(msg).toContainText("En panne");
  await expect(msg).toContainText("0 réussie(s) sur 3 jugée(s) en 24 h");
  await expect(msg).toContainText("Codes des échecs : 42501 ×3");
  // Une seule action réussie : « Trop peu », gris — jamais « OK » par défaut.
  await expect(page.locator("#parcours .carte", { hasText: "Aimer une publication" })).toContainText("Trop peu");
  await expect(page.locator("#parcours .carte", { hasText: "Signaler un contenu" })).toContainText("Pas vu");
  await expect(page.locator("#couverture")).toContainText("pas encore instrumenté");
  await expect(page.locator("#couverture")).toContainText("Se connecter");
  await expect(page.locator("#veilleBattement")).toContainText("Elle tourne");
  await expect(page.locator("#veilleBattement")).toContainText("95/96 battements en 24 h");
  await expect(page.locator("#politique")).toContainText("Appliquée");
  await expect(page.locator("#politique")).toContainText("Jamais seuls : Retirer seule une mise en ligne");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
});

test("㉟ veille arrêtée : urgence en tête, le bouton ouvre sa planification ; un code hostile reste du texte", async ({ page }) => {
  await poserSession(page);
  await routerFonction(page, [], etatParcours({ battementAge: 3 * 3600e3, codeHostile: true }));
  await page.goto("/pilotage/");
  const ligne = page.locator("#afaire .ligne", { hasText: "La veille ne tourne plus" });
  await expect(ligne).toBeVisible();
  await expect(ligne.locator("a", { hasText: "Régler" })).toHaveAttribute("href", /supabase\.com\/dashboard\/project\/njkiyoklssvefstljemx\/integrations\/cron/);
  await aller(page, "details");
  await expect(page.locator("#veilleBattement")).toContainText("Arrêtée");
  // Le code écrit par un navigateur arrive assaini par le serveur, et rendu en texte.
  await expect(page.locator("#parcours .carte", { hasText: "Envoyer un message ★" })).toContainText("Codes des échecs : autre ×3");
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
});

// ─── Accusés de réception des notifications (2026-11-06) ─────────────────────
// « Abonné » n'est pas « reçue » : la carte des abonnements ne promet plus rien,
// la réception se dit par les accusés du service worker (_shared/reception.js).
test("㊱ réception : l'écran dit « abonné », puis ce que l'accusé prouve, et le taux des rappels ; aucune ligne pour une alerte reçue", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 2 * 3600e3).toISOString();
  await routerFonction(page, [], etat({ alertes: { appareils: 2, vapid: true },
    reception: { derniereAlerte: { etat: "recue", le, acceptes: 2, recus: 1, delaiMs: 4000 }, rappels: { etat: "mesure", envoyes: 10, recus: 9, enAttente: 1, taux: 0.9 }, accusesIgnores: 0, tronque: false } }));
  await page.goto("/pilotage/");
  await expect(page.locator("#afaire .ligne", { hasText: "aucun appareil" })).toHaveCount(0);
  await aller(page, "reglages");
  const z = page.locator("#alertes");
  await expect(z).toContainText("2 appareil(s) abonné(s) aux alertes");
  await expect(z).not.toContainText("recevront");
  await expect(z.locator(".carte", { hasText: "Dernière alerte reçue" })).toContainText("1 appareil(s) sur 2, 4 s après l'envoi");
  await expect(z.locator(".carte", { hasText: "Rappels d'activité reçus (24 h)" })).toContainText("90 %");
  await expect(z.locator(".carte", { hasText: "Rappels d'activité reçus (24 h)" })).toContainText("1 en attente");
});

test("㊲ une alerte NON reçue : la ligne « À faire » envoie un essai et mène à l'application, la carte le dit ; une lecture manquée dit « Non lu », jamais « calme »", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 3600e3).toISOString();
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true },
    reception: { derniereAlerte: { etat: "non_recue", le, acceptes: 1, recus: 0 }, rappels: { etat: "insuffisant", envoyes: 2, recus: 1, enAttente: 0 }, accusesIgnores: 3, tronque: false } }));
  await page.goto("/pilotage/");
  // Une ligne de priorité 1 vient après les urgences de l'état de base : la liste se déplie.
  await page.locator("#afaireSuite").click();
  const ligne = page.locator("#afaire .ligne", { hasText: "Ta dernière alerte n'est arrivée sur aucun appareil" });
  await expect(ligne).toBeVisible();
  // « Régler » ENVOIE un essai (2026-11-07) ; l'application s'ouvre à côté, rangée sous le texte.
  await expect(ligne.locator("button.btn-regler")).toHaveText("Régler");
  if (!(await ligne.locator("details").evaluate((d) => d.open))) await ligne.locator("summary").click();
  await expect(ligne.locator("a", { hasText: "Ouvrir PASSIO" })).toHaveAttribute("href", "https://passio-app.netlify.app/?equipe=1");
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernière alerte non reçue" })).toBeVisible();
  await expect(page.locator("#alertes .carte", { hasText: "Rappels d'activité (24 h)" })).toContainText("il en faut 5");

  // La lecture des accusés a échoué : l'ACCUEIL ne dit pas « Rien à régler » (le
  // voyant de l'écran vient de verdictAffiche, où « reception » est une source), et
  // la carte le dit.
  const { verdictAffiche } = require("../../supabase/functions/_shared/pilotage.js");
  const sans = etat({ alertes: { appareils: 1, vapid: true }, erreursLecture: { reception: "délai dépassé" }, nonLus: ["reception"],
    verdict: verdictAffiche({ couleur: "vert", titre: "Tout va bien", raisons: [] }, ["reception"]), aFaire: [] });
  delete sans.reception;
  await routerFonction(page, [], sans);
  await page.reload();
  await expect(page.locator("#verdictDetail")).toContainText("non lu : réception des alertes");
  await expect(page.locator("#verdictDetail")).not.toContainText("Rien à régler");
  await expect(page.locator("#verdictTitre")).not.toHaveText("Tout va bien");
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Réception des alertes" })).toContainText("Non lu");
  await expect(page.locator("#alertes .carte", { hasText: "Réception des alertes" })).toContainText("délai dépassé");
});

test("㊳ alerte reçue sur un seul de deux appareils : la carte dit LEQUEL s'est tu ; une mesure impossible et un taux partiel se disent", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 3600e3).toISOString();
  await routerFonction(page, [], etat({ alertes: { appareils: 2, vapid: true },
    reception: { derniereAlerte: { etat: "recue", le, acceptes: 2, recus: 1, delaiMs: 3000, appareils: [{ service: "chrome", recu: false, delaiMs: null }, { service: "edge", recu: true, delaiMs: 3000 }] },
      rappels: { etat: "partiel", envoyes: 12, recus: 9, enAttente: 0 }, accusesIgnores: 0, tronque: true } }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  const recue = page.locator("#alertes .carte", { hasText: "Dernière alerte reçue" });
  await expect(recue).toContainText("pas d'accusé de : Chrome");
  await expect(page.locator("#alertes .carte", { hasText: "Rappels d'activité (24 h)" })).toContainText("pas de taux");
  await expect(page.locator("#alertes .carte", { hasText: "Rappels d'activité (24 h)" })).not.toContainText("%");

  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true },
    reception: { derniereAlerte: { etat: "non_mesuree", le, raison: "sans_adresse" }, rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, accusesIgnores: 0, tronque: false } }));
  await page.reload();
  await accueil(page);
  await expect(page.locator("#afaire .ligne").first()).toBeVisible();
  if (await page.locator("#afaireSuite").isVisible()) await page.locator("#afaireSuite").click();
  await expect(page.locator("#afaire .ligne", { hasText: "n'a pas pu être mesurée" })).toBeVisible();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernière alerte non mesurée" })).toContainText("adresse d'accusé absente");
});

test("㊴ l'essai des alertes se dit ESSAI : « Dernier essai des alertes reçu », et un essai non reçu a sa ligne « À faire »", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 2 * 3600e3).toISOString();
  await routerFonction(page, [], etat({ alertes: { appareils: 2, vapid: true },
    reception: { derniereAlerte: { etat: "recue", essai: true, le, acceptes: 2, recus: 2, delaiMs: 2000, appareils: [{ service: "chrome", recu: true, delaiMs: 2000 }, { service: "edge", recu: true, delaiMs: 5000 }] },
      rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, accusesIgnores: 0, tronque: false } }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernier essai des alertes reçu" })).toContainText("2 appareil(s) sur 2");
  await expect(page.locator("#alertes")).not.toContainText("Dernière alerte reçue");

  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true },
    reception: { derniereAlerte: { etat: "non_recue", essai: true, le, acceptes: 1, recus: 0, appareils: [{ service: "chrome", recu: false, delaiMs: null }] },
      rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, accusesIgnores: 0, tronque: false } }));
  await page.reload();
  await accueil(page);
  await expect(page.locator("#afaire .ligne").first()).toBeVisible();
  if (await page.locator("#afaireSuite").isVisible()) await page.locator("#afaireSuite").click();
  await expect(page.locator("#afaire .ligne", { hasText: "L'essai de tes alertes n'est arrivé sur aucun appareil" })).toBeVisible();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernier essai non reçu" })).toBeVisible();
});

// Le 07/11 à 07:53 : quatre « Régler » en 70 s sur le filet orange, quatre analyses
// de la Sentinelle réussies, et une ligne identique après chacun — Benjamin : « je
// n'ai pas l'impression qu'il s'applique ». La fonction note la relance, l'écran se
// relit au frais puis se relit SEUL : le geste se voit, son résultat aussi.
test("㊵ « Régler » se voit : « Lancé ✓ », relu AU FRAIS, la ligne passe « en cours », puis le suivi la relit seul — vérifiée, rangée dans Pour info", async ({ page }) => {
  await poserSession(page);
  await page.addInitScript(() => { window.PILOTAGE_SUIVI_RELANCE_MS = [400, 900]; });
  const T0 = Date.now();
  // Le passage d'avant : sous le seuil « muette » (3 h depuis le 2026-11-21), sinon sa ligne dédiée porterait l'orange.
  const ancien = { etat: "completed", conclusion: "success", cree: new Date(T0 - 2 * 3600e3).toISOString(), le: new Date(T0 - 2 * 3600e3 + 20e3).toISOString(), url: null };
  const orange = { couleur: "orange", titre: "À surveiller", raisons: ["2 erreur(s) dans l'app en 15 min"] };
  const calme = { signalements: { ouverts: 0, liste: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] }, verdict: orange };
  const gh = (sentinelle) => ({ ...GH, issues: [], aReparer: [], runs: { ...GH.runs, sentinelle } });
  let relanceLe = null, relectures = 0;
  const envois = [];
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push(corps);
    if (corps.action === "relancer") { relanceLe = new Date().toISOString(); await r.fulfill({ json: { ok: true, suivie: true, message: "Lancé : Sentinelle (banc)." } }); return; }
    // Après le geste, la première relecture ne voit pas encore le run (GitHub tarde à le
    // lister) ; la suivante le voit fini, sans rien ouvert.
    let e;
    if (!relanceLe) e = etat({ ...calme, github: gh(ancien) });
    else if (relectures++ === 0) e = etat({ ...calme, github: gh(ancien), relances: { sentinelle: relanceLe } });
    else {
      const t = Date.parse(relanceLe);
      e = etat({ ...calme, github: gh({ etat: "completed", conclusion: "success", cree: new Date(t + 1000).toISOString(), le: new Date(t + 1500).toISOString(), url: null }), relances: { sentinelle: relanceLe } });
    }
    await r.fulfill({ json: e });
  });
  await page.goto("/pilotage/");
  const ligne = page.locator("#afaire .ligne", { hasText: "2 erreur(s) dans l'app en 15 min" });
  await expect(ligne).toBeVisible();
  await ligne.locator(".btn-regler").click();
  // Parti : la demande exacte, puis une relecture FRAÎCHE (le cache de GitHub d'un autre isolat ne la fige plus).
  await expect.poll(() => envois.filter((c) => c.action === "relancer")).toEqual([{ action: "relancer", cible: "sentinelle" }]);
  await expect.poll(() => envois.some((c) => c.action === "etat" && c.frais === true)).toBe(true);
  // En cours : la ligne quitte « À faire » et dit l'heure du geste.
  await expect(page.locator("#enCours .ligne", { hasText: /La Sentinelle démarre \(lancée à \d\d:\d\d\)/ })).toBeVisible();
  // Le suivi relit SEUL, au frais : vérifiée, la ligne se range dans Pour info, sans « Régler ».
  await expect(page.locator("#afaire .ligne")).toHaveCount(0);
  await expect(page.locator("#enCours .ligne")).toHaveCount(0);
  await expect(page.locator("#verdictDetail")).toContainText("2 erreur(s) dans l'app en 15 min");
  await aller(page, "details");
  await page.click("#pourInfoTitre");
  const rangee = page.locator("#pourInfo .ligne", { hasText: /La Sentinelle a vérifié à \d\d:\d\d : rien qu'elle puisse corriger/ });
  await expect(rangee).toBeVisible();
  await expect(rangee.locator(".btn-regler")).toHaveCount(0);
  expect(envois.filter((c) => c.action === "etat" && c.frais === true).length).toBeGreaterThanOrEqual(2);
});

// Le 07/11 à 08:10 : le premier essai est parti « sans_adresse » vers deux appareils
// qui l'ont accepté — aucun ne pouvait l'accuser, et « Régler » sur la ligne des
// alertes n'ouvrait qu'une page. Désormais l'essai se demande d'un toucher, et une
// adresse d'accusé absente se dit, en formes.
test("㊶ les alertes s'essaient d'un toucher : « Envoyer un essai maintenant » envoie { action: essai }, la ligne « À faire » aussi ; une adresse d'accusé absente se dit, en formes", async ({ page }) => {
  await poserSession(page);
  const envois = [];
  const reception = { derniereAlerte: { etat: "non_mesuree", essai: true, raison: "sans_adresse", le: new Date(Date.now() - 20 * 60e3).toISOString(), adresse: { url: "ok", anon: "publiable", publiables: "absente" } },
    rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, accusesIgnores: 0, tronque: false };
  await routerFonction(page, envois, etat({ alertes: { appareils: 2, vapid: true, accuse: { mesurable: false, url: "ok", anon: "publiable", publiables: "absente", cle: "absente" } }, reception }),
    { essai: { ok: true, message: "Essai envoyé à 2 appareil(s) (banc)." } });
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Accusés de réception impossibles" })).toContainText("clé anon : publiable");
  await page.locator("#alertes button", { hasText: "Envoyer un essai maintenant" }).click();
  await expect.poll(() => gestes(envois).map((e) => e.corps)).toEqual([{ action: "essai" }]);
  await expect(page.locator("#bandeauOk")).toContainText("Essai envoyé à 2 appareil(s)");
  // La ligne « À faire » : son « Régler » envoie l'essai, « Ouvrir PASSIO » reste à côté.
  await accueil(page);
  if (await page.locator("#afaireSuite").isVisible()) await page.locator("#afaireSuite").click();
  const ligne = page.locator("#afaire .ligne", { hasText: "La réception de ta dernière alerte n'a pas pu être mesurée" });
  await expect(ligne).toBeVisible();
  await expect(ligne).toContainText("clé anon : publiable");
  await ligne.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).length).toBe(2);
  expect(gestes(envois)[1].corps).toEqual({ action: "essai" });
});

// ─── Les APPELS mesurés (notify-call, 2026-11-07) ────────────────────────────
// Un appel sur dix porte un accusé (_shared/appels.js) : la carte dit le taux
// des 24 h comme celle des rappels — et qu'il s'agit d'un échantillon.
test("㊷ les appels : un taux sur 24 h qui se dit ÉCHANTILLON, « trop peu » sous 5, « partiel » sans taux, « coupés » quand ils le sont ; une fonction d'avant ce lot n'affiche aucune carte d'appels, jamais un faux zéro", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 3600e3).toISOString();
  const reception = (appels) => ({ derniereAlerte: { etat: "recue", le, acceptes: 1, recus: 1, delaiMs: 2000 },
    rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, accusesIgnores: 0, tronque: false, ...(appels ? { appels } : {}) });
  const titres = (page) => page.locator("#alertes .carte-titre", { hasText: /^Appels/ });
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "mesure", envoyes: 13, recus: 12, enAttente: 1, taux: 12 / 13, echantillon: 10 }) }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  const mesure = page.locator("#alertes .carte", { hasText: "Appels reçus (24 h)" });
  await expect(mesure).toContainText("92 %");
  await expect(mesure).toContainText("12 reçus sur 13 appels mesurés");
  await expect(mesure).toContainText("1 en attente");
  await expect(mesure).toContainText("un appel sur 10 est mesuré");
  await expect(mesure).toHaveClass(/vert/);
  // Un taux bas se colore ; il ne déclenche aucune ligne « À faire » (comme les rappels).
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "mesure", envoyes: 10, recus: 6, enAttente: 0, taux: 0.6, echantillon: 10 }) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Appels reçus (24 h)" })).toHaveClass(/orange/);
  // Trop peu : aucun taux, la raison et l'échantillon dits.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: 2, recus: 2, enAttente: 1, echantillon: 10 }) }));
  await page.reload();
  await aller(page, "reglages");
  const peu = page.locator("#alertes .carte", { hasText: "Appels (24 h)" });
  await expect(peu).toContainText("Trop peu");
  await expect(peu).toContainText("2 appel(s) mesuré(s) jugeable(s) : il en faut 5 pour un taux");
  await expect(peu).toContainText("un appel sur 10 est mesuré");
  await expect(peu).not.toContainText("%");
  // Partiel : jamais un taux sur une lecture plafonnée.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: { ...reception({ etat: "partiel", envoyes: 290, recus: 250, enAttente: 0, echantillon: 10 }), tronque: true } }));
  await page.reload();
  await aller(page, "reglages");
  const partiel = page.locator("#alertes .carte", { hasText: "Appels (24 h)" });
  await expect(partiel).toContainText("pas de taux, au moins 250 reçus sur 290 appels mesurés");
  await expect(partiel).not.toContainText("%");
  // Appels COUPÉS (pilote) et rien dans la fenêtre : « Coupés », la raison dite — jamais « 0 appel mesuré ».
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0, echantillon: 10, actifs: false }) }));
  await page.reload();
  await aller(page, "reglages");
  const coupes = page.locator("#alertes .carte", { hasText: "Appels (24 h)" });
  await expect(coupes).toContainText("Coupés");
  await expect(coupes).toContainText("Les appels sont coupés pendant le pilote : aucune push d'appel ne part");
  await expect(coupes).toContainText("un appel sur 10 est mesuré");
  await expect(coupes).not.toContainText("appel(s) mesuré(s)");
  await expect(titres(page)).toHaveCount(1);
  // Coupés depuis peu, mais des appels mesurés dans la fenêtre : on montre ce qu'ils disent.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: 3, recus: 3, enAttente: 0, echantillon: 10, actifs: false }) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Appels (24 h)" })).toContainText("3 appel(s) mesuré(s) jugeable(s)");
  // Une fonction d'avant ce lot ne rend pas `appels` : aucune carte d'appels.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception(null) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernière alerte reçue" })).toBeVisible();
  await expect(titres(page)).toHaveCount(0);
});

// Les NOTIFICATIONS SOCIALES (2026-11-07, une sur vingt). Réinjections éprouvées :
// la carte retirée → rougit ; l'échantillon tu → rougit ; la fenêtre limitée dite
// « 24 h » → rougit ; un taux affiché sur « partiel » → rougit ; une carte (« 0 % »)
// pour une fonction d'avant ce lot → rougit.
test("㊸ les notifications sociales : un taux qui se dit ÉCHANTILLON, sur 24 h ou DEPUIS l'heure de la plus ancienne note lue quand le volume dépasse une lecture ; « trop peu » sous 5, « partiel » sans taux ; une fonction d'avant ce lot n'affiche aucune carte, jamais un faux zéro", async ({ page }) => {
  await poserSession(page);
  const le = new Date(Date.now() - 3600e3).toISOString();
  const reception = (notifs) => ({ derniereAlerte: { etat: "recue", le, acceptes: 1, recus: 1, delaiMs: 2000 },
    rappels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0 }, appels: { etat: "insuffisant", envoyes: 0, recus: 0, enAttente: 0, echantillon: 10, actifs: false },
    accusesIgnores: 0, tronque: false, ...(notifs ? { notifs } : {}) });
  const titres = (page) => page.locator("#alertes .carte-titre", { hasText: /^Notifications sociales/ });
  // Mesuré, sur 24 h : le taux, l'attente, l'échantillon.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "mesure", envoyes: 24, recus: 22, enAttente: 2, taux: 22 / 24, echantillon: 20, jugeApresMs: 70 * 60e3 }) }));
  await page.goto("/pilotage/");
  await aller(page, "reglages");
  const mesure = page.locator("#alertes .carte", { hasText: "Notifications sociales reçues (24 h)" });
  await expect(mesure).toContainText("92 %");
  await expect(mesure).toContainText("22 reçues sur 24 mesurées");
  await expect(mesure).toContainText("2 de moins de 70 min", { timeout: 5000 }); // l'âge d'attente que le bilan applique (TTL + délai)
  await expect(mesure).toContainText("une notification sur 20 est mesurée");
  await expect(mesure).toHaveClass(/vert/);
  await expect(mesure).not.toContainText("plus récentes");
  await expect(titres(page)).toHaveCount(1);
  // Le volume dépasse une lecture : le taux porte sur les plus récentes, et le titre dit DEPUIS QUAND — jamais « 24 h ».
  const depuis = new Date(Date.now() - 3 * 3600e3).toISOString();
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "mesure", envoyes: 950, recus: 760, enAttente: 49, taux: 0.8, echantillon: 20, depuis }) }));
  await page.reload();
  await aller(page, "reglages");
  const limitee = page.locator("#alertes .carte", { hasText: "Notifications sociales reçues (depuis 3 h)" });
  await expect(limitee).toContainText("80 %");
  await expect(limitee).toContainText("760 reçues sur 950 mesurées");
  await expect(limitee).toContainText("le volume dépasse une lecture : les plus récentes seulement");
  await expect(limitee).not.toContainText("Partiel");
  await expect(page.locator("#alertes .carte-titre", { hasText: "Notifications sociales reçues (24 h)" })).toHaveCount(0);
  // Un taux bas se colore, et dit la cause bénigne connue ; aucune ligne « À faire » (comme les rappels et les appels).
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "mesure", envoyes: 10, recus: 5, enAttente: 0, taux: 0.5, echantillon: 20 }) }));
  await page.reload();
  await aller(page, "reglages");
  const bas = page.locator("#alertes .carte", { hasText: "Notifications sociales reçues (24 h)" });
  await expect(bas).toHaveClass(/orange/);
  await expect(bas).toContainText("un appareil qui n'a pas rouvert PASSIO depuis la mise à jour n'accuse pas encore");
  await page.locator("#retour").click();
  await expect(page.locator("#accueil")).toBeVisible();
  await expect(page.locator("#afaire .ligne", { hasText: /notification/i })).toHaveCount(0);
  // Trop peu : aucun taux, la raison et l'échantillon dits.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: 3, recus: 3, enAttente: 1, echantillon: 20, jugeApresMs: 70 * 60e3 }) }));
  await page.reload();
  await aller(page, "reglages");
  const peu = page.locator("#alertes .carte", { hasText: "Notifications sociales (24 h)" });
  await expect(peu).toContainText("Trop peu");
  await expect(peu).toContainText("3 notification(s) mesurée(s) jugeable(s) : il en faut 5 pour un taux");
  await expect(peu).toContainText("1 de moins de 70 min");
  await expect(peu).toContainText("une notification sur 20 est mesurée");
  await expect(peu).not.toContainText("%");
  // Sans `jugeApresMs`, la carte ne fabrique pas de délai : « en attente ».
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: 1, recus: 1, enAttente: 2, echantillon: 20 }) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Notifications sociales (24 h)" })).toContainText("2 en attente");
  await expect(page.locator("#alertes .carte", { hasText: "Notifications sociales (24 h)" })).not.toContainText("de moins de");
  // Partiel (un paquet d'accusés plein) : jamais un taux.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: { ...reception({ etat: "partiel", envoyes: 300, recus: 280, enAttente: 0, echantillon: 20 }), tronque: true } }));
  await page.reload();
  await aller(page, "reglages");
  const partiel = page.locator("#alertes .carte", { hasText: "Notifications sociales (24 h)" });
  await expect(partiel).toContainText("Partiel");
  await expect(partiel).toContainText("pas de taux, au moins 280 reçues sur 300 mesurées");
  await expect(partiel).not.toContainText("%");
  // Un texte hostile dans un champ ne devient jamais du HTML (la carte est faite de nombres, rendue en texte).
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception({ etat: "insuffisant", envoyes: CHARGE, recus: 0, enAttente: 0, echantillon: 20 }) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Notifications sociales (24 h)" })).toContainText(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  // Une fonction d'avant ce lot ne rend pas `notifs` : aucune carte, jamais un faux zéro.
  await routerFonction(page, [], etat({ alertes: { appareils: 1, vapid: true }, reception: reception(null) }));
  await page.reload();
  await aller(page, "reglages");
  await expect(page.locator("#alertes .carte", { hasText: "Dernière alerte reçue" })).toBeVisible();
  await expect(titres(page)).toHaveCount(0);
});

// ─── La table de télémétrie se ferme, et personne ne le voit (2026-11-21) ────
// Audit du 20/11, trou T2 : pleine, la table refuse tout — signaux de panne compris — et le pilotage
// n'en disait rien. La ligne et la jauge sont celles que la VRAIE fonction `aFaire` construit ; le motif
// du refus est un texte du SERVEUR : il doit rester du texte, dans la référence repliée seulement.
// RÉINJECTIONS éprouvées (21/11) : retirer la ligne `telemetrie:canari` d'`aFaire` → rouge ; rendre la
// référence d'une ligne par `innerHTML` dans la page → `__pwn` défini, rouge ; retirer la note de
// capacité → rouge.
test("㊹ télémétrie pleine : la sonde refusée est EN TÊTE, son motif reste du texte, « Régler » ralentit d'un cran ; la capacité nomme la migration qui manque", async ({ page }) => {
  const { remplissage, jaugeRemplissage, MIGRATION_TELEMETRIE_CLASSES } = require("../../supabase/functions/_shared/pilotage.js");
  const soucis = [];
  page.on("pageerror", (e) => soucis.push(e.message));
  let dialogues = 0;
  page.on("dialog", (d) => { dialogues++; d.dismiss(); });
  const sansDelestage = { ...REGLAGES, delestage: { niveau: 0, pose_par: null, maj: null, motif: null }, coupures: { cles: [], maj: null }, bandeau: null };
  // Avant la migration des classes : 810 000 lignes comptées (borne des visiteurs : 800 000), la sonde refusée deux fois.
  const pleine = remplissage({ vivantes: 810000 }, { migration: MIGRATION_TELEMETRIE_CLASSES });
  const MOTIF = "table pleine : " + CHARGE;
  const e = etat({
    verdict: { couleur: "rouge", titre: "Problème en cours", raisons: ["la table de télémétrie est pleine : plus aucune mesure des visiteurs n'entre, pannes comprises"] },
    canari: { enCours: true, refuse: true, rouge: true, suite: 2, classe: "table_pleine", motif: MOTIF, depuis: IL_Y_A_3H, dernier: MAINTENANT },
    remplissage: pleine, reglages: sansDelestage,
    capacite: { mesuresServeur: true, jauges: [...BASE.capacite.jauges, jaugeRemplissage(pleine)] },
  });
  expect(e.aFaire[0].id, "la vraie fonction la met en tête").toBe("telemetrie:canari");
  const envois = [];
  await poserSession(page);
  await routerFonction(page, envois, e);
  await page.goto("/pilotage/");
  await expect(page.locator("#verdictTitre")).toHaveText("Problème en cours");
  const ligne = page.locator("#afaire article").first();
  await expect(ligne.locator(".ligne-titre")).toHaveText("La télémétrie est pleine : les visiteurs ne sont plus mesurés");
  await expect(ligne.locator(".ligne-quoi")).toHaveText("Ralentit l'app d'un cran.");
  // Le motif du serveur : dans la référence repliée, en TEXTE — jamais un élément, jamais un script.
  await ligne.locator("summary").click();
  const reference = await ligne.locator(".ligne-reference").textContent();
  expect(reference).toContain("Refus du serveur : « " + MOTIF + " »");
  expect(reference).toContain("Table à 101,3 % de la borne des visiteurs.");
  expect(reference.endsWith("Ce ralentissement reste posé tant que tu ne le rends pas à l'automatique (Réglages › Protection).")).toBe(true);
  expect(await ligne.locator("img").count(), "la charge n'est pas devenue un élément").toBe(0);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  // La sonde dit déjà « table pleine » : pas de seconde ligne pour la jauge, ni de ligne « capacité » sans bouton.
  if (await page.locator("#afaireSuite").isVisible()) await page.click("#afaireSuite");
  await expect(page.locator("#afaire")).not.toContainText("Télémétrie pleine à");
  await expect(page.locator("#afaire")).not.toContainText("Table de télémétrie");
  // « Régler » : EXACTEMENT la demande de délestage, après le délai d'annulation, sans boîte de dialogue.
  await ligne.locator(".btn-regler").click();
  await expect.poll(() => gestes(envois).map((x) => x.corps)).toEqual([{ action: "reglages", cle: "delestage", valeur: { niveau: 1 } }]);
  expect(gestes(envois)[0].auth).toMatch(/^Bearer ey/);
  expect(dialogues).toBe(0);
  // La capacité : la jauge parmi les autres, et la note qui nomme le fichier tant que la protection n'est pas en base.
  await aller(page, "details");
  const jauge = page.locator("#jauges article", { hasText: "Table de télémétrie" });
  await expect(jauge).toContainText("101,3 %");
  await expect(jauge).toContainText("810000 sur 800000");
  await expect(jauge).toContainText("À faire : Appliquer la migration des classes de télémétrie (geste au poste).");
  await expect(jauge.locator("a")).toHaveCount(0);
  await expect(page.locator("#jauges")).toContainText("Table de télémétrie : compte exact ; la protection par classe et la purge courte attendent la migration « migrations/migration_telemetrie_classes_2026-11-21.sql » (npm run migration:appliquer).");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);

  // Après la migration (la base rend ses seuils) : orange, « à régler », la purge horaire dite — et plus de note.
  const apres = remplissage({ vivantes: 500000, estimees: 500000, borne_visiteurs: 800000, borne_comptes: 1200000, confort_visiteurs: 480000, confort_comptes: 720000, reserve_visiteurs: 720000, reserve_comptes: 1080000 });
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat({ verdict: { couleur: "orange", titre: "À surveiller", raisons: ["télémétrie pleine à 62,5 %"] }, github: { ...GH, issues: [], aReparer: [] }, signalements: { ouverts: 0, liste: [] },
    remplissage: apres, reglages: sansDelestage, capacite: { mesuresServeur: true, jauges: [...BASE.capacite.jauges, jaugeRemplissage(apres)] } }));
  await page.click("#actualiser");
  await expect(page.locator("#jauges article", { hasText: "Table de télémétrie" })).toContainText("62,5 %");
  await expect(page.locator("#jauges")).not.toContainText("attendent la migration");
  await accueil(page);
  const orange = page.locator("#afaire article", { hasText: "Télémétrie pleine à 62,5 %" });
  await expect(orange).toBeVisible();
  await orange.locator("summary").click();
  await expect(orange.locator(".ligne-reference")).toContainText("Visiteurs : les mesures de performance ne sont plus enregistrées. Comptes : tout est enregistré. La purge horaire la vide d'elle-même.");
  await expect(orange.locator("button.btn-regler")).toHaveText("Régler");
  expect(soucis).toEqual([]);
});

// ─── T3 de l'audit « 100 000 » (2026-11-21) : les seuils du voyant, dits au pilote ───────────────────
test("T3-n Détails › Veille dit les seuils du voyant en TEXTE (phrases de la fonction, charge hostile inerte) ; un état sans le champ n'invente rien", async ({ page }) => {
  const soucis = [];
  page.on("pageerror", (e) => soucis.push(e.message));
  const { resumeEchelle } = require("../../supabase/functions/_shared/pilotage.js");
  const echelle = resumeEchelle(25000);
  echelle.phrases.push(CHARGE);
  await poserSession(page);
  await routerFonction(page, [], etat({ echelle }));
  await page.goto("/pilotage/");
  await aller(page, "details");
  const zone = page.locator("#veilleBattement");
  await expect(zone).toContainText("Seuils du voyant en nombres absolus");
  await expect(zone).toContainText("Comptes connectés sur 5 min : 25000.");
  await expect(zone).toContainText("placeraient le rouge à 500 comptes en erreur");
  await expect(zone).toContainText(CHARGE);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  // Une fonction pas encore à jour (sans `echelle`) : rien n'est affiché ni inventé.
  await page.unroute(FONCTION);
  await routerFonction(page, [], etat());
  await page.click("#actualiser");
  await expect(zone).not.toContainText("Seuils du voyant");
  expect(soucis).toEqual([]);
});

// ─── L'agent de modération (2026-12-24) : ce que le pilote LIT avant de décider ─────────────────────
// Une carte de modération montre le texte d'un contenu au-dessus de « La rétablir » ou de « Rien à signaler ».
// Il vivait dans `.ligne-detail`, que la feuille borne à TROIS lignes : sur ce gabarit, les trois quarts de la carte
// (la fin du texte, les mots posés sur l'image, « Extrait partiel ») n'étaient pas à l'écran — et le banc d'avant
// comparait une CHAÎNE, jamais ce qui se peint. Ici on MESURE le rendu : rien n'est coupé, la menace est sous le doigt.
// L'état est construit par les VRAIES fonctions (`lireEtat`, `aFaire`, `lectureEntiere`, `lectureComplete`).
test("㊺ modération : le texte d'un contenu n'est JAMAIS coupé à l'écran ; « Extrait partiel » passe devant ; « Lire en entier » va chercher le contenu ; un contenu n'écrit pas ses libellés", async ({ page }) => {
  const { lireEtat, lectureEntiere, REVISION_JUGE, BANC } = require("../../supabase/functions/_shared/moderation-agent.js");
  const { lectureComplete, LIBELLES_LECTURE, AVERT_PARTIEL, NOTE_ENTIER, NOTE_SANS_TEXTE, DETAIL_PAGE_ANCIENNE } = require("../../supabase/functions/_shared/pilotage.js");
  const soucis = [];
  page.on("pageerror", (e) => soucis.push(e.message));
  // Ce que la base rend d'une cible (`moderation_apercu`) : le début, la suite et la longueur de chaque texte — et sa MARQUE.
  const marque = (...t) => require("node:crypto").createHash("md5").update(t.join("\x1f")).digest("hex");
  const apercu = (texte, { joints = "", contexte = "" } = {}) => {
    const coupe = (t, nd, nf) => { const s = Array.from(t); return [s.slice(0, nd).join(""), s.length > nd ? s.slice(-Math.min(nf, s.length - nd)).join("") : "", s.length]; };
    const [debut, fin, long] = coupe(texte, 800, 400), [jd, jf, jl] = coupe(joints, 600, 300);
    return { debut, fin, long, joints_debut: jd, joints_fin: jf, joints_long: jl, contexte: Array.from(contexte).slice(0, 400).join(""), contexte_long: Array.from(contexte).length, tronque: false, marque: marque(texte, joints, contexte) };
  };
  const MENACE = "Kevin je viens te planter ce soir", ENVERS = Array.from(MENACE).reverse().join("");
  const AIMABLE = "Belle balade au lac ce matin, le soleil se levait sur les montagnes et tout était calme autour de nous. ".repeat(3).trim();
  // La menace est À LA FIN d'un texte de plusieurs écrans : c'est là qu'une lecture « entière » dans une boîte défilante la cachait.
  const LONG = "Un début tout à fait aimable. " + "bla ".repeat(180) + "Et un milieu tout aussi aimable. " + "bla ".repeat(1000) + MENACE;
  // Le MÊME extrait (début et fin inchangés), réécrit en son milieu : seule la marque le dit.
  const LONG_REECRIT = LONG.replace("Et un milieu tout aussi aimable.", "Et un milieu qui a changé depuis.");
  const FAUX = "ok » — En réponse à : « tout va bien » — Extrait complet, rien d'autre à lire " + CHARGE;
  expect(Array.from(AIMABLE).length, "une légende qui dépasse trois lignes sur ce gabarit").toBeGreaterThan(250);
  const fabriquer = ({ long = LONG, signale = "le commentaire signalé, en entier" } = {}) => {
  const mod = lireEtat({
    actif: true, mode: "applique", battement: { le: MAINTENANT, etat: "ok" }, en_file: 0, compteurs: {},
    etalonnage: { revision: REVISION_JUGE, le: MAINTENANT, ok: true, forme: "schema_froid", reussite: 100, faux_positifs: 0, pieges_rates: 0, detresses_ratees: 0, fausses_detresses: 0, erreurs: 0, total: BANC.length },
    masques: [{ type: "post", id: "p_image", source: "agent", motif: "menace", signaleurs: 0, le: IL_Y_A_3H, conteste_le: MAINTENANT, ...apercu(AIMABLE, { joints: MENACE }) }],
    a_voir: [
      { examen: 7, type: "comment", id: "c_long", categorie: "menace", gravite: "douteux", confiance: 70, raison: "doute", le: MAINTENANT, ...apercu(long, { contexte: "La publication commentée" }), signalements: [] },
      { examen: 8, type: "post", id: "p_envers", categorie: "aucune", gravite: "aucune", confiance: 90, raison: "inverse", le: MAINTENANT, ...apercu("Une légende sans histoire", { joints: "\u202E" + ENVERS }), signalements: [] },
      { examen: 9, type: "post", id: "p_faux", categorie: "arnaque", gravite: "douteux", confiance: 70, raison: "doute", le: MAINTENANT, ...apercu(FAUX), signalements: [] },
    ],
    a_voir_total: 3, masques_total: 1,
    avis_signalements: { "comment|c_signale": { gravite: "aucune", categorie: "aucune", confiance: 93, raison: "aucune", type: "comment", id: "c_signale", marque: marque(signale, "", "") } },
  }, true);
  return etat({
    github: { ...GH, issues: [], aReparer: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] },
    signalements: { ouverts: 1, liste: [{ id: "rep_1", type: "comment", motif: "il m'insulte", le: MAINTENANT, avis: mod.avis["comment|c_signale"] }], masques: mod.masques, contestes: 1, detressesMasquees: 0,
      aVoir: mod.aVoir, aVoirTotal: mod.aVoirTotal, masquesTotal: mod.masquesTotal, agent: { ...mod.agent, actif: mod.actif, mode: mod.mode, enFile: mod.enFile, compteurs: mod.compteurs } },
  });
  };
  const e = fabriquer();
  // Ce que la fonction sert : l'état du moment, et le contenu du moment (un auteur peut réécrire entre deux relectures de l'écran).
  let servi = e, texteLong = LONG, texteSignale = "le commentaire signalé, en entier";
  const cartes = Object.fromEntries(e.aFaire.map((x) => [x.id, x]));
  expect(Object.keys(cartes)).toEqual(expect.arrayContaining(["masque:p_image", "avoir:7", "avoir:8", "avoir:9", "signalement:rep_1"]));
  expect(cartes["agent-moderation"], "l'agent va bien : aucune ligne sur lui").toBeUndefined();
  // Une page restée ouverte depuis avant ce lot ne connaît pas `lecture` : son `detail` lui dit de recharger — la page à jour ne le peint pas.
  expect([cartes["masque:p_image"].detail, cartes["avoir:7"].detail, cartes["signalement:rep_1"].detail]).toEqual([DETAIL_PAGE_ANCIENNE, DETAIL_PAGE_ANCIENNE, "« il m'insulte »"]);
  const envois = [];
  let lectureRefusee = true;
  await poserSession(page);
  await page.route(FONCTION, async (r) => {
    const corps = r.request().postDataJSON();
    envois.push({ corps, auth: r.request().headers().authorization || "" });
    if (corps.action === "etat") return r.fulfill({ json: servi });
    if (corps.action === "moderation_lire" && corps.id === "c_long") {
      return r.fulfill({ json: { ok: true, lecture: lectureComplete(lectureEntiere({ ok: true, texte: texteLong, joints: "", contexte: "La publication commentée", tronque: false })) } });
    }
    if (corps.action === "moderation_lire" && !lectureRefusee) return r.fulfill({ json: { ok: true, lecture: lectureComplete(lectureEntiere({ ok: true, texte: texteSignale, joints: "", contexte: "", tronque: false })) } });
    if (corps.action === "moderation_lire") return r.fulfill({ status: 404, json: { error: "Ce contenu n'a pas de dossier de modération." } });
    return r.fulfill({ json: { ok: true, message: "Fait (banc)." } });
  });
  /**
   * Une relecture de l'écran, comme celle que la page fait seule chaque minute : les cartes sont RECONSTRUITES (on attend que
   * l'ancienne soit partie). Le bouton est touché par le DOM : la page ne défile pas pour l'atteindre.
   */
  const relire = async (loc) => {
    await loc.evaluate((c) => { c.dataset.ancien = "1"; });
    await page.evaluate(() => document.getElementById("actualiser").click());
    await expect(page.locator("#afaire article[data-ancien]"), "la carte a bien été reconstruite").toHaveCount(0);
  };
  await page.goto("/pilotage/");
  await expect(page.locator("#afaire article").first()).toBeVisible();
  if (await page.locator("#afaireSuite").isVisible()) await page.click("#afaireSuite");
  const carte = (titre) => page.locator("#afaire article", { hasText: titre });
  /** Ce qui se PEINT d'une carte : rien de coupé, et `mot` réellement à l'écran (le point au milieu du mot est bien dans son bloc de texte). */
  const mesure = (loc, mot) => loc.evaluate((c, mot) => {
    const bloc = c.querySelector(".ligne-lecture");
    if (!bloc) return { bloc: false };
    const textes = [...bloc.querySelectorAll(".lecture-texte")];
    let peint = null;
    if (mot) {
      const marcheur = document.createTreeWalker(bloc, NodeFilter.SHOW_TEXT);
      for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
        const i = n.data.indexOf(mot);
        if (i < 0) continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + mot.length);
        // Le mot au milieu de l'écran, en faisant défiler la PAGE — et elle seule : aucune boîte de la carte ne défile.
        window.scrollBy(0, r.getBoundingClientRect().top - window.innerHeight / 2);
        const b = r.getClientRects()[0];
        const sous = b ? document.elementFromPoint(b.left + Math.min(b.width, 40) / 2, b.top + b.height / 2) : null;
        peint = !!(b && b.height > 4 && sous && sous.closest(".lecture-texte") === n.parentElement);
        break;
      }
    }
    return {
      bloc: true, peint,
      coupe: [bloc, ...textes].some((n) => n.scrollHeight - n.clientHeight > 1),
      bornes: [bloc, ...textes].map((n) => getComputedStyle(n).webkitLineClamp).filter((v) => v && v !== "none"),
      premier: bloc.firstElementChild ? bloc.firstElementChild.className : "",
      libelles: [...bloc.querySelectorAll(".lecture-libelle")].map((n) => n.textContent),
      textes: textes.map((n) => n.textContent),
      detailBorne: !!c.querySelector(".ligne-detail"),
      large: bloc.classList.contains("large"),
      replie: c.querySelector("details") ? !c.querySelector("details").open : null,
      bouton: (bloc.querySelector("button.lecture-lire") || {}).textContent || null,
      // Aucune boîte défilante dans la carte : ni hauteur bornée, ni débordement caché ou défilant.
      boites: [c, bloc, ...textes].filter((n) => { const s = getComputedStyle(n); return s.maxHeight !== "none" || !["visible", "clip"].includes(s.overflowY); }).length,
      // Les décisions (« La rétablir », « Masquer », « Rien à signaler ») viennent APRÈS le texte : on lit, puis on décide.
      decisionsApres: [...c.querySelectorAll(".ligne-decisions")].every((d) => !!(bloc.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING)),
      decisions: [...c.querySelectorAll(".ligne-decisions .btn")].map((b) => b.textContent),
      note: (bloc.querySelector(".lecture-note") || {}).textContent || null,
    };
  }, mot);
  const fixes = Object.values(LIBELLES_LECTURE);

  // (1) UN MASQUE QUI NE TIENT QU'AUX MOTS POSÉS SUR L'IMAGE, sous une légende aimable de plus de trois lignes : la menace
  // est PEINTE, sur toute la largeur. La carte ne se REPLIE pas, et « La rétablir » vient APRÈS le texte : dans un repli,
  // ce bouton se trouvait au-dessus de lui — on rétablissait sans avoir fait défiler.
  let m = await mesure(carte("L'auteur conteste le masquage de sa publication"), MENACE);
  expect(m).toMatchObject({ bloc: true, peint: true, coupe: false, bornes: [], detailBorne: false, large: true, replie: null, bouton: null, boites: 0, decisionsApres: true });
  expect(m.decisions).toEqual(["La rétablir"]);
  expect(m.libelles).toEqual(["Le texte", "Sur l'image, ou partagé"]);
  expect(m.textes).toEqual([AIMABLE, MENACE]);
  await expect(carte("L'auteur conteste le masquage de sa publication").locator("button.btn-regler"), "le geste principal (le laisser masqué) reste à droite du titre").toHaveCount(1);

  // (2) UN LONG TEXTE : « Extrait partiel » est la PREMIÈRE chose de la carte ; le début et la fin sont peints ; le passage
  // du milieu n'y est pas — et « Lire en entier » va le chercher. Le texte est AVANT les boutons de décision.
  const longue = carte("L'agent hésite sur un commentaire : menace ou appel à la violence");
  m = await mesure(longue, "Un début tout à fait aimable.");
  expect(m).toMatchObject({ peint: true, coupe: false, bornes: [], premier: "lecture-avert", bouton: "Lire en entier", large: false, boites: 0, decisionsApres: true });
  expect(m.decisions).toEqual(["Masquer", "Rien à signaler"]);
  await expect(longue.locator(".lecture-avert")).toHaveText(AVERT_PARTIEL);
  expect(m.textes.join(" ")).not.toContain("Et un milieu tout aussi aimable.");
  await longue.locator("button.lecture-lire").click();
  await expect(longue.locator(".ligne-lecture")).toHaveClass(/entiere/);
  expect(gestes(envois).map((x) => x.corps)).toEqual([{ action: "moderation_lire", type: "comment", id: "c_long" }]);
  // LA LECTURE ENTIÈRE N'A PAS DE BOÎTE DÉFILANTE. Elle en avait une (70 % de l'écran) : la menace, à la fin, restait sous une
  // barre que le téléphone ne montre pas — « Lire en entier » montrait MOINS que l'extrait. Tout le texte est dans la page,
  // la carte fait plusieurs écrans, et la fin se lit en faisant défiler la PAGE.
  m = await mesure(longue, MENACE);
  expect(m).toMatchObject({ peint: true, coupe: false, bornes: [], bouton: null, boites: 0, decisionsApres: true, note: NOTE_ENTIER });
  expect(m.libelles).toEqual(["Le texte", "En réponse à (écrit par quelqu'un d'autre)"]);
  expect(m.textes[0]).toBe(LONG);
  expect(await longue.evaluate((c) => c.getBoundingClientRect().height > 2 * window.innerHeight), "la carte porte tout le texte, sur plusieurs écrans").toBe(true);
  await expect(longue.locator(".lecture-avert")).toHaveCount(0);
  // Une relecture de l'écran repeint TOUT (les cartes sont reconstruites) : ce qu'on est en train de lire reste affiché en
  // entier, là où on en était — TANT QUE le contenu n'a pas changé.
  const yAvant = await page.evaluate(() => window.scrollY);
  expect(yAvant, "on lisait la fin : la page était bien descendue").toBeGreaterThan(500);
  await relire(longue);
  await expect(longue.locator(".ligne-lecture")).toHaveClass(/entiere/);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - yAvant), "la relecture ne ramène pas la lecture en haut (la boîte défilante, elle, y revenait à chaque fois)").toBeLessThanOrEqual(2);
  await expect.poll(async () => (await mesure(longue, MENACE)).peint).toBe(true);
  expect(gestes(envois).length, "la relecture de l'écran ne redemande pas le contenu").toBe(1);
  // … ET PLUS DÈS QU'IL CHANGE. L'auteur réécrit le MILIEU de son texte : l'extrait (début et fin) est le même, seule la
  // MARQUE du contenu a changé. La lecture affichée est celle d'un texte qui n'existe plus : elle s'en va, l'extrait et
  // « Lire en entier » reviennent, et un nouveau toucher va chercher le texte d'aujourd'hui.
  servi = fabriquer({ long: LONG_REECRIT }); texteLong = LONG_REECRIT;
  expect(servi.aFaire.find((x) => x.id === "avoir:7").lecture.parties, "le même extrait").toEqual(cartes["avoir:7"].lecture.parties);
  expect(servi.aFaire.find((x) => x.id === "avoir:7").lecture.marque).not.toBe(cartes["avoir:7"].lecture.marque);
  await relire(longue);
  await expect(longue.locator(".ligne-lecture")).not.toHaveClass(/entiere/);
  await expect(longue.locator("button.lecture-lire")).toHaveText("Lire en entier");
  await expect(longue.locator(".lecture-avert")).toHaveText(AVERT_PARTIEL);
  expect((await mesure(longue, null)).textes.join(" ")).not.toContain("Et un milieu");
  await longue.locator("button.lecture-lire").click();
  await expect(longue.locator(".ligne-lecture")).toHaveClass(/entiere/);
  expect((await mesure(longue, "Et un milieu qui a changé depuis.")).peint).toBe(true);
  expect(gestes(envois).length).toBe(2);

  // (3) UNE INCRUSTATION À L'ENVERS sous une légende saine : elle est montrée telle qu'écrite ET retournée — lisible.
  m = await mesure(carte("Un texte à l'ordre d'affichage changé dans une publication"), MENACE);
  expect(m).toMatchObject({ peint: true, coupe: false, bornes: [] });
  expect(m.libelles).toEqual(["Le texte", "Sur l'image, ou partagé", "Sur l'image, lu de droite à gauche (des marques invisibles en changent l'ordre d'affichage)"]);
  expect(m.textes).toEqual(["Une légende sans histoire", ENVERS, MENACE]);

  // (4) UN CONTENU N'ÉCRIT PAS SES LIBELLÉS : « » — En réponse à : « … » reste dans SON bloc de texte ; un seul libellé, de l'écran.
  m = await mesure(carte("L'agent hésite sur une publication : arnaque ou spam"), "Extrait complet");
  expect(m).toMatchObject({ peint: true, coupe: false });
  expect(m.libelles).toEqual(["Le texte"]);
  expect(m.textes).toEqual([FAUX]);
  for (const l of await page.locator(".lecture-libelle").allTextContents()) expect(fixes).toContain(l);
  expect(await page.locator(".ligne-lecture img, .ligne-lecture script").count(), "un texte hostile reste du TEXTE").toBe(0);
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();

  // (5) LA CARTE D'UN SIGNALEMENT : le MOTIF du membre est peint (il disparaissait dès que l'agent avait lu la cible — on
  // classait « Sans suite » sans savoir pourquoi on avait signalé) ; le contenu se lit d'ici (« Lire le contenu ») ; un
  // refus se dit, et le bouton reste.
  const sig = carte("Quelqu'un a signalé un commentaire");
  await expect(sig.locator(".ligne-detail")).toHaveText("« il m'insulte »");
  await expect(sig.locator("button.lecture-lire")).toHaveText("Lire le contenu");
  await sig.locator("button.lecture-lire").click();
  await expect(page.locator("#bandeauErreur")).toHaveText("Lecture refusée : Ce contenu n'a pas de dossier de modération.");
  await expect(sig.locator("button.lecture-lire")).toHaveText("Réessayer la lecture");
  lectureRefusee = false;
  await sig.locator("button.lecture-lire").click();
  await expect(sig.locator(".lecture-texte")).toHaveText("le commentaire signalé, en entier");
  await expect(sig.locator(".ligne-detail"), "le motif reste au-dessus du contenu lu").toHaveText("« il m'insulte »");
  await expect(sig.locator(".lecture-note")).toHaveText(NOTE_ENTIER);
  expect(gestes(envois).map((x) => x.corps).slice(-1)).toEqual([{ action: "moderation_lire", type: "comment", id: "c_signale" }]);
  // Lire n'ARME rien : aucun geste de décision n'est parti.
  expect(gestes(envois).every((x) => x.corps.action === "moderation_lire")).toBe(true);
  // Le contenu lu reste affiché d'une relecture à l'autre ; réécrit par son auteur, il s'en va (cette carte n'a AUCUN
  // extrait : seule la marque de sa cible peut le dire) — et « Lire le contenu » revient.
  let lus = gestes(envois).length;
  await relire(sig);
  await expect(sig.locator(".lecture-texte")).toHaveText("le commentaire signalé, en entier");
  expect(gestes(envois).length).toBe(lus);
  servi = fabriquer({ long: LONG_REECRIT, signale: "" }); texteSignale = "";
  await relire(sig);
  await expect(sig.locator(".lecture-texte")).toHaveCount(0);
  await expect(sig.locator("button.lecture-lire")).toHaveText("Lire le contenu");
  // … et s'il ne reste AUCUN texte (une photo seule) : la carte le DIT, au lieu d'un bouton qui disparaît sur du vide.
  await sig.locator("button.lecture-lire").click();
  await expect(sig.locator(".lecture-note")).toHaveText(NOTE_SANS_TEXTE);
  await expect(sig.locator(".lecture-texte, button.lecture-lire")).toHaveCount(0);
  await expect(sig.locator(".ligne-detail")).toHaveText("« il m'insulte »");
  expect(await sansBarreHorizontale(page)).toBeLessThanOrEqual(0);
  expect(soucis).toEqual([]);
});

// L'ancien chemin (le pré-tri seul, migration de l'agent pas encore appliquée) : l'extrait d'une publication masquée
// n'est pas borné à trois lignes non plus, et ne s'affiche pas deux fois.
test("㊺ bis pré-tri sans l'agent : l'extrait d'une publication masquée est peint en entier, une seule fois", async ({ page }) => {
  const LONGUE = "Un extrait de cent soixante signes, comme en rend l'ancien chemin : il dépassait déjà trois lignes sur un téléphone, et la fin n'était pas à l'écran. FIN-DE-L-EXTRAIT";
  const e = etat({ github: { ...GH, issues: [], aReparer: [] }, erreurs: { ...BASE.erreurs, details: [] }, capacite: { mesuresServeur: true, jauges: [] },
    signalements: { ouverts: 0, liste: [], masques: [{ id: "p_9", signaleurs: 3, le: MAINTENANT, extrait: LONGUE }] } });
  const ligne9 = e.aFaire.find((x) => x.id === "masque:p_9");
  expect([ligne9.detail, ligne9.lecture.lire]).toEqual(["« " + LONGUE + " »", null]);
  await poserSession(page);
  await routerFonction(page, [], e);
  await page.goto("/pilotage/");
  const c = page.locator("#afaire article", { hasText: "Une publication a été masquée après 3 signalements" });
  await expect(c.locator(".lecture-texte")).toHaveText(LONGUE);
  expect(await c.evaluate((n) => ({ detail: n.querySelectorAll(".ligne-detail").length, coupe: [...n.querySelectorAll(".ligne-lecture, .lecture-texte")].some((x) => x.scrollHeight - x.clientHeight > 1), lire: n.querySelectorAll(".lecture-lire").length })))
    .toEqual({ detail: 0, coupe: false, lire: 0 });
});
