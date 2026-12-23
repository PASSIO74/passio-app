// « Continuer avec Apple » (2026-12-21) — exigé par l'App Store (règle 4.8). Le bloc est lu dans
// js/app-02-state-utils.js tel qu'il est servi, puis exécuté seul avec des doublures.
//   ① hors de l'application iPhone : bouton caché, et un appel ne part nulle part ;
//   ② création de compte sans la case cochée : refus, RIEN ne part vers l'application ;
//   ③ connexion : l'application ne reçoit que l'EMPREINTE du nombre, Supabase reçoit le nombre ;
//      le drapeau de retour est posé, AUCUN accord n'est mémorisé (AUTH-03) ;
//   ④ création avec la case : l'accord est mémorisé avec les versions en vigueur ;
//   ⑤ fenêtre d'Apple refermée : ni message, ni drapeau ;
//   ⑥ refus de Supabase : les deux clés transitoires sont retirées, un message s'affiche ;
//   ⑦ session obtenue sans écouteur SIGNED_IN (session déjà là au démarrage) : la page se recharge ;
//      avec l'écouteur, elle ne se recharge pas une seconde fois.
//   ⑧ onglet changé pendant que la fenêtre d'Apple s'ouvre : aucun accord fabriqué ;
//   ⑨ app-08 : l'écriture d'état est fermée AVANT l'attente du consentement ;
//   ⑩ app-08 : un compte Apple neuf attend l'accord avant la création de son profil, comme Google.
// Mutations éprouvées : envoyer le nombre à l'application au lieu de l'empreinte (③ rougit),
// mémoriser l'accord en connexion (③), ne pas retirer le drapeau sur refus (⑥).
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto, createHash } from "node:crypto";
import { lireSource } from "../../scripts/lib/sources-app.cjs";

const app02 = lireSource("js/app-02-state-utils.js");
const debut = app02.indexOf("function appleDisponible()");
const fin = app02.indexOf("// L'écran de connexion peut être peint avant tout changement d'onglet.");
assert.ok(debut > 0 && fin > debut, "le bloc « Continuer avec Apple » est introuvable dans app-02");

function banc({ ios = true, mode = "signin", coche = false, reponse = { jeton: "JETON" }, erreurSupa = null, ecouteurPresent = false } = {}) {
  const b = { messages: [], postes: [], supa: [], stock: new Map(), amene: 0, exceptions: [], recharges: 0 };
  const ecouteurs = new Map();
  const bouton = { style: { display: "none" } };
  const window = {
    addEventListener: (n, f) => ecouteurs.set(n, f),
    removeEventListener: (n) => ecouteurs.delete(n),
  };
  if (ios) {
    window.PASSIO_IOS = { apple: true };
    window.webkit = { messageHandlers: { passio: { postMessage: (m) => {
      b.postes.push(m);
      setTimeout(() => { const f = ecouteurs.get("passio-apple"); if (f) f({ detail: reponse }); }, 0);
    } } } };
  }
  const bac = {
    window, console, setTimeout, clearTimeout, Promise, Uint8Array, Array, JSON, Date, TextEncoder, crypto: webcrypto,
    document: { getElementById: (id) => id === "authAppleBtn" ? bouton : id === "authConsent" ? { checked: coche } : null },
    localStorage: { setItem: (k, v) => b.stock.set(k, v), removeItem: (k) => b.stock.delete(k), getItem: (k) => b.stock.get(k) ?? null },
    // `ecouteurPresent` : l'écouteur SIGNED_IN d'app-08 consomme le drapeau pendant l'échange.
    supa: { auth: { signInWithIdToken: async (a) => { b.supa.push(a); if (ecouteurPresent && !erreurSupa) b.stock.delete("passio_oauth_pending"); return { error: erreurSupa }; } } },
    location: { reload: () => { b.recharges++; } },
    _authMode: mode, PASSIO_CGU_VERSION: "cgu-test", PASSIO_CONFIDENTIALITE_VERSION: "conf-test",
    _showAuthMsg: (t, type) => b.messages.push({ t, type }),
    _amenerConsentementAuxYeux: () => { b.amene++; },
    authHorsLigne: () => false,
    rcRefusAuth: () => "refus", messagePanneAuth: () => null,
    signalerExceptionAuth: (k, e) => { b.exceptions.push(String(e)); },
  };
  vm.createContext(bac);
  vm.runInContext(app02.slice(debut, fin), bac);
  b.bac = bac; b.bouton = bouton;
  return b;
}
const sha = (t) => createHash("sha256").update(t).digest("hex");

