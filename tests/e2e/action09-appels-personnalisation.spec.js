// ═══════════════════════════════════════════════════════════════════════════
// ACTION 09 (plan de sécurité) — js/app-05 : appels et personnalisation sans
// script dans le HTML. Les dix boutons d'`openConfigurator`,
// `_callRenderIncomingUI` et `_callRenderActiveUI` sont reliés par écouteur
// DOM, au rendu, à une fermeture aux arguments ORIGINAUX. On prouve : geste →
// bonne commande, bons arguments, une seule fois ; micro et caméra reçoivent
// leur propre bouton (l'ancien `this`) ; aucun attribut on* ; plusieurs rendus
// ne doublent rien ; une copie de nœud reste inerte.
// Données fictives, compte local ; commandes remplacées par des enregistreurs,
// données distantes coupées AVANT la navigation : aucun service, aucun média.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded, sansDonneesDistantes } = require("./app-helper");

const COMMANDES = [
  "setConfig", "toggleFontDropdown", "closeModal",
  "declineIncomingCall", "acceptIncomingCall",
  "toggleCallMute", "toggleCallVideo", "flipCallCamera", "endCall",
];

async function demarrer(page) {
  await sansDonneesDistantes(page);
  await bootOnboarded(page, null, 1, { sansIsolationDesDonnees: true });
}

// Enregistreurs : un élément passé en argument est noté par sa classe, et
// gardé dans `window.__el` pour comparer l'identité.
async function intercepter(page) {
  await page.evaluate((liste) => {
    window.__j = []; window.__el = [];
    for (const n of liste) {
      window[n] = (...a) => {
        window.__j.push([n, ...a.map((x) => (x instanceof Element ? (window.__el.push(x), "EL:" + x.className) : x))]);
      };
    }
  }, COMMANDES);
}
const journal = (page) => page.evaluate(() => window.__j.slice());
const vider = (page) => page.evaluate(() => { window.__j.length = 0; window.__el.length = 0; });

async function attributsOn(page, sel) {
  return page.evaluate((s) => {
    const fautes = [];
    for (const el of document.querySelectorAll(s)) {
      for (const n of [el, ...el.querySelectorAll("*")]) {
        for (const at of n.attributes) if (/^on/i.test(at.name)) fautes.push(n.tagName + "@" + at.name);
      }
    }
    return fautes;
  }, sel);
}

test("① affichage : couleurs, tailles, police et « Fermer » appellent leur commande une fois", async ({ page }) => {
  await demarrer(page);
  await intercepter(page);
  await page.evaluate(() => { openConfigurator(); openConfigurator(); });
  const SEL = "#modalContent .config-couleur, #modalContent .config-taille, #modalContent #fontDropdown, #modalContent .config-fermer";
  expect(await attributsOn(page, SEL)).toEqual([]);

  const ids = await page.evaluate(() => ({ c: ACCENT_COLORS.map((x) => x.id), t: FONT_SIZES.map((x) => x.id) }));
  const m = page.locator("#modalContent");
  await expect(m.locator(".config-couleur")).toHaveCount(ids.c.length);
  await expect(m.locator(".config-taille")).toHaveCount(ids.t.length);

  for (const [i, id] of ids.c.entries()) {
    await vider(page);
    await m.locator(".config-couleur").nth(i).click();
    expect(await journal(page), "couleur " + id).toEqual([["setConfig", "accent", id]]);
  }
  for (const [i, id] of ids.t.entries()) {
    await vider(page);
    await m.locator(".config-taille").nth(i).click();
    expect(await journal(page), "taille " + id).toEqual([["setConfig", "fontSize", id]]);
  }
  await vider(page);
  await m.locator("#fontDropdown").click();
  await m.locator(".config-fermer").click();
  expect(await journal(page)).toEqual([["toggleFontDropdown"], ["closeModal"]]);

  // Accessibilité et styles conservés.
  const a11y = await page.evaluate(() => {
    const b = document.querySelector("#modalContent #fontDropdown");
    const c = document.querySelector("#modalContent .config-couleur");
    return { exp: b.getAttribute("aria-expanded"), ctl: b.getAttribute("aria-controls"), type: c.type, pressed: c.getAttribute("aria-pressed"),
      fermer: document.querySelector("#modalContent .config-fermer").className };
  });
  expect(a11y.exp).toBe("false");
  expect(a11y.ctl).toBe("fontDropdownList");
  expect(a11y.type).toBe("button");
  expect(["true", "false"]).toContain(a11y.pressed);
  expect(a11y.fermer).toContain("btn primary block");

  // Une copie de nœud ne déclenche rien.
  const copie = await page.evaluate(() => {
    window.__j.length = 0;
    const k = document.querySelector("#modalContent .config-couleur").cloneNode(true);
    document.body.appendChild(k); k.click(); k.remove();
    return window.__j.length;
  });
  expect(copie).toBe(0);
});

