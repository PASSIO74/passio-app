// VRAIS NOMS — fin de l'anonymat (2026-12-16, décision de Benjamin).
//
// Le serveur est l'autorité (`profiles_vrai_nom`, banc tests/sql/migration-vrais-noms.test.sh).
// Ce que cette suite exige du CLIENT :
//   ① la règle du nom dite AVANT l'aller-retour : prénom ET nom exigés,
//      obligatoire mais SANS contrôle de forme (2026-12-17) : 30 par partie et 40 au total COUPÉS, majuscules posées sur un nom tout en minuscules ;
//   ② l'inscription refuse un compte sans prénom ou sans nom, et envoie `first_name`/`last_name` ;
//   ③ un compte « a_completer » voit la feuille OBLIGATOIRE (sans croix, avec une sortie :
//      se déconnecter) ; un compte déclaré, non, et son nom local suit celui du serveur ;
//   ④ enregistrer envoie le prénom et le nom (jamais `username`), lit `{ error }` et la ligne,
//      et dit le refus du serveur en français ;
//   ⑤ « Modifier le profil » n'offre plus de champ libre pour le nom.
// Aucune requête ne part : `supa.auth` et `supa.from` sont MUTÉS.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";

async function banc(page, ligne) {
  await bootOnboarded(page);
  await page.evaluate(({ uid, ligne }) => {
    window.__toasts = []; window.__requetes = []; window._supaReal = true;
    window.toast = function (t) { window.__toasts.push(String(t)); };
    window.__ligne = ligne;
    window.__refus = null;
    try { MY_UID = uid; } catch (e) {}
    Object.defineProperty(window.supa, "auth", { configurable: true, writable: true, value: {
      getUser: () => Promise.resolve({ data: { user: { id: uid, user_metadata: {} } }, error: null }),
      updateUser: (o) => { window.__requetes.push({ auth: o }); return Promise.resolve({ data: {}, error: null }); },
      getSession: () => Promise.resolve({ data: { session: null } }),
      signOut: () => Promise.resolve({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    } });
    Object.defineProperty(window.supa, "from", { configurable: true, writable: true, value: (table) => {
      const q = { table, op: "select", corps: null, filtres: [] };
      const fin = () => {
        window.__requetes.push(q);
        if (q.op === "update") {
          if (window.__refus) return Promise.resolve({ data: null, error: { message: window.__refus } });
          const l = Object.assign({}, window.__ligne, q.corps);
          l.username = l.first_name + " " + l.last_name; l.identite_statut = "declare";
          window.__ligne = l;
          return Promise.resolve({ data: l, error: null });
        }
        return Promise.resolve({ data: window.__ligne, error: null });
      };
      const c = {
        select() { return c; },
        update(o) { q.op = "update"; q.corps = o; return c; },
        eq(k, v) { q.filtres.push([k, v]); return c; },
        maybeSingle: fin,
      };
      return c;
    } });
  }, { uid: UID, ligne });
}

test("① la règle du nom, avant l'aller-retour : obligatoire, mais sans contrôle de forme (2026-12-17)", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(() => ({
    ok: vraiNomLire("  benoît ", "le gall’ec"),
    tiret: vraiNomLire("Jean-Marc", "D'Alembert"),
    majuscules: vraiNomLire("Léa", "DUPONT"),
    vide: vraiNomLire("", "Martin").erreur,
    blanc: vraiNomLire("Léa", "   ").erreur,
    chiffre: vraiNomLire("Z0rro", "Martin"),
    court: vraiNomLire("Léa", "X"),
    symbole: vraiNomLire('Léa "<b>"', "Martin"),
    long: vraiNomLire("Marie-Christine-Anne", "De La Tour Du Pin Montauban"),
  }));
  expect(r.ok.complet).toBe("Benoît Le Gall'Ec");
  expect(r.tiret.complet).toBe("Jean-Marc D'Alembert");
  expect(r.majuscules.complet, "un nom en capitales est gardé tel quel").toBe("Léa DUPONT");
  expect(r.vide).toMatch(/vrai prénom et ton vrai nom/);
  expect(r.blanc).toMatch(/vrai prénom et ton vrai nom/);
  // Plus de contrôle de forme : rien de tout cela n'est refusé.
  expect(r.chiffre.erreur).toBe("");
  expect(r.chiffre.complet).toBe("Z0rro Martin");
  expect(r.court.complet).toBe("Léa X");
  expect(r.symbole.erreur).toBe("");
  expect(r.symbole.complet, "les caractères dangereux sont retirés, pas refusés").toBe("Léa b Martin");
  expect(r.long.erreur).toBe("");
  expect(r.long.complet, "trop long : coupé à 40, pas refusé").toBe("Marie-Christine-Anne De La Tour Du Pin M");
});

test("② l'inscription exige le prénom et le nom, et les envoie au serveur", async ({ page }) => {
  await bootOnboarded(page);
  const r = await page.evaluate(async () => {
    const champ = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; return !!e; };
    window.__msgs = [];
    const vrai = window._showAuthMsg;
    window._showAuthMsg = function (m) { window.__msgs.push(String(m)); try { return vrai.apply(this, arguments); } catch (e) {} };
    try { _authMode = "signup"; } catch (e) {}
    const champs = champ("authPrenom", "") && champ("authNom", "Martin");
    try { await onbDoAuth(); } catch (e) {}
    return { champs, msgs: window.__msgs.slice() };
  });
  expect(r.champs, "le formulaire porte les deux champs").toBe(true);
  expect(r.msgs.join(" ")).toMatch(/vrai prénom et ton vrai nom/);
});

