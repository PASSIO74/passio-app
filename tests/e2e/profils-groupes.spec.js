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
    const initial = supa.from.bind(supa);
    supa.from = function (table) {
      if (table !== "profiles") return initial(table);
      return {
        select() { return this; },
        eq(cle, id) { this.id = id; return this; },
        maybeSingle() {
          return new Promise((resolve, reject) => {
            __lecturesProfils.push({ lecteur: MY_UID, id: this.id, resolve, reject });
          });
        },
      };
    };
  });
});

test("vingt messages simultanés du même expéditeur partagent sa lecture sans perdre de message", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const conv = { id: "groupe_local", isGroup: true, groupName: "Local", userIds: [__auteur],
      messages: [], unread: 0, lastAt: Date.now(), _muted: true };
    getConversations().push(conv);
    const traitements = Array.from({ length: 20 }, (_, i) => _handleIncomingConvMessage({
      id: "groupe_message_" + i, conv_id: conv.id, from_id: __auteur, content: "Bonjour " + i,
      created_at: new Date().toISOString(),
    }));
    await Promise.resolve();
    const lectures = __lecturesProfils.map(l => l.id);
    for (const l of __lecturesProfils) l.resolve({ data: { username: "Léa", emoji: "🌿" } });
    await Promise.all(traitements);
    const connu = (await _fetchProfile(__auteur)).username;
    return { lectures, connu, noms: conv.messages.map(m => m.fromName), total: __lecturesProfils.length };
  });
  expect(resultat.lectures).toEqual(["11111111-1111-4111-8111-111111111111"]);
  expect(resultat.noms).toEqual(Array(20).fill("Léa"));
  expect(resultat.connu).toBe("Léa");
  expect(resultat.total).toBe(1);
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

test("refus, ligne absente, exception et panne synchrone laissent repartir la lecture suivante", async ({ page }) => {
  const resultat = await page.evaluate(async () => {
    const noms = [];
    for (const panne of ["refus", "absent", "exception"]) {
      const debut = __lecturesProfils.length;
      const p = _fetchProfile(__auteur);
      await Promise.resolve();
      for (const l of __lecturesProfils.slice(debut)) {
        if (panne === "exception") l.reject(new Error("réseau"));
        else l.resolve({ data: null, error: panne === "refus" ? { message: "refus" } : null });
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
