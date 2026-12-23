// Réouverture avec le vrai client, la vraie projection de sauvegarde et le
// serveur factice. Le journal des appels distingue un POST évité d'un POST
// qui aurait simplement réécrit les mêmes données.
const { test, expect } = require("@playwright/test");
const { FauxServeur, ouvrirCompte } = require("./audit-2026-11-parcours-faux-serveur");

const A = "aaaaaaaa-0000-4000-8000-000000000042";
const B = "bbbbbbbb-0000-4000-8000-000000000043";
const date = "2026-01-02T03:04:05.123456+00:00";
test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

// PostgreSQL peut rendre les clés des objets JSON dans un autre ordre.
// En revanche, la position des éléments dans un tableau fait partie de l'état.
function inverserCles(valeur) {
  if (Array.isArray(valeur)) return valeur.map(inverserCles);
  if (!valeur || typeof valeur !== "object") return valeur;
  return Object.fromEntries(Object.entries(valeur).reverse().map(([k, v]) => [k, inverserCles(v)]));
}

async function compteSynchronise(context) {
  const serveur = new FauxServeur();
  serveur.compte(A, "alice_synchro");
  // Les routes de page de FauxServeur traitent Supabase en priorité.
  await context.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue() : route.abort());
  const { page } = await ouvrirCompte(context, serveur, A, { nom: "alice_synchro" });
  await page.waitForFunction(() => window._supaInitTerminee && !_savingUserState && !_flushingPendingState,
    null, { timeout: 30000 });
  const donnees = await page.evaluate(date => {
    state._stateSyncedAt = date;
    state.user.likedPosts = ["premiere", "seconde"];
    // Comme boot(), signaler une sauvegarde. Isoler l'appel explicite du
    // minuteur de fond pour que le journal ne mélange pas deux opérations.
    saveState();
    clearTimeout(_stateSyncTimer);
    _stateSyncTimer = null;
    if (!_stateDirty || !_peutPousserEtat() || localStorage.getItem(_pendingUserStateKey(MY_UID)))
      throw Error("Préparation du compte de retour incomplète");
    return JSON.parse(JSON.stringify(_syncableState()));
  }, date);
  const data = inverserCles(donnees);
  data._ecriture = "e_temoin_serveur";
  data._stateSyncedAt = "2026-01-01T00:00:00.000Z";
  serveur.t.user_state = [{ user_id: A, updated_at: date, data }];
  const debut = serveur.journal.length;
  const appels = () => serveur.journal.slice(debut).filter(r => r.table === "user_state").map(r => r.m);
  return { page, serveur, appels };
}

async function relire(page, cas = "identique") {
  return page.evaluate(async cas => {
    const ouverture = preparerReouverture();
    if (!ouverture || !ouverture.reutilisable()) throw Error("Réouverture indisponible");
    if (cas === "modification") state.user.profiles[0].bio = "Modifiée hors connexion";
    if (cas === "file") {
      if (!_queuePendingUserState({ user_id: MY_UID, updated_at: new Date().toISOString(), data: _syncableState() }))
        throw Error("Mise en file impossible");
    }
    const fusion = await supaLoadUserState(ouverture);
    await ouverture.profil;
    return { fusion, lu: ouverture.etatLu, sale: _stateDirty,
      file: !!localStorage.getItem(_pendingUserStateKey(MY_UID)) };
  }, cas);
}

test("même compte et contenu, seule la lecture de l'état est nécessaire", async ({ context }) => {
  const { page, serveur, appels } = await compteSynchronise(context);
  expect(await relire(page)).toEqual({ fusion: false, lu: true, sale: false, file: false });
  expect(appels()).toEqual(["GET"]);
  expect(serveur.t.user_state[0].data._ecriture).toBe("e_temoin_serveur");
  // Même un vidage explicite doit constater que rien ne reste à écrire.
  await page.evaluate(() => supaSaveUserState());
  expect(appels()).toEqual(["GET"]);
});

test("même date mais modification locale hors ligne, l'écriture parvient au serveur", async ({ context }) => {
  const { page, serveur, appels } = await compteSynchronise(context);
  expect(await relire(page, "modification")).toEqual({ fusion: false, lu: true, sale: false, file: false });
  expect(appels()).toEqual(["GET", "POST"]);
  expect(serveur.t.user_state[0].data.user.profiles[0].bio).toBe("Modifiée hors connexion");
});

