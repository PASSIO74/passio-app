// ═══════════════════════════════════════════════════════════════════════════
// ACTION 09 (plan de sécurité) — js/app-09-boot-pwa.js sans script dans le HTML
//   Bannières d'installation, panneaux de conversation (pièces jointes,
//   réglages, fond) et variante d'exemple : chaque contrôle est relié par
//   écouteur DOM, au rendu, à une fermeture qui capture les arguments
//   ORIGINAUX. On prouve : gestes réels → bonne commande, bons arguments,
//   une seule fois ; aucun attribut on* ni marqueur résiduel ; un second rendu
//   ne double rien ; un nœud recopié ne déclenche rien.
// Données entièrement fictives, compte local (`bootOnboarded`) ; toutes les
// commandes sensibles sont remplacées par des enregistreurs : aucun service.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID = "u_fictif'\"<b>&\\x";
const NOM = "Zoé O'Hara \"<i>&";

// Remplace les commandes par des enregistreurs (journal `window.__j`).
async function intercepter(page, noms) {
  await page.evaluate((liste) => {
    window.__j = [];
    for (const n of liste) window[n] = (...a) => { window.__j.push([n, ...a]); };
  }, noms);
}
const journal = (page) => page.evaluate(() => window.__j.slice());
const viderJournal = (page) => page.evaluate(() => { window.__j.length = 0; });

// Aucun attribut on* ni marqueur dans la racine.
async function sansScriptInline(page, sel) {
  return page.evaluate((s) => {
    const r = document.querySelector(s);
    const fautes = [];
    for (const el of r.querySelectorAll("*")) {
      for (const at of el.attributes) {
        if (/^on/i.test(at.name) || at.name === "data-fermeture") fautes.push(el.tagName + "@" + at.name);
      }
    }
    return fautes;
  }, sel);
}

const COMMANDES_REGLAGES = [
  "closeConvSettings", "openUserProfile", "_toggleMuteConv", "_searchConv", "openConvFiles",
  "_togglePinConv", "_markConvUnread", "_toggleArchiveConv", "_openConvBgPicker", "pickGroupPhoto",
  "_exportConv", "_toggleReadReceipts", "unblockUser", "_blockFromConv", "reportUser",
  "_clearConvMessages", "leaveGroup", "_deleteConv",
];

// Ouvre une conversation de base (identifiants simples) puis ajoute, à côté,
// celles dont les réglages sont éprouvés avec des caractères spéciaux.
async function ouvrirConv(page, conv, autres) {
  await page.evaluate(([c, a]) => {
    const n = (x) => Object.assign({ lastAt: Date.now(), messages: [] }, x);
    conversationsState = [n(c)];
    openConversation(c.id);
    for (const x of a || []) conversationsState.push(n(x));
  }, [conv, autres || []]);
}
const BASE = { id: "c_a09_base", userId: "u_a09_base", userName: "Base fictive" };

test("① réglages d'un 1:1 : chaque entrée appelle sa commande avec les arguments originaux", async ({ page }) => {
  await bootOnboarded(page);
  await ouvrirConv(page, BASE, [{ id: "c_a09'\"x", userId: UID, userName: NOM }]);
  await intercepter(page, COMMANDES_REGLAGES);
  await page.evaluate(() => { window.isBlocked = () => false; window._estConvDemo = () => false; openConvSettings("c_a09'\"x"); });
  expect(await sansScriptInline(page, "#convSettingsContent")).toEqual([]);

  const item = (txt) => page.locator("#convSettingsContent .csetting-item", { hasText: txt });
  const ID = "c_a09'\"x";
  const attendus = [
    ["Voir le profil", [["closeConvSettings"], ["openUserProfile", UID, "seed"]]],
    ["Couper les notifications", [["_toggleMuteConv", ID]]],
    ["Rechercher dans la conversation", [["_searchConv", ID]]],
    ["Pièces jointes", [["openConvFiles"]]],
    ["Épingler en haut", [["_togglePinConv", ID]]],
    ["Marquer comme non lu", [["_markConvUnread", ID]]],
    ["Archiver la conversation", [["_toggleArchiveConv", ID]]],
    ["Fond de conversation", [["_openConvBgPicker", ID]]],
    ["Exporter la conversation", [["_exportConv", ID]]],
    ["Accusés de lecture", [["_toggleReadReceipts", ID]]],
    ["Bloquer", [["_blockFromConv", ID]]],
    ["Signaler", [["closeConvSettings"], ["reportUser", UID, NOM]]],
    ["Effacer les messages", [["_clearConvMessages", ID]]],
    ["Supprimer pour moi", [["_deleteConv", ID]]],
  ];
  for (const [i, [txt, appels]] of attendus.entries()) {
    await viderJournal(page);
    // Alternance icône / libellé : un seul appel quel que soit le point touché.
    await item(txt).first().locator(i % 2 ? ".csetting-icon" : ".csetting-label").click();
    expect(await journal(page), txt).toEqual(appels);
  }
  // Libellé : texte inerte, nom affiché tel quel.
  await expect(item("Bloquer").first().locator(".csetting-label")).toHaveText("Bloquer " + NOM);
});

