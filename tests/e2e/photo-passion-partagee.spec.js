// ══════════════════════════════════════════════════════════════════════════
// LA PHOTO D'UNE PASSION EST LA MÊME POUR TOUT LE MONDE (2026-12-02)
// ──────────────────────────────────────────────────────────────────────────
// Benjamin : « associer une photo à une bulle et que tout le monde voie la
// même » ; « si je crée une passion, je peux personnaliser la photo, visible
// par tous » ; « toutes les passions ont une photo représentative ».
//
//   ① une passion du catalogue : l'image servie par PASSIO
//      (/img/passions/<id>.webp), au Profil comme au Fil, quelle que soit la
//      photo personnelle de l'entrée ;
//   ② une photo posée EN BASE (créateur, éditeur) gagne sur le catalogue ; une
//      passion créée sans photo garde son emoji ; une URL hors des deux formes
//      admises est ignorée (le cache local peut être écrit par n'importe qui) ;
//   ③ le 📷 n'est rendu qu'au créateur de la passion ou à un éditeur — jamais à
//      un visiteur, jamais à un autre compte ;
//   ④ changer la photo : envoi, puis `definir_photo_passion` ; un REFUS du
//      serveur annule l'aperçu (le SDK ne lève pas : `{ error }` est lu) ;
//   ⑤ la photo PERSONNELLE ne part plus vers une bulle d'un autre compte : le
//      profil visité montre la photo partagée.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const MOI = "11111111-2222-4333-8444-555555555555";
const AUTRE = "99999999-2222-4333-8444-555555555555";
const STOCKAGE = "https://njkiyoklssvefstljemx.supabase.co/storage/v1/object/public/content/passion_photos/" + MOI + "/passion_metallerie.jpg";
const PERSO = "https://example.supabase.co/storage/v1/object/public/media/passion_photos/perso.jpg";

function etat() {
  return {
    onboarded: true, landingSeen: true, tourSeen: true,
    user: {
      name: "Benjamin", birthYear: 1990, isMinor: false,
      currentProfileId: "pp_1",
      profiles: [
        { id: "pp_1", name: "Benjamin", passion: "musique", emoji: "🎵", createdAt: 2, photoUrl: PERSO },
        { id: "pp_2", name: "Benjamin", passion: "metallerie", emoji: "✨", label: "Metallerie", createdAt: 3 },
      ],
      drafts: [], likedPosts: [], joinedEvents: [], seenStories: [], customPassions: [],
      following: [], general: { username: "Benjamin" },
    },
    userPosts: [], userEvents: [], notifications: [],
    currentMood: "all",
    selectedFeedPassions: ["musique", "metallerie"],
    feedInterestsMigrated: true, feedFollowingOn: true,
  };
}

async function demarrer(page) {
  await bootOnboarded(page, null, 3, { state: etat() });
  await page.evaluate(() => {
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.supaSavePassionState = async () => {};
  });
}

// Lit l'image d'une bulle du Fil et celle d'une carte « Passions actives ».
async function lire(page) {
  return page.evaluate(() => {
    const rail = document.getElementById("profileStrip");
    if (rail) rail._lastHtml = null;
    goTo("feed"); renderProfileStrip();
    const bulle = (k) => {
      const img = document.querySelector('#profileStrip [data-passion-tile="' + k + '"] img.profile-tile-photo');
      return img ? (img.getAttribute("src") || img.getAttribute("data-pmp-src") || "") : null;
    };
    goTo("profiles"); renderProfilesScreen();
    const carte = (id) => {
      const c = document.querySelector('[data-v8-card="' + id + '"]') || (document.getElementById("passionPhoto_" + id) || {}).closest?.(".profile-card");
      if (!c) return { trouvee: false };
      const img = c.querySelector(".avatar img.passion-photo-calque");
      return { trouvee: true, fond: img ? img.getAttribute("src") || "" : "", badge: !!c.querySelector(".passion-photo-badge") };
    };
    return { musique: bulle("musique"), metallerie: bulle("metallerie"), carteMusique: carte("pp_1"), carteMetal: carte("pp_2") };
  });
}

