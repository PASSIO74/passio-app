// ═══════════════════════════════════════════════════════════════════════════
// VERROU — UNE PLACE PAYÉE, DE BOUT EN BOUT, SUR LA COPIE DE TEST (2026-12-23)
//
// POURQUOI CETTE SUITE. Les paiements n'avaient jamais touché une vraie base : la fonction était éprouvée
// contre une base imaginée (`tests/unit/paiements-chemins.test.mjs`), l'écran contre une fonction imaginée
// (`paiements.spec.js`), la migration seule (`tests/sql/migration-paiements-stripe.test.sh`). Chaque moitié
// était verte contre l'idée qu'elle se faisait de l'autre. Ici tout est vrai — l'app, la fonction de CETTE
// branche, la base, les droits, deux comptes — sauf la banque (`banque-simulee.js`) :
//   ① Léa publie une sortie à 15 € ; les tables d'argent sont fermées à tout le monde ;
//   ② elle active ses paiements ; Ben, pas inscrit, puis pas encore validé, ne peut pas payer ;
//   ③ validé, il paie : 15 € à Léa, dont 1,50 € pour PASSIO ; un second « Payer » rouvre la même page,
//      un prix changé entre-temps en ouvre une neuve au prix affiché ;
//   ④ aucun faux message de la banque n'écrit « payé » ; le vrai, livré deux fois, l'écrit une fois ;
//   ⑤ Léa lit qui a payé ; Ben, non ;
//   ⑥ Ben annule : remboursé en entier, PUIS sa place est rendue ;
//   ⑦ Léa annule sa sortie : la place payée est remboursée, la page de paiement ouverte est fermée ; une page
//      ouverte ou payée PENDANT l'annulation ne prend l'argent de personne ;
//   ⑧ à moins de 24 h, seule l'organisation rembourse ; une sortie supprimée se rembourse encore ;
//   ⑨ trop de gestes en une minute : refusé, et l'app dit d'attendre.
//
// ⚠️ ELLE ÉCRIT : opt-in `PASSIO_E2E_MULTI`, et elle REFUSE toute autre cible que le staging, côté banc,
// côté clé de service et côté page. `event_paiements` est une pièce comptable : personne n'en efface une
// ligne, pas même la clé de service — chaque passage en laisse douze sur la copie, et c'est voulu.
// Fiche : docs/journal/serveur-securite-base.md, « 💳 PAIEMENTS ».
// ═══════════════════════════════════════════════════════════════════════════
const { test, expect } = require("@playwright/test");
const { cibleSupabase } = require("./cible-supabase");
const { configAdmin } = require("./compte-e2e");
const { signupUser } = require("./qa-helper");
const { STAGING, exigerCopie, chargerFonctionReelle, fermerReseau, brancherFonction } = require("./fonction-reelle");
const { BanqueSimulee } = require("./banque-simulee");

const JOUR = 86400000;

