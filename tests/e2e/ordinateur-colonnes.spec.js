// ═══════════════════════════════════════════════════════════════════════════
// ORDINATEUR EN COLONNES (2026-12-30) — js/ordinateur-colonnes.js, bloc
// ORDINATEUR-COLONNES de styles.css. Demande de Benjamin : « il faut retravailler
// la page web de l'app sur PC, fais une refonte complète, inspire-toi de
// LinkedIn », puis « travaille uniquement sur la version PC, on ne touche pas
// la version mobile ».
//   ① 1440 × 900 : la navigation est dans l'en-tête, la page tient en trois
//      colonnes, chaque commande de l'en-tête reste atteignable, rien ne déborde ;
//   ② les cartes disent ce que l'application sait, et chaque geste rouvre une
//      porte existante ;
//   ③ les prochaines sorties : jamais une sortie annulée, terminée, privée sans
//      moi — les vraies d'abord, les exemples seulement s'il n'y en a aucune ;
//   ④ le contenu d'un membre n'est jamais interprété ;
//   ⑤ chaque écran prend sa place ;
//   ⑥ Messages en deux volets ; la navigation referme la conversation ;
//   ⑦ les colonnes restent à l'écran quand la page défile ;
//   ⑧ entre 1024 et 1199 px la colonne de droite se retire ;
//   ⑨ le seuil, dans les deux sens : sous 1024 px, ni classe ni nœud ;
//   ⑩ le téléphone n'est pas touché ;
//   ⑪ les deux coupures rendent la disposition d'avant ; ⑪ bis sans la barre
//      V2 (UI-1 coupé), le lot ne se pose pas ;
//   ⑫ sans compte : la carte mène à l'inscription, « Partager » se retire ;
//   ⑬ les cartes suivent l'application SANS qu'on les rappelle : activités
//      arrivées du serveur, abonnement, retour arrière sur un refus ;
//   ⑭ « Passionnés à découvrir » n'est écrit qu'une fois par écran : quand la
//      colonne en porte la carte, le module du fil (UI-2) se retire.
// La disposition d'avant (menu latéral, 2026-11-14) est tenue par
// `lot51-grand-ecran.spec.js`, qui pose la coupure.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded, sansDonneesDistantes } = require("./app-helper");

const GRAND = { width: 1440, height: 900 };
const CLASSE = "passio-pc-colonnes";
const NOEUDS = "#pcGauche, #pcDroite, #pcComposer, #pcVoletVide, .pc-recherche-mot";

async function demarrer(page, taille, opts) {
  await page.setViewportSize(taille || GRAND);
  await bootOnboarded(page, undefined, 2, opts || {});
  if ((taille || GRAND).width >= 1024) await expect(page.locator("#pcGauche .pc-identite-nom")).toBeVisible();
}

// Une sortie RÉELLE (identifiant long, jamais « e<N> »), semée localement.
function sortie(champs) {
  return Object.assign({
    id: "evt_pc_colonnes_reelle_0001", title: "Sortie de la colonne", passion: "musique", emoji: "🎸",
    organizerId: "11111111-2222-4333-8444-555555555555", date: Date.now() + 2 * 86400000, time: "10:00",
    city: "Annecy", attendees: [], fromSupabase: true,
  }, champs || {});
}

function rect(page, selecteur) {
  return page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { g: Math.round(r.left), h: Math.round(r.top), d: Math.round(r.right), b: Math.round(r.bottom), l: Math.round(r.width), ht: Math.round(r.height) };
  }, selecteur);
}