test("① catalogue : la bulle et la carte montrent l'image PARTAGÉE, jamais la photo personnelle", async ({ page }) => {
  await demarrer(page);
  const r = await lire(page);
  expect(r.musique).toMatch(/\/img\/passions\/musique\.webp$/);
  expect(r.musique).not.toContain("perso.jpg");
  expect(r.carteMusique.trouvee).toBe(true);
  expect(r.carteMusique.fond).toContain("/img/passions/musique.webp");
  expect(r.carteMusique.fond).not.toContain("perso.jpg");
});

test("② photo posée en base : elle gagne ; passion créée sans photo : l'emoji ; URL étrangère : ignorée", async ({ page }) => {
  await demarrer(page);
  await page.evaluate((url) => { _photosPassionsServeur = { metallerie: { u: url, c: "99999999-2222-4333-8444-555555555555" } }; }, STOCKAGE);
  let r = await lire(page);
  expect(r.metallerie).toBe(STOCKAGE);

  await page.evaluate(() => { _photosPassionsServeur = { metallerie: { u: null, c: "99999999-2222-4333-8444-555555555555" } }; });
  r = await lire(page);
  expect(r.metallerie, "créée sans photo : pas d'image, l'emoji reste").toBeNull();

  await page.evaluate(() => { _photosPassionsServeur = { metallerie: { u: "https://pisteur.example/x.jpg", c: "99999999-2222-4333-8444-555555555555" } }; });
  r = await lire(page);
  expect(r.metallerie, "une adresse tierce n'est jamais affichée").toBeNull();

  // Même chemin, projet Supabase TIERS (contrôlé par l'appelant) : refusé.
  await page.evaluate(() => { _photosPassionsServeur = { metallerie: { u: "https://attaquant123.supabase.co/storage/v1/object/public/content/passion_photos/11111111-2222-4333-8444-555555555555/x.jpg", c: "99999999-2222-4333-8444-555555555555" } }; });
  r = await lire(page);
  expect(r.metallerie, "un projet Supabase étranger n'est jamais affiché").toBeNull();
});

test("③ le 📷 : ni au visiteur, ni à un autre compte ; au créateur et à l'éditeur", async ({ page }) => {
  await demarrer(page);
  await page.evaluate((a) => { _photosPassionsServeur = { metallerie: { u: null, c: a } }; }, AUTRE);
  let r = await lire(page);
  expect(r.carteMusique.badge, "visiteur : pas de 📷 sur le catalogue").toBe(false);
  expect(r.carteMetal.badge, "visiteur : pas de 📷 sur la passion d'un autre").toBe(false);

  await page.evaluate((m) => { MY_UID = m; }, MOI);
  r = await lire(page);
  expect(r.carteMetal.badge, "un autre compte : pas de 📷").toBe(false);

  await page.evaluate((m) => { _photosPassionsServeur = { metallerie: { u: null, c: m } }; }, MOI);
  r = await lire(page);
  expect(r.carteMetal.badge, "le créateur : 📷").toBe(true);
  expect(r.carteMusique.badge, "le créateur d'une autre passion n'a pas le 📷 du catalogue").toBe(false);

  await page.evaluate(() => { _editeurPhotosPassions = true; });
  r = await lire(page);
  expect(r.carteMusique.badge, "l'éditeur : 📷 sur le catalogue").toBe(true);
});

test("④ changer la photo : URL confirmée par le serveur, ou aperçu ANNULÉ sur refus", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async ({ m, url }) => {
    MY_UID = m;
    _photosPassionsServeur = { metallerie: { u: null, c: m } };
    window._supaReal = true;
    const appels = [];
    window.supaUploadMedia = async (id, dossier) => { appels.push(["upload", id, dossier]); return url; };
    let refuser = false;
    supa.rpc = async (nom, args) => { appels.push(["rpc", nom, args.p_id, args.p_url]); return refuser ? { data: null, error: { code: "42501", message: "photo_reservee" } } : { data: args.p_url, error: null }; };
    const apercu = "data:image/jpeg;base64,AAAA";
    const ok = await changerPhotoPartageePassion("metallerie", apercu);
    const apres = _photosPassionsServeur.metallerie.u;
    refuser = true;
    const ko = await changerPhotoPartageePassion("metallerie", apercu);
    const apresRefus = _photosPassionsServeur.metallerie.u;
    return { ok, apres, ko, apresRefus, appels };
  }, { m: MOI, url: STOCKAGE });
  expect(r.ok).toBe(true);
  expect(r.apres).toBe(STOCKAGE);
  expect(r.appels[0][0]).toBe("upload");
  expect(r.appels[0][1], "un nom neuf à chaque changement").toMatch(/^passion_metallerie_\d{10,}$/);
  expect(r.appels[0][2]).toBe("passion_photos");
  expect(r.appels[1]).toEqual(["rpc", "definir_photo_passion", "metallerie", STOCKAGE]);
  expect(r.ko, "un refus du serveur n'est pas un succès").toBe(false);
  expect(r.apresRefus, "le refus rend la photo d'avant, pas l'aperçu").toBe(STOCKAGE);
});

