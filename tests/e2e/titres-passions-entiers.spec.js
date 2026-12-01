// ═══════════════════════════════════════════════════════════════════════════
// TITRES DE PASSION ÉCRITS EN ENTIER SUR LES BULLES (2026-12-01)
// « Affiche les titres des passions en entier sur les bulles de passion, que
// l'on puisse tout lire » (Benjamin, capture du profil de Mag à l'appui : les
// bulles disaient « Formation co… », « Apprendre à l'… », « Vendre de la f… »).
// Fiche : docs/lots-ui/36-TITRES-PASSIONS-EN-ENTIER-2026-12-01.md.
//
//   ① les trois rails — profil visité, mon profil, Fil — écrivent chaque titre
//      EN ENTIER : aucun texte rogné, aucun qui déborde de sa bulle (même un
//      titre insécable venu d'un autre compte), un titre long revient à la ligne
//   ② les bulles gardent toutes la même largeur, même avec le plus long titre
//      du référentiel (41 caractères) ; le libellé couvre la largeur de sa bulle
//   ③ cocher une bulle ne redécoupe pas son titre (le libellé coché ne
//      grossit plus)
//   ④ mon profil tient toujours sur une page AVEC des titres longs (844, 765,
//      693 ; 667 jusqu'à deux lignes de titre) : la hauteur du rail est mesurée
//      (`--rail-profil`) ; au-delà, à 667, la photo cède jusqu'à son plancher
//      et les onglets restent à l'écran
//   ⑤ aucun rail ne défile en hauteur
//   ⑥ un mot qui tient sur sa ligne n'est jamais coupé (ni césure inutile, ni
//      coupure d'équilibrage) ; la césure est posée et bornée sur les trois rails
//   ⑦ un rail RECRÉÉ est re-mesuré : la variable suit le nouveau nœud
//
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

// Les passions de la capture (profil de Mag), plus le plus long titre du
// référentiel et deux mots longs, qui exigent une coupure sur le Fil (62 px).
const PASSIONS = [
  { id: "voyage-road-trip", emoji: "🌍", titre: "Road trip" },
  { id: "apprentissage-formation-continue", emoji: "🎓", titre: "Formation continue" },
  { id: "apprentissage-apprendre-adulte", emoji: "🎓", titre: "Apprendre à l'âge adulte" },
  { id: "entrepreneuriat-formation-en-ligne", emoji: "🚀", titre: "Vendre de la formation" },
  { id: "tech-traceur", emoji: "💻", titre: "Traceurs et objets connectés du quotidien" },
  { id: "sport-electrostimulation", emoji: "🏋️", titre: "Électrostimulation" },
  { id: "sport-gymnastique", emoji: "🤸", titre: "Gymnastique" },
];
const LE_PLUS_LONG = "Traceurs et objets connectés du quotidien";
// Les mêmes, sans le plus long : deux lignes au plus sur mon profil (74 px).
const DEUX_LIGNES = PASSIONS.filter((p) => p.titre !== LE_PLUS_LONG);
// Des titres dont chaque MOT tient sur une ligne, sur les trois rails : aucun
// ne doit être coupé (cas ⑥).
const SANS_COUPURE = [
  { id: "apprentissage-formation-continue", emoji: "🎓", titre: "Formation continue" },
  { id: "gym-artistique-feminine", emoji: "🤸", titre: "Gymnastique artistique féminine" },
  { id: "sport-preparation-physique", emoji: "🏋️", titre: "Préparation physique" },
];
// Un titre insécable, comme un membre peut en publier dans le jsonb de son
// profil (`p.label`, lu quand l'identifiant n'est pas au catalogue).
const INSECABLE = { id: "perso-titre-insecable", emoji: "🧪", label: "Zzzzzzzzzzzzzzzzzzzzzzzzzzzz" };
const BIO_BENJAMIN = "Benjamin ladame\n\nAnnecy\n\n37 ans";

// La variable de répartition a rattrapé la hauteur réelle du rail : c'est la
// condition « mise en page posée » de mon profil, jamais un délai.
async function railMesure(page) {
  await page.waitForFunction(() => {
    const rail = document.getElementById("v9ProfilePassions");
    const v = document.getElementById("screen-profiles").style.getPropertyValue("--rail-profil");
    return rail && v && parseFloat(v) === Math.round(rail.getBoundingClientRect().height);
  }, null, { timeout: 10000 });
}

