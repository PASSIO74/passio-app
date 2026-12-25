// IRL-12 — le pointage a une valeur : code secret servi par le serveur, verdict
// serveur pour le code, pas de pointage sans preuve.
//
// LE DÉFAUT (contre-revue Astra, chantier 8) : code d'accueil = hachage de
// l'id PUBLIC (calculable par quiconque), aucune fenêtre serveur, pointage
// possible sans inscription (rsvp forcé à going), et sans GPS le client
// pointait quand même. La base tient désormais le secret, la fenêtre et
// l'inscription (`migration_pointage_serveur_2026-09-14.sql`, banc SQL). Côté
// client, cette suite exige : ① l'organisateur affiche le secret SERVEUR, pas
// le code dérivé (RÉINJECTION) ; ② le code saisi est tranché par le serveur —
// verdicts rendus avec leurs mots, « ok » marque le pointage (RÉINJECTION) ;
// ③ sans position GPS, on ne pointe pas : le code est proposé (RÉINJECTION) ;
// ④ chemin GPS : un refus serveur annule le pointage local (RÉINJECTION) ;
// ⑤ activité de démonstration : le code dérivé reste le chemin local.
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID_MOI = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";

async function banc(page) {
  await page.route(/supabase\.co/, (route) => route.abort());
  await page.addInitScript((u) => { localStorage.setItem("passio_uid", u); }, UID_MOI);
  await bootOnboarded(page, null, 1, { sansIsolationDesDonnees: true });
  await page.evaluate(() => {
    window._supaReal = true;
    window.__toasts = []; window.toast = (t) => window.__toasts.push(String(t));
    window.__secret = "K7PQ2M"; window.__verdict = "ok"; window.__rpc = [];
    window.supaEventCheckinSecret = async () => window.__secret;
    window.supaPointerParCode = async (id, code) => { window.__rpc.push(code); return window.__verdict; };
    window.__checkin = true; window.supaCheckInEvent = async () => window.__checkin;
    window._announceNewBadges = () => {};
    state.seed.events = [{ id: "ev_r", title: "Rando réelle", passion: "musique", emoji: "🎸", city: "Paris", lat: 48.85, lng: 2.35,
      date: Date.now() - 10 * 60000, time: "10:00", desc: "", attendees: [MY_UID], maybes: [], waitlist: [], checkedIn: [],
      organizerId: MY_UID, status: "active", fromSupabase: true },
    { id: "ev_demo", title: "Démo", passion: "musique", emoji: "🎸", city: "Paris", lat: 48.85, lng: 2.35,
      date: Date.now() - 10 * 60000, time: "10:00", desc: "", attendees: [MY_UID], maybes: [], waitlist: [], checkedIn: [],
      organizerId: "u_orga", status: "active", fromSupabase: false }];
    state.user.checkedInEvents = []; state.user.eventRsvp = { ev_r: "going", ev_demo: "going" };
    renderIRL();
  });
}
const pointe = (page, id) => page.evaluate((id) => (state.user.checkedInEvents || []).includes(id), id);

