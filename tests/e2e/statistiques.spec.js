// ============================================================================
// IMPRESSIONS ET STATISTIQUES, FAÇON LINKEDIN (2026-12-30) — js/app-03b-statistiques.js
// ----------------------------------------------------------------------------
// Demande de Benjamin : « Nous n'avons plus les likes sur le contenu, par contre
// rajoute tout le même système que LinkedIn avec les impressions, mets les
// statistiques, fais pareil. »
//
//  ① sous MA publication : « 1 284 impressions · Voir les statistiques » ; rien
//     sous celle d'un autre compte, rien sous une carte d'exemple
//  ② la ligne ouvre la page de la publication (nombres du serveur) ; la flèche
//     la ferme, le retour du navigateur aussi
//  ③ une publication d'un AUTRE compte passée à l'écran part dans
//     `enregistrer_vues` ; la mienne et l'exemple, jamais ; la même carte ne
//     recompte pas dans la foulée
//  ④ toucher l'auteur d'une publication compte une visite du profil
//  ⑤ la migration absente (PGRST202) : plus aucune ligne, plus aucun envoi
//  ⑥ la coupure `passio_statistiques="0"` : ni ligne, ni appel
//  ⑦ un visiteur sans compte : ni ligne, ni appel
//  ⑧ mon profil : la carte « Statistiques », le tableau de bord, la période, une
//     publication, et le retour d'UN cran à la fois
//  ⑨ un libellé de passion hostile s'affiche comme du texte
//  ⑩ ce qu'un compte a vu ne part jamais sous le nom du compte suivant
//  ⑪ depuis une modale, la page s'ouvre DEVANT ; un changement d'écran la referme
//  ⑫ sous le seuil de 5 personnes : ni part d'abonnés, ni passions
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "11111111-1111-4111-8111-111111111111";
const LEA = "22222222-2222-4222-8222-222222222222";

const PUBLICATION = {
  post_id: "p_moi1", impressions: 1284, personnes: 742, commentaires: 18, partages: 7, visites_profil: 63,
  abonnes_gagnes: 9, personnes_recentes: 742, abonnes_touches: 215, aujourdhui: "2026-12-30", seuil_audience: 5,
  par_jour: [{ jour: "2026-12-28", impressions: 301 }, { jour: "2026-12-29", impressions: 197 }],
  passions: [{ id: "vtt", label: "VTT", emoji: "🚵", personnes: 312 }, { id: "x", label: "<img src=x onerror=window.__xss=1>", emoji: "", personnes: 96 }],
};
const CREATEUR = (jours) => ({
  jours, debut: jours === 7 ? "2026-12-24" : "2026-12-03", aujourdhui: "2026-12-30",
  impressions: jours === 7 ? 1970 : 5000, impressions_avant: 1589, personnes: 1084,
  abonnes: 87, abonnes_nouveaux: 12, abonnes_nouveaux_avant: 5, vues_profil: 143, vues_profil_avant: 96, visiteurs: 98,
  par_jour: [{ jour: "2026-12-29", impressions: 318 }, { jour: "2026-12-30", impressions: 240 }],
  publications: [{ post_id: "p_moi1", impressions: 1284, extrait: "Sortie VTT au Semnoz", cree_le: "2026-12-26T09:12:00", media: false }],
});

// Les quatre fonctions du serveur, servies par le banc : rien ne sort.
// `journal` reçoit chaque appel ; `absente` fait répondre « fonction inconnue ».
async function servirStatistiques(page, journal, opts = {}) {
  await page.route(/\/rest\/v1\/rpc\/(enregistrer_vues|impressions_de_mes_publications|statistiques_publication|statistiques_createur)(\?|$)/, async (route) => {
    const nom = new URL(route.request().url()).pathname.split("/").pop();
    let corps = {};
    try { corps = JSON.parse(route.request().postData() || "{}"); } catch (e) { corps = {}; }
    journal.push({ nom, corps });
    if (opts.absente) {
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "PGRST202", message: "Could not find the function public." + nom + " in the schema cache" }) });
    }
    let reponse = null;
    if (nom === "enregistrer_vues") reponse = (corps.p_impressions || []).length + (corps.p_visites || []).length + (corps.p_profils || []).length;
    if (nom === "impressions_de_mes_publications") reponse = (corps.p_post_ids || []).filter((id) => id === "p_moi1").map((id) => ({ post_id: id, impressions: 1284 }));
    if (nom === "statistiques_publication") reponse = PUBLICATION;
    if (nom === "statistiques_createur") reponse = CREATEUR(corps.p_jours);
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reponse) });
  });
}