test("② débloquer : chaînes originales, sans échappement parasite ; groupe : photo et sortie", async ({ page }) => {
  await bootOnboarded(page);
  await ouvrirConv(page, BASE, [{ id: "c_a09b", userId: UID, userName: NOM }]);
  await intercepter(page, COMMANDES_REGLAGES);
  await page.evaluate(() => { window.isBlocked = () => true; window._estConvDemo = () => false; openConvSettings("c_a09b"); });
  await page.locator("#convSettingsContent .csetting-item", { hasText: "Débloquer" }).click();
  expect(await journal(page)).toEqual([["closeConvSettings"], ["unblockUser", UID, NOM]]);
  await expect(page.locator("#convSettingsContent .csetting-item", { hasText: "Débloquer" }).locator(".csetting-label")).toHaveText("Débloquer " + NOM);

  await page.evaluate(() => {
    conversationsState.push({ id: "g_a09", isGroup: true, groupName: "Club fictif", lastAt: Date.now(), messages: [] });
    openConvSettings("g_a09");
  });
  const labels = await page.locator("#convSettingsContent .csetting-label").allTextContents();
  expect(labels.join("|")).not.toMatch(/Voir le profil|Bloquer|Signaler|Supprimer pour moi/);
  await viderJournal(page);
  await page.locator("#convSettingsContent .csetting-item", { hasText: "Changer la photo du groupe" }).click();
  await page.locator("#convSettingsContent .csetting-item", { hasText: "Quitter le groupe" }).click();
  expect(await journal(page)).toEqual([["closeConvSettings"], ["pickGroupPhoto", "g_a09"], ["closeConvSettings"], ["leaveGroup", "g_a09"]]);
  expect(await sansScriptInline(page, "#convSettingsContent")).toEqual([]);
});

test("③ deux rendus du menu : l'ancien nœud est remplacé, le nouveau appelle une seule fois, une copie ne déclenche rien", async ({ page }) => {
  await bootOnboarded(page);
  await ouvrirConv(page, BASE, [{ id: "c_a09c", userId: UID, userName: NOM }]);
  await intercepter(page, COMMANDES_REGLAGES);
  const r = await page.evaluate(() => {
    window.isBlocked = () => false; window._estConvDemo = () => false;
    openConvSettings("c_a09c");
    const ancien = [...document.querySelectorAll("#convSettingsContent .csetting-item")].find((x) => /Épingler/.test(x.textContent));
    openConvSettings("c_a09c");
    const copie = ancien.cloneNode(true);
    document.body.appendChild(copie);
    copie.click();
    ancien.click(); // nœud détaché : ses écouteurs ne doivent toucher que lui
    const apresAncien = window.__j.length;
    copie.remove();
    const neufs = [...document.querySelectorAll("#convSettingsContent .csetting-item")];
    const nouveau = neufs.find((x) => /Épingler/.test(x.textContent));
    const clone2 = nouveau.cloneNode(true);
    document.body.appendChild(clone2); clone2.click(); clone2.remove();
    return { detache: !document.contains(ancien), apresAncien, nb: neufs.length, apresClone: window.__j.length };
  });
  expect(r.detache).toBe(true);
  expect(r.apresAncien).toBe(1); // l'ancien nœud n'appelle que sa propre commande
  expect(r.apresClone).toBe(1);  // la copie n'appelle rien
  await viderJournal(page);
  await page.locator("#convSettingsContent .csetting-item", { hasText: "Épingler" }).click();
  expect(await journal(page)).toEqual([["_togglePinConv", "c_a09c"]]);
});

test("④ exemple : une seule commande, aucune autre action", async ({ page }) => {
  await bootOnboarded(page);
  await ouvrirConv(page, BASE, [{ id: "c_demo_a09", userId: "u_demo", userName: "Exemple fictif" }]);
  await intercepter(page, COMMANDES_REGLAGES);
  await page.evaluate(() => { window._estConvDemo = (c) => c && c.id === "c_demo_a09"; openConvSettings("c_demo_a09"); });
  const items = page.locator("#convSettingsContent .csetting-item");
  await expect(items).toHaveCount(1);
  await expect(items.locator(".csetting-label")).toHaveText("Supprimer cet exemple");
  expect(await sansScriptInline(page, "#convSettingsContent")).toEqual([]);
  await items.locator(".csetting-icon").click();
  expect(await journal(page)).toEqual([["_deleteConv", "c_demo_a09"]]);
});

