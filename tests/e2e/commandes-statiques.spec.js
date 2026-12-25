// Commandes du HTML initial. Contrat explicite pour les boutons conditionnels
// puis vraies activations des commandes visibles. Ni caméra ni envoi réel.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  // Les routes de page d'app-helper répondent au projet de démonstration.
  // Une éventuelle requête non couverte ne sort jamais du serveur local.
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
});

// Identifiant, fonction et arguments attendus. $event et $bouton désignent
// l'événement réellement émis et le bouton sur lequel il est émis.
const COMMANDES = [
  // Éditeur
  ["meImporterAccueilBtn", "mePickMedia"],
  ["meBoomBtn", "meBasculerBoomerang"],
  ["meDureeBtn", "meChangerDuree"],
  ["mePrisesBtn", "meBasculerPrises"],
  ["meEffetsBtn", "meBasculerEffets"],
  ["meMainsBtn", "meBasculerMainsLibres"],
  ["meMinuteurBtn", "meChangerMinuteur"],
  ["meBrouillonsBtn", "meOuvrirBrouillons"],
  ["meRailPlier", "meBasculerRail"],
  ["meGalleryThumb", "mePickMedia"],
  ["mePrisesRecommencerBtn", "mePrisesRecommencer"],
  ["mePrisesTerminerBtn", "mePrisesTerminer"],
  ["meFlipBtn", "meFlipCamera"],
  ["meChoixPostBtn", "meChoisirMode", "post"],
  ["meChoixStoryBtn", "meChoisirMode", "story"],
  ["meChoixBobineBtn", "meChoisirMode", "bobine"],
  ["meChoixLiveBtn", "meChoisirMode", "live"],
  ["meFondBtn", "meChangerFond"],
  ["meAjouterTexteBtn", "meAddText"],
  ["meChoixStickersBtn", "meOuvrirStickers"],
  ["meChoixFiltresBtn", "meBasculerFiltres"],
  ["meOutilDessinBtn", "meOuvrirDessin"],
  ["meMontageBtn", "meOuvrirMontage"],
  ["meImporterOutilBtn", "mePickMedia"],
  ["mePublishBtn", "mePublish"],
  ["meMediaInput", "meOnMedia", "$event"],
  ["meTeFond", "meChangerFond"],
  ["meTeStyle", "meTeBasculerStyle"],
  ["meTeAlign", "meTeBasculerAlign"],
  ["meTeOk", "meFermerEditeurTexte", true],
  ["meDsAnnulerBtn", "meDessinAnnuler"],
  ["meDsEpaisseurBtn", "meDessinEpaisseur"],
  ["meDsGommeBtn", "meDessinGomme"],
  ["meDsEffacerBtn", "meDessinToutEffacer"],
  ["meDessinOk", "meFermerDessin"],
  ["meMtAnnuler", "meFermerMontage", false],
  ["meMtSon", "meMontageBasculerSon"],
  ["meMtOk", "meFermerMontage", true],
  // Réglages
  ["settingsFermerBtn", "fermerParametres"],
  ["settingsInstaller", "PassioInstaller.installer"],
  ["settingsProfilsBtn", "goTo", "profiles"],
  ["settingsModifierProfilBtn", "openEditMainProfile"],
  ["settingsChangePassword", "openChangePassword"],
  ["settingsLierApple", "lierCompteApple"],
  ["settingsAuthSwitch", "openAccountSwitch"],
  ["settingsDeleteAccount", "openDeleteAccountConfirm"],
  ["settingsLangue", "ouvrirChoixLangue"],
  ["settingsApparenceBtn", "openConfigurator"],
  ["settingsNotificationsBtn", "openNotifSettings"],
  ["settingsPriveBtn", "openPrivacySettings"],
  ["settingsBlocagesBtn", "openBlockedList"],
  ["settingsContenusBtn", "openContentSettings"],
  ["settingsPersonnalisationBtn", "PassioFirstRun.ouvrirPersonnalisation", "options"],
  ["frReperesBtn", "PassioFirstRun.relancerTour"],
  ["settingsAideBtn", "feedbackModal"],
  ["settingsLimitesBtn", "openLimitesPilote"],
  ["settingsConfidentialiteBtn", "openPrivacyPolicy"],
  ["settingsConditionsBtn", "openTermsOfService"],
  ["settingsMentionsBtn", "openLegalNotice"],
  ["settingsAProposBtn", "openAbout"],
  ["settingsPartagerBtn", "shareBeta"],
  ["settingsPresentationBtn", "showPitchLanding"],
  ["settingsVisiteBtn", "startTour"],
  ["settingsPassionsIllimitees", "basculerPassionsIllimitees"],
  ["settingsLogout", "openLogoutConfirm"],
  // Rencontres
  ["irlProposerBtn", "openCreateEvent"],
  ["irlToolsBtn", "ContextualTools.open", "irl", "$bouton"],
  ["irlCollerInvitation", "collerInvitation"],
  ["irlMapCollapseBtn", "toggleIrlMapPeek"],
  ["irlMapExpandBtn", "toggleIrlMapFullscreen"],
  ["irlFtabDate", "setIrlFilterTab", "date"],
  ["irlFtabDist", "setIrlFilterTab", "distance"],
  ["irlFtabTime", "setIrlFilterTab", "time"],
  ["irlCalPrev", "irlCalNavMonth", -1],
  ["irlCalSuivantBtn", "irlCalNavMonth", 1],
  ["irlDateClearBtn", "clearIrlDateFilter"],
  ["irlDistanceRange", "setIrlDistanceFromRange", "4"],
  ["irlDistClearBtn", "clearIrlDistanceFilter"],
  ["irlMatinBtn", "irlSetQuick", 6, 12],
  ["irlApresMidiBtn", "irlSetQuick", 12, 18],
  ["irlSoirBtn", "irlSetQuick", 18, 23],
  ["irlHeureLibreBtn", "clearIrlTimeFilter"],
  ["irlStartHour", "irlUpdateTime"],
  ["irlEndHour", "irlUpdateTime"],
  ["irlTimeClearBtn", "clearIrlTimeFilter"],
  ["irlFiltersResetBtn", "clearAllIrlFilters"],
  ["irlFiltersDoneBtn", "closeIrlFiltersPanel"],
  ["irlCitySearch", "filterIrlByCity"],
  // Bobines
  ["reelsFermerBtn", "closeReels"],
  ["reelFermerCommentairesBtn", "closeReelComments"],
  ["reelCommentInput", "autoResizeReelCommentInput"],
  ["reelEnvoyerCommentaireBtn", "submitReelComment"],
  ["reelsPrevBtn", "prevReel"],
  ["reelsNextBtn", "nextReel"],
  ["reelsQuitterPauseBtn", "closeReels"],
  ["reelsReprendreBtn", "resumeReels"],
];

