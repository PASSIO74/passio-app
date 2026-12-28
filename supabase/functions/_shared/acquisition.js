// ═══════════════════════════════════════════════════════════════════════════
// AGENT D'ACQUISITION — le cœur PUR du worker de découverte (issue #1249)
//
// Ce module ne fait AUCUNE entrée/sortie : ni réseau, ni base, ni horloge
// implicite, ni lecture d'environnement. Il décide, il ne fait pas. Le futur
// exécutant (Edge Function + pg_cron, voir docs/AGENT_ACQUISITION.md) lit la
// file, appelle ces fonctions, puis écrit ce qu'elles ont décidé.
// Éprouvé par tests/unit/acquisition.test.mjs.
//
// Règles non négociables, toutes tenues ICI pour qu'aucun exécutant ne puisse
// les oublier :
//   · mode initial = « decouverte » : AUCUN envoi, quel que soit le reste ;
//   · un envoi exige, en même temps : mode « envoi » explicite, fournisseur
//     configuré ET validé, registre commun des campagnes lisible, invitation
//     vérifiée avec sa preuve, aucune opposition, aucune réponse/refus/rebond,
//     aucune proposition déjà faite à l'organisation, quota disponible, coupe-
//     circuit fermé et aucun arrêt d'urgence ;
//   · un statut d'envoi « incertain » n'est JAMAIS réémis automatiquement ;
//   · aucune relance après silence : une organisation reçoit au plus UNE
//     proposition, à vie (sauf réponse explicite traitée par un humain) ;
//   · un contenu externe est une DONNÉE : il n'entre jamais dans la décision
//     autrement que par des champs typés, et jamais dans le message.
//   · en cas de doute : qualification sans envoi.
// ═══════════════════════════════════════════════════════════════════════════

export const MODES = Object.freeze(["arret", "decouverte", "envoi"]);
export const MODE_INITIAL = "decouverte";

/** Limites initiales conservatrices (spec §Périmètre). Aucun quota à atteindre. */
export const LIMITES = Object.freeze({
  messagesParExecution: 5,
  messagesPar24h: 20,
  requetesSourceParExecution: 30,   // budget de requêtes de découverte, toutes sources
  dureeExecutionMs: 50e3,           // une Edge Function vit ~60 s : on s'arrête avant
  leaseMs: 4 * 60e3,                // un verrou abandonné se reprend après 4 min
  backoffBaseMs: 60e3,
  backoffMaxMs: 6 * 3600e3,
  disjoncteurErreurs: 3,            // erreurs fournisseur consécutives avant ouverture
  disjoncteurPauseMs: 3600e3,
  rebondsArret: 1,                  // un rebond ou une plainte arrête l'envoi
  plaintesArret: 1,
  conservationJoursSansSuite: 180,  // contact qualifié jamais sollicité → effacé
});

/** États d'un candidat dans la file. Les transitions sont fermées (`transition`). */
export const ETATS = Object.freeze([
  "a_qualifier", "qualifie", "non_pertinent", "sans_invitation",
  "eligible", "envoi_en_cours", "envoye", "incertain",
  "repondu", "refuse", "rebond", "plainte", "oppose", "erreur",
]);
const TRANSITIONS = Object.freeze({
  a_qualifier: ["qualifie", "non_pertinent", "sans_invitation", "erreur", "oppose"],
  qualifie: ["eligible", "sans_invitation", "non_pertinent", "oppose"],
  sans_invitation: ["qualifie", "oppose"],
  non_pertinent: ["oppose"],
  eligible: ["envoi_en_cours", "sans_invitation", "oppose"],
  // Une fois l'appel au fournisseur parti, on ne revient JAMAIS à « eligible ».
  envoi_en_cours: ["envoye", "incertain", "erreur", "oppose"],
  envoye: ["repondu", "refuse", "rebond", "plainte", "oppose"],
  incertain: ["envoye", "rebond", "plainte", "refuse", "repondu", "oppose"],
  erreur: ["a_qualifier", "oppose"],
  repondu: ["refuse", "oppose"],
  refuse: ["oppose"],
  rebond: ["oppose"],
  plainte: ["oppose"],
  oppose: [],
});
/** États qui prouvent qu'une proposition est partie (ou a pu partir). */
export const ETATS_DEJA_SOLLICITE = Object.freeze(["envoi_en_cours", "envoye", "incertain", "repondu", "refuse", "rebond", "plainte"]);

