const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  // Une éventuelle requête non couverte ne sort jamais du serveur local.
  await page.context().route("**/*", route => {
    const h = new URL(route.request().url()).hostname;
    return ["localhost", "127.0.0.1", "[::1]"].includes(h) ? route.fallback() : route.abort();
  });
  await page.context().routeWebSocket("**/*", ws => ws.close());
});

// Chaque ligne décrit la commande, son événement et les appels attendus dans l’ordre.
// ELEMENT désigne la cible liée et EVENT l’événement d’origine.
const COMMANDES = [
  ["storyZonePrecedente","click",["storyTap","prev"]],
  ["storyZoneSuivante","click",["storyTap","next"]],
  ["authTabSignin","click",["switchAuthTab","signin"]],
  ["authTabSignup","click",["switchAuthTab","signup"]],
  ["authResendTopBtn","click",["onbResendConfirmation"]],
  ["authInstallTopBtn","click",["installerDepuisInscription"]],
  ["authCguLink","click",["openTermsOfService"]],
  ["authPrivacyLink","click",["openPrivacyPolicy"]],
  ["authGoogleBtn","click",["onbGoogleAuth"]],
  ["authAppleBtn","click",["onbAppleAuth"]],
  ["authHandle","input",["erreurIdentifiantInscription",""]],
  ["authPassword","input",["majAideMotDePasse"]],
  ["authAfficherMotDePasse","click",["togglePwd","authPassword","ELEMENT"]],
  ["authPwdSuggest","click",["authProposerMotDePasse"]],
  ["authSubmitBtn","click",["onbDoAuth"]],
  ["authForgotLink","click",["onbForgotPassword"]],
  ["authResendLink","click",["onbResendConfirmation"]],
  ["onbAgeRetourBtn","click",["onbPrev"]],
  ["onbAgeValiderBtn","click",["onbValidateAge"]],
  ["onbNomRetourBtn","click",["onbPrev"]],
  ["onbNomValiderBtn","click",["onbValidateName"]],
  ["onbPassionSearch","input",["renderPassionGrid"]],
  ["onbPassionsRetourBtn","click",["onbPrev"]],
  ["onbPassionsValiderBtn","click",["onbFinish"]],
  ["topbarFil","click",["goTo","feed"]],
  ["topbarExplorer","click",["goTo","explore"]],
  ["topbarMessages","click",["goTo","messages"]],
  ["topbarNotifications","click",["openNotifications"]],
  ["topbarParametres","click",["toggleDevPanel"]],
  ["devPanelFond","click",["fermerParametres"]],
  ["settingsCompte","click",["toggleSettingsSection","ELEMENT"]],
  ["settingsPersonnalisation","click",["toggleSettingsSection","ELEMENT"]],
  ["settingsSupport","click",["toggleSettingsSection","ELEMENT"]],
  ["settingsDemo","click",["toggleSettingsSection","ELEMENT"]],
  ["coverPhotoInput","change",["changeCoverPhoto","EVENT"]],
  ["profilMenuBtn","click",["openMainProfileMenu","EVENT"]],
  ["mainProfileAvatar","click",["avatarPhotoInput","clic"]],
  ["avatarPhotoInput","change",["changeAvatarPhoto","EVENT"]],
  ["mainProfileBio","click",["openEditMainProfile"]],
  ["profilStatPublications","click",["openMyPostsTab"]],
  ["profilStatAbonnes","click",["openFollowersList"]],
  ["profilStatPassions","click",["ouvrirGestionPassions"]],
  ["profilStatAbonnements","click",["openFollowingList"]],
  ["nouveauProfilLien","click",["openCreateProfile"]],
  ["recBtn","click",["toggleRecording"]],
  ["audioFileBtn","click",["audioInput","clic"]],
  ["studioPublierBtn","click",["publishPost"]],
  ["explorerSearch","input",["filterExplore"]],
  ["explorerSearch","keypress",["filterExplore"]],
  ["explorerSearch","focus",["exRouvrirResultats"]],
  ["explorerClear","click",["exEffacerRecherche"]],
  ["explorerValiderBtn","click",["filterExplore"]],
  ["irlFiltresFond","click",["closeIrlFiltersPanel"]],
  ["messagesNouveauBtn","click",["openNewMessage"]],
  ["messagesGroupeBtn","click",["openCreateGroup"]],
  ["modalBackdrop","click",["closeModalOnBackdrop","EVENT"]],
  ["voixAnnulerBtn","click",["cancelVoiceRecord"]],
  ["joindreImageBtn","click",["triggerAttach","image"]],
  ["attachImageFile","change",["handleAttachFile","ELEMENT","media"]],
  ["joindreDocBtn","click",["triggerAttach","doc"]],
  ["attachDocFile","change",["handleAttachFile","ELEMENT","doc"]],
  ["joindreAudioBtn","click",["triggerAttach","audio"]],
  ["attachAudioFile","change",["handleAttachFile","ELEMENT","audio"]],
  ["joindreLieuBtn","click",["shareLocation"]],
  ["joindreFichiersBtn","click",["openConvFiles"]],
  ["convFpInput","input",["onConvInputTyping"],["autoResizeTextarea","ELEMENT"]],
  ["emojiOnglet","click",["switchEmojiTab","emoji","ELEMENT"]],
  ["gifOnglet","click",["switchEmojiTab","gif","ELEMENT"]],
  ["emojiSearchInput","input",["_onEmojiSearch","Essai"]],
  ["gifSearchInput","input",["_onGifSearch","Essai"]],
];

