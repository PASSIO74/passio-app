// Commandes du profil, du Studio et d'Explorer sous script-src-attr 'none'.
// Tout est fictif. Aucun accès à un compte, au microphone ni à un service.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ serviceWorkers: "block" });
const ID = "essai'\"<&>";
const NOM = "Lou d'été \"A\" & B";

test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", (route) =>
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(route.request().url()).hostname)
      ? route.fallback() : route.abort());
  await page.context().routeWebSocket("**/*", (ws) => ws.close());
  await page.addInitScript(() => localStorage.setItem("flat_passions_v1", "0"));
  await bootOnboarded(page);
  await page.evaluate(() => {
    const meta = document.createElement("meta");
    meta.httpEquiv = "Content-Security-Policy";
    meta.content = "script-src-attr 'none'";
    document.head.append(meta);
    window.supaLoadPosts = async () => [];
    window.__actions = [];
    window.__noter = (nom) => (...args) => window.__actions.push([nom, ...args]);
  });
});

const actions = page => page.evaluate(() => window.__actions.splice(0));
async function sansScript(racine) {
  const contenu = await racine.evaluate(el => [el, ...el.querySelectorAll("*")]
    .flatMap(n => n.getAttributeNames()).filter(a => /^on/i.test(a) || a === "data-rech-lien"));
  expect(contenu).toEqual([]);
}

test("abonnements : clavier, retour et réponse tardive restent attachés à leur fenêtre", async ({ page }) => {
  await page.evaluate(id => {
    state.user.following = [id];
    window.openUserProfile = window.__noter("profil");
    openFollowingList();
    openFollowingList();
  }, ID);
  const boite = page.locator("#modalContent");
  await sansScript(boite);
  await boite.locator(".personne-ligne").press("Space");
  expect(await actions(page)).toEqual([["profil", ID, "liste-abonnements"]]);
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/\bactive\b/);

  await page.evaluate(id => {
    // Réponse différée d'une liste fictive. Aucune requête au serveur.
    window.seulementAbonnementsAcceptes = () => ({
      limit: async () => ({ data: [{ follower_id: id }] }),
    });
    const rendre = window._rangeesPersonnes;
    window._rangeesPersonnes = async (...args) => {
      await new Promise(resolve => { window.__finLecture = resolve; });
      return rendre(...args);
    };
    window.__lecture = openFollowersList("tiers");
  }, ID);
  await page.waitForFunction(() => !!window.__finLecture);
  await page.evaluate(async () => {
    state.user.following = ["nouvelle"];
    openFollowingList();
    window.__finLecture();
    await window.__lecture;
  });
  await boite.locator(".personne-ligne").click();
  expect(await actions(page)).toEqual([["profil", "nouvelle", "liste-abonnements"]]);
  await page.evaluate(id => {
    window._visited = { authorId: id, locked: true };
    return openFollowersList(id);
  }, ID);
  await expect(boite).toContainText("Ce compte est privé");
  await expect(boite.locator(".personne-ligne")).toHaveCount(0);
  await sansScript(boite);
  await boite.locator(".personnes-retour-profil").click();
  expect(await actions(page)).toEqual([["profil", ID]]);
});

