// ══════════════════════════════════════════════════════════════════════════
// GROUPES — COMMANDES SANS SCRIPT EN ATTRIBUT (action 09, sous-lot groupes de
// #1540, 2026-12-26)
// ──────────────────────────────────────────────────────────────────────────
// Les rendus de groupe d'app-05 (création, cases, membres, ajout, filtre) ne
// portent plus d'`onclick`/`oninput`/`onkeydown` : un carnet `_grpLiaisons` par
// rendu relie des fermetures sur les identifiants et noms d'origine. On mesure
// des GESTES (clic, frappe, clavier) : une commande appelée une fois et une
// seule, y compris sur la ligne remplacée après la résolution tardive d'un nom,
// et après un nouveau rendu. Les appels métier sensibles sont interceptés ;
// aucun réseau, aucun compte.
// ══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID = "2d3e4f50-6172-4839-9aab-bccddeeff001";
const INCONNUE = "11111111-2222-4333-8444-555555555555";
const CONNU = "22222222-2222-4333-8444-555555555555";
const BLOQUE = "33333333-2222-4333-8444-555555555555";
const NOM = 'Zoé "L\'Ami" <b>x</b>';
const CONV = "conv_grp_banc_liaisons";

// Tout attribut `on…` ou marque de liaison restant dans la modale.
const restes = () => {
  const vus = [];
  document.querySelectorAll("#modalContent, #modalContent *").forEach((n) => {
    Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name) || a.name === "data-grp-lien") vus.push(n.tagName + "." + a.name); });
  });
  return vus;
};

async function intercepter(page) {
  await page.evaluate(() => {
    window.__appels = [];
    ["confirmerRetraitMembre", "openUserProfile", "addGroupMember", "leaveGroup", "pickGroupPhoto",
      "editGroupDescription", "openConversation", "confirmCreateGroup"].forEach((nom) => {
      window[nom] = function () { window.__appels.push([nom].concat(Array.from(arguments))); };
    });
  });
}
const appels = (page) => page.evaluate(() => window.__appels);

async function bancMembres(page) {
  await page.addInitScript((uid) => { try { localStorage.setItem("passio_uid", uid); } catch (e) {} }, UID);
  await bootOnboarded(page);
  await intercepter(page);
  await page.evaluate(({ conv, inconnue, connu, nom }) => {
    window.supabase = { createClient: () => ({
      from: (table) => {
        const q = {};
        ["select", "eq", "update", "insert", "order", "limit"].forEach((m) => { q[m] = () => q; });
        q.in = () => new Promise((ok) => { window.__repondre = () => ok({ data: [{ id: inconnue, username: nom, emoji: "✨", color: "#8b5cf6" }], error: null }); });
        q.then = (ok) => ok({ data: null, error: null });
        return q;
      },
    }) };
    window._supaReal = false;
    _initRealSupa();
    window._supaReal = true;
    cacheRemoteProfile({ id: connu, username: "Jeremy Test" });
    getConversations().push({ id: conv, isGroup: true, groupName: "Banc", createdBy: MY_UID, userIds: [connu, inconnue], messages: [], lastAt: Date.now(), unread: 0 });
    showGroupMembers(conv);
  }, { conv: CONV, inconnue: INCONNUE, connu: CONNU, nom: NOM });
}

const ligne = (page, id) => page.locator('#grpPanel_members .grp-membre[data-membre="' + id + '"]');

test("① membres : la ligne remplacée après résolution tardive du nom reste reliée, une commande par geste", async ({ page }) => {
  await bancMembres(page);
  await expect(ligne(page, INCONNUE).locator("strong")).toHaveText("Chargement…");
  await page.evaluate(() => window.__repondre());
  await expect(ligne(page, INCONNUE).locator("strong")).toHaveText(NOM);
  expect(await page.evaluate(restes)).toEqual([]);

  await ligne(page, INCONNUE).locator(".grp-retirer").click();
  await ligne(page, INCONNUE).locator(".grp-membre-profil").click();
  expect(await appels(page)).toEqual([
    ["confirmerRetraitMembre", CONV, INCONNUE, NOM],
    ["openUserProfile", INCONNUE, "seed"],
  ]);

  // Nouveau rendu par-dessus la modale ouverte : toujours un seul appel par geste.
  await page.evaluate((conv) => { window.__appels = []; _renderGroupMembersModal(conv); }, CONV);
  expect(await page.evaluate(restes)).toEqual([]);
  await ligne(page, CONNU).locator(".grp-retirer").click();
  await page.locator("#modalContent [role=button]", { hasText: "Ajouter une description" }).click();
  await page.locator("#modalContent .btn", { hasText: "Quitter le groupe" }).click();
  await page.locator("#modalContent .btn", { hasText: "← Retour" }).click();
  expect(await appels(page)).toEqual([
    ["confirmerRetraitMembre", CONV, CONNU, "Jeremy Test"],
    ["editGroupDescription", CONV],
    ["leaveGroup", CONV],
    ["openConversation", CONV],
  ]);
});

