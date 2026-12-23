// ═════════════════════════════════════════════════════════════════════════════════════════════════
// LE LIEU D'UNE ACTIVITÉ — audit de sécurité du 06/11, B-17 et G-07 (lot 4)
//
// Tout compte lisait l'adresse et le téléphone de toute activité, sans s'inscrire. Ils passent par la RPC
// `adresses_activites`, pour l'organisation et pour qui vient :
//   ① un compte ne les demande plus à la table, et reçoit ce que la RPC lui rend ;
//   ② tant que la base n'a pas le lot (PGRST202), repli sur les colonnes : le client part en ligne d'abord ;
//   ③ une lecture en échec n'est pas une adresse vide : l'édition n'efface rien, ce qu'on tape reste ;
//   ④ un visiteur n'appelle pas la RPC ;
//   ⑤ la fiche dit que l'adresse existe, tant qu'on ne vient pas.
// Le comportement de la base se mesure au banc : tests/sql/migration-securite-2026-11-06.test.sh.
// ═════════════════════════════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { bootOnboarded } = require("./app-helper");

const UID_COMPTE = "3f2a9c64-5b71-4e2d-8a10-9c7b6d5e4f31";
const LIGNE = { id: "ev_lieu", author_id: "org_1", title: "Chez moi", lat: 45.76, lng: 4.84, status: "active", date_at: "2030-01-01T10:00:00" };

async function banc(page, { compte, rpc, repli }) {
  await page.route(/supabase\.co/, (route) => route.abort());
  if (compte) await page.addInitScript((u) => { localStorage.setItem("passio_uid", u); }, UID_COMPTE);
  await bootOnboarded(page, null, 1, { sansIsolationDesDonnees: true });
  await page.evaluate(([ligne, rpc, repli]) => {
    window.__lectures = [];
    window.__rpc = [];
    window._resolveProfilesByIds = async () => ({});
    window.supaLireParticipants = async () => ({ attByEvent: {}, maybeByEvent: {}, waitByEvent: {}, checkedByEvent: {}, countsByEvent: {} });
    window.supa.from = (table) => {
      const q = { __cols: "" };
      ["order", "limit", "in", "eq", "not", "or", "maybeSingle", "single", "gte"].forEach((m) => { q[m] = () => q; });
      q.select = (cols) => { q.__cols = String(cols || ""); q.__lecture = { table, cols: q.__cols }; window.__lectures.push(q.__lecture); return q; };
      // 2026-11-27 (dossier ECR, sujet 105) : le catalogue lit aussi, à part, les sorties
      // terminées depuis 30 jours (`date_at < …`) ; marquée, cette lecture n'est pas comptée.
      q.lt = () => { if (q.__lecture) q.__lecture.recentes = true; return q; };
      q.then = (ok, ko) => {
        const r = table === "events" && q.__cols === "id,address,contact" ? repli : { data: table === "events" ? [ligne] : [], error: null };
        return Promise.resolve(r).then(ok, ko);
      };
      return q;
    };
    window.supa.rpc = (nom, args) => {
      window.__rpc.push({ nom, args });
      return Promise.resolve(nom === "adresses_activites" ? rpc : { data: [], error: null });
    };
  }, [LIGNE, rpc, repli || { data: [], error: null }]);
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__lectures = []; window.__rpc = []; _adressesParColonnes = false; _eventColsPubliquesSeulement = false; });
}

const charger = (page) => page.evaluate(async () => {
  const evs = await supaLoadEvents();
  return {
    ev: evs[0] ? { address: evs[0].address, contact: evs[0].contact, inconnue: evs[0]._adresseInconnue } : null,
    colonnes: window.__lectures.filter((l) => l.table === "events" && !l.recentes).map((l) => l.cols),
    rpc: window.__rpc.filter((r) => r.nom === "adresses_activites").map((r) => r.args.p_event_ids),
  };
});

