// ═══════════════════════════════════════════════════════════════════════════
// GIF : KLIPY À LA PLACE DE GIPHY (2026-11-09)
//
// Tenor a fermé son API le 2026-06-30 ; la clé Giphy « beta » plafonnait à 100
// appels par heure pour TOUTE l'app, et sa clé de production est devenue payante.
// KLIPY reprend l'API de Tenor à l'identique sur api.klipy.com (clé de production
// gratuite, sur demande). Le vrai `passioFetchGifs`, le réseau tenu par
// `page.route` : aucun appel ne part vers KLIPY.
//
// ① une recherche part vers api.klipy.com/v2/search avec la clé, la langue et le filtre ;
// ② sans requête : les tendances, /v2/featured ;
// ③ les résultats gardent l'ordre rendu, sans rien y mêler (exigence de KLIPY) ;
// ④ API en échec ou vide : la liste locale, et l'échec n'est pas gardé en cache ;
// ⑤ le champ de recherche dit « Rechercher sur KLIPY » (exigence de KLIPY), partout ;
// ⑥ une URL de média KLIPY s'affiche en image dans un commentaire ;
// ⑥ bis l'aperçu des commentaires (carte du fil, carte d'activité) peint le GIF aussi ;
// ⑦ la configuration et la CSP : KLIPY appelé, Tenor parti, Giphy en réserve ;
// ⑧ sur un téléphone de 390 px, le panneau tient dans l'écran (il débordait à gauche,
//    vu sur la vidéo de démonstration : « Rechercher sur KLIPY » était coupé).
// ═══════════════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const RACINE = path.join(__dirname, "..", "..");
const lire = (f) => fs.readFileSync(path.join(RACINE, f), "utf8");

// Une réponse de la forme réelle (mesurée le 2026-11-09 sur /v2/search) : `results`,
// `next`, et pour chaque GIF `media_formats.{gif,tinygif}.url` sur static.klipy.com.
function reponse(n, prefixe) {
  return {
    results: Array.from({ length: n }, (_, i) => ({
      id: String(1000 + i),
      media_formats: {
        gif: { url: `https://static.klipy.com/ii/${prefixe}${i}/gros.gif`, dims: [498, 498] },
        tinygif: { url: `https://static.klipy.com/ii/${prefixe}${i}/petit.gif`, dims: [220, 220] },
      },
    })),
    next: "Mg==",
  };
}

async function brancher(page, repondre) {
  const demandes = [];
  await page.route("https://api.klipy.com/**", async (route) => {
    demandes.push(route.request().url());
    await repondre(route);
  });
  return demandes;
}

test("① une recherche part vers api.klipy.com/v2/search, avec la clé, la langue et le filtre", async ({ page }) => {
  await bootOnboarded(page);
  const demandes = await brancher(page, (route) => route.fulfill({ json: reponse(3, "chat") }));
  const r = await page.evaluate(async () => ({ urls: await passioFetchGifs("chat noir", 3), cle: window.PASSIO_GIF_API.key }));
  expect(demandes.length).toBe(1);
  const u = new URL(demandes[0]);
  expect(u.origin + u.pathname).toBe("https://api.klipy.com/v2/search");
  expect(u.searchParams.get("key")).toBe(r.cle);
  expect(u.searchParams.get("q")).toBe("chat noir");
  expect(u.searchParams.get("limit")).toBe("3");
  expect(u.searchParams.get("media_filter")).toBe("tinygif,gif");
  expect(u.searchParams.get("locale")).toBe("fr_FR");
  expect(u.searchParams.get("country")).toBe("FR");
  expect(u.searchParams.get("contentfilter")).toBe("medium");
  // La petite version, telle que l'API la rend (URL gardée intacte).
  expect(r.urls).toEqual([0, 1, 2].map((i) => `https://static.klipy.com/ii/chat${i}/petit.gif`));
});

