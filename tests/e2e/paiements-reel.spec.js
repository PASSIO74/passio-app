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
//      ouverte ou payée PENDANT l'annulation ne prend l'argent de personne ; son téléphone s'éteint avant de
//      demander les remboursements : la base note la dette, la veille du pilotage la règle ;
//   ⑧ à moins de 24 h, seule l'organisation rembourse — sauf si elle a changé la date ; son solde Stripe ne le
//      couvre pas : le remboursement attend, chacun le lit, puis il part ;
//   ⑨ qui perd sa place récupère son argent sans rien demander : Ben se désinscrit par le bouton ordinaire,
//      Léa le retire à six heures du départ, la sortie est supprimée ; sa banque rejette le remboursement ;
//   ⑩ trop de gestes en une minute : refusé, et l'app dit d'attendre.
//
// ⚠️ ELLE ÉCRIT : opt-in `PASSIO_E2E_MULTI`, et elle REFUSE toute autre cible que le staging, côté banc,
// côté clé de service et côté page. `event_paiements` est une pièce comptable : personne n'en efface une
// ligne, pas même la clé de service — chaque passage en laisse une vingtaine sur la copie, et c'est voulu.
// Fiche : docs/journal/serveur-securite-base.md, « 💳 PAIEMENTS ».
// ═══════════════════════════════════════════════════════════════════════════
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createClient } = require("@supabase/supabase-js");
const { test, expect: attendre } = require("@playwright/test");
const { cibleSupabase } = require("./cible-supabase");
const { configAdmin } = require("./compte-e2e");
const { signupUser } = require("./qa-helper");
const { STAGING, exigerCopie, chargerFonctionReelle, fermerReseau, brancherFonction } = require("./fonction-reelle");
const { BanqueSimulee } = require("./banque-simulee");

const JOUR = 86400000;
const expect = attendre.configure({ timeout: 20000 });   // la copie met parfois plus de cinq secondes à répondre (vu le 23/12)