// Un compte connecté, une publication à moi et une de Léa dans le fil, à côté des exemples.
async function installer(page, opts = {}) {
  // Le banc pose un identifiant de compte SANS session : la sonde du serveur affiche alors
  // « Session expirée » en haut de l'écran (z-index 9998), par-dessus la flèche de retour.
  // Ce bandeau n'est pas l'objet de cette suite.
  await page.addStyleTag({ content: "#serveurBanner{display:none!important}" });
  await page.evaluate(([moi, lea, compte]) => {
    if (compte) MY_UID = moi;
    const passion = state.user.profiles[0].passion;
    const t = Date.now();
    const socle = { passion, type: "text", mood: "all", likes: 0, comments: [], _source: "supabase", fromSupabase: true };
    state.supabasePosts = [
      Object.assign({}, socle, { id: "p_lea", authorId: lea, authorName: "Léa Vulliet", text: "Premier pain au levain réussi.", createdAt: t - 3600000 }),
      Object.assign({}, socle, { id: "p_moi1", authorId: moi, authorName: "Audit QA", text: "Sortie VTT au Semnoz dimanche matin.", createdAt: t - 7200000 }),
    ];
    PassioStatistiques._oublier();
    window._feedDomSig = null;
    goTo("feed");
    renderFeed();
  }, [MOI, LEA, opts.compte !== false]);
  await expect(page.locator('#feedList .post[data-postid="p_lea"]')).toHaveCount(1);
}
const carte = (page, id) => page.locator('#feedList .post[data-postid="' + id + '"]');
const appels = (journal, nom) => journal.filter((a) => a.nom === nom);
async function montrer(page, id) {
  await carte(page, id).evaluate((el) => {
    el.scrollIntoView({ block: "start" });
    document.getElementById("appMain").scrollTop -= 100;
  });
}