test("② sans requête : les tendances, /v2/featured, sans paramètre de recherche", async ({ page }) => {
  await bootOnboarded(page);
  const demandes = await brancher(page, (route) => route.fulfill({ json: reponse(2, "tendance") }));
  const urls = await page.evaluate(() => passioFetchGifs("", 2));
  expect(demandes.length).toBe(1);
  const u = new URL(demandes[0]);
  expect(u.origin + u.pathname).toBe("https://api.klipy.com/v2/featured");
  expect(u.searchParams.has("q")).toBe(false);
  expect(urls).toEqual(["https://static.klipy.com/ii/tendance0/petit.gif", "https://static.klipy.com/ii/tendance1/petit.gif"]);
});

test("③ les résultats gardent l'ordre rendu, sans rien y mêler ; sans `tinygif`, la grande version", async ({ page }) => {
  await bootOnboarded(page);
  const corps = reponse(4, "ordre");
  corps.results.reverse();
  delete corps.results[1].media_formats.tinygif;
  await brancher(page, (route) => route.fulfill({ json: corps }));
  const r = await page.evaluate(async () => ({ urls: await passioFetchGifs("ordre", 4), locale: PASSIO_DEFAULT_GIFS }));
  expect(r.urls).toEqual([
    "https://static.klipy.com/ii/ordre3/petit.gif",
    "https://static.klipy.com/ii/ordre2/gros.gif",
    "https://static.klipy.com/ii/ordre1/petit.gif",
    "https://static.klipy.com/ii/ordre0/petit.gif",
  ]);
  // Aucun GIF de la liste locale (Giphy) dans une grille KLIPY.
  for (const u of r.urls) expect(r.locale).not.toContain(u);
});

test("④ API en échec ou vide : la liste locale ; un échec n'est pas gardé en cache", async ({ page }) => {
  await bootOnboarded(page);
  let mode = "500";
  const demandes = await brancher(page, (route) => {
    if (mode === "500") return route.fulfill({ status: 500, json: { error: "panne" } });
    if (mode === "coupe") return route.abort("internetdisconnected");
    if (mode === "vide") return route.fulfill({ json: { results: [], next: "" } });
    return route.fulfill({ json: reponse(2, "retour") });
  });
  const r = await page.evaluate(async () => {
    const out = {};
    out.locale = PASSIO_DEFAULT_GIFS.slice(0, 5);
    out.refus = await passioFetchGifs("refus", 5);
    return out;
  });
  // Aucune image de secours sans crédit (2026-12-22) : la grille est vide, elle ne va pas chez Giphy.
  expect(r.locale).toEqual([]);
  expect(r.refus).toEqual(r.locale);
  mode = "coupe";
  expect(await page.evaluate(() => passioFetchGifs("coupe", 5))).toEqual(r.locale);
  // Une panne réseau arme la pause d'une minute (un 429 sans en-tête CORS s'y lit pareil).
  expect(await page.evaluate(() => _gifPauseJusqua - Date.now())).toBeGreaterThan(55 * 1000);
  await page.evaluate(() => { _gifPauseJusqua = 0; });
  mode = "vide";
  expect(await page.evaluate(() => passioFetchGifs("vide", 5))).toEqual(r.locale);
  // La même recherche que le refus, l'API revenue : elle repart, et rend KLIPY.
  mode = "ok";
  const apres = await page.evaluate(() => passioFetchGifs("refus", 5));
  expect(apres).toEqual(["https://static.klipy.com/ii/retour0/petit.gif", "https://static.klipy.com/ii/retour1/petit.gif"]);
  expect(demandes.filter((d) => d.includes("q=refus")).length).toBe(2);
});