export function transition(de, vers) {
  const ok = Array.isArray(TRANSITIONS[de]) && TRANSITIONS[de].includes(vers);
  return ok ? { ok: true, etat: vers } : { ok: false, etat: de, raison: `transition interdite ${de} → ${vers}` };
}

// ── Normalisation et déduplication ─────────────────────────────────────────

const sansAccents = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Nom d'organisation → forme canonique (casse, accents, ponctuation, formes juridiques). */
export function normaliserOrganisation(nom) {
  return sansAccents(nom).toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(association|asso|club|federation|ligue|comite|les|des|de|du|la|le|l|d|et)\b/g, " ")
    .replace(/\s+/g, " ").trim();
}

/** Domaine d'un canal public (site, page) : identité stable d'une organisation. */
export function domaineCanal(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch { return null; }
}

/** FNV-1a 32 bits, deux passes : une empreinte opaque et déterministe (pas de secret). */
function empreinte(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const c of String(s)) {
    const k = c.codePointAt(0);
    h1 = Math.imul(h1 ^ k, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (k + 0x9e37), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

/**
 * Clé de déduplication par ORGANISATION (tous canaux) : la base la pose en
 * clé unique, ce qui rend la déduplication atomique (un INSERT … ON CONFLICT
 * DO NOTHING ne peut pas créer deux fois la même organisation).
 */
export function cleOrganisation({ nom, domaine } = {}) {
  const d = domaine ? String(domaine).toLowerCase().replace(/^www\./, "") : "";
  const n = normaliserOrganisation(nom);
  if (!d && !n) return null;
  return "org_" + empreinte(d || n);
}
/** Clé par organisation ET canal (une même organisation, plusieurs canaux). */
export function cleCanal(cleOrg, canal) {
  if (!cleOrg || !canal) return null;
  return "can_" + empreinte(cleOrg + "|" + String(canal).toLowerCase());
}
/** Identifiant d'idempotence d'UNE proposition : un par organisation, à vie. */
export function cleIdempotence(cleOrg) {
  return cleOrg ? "prop_" + empreinte("proposition|" + cleOrg) : null;
}

/** Fusionne des candidats découverts : une entrée par organisation, la première source gagne. */
export function dedupliquer(candidats) {
  const vus = new Map();
  for (const c of Array.isArray(candidats) ? candidats : []) {
    const cle = cleOrganisation({ nom: c && c.nom, domaine: c && (c.domaine || domaineCanal(c.url)) });
    if (!cle) continue;
    if (!vus.has(cle)) vus.set(cle, { ...c, cle, sources: [c.source].filter(Boolean) });
    else if (c.source && !vus.get(cle).sources.includes(c.source)) vus.get(cle).sources.push(c.source);
  }
  return [...vus.values()];
}

// ── Sources autorisées ─────────────────────────────────────────────────────

/**
 * Une source n'est utilisable que si elle est déclarée publique, que ses
 * conditions autorisent l'usage (`usageAutorise === true`, vérifié par un
 * humain et daté) et qu'elle ne porte pas sur des MEMBRES (`portee` doit
 * être « organisation »). Tout le reste est refusé — la liste est fermée.
 */
export function sourceAutorisee(s) {
  if (!s || typeof s !== "object") return { ok: false, raison: "source illisible" };
  if (s.publique !== true) return { ok: false, raison: "source non publique" };
  if (s.usageAutorise !== true || !s.conditionsVerifieesLe) return { ok: false, raison: "conditions d'usage non vérifiées" };
  if (s.portee !== "organisation") return { ok: false, raison: "portée hors organisations (membres, personnes)" };
  if (s.authentification) return { ok: false, raison: "source derrière un compte : interdit" };
  return { ok: true };
}

/** Le robots.txt (déjà lu et résumé par l'exécutant) autorise-t-il ce chemin ? */
export function robotsAutorise(regles, chemin) {
  const p = String(chemin || "/");
  let meilleur = { long: -1, autorise: true };
  for (const r of Array.isArray(regles) ? regles : []) {
    const pref = String(r && r.chemin || "");
    if (!pref || !p.startsWith(pref)) continue;
    if (pref.length > meilleur.long) meilleur = { long: pref.length, autorise: r.type === "allow" };
  }
  return meilleur.autorise;
}

/** Attente avant le prochain appel à une source après `echecs` échecs consécutifs. */
export function backoff(echecs, base = LIMITES.backoffBaseMs, max = LIMITES.backoffMaxMs) {
  const n = Math.max(0, Math.floor(Number(echecs) || 0));
  return n === 0 ? 0 : Math.min(max, base * 2 ** (n - 1));
}

// ── Verrou / lease ─────────────────────────────────────────────────────────

/**
 * Peut-on prendre le verrou du worker ? Un seul détenteur ; un verrou dont le
 * bail est expiré se reprend (reprise après coupure). La base applique la même
 * règle dans un UPDATE … WHERE conditionnel : c'est elle qui tranche la course.
 */
export function prendreVerrou(verrou, porteur, maintenant, dureeMs = LIMITES.leaseMs) {
  const v = verrou && typeof verrou === "object" ? verrou : null;
  const expire = !v || !v.porteur || !Number.isFinite(v.jusqua) || v.jusqua <= maintenant;
  if (!expire && v.porteur !== porteur) return { ok: false, raison: "verrou tenu par un autre exécutant", verrou: v };
  return { ok: true, repris: !!(v && v.porteur && v.porteur !== porteur), verrou: { porteur, jusqua: maintenant + dureeMs, depuis: maintenant } };
}

// ── Disjoncteur ────────────────────────────────────────────────────────────

/** Met à jour le disjoncteur après un résultat fournisseur (`ok` / `erreur`). */
export function majDisjoncteur(d, resultat, maintenant) {
  const etat = { erreurs: 0, ouvertJusqua: 0, ...(d || {}) };
  if (resultat === "ok") return { erreurs: 0, ouvertJusqua: 0 };
  const erreurs = etat.erreurs + 1;
  return { erreurs, ouvertJusqua: erreurs >= LIMITES.disjoncteurErreurs ? maintenant + LIMITES.disjoncteurPauseMs : etat.ouvertJusqua };
}
export const disjoncteurOuvert = (d, maintenant) => !!(d && Number(d.ouvertJusqua) > maintenant);

// ── Configuration (aucun secret ne sort d'ici) ─────────────────────────────

/**
 * État de configuration lisible par le pilotage. Reçoit des BOOLÉENS (présence
 * d'un secret), jamais une valeur : le module ne peut pas fuiter ce qu'il ne
 * voit pas. Une capacité d'envoi ne se déduit JAMAIS de l'existence d'un
 * adaptateur : il faut `fournisseurEnvoiValide === true`, posé par un humain.
 */
export function etatConfiguration(c = {}) {
  const mode = MODES.includes(c.mode) ? c.mode : MODE_INITIAL;
  const manques = [];
  if (!c.fournisseurRechercheConfigure) manques.push("aucun fournisseur de recherche configuré : la découverte n'a que les sources déclarées");
  if (!c.fournisseurEnvoiConfigure) manques.push("aucun fournisseur d'envoi configuré (secret serveur)");
  else if (c.fournisseurEnvoiValide !== true) manques.push("fournisseur d'envoi non validé (critères de docs/AGENT_ACQUISITION.md)");
  if (c.registreCampagnesLisible !== true) manques.push("registre commun des campagnes illisible : découverte seule");
  if (c.basculeChatgptCoordonnee !== true) manques.push("bascule de l'automatisation ChatGPT non confirmée : découverte seule");
  const envoiPossible = mode === "envoi" && !c.arretUrgence && c.fournisseurEnvoiConfigure === true
    && c.fournisseurEnvoiValide === true && c.registreCampagnesLisible === true && c.basculeChatgptCoordonnee === true;
  return {
    mode: c.arretUrgence ? "arret" : mode,
    modeDemande: mode,
    arretUrgence: !!c.arretUrgence,
    envoiPossible,
    // Libellé explicite pour l'écran : jamais « actif » sans dire ce qui l'est.
    libelle: c.arretUrgence ? "Arrêt d'urgence" : mode === "arret" ? "En pause"
      : envoiPossible ? "Envoi qualifié autorisé" : "Découverte seule (aucun envoi)",
    manques,
  };
}

// ── Invitation vérifiée et éligibilité ─────────────────────────────────────

/**
 * Une invitation n'est vérifiée que si elle porte une PREUVE : le type
 * (consentement explicite, ou canal public qui sollicite ce type de
 * collaboration), la source, la date de constat et un extrait/empreinte.
 */
export function invitationVerifiee(inv) {
  if (!inv || typeof inv !== "object") return { ok: false, raison: "aucune invitation" };
  if (!["consentement", "appel_partenariats"].includes(inv.type)) return { ok: false, raison: "type d'invitation inconnu" };
  if (!inv.preuveSource || !inv.constateLe || !inv.preuveEmpreinte) return { ok: false, raison: "preuve d'invitation incomplète" };
  if (inv.type === "appel_partenariats" && inv.pertinent !== true) return { ok: false, raison: "invitation non pertinente pour PASSIO" };
  return { ok: true };
}

/**
 * Décide si UN candidat peut recevoir UNE proposition maintenant. Rend la
 * PREMIÈRE raison de refus : un seul « non » suffit, l'ordre ne change rien.
 * `ctx` : { config (sortie d'etatConfiguration), oppositions:Set(cleOrg),
 *           dejaSollicites:Set(cleOrg), envoyesExecution, envoyes24h,
 *           disjoncteur, maintenant, rebonds24h, plaintes24h }.
 */
const compteurValide = (n) => Number.isSafeInteger(n) && n >= 0;
const cleValide = (k) => typeof k === "string" && k.trim().length > 0;
const listeValide = (l) => Array.isArray(l) && l.every(cleValide);
const ensembleValide = (s) => s instanceof Set && [...s].every(cleValide);
const disjoncteurValide = (d) => !!d && compteurValide(d.erreurs) && compteurValide(d.ouvertJusqua);

export function eligibleEnvoi(cand, ctx = {}) {
  const non = (raison) => ({ ok: false, raison });
  const cfg = ctx.config || etatConfiguration({});
  if (cfg.mode !== "envoi" || cfg.arretUrgence || cfg.envoiPossible !== true) return non("mode " + cfg.mode + " : aucun envoi");
  // Les compteurs et listes viennent d'un instantané autoritatif du registre.
  // Une lecture absente, invalide ou partielle ne vaut JAMAIS zéro.
  if (!ensembleValide(ctx.oppositions) || !ensembleValide(ctx.dejaSollicites)
      || ![ctx.envoyesExecution, ctx.envoyes24h, ctx.rebonds24h, ctx.plaintes24h].every(compteurValide)
      || !compteurValide(ctx.maintenant) || !disjoncteurValide(ctx.disjoncteur)) {
    return non("registre de contrôle incomplet : aucun envoi");
  }
  if (!cand || !cleValide(cand.cle)) return non("candidat sans identité");
  if (ctx.oppositions instanceof Set && ctx.oppositions.has(cand.cle)) return non("organisation opposée");
  if (cand.etat !== "eligible") return non("état " + cand.etat + " : pas éligible");
  if (ctx.dejaSollicites instanceof Set && ctx.dejaSollicites.has(cand.cle)) return non("organisation déjà sollicitée");
  if (cand.reponse || cand.refus || cand.rebond || cand.plainte) return non("réponse, refus, rebond ou plainte déjà reçu");
  const inv = invitationVerifiee(cand.invitation);
  if (!inv.ok) return non(inv.raison);
  if (!cand.canalEnvoi || cand.canalEnvoi.prive) return non("aucun canal public d'organisation");
  if (disjoncteurOuvert(ctx.disjoncteur, ctx.maintenant)) return non("disjoncteur ouvert");
  if ((ctx.rebonds24h || 0) >= LIMITES.rebondsArret || (ctx.plaintes24h || 0) >= LIMITES.plaintesArret) return non("rebond ou plainte récents : envoi arrêté");
  if ((ctx.envoyesExecution || 0) >= LIMITES.messagesParExecution) return non("quota par exécution atteint");
  if ((ctx.envoyes24h || 0) >= LIMITES.messagesPar24h) return non("quota 24 h atteint");
  return { ok: true, idempotence: cleIdempotence(cand.cle) };
}

/**
 * Après un appel fournisseur : `accepte` → envoye ; `refuse_fournisseur` →
 * erreur (rien n'est parti) ; tout le reste (timeout, réponse illisible) →
 * incertain, qui ne sera JAMAIS réémis automatiquement.
 */
export function issueEnvoi(reponse) {
  if (reponse && reponse.statut === "accepte" && reponse.identifiant) return "envoye";
  if (reponse && reponse.statut === "refuse_fournisseur") return "erreur";
  return "incertain";
}
/** Un candidat incertain ou déjà sollicité ne repart jamais par l'automate. */
export const reemissionAutorisee = (etat) => !ETATS_DEJA_SOLLICITE.includes(etat) && etat !== "oppose";

// ── Message ────────────────────────────────────────────────────────────────

export const LIEN_APP = "https://passio-app.netlify.app/";
export const LIEN_PRESENTATION = "https://www.linkedin.com/feed/update/urn:li:activity:7536443655063031808/";
const propre = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * Proposition courte, individualisée par des champs TYPÉS (nom de
 * l'organisation, passion) — jamais par un texte copié d'une source externe.
 * Aucune pièce jointe, aucun lien de suivi, aucun montant ; sortie de refus.
 */
export function composerProposition({ organisation, passion, signataire, lienRefus } = {}) {
  const org = propre(organisation, 80), pas = propre(passion, 60), sig = propre(signataire, 60);
  if (!org || !pas || !sig) return { ok: false, raison: "proposition incomplète : organisation, passion et signataire requis" };
  if (!lienRefus || !/^https:\/\//.test(String(lienRefus))) return { ok: false, raison: "sortie de refus absente" };
  const corps = [
    `Bonjour ${org},`,
    "",
    `Vous avez indiqué accueillir ce type de proposition de collaboration : je me permets donc ce seul message. Je développe PASSIO, une application gratuite où les passionnés de ${pas} partagent leur passion et se retrouvent en vrai.`,
    `Si une présence de votre association vous intéresse, l'application est ici : ${LIEN_APP} — et une courte présentation ici : ${LIEN_PRESENTATION}`,
    "Aucune contrepartie n'est demandée. Sans réponse de votre part, je ne vous relancerai pas.",
    "",
    sig + ", fondateur de PASSIO",
    "",
    `Ne plus recevoir de message de PASSIO : ${lienRefus}`,
  ].join("\n");
  return { ok: true, objet: `PASSIO × ${org} — une proposition, sans suite si vous ne répondez pas`, corps, piecesJointes: [] };
}

// ── Plan d'exécution ───────────────────────────────────────────────────────

/**
 * UNE exécution du worker, décidée à sec. Rend ce qu'il faut écrire ; n'écrit
 * rien. `etat` : { config, verrou, disjoncteur, candidats[], oppositions[],
 * dejaSollicites[], envoyes24h, rebonds24h, plaintes24h, budgetRestant }.
 */
export function planifierExecution(etat = {}, porteur, maintenant) {
  const cfg = etatConfiguration(etat.config || {});
  const journal = [];
  if (cfg.mode === "arret") return { execute: false, raison: cfg.arretUrgence ? "arrêt d'urgence" : "en pause", config: cfg, envois: [], qualifications: [], journal };
  const v = prendreVerrou(etat.verrou, porteur, maintenant);
  if (!v.ok) return { execute: false, raison: v.raison, config: cfg, envois: [], qualifications: [], journal };
  if (v.repris) journal.push("verrou expiré repris (reprise après coupure)");
  const registreValide = listeValide(etat.oppositions) && listeValide(etat.dejaSollicites);
  const oppositions = new Set(listeValide(etat.oppositions) ? etat.oppositions : []);
  const dejaSollicites = new Set(listeValide(etat.dejaSollicites) ? etat.dejaSollicites : []);
  const candidats = Array.isArray(etat.candidats) ? etat.candidats : [];
  // Priorité aux états bloquants, quel que soit l'ordre des doublons lus.
  for (const c of candidats) {
    if (!c || !cleValide(c.cle)) continue;
    if (c.etat === "oppose") oppositions.add(c.cle);
    if (ETATS_DEJA_SOLLICITE.includes(c.etat) || c.reponse || c.refus || c.rebond || c.plainte) dejaSollicites.add(c.cle);
  }
  const qualifications = [], envois = [];
  if (cfg.envoiPossible && !registreValide) journal.push("registre de contrôle incomplet : aucun envoi");
  let envoyesExecution = 0;
  for (const c of candidats) {
    if (!c || !cleValide(c.cle)) continue;
    if (oppositions.has(c.cle)) { if (c.etat !== "oppose") qualifications.push({ cle: c.cle, etat: "oppose" }); continue; }
    // Coupure en plein envoi : l'appel a pu partir. Incertain, jamais réémis.
    if (c.etat === "envoi_en_cours") { qualifications.push({ cle: c.cle, etat: "incertain", raison: "exécution interrompue pendant l'envoi" }); dejaSollicites.add(c.cle); continue; }
    if (c.etat === "qualifie") {
      const inv = invitationVerifiee(c.invitation);
      const vers = inv.ok && !dejaSollicites.has(c.cle) ? "eligible" : "sans_invitation";
      qualifications.push({ cle: c.cle, etat: vers, raison: inv.ok ? null : inv.raison });
      continue;
    }
    if (c.etat !== "eligible" || !registreValide) continue;
    // Réserver également les envois déjà planifiés dans CE lot.
    // L'exécutant devra réserver le quota et l'idempotence atomiquement en base.
    const total24h = compteurValide(etat.envoyes24h) ? etat.envoyes24h + envoyesExecution : null;
    const d = eligibleEnvoi(c, { config: cfg, oppositions, dejaSollicites, envoyesExecution, envoyes24h: total24h, disjoncteur: etat.disjoncteur, maintenant, rebonds24h: etat.rebonds24h, plaintes24h: etat.plaintes24h });
    if (!d.ok) { journal.push(d.raison); continue; }
    envois.push({ cle: c.cle, idempotence: d.idempotence });
    dejaSollicites.add(c.cle);
    envoyesExecution++;
  }
  return { execute: true, verrou: v.verrou, config: cfg, envois, qualifications, journal };
}

// ── Supervision ────────────────────────────────────────────────────────────

/** Compteurs du tableau de pilotage : des NOMBRES, jamais un contact. */
export function resumeSupervision(candidats, { battement = null, maintenant = Date.now() } = {}) {
  const parEtat = Object.fromEntries(ETATS.map((e) => [e, 0]));
  const parPassion = {}, parRegion = {};
  for (const c of Array.isArray(candidats) ? candidats : []) {
    if (!c || !ETATS.includes(c.etat)) continue;
    parEtat[c.etat]++;
    const p = propre(c.passion, 60) || "?", r = propre(c.region, 40) || "?";
    parPassion[p] = (parPassion[p] || 0) + 1;
    parRegion[r] = (parRegion[r] || 0) + 1;
  }
  const age = battement && Number.isFinite(battement.le) ? Math.max(0, maintenant - battement.le) : null;
  return {
    parEtat, parPassion, parRegion,
    invitationsVerifiees: parEtat.eligible + ETATS_DEJA_SOLLICITE.reduce((s, e) => s + parEtat[e], 0),
    acceptes: parEtat.envoye + parEtat.repondu + parEtat.refuse,
    battement: age == null ? "jamais" : age > 3 * LIMITES.leaseMs ? "arrete" : "vivant",
    battementAgeMs: age,
  };
}

/** Une organisation inactive (qualifiée, jamais sollicitée) au-delà de la conservation est à effacer. */
export function aEffacer(c, maintenant) {
  if (!c || ETATS_DEJA_SOLLICITE.includes(c.etat) || c.etat === "oppose") return false;
  return Number.isFinite(c.majLe) && maintenant - c.majLe > LIMITES.conservationJoursSansSuite * 864e5;
}
