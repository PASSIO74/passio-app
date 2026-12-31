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
//
// LA FENÊTRE ÉTROITE D'UN ORDINATEUR (2026-12-30, soir — « quand la fenêtre est
// petite il y a encore la formule mobile ») :
//   ⑮ 980 px sur un ordinateur (la fenêtre de la capture) : la disposition du
//      site, pas la colonne de téléphone ;
//   ⑯ de 860 à 500 px : une colonne, l'en-tête tient, chaque commande se touche
//      et mène quelque part ; ⑯ bis : à toutes les largeurs, de part et d'autre
//      de chaque seuil ;
//   ⑰ Messages en un volet, la navigation referme la conversation ; ⑰ bis en deux
//      volets à 860 px ;
//   ⑱ les seuils (499, 500, 1024 px) et la réécriture des requêtes de largeur,
//      défaite à l'identique ;
//   ⑲ un téléphone et une tablette ne changent pas — écran de téléphone, ou
//      écran d'ordinateur SANS souris ;
//   ⑳ les deux coupures ;
//   ㉑ une construction qui échoue ne laisse ni classe ni feuille réécrite ;
//   ㉒ une feuille qui arrive après coup (reprise d'intégrité) est réécrite aussi ;
//   ㉓ l'accueil sur une colonne ; ㉔ l'écran qui change sans franchir un seuil ;
//   ㉕ la souris qui s'en va puis revient.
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

// ═════════════════════════════════════════════════════════════════════════════
// LA FENÊTRE ÉTROITE D'UN ORDINATEUR (2026-12-30, soir)
// Demande de Benjamin, capture à l'appui (l'application installée, dans une
// fenêtre de 980 px) : « ça marche en grand écran mais quand la fenêtre est
// petite il y a encore la formule mobile, fais en sorte que ça fonctionne même
// en petit écran ».
// Un ORDINATEUR, pour le module : une souris ET un écran d'ordinateur (l'écran,
// pas la fenêtre). Dans un contexte d'essai sans option `screen`, l'écran EST
// la fenêtre : tous les cas d'avant — et toutes les autres suites — restent
// donc des téléphones et des tablettes sous 1024 px, sans rien y changer.
// ═════════════════════════════════════════════════════════════════════════════
const ETROIT = "passio-pc-etroit";
const COMMANDES = ["#topbarFil", "#topbarExplorer", '#appNavV2 [data-screen="feed"]', '#appNavV2 [data-screen="irl"]', '#appNavV2 [data-screen="messages"]',
  '#appNavV2 [data-screen="profiles"]', "#topbarNotifications", "#topbarParametres", "#appNavV2 .nav-v2-cta"];