test("profil : activité, image absente, bobine et création après plusieurs rendus", async ({ page }) => {
  await page.evaluate(id => {
    window.openEventDetails = window.__noter("activité");
    window.openReelById = window.__noter("bobine");
    window._myProfileEvents = () => [{ id, title: "Sortie fictive", date: Date.now(), coverUrl: "https://image.test/absente.png" }];
    window._supaReal = false;
    return relirePriveesProfil();
  }, ID);
  const event = page.locator("#profileEvents [data-profile-event]");
  await sansScript(event);
  await expect(event).toHaveAttribute("data-profile-event", ID);
  await expect(event).toHaveAttribute("role", "button");
  const img = event.locator("img");
  await img.dispatchEvent("error");
  expect(await img.evaluate(n => n.style.display)).toBe("none");
  await event.evaluate(n => { n.setAttribute("data-profile-event", "autre"); n.click(); });
  expect(await actions(page)).toEqual([["activité", ID]]);

  await page.evaluate(id => {
    window.passionsUnifieesActives = () => false;
    window.profilesFilterSelection = new Set();
    window.profileTabSelection = new Set(["bobines"]);
    window.mesPublicationsConnues = () => [{ id, type: "video", isReel: true }];
    renderProfileContent();
    renderProfileContent();
  }, ID);
  const posts = page.locator("#myPosts");
  await sansScript(posts);
  await posts.locator('[role="button"]').evaluate(n => n.click());
  expect(await actions(page)).toEqual([["bobine", ID]]);
  await page.evaluate(() => {
    window.goTo = window.__noter("aller");
    window.mesPublicationsConnues = () => [];
    renderProfileContent();
  });
  await sansScript(posts);
  await posts.locator(".empty button").evaluate(n => n.click());
  expect(await actions(page)).toEqual([["aller", "studio"]]);
});

test("édition : couverture, identité, confidentialité, réseau et commandes du formulaire", async ({ page }) => {
  await page.evaluate(() => {
    window._compteAuthReel = () => true;
    window.supaHydraterConfidentialite = async () => null;
    window.afficherIdentifiantPersonnel = () => {};
    state.user.general = { username: "Lou Essai", rsLinks: [] };
    window.editCoverFromModal = window.__noter("couverture");
    window.ouvrirVraiNom = window.__noter("nom");
    window.saveMainProfile = window.__noter("sauver");
    window.openConfigurator = window.__noter("affichage");
    openEditMainProfile();
    openEditMainProfile();
  });
  const boite = page.locator("#modalContent");
  await sansScript(boite);
  await boite.getByRole("button", { name: "Changer", exact: true }).click();
  await boite.getByRole("button", { name: "Corriger mon prénom ou mon nom" }).click();
  await boite.locator("#editIsPrivate").check();
  expect(await page.evaluate(() => window._privacyTouched)).toBe(true);
  await expect(boite.locator(".rs-ligne[hidden]")).toHaveCount(8);
  await boite.locator(".rs-ajouter").click();
  await expect(boite.locator(".rs-ligne[hidden], .rs-ajouter")).toHaveCount(0);
  await boite.getByRole("button", { name: "Sauvegarder" }).click();
  await boite.getByRole("button", { name: "Affichage" }).click();
  await expect.poll(() => page.evaluate(() => window.__actions)).toEqual([
    ["couverture"], ["nom", false], ["sauver"], ["affichage"],
  ]);
  await page.evaluate(() => openEditMainProfile());
  await boite.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/\bactive\b/);
});

test("passions : échange, gestion et sélection au clavier dans le catalogue historique", async ({ page }) => {
  await page.evaluate(id => {
    state.user.profiles = [
      { id, passion: "musique", name: "Musique" },
      { id: "archive", passion: "yoga", name: "Yoga", archived: true },
    ];
    window.echangerPassion = window.__noter("échanger");
    window.ouvrirGestionPassions = window.__noter("gérer");
    window.changementsPassionRestants = () => 1;
    window.quotaChangementsAtteint = () => false;
    openPassionPaywall({ restaurer: "archive" });
  }, ID);
  const boite = page.locator("#modalContent");
  await sansScript(boite);
  await boite.locator(".v8-switch-go").click();
  await boite.locator('[data-tel="passion_paywall_gerer"]').click();
  await boite.locator('[data-tel="passion_paywall_compris"]').click();
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/\bactive\b/);
  expect(await actions(page)).toEqual([["échanger", "archive", ID], ["gérer"]]);
  await page.evaluate(id => {
    window.passionsPubliables = () => [{ id, label: "Fictive", emoji: "☀️" }];
    window.confirmCreateProfile = window.__noter("confirmer");
    openCreateProfile();
    openCreateProfile();
  }, ID);
  await sansScript(boite);
  const tuile = boite.locator("#newProfileGrid .passion-tile");
  await tuile.press("Enter");
  await expect(tuile).toHaveClass(/\bselected\b/);
  expect(await page.evaluate(() => window._newProfilePassion)).toBe(ID);
  await boite.locator("#confirmNewPassionBtn").click();
  expect(await actions(page)).toEqual([["confirmer"]]);
});