test.describe("IRL-12 — pointage tenu par le serveur", () => {
  for (const accepter of [true, false]) {
    test("QR interrompu par le consentement : " + (accepter ? "confirmation manuelle" : "refus"), async ({ page }) => {
      await banc(page);
      await page.evaluate(interrompreLecture => {
        const ev = _findCanonicalEvent("ev_r");
        let premiereLecture = true;
        supaLoadEvents = async (auteur, id) => {
          if (interrompreLecture && premiereLecture) {
            premiereLecture = false;
            await new Promise(resolve => { window.__libererLecture = resolve; });
          }
          return id === ev.id ? [ev] : [];
        };
        window.__accords = 0;
        Object.defineProperty(supa, "auth", { configurable: true, value: { updateUser: () => {
          window.__accords++;
          return new Promise(resolve => { window.__finAccord = () => resolve({ error: null }); });
        } } });
        history.replaceState = () => { throw new DOMException("Quota", "SecurityError"); };
        doLogout = async () => {};
        if (interrompreLecture) state.seed.events = state.seed.events.filter(e => e.id !== ev.id);
        else localStorage.setItem(CONSENTEMENT_REQUIS_KEY, "1");
        location.hash = "#irl-checkin-ev_r-K7PQ2M";
      }, accepter);
      if (accepter) {
        await page.waitForFunction(() => !!window.__libererLecture);
        await page.evaluate(() => {
          localStorage.setItem(CONSENTEMENT_REQUIS_KEY, "1");
          ouvrirConsentementRequis();
          window.__libererLecture();
        });
      }
      await expect(page.locator("#consentRequisCase")).toBeVisible();
      if (!accepter) {
        await page.getByRole("button", { name: "Refuser et me déconnecter" }).click();
        expect(await page.evaluate(() => _qrConsentement)).toBeNull();
        expect(await page.evaluate(() => window.__rpc.length)).toBe(0);
        return;
      }
      await page.locator("#consentRequisCase").check();
      await page.getByRole("button", { name: "J’accepte et je continue" }).click();
      expect(await page.evaluate(() => accepterConsentementRequis())).toBe(false);
      expect(await page.evaluate(() => window.__accords)).toBe(1);
      await page.evaluate(() => window.__finAccord());
      const confirmer = page.getByRole("button", { name: "Confirmer mon arrivée", exact: true });
      await expect(confirmer).toBeVisible();
      expect(await page.evaluate(() => window.__rpc.length)).toBe(0);
      await confirmer.click();
      await expect.poll(() => pointe(page, "ev_r")).toBe(true);
      expect(await page.evaluate(() => window.__rpc)).toEqual(["K7PQ2M"]);
    });
  }
  test("l’accueil ouvert montre la présence une seule fois et conserve le QR affiché", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => {
      const delai = delaiDeleste;
      delaiDeleste = ms => ms === 12000 ? 150 : delai(ms);
      const ev = _findCanonicalEvent("ev_r");
      ev.date = Date.now() + 3600000 + 1500;
      window.__premiereLectureAccueil = null;
      supaLireParticipants = async () => {
        window.__premiereLectureAccueil ??= Date.now() - (ev.date - 3600000);
        return {
          listesLues: true, comptesLus: true, checkedByEvent: window.__departAccueil ? {} : { ev_r: [MY_UID] },
          countsByEvent: window.__departAccueil ? {} : { ev_r: { going: 1, maybe: 0, waitlist: 0, checked_in: 1 } },
        };
      };
      openEventDetails("ev_r");
      openEventCheckinQr("ev_r");
    });
    await expect(page.locator(".checkin-qr-frame svg")).toBeVisible();
    await expect(page.locator("[data-presence-total='ev_r']")).toHaveText("1 sur place");
    await expect(page.locator("#eventDetailPage .ev-here-dot")).toHaveCount(1);
    expect(await page.evaluate(() => window.__premiereLectureAccueil)).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => { window.__departAccueil = true; });
    await expect(page.locator("[data-presence-total='ev_r']")).toHaveText("0 sur place");
    await expect(page.locator("#eventDetailPage .ev-here-dot")).toHaveCount(0);
    await page.evaluate(() => { closeModal(); closeEventDetail(); });
    expect(await page.evaluate(() => _suiviPresences)).toBeNull();
  });

  test("① l'organisateur affiche le secret serveur, jamais le code dérivé", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      openEventCheckinQr("ev_r");
      await new Promise((res) => setTimeout(res, 150));
      const ev = _findCanonicalEvent("ev_r") || allEvents().find((e) => e.id === "ev_r");
      return { affiche: (document.querySelector(".checkin-code") || {}).textContent, derive: _eventCheckinCode(ev), lien: _eventCheckinUrl(ev, window._checkinCodeAffiche) };
    });
    // RÉINJECTION : sur le code d'avant, le code affiché est le code dérivé de l'id public.
    expect(r.affiche).toBe("K7PQ2M");
    expect(r.affiche).not.toBe(r.derive);
    expect(r.lien).toMatch(/#irl-checkin-ev_r-K7PQ2M$/);
  });

  test("② le code saisi est tranché par le serveur : refus dits, « ok » pointe", async ({ page }) => {
    await banc(page);
    const essai = (verdict, code) => page.evaluate(async ([verdict, code]) => {
      window.__verdict = verdict; window.__toasts = [];
      openCheckinCodeEntry("ev_r");
      document.getElementById("checkinCodeInput").value = code;
      await submitCheckinCode("ev_r"); await new Promise((res) => setTimeout(res, 50));
      return { rpc: window.__rpc.slice(-1)[0], toasts: window.__toasts.slice() };
    }, [verdict, code]);
    // RÉINJECTION : sur le code d'avant, le code est comparé LOCALEMENT au code dérivé — la RPC n'est jamais appelée.
    let r = await essai("code_incorrect", "ZZZZZZ");
    expect(r.rpc).toBe("ZZZZZZ");
    expect(r.toasts.some((t) => /Code incorrect/.test(t))).toBe(true);
    expect(await pointe(page, "ev_r")).toBe(false);
    r = await essai("non_inscrit", "K7PQ2M");
    expect(r.toasts.some((t) => /Inscris-toi/.test(t))).toBe(true);
    r = await essai("hors_fenetre", "K7PQ2M");
    expect(r.toasts.some((t) => /1 h avant/.test(t))).toBe(true);
    r = await essai("ok", "K7PQ2M");
    expect(r.toasts.some((t) => /Arrivée confirmée/.test(t))).toBe(true);
    expect(await pointe(page, "ev_r")).toBe(true);
  });

  test("③ sans position GPS, on ne pointe pas : le code d'accueil est proposé", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ok, ko) => ko({ code: 1, message: "denied" }) } });
      window.__toasts = [];
      checkInEvent("ev_r"); await new Promise((res) => setTimeout(res, 100));
      return { toasts: window.__toasts.slice(), saisie: !!document.getElementById("checkinCodeInput") };
    });
    // RÉINJECTION : sur le code d'avant, GPS refusé → pointé quand même (« on fait confiance »).
    expect(await pointe(page, "ev_r")).toBe(false);
    expect(r.toasts.some((t) => /Position indisponible/.test(t))).toBe(true);
    expect(r.saisie).toBe(true);
  });

  test("④ chemin GPS : un refus serveur (hors fenêtre) annule le pointage local", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ok) => ok({ coords: { latitude: 48.85, longitude: 2.35 } }) } });
      window.__checkin = false; window._irlRefusMotif = null; window.__toasts = [];
      window.supaCheckInEvent = async () => { window._irlRefusMotif = "hors_fenetre"; return false; };
      checkInEvent("ev_r"); await new Promise((res) => setTimeout(res, 150));
      return { toasts: window.__toasts.slice() };
    });
    // RÉINJECTION : sur le code d'avant, le verdict de supaCheckInEvent n'est pas lu → pointé localement.
    expect(await pointe(page, "ev_r")).toBe(false);
    expect(r.toasts.some((t) => /1 h avant/.test(t))).toBe(true);
    expect(r.toasts.some((t) => /Arrivée confirmée/.test(t))).toBe(false);
  });

  test("⑤ activité de démonstration : code dérivé, chemin local, rien au serveur", async ({ page }) => {
    await banc(page);
    const r = await page.evaluate(async () => {
      const ev = allEvents().find((e) => e.id === "ev_demo");
      window.__rpc = []; window.__toasts = [];
      openCheckinCodeEntry("ev_demo");
      document.getElementById("checkinCodeInput").value = _eventCheckinCode(ev);
      await submitCheckinCode("ev_demo"); await new Promise((res) => setTimeout(res, 50));
      return { rpc: window.__rpc.length, toasts: window.__toasts.slice() };
    });
    expect(r.rpc).toBe(0);
    expect(await pointe(page, "ev_demo")).toBe(true);
    expect(r.toasts.some((t) => /Arrivée confirmée/.test(t))).toBe(true);
  });

  // ── L'accueil en direct (2026-12-25) ──
  // Heures relatives : un passage n'est annoncé que s'il suit l'ouverture (heure du serveur).
  const heure = (s) => new Date(Date.now() + s * 1000).toISOString();
  const VERTE = { user_id: "u1", nom: "Inès V", etat: "ok", motif: "arrivee", complet: false, le: heure(60) };
  const ROUGE = { user_id: "u2", nom: "<img src=x onerror=window.__xss=1>", etat: "refuse", motif: "non_inscrit", complet: true, le: heure(65) };
  async function accueil(page, depart) {
    await banc(page);
    await page.evaluate((depart) => {
      const delai = delaiDeleste; delaiDeleste = (ms) => ms === ACCUEIL_DIRECT_MS ? 60 : delai(ms);
      window.__accueil = { sur_place: depart.length, passages: depart }; window.__lectures = 0;
      supaAccueilDirect = async () => { window.__lectures++; return window.__accueil && typeof window.__accueil === "object" ? { maintenant: new Date().toISOString(), ...window.__accueil } : window.__accueil; };
      openEventCheckinQr("ev_r");
    }, depart);
  }

  test("⑥ chaque scan s'affiche à l'accueil : vert validé, rouge non inscrit et complet, orange à valider", async ({ page }) => {
    await accueil(page, []);
    await expect(page.locator("#accueilDirect")).toContainText("en attente du prochain scan");
    await page.evaluate((p) => { window.__accueil = { sur_place: 1, passages: [p] }; }, VERTE);
    await expect(page.locator(".accueil-verdict.ok")).toContainText("Inès V");
    await expect(page.locator(".accueil-verdict.ok .accueil-icone")).toHaveText("✓");
    await expect(page.locator("[data-presence-total='ev_r']")).toHaveText("1 sur place");
    await page.evaluate((l) => { window.__accueil = { sur_place: 1, passages: l }; }, [ROUGE, VERTE]);
    await expect(page.locator(".accueil-verdict")).toHaveCount(1);
    await expect(page.locator(".accueil-verdict.refuse")).toContainText("Pas inscrit·e · plus de place");
    await expect(page.locator(".accueil-verdict.refuse .accueil-icone")).toHaveText("✕");
    await expect(page.locator(".accueil-passage")).toHaveCount(2);
    // Le nom vient d'un autre compte : du texte, jamais du balisage.
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await page.evaluate((l) => { window.__accueil = { sur_place: 2, passages: l }; },
      [{ user_id: "u3", nom: "Hugo", etat: "a_valider", motif: "arrivee", complet: false, le: heure(69) }, ROUGE, VERTE]);
    await expect(page.locator(".accueil-verdict.a_valider")).toContainText("Demande pas encore validée");
    // Le verdict ne couvre jamais le QR : la personne suivante scanne pendant ce temps.
    const [v, q] = await Promise.all([page.locator("#accueilDirect").boundingBox(), page.locator(".checkin-qr-frame").boundingBox()]);
    expect(v.y + v.height).toBeLessThanOrEqual(q.y);
  });

  test("⑦ les passages d'avant l'ouverture sont listés sans être annoncés ; fermer arrête la lecture", async ({ page }) => {
    await accueil(page, [{ ...VERTE, le: heure(-600) }]);
    await expect(page.locator(".accueil-passage.ok")).toHaveCount(1);
    await expect(page.locator(".accueil-verdict")).toHaveCount(0);
    // Un vieux passage qui remonte dans la liste (un autre a disparu) ne sonne pas non plus.
    await page.evaluate((p) => { window.__accueil = { sur_place: 1, passages: [p] }; }, { ...VERTE, user_id: "u9", nom: "Ancienne", le: heure(-900) });
    await expect(page.locator(".accueil-passage")).toContainText("Ancienne");
    await expect(page.locator(".accueil-verdict")).toHaveCount(0);
    await page.evaluate(() => closeModal());
    await expect.poll(() => page.evaluate(() => _accueilDirect)).toBeNull();
    const n = await page.evaluate(() => window.__lectures);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__lectures)).toBe(n);
  });

  test("⑧ connexion perdue : l'écran le dit ; base sans la fonction : l'écran d'avant", async ({ page }) => {
    await accueil(page, []);
    await expect(page.locator("#accueilDirect")).toContainText("en attente");
    // Une lecture qui PEND, pas seulement une lecture refusée.
    await page.evaluate(() => {
      ACCUEIL_LECTURE_MAX_MS = 100; ACCUEIL_COUPE_MS = 200;
      window.__lire = supaAccueilDirect; supaAccueilDirect = () => new Promise(() => {});
    });
    await expect(page.locator("#accueilDirect")).toContainText("Connexion perdue", { timeout: 9000 });
    await page.evaluate(() => { supaAccueilDirect = window.__lire; });
    await page.evaluate(() => { window.__accueil = { sur_place: 0, passages: [] }; });
    await expect(page.locator("#accueilDirect")).toContainText("en attente");
    await page.evaluate(() => { window.__accueil = "indisponible"; });
    await expect(page.locator("#accueilDirect")).toBeHidden();
    await expect(page.locator(".checkin-qr-frame svg")).toBeVisible();
  });

  test("⑨ activité privée, personne non invitée : le scan atteint le serveur et le refus est dit", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => {
      supaLoadEvents = async () => [];
      window.__verdict = "non_inscrit"; window.__toasts = [];
      location.hash = "#irl-checkin-ev_prive-K7PQ2M";
    });
    await expect.poll(() => page.evaluate(() => window.__rpc)).toEqual(["K7PQ2M"]);
    await expect.poll(() => page.evaluate(() => window.__toasts.join())).toContain("pas inscrit");
    expect(await page.evaluate(() => location.hash)).toBe("#irl");
  });

  test("⑩ un scan pendant que les premières lectures échouent est annoncé au retour", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => {
      const delai = delaiDeleste; delaiDeleste = (ms) => ms === ACCUEIL_DIRECT_MS ? 60 : delai(ms);
      window.__accueil = null; supaAccueilDirect = async () => window.__accueil;
      openEventCheckinQr("ev_r");
    });
    await page.waitForTimeout(500);
    await page.evaluate((p) => {
      const t = new Date().toISOString();
      window.__accueil = { maintenant: t, sur_place: 0, passages: [{ ...p, le: t }] };
    }, ROUGE);
    await expect(page.locator(".accueil-verdict.refuse")).toContainText("Pas inscrit·e");
  });

  test("⑪ déjà pointé sur l'appareil : le serveur juge quand même, et un retrait est dit", async ({ page }) => {
    await banc(page);
    const scan = (v) => page.evaluate(async (v) => {
      window.__verdict = v; window.__toasts = [];
      await _pointerParCodeServeur(_findCanonicalEvent("ev_r"), "K7PQ2M");
      return window.__toasts.join();
    }, v);
    await scan("ok");
    expect(await scan("deja_pointe")).toContain("déjà pointé");
    expect(await page.evaluate(() => window.__rpc.length)).toBe(2);
    expect(await scan("erreur")).toContain("déjà pointé");
    expect(await scan("non_inscrit")).toContain("Inscris-toi");
    expect(await pointe(page, "ev_r")).toBe(false);
  });

  test("⑫ activité privée après le consentement : rien ne part sans un geste", async ({ page }) => {
    await banc(page);
    await page.evaluate(() => {
      supaLoadEvents = async () => []; window.__verdict = "non_inscrit"; window.__toasts = [];
      openModal('<input type="checkbox" id="caseEssai">');
      _qrConsentement = { id: "ev_prive", code: "K7PQ2M", uid: MY_UID, etat: state };
      reprendreQrApresConsentement(document.getElementById("caseEssai"));
    });
    const b = page.locator("#confirmerScanSansFiche");
    await expect(b).toBeVisible();
    expect(await page.evaluate(() => window.__rpc.length)).toBe(0);
    await b.click();
    await expect.poll(() => page.evaluate(() => window.__toasts.join())).toContain("pas inscrit");
  });
});