test.describe("Le lieu d'une activité", () => {
  test("① un compte ne demande plus l'adresse à la table : la RPC la lui rend", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: [{ event_id: "ev_lieu", address: "12 rue du Domicile", contact: "0600000000" }], error: null } });
    const r = await charger(page);
    expect(r.colonnes.length).toBe(1);
    expect(r.colonnes[0]).not.toContain("address");
    expect(r.colonnes[0]).not.toContain("contact");
    expect(r.colonnes[0], "conv_id reste une colonne de compte").toContain("conv_id");
    expect(r.rpc).toEqual([["ev_lieu"]]);
    expect(r.ev).toEqual({ address: "12 rue du Domicile", contact: "0600000000", inconnue: false });
  });

  test("① bis sans droit, la RPC ne rend rien : ni adresse, ni contact", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: [], error: null } });
    const r = await charger(page);
    expect(r.ev).toEqual({ address: "", contact: "", inconnue: false });
  });

  test("② base sans le lot : repli sur les colonnes, le client peut partir en ligne d'abord", async ({ page }) => {
    await banc(page, {
      compte: true,
      rpc: { data: null, error: { code: "PGRST202", message: "absente" } },
      repli: { data: [{ id: "ev_lieu", address: "3 rue du Repli", contact: "" }], error: null },
    });
    const r = await charger(page);
    expect(r.colonnes).toContain("id,address,contact");
    expect(r.ev).toEqual({ address: "3 rue du Repli", contact: "", inconnue: false });
  });

  test("③ lecture en échec : l'édition n'efface pas l'adresse, et ce qu'on tape reste", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: null, error: { code: "57014", message: "délai" } } });
    const r = await charger(page);
    expect(r.ev.inconnue, "on ne sait pas : ce n'est pas une adresse vide").toBe(true);
    const lignes = await page.evaluate(() => ({
      sansSaisie: _eventRow({ title: "x", date: Date.now(), _adresseInconnue: true, address: "", contact: "" }),
      avecSaisie: _eventRow({ title: "x", date: Date.now(), _adresseInconnue: true, address: "Tapée", contact: "" }),
      connue: _eventRow({ title: "x", date: Date.now(), _adresseInconnue: false, address: "", contact: "" }),
    }));
    expect("address" in lignes.sansSaisie).toBe(false);
    expect("contact" in lignes.sansSaisie).toBe(false);
    expect(lignes.avecSaisie.address).toBe("Tapée");
    expect(lignes.connue.address, "connue et vide : l'organisation l'a bien retirée").toBeNull();
  });

  test("④ un visiteur n'appelle pas la RPC", async ({ page }) => {
    await banc(page, { compte: false, rpc: { data: [], error: null } });
    const r = await charger(page);
    expect(r.rpc).toEqual([]);
    expect(r.ev.address).toBe("");
  });

  test("⑤ la fiche montre l'adresse seulement lorsque le serveur l'a autorisée", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: [], error: null } });
    const fiche = (adresse) => page.evaluate(async (a) => {
      const id = "ev_fiche_" + Math.random().toString(36).slice(2);
      const ev = { id, title: "Chez moi", authorId: "org_1", organizerId: "org_1", city: "Lyon", date: Date.now() + 864e5, fromSupabase: true, address: a, contact: "", attendees: [], maybes: [], waitlist: [] };
      state.userEvents = state.userEvents || [];
      state.userEvents.push(ev);
      openEventDetails(id);
      await new Promise((r) => setTimeout(r, 150));
      return document.body.innerText;
    }, adresse);
    // LOT-19 (IRL-C58) : une seule ligne « Lieu », sans adresse inventée.
    expect(await fiche("")).toContain("L'adresse exacte s'affiche après validation par l'organisation.");
    const avec = await fiche("12 rue du Domicile");
    expect(avec).toContain("12 rue du Domicile");
    expect(avec).not.toContain("L'adresse exacte s'affiche après validation");
  });

  for (const ordre of ["avant", "après"]) {
    test("⑥ une liste déjà lue revient " + ordre + " la confirmation de la fiche", async ({ page }) => {
      await banc(page, { compte: true, rpc: { data: [], error: null } });
      const resultat = await page.evaluate(async (ordre) => {
        const id = "ev_lieu";
        const sortie = () => _findCanonicalEvent(id);
        const lire = () => supaLoadEvents(null, id);
        fusionnerEvenementsServeur(await lire());
        _setMyRsvpLocal(id, "going");
        const demande = _etatParticipationAffiche(sortie());
        const liste = await lire();
        liste[0].title = "Nouveau titre";
        const rpc = supa.rpc;
        let livrer;
        const attente = new Promise((resolve) => { livrer = resolve; });
        supa.rpc = () => attente;
        const confirmation = _majAdresseActivite(sortie());
        supa.rpc = rpc;
        if (ordre === "avant") fusionnerEvenementsServeur(liste);
        livrer({ data: [{ event_id: id, address: "Lieu réservé", contact: "Contact privé" }], error: null });
        await confirmation;
        if (ordre === "après") fusionnerEvenementsServeur(liste);
        const copie = { ...sortie() };
        const accord = [_etatParticipationAffiche(copie), copie.address, copie.contact, copie.title];
        const persiste = JSON.stringify(_leanState()).includes("Lieu réservé");
        const lieuVisible = () => document.getElementById("eventDetailContent").textContent.includes("Lieu réservé");
        openEventDetails(id);
        const visible = lieuVisible();
        closeEventDetail();
        // Une relecture plus récente sans ligne retire l'accès, même si une
        // carte conserve encore la copie de l'accord.
        fusionnerEvenementsServeur(await lire());
        const refus = [_etatParticipationAffiche(copie), sortie().address, sortie().contact];
        openEventDetails(id);
        return { demande, accord, persiste, refus, visible, rouvert: lieuVisible() };
      }, ordre);
      expect(resultat.demande).toBe("demande");
      expect(resultat.accord).toEqual(["confirmee", "Lieu réservé", "Contact privé", "Nouveau titre"]);
      expect(resultat.persiste).toBe(false);
      expect(resultat.visible).toBe(true);
      expect(resultat.refus).toEqual(["demande", "", ""]);
      expect(resultat.rouvert).toBe(false);
    });
  }

  test("⑦ un accès périmé ne survit ni au refus ni à la coupure de session ni au retrait de la sortie", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: [], error: null } });
    const r = await page.evaluate(async () => {
      const id = "ev_lieu";
      const sortie = () => _findCanonicalEvent(id);
      const accord = { data: [{ event_id: id, address: "Lieu réservé", contact: "Contact privé" }], error: null };
      const rpc = supa.rpc;
      const relever = (ev) => [ev._accesPrive, ev.address, ev.contact];
      const differer = () => {
        let livrer;
        supa.rpc = () => new Promise((resolve) => { livrer = resolve; });
        const lecture = _majAdresseActivite(sortie());
        supa.rpc = rpc;
        return async () => { livrer(accord); await lecture; };
      };
      fusionnerEvenementsServeur(await supaLoadEvents(null, id));
      const ancienne = differer();
      await _majAdresseActivite(sortie());
      await ancienne();
      const refus = relever(sortie());
      const enVol = differer();
      supa.rpc = async () => accord;
      const liste = await supaLoadEvents(null, id);
      let debut, terminer;
      const appelee = new Promise(resolve => { debut = resolve; });
      supa.rpc = () => new Promise(resolve => { terminer = resolve; debut(); });
      const lecture = supaLoadEvents(null, id);
      await appelee;
      supa.rpc = rpc;
      const compte = MY_UID;
      MY_UID = "visiteur"; passioParticipation();
      MY_UID = compte; passioParticipation();
      terminer(accord);
      const perimees = (await lecture).length;
      await enVol();
      fusionnerEvenementsServeur(liste);
      const session = relever(sortie());
      fusionnerEvenementsServeur(await supaLoadEvents(null, id));
      const fin = differer(), retiree = sortie();
      _retirerActiviteFermee(id);
      await fin();
      return { refus, session, perimees, retiree: relever(retiree), absente: !sortie() };
    });
    expect(r).toEqual({ refus: [false, "", ""], session: [false, "", ""], perimees: 0, retiree: [false, "", ""], absente: true });
  });

  test("⑧ un échec retire le lieu de l'écran sans l'effacer à la prochaine édition", async ({ page }) => {
    await banc(page, { compte: true, rpc: { data: [{ event_id: "ev_lieu", address: "Lieu réservé", contact: "Coordonnées" }], error: null } });
    const r = await page.evaluate(async () => {
      fusionnerEvenementsServeur(await supaLoadEvents(null, "ev_lieu"));
      const ev = _findCanonicalEvent("ev_lieu");
      const avant = ev.address;
      supa.rpc = async () => ({ data: null, error: { code: "42501" } });
      await _majAdresseActivite(ev);
      const ligne = _eventRow(ev);
      return { avant, vide: !ev.address && !ev.contact && ev._accesPrive === undefined,
        preserve: ev._adresseInconnue && !("address" in ligne) && !("contact" in ligne) };
    });
    expect(r).toEqual({ avant: "Lieu réservé", vide: true, preserve: true });
  });

  for (const lieu of ["", "Nouveau lieu"]) {
    test("⑨ deux listes se croisent : la fiche ouverte reflète " + (lieu || "le retrait du lieu"), async ({ page }) => {
      const data = lieu ? [{ event_id: "ev_lieu", address: lieu }] : [];
      await banc(page, { compte: true, rpc: { data, error: null } });
      const r = await page.evaluate(async () => {
        const id = "ev_lieu";
        const from = supa.from, rpc = supa.rpc;
        let reprendre;
        const attente = new Promise((resolve) => { reprendre = resolve; });
        supa.from = (table) => {
          const q = from(table), lire = q.then;
          q.then = (ok, ko) => attente.then(() => lire(ok, ko));
          return q;
        };
        const lente = supaLoadEvents(null, id);
        supa.from = from;
        supa.rpc = async () => ({ data: [{ event_id: id, address: "Lieu réservé" }], error: null });
        const rapide = await supaLoadEvents(null, id);
        rapide[0].title = "Le dernier titre";
        fusionnerEvenementsServeur(rapide);
        openEventDetails(id);
        const fiche = () => document.getElementById("eventDetailContent").textContent;
        const avant = fiche().includes("Lieu réservé");
        supa.rpc = rpc;
        reprendre();
        fusionnerEvenementsServeur(await lente);
        const ev = _findCanonicalEvent(id);
        return [avant, ev.title, ev.address, ev._accesPrive, fiche().includes("Lieu réservé"), fiche().includes("Nouveau lieu")];
      });
      expect(r).toEqual([true, "Le dernier titre", lieu, !!lieu, false, !!lieu]);
    });
  }

  for (const motif of ["retrait", "refus de l'organisation", "panne", "nouvel accord"]) {
    test("⑩ même état après reconnexion : " + motif, async ({ page }) => {
      await banc(page, { compte: true, rpc: { data: [
        { event_id: "ev_lieu", address: "Ancien lieu", contact: "Ancien contact" },
      ], error: null } });
      const r = await page.evaluate(async (motif) => {
        const id = "ev_lieu", compte = MY_UID;
        const liste = await supaLoadEvents(null, id);
        state.seed.events = liste;
        const initiale = liste[0];
        _setMyRsvpLocal(id, "going");
        openEventDetails(id);
        const texte = () => document.getElementById("eventDetailContent").textContent;
        const avant = initiale._accesPrive && texte().includes("Ancien lieu");
        MY_UID = "visiteur"; passioParticipation();
        MY_UID = compte; passioParticipation();
        const rpc = supa.rpc;
        supa.rpc = async (nom, args) => {
          if (nom === "mon_refus_demande_sortie") return { data: motif === "refus de l'organisation" };
          if (nom !== "adresses_activites") return rpc(nom, args);
          if (motif === "panne") return { error: { code: "57014" } };
          return { data: motif === "nouvel accord" ? [
            { event_id: id, address: "Nouveau lieu", contact: "Contact actuel" },
          ] : [] };
        };
        if (motif === "refus de l'organisation") await _relireRefusFiche(id);
        else await _majAdresseActivite(initiale);
        // L'ancienne liste reste détenue ailleurs. Sa réutilisation ne
        // doit ni recevoir les nouveaux droits ni remplacer la sortie.
        initiale.title = "Périmée";
        fusionnerEvenementsServeur(liste);
        const ev = _findCanonicalEvent(id);
        return { avant, distincte: ev !== initiale && liste[0] === initiale && ev.title !== "Périmée",
          fuite: initiale.address === "Nouveau lieu" || initiale.contact === "Contact actuel",
          acces: [ev._accesPrive, ev.address, ev.contact], ancien: texte().includes("Ancien lieu"),
          nouveau: texte().includes("Nouveau lieu"), reponse: myRsvp(id) };
      }, motif);
      const autorise = motif === "nouvel accord";
      expect(r.avant).toBe(true);
      expect(r.acces).toEqual(autorise ? [true, "Nouveau lieu", "Contact actuel"] : [motif === "panne" ? undefined : false, "", ""]);
      expect(r.ancien).toBe(false);
      expect(r.nouveau).toBe(autorise);
      expect(r.reponse).toBe(motif === "refus de l'organisation" ? null : "going");
      expect(r.distincte).toBe(true);
      expect(r.fuite).toBe(false);
    });
  }
});