test("① 1440 × 900 : navigation dans l'en-tête, trois colonnes, rien ne déborde", async ({ page }) => {
  await demarrer(page);
  const m = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { g: Math.round(b.left), h: Math.round(b.top), d: Math.round(b.right), b: Math.round(b.bottom), l: Math.round(b.width) }; };
    // Ce que l'on touche vraiment au centre d'une commande (jamais un calque posé dessus).
    const touche = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); const c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(c && (c === e || e.contains(c))); };
    const main = document.getElementById("appMain");
    return {
      classe: document.documentElement.classList.contains("passio-pc-colonnes"),
      fenetre: window.innerWidth,
      tete: r(".app-topbar"), nav: r("#appNavV2"), logo: r("#topbarFil"), recherche: r("#topbarExplorer"),
      decouvrir: r('#appNavV2 [data-screen="feed"]'), profil: r('#appNavV2 [data-screen="profiles"]'),
      cloche: r("#topbarNotifications"), menu: r("#topbarParametres"), creer: r("#appNavV2 .nav-v2-cta"),
      gauche: r("#pcGauche .pc-pile"), composer: r("#pcComposer"), ecran: r("#screen-feed"), droite: r("#pcDroite .pc-pile"),
      touches: ["#topbarFil", "#topbarExplorer", '#appNavV2 [data-screen="feed"]', '#appNavV2 [data-screen="irl"]', '#appNavV2 [data-screen="messages"]',
        '#appNavV2 [data-screen="profiles"]', "#topbarNotifications", "#topbarParametres", "#appNavV2 .nav-v2-cta"].filter((s) => !touche(s)),
      libelle: document.querySelector("#appNavV2 .nav-label").getBoundingClientRect().width > 0,
      motRecherche: (document.querySelector("#topbarExplorer .pc-recherche-mot") || {}).textContent || "",
      debordPage: document.documentElement.scrollWidth > window.innerWidth + 1,
      debordContenu: main.scrollWidth > main.clientWidth + 1,
    };
  });
  expect(m.classe).toBe(true);
  // L'en-tête : toute la largeur ; la navigation y est posée, plus de menu latéral.
  expect(m.tete.h).toBe(0);
  expect(m.tete.l).toBe(m.fenetre);
  expect(m.nav.h).toBe(0);
  expect(m.nav.b).toBe(m.tete.b);
  expect(m.libelle).toBe(true);
  // De gauche à droite, sans chevauchement : logo, recherche, destinations, cloche, menu, « Créer ».
  expect(m.logo.d).toBeLessThanOrEqual(m.recherche.g);
  expect(m.recherche.d).toBeLessThanOrEqual(m.decouvrir.g);
  expect(m.profil.d).toBeLessThanOrEqual(m.cloche.g);
  expect(m.cloche.d).toBeLessThanOrEqual(m.menu.g);
  expect(m.menu.d).toBeLessThanOrEqual(m.creer.g);
  expect(m.motRecherche.length).toBeGreaterThan(0);
  expect(m.recherche.l).toBeGreaterThanOrEqual(200);
  // Chaque commande de l'en-tête se touche pour de bon (la barre posée par-dessus ne masque rien).
  expect(m.touches).toEqual([]);
  // Trois colonnes : ma carte, le fil sous « Partager », à découvrir.
  expect(m.gauche.d).toBeLessThanOrEqual(m.ecran.g);
  expect(m.ecran.d).toBeLessThanOrEqual(m.droite.g);
  expect(m.composer.g).toBe(m.ecran.g);
  expect(m.composer.b).toBeLessThanOrEqual(m.ecran.h);        // la carte ne recouvre pas le fil
  expect(m.gauche.l).toBeGreaterThanOrEqual(200);
  expect(m.droite.l).toBeGreaterThanOrEqual(280);
  expect(m.ecran.l).toBeGreaterThanOrEqual(480);
  // La page est centrée : mêmes marges des deux côtés (à la barre de défilement près).
  expect(Math.abs(m.gauche.g - (m.fenetre - m.droite.d))).toBeLessThanOrEqual(12);
  expect(m.logo.g).toBe(m.gauche.g);
  expect(m.creer.d).toBe(m.droite.d);
  expect(m.debordPage).toBe(false);
  expect(m.debordContenu).toBe(false);
});

test("② les cartes disent ce que l'application sait, et chaque geste rouvre une porte existante", async ({ page }) => {
  await demarrer(page);
  const attendu = await page.evaluate(() => ({
    nom: state.user.general.username || state.user.name,
    passions: passionsVivantes().map((p) => passionById(p.passion).label),
    abonnements: (state.user.following || []).length,
  }));
  await expect(page.locator("#pcGauche .pc-identite-nom")).toHaveText(attendu.nom);
  await expect(page.locator("#pcGauche .pc-passions .pc-ligne-titre")).toHaveText(attendu.passions);
  await expect(page.locator("#pcGauche .pc-chiffre", { hasText: "Abonnements" }).locator(".pc-chiffre-n")).toHaveText(String(attendu.abonnements));

  // Ma carte → mon profil.
  await page.locator("#pcGauche .pc-identite-photo").click();
  await expect(page.locator("#screen-profiles")).toHaveClass(/active/);
  await expect(page.locator('#appNavV2 [data-screen="profiles"]')).toHaveClass(/active/);

  // « Partager » → le Studio.
  await page.locator('#appNavV2 [data-screen="feed"]').click();
  await page.locator("#pcComposer .pc-composer-champ").click();
  await expect(page.locator("#screen-studio")).toHaveClass(/active/);

  // Une passion → sa page (la fenêtre existante).
  await page.evaluate(() => goTo("feed"));
  await page.locator("#pcGauche .pc-passions .pc-ligne").first().click();
  await expect(page.locator("#modalBackdrop")).toHaveClass(/active/);
  await page.evaluate(() => closeModal());

  // « Voir toutes les sorties » → Rencontrer.
  await page.locator("#pcDroite .pc-sorties .pc-pied-carte").click();
  await expect(page.locator("#screen-irl")).toHaveClass(/active/);

  // Le champ de l'en-tête → Explorer, le curseur dans la recherche.
  await page.locator("#topbarExplorer").click();
  await expect(page.locator("#screen-explore")).toHaveClass(/active/);
  await expect(page.locator("#explorerSearch")).toBeFocused();
});

