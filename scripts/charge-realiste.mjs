#!/usr/bin/env node
// Banc authentifié borné, staging exclusivement. Sans --executer : aucun réseau.
import { appendFileSync, readFileSync, existsSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { randomUUID, createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { verdictReponse } from "./charge-verdict.mjs";
import PassioCartesFil from "../js/fil-cartes.js";
import { optionsBanc, emailCapacite, abonnements, actionPrevue, pausePrevue, decalageInitial,
  postPourLike, aimerEtRetirer, delaiFixture, DisponibiliteRealtime,
  PROFIL_REALTIME, LIKES_VISIBLES, compteurHead, pauseCompteurs, pauseCompteursAdaptative, compteursProchainPas, decalageInitialCompteurs, familleFrameRealtime,
  partenaire, clePaire, comptesPourPalier, Budget, statistiques, mixObserve, verdictAvecCompteurs, Sondes,
  ENDURANCE, verifierLieu, tranchesEndurance, bilanEndurance, codeTransport } from "./lib/charge-realiste.mjs";

const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms));
// Le minuteur réel peut être réveillé par un « j’aime » confirmé pendant son attente.
function attendreCompteurs(ms, compte) {
  return new Promise(resolve => {
    const finir = () => { clearTimeout(timer); delete compte.interrompreAttente; resolve(); };
    const timer = setTimeout(finir, ms);
    compte.interrompreAttente = finir;
  });
}
const octets = value => Buffer.byteLength(value, "utf8");
const liste = ids => `in.(${ids.join(",")})`;
const motifSur = e => /^[A-Z][A-Z0-9_: ]{0,100}$/.test(e?.message || "") ? e.message : "ERREUR_INTERNE_OU_RESEAU";
const attendreTableau = (min = 1, champs = ["id"]) => ({ tableau: true, min, champs });
export async function verifierPublicationLue(id, publier, lire) {
  await publier();
  const lignes = await lire();
  if (!Array.isArray(lignes) || !lignes.some(l => l.id === id)) throw new Error("PUBLICATION_NON_VISIBLE");
  return { ok: true, motif: null, preuve: "lecture_jwt_destinataire" };
}

