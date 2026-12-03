// 🌐 LANGUE DE L'INTERFACE (2026-12-03) — verrou de js/i18n.js.
//
// ① français par défaut : rien n'est traduit, aucun dictionnaire n'est demandé ;
// ② langue choisie : les libellés connus sont traduits, y compris ceux insérés
//    APRÈS le démarrage (une modale), et `<html lang>` suit ;
// ③ le contenu d'un membre n'est jamais retouché (bulle de message exclue) ;
// ④ le sélecteur des paramètres enregistre le choix et recharge ;
// ⑤ chaque dictionnaire couvre toutes les clés source et garde ses gabarits.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { bootOnboarded } = require("./app-helper");

const DIR = path.join(__dirname, "..", "..", "data", "i18n");

async function poserLangue(page, code) {
  await page.addInitScript((c) => { try { localStorage.setItem("passio_langue", c); } catch (e) {} }, code);
}

test("① français par défaut : aucun dictionnaire, libellés d'origine", async ({ page }) => {
  const demandes = [];
  page.on("request", (r) => { if (/data\/i18n\//.test(r.url())) demandes.push(r.url()); });
  await bootOnboarded(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("fr");
  expect(await page.locator(".dev-panel-titre").textContent()).toBe("Paramètres");
  expect(demandes).toEqual([]);
});

test("② anglais : libellés statiques, modale insérée après coup, <html lang>", async ({ page }) => {
  await poserLangue(page, "en");
  await bootOnboarded(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
  await expect(page.locator(".dev-panel-titre")).toHaveText("Settings");
  await expect(page.locator("#settingsLogout")).not.toContainText("déconnecter");
  await page.evaluate(() => openContentSettings());
  const titre = page.locator("#modalContent .modal-title").first();
  await expect(titre).toBeVisible();
  await expect(titre).not.toHaveText("Vidéos et données");
  await expect(page.locator("#settingsLangue")).toContainText("English");
});

test("③ le contenu d'un membre n'est pas traduit (bulle exclue, correspondance exacte)", async ({ page }) => {
  await poserLangue(page, "en");
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    const b = document.createElement("div");
    b.className = "conv-bubble";
    b.textContent = "Paramètres";
    const libre = document.createElement("div");
    libre.textContent = "Paramètres de ma vie, rien à voir";
    document.body.appendChild(b); document.body.appendChild(libre);
    await new Promise((res) => setTimeout(res, 100));
    return [b.textContent, libre.textContent];
  });
  expect(r).toEqual(["Paramètres", "Paramètres de ma vie, rien à voir"]);
});

test("③bis anglais : le placeholder d'un champ se traduit, une publication « Demain » reste « Demain »", async ({ page }) => {
  await poserLangue(page, "en");
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    const champ = document.createElement("input");
    champ.setAttribute("placeholder", "Écris un commentaire…");
    const post = document.createElement("div");
    post.className = "post-body";
    post.textContent = "Demain";
    document.body.appendChild(champ); document.body.appendChild(post);
    await new Promise((res) => setTimeout(res, 100));
    return [champ.getAttribute("placeholder"), post.textContent];
  });
  expect(r[0]).not.toBe("Écris un commentaire…");
  expect(r[1]).toBe("Demain");
});

test("④ le sélecteur enregistre la langue et recharge", async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => ouvrirChoixLangue());
  await Promise.all([
    page.waitForEvent("load"),
    page.locator('.langue-option[data-langue="es"]').click(),
  ]);
  await page.waitForFunction(() => document.documentElement.lang === "es", null, { timeout: 20000 });
  expect(await page.evaluate(() => localStorage.getItem("passio_langue"))).toBe("es");
  await expect(page.locator(".dev-panel-titre")).not.toHaveText("Paramètres");
});

test("⑤ chaque dictionnaire couvre la source et garde ses gabarits", async () => {
  const source = JSON.parse(fs.readFileSync(path.join(DIR, "_source-fr.json"), "utf8"));
  const gabarits = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
  for (const code of ["en", "es", "pt", "de", "it", "ar", "zh", "ja", "hi", "ru"]) {
    const d = JSON.parse(fs.readFileSync(path.join(DIR, code + ".json"), "utf8"));
    for (const k of source) {
      expect(typeof d[k], code + " : " + k).toBe("string");
      expect(d[k].trim().length, code + " vide : " + k).toBeGreaterThan(0);
      expect(gabarits(d[k]), code + " gabarits : " + k).toBe(gabarits(k));
    }
  }
});