test("③ prochaines sorties : les vraies d'abord, jamais annulée, terminée ni privée sans moi", async ({ page }) => {
  await demarrer(page);
  // Sans sortie réelle : des exemples, et la carte le dit.
  await expect(page.locator("#pcDroite .pc-sorties .pc-note")).toBeVisible();
  expect(await page.locator("#pcDroite .pc-sortie").count()).toBeGreaterThan(0);

  const BLOQUE = "99999999-2222-4333-8444-555555555555";
  await page.evaluate(({ evs, bloque }) => {
    state.user.blocked = [bloque];
    state.seed.events = evs.concat(state.seed.events);
    PassioOrdinateur.rafraichir();
  }, { bloque: BLOQUE, evs: [
    sortie(),
    sortie({ id: "evt_pc_colonnes_annulee_0002", title: "Sortie annulée", status: "cancelled" }),
    sortie({ id: "evt_pc_colonnes_passee_0003", title: "Sortie passée", date: Date.now() - 3 * 86400000 }),
    sortie({ id: "evt_pc_colonnes_privee_0004", title: "Sortie privée", visibilite: "privee" }),
    sortie({ id: "evt_pc_colonnes_bloquee_0005", title: "Sortie d'un compte bloqué", organizerId: BLOQUE }),
  ] });
  await expect(page.locator("#pcDroite .pc-sortie .pc-ligne-titre")).toHaveText(["Sortie de la colonne"]);
  await expect(page.locator("#pcDroite .pc-sorties .pc-note")).toHaveCount(0);

  // La ligne ouvre la fiche de CETTE sortie.
  await page.locator('#pcDroite [data-pc-sortie="evt_pc_colonnes_reelle_0001"]').click();
  await expect(page.locator("#eventDetailPage")).toBeVisible();
  await expect(page.locator("#eventDetailHeroTitle")).toContainText("Sortie de la colonne");
});

test("④ le contenu d'un membre n'est jamais interprété", async ({ page }) => {
  await demarrer(page);
  const charge = '<img src=x onerror="window.__pcXss=1">';
  const HOSTILE = "aaaaaaaa-0000-4000-8000-00000000c0de", PHOTO = "aaaaaaaa-0000-4000-8000-0000000f0700", DESSIN = "aaaaaaaa-0000-4000-8000-00000000d355";
  // Une image `data:` écrite avec des guillemets et un saut de page : les deux refermeraient `url("…")`.
  const SVG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">\f<rect width="8" height="8" fill="red"/></svg>';
  // Une photo à PLUSIEURS paramètres : elle doit être demandée telle quelle. Servie ici, jamais par le réseau.
  const ADRESSE = "https://medias.passio.test/pc-colonnes-photo.png?l=1&h=2";
  const demandes = [];
  await page.route(/medias\.passio\.test\//, (route) => {
    demandes.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") });
  });
  await page.evaluate(({ charge, ev, hostile, photo, adresse, dessin, svg }) => {
    state.user.general.username = charge;
    state.user.general.bio = charge;
    state.seed.events = [ev].concat(state.seed.events);
    const base = { passion: state.user.profiles[0].passion, mood: "creation", type: "text", text: "Bonjour", comments: [], likes: 0, fromSupabase: true };
    state.supabasePosts = [
      Object.assign({ id: "post_pc_xss", authorId: hostile, authorName: charge, authorEmoji: charge, authorColor: 'red" onmouseover="window.__pcXss=1',
        authorAvatar: "javascript:window.__pcXss=1", createdAt: Date.now() }, base),
      Object.assign({ id: "post_pc_photo", authorId: photo, authorName: "Photo à paramètres", authorEmoji: "📷", authorAvatar: adresse, createdAt: Date.now() - 60000 }, base),
      Object.assign({ id: "post_pc_dessin", authorId: dessin, authorName: "Photo dessinée", authorEmoji: "🎨", authorAvatar: svg, createdAt: Date.now() - 120000 }, base),
    ];
    window._feedDomSig = null; renderFeed();
    PassioOrdinateur.rafraichir();
  }, { charge, ev: sortie({ title: charge, city: charge }), hostile: HOSTILE, photo: PHOTO, adresse: ADRESSE, dessin: DESSIN, svg: SVG });
  await expect(page.locator("#pcGauche .pc-identite-nom")).toHaveText(charge);
  await expect(page.locator("#pcDroite .pc-sortie .pc-ligne-titre").first()).toHaveText(charge);
  await expect(page.locator(`#pcDroite [data-pc-personne="${HOSTILE}"] .pc-ligne-titre`)).toHaveText(charge);
  await expect(page.locator(`#pcDroite [data-pc-personne="${PHOTO}"] .pc-ligne-titre`)).toHaveText("Photo à paramètres");
  await expect(page.locator(`#pcDroite [data-pc-personne="${DESSIN}"] .pc-ligne-titre`)).toHaveText("Photo dessinée");
  const constat = await page.evaluate(({ hostile, photo, dessin }) => {
    const bulle = (id) => document.querySelector(`#pcDroite [data-pc-personne="${id}"] .pc-bulle`);
    return {
      // La seule image admise dans les cartes est le calque de photo d'une passion, produit par l'application.
      images: document.querySelectorAll(".pc-col img:not(.passion-photo-calque), .pc-composer img").length,
      attributs: [...document.querySelectorAll(".pc-col *, .pc-composer *")].filter((e) => e.getAttributeNames().some((n) => /^on/i.test(n))).length,
      execute: window.__pcXss === 1,
      couleur: bulle(hostile).style.backgroundColor,
      fondHostile: bulle(hostile).style.backgroundImage,
      texteHostile: bulle(hostile).textContent,
      fondPhoto: getComputedStyle(bulle(photo)).backgroundImage,
      fondDessin: bulle(dessin).style.backgroundImage,
      texteDessin: bulle(dessin).textContent,
    };
  }, { hostile: HOSTILE, photo: PHOTO, dessin: DESSIN });
  expect(constat.images).toBe(0);
  expect(constat.attributs).toBe(0);
  expect(constat.execute).toBe(false);
  expect(constat.couleur).toBe("rgb(139, 92, 246)");            // couleur hostile refusée : le défaut
  // Une adresse `javascript:` n'entre pas dans le style : la bulle garde son emoji (ici, la charge, en TEXTE).
  expect(constat.fondHostile).toBe("");
  expect(constat.texteHostile).toBe(charge);
  // Une adresse sûre arrive ENTIÈRE dans le style : `&` reste `&` (`safeUrlAttr` échappe pour un attribut HTML,
  // et rien ne redécode une valeur posée par le CSSOM), et c'est bien elle que le navigateur demande.
  expect(constat.fondPhoto).toBe(`url("${ADRESSE}")`);
  await expect.poll(() => demandes.includes(ADRESSE)).toBe(true);
  expect(demandes.filter((u) => /amp;/.test(u))).toEqual([]);
  // Ce qui refermerait `url("…")` est ENCODÉ, pas retiré : le style garde l'image (sinon la bulle resterait
  // vide, sans photo ni emoji), et l'image reste la même.
  expect(constat.fondDessin).toContain("xmlns=%22http://www.w3.org/2000/svg%22");
  expect(constat.fondDessin).toContain("%0C");
  expect(constat.fondDessin).not.toMatch(/[\f\\]|"[^)]*"[^)]*"/);   // ni saut de page, ni guillemet au milieu de la valeur
  expect(constat.texteDessin).toBe("");
});