test("② appel entrant : Refuser et Répondre, une fois après deux rendus", async ({ page }) => {
  await demarrer(page);
  await intercepter(page);
  await page.evaluate(() => {
    const inv = { callId: "a09", from: "u_a09_fictif", kind: "voice", identite: { name: "Fictif O'Hara \"<i>" } };
    _callRenderIncomingUI(inv);
    _callRenderIncomingUI(inv);
  });
  expect(await attributsOn(page, "#callOverlay")).toEqual([]);
  const o = page.locator("#callOverlay");
  await expect(o.locator(".call-name")).toHaveText("Fictif O'Hara \"<i>");
  await o.locator(".call-control-btn.hangup").click();
  await o.locator(".call-control-btn.accept").click();
  expect(await journal(page)).toEqual([["declineIncomingCall"], ["acceptIncomingCall"]]);
  await expect(o.locator(".call-control-btn.hangup")).toHaveAttribute("aria-label", "Refuser l'appel");
  await expect(o.locator(".call-control-btn.accept")).toHaveAttribute("aria-label", "Répondre");
  const copie = await page.evaluate(() => {
    window.__j.length = 0;
    const k = document.querySelector("#callOverlay .call-control-btn.accept").cloneNode(true);
    document.body.appendChild(k); k.click(); k.remove();
    return window.__j.length;
  });
  expect(copie).toBe(0);
  await page.evaluate(() => _callCloseUI());
});

test("③ appel vidéo actif : micro et caméra reçoivent leur bouton, retourner et raccrocher une fois", async ({ page }) => {
  await demarrer(page);
  await intercepter(page);
  await page.evaluate(() => {
    window._call = { kind: "video", role: "caller", status: "calling", peer: { name: "Fictif", emoji: "🌿" } };
    _callRenderActiveUI();
    _callRenderActiveUI();
  });
  expect(await attributsOn(page, "#callOverlay")).toEqual([]);
  const o = page.locator("#callOverlay");
  await o.locator(".call-control-btn.mute").click();
  await o.locator(".call-control-btn.video").click();
  await o.locator(".call-control-btn.flip").click();
  await o.locator(".call-control-btn.hangup").click();
  expect(await journal(page)).toEqual([
    ["toggleCallMute", "EL:call-control-btn mute"],
    ["toggleCallVideo", "EL:call-control-btn video"],
    ["flipCallCamera"],
    ["endCall"],
  ]);
  const memes = await page.evaluate(() => [
    window.__el[0] === document.querySelector("#callOverlay .call-control-btn.mute"),
    window.__el[1] === document.querySelector("#callOverlay .call-control-btn.video"),
  ]);
  expect(memes).toEqual([true, true]);
  await page.evaluate(() => { window._call = null; _callCloseUI(); });
});

test("④ appel vocal actif : la commande du micro modifie le bouton touché", async ({ page }) => {
  await demarrer(page);
  await intercepter(page);
  // Enregistreur qui agit sur l'argument reçu : le bouton touché doit être celui modifié.
  await page.evaluate(() => {
    window.toggleCallMute = function (btn) { window.__j.push(["toggleCallMute"]); btn.setAttribute("aria-pressed", "true"); btn.setAttribute("aria-label", "Réactiver le micro"); };
    window._call = { kind: "voice", role: "caller", status: "calling", peer: { name: "Fictif", emoji: "🌿" } };
    _callRenderActiveUI();
  });
  const o = page.locator("#callOverlay");
  await expect(o.locator(".call-control-btn.video")).toHaveCount(0);
  await expect(o.locator(".call-control-btn.flip")).toHaveCount(0);
  await o.locator(".call-control-btn.mute").click();
  expect(await journal(page)).toEqual([["toggleCallMute"]]);
  await expect(o.locator(".call-control-btn.mute")).toHaveAttribute("aria-pressed", "true");
  await expect(o.locator(".call-control-btn.mute")).toHaveAttribute("aria-label", "Réactiver le micro");
  await page.evaluate(() => { window._call = null; _callCloseUI(); });
});
