// Recherche, assistant et page d'une passion : commandes reliées par écouteurs,
// sans script en attribut (2026-12-26, action 09 du plan de sécurité).
//
// Les 23 gestionnaires intégrés de js/app-07a-recherche.js ont disparu : chaque
// rendu ouvre un carnet de liaisons (`_rechLiaisons`), marque ses nœuds d'un
// repère temporaire, les relie une fois posés, puis retire le repère.
//
// La page tourne sous `script-src-attr 'none'` : un attribut de script oublié
// serait un bouton mort. On mesure des GESTES réels et les ARGUMENTS reçus, une
// action par geste, y compris après rerendu et réouverture.
//
// Isolation : `bootOnboarded`, tout hôte non local refusé, WebSocket fermé.
// Données entièrement fictives ; profil, suivi et IA remplacés par des
// enregistreurs : aucune écriture, aucun appel tiers.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
  await bootOnboarded(page);
  await page.evaluate(() => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);
    window.__appels = [];
    window.__noter = nom => function () { window.__appels.push([nom, ...Array.from(arguments)]); };
  });
});

const relever = page => page.evaluate(() => { const a = window.__appels; window.__appels = []; return a; });

// Attributs de script et repères non consommés sous une racine.
const etat = (page, sel) => page.evaluate(s => {
  const racine = document.querySelector(s);
  const attributs = [];
  for (const el of [racine, ...racine.querySelectorAll("*")]) {
    for (const a of el.getAttributeNames()) if (/^on/i.test(a)) attributs.push(el.tagName + "." + a);
  }
  return { attributs, reperes: racine.querySelectorAll("[data-rech-lien]").length };
}, sel);

const LIBELLE_HOSTILE = "L'été \"fictif\" <b>&amp;";

test("recherche : passion, « Voir plus », personne et avatar en erreur, sans attribut de script", async ({ page }) => {
  await page.evaluate(lib => {
    window.openPassionExplorer = window.__noter("openPassionExplorer");
    window.openUserProfile = window.__noter("openUserProfile");
    window._exChercherPassions = async () => [
      { id: "p_fictive_1", label: lib, emoji: "🎸" },
      { id: "p_fictive_2", label: "Fictive 2", emoji: "🎨" },
      { id: "p_fictive_3", label: "Fictive 3", emoji: "🎨" },
      { id: "p_fictive_4", label: "Fictive 4", emoji: "🎨" },
      { id: "p_fictive_5", label: "Fictive 5", emoji: "🎨" },
    ];
    window.supaSearchUsers = async () => [{
      id: "aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaa77", username: "Compte d'essai \"fictif\"",
      photoUrl: "https://avatar.fictif.example/absent.png",
    }];
    goTo("explore");
  }, LIBELLE_HOSTILE);
  const champ = page.locator("#explorerSearch");
  const panneau = page.locator("#exploreSearchResults");
  await champ.fill("fic");
  await expect(panneau).toContainText("Personnes");
  expect(await etat(page, "#exploreSearchResults")).toEqual({ attributs: [], reperes: 0 });

  // L'avatar en erreur est masqué.
  await expect(panneau.locator("img")).toBeHidden();

  // Une ligne de passion : les arguments arrivent intacts, le panneau se ferme.
  await panneau.getByText(LIBELLE_HOSTILE, { exact: true }).click();
  expect(await relever(page)).toEqual([["openPassionExplorer", "p_fictive_1", "", LIBELLE_HOSTILE]]);
  await expect(panneau).toBeHidden();

  // Rerendu : « Voir plus » découvre les lignes cachées et disparaît, sans rien ouvrir.
  await champ.fill("fict");
  await expect(panneau.locator(".ex-voir-plus")).toBeVisible();
  expect(await etat(page, "#exploreSearchResults")).toEqual({ attributs: [], reperes: 0 });
  await expect(panneau.locator(".ex-passion-plus:visible")).toHaveCount(0);
  await panneau.locator(".ex-voir-plus").click();
  await expect(panneau.locator(".ex-passion-plus:visible")).toHaveCount(2);
  await expect(panneau.locator(".ex-voir-plus")).toHaveCount(0);
  expect(await relever(page)).toEqual([]);
  await panneau.getByText("Fictive 5", { exact: true }).click();
  expect(await relever(page)).toEqual([["openPassionExplorer", "p_fictive_5", "", "Fictive 5"]]);

  // Une personne : un seul appel, l'identifiant en texte.
  await champ.fill("fictiv");
  await panneau.getByText("Compte d'essai \"fictif\"", { exact: true }).click();
  expect(await relever(page)).toEqual([["openUserProfile", "aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaa77"]]);
});