test("④ bis quota épuisé (429) : plus d'appel pendant une minute — la liste locale, sans requête, mais le cache reste servi ; ensuite, ça repart", async ({ page }) => {
  await bootOnboarded(page);
  let quota = false;
  const demandes = await brancher(page, (route) => quota
    ? route.fulfill({ status: 429, json: { error: "rate limit" } })
    : route.fulfill({ json: reponse(1, "rendu") }));
  const r = await page.evaluate(async () => {
    const locale = PASSIO_DEFAULT_GIFS.slice(0, 4);
    const enCache = await passioFetchGifs("chat", 4); // reçu avant le quota : en cache
    return { locale, enCache };
  });
  expect(r.enCache).toEqual(["https://static.klipy.com/ii/rendu0/petit.gif"]);
  quota = true;
  const p = await page.evaluate(async () => {
    const premier = await passioFetchGifs("quota", 4);
    // Chaque frappe suivante, pendant la pause : rien ne part.
    const pendant = [await passioFetchGifs("quotas", 4), await passioFetchGifs("quota d", 4), await passioFetchGifs("", 4)];
    // Ce qui est déjà en cache reste servi : la pause ne remplace pas KLIPY par la liste locale.
    const cache = await passioFetchGifs("chat", 4);
    return { premier, pendant, cache, pause: _gifPauseJusqua - Date.now() };
  });
  expect(p.premier).toEqual(r.locale);
  for (const x of p.pendant) expect(x).toEqual(r.locale);
  expect(p.cache).toEqual(r.enCache);
  expect(demandes.length).toBe(2);
  expect(p.pause).toBeGreaterThan(55 * 1000);
  expect(p.pause).toBeLessThanOrEqual(60 * 1000);
  // La minute passée (simulée), l'API est rappelée.
  quota = false;
  const apres = await page.evaluate(() => { _gifPauseJusqua = 0; return passioFetchGifs("quota", 4); });
  expect(apres).toEqual(["https://static.klipy.com/ii/rendu0/petit.gif"]);
  expect(demandes.length).toBe(3);
});

test("⑤ le champ de recherche dit « Rechercher sur KLIPY » — le panneau générique, celui de la messagerie, et partout dans le code", async ({ page }) => {
  await bootOnboarded(page);
  await brancher(page, (route) => route.fulfill({ json: reponse(1, "champ") }));
  const r = await page.evaluate(() => {
    const out = { fonction: passioGifPlaceholder() };
    const p = passioGifPanel({ id: "banc-gif", onPick: () => {} });
    out.panneau = p && p.querySelector("input[type=search]").placeholder;
    if (p) p.remove();
    const champ = document.getElementById("gifSearchInput");
    const panneauConv = document.getElementById("convEmojiPanel");
    if (champ && panneauConv) {
      panneauConv._gifFilled = false;
      panneauConv.classList.remove("open");
      toggleEmojiPanel();
      out.messagerie = champ.placeholder;
      toggleEmojiPanel();
    }
    // Sans clé, on ne prétend pas chercher sur KLIPY.
    const cle = window.PASSIO_GIF_API.key;
    window.PASSIO_GIF_API.key = "";
    out.sansCle = passioGifPlaceholder();
    window.PASSIO_GIF_API.key = cle;
    return out;
  });
  expect(r.fonction).toBe("Rechercher sur KLIPY");
  expect(r.panneau).toBe("Rechercher sur KLIPY");
  expect(r.messagerie).toBe("Rechercher sur KLIPY");
  expect(r.sansCle).toBe("Rechercher un GIF…");
  // Les deux autres champs (commentaires ×2) lisent la même fonction. La réaction GIF
  // d'une bobine a été RETIRÉE (LOT-14, BOB-C18 : elle n'écrivait que dans l'état local).
  const app04 = lire("js/app-04-comments-shop.js");
  expect((app04.match(/search\.placeholder = \(typeof passioGifPlaceholder === "function"\) \? passioGifPlaceholder\(\)/g) || []).length).toBe(2);
  expect(lire("js/app-05-config-profil.js")).not.toMatch(/showGifPickerForReelComment/);
  for (const f of ["js/app-04-comments-shop.js", "js/app-05-config-profil.js", "js/emoji-misc.js"]) {
    expect(lire(f), f).not.toMatch(/placeholder\s*=\s*"Rechercher un GIF…"|placeholder="Rechercher un GIF…"/);
  }
});

