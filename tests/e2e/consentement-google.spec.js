// AUTH-03 — aucun consentement n'est fabriqué sur le chemin Google « connexion ».
//
// LE DÉFAUT (contre-revue Astra, reproduit localement par le relecteur).
// L'écran d'authentification s'ouvre en mode CONNEXION ; la case de consentement
// n'est affichée qu'en mode INSCRIPTION ; or le bouton Google est le même dans
// les deux modes, et `onbGoogleAuth` mémorisait l'accord (`passio_oauth_cgu`,
// horodaté) dans les deux cas. Google crée le compte s'il n'existe pas : depuis
// l'écran de connexion, un compte NEUF naissait, et le retour posait sur lui
// (`_poserConsentementOAuth` → `user_metadata`) un consentement que personne
// n'avait donné.
//
// Ce que cette suite exige :
//   ① en mode connexion, rien n'est mémorisé (RÉINJECTION) ; en inscription
//      avec la case cochée, l'accord est mémorisé ;
//   ② au retour sans accord, un compte NEUF sans trace se voit DEMANDER le sien
//      (modale), rien n'est écrit sur le compte (RÉINJECTION : avant, rien
//      n'était demandé) ;
//   ③ un compte ANCIEN sans trace est sollicité lui aussi (révisé le 15/09) ;
//      un compte qui a déjà une trace, non ;
//   ④ accepter écrit la trace (version, date) et lève le rappel ; sans case
//      cochée, rien ne part ;
//   ⑤ UXO-07 : la promesse d'un « contrôle d'âge IA » a quitté le HTML ;
//   ⑥ un compte e-mail ancien lit un texte VRAI (pas de « créé avec Google »),
//      qui dit pourquoi on le sollicite et que rien n'a été accepté à sa place ;
//   ⑦ un compte Google tout juste né garde l'alerte « créé avec Google » et la
//      sortie du doublon (refuser, se reconnecter avec son e-mail).
// Aucune requête ne part : `supa.auth` est MUTÉ par `defineProperty`.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const RACINE = path.join(__dirname, "..", "..");

const FAUX_AUTH = `
window.__updates = []; window.__toasts = []; window._supaReal = true;
window.toast = function (t) { window.__toasts.push(String(t)); };
window.__user = null;
Object.defineProperty(window.supa, "auth", { configurable: true, writable: true, value: {
  getUser: function () { return Promise.resolve({ data: { user: window.__user }, error: null }); },
  updateUser: function (o) { window.__updates.push(o); if (window.__user) window.__user.user_metadata = Object.assign({}, window.__user.user_metadata, o.data); return Promise.resolve({ data: { user: window.__user }, error: null }); },
  signInWithOAuth: function (o) { window.__oauth = o; return Promise.resolve({ error: { message: "banc : pas de départ" } }); },
  signOut: function () { return Promise.resolve({ error: null }); },
  getSession: function () { return Promise.resolve({ data: { session: null } }); },
  onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
} });
`;

async function banc(page) {
  await bootOnboarded(page);
  await page.evaluate((s) => { eval(s); }, FAUX_AUTH);
}