test("les 70 commandes du document conservent leurs appels, leurs arguments et la propagation", async ({ page }) => {
  await bootOnboarded(page);
  expect(COMMANDES).toHaveLength(70);
  expect(new Set(COMMANDES.map(([id]) => id)).size).toBe(68);
  const erreurs = await page.evaluate(commandes => {
    const erreurs = [];
    let element, evenement, appels = [];
    // Les actions sont remplacées, notamment la connexion, la localisation et les envois.
    for (const [, , ...attendus] of commandes) {
      for (const [nom] of attendus) {
        if (nom === "audioInput" || nom === "avatarPhotoInput") {
          document.getElementById(nom).click = () => appels.push([nom, "clic"]);
        } else {
          window[nom] = (...args) => appels.push([nom, ...args.map(a => a === element ? "ELEMENT" :
            a === evenement ? "EVENT" : a && typeof a === "object" ? "inattendu" : a)]);
        }
      }
    }
    for (const [id, type, ...attendus] of commandes) {
      const liste = document.querySelectorAll("#" + id);
      if (liste.length !== 1) { erreurs.push([id, "cibles", liste.length]); continue; }
      element = liste[0];
      if (element.getAttributeNames().some(a => /^on[a-z]+$/i.test(a))) erreurs.push([id, "attribut"]);
      if (type === "input") element.value = "Essai";
      const legal = id === "authCguLink" || id === "authPrivacyLink";
      for (let i = 0; i < 2; i++) {
        appels = [];
        const options = { bubbles: true, cancelable: true };
        evenement = type === "keypress" ? new KeyboardEvent(type, { ...options, key: "Enter" }) : new Event(type, options);
        let recu = false;
        const ecouter = e => { if (e === evenement) recu = true; };
        document.addEventListener(type, ecouter);
        try { element.dispatchEvent(evenement); } finally { document.removeEventListener(type, ecouter); }
        if (JSON.stringify(appels) !== JSON.stringify(attendus)) erreurs.push([id, type, appels, attendus]);
        if (legal && (recu || !evenement.defaultPrevented)) erreurs.push([id, "propagation"]);
      }
    }
    appels = [];
    document.getElementById("explorerSearch").dispatchEvent(new KeyboardEvent("keypress", { key: "a" }));
    if (appels.length) erreurs.push(["touche ordinaire", appels]);
    return erreurs;
  }, COMMANDES);
  expect(erreurs).toEqual([]);
});

test("une pièce jointe déclenche une seule ouverture même lorsque le clic du champ remonte", async ({ page }) => {
  await bootOnboarded(page);
  const resultats = await page.evaluate(() => {
    const demandes = [];
    const choisir = window.triggerAttach;
    window.triggerAttach = type => { demandes.push(type); choisir(type); };
    const clics = [];
    for (const [id, champ] of [["joindreImageBtn", "attachImageFile"], ["joindreAudioBtn", "attachAudioFile"], ["joindreDocBtn", "attachDocFile"]]) {
      document.getElementById(champ).addEventListener("click", e => {
        clics.push(champ);
        e.preventDefault();
      });
      document.querySelector("#" + id + " .attach-label").click();
    }
    return { demandes, clics };
  });
  expect(resultats.demandes).toEqual(["image", "audio", "doc"]);
  expect(resultats.clics).toEqual(["attachImageFile", "attachAudioFile", "attachDocFile"]);
});

test("le clavier active une seule fois les zones de story et les sections des réglages", async ({ page }) => {
  await bootOnboarded(page);
  const etat = await page.evaluate(() => {
    const actions = [];
    window.storyTap = action => actions.push(action);
    window.toggleSettingsSection = section => actions.push(section.id);
    document.getElementById("storyViewer").classList.add("active");
    window._storyEnPause = false;
    const touche = (id, key) => document.getElementById(id).dispatchEvent(new KeyboardEvent("keydown", {
      key, bubbles: true, cancelable: true
    }));
    touche("storyZonePrecedente", " ");
    touche("storyZoneSuivante", "Enter");
    document.getElementById("storyViewer").classList.remove("active");
    touche("settingsCompte", "Enter");
    const commandes = ["storyZonePrecedente", "storyZoneSuivante", "settingsCompte", "joindreImageBtn"];
    const roles = commandes.map(id => {
      const e = document.getElementById(id);
      return [e.tabIndex, e.getAttribute("role"), e.dataset.clavier || null];
    });
    return { actions, roles, pause: window._storyEnPause };
  });
  expect(etat.actions).toEqual(["prev", "next", "settingsCompte"]);
  expect(etat.pause).toBe(false);
  expect(etat.roles).toEqual([[0, "button", null], [0, "button", null], [0, null, "1"], [0, null, "1"]]);
});
