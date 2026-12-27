// ============================================================================
// MENTIONS @ DANS LES PUBLICATIONS (2026-12-12) — js/mentions-publications.js
// ----------------------------------------------------------------------------
// Demande de Benjamin, capture du Studio (« @lea » tapé dans « Ton message ») :
// « Il faut pouvoir marquer les utilisateurs avec le @ dans les posts ».
//
//  ① taper « @lé » dans le Studio propose Léa (compte réel connu), ni un compte
//     bloqué, ni un personnage de démonstration, ni soi ; la choisir insère
//     « @Léa Vulliet » et ferme la boîte ; un identifiant d'office n'est pas montré
//  ② au clavier : flèches + Entrée ; Échap ferme
//  ③ dès 3 lettres, la recherche de personnes complète la liste (pas avant)
//  ④ dans le texte d'une publication, « @Léa Vulliet » est un lien vers son
//     profil — le toucher n'ouvre PAS la publication ; le reste reste échappé
//  ⑤ un nom inconnu de l'appareil est demandé à la base (une requête), puis le
//     texte est repeint sur place
//  ⑥ « Lire la suite » ne coupe pas une mention ; le dépliage la garde
//  ⑦ une publication d'EXEMPLE ne porte aucun lien ; la coupure rend le texte
//  ⑧ la publication CONFIRMÉE par la base prévient les comptes nommés (une fois),
//     par `notifier_mentions` genre 'publication' — rien sur un refus
//  ⑨ une correction ne prévient que les comptes NOUVELLEMENT nommés
//  ⑩ toucher une notification de mention : publication absente de l'appareil →
//     cherchée puis ouverte ; groupe → la conversation
//  Relecture indépendante du 2026-12-12 :
//  ⑪ un nom COURT connu n'avale pas un nom plus long : « @Marc Dupont » avec
//     seul « Marc » en mémoire prévient Marc Dupont, pas Marc ; et un appareil
//     qui n'a croisé personne (file rejouée après un rechargement) prévient
//     quand même, la base ayant résolu les noms AVANT l'envoi
//  ⑫ la carte tronquée lie exactement ce que le texte entier lie
//  ⑬ une composition en cours (IME) garde Entrée
//  ⑭ un nom trouvé en base n'est pas redemandé en boucle (mon propre compte)
//  Seconde relecture du 2026-12-12 :
//  ⑮ une résolution EN VOL (lancée par la carte, peinte avant l'insert) est
//     ATTENDUE : la notification ne part pas sur l'ancien cache (Marc)
//  ⑯ la base ne répond pas : la mention douteuse ne prévient personne
//  ⑰ la base n'avait pas répondu à la carte : le nom est redemandé avant de
//     prévenir, et c'est Marc Dupont qui est prévenu
// ============================================================================
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");
const { UID_PUBLICATION, installerSessionPublication } = require("./publication-sdk-fixture");

const LEA = "11111111-1111-4111-8111-111111111111";
const MARC = "22222222-2222-4222-8222-222222222222";
const INES = "33333333-3333-4333-8333-333333333333";
const BLOQUEE = "44444444-4444-4444-8444-444444444444";

// Les comptes réels que l'appareil « connaît » : posés par la VRAIE porte
// (`cacheRemoteProfile`), comme le fait le fil.
async function poserComptes(page) {
  await page.evaluate(([lea, marc, bloquee]) => {
    cacheRemoteProfile({ id: lea, username: "Léa Vulliet", handle: "lea.vulliet", emoji: "🌿", color: "#22c55e", avatar_url: null });
    cacheRemoteProfile({ id: marc, username: "Marc", handle: "membre.0123456789abcdef01", emoji: "🎸", color: "#f97316", avatar_url: null });
    cacheRemoteProfile({ id: bloquee, username: "Léna Bloquée", handle: "lena.b", emoji: "🚫", color: "#64748b", avatar_url: null });
    state.user.blocked = [bloquee];
    // Un personnage de démonstration au nom proche : jamais proposé.
    state.seed.users.push({ id: "u_demo_lea", name: "Léonie Démo", profileEmoji: "🎭", avatar: "#7c3aed" });
  }, [LEA, MARC, BLOQUEE]);
}

async function ouvrirStudio(page) {
  await page.evaluate(() => goTo("studio"));
  await expect(page.locator("#postText")).toBeVisible();
}