test("③ un compte sans vrai nom voit la feuille obligatoire, sans croix, avec une sortie", async ({ page }) => {
  await banc(page, { username: "Membre en vérification", first_name: null, last_name: null, identite_statut: "a_completer" });
  const requis = await page.evaluate(() => verifierVraiNomRequis());
  expect(requis).toBe(true);
  await expect(page.locator("#modalContent")).toContainText("PASSIO passe aux vrais noms", { timeout: 5000 });
  await expect(page.locator("#modalContent"), "plus de libellé d'attente (2026-12-19)").not.toContainText("en vérification");
  await expect(page.locator("#modalContent > .modal-close")).toHaveCount(0);
  await expect(page.locator("#modalContent")).toContainText("Me déconnecter");
});

test("③ bis un compte déclaré ne voit rien, et prend le nom du serveur", async ({ page }) => {
  await banc(page, { username: "Léa Vulliet", first_name: "Léa", last_name: "Vulliet", identite_statut: "declare" });
  const r = await page.evaluate(async () => {
    state.user.name = "leaa74";
    const requis = await verifierVraiNomRequis();
    return { requis, nom: state.user.name, actif: document.getElementById("modalBackdrop").classList.contains("active") };
  });
  expect(r.requis).toBe(false);
  expect(r.nom, "le pseudo local cède au vrai nom posé par le serveur").toBe("Léa Vulliet");
  expect(r.actif).toBe(false);
});

test("④ enregistrer envoie prénom et nom, jamais le nom affiché, et lève la feuille", async ({ page }) => {
  await banc(page, { username: "Membre en vérification", first_name: null, last_name: null, identite_statut: "a_completer" });
  await page.evaluate(() => verifierVraiNomRequis());
  await expect(page.locator("#vraiPrenom")).toBeVisible({ timeout: 5000 });
  await page.locator("#vraiPrenom").fill("benoît");
  await page.locator("#vraiNom").fill("Martin");
  await page.getByRole("button", { name: "Enregistrer mon vrai nom" }).click();
  await expect.poll(() => page.evaluate(() => window._vraiNomRequis)).toBe(false);
  const r = await page.evaluate(() => ({
    maj: window.__requetes.find((q) => q.op === "update"),
    nom: state.user.name,
    toasts: window.__toasts,
  }));
  expect(r.maj.table).toBe("profiles");
  expect(r.maj.corps).toEqual({ first_name: "Benoît", last_name: "Martin" });
  expect(r.maj.filtres).toContainEqual(["id", UID]);
  expect(r.nom).toBe("Benoît Martin");
  expect(r.toasts.join(" ")).toMatch(/vrai nom/);
});

test("④ bis le refus du serveur se dit en français, la feuille reste", async ({ page }) => {
  await banc(page, { username: "Membre en vérification", first_name: null, last_name: null, identite_statut: "a_completer" });
  await page.evaluate(() => { window.__refus = "vrai_nom_invalide"; return verifierVraiNomRequis(); });
  await expect(page.locator("#vraiPrenom")).toBeVisible({ timeout: 5000 });
  await page.locator("#vraiPrenom").fill("Léa");
  await page.locator("#vraiNom").fill("Martin");
  await page.getByRole("button", { name: "Enregistrer mon vrai nom" }).click();
  await expect(page.locator("#vraiNomMsg")).toContainText("mot réservé");
  expect(await page.evaluate(() => window._vraiNomRequis)).toBe(true);
});

test("⑤ « Modifier le profil » n'offre plus de champ libre pour le nom", async ({ page }) => {
  await bootOnboarded(page);
  const lecture = await page.evaluate(() => {
    if (typeof openEditMainProfile === "function") openEditMainProfile();
    else if (typeof openEditProfile === "function") openEditProfile();
    const c = document.getElementById("editUsername");
    return c ? c.readOnly : null;
  });
  expect(lecture).toBe(true);
});

test("③ ter la feuille reprend l'ancien nom de l'appareil s'il a la forme « Prénom Nom »", async ({ page }) => {
  await banc(page, { username: "Membre en vérification", first_name: null, last_name: null, identite_statut: "a_completer" });
  await page.evaluate(() => { state.user.name = "maxence vermersch"; return verifierVraiNomRequis(); });
  await expect(page.locator("#vraiPrenom")).toHaveValue("Maxence", { timeout: 5000 });
  await expect(page.locator("#vraiNom")).toHaveValue("Vermersch");
  // Un pseudo n'est jamais proposé comme nom.
  await page.evaluate(() => { closeModal(); state.user.name = "Dodie0225"; window._vraiNomPlanifie = false; ouvrirVraiNom(true); });
  await expect(page.locator("#vraiPrenom")).toHaveValue("");
});

test("③ quater le nom d'attente du serveur remplace l'ancien libellé de l'appareil ; « Nouveau membre » n'est pas proposé (2026-12-19)", async ({ page }) => {
  await banc(page, { username: "Camille", first_name: null, last_name: null, identite_statut: "a_completer" });
  const r = await page.evaluate(async () => {
    state.user.name = "Membre en vérification";
    const requis = await verifierVraiNomRequis();
    return { requis, nom: state.user.name };
  });
  expect(r).toEqual({ requis: true, nom: "Camille" });
  await expect(page.locator("#vraiPrenom")).toBeVisible({ timeout: 5000 });
  await page.evaluate(() => { closeModal(); state.user.name = "Nouveau membre"; ouvrirVraiNom(true); });
  await expect(page.locator("#vraiPrenom")).toHaveValue("");
  await expect(page.locator("#vraiNom")).toHaveValue("");
});