test("⑤ chaque écran prend sa place", async ({ page }) => {
  await demarrer(page);
  const place = async (ecran) => {
    await page.evaluate((e) => goTo(e), ecran);
    return page.evaluate((e) => {
      const vu = (s) => { const n = document.querySelector(s); return !!n && getComputedStyle(n).display !== "none" && n.getBoundingClientRect().width > 0; };
      const b = document.getElementById("screen-" + e).getBoundingClientRect();
      const main = document.getElementById("appMain");
      return { gauche: vu("#pcGauche"), droite: vu("#pcDroite"), composer: vu("#pcComposer"), volet: vu("#pcVoletVide"), l: Math.round(b.width), g: Math.round(b.left),
        debord: main.scrollWidth > main.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1 };
    }, ecran);
  };
  const fil = await place("feed");
  expect(fil).toMatchObject({ gauche: true, droite: true, composer: true, volet: false, debord: false });
  const profil = await place("profiles");
  expect(profil).toMatchObject({ gauche: false, droite: true, composer: false, volet: false, debord: false });
  expect(profil.l).toBeGreaterThan(fil.l);
  const rencontrer = await place("irl");
  expect(rencontrer).toMatchObject({ gauche: true, droite: false, composer: false, volet: false, debord: false });
  expect(rencontrer.l).toBeGreaterThan(fil.l);
  const explorer = await place("explore");
  expect(explorer).toMatchObject({ gauche: true, droite: false, composer: false, volet: false, debord: false });
  const studio = await place("studio");
  expect(studio).toMatchObject({ gauche: false, droite: false, composer: false, volet: false, debord: false });
  expect(studio.l).toBeLessThanOrEqual(760);
  const messages = await place("messages");
  expect(messages).toMatchObject({ gauche: false, droite: false, composer: false, volet: true, debord: false });
  // L'onglet actif suit, comme avant (c'est `goTo` qui le pose).
  await expect(page.locator('#appNavV2 [data-screen="messages"]')).toHaveClass(/active/);
});

test("⑥ Messages en deux volets ; la navigation referme la conversation", async ({ page }) => {
  await demarrer(page);
  await page.evaluate(() => {
    const convs = getConversations();
    ["c_pc_a", "c_pc_b"].forEach((id, i) => {
      if (!convs.some((c) => c.id === id)) convs.push({ id, userId: "11111111-2222-4333-8444-55555555555" + i, userName: i ? "Bruno" : "Camille", userEmoji: "🎨", userColor: "#7c3aed", unread: 0,
        messages: [{ id: "m" + i, from: "11111111-2222-4333-8444-55555555555" + i, text: i ? "Message de Bruno" : "Message de Camille", at: Date.now() - 3600000 }] });
    });
    saveConversationsNow();
    goTo("messages"); renderMessages(); openConversation("c_pc_a");
  });
  await expect(page.locator("#conv-fullpage")).toHaveClass(/active/);
  await expect(page.locator("#conv-fullpage")).toBeVisible();
  const liste = await rect(page, "#screen-messages");
  const conv = await rect(page, "#conv-fullpage");
  const tete = await rect(page, ".app-topbar");
  // La conversation à droite de la liste, sous l'en-tête, sans le recouvrir.
  expect(conv.g).toBeGreaterThanOrEqual(liste.d);
  expect(conv.h).toBeGreaterThanOrEqual(tete.b);
  expect(conv.l).toBeGreaterThan(liste.l);
  await expect(page.locator("#conv-fullpage")).toContainText("Message de Camille");
  // La liste reste cliquable à côté : une autre conversation REMPLACE la première.
  const autre = page.locator("#screen-messages").getByText("Bruno", { exact: true }).first();
  await autre.click();
  await expect(page.locator("#conv-fullpage")).toContainText("Message de Bruno");
  await expect(page.locator("#conv-fullpage")).toHaveClass(/active/);
  // Une destination de l'en-tête referme la conversation (règle du 2026-11-14, inchangée).
  await page.locator('#appNavV2 [data-screen="feed"]').click();
  await expect(page.locator("#screen-feed")).toHaveClass(/active/);
  await expect(page.locator("#conv-fullpage")).not.toHaveClass(/active/);
  await expect(page.locator("#conv-fullpage")).toBeHidden();
});