test("① hors de l'application iPhone : bouton caché, aucun départ", async () => {
  const b = banc({ ios: false });
  b.bac._majBoutonApple();
  assert.equal(b.bouton.style.display, "none");
  await b.bac.onbAppleAuth();
  assert.equal(b.supa.length, 0);
  assert.equal(b.messages.length, 1);
  const i = banc({ ios: true });
  i.bac._majBoutonApple();
  assert.equal(i.bouton.style.display, "flex");
});

test("② création sans la case cochée : refus, rien ne part", async () => {
  const b = banc({ mode: "signup", coche: false });
  await b.bac.onbAppleAuth();
  assert.equal(b.postes.length, 0);
  assert.equal(b.supa.length, 0);
  assert.equal(b.amene, 1);
  assert.equal(b.stock.size, 0);
});

test("③ connexion : empreinte à l'application, nombre à Supabase, aucun accord mémorisé", async () => {
  const b = banc({ mode: "signin" });
  await b.bac.onbAppleAuth();
  assert.equal(b.postes.length, 1);
  assert.equal(b.postes[0].action, "apple");
  assert.match(b.postes[0].nonce, /^[0-9a-f]{64}$/);
  assert.equal(b.supa.length, 1);
  assert.equal(b.supa[0].provider, "apple");
  assert.equal(b.supa[0].token, "JETON");
  assert.match(b.supa[0].nonce, /^[0-9a-f]{64}$/);
  assert.notEqual(b.supa[0].nonce, b.postes[0].nonce, "l'application ne doit jamais recevoir le nombre lui-même");
  assert.equal(sha(b.supa[0].nonce), b.postes[0].nonce);
  assert.equal(b.stock.get("passio_oauth_pending"), "1");
  assert.equal(b.stock.has("passio_oauth_cgu"), false);
  assert.equal(b.messages.length, 0);
});

test("④ création avec la case : l'accord est mémorisé", async () => {
  const b = banc({ mode: "signup", coche: true });
  await b.bac.onbAppleAuth();
  assert.equal(b.supa.length, 1);
  const accord = JSON.parse(b.stock.get("passio_oauth_cgu"));
  assert.equal(accord.cgu_version, "cgu-test");
  assert.equal(accord.confidentialite_version, "conf-test");
  assert.ok(!Number.isNaN(Date.parse(accord.cgu_accepted_at)));
});

test("⑤ fenêtre d'Apple refermée : ni message, ni drapeau", async () => {
  const b = banc({ reponse: { erreur: "annule" } });
  await b.bac.onbAppleAuth();
  assert.equal(b.supa.length, 0);
  assert.equal(b.messages.length, 0);
  assert.equal(b.stock.size, 0);
});

test("⑥ refus de Supabase : clés transitoires retirées, message affiché", async () => {
  const b = banc({ mode: "signup", coche: true, erreurSupa: { status: 400, message: "Unsupported provider" } });
  await b.bac.onbAppleAuth();
  assert.equal(b.stock.has("passio_oauth_pending"), false);
  assert.equal(b.stock.has("passio_oauth_cgu"), false);
  assert.equal(b.messages.length, 1);
  assert.equal(b.messages[0].type, "error");
  const sansJeton = banc({ reponse: { erreur: "echec" } });
  await sansJeton.bac.onbAppleAuth();
  assert.equal(sansJeton.supa.length, 0);
  assert.equal(sansJeton.messages.length, 1);
});

test("⑦ sans écouteur SIGNED_IN, la page se recharge ; avec lui, non", async () => {
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  const sans = banc({ mode: "signin" });
  await sans.bac.onbAppleAuth();
  assert.equal(sans.recharges, 0);
  await attendre(950);
  assert.equal(sans.recharges, 1);
  const avec = banc({ mode: "signin", ecouteurPresent: true });
  await avec.bac.onbAppleAuth();
  await attendre(950);
  assert.equal(avec.recharges, 0);
  const refus = banc({ erreurSupa: { status: 400, message: "x" } });
  await refus.bac.onbAppleAuth();
  await attendre(950);
  assert.equal(refus.recharges, 0);
});

test("⑧ l'onglet change pendant l'attente : la case non cochée ne devient pas un accord", async () => {
  const b = banc({ mode: "signin", coche: false });
  const depart = b.bac.onbAppleAuth();
  b.bac._authMode = "signup";
  await depart;
  assert.equal(b.supa.length, 1);
  assert.equal(b.stock.has("passio_oauth_cgu"), false);
});

