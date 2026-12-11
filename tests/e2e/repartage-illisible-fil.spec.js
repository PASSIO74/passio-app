// UN REPARTAGE ILLISIBLE N'ENTRE PAS DANS LE FIL (2026-12-11).
//
// Capture de Benjamin : « Ben - fondateur a partagé » au-dessus d'une carte
// vide « Publication indisponible », dans le fil d'un compte qui ne suivait
// pas l'auteur — PRIVÉ — de l'original. Décision : « il ne faut même pas
// afficher dans le fil le post pour les gens qui ne suivent pas la personne ».
// La base ne sert plus un tel repartage à un non-abonné
// (`migration_repartage_compte_prive_2026-12-11.sql`, banc
// `tests/sql/migration-repartage-compte-prive.test.sh`). Cette suite tient le
// filet CLIENT (`repartageMasquePourMoi`, app-02), qui couvre aussi ce qu'un
// appareil a déjà en mémoire et un original supprimé :
//   ① original absent de la relecture serveur → hors du fil ; ouvert
//      directement, la carte dit toujours « Publication indisponible »
//   ② original d'un compte privé que je ne suis pas → hors du fil
//   ③ je suis abonné du compte privé → le repartage passe, carte pleine
//   ④ je suis l'auteur de l'original → le repartage passe
//   ⑤ MON repartage d'un original illisible → je le vois toujours
//   ⑥ repartage d'un compte public → passe, carte pleine
//   ⑦ original supprimé sur cet appareil (pierre tombale) → hors du fil
//   ⑧ profil visité : même règle, la publication ordinaire reste
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const PROFIL_BEN = { username: "Ben", emoji: "✨", color: "#8b5cf6", avatar_url: null, is_private: false };
// Le repartage tel que PostgREST le renvoie : la légende de l'original est
// recopiée dans `shared_data` au moment du partage (`sharePostInFeed`).
const REPARTAGE = {
  id: "rep_prive", author_id: "u_ben", passion_id: "musique", mood: "creation",
  content: "A partagé une publication de Paul", media_url: null,
  created_at: "2026-12-11T15:20:27", is_reel: false, overlays: null, vlog: null,
  shared_from_post_id: "orig_prive",
  shared_data: JSON.stringify({ id: "orig_prive", text: "Concert au top", authorName: "Paul" }),
  event_id: null, profiles: PROFIL_BEN,
};
const ORIGINAL = {
  ...REPARTAGE, id: "orig_prive", author_id: "u_paul", content: "Concert au top",
  shared_from_post_id: null, shared_data: null, created_at: "2026-11-22T19:16:58",
  profiles: { ...PROFIL_BEN, username: "Paul", is_private: true },
};

// Le stub minimal de `supa` pour `supaLoadPosts` : une page, puis la lecture
// groupée des originaux cités (`.in("id", …)`), qui ne rend que `sources`.
async function poserSupa(page, o) {
  await page.evaluate((o) => {
    MY_UID = o.moi; window.MY_UID = o.moi;
    state.user.following = o.suivis || [];
    const vide = { data: [], error: null };
    const chaine = (rep) => {
      const c = {
        select: () => c, eq: () => c, in: () => c, limit: () => c,
        order: () => c, range: () => Promise.resolve(rep),
        then: (f) => Promise.resolve(rep).then(f),
      };
      return c;
    };
    supa = {
      from: function (table) {
        if (table !== "posts") return chaine(vide);
        return {
          select: function () {
            const page = chaine({ data: o.lignes, error: null });
            page.in = (col, ids) => col === "id"
              ? chaine({ data: (o.sources || []).filter(r => ids.includes(r.id)), error: null }) : page;
            return page;
          },
        };
      },
    };
  }, o);
}

// Relit la page comme le fil, la pose dans `supabasePosts`, et dit ce que le
// fil retient et ce que la carte citée écrirait à l'ouverture directe.
async function lireFil(page, idRepartage) {
  return page.evaluate(async (id) => {
    const posts = await supaLoadPosts(0);
    state.supabasePosts = posts;
    const rep = posts.find(p => p.id === id);
    const el = document.createElement("div");
    el.innerHTML = rep ? carteCiteeHTML(rep) : "";
    return {
      lu: !!rep,
      dansLeFil: allFeedPosts().some(p => p.id === id),
      carte: el.textContent.trim(),
    };
  }, idRepartage);
}