test("⑦ les colonnes restent à l'écran quand la page défile", async ({ page }) => {
  await demarrer(page);
  // Un fil long : vingt publications réelles.
  await page.evaluate(() => {
    state.supabasePosts = Array.from({ length: 20 }, (_, i) => ({ id: "post_pc_long_" + i, authorId: "bbbbbbbb-0000-4000-8000-0000000000" + String(10 + i), authorName: "Auteur " + i, authorEmoji: "🎸", authorColor: "#8b5cf6",
      passion: state.user.profiles[0].passion, mood: "creation", type: "text", text: "Publication " + i + ". ".repeat(40), createdAt: Date.now() - i * 60000, comments: [], likes: 0, fromSupabase: true }));
    window._feedDomSig = null; renderFeed();
  });
  await page.evaluate(() => { document.getElementById("appMain").scrollTop = 2600; });
  await expect.poll(() => page.evaluate(() => document.getElementById("appMain").scrollTop)).toBeGreaterThan(2000);
  const m = await page.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { h: Math.round(b.top), b: Math.round(b.bottom), ht: Math.round(b.height) }; };
    return { tete: Math.round(document.querySelector(".app-topbar").getBoundingClientRect().bottom), fenetre: window.innerHeight, gauche: r("#pcGauche .pc-pile"), droite: r("#pcDroite .pc-pile") };
  });
  // Chaque pile est encore visible : en entier si elle tient, par son pied sinon.
  [m.gauche, m.droite].forEach((pile) => {
    const tient = pile.ht <= m.fenetre - m.tete - 48;
    if (tient) expect(pile.h).toBeGreaterThanOrEqual(m.tete);
    expect(pile.b).toBeLessThanOrEqual(m.fenetre);
    expect(pile.b).toBeGreaterThan(m.tete + 100);
  });
});

test("⑧ entre 1024 et 1199 px : la colonne de droite se retire, rien ne déborde", async ({ page }) => {
  await demarrer(page, { width: 1024, height: 768 });
  const m = await page.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { g: Math.round(b.left), d: Math.round(b.right), l: Math.round(b.width) }; };
    const touche = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); const c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(c && (c === e || e.contains(c))); };
    const main = document.getElementById("appMain");
    return {
      classe: document.documentElement.classList.contains("passio-pc-colonnes"),
      droite: getComputedStyle(document.getElementById("pcDroite")).display,
      gauche: r("#pcGauche"), ecran: r("#screen-feed"), recherche: r("#topbarExplorer"), decouvrir: r('#appNavV2 [data-screen="feed"]'), creer: r("#appNavV2 .nav-v2-cta"),
      touches: ["#topbarExplorer", '#appNavV2 [data-screen="feed"]', '#appNavV2 [data-screen="profiles"]', "#topbarNotifications", "#topbarParametres", "#appNavV2 .nav-v2-cta"].filter((s) => !touche(s)),
      debord: main.scrollWidth > main.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  expect(m.classe).toBe(true);
  expect(m.droite).toBe("none");
  expect(m.gauche.d).toBeLessThanOrEqual(m.ecran.g);
  expect(m.ecran.l).toBeGreaterThanOrEqual(600);
  expect(m.recherche.d).toBeLessThanOrEqual(m.decouvrir.g);
  expect(m.recherche.l).toBeGreaterThanOrEqual(120);
  expect(m.creer.d).toBeLessThanOrEqual(1024);
  expect(m.touches).toEqual([]);
  expect(m.debord).toBe(false);
});

test("⑨ le seuil, dans les deux sens : sous 1024 px, ni classe ni nœud", async ({ page }) => {
  await demarrer(page, { width: 1023, height: 768 });
  const etat = () => page.evaluate((s) => ({ classe: document.documentElement.classList.contains("passio-pc-colonnes"), noeuds: document.querySelectorAll(s).length }), NOEUDS);
  expect(await etat()).toEqual({ classe: false, noeuds: 0 });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(etat).toEqual({ classe: true, noeuds: 5 });
  await expect(page.locator("#pcGauche .pc-identite-nom")).toBeVisible();
  await page.setViewportSize({ width: 800, height: 768 });
  await expect.poll(etat).toEqual({ classe: false, noeuds: 0 });
  // Revenu sous le seuil, la barre du bas est de retour à sa place (rien n'a été déplacé).
  const nav = await rect(page, "#appNavV2");
  expect(nav.h).toBeGreaterThan(600);
});