async function poser(page, opts = {}) {
  const passions = opts.passions || PASSIONS;
  const errors = { js: [], console: [], network: [] };
  await bootOnboarded(page, errors, 1, {});
  await page.evaluate(({ passions, bio }) => {
    window.supaLoadPosts = async () => [];
    window.supaSaveUserState = async () => {};
    window.supaSavePassionState = async () => {};
    window.supaSavePublicProfile = async () => {};
    window.supaUpsertProfile = async () => {};
    state.user.general = { username: "Ben test 1 sur portable", bio };
    state.user.name = "Benjamin";
    state.user.profiles = passions.map((p, i) => ({
      id: "pp_" + i, name: "Benjamin", passion: p.id, emoji: p.emoji, color: "#7c3aed", createdAt: i + 1,
    }));
    state.user.currentProfileId = "pp_0";
    // Une photo : c'est elle qui fait exister la rangée de formats (cas ④).
    state.userPosts = [{ id: "up_titres_photo", profileId: "pp_0", passion: passions[0].id, type: "photo", image: "icon-512.png", text: "Photo", createdAt: Date.now() - 3600e3, likes: 0, comments: [] }];
    saveState();
    goTo("profiles");
  }, { passions, bio: opts.bio || "" });
  // Les titres viennent du référentiel, chargé APRÈS le premier rendu : tant
  // qu'il n'est pas là, la bulle dit « Passion ». Attendre la chose, jamais un délai.
  await page.waitForFunction((n) => {
    const l = [...document.querySelectorAll("#v9ProfilePassions .profile-tile-label")].map((x) => x.textContent);
    return l.length === n && !l.includes("Passion");
  }, passions.length, { timeout: 15000 });
  await railMesure(page);
  return errors;
}

async function ouvrirFil(page, attendu) {
  await page.evaluate(() => {
    _activeFeedPassions.clear();
    const rail = document.getElementById("profileStrip");
    if (rail) rail._lastHtml = null;
    goTo("feed");
    renderProfileStrip();
  });
  await page.waitForFunction((t) =>
    [...document.querySelectorAll("#profileStrip .profile-tile-label")].some((x) => x.textContent === t),
  attendu || LE_PLUS_LONG, { timeout: 15000 });
}

async function ouvrirProfilVisite(page, passions, extra) {
  const liste = (passions || PASSIONS).map((p) => ({ id: p.id, emoji: p.emoji, label: p.titre })).concat(extra || []);
  await page.evaluate((liste) => {
    state.seed.users = (state.seed.users || []).filter((u) => u.id !== "u_mag");
    state.seed.users.push({
      id: "u_mag", name: "Mag", profileEmoji: "✨", avatar: "#8b5cf6", passion: liste[0].id, passions: liste,
    });
    window._supaReal = false;
    // `openUserProfile` est `async` : c'est l'attente ci-dessous qui fait foi.
    openUserProfile("u_mag");
  }, liste);
  await expect(page.locator(".modal.modal-fullscreen")).toBeVisible();
  await expect(page.locator(".modal #visitedPassions .profile-tile[data-passion-tile]")).toHaveCount(liste.length);
}

// Ce que l'œil lit de chaque bulle d'un rail : le titre écrit, et s'il tient
// ENTIER dans sa bulle. ⚠️ On mesure le TEXTE (une plage sur son nœud), pas la
// seule boîte du libellé : sous l'ancienne règle, la boîte tenait dans la bulle
// et c'est le texte, rogné par `overflow: hidden`, qui la dépassait.
function lireRail(page, sel) {
  return page.evaluate((sel) => {
    const rail = document.querySelector(sel);
    if (!rail) return null;
    return [...rail.querySelectorAll(".profile-tile[data-passion-tile]")].map((t) => {
      const lab = t.querySelector(".profile-tile-label");
      const r = document.createRange();
      r.selectNodeContents(lab);
      const texte = r.getBoundingClientRect();
      const bulle = t.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(lab).lineHeight);
      return {
        titre: lab.textContent,
        largeurBulle: t.offsetWidth,
        largeurLibelle: lab.offsetWidth,
        rogneLargeur: lab.scrollWidth > lab.clientWidth + 1,
        rogneHauteur: lab.scrollHeight > lab.clientHeight + 1,
        // Le texte peint reste dans le rectangle de SA bulle (rectangles pris
        // tous deux après le `scale` éventuel de la bulle cochée).
        texteHorsBulle: texte.left < bulle.left - 0.5 || texte.right > bulle.right + 0.5,
        // `offsetHeight` : la boîte de MISE EN PAGE, que le `scale(1.07)` de la
        // bulle cochée ne déforme pas.
        lignes: Math.round(lab.offsetHeight / lh),
      };
    });
  }, sel);
}

