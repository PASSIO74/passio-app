// Une lecture « profiles » par personne, même si plusieurs messages arrivent
// avant la réponse. Chaque test contrôle la vraie entrée de l'application et
// ne remplace que l'accès Supabase, sans compte distant.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

test.beforeEach(async ({ page }) => {
  await bootOnboarded(page);
  await page.evaluate(() => {
    _clearProfileCache();
    window.__lecturesProfils = [];
    window.__auteur = "11111111-1111-4111-8111-111111111111";
    window.__groupeLocal = () => {
      const conv = { id: "groupe_local", isGroup: true, groupName: "Local", userIds: [__auteur],
        messages: [], unread: 0, lastAt: Date.now(), _muted: true };
      getConversations().push(conv);
      return conv;
    };
    window.__recevoirMessage = (conv, i) => _handleIncomingConvMessage({
      id: "groupe_message_" + i, conv_id: conv.id, from_id: __auteur, content: "Bonjour " + i,
      created_at: new Date().toISOString(),
    });
    const initial = supa.from.bind(supa);
    supa.from = function (table) {
      if (table !== "profiles") return initial(table);
      return {
        select() { return this; },
        eq(cle, id) { this.id = id; return this; },
        abortSignal(signal) { this.signal = signal; return this; },
        maybeSingle() {
          return new Promise((resolve, reject) => {
            // Le transport de test ignore même l'annulation pour simuler un SDK bloqué.
            __lecturesProfils.push({ lecteur: MY_UID, id: this.id, signal: this.signal, resolve, reject });
          });
        },
      };
    };
  });
});

test("vingt messages simultanés partagent une lecture qui survit à la synchronisation du compte", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const conv = __groupeLocal();
    const traitements = Array.from({ length: 20 }, (_, i) => __recevoirMessage(conv, i));
    await Promise.resolve();
    const distant = {
      user: JSON.parse(JSON.stringify(state.user)), userPosts: [], deletedPostIds: ["retire"],
      notifications: [{ kind: "reward", text: "+4 pts" }, { kind: "message", text: "Bonjour" }],
    };
    _applyUserState(distant);
    const synchronise = state.deletedPostIds.includes("retire") && state.notifications.length === 1
      && state.notifications[0].kind === "message";
    const lectures = __lecturesProfils.map(l => l.id);
    for (const l of __lecturesProfils) l.resolve({ data: { username: "Léa", emoji: "🌿" } });
    await Promise.all(traitements);
    const connu = (await _fetchProfile(__auteur)).username;
    return { lectures, connu, synchronise, noms: conv.messages.map(m => m.fromName), total: __lecturesProfils.length };
  });
  expect(resultat.synchronise).toBe(true);
  expect(resultat.lectures).toEqual(["11111111-1111-4111-8111-111111111111"]);
  expect(resultat.noms).toEqual(Array(20).fill("Léa"));
  expect(resultat.connu).toBe("Léa");
  expect(resultat.total).toBe(1);
});

test("une conversation sans nom vérifié permet une nouvelle lecture du profil", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    _primeProfileCache([{ userId: __auteur, userName: "Passionné" }]);
    const lecture = _fetchProfile(__auteur);
    await Promise.resolve();
    __lecturesProfils[0]?.resolve({ data: { username: "Léa" } });
    return { nom: (await lecture).username, total: __lecturesProfils.length };
  });
  expect(resultat).toEqual({ nom: "Léa", total: 1 });
});

test("une lecture bloquée libère les messages et une réponse tardive ne remplace pas le nouveau nom", async ({ page }) => {
  await page.clock.install();
  await page.evaluate(() => {
    window.__conv = __groupeLocal();
    window.__bloques = Promise.all([__recevoirMessage(__conv, 0), __recevoirMessage(__conv, 1)]);
  });
  await page.clock.fastForward(10001);
  expect(await page.evaluate(() => __lecturesProfils[0]?.signal?.aborted)).toBe(true);
  const resultat = await page.evaluate(async () => {
    await __bloques;
    const suivant = __recevoirMessage(__conv, 2);
    await Promise.resolve();
    __lecturesProfils[1]?.resolve({ data: { username: "Léa" } });
    await suivant;
    __lecturesProfils[0].resolve({ data: { username: "Ancien nom" } });
    await Promise.resolve();
    return { noms: __conv.messages.map(m => m.fromName), total: __lecturesProfils.length,
      retenu: (await _fetchProfile(__auteur)).username };
  });
  expect(resultat).toEqual({ noms: ["Passionné", "Passionné", "Léa"], total: 2, retenu: "Léa" });
});

test("un auteur différent démarre sans attendre le premier et partage aussi sa lecture", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const autre = "22222222-2222-4222-8222-222222222222";
    const attentes = Array.from({ length: 10 }, (_, i) => _fetchProfile(i % 2 ? autre : __auteur));
    await Promise.resolve();
    const demandes = __lecturesProfils.slice().reverse();
    for (const l of demandes) l.resolve({ data: { username: l.id === autre ? "Noé" : "Léa" } });
    const noms = (await Promise.all(attentes)).map(p => p.username);
    return { nombre: demandes.length, noms };
  });
  expect(resultat.nombre).toBe(2);
  expect(resultat.noms).toEqual(Array.from({ length: 10 }, (_, i) => i % 2 ? "Noé" : "Léa"));
});