test("⑥ une URL de média KLIPY s'affiche en image dans un commentaire", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => ({
    gif: _looksLikeMediaUrl("https://static.klipy.com/ii/0db853ad/c3/0d/Nyw5JNwc.gif"),
    sansExtension: _looksLikeMediaUrl("https://static2.klipy.com/ii/0db853ad/c3/0d/Nyw5JNwc"),
    page: _looksLikeMediaUrl("https://klipy.com/gifs/chat"),
  }));
  expect(r.gif).toBe(true);
  expect(r.sansExtension).toBe(true);
  // Une page du site n'est pas un média : seul l'hôte des médias compte.
  expect(r.page).toBe(false);
});

test("⑧ sur un téléphone de 390 px, le panneau GIF tient dans l'écran — messagerie, commentaire, centré", async ({ page }) => {
  await bootOnboarded(page);
  await brancher(page, (route) => route.fulfill({ json: reponse(8, "ecran") }));
  const r = await page.evaluate(async () => {
    const positions = {
      messagerie: "bottom:120px;right:20px;",                // showGifPickerForMessage
      commentaire: "left:" + (window.innerWidth - 420) + "px;top:120px;", // l'ancien calcul, négatif
      centre: "left:50%;bottom:84px;transform:translateX(-50%);",
      basHorsEcran: "left:20px;top:" + (window.innerHeight - 40) + "px;",
    };
    const out = { largeur: window.innerWidth, hauteur: window.innerHeight };
    for (const [nom, position] of Object.entries(positions)) {
      const p = passioGifPanel({ id: "banc-" + nom, position, onPick: () => {} });
      const b = p.getBoundingClientRect();
      const c = p.querySelector("input[type=search]").getBoundingClientRect();
      out[nom] = { gauche: b.left, droite: b.right, haut: b.top, bas: b.bottom, champGauche: c.left, champDroite: c.right };
      p.remove();
    }
    return out;
  });
  expect(r.largeur).toBe(390);
  for (const nom of ["messagerie", "commentaire", "centre", "basHorsEcran"]) {
    const b = r[nom];
    expect(b.gauche, nom).toBeGreaterThanOrEqual(8);
    expect(b.droite, nom).toBeLessThanOrEqual(r.largeur - 8);
    expect(b.haut, nom).toBeGreaterThanOrEqual(8);
    expect(b.bas, nom).toBeLessThanOrEqual(r.hauteur - 8);
    // « Rechercher sur KLIPY » est lisible en entier.
    expect(b.champGauche, nom).toBeGreaterThanOrEqual(8);
    expect(b.champDroite, nom).toBeLessThanOrEqual(r.largeur - 8);
  }
});