// Les mots coupés d'un titre, et en combien de morceaux : une plage par lettre,
// regroupées par ligne. Un trait d'union du titre lui-même est une coupure
// légitime : on découpe les mots composés avant de mesurer.
function motsCoupes(page, sel, titre) {
  return page.evaluate(({ sel, titre }) => {
    const lab = [...document.querySelectorAll(sel + " .profile-tile-label")].find((l) => l.textContent === titre);
    if (!lab) return null;
    const node = lab.firstChild;
    const coupes = [];
    const re = /[^\s-]+/g;
    let m;
    while ((m = re.exec(titre))) {
      const morceaux = [];
      let prev = null, n = 0;
      for (let i = m.index; i < m.index + m[0].length; i++) {
        const r = document.createRange();
        r.setStart(node, i); r.setEnd(node, i + 1);
        const top = Math.round(r.getClientRects()[0].top);
        if (prev !== null && top !== prev) { morceaux.push(n); n = 0; }
        n++; prev = top;
      }
      morceaux.push(n);
      if (morceaux.length > 1) coupes.push({ mot: m[0], morceaux });
    }
    return coupes;
  }, { sel, titre });
}

function verifierEntiers(bulles, surface) {
  expect(bulles, `${surface} : le rail est peint`).not.toBeNull();
  const titres = bulles.map((b) => b.titre);
  for (const p of PASSIONS) expect(titres, `${surface} : « ${p.titre} » est dans le rail`).toContain(p.titre);
  for (const b of bulles) {
    expect(b.rogneLargeur, `${surface} : « ${b.titre} » n'est pas rogné en largeur`).toBe(false);
    expect(b.rogneHauteur, `${surface} : « ${b.titre} » n'est pas rogné en hauteur`).toBe(false);
    expect(b.texteHorsBulle, `${surface} : le texte de « ${b.titre} » reste dans sa bulle`).toBe(false);
  }
  const long = bulles.find((b) => b.titre === LE_PLUS_LONG);
  expect(long.lignes, `${surface} : le plus long titre revient à la ligne`).toBeGreaterThanOrEqual(3);
  const court = bulles.find((b) => b.titre === "Road trip");
  expect(court.lignes, `${surface} : un titre court reste sur une ligne`).toBe(1);
  expect(new Set(bulles.map((b) => b.largeurBulle)).size, `${surface} : toutes les bulles ont la même largeur`).toBe(1);
}

// ── ① et ② ───────────────────────────────────────────────────────────────────
test("① ② profil visité — chaque titre en entier, même insécable ; bulles de même largeur", async ({ page }) => {
  const errors = await poser(page);
  await ouvrirProfilVisite(page, PASSIONS, [INSECABLE]);
  const bulles = await lireRail(page, ".modal #visitedPassions");
  verifierEntiers(bulles, "profil visité");
  // La capture de Benjamin : ces trois-là étaient rognés.
  for (const t of ["Formation continue", "Apprendre à l'âge adulte", "Vendre de la formation"]) {
    expect(bulles.find((b) => b.titre === t).lignes, `« ${t} » s'écrit sur deux lignes`).toBe(2);
  }
  // Un titre sans aucune coupure possible, publié par un autre compte : il se
  // casse dans SA bulle (`overflow-wrap: anywhere`), il ne déborde pas sur la voisine.
  const insecable = bulles.find((b) => b.titre === INSECABLE.label);
  expect(insecable, "le titre insécable est peint").toBeTruthy();
  expect(insecable.lignes, "il revient à la ligne").toBeGreaterThanOrEqual(2);
  // Le libellé couvre la largeur de sa bulle : 84 px sur ce rail.
  expect(Math.max(...bulles.map((b) => b.largeurLibelle)), "le libellé prend la largeur de la bulle").toBe(bulles[0].largeurBulle);
  expect(errors.js, "aucune erreur JS").toEqual([]);
});

test("① ② mon profil — chaque titre en entier, toutes les bulles de même largeur", async ({ page }) => {
  const errors = await poser(page);
  const bulles = await lireRail(page, "#v9ProfilePassions");
  verifierEntiers(bulles, "mon profil");
  expect(Math.max(...bulles.map((b) => b.largeurLibelle)), "le libellé prend la largeur de la bulle (74 px)").toBe(bulles[0].largeurBulle);
  expect(errors.js, "aucune erreur JS").toEqual([]);
});