test("④ bis un compte sans droit ne peut rien envoyer", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async (m) => {
    MY_UID = m;
    _photosPassionsServeur = {};
    window._supaReal = true;
    let envois = 0;
    window.supaUploadMedia = async () => { envois++; return "https://x"; };
    supa.rpc = async () => { envois++; return { data: null, error: null }; };
    const ok = await changerPhotoPartageePassion("musique", "data:image/jpeg;base64,AAAA");
    return { ok, envois };
  }, MOI);
  expect(r.ok).toBe(false);
  expect(r.envois).toBe(0);
});

test("⑤ coupure : la bulle retrouve la photo personnelle", async ({ page }) => {
  await demarrer(page);
  await page.evaluate(() => localStorage.setItem("passio_photo_passion_partagee_v1", "0"));
  const r = await lire(page);
  expect(r.musique).toContain("perso.jpg");
  expect(r.carteMusique.badge, "sous la coupure, le 📷 est rendu à tous (photo personnelle)").toBe(true);
});

test("⑥ une image absente laisse l'emoji de la carte, jamais un disque vide", async ({ page }) => {
  await demarrer(page);
  const r = await page.evaluate(async () => {
    _photosPassionsServeur = {};
    goTo("profiles"); renderProfilesScreen();
    const c = document.querySelector('[data-v8-card="pp_1"]') || document.getElementById("passionPhoto_pp_1").closest(".profile-card");
    const av = c.querySelector(".avatar");
    const img = av.querySelector("img.passion-photo-calque");
    const avant = !!img;
    const sansAttribut = !!img && !img.hasAttribute("onerror") && !/onerror/i.test(img.outerHTML);
    // Une image SANS la classe du calque, dans le même avatar : elle reste.
    const autre = document.createElement("img");
    autre.className = "autre-image";
    av.appendChild(autre);
    // `error` d'une image ne bouillonne pas : l'événement synthétique non plus.
    if (img) img.dispatchEvent(new Event("error", { bubbles: false }));
    autre.dispatchEvent(new Event("error", { bubbles: false }));
    await new Promise((res) => setTimeout(res, 50));
    const autreReste = autre.isConnected;
    autre.remove();
    return { avant, sansAttribut, autreReste, apres: !!av.querySelector("img.passion-photo-calque"), texte: av.textContent };
  });
  expect(r.avant, "la photo est posée en calque").toBe(true);
  expect(r.sansAttribut, "aucun script inline onerror sur le calque").toBe(true);
  expect(r.apres, "l'image en échec se retire").toBe(false);
  expect(r.autreReste, "une image sans la classe du calque reste inchangée").toBe(true);
  expect(r.texte, "l'emoji de la passion reste affiché").toMatch(/\p{Extended_Pictographic}/u);
});

test("⑥ bis le calque ne porte aucun attribut de script ; URL vide ou javascript: refusée", async ({ page }) => {
  await demarrer(page);
  const html = await page.evaluate(() => photoPassionCalque("https://exemple.invalid/img/passions/musique.webp"));
  expect(await page.evaluate(() => photoPassionCalque("/img/passions/musique.webp"))).toBe("");
  expect(html).toContain('class="passion-photo-calque"');
  expect(html).not.toMatch(/\son[a-z]+=/i);
  expect(html).toContain("musique");
  expect(await page.evaluate(() => photoPassionCalque(""))).toBe("");
  expect(await page.evaluate(() => photoPassionCalque("javascript:alert(1)"))).toBe("");
});