test("recherche : « aucun résultat » propose des passions qui ouvrent leur page", async ({ page }) => {
  await page.evaluate(() => {
    window.openPassionExplorer = window.__noter("openPassionExplorer");
    window._exChercherPassions = async () => [];
    window.supaSearchUsers = async () => [];
    window.passionsAvecPublications = () => [{ id: "p_active_fictive", label: "Active fictive", emoji: "✨" }];
    goTo("explore");
  });
  await page.locator("#explorerSearch").fill("zzqxw");
  const pill = page.locator("#exploreSearchResults .ex-suggestions .pill");
  await expect(pill).toHaveCount(1);
  expect(await etat(page, "#exploreSearchResults")).toEqual({ attributs: [], reperes: 0 });
  await pill.click();
  expect(await relever(page)).toEqual([["openPassionExplorer", "p_active_fictive"]]);
  await expect(page.locator("#exploreSearchResults")).toBeHidden();
});

test("assistant : Retour et recherches liées, un appel par geste", async ({ page }) => {
  await page.evaluate(() => {
    const host = document.getElementById("aiResultContent");
    if (!host) { const d = document.createElement("div"); d.id = "aiResultContent"; document.body.append(d); }
    window.aiShowHome = window.__noter("aiShowHome");
    window.sendAIQuery = window.__noter("sendAIQuery");
    _aiRenderResult("photo d'essai", "<p>Réponse fictive</p>", "Suggestions PASSIO");
  });
  expect(await etat(page, "#aiResultContent")).toEqual({ attributs: [], reperes: 0 });
  await page.evaluate(() => document.querySelector("#aiResultContent .ai-result-back").click());
  await page.evaluate(() => document.querySelectorAll("#aiResultContent .ai-related-btn")[1].click());
  expect(await relever(page)).toEqual([["aiShowHome"], ["sendAIQuery", "Créateurs photo"]]);
});

test("page d'une passion : suivi sans ouvrir le profil, liste du socle préservée, réouverture sans doublon", async ({ page }) => {
  const pid = "passion_fictive_pex";
  const REEL = "bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbb01";
  const SOCLE = "seed_fictif_pex_1";
  await page.evaluate(({ pid, REEL, SOCLE }) => {
    window.openUserProfile = window.__noter("openUserProfile");
    window.toggleFollowUser = window.__noter("toggleFollowUser");
    window.reportPassion = window.__noter("reportPassion");
    state.seed.users = (state.seed.users || []).concat([{ id: SOCLE, name: "Exemple fictif", passion: pid, bio: "" }]);
    window.__vraiSupa = supa;
    const reponse = { data: [{ id: REEL, username: "Créat'rice \"fictive\"", emoji: "✨", color: "#8b5cf6", bio: "" }], error: null };
    const chaine = { select() { return chaine; }, eq() { return chaine; }, not() { return chaine; }, limit() { return Promise.resolve(reponse); } };
    const faux = Object.create(window.__vraiSupa);
    faux.from = table => (table === "profiles" ? chaine : window.__vraiSupa.from(table));
    supa = faux;
  }, { pid, REEL, SOCLE });

  const ouvrir = () => page.evaluate(p => openPassionExplorer(p, "", "Passion « fictive »"), pid);
  const lignes = page.locator("#pexCreators .list-row");
  await ouvrir();
  await expect(lignes).toHaveCount(2);
  expect(await etat(page, "#modalContent")).toEqual({ attributs: [], reperes: 0 });

  // Le bouton d'exemple reste désactivé ; la ligne du socle garde son écouteur.
  await expect(page.locator(`#pexCreators [data-follow-uid="${SOCLE}"]`)).toBeDisabled();
  await lignes.nth(1).locator(".list-row-title").click();
  expect(await relever(page)).toEqual([["openUserProfile", SOCLE]]);

  // Suivre ne déclenche pas la ligne ; la ligne ouvre le profil.
  await page.locator(`#pexCreators [data-follow-uid="${REEL}"]`).click();
  expect(await relever(page)).toEqual([["toggleFollowUser", REEL, "Créat'rice \"fictive\""]]);
  await lignes.first().locator(".list-row-title").click();
  expect(await relever(page)).toEqual([["openUserProfile", REEL]]);

  // Signaler : libellé capturé tel quel.
  await page.locator("#modalContent .passion-explorer-signaler .link").click();
  expect(await relever(page)).toEqual([["reportPassion", pid, "Passion « fictive »"]]);

  // Réouverture : toujours un seul appel par geste.
  await ouvrir();
  await expect(lignes).toHaveCount(2);
  expect(await etat(page, "#modalContent")).toEqual({ attributs: [], reperes: 0 });
  await page.locator(`#pexCreators [data-follow-uid="${REEL}"]`).click();
  expect(await relever(page)).toEqual([["toggleFollowUser", REEL, "Créat'rice \"fictive\""]]);

  await page.evaluate(() => { supa = window.__vraiSupa; });
});
