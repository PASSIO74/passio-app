// ══════════════════════════════════════════════════════════════════════════
// LA STORY DE LA RENCONTRE  (2026-12-16 — « faire venir du monde »)
//
// Une activité se partage en IMAGE 9:16 (story Instagram, WhatsApp, Facebook…)
// qui dit les places restantes, et peut partir dans sa story PASSIO
// (`js/story-rencontre.js`).
//
// Ce que cette suite exige :
//   ① la feuille de partage d'une activité porte « Partager en story » ; la
//      fiche de l'organisateur porte « Faire la promo en story », AVANT le QR
//      d'accueil (l'affiche A4 reste juste après lui) — rien pour un participant ;
//   ② l'image est une vraie story 1080 × 1920, son QR porte le lien de l'activité
//      et se relit module par module ;
//   ③ les places : « Plus que 4 places » quand il en reste 4, « Dernière place »,
//      « Complet », et RIEN quand le nombre est inconnu ou illimité ; le message
//      de partage le dit aussi ;
//   ④ « Publier dans ma story PASSIO » ouvre l'éditeur avec l'image et le
//      sticker 📍 Activité ;
//   ⑤ un titre hostile ne sort jamais dans le DOM ;
//   ⑥ kill switch : coupé, aucun bouton — feuille et fiche redeviennent celles d'avant.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID_MOI = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";

async function banc(page, { coupe = false, titre = "Rando du dimanche au Semnoz", inscrits = 8, max = 12 } = {}) {
  await page.route(/supabase\.co/, (route) => route.abort());
  await page.addInitScript(([u, c]) => {
    localStorage.setItem("passio_uid", u);
    if (c) localStorage.setItem("passio_story_rencontre", "0");
  }, [UID_MOI, coupe]);
  await bootOnboarded(page, null, 1);
  await page.evaluate(([t, n, m]) => {
    window.__toasts = []; window.toast = (x) => window.__toasts.push(String(x));
    const dans3j = Date.now() + 3 * 86400000;
    const gens = [MY_UID];
    for (let i = 1; i < n; i++) gens.push("u_invite" + i);
    state.seed.events = [
      { id: "ev_mienne", title: t, passion: "musique", emoji: "🎸", city: "Annecy", venue: "Le Bistrot",
        lat: 45.9, lng: 6.12, date: dans3j, time: "10:00", desc: "", price: 0, maxAttendees: m,
        attendees: gens, maybes: [], waitlist: [], checkedIn: [], organizerId: MY_UID,
        status: "active" },
      { id: "ev_autre", title: "Soirée jeux", passion: "musique", emoji: "🎲", city: "Annecy",
        lat: 45.9, lng: 6.12, date: dans3j, time: "20:00", desc: "", attendees: [], maybes: [],
        waitlist: [], checkedIn: [], organizerId: "u_orga", status: "active" },
    ];
    renderIRL();
  }, [titre, inscrits, max]);
}

async function ouvrirFiche(page, id) {
  await page.evaluate((evId) => openEventDetails(evId), id);
  await page.waitForTimeout(500);
}

async function ouvrirStory(page, id) {
  const ok = await page.evaluate((evId) => PassioStoryRencontre.ouvrir(evId), id);
  expect(ok, "la fenêtre de la story ne s'est pas ouverte").toBe(true);
  const img = page.locator("#storyRencontreApercu");
  await expect(img).toBeVisible();
  return img;
}

test("① feuille de partage et fiche de l'organisateur portent la story ; le participant n'a que la feuille", async ({ page }) => {
  await banc(page);
  await page.evaluate(() => shareEvent("ev_autre"));
  await expect(page.locator("#_partageStory")).toBeVisible();
  await page.locator("#_partageStory").click();
  await expect(page.locator("#storyRencontreApercu"), "le bouton de la feuille n'ouvre pas la story").toBeVisible();
  await page.evaluate(() => closeModal());

  await ouvrirFiche(page, "ev_mienne");
  const fiche = await page.evaluate(() => {
    const qr = document.querySelector('#eventDetailContent [data-orga-qr="ev_mienne"]');
    const b = document.querySelector('#eventDetailContent [data-story-rencontre="ev_mienne"]');
    const a = document.querySelector('#eventDetailContent [data-affiche-rencontre="ev_mienne"]');
    return { bouton: !!b, avantQr: !!(qr && qr.previousElementSibling === b), afficheApres: !!(qr && qr.nextElementSibling === a) };
  });
  expect(fiche.bouton, "aucun bouton de promo pour l'organisateur").toBe(true);
  expect(fiche.avantQr, "le bouton de promo n'est pas juste avant le QR d'accueil").toBe(true);
  expect(fiche.afficheApres, "l'affiche A4 a perdu sa place juste après le QR").toBe(true);
  await ouvrirFiche(page, "ev_mienne");
  expect(await page.locator("#eventDetailContent [data-story-rencontre]").count(), "bouton reposé en double").toBe(1);

  await ouvrirFiche(page, "ev_autre");
  expect(await page.locator("#eventDetailContent [data-story-rencontre]").count()).toBe(0);
});