test("② onglet Ajouter : clavier sur la photo, filtre à la frappe, ajout unique après filtrage", async ({ page }) => {
  await bancMembres(page);
  const cible = await page.evaluate(() => {
    const u = (state.seed.users || []).find((x) => x && x.name && !isBlocked(x.id));
    return u ? { id: u.id, nom: u.name } : null;
  });
  expect(cible).not.toBeNull();

  // La photo du groupe s'ouvre au clavier (rôle posé par le gabarit).
  await page.locator("#modalContent > div[role=button]").first().focus();
  await page.keyboard.press("Enter");
  expect(await appels(page)).toEqual([["pickGroupPhoto", CONV]]);

  await page.locator("#grpTab_add").click();
  await expect(page.locator("#grpPanel_add")).toBeVisible();
  await expect(page.locator("#grpTab_add")).toHaveAttribute("aria-selected", "true");
  await page.fill("#grpSearchInput", "aucun-nom-ne-ressemble-a-ceci");
  await expect(page.locator("#grpAddList")).toHaveText("Aucun résultat.");
  await page.fill("#grpSearchInput", cible.nom);
  const ajouter = page.locator("#grpAddList .btn", { hasText: "+ Ajouter" }).first();
  await expect(ajouter).toBeVisible();
  expect(await page.evaluate(restes)).toEqual([]);
  await page.evaluate(() => { window.__appels = []; });
  await ajouter.click();
  expect(await appels(page)).toEqual([["addGroupMember", CONV, cible.id]]);

  await page.locator("#grpTab_members").click();
  await expect(page.locator("#grpPanel_members")).toBeVisible();
});

test("③ création : cases au clic et au clavier, sélection entre recherches, contact bloqué absent, passions après repeint", async ({ page }) => {
  await bootOnboarded(page, null, 2);
  await intercepter(page);
  // Référentiel chargé d'avance : aucun repeint asynchrone pendant les gestes
  // (le repeint est provoqué plus bas, à un moment choisi).
  await page.evaluate(() => {
    const m = window.PassioPassions;
    return (m && m.actif() && !m.pret()) ? m.charger().catch(() => {}) : null;
  });
  await page.evaluate(({ inconnue, bloque, nom }) => {
    window._compteAuthReel = () => true;
    window.isBlocked = (id) => id === bloque;
    window.supaSearchUsers = (q) => Promise.resolve(/zo/i.test(q)
      ? [{ id: inconnue, username: nom }, { id: bloque, username: "Zorro Bloqué" }] : []);
    openCreateGroup();
  }, { inconnue: INCONNUE, bloque: BLOQUE, nom: NOM });
  expect(await page.evaluate(restes)).toEqual([]);

  const option = page.locator('#grpNewList .group-user-option[data-uid="' + INCONNUE + '"]');
  await page.fill("#grpNewSearch", "zo");
  await expect(option).toHaveCount(1);
  await expect(page.locator('#grpNewList [data-uid="' + BLOQUE + '"]')).toHaveCount(0);
  await option.click();
  await expect(option).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate((id) => window._grpSel.get(id), INCONNUE)).toBe(NOM);

  // Autre recherche : la personne cochée reste en tête, cochée, et reliée.
  await page.fill("#grpNewSearch", "personne");
  await expect(option).toHaveAttribute("aria-checked", "true");
  await option.focus();
  await page.keyboard.press("Space");
  await expect(option).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Enter");
  await expect(option).toHaveAttribute("aria-checked", "true");

  // Passions : clic, clavier, puis repeint du référentiel — une bascule par geste.
  const musique = page.locator('.group-passion-option[data-pid="musique"]');
  const sport = page.locator('.group-passion-option[data-pid="sport"]');
  await musique.click();
  await sport.focus();
  await page.keyboard.press("Enter");
  await expect(musique).toHaveAttribute("aria-checked", "true");
  await expect(sport).toHaveAttribute("aria-checked", "true");
  await page.evaluate(() => _groupeRepeindreEnGardantLesCoches());
  expect(await page.evaluate(restes)).toEqual([]);
  await expect(musique).toHaveAttribute("aria-checked", "true");
  await musique.click();
  await expect(musique).toHaveAttribute("aria-checked", "false");

  await page.locator("#modalContent .btn", { hasText: "Créer le groupe" }).click();
  expect(await appels(page)).toEqual([["confirmCreateGroup"]]);
});
