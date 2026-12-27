// (#1552) Fenêtres d'édition, d'archive et leurs confirmations SANS script dans
// le HTML. Ce que la suite prouve, et rien d'autre :
//   ① aucun attribut `onclick` dans l'aide, les archives, l'édition et les
//      confirmations ;
//   ② chaque geste appelle la bonne action avec le BON identifiant, y compris
//      un identifiant qui porte une apostrophe et un guillemet ;
//   ③ rouvrir une fenêtre ou re-rendre la liste ne double aucun effet ;
//   ④ « Réactiver » reste cliquable (ni `disabled` ni `aria-disabled`) quota
//      épuisé, et la liste reste triée par `archivedAt` décroissant ;
//   ⑤ en mode historique, les champs fichier portent l'identifiant échappé.
// Toutes les actions sensibles sont INTERCEPTÉES : aucun sélecteur de fichier,
// aucune écriture, aucun réseau.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const A = `pa'x"1`;
const B = `pb'2`;
const C = `pc"3'`;
const D = `pd'4`;

async function boot(page) {
  await page.addInitScript(() => {
    localStorage.setItem("flat_passions_v1", "0");
    localStorage.setItem("passio_photo_passion_partagee_v1", "0");
  });
  await bootOnboarded(page, null, 1, {});
  await page.evaluate(({ A, B, C, D }) => {
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.supaSavePassionState = async () => {};
    window.supaUpsertProfile = () => {};
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    const now = Date.now();
    state.user.profiles = [
      { id: A, passion: "moto", name: "Moto", emoji: "🏍", color: "#7c3aed", bio: "", coverUrl: png },
      { id: B, passion: "podcast", name: "Podcast", emoji: "🎙", color: "#7c3aed", bio: "" },
      { id: C, passion: "yoga", name: "Yoga", emoji: "🧘", color: "#7c3aed", bio: "", archived: true, archivedAt: now - 50000 },
      { id: D, passion: "musique", name: "Musique", emoji: "🎵", color: "#7c3aed", bio: "", archived: true, archivedAt: now - 1000 },
    ];
    state.user.currentProfileId = B;
    saveState();
    // Interceptions : on compte les appels et leurs arguments, rien ne part.
    window.__r = { close: 0, clicsFichier: [] };
    const noms = ["archiverPassion", "restaurerPassion", "togglePassionArchive", "_editPassionPhotoFromModal",
      "_editPassionCoverFromModal", "removePassionCover", "savePassionProfile", "confirmArchivePassion",
      "confirmDeleteProfile", "deleteProfile"];
    window.__vrais = {};
    noms.forEach((n) => {
      window.__vrais[n] = window[n];
      window.__r[n] = [];
      window[n] = (...args) => { window.__r[n].push(args); };
    });
    const vraiClose = window.closeModal;
    window.closeModal = () => { window.__r.close++; vraiClose(); };
    window.quotaChangementsAtteint = () => false;
    HTMLInputElement.prototype.click = function () { window.__r.clicsFichier.push(this.id); };
  }, { A, B, C, D });
}