test("⑩ le téléphone n'est pas touché : ni classe, ni nœud, ni mot dans l'en-tête", async ({ page }) => {
  await demarrer(page, { width: 390, height: 844 });
  for (const ecran of ["feed", "profiles", "irl", "messages", "explore", "studio"]) {
    await page.evaluate((e) => goTo(e), ecran);
    const etat = await page.evaluate((s) => ({
      classe: document.documentElement.classList.contains("passio-pc-colonnes"),
      noeuds: document.querySelectorAll(s).length,
      enfants: [...document.getElementById("appMain").children].every((c) => c.classList.contains("screen")),
      service: window.PassioOrdinateur.enService(),
    }), NOEUDS);
    expect(etat).toEqual({ classe: false, noeuds: 0, enfants: true, service: false });
  }
  const m = await page.evaluate(() => {
    const nav = document.getElementById("appNavV2").getBoundingClientRect();
    const loupe = document.getElementById("topbarExplorer");
    return { navHaut: Math.round(nav.top), fenetre: window.innerHeight, loupe: Math.round(loupe.getBoundingClientRect().width), texteLoupe: (loupe.textContent || "").trim() };
  });
  expect(m.navHaut).toBeGreaterThan(m.fenetre / 2);            // la barre est en bas, comme avant
  expect(m.loupe).toBeLessThanOrEqual(44);                     // la loupe reste une icône
  expect(m.texteLoupe).toBe("");
});

test("⑪ les deux coupures rendent la disposition d'avant", async ({ page }) => {
  // Coupure en mémoire, sur une page où le lot est posé : tout est déposé.
  await demarrer(page);
  const etat = () => page.evaluate((s) => {
    const nav = document.getElementById("appNavV2").getBoundingClientRect();
    return { classe: document.documentElement.classList.contains("passio-pc-colonnes"), noeuds: document.querySelectorAll(s).length,
      navGauche: Math.round(nav.left), navHaut: Math.round(nav.top), navLargeur: Math.round(nav.width),
      enfants: [...document.getElementById("appMain").children].every((c) => c.classList.contains("screen")) };
  }, NOEUDS);
  expect((await etat()).classe).toBe(true);
  await page.evaluate(() => { window.PASSIO_PC_COLONNES = false; PassioOrdinateur.appliquer(); });
  const coupeMemoire = await etat();
  expect(coupeMemoire).toMatchObject({ classe: false, noeuds: 0, navGauche: 0, enfants: true });
  expect(coupeMemoire.navHaut).toBeGreaterThan(0);              // le menu latéral, sous l'en-tête
  expect(coupeMemoire.navLargeur).toBeGreaterThanOrEqual(200);
  expect(coupeMemoire.navLargeur).toBeLessThanOrEqual(300);

  // Coupure persistée : au rechargement, le lot ne se pose pas.
  await page.evaluate(() => { localStorage.setItem("passio_pc_colonnes", "0"); });
  await page.reload();
  await page.waitForFunction(() => { const e = document.getElementById("screen-feed"); return e && e.classList.contains("active") && typeof state !== "undefined" && !!state; });
  await page.evaluate(() => { const l = document.getElementById("landing"); if (l) l.classList.remove("active"); });
  const coupeLocale = await etat();
  expect(coupeLocale).toMatchObject({ classe: false, noeuds: 0, navGauche: 0, enfants: true });
  expect(await page.evaluate(() => window.PassioOrdinateur.actif())).toBe(false);
});

test("⑪ bis : sans la barre V2, pas de colonnes — la navigation de l'en-tête EST cette barre", async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem("passio_ui_v2", "0"); } catch (e) {} });
  await page.setViewportSize(GRAND);
  await bootOnboarded(page);
  const etat = await page.evaluate((s) => ({
    classe: document.documentElement.classList.contains("passio-pc-colonnes"), noeuds: document.querySelectorAll(s).length,
    actif: window.PassioOrdinateur.actif(), service: window.PassioOrdinateur.enService(),
    // La barre historique garde sa place de menu latéral (disposition du 2026-11-14).
    barre: (() => { const b = document.getElementById("appNav").getBoundingClientRect(); return { g: Math.round(b.left), l: Math.round(b.width), visible: b.height > 0 }; })(),
  }), NOEUDS);
  expect(etat).toMatchObject({ classe: false, noeuds: 0, actif: true, service: false });
  expect(etat.barre.visible).toBe(true);
  expect(etat.barre.g).toBe(0);
  expect(etat.barre.l).toBeLessThanOrEqual(300);
});

