// ═══════════════════════════════════════════════════════════════════════════
// CONTENUS PLEINE LARGEUR, SANS BORDURE CLAIRE (2026-12-22)
// Demande de Benjamin, capture du fil à l'appui : « fais en sorte que tous les
// contenus prennent toute la largeur, je ne veux pas de bordure blanche, pareil
// sur les profils ». Bloc CSS `CONTENU-SANS-BORDURE`.
// ⚠️ Mesurer la boîte de l'<img> ne suffit pas : elle faisait DÉJÀ la largeur de
// l'écran, c'est l'image DEDANS (`contain`) qui était plus étroite. On calcule
// donc la largeur réellement PEINTE.
//   ① photos 3:4, 9:16, 4:5 et paysage : peintes d'un bord à l'autre et entières,
//      dans le fil, mon profil, un profil visité et la page d'une publication ;
//   ② une image démesurée est coupée, jamais bordée ;
//   ③ la barre de défilement ne prend plus de place ;
//   ④ grille Photos du profil bord à bord ;
//   ⑤ vidéo verticale : pas de plafond qui la réduit ;
//   ⑥ repartage : la photo citée va aussi d'un bord à l'autre.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const image = (w, h) => "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="' + w + '" height="' + h + '" fill="#7c3aed"/></svg>');

async function peindre(page, lieu, w, h) {
  await page.evaluate(({ img, lieu }) => {
    document.querySelectorAll('.post[data-postid="csb"]').forEach((e) => e.remove());
    const p = Object.assign(JSON.parse(JSON.stringify(state.seed.posts[0])), { id: "csb", type: "photo", image: img, video: "", cover: false, text: "Une merveille !", createdAt: Date.now() });
    state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
    if (lieu === "feed") goTo("feed");
    if (lieu === "profil") goTo("profiles");
    if (lieu === "visite" && !document.getElementById("visitedContent")) openUserProfile(state.seed.posts.find((x) => x.authorId && x.authorId !== MY_UID).authorId);
    if (lieu === "page") openPost("csb");
  }, { img: image(w, h), lieu });
  const hote = { feed: "#feedList", profil: "#myPosts", visite: "#visitedContent", page: "#postDetailContent" }[lieu];
  await page.waitForSelector(hote, { state: "attached" });
  if (lieu !== "page") await page.evaluate((hote) => {
    const p = state.userPosts.find((x) => x.id === "csb");
    document.querySelectorAll('.post[data-postid="csb"]').forEach((e) => e.remove());
    document.querySelector(hote).insertAdjacentHTML("afterbegin", renderPostHTML(p));
  }, hote);
  const sel = hote + ' > .post[data-postid="csb"] .post-media img';
  await page.waitForFunction((s) => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, sel);
  return page.evaluate((s) => {
    const i = document.querySelector(s), r = i.getBoundingClientRect(), fit = getComputedStyle(i).objectFit;
    const ech = fit === "contain" ? Math.min(r.width / i.naturalWidth, r.height / i.naturalHeight) : Math.max(r.width / i.naturalWidth, r.height / i.naturalHeight);
    return { vw: innerWidth, gauche: r.left, peinte: Math.min(r.width, i.naturalWidth * ech), hauteurPeinte: i.naturalHeight * ech, hauteur: r.height };
  }, sel);
}