test("une place payée, remboursée, annulée : vraie app, vraie fonction, vraie base, deux vrais comptes", async ({ browser }, testInfo) => {
  test.skip(!process.env.PASSIO_E2E_MULTI, "écrit en base : opt-in PASSIO_E2E_MULTI, sur le staging seulement");
  test.setTimeout(200000);   // trois essais au pire tiennent dans le job (30 min)

  const cfg = configAdmin(), cible = cibleSupabase();
  exigerCopie(cfg, cible);
  const adresseApp = testInfo.project.use.baseURL;
  const URL_FN = cible.url + "/functions/v1/paiements";
  const banque = new BanqueSimulee();
  const rouvrirReseau = fermerReseau((url, init) => banque.repondre(url, init));

  const t0 = Date.now();
  const noter = (m) => console.log(`[paiements ${((Date.now() - t0) / 1000) | 0} s] ${m}`);
  const contextes = [];
  const service = { apikey: cfg.cle, Authorization: "Bearer " + cfg.cle, "Content-Type": "application/json" };
  let eventId = null;

  // ── La base, lue par la clé de service : ce qui est VRAIMENT écrit ──
  const lire = async (chemin) => {
    const r = await fetch(cfg.url + "/rest/v1/" + chemin, { headers: service });
    expect(r.ok, `lecture de ${chemin.split("?")[0]} (${r.status})`).toBe(true);
    return r.json();
  };
  const places = () => lire(`event_paiements?event_id=eq.${eventId}&order=cree_le&select=*`);
  const derniere = async () => (await places()).at(-1);
  const inscription = async (qui) => (await lire(`event_attendees?event_id=eq.${eventId}&user_id=eq.${qui.uid}&select=rsvp`)).map((l) => l.rsvp);

  const ouvrir = async (prenom, nom) => {
    const contexte = await browser.newContext({ baseURL: adresseApp });
    contextes.push(contexte);
    // La page de la banque : rien à y toucher, ce que la personne y fait est dit par `banque`.
    await contexte.route(/^https:\/\/(checkout|connect|dashboard|accounts)\.stripe\.com\//, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>banque simulée</title>" }));
    await contexte.addInitScript(() => {
      window.__messages = [];
      new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
        if (n.classList && n.classList.contains("toast")) window.__messages.push(n.textContent);
      }))).observe(document, { childList: true, subtree: true });
    });
    const page = await contexte.newPage();
    const uid = await signupUser(page, prenom);
    const vise = await page.evaluate(() => (typeof SUPABASE_URL === "string" ? SUPABASE_URL : null));
    if (!vise || !vise.includes(STAGING)) throw new Error("la page ne vise pas la copie de test : " + vise);
    await page.waitForFunction(() => window._supaInitTerminee === true, null, { timeout: 45000 });
    // Un compte du jeu n'a ni accepté les conditions, ni donné son nom : l'app les demande, par-dessus tout le reste.
    await page.locator("#consentRequisCase").check({ timeout: 30000 });
    await page.getByRole("button", { name: "J’accepte et je continue" }).click();
    await page.locator("#vraiPrenom").fill(prenom, { timeout: 30000 });
    await page.locator("#vraiNom").fill(nom);
    await page.getByRole("button", { name: "Enregistrer mon vrai nom" }).click();
    await expect(page.locator("#modalBackdrop.active")).toHaveCount(0);
    return { nom: prenom, page, uid, contexte };
  };
  const messages = (qui) => qui.page.evaluate(() => window.__messages);
  const attendreMessage = (qui, texte) => expect.poll(async () => (await messages(qui)).join(" | "), { timeout: 30000, message: `${qui.nom} lit « ${texte} »` }).toContain(texte);
  // La fiche de la sortie, relue au serveur comme en revenant dessus une minute plus tard.
  const voirFiche = async (qui) => {
    await qui.page.evaluate(async (id) => {
      fusionnerEvenementsServeur((await supaLoadEvents(null, id)) || []);
      PassioPaiements._oublierTout();
      goTo("irl");
      openEventDetails(id);
    }, eventId);
    await expect(qui.page.locator("#eventDetailPage .event-detail-info-card")).toBeVisible();
  };
  const bloc = (qui) => qui.page.locator("#eventDetailPage .event-detail-info-card [data-paiement]");
  // La fonction appelée par la vraie app, avec le jeton de la vraie session.
  const demander = (qui, corps) => qui.page.evaluate(async (c) => {
    const { data, error } = await supa.functions.invoke("paiements", { body: c });
    if (!error) return { status: 200, corps: data };
    return { status: error.context && error.context.status, corps: error.context && await error.context.json() };
  }, corps);
  const venir = async (qui, attendu = "going") => {
    await qui.page.evaluate(async (id) => { fusionnerEvenementsServeur((await supaLoadEvents(null, id)) || []); await setEventRsvp(id, "going"); }, eventId);
    expect(await inscription(qui), `${qui.nom} est inscrit·e en base`).toEqual([attendu]);
  };
  const valider = async (orga, qui) => {
    const r = await orga.page.evaluate(async ([e, u]) => { const x = await supa.rpc("valider_participant", { p_event_id: e, p_user_id: u, p_accepter: true }); return x.error ? x.error.message : x.data; }, [eventId, qui.uid]);
    expect(r, `${orga.nom} valide ${qui.nom}`).toBe(true);
  };
  const changer = async (orga, champs) => {
    const r = await orga.page.evaluate(async ([e, c]) => { const x = await supa.from("events").update(c).eq("id", e).select("id"); return x.error ? x.error.message : x.data.length; }, [eventId, champs]);
    expect(r, "activité modifiée par l'organisatrice").toBe(1);
  };
  const versLaBanque = async (qui, libelle, hote) => {
    await Promise.all([qui.page.waitForURL((u) => u.hostname === hote, { timeout: 30000 }), bloc(qui).getByRole("button", { name: libelle }).click()]);
    return qui.page.url();
  };
  // Le plafond (12 gestes par minute et par compte) est éprouvé en ⑨ : ailleurs, il ne doit pas mesurer la vitesse du
  // banc — ni ce qu'un passage précédent a consommé : le compteur vit en base, et ces comptes resservent.
  const oublierLesGestes = async (...qui) => {
    for (const x of qui) {
      const r = await fetch(`${cfg.url}/rest/v1/analytics_events?user_id=eq.${x.uid}&event=eq.edge_paiements`, { method: "DELETE", headers: service });
      expect(r.ok, "compteur de gestes remis à zéro").toBe(true);
    }
  };

  try {
    const gestionnaire = await chargerFonctionReelle("paiements", { cfg, cible, env: { STRIPE_SECRET_KEY: banque.cle, STRIPE_WEBHOOK_SECRET: banque.secret, PASSIO_APP_URL: adresseApp } });
    const livrer = (o) => banque.livrer(URL_FN, gestionnaire, o);
    const [lea, ben] = await Promise.all([ouvrir("Léa", "Banc"), ouvrir("Ben", "Essai")]);
    await Promise.all([lea, ben].map((x) => brancherFonction(x.contexte, "paiements", gestionnaire)));
    await oublierLesGestes(lea, ben);
    noter("comptes prêts");

    await test.step("① Léa publie une sortie à 15 € ; les tables d'argent sont fermées à tout le monde", async () => {
      eventId = await lea.page.evaluate(async (jour) => {
        const id = "evpay_" + uid();
        const ok = await supaPublishEvent({ id, title: "Sortie vélo payante e2e", passion: "musique", city: "Annecy", emoji: "🎵", date: Date.now() + 5 * jour, price: 15 });
        if (!ok) return null;
        await supaJoinEvent(id);
        return id;
      }, JOUR);
      expect(eventId, "activité payante publiée").toBeTruthy();
      for (const qui of [lea, ben]) {
        const codes = await qui.page.evaluate(async (e) => {
          const c = [];
          for (const t of ["event_paiements", "paiement_comptes"]) {
            c.push((await supa.from(t).select("*").limit(1)).error?.code, (await supa.from(t).insert({ user_id: MY_UID })).error?.code,
              (await supa.from(t).update({ maj: new Date().toISOString() }).eq("user_id", MY_UID)).error?.code, (await supa.from(t).delete().eq("user_id", MY_UID)).error?.code);
          }
          c.push((await supa.rpc("paiement_contexte", { p_event_id: e, p_user_id: MY_UID })).error?.code);
          return c;
        }, eventId);
        expect(codes, `${qui.nom} : ni lire, ni écrire, ni demander le contexte`).toEqual(Array(9).fill("42501"));
      }
      for (const chemin of ["event_paiements?select=id", "paiement_comptes?select=user_id"]) {
        const r = await fetch(cible.url + "/rest/v1/" + chemin, { headers: { apikey: cible.anon, Authorization: "Bearer " + cible.anon } });
        expect(r.status, "sans compte : refusé").toBe(401);
      }
    });

    let compteLea = null;
    await test.step("② Léa active ses paiements ; Ben ne peut payer ni sans s'inscrire, ni avant d'être validé", async () => {
      await voirFiche(lea);
      await expect(bloc(lea)).toContainText("Encaisse les places dans l'app");
      const adresse = await versLaBanque(lea, "Activer les paiements", "accounts.stripe.com");
      [compteLea] = banque.comptes.keys();
      expect(adresse).toContain(compteLea);
      expect(await lire(`paiement_comptes?user_id=eq.${lea.uid}&select=stripe_account_id,pret,dossier_envoye`)).toEqual([{ stripe_account_id: compteLea, pret: false, dossier_envoye: false }]);

      // Ben, tant que Léa n'encaisse pas : rien à l'écran, et un refus s'il insiste.
      await voirFiche(ben);
      expect((await demander(ben, { action: "etat", eventId })).corps, "pas inscrit : comme une activité inconnue").toEqual({ actif: true, payable: false });
      await expect(bloc(ben)).toHaveCount(0);

      banque.terminerDossier(compteLea);
      expect(await livrer()).toEqual([200]);
      expect(await lire(`paiement_comptes?user_id=eq.${lea.uid}&select=pret,dossier_envoye`)).toEqual([{ pret: true, dossier_envoye: true }]);
      await lea.page.goto("/?paiement=compte");
      await attendreMessage(lea, "Paiements activés ✓");
      await voirFiche(lea);
      await expect(bloc(lea)).toContainText("Tu reçois 13,50\u00a0€ par place (15\u00a0€ moins 10 % pour PASSIO : 1,50\u00a0€)");
      expect(await demander(lea, { action: "payer", eventId })).toEqual({ status: 409, corps: { error: "organisateur" } });

      expect((await demander(ben, { action: "etat", eventId })).corps, "pas inscrit : rien, même quand Léa encaisse").toEqual({ actif: true, payable: false });
      await venir(ben);
      expect(await demander(ben, { action: "payer", eventId })).toEqual({ status: 409, corps: { error: "participation_requise" } });
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("une fois ta participation validée par l'organisation");
      await expect(bloc(ben).locator("button")).toHaveCount(0);
      expect(await places(), "aucune place écrite avant la validation").toEqual([]);
      noter("② fait");
    });

    await test.step("③ validé, Ben paie : 15 € à Léa dont 1,50 € pour PASSIO ; jamais deux pages, jamais un ancien prix", async () => {
      await valider(lea, ben);
      await voirFiche(ben);
      await expect(bloc(ben).locator("button")).toHaveText("Payer ma place · 15\u00a0€");
      const adresse = await versLaBanque(ben, "Payer ma place", "checkout.stripe.com");
      const [page] = banque.pages.values();
      expect(adresse).toBe(page.url);
      expect([page.amount_total, page.commission, page.compte, page.currency]).toEqual([1500, 150, compteLea, "eur"]);
      const p = await derniere();
      expect(p).toMatchObject({ user_id: ben.uid, organisateur_id: lea.uid, stripe_account_id: compteLea, montant_centimes: 1500, commission_centimes: 150, statut: "en_cours", stripe_session_id: page.id, paye_le: null });
      expect(page.metadata.paiement_id).toBe(p.id);

      // Il revient sans payer, puis retouche « Payer » : la même page, pas un second paiement.
      const revenirSansPayer = async (p) => { await ben.page.goto(p.cancel_url); await attendreMessage(ben, "Paiement annulé — ta place n'est pas payée"); };
      await revenirSansPayer(page);
      expect((await demander(ben, { action: "payer", eventId })).corps).toEqual({ url: page.url });
      expect(await places()).toHaveLength(1);

      // Léa baisse son prix pendant que la page est ouverte : Ben paie le prix qu'il LIT.
      await changer(lea, { price: 12 });
      await voirFiche(ben);
      await expect(bloc(ben).locator("button")).toHaveText("Payer ma place · 12\u00a0€");
      await versLaBanque(ben, "Payer ma place", "checkout.stripe.com");
      const [ancienne, neuve] = banque.pages.values();
      expect([ancienne.status, neuve.status, neuve.amount_total, neuve.commission], "l'ancienne page est fermée, la neuve est au prix affiché").toEqual(["expired", "open", 1200, 120]);
      expect((await places()).map((l) => [l.statut, l.montant_centimes])).toEqual([["abandonne", 1500], ["en_cours", 1200]]);
      await revenirSansPayer(neuve);

      // L'avis « page expirée » de l'ancienne arrive : la neuve n'en sait rien.
      expect(await livrer()).toEqual([200]);
      expect((await derniere()).statut).toBe("en_cours");

      // Deux « Payer » qui se croisent : la banque tarde à répondre au premier, le second passe devant.
      // Une seule page doit rester payable, celle que la base connaît.
      await changer(lea, { price: 13 });
      const attente = banque.tarder();
      const premier = demander(ben, { action: "payer", eventId });
      await attente.demandee;
      const second = await demander(ben, { action: "payer", eventId });
      attente.repondre();
      expect(await premier, "le premier est prié d'attendre").toEqual({ status: 409, corps: { error: "confirmation_en_cours" } });
      const ouvertes = [...banque.pages.values()].filter((x) => x.status === "open");
      expect(ouvertes.map((x) => x.url), "une seule page payable").toEqual([second.corps.url]);
      const vivantes = (await places()).filter((l) => l.statut === "en_cours");
      expect(vivantes.map((l) => [l.stripe_session_id, l.montant_centimes])).toEqual([[ouvertes[0].id, 1300]]);
      await livrer();
      noter("③ fait");
    });

    await test.step("④ aucun faux message n'écrit « payé » ; le vrai, livré deux fois, l'écrit une fois", async () => {
      await oublierLesGestes(ben, lea);
      const page = [...banque.pages.values()].find((x) => x.status === "open");
      const avant = await derniere();
      const paye = (o = {}, compte = compteLea) => ({ id: "evt_faux", type: "checkout.session.completed", account: compte, data: { object: { ...page, status: "complete", payment_status: "paid", payment_intent: "pi_faux", ...o } } });
      const envoyer = async (e, o) => (await gestionnaire(banque.message(URL_FN, e, o))).status;
      expect(await envoyer(paye(), { secret: "whsec_un_autre" }), "signature d'un autre").toBe(400);
      expect(await envoyer(paye(), { quand: Math.floor(Date.now() / 1000) - 3600 }), "message d'il y a une heure").toBe(400);
      // Signés, mais qui ne parlent pas de cette place : reçus, sans effet.
      for (const faux of [paye({ amount_total: 100 }), paye({ id: "cs_test_autre" }), paye({}, "acct_autre"), paye({ payment_status: "unpaid" })]) expect(await envoyer(faux)).toBe(200);
      expect(await derniere(), "rien n'a bougé").toEqual(avant);

      banque.payer(page.id);
      expect(await livrer({ fois: 2 }), "livré deux fois, comme Stripe sait le faire").toEqual([200, 200]);
      await ben.page.goto(page.success_url);
      await attendreMessage(ben, "Paiement reçu — ta place est payée ✓");
      await expect(bloc(ben)).toContainText("✓ Place payée");
      const p = await derniere();
      expect(p).toMatchObject({ statut: "paye", stripe_payment_intent: banque.pages.get(page.id).payment_intent, rembourse_le: null });
      expect(Date.parse(p.paye_le)).toBeGreaterThan(t0);
      // Un autre débit de Léa, d'un euro, remboursé en portant la référence de cette place : elle reste payée.
      expect(await envoyer({ id: "evt_autre", type: "charge.refunded", account: compteLea, data: { object: { payment_intent: "pi_un_euro", refunded: true, metadata: { paiement_id: p.id } } } })).toBe(200);
      expect(await derniere()).toEqual(p);
      expect(await demander(ben, { action: "payer", eventId })).toEqual({ status: 409, corps: { error: "deja_paye" } });
      noter("④ fait");
    });

    await test.step("⑤ Léa lit qui a payé, avec son nom ; Ben ne lit pas les paiements de la sortie", async () => {
      await voirFiche(lea);
      await bloc(lea).getByRole("button", { name: "Voir les paiements" }).click();
      await expect(lea.page.locator("#paiementRecettesTete")).toHaveText("1 place payée · 13\u00a0€ encaissés, dont 1,30\u00a0€ pour PASSIO");
      await expect(lea.page.locator("#paiementRecettesListe")).toContainText("Ben Essai");
      for (const action of ["recettes", "rembourser_tous", "rembourser_place"]) {
        expect(await demander(ben, { action, eventId, userId: ben.uid }), action).toEqual({ status: 403, corps: { error: "reserve_organisation" } });
      }
    });

    await test.step("⑥ Ben annule : remboursé en entier, puis sa place est rendue", async () => {
      await voirFiche(ben);
      await bloc(ben).getByRole("button", { name: "Annuler et être remboursé" }).click();
      await ben.page.getByRole("button", { name: "Annuler ma place" }).click();
      await attendreMessage(ben, "Place remboursée");
      const p = await derniere(), debit = banque.debits.get(p.stripe_payment_intent);
      expect([p.statut, debit.rembourse, debit.commissionRendue], "l'argent ET la commission sont rendus").toEqual(["rembourse", true, true]);
      await expect.poll(() => inscription(ben), { message: "la place est rendue en base" }).toEqual([]);
      expect(await livrer(), "l'avis de la banque arrive après : sans effet").toEqual([200]);
      expect((await derniere()).rembourse_le).toBe(p.rembourse_le);
      expect(await demander(ben, { action: "rembourser", eventId }), "pas deux fois").toEqual({ status: 409, corps: { error: "aucune_place_payee" } });
      noter("⑥ fait");
    });

    // Une place payée de plus, sans repasser par l'écran. `crueAbandonnee` : la base l'avait laissée tomber, la
    // banque l'a encaissée quand même — c'est la banque qui a raison.
    const payerEncore = async ({ crueAbandonnee = false } = {}) => {
      await oublierLesGestes(ben, lea);
      const r = await demander(ben, { action: "payer", eventId });
      expect(r.status, JSON.stringify(r.corps)).toBe(200);
      if (crueAbandonnee) await fetch(`${cfg.url}/rest/v1/event_paiements?id=eq.${(await derniere()).id}`, { method: "PATCH", headers: service, body: JSON.stringify({ statut: "abandonne" }) });
      banque.payer([...banque.pages.values()].find((x) => x.url === r.corps.url).id);
      expect(await livrer()).toContain(200);
      expect((await derniere()).statut).toBe("paye");
    };

    await test.step("⑦ Léa annule sa sortie : la page ouverte est fermée, la place payée est remboursée", async () => {
      await venir(ben);
      await valider(lea, ben);
      const ouverte = await demander(ben, { action: "payer", eventId });
      const page = [...banque.pages.values()].find((x) => x.url === ouverte.corps.url);
      const annuler = async () => {
        await voirFiche(lea);
        const geste = lea.page.evaluate((id) => toggleCancelEvent(id), eventId);
        await lea.page.locator("#feuilleConfirmation").getByRole("button", { name: "Annuler l'activité" }).click();
        await geste;
      };
      await annuler();
      await expect.poll(async () => (await derniere()).statut, { timeout: 20000 }).toBe("abandonne");
      expect(page.status, "plus personne ne peut payer cette page").toBe("expired");
      expect(await demander(ben, { action: "payer", eventId })).toEqual({ status: 409, corps: { error: "activite_fermee" } });

      await lea.page.evaluate((id) => toggleCancelEvent(id), eventId);   // réactivée
      expect(await lire(`events?id=eq.${eventId}&select=status`)).toEqual([{ status: "active" }]);
      await payerEncore();
      await annuler();
      await attendreMessage(lea, "Les places payées sont remboursées");
      const p = await derniere();
      expect([p.statut, banque.debits.get(p.stripe_payment_intent).rembourse]).toEqual(["rembourse", true]);
      await lea.page.evaluate((id) => toggleCancelEvent(id), eventId);

      // Elle annule pendant que la banque tarde à fermer l'ancienne page de Ben (le prix a changé) : l'annulation
      // passe en entier, « Payer » reprend, ouvre une page… et la referme lui-même en relisant la sortie.
      await oublierLesGestes(ben, lea);
      expect((await demander(ben, { action: "payer", eventId })).status).toBe(200);
      await changer(lea, { price: 14 });
      const attente = banque.tarder(/\/expire$/);
      const enVol = demander(ben, { action: "payer", eventId });
      await attente.demandee;
      await annuler();
      attente.repondre();
      expect(await enVol).toEqual({ status: 409, corps: { error: "activite_fermee" } });
      expect([...banque.pages.values()].filter((x) => x.status === "open"), "aucune page payable sur une sortie annulée").toEqual([]);
      expect((await places()).filter((l) => l.statut === "en_cours")).toEqual([]);
      await lea.page.evaluate((id) => toggleCancelEvent(id), eventId);

      // Son réseau lâche juste après l'annulation : personne n'a fermé la page de Ben, il paie. L'argent lui revient seul.
      const restee = await demander(ben, { action: "payer", eventId });
      await changer(lea, { status: "cancelled" });
      banque.payer([...banque.pages.values()].find((x) => x.url === restee.corps.url).id);
      await livrer();
      const rendue = await derniere(), debit = banque.debits.get(rendue.stripe_payment_intent);
      expect([rendue.statut, debit.rembourse, debit.commissionRendue], "rendu d'office, commission comprise").toEqual(["rembourse", true, true]);
      expect(await livrer(), "l'avis de remboursement qui suit : sans effet").toEqual([200]);
      expect((await derniere()).rembourse_le).toBe(rendue.rembourse_le);
      await changer(lea, { status: "active" });

      // Léa rend l'argent depuis son espace Stripe, et l'avis « remboursé » arrive avant l'avis « payé ».
      const vite = await demander(ben, { action: "payer", eventId });
      banque.rembourser(banque.payer([...banque.pages.values()].find((x) => x.url === vite.corps.url).id).payment_intent);
      expect(await livrer({ aLEnvers: true })).toEqual([200, 200]);
      expect((await derniere()).statut, "remboursée, pas payée pour toujours").toBe("rembourse");
      noter("⑦ fait");
    });

    await test.step("⑧ à moins de 24 h, seule l'organisation rembourse ; une sortie supprimée se rembourse encore", async () => {
      await payerEncore();
      await changer(lea, { date_at: new Date(Date.now() + 6 * 3600000).toISOString(), end_at: new Date(Date.now() + 8 * 3600000).toISOString() });
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("seul l'organisateur peut te rembourser");
      expect(await demander(ben, { action: "rembourser", eventId })).toEqual({ status: 409, corps: { error: "delai_depasse" } });
      banque.enPanne = true;
      expect(await demander(lea, { action: "rembourser_place", eventId, userId: ben.uid }), "banque en panne : rien n'est dit remboursé").toEqual({ status: 502, corps: { error: "stripe_indisponible" } });
      expect((await derniere()).statut).toBe("paye");
      banque.enPanne = false;
      expect(await demander(lea, { action: "rembourser_place", eventId, userId: ben.uid })).toEqual({ status: 200, corps: { ok: true } });
      expect((await derniere()).statut).toBe("rembourse");

      await changer(lea, { date_at: new Date(Date.now() + 5 * JOUR).toISOString(), end_at: new Date(Date.now() + 5 * JOUR + 7200000).toISOString() });
      await payerEncore({ crueAbandonnee: true });
      const r = await fetch(`${cfg.url}/rest/v1/events?id=eq.${eventId}`, { method: "DELETE", headers: service });
      expect(r.ok).toBe(true);
      expect(await demander(ben, { action: "rembourser", eventId }), "la pièce comptable survit à la sortie").toEqual({ status: 200, corps: { ok: true } });
      expect((await derniere()).statut).toBe("rembourse");
      noter("⑧ fait");
    });

    await test.step("⑨ trop de gestes en une minute : refusé, et l'app dit d'attendre", async () => {
      await oublierLesGestes(lea);
      const statuts = [];
      for (let i = 0; i < 13; i++) statuts.push((await demander(lea, { action: "compte" })).status);
      expect(statuts, "douze passent, le treizième est refusé").toEqual([...Array(12).fill(200), 429]);
      await lea.page.evaluate(() => { window.__messages.length = 0; return PassioPaiements.activerCompte(); });
      await attendreMessage(lea, "Trop de tentatives — réessaie dans un instant");
      noter("⑨ fait");
    });
  } finally {
    const effacer = (chemin) => fetch(cfg.url + "/rest/v1/" + chemin, { method: "DELETE", headers: { ...service, Prefer: "return=minimal" } }).catch(() => null);
    if (eventId) await effacer(`events?id=eq.${eventId}`);   // cascade : inscriptions, accords
    rouvrirReseau();
    await Promise.all(contextes.map((c) => c.close().catch(() => {})));
  }
});