test("⑫ sans compte : la carte mène à l'inscription, « Partager » se retire", async ({ page }) => {
  await page.setViewportSize(GRAND);
  await sansDonneesDistantes(page);
  await page.goto("/index.html");
  await expect.poll(() => page.evaluate(() => !!(window.PassioFirstRun && PassioFirstRun.estVisiteur())), { timeout: 20000 }).toBe(true);
  await page.evaluate(() => { const l = document.getElementById("landing"); if (l) l.classList.remove("active"); });
  await expect(page.locator("#pcGauche .pc-identite-visiteur")).toBeVisible();
  await expect(page.locator("#pcGauche .pc-identite .pc-chiffres")).toHaveCount(0);
  await expect(page.locator("#pcGauche .pc-passions")).toBeHidden();
  await expect(page.locator("#pcComposer")).toBeHidden();
  await page.locator("#pcGauche .pc-identite-visiteur button", { hasText: "Créer mon compte" }).click();
  await expect(page.locator("#onboarding")).toHaveClass(/active/);
});

// Des publications RÉELLES (jamais un exemple) d'auteurs que je ne suis pas.
async function semerAuteurs(page, gens, nombre) {
  await page.evaluate(({ gens, nombre }) => {
    const passion = state.user.profiles[0].passion;
    state.supabasePosts = Array.from({ length: nombre }, (_, i) => ({
      id: "post_pc_auteur_" + i, authorId: gens[i % gens.length][0], authorName: gens[i % gens.length][1], authorEmoji: "🎸",
      passion, mood: "creation", type: "text", text: "Publication " + i, createdAt: Date.now() - i * 60000, comments: [], likes: 0, fromSupabase: true,
    }));
    window._feedDomSig = null; renderFeed();
  }, { gens, nombre });
}

test("⑬ les cartes suivent l'application sans qu'on les rappelle : sorties du serveur, état enregistré ou remplacé, abonnement, refus", async ({ page }) => {
  await demarrer(page);
  // Aucun rappel n'est fait PAR ce cas : c'est l'application qui prévient, et on le COMPTE. Une carte peut
  // aussi se repeindre par hasard (le fil bouge dans les secondes qui suivent le démarrage — c'est ce qui
  // masquait le défaut) : chaque mesure tient donc dans UN appel synchrone, où rien d'autre ne peut prévenir.
  await page.evaluate(() => {
    const vrai = PassioOrdinateur.rafraichir;
    window.__rappels = 0;
    PassioOrdinateur.rafraichir = function () { window.__rappels++; return vrai.apply(this, arguments); };
  });
  const compter = (geste, arg) => page.evaluate(({ geste, arg }) => {
    const avant = window.__rappels;
    const rendu = (0, eval)(geste)(arg);
    return { rendu, rappels: window.__rappels - avant };
  }, { geste, arg });

  // Les activités du serveur arrivent APRÈS la première peinture, pendant qu'on lit le Fil — par la fusion
  // unique de l'application. Mesuré sans le correctif, fil au repos : la carte gardait ses exemples.
  await expect(page.locator("#pcDroite .pc-sorties .pc-note")).toBeVisible();
  const arrivee = sortie();                                         // la MÊME ligne, relue plus bas
  expect(await compter("(ev) => fusionnerEvenementsServeur([ev])", arrivee)).toEqual({ rendu: true, rappels: 1 });
  await expect(page.locator("#pcDroite .pc-sortie .pc-ligne-titre")).toHaveText(["Sortie de la colonne"]);
  await expect(page.locator("#pcDroite .pc-sorties .pc-note")).toHaveCount(0);
  // La même liste relue sans changement ne prévient pas.
  expect(await compter("(ev) => fusionnerEvenementsServeur([ev])", arrivee)).toEqual({ rendu: false, rappels: 0 });

  // Tout changement de `state` finit par un enregistrement : c'est LUI qui prévient, par ses deux portes.
  expect((await compter("() => { saveState(); }")).rappels).toBe(1);
  expect((await compter("() => { saveStateNow(); }")).rappels).toBe(1);

  // Un abonnement, par l'autorité commune (`toggleFollowUser`) : il ne repeint que ses boutons.
  const LUI = "bbbbbbbb-0000-4000-8000-0000000000a1";
  await semerAuteurs(page, [[LUI, "Camille Durand"]], 1);
  const ligne = page.locator(`#pcDroite [data-pc-personne="${LUI}"]`);
  const abonnements = page.locator("#pcGauche .pc-chiffre", { hasText: "Abonnements" }).locator(".pc-chiffre-n");
  await expect(ligne).toBeVisible();
  const avant = await page.evaluate((lui) => {
    // Le verdict du serveur reste entre nos mains ; `toggleFollowUser` est inerte sans un bouton.
    window.supaFollowUser = () => new Promise((rendre) => { window.__verdictSuivi = rendre; });
    const b = document.createElement("button"); b.id = "followBtn_" + lui; b.setAttribute("data-follow-uid", lui); document.body.appendChild(b);
    return (state.user.following || []).length;
  }, LUI);
  await expect(abonnements).toHaveText(String(avant));
  const suivi = await compter("(lui) => { toggleFollowUser(lui, 'Camille Durand'); return etatSuivi(lui); }", LUI);
  expect(suivi.rendu).toBe("suivi");
  expect(suivi.rappels).toBeGreaterThanOrEqual(1);
  await expect(ligne).toHaveCount(0);                               // plus « à découvrir » : je la suis
  await expect(abonnements).toHaveText(String(avant + 1));

  // Le serveur REFUSE : l'optimiste est annulé (invariant du projet) — les cartes reviennent avec lui.
  const refus = await page.evaluate(async (lui) => {
    const a = window.__rappels;
    window.__verdictSuivi({ ok: false });
    await new Promise((r) => setTimeout(r, 0));                    // la suite de la promesse a tourné
    return { etat: etatSuivi(lui), rappels: window.__rappels - a };
  }, LUI);
  expect(refus.etat).toBe("aucun");
  expect(refus.rappels).toBeGreaterThanOrEqual(1);
  await expect(ligne).toBeVisible();
  await expect(abonnements).toHaveText(String(avant));

  // Les abonnements LUS EN BASE (démarrage, autre appareil) : la fusion, puis l'enregistrement — comme app-08n.
  const lus = await compter("(lui) => { const applique = _fusionnerSuivisServeur([lui], false); if (applique) saveState(); return applique; }", LUI);
  expect(lus).toEqual({ rendu: true, rappels: 1 });
  await expect(ligne).toHaveCount(0);
  await expect(abonnements).toHaveText(String(avant + 1));

  // L'état REMPLACÉ par celui du serveur (hydratation, rejeu d'une file hors ligne) n'enregistre rien : il
  // prévient lui-même. Ici le serveur connaît un abonnement de plus.
  const AUTRE = "cccccccc-0000-4000-8000-0000000000b1";
  const remplace = await compter(`(autre) => {
    const copie = _syncableState();
    copie.user = Object.assign({}, copie.user, { following: (copie.user.following || []).concat([autre]) });
    _applyUserState(copie);
    return (state.user.following || []).includes(autre);
  }`, AUTRE);
  expect(remplace).toEqual({ rendu: true, rappels: 1 });
  await expect(abonnements).toHaveText(String(avant + 2));

  // La peinture ne se rappelle pas elle-même, MÊME si une aide lue par un peintre enregistrait l'état (une
  // normalisation paresseuse, un jour) : sans la garde, une peinture toutes les 60 ms, sans fin. Mesuré :
  // 1 lecture avec la garde ; la borne laisse la place à trois appels étrangers (chacun en ajoute deux), pas à
  // une boucle (14 en 900 ms sans la garde).
  const lectures = await page.evaluate(async () => {
    const vraie = window.allEvents; let n = 0;
    window.allEvents = function () { n++; saveState(); return vraie.apply(this, arguments); };
    PassioOrdinateur.rafraichir();
    await new Promise((r) => setTimeout(r, 900));
    window.allEvents = vraie;
    return n;
  });
  expect(lectures).toBeGreaterThanOrEqual(1);                       // la carte des sorties a bien été peinte
  expect(lectures).toBeLessThanOrEqual(8);
});

