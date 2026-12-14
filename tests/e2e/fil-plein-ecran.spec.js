// ═══════════════════════════════════════════════════════════════════════════
// FIL — LE CONTENU PREND TOUT L'ÉCRAN, COMME INSTAGRAM (2026-12-14)
// Demande de Benjamin : « le contenu, photo etc, n'est pas assez visible sur
// l'écran du téléphone, fais comme Instagram, le contenu doit prendre tout
// l'écran ». Fiche : docs/lots-ui/41-FIL-PLEIN-ECRAN-2026-12-14.md
//   ① téléphone : la carte va d'un bord à l'autre, le média est pleine largeur
//      et sans arrondi ;
//   ② ordre Instagram : en-tête, média, actions, texte ;
//   ③ la photo reste entière (`contain`) ;
//   ④ au-delà de 600 px, la carte garde son cadre.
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
      imgL: ri.left, imgW: ri.width, imgRad: getComputedStyle(img).borderTopLeftRadius, fit: getComputedStyle(img).objectFit,
      header: top(".post-header"), media: top(".post-media-porte"), actions: top(".post-actions"), body: top(".post-body"),
    };
  });
}

test.describe("téléphone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("① ② ③ carte bord à bord, média pleine largeur, ordre Instagram, photo entière", async ({ page }) => {
    await filAvecPhoto(page);
    const m = await mesure(page);
    expect(Math.round(m.postL)).toBe(0);
    expect(Math.round(m.postW)).toBe(m.vw);
    expect(m.postRad).toBe("0px");
    expect(Math.round(m.imgL)).toBe(0);
    expect(Math.round(m.imgW)).toBe(m.vw);
    expect(m.imgRad).toBe("0px");
    expect(m.fit).toBe("contain");
    expect(m.header).toBeLessThan(m.media);
    expect(m.media).toBeLessThan(m.actions);
    expect(m.actions).toBeLessThan(m.body);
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