test("② l'image est une story 1080 × 1920 dont le QR porte le lien de l'activité, module par module", async ({ page }) => {
  await banc(page);
  const img = await ouvrirStory(page, "ev_mienne");
  const vu = await img.evaluate(async (el) => {
    if (!el.complete) await new Promise((r) => { el.onload = r; el.onerror = r; });
    const g = PassioStoryRencontre._geometrie();
    const c = document.createElement("canvas");
    c.width = el.naturalWidth; c.height = el.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(el, 0, 0);
    const q = qrEncode(g.url);
    let faux = 0;
    for (let r = 0; r < q.size; r++) for (let k = 0; k < q.size; k++) {
      const x = g.qx + (k + 4) * g.cellule + Math.floor(g.cellule / 2);
      const y = g.qy + (r + 4) * g.cellule + Math.floor(g.cellule / 2);
      const p = ctx.getImageData(x, y, 1, 1).data;
      const noir = p[0] < 128;
      if (noir !== !!q.modules[r][k]) faux++;
    }
    return { w: el.naturalWidth, h: el.naturalHeight, url: g.url, faux, src: el.getAttribute("src") };
  });
  expect(vu.w).toBe(1080);
  expect(vu.h).toBe(1920);
  expect(vu.src.startsWith("blob:")).toBe(true);
  expect(vu.url, "le QR ne mène pas à l'activité").toMatch(/(\/e\/ev_mienne|#irl-event-ev_mienne)/);
  expect(vu.faux, "le QR dessiné ne correspond pas à la matrice").toBe(0);
  await expect(page.locator("#storyRencontreEnregistrer")).toHaveAttribute("download", /^story-passio-rando-du-dimanche/);
});

test("③ les places : 4, dernière, complet, inconnu — et le message de partage les dit", async ({ page }) => {
  await banc(page, { inscrits: 8, max: 12 });
  const r = await page.evaluate(() => {
    const ev = allEvents().find((e) => e.id === "ev_mienne");
    const out = {};
    out.quatre = PassioStoryRencontre.places(ev);
    out.msg = PassioStoryRencontre.messagePromo(ev);
    ev.attendees = ev.attendees.concat(["u_a", "u_b", "u_c"]);
    out.une = PassioStoryRencontre.places(ev);
    ev.attendees = ev.attendees.concat(["u_d"]);
    out.complet = PassioStoryRencontre.places(ev);
    const sans = Object.assign({}, ev, { maxAttendees: 0 });
    out.illimite = PassioStoryRencontre.places(sans);
    const inconnu = Object.assign({}, ev, { attendees: [], counts: null, fromSupabase: true, _comptesLus: false, _listesLues: false });
    out.inconnu = PassioStoryRencontre.places(inconnu);
    out.passee = PassioStoryRencontre.places(Object.assign({}, ev, { date: Date.now() - 86400000 }));
    return out;
  });
  expect(r.quatre.texte).toBe("🔥 Plus que 4 places !");
  expect(r.msg).toContain("Plus que 4 places");
  expect(r.une.texte).toBe("🔥 Dernière place !");
  expect(r.complet.n).toBe(0);
  expect(r.illimite, "une activité sans limite affiche des places").toBeNull();
  expect(r.inconnu, "un nombre d'inscrits inconnu devient un nombre de places inventé").toBeNull();
  expect(r.passee, "une activité passée affiche encore des places").toBeNull();

  // La feuille de partage met les places dans le message envoyé.
  await page.evaluate(() => {
    const ev = allEvents().find((e) => e.id === "ev_mienne");
    ev.attendees = ev.attendees.slice(0, 8);
    window.__partage = null;
    window.partagerOuCopier = (d) => { window.__partage = d; };
    shareEvent("ev_mienne");
  });
  await page.locator("#_shareEvOutBtn").click();
  const envoye = await page.evaluate(() => window.__partage);
  expect(envoye.text).toContain("🔥 Plus que 4 places !");
});

test("④ « Publier dans ma story PASSIO » ouvre l'éditeur avec l'image et le sticker Activité", async ({ page }) => {
  await banc(page);
  await ouvrirStory(page, "ev_mienne");
  await page.locator("#storyRencontreMaStory").click();
  await page.waitForTimeout(400);
  const ed = await page.evaluate(() => ({
    ouvert: document.getElementById("mediaEditor").classList.contains("open"),
    edition: document.getElementById("mediaEditor").classList.contains("phase-edit"),
    media: (meState.media || "").slice(0, 15), type: meState.mediaType,
    sticker: meState.overlays.filter((o) => o.type === "evenement").map((o) => o.eid),
  }));
  expect(ed.ouvert).toBe(true);
  expect(ed.edition, "l'éditeur est resté en capture caméra").toBe(true);
  expect(ed.media).toBe("data:image/jpeg");
  expect(ed.type).toBe("photo");
  expect(ed.sticker).toEqual(["ev_mienne"]);
});

test("⑤ un titre hostile reste hors du DOM", async ({ page }) => {
  await banc(page, { titre: '<img src=x onerror="window.__xss=1">Fête' });
  await ouvrirStory(page, "ev_mienne");
  const r = await page.evaluate(() => ({
    xss: !!window.__xss,
    imgs: document.querySelectorAll(".modal img[src='x']").length,
  }));
  expect(r.xss).toBe(false);
  expect(r.imgs).toBe(0);
});

test("⑥ kill switch : coupé, ni bouton dans la feuille ni dans la fiche", async ({ page }) => {
  await banc(page, { coupe: true });
  await page.evaluate(() => shareEvent("ev_mienne"));
  await expect(page.locator("#_shareEvOutBtn")).toBeVisible();
  expect(await page.locator("#_partageStory").count()).toBe(0);
  await page.evaluate(() => closeModal());
  await ouvrirFiche(page, "ev_mienne");
  expect(await page.locator("#eventDetailContent [data-story-rencontre]").count()).toBe(0);
  expect(await page.evaluate(() => PassioStoryRencontre.ouvrir("ev_mienne"))).toBe(false);
});