test.describe("téléphone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const lieu of ["feed", "profil", "visite", "page"]) {
    test("① " + lieu + " : photo pleine largeur et entière", async ({ page }) => {
      await bootOnboarded(page);
      for (const [w, h] of [[900, 1200], [1080, 1920], [800, 1000], [1200, 800]]) {
        const m = await peindre(page, lieu, w, h);
        const quoi = lieu + " " + w + "x" + h;
        expect(Math.abs(m.gauche), quoi + " bord gauche").toBeLessThan(1);
        expect(Math.abs(m.peinte - m.vw), quoi + " largeur peinte").toBeLessThan(1);
        expect(Math.abs(m.hauteurPeinte - m.hauteur), quoi + " entière").toBeLessThan(2);
      }
    });
  }

  test("② une image démesurée est coupée, jamais bordée", async ({ page }) => {
    await bootOnboarded(page);
    const m = await peindre(page, "feed", 400, 4000);
    expect(Math.abs(m.peinte - m.vw)).toBeLessThan(1);
    expect(m.hauteur).toBeLessThanOrEqual(m.vw * 2.2 + 1);
  });

  test("③ la barre de défilement ne prend pas de largeur", async ({ page }) => {
    await bootOnboarded(page);
    const d = await page.evaluate(() => {
      const e = document.getElementById("appMain");
      return { perdu: e.offsetWidth - e.clientWidth, barre: getComputedStyle(e).scrollbarWidth };
    });
    expect(d).toEqual({ perdu: 0, barre: "none" });
  });

  test("④ grille Photos du profil bord à bord", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate((img) => {
      const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
      state.userPosts = [1, 2, 3].map((n) => Object.assign({}, base, { id: "csb_g" + n, type: "photo", image: img, video: "", createdAt: Date.now() - n }));
      goTo("profiles");
      const sel = _profileTabSel(); sel.clear(); sel.add("photos");
      renderProfileContent();
      const c = document.querySelectorAll("#myPosts > div > div");
      return { n: c.length, g: c[0].getBoundingClientRect().left, d: c[2].getBoundingClientRect().right, vw: innerWidth };
    }, image(600, 600));
    expect(m.n).toBe(3);
    expect(Math.abs(m.g)).toBeLessThan(1);
    expect(Math.abs(m.d - m.vw)).toBeLessThan(1);
  });

  test("⑤ vidéo verticale : pas de plafond qui la réduit", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate(() => {
      const p = Object.assign(JSON.parse(JSON.stringify(state.seed.posts[0])), { id: "csb_v", type: "video", image: "", cover: false, video: "https://exemple.invalid/v.mp4", createdAt: Date.now() });
      goTo("feed");
      document.getElementById("feedList").insertAdjacentHTML("afterbegin", renderPostHTML(p));
      const v = document.querySelector('#feedList > .post[data-postid="csb_v"] video');
      v.style.aspectRatio = "9 / 16"; // la proportion qu'apporteraient les métadonnées
      const r = v.getBoundingClientRect();
      return { l: r.left, w: r.width, h: r.height, vw: innerWidth };
    });
    expect(Math.abs(m.l)).toBeLessThan(1);
    expect(Math.abs(m.w - m.vw)).toBeLessThan(1);
    expect(Math.abs(m.h - m.w * 16 / 9)).toBeLessThan(2);
  });

  test("⑥ repartage : la photo citée va d'un bord à l'autre", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate(async (img) => {
      const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
      const source = Object.assign({}, base, { id: "csb_src", type: "photo", image: img, video: "", cover: false, createdAt: Date.now() });
      const p = Object.assign({}, base, { id: "csb_rep", text: "", image: "", sharedReel: "csb_src", createdAt: Date.now() });
      state.userPosts = (state.userPosts || []).concat([source, p]);
      goTo("feed");
      document.getElementById("feedList").insertAdjacentHTML("afterbegin", renderPostHTML(p));
      const i = document.querySelector('#feedList > .post[data-postid="csb_rep"] .post-citee .post-media img');
      if (!i) return null;
      i.loading = "eager";
      await i.decode();
      const r = i.getBoundingClientRect();
      return { l: r.left, w: r.width, h: r.height, vw: innerWidth };
    }, image(900, 1200));
    expect(m).not.toBeNull();
    expect(Math.abs(m.l)).toBeLessThan(1);
    expect(Math.abs(m.w - m.vw)).toBeLessThan(1);
    expect(Math.abs(m.h - m.w * 4 / 3)).toBeLessThan(2);
  });
});