for (const cas of ["purge", "compte", "état remplacé"]) {
  test("une ancienne réponse est inoffensive après " + cas + ", même pendant une nouvelle lecture", async ({ page }) => {
    const resultat = await page.evaluate(async cas => {
      const ancien = _fetchProfile(__auteur);
      await Promise.resolve();
      if (cas === "purge") _clearProfileCache();
      else if (cas === "compte") MY_UID = "33333333-3333-4333-8333-333333333333";
      else state = { ...state };
      const nouveau = _fetchProfile(__auteur);
      await Promise.resolve();
      const avant = __lecturesProfils.length;
      __lecturesProfils[0].resolve({ data: { username: "Ancienne lecture", avatar_url: "ancien.jpg" } });
      const repli = await ancien;
      const fuite = _profileCache.has(__auteur) || !!userById(__auteur);
      const simultane = _fetchProfile(__auteur);
      await Promise.resolve();
      for (const l of __lecturesProfils.slice(1)) l.resolve({ data: { username: "Nouvelle lecture" } });
      const profils = await Promise.all([nouveau, simultane]);
      return { avant, repli, fuite, total: __lecturesProfils.length, noms: profils.map(p => p.username),
        retenu: _profileCache.get(__auteur)?.username };
    }, cas);
    expect(resultat.avant).toBe(2);
    expect(resultat.repli).toMatchObject({ username: "Passionné", photoUrl: null });
    expect(resultat.fuite).toBe(false);
    expect(resultat.total).toBe(2);
    expect(resultat.noms).toEqual(["Nouvelle lecture", "Nouvelle lecture"]);
    expect(resultat.retenu).toBe("Nouvelle lecture");
  });
}

test("vingt messages espacés sans profil visible ne paient qu'une lecture puis le profil est réessayé", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const conv = __groupeLocal();
    const maintenant = Date.now;
    let instant = maintenant();
    Date.now = () => instant;
    try {
      for (let i = 0; i < 20; i++) {
        const message = __recevoirMessage(conv, i);
        await Promise.resolve();
        __lecturesProfils.at(-1)?.resolve({ data: null, error: null });
        await message;
        instant += 1000;
      }
      const lectures = __lecturesProfils.length;
      const inscrit = _profileCache.has(__auteur) || !!userById(__auteur);
      instant += 11000;
      const message = __recevoirMessage(conv, 20);
      await Promise.resolve();
      __lecturesProfils.at(-1)?.resolve({ data: { username: "Léa" } });
      await message;
      return { lectures, inscrit, total: __lecturesProfils.length, noms: conv.messages.map(m => m.fromName) };
    } finally { Date.now = maintenant; }
  });
  expect(resultat.lectures).toBe(1);
  expect(resultat.inscrit).toBe(false);
  expect(resultat.total).toBe(2);
  expect(resultat.noms).toEqual([...Array(20).fill("Passionné"), "Léa"]);
});

test("une absence n'est pas partagée après une purge, un changement de compte ou d'état", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const noms = [];
    for (const cas of ["début", "purge", "compte", "état"]) {
      if (cas === "purge") _clearProfileCache();
      if (cas === "compte") MY_UID = "33333333-3333-4333-8333-333333333333";
      if (cas === "état") state = { ...state };
      const lecture = _fetchProfile(__auteur);
      await Promise.resolve();
      __lecturesProfils.at(-1)?.resolve({ data: cas === "état" ? { username: "Léa" } : null });
      noms.push((await lecture).username);
    }
    return { noms, total: __lecturesProfils.length };
  });
  expect(resultat.total).toBe(4);
  expect(resultat.noms).toEqual(["Passionné", "Passionné", "Passionné", "Léa"]);
});

test("refus, réponse invalide, exception et panne synchrone laissent repartir la lecture suivante", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const noms = [];
    for (const panne of ["refus", "invalide", "exception"]) {
      const debut = __lecturesProfils.length;
      const p = _fetchProfile(__auteur);
      await Promise.resolve();
      for (const l of __lecturesProfils.slice(debut)) {
        if (panne === "exception") l.reject(new Error("réseau"));
        else l.resolve(panne === "refus" ? { data: null, error: { message: "refus" } } : {});
      }
      noms.push((await p).username);
    }
    const initial = supa.from;
    supa.from = () => { throw new Error("indisponible"); };
    noms.push((await _fetchProfile(__auteur)).username);
    supa.from = initial;
    const enCache = _profileCache.has(__auteur);
    const nouvelEssai = _fetchProfile(__auteur);
    await Promise.resolve();
    for (const l of __lecturesProfils) l.resolve({ data: { username: "Léa" } });
    noms.push((await nouvelEssai).username);
    return { enCache, noms, total: __lecturesProfils.length };
  });
  expect(resultat.enCache).toBe(false);
  expect(resultat.noms).toEqual(["Passionné", "Passionné", "Passionné", "Passionné", "Léa"]);
  expect(resultat.total).toBe(4);
});