test("V8 : aide, archives, édition et confirmation d'archive reliées sans attribut", async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(({ A, D, C }) => {
    const out = {};
    const scripts = (sel) => document.querySelectorAll(sel + " [onclick], " + sel + " [onchange]").length;
    renderProfilesScreen();
    renderProfilesScreen();
    out.scriptsArchive = scripts("#passionArchiveBox");
    out.ordre = [...document.querySelectorAll("#passionArchiveBox [data-v8-archived]")].map((n) => n.getAttribute("data-v8-archived"));
    document.querySelectorAll("#passionArchiveBox [data-v8-restaurer]").forEach((b) => b.click());
    document.getElementById("passionArchiveToggle").click();
    // Quota épuisé : le bouton reste cliquable et appelle toujours la garde.
    window._passionReactivationBloquee = () => true;
    window._passionArchiveDeplie = true;
    renderPassionArchiveBox();
    renderPassionArchiveBox();
    const bloques = [...document.querySelectorAll("#passionArchiveBox [data-v8-restaurer]")];
    out.desarmes = bloques.filter((b) => b.disabled || b.hasAttribute("aria-disabled")).length;
    bloques[0].click();

    // L'aide.
    openPassionsAide();
    out.scriptsAide = scripts("#modalContent");
    const avantAide = window.__r.close;
    document.querySelector('#modalContent [data-tel="passions_aide_compris"]').click();
    out.closeAide = window.__r.close - avantAide;

    // L'édition, ouverte DEUX fois : un geste = un seul effet.
    openEditPassionProfile(A);
    openEditPassionProfile(A);
    out.scriptsEdit = scripts("#modalContent");
    const q = (s) => document.querySelector("#modalContent " + s);
    q('[data-passion-edit="photo"]').click();
    q('[data-passion-edit="fond"]').click();
    q('[data-passion-edit="retirer-fond"]').click();
    q('[data-passion-edit="sauver"]').click();
    const avant = window.__r.close;
    q('[data-passion-edit="annuler"]').click();
    out.closeAnnuler = window.__r.close - avant;
    q("[data-v8-archiver-lien]").click();
    out.archiveImmediat = window.__r.confirmArchivePassion.length;
    return out;
  }, { A, D, C });

  expect(r.scriptsArchive).toBe(0);
  expect(r.ordre).toEqual([D, C]);
  expect(r.desarmes).toBe(0);
  expect(r.scriptsAide).toBe(0);
  expect(r.closeAide).toBe(1);
  expect(r.scriptsEdit).toBe(0);
  expect(r.closeAnnuler).toBe(1);
  expect(r.archiveImmediat).toBe(0);
  await page.waitForTimeout(400);

  const s = await page.evaluate(({ A }) => {
    const res = JSON.parse(JSON.stringify(window.__r));
    // La vraie confirmation d'archive, ouverte deux fois.
    window.confirmArchivePassion = window.__vrais.confirmArchivePassion;
    confirmArchivePassion(A);
    confirmArchivePassion(A);
    res.scriptsConfirm = document.querySelectorAll("#modalContent [onclick]").length;
    document.querySelector("#modalContent [data-v8-archiver]").click();
    const avant = window.__r.close;
    document.querySelector("#modalContent [data-passion-archive-annuler]").click();
    res.closeConfirm = window.__r.close - avant;
    res.archiver = window.__r.archiverPassion;
    return res;
  }, { A });

  expect(s.restaurerPassion).toEqual([[D], [C], [D]]);
  expect(s.togglePassionArchive).toEqual([[]]);
  expect(s._editPassionPhotoFromModal).toEqual([[A]]);
  expect(s._editPassionCoverFromModal).toEqual([[A]]);
  expect(s.removePassionCover).toEqual([[A]]);
  expect(s.savePassionProfile).toEqual([[A]]);
  expect(s.confirmArchivePassion).toEqual([[A]]);
  expect(s.confirmDeleteProfile).toEqual([]);
  expect(s.scriptsConfirm).toBe(0);
  expect(s.archiver).toEqual([[A]]);
  expect(s.closeConfirm).toBe(1);
  expect(s.clicsFichier).toEqual([]);
});

test("historique : champs fichier échappés, suppression reliée sans attribut", async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(({ A }) => {
    localStorage.setItem("passio_ui_8", "0");
    const out = {};
    renderProfilesScreen();
    renderProfilesScreen();
    const photo = document.getElementById("passionPhoto_" + A);
    const fond = document.getElementById("passionCover_" + A);
    out.champs = [photo && photo.type, fond && fond.type];
    // Le vrai choix de fichier vise le bon champ (le clic est intercepté).
    window.__vrais._editPassionPhotoFromModal(A);
    window.__vrais._editPassionCoverFromModal(A);

    openEditPassionProfile(A);
    openEditPassionProfile(A);
    out.scriptsEdit = document.querySelectorAll("#modalContent [onclick]").length;
    out.lienArchive = !!document.querySelector("#modalContent [data-v8-archiver-lien]");
    document.querySelector('#modalContent [data-passion-edit="supprimer"]').click();
    out.supprImmediat = window.__r.confirmDeleteProfile.length;
    return out;
  }, { A });
  expect(r.champs).toEqual(["file", "file"]);
  expect(r.scriptsEdit).toBe(0);
  expect(r.lienArchive).toBe(false);
  expect(r.supprImmediat).toBe(0);
  await page.waitForTimeout(400);

  const s = await page.evaluate(({ A }) => {
    const res = JSON.parse(JSON.stringify(window.__r));
    window.confirmDeleteProfile = window.__vrais.confirmDeleteProfile;
    confirmDeleteProfile(A, "Moto");
    confirmDeleteProfile(A, "Moto");
    res.scriptsConfirm = document.querySelectorAll("#modalContent [onclick]").length;
    document.querySelector("#modalContent [data-passion-suppr-confirmer]").click();
    const avant = window.__r.close;
    document.querySelector("#modalContent [data-passion-suppr-annuler]").click();
    res.closeConfirm = window.__r.close - avant;
    res.deleteProfile = window.__r.deleteProfile;
    res.label = passionById("moto").label;
    return res;
  }, { A });
  expect(s.clicsFichier).toEqual(["passionPhoto_" + A, "passionCover_" + A]);
  expect(s.confirmDeleteProfile).toEqual([[A, s.label]]);
  expect(s.scriptsConfirm).toBe(0);
  expect(s.deleteProfile).toEqual([[A]]);
  expect(s.closeConfirm).toBe(1);
});