test.describe("Repartage dont l'original m'est illisible — hors du fil", () => {
  test("① original absent de la relecture serveur : hors du fil, carte « indisponible » à l'ouverture", async ({ page }) => {
    await bootOnboarded(page);
    await poserSupa(page, { moi: "u_lea", suivis: ["u_ben"], lignes: [REPARTAGE], sources: [] });
    const r = await lireFil(page, "rep_prive");
    expect(r.lu, "la page serveur porte bien le repartage (base pas encore migrée)").toBe(true);
    expect(r.dansLeFil, "un repartage sans original ne s'affiche pas dans le fil").toBe(false);
    expect(r.carte, "ouvert directement, la carte reste explicite").toBe("Publication indisponible");
  });

  test("② original d'un compte privé que je ne suis pas : hors du fil", async ({ page }) => {
    await bootOnboarded(page);
    await poserSupa(page, { moi: "u_lea", suivis: ["u_ben"], lignes: [REPARTAGE], sources: [ORIGINAL] });
    const r = await lireFil(page, "rep_prive");
    expect(r.lu).toBe(true);
    expect(r.dansLeFil, "le compte privé n'est pas suivi : rien de son contenu dans mon fil").toBe(false);
    expect(r.carte).toBe("Publication indisponible");
  });

  test("③ je suis abonné du compte privé : le repartage passe, carte pleine", async ({ page }) => {
    await bootOnboarded(page);
    await poserSupa(page, { moi: "u_marc", suivis: ["u_ben", "u_paul"], lignes: [REPARTAGE], sources: [ORIGINAL] });
    const r = await lireFil(page, "rep_prive");
    expect(r.dansLeFil, "un abonné du compte privé voit le repartage").toBe(true);
    expect(r.carte).toContain("Concert au top");
  });

  test("④ je suis l'auteur de l'original : le repartage passe", async ({ page }) => {
    await bootOnboarded(page);
    await poserSupa(page, { moi: "u_paul", suivis: [], lignes: [REPARTAGE], sources: [ORIGINAL] });
    const r = await lireFil(page, "rep_prive");
    expect(r.dansLeFil, "l'auteur de l'original voit qu'on l'a republié").toBe(true);
    expect(r.carte).toContain("Concert au top");
  });

  test("⑤ MON repartage d'un original illisible : je le vois toujours", async ({ page }) => {
    await bootOnboarded(page);
    const mien = { ...REPARTAGE, id: "rep_mien", author_id: "u_moi" };
    await poserSupa(page, { moi: "u_moi", suivis: [], lignes: [mien], sources: [] });
    const r = await lireFil(page, "rep_mien");
    expect(r.dansLeFil, "ma publication reste devant moi, pour la supprimer").toBe(true);
    expect(r.carte).toBe("Publication indisponible");
  });

  test("⑥ repartage d'un compte public : passe, carte pleine", async ({ page }) => {
    await bootOnboarded(page);
    const original = { ...ORIGINAL, id: "orig_public", author_id: "u_ines", content: "Ma lecture du moment",
      profiles: { ...PROFIL_BEN, username: "Inès", is_private: false } };
    const rep = { ...REPARTAGE, id: "rep_public", shared_from_post_id: "orig_public",
      shared_data: JSON.stringify({ id: "orig_public", text: "Ma lecture du moment", authorName: "Inès" }) };
    await poserSupa(page, { moi: "u_lea", suivis: ["u_ben"], lignes: [rep], sources: [original] });
    const r = await lireFil(page, "rep_public");
    expect(r.dansLeFil).toBe(true);
    expect(r.carte).toContain("Ma lecture du moment");
  });

  test("⑦ original supprimé sur cet appareil : hors du fil", async ({ page }) => {
    await bootOnboarded(page);
    const original = { ...ORIGINAL, profiles: { ...ORIGINAL.profiles, is_private: false } };
    await poserSupa(page, { moi: "u_lea", suivis: ["u_ben"], lignes: [REPARTAGE], sources: [original] });
    await page.evaluate(() => marquerPostSupprime("orig_prive"));
    const r = await lireFil(page, "rep_prive");
    expect(r.dansLeFil, "un repartage d'une publication supprimée n'a rien à montrer").toBe(false);
  });

  test("⑧ profil visité : le repartage illisible n'est pas listé, la publication ordinaire l'est", async ({ page }) => {
    await bootOnboarded(page);
    const ids = await page.evaluate(async () => {
      MY_UID = "u_moi"; window.MY_UID = "u_moi";
      state.user.following = ["u_lea"];
      state.supabasePosts = [
        { id: "vp_rep", authorId: "u_lea", authorName: "Léa", fromSupabase: true, type: "text", passion: "musique",
          text: "A partagé une publication de Paul", sharedReel: "vp_orig", _originalCite: null,
          sharedReelData: { id: "vp_orig", text: "Concert au top" }, createdAt: Date.now(), likes: 0, comments: [] },
        { id: "vp_ordinaire", authorId: "u_lea", authorName: "Léa", fromSupabase: true, type: "text", passion: "musique",
          text: "Bonjour", createdAt: Date.now() - 1000, likes: 0, comments: [] },
      ];
      await openUserProfile("u_lea");
      return ((window._visited && window._visited.posts) || []).map(p => p.id);
    });
    expect(ids, "la publication ordinaire est listée").toContain("vp_ordinaire");
    expect(ids, "le repartage illisible ne l'est pas").not.toContain("vp_rep");
  });
});