test("⑭ « Passionnés à découvrir » n'est écrit qu'une fois : la colonne le porte, le module du fil se retire", async ({ page }) => {
  await demarrer(page);
  const lire = () => page.evaluate(() => {
    const vu = (n) => !!n && getComputedStyle(n).display !== "none" && n.getBoundingClientRect().height > 0;
    const module = document.querySelector('#feedList [data-v2-module="people"]');
    return { pose: !!module, module: vu(module), carte: vu(document.querySelector("#pcDroite .pc-gens")) };
  });
  // Rien que des exemples dans le fil : la carte n'a personne de réel à proposer, le module du fil reste.
  await expect.poll(lire).toEqual({ pose: true, module: true, carte: false });

  // Des passionnés réels : la colonne porte la carte, le module du fil — toujours POSÉ — ne s'affiche plus.
  await semerAuteurs(page, [["bbbbbbbb-0000-4000-8000-0000000000a1", "Camille Durand"], ["bbbbbbbb-0000-4000-8000-0000000000a2", "Hugo Perrin"],
    ["bbbbbbbb-0000-4000-8000-0000000000a3", "Inès Faure"]], 5);
  await expect(page.locator("#pcDroite .pc-personne .pc-ligne-titre")).toHaveText(["Camille Durand", "Hugo Perrin", "Inès Faure"]);
  await expect.poll(lire).toEqual({ pose: true, module: false, carte: true });
  expect(await page.locator("#appMain :is(h2, h3)", { hasText: "Passionnés à découvrir" }).evaluateAll((ns) => ns.filter((n) => n.getClientRects().length).length)).toBe(1);

  // Sous 1200 px la colonne de droite n'existe pas : le module du fil est le seul, il revient.
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(lire).toEqual({ pose: true, module: true, carte: false });

  // Coupé, le lot ne retire rien au fil.
  await page.setViewportSize(GRAND);
  await expect.poll(lire).toEqual({ pose: true, module: false, carte: true });
  await page.evaluate(() => { window.PASSIO_PC_COLONNES = false; PassioOrdinateur.appliquer(); });
  await expect.poll(() => page.evaluate(() => {
    const module = document.querySelector('#feedList [data-v2-module="people"]');
    return { module: !!module && getComputedStyle(module).display !== "none", carte: !!document.querySelector("#pcDroite") };
  })).toEqual({ module: true, carte: false });
});