test("① ② Fil — chaque titre en entier, toutes les bulles de même largeur", async ({ page }) => {
  const errors = await poser(page);
  await ouvrirFil(page);
  const bulles = await lireRail(page, "#profileStrip");
  verifierEntiers(bulles, "Fil");
  // « Électrostimulation » ne tient pas sur une ligne de 62 px : il est coupé,
  // en morceaux d'au moins cinq lettres (borne de césure), et reste ENTIER
  // dans sa bulle (vérifié ci-dessus) — jamais rogné.
  const coupes = await motsCoupes(page, "#profileStrip", "Électrostimulation");
  expect(coupes.length, "le mot trop long pour une ligne est coupé").toBe(1);
  expect(Math.min(...coupes[0].morceaux), "aucun morceau d'une ou deux lettres").toBeGreaterThanOrEqual(5);
  expect(Math.max(...bulles.map((b) => b.largeurLibelle)), "le libellé prend la largeur de la bulle (62 px)").toBe(bulles[0].largeurBulle);
  expect(errors.js, "aucune erreur JS").toEqual([]);
});

// ── ③ ────────────────────────────────────────────────────────────────────────
test("③ cocher une bulle ne redécoupe pas son titre (profil visité, mon profil, Fil)", async ({ page }) => {
  // Le libellé coché grossissait (12,5 / 11,5 / 11 px) : revenu à la ligne, un
  // titre plus gros se redécoupait sous le doigt — « Apprendre / à / l'âge
  // adulte » — et le rail sautait d'une ligne.
  // `offsetHeight` et non le rectangle : la bulle cochée est à `scale(1.07)`,
  // ce qui agrandit son rectangle sans toucher à sa mise en page.
  const hauteur = (sel) => page.evaluate((sel) => {
    const l = document.querySelector(sel + " .profile-tile-label");
    return { h: l.offsetHeight, taille: getComputedStyle(l).fontSize };
  }, sel);

  const errors = await poser(page);
  const p = '#v9ProfilePassions [data-passion-tile="pp_2"]';
  const avantP = await hauteur(p);
  await page.locator(p).click();
  await expect(page.locator(p)).toHaveAttribute("aria-pressed", "true");
  const apresP = await hauteur(p);
  expect(apresP.taille, "mon profil : même taille de titre cochée ou non").toBe(avantP.taille);
  expect(Math.abs(apresP.h - avantP.h), "mon profil : même nombre de lignes").toBeLessThan(2);

  await ouvrirProfilVisite(page);
  const v = '.modal #visitedPassions [data-passion-tile="apprentissage-apprendre-adulte"]';
  const avantV = await hauteur(v);
  await page.locator(v).click();
  await expect(page.locator(v)).toHaveAttribute("aria-pressed", "true");
  const apresV = await hauteur(v);
  expect(apresV.taille, "profil visité : même taille de titre cochée ou non").toBe(avantV.taille);
  expect(Math.abs(apresV.h - avantV.h), "profil visité : « Apprendre à l'âge adulte » garde ses deux lignes").toBeLessThan(2);

  await page.evaluate(() => closeModal());
  await ouvrirFil(page);
  const f = '#profileStrip [data-passion-tile="sport-gymnastique"]';
  const avantF = await hauteur(f);
  await page.locator(f).click();
  await expect(page.locator(f)).toHaveAttribute("aria-pressed", "true");
  const apresF = await hauteur(f);
  expect(apresF.taille, "Fil : même taille de titre cochée ou non").toBe(avantF.taille);
  expect(Math.abs(apresF.h - avantF.h), "Fil : « Gymnastique » n'est pas redécoupé").toBeLessThan(2);
  expect(errors.js, "aucune erreur JS").toEqual([]);
});

// ── ④ ────────────────────────────────────────────────────────────────────────
function mesurerPage() {
  const b = (s) => {
    const e = document.querySelector(s);
    if (!e || !e.offsetParent) return null;
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, h: r.height };
  };
  const nav = document.getElementById("appNavV2");
  return {
    rail: b("#v9ProfilePassions"),
    onglets: b("#v7ProfileTabs"),
    formats: b("#screen-profiles .v7-subfilters"),
    barre: nav && nav.offsetParent ? nav.getBoundingClientRect().top : null,
    railVar: document.getElementById("screen-profiles").style.getPropertyValue("--rail-profil"),
  };
}