test.describe("Impressions et statistiques", () => {
  test("① sous ma publication : le nombre d'impressions et « Voir les statistiques », pour moi seul", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_moi1");

    const ligne = carte(page, "p_moi1").locator(".post-stats-ligne");
    await expect(ligne).toHaveCount(1);
    await expect(ligne.locator(".post-stats-compte-texte")).toHaveText("1\u00a0284 impressions");
    await expect(ligne.locator(".post-stats-voir")).toHaveText("Voir les statistiques");
    const hauteur = await ligne.evaluate((el) => el.getBoundingClientRect().height);
    expect(hauteur).toBeGreaterThanOrEqual(44);

    // La publication d'un autre compte et les cartes d'exemple n'ont pas de ligne.
    await expect(carte(page, "p_lea").locator(".post-stats-ligne")).toHaveCount(0);
    const exemples = await page.evaluate(() => Array.from(document.querySelectorAll("#feedList .post[data-postid]"))
      .filter((c) => (state.seed.posts || []).some((p) => p.id === c.getAttribute("data-postid")))
      .map((c) => c.querySelectorAll(".post-stats-ligne").length));
    expect(exemples.length).toBeGreaterThan(0);
    expect(exemples.every((n) => n === 0)).toBe(true);
    // Le serveur n'a reçu QUE mon identifiant : jamais celui de Léa, jamais un exemple.
    const demandes = appels(journal, "impressions_de_mes_publications").flatMap((a) => a.corps.p_post_ids);
    expect(demandes).toEqual(["p_moi1"]);
  });

  test("② la ligne ouvre la page de la publication ; la flèche et le retour la ferment", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_moi1");
    await carte(page, "p_moi1").locator(".post-stats-ligne").click();

    const feuille = page.locator("#statsPage");
    await expect(feuille).toBeVisible();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques de la publication");
    await expect(feuille.locator(".stats-apercu-texte")).toHaveText("Sortie VTT au Semnoz dimanche matin.");
    const tuiles = feuille.locator(".stats-duo .stats-tuile-valeur");
    await expect(tuiles.nth(0)).toHaveText("1\u00a0284");
    await expect(tuiles.nth(1)).toHaveText("742");
    await expect(feuille.locator(".stats-rangee", { hasText: "Visites de ton profil" }).locator(".stats-rangee-valeur")).toHaveText("63");
    await expect(feuille.locator(".stats-rangee", { hasText: "Abonnés gagnés" }).locator(".stats-rangee-valeur")).toHaveText("9");
    await expect(feuille.locator(".stats-rangee", { hasText: "Commentaires" }).locator(".stats-rangee-valeur")).toHaveText("18");
    await expect(feuille.locator(".stats-rangee", { hasText: "Partages" }).locator(".stats-rangee-valeur")).toHaveText("7");
    await expect(feuille.locator(".stats-partage")).toHaveText("Abonnés 29 %Non-abonnés 71 %");
    // Le graphique : une barre par jour, lisible au toucher, et dit en toutes lettres.
    await expect(feuille.locator(".stats-barres")).toHaveAttribute("aria-label", /Impressions par jour : 498 sur \d+ jours, au plus 301 le 28 déc\./);
    await feuille.locator(".stats-barre:not(.vide)").first().dispatchEvent("pointerdown");
    await expect(feuille.locator(".stats-graphe-lecture")).toHaveText("28 déc. · 301 impressions");
    expect(appels(journal, "statistiques_publication").map((a) => a.corps.p_post_id)).toEqual(["p_moi1"]);
    // Rien par-dessous n'est atteignable : la page couvre l'écran.
    const dessus = await page.evaluate(() => { const e = document.elementFromPoint(195, 400); return !!e && !!e.closest("#statsPage"); });
    expect(dessus).toBe(true);

    await feuille.locator("#statsRetour").click();
    await expect(feuille).toBeHidden();
    await expect(page.locator("#screen-feed")).toHaveClass(/active/);
    // La flèche REND l'entrée d'historique posée à l'ouverture : on est revenu sur celle du fil,
    // sans entrée morte qui avalerait le prochain retour.
    await expect.poll(() => page.evaluate(() => _navOverlayDepth + "/" + ((history.state || {}).screen || "?"))).toBe("0/feed");

    // Rouverte, puis fermée par le retour du navigateur : on reste sur le fil.
    await carte(page, "p_moi1").locator(".post-stats-ligne").click();
    await expect(feuille).toBeVisible();
    await page.goBack();
    await expect(feuille).toBeHidden();
    await expect(page.locator("#screen-feed")).toHaveClass(/active/);
  });

  test("③ une publication d'un autre compte passée à l'écran est comptée ; la mienne et l'exemple, jamais", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_lea");
    await expect.poll(() => page.evaluate(() => PassioStatistiques._enAttente().impressions)).toContain("p_lea");
    await montrer(page, "p_moi1");
    await page.waitForTimeout(700);
    // Tout le fil défile : les exemples et ma publication passent à l'écran sans rien ajouter.
    await page.evaluate(() => { document.getElementById("appMain").scrollTop = 0; });
    await page.waitForTimeout(500);
    await page.evaluate(() => PassioStatistiques._envoyer());
    await expect.poll(() => appels(journal, "enregistrer_vues").length).toBe(1);
    expect(appels(journal, "enregistrer_vues")[0].corps).toEqual({ p_impressions: ["p_lea"], p_visites: [], p_profils: [] });

    // La même carte, revue dans la foulée : elle ne recompte pas.
    await montrer(page, "p_moi1");
    await montrer(page, "p_lea");
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => PassioStatistiques._enAttente().impressions)).toEqual([]);
  });

  test("④ aller d'une publication au profil de son auteur compte une visite", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_lea");
    await carte(page, "p_lea").locator('.post-author[data-carte-clic="auteur"]').click();
    expect(await page.evaluate(() => PassioStatistiques._enAttente().visites)).toEqual(["p_lea"]);
    // Toucher MON nom sur ma publication ne compte rien.
    await page.evaluate(() => { try { closeModal(); } catch (e) {} goTo("feed"); });
    await carte(page, "p_moi1").locator('.post-author[data-carte-clic="auteur"]').dispatchEvent("click");
    expect(await page.evaluate(() => PassioStatistiques._enAttente().visites)).toEqual(["p_lea"]);
  });

  test("⑤ sans la migration : la ligne disparaît et plus rien ne part", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal, { absente: true });
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_moi1");
    await expect.poll(() => appels(journal, "impressions_de_mes_publications").length).toBe(1);
    await expect(page.locator(".post-stats-ligne")).toHaveCount(0);
    const avant = journal.length;
    await montrer(page, "p_lea");
    await page.waitForTimeout(700);
    await page.evaluate(() => { window._feedDomSig = null; renderFeed(); PassioStatistiques._envoyer(); });
    await page.waitForTimeout(400);
    expect(journal.length).toBe(avant);
    await expect(page.locator(".post-stats-ligne")).toHaveCount(0);
    await expect(carte(page, "p_moi1").locator(".post-actions")).toHaveCount(1);
  });

  test("⑥ coupure : ni ligne, ni appel", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await page.addInitScript(() => { try { localStorage.setItem("passio_statistiques", "0"); } catch (e) {} });
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_lea");
    await page.waitForTimeout(700);
    await page.evaluate(() => PassioStatistiques._envoyer());
    await page.waitForTimeout(300);
    expect(journal).toEqual([]);
    await expect(page.locator(".post-stats-ligne")).toHaveCount(0);
    await expect(carte(page, "p_lea").locator(".post-actions")).toHaveCount(1);
  });

  test("⑦ un visiteur sans compte ne compte pas et ne voit aucune ligne", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page, { compte: false });
    await montrer(page, "p_lea");
    await page.waitForTimeout(700);
    await page.evaluate(() => PassioStatistiques._envoyer());
    await page.waitForTimeout(300);
    expect(journal).toEqual([]);
    await expect(page.locator(".post-stats-ligne")).toHaveCount(0);
    expect(await page.evaluate(() => PassioStatistiques._enAttente().impressions)).toEqual([]);
  });

  test("⑧ mon profil : la carte, le tableau de bord, la période, une publication, un cran de retour à la fois", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await page.evaluate(() => goTo("profiles"));

    const carteProfil = page.locator("#profilStatistiques");
    await expect(carteProfil).toBeVisible();
    await expect(carteProfil.locator(".profil-stats-prive")).toHaveText("🔒 Visible uniquement par toi");
    await expect(carteProfil.locator(".profil-stats-valeur")).toHaveText(["1\u00a0970", "87", "143"]);
    // Juste sous l'en-tête du profil.
    expect(await page.evaluate(() => document.getElementById("mainProfileCard").nextElementSibling.id)).toBe("profilStatistiques");

    await page.evaluate(() => { try { fermerHint(); } catch (e) {} });
    await carteProfil.locator(".profil-stats-voir").click();
    const feuille = page.locator("#statsPage");
    await expect(feuille).toBeVisible();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques");
    await expect(feuille.locator(".stats-hero-valeur")).toHaveText("1\u00a0970");
    await expect(feuille.locator(".stats-tendance")).toHaveText("▲ 24 % par rapport aux 7 jours précédents");
    await expect(feuille.locator(".stats-periode.active")).toHaveText("7 jours");

    await feuille.locator(".stats-periode", { hasText: "28 jours" }).click();
    await expect(feuille.locator(".stats-hero-valeur")).toHaveText("5\u00a0000");
    await expect(feuille.locator(".stats-periode.active")).toHaveText("28 jours");
    expect(appels(journal, "statistiques_createur").map((a) => a.corps.p_jours)).toEqual([7, 7, 28]);

    // Une publication du classement → sa page ; le retour ramène au tableau, puis au profil.
    await feuille.locator(".stats-publication").first().click();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques de la publication");
    await expect(feuille.locator(".stats-duo .stats-tuile-valeur").first()).toHaveText("1\u00a0284");
    await page.goBack();
    await expect(feuille).toBeVisible();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques");
    await expect(feuille.locator(".stats-periode.active")).toHaveText("28 jours");
    await page.goBack();
    await expect(feuille).toBeHidden();
    await expect(page.locator("#screen-profiles")).toHaveClass(/active/);

    // Les deux crans à la flèche : chaque fermeture rend son entrée, il n'en reste aucune.
    await carteProfil.locator(".profil-stats-voir").click();
    await feuille.locator(".stats-publication").first().click();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques de la publication");
    await feuille.locator("#statsRetour").click();
    await expect(feuille.locator("#statsTitre")).toHaveText("Statistiques");
    await feuille.locator("#statsRetour").click();
    await expect(feuille).toBeHidden();
    await expect.poll(() => page.evaluate(() => _navOverlayDepth + "/" + ((history.state || {}).screen || "?"))).toBe("0/profiles");
  });

  test("⑩ ce qu'un compte a vu ne part jamais sous le nom du suivant", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await montrer(page, "p_lea");
    await expect.poll(() => page.evaluate(() => PassioStatistiques._enAttente().impressions)).toContain("p_lea");
    // Un autre compte prend la session avant l'envoi : la file est jetée.
    await page.evaluate(() => { MY_UID = "33333333-3333-4333-8333-333333333333"; PassioStatistiques._envoyer(); });
    await page.waitForTimeout(300);
    expect(appels(journal, "enregistrer_vues")).toEqual([]);
    expect(await page.evaluate(() => PassioStatistiques._enAttente().impressions)).toEqual([]);
  });

  test("⑪ depuis une modale, la page s'ouvre DEVANT ; un changement d'écran la referme", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    // Une de mes cartes peinte dans une modale, comme sur ma Page pro.
    await page.evaluate(() => {
      openModal('<div id="__boite">' + renderPostHTML(findPostAnywhere("p_moi1")) + "</div>", "essai");
      _lierCartesFil(document.getElementById("__boite"));
    });
    const ligne = page.locator("#__boite .post-stats-ligne");
    await expect(ligne).toHaveCount(1);
    await ligne.click();
    await expect(page.locator("#statsPage")).toBeVisible();
    await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
    const dessus = await page.evaluate(() => { const e = document.elementFromPoint(195, 300); return !!e && !!e.closest("#statsPage"); });
    expect(dessus).toBe(true);
    // Une navigation (onglet, notification, lien profond) ne laisse pas la page par-dessus l'écran suivant.
    await page.evaluate(() => goTo("messages"));
    await expect(page.locator("#statsPage")).toBeHidden();
    await expect(page.locator("#screen-messages")).toHaveClass(/active/);
    expect(await page.evaluate(() => PassioStatistiques.pageOuverte())).toBe(false);
  });

  test("⑫ sous le seuil, ni part d'abonnés ni passions : le serveur n'en rend pas, la page le dit", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    // Posée APRÈS : Playwright évalue les routes de la dernière à la première.
    await page.route(/\/rest\/v1\/rpc\/statistiques_publication(\?|$)/, (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(Object.assign({}, PUBLICATION, { impressions: 3, personnes: 1, personnes_recentes: 1, abonnes_touches: null, passions: null })),
    }));
    await bootOnboarded(page);
    await installer(page);
    await page.evaluate(() => PassioStatistiques.ouvrirPublication("p_moi1"));
    const feuille = page.locator("#statsPage");
    await expect(feuille.locator(".stats-duo .stats-tuile-valeur").first()).toHaveText("3");
    await expect(feuille.locator(".stats-partage")).toHaveCount(0);
    await expect(feuille.locator(".stats-passions")).toHaveCount(0);
    await expect(feuille.locator(".stats-section", { hasText: "Qui a vu ta publication" }).locator(".stats-section-sous"))
      .toHaveText("La part d'abonnés et les passions des personnes touchées s'affichent à partir de 5 personnes.");
  });

  test("⑨ un libellé de passion hostile s'affiche comme du texte", async ({ page }) => {
    const journal = [];
    await servirStatistiques(page, journal);
    await bootOnboarded(page);
    await installer(page);
    await page.evaluate(() => PassioStatistiques.ouvrirPublication("p_moi1"));
    const noms = page.locator("#statsPage .stats-passion-nom");
    await expect(noms).toHaveText(["🚵 VTT", "<img src=x onerror=window.__xss=1>"]);
    await expect(page.locator("#statsPage .stats-passions img")).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});
