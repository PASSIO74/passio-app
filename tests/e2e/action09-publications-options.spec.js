// ═══════════════════════════════════════════════════════════════════════════
// ACTION 09 (plan de sécurité) — options et confirmations des publications
// sans script dans le HTML (js/app-04-comments-shop.js) :
//   `openPostOptions`, `modifierTextePublication`, `openPostOptionsAutrui`,
//   `confirmDeletePost` — 11 actions. Chaque bouton est relié par écouteur DOM
//   au rendu, à une fermeture qui capture les arguments ORIGINAUX. On prouve :
//   geste réel (souris ou clavier) → bonne commande, bons arguments, bon ordre,
//   une seule fois ; aucun attribut on* ; un second rendu ne double rien ; un
//   nœud recopié ne déclenche rien ; la confirmation précède la suppression.
// Données entièrement fictives, compte local (`bootOnboarded`) ; les commandes
// sensibles sont remplacées par des enregistreurs : aucun service, aucun réseau.
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const ID = "p_a09'\"<b>&\\x";
const AUTRE = "u_a09'\"<i>&\\y";
const NOM = "Zoé O'Hara \"<i>&";

async function intercepter(page, noms) {
  await page.evaluate((liste) => {
    window.__j = [];
    for (const n of liste) window[n] = (...a) => { window.__j.push([n, ...a]); };
  }, noms);
}
const journal = (page) => page.evaluate(() => window.__j.slice());
const viderJournal = (page) => page.evaluate(() => { window.__j.length = 0; });

async function sansScriptInline(page) {
  return page.evaluate(() => {
    const fautes = [];
    for (const el of document.querySelectorAll("#modalContent *")) {
      for (const at of el.attributes) if (/^on/i.test(at.name)) fautes.push(el.tagName + "@" + at.name);
    }
    return fautes;
  });
}

// Une publication à moi et une d'autrui, fictives.
async function preparer(page) {
  await bootOnboarded(page);
  await page.evaluate(([id, autre, nom]) => {
    state.userPosts = [{ id, authorId: MY_UID, text: "Texte fictif", passion: "musique", mood: "all",
      createdAt: Date.now(), likes: 0, comments: [], _source: "user" }];
    state.supabasePosts = [{ id: "p_autrui_a09", authorId: autre, text: "Publication fictive", passion: "musique",
      mood: "all", createdAt: Date.now() - 1000, likes: 0, comments: [], _source: "supabase" }];
    const vrai = window.userById;
    window.userById = (u) => (u === autre ? { id: autre, name: nom } : vrai(u));
  }, [ID, AUTRE, NOM]);
}

const bouton = (page, txt) => page.locator("#modalBackdrop.active #modalContent button", { hasText: txt });

test("① options de ma publication : modifier, supprimer, annuler — ordre de fermeture et arguments originaux", async ({ page }) => {
  await preparer(page);
  await page.evaluate((id) => openPostOptions(id), ID);
  expect(await sansScriptInline(page)).toEqual([]);
  await intercepter(page, ["closeModal", "modifierTextePublication", "confirmDeletePost"]);
  await bouton(page, "Modifier le texte").click();
  await bouton(page, "Supprimer la publication").click();
  await bouton(page, "Annuler").click();
  expect(await journal(page)).toEqual([
    ["closeModal"], ["modifierTextePublication", ID],
    ["closeModal"], ["confirmDeletePost", ID],
    ["closeModal"],
  ]);
  // Clavier : bouton natif, atteint par Tab, activé par Entrée.
  await viderJournal(page);
  await bouton(page, "Supprimer la publication").focus();
  await page.keyboard.press("Enter");
  expect(await journal(page)).toEqual([["closeModal"], ["confirmDeletePost", ID]]);
});

test("② un repartage n'a pas « Modifier le texte » ; « Annuler » ferme réellement la feuille", async ({ page }) => {
  await preparer(page);
  await page.evaluate((id) => { state.userPosts[0].sharedFromPostId = "p_orig"; openPostOptions(id); }, ID);
  await expect(bouton(page, "Modifier le texte")).toHaveCount(0);
  await bouton(page, "Annuler").click();
  await expect(page.locator("#modalBackdrop")).not.toHaveClass(/active/);
});