for (const [w, h] of [[390, 844], [390, 765], [390, 693]]) {
  test(`④ ${w}×${h} — avec SA bio et un titre de quatre lignes, mon profil tient sur une page`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await poser(page, { bio: BIO_BENJAMIN });
    const m = await page.evaluate(mesurerPage);
    expect(m.barre, "la barre du bas est là").not.toBeNull();
    expect(m.formats, "la rangée de formats est peinte").not.toBeNull();
    // Le rail n'a plus sa hauteur d'une ligne (65 px) : le plus long titre en
    // prend quatre. C'est cette hauteur RÉELLE que la répartition lit.
    expect(m.rail.h, "le rail grandit avec ses titres").toBeGreaterThan(80);
    expect(m.onglets.bottom, "les onglets sont au-dessus de la barre du bas").toBeLessThanOrEqual(m.barre);
    expect(m.formats.bottom, "la rangée de formats aussi : « tout doit tenir sur une page »").toBeLessThanOrEqual(m.barre);
    expect(parseFloat(m.railVar), "la formule lit la hauteur mesurée du rail").toBe(Math.round(m.rail.h));
  });
}

test("④ 375×667 (iPhone SE) — titres sur deux lignes et SA bio : tout tient sur une page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await poser(page, { bio: BIO_BENJAMIN, passions: DEUX_LIGNES });
  const m = await page.evaluate(mesurerPage);
  expect(m.rail.h, "deux lignes de titre : le rail a grandi d'une ligne").toBeGreaterThan(70);
  expect(m.onglets.bottom, "les onglets sont au-dessus de la barre du bas").toBeLessThanOrEqual(m.barre);
  expect(m.formats.bottom, "la rangée de formats aussi").toBeLessThanOrEqual(m.barre);
  expect(parseFloat(m.railVar), "la formule lit la hauteur mesurée du rail").toBe(Math.round(m.rail.h));
});

test("④ 375×667 (iPhone SE) — un titre de QUATRE lignes : la photo cède jusqu'à son plancher, les onglets restent à l'écran", async ({ page }) => {
  // LIMITE DOCUMENTÉE, pas un oubli. À 667 px, avec la bio de Benjamin (trois
  // paragraphes), la couverture tombe à son plancher (140 px : l'avatar doit
  // tenir sur la photo) et la rangée de formats passe alors ~12 px sous la
  // barre — elle revient au premier défilement. Les titres de quatre lignes
  // sont 9 sur 5 001 sur ce rail. Ce qui ne cède JAMAIS : les onglets.
  await page.setViewportSize({ width: 375, height: 667 });
  await poser(page, { bio: BIO_BENJAMIN });
  const m = await page.evaluate(mesurerPage);
  const couverture = await page.evaluate(() => document.getElementById("mainProfileCover").getBoundingClientRect().height);
  expect(m.rail.h, "le rail porte ses quatre lignes").toBeGreaterThan(95);
  expect(couverture, "la photo a cédé jusqu'à son plancher, pas en dessous").toBeGreaterThanOrEqual(139);
  expect(couverture).toBeLessThanOrEqual(145);
  expect(m.onglets.bottom, "les onglets restent au-dessus de la barre du bas").toBeLessThanOrEqual(m.barre);
});

test("④ bis — des titres courts : le rail garde sa hauteur d'une ligne (65 px), rien ne bouge", async ({ page }) => {
  await poser(page);
  await page.evaluate(() => {
    ["musique", "sport", "cuisine", "photo", "voyage", "danse", "art"].forEach((p, i) => { state.user.profiles[i].passion = p; });
    renderProfilePassionRail();
  });
  await page.waitForFunction(() => {
    const l = [...document.querySelectorAll("#v9ProfilePassions .profile-tile-label")].map((x) => x.textContent);
    return l.includes("Musique") && !l.includes("Passion");
  }, null, { timeout: 15000 });
  await railMesure(page);
  const m = await page.evaluate(mesurerPage);
  expect(Math.round(m.rail.h), "un rail à une ligne mesure ce que la formule supposait").toBe(65);
  expect(m.railVar).toBe("65px");
});