async function rendrePost(page, post) {
  return page.evaluate((post) => {
    let box = document.getElementById("__mp");
    if (box) box.remove();
    box = document.createElement("div");
    box.id = "__mp";
    box.innerHTML = renderPostHTML(post);
    _lierCartesFil(box);
    document.body.prepend(box);
    return box.querySelector(".post-body").innerHTML;
  }, post);
}

async function verifierMention(page, lien, id) {
  await page.evaluate(() => {
    window.__gestesMention = [];
    window.openUserProfile = (...args) => window.__gestesMention.push(["profil", ...args]);
    window.openFeedPost = window.openPost = () => window.__gestesMention.push(["publication"]);
  });
  await expect(lien).not.toHaveAttribute("onclick", /.+/);
  await lien.press("Space");
  expect(await page.evaluate(() => window.__gestesMention)).toEqual([["profil", id, "mention"]]);
}

const POST = (texte, extra) => Object.assign({
  id: "p_mp", authorId: MARC, passion: "cuisine", type: "text", text: texte,
  mood: "creation", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase", fromSupabase: true,
}, extra || {});

test.describe("Mentions @ dans les publications", () => {
  test("① le Studio propose les comptes réels connus, et insère « @Nom »", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    await ouvrirStudio(page);
    await page.locator("#postText").fill("Une belle découverte 😁 @lé");
    const boite = page.locator("#mentionBoxPublication");
    await expect(boite).toBeVisible();
    const lignes = boite.locator(".mention-row");
    await expect(lignes).toHaveCount(1);
    await expect(lignes.first().locator(".mention-name")).toHaveText("Léa Vulliet");
    await expect(lignes.first().locator(".mention-handle")).toHaveText("@lea.vulliet");
    // Ni la bloquée, ni le personnage de démonstration.
    await expect(boite).not.toContainText("Léna");
    await expect(boite).not.toContainText("Léonie");
    await lignes.first().click();
    await expect(page.locator("#postText")).toHaveValue("Une belle découverte 😁 @Léa Vulliet ");
    await expect(boite).toHaveCount(0);
    // Le champ garde le focus et le curseur suit la mention.
    const etat = await page.evaluate(() => ({ focus: document.activeElement && document.activeElement.id, pos: document.getElementById("postText").selectionStart }));
    expect(etat.focus).toBe("postText");
    expect(etat.pos).toBe("Une belle découverte 😁 @Léa Vulliet ".length);
  });

  test("② au clavier ; un identifiant d'office n'est pas montré ; Échap ferme", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    await ouvrirStudio(page);
    await page.locator("#postText").fill("Merci @ma");
    const boite = page.locator("#mentionBoxPublication");
    await expect(boite.locator(".mention-row")).toHaveCount(1);
    await expect(boite.locator(".mention-name")).toHaveText("Marc");
    await expect(boite.locator(".mention-handle"), "« membre.… » est attribué d'office : rien à montrer").toHaveCount(0);
    await page.locator("#postText").press("Enter");
    await expect(page.locator("#postText")).toHaveValue("Merci @Marc ");
    await page.locator("#postText").pressSequentially("et @l");
    await expect(boite).toBeVisible();
    await page.locator("#postText").press("Escape");
    await expect(boite).toHaveCount(0);
    await expect(page.locator("#postText")).toHaveValue("Merci @Marc et @l");
  });

  test("③ la recherche de personnes complète la liste, dès 3 lettres seulement", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    await page.evaluate((ines) => {
      window.__recherches = [];
      window.supaSearchUsers = async function (q) {
        window.__recherches.push(q);
        return [
          { id: ines, username: "Inès Martin", handle: "ines.m", emoji: "🌸", color: "#ec4899", photoUrl: null, bio: "", passions: [] },
          { id: "u_demo_x", username: "Inès Démo", handle: "", emoji: "🎭", color: "#000", photoUrl: null, bio: "", passions: [] },
          { id: "55555555-5555-4555-8555-555555555555", username: "Zoé", handle: "zoe", emoji: "🌙", color: "#000", photoUrl: null, bio: "j'aime les inès", passions: [] },
        ];
      };
    }, INES);
    await ouvrirStudio(page);
    await page.locator("#postText").fill("Avec @in");
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => window.__recherches.length), "2 lettres : pas de recherche").toBe(0);
    await page.locator("#postText").fill("Avec @ine");
    const boite = page.locator("#mentionBoxPublication");
    await expect(boite.locator(".mention-name")).toHaveText(["Inès Martin"]);
    expect(await page.evaluate(() => window.__recherches)).toEqual(["ine"]);
    await boite.locator(".mention-row").first().click();
    await expect(page.locator("#postText")).toHaveValue("Avec @Inès Martin ");
  });

  test("④ dans une publication, la mention ouvre le profil — pas la publication ; le reste est échappé", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    const html = await rendrePost(page, POST("Merci @Léa Vulliet et @Marc ! <img src=x onerror=\"window.__xss=1\"> @Inconnu bob@mail.fr"));
    expect(html).not.toContain("<img");
    await expect(page.locator("#__mp .post-mention")).toHaveText(["@Léa Vulliet", "@Marc"]);
    await expect(page.locator("#__mp .post-mention").first()).toHaveAttribute("data-mention", LEA);
    await page.evaluate(() => {
      window.__appels = [];
      window.openUserProfile = function () { window.__appels.push(["profil"].concat([].slice.call(arguments))); };
      window.openPost = function () { window.__appels.push(["post"].concat([].slice.call(arguments))); };
      window.openFeedPost = function () { window.__appels.push(["post"].concat([].slice.call(arguments))); };
    });
    await page.locator("#__mp .post-mention").first().click();
    expect(await page.evaluate(() => window.__appels)).toEqual([["profil", LEA, "mention"]]);
    // Au clavier aussi (gestionnaire générique des role="button").
    await page.evaluate(() => { window.__appels = []; });
    await page.locator("#__mp .post-mention").nth(1).focus();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.__appels)).toEqual([["profil", MARC, "mention"]]);
    // Le reste du texte ouvre toujours la publication.
    await page.evaluate(() => { window.__appels = []; });
    await page.locator("#__mp .post-body").click({ position: { x: 2, y: 2 } });
    expect((await page.evaluate(() => window.__appels)).map((a) => a[0])).toEqual(["post"]);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test("⑤ un nom inconnu est demandé à la base une fois, puis repeint sur place", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    await page.evaluate((ines) => {
      // Le démarrage lit aussi les photos des passions après 3 s via .or().
      // Isoler ce lecteur dans ce test. Tous les filtres restent comptabilisés.
      window.PASSIO_PHOTO_PASSION_PARTAGEE = false;
      window.__filtres = [];
      window._supaReal = true;
      // Toute requête rend une page vide, sauf la recherche de noms (`or`) sur `profiles`.
      const ligne = { id: ines, username: "Inès Martin", handle: "ines.m", emoji: "🌸", color: "#ec4899", avatar_url: null };
      const vraiSupa = window.supa;
      window.supa = Object.assign({}, vraiSupa, {
        from: function (table) {
          let filtre = null;
          const q = new Proxy({}, { get: function (_, k) {
            if (k === "then") return function (a, b) { return Promise.resolve({ data: filtre && table === "profiles" ? [ligne] : [], error: null }).then(a, b); };
            if (k === "or") return function (f) { filtre = f; window.__filtres.push({ table: table, filtre: f }); return q; };
            return function () { return q; };
          } });
          return q;
        },
      });
      supa = window.supa;
      // La publication est dans l'état, comme une page du fil.
      state.supabasePosts = state.supabasePosts || [];
    }, INES);
    const post = POST("Bravo @Inès Martin pour la rando !", { id: "p_inconnu" });
    await page.evaluate((p) => { state.supabasePosts.push(p); }, post);
    const avant = await rendrePost(page, post);
    expect(avant).not.toContain("post-mention");
    await expect(page.locator("#__mp .post-mention")).toHaveText(["@Inès Martin"]);
    await expect(page.locator("#__mp .post-mention")).toHaveAttribute("data-mention", INES);
    const filtres = await page.evaluate(() => window.__filtres);
    expect(filtres).toEqual([{ table: "profiles", filtre: expect.stringContaining('username.ilike."inès martin"') }]);
    // Le lien qui vient de remplacer le texte est déjà actif, sans ouvrir la publication.
    await verifierMention(page, page.locator("#__mp .post-mention"), INES);
    // Un second rendu ne redemande rien : le compte est connu.
    await rendrePost(page, post);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__filtres)).toEqual(filtres);
  });

  test("⑥ « Lire la suite » ne coupe pas une mention, et le dépliage la garde", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    const debut = "x".repeat(212) + " ";
    const texte = debut + "@Léa Vulliet et la suite du texte qui continue encore un peu";
    const post = POST(texte, { id: "p_long" });
    await page.evaluate((p) => { state.supabasePosts = state.supabasePosts || []; state.supabasePosts.push(p); }, post);
    await rendrePost(page, post);
    const corps = page.locator("#__mp .post-body");
    await expect(corps.locator(".post-mention")).toHaveCount(0);
    expect(await corps.evaluate((b) => b.firstChild.textContent)).toBe(debut + "… ");
    await corps.locator(".post-lire-suite").click();
    await expect(corps.locator(".post-mention")).toHaveText(["@Léa Vulliet"]);
    expect(await corps.textContent()).toBe(texte);
    await expect(corps).toBeFocused();
    await verifierMention(page, corps.locator(".post-mention"), LEA);
  });

  test("⑦ une publication d'exemple n'a pas de lien ; la coupure rend le texte d'avant", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("passio_mentions_publications", "0"));
    await bootOnboarded(page);
    await poserComptes(page);
    const coupe = await rendrePost(page, POST("Merci @Léa Vulliet <b>!</b>"));
    expect(coupe).toBe("Merci @Léa Vulliet &lt;b&gt;!&lt;/b&gt;");
    await ouvrirStudio(page);
    await page.locator("#postText").fill("Hello @lé");
    await page.waitForTimeout(300);
    await expect(page.locator("#mentionBoxPublication")).toHaveCount(0);
    await page.evaluate(() => localStorage.removeItem("passio_mentions_publications"));
    const exemple = await rendrePost(page, POST("Merci @Léa Vulliet", { _source: "seed" }));
    expect(exemple).toBe("Merci @Léa Vulliet");
  });
});

