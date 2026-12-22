// ═══════════════════════════════════════════════════════════════════════════
// PROFIL — MÊME PRÉSENTATION QUE LE FIL (2026-12-15)
// Demande de Benjamin, capture de l'onglet « Publications » de son profil :
// « fais la même présentation du contenu sur le profil que le fil ».
// Bloc CSS `PROFIL-PLEIN-ECRAN`. Fiche : docs/lots-ui/41-FIL-PLEIN-ECRAN-2026-12-14.md
//   ① mon profil (#myPosts) : carte bord à bord, média pleine largeur sans
//      arrondi, ordre en-tête < média < texte < actions, photo entière ;
//   ② profil d'un autre compte (#visitedContent, dans la modale) : idem ;
//   ③ au-delà de 600 px, la carte garde son cadre.
// Compte de démonstration local (`bootOnboarded`) : aucune écriture réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const IMG = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#7c3aed"/></svg>');

async function postDans(page, cible) {
  await bootOnboarded(page);
  await page.evaluate(({ img, cible }) => {
    const base = JSON.parse(JSON.stringify(state.seed.posts[0]));
    const p = Object.assign(base, { id: "ppe_photo", type: "photo", image: img, video: "", cover: false, text: "Double escaliers !", createdAt: Date.now() });
    if (cible === "mien") {
      goTo("profiles");
      document.getElementById("myPosts").insertAdjacentHTML("afterbegin", renderPostHTML(Object.assign({}, p, { _source: "me" })));
    } else {
      const auteur = (state.seed.posts.find((x) => x.authorId && x.authorId !== MY_UID) || state.seed.posts[0]).authorId;
      openUserProfile(auteur);
    }
    window.__ppe = p;
  }, { img: IMG, cible });
  if (cible === "visite") {
    await page.waitForSelector("#visitedContent");
    await page.evaluate(() => {
      document.getElementById("visitedContent").insertAdjacentHTML("afterbegin", renderPostHTML(window.__ppe));
    });
  }
  await page.waitForFunction(() => {
    const i = document.querySelector('.post[data-postid="ppe_photo"] .post-media img');
    return i && i.complete && i.naturalWidth > 0;
  });
  return page.evaluate(() => {
    const post = document.querySelector('.post[data-postid="ppe_photo"]');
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

function bordABord(m) {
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
}

test.describe("téléphone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("① mon profil : publication bord à bord, comme le fil", async ({ page }) => {
    bordABord(await postDans(page, "mien"));
  });

  test("② profil d'un autre compte : publication bord à bord, comme le fil", async ({ page }) => {
    bordABord(await postDans(page, "visite"));
  });
});

test.describe("tablette", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("③ au-delà de 600 px, la carte du profil garde son cadre", async ({ page }) => {
    const m = await postDans(page, "mien");
    expect(m.postL).toBeGreaterThan(0);
    expect(m.postRad).not.toBe("0px");
  });
});