// Ce qui fait la disposition, lu dans la page.
function disposition(page) {
  return page.evaluate(({ classe, etroit, noeuds, commandes }) => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { g: Math.round(b.left), h: Math.round(b.top), d: Math.round(b.right), b: Math.round(b.bottom), l: Math.round(b.width) }; };
    const vu = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; };
    const touche = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); const c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(c && (c === e || e.contains(c))); };
    const racine = document.documentElement, main = document.getElementById("appMain");
    const boites = commandes.map((s) => r(s));
    // Deux commandes de l'en-tête ne se recouvrent jamais (de gauche à droite, dans l'ordre).
    const chevauchements = boites.slice(1).filter((b, i) => b.g < boites[i].d - 0.5).length;
    return {
      colonnes: racine.classList.contains(classe), etroit: racine.classList.contains(etroit), noeuds: document.querySelectorAll(noeuds).length,
      fenetre: window.innerWidth, coque: r(".app-shell").l, tete: r(".app-topbar"), nav: r("#appNavV2"),
      gauche: vu("#pcGauche"), droite: vu("#pcDroite"), composer: r("#pcComposer"), fil: r("#screen-feed"),
      intouchables: commandes.filter((s) => !touche(s)), chevauchements, dernier: boites[boites.length - 1].d, ecartLogo: boites[1].g - boites[0].d,
      libelles: document.querySelector('#appNavV2 [data-screen="feed"] .nav-label').getBoundingClientRect().width > 0,
      debord: racine.scrollWidth > window.innerWidth + 1 || main.scrollWidth > main.clientWidth + 1,
    };
  }, { classe: CLASSE, etroit: ETROIT, noeuds: NOEUDS, commandes: COMMANDES });
}
// Tous les textes de requêtes `@media` de la feuille, dans l'ordre.
function requetes(page) {
  return page.evaluate(() => {
    const vus = [];
    const marcher = (regles) => { for (const r of regles) { if (r.media && r.cssRules) vus.push(r.media.mediaText); if (r.cssRules) marcher(r.cssRules); } };
    for (const f of document.styleSheets) { try { marcher(f.cssRules); } catch (e) {} }
    return vus;
  });
}
// ⚠️ `page.setViewportSize` remet l'ÉCRAN à la taille de la fenêtre : Playwright range
// `screen: viewport` à chaque appel, option `screen` du contexte ou non (mesuré : `screen.width`
// valait 735 après l'appel, pas 1920). Une fenêtre étroite sur un grand écran se demande donc
// au navigateur lui-même — le projet `local` est Chromium, comme `profil-ergonomie` qui lui parle déjà.
const sessions = new WeakMap();
const GRAND_ECRAN = { width: 1920, height: 1080 };
async function fenetre(page, largeur, hauteur, ecran) {
  if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
  await sessions.get(page).send("Emulation.setDeviceMetricsOverride", {
    width: largeur, height: hauteur || 760, deviceScaleFactor: 1, mobile: false, screenWidth: (ecran || GRAND_ECRAN).width, screenHeight: (ecran || GRAND_ECRAN).height,
  });
}
async function demarrerOrdinateur(page, largeur, hauteur) {
  await fenetre(page, largeur, hauteur);
  await bootOnboarded(page, undefined, 2, {});
  // La prémisse, mesurée : sans elle, le cas passerait au vert sur un « téléphone ».
  expect(await page.evaluate(() => [window.innerWidth, window.screen.width, matchMedia("(hover: hover) and (pointer: fine)").matches])).toEqual([largeur, GRAND_ECRAN.width, true]);
}
// L'allure de la navigation de l'en-tête : les propriétés que la pilule flottante du téléphone
// (`@media (max-width: 1023px)`, bloc NAV-PILULE) réécrit toutes. Si une seule de ces règles
// restait en vigueur dans la fenêtre étroite, l'en-tête ne serait plus celui du grand écran.
function allure(page) {
  return page.evaluate(() => {
    const lire = (s, props, pseudo) => { const cs = getComputedStyle(document.querySelector(s), pseudo || null); return props.map((p) => cs.getPropertyValue(p)); };
    return {
      barre: lire("#appNavV2", ["position", "z-index", "height", "padding-top", "padding-left", "column-gap", "align-items", "border-top-left-radius", "border-top-width", "background-color", "box-shadow", "backdrop-filter", "margin-top", "margin-bottom"]),
      actif: lire("#appNavV2 .nav-v2-item.active", ["height", "min-height", "padding-top", "row-gap", "border-top-left-radius", "color", "background-color", "transition-property"]),
      autre: lire("#appNavV2 .nav-v2-item:not(.active):not(.nav-v2-cta)", ["height", "border-top-left-radius", "color", "background-color"]),
      libelle: lire("#appNavV2 .nav-v2-item.active .nav-label", ["display", "font-size"]),
      icone: lire("#appNavV2 .nav-v2-item.active .nav-icon", ["width", "height", "transform"]),
      trait: lire("#appNavV2 .nav-v2-item.active .nav-icon svg", ["width", "height", "stroke-width"]),
      creer: lire("#appNavV2 .nav-v2-cta .nav-icon", ["width", "height", "margin-top", "border-top-left-radius", "box-shadow"]),
      apres: lire("#appMain", ["content", "display", "height"], "::after"),
      marque: lire("#appNavV2 .nav-v2-item.active", ["content", "display"], "::before"),
    };
  });
}
// Messages : la liste, le volet vide, la conversation.
function volets(page) {
  return page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { g: Math.round(b.left), d: Math.round(b.right), l: Math.round(b.width) }; };
    const vide = document.getElementById("pcVoletVide");
    return { liste: r("#screen-messages"), vide: !!vide && getComputedStyle(vide).display !== "none", conv: r("#conv-fullpage"), ouverte: document.getElementById("conv-fullpage").classList.contains("active") };
  });
}
async function semerConversation(page) {
  await page.evaluate(() => {
    const convs = getConversations();
    convs.unshift({ id: "c_pc_etroit", userId: "u2", userName: "Clara Jensen", userEmoji: "🚴", userColor: "#8b5cf6", messages: [{ from: "them", text: "Bonjour", time: Date.now() - 60000 }], unread: 0 });
    saveConversations();
    goTo("messages"); renderMessages();
  });
}
// Rencontrer, panneau Filtres : l'écart entre les bords du pied « Afficher N résultats » et
// ceux de l'écran. Le pied est posé sur la coque, hors de l'écran : il se cale par ses
// propres règles — sur la colonne de gauche au-delà de 900 px, sur le bord en dessous.
async function piedFiltres(page) {
  await page.evaluate(() => goTo("irl"));
  await page.locator("#irlToolsBtn").click();
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute("data-v4a5-vue"))).toBe("filtres");
  return page.evaluate(() => {
    const p = document.querySelector(".v4a5-pied").getBoundingClientRect(), e = document.getElementById("screen-irl").getBoundingClientRect();
    return { affiche: getComputedStyle(document.querySelector(".v4a5-pied")).display !== "none" && p.width > 0, gauche: Math.round(p.left - e.left), droite: Math.round(p.right - e.right) };
  });
}
const TELEPHONE = (t) => /^\(max-width: (1023|599)px\)/.test(t) || / and \(max-width: (1023|599)px\)/.test(t);
const ORDINATEUR = (t) => /\(min-width: 1024px\)/.test(t);

