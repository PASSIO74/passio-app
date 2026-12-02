// Rencontrer — derniers résidus (2026-11-28).
//
//   ① la couverture d'une activité SUPPRIMÉE quitte le stockage, après la
//      suppression confirmée par la base ;
//   ② une couverture PARTAGÉE (dates d'une série) reste : une autre activité la porte ;
//   ③ une suppression refusée par la base ne touche pas au stockage.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const COUV = "https://exemple.supabase.co/storage/v1/object/public/content/events/moi/couv-1.jpg";

async function supprimer(page, { autre = false, verdict = true } = {}) {
  return page.evaluate(async ({ COUV, autre, verdict }) => {
    const ev = { id: "evt_der_1", title: "Sortie", passion: "musique", emoji: "🎸", date: Date.now() + 2 * 86400000,
      city: "Annecy", organizerId: MY_UID, attendees: [MY_UID], status: "active", coverUrl: COUV };
    state.userEvents = [ev];
    if (autre) state.userEvents.push({ ...ev, id: "evt_der_2", date: ev.date + 7 * 86400000 });
    saveState();
    const retraits = [];
    window._supaReal = true;
    window._uidEstUnCompte = () => true;
    window.supaDeleteEvent = async () => verdict;
    window._prevenirSuppressionActivite = () => 0;
    window.confirmerAction = async () => true;
    // `supa` est un `let` de portée script (app-08) : on remplace le BINDING, pas window.supa.
    supa = Object.assign({}, supa || {}, {
      storage: { from: (seau) => ({ remove: async (chemins) => { retraits.push({ seau, chemins }); return { data: [], error: null }; } }) },
    });
    await deleteEventConfirm("evt_der_1");
    await new Promise((r) => setTimeout(r, 50));
    return retraits;
  }, { COUV, autre, verdict });
}

test.describe("Rencontrer — derniers résidus", () => {
  test("① la couverture d'une activité supprimée quitte le stockage", async ({ page }) => {
    await bootOnboarded(page);
    const retraits = await supprimer(page);
    expect(retraits.length).toBe(1);
    expect(retraits[0].seau).toBe("content");
    expect(retraits[0].chemins).toContain("events/moi/couv-1.jpg");
  });

  test("② une couverture partagée par une autre date de la série reste", async ({ page }) => {
    await bootOnboarded(page);
    expect(await supprimer(page, { autre: true })).toEqual([]);
  });

  test("③ une suppression refusée par la base ne touche pas au stockage", async ({ page }) => {
    await bootOnboarded(page);
    expect(await supprimer(page, { verdict: false })).toEqual([]);
  });
});