test("Studio : retirer les trois médias, reprendre ou effacer un brouillon et ouvrir le catalogue", async ({ page }) => {
  await page.evaluate(async () => {
    goTo("studio");
    photoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    videoDataUrl = "data:video/mp4;base64,AAAA";
    renderPhotoPreview();
    renderPhotoPreview();
    renderVideoPreview();
    renderVideoPreview();

    // Le navigateur ne demande jamais de périphérique. L'enregistreur ne
    // produit qu'un petit bloc de texte, lu par le vrai FileReader.
    window.requireAuthentication = () => true;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async () => ({ getTracks: () => [] }),
    } });
    window.MediaRecorder = class {
      static isTypeSupported() { return true; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: new Blob(["fictif"], { type: "audio/webm" }) });
        this.onstop();
      }
    };
    await toggleRecording();
    await toggleRecording();
  });
  const commandes = ["#photoPreviewBox", "#videoPreviewBox", "#recPlayback"];
  for (const id of commandes) {
    const racine = page.locator(id);
    await expect(racine.locator("button")).toHaveCount(1);
    await sansScript(racine);
    await racine.locator("button").evaluate(b => b.click());
    await expect(racine).toBeEmpty();
  }
  expect(await page.evaluate(() => [photoDataUrl, videoDataUrl, audioDataUrl])).toEqual([null, null, null]);

  await page.evaluate(() => {
    window.lireBrouillonStudio = () => ({ text: "Essai" });
    window.reprendreBrouillonStudio = window.__noter("reprendre");
    window.effacerBrouillonStudio = window.__noter("effacer");
    proposerBrouillonStudio();
    proposerBrouillonStudio();
  });
  const brouillon = page.locator("#studioBrouillon");
  await sansScript(brouillon);
  await brouillon.getByRole("button", { name: "Reprendre" }).click();
  await brouillon.getByRole("button", { name: "Effacer" }).click();
  expect(await actions(page)).toEqual([["reprendre"], ["effacer"]]);

  await page.evaluate(() => {
    window.passionsUnifieesActives = () => false;
    state.user.profiles = [{ id: "local", passion: "perso_fictive" }];
    window.estPassionCanonique = () => false;
    window.ouvrirRecherchePassionStudio = window.__noter("catalogue");
    renderStudio();
    renderStudio();
  });
  const lien = page.locator("#studioPassionNote a");
  await sansScript(lien);
  const ancre = await page.evaluate(() => location.hash);
  await lien.evaluate(a => a.click());
  expect(await actions(page)).toEqual([["catalogue"]]);
  expect(await page.evaluate(() => location.hash)).toBe(ancre);
});