test("une modification faite pendant la lecture du compte est envoyée", async ({ context }) => {
  const { page, serveur, appels } = await compteSynchronise(context);
  let modifie = false;
  await page.route(/supabase\.co\/rest\/v1\/user_state/, async route => {
    if (!modifie && route.request().method() === "GET") {
      await page.evaluate(() => {
        state.user.profiles[0].bio = "Modifiée pendant la lecture";
        saveState();
      });
      modifie = true;
    }
    return route.fallback();
  });
  expect(await relire(page)).toEqual({ fusion: false, lu: true, sale: false, file: false });
  expect(modifie).toBe(true);
  expect(appels()).toEqual(["GET", "POST"]);
  expect(serveur.t.user_state[0].data.user.profiles[0].bio).toBe("Modifiée pendant la lecture");
});

test("file existante et POST refusé, la sauvegarde reste à rejouer", async ({ context }) => {
  const { page, serveur, appels } = await compteSynchronise(context);
  serveur.pannes.push({ table: "user_state", methode: "POST", status: 400, fois: 1 });
  expect(await relire(page, "file")).toEqual({ fusion: false, lu: true, sale: true, file: true });
  expect(appels()).toEqual(["GET", "POST"]);
  expect(serveur.t.user_state[0].data._ecriture).toBe("e_temoin_serveur");
});

test("lecture refusée, aucun acquittement ni envoi à l'aveugle", async ({ context }) => {
  const { page, serveur, appels } = await compteSynchronise(context);
  serveur.pannes.push({ table: "user_state", methode: "GET", status: 400, fois: 1 });
  expect(await relire(page)).toEqual({ fusion: false, lu: false, sale: true, file: false });
  expect(appels()).toEqual(["GET"]);
});

test("égalité stricte, identité, horodatage et écritures en vol", async ({ context }) => {
  const { page, serveur } = await compteSynchronise(context);
  const verdicts = await page.evaluate(async ({ ligne, autre }) => {
    const ouverture = preparerReouverture();
    if (!ouverture) throw Error("Réouverture indisponible");
    await ouverture.profil;
    const verifier = (candidat = ligne) => _etatDejaSynchronise(ouverture, MY_UID, candidat);
    const variante = changer => {
      const copie = structuredClone(ligne);
      changer(copie);
      return verifier(copie);
    };
    const resultats = {
      identique: verifier(),
      sansOuverture: _etatDejaSynchronise(null, MY_UID, ligne),
      autreCompte: _etatDejaSynchronise(ouverture, autre, ligne),
      autreFormat: variante(r => { r.updated_at = r.updated_at.replace("+00:00", "Z"); }),
      ordreTableau: variante(r => r.data.user.likedPosts.reverse()),
      champImbrique: variante(r => { r.data.user.profiles[0]._ecriture = "autre"; }),
      sansDonnees: variante(r => { r.data = null; }),
    };
    const dateLocale = state._stateSyncedAt;
    try {
      state._stateSyncedAt = "date invalide";
      resultats.dateInvalide = variante(r => { r.updated_at = state._stateSyncedAt; });
    } finally { state._stateSyncedAt = dateLocale; }
    const ecriture = _savingUserState;
    try {
      _savingUserState = Promise.resolve();
      resultats.ecritureEnCours = verifier();
    } finally { _savingUserState = ecriture; }
    try {
      _saveUserStateAgain = true;
      resultats.aRejouer = verifier();
    } finally { _saveUserStateAgain = false; }
    try {
      window._hydratingState = true;
      resultats.hydratation = verifier();
    } finally { window._hydratingState = false; }
    const cle = _pendingUserStateKey(MY_UID);
    try {
      localStorage.setItem(cle, "{}");
      resultats.enFile = verifier();
    } finally { localStorage.removeItem(cle); }
    try {
      _flushingPendingState = true;
      resultats.rejeuEnCours = verifier();
    } finally { _flushingPendingState = false; }
    try {
      localStorage.setItem("passio_uid", autre);
      resultats.bascule = verifier();
    } finally { localStorage.setItem("passio_uid", MY_UID); }
    return resultats;
  }, { ligne: serveur.t.user_state[0], autre: B });
  expect(verdicts).toEqual({ identique: true, sansOuverture: false, autreCompte: false,
    autreFormat: false, ordreTableau: false, champImbrique: false, sansDonnees: false,
    dateInvalide: false, ecritureEnCours: false, rejeuEnCours: false, bascule: false,
    aRejouer: false, hydratation: false, enFile: false });
});
