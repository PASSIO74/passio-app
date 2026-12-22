// ═══════════════════════════════════════════════════════════════════════════
// FIL — LE CONTENU PREND TOUT L'ÉCRAN, COMME INSTAGRAM (2026-12-14)
// Demande de Benjamin : « le contenu, photo etc, n'est pas assez visible sur
// l'écran du téléphone, fais comme Instagram, le contenu doit prendre tout
// l'écran ». Fiche : docs/lots-ui/41-FIL-PLEIN-ECRAN-2026-12-14.md
//   ① téléphone : la carte va d'un bord à l'autre, le média est pleine largeur
//      et sans arrondi ;
//   ② ordre : en-tête, média, texte, actions (texte AU-DESSUS des actions depuis
//      le 2026-12-15, demande de Benjamin : « mets les like dessous le texte ») ;
//   ③ la photo reste entière (`contain`) ;
//   ④ au-delà de 600 px, la carte garde son cadre ;
//   ⑤ (2026-12-15) « Aimé par … » juste sous les actions, elles-mêmes sous le texte ;
//   ⑦ (2026-12-15) une publication SANS média : texte, puis actions dessous.
//   ⑥ (2026-12-15) un repartage montre la publication citée AVANT les actions.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const IMG = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#7c3aed"/></svg>');

async function filAvecPhoto(page) {
  await bootOnboarded(page);
  await page.evaluate((img) => {
    const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
    const p = Object.assign(base, { id: "fpe_photo", type: "photo", image: img, video: "", cover: false, createdAt: Date.now() });
    state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
    goTo("feed");
    const list = document.getElementById("feedList");
    list.insertAdjacentHTML("afterbegin", renderPostHTML(p));
  }, IMG);
  await page.waitForFunction(() => {
    const i = document.querySelector('#feedList .post[data-postid="fpe_photo"] .post-media img');
    return i && i.complete && i.naturalWidth > 0;
  });
}

async function mesure(page) {
  return page.evaluate(() => {
    const post = document.querySelector('#feedList .post[data-postid="fpe_photo"]');
    const img = post.querySelector(".post-media img");
    const top = (s) => { const e = post.querySelector(s); return e ? e.getBoundingClientRect().top : null; };
    const r = post.getBoundingClientRect();
    const ri = img.getBoundingClientRect();
    return {
      vw: window.innerWidth, postL: r.left, postW: r.width, postRad: getComputedStyle(post).borderTopLeftRadius,
      imgL: ri.left, imgW: ri.width, imgH: ri.height, ratio: img.naturalHeight / img.naturalWidth, imgRad: getComputedStyle(img).borderTopLeftRadius, fit: getComputedStyle(img).objectFit,
      header: top(".post-header"), media: top(".post-media-porte"), actions: top(".post-actions"), body: top(".post-body"),
    };
  });
}

test.describe("téléphone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("① ② ③ carte bord à bord, média pleine largeur, texte puis actions, photo entière", async ({ page }) => {
    await filAvecPhoto(page);
    const m = await mesure(page);
    expect(Math.round(m.postL)).toBe(0);
    expect(Math.round(m.postW)).toBe(m.vw);
    expect(m.postRad).toBe("0px");
    expect(Math.round(m.imgL)).toBe(0);
    expect(Math.round(m.imgW)).toBe(m.vw);
    expect(m.imgRad).toBe("0px");
    expect(Math.abs(m.imgH - m.imgW * m.ratio), "photo entière, sans bande").toBeLessThan(2);
    expect(m.header).toBeLessThan(m.media);
    expect(m.media).toBeLessThan(m.body);
    expect(m.body).toBeLessThan(m.actions);
  });
});

test.describe("tablette", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("④ au-delà de 600 px, la carte garde son cadre", async ({ page }) => {
    await filAvecPhoto(page);
    const m = await mesure(page);
    expect(m.postL).toBeGreaterThan(0);
    expect(m.postRad).not.toBe("0px");
    expect(m.body).toBeLessThan(m.media);
  });
});

test.describe("téléphone — likes et repartage (2026-12-15)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("⑤ « Aimé par … » est juste sous les actions, sous le texte", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate(() => {
      const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
      const p = Object.assign(base, { id: "fpe_aime", _source: "me", likes: 2, createdAt: Date.now() });
      state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
      goTo("feed");
      document.getElementById("feedList").insertAdjacentHTML("afterbegin", renderPostHTML(p));
      const post = document.querySelector('#feedList .post[data-postid="fpe_aime"]');
      const r = (s) => { const e = post.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      return { actions: r(".post-actions"), aime: r(".post-aime-par"), body: r(".post-body") };
    });
    expect(m.aime).not.toBeNull();
    expect(m.aime.top).toBeGreaterThanOrEqual(m.actions.bottom - 1);
    expect(m.aime.top - m.actions.bottom).toBeLessThan(12);
    expect(m.body.bottom).toBeLessThanOrEqual(m.actions.top + 1);
  });

  test("⑥ un repartage : la publication citée est sous l'en-tête, AVANT les actions", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate(() => {
      const source = state.seed.posts[0];
      const base = JSON.parse(JSON.stringify(source));
      const p = Object.assign(base, { id: "fpe_repartage", text: "", sharedReel: source.id, createdAt: Date.now() });
      state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
      goTo("feed");
      document.getElementById("feedList").insertAdjacentHTML("afterbegin", renderPostHTML(p));
      const post = document.querySelector('#feedList .post[data-postid="fpe_repartage"]');
      const r = (s) => { const e = post.querySelector(s); return e ? e.getBoundingClientRect().top : null; };
      return { header: r(".post-header"), citee: r(".post-citee"), actions: r(".post-actions") };
    });
    expect(m.citee).not.toBeNull();
    expect(m.header).toBeLessThan(m.citee);
    expect(m.citee).toBeLessThan(m.actions);
  });

  test("⑦ une publication sans média : les actions sont SOUS le texte", async ({ page }) => {
    await bootOnboarded(page);
    const m = await page.evaluate(() => {
      const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
      const p = Object.assign(base, { id: "fpe_texte", type: "text", image: null, video: "", audio: "", cover: false, text: "Hello ! quelqu'un l'a déjà lu ?", createdAt: Date.now() });
      state.userPosts = (state.userPosts || []).filter((x) => x.id !== p.id).concat([p]);
      goTo("feed");
      document.getElementById("feedList").insertAdjacentHTML("afterbegin", renderPostHTML(p));
      const post = document.querySelector('#feedList .post[data-postid="fpe_texte"]');
      const r = (s) => { const e = post.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      return { header: r(".post-header"), body: r(".post-body"), actions: r(".post-actions") };
    });
    expect(m.header.bottom).toBeLessThanOrEqual(m.body.top + 1);
    expect(m.body.bottom).toBeLessThanOrEqual(m.actions.top + 1);
  });
});