test("Explorer : tendances et grille repeintes, suivi distinct du profil et identifiants capturés", async ({ page }) => {
  await page.evaluate(({ id, nom }) => {
    window.openUserProfile = window.__noter("profil");
    window.openPassionExplorer = window.__noter("passion");
    window.openCreateCustomPassionFromExplorer = window.__noter("nouvelle");
    window.toggleFollowUser = window.__noter("suivre");
    window.passionsPersoSuspendues = () => false;
    window.passionsAvecPublications = () => [{ id, label: nom, emoji: "🌊", count: 2 }];
    window.PassioPassions = null;
    state.user.customPassions = [{ id, label: nom, custom: true }];
    state.seed.users = [{ id: "exemple", name: "Compte exemple", passion: "musique" }];
    goTo("explore");
    // Les exemples restent désactivés. Le résultat asynchrone reçoit une
    // ligne distincte du faux catalogue, avec un identifiant ponctué.
    const from = supa.from;
    supa.from = function (table) {
      if (table !== "profiles") return from.apply(this, arguments);
      const q = { select: () => q, not: () => q, limit: async () => ({
        data: [{ id, username: nom, passion_id: "musique" }],
      }) };
      return q;
    };
    try { renderExplorer(); renderExplorer(); }
    finally { supa.from = from; }
  }, { id: ID, nom: NOM });
  const tendances = page.locator("#trendingGrid");
  const grille = page.locator("#allPassions");
  const auteurs = page.locator("#suggestedCreators");
  for (const racine of [tendances, grille, auteurs]) await sansScript(racine);
  await tendances.locator(".trending-name").evaluate(n => n.click());
  await grille.locator(".passion-custom .passion-tile-label").evaluate(n => n.click());
  await grille.locator(".passion-tile-create").evaluate(n => n.click());
  const personne = auteurs.locator(".list-row").filter({ hasText: NOM });
  await expect(personne).toHaveAttribute("tabindex", "0");
  await expect(auteurs.locator(".list-row").filter({ hasText: "Compte exemple" }).locator("button")).toBeDisabled();
  await expect(personne.locator("[data-follow-uid]")).toBeEnabled();
  await personne.locator("[data-follow-uid]").evaluate(b => {
    b.setAttribute("data-follow-uid", "autre");
    b.click();
  });
  await personne.locator(".list-row-title").evaluate(n => n.click());
  expect(await actions(page)).toEqual([
    ["passion", ID], ["passion", ID], ["nouvelle"], ["suivre", ID, NOM], ["profil", ID],
  ]);

  const premier = await page.evaluate(() => {
    window.passionsAvecPublications = () => [];
    state.userPosts = [{ id: "post", passion: "musique" }];
    state.supabasePosts = [];
    renderExplorer();
    return document.querySelector("#trendingGrid .trending-name").textContent;
  });
  expect(premier).toBe(await page.evaluate(() => passionById("musique").label));
  await sansScript(tendances);
  await tendances.locator(".trending-tile").first().evaluate(n => n.click());
  expect(await actions(page)).toEqual([["passion", "musique"]]);
});

test("assistant local : les cinq cartes restent actives après changement de question", async ({ page }) => {
  await page.evaluate(({ id, nom }) => {
    if (!document.getElementById("aiResultContent")) {
      const resultats = document.createElement("div");
      resultats.id = "aiResultContent";
      document.body.append(resultats);
    }
    window._aiAskRemote = async () => null;
    window.openUserProfile = window.__noter("profil");
    window.openPassionExplorer = window.__noter("passion");
    window.navigateTo = window.__noter("navigation");
    state.seed.users = [{ id, name: nom, passion: "musique" }];
    state.seed.events = [{ id: "e", title: "Concert fictif", city: "Nantes", passion: "musique" }];
    window.PassioPassions = { actif: () => true, chercherAsync: async () => [{ id, label: nom, emoji: "🎵" }] };
  }, { id: ID, nom: NOM });
  const racine = page.locator("#aiResultContent");
  for (const [question, nombre] of [["events", 1], ["créateurs", 1], ["conseils musique", 2], ["zzxfictif", 1]]) {
    await page.evaluate(q => sendAIQuery(q), question);
    const cartes = racine.locator(".ai-card");
    await expect(cartes).toHaveCount(nombre);
    await sansScript(racine);
    for (const carte of await cartes.all()) {
      await expect(carte).toHaveAttribute("role", "button");
      await expect(carte).toHaveAttribute("tabindex", "0");
      await carte.locator(".ai-card-title").evaluate(t => t.click());
    }
  }
  expect(await actions(page)).toEqual([
    ["navigation", "irl"], ["profil", ID], ["profil", ID], ["navigation", "irl"], ["passion", ID],
  ]);
});