export async function executer(options) {
  // Revérification même si cette fonction est importée : aucun appelant ne peut
  // substituer une cible ou relever les plafonds du parseur.
  const o = options.endurance ? optionsBanc(["--projet", options.projet, "--endurance", "--graine", String(options.graine),
    ...(options.executer ? ["--executer", "--sortie", options.sortie] : [])]) : optionsBanc(["--projet", options.projet, "--paliers", options.paliers.join(","),
    "--duree", String(options.duree), "--graine", String(options.graine), "--scenario", options.scenario,
    "--pages", options.pages.join(","), "--profil-realtime", options.profilRealtime || PROFIL_REALTIME,
    ...(options.fraicheurLikes ? ["--fraicheur-likes", options.fraicheurLikes] : []),
    ...(options.lectureCartes ? ["--lecture-cartes", options.lectureCartes] : []),
    ...(options.compteursCadence ? ["--compteurs-cadence", options.compteursCadence] : []),
    ...(options.prevolSeulement ? ["--prevol"] : []), ...(options.executer ? ["--executer", "--sortie", options.sortie] : [])]);
  if (!o.executer) return { plan: true, ...o };
  verifierLieu(o.endurance, process.env);
  const limites = o.limites;
  const base = `https://${o.projet}.supabase.co`, destination = resolve(o.sortie);
  mkdirSync(dirname(destination), { recursive: true });
  const prefix = `capacite_${Date.now()}_${randomUUID().slice(0, 8)}`;
  if (o.endurance) console.log(`Campagne ${prefix} : si ce passage est interrompu, ses comptes portent ce préfixe sur la copie.`);
  const budget = new Budget(limites); let nettoyageBudget = null;
  const debut = Date.now(), actifs = new Set(), controleurs = new Set();
  const originesInterruption = new WeakMap();
  const comptes = [], emailsAttendus = [], profilsFixture = [], postsFixture = [], convs = [], events = [], mesures = [], sondes = new Sondes();
  const mutationsPosts = new Set();
  const mutationsLikes = new Map();
  const receptionsSonde = new Map();
  let connexionsMax = 0, prochaineMutation = 0;
  let phase = "preparation", arret = null, cleAnon, cleService, stage = null, fermetureVoulue = false;
  const rapport = { version: 7, date: new Date().toISOString(), options: o, campagne: prefix,
    portee: "API authentifiee + Realtime, pas un test navigateur ni une certification production",
    cheminFil: "rpc/fil_compteurs + auteurs et rpc/interactions_cibles des apercus",
    cheminCompteursVisibles: "rpc/fil_likes_visibles",
    comparaisonDemandee: o.pages.length === 2,
    limitesMesure: ["Octets applicatifs HTTP et WebSocket emis/recus, hors en-tetes, TLS et compression ; pas la facture egress.",
      "Frames Realtime observees cote clients ; le compteur ne remplace pas Usage Supabase.",
      "Sans telechargement de medias, upload, inscription par email, rendu mobile ou cache du navigateur.",
      "Le mix observe distingue actions, appels HTTP et cycles de compteurs ; ni commentaires ecrits, ni RSVP, reconnexion ou plusieurs sessions d'un compte.",
      "Sans CDC : publications confirmees par lecture JWT destinataire ; messages prives par Realtime.",
      "Trois compteurs de posts visibles par acteur ; le canal ring des appels (troisieme canal produit) n'est pas exerce.",
      "Les compteurs visibles utilisent un POST groupe par cycle, avec le JWT du lecteur, sans repli.",
      "Cache profils vide au debut de la campagne, par compte, duree 120 s dans les deux variantes ; les quatre comptes echauffes le conservent.",
      "Fraicheur likes : fil = valeur lue par fil_compteurs valable 15 s depuis le depart de la lecture ; independante = RPC compteurs meme si le fil vient de les lire.",
      "L'etat adaptatif des compteurs est conserve entre paliers ; son etat initial est compte avant chaque mesure, sans reinitialisation.",
      "Duree mesuree par horloges monotone et murale : une prolongation au-dela de la duree demandee + 15 s invalide la preuve, sans attribuer la cause au serveur.",
      o.pages.length === 2 ? "60/20 compare deux tailles de page sur le meme jeu, pas deux builds de l'application."
        : "Page 20 seule : mesure de capacite de ce scenario, aucune comparaison avant/apres."],
    prevol: null, paliers: [], nettoyage: null, phases: [], connexionsRealtime: [], framesRealtime: {} };
  function changerPhase(nom) {
    phase = nom;
    rapport.phases.push({ phase: nom, palier: stage?.taille ?? null, page: stage?.page ?? null,
      date: new Date().toISOString(), depuisDebutMs: Date.now() - debut });
    sauvegarder();
  }
  function sauvegarder(complet = true) {
    // Le manifeste est durable AVANT chaque mutation. Le rapport complet est
    // sérialisé aux transitions, hors chronométrage des actions.
    const manifeste = destination + ".manifest.json";
    writeFileSync(manifeste + ".tmp", JSON.stringify({ projet: o.projet, campagne: prefix,
      comptes: comptes.map(c => c.id), emailsSynthetiquesAttendus: emailsAttendus, profils: profilsFixture, posts: [...postsFixture.map(p => p.id), ...mutationsPosts],
      conversations: convs.map(c => c.id), evenements: events.map(e => e.id), likesMutations: [...mutationsLikes.values()], nettoyage: rapport.nettoyage }), { flush: true });
    renameSync(manifeste + ".tmp", manifeste);
    if (!complet) return;
    rapport.budget = budget.resume(); rapport.budgetNettoyage = nettoyageBudget?.resume() ?? null;
    rapport.dureeTotaleMs = Date.now() - debut;
    rapport.mixObserve = mixObserve(mesures);
    writeFileSync(destination + ".tmp", JSON.stringify({ ...rapport, mesures }, null, 2));
    renameSync(destination + ".tmp", destination);
  }
  function stop(motif) {
    arret ||= motif;
    for (const c of controleurs) {
      if (!c.signal.aborted) originesInterruption.set(c, "ARRET_CAMPAGNE");
      c.abort();
    }
    for (const s of actifs) { s.fermetureBanc = true; try { s.close(); } catch {} }
  }
  const interruption = () => stop("INTERRUPTION");
  process.once("SIGINT", interruption); process.once("SIGTERM", interruption);
  const gardien = setInterval(() => { if (phase !== "nettoyage") { try { budget.verifier(); } catch (e) { stop(motifSur(e)); } } }, 250);
  function compter(q) {
    try { (phase === "nettoyage" ? nettoyageBudget : budget).compter(q); }
    catch (e) { if (phase !== "nettoyage") stop(motifSur(e)); throw e; }
  }
  async function requete(nom, chemin, { methode = "GET", corps, jwt = cleService, attentes = attendreTableau(), valider, acteur, extra = {}, management = false, phaseMesure = phase } = {}) {
    const depart = performance.now(), controller = new AbortController();
    let etapeRequete = "PREPARATION";
    const current = { phase: phaseMesure, palier: stage?.taille ?? null, page: stage?.page ?? null, famille: nom, type: "http", ok: false, motif: null, ms: 0, octets: 0, status: null,
      date: new Date().toISOString(), depuisDebutMs: Date.now() - debut, methode };
    if (Number.isInteger(acteur)) current.compte = acteur;
    const body = corps === undefined ? undefined : JSON.stringify(corps);
    controleurs.add(controller);
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) originesInterruption.set(controller, "ECHEANCE_12_S");
      controller.abort();
    }, 12000);
    try {
      if (phase !== "nettoyage" && arret) {
        originesInterruption.set(controller, "ARRET_CAMPAGNE");
        throw new Error(arret);
      }
      compter({ requetes: 1, octets: body ? octets(body) : 0 });
      current.octets = body ? octets(body) : 0;
      const headers = { Authorization: `Bearer ${jwt}`, ...(management ? {} : { apikey: cleAnon }),
        ...(body ? { "Content-Type": "application/json" } : {}), ...extra };
      etapeRequete = "ATTENTE_ENTETES";
      const res = await fetch(management ? chemin : base + chemin, { method: methode, headers, body, signal: controller.signal, redirect: "error" });
      current.status = res.status;
      if (methode === "HEAD") {
        etapeRequete = "VALIDATION";
        const compte = compteurHead(res.status, res.headers.get("content-range"));
        current.ok = true; current.compteur = compte;
        return compte;
      }
      etapeRequete = "LECTURE_CORPS";
      const reader = res.body?.getReader(), chunks = []; let total = 0;
      if (reader) while (true) {
        const { done, value } = await reader.read(); if (done) break;
        total += value.byteLength; current.octets += value.byteLength; compter({ octets: value.byteLength });
        if (total > 1_000_000) { await reader.cancel(); throw new Error("REPONSE_SUP_1_MO"); }
        chunks.push(Buffer.from(value));
      }
      etapeRequete = "VALIDATION";
      const texte = Buffer.concat(chunks).toString("utf8");
      const verdict = verdictReponse(res.status, texte, attentes);
      // Le rapport contient un code stable, jamais un corps d'erreur distant.
      if (!verdict.ok) throw new Error(res.ok ? "CONTENU_INATTENDU" : `HTTP_${res.status}`);
      const valeur = texte.trim() ? JSON.parse(texte) : null;
      const resultat = valider ? valider(valeur) : valeur;
      current.ok = true;
      return resultat;
    } catch (e) {
      current.diagnosticTransport = { etape: etapeRequete,
        interruption: originesInterruption.get(controller) || "AUCUNE", signalInterrompu: controller.signal.aborted };
      current.motif = motifSur(e);
      if (phaseMesure === "mesure" && ["ATTENTE_ENTETES", "LECTURE_CORPS"].includes(etapeRequete))
        current.codeTransport = originesInterruption.get(controller) === "ECHEANCE_12_S" ? "DELAI_12_S" : codeTransport(e) || "AUTRE";
      const echec = new Error(current.motif);
      // Le motif générique couvre aussi des erreurs locales. Ne jamais le
      // prendre pour preuve d'une coupure, ni propager le détail de fetch.
      if (phase === "nettoyage" && nom.startsWith("nettoyage_") && chemin.startsWith("/rest/v1/") &&
          (methode === "GET" || methode === "DELETE") &&
          (etapeRequete === "ATTENTE_ENTETES" || etapeRequete === "LECTURE_CORPS") &&
          (current.status === null || (current.status >= 200 && current.status < 300))) {
        const origine = current.diagnosticTransport.interruption;
        const transitoires = ["ECONNRESET", "EPIPE", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET",
          "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT"];
        echec.coupureNettoyage = origine === "ECHEANCE_12_S" ||
          (origine === "AUCUNE" && transitoires.includes(e?.cause?.code ?? e?.code));
      }
      throw echec;
    } finally {
      clearTimeout(timer); controleurs.delete(controller);
      current.ms = Math.round(performance.now() - depart); mesures.push(current);
    }
  }
  const rest = (nom, table, params = {}, opt = {}) => requete(nom, `/rest/v1/${table}?${new URLSearchParams(params)}`, opt);
  function lireLikesVisibles(compte, ids, nom = "fil_likes_visibles") {
    return rest(nom, "rpc/fil_likes_visibles", {}, {
      jwt: compte.jwt, acteur: compte.index, methode: "POST", corps: { _post_ids: ids },
      attentes: attendreTableau(ids.length, ["post_id", "likes"]),
      valider: lignes => {
        const compteurs = new Map();
        for (const ligne of lignes) {
          if (!ids.includes(ligne.post_id) || compteurs.has(ligne.post_id)
              || Object.keys(ligne).length !== 2 || !Number.isSafeInteger(ligne.likes) || ligne.likes < 0)
            throw new Error("COMPTEUR_VISIBLE_INVALIDE");
          compteurs.set(ligne.post_id, ligne.likes);
        }
        if (compteurs.size !== ids.length) throw new Error("COMPTEUR_VISIBLE_INVALIDE");
        return compteurs;
      }
    });
  }
  async function cadencer(table, methode) {
    const maintenant = performance.now(), depart = Math.max(maintenant, prochaineMutation);
    prochaineMutation = depart + delaiFixture(table, methode, connexionsMax);
    await sleep(Math.max(0, depart - maintenant));
    (phase === "nettoyage" ? nettoyageBudget : budget).verifier();
  }
  async function inserer(nom, table, corps, opt = {}) {
    const operation = ligne => rest(nom, table, {}, { methode: "POST", corps: ligne,
      attentes: attendreTableau(1, []), extra: { Prefer: "return=representation" }, ...opt });
    if (phase === "mesure") return operation(corps);
    const lignes = [];
    for (const ligne of Array.isArray(corps) ? corps : [corps]) {
      await cadencer(table, "POST"); lignes.push(...await operation(ligne));
    }
    return lignes;
  }
  async function supprimer(nom, table, params, min = 0) {
    // Lire seulement les clés du périmètre exact du run, puis supprimer une
    // ligne par appel. Aucun DELETE de 120 likes en une transaction.
    async function cibler(operation, filtre, options) {
      // Même filtre et même budget à chaque tentative. Un DELETE déjà
      // effectué dont la réponse a été perdue peut rendre zéro ligne.
      const pauses = [250, 750];
      for (let essai = 0; ; essai++) {
        if (options.methode === "DELETE") await cadencer(table, "DELETE");
        if (essai && arret === "INTERRUPTION") throw new Error(arret);
        try { return await rest(operation, table, filtre, options); }
        catch (e) {
          if (!e.coupureNettoyage || essai >= pauses.length || arret === "INTERRUPTION" ||
              !["id", "conv_id", "post_id", "user_id"].some(c => /^in\.\([^)]+\)$/.test(params[c]))) throw e;
          nettoyageBudget.verifier();
          await sleep(pauses[essai]);
          if (arret === "INTERRUPTION") throw e;
          nettoyageBudget.verifier();
        }
      }
    }
    const cles = { post_likes: ["post_id", "user_id"], conv_reads: ["conv_id", "user_id"],
      conv_members: ["conv_id", "user_id"], user_state: ["user_id"] }[table] || ["id"];
    const lignes = await cibler(nom + "_cles", { ...params, select: cles.join(","), limit: "1000" }, { attentes: attendreTableau(min, cles) });
    if (lignes.length >= 1000) throw new Error("NETTOYAGE_PERIMETRE_TROP_GRAND");
    const sorties = [];
    for (const ligne of lignes) {
      const filtre = { ...params, ...Object.fromEntries(cles.map(c => [c, `eq.${ligne[c]}`])) };
      sorties.push(...await cibler(nom, filtre, { methode: "DELETE", extra: { Prefer: "return=representation" }, attentes: attendreTableau(0, []) }));
    }
    return sorties;
  }
  async function obtenirCles() {
    cleAnon = process.env.CHARGE_SUPABASE_ANON_KEY;
    cleService = process.env.CHARGE_SUPABASE_SERVICE_ROLE_KEY;
    if (cleAnon && cleService) return;
    const patPath = resolve(homedir(), ".supabase", "access-token");
    const pat = process.env.SUPABASE_ACCESS_TOKEN || (existsSync(patPath) ? readFileSync(patPath, "utf8").trim() : "");
    if (!pat) throw new Error("CLES_STAGING_OU_PAT_MANQUANTS");
    const cles = await requete("management_cles", `https://api.supabase.com/v1/projects/${o.projet}/api-keys?reveal=true`,
      { jwt: pat, management: true, attentes: attendreTableau(1, ["name", "api_key"]) });
    cleAnon = cles.find(k => k.name === "anon")?.api_key;
    cleService = cles.find(k => k.name === "service_role")?.api_key;
    if (!cleAnon || !cleService) throw new Error("CLES_STAGING_MANQUANTES");
  }
  async function preparer() {
    changerPhase("preparation");
    await obtenirCles();
    const passions = await rest("fixture_passion", "passions", { select: "id", limit: "1", order: "sort_order.asc" });
    const passion = passions[0].id;
    for (let i = 0; i < o.comptesDistincts; i++) {
      if (i && !o.endurance) await sleep(2250); // <= 134 logins / 5 min, sans relance en boucle sur 429.
      const password = randomUUID() + "aA!7", email = emailCapacite(prefix, i);
      emailsAttendus.push(email); sauvegarder(false);
      const user = await requete("fixture_auth_creation", "/auth/v1/admin/users", { methode: "POST", jwt: cleService,
        corps: { email, password, email_confirm: true }, attentes: { objet: true, champs: ["id"] } });
      const compte = { id: user.id, index: i }; comptes.push(compte); sauvegarder(false);
      if (o.endurance) { compte.ouvrir = () => ouvrirSession(compte, email, password); continue; }
      await ouvrirSession(compte, email, password);
      if ((i + 1) % 25 === 0) console.log(`Preparation : ${i + 1}/${o.comptesDistincts} comptes distincts.`);
    }
    async function ouvrirSession(compte, email, password) {
      const session = await requete("fixture_auth_login", "/auth/v1/token?grant_type=password", { methode: "POST", jwt: cleAnon,
        corps: { email, password }, attentes: { objet: true, champs: ["access_token", "user"] } });
      if (session.user.id !== compte.id) throw new Error("IDENTITE_AUTH_INATTENDUE");
      compte.jwt = session.access_token;
      compte.jetonFinMs = Date.now() + Number(session.expires_in) * 1000;
    }
    profilsFixture.push(...comptes.map(c => c.id));
    // Le trigger anti-flood s'applique même au service_role : 120 posts ne
    // doivent pas être attribués aux seuls deux comptes du prévol (10/min).
    // Ces profils auteurs ont des UUID mais aucun compte Auth ni socket.
    while (profilsFixture.length < 15) profilsFixture.push(randomUUID());
    sauvegarder();
    await inserer("fixture_profils", "profiles", profilsFixture.map((id, i) => ({ id, username: `Capacite ${i + 1}`,
      emoji: "🧪", color: "#778899", is_private: false, passion_id: passion })), { extra: { Prefer: "resolution=merge-duplicates,return=representation" } });
    const maintenant = Date.now();
    for (let i = 0; i < 120; i++) postsFixture.push({ id: `${prefix}_fixture_${i}`, author_id: profilsFixture[i % profilsFixture.length],
      passion_id: passion, mood: "happy", content: "Publication synthetique pour mesurer la capacite. ".repeat(8),
      media_url: null, created_at: new Date(maintenant - i * 1000).toISOString(), is_reel: false });
    // Le trigger force created_at=now(). Une requête par ligne évite 120
    // horodatages égaux et rend la première page reproductible après reset.
    sauvegarder();
    for (const post of postsFixture) await inserer("fixture_posts", "posts", post);
    await inserer("fixture_commentaires", "post_comments", postsFixture.map((p, i) => ({ id: `${prefix}_comment_${i}`,
      post_id: p.id, author_id: profilsFixture[(i + 1) % profilsFixture.length], content: "Commentaire synthetique.", created_at: new Date(maintenant).toISOString() })));
    await inserer("fixture_likes", "post_likes", postsFixture.map((p, i) => ({ post_id: p.id, user_id: comptes[(i + 1) % comptes.length].id })));
    await inserer("fixture_interactions", "comment_interactions", postsFixture.map((p, i) => ({ id: `${prefix}_interaction_${i}`,
      comment_id: p.id, post_id: p.id, user_id: profilsFixture[i % profilsFixture.length], kind: "emoji", payload: "👍" })));
    const paires = new Set();
    for (const taille of [...o.paliers, 2].filter(n => n <= comptes.length)) for (let i = 0; i < taille; i++) paires.add(clePaire(i, partenaire(i, taille)));
    for (const key of paires) { const [a, b] = key.split("_").map(Number);
      convs.push({ id: `${prefix}_conv_${key}`, is_group: false, created_by: comptes[a].id, a, b }); }
    sauvegarder();
    await inserer("fixture_conversations", "conversations", convs.map(({ a, b, ...c }) => c));
    await inserer("fixture_membres", "conv_members", convs.flatMap(c => [{ conv_id: c.id, user_id: comptes[c.a].id }, { conv_id: c.id, user_id: comptes[c.b].id }]));
    await inserer("fixture_historiques", "conv_messages", convs.map((c, i) => ({ id: `${prefix}_historique_${i}`, conv_id: c.id,
      from_id: comptes[c.a].id, content: "Message synthetique initial.", created_at: new Date(maintenant).toISOString() })));
    events.push({ id: `${prefix}_event`, author_id: comptes[0].id, title: "Rencontre synthetique de capacite", passion_id: passion,
      description: "Fixture temporaire du banc staging", city: "Paris", lat: 48.85, lng: 2.35, date_at: new Date(maintenant + 86400000).toISOString() });
    sauvegarder();
    await inserer("fixture_evenements", "events", events);
    await inserer("fixture_notifications", "notifications", comptes.map((c, i) => ({ id: `${prefix}_notif_${i}`, user_id: c.id,
      from_id: comptes[(i + 1) % comptes.length].id, kind: "follow", content: "Notification synthetique.", seen: false })));
    // Essai long : les sessions s'ouvrent en DERNIER. Un jeton vit une heure ; ouvert avant les fixtures,
    // celui du premier compte finirait pendant la mesure et l'essai mesurerait ses propres 401.
    if (o.endurance) for (const [i, compte] of comptes.entries()) {
      if (i) await sleep(2250);
      await compte.ouvrir(); delete compte.ouvrir;
      if ((i + 1) % 40 === 0) console.log(`Preparation : ${i + 1}/${comptes.length} sessions ouvertes.`);
    }
    sauvegarder();
  }
  function cleSonde(uid, type, id) { return `${uid}:${type}:${id}`; }
  async function connecter(compte) {
    if (arret) throw new Error(arret);
    const ws = new WebSocket(`wss://${o.projet}.supabase.co/realtime/v1/websocket?apikey=${encodeURIComponent(cleAnon)}&vsn=1.0.0`);
    actifs.add(ws); let heartbeat, pret = false;
    connexionsMax = Math.max(connexionsMax, actifs.size);
    const disponibilite = new DisponibiliteRealtime(compte.id, o.profilRealtime), debutConnexion = performance.now();
    const trace = { generation: rapport.connexionsRealtime.length + 1, compte: compte.index, phase,
      palier: stage?.taille ?? null, page: stage?.page ?? null, date: new Date().toISOString(),
      joins: {}, systemes: disponibilite.systemes, cdcPretMs: null, pretMs: null,
      postsRecus: 0, broadcastsRecus: 0, heartbeatReponses: 0, erreur: null };
    rapport.connexionsRealtime.push(trace);
    const env = (topic, event, payload, ref) => {
      const texte = JSON.stringify({ topic, event, payload, ref: String(ref), join_ref: event === "phx_join" ? String(ref) : undefined });
      compter({ octets: octets(texte), messagesRealtime: 1 }); ws.send(texte);
    };
    await new Promise((resoudre, rejeter) => {
      const timer = setTimeout(() => echouer(disponibilite.expirer()), 15000);
      const echouer = code => { trace.erreur ||= code; trace.erreurLe ||= new Date().toISOString(); clearTimeout(timer); rejeter(new Error(code)); if (pret && !ws.fermetureBanc && !fermetureVoulue && !arret) perdre(code); };
      // Le banc ordinaire s'arrête à la première socket perdue. L'essai long fait ce que fait l'app : il se
      // reconnecte, et la coupure reste comptée — sinon l'essai finirait au premier hoquet, sans rien apprendre.
      const perdre = code => {
        if (!o.endurance || phase !== "mesure") return stop(code);
        ws.fermetureBanc = true; clearInterval(heartbeat); actifs.delete(ws); try { ws.close(); } catch {}
        reconnecter(compte);
      };
      ws.addEventListener("open", () => {
        try {
          // `sans-cdc` (le client d'après le 2026-11-09) ne rejoint pas `realtime:db`.
          if (disponibilite.rejointDb) env("realtime:realtime:db", "phx_join", { config: { broadcast: { self: false }, presence: { key: "" }, private: true,
            postgres_changes: abonnements(compte.id, o.profilRealtime) }, access_token: compte.jwt }, "1");
          env(`realtime:user:${compte.id}`, "phx_join", { config: { broadcast: { self: false }, presence: { key: "" }, private: true }, access_token: compte.jwt }, "2");
          heartbeat = setInterval(() => { try { env("phoenix", "heartbeat", {}, "hb"); } catch (e) { echouer(motifSur(e)); } }, 25000);
        } catch (e) { echouer(motifSur(e)); }
      });
      ws.addEventListener("message", ev => {
        try {
          const texte = typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8");
          compter({ octets: octets(texte), messagesRealtime: 1 });
          const m = JSON.parse(texte);
          const famille = familleFrameRealtime(m), cleFrame = `${phase}:${stage?.taille ?? "hors_palier"}:${stage?.page ?? "hors_page"}:${famille}`;
          const compteur = rapport.framesRealtime[cleFrame] ||= { phase, palier: stage?.taille ?? null, page: stage?.page ?? null,
            famille, receptions: 0, octets: 0 };
          compteur.receptions++; compteur.octets += octets(texte);
          disponibilite.observer(m);
          if (m.event === "system" && m.topic === "realtime:realtime:db" && m.payload?.extension === "postgres_changes") {
            trace.dernierSysteme = { date: new Date().toISOString(), status: ["ok", "error"].includes(m.payload.status) ? m.payload.status : "autre" };
          }
          if (disponibilite.erreur) return echouer(disponibilite.erreur);
          if (disponibilite.db && trace.joins.dbMs == null) trace.joins.dbMs = Math.round(performance.now() - debutConnexion);
          if (disponibilite.user && trace.joins.userMs == null) trace.joins.userMs = Math.round(performance.now() - debutConnexion);
          if (disponibilite.cdc && trace.cdcPretMs == null) trace.cdcPretMs = Math.round(performance.now() - debutConnexion);
          if (disponibilite.pret && !pret) {
            clearTimeout(timer); pret = true; compte.handlersConfirmes = disponibilite.handlers;
            trace.pretMs = Math.round(performance.now() - debutConnexion); resoudre();
          }
          if (m.event === "phx_reply" && String(m.ref) === "hb") trace.heartbeatReponses++;
          if (["phx_error", "phx_close"].includes(m.event)) return echouer("REALTIME_CANAL_FERME");
          if (m.event === "postgres_changes") {
            const data = m.payload?.data;
            if (data?.table === "posts" && data.record?.id) {
              trace.postsRecus++;
              if (!ws.fermetureBanc && pret) {
                receptionsSonde.get(data.record.id)?.add(compte.index);
                sondes.recevoir(cleSonde(compte.id, "post", data.record.id));
              }
            }
          }
          if (m.event === "broadcast" && m.payload?.event === "INSERT") {
            const payload = m.payload.payload, record = payload?.record || payload?.new || payload;
            if (record?.id) { trace.broadcastsRecus++; if (!ws.fermetureBanc && pret) {
              receptionsSonde.get(record.id)?.add(compte.index);
              sondes.recevoir(cleSonde(compte.id, "message", record.id));
            } }
          }
        } catch (e) { echouer(motifSur(e)); }
      });
      ws.addEventListener("error", () => echouer("REALTIME_SOCKET_ERREUR"));
      ws.addEventListener("close", ev => { trace.fermeture = { code: ev.code, date: new Date().toISOString() }; clearInterval(heartbeat); actifs.delete(ws); if (!ws.fermetureBanc) echouer("REALTIME_SOCKET_FERMEE"); });
    });
    return ws;
  }
  async function reconnecter(compte) {
    for (let essai = 0; essai < 10; essai++) {
      await sleep(Math.min(30_000, 2000 * 2 ** essai));
      if (arret || phase !== "mesure") return;
      try { return await connecter(compte); } catch { /* tracé dans connexionsRealtime */ }
    }
    stop("RECONNEXION_IMPOSSIBLE");
  }
  async function fermerSockets() {
    fermetureVoulue = true;
    const sockets = [...actifs];
    await Promise.all(sockets.map(ws => new Promise(done => {
      const timer = setTimeout(done, 2000); ws.addEventListener("close", () => { clearTimeout(timer); done(); }, { once: true });
      ws.fermetureBanc = true;
      try { ws.close(); } catch { clearTimeout(timer); done(); }
    })));
    sondes.fermer(); fermetureVoulue = false;
  }
  async function fil(compte, page) {
    const jwt = compte.jwt;
    async function appeler(versions) {
      const data = await rest("fil_cartes_page", "rpc/fil_cartes_page", {}, { jwt, acteur: compte.index,
        methode: "POST", corps: { _versions: versions }, attentes: attendreTableau(page, ["post_id", "version"]) });
      mesures.push({ phase, palier: stage?.taille, page, type: "page_fil", famille: "versions",
        cartes: data.length, reutilisees: data.filter(r => r.carte === null).length });
      return { data };
    }
    const compacte = o.lectureCartes === "compacte";
    const colonnes = compacte ? PassioCartesFil.colonnesDirectes : PassioCartesFil.colonnesHistoriques;
    const resultat = o.lectureCartes === "rpc" && page === 20
      ? await PassioCartesFil.lire(appeler, compte.cacheCartes)
      : { data: await rest("fil_posts", "posts", { select: colonnes.replace(/ /g, ""), order: "created_at.desc,id.desc", limit: String(page) },
          { jwt, acteur: compte.index, ...(compacte ? { extra: { Accept: PassioCartesFil.acceptDirect } } : {}),
            attentes: { ...attendreTableau(page, ["id", "author_id"]), imbrique: "profiles" } }) };
    if (resultat.error) throw new Error(resultat.error.code);
    const posts = resultat.data;
    if (posts.length !== page || new Set(posts.map(p => p.id)).size !== page || posts.some(p => !p.author_id))
      throw new Error("PAGE_FIL_INCOMPLETE");
    const ids = posts.map(p => p.id);
    const debutCompteurs = performance.now();
    const compteurs = await rest("fil_compteurs", "rpc/fil_compteurs", {}, { jwt, methode: "POST", corps: { _post_ids: ids },
      attentes: attendreTableau(ids.length, ["post_id", "likes", "aime", "commentaires", "apercus", "reactions"]) });
    const visibles = new Set(ids), parPost = new Map(), commentaires = [];
    for (const c of compteurs) {
      if (!visibles.has(c.post_id) || parPost.has(c.post_id)) throw new Error("COMPTEURS_CIBLES_INVALIDES");
      if (![c.likes, c.commentaires].every(n => Number.isSafeInteger(n) && n >= 0) || typeof c.aime !== "boolean"
        || !Array.isArray(c.apercus) || c.apercus.length > 2 || c.apercus.length > c.commentaires || !Array.isArray(c.reactions))
        throw new Error("COMPTEURS_FORME_INVALIDE");
      parPost.set(c.post_id, c);
      for (const a of c.apercus) {
        if (!a || typeof a.id !== "string" || !a.id || typeof a.author_id !== "string" || !a.author_id
          || typeof a.content !== "string" || typeof a.created_at !== "string") throw new Error("APERCU_FORME_INVALIDE");
        commentaires.push({ ...a, post_id: c.post_id });
      }
    }
    if (parPost.size !== visibles.size) throw new Error("COMPTEURS_CIBLES_INVALIDES");
    // Après vingt publications, la page de vingt peut ne plus contenir aucun
    // post de fixture : ces nouveaux posts n'ont légitimement aucun commentaire.
    // À l'inverse, une fixture encore visible doit conserver SON commentaire,
    // avec son auteur attendu ; un tableau vide n'est alors jamais acceptable.
    const parId = new Map(commentaires.map(c => [c.id, c]));
    if (parId.size !== commentaires.length) throw new Error("APERCUS_DUPLIQUES");
    for (let i = 0; i < postsFixture.length; i++) {
      const p = postsFixture[i]; if (!visibles.has(p.id)) continue;
      const c = parId.get(`${prefix}_comment_${i}`);
      if (!c || c.post_id !== p.id || c.author_id !== profilsFixture[(i + 1) % profilsFixture.length]) {
        throw new Error("COMMENTAIRE_FIXTURE_MANQUANT_OU_ALTERE");
      }
    }
    const auteurs = [...new Set(commentaires.map(c => c.author_id))], idsApercus = commentaires.map(c => c.id);
    // Comme _resolveProfilesByIds, le cache appartient à ce seul lecteur.
    const cacheProfils = compte.cacheProfils ||= new Map();
    const maintenant = performance.now();
    const manquants = auteurs.filter(id => !(cacheProfils.get(id) > maintenant));
    const lots = await Promise.allSettled([
      manquants.length ? rest("fil_profils_commentaires", "profiles", { select: "id,username,emoji,color,avatar_url,passion_id,passions,bio", id: liste(manquants) },
        { jwt, attentes: attendreTableau(manquants.length, ["id", "username"]) }) : [],
      idsApercus.length ? rest("fil_interactions_apercus", "rpc/interactions_cibles", {}, {
        jwt, methode: "POST", corps: { _comment_ids: idsApercus, _kinds: null, _limite: 1000 },
        attentes: attendreTableau(0, ["id", "comment_id", "user_id"]) }) : [],
    ]);
    const refus = lots.find(r => r.status === "rejected");
    if (refus) throw refus.reason;
    const [profils, interactions] = lots.map(r => r.value);
    if (interactions.some(c => !idsApercus.includes(c.comment_id))) throw new Error("INTERACTION_HORS_APERCUS");
    const trouves = new Set(profils.map(p => p.id));
    if (profils.length !== manquants.length || manquants.some(id => !trouves.has(id))) throw new Error("PROFILS_APERCUS_INATTENDUS");
    const expiration = performance.now() + 120000;
    for (const p of profils) cacheProfils.set(p.id, expiration);
    if (phase === "mesure" || phase === "echauffement") {
      compte.postsVisibles = ids.slice(0, LIKES_VISIBLES.maximum);
      compte.likesAffiches = new Map(compte.postsVisibles.map(id => [id, parPost.get(id).likes]));
      if (o.fraicheurLikes === "fil") {
        compte.likesDuFil = new Map(compte.postsVisibles.map(id => [id, debutCompteurs + LIKES_VISIBLES.fraicheurMs]));
      }
    }
    if (page === 20) compte.cacheCartes = resultat.cache;
    return { posts: ids, likes: compteurs.reduce((n, c) => n + c.likes, 0),
      commentaires: compteurs.reduce((n, c) => n + c.commentaires, 0), apercus: commentaires.length,
      reactions: compteurs.reduce((n, c) => n + c.reactions.length, 0), profils: auteurs.length, interactionsApercus: interactions.length };
  }
  async function cycleCompteursVisibles(compte, pasMs, ids) {
    const debutCycle = performance.now(), date = new Date().toISOString(); let ok = false, motif = null, lectures = 0;
    // « Vivant » comme dans le produit : un compteur qui change, une erreur, ou
    // une carte jamais relue par ce compte. Le premier cycle est donc vivant.
    let vivant = false;
    compte.derniersComptes = compte.derniersComptes || new Map();
    try {
      if (new Set(compte.postsVisibles).size < LIKES_VISIBLES.maximum) throw new Error("POSTS_VISIBLES_INSUFFISANTS");
      const compteurs = await lireLikesVisibles(compte, ids);
      lectures = compteurs.size;
      for (const [id, n] of compteurs) {
        const affiche = compte.likesAffiches?.get(id) ?? compte.derniersComptes.get(id);
        if (!compte.derniersComptes.has(id) || affiche !== n) vivant = true;
        if (compte.likesAffiches?.has(id)) compte.likesAffiches.set(id, n);
        compte.derniersComptes.set(id, n);
      }
      ok = true;
    } catch (e) { motif = motifSur(e); vivant = true; }
    const mesure = { phase, palier: stage?.taille, page: stage?.page, type: "parcours", famille: "compteurs_visibles",
      date, compte: compte.index, ok, motif, lectures, vivant, pasMs: pasMs ?? LIKES_VISIBLES.fraicheurMs, ms: Math.round(performance.now() - debutCycle) };
    mesures.push(mesure);
    if (!ok && ["HTTP_401", "HTTP_403", "HTTP_429", "HTTP_404", "CONTENU_INATTENDU", "COMPTEUR_VISIBLE_INVALIDE", "POSTS_VISIBLES_INSUFFISANTS"].includes(motif)) stop(motif);
    return mesure;
  }
  async function surveillerCompteurs(compte, start, fin, attendre = sleep) {
    let tour = 0, pas = LIKES_VISIBLES.fraicheurMs, prochainDebut = start + decalageInitialCompteurs(o.graine, compte.index);
    let enCours = false, reveilEnCours = false;
    compte.reveillerCompteurs = () => {
      const maintenant = performance.now();
      mesures.push({ phase, palier: stage?.taille, page: stage?.page, type: "horloge", famille: "reveil_like",
        compte: compte.index, instantMs: Math.round(maintenant - start), pendantLecture: enCours });
      pas = LIKES_VISIBLES.fraicheurMs;
      if (enCours) { reveilEnCours = true; return; }
      const plafond = maintenant + pas + LIKES_VISIBLES.jitterMs;
      if (plafond < prochainDebut) {
        prochainDebut = plafond;
        compte.interrompreAttente?.();
      }
    };
    try {
      while (!arret && performance.now() < fin) {
        // Rester à l'écoute jusqu'à la fin : une mutation peut rapprocher une échéance initialement hors palier.
        await attendre(Math.max(0, Math.min(prochainDebut, fin) - performance.now()), compte);
        const debutCycle = performance.now();
        if (arret || debutCycle >= fin) break;
        if (debutCycle < prochainDebut) continue;
        const prevu = prochainDebut;
        const visibles = [...new Set(compte.postsVisibles)].slice(0, LIKES_VISIBLES.maximum);
        const ids = visibles.filter(id => !(compte.likesDuFil?.get(id) > debutCycle));
        let trace;
        if (ids.length < visibles.length) {
          trace = { phase, palier: stage?.taille, page: stage?.page, type: "cache", famille: "likes_du_fil",
            compte: compte.index, cartes: visibles.length - ids.length, appelEvite: ids.length === 0 };
          mesures.push(trace);
        }
        if (!ids.length && visibles.length === LIKES_VISIBLES.maximum) {
          const expiration = Math.min(...visibles.map(id => compte.likesDuFil.get(id)));
          prochainDebut = Math.max(expiration, debutCycle + 200);
        } else {
          enCours = true;
          trace = await cycleCompteursVisibles(compte, pas, ids);
          enCours = false;
          const vivant = trace.vivant || reveilEnCours;
          reveilEnCours = false;
          const pause = o.compteursCadence === "adaptative"
            ? pauseCompteursAdaptative(o.graine, compte.index, tour, pas = compteursProchainPas(pas, vivant))
            : pauseCompteurs(o.graine, compte.index, tour);
          tour++;
          prochainDebut = Math.max(performance.now() + 200, debutCycle + pause);
        }
        trace.prevuMs = Math.round(prevu - start);
        trace.debutMs = Math.round(debutCycle - start);
        trace.suivantMs = Math.round(prochainDebut - start);
      }
    } finally { delete compte.reveillerCompteurs; }
  }
  function convPour(compte, taille) { return convs.find(c => c.id === `${prefix}_conv_${clePaire(compte.index, partenaire(compte.index, taille))}`); }
  async function livraison(compte, taille, type) {
    const id = `${prefix}_mesure_${randomUUID()}`, recipient = comptes[partenaire(compte.index, taille)];
    if (type === "post" && o.profilRealtime === "sans-cdc") {
      const debutLecture = performance.now();
      mutationsPosts.add(id); sauvegarder(false);
      try {
        const resultat = await verifierPublicationLue(id,
          () => inserer("post_publier", "posts", { id, author_id: compte.id, passion_id: postsFixture[0].passion_id,
            content: "Publication de capacite.", created_at: new Date().toISOString() }, { jwt: compte.jwt, attentes: { ...attendreTableau(), id } }),
          () => rest("post_visibilite", "posts", { id: "eq." + id, select: "id", limit: "1" },
            { jwt: recipient.jwt, attentes: { ...attendreTableau(), id } }));
        mesures.push({ phase, palier: stage?.taille ?? null, page: stage?.page ?? null,
          famille: "post", type: "lecture", ...resultat, ms: Math.round(performance.now() - debutLecture) });
        return resultat;
      } catch (e) {
        mesures.push({ phase, palier: stage?.taille ?? null, page: stage?.page ?? null,
          famille: "post", type: "lecture", ok: false, motif: motifSur(e), ms: Math.round(performance.now() - debutLecture) });
        throw e;
      }
    }
    const sonde = sondes.armer(cleSonde(recipient.id, type, id));
    receptionsSonde.set(id, new Set());
    const contexte = { phase, palier: stage?.taille ?? null, page: stage?.page ?? null, famille: type, type: "realtime",
      date: new Date().toISOString(), auteur: compte.index, destinataire: recipient.index, identifiant: id };
    try {
      if (type === "message") await inserer("message_envoyer", "conv_messages", { id, conv_id: convPour(compte, taille).id,
        from_id: compte.id, content: "Message de capacite entre deux comptes authentifies.", created_at: new Date().toISOString() }, { jwt: compte.jwt, attentes: { ...attendreTableau(), id } });
      else {
        mutationsPosts.add(id); sauvegarder(false);
        await inserer("post_publier", "posts", { id, author_id: compte.id, passion_id: postsFixture[0].passion_id,
          content: "Publication de capacite.", created_at: new Date().toISOString() }, { jwt: compte.jwt, attentes: { ...attendreTableau(), id } });
      }
    } catch (e) { sonde.annuler(); receptionsSonde.delete(id); mesures.push({ ...contexte, ...await sonde.promise }); throw e; }
    const resultat = await sonde.promise;
    const recusAuVerdict = [...receptionsSonde.get(id)], verdictLe = new Date().toISOString();
    if (!resultat.ok && resultat.motif === "REALTIME_TIMEOUT" && !arret) {
      try {
        const rows = await rest("diagnostic_visibilite_realtime", type === "post" ? "posts" : "conv_messages",
          { id: `eq.${id}`, select: "id", limit: "1" }, { jwt: recipient.jwt, attentes: attendreTableau(0, ["id"]), phaseMesure: "diagnostic_realtime" });
        resultat.visibiliteDestinataire = { visible: rows.some(r => r.id === id), status: 200 };
      } catch (e) { resultat.visibiliteDestinataire = { visible: null, motif: motifSur(e) }; }
    }
    mesures.push({ ...contexte, ...resultat, verdictLe, recuParAvantVerdict: recusAuVerdict,
      recuParPendantDiagnostic: [...receptionsSonde.get(id)].filter(i => !recusAuVerdict.includes(i)) });
    receptionsSonde.delete(id);
    if (!resultat.ok) throw new Error(resultat.motif);
  }
  async function action(compte, taille, page, tour) {
    const nom = actionPrevue(compte.index, tour, o.scenario), jwt = compte.jwt;
    const debutAction = performance.now(); let ok = false, motif = null;
    try {
      if (nom === "fil") await fil(compte, page);
      else if (nom === "notifications") await rest(nom, "notifications", { select: "id,kind,from_id,ref_id,content,seen,created_at", user_id: `eq.${compte.id}`, order: "created_at.desc", limit: "40" }, { jwt });
      else if (nom === "evenements") await rest(nom, "events", { select: "id,title,passion_id,description,city,date_at,author_id", order: "created_at.desc", limit: "60" }, { jwt });
      else if (nom === "profil") await rest(nom, "profiles", { select: "id,username,emoji,color,avatar_url,passion_id,passions,bio", id: `eq.${compte.id}` }, { jwt, attentes: { ...attendreTableau(), id: compte.id } });
      else if (nom === "message") await livraison(compte, taille, "message");
      else if (nom === "publier") await livraison(compte, taille, "post");
      else if (nom === "historique") {
        const conv = convPour(compte, taille);
        await rest(nom, "conv_messages", { select: "id,conv_id,from_id,content,created_at", conv_id: `eq.${conv.id}`, order: "created_at.desc", limit: "40" }, { jwt });
        await inserer("message_lire", "conv_reads", { conv_id: conv.id, user_id: compte.id, last_read_at: new Date().toISOString() },
          { jwt, extra: { Prefer: "resolution=merge-duplicates,return=representation" } });
      } else if (nom === "aimer") {
        const postId = postPourLike(postsFixture, compte.index, tour, comptes.length);
        compte.likesDuFil?.delete(postId);
        await aimerEtRetirer({ post_id: postId, user_id: compte.id }, mutationsLikes,
          async cle => {
            sauvegarder(false);
            await inserer("aimer", "post_likes", cle, { jwt, acteur: compte.index });
            compte.reveillerCompteurs?.();
          },
          async cle => {
            await rest("retirer_like", "post_likes", { post_id: `eq.${cle.post_id}`, user_id: `eq.${cle.user_id}` },
              { jwt, acteur: compte.index, methode: "DELETE", extra: { Prefer: "return=representation" }, attentes: attendreTableau(1, ["post_id", "user_id"]) });
            compte.reveillerCompteurs?.();
          });
      }
      ok = true;
    } catch (e) { motif = motifSur(e); }
    mesures.push({ phase, palier: taille, page, type: "parcours", famille: nom, ok, motif, ms: Math.round(performance.now() - debutAction) });
    if (!ok && ["HTTP_401", "HTTP_403", "HTTP_429", ...(o.endurance ? [] : ["REALTIME_TIMEOUT"])].includes(motif)) stop(motif);
  }
  async function reinitialiser() {
    changerPhase("reinitialisation");
    if (mutationsPosts.size) { await supprimer("reset_posts", "posts", { id: liste([...mutationsPosts]) }); mutationsPosts.clear(); }
    for (let i = 0; i < convs.length; i += 50) {
      const ids = convs.slice(i, i + 50).map(c => c.id);
      await supprimer("reset_messages", "conv_messages", { conv_id: liste(ids), id: `like.${prefix}_mesure_*` });
      await supprimer("reset_lectures", "conv_reads", { conv_id: liste(ids) });
    }
    for (const [key, cle] of mutationsLikes) {
      await supprimer("reset_like_residuel", "post_likes", { post_id: `eq.${cle.post_id}`, user_id: `eq.${cle.user_id}` });
      mutationsLikes.delete(key);
    }
    const likes = await rest("fixture_likes_verification", "post_likes", { select: "post_id,user_id", post_id: liste(postsFixture.map(p => p.id)) },
      { attentes: attendreTableau(postsFixture.length, ["post_id", "user_id"]) });
    const attendus = new Set(postsFixture.map((p, i) => `${p.id}:${comptes[(i + 1) % comptes.length].id}`));
    const recus = new Set(likes.map(l => `${l.post_id}:${l.user_id}`));
    if (likes.length !== attendus.size || recus.size !== attendus.size || [...recus].some(k => !attendus.has(k))) throw new Error("JEU_LIKES_FIXTURE_MODIFIE");
    const tete = await fil(comptes[0], 60);
    return createHash("sha256").update(JSON.stringify(tete)).digest("hex");
  }
  async function prevol() {
    changerPhase("prevol"); const debutPrevol = performance.now(), index = mesures.length;
    try {
      await connecter(comptes[0]); await connecter(comptes[1]);
      const premierFil = await fil(comptes[0], 60);
      await fil(comptes[1], 20);
      await livraison(comptes[0], 2, "post");
      if (o.scenario === "complet") await livraison(comptes[0], 2, "message");
      const compteursLikes = await prevolCompteurLikes();
      rapport.prevol = { ok: true, dureeMs: Math.round(performance.now() - debutPrevol),
        handlersParCompte: comptes.slice(0, 2).map(c => c.handlersConfirmes),
        publications: o.profilRealtime === "sans-cdc" ? "lecture_jwt_destinataire" : "livraison_realtime",
        messagerieV3: o.scenario === "complet" ? "livraison_confirmee" : "non_qualifiee", compteursLikes, fil: premierFil };
    } catch (e) { rapport.prevol = { ok: false, motif: motifSur(e), dureeMs: Math.round(performance.now() - debutPrevol) }; throw e; }
    finally { await fermerSockets(); rapport.prevol.mesures = mesures.length - index; sauvegarder(); }
  }
  async function prevolCompteurLikes() {
    const auteur = comptes[0], destinataire = comptes[1];
    const postId = postPourLike(postsFixture, auteur.index, 0, comptes.length);
    const lire = async nom => (await lireLikesVisibles(destinataire, [postId], nom)).get(postId);
    const avant = await lire("prevol_compteur_avant");
    if (avant !== 1) throw new Error("COMPTEUR_BASELINE_INATTENDU");
    const cle = { post_id: postId, user_id: auteur.id }, key = `${postId}:${auteur.id}`;
    mutationsLikes.set(key, cle); sauvegarder();
    let ajoute;
    try {
      await inserer("prevol_like_persistant", "post_likes", cle, { jwt: auteur.jwt });
      ajoute = await lire("prevol_compteur_ajoute");
      if (ajoute !== avant + 1) throw new Error("COMPTEUR_AJOUT_NON_VISIBLE");
    } finally {
      await rest("prevol_like_retrait", "post_likes", { post_id: `eq.${postId}`, user_id: `eq.${auteur.id}` },
        { jwt: auteur.jwt, methode: "DELETE", extra: { Prefer: "return=representation" }, attentes: attendreTableau(1, ["post_id", "user_id"]) });
      mutationsLikes.delete(key); sauvegarder();
    }
    const retire = await lire("prevol_compteur_retire");
    if (retire !== avant) throw new Error("COMPTEUR_RETRAIT_NON_VISIBLE");
    return { avant, ajoute, retire, lecture: "jwt_destinataire", persistantJusquaLecture: true };
  }
  // LE TÉMOIN : une adresse qui n'est PAS Supabase, jointe toutes les 15 s. Si elle tombe en même temps que l'app,
  // c'est le réseau de la machine ; si elle tient, c'est ailleurs. C'est ce qui manquait le 24/12 pour conclure.
  // Toute réponse HTTP compte pour un succès (un 403 a traversé le réseau) ; rien d'authentifié n'est envoyé.
  function surveillerReseau() {
    const resultat = { sondes: 0, echecs: [] }; let enCours = false;
    const minuteur = setInterval(async () => {
      if (enCours) return;
      enCours = true; resultat.sondes++; const date = new Date().toISOString();
      // Deux adresses : GitHub seul est voisin de la machine et ne dit rien de sa sortie vers Internet.
      await Promise.all([["github", "https://api.github.com/"], ["cloudflare", "https://www.cloudflare.com/cdn-cgi/trace"]].map(async ([cible, url]) => {
        try { const r = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(12000), redirect: "manual" }); await r.body?.cancel(); }
        catch (e) { resultat.echecs.push({ date, cible, code: codeTransport(e) || (e?.name === "TimeoutError" ? "DELAI_12_S" : "AUTRE") }); }
      }));
      enCours = false;
    }, ENDURANCE.temoinS * 1000);
    minuteur.unref?.();
    return { resultat, finir: () => clearInterval(minuteur) };
  }
  async function palier(taille, page, empreinteAttendue, retardBoucle, attendre) {
    const selection = comptesPourPalier(comptes, taille);
    for (const c of selection) c.postsVisibles = postsFixture.slice(-LIKES_VISIBLES.maximum).reverse().map(p => p.id);
    stage = { taille, page };
    const empreinte = await reinitialiser();
    if (empreinteAttendue && empreinte !== empreinteAttendue) throw new Error("JEU_DE_DONNEES_MODIFIE_ENTRE_VARIANTES");
    changerPhase("connexion");
    const debutConnexion = performance.now(); let connectes = 0;
    try {
      // Départs espacés, sans fanout Promise.all de 200 ouvertures à la même ms.
      for (const c of selection) { await connecter(c); connectes++; await sleep(20); }
      changerPhase("echauffement"); const debutChauffe = performance.now();
      for (const c of selection.slice(0, 4)) await fil(c, page);
      const chauffeMs = Math.round(performance.now() - debutChauffe);
      const departCaches = performance.now();
      const cacheInitial = {
        avecProfilFrais: selection.filter(c => c.cacheProfils && [...c.cacheProfils.values()].some(fin => fin > departCaches)).length,
        avecLikeFrais: selection.filter(c => c.postsVisibles.some(id => c.likesDuFil?.get(id) > departCaches)).length
      };
      const etatInitialCompteurs = selection.reduce((etat, c) => {
        const ids = [...new Set(c.postsVisibles)].slice(0, LIKES_VISIBLES.maximum);
        const connus = ids.filter(id => c.derniersComptes?.has(id)).length;
        if (!connus) etat.froids++;
        else if (ids.length === LIKES_VISIBLES.maximum && connus === LIKES_VISIBLES.maximum) etat.chauds++;
        else etat.partiels++;
        return etat;
      }, { conservationEntrePaliers: true, froids: 0, partiels: 0, chauds: 0 });
      if (o.endurance && !selection.every(c => c.jetonFinMs > Date.now() + (o.duree + 60) * 1000)) throw new Error("JETONS_TROP_COURTS");
      changerPhase("mesure");
      const temoin = o.endurance ? surveillerReseau() : null;
      retardBoucle?.enable();
      const start = performance.now(), debutMural = Date.now(), debutMesures = mesures.length, fin = start + o.duree * 1000;
      const borneDure = setTimeout(() => { if (controleurs.size) stop(o.endurance ? "DUREE_ENDURANCE" : "DUREE_PALIER_180_S"); }, o.endurance ? (o.duree + 20) * 1000 : 180000);
      const parcoursActeurs = selection.map(async c => {
        await sleep(decalageInitial(o.graine, c.index)); let tour = 0;
        while (performance.now() < fin && !arret) {
          await action(c, taille, page, tour);
          const restants = fin - performance.now(); if (restants <= 0 || arret) break;
          await sleep(Math.min(pausePrevue(o.graine, c.index, tour++), restants));
        }
      });
      await Promise.all([...parcoursActeurs, ...selection.map(c => surveillerCompteurs(c, start, fin, attendre))]);
      retardBoucle?.disable();
      clearTimeout(borneDure); temoin?.finir();
      const dureeMs = Math.round(performance.now() - start), dureeMuraleMs = Date.now() - debutMural;
      const subset = mesures.slice(debutMesures).filter(m => m.phase === "mesure");
      const http = statistiques(subset.filter(m => m.type === "http")), parcours = statistiques(subset.filter(m => m.type === "parcours")), realtime = statistiques(subset.filter(m => m.type === "realtime"));
      const messages = statistiques(subset.filter(m => m.type === "realtime" && m.famille === "message"));
      const publications = statistiques(subset.filter(m => (m.type === "lecture" || m.type === "realtime") && m.famille === "post"));
      const httpCompteurs = statistiques(subset.filter(m => m.type === "http" && m.famille === "fil_likes_visibles"));
      const httpPrincipal = statistiques(subset.filter(m => m.type === "http" && m.famille !== "fil_likes_visibles"));
      const parcoursCompteurs = statistiques(subset.filter(m => m.type === "parcours" && m.famille === "compteurs_visibles"));
      const parcoursPrincipaux = statistiques(subset.filter(m => m.type === "parcours" && m.famille !== "compteurs_visibles"));
      const cachesComplets = subset.filter(m => m.type === "cache" && m.appelEvite && m.cartes === LIKES_VISIBLES.maximum);
      const preuvePrevol = rapport.prevol?.compteursLikes;
      const preuveCache = {
        depuisFil: o.fraicheurLikes === "fil",
        prevolValide: rapport.prevol?.ok === true && preuvePrevol?.avant === 1 && preuvePrevol.ajoute === 2 && preuvePrevol.retire === 1,
        comptesAvecTroisCartesFraiches: new Set(cachesComplets.map(m => m.compte)).size
      };
      const verdict = verdictAvecCompteurs({ http: httpPrincipal, parcours: parcoursPrincipaux, realtime, messages, posts: publications, connectes,
        attendus: taille, termine: !arret && dureeMs >= o.duree * 1000, fatal: arret, scenario: o.scenario,
        dureeAttendueMs: o.duree * 1000, dureeMs, dureeMuraleMs, echantillonsCompteurs: subset, graine: o.graine }, httpCompteurs, parcoursCompteurs, preuveCache);
      if (o.endurance && rapport.connexionsRealtime.some(c => c.phase === "mesure")) { verdict.ok = false; verdict.motifs.push("CONNEXIONS_PERDUES"); }
      const resultat = { taille, comptesDistincts: new Set(selection.map(c => c.id)).size, page, empreinte,
        connectes, handlersParSocket: abonnements(selection[0].id, o.profilRealtime).length, canauxParSocket: abonnements(selection[0].id, o.profilRealtime).length ? 2 : 1,
        profilRealtime: o.profilRealtime, connexionMs: Math.round(debutChauffe - debutConnexion), echauffementMs: chauffeMs, comptesEchauffement: Math.min(4, taille),
        dureeMs, dureeMuraleMs, validiteMesure: verdict.validiteMesure,
        boucleGenerateur: retardBoucle?.count ? { resolutionMs: 20, echantillons: retardBoucle.count,
          p95Ms: Math.round(retardBoucle.percentile(95) / 1e6), p99Ms: Math.round(retardBoucle.percentile(99) / 1e6),
          maxMs: Math.round(retardBoucle.max / 1e6) } : null,
        http, parcours, httpPrincipal, httpCompteurs, parcoursPrincipaux, parcoursCompteurs, realtime, messages, publications,
        mixObserve: mixObserve(subset),
        compteursVisibles: { ...LIKES_VISIBLES, cadence: "entre_debuts", politique: o.compteursCadence, coalescenceAvecFil: o.fraicheurLikes === "fil",
          cartesReutilisees: subset.filter(m => m.type === "cache").reduce((n, m) => n + m.cartes, 0),
          rappelsEntiersEvites: subset.filter(m => m.type === "cache" && m.appelEvite).length,
          etatInitial: etatInitialCompteurs, cacheInitial, preuveCache,
          cycles: subset.filter(m => m.type === "parcours" && m.famille === "compteurs_visibles").length,
          cyclesCalmes: subset.filter(m => m.type === "parcours" && m.famille === "compteurs_visibles" && m.vivant === false).length,
          appelsGroupesParPersonne: Number((httpCompteurs.tentatives / taille).toFixed(2)),
          portee: "3 premiers posts de la derniere page, visibles pendant toute la mesure ; GET fil ne certifie pas un compte exact" },
        livraisonRealtimeQualifiee: verdict.validiteMesure.ok && o.scenario === "complet" && messages.succes > 0 && messages.erreurs === 0,
        familles: Object.fromEntries([...new Set(subset.filter(m => m.type !== "cache" && m.type !== "horloge").map(m => `${m.type}:${m.famille}`))].map(key => [key, statistiques(subset.filter(m => `${m.type}:${m.famille}` === key))])),
        framesRealtime: Object.values(rapport.framesRealtime).filter(f => f.phase === "mesure" && f.palier === taille && f.page === page), verdict };
      if (o.endurance) Object.assign(resultat, { tranches: tranchesEndurance(subset, debutMural), temoinReseau: temoin.resultat });
      rapport.paliers.push(resultat); changerPhase("fin_mesure"); sauvegarder();
      console.log(`Palier ${taille} personnes / page ${page} : ${resultat.verdict.ok ? "valide dans ce scenario" : "arret"}, HTTP p95 ${http.p95Ms} ms, p99 ${http.p99Ms} ms, erreurs ${http.erreurs}/${http.tentatives}.`);
      return resultat;
    } finally { retardBoucle?.disable(); await fermerSockets(); stage = null; }
  }
  async function nettoyer() {
    changerPhase("nettoyage");
    nettoyageBudget = new Budget({ ...limites, octets: limites.octetsNettoyage, requetes: limites.requetesNettoyage || 2000 });
    const erreurs = [];
    const essayer = async (label, fn) => { try { await fn(); } catch (e) { erreurs.push({ operation: label, motif: motifSur(e) }); } };
    // `supprimer` refuse un lot de mille lignes : 45 minutes de messages demandent des lots plus petits.
    const lot = o.endurance ? 10 : 50;
    // Uniquement les IDs consignés pour CETTE campagne ; jamais tous les charge_*.
    for (let i = 0; i < convs.length; i += lot) {
      const ids = convs.slice(i, i + lot).map(c => c.id);
      for (const table of ["conv_reads", "conv_messages", "conv_members"]) await essayer(table, () => supprimer("nettoyage_" + table, table, { conv_id: liste(ids) }));
      await essayer("conversations", () => supprimer("nettoyage_conversations", "conversations", { id: liste(ids) }));
    }
    const allPosts = [...postsFixture.map(p => p.id), ...mutationsPosts];
    for (let i = 0; i < allPosts.length; i += 60) {
      const ids = allPosts.slice(i, i + 60);
      for (const table of ["comment_interactions", "post_likes", "post_comments"]) await essayer(table, () => supprimer("nettoyage_" + table, table, { post_id: liste(ids) }));
      await essayer("posts", () => supprimer("nettoyage_posts", "posts", { id: liste(ids) }));
    }
    if (events.length) await essayer("events", () => supprimer("nettoyage_evenements", "events", { id: liste(events.map(e => e.id)) }));
    for (let i = 0; i < comptes.length; i += lot) {
      const ids = comptes.slice(i, i + lot).map(c => c.id);
      for (const table of ["notifications", "user_state"]) await essayer(table, () => supprimer("nettoyage_" + table, table, { user_id: liste(ids) }));
    }
    // Inclure les profils Auth créés avant un éventuel échec du login.
    const profilsANettoyer = [...new Set([...profilsFixture, ...comptes.map(c => c.id)])];
    for (let i = 0; i < profilsANettoyer.length; i += 50) await essayer("profiles", () => supprimer("nettoyage_profils", "profiles", { id: liste(profilsANettoyer.slice(i, i + 50)) }));
    for (const c of comptes) if (!c.efface) await essayer("auth", async () => {
      await requete("nettoyage_auth", `/auth/v1/admin/users/${c.id}`, { methode: "DELETE", attentes: { objet: true } }); c.efface = true;
    });
    const comptesCreationIncertaine = emailsAttendus.slice(comptes.length);
    rapport.nettoyage = { ok: erreurs.length === 0 && comptesCreationIncertaine.length === 0, erreurs, comptesCibles: comptes.length,
      comptesCreationIncertaine,
      reserveOctets: limites.octetsNettoyage, aVerifierSiInterruptionForcee: true };
  }
  try {
    sauvegarder(); await preparer(); await prevol();
    if (!o.prevolSeulement) {
      campagne: for (const taille of o.paliers) {
        let empreinte = null;
        for (const page of o.pages) {
          const resultat = await palier(taille, page, empreinte, monitorEventLoopDelay({ resolution: 20 }), attendreCompteurs);
          // Un palier dégradé interdit toute augmentation et toute autre
          // variante, quel que soit le mode choisi.
          if (!resultat.verdict.ok) break campagne;
          empreinte = resultat.empreinte;
        }
      }
    }
  } catch (e) { rapport.erreur = motifSur(e); console.error(`Campagne arretee : ${rapport.erreur}.`); }
  finally {
    await fermerSockets();
    // Essai long : une coupure d'une minute pendant l'effacement laisserait des lignes que personne ne viendrait
    // reprendre (machine jetable, manifeste perdu). Second passage, sur le même périmètre exact.
    for (let passe = 0; passe < (o.endurance ? 2 : 1) && !rapport.nettoyage?.ok; passe++) {
      if (passe) await sleep(60_000);
      try { await nettoyer(); } catch (e) { rapport.nettoyage = { ok: false, motif: motifSur(e) }; }
    }
    clearInterval(gardien); process.removeListener("SIGINT", interruption); process.removeListener("SIGTERM", interruption);
    rapport.comparaisons = o.pages.length !== 2 ? [] : o.paliers.map(taille => {
      const avant = rapport.paliers.find(p => p.taille === taille && p.page === 60), apres = rapport.paliers.find(p => p.taille === taille && p.page === 20);
      if (!avant || !apres || avant.empreinte !== apres.empreinte) return { taille, comparable: false };
      const a = avant.familles["http:fil_posts"], b = apres.familles["http:fil_posts"];
      return { taille, comparable: true, deuxPaliersValides: avant.verdict.ok && apres.verdict.ok,
        octetsParReponsePostsAvant: a?.tentatives ? a.octets / a.tentatives : null,
        octetsParReponsePostsApres: b?.tentatives ? b.octets / b.tentatives : null,
        p95ParcoursFilAvantMs: avant.familles["parcours:fil"]?.p95Ms ?? null,
        p95ParcoursFilApresMs: apres.familles["parcours:fil"]?.p95Ms ?? null };
    });
    sauvegarder();
  }
  return rapport;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const o = optionsBanc(process.argv.slice(2));
    if (!o.executer) console.log(JSON.stringify({ plan: true, ...o, avertissement: "Aucun reseau. Ajouter --executer --sortie chemin.json uniquement apres revue." }, null, 2));
    else {
      const r = await executer(o);
      if (o.endurance) {
        const texte = bilanEndurance(r); console.log("\n" + texte);
        if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texte);
      }
      if (r.erreur || !r.nettoyage?.ok || r.paliers.some(p => !p.verdict.ok)) process.exitCode = 1;
    }
  } catch (e) { console.error(motifSur(e)); process.exitCode = 1; }
}