// ── La publication confirmée prévient : vrai point d'écriture, SDK factice ──
async function bootServeur(page) {
  await bootOnboarded(page, null, 1, {});
  await page.evaluate(installerSessionPublication, UID_PUBLICATION);
  await page.evaluate(() => {
    window.__rpc = []; window.__pushes = []; window.__inserts = []; window.__refuserInsert = false;
    window.__profilsBase = []; window.__lecturesNoms = 0;
    // La résolution des noms peut être LENTE (`__delaiNoms`, ms) ou EN PANNE
    // (`__panneNoms` : nombre de prochaines requêtes refusées).
    window.__delaiNoms = 0; window.__panneNoms = 0;
    window.supabase = {
      createClient: () => ({
        auth: window.__publicationSDK.auth,
        rpc: (nom, args) => { window.__rpc.push({ nom, args }); return Promise.resolve({ data: { demandees: (args.p_mentionnes || []).length, notifiees: 1 }, error: null }); },
        functions: { invoke: (nom, opts) => { window.__pushes.push({ nom, body: opts && opts.body }); return Promise.resolve({ data: { ok: true }, error: null }); } },
        from: (t) => ({
          select: () => {
            let noms = null;
            const q = {
              eq: () => q, in: () => q, order: () => q, limit: () => q, neq: () => q, gte: () => q, lt: () => q,
              // La résolution des noms (`username.ilike."…"`) : la petite base répond.
              or: (f) => {
                const m = [...String(f).matchAll(/username\.ilike\."([^"]*)"/g)].map((x) => x[1]);
                if (t === "profiles" && m.length) { noms = m; window.__lecturesNoms++; }
                return q;
              },
              maybeSingle: async () => ({ data: null, error: null }),
              then: (f, r) => {
                const reponse = () => {
                  if (noms && window.__panneNoms > 0) { window.__panneNoms--; return { data: null, error: { code: "08006", message: "panne de test" } }; }
                  return { data: noms ? window.__profilsBase.filter((p) => noms.includes(String(p.username).toLowerCase())) : [], error: null };
                };
                if (!noms || !window.__delaiNoms) return Promise.resolve(reponse()).then(f, r);
                return new Promise((ok) => setTimeout(() => ok(reponse()), window.__delaiNoms)).then(f, r);
              },
            };
            return q;
          },
          insert: (p) => window.__publicationSDK.ecriture(() => {
            window.__inserts.push({ t, p });
            if (window.__refuserInsert) return { data: null, error: { code: "42501", message: "refus de test" } };
            return { data: Array.isArray(p) ? p : [p], error: null };
          }),
          upsert: () => Promise.resolve({ data: [], error: null }),
          update: (p) => {
            window.__inserts.push({ t, update: p });
            const r = { data: [{ id: "p_corr", edited_at: new Date().toISOString() }], error: null };
            const q = { eq: () => q, select: async () => r, then: (f) => Promise.resolve(r).then(f) };
            return q;
          },
          delete: () => { const q = { eq: () => q, then: (f) => Promise.resolve({ data: [], error: null }).then(f) }; return q; },
        }),
      }),
    };
    window._supaReal = false;
    _initRealSupa();
    window.supaPublishPostWithRetry = window.__vraiSupa.publishPost;
  });
  await poserComptes(page);
}