test("⑤ pièces jointes : image, vidéo, vocal et fichier reliés, rien d'inline", async ({ page }) => {
  await bootOnboarded(page);
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  await ouvrirConv(page, {
    id: "c_a09f", userId: "u_a09f", userName: NOM, messages: [
      { id: "m1", from: "u_a09f", img: PNG, at: Date.now() },
      { id: "m2", from: "u_a09f", video: "data:video/mp4;base64,AAAA", at: Date.now() },
      { id: "m3", from: "u_a09f", voiceData: "data:audio/webm;base64,AAAA", voiceDuration: 3, at: Date.now() },
      { id: "m4doc", from: "u_a09f", docData: "data:text/plain;base64,QQ==", fileName: "rapport \"<b>'.txt", at: Date.now() },
    ],
  });
  await intercepter(page, ["openFullImg", "_playVoiceById", "_docDownload"]);
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = function () { window.__j.push(["play"]); return Promise.resolve(); };
    HTMLMediaElement.prototype.pause = function () { window.__j.push(["pause"]); };
    openConvFiles();
  });
  expect(await sansScriptInline(page, "#convFilesContent")).toEqual([]);
  const c = page.locator("#convFilesContent");
  await expect(c).toContainText("rapport \"<b>'.txt");

  await c.locator(".conv-files-grid img").click();
  const j1 = await journal(page);
  expect(j1.length).toBe(1);
  expect(j1[0][0]).toBe("openFullImg");
  expect(j1[0][1]).toBe(await c.locator(".conv-files-grid img").evaluate((el) => el.src));

  await viderJournal(page);
  await c.locator(".conv-files-grid video").click();
  expect(await journal(page)).toEqual([["play"]]);

  await viderJournal(page);
  await c.locator('button[id^="pb_"]').click();
  expect(await journal(page)).toEqual([["_playVoiceById", "gm3"]]);
  await viderJournal(page);
  const piste = c.locator('#wf_gm3').locator('..');
  await expect(piste).toBeVisible();
  await piste.click();
  expect(await journal(page)).toEqual([["_playVoiceById", "gm3"]]);

  await viderJournal(page);
  await c.getByText("rapport").click();
  expect(await journal(page)).toEqual([["_docDownload", "m4doc"]]);

  // Second rendu : une seule commande par geste ; une copie reste inerte.
  await page.evaluate(() => { openConvFiles(); window.__j.length = 0; });
  await c.locator('button[id^="pb_"]').click();
  const inerte = await page.evaluate(() => {
    const k = document.querySelector('#convFilesContent button[id^="pb_"]').cloneNode(true);
    k.id = "copie_a09"; document.body.appendChild(k); k.click(); k.remove();
    return window.__j.length;
  });
  expect(inerte).toBe(1);
});

test("⑥ fond de conversation : chaque pastille passe son indice, « Terminé » ferme", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    conversationsState = [{ id: "c_a09g'\"", userId: "u_x", userName: "Fictif", lastAt: Date.now(), messages: [] }];
  });
  await page.evaluate(() => _openConvBgPicker("c_a09g'\""));
  expect(await sansScriptInline(page, "#modalContent")).toEqual([]);
  await intercepter(page, ["_setConvBg", "closeModal"]);
  const choix = page.locator("#modalContent .conv-fond-choix");
  const n = await page.evaluate(() => CONV_BGS.length);
  await expect(choix).toHaveCount(n);
  await choix.nth(2).click();
  await choix.nth(0).click();
  await page.locator("#modalContent button", { hasText: "Terminé" }).click();
  expect(await journal(page)).toEqual([["_setConvBg", "c_a09g'\"", 2], ["_setConvBg", "c_a09g'\"", 0], ["closeModal"]]);
});

test("⑦ bannières d'installation : boutons reliés au rendu, ordre conservé", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => { try { sessionStorage.removeItem("passio_pwa_dismissed"); } catch (e) {} });
  await intercepter(page, ["pwaInstall", "pwaDismiss"]);
  const cas1 = await page.evaluate(() => { window._pwaPrompt = { prompt() {} }; pwaShowOverlay(); return document.getElementById("pwa-overlay").style.display; });
  expect(cas1).toBe("flex");
  expect(await sansScriptInline(page, "#pwa-content")).toEqual([]);
  await page.locator("#pwa-content .pwa-btn-install").click();
  await page.locator("#pwa-content .pwa-btn-skip").click();
  expect(await journal(page)).toEqual([["pwaInstall"], ["pwaDismiss"]]);

  // Second rendu (bannière d'aide) : « Compris » ferme PUIS rend le focus.
  await viderJournal(page);
  await page.evaluate(() => { window.focus = () => window.__j.push(["focus"]); pwaShowBannerInstall(); });
  expect(await sansScriptInline(page, "#pwa-content")).toEqual([]);
  await page.locator("#pwa-content .pwa-btn-install", { hasText: "Compris" }).click();
  await page.locator("#pwa-content .pwa-btn-skip", { hasText: "Fermer" }).click();
  expect(await journal(page)).toEqual([["pwaDismiss"], ["focus"], ["pwaDismiss"]]);
  const copie = await page.evaluate(() => {
    window.__j.length = 0;
    const k = document.querySelector("#pwa-content .pwa-btn-skip").cloneNode(true);
    document.body.appendChild(k); k.click(); k.remove();
    return window.__j.length;
  });
  expect(copie).toBe(0);
  await page.evaluate(() => { window._pwaPrompt = null; document.getElementById("pwa-overlay").style.display = "none"; });
});