test.describe("ordinateur, fenêtre étroite", () => {

  test("⑮ 980 px sur un ordinateur (la fenêtre de la capture) : la disposition du site, pas la colonne de téléphone", async ({ page }) => {
    await demarrerOrdinateur(page, 980);
    await expect(page.locator("#pcGauche .pc-identite-nom")).toBeVisible();
    const m = await disposition(page);
    expect(m.colonnes).toBe(true);
    expect(m.etroit).toBe(true);
    expect(await page.evaluate(() => PassioOrdinateur.etroit())).toBe(true);
    // La coque prend la fenêtre (elle faisait 440 px, au milieu, avec la barre en bas).
    expect(m.coque).toBe(980);
    expect(m.tete.h).toBe(0);
    expect(m.tete.l).toBe(980);
    // La navigation est dans l'en-tête, avec ses libellés.
    expect(m.nav.h).toBe(0);
    expect(m.nav.b).toBe(m.tete.b);
    expect(m.libelles).toBe(true);
    expect(m.intouchables).toEqual([]);
    expect(m.chevauchements).toBe(0);
    // Deux colonnes, comme entre 1024 et 1199 px : ma carte, puis le fil sous « Partager ».
    expect(m.gauche).toBe(true);
    expect(m.droite).toBe(false);
    expect(m.composer.g).toBeGreaterThan(220);
    expect(m.fil.g).toBe(m.composer.g);
    expect(m.debord).toBe(false);
    // Rencontrer, panneau Filtres : le pied a les bords de l'écran (à droite de ma carte).
    expect(await piedFiltres(page)).toEqual({ affiche: true, gauche: 0, droite: 0 });
  });

  for (const largeur of [860, 735, 620, 500]) {
    test(`⑯ ${largeur} px sur un ordinateur : une colonne, l'en-tête tient, chaque commande se touche`, async ({ page }) => {
      await demarrerOrdinateur(page, largeur);
      await expect(page.locator("#pcComposer")).toBeVisible();
      const m = await disposition(page);
      expect(m.colonnes).toBe(true);
      expect(m.etroit).toBe(true);
      expect(m.coque).toBe(largeur);
      expect(m.nav.h).toBe(0);
      expect(m.nav.b).toBe(m.tete.b);
      // Une seule colonne : la carte de gauche s'est retirée à son tour, le fil garde une largeur de lecture.
      expect(m.gauche).toBe(false);
      expect(m.droite).toBe(false);
      expect(m.fil.l).toBeLessThanOrEqual(680);
      expect(m.fil.g).toBe(m.composer.g);
      expect(m.fil.g).toBeGreaterThanOrEqual(12);
      expect(Math.abs((m.fil.g + m.fil.d) - (largeur - 10))).toBeLessThanOrEqual(2);   // centré (10 px de barre de défilement)
      // L'en-tête : tout y est, rien ne se recouvre, rien ne sort de la fenêtre.
      expect(m.intouchables).toEqual([]);
      expect(m.chevauchements).toBe(0);
      expect(m.ecartLogo).toBeGreaterThanOrEqual(8);
      expect(m.dernier).toBeLessThanOrEqual(largeur);
      expect(m.libelles).toBe(largeur >= 620);                    // sous 620 px, les destinations n'ont plus que leur icône
      expect(m.debord).toBe(false);
      // Chaque destination mène à son écran, et l'écran tient dans la fenêtre.
      for (const ecran of ["irl", "messages", "profiles", "feed"]) {
        await page.locator(`#appNavV2 [data-screen="${ecran}"]`).click();
        await expect(page.locator(`#screen-${ecran}`)).toHaveClass(/active/);
        const e = await page.evaluate((id) => {
          const b = document.getElementById(id).getBoundingClientRect(), main = document.getElementById("appMain");
          return { g: Math.round(b.left), d: Math.round(b.right), debord: main.scrollWidth > main.clientWidth + 1 };
        }, "screen-" + ecran);
        expect(e.g).toBeGreaterThanOrEqual(0);
        expect(e.d).toBeLessThanOrEqual(largeur);
        expect(e.debord).toBe(false);
      }
      // La loupe ouvre Explorer ; le nom accessible des commandes reste là quand leur libellé s'efface.
      await page.locator("#topbarExplorer").click();
      await expect(page.locator("#screen-explore")).toHaveClass(/active/);
      const noms = await page.evaluate((cs) => cs.map((s) => { const e = document.querySelector(s); return (e.getAttribute("aria-label") || e.textContent || "").trim().length > 0; }), COMMANDES);
      expect(noms.every(Boolean)).toBe(true);
      // La fiche d'une activité garde sa colonne de lecture, alignée sur son image : dans la
      // feuille, cette règle ne commence qu'à 900 px (le contenu s'étirait d'un bord à l'autre).
      await page.evaluate((ev) => { state.seed.events = [ev].concat(state.seed.events); openEventDetails(ev.id); }, sortie());
      await expect(page.locator("#eventDetailPage")).toBeVisible();
      await expect(page.locator("#eventDetailHeroTitle")).toContainText("Sortie de la colonne");
      const fiche = await page.evaluate(() => {
        const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { g: Math.round(b.left), d: Math.round(b.right), l: Math.round(b.width) }; };
        return { image: r("#eventDetailHero"), contenu: r("#eventDetailContent"), pied: r("#eventDetailCta"), bouton: r("#eventDetailCta .btn, #eventDetailCta button") };
      });
      // Une colonne de 680 px au plus, au milieu de la fenêtre ; l'image et le contenu ont les mêmes bords.
      expect(fiche.contenu.l).toBe(Math.min(680, largeur - 32));
      expect(Math.abs(fiche.contenu.g - (largeur - fiche.contenu.d))).toBeLessThanOrEqual(1);
      expect(Math.abs(fiche.image.g - fiche.contenu.g)).toBeLessThanOrEqual(1);
      expect(Math.abs(fiche.image.d - fiche.contenu.d)).toBeLessThanOrEqual(1);
      // Le pied ne s'étire pas plus que la colonne, et son bouton reste entre les bords du contenu.
      expect(fiche.pied.l).toBe(Math.min(680, largeur));
      expect(Math.abs(fiche.pied.g - (largeur - fiche.pied.d))).toBeLessThanOrEqual(1);
      expect(fiche.bouton.g).toBeGreaterThanOrEqual(fiche.contenu.g - 1);
      expect(fiche.bouton.d).toBeLessThanOrEqual(fiche.contenu.d + 1);
      // La feuille de confirmation reste au milieu de la fenêtre, comme les autres fenêtres du
      // site (sous 600 px la feuille d'origine la collait en bas, coins du bas à angle droit).
      const conf = await page.evaluate(() => {
        ouvrirFeuilleConfirmation({ titre: "Quitter cette sortie ?", actions: [{ libelle: "Quitter", agir: function () {} }] });
        const f = document.querySelector("#feuilleConfirmation .feuille-conf"), b = f.getBoundingClientRect();
        const m = { haut: Math.round(b.top), bas: Math.round(window.innerHeight - b.bottom), rayon: getComputedStyle(f).borderBottomLeftRadius, g: Math.round(b.left), d: Math.round(b.right) };
        window._fermerFeuilleConf();
        return m;
      });
      expect(Math.abs(conf.haut - conf.bas)).toBeLessThanOrEqual(2);
      expect(conf.rayon).toBe("20px");
      expect(conf.g).toBeGreaterThanOrEqual(0);
      expect(conf.d).toBeLessThanOrEqual(largeur);
      // Rencontrer, panneau Filtres : le pied « Afficher N résultats » a les bords de l'écran.
      // Il se calait sur la colonne de gauche, qui n'est plus là : à 500 px il ne couvrait que
      // la moitié droite (contre-revue du 31/12).
      await page.evaluate(() => closeEventDetail());
      expect(await piedFiltres(page)).toEqual({ affiche: true, gauche: 0, droite: 0 });
    });
  }

  test("⑯ bis de 500 à 1023 px, de part et d'autre de chaque seuil : l'en-tête tient à toutes les largeurs", async ({ page }) => {
    await demarrerOrdinateur(page, 980);
    await expect(page.locator("#pcComposer")).toBeVisible();
    // Chaque seuil de la feuille (559, 619, 719, 759, 799, 899) des deux côtés, les bornes, et l'entre-deux.
    const defauts = [];
    for (const largeur of [500, 506, 530, 559, 560, 590, 619, 620, 660, 719, 720, 740, 759, 760, 780, 799, 800, 850, 899, 900, 940, 1000, 1023]) {
      await fenetre(page, largeur);
      await expect.poll(async () => (await disposition(page)).coque).toBe(largeur);
      const m = await disposition(page);
      const ecran = await rect(page, "#screen-feed");
      if (!m.etroit || !m.colonnes) defauts.push(largeur + " : hors service");
      if (m.intouchables.length) defauts.push(largeur + " : intouchable " + m.intouchables.join(" "));
      if (m.chevauchements) defauts.push(largeur + " : " + m.chevauchements + " chevauchement(s)");
      if (m.ecartLogo < 8) defauts.push(largeur + " : la loupe colle au logo (" + m.ecartLogo + " px)");
      if (m.dernier > largeur) defauts.push(largeur + " : « Créer » sort de la fenêtre");
      if (m.debord) defauts.push(largeur + " : la page déborde");
      if (m.nav.h !== 0 || m.nav.b !== m.tete.b) defauts.push(largeur + " : la navigation a quitté l'en-tête");
      if (ecran.g < 0 || ecran.d > largeur) defauts.push(largeur + " : le fil sort de la fenêtre");
      if (m.gauche !== (largeur >= 900)) defauts.push(largeur + " : colonne de gauche " + (m.gauche ? "présente" : "absente"));
      if (m.libelles !== (largeur >= 620)) defauts.push(largeur + " : libellés " + (m.libelles ? "présents" : "absents"));
    }
    expect(defauts).toEqual([]);
  });

  test("⑰ Messages dans une fenêtre de 735 px : un volet, et la navigation referme la conversation", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await semerConversation(page);
    // Un seul volet : la liste prend la page, le volet vide n'existe pas à cette largeur.
    let v = await volets(page);
    expect(v.vide).toBe(false);
    expect(v.liste.l).toBeGreaterThan(600);
    // La conversation recouvre la liste, sous l'en-tête, dans la fenêtre.
    await page.evaluate(() => openConversation("c_pc_etroit"));
    await expect(page.locator("#conv-fullpage")).toHaveClass(/active/);
    await expect.poll(async () => (await volets(page)).conv.g).toBeLessThanOrEqual(24);
    v = await volets(page);
    expect(v.conv.d).toBeLessThanOrEqual(735);
    expect(v.conv.l).toBeGreaterThan(600);
    const haut = await rect(page, "#conv-fullpage");
    expect(haut.h).toBeGreaterThanOrEqual(60);                      // sous l'en-tête : la navigation reste là…
    // Un brouillon reste dans le champ…
    await page.locator("#convFpInput").click();
    await page.keyboard.type("un brouillon qui reste");
    // … donc un clic sur une destination referme la conversation (règle de `goTo`, comme au-delà de 1024 px).
    await page.locator('#appNavV2 [data-screen="feed"]').click();
    await expect(page.locator("#screen-feed")).toHaveClass(/active/);
    await expect(page.locator("#conv-fullpage")).not.toHaveClass(/active/);
    // Refermée, elle SORT du cadre par la droite, champ rempli compris : c'est ce que lit
    // `saisieEnCours` (pwa-detect.js) avant de laisser passer une mise à jour.
    await expect.poll(async () => (await rect(page, "#convFpInput")).g).toBeGreaterThanOrEqual(735);
    expect(await page.evaluate(() => document.getElementById("convFpInput").value)).toBe("un brouillon qui reste");
  });

  test("⑰ bis Messages dans une fenêtre de 860 px : deux volets, la conversation à droite de la liste", async ({ page }) => {
    await demarrerOrdinateur(page, 860);
    await semerConversation(page);
    // Deux volets : la liste (300 px à cette largeur), et le volet de droite qui dit qu'il est vide.
    let v = await volets(page);
    expect(v.vide).toBe(true);
    expect(v.liste.l).toBe(300);
    expect(v.liste.g).toBeGreaterThanOrEqual(20);
    await page.evaluate(() => openConversation("c_pc_etroit"));
    await expect(page.locator("#conv-fullpage")).toHaveClass(/active/);
    // La conversation se pose sur le volet de droite : ni sur la liste, ni hors de la fenêtre.
    await expect.poll(async () => (await volets(page)).conv.d).toBeLessThanOrEqual(860);
    v = await volets(page);
    expect(v.conv.g).toBeGreaterThanOrEqual(v.liste.d);
    expect(v.conv.g - v.liste.d).toBeLessThanOrEqual(24);
    expect(v.conv.l).toBeGreaterThan(450);
    // La liste reste lisible et cliquable à côté.
    expect(await page.evaluate(() => { const e = document.querySelector("#screen-messages"), b = e.getBoundingClientRect(); const c = document.elementFromPoint(b.left + 40, b.top + 40); return !!c && e.contains(c); })).toBe(true);
    await page.locator('#appNavV2 [data-screen="irl"]').click();
    await expect(page.locator("#screen-irl")).toHaveClass(/active/);
    await expect(page.locator("#conv-fullpage")).not.toHaveClass(/active/);
  });

  test("㉓ l'accueil dans une fenêtre de 735 px : une colonne, les boutons avant les arguments", async ({ page }) => {
    await fenetre(page, 735);
    await sansDonneesDistantes(page);
    await page.goto("/index.html");
    await expect.poll(() => page.evaluate(() => !!(window.PassioFirstRun && PassioFirstRun.estVisiteur())), { timeout: 20000 }).toBe(true);
    expect(await page.evaluate(() => [window.innerWidth, window.screen.width, matchMedia("(hover: hover) and (pointer: fine)").matches])).toEqual([735, GRAND_ECRAN.width, true]);
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("passio-pc-etroit"))).toBe(true);
    // La page d'entrée, affichée : elle ne s'ouvre plus d'elle-même à la première visite.
    await page.evaluate(() => { const o = document.getElementById("onboarding"); if (o) o.classList.remove("active"); document.getElementById("landing").classList.add("active"); });
    await expect(page.locator("#landingCreerCompteBtn")).toBeVisible();
    const m = await page.evaluate(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { g: Math.round(b.left), h: Math.round(b.top), d: Math.round(b.right), b: Math.round(b.bottom), l: Math.round(b.width) }; };
      const page = document.getElementById("landing");
      return { tete: r("#landing .landing-header"), hero: r("#landing .landing-hero"), cta: r("#landing .landing-cta"), piliers: r("#landing .landing-pillars"), creer: r("#landingCreerCompteBtn"), debord: page.scrollWidth > page.clientWidth + 1 };
    });
    // Une colonne, dans l'ordre de lecture : l'en-tête, le titre, les boutons, puis les arguments
    // (au-delà de 1024 px, les arguments sont une seconde colonne, à côté du titre).
    expect(m.hero.h).toBeGreaterThanOrEqual(m.tete.b);
    expect(m.cta.h).toBeGreaterThanOrEqual(m.hero.b);
    expect(m.piliers.h).toBeGreaterThanOrEqual(m.cta.b);
    for (const partie of [m.tete, m.hero, m.cta, m.piliers]) {
      expect(partie.g).toBe(m.tete.g);
      expect(partie.l).toBeLessThanOrEqual(560);
      expect(partie.d).toBeLessThanOrEqual(735 - 24);
    }
    expect(m.tete.g).toBeGreaterThanOrEqual(24);
    expect(Math.abs(m.tete.g - (735 - m.tete.d))).toBeLessThanOrEqual(12);      // au milieu (barre de défilement comprise)
    expect(m.creer.l).toBe(m.cta.l);                                             // le bouton prend la colonne
    expect(m.debord).toBe(false);
  });

  test("㉔ l'écran change sans qu'un seuil de fenêtre soit franchi (autre moniteur, zoom) : le point est refait", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    // La même fenêtre à un pixel près, sur un écran de 800 px : ce n'est plus un ordinateur. Aucune
    // des trois requêtes du module ne bouge (ni 500, ni 1024 px, ni la souris) — seul l'écran.
    await fenetre(page, 736, 760, { width: 800, height: 600 });
    await expect.poll(async () => (await disposition(page)).colonnes).toBe(false);
    let m = await disposition(page);
    expect([m.etroit, m.noeuds]).toEqual([false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
    expect(m.nav.h).toBeGreaterThan(600);
    const feuille = await requetes(page);
    expect(feuille.filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);
    expect(feuille.filter((x) => x === "not all" || x === "all")).toEqual([]);
    // De retour sur le grand écran, toujours sans franchir un seuil : la disposition du site revient.
    await fenetre(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    m = await disposition(page);
    expect([m.colonnes, m.coque, m.nav.h]).toEqual([true, 735, 0]);
  });

  test("㉕ la souris s'en va puis revient (clavier détaché, rattaché) : la formule tablette, puis de nouveau le site", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    const origine = await page.evaluate(() => { window.PASSIO_PC_ETROIT = false; PassioOrdinateur.appliquer(); return null; });
    expect(origine).toBe(null);
    const feuilleDuFichier = await requetes(page);
    await page.evaluate(() => { delete window.PASSIO_PC_ETROIT; PassioOrdinateur.appliquer(); });
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    // Plus de souris : le pointeur principal devient le doigt. Ni la fenêtre ni l'écran ne bougent.
    await sessions.get(page).send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await expect.poll(() => page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)).toBe(false);   // la prémisse
    await expect.poll(async () => (await disposition(page)).colonnes).toBe(false);
    let m = await disposition(page);
    expect([m.etroit, m.noeuds]).toEqual([false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
    expect(await requetes(page)).toEqual(feuilleDuFichier);
    expect(await page.evaluate(() => [window.innerWidth, window.screen.width])).toEqual([735, GRAND_ECRAN.width]);
    // La souris revient : la disposition du site aussi.
    await sessions.get(page).send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await expect.poll(() => page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)).toBe(true);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    m = await disposition(page);
    expect([m.colonnes, m.coque, m.nav.h]).toEqual([true, 735, 0]);
  });

  test("⑱ les seuils (499, 500, 1024 px) : la réécriture des requêtes de largeur est défaite à l'identique", async ({ page }) => {
    // Au-delà de 1024 px rien n'est réécrit : la feuille est celle du fichier.
    await demarrerOrdinateur(page, 1300, 800);
    await expect(page.locator("#pcGauche .pc-identite-nom")).toBeVisible();
    const origine = await requetes(page);
    expect(origine.filter(ORDINATEUR).length).toBeGreaterThanOrEqual(6);
    expect(origine.filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);
    let m = await disposition(page);
    expect([m.colonnes, m.etroit]).toEqual([true, false]);
    const allureLarge = await allure(page);

    // 1023 px : la fenêtre étroite. Plus une requête ne dit « ordinateur » ou « téléphone » par la largeur.
    await fenetre(page, 1023, 800);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    const etroites = await requetes(page);
    expect(etroites.length).toBe(origine.length);
    expect(etroites.filter(ORDINATEUR)).toEqual([]);
    expect(etroites.filter(TELEPHONE)).toEqual([]);
    expect(etroites.filter((t) => t === "not all").length).toBe(origine.filter(TELEPHONE).length);
    m = await disposition(page);
    expect([m.colonnes, m.noeuds, m.coque]).toEqual([true, 5, 1023]);
    // Et l'en-tête est CELUI du grand écran, propriété par propriété : aucune règle de la
    // pilule flottante du téléphone n'y a laissé sa marque.
    expect(await allure(page)).toEqual(allureLarge);

    // 500 px : encore la disposition du site.
    await fenetre(page, 500, 800);
    await expect.poll(async () => (await disposition(page)).coque).toBe(500);
    expect((await disposition(page)).etroit).toBe(true);

    // 499 px : la formule téléphone, même sur un ordinateur — et la feuille du fichier, à l'identique.
    await fenetre(page, 499, 800);
    await expect.poll(async () => (await disposition(page)).colonnes).toBe(false);
    m = await disposition(page);
    expect([m.etroit, m.noeuds]).toEqual([false, 0]);
    expect(m.nav.h).toBeGreaterThan(600);                           // la barre est revenue en bas
    expect(await requetes(page)).toEqual(origine);

    // Le plancher dans l'autre sens : 620 px, la disposition du site revient.
    await fenetre(page, 620, 800);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    m = await disposition(page);
    expect([m.colonnes, m.coque, m.nav.h]).toEqual([true, 620, 0]);
    expect((await requetes(page)).filter(TELEPHONE)).toEqual([]);

    // Retour au large : les colonnes, sans la classe étroite, feuille toujours à l'identique.
    await fenetre(page, 1300, 800);
    await expect.poll(async () => (await disposition(page)).noeuds).toBe(5);
    m = await disposition(page);
    expect([m.colonnes, m.etroit]).toEqual([true, false]);
    expect(await requetes(page)).toEqual(origine);
  });

  test("㉑ une construction qui échoue dans la fenêtre étroite ne laisse rien : ni classe, ni feuille réécrite", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    // La feuille du fichier, lue disposition déposée.
    await page.evaluate(() => { window.PASSIO_PC_ETROIT = false; PassioOrdinateur.appliquer(); });
    const origine = await requetes(page);
    expect(origine.filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);
    expect(origine.filter((t) => t === "not all" || t === "all")).toEqual([]);
    // La coupure levée, la feuille est réécrite — puis la construction casse (un nœud qu'on ne peut pas créer).
    const apres = await page.evaluate((noeuds) => {
      const creer = document.createElement;
      document.createElement = function (balise) { if (balise === "aside") throw new Error("panne voulue"); return creer.apply(document, arguments); };
      delete window.PASSIO_PC_ETROIT;
      let rendu;
      try { rendu = PassioOrdinateur.appliquer(); } finally { document.createElement = creer; }
      const racine = document.documentElement;
      return { rendu, classes: [racine.classList.contains("passio-pc-colonnes"), racine.classList.contains("passio-pc-etroit")], noeuds: document.querySelectorAll(noeuds).length };
    }, NOEUDS);
    expect(apres).toEqual({ rendu: false, classes: [false, false], noeuds: 0 });
    // Une feuille réécrite sans la classe qui porte la disposition, ce serait un écran cassé : elle est rendue.
    expect(await requetes(page)).toEqual(origine);
    const m = await disposition(page);
    expect(m.coque).toBeLessThanOrEqual(540);
    expect(m.nav.h).toBeGreaterThan(600);
  });

  test("㉒ une feuille qui arrive après coup (la reprise d'intégrité de la production) est réécrite à son tour", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    const FEUILLE = 'link[rel="stylesheet"][href^="styles.css"]';
    // ① La production REMPLACE le <link> de la feuille quand un cache en gardait une autre
    // version (scripts/build.js, étape 2) : un second <link> se charge, puis le premier s'en va.
    await page.evaluate((sel) => new Promise((ok, ko) => {
      const ancien = document.querySelector(sel);
      const neuf = document.createElement("link");
      const adresse = ancien.getAttribute("href");
      neuf.rel = "stylesheet";
      neuf.href = adresse + (adresse.indexOf("?") > -1 ? "&" : "?") + "reprise=1";
      neuf.onload = () => { ancien.remove(); ok(); };
      neuf.onerror = () => ko(new Error("feuille non chargée"));
      ancien.parentNode.insertBefore(neuf, ancien.nextSibling);
    }), FEUILLE);
    expect(await page.locator(FEUILLE).count()).toBe(1);
    // La feuille qui reste est réécrite à son tour : la disposition tient debout.
    let feuille = await requetes(page);
    expect(feuille.length).toBeGreaterThan(40);
    expect(feuille.filter(ORDINATEUR)).toEqual([]);
    expect(feuille.filter(TELEPHONE)).toEqual([]);
    let m = await disposition(page);
    expect([m.colonnes, m.etroit, m.coque, m.nav.h]).toEqual([true, true, 735, 0]);
    expect(m.intouchables).toEqual([]);
    expect(m.chevauchements).toBe(0);
    expect(m.debord).toBe(false);

    // ② Aucune feuille lisible : pas de fenêtre étroite (une classe sans ses règles, ce serait un écran cassé)…
    const adresse = await page.evaluate((sel) => {
      const l = document.querySelector(sel), a = l.getAttribute("href");
      l.remove();
      PassioOrdinateur.appliquer();
      return a;
    }, FEUILLE);
    m = await page.evaluate(() => [document.documentElement.classList.contains("passio-pc-colonnes"), document.documentElement.classList.contains("passio-pc-etroit")]);
    expect(m).toEqual([false, false]);
    // … et dès qu'elle arrive, sans rien demander au module : la disposition du site.
    await page.evaluate((a) => new Promise((ok, ko) => {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = a;
      l.onload = () => ok(); l.onerror = () => ko(new Error("feuille non chargée"));
      document.head.appendChild(l);
    }), adresse);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    m = await disposition(page);
    expect([m.colonnes, m.coque, m.nav.h]).toEqual([true, 735, 0]);
    feuille = await requetes(page);
    expect(feuille.filter(ORDINATEUR)).toEqual([]);
    expect(feuille.filter(TELEPHONE)).toEqual([]);
    // Sortie de la fenêtre étroite : la feuille présente retrouve son texte.
    await fenetre(page, 1300, 800);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(false);
    feuille = await requetes(page);
    expect(feuille.filter(ORDINATEUR).length).toBeGreaterThanOrEqual(6);
    expect(feuille.filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);
    expect(feuille.filter((x) => x === "not all" || x === "all")).toEqual([]);
  });

  test("⑳ les deux coupures : la fenêtre étroite retrouve la formule téléphone, le grand écran garde ses colonnes", async ({ page }) => {
    await demarrerOrdinateur(page, 735);
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    // ① La coupure de la fenêtre étroite seule (celle de la console et des essais).
    await page.evaluate(() => { window.PASSIO_PC_ETROIT = false; PassioOrdinateur.appliquer(); });
    let m = await disposition(page);
    expect([m.colonnes, m.etroit, m.noeuds]).toEqual([false, false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);                       // la colonne de téléphone
    expect(m.nav.h).toBeGreaterThan(600);                           // la barre en bas
    expect((await requetes(page)).filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);   // la feuille du fichier
    // Au-delà de 1024 px, cette coupure-là ne retire rien.
    await fenetre(page, 1300, 800);
    await expect.poll(async () => (await disposition(page)).noeuds).toBe(5);
    expect((await disposition(page)).etroit).toBe(false);
    // Levée : la fenêtre étroite revient.
    await fenetre(page, 735);
    await page.evaluate(() => { delete window.PASSIO_PC_ETROIT; PassioOrdinateur.appliquer(); });
    await expect.poll(async () => (await disposition(page)).etroit).toBe(true);
    // ② La même, par la clé de stockage : elle survit au rechargement.
    await page.evaluate(() => localStorage.setItem("passio_pc_etroit", "0"));
    await page.reload();
    await page.waitForFunction(() => typeof state !== "undefined" && state && state.user && !!window.PassioOrdinateur);
    m = await disposition(page);
    expect([m.colonnes, m.etroit, m.noeuds]).toEqual([false, false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
    // ③ La coupure du lot entier retire tout, à toute largeur.
    await page.evaluate(() => { localStorage.removeItem("passio_pc_etroit"); localStorage.setItem("passio_pc_colonnes", "0"); });
    await page.reload();
    await page.waitForFunction(() => typeof state !== "undefined" && state && state.user && !!window.PassioOrdinateur);
    m = await disposition(page);
    expect([m.colonnes, m.etroit, m.noeuds]).toEqual([false, false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
  });
});

// Un téléphone et une tablette ne changent pas. Sans option `screen`, l'écran du
// contexte est sa fenêtre : c'est un écran de téléphone ou de tablette.
for (const largeur of [735, 820, 1000]) {
  test(`⑲ ${largeur} px, écran de la même largeur (téléphone, tablette) : la formule d'avant, la feuille intacte`, async ({ page }) => {
    await demarrer(page, { width: largeur, height: 900 });
    const m = await disposition(page);
    expect([m.colonnes, m.etroit, m.noeuds]).toEqual([false, false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
    expect(m.nav.h).toBeGreaterThan(700);                           // la barre du bas, à sa place
    expect(await page.evaluate(() => [PassioOrdinateur.enService(), PassioOrdinateur.etroit()])).toEqual([false, false]);
    const feuille = await requetes(page);
    expect(feuille.filter(ORDINATEUR).length).toBeGreaterThanOrEqual(6);
    expect(feuille.filter(TELEPHONE).length).toBeGreaterThanOrEqual(8);
    expect(feuille.filter((t) => t === "not all" || t === "all")).toEqual([]);
  });
}
test.describe("écran d'ordinateur sans souris", () => {
  // Une tablette en fenêtre partagée, un ordinateur tactile sans souris : le doigt, pas le pointeur fin.
  test.use({ hasTouch: true });
  test("⑲ bis 735 px, grand écran mais au doigt : la formule d'avant", async ({ page }) => {
    await fenetre(page, 735, 900);
    await bootOnboarded(page, undefined, 2, {});
    expect(await page.evaluate(() => [window.innerWidth, window.screen.width, matchMedia("(hover: hover) and (pointer: fine)").matches])).toEqual([735, 1920, false]);
    const m = await disposition(page);
    expect([m.colonnes, m.etroit, m.noeuds]).toEqual([false, false, 0]);
    expect(m.coque).toBeLessThanOrEqual(540);
    expect(m.nav.h).toBeGreaterThan(700);
  });
});