test.describe("Mentions @ — prévenir les comptes nommés", () => {
  test("⑧ une publication confirmée prévient Léa et Marc, une fois ; un refus ne prévient personne", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async () => {
      const ok = await supaPublishPostWithRetry({ id: "p_pub", passion: "musique", mood: "all", text: "Concert avec @Léa Vulliet et @Marc 🎶 (et moi)", type: "text", createdAt: Date.now() });
      await new Promise((r) => setTimeout(r, 80));
      // Une seconde confirmation de la MÊME publication (réessai) ne prévient pas deux fois.
      await PassioMentions.apresPublication({ id: "p_pub", text: "Concert avec @Léa Vulliet et @Marc 🎶 (et moi)" });
      window.__refuserInsert = true;
      const ko = await supaPublishPostWithRetry({ id: "p_refus", passion: "musique", mood: "all", text: "Avec @Léa Vulliet", type: "text", createdAt: Date.now() }, 1);
      await new Promise((r) => setTimeout(r, 80));
      return { ok, ko, rpc: window.__rpc.filter((x) => x.nom === "notifier_mentions"), pushes: window.__pushes };
    });
    expect(vu.ok).toBe(true);
    expect(vu.ko).toBe(false);
    expect(vu.rpc.length, JSON.stringify(vu.rpc)).toBe(1);
    expect(vu.rpc[0].args.p_genre).toBe("publication");
    expect(vu.rpc[0].args.p_ref_id).toBe("p_pub");
    expect(vu.rpc[0].args.p_mentionnes.sort()).toEqual([LEA, MARC].sort());
    const pushes = vu.pushes.filter((p) => p.nom === "notify-call" && p.body.kind === "mention");
    expect(pushes.map((p) => p.body.toUserId).sort()).toEqual([LEA, MARC].sort());
  });

  test("⑨ une correction ne prévient que le compte nouvellement nommé", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async () => {
      const p = { id: "p_corr", authorId: MY_UID, passion: "musique", type: "text", text: "Balade avec @Léa Vulliet", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase", fromSupabase: true };
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(p);
      modifierTextePublication("p_corr");
      document.getElementById("pubTexteEdit").value = "Balade avec @Léa Vulliet et @Marc";
      await enregistrerTextePublication("p_corr");
      await new Promise((r) => setTimeout(r, 80));
      return { rpc: window.__rpc.filter((x) => x.nom === "notifier_mentions"), texte: findPostAnywhere("p_corr").text };
    });
    expect(vu.texte).toBe("Balade avec @Léa Vulliet et @Marc");
    expect(vu.rpc.length).toBe(1);
    expect(vu.rpc[0].args).toMatchObject({ p_genre: "publication", p_ref_id: "p_corr", p_mentionnes: [MARC] });
  });

  test("⑲ ma copie locale (userPosts) passe avant la copie serveur : la correction part quand même en base (Benjamin, 2026-12-14)", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async () => {
      // La publication telle que le Studio l'a laissée : une copie `userPosts`
      // SANS `fromSupabase`, et la copie relue du serveur dans `supabasePosts`.
      const base = { id: "p_loc", authorId: MY_UID, passion: "musique", type: "text", text: "Une belle découverte", createdAt: Date.now(), likes: 0, comments: [] };
      state.userPosts = state.userPosts || [];
      state.userPosts.unshift(Object.assign({}, base));
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(Object.assign({}, base, { _source: "supabase", fromSupabase: true }));
      const avant = window.__rpc.length;
      modifierTextePublication("p_loc");
      document.getElementById("pubTexteEdit").value = "Une belle découverte @Léa Vulliet";
      await enregistrerTextePublication("p_loc");
      await new Promise((r) => setTimeout(r, 80));
      return { rpc: window.__rpc.slice(avant).filter((x) => x.nom === "notifier_mentions"), texte: findPostAnywhere("p_loc").text, maj: window.__inserts.filter((i) => i.t === "posts" && i.update) };
    });
    // La correction est partie EN BASE (avant : « sur cet appareil » seulement).
    expect(vu.maj.length).toBe(1);
    expect(vu.texte).toBe("Une belle découverte @Léa Vulliet");
    expect(vu.rpc.length, JSON.stringify(vu.rpc)).toBe(1);
    expect(vu.rpc[0].args).toMatchObject({ p_genre: "publication", p_ref_id: "p_loc", p_mentionnes: [LEA] });
  });

  test("⑳ une correction restée sur l'appareil (avant #1258) repart : comparée au texte du SERVEUR, et la mention est prévenue", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async () => {
      // L'état laissé sur le téléphone de Benjamin : la copie locale porte déjà
      // la correction (jamais partie), la copie relue du serveur l'ancien texte.
      const base = { id: "p_rest", authorId: MY_UID, passion: "musique", type: "text", createdAt: Date.now(), likes: 0, comments: [] };
      state.userPosts = state.userPosts || [];
      state.userPosts.unshift(Object.assign({}, base, { text: "Une belle découverte @Léa Vulliet" }));
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(Object.assign({}, base, { text: "Une belle découverte", _source: "supabase", fromSupabase: true }));
      const avant = window.__rpc.length;
      modifierTextePublication("p_rest");
      // Benjamin rappuie sur « Enregistrer » sans rien changer.
      await enregistrerTextePublication("p_rest");
      await new Promise((r) => setTimeout(r, 80));
      return { rpc: window.__rpc.slice(avant).filter((x) => x.nom === "notifier_mentions"), maj: window.__inserts.filter((i) => i.t === "posts" && i.update) };
    });
    expect(vu.maj.length).toBe(1);
    expect(vu.rpc.length, JSON.stringify(vu.rpc)).toBe(1);
    expect(vu.rpc[0].args).toMatchObject({ p_genre: "publication", p_ref_id: "p_rest", p_mentionnes: [LEA] });
  });

  test("⑨ bis la correction propose aussi les comptes dans « Modifier le texte »", async ({ page }) => {
    await bootServeur(page);
    await page.evaluate(() => {
      const p = { id: "p_corr", authorId: MY_UID, passion: "musique", type: "text", text: "Balade", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase", fromSupabase: true };
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(p);
      modifierTextePublication("p_corr");
    });
    // « @léa » : le SDK factice relit une liste de blocages vide en arrière-plan,
    // la bloquée n'est pas le sujet ici (①).
    await page.locator("#pubTexteEdit").fill("Balade avec @léa");
    await expect(page.locator("#mentionBoxPublication .mention-name")).toHaveText(["Léa Vulliet"]);
  });

  test("⑱ un nom tapé EN ENTIER ferme la boîte : « Enregistrer » reçoit l'appui (Benjamin, 2026-12-12)", async ({ page }) => {
    await bootServeur(page);
    await page.evaluate(() => {
      const p = { id: "p_corr", authorId: MY_UID, passion: "musique", type: "text", text: "Une belle découverte", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase", fromSupabase: true };
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(p);
      modifierTextePublication("p_corr");
    });
    const champ = page.locator("#pubTexteEdit");
    await champ.fill("Une belle découverte\n\n@Léa Vul");
    await expect(page.locator("#mentionBoxPublication .mention-name"), "un nom partiel : la boîte propose").toHaveText(["Léa Vulliet"]);
    for (const c of "liet") await champ.press(c);
    await expect(page.locator("#mentionBoxPublication"), "le nom complet : la boîte se ferme").toHaveCount(0);
    const bouton = page.locator("#pubTexteEnregistrer");
    const atteint = await bouton.evaluate((b) => {
      // Dès que les suggestions se ferment, le bouton doit être à sa place.
      const r = b.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
    });
    expect(atteint, "rien ne couvre le bouton").toBe(true);
    await bouton.click();
    await expect.poll(() => page.evaluate(() => findPostAnywhere("p_corr").text)).toBe("Une belle découverte\n\n@Léa Vulliet");
  });

  test("⑩ notification de mention : publication cherchée puis ouverte ; groupe → conversation", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async (marc) => {
      window.__ouverts = [];
      window.openPost = function (id) { window.__ouverts.push(["post", id]); };
      window.openConversation = function (id) { window.__ouverts.push(["conv", id]); };
      window._lienPartageChercherPost = async function (id) {
        window.__ouverts.push(["cherche", id]);
        state.supabasePosts.push({ id: id, authorId: marc, passion: "musique", type: "text", text: "Avec @Léa Vulliet", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase" });
      };
      openNotifTarget({ id: "n1", kind: "mention", refId: "p_loin", fromId: marc });
      await new Promise((r) => setTimeout(r, 60));
      getConversations().push({ id: "grp_mp", isGroup: true, groupName: "Rando", userIds: [marc], messages: [] });
      openNotifTarget({ id: "n2", kind: "mention", refId: "grp_mp", fromId: marc });
      await new Promise((r) => setTimeout(r, 30));
      return window.__ouverts;
    }, MARC);
    expect(vu).toEqual([["cherche", "p_loin"], ["post", "p_loin"], ["conv", "grp_mp"]]);
  });

  test("⑪ un nom court connu n'avale pas un nom plus long ; un appareil vierge prévient quand même", async ({ page }) => {
    await bootServeur(page);
    const DUPONT = "66666666-6666-4666-8666-666666666666";
    const vu = await page.evaluate(async ([lea, dupont]) => {
      window.__profilsBase = [
        { id: dupont, username: "Marc Dupont", handle: "membre.aaaaaaaaaaaaaaaaaa", emoji: "🧗", color: "#0ea5e9", avatar_url: null },
        { id: lea, username: "Léa Vulliet", handle: "lea.vulliet", emoji: "🌿", color: "#22c55e", avatar_url: null },
      ];
      // L'appareil ne connaît que « Marc » (le compte court), pas Léa : comme après un rechargement.
      state.seed.users = state.seed.users.filter((u) => u.id !== lea);
      const ok = await supaPublishPostWithRetry({ id: "p_long_nom", passion: "musique", mood: "all", text: "Grimpe avec @Marc Dupont et @Léa Vulliet", type: "text", createdAt: Date.now() });
      await new Promise((r) => setTimeout(r, 120));
      return { ok, rpc: window.__rpc.filter((x) => x.nom === "notifier_mentions") };
    }, [LEA, DUPONT]);
    expect(vu.ok).toBe(true);
    expect(vu.rpc.length).toBe(1);
    expect(vu.rpc[0].args.p_mentionnes.sort(), "Marc Dupont et Léa — jamais Marc").toEqual([LEA, DUPONT].sort());
    // Le texte, lui, lie Marc Dupont (le nom le plus long qui existe).
    const html = await rendrePost(page, POST("Grimpe avec @Marc Dupont", { id: "p_lien_long" }));
    expect(html).toContain('data-mention="' + DUPONT + '"');
    expect(html).not.toContain('data-mention="' + MARC + '"');
  });

  test("⑫ la carte tronquée lie exactement ce que le texte entier lie", async ({ page }) => {
    await bootOnboarded(page);
    const N1 = "77777777-7777-4777-8777-777777777777", N2 = "88888888-8888-4888-8888-888888888888";
    await page.evaluate(([n1, n2]) => {
      cacheRemoteProfile({ id: n1, username: "Nina", handle: "nina", emoji: "🌸", color: "#ec4899", avatar_url: null });
      cacheRemoteProfile({ id: n2, username: "Nina Costa", handle: "nina.costa", emoji: "🌊", color: "#0ea5e9", avatar_url: null });
    }, [N1, N2]);
    // « Nina Costa » se termine pile à la coupe (220), mais le texte continue : « Costanza ».
    const texte = "x".repeat(208) + " @Nina Costanza est là, et la suite continue encore un peu";
    const post = POST(texte, { id: "p_coupe" });
    await page.evaluate((p) => { state.supabasePosts = state.supabasePosts || []; state.supabasePosts.push(p); }, post);
    await rendrePost(page, post);
    const corps = page.locator("#__mp .post-body");
    await expect(corps.locator(".post-mention")).toHaveText(["@Nina"]);
    await expect(corps.locator(".post-mention")).toHaveAttribute("data-mention", N1);
    await corps.locator(".post-lire-suite").click();
    await expect(corps.locator(".post-mention")).toHaveText(["@Nina"]);
  });

  test("⑬ une composition en cours (IME) garde Entrée : la boîte ne choisit rien", async ({ page }) => {
    await bootOnboarded(page);
    await poserComptes(page);
    await ouvrirStudio(page);
    await page.locator("#postText").fill("Merci @ma");
    await expect(page.locator("#mentionBoxPublication .mention-row")).toHaveCount(1);
    await page.locator("#postText").evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }));
    });
    await expect(page.locator("#postText")).toHaveValue("Merci @ma");
    await expect(page.locator("#mentionBoxPublication")).toBeVisible();
  });

  test("⑭ un nom trouvé en base n'est pas redemandé en boucle (mon propre compte)", async ({ page }) => {
    await bootServeur(page);
    const vu = await page.evaluate(async (moi) => {
      // En base, mon compte s'appelle « Ben Serveur » ; ici, « Audit QA ».
      window.__profilsBase = [{ id: moi, username: "Ben Serveur", handle: "ben.s", emoji: "🛠️", color: "#7c3aed", avatar_url: null }];
      const p = { id: "p_moi", authorId: "55555555-5555-4555-8555-555555555555", passion: "musique", type: "text", text: "Merci @Ben Serveur !", createdAt: Date.now(), likes: 0, comments: [], _source: "supabase" };
      state.supabasePosts = state.supabasePosts || [];
      state.supabasePosts.push(p);
      const box = document.createElement("div");
      box.id = "__mp_moi";
      box.innerHTML = renderPostHTML(p);
      _lierCartesFil(box);
      document.body.prepend(box);
      await new Promise((r) => setTimeout(r, 1500));
      return { lectures: window.__lecturesNoms, lien: (box.querySelector(".post-mention") || {}).outerHTML || "" };
    }, UID_PUBLICATION);
    expect(vu.lectures, "une requête, pas une boucle").toBe(1);
    expect(vu.lien).toContain('data-mention="' + UID_PUBLICATION + '"');
  });

  // « @Marc Dupont », l'appareil ne connaît que « Marc », la base connaît « Marc Dupont ».
  const DUPONT = "66666666-6666-4666-8666-666666666666";
  const LIGNE_DUPONT = { id: DUPONT, username: "Marc Dupont", handle: "marc.dupont", emoji: "🧗", color: "#0ea5e9", avatar_url: null };
  async function publierApresCarte(page, { delai, pannes, id }) {
    return page.evaluate(async ([ligne, delai, pannes, id]) => {
      window.__profilsBase = [ligne];
      window.__delaiNoms = delai; window.__panneNoms = pannes;
      const texte = "Grimpe avec @Marc Dupont";
      // Le Studio peint la carte AVANT l'insert : sa résolution part 250 ms plus tard.
      PassioMentions.corpsHTML(texte);
      await new Promise((r) => setTimeout(r, 400));
      const lecturesCarte = window.__lecturesNoms;
      const enVol = PassioMentions._etat().enVol;
      const ok = await supaPublishPostWithRetry({ id, passion: "musique", mood: "all", text: texte, type: "text", createdAt: Date.now() });
      const rpc = () => window.__rpc.filter((x) => x.nom === "notifier_mentions");
      for (let i = 0; i < 30 && !rpc().length; i++) await new Promise((r) => setTimeout(r, 100));
      return { ok, lecturesCarte, enVol, lectures: window.__lecturesNoms, rpc: rpc() };
    }, [LIGNE_DUPONT, delai, pannes, id]);
  }

  test("⑮ une résolution EN VOL est attendue : la notification ne part pas sur l'ancien cache", async ({ page }) => {
    await bootServeur(page);
    const vu = await publierApresCarte(page, { delai: 900, pannes: 0, id: "p_course" });
    expect(vu.ok).toBe(true);
    expect(vu.lecturesCarte, "la carte a lancé SA requête").toBe(1);
    expect(vu.enVol, "… encore en vol quand la publication est confirmée").toEqual(["marc dupont"]);
    expect(vu.rpc.length).toBe(1);
    expect(vu.rpc[0].args.p_mentionnes, "Marc Dupont — jamais Marc").toEqual([DUPONT]);
    expect(vu.lectures, "la requête en vol est attendue, pas doublée").toBe(1);
  });

  test("⑯ la base ne répond pas : la mention douteuse ne prévient personne", async ({ page }) => {
    await bootServeur(page);
    const vu = await publierApresCarte(page, { delai: 0, pannes: 99, id: "p_panne" });
    expect(vu.ok).toBe(true);
    expect(vu.lectures, "la carte, puis deux essais avant de prévenir").toBe(3);
    expect(vu.rpc, "ni Marc ni personne : le nom n'est pas tranché").toEqual([]);
  });

  test("⑰ la base n'avait pas répondu à la carte : le nom est redemandé avant de prévenir", async ({ page }) => {
    await bootServeur(page);
    const vu = await publierApresCarte(page, { delai: 0, pannes: 1, id: "p_reprise" });
    expect(vu.ok).toBe(true);
    expect(vu.lectures, "la carte (refusée), puis une demande qui aboutit").toBe(2);
    expect(vu.rpc.length).toBe(1);
    expect(vu.rpc[0].args.p_mentionnes).toEqual([DUPONT]);
  });
});