const app08 = lireSource("js/app-08-ui-modals-tour.js");
test("⑨ retour OAuth : l'écriture d'état est fermée avant l'attente du consentement", () => {
  const i = app08.indexOf('if (event === "SIGNED_IN" && _oauthEnAttente) {');
  assert.ok(i > 0);
  const garde = app08.indexOf("_exigerRestaurationAvantEcriture(_uidSession)", i);
  const attente = app08.indexOf("await _poserConsentementOAuth()", i);
  assert.ok(garde > i && garde < attente);
});

test("⑩ un compte Apple neuf attend l'accord avant la création de son profil", () => {
  assert.match(app08, /provider === "google" \|\| user\?\.app_metadata\?\.provider === "apple"\) \{\s*if \(!user\.user_metadata\?\.cgu_accepted_at/);
});

// SUPPRESSION DU COMPTE (2026-12-22) : le lien « Se connecter avec Apple » se coupe avec le compte.
function bancSuppression({ revocation = true, providers = ["apple"], ...reste } = {}) {
  const b = banc(reste);
  if (b.bac.window.PASSIO_IOS) b.bac.window.PASSIO_IOS.revocation = revocation;
  b.bac._sessionSdkPersistee = () => (providers ? { user: { app_metadata: { providers } } } : null);
  return b;
}
test("⑪ suppression : le code part au serveur, et l'application sait pourquoi on la sollicite", async () => {
  const b = bancSuppression({ reponse: { code: "c.0.abc" } });
  assert.deepEqual({ ...await b.bac._codeAppleSuppression() }, { code: "c.0.abc" });
  assert.equal(b.postes[0].pour, "suppression");
  assert.match(b.postes[0].nonce, /^[0-9a-f]{64}$/);
  assert.equal(b.supa.length, 0, "aucune connexion");
});
test("⑫ suppression : compte sans Apple, autre navigateur, ancienne version de l'app — rien n'est demandé", async () => {
  for (const o of [{ providers: ["google"] }, { providers: null }, { ios: false }, { revocation: false }]) {
    const b = bancSuppression(o);
    assert.deepEqual({ ...await b.bac._codeAppleSuppression() }, { code: null }, JSON.stringify(o));
    assert.equal(b.postes.length, 0);
  }
});
test("⑬ suppression : fenêtre refermée = annulée ; panne d'Apple = on supprime quand même", async () => {
  assert.deepEqual({ ...await bancSuppression({ reponse: { erreur: "annule" } }).bac._codeAppleSuppression() }, { annule: true });
  assert.deepEqual({ ...await bancSuppression({ reponse: { erreur: "echec" } }).bac._codeAppleSuppression() }, { code: null });
  const b = bancSuppression({ reponse: { code: "x" } });
  const [un, deux] = await Promise.all([b.bac._codeAppleSuppression(), b.bac._codeAppleSuppression()]);
  assert.deepEqual([un.code, deux.annule], ["x", true], "un second appui n'ouvre rien et ne supprime rien");
});
test("⑭ connexion : le message à l'application n'a pas changé (aucun « pour »)", async () => {
  const b = banc({ mode: "signin" });
  await b.bac.onbAppleAuth();
  assert.deepEqual(Object.keys(b.postes[0]).sort(), ["action", "nonce"]);
});

// RELIER APPLE À UN COMPTE EXISTANT, ET SORTIR D'UN DOUBLON (2026-12-22).
function bancLien({ erreur = null, providers = ["google"], changeDeCompte = false, ...reste } = {}) {
  const b = banc(reste);
  let lectures = 0;
  Object.assign(b, { toasts: [], modales: [], liens: [] });
  b.bac._sessionSdkPersistee = () => (providers ? { user: { id: changeDeCompte && ++lectures > 2 ? "B" : "A", app_metadata: { providers } } } : null);
  b.bac.toast = (t) => b.toasts.push(t);
  b.bac.openModal = (h) => b.modales.push(h);
  b.bac.supa.auth.linkIdentity = async (a) => { b.liens.push(a); return { error: erreur }; };
  return b;
}
test("⑮ relier : `linkIdentity`, jamais une connexion ; l'application ne reçoit que l'empreinte", async () => {
  const b = bancLien();
  assert.equal(await b.bac.lierCompteApple(), true);
  assert.equal(b.supa.length, 0, "aucun changement de compte");
  assert.equal(b.liens[0].provider, "apple");
  assert.equal(sha(b.liens[0].nonce), b.postes[0].nonce);
  assert.equal(b.stock.size, 0, "aucun drapeau de retour de connexion");
});
test("⑯ relier : hors iPhone, sans compte ou déjà relié, rien ne part", async () => {
  for (const o of [{ ios: false }, { providers: null }, { providers: ["google", "apple"] }]) {
    const b = bancLien(o);
    assert.equal(await b.bac.lierCompteApple(), false);
    assert.equal(b.postes.length + b.liens.length, 0, JSON.stringify(o));
  }
});
test("⑰ relier : fenêtre refermée, compte changé, Apple déjà pris, refus", async () => {
  const annule = bancLien({ reponse: { erreur: "annule" } });
  await annule.bac.lierCompteApple();
  assert.equal(annule.liens.length + annule.toasts.length, 0);
  const change = bancLien({ changeDeCompte: true });
  assert.equal(await change.bac.lierCompteApple(), false);
  assert.equal(change.liens.length, 0, "jamais relié au compte arrivé entre-temps");
  const pris = bancLien({ erreur: { code: "identity_already_exists" } });
  assert.equal(await pris.bac.lierCompteApple(), false);
  assert.equal(pris.modales.length, 1);
  const refus = bancLien({ erreur: { code: "manual_linking_disabled" } });
  assert.equal(await refus.bac.lierCompteApple(), false);
  assert.match(refus.toasts[0], /n'a pas changé/);
});

const extrait = (a, z) => { const i = app02.indexOf(a), j = app02.indexOf(z, i); assert.ok(i > 0 && j > i, a); return app02.slice(i, j); };
const neuf = (o = {}) => ({ id: "A", created_at: new Date(Date.now() - 20000).toISOString(), app_metadata: { provider: "apple", providers: ["apple"] }, identities: [{ provider: "apple" }], user_metadata: {}, ...o });
function bancAbandon(user, reponse = { data: { ok: true } }) {
  const b = { appels: [], sorties: [] };
  const bac = { window: {}, console, Date, MY_UID: "A", CONSENTEMENT_REQUIS_KEY: "k",
    document: { querySelectorAll: () => [] }, localStorage: { removeItem() {} },
    discardPendingStateSave() {}, closeModal() {}, doLogout: async (i) => { b.sorties.push(i); },
    supa: { auth: { getUser: async () => ({ data: { user } }) }, functions: { invoke: async (n) => { b.appels.push(n); return reponse; } } } };
  vm.createContext(bac);
  vm.runInContext(extrait("function _motifConsentement(user)", "function consentementRequis()")
    + extrait("async function abandonnerCompteAppleNeuf()", "async function refuserConsentementRequis()"), bac);
  b.bac = bac;
  return b;
}
test("⑱ compte Apple neuf : le motif le dit ; les autres gardent le leur", () => {
  const { bac } = bancAbandon(neuf());
  assert.equal(bac._motifConsentement(neuf()), "apple_neuf");
  assert.equal(bac._motifConsentement(neuf({ created_at: "2026-09-01T10:00:00Z" })), "sans_trace");
  assert.equal(bac._motifConsentement(neuf({ app_metadata: { provider: "google", providers: ["google"] }, identities: [{ provider: "google" }] })), "google_neuf");
});
test("⑲ « J'ai déjà un compte » : le doublon neuf est supprimé, puis retour à la connexion", async () => {
  const b = bancAbandon(neuf());
  assert.equal(await b.bac.abandonnerCompteAppleNeuf(), true);
  assert.deepEqual(b.appels, ["delete-account"]);
  assert.deepEqual(b.sorties, ["signin"]);
});
test("⑳ un VRAI compte n'est jamais supprimé par ce bouton", async () => {
  const cas = {
    ancien: neuf({ created_at: new Date(Date.now() - 31 * 60000).toISOString() }),
    "relié à Google": neuf({ identities: [{ provider: "google" }, { provider: "apple" }] }),
    "fournisseur Google": neuf({ app_metadata: { providers: ["google", "apple"] } }),
    "accord posé": neuf({ user_metadata: { cgu_accepted_at: "2026-12-22T10:00:00Z" } }),
    "autre compte": neuf({ id: "B" }), "sans identité": neuf({ identities: [] }), "sans réponse": null,
  };
  for (const [nom, user] of Object.entries(cas)) {
    const b = bancAbandon(user);
    assert.equal(await b.bac.abandonnerCompteAppleNeuf(), false, nom);
    assert.equal(b.appels.length, 0, nom);
    assert.deepEqual(b.sorties, ["signin"], nom);
  }
  const echec = bancAbandon(neuf(), { error: { message: "x" } });
  assert.equal(await echec.bac.abandonnerCompteAppleNeuf(), false);
  assert.equal(echec.bac.window._suppressionEnCours, false);
});