test.describe("AUTH-03 — consentement Google", () => {
  test("① connexion : rien n'est mémorisé ; inscription cochée : l'accord l'est", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      localStorage.setItem("passio_oauth_cgu", JSON.stringify({ cgu_version: "périmé" })); // une trace d'avant traîne
      switchAuthTab("signin");
      await onbGoogleAuth();
      const enConnexion = localStorage.getItem("passio_oauth_cgu");
      switchAuthTab("signup");
      document.getElementById("authConsent").checked = true;
      await onbGoogleAuth();
      const enInscription = localStorage.getItem("passio_oauth_cgu");
      return { enConnexion, enInscription: enInscription ? JSON.parse(enInscription) : null };
    });
    // RÉINJECTION : sur le code d'avant, enConnexion porte un accord horodaté.
    expect(r.enConnexion, "en connexion, aucun accord n'est mémorisé — même une trace ancienne est effacée").toBeNull();
    expect(r.enInscription && r.enInscription.cgu_version, "en inscription cochée, l'accord est mémorisé").toBeTruthy();
    expect(r.enInscription.cgu_accepted_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test("② retour sans accord, compte NEUF sans trace : on DEMANDE, on n'écrit rien", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      localStorage.removeItem("passio_oauth_cgu");
      localStorage.removeItem("passio_consentement_requis_v1");
      window.__user = { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: new Date(Date.now() - 20000).toISOString(), user_metadata: {} };
      const pose = await _poserConsentementOAuth();
      await new Promise((r) => setTimeout(r, 900));
      return { pose, updates: window.__updates.length, requis: localStorage.getItem("passio_consentement_requis_v1"),
               modale: !!document.getElementById("consentRequisCase") && document.getElementById("modalBackdrop").classList.contains("active") };
    });
    expect(r.pose).toBe(false);
    // RÉINJECTION : sur le code d'avant, rien n'est demandé (requis = null, aucune modale).
    expect(r.updates, "rien n'est écrit sur le compte sans réponse").toBe(0);
    expect(r.requis).toBe("1");
    expect(r.modale, "la modale de consentement est à l'écran").toBe(true);
  });

  // ③ RÉVISÉ le 2026-09-15 (contre-revue Astra) : un compte ANCIEN sans trace est
  // sollicité lui aussi — la borne de quinze minutes est tombée. Seule une trace
  // d'accord dispense.
  test("③ compte ancien sans trace : sollicité ; compte déjà tracé : pas de sollicitation", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      localStorage.removeItem("passio_oauth_cgu"); localStorage.removeItem("passio_consentement_requis_v1");
      window.__user = { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: "2026-09-01T10:00:00Z", user_metadata: {} };
      await _poserConsentementOAuth();
      const ancien = localStorage.getItem("passio_consentement_requis_v1");
      localStorage.removeItem("passio_consentement_requis_v1"); window._consentementPlanifie = false;
      window.__user = { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: new Date().toISOString(), user_metadata: { cgu_accepted_at: "2026-09-14T08:00:00Z" } };
      await _poserConsentementOAuth();
      const trace = localStorage.getItem("passio_consentement_requis_v1");
      return { ancien, trace, updates: window.__updates.length };
    });
    // RÉINJECTION : sur le code du 14/09, `ancien` est null (compte de plus de 15 min ignoré).
    expect(r.ancien).toBe("1");
    expect(r.trace).toBeNull();
    expect(r.updates).toBe(0);
  });

  test("④ accepter écrit la trace et lève le rappel ; sans case, rien ne part", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      localStorage.setItem("passio_consentement_requis_v1", "1");
      window.__user = { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: new Date().toISOString(), user_metadata: {} };
      ouvrirConsentementRequis();
      const sansCase = await accepterConsentementRequis();
      const msgSansCase = document.getElementById("consentRequisMsg").textContent;
      const updatesSansCase = window.__updates.length;
      document.getElementById("consentRequisCase").checked = true;
      const avecCase = await accepterConsentementRequis();
      return { sansCase, msgSansCase, updatesSansCase, avecCase, updates: window.__updates,
               requis: localStorage.getItem("passio_consentement_requis_v1"), local: state.user.cgu,
               ferme: !document.getElementById("modalBackdrop").classList.contains("active") };
    });
    expect(r.sansCase).toBe(false);
    expect(r.msgSansCase).toMatch(/Coche la case/);
    expect(r.updatesSansCase).toBe(0);
    expect(r.avecCase).toBe(true);
    expect(r.updates).toHaveLength(1);
    expect(r.updates[0].data.cgu_version).toBeTruthy();
    expect(r.updates[0].data.cgu_accepted_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(r.requis).toBeNull();
    expect(r.local && r.local.version).toBe(r.updates[0].data.cgu_version);
    expect(r.ferme).toBe(true);
  });

  test("⑤ UXO-07 : plus de « contrôle d'âge IA » promis dans le HTML", async () => {
    const html = fs.readFileSync(path.join(RACINE, "index.html"), "utf8");
    const sansCommentaires = html.replace(/<!--[\s\S]*?-->/g, "");
    expect(sansCommentaires).not.toMatch(/contrôle d['’]âge IA/);
    expect(sansCommentaires).toMatch(/année de naissance est déclarative/);
  });
  // ⑥ ⑦ — LE TEXTE DIT VRAI SELON LE COMPTE (2026-11-22, simulation « village »).
  // Par le VRAI chemin (`_poserConsentementOAuth` → `_verifierConsentementApresOAuth`),
  // et sur le PARAGRAPHE d'intro : le libellé de la case contient déjà
  // « accepte les conditions générales », une lecture de toute la modale
  // resterait verte si l'intro disparaissait.
  async function introPour(page, user) {
    await banc(page);
    return page.evaluate(async (u) => {
      localStorage.removeItem("passio_oauth_cgu");
      localStorage.removeItem("passio_consentement_requis_v1");
      window._consentementPlanifie = false;
      window.__user = u;
      await _poserConsentementOAuth();
      for (let i = 0; i < 20 && !document.getElementById("consentRequisIntro"); i++) await new Promise((r) => setTimeout(r, 200));
      const p = document.getElementById("consentRequisIntro");
      return p ? p.textContent : null;
    }, user);
  }

  test("⑥ compte e-mail ancien sans trace : texte vrai, la raison et « rien n'a été accepté »", async ({ page }) => {
    const intro = await introPour(page, { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: "2026-08-20T10:00:00Z",
      app_metadata: { provider: "email" }, identities: [{ provider: "email" }], user_metadata: {} });
    expect(intro, "la feuille est à l'écran, avec son paragraphe").toBeTruthy();
    // RÉINJECTION : l'ancien texte disait « Ton compte vient d'être créé avec Google » à ce compte.
    expect(intro).not.toMatch(/Google/);
    expect(intro).not.toMatch(/vient d.être créé/);
    expect(intro, "il apprend POURQUOI on le sollicite").toMatch(/pas de trace de ton accord/);
    expect(intro, "la phrase qui compte juridiquement").toMatch(/rien n.a été accepté à ta place/);
  });

  test("⑦ compte Google tout juste né : l'alerte « créé avec Google » et la sortie du doublon", async ({ page }) => {
    const intro = await introPour(page, { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: new Date(Date.now() - 20000).toISOString(),
      app_metadata: { provider: "google" }, identities: [{ provider: "google" }], user_metadata: {} });
    expect(intro).toMatch(/vient d.être créé avec Google/);
    expect(intro, "la sortie quand c'est un doublon d'un compte e-mail").toMatch(/refuse et reconnecte-toi/);
    expect(intro).toMatch(/rien n.a été accepté à ta place/);
  });

  test("⑧ compte Apple tout juste né, motif perdu au rechargement : il apprend qu'il est neuf et peut en sortir", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await banc(page);
    const r = await page.evaluate(() => {
      const user = { id: "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31", created_at: new Date(Date.now() - 20000).toISOString(),
        app_metadata: { provider: "apple", providers: ["apple"] }, identities: [{ provider: "apple" }], user_metadata: {} };
      window._consentementMotif = undefined;
      window._sessionSdkPersistee = () => ({ access_token: "x", user });
      localStorage.setItem("passio_consentement_requis_v1", "1");
      ouvrirConsentementRequis();
      const b = document.getElementById("consentAppleDejaCompte");
      const h = b && b.getBoundingClientRect().height;
      return { intro: document.getElementById("consentRequisIntro").textContent, bouton: b && b.textContent, h };
    });
    expect(r.intro).toMatch(/NOUVEAU compte PASSIO, vide/);
    expect(r.intro).toMatch(/rien n.a été accepté à ta place/);
    expect(r.bouton).toBe("J’ai déjà un compte");
    expect(r.h).toBeGreaterThanOrEqual(44);
    if (process.env.CAPTURE) { await page.waitForTimeout(600); await page.screenshot({ path: process.env.CAPTURE }); }
  });

  test("⑨ « Relier mon compte Apple » : visible seulement dans l'app iPhone, compte pas encore relié", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(() => {
      window.PassioFirstRun.estVisiteur = () => false;
      let p = ["google"];
      window._sessionSdkPersistee = () => ({ user: { id: "A", app_metadata: { providers: p } } });
      const vu = () => { majSectionCompte(); return document.getElementById("settingsLierApple").style.display !== "none"; };
      const web = vu();
      window.PASSIO_IOS = { apple: true };
      window.webkit = { messageHandlers: { passio: { postMessage() {} } } };
      const iphone = vu();
      p = ["google", "apple"];
      return { web, iphone, relie: vu() };
    });
    expect(r).toEqual({ web: false, iphone: true, relie: false });
  });
});