test("les 96 commandes fixes sans attribut appellent une seule fois la bonne action", async ({ page }) => {
  // La capture de la vue Filtre est éprouvée séparément ci-dessous.
  await page.addInitScript(() => localStorage.setItem("passio_ui_4a5", "0"));
  await bootOnboarded(page);
  expect(new Set(COMMANDES.map(([id]) => id)).size).toBe(96);
  const erreurs = await page.evaluate(commandes => {
    const erreurs = [];
    const changements = new Set(["meMediaInput", "irlStartHour", "irlEndHour"]);
    const saisies = new Set(["irlCitySearch", "irlDistanceRange", "reelCommentInput"]);
    const sansFermeture = new Set(["settingsFermerBtn", "settingsPresentationBtn", "settingsVisiteBtn", "settingsPassionsIllimitees"]);
    let appels, evenement, bouton;
    // Doubles locaux, y compris pour publier, installer ou ouvrir un compte.
    // PassioInstaller est gelé, donc remplacer la façade et non ses méthodes.
    for (const nom of ["PassioInstaller", "PassioFirstRun", "ContextualTools"]) {
      window[nom] = { ...window[nom] };
    }
    const noms = new Set(commandes.map(([, nom]) => nom));
    noms.add("toggleDevPanel");
    for (const nom of noms) {
      const [racine, cle] = nom.split(".");
      const objet = cle ? window[racine] : window;
      const methode = cle || racine;
      if (typeof objet[methode] !== "function") throw new Error("Action absente " + nom);
      objet[methode] = (...args) => {
        const valeurs = args.map(a => a === evenement ? "$event" : a === bouton ? "$bouton" :
          a && typeof a === "object" ? "objet inattendu" : a);
        appels.push([nom, ...valeurs]);
        if (bouton.closest("#devPanel") && !["settingsFermerBtn", "settingsLogout"].includes(bouton.id)
          && !evenement.cancelBubble) erreurs.push(bouton.id + " : propagation non arrêtée avant " + nom);
      };
    }
    for (const [id, nom, ...args] of commandes) {
      const liste = document.querySelectorAll("#" + id);
      if (liste.length !== 1) { erreurs.push([id, "nombre de cibles", liste.length]); continue; }
      bouton = liste[0];
      const type = changements.has(id) ? "change" : saisies.has(id) ? "input" : "click";
      if (bouton.getAttributeNames().some(a => /^on/i.test(a))) erreurs.push([id, "attribut restant"]);
      if (type === "click" && bouton.localName !== "button") erreurs.push([id, "bouton natif perdu"]);
      if (id === "irlDistanceRange") bouton.value = "4";
      const attendu = [[nom, ...args]];
      if (bouton.closest("#devPanel") && !sansFermeture.has(id)) attendu.unshift(["toggleDevPanel"]);
      // Les commandes cachées par l'état de démonstration restent testables.
      for (let tour = 1; tour <= 2; tour++) {
        appels = [];
        evenement = new Event(type, { bubbles: true, cancelable: true });
        bouton.dispatchEvent(evenement);
        if (JSON.stringify(appels) !== JSON.stringify(attendu)) erreurs.push({ id, tour, attendu, appels });
      }
    }
    return erreurs;
  }, COMMANDES);
  expect(erreurs).toEqual([]);
});