// ── ⑤ ────────────────────────────────────────────────────────────────────────
test("⑤ aucun rail ne défile en hauteur, même avec une bulle haute cochée", async ({ page }) => {
  // La bulle cochée est agrandie à scale(1.07) : celle d'un titre de quatre
  // lignes dépassait d'1 px le bas du rail de mon profil, qui devenait
  // défilable en hauteur. (`scrollHeight` compte encore ce dépassement sous
  // `overflow-y: hidden` : c'est la propriété qui fait foi.)
  await poser(page);
  const b = '#v9ProfilePassions [data-passion-tile="pp_4"]';
  await page.locator(b).click();
  await expect(page.locator(b)).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("v9ProfilePassions")).overflowY)).toBe("hidden");
  await ouvrirProfilVisite(page);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".modal #visitedPassions")).overflowY)).toBe("hidden");
  await page.evaluate(() => closeModal());
  await ouvrirFil(page);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("profileStrip")).overflowY)).toBe("hidden");
});

// ── ⑥ ────────────────────────────────────────────────────────────────────────
test("⑥ un mot qui tient sur sa ligne n'est jamais coupé, sur les trois rails ; la césure est posée et bornée", async ({ page }) => {
  // Deux défauts vécus au premier jet, tous deux sur des mots qui TENAIENT :
  // la césure sans borne coupait « Forma-tion continue » pour remplir une
  // ligne, et `text-wrap: balance` (Chromium équilibre avec les coupures de
  // secours d'`anywhere`) donnait « Gymnastique / artist / ique féminine ».
  const errors = await poser(page, { passions: SANS_COUPURE });
  for (const p of SANS_COUPURE) {
    expect(await motsCoupes(page, "#v9ProfilePassions", p.titre), `mon profil : « ${p.titre} » n'a aucun mot coupé`).toEqual([]);
  }
  await ouvrirProfilVisite(page, SANS_COUPURE);
  for (const p of SANS_COUPURE) {
    expect(await motsCoupes(page, ".modal #visitedPassions", p.titre), `profil visité : « ${p.titre} » n'a aucun mot coupé`).toEqual([]);
  }
  await page.evaluate(() => closeModal());
  await ouvrirFil(page, "Gymnastique artistique féminine");
  for (const p of SANS_COUPURE) {
    expect(await motsCoupes(page, "#profileStrip", p.titre), `Fil : « ${p.titre} » n'a aucun mot coupé`).toEqual([]);
  }
  // Le mot trop long, lui, se coupe par césure BORNÉE — et c'est la règle qui
  // le dit, sur chaque rail (WebKit lit les deux propriétés préfixées).
  const regles = await page.evaluate(() => ["#profileStrip", "#v9ProfilePassions"].map((s) => {
    const cs = getComputedStyle(document.querySelector(s + " .profile-tile-label"));
    return { hyphens: cs.hyphens, limite: cs.getPropertyValue("hyphenate-limit-chars"), equilibre: cs.getPropertyValue("text-wrap") || cs.getPropertyValue("text-wrap-style") };
  }));
  for (const r of regles) {
    expect(r.hyphens).toBe("auto");
    expect(r.limite).toBe("10 5 5");
    expect(r.equilibre).not.toContain("balance");
  }
  expect(errors.js, "aucune erreur JS").toEqual([]);
});

// ── ⑦ ────────────────────────────────────────────────────────────────────────
test("⑦ un rail RECRÉÉ est re-mesuré : la variable suit le nouveau nœud", async ({ page }) => {
  // La coupure d'UI-8 retire le rail, `renderProfilePassionRail` en refait un
  // AUTRE nœud. Un observateur resté sur l'ancien garderait la hauteur d'avant
  // (101 px pour 65) : la formule réserverait 36 px qui n'existent plus.
  const errors = await poser(page);
  const avant = await page.evaluate(() => Math.round(document.getElementById("v9ProfilePassions").getBoundingClientRect().height));
  expect(avant, "le rail de départ porte un titre de quatre lignes").toBeGreaterThan(95);
  await page.evaluate(() => {
    document.getElementById("v9ProfilePassions").remove();
    ["musique", "sport", "cuisine", "photo", "voyage", "danse", "art"].forEach((p, i) => { state.user.profiles[i].passion = p; });
    renderProfilePassionRail();
  });
  await page.waitForFunction(() => {
    const l = [...document.querySelectorAll("#v9ProfilePassions .profile-tile-label")].map((x) => x.textContent);
    return l.includes("Musique") && !l.includes("Passion");
  }, null, { timeout: 15000 });
  await railMesure(page);
  const m = await page.evaluate(mesurerPage);
  expect(Math.round(m.rail.h), "le nouveau rail a une ligne").toBe(65);
  expect(m.railVar, "et la formule le sait").toBe("65px");
  expect(errors.js, "aucune erreur JS").toEqual([]);
});