test("③ modifier le texte : enregistrer passe l'identifiant original, annuler ferme", async ({ page }) => {
  await preparer(page);
  await page.evaluate((id) => modifierTextePublication(id), ID);
  expect(await sansScriptInline(page)).toEqual([]);
  await expect(page.locator("#pubTexteEdit")).toHaveValue("Texte fictif");
  await intercepter(page, ["closeModal", "enregistrerTextePublication"]);
  await page.locator("#pubTexteEnregistrer").click();
  await bouton(page, "Annuler").click();
  expect(await journal(page)).toEqual([["enregistrerTextePublication", ID], ["closeModal"]]);
});

test("④ autrui non bloqué : signaler, bloquer (nom ponctué), annuler", async ({ page }) => {
  await preparer(page);
  await page.evaluate(() => { window.isBlocked = () => false; openPostOptionsAutrui("p_autrui_a09"); });
  expect(await sansScriptInline(page)).toEqual([]);
  await expect(bouton(page, "Débloquer")).toHaveCount(0);
  await expect(bouton(page, "Bloquer")).toContainText("Bloquer " + NOM);
  await intercepter(page, ["closeModal", "reportPost", "demanderBlocage", "unblockUser"]);
  await bouton(page, "Signaler cette publication").click();
  await bouton(page, "Bloquer").click();
  await bouton(page, "Annuler").click();
  expect(await journal(page)).toEqual([
    ["closeModal"], ["reportPost", "p_autrui_a09"],
    ["closeModal"], ["demanderBlocage", AUTRE, NOM],
    ["closeModal"],
  ]);
});

test("⑤ autrui bloqué : débloquer avec les chaînes originales", async ({ page }) => {
  await preparer(page);
  await page.evaluate(() => { window.isBlocked = () => true; openPostOptionsAutrui("p_autrui_a09"); });
  expect(await sansScriptInline(page)).toEqual([]);
  await expect(bouton(page, "Débloquer")).toContainText("Débloquer " + NOM);
  await intercepter(page, ["closeModal", "unblockUser", "demanderBlocage"]);
  await bouton(page, "Débloquer").click();
  expect(await journal(page)).toEqual([["closeModal"], ["unblockUser", AUTRE, NOM]]);
});

test("⑥ confirmation de suppression : rien ne part sans « Oui », annuler ferme", async ({ page }) => {
  await preparer(page);
  await page.evaluate((id) => confirmDeletePost(id), ID);
  expect(await sansScriptInline(page)).toEqual([]);
  await intercepter(page, ["closeModal", "deletePost"]);
  await bouton(page, "Annuler").click();
  expect(await journal(page)).toEqual([["closeModal"]]);
  await viderJournal(page);
  await bouton(page, "Oui, supprimer définitivement").click();
  expect(await journal(page)).toEqual([["deletePost", ID]]);
  // La publication d'autrui n'ouvre aucune confirmation.
  await page.evaluate(() => { window.__j.length = 0; window.closeModal = () => {}; window.openModal = (h) => window.__j.push(["openModal"]); confirmDeletePost("p_autrui_a09"); });
  expect(await journal(page)).toEqual([]);
});

test("⑦ deux rendus : une seule commande par geste ; une copie et l'ancien nœud restent sans effet sur le nouveau", async ({ page }) => {
  await preparer(page);
  await intercepter(page, ["closeModal", "confirmDeletePost", "modifierTextePublication"]);
  const r = await page.evaluate((id) => {
    openPostOptions(id);
    const ancien = document.querySelector('#modalContent [data-po="supprimer"]');
    openPostOptions(id);
    const copie = ancien.cloneNode(true);
    document.body.appendChild(copie); copie.click(); copie.remove();
    const apresCopie = window.__j.length;
    const neuf = document.querySelector('#modalContent [data-po="supprimer"]');
    const clone2 = neuf.cloneNode(true);
    document.body.appendChild(clone2); clone2.click(); clone2.remove();
    const apresClone = window.__j.length;
    neuf.click();
    return { detache: !document.contains(ancien), apresCopie, apresClone, final: window.__j.slice() };
  }, ID);
  expect(r.detache).toBe(true);
  expect(r.apresCopie).toBe(0);
  expect(r.apresClone).toBe(0);
  expect(r.final).toEqual([["closeModal"], ["confirmDeletePost", ID]]);
});