test("l’éditeur garde le geste galerie et le fichier choisi à la réouverture", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    window.requireAuthentication = () => true;
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("caméra fictive"));
    window.__galerie = { demandes: 0, fichiers: [] };
    const champ = document.getElementById("meMediaInput");
    champ.click = () => { window.__galerie.demandes++; };
    window.meOnMedia = e => {
      window.__galerie.fichiers.push([e.type, e.target === champ, e.target.files[0].name]);
    };
  });
  const noms = [];
  for (const clavier of [false, true]) {
    await page.evaluate(() => meOpen("story"));
    await expect(page.locator("#mediaEditor")).toHaveClass(/\bme-no-cam\b/);
    const ouvrir = page.locator("#meGalleryThumb");
    if (clavier) await ouvrir.press("Enter");
    else await ouvrir.click();
    const name = clavier ? "deux.png" : "une.png";
    await page.locator("#meMediaInput").setInputFiles({ name, mimeType: "image/png", buffer: Buffer.from("fictif") });
    noms.push(["change", true, name]);
    expect(await page.evaluate(() => window.__galerie)).toEqual({ demandes: noms.length, fichiers: noms });
    await page.evaluate(() => meClose());
    await expect(page.locator("#mediaEditor")).not.toHaveClass(/\bopen\b/);
  }
});

test("réglages et bobines ferment au clic puis au clavier après réouverture", async ({ page }) => {
  await bootOnboarded(page);
  for (const clavier of [false, true]) {
    await page.evaluate(() => toggleDevPanel());
    await expect(page.locator("#devPanel")).toHaveClass(/\bactive\b/);
    const fermer = page.locator("#settingsFermerBtn");
    if (clavier) await fermer.press("Enter");
    else await fermer.click();
    await expect(page.locator("#devPanel")).not.toHaveClass(/\bactive\b/);
    await page.evaluate(() => openReels());
    const lecteur = page.locator("#reelsViewer");
    await expect(lecteur).toHaveAttribute("aria-hidden", "false");
    const quitter = page.locator("#reelsFermerBtn");
    if (clavier) {
      // Le lecteur réserve Espace à la bobine suivante, même sur ce bouton.
      await page.evaluate(() => {
        window.__suivantes = 0;
        window.nextReel = () => { window.__suivantes++; };
      });
      await quitter.press("Space");
      expect(await page.evaluate(() => window.__suivantes)).toBe(1);
      await expect(lecteur).toHaveAttribute("aria-hidden", "false");
      await quitter.press("Enter");
    } else await quitter.click();
    await expect(lecteur).toHaveAttribute("aria-hidden", "true");
  }
});

test("Filtres garde la priorité à la vue active puis rend la main au dialogue sans recharger", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    goTo("irl");
    const ouvrir = ContextualTools.open;
    window.__dialogues = [];
    ContextualTools.open = function (ecran, bouton) {
      window.__dialogues.push([ecran, bouton === document.getElementById("irlToolsBtn")]);
      return ouvrir.apply(this, arguments);
    };
  });
  const bouton = page.locator("#irlToolsBtn");
  await bouton.click();
  await expect(page.locator("html")).toHaveAttribute("data-v4a5-vue", "filtres");
  expect(await page.evaluate(() => window.__dialogues)).toEqual([]);
  await page.evaluate(() => { window.PASSIO_UI_4A5 = false; PassioUIV4A5.apply(); });
  await expect(bouton).toHaveAttribute("aria-haspopup", "dialog");
  await bouton.press("Enter");
  await expect(page.locator("#ctxToolsRoot")).toBeVisible();
  expect(await page.evaluate(() => window.__dialogues)).toEqual([["irl", true]]);
});