// ⑥ bis (2026-12-11) — sur la CARTE DU FIL et la carte d'activité, l'aperçu des
// commentaires écrivait l'adresse du GIF en clair (« https://static.klipy.com/ii/35ccce… »)
// alors que la discussion le peignait en image. Vu sur téléphone par Benjamin.
test("⑥ bis l'aperçu des commentaires (fil, activité) peint le GIF, jamais son adresse", async ({ page }) => {
  await bootOnboarded(page);
  const GIF = "https://static.klipy.com/ii/35ccce3d852f7995dd2da/aa/bb/Nyw5JNwc";
  const r = await page.evaluate((gif) => {
    const post = Object.assign({}, state.seed.posts[0], {
      comments: [
        { id: "c_gif_apercu", authorId: "me", text: gif, createdAt: Date.now(), likes: 0, likedBy: [], replies: [] },
        { id: "c_txt_apercu", authorId: "me", text: "Super <b>atelier</b> " + gif, createdAt: Date.now(), likes: 0, likedBy: [], replies: [] },
      ],
    });
    const boite = document.createElement("div");
    boite.innerHTML = renderPostHTML(post);
    const lire = (id) => {
      const n = boite.querySelector('[data-commentid="' + id + '"] .comment-text');
      return { texte: n.textContent.trim(), img: n.querySelector("img") ? (n.querySelector("img").getAttribute("src") || n.querySelector("img").getAttribute("data-pj") || "x") : null, gras: !!n.querySelector("b") };
    };
    window._eventCommentsCache = window._eventCommentsCache || {};
    window._eventCommentsCache.ev_gif_apercu = [{ id: "ec_1", authorId: "me", author: "Ben", text: gif, at: Date.now() }];
    const ev = document.createElement("div");
    ev.innerHTML = _evCommentsInlineHtml("ev_gif_apercu");
    return {
      gif: lire("c_gif_apercu"), txt: lire("c_txt_apercu"),
      evImg: !!ev.querySelector(".ev-cmt-preview img"), evTexte: ev.querySelector(".ev-cmt-preview").textContent,
      hostile: _texteApercuCommentaire('https://media.giphy.com/a" onerror="window.__pwn()'),
      // Un aperçu se charge sans geste : seul l'HÔTE d'un fournisseur de GIF y est admis.
      tiers: _estGifApercu("https://traceur.example/p.png"),
      chemin: _estGifApercu("https://traceur.example/giphy.com/x.gif"),
      suivi: _estGifApercu(gif + " regarde ça"),
      src: (boite.querySelector('[data-commentid="c_gif_apercu"] .comment-text img') || {}).outerHTML || "",
    };
  }, GIF);
  expect(r.gif.img, "le GIF est une image dans l'aperçu du fil").toBeTruthy();
  expect(r.gif.texte).toBe("");
  // Un texte qui CONTIENT une adresse reste du texte, échappé.
  expect(r.txt.img).toBeNull();
  expect(r.txt.gras).toBe(false);
  expect(r.evImg, "le GIF est une image dans l'aperçu d'une activité").toBe(true);
  expect(r.evTexte).not.toContain("klipy");
  expect(r.hostile).not.toMatch(/"\s*onerror=/);
  expect(r.src).toContain(GIF);
  expect(r.tiers, "une image d'un hôte quelconque reste du texte dans l'aperçu").toBe(false);
  expect(r.chemin, "le nom du fournisseur dans le CHEMIN ne suffit pas").toBe(false);
  expect(r.suivi, "une adresse suivie de texte reste du texte").toBe(false);
});

test("⑦ configuration et CSP : KLIPY appelé, Tenor parti, Giphy en réserve", async () => {
  const src = lire("js/emoji-misc.js");
  expect(src).toMatch(/provider: "klipy",/);
  expect(src).toMatch(/key: "[A-Za-z0-9]{64}", \/\/ clé Web KLIPY/);
  expect(src).not.toMatch(/tenor\.googleapis\.com/);
  for (const f of ["netlify.toml", "_headers"]) {
    const csp = lire(f);
    expect(csp, f).toMatch(/connect-src[^;"]*https:\/\/api\.klipy\.com/);
    expect(csp, f).not.toMatch(/tenor\.googleapis\.com/);
    expect(csp, f).toMatch(/connect-src[^;"]*https:\/\/api\.giphy\.com/);
  }
});

test("⑧ messagerie : API en panne, la grille le dit et la prochaine ouverture redemande", async ({ page }) => {
  await bootOnboarded(page);
  await brancher(page, (route) => route.fulfill({ status: 500, json: {} }));
  const r = await page.evaluate(async () => {
    const p = document.getElementById("convEmojiPanel") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "convEmojiPanel" }));
    if (!document.getElementById("gifGrid")) p.appendChild(Object.assign(document.createElement("div"), { id: "gifGrid" }));
    p._gifFilled = true;
    window._fillEmojiGifGrid("panne");
    await new Promise((f) => setTimeout(f, 800));
    return { texte: document.getElementById("gifGrid").textContent, rempli: p._gifFilled };
  });
  expect(r).toEqual({ texte: "Aucun GIF trouvé", rempli: false });
});
