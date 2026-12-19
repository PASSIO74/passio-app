// Liste des membres d'un groupe : le vrai nom, jamais « Membre » (2026-12-19).
// Un inscrit absent de la mémoire de l'appareil s'affichait « Membre » alors que
// son prénom et son nom sont en base.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID = "2d3e4f50-6172-4839-9aab-bccddeeff001";
const INCONNUE = "11111111-2222-4333-8444-555555555555";
const CONNU = "22222222-2222-4333-8444-555555555555";
const CONV = "evgrp_banc_noms";

async function banc(page, echec) {
  await page.addInitScript((uid) => { try { localStorage.setItem("passio_uid", uid); } catch (e) {} }, UID);
  await bootOnboarded(page);
  await page.evaluate(({ echec, conv, inconnue, connu }) => {
    window.__lectures = [];
    window.supabase = { createClient: () => ({
      from: (table) => {
        const q = {};
        ["select", "eq", "update", "insert", "order", "limit"].forEach((m) => { q[m] = () => q; });
        q.in = (col, ids) => {
          if (table === "profiles") window.__lectures.push(ids);
          return new Promise((ok) => { window.__repondre = () => ok(echec
            ? { data: null, error: { message: "panne" } }
            : { data: [{ id: inconnue, username: "Aurélie <b>Test</b>", emoji: "✨", color: "#8b5cf6" }], error: null }); });
        };
        q.then = (ok) => ok({ data: null, error: null });
        return q;
      },
    }) };
    window._supaReal = false;
    _initRealSupa();
    window._supaReal = true;
    cacheRemoteProfile({ id: connu, username: "Jeremy Test" });
    getConversations().push({ id: conv, isGroup: true, groupName: "Réveillon", userIds: [connu, inconnue], messages: [], lastAt: Date.now(), unread: 0 });
    showGroupMembers(conv);
  }, { echec, conv: CONV, inconnue: INCONNUE, connu: CONNU });
}

const noms = (page) => page.locator("#grpPanel_members .grp-membre strong");

test("① un membre inconnu de l'appareil prend son vrai nom, en une lecture des seuls manquants", async ({ page }) => {
  await banc(page, false);
  await expect(noms(page)).toHaveText(["Jeremy Test", "Chargement…"]);
  await page.evaluate(() => window.__repondre());
  await expect(noms(page)).toHaveText(["Jeremy Test", "Aurélie <b>Test</b>"]);
  expect(await page.evaluate(() => window.__lectures)).toEqual([[INCONNUE]]);
});

test("② lecture en échec : « Membre », jamais un chargement sans fin", async ({ page }) => {
  await banc(page, true);
  await page.evaluate(() => window.__repondre());
  await expect(noms(page)).toHaveText(["Jeremy Test", "Membre"]);
});

test("③ les profils rapportés avec les conversations suffisent : le nom est là d'emblée, sans lecture", async ({ page }) => {
  await banc(page, false);
  await page.evaluate(({ conv, inconnue }) => {
    closeModal();
    window.__lectures = [];
    _memoriserProfilsMembres([{ conv_id: conv, user_id: inconnue, profiles: { username: "Aurélie Test", emoji: "✨" } }, { user_id: "x", profiles: null }]);
    showGroupMembers(conv);
  }, { conv: CONV, inconnue: INCONNUE });
  await expect(noms(page)).toHaveText(["Jeremy Test", "Aurélie Test"]);
  expect(await page.evaluate(() => window.__lectures)).toEqual([]);
});