test("une place payée, remboursée, annulée : vraie app, vraie fonction, vraie base, deux vrais comptes", async ({ browser }, testInfo) => {
  test.skip(!process.env.PASSIO_E2E_MULTI, "écrit en base : opt-in PASSIO_E2E_MULTI, sur le staging seulement");
  test.setTimeout(330000);   // environ quatre minutes sur la copie, quarante secondes sur une base locale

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
  const cloche = (qui, id) => qui.page.evaluate(async (i) => (await supa.from("notifications").select("content").eq("id", i)).data.map((n) => n.content).join(), id);
  // La fonction appelée par la vraie app, avec le jeton de la vraie session.
  const demander = (qui, corps) => qui.page.evaluate(async (c) => {
    const { data, error } = await supa.functions.invoke("paiements", { body: c });
    if (!error) return { status: 200, corps: data };
    return { status: error.context && error.context.status, corps: error.context && await error.context.json() };
  }, corps);
  const venir = async (qui, attendu = "going") => {
    // Remboursé par un appel direct, sans passer par l'app : elle le croit encore inscrit.
    await qui.page.evaluate(async (id) => { fusionnerEvenementsServeur((await supaLoadEvents(null, id)) || []); _setMyRsvpLocal(id, null); await setEventRsvp(id, "going"); }, eventId);
    expect(await inscription(qui), `${qui.nom} est inscrit·e en base`).toEqual([attendu]);
  };
  const valider = async (orga, qui, accepter = true) => {
    const r = await orga.page.evaluate(async ([e, u, oui]) => { const x = await supa.rpc("valider_participant", { p_event_id: e, p_user_id: u, p_accepter: oui }); return x.error ? x.error.message : x.data; }, [eventId, qui.uid, accepter]);
    expect(r, `${orga.nom} ${accepter ? "valide" : "retire"} ${qui.nom}`).toBe(true);
  };
  const changer = async (orga, champs) => {
    const r = await orga.page.evaluate(async ([e, c]) => { const x = await supa.from("events").update(c).eq("id", e).select("id"); return x.error ? x.error.message : x.data.length; }, [eventId, champs]);
    expect(r, "activité modifiée par l'organisatrice").toBe(1);
  };
  // Le même geste venu d'ailleurs que l'app (modération, compte supprimé…) — et sans compter dans les 15 modifications
  // par minute que la base accorde à Léa.
  const changerSansElle = async (champs) => {
    const r = await fetch(`${cfg.url}/rest/v1/events?id=eq.${eventId}`, { method: "PATCH", headers: { ...service, Prefer: "return=representation" }, body: JSON.stringify(champs) });
    expect((await r.json()).length, "activité modifiée hors de l'app").toBe(1);
  };
  const versLaBanque = async (qui, libelle, hote) => {
    await Promise.all([qui.page.waitForURL((u) => u.hostname === hote, { timeout: 30000 }), bloc(qui).getByRole("button", { name: libelle }).click()]);
    return qui.page.url();
  };
  // Le plafond (12 gestes par minute et par compte) est éprouvé en ⑩ : ailleurs, il ne doit pas mesurer la vitesse du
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
    // Ce que la veille du pilotage fait toutes les 5 minutes (`rembourserPlaces`) : le même module, la même clé de service.
    const { rendreLesPlaces } = await import(pathToFileURL(path.join(__dirname, "../../supabase/functions/_shared/stripe.js")).href);
    const veille = () => rendreLesPlaces(createClient(cfg.url, cfg.cle), banque.cle, { max: 50 });
    // Ce qu'un passage coupé net a laissé « à rendre » : cette banque-ci ne le connaît pas, et la veille prend les plus
    // anciennes d'abord — à la longue, elle ne verrait plus la nôtre.
    await fetch(`${cfg.url}/rest/v1/event_paiements?statut=eq.paye&a_rendre_le=not.is.null`, { method: "PATCH", headers: service, body: JSON.stringify({ statut: "rembourse" }) });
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
      expect(await livrer(), "les avis de la banque arrivent après : sans effet").toEqual([200, 200]);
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
      expect(await livrer(), "les avis de remboursement qui suivent : sans effet").toEqual([200, 200]);
      expect((await derniere()).rembourse_le).toBe(rendue.rembourse_le);
      await changer(lea, { status: "active" });

      // Léa rend l'argent depuis son espace Stripe, et l'avis « remboursé » arrive avant l'avis « payé ».
      const vite = await demander(ben, { action: "payer", eventId });
      banque.rembourser(banque.payer([...banque.pages.values()].find((x) => x.url === vite.corps.url).id).payment_intent);
      expect(await livrer({ aLEnvers: true })).toEqual([200, 200, 200]);
      expect((await derniere()).statut, "remboursée, pas payée pour toujours").toBe("rembourse");

      // L'activité est annulée et aucun téléphone ne demande le remboursement. Réactivée aussitôt, elle ne doit rien.
      await payerEncore();
      expect((await derniere()).a_rendre_le).toBeNull();
      await changerSansElle({ status: "cancelled" });
      expect(Date.parse((await derniere()).a_rendre_le), "la base note la dette").toBeGreaterThan(t0);
      await changerSansElle({ status: "active" });
      expect((await derniere()).a_rendre_le).toBeNull();
      await veille();
      expect((await derniere()).statut, "réactivée à temps : la place reste payée").toBe("paye");
      await changerSansElle({ status: "cancelled" });
      await veille();
      const reglee = await derniere(), rendu = banque.debits.get(reglee.stripe_payment_intent);
      expect([reglee.statut, rendu.rembourse, rendu.commissionRendue], "rendue par la veille, commission comprise").toEqual(["rembourse", true, true]);
      expect(await livrer()).toEqual([200, 200]);
      await changerSansElle({ status: "active" });
      noter("⑦ fait");
    });

    const dans = (heures) => ({ date_at: new Date(Date.now() + heures * 3600000).toISOString(), end_at: new Date(Date.now() + (heures + 2) * 3600000).toISOString() });
    await test.step("⑧ à moins de 24 h, seule l'organisation rembourse — sauf si elle a changé la date", async () => {
      // Payée pour dans cinq jours, avancée à ce soir : Ben n'a pas payé pour ça.
      await payerEncore();
      await changer(lea, dans(6));
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("L'organisateur a changé la date. Remboursable en entier jusqu'au");
      // La sortie commence dans six heures, mais il garde les quatre jours qu'il avait pour changer d'avis.
      expect(Math.round((Date.parse((await derniere()).recours_jusqu_au) - Date.now()) / 3600000)).toBe(96);
      expect(await cloche(ben, "n_pi_payd_" + (await derniere()).id), "la base l'a prévenu elle-même").toContain("tu peux te faire rembourser ta place");
      expect(await demander(ben, { action: "rembourser", eventId })).toEqual({ status: 200, corps: { ok: true } });
      expect((await derniere()).statut).toBe("rembourse");
      expect(await inscription(ben), "remboursé, il ne garde pas sa place, même sans l'app").toEqual([]);

      // Payée pour ce soir, en le sachant : trop tard pour changer d'avis.
      await venir(ben);
      await valider(lea, ben);
      await payerEncore();
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("seul l'organisateur peut te rembourser");
      expect(await demander(ben, { action: "rembourser", eventId })).toEqual({ status: 409, corps: { error: "delai_depasse" } });
      banque.enPanne = true;
      expect(await demander(lea, { action: "rembourser_place", eventId, userId: ben.uid }), "banque en panne : rien n'est dit remboursé").toEqual({ status: 502, corps: { error: "stripe_indisponible" } });
      expect((await derniere()).statut).toBe("paye");
      banque.enPanne = false;
      // Le solde Stripe de Léa ne couvre pas ce remboursement : la banque le garde. Ses encaissements arrivent, il part.
      banque.soldeVide = true;
      expect(await demander(lea, { action: "rembourser_place", eventId, userId: ben.uid })).toEqual({ status: 200, corps: { ok: true, attend: true } });
      expect(await livrer()).toEqual([200, 200]);
      const garde = await derniere();
      expect([garde.statut, garde.remboursement]).toEqual(["rembourse", "attend"]);
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("Remboursement demandé");
      expect(await cloche(ben, "n_pi_pay_" + garde.id)).toContain("est demandé");
      expect(await cloche(lea, "n_pi_paya_" + eventId)).toContain("ton solde Stripe disponible ne les couvre pas encore");
      banque.approvisionner();
      expect(await livrer()).toEqual([200]);
      expect(await derniere()).toMatchObject({ id: garde.id, statut: "rembourse", rembourse_le: garde.rembourse_le, remboursement: null });
      expect(await cloche(ben, "n_pi_pay_" + garde.id)).toContain("est remboursée en entier");
      noter("⑧ fait");
    });

    await test.step("⑨ qui perd sa place récupère son argent sans rien demander", async () => {
      // La base note la dette ; Ben le lit ; la veille la règle, commission comprise ; sa cloche le lui dit.
      const rendueSeule = async (pourquoi) => {
        expect((await derniere()).a_rendre_le, `${pourquoi} : la base note la dette`).toBeTruthy();
        await voirFiche(ben);
        await expect(bloc(ben)).toContainText("Remboursement en cours");
        await veille();
        const p = await derniere(), debit = banque.debits.get(p.stripe_payment_intent);
        expect([p.statut, debit.rembourse, debit.commissionRendue], pourquoi).toEqual(["rembourse", true, true]);
        expect(await livrer()).toEqual([200, 200]);
        const [avis] = await ben.page.evaluate(async (id) => (await supa.from("notifications").select("content, kind, seen").eq("id", id)).data, "n_pi_pay_" + p.id);
        expect(avis, pourquoi).toMatchObject({ kind: "event_update", seen: false, content: expect.stringContaining("Sortie vélo payante e2e » est remboursée en entier") });
      };
      // Il se désinscrit par le bouton ordinaire, cinq jours avant.
      await changerSansElle(dans(5 * 24));
      await payerEncore();
      await ben.page.evaluate((id) => setEventRsvp(id, null), eventId);
      expect(await inscription(ben)).toEqual([]);
      await rendueSeule("désinscrit à temps");

      // Il se ravise, et Léa le valide avant que l'argent soit parti : ce qu'il a payé vaut encore.
      await venir(ben);
      await valider(lea, ben);
      await payerEncore();
      await ben.page.evaluate((id) => setEventRsvp(id, null), eventId);
      expect((await derniere()).a_rendre_le).toBeTruthy();
      await venir(ben);
      await valider(lea, ben);
      expect([(await derniere()).statut, (await derniere()).a_rendre_le]).toEqual(["paye", null]);
      expect(await demander(ben, { action: "rembourser", eventId })).toEqual({ status: 200, corps: { ok: true } });

      // Léa le retire à six heures du départ : lui ne pouvait plus rien demander. Sa banque rejette le remboursement :
      // chacun le lit, et Léa note qu'elle l'a rendu autrement.
      await changerSansElle(dans(6));
      await venir(ben);
      await valider(lea, ben);
      await payerEncore();
      await valider(lea, ben, false);
      expect(await inscription(ben)).toEqual([]);
      await rendueSeule("retiré par l'organisation");
      const rejete = await derniere();
      const tard = { id: "evt_tard", type: "charge.refunded", account: compteLea, data: { object: { payment_intent: rejete.stripe_payment_intent, refunded: true } } };
      banque.rejeter(rejete.stripe_payment_intent);
      expect(await livrer()).toEqual([200]);
      expect((await gestionnaire(banque.message(URL_FN, tard))).status, "un « remboursé » en retard ne l'efface pas").toBe(200);
      expect(await derniere()).toMatchObject({ id: rejete.id, statut: "paye", remboursement: "echoue" });
      await voirFiche(ben);
      await expect(bloc(ben)).toContainText("Remboursement non abouti");
      expect(await demander(ben, { action: "rembourser", eventId })).toEqual({ status: 409, corps: { error: "remboursement_echoue" } });
      await voirFiche(lea);
      await bloc(lea).getByRole("button", { name: "Voir les paiements" }).click();
      await lea.page.locator("#paiementRecettesListe").getByRole("button", { name: "Je l'ai remboursé" }).click();
      await attendreMessage(lea, "C'est noté — la personne est prévenue");
      expect(await derniere()).toMatchObject({ id: rejete.id, statut: "rembourse", remboursement: "autrement" });
      expect(await cloche(ben, "n_pi_pay_" + rejete.id)).toContain("L’organisation indique t’avoir remboursé autrement");
      expect(await cloche(lea, "n_pi_payo_" + rejete.id)).toContain("Rends-le à la personne autrement");

      // Une autre sortie, supprimée sans un geste de plus : la pièce comptable lui survit.
      const [ancienne, autre] = [eventId, "evpay2_" + Date.now().toString(36)];
      expect(await lea.page.evaluate(async ([id, jour]) => (await supaPublishEvent({ id, title: "Sortie vélo payante e2e (2)", passion: "musique", city: "Annecy", emoji: "🎵", date: Date.now() + 5 * jour, price: 15 })) && await supaJoinEvent(id) !== false, [autre, JOUR])).toBe(true);
      eventId = autre;
      await fetch(`${cfg.url}/rest/v1/events?id=eq.${ancienne}`, { method: "DELETE", headers: service });
      await venir(ben);
      await valider(lea, ben);
      await payerEncore({ crueAbandonnee: true });
      const r = await fetch(`${cfg.url}/rest/v1/events?id=eq.${eventId}`, { method: "DELETE", headers: service });
      expect(r.ok).toBe(true);
      expect((await derniere()).a_rendre_le, "supprimée avant son début : la base note la dette").toBeTruthy();
      expect(await demander(ben, { action: "rembourser", eventId }), "sans attendre la veille").toEqual({ status: 200, corps: { ok: true } });
      expect((await derniere()).statut).toBe("rembourse");
      noter("⑨ fait");
    });

    await test.step("⑩ trop de gestes en une minute : refusé, et l'app dit d'attendre", async () => {
      await oublierLesGestes(lea);
      const statuts = [];
      for (let i = 0; i < 13; i++) statuts.push((await demander(lea, { action: "compte" })).status);
      expect(statuts, "douze passent, le treizième est refusé").toEqual([...Array(12).fill(200), 429]);
      await lea.page.evaluate(() => { window.__messages.length = 0; return PassioPaiements.activerCompte(); });
      await attendreMessage(lea, "Trop de tentatives — réessaie dans un instant");
      noter("⑩ fait");
    });
  } finally {
    const effacer = (chemin) => fetch(cfg.url + "/rest/v1/" + chemin, { method: "DELETE", headers: { ...service, Prefer: "return=minimal" } }).catch(() => null);
    if (eventId) await effacer(`events?id=eq.${eventId}`);   // cascade : inscriptions, accords
    rouvrirReseau();
    await Promise.all(contextes.map((c) => c.close().catch(() => {})));
  }
});
